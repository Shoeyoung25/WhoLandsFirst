"""Build the SFO 26 Sep 2023 case file from BTS data.

Inputs (data/raw/):
  ontime_sfo_tails_20230925_27.csv
      BTS On-Time Marketing Carrier On-Time Performance, Sep 2023, filtered
      in the browser to (a) every flight into or out of SFO on 26 Sep 2023
      (plus overnight arrivals dated 25 Sep) and (b) the neighbouring legs
      of every aircraft (tail) that touched SFO that day. No header; columns:
      day, mkt, fn_mkt, op, tail (leading N removed), org, dst, crs_dep,
      dep_delay, taxi_out, taxi_in, crs_arr, arr_delay, cancelled, cxl_code,
      diverted, crs_elapsed, air_time, distance, dly_carrier, dly_weather,
      dly_nas, dly_security, dly_late_aircraft
  t100_sep2023_routes.csv
      BTS T-100 Segment (all carriers), Sep 2023, summed by operating
      carrier and route: carrier, org, dst, departures, seats, passengers

Output: data/build/case.json (consumed by the simulation page).

Every time in the output is minutes after 00:00 PDT on 26 Sep 2023.
Local clock times are converted through each airport's IANA time zone.
Scheduled arrival = scheduled departure + scheduled elapsed time, which
avoids any time-zone ambiguity at the destination.
"""
import csv, json
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
import airportsdata

RAW = "data/raw"
OUT = "data/build/case.json"
HUB = "SFO"
PDT = ZoneInfo("America/Los_Angeles")
EPOCH = datetime(2023, 9, 26, 0, 0, tzinfo=PDT)
ARR_WIN = (4 * 60, 16 * 60)   # core: SFO arrivals scheduled 04:00-16:00
DEP_WIN = (5 * 60, 18 * 60)   # core: SFO departures scheduled 05:00-18:00
AP = airportsdata.load("IATA")
COLS = ["day", "mkt", "fn_mkt", "op", "tail", "org", "dst", "crs_dep", "dep_delay", "taxi_out", "taxi_in",
        "crs_arr", "arr_delay", "cancelled", "cxl_code", "diverted", "crs_elapsed", "air_time", "distance",
        "dly_carrier", "dly_weather", "dly_nas", "dly_security", "dly_late_ac"]


def local_to_min(day, hhmm, airport):
    hhmm = int(hhmm)
    d = date(2023, 9, int(day))
    if hhmm == 2400:
        hhmm, d = 0, d + timedelta(days=1)
    h, m = divmod(hhmm, 100)
    t = datetime(d.year, d.month, d.day, h, m, tzinfo=ZoneInfo(AP[airport]["tz"]))
    return round((t - EPOCH).total_seconds() / 60)


def num(v):
    return None if v in ("", None) else float(v)


def main():
    t100 = {}
    for car, o, d, dep, seats, pax in csv.reader(open(f"{RAW}/t100_sep2023_routes.csv")):
        dep, seats, pax = int(dep), int(seats), int(pax)
        if dep >= 3 and seats > 0:
            t100[(car, o, d)] = (round(seats / dep), round(pax / seats, 3), dep)

    flights = []
    for row in csv.reader(open(f"{RAW}/ontime_sfo_tails_20230925_27.csv")):
        r = dict(zip(COLS, row))
        s_dep = local_to_min(r["day"], r["crs_dep"], r["org"])
        s_arr = s_dep + int(r["crs_elapsed"])
        cxl, div = r["cancelled"] == "1", r["diverted"] == "1"
        dd, ad = num(r["dep_delay"]), num(r["arr_delay"])
        f = {
            "mkt": r["mkt"], "op": r["op"], "fn": f'{r["mkt"]}{r["fn_mkt"]}',
            "tail": ("N" + r["tail"]) if r["tail"] else None,
            "org": r["org"], "dst": r["dst"], "dist": num(r["distance"]),
            "s_dep": s_dep, "s_arr": s_arr, "s_block": int(r["crs_elapsed"]),
            "a_dep": None if cxl or dd is None else s_dep + int(dd),
            "a_arr": None if cxl or div or ad is None else s_arr + int(ad),
            "taxi_out": num(r["taxi_out"]), "taxi_in": num(r["taxi_in"]), "air": num(r["air_time"]),
            "cxl": cxl, "cxl_code": r["cxl_code"] or None, "div": div,
            "dly_carrier": num(r["dly_carrier"]), "dly_wx": num(r["dly_weather"]), "dly_nas": num(r["dly_nas"]),
            "dly_security": num(r["dly_security"]), "dly_late_ac": num(r["dly_late_ac"]),
        }
        s = t100.get((f["op"], f["org"], f["dst"])) or t100.get((f["mkt"], f["org"], f["dst"]))
        if s:
            f["seats"], f["lf"], f["seat_src"] = s[0], s[1], "T-100"
        f["core"] = (f["dst"] == HUB and ARR_WIN[0] <= s_arr <= ARR_WIN[1]) or \
                    (f["org"] == HUB and DEP_WIN[0] <= s_dep <= DEP_WIN[1])
        flights.append(f)

    flights.sort(key=lambda f: (f["tail"] or "~", f["s_dep"]))
    for i, f in enumerate(flights):
        f["id"] = i
    by_tail = {}
    for f in flights:
        if f["tail"]:
            by_tail.setdefault(f["tail"], []).append(f)
    links = 0
    for legs in by_tail.values():
        for a, b in zip(legs, legs[1:]):
            if a["dst"] == b["org"] and b["s_dep"] >= a["s_arr"]:
                a["next"], b["prev"] = b["id"], a["id"]
                links += 1

    airports = {}
    for c in sorted({f["org"] for f in flights} | {f["dst"] for f in flights}):
        a = AP[c]
        airports[c] = {"name": a["name"], "city": a["city"], "lat": a["lat"], "lon": a["lon"], "tz": a["tz"], "country": a["country"]}

    case = {"day": "2023-09-26", "hub": HUB, "timeBase": "minutes after 00:00 PDT 2023-09-26",
            "sources": {"flights": "BTS On-Time Marketing Carrier On-Time Performance, Sep 2023",
                        "seats": "BTS T-100 Segment (all carriers), Sep 2023, route averages"},
            "airports": airports, "flights": flights}
    json.dump(case, open(OUT, "w"), separators=(",", ":"))
    core = [f for f in flights if f["core"]]
    print(f"{len(flights)} legs, {len(core)} core SFO flights, {len(by_tail)} aircraft, {links} rotation links,"
          f" seats from T-100 on {sum('seats' in f for f in flights)} legs")


if __name__ == "__main__":
    main()
