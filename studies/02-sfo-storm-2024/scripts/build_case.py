"""Build the SFO 21 Nov 2024 storm case from BTS data.

Inputs (data/raw/):
  sfo_ontime_20241120_22.csv
      BTS On-Time Marketing Carrier On-Time Performance, Nov 2024, filtered
      in the browser to days 20-22: every flight into or out of SFO, plus
      every other leg of each aircraft (tail) that touched SFO on those days.
      Header row with BTS column names.
  t100_nov2024_routes.csv            (optional)
      BTS T-100 Segment, Nov 2024, summed by carrier and route:
      carrier, org, dst, departures, seats, passengers
  db1b_q4_2024_sfo_connect.csv       (optional)
      DB1B Market, Q4 2024, itineraries changing planes at SFO, summed:
      carrier, org, dst, passengers   (org -> SFO -> dst)
  ksfo_metar_20241120_22.csv
      KSFO METARs from the Iowa Environmental Mesonet.

Output: data/build/case.json. Every time is minutes after 00:00 PST,
21 Nov 2024. Local clock times are converted through each airport's time
zone; scheduled arrival = scheduled departure + scheduled elapsed time.

Usage: python3 scripts/build_case.py [ontime.csv] [out.json] [epoch YYYY-MM-DD] [tz]
"""
import csv, json, os, re, sys
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
import airportsdata

RAW = "data/raw"
ONTIME = sys.argv[1] if len(sys.argv) > 1 else f"{RAW}/sfo_ontime_20241120_22.csv"
OUT = sys.argv[2] if len(sys.argv) > 2 else "data/build/case.json"
DAY = sys.argv[3] if len(sys.argv) > 3 else "2024-11-21"
TZ = ZoneInfo(sys.argv[4] if len(sys.argv) > 4 else "America/Los_Angeles")
HUB = "SFO"
Y, M, D = map(int, DAY.split("-"))
EPOCH = datetime(Y, M, D, 0, 0, tzinfo=TZ)
ARR_WIN = (0, 26 * 60)        # core: SFO arrivals scheduled 00:00 to 02:00 next day
DEP_WIN = (5 * 60, 24 * 60)   # core: SFO departures scheduled 05:00 to 24:00
AP = airportsdata.load("IATA")
# airports missing from airportsdata
AP.setdefault("PBI", {"name": "Palm Beach International Airport", "city": "West Palm Beach", "subd": "Florida", "country": "US", "lat": 26.6832, "lon": -80.0956, "tz": "America/New_York"})
LF_FALLBACK = 0.835

STATE = {"Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO", "Connecticut": "CT",
         "Delaware": "DE", "District of Columbia": "DC", "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL",
         "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA", "Maine": "ME", "Maryland": "MD",
         "Massachusetts": "MA", "Michigan": "MI", "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT", "Nebraska": "NE",
         "Nevada": "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC",
         "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR", "Pennsylvania": "PA", "Rhode Island": "RI",
         "South Carolina": "SC", "South Dakota": "SD", "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA",
         "Washington": "WA", "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY", "Puerto Rico": "PR", "Guam": "GU"}


def center(code, a):
    """Approximate ARTCC for the western first-tier centres used in ground stops
    (ZOA, ZLA, ZLC, ZSE). Others are tagged by a coarse region; only the
    western four matter for the 21 Nov ground stop. [E] boundaries simplified."""
    st = STATE.get(a.get("subd"), "")
    if a["country"] != "US":
        return "ZVR" if st == "" and a.get("subd") == "British Columbia" else None
    if st == "CA":
        return "ZOA" if a["lat"] >= 35.5 else "ZLA"
    if st == "NV":
        return "ZOA" if a["lat"] >= 38.0 else "ZLA"
    if st in ("WA", "OR"):
        return "ZSE"
    if st in ("UT", "ID", "MT"):
        return "ZLC"
    if st == "WY":
        return "ZLC" if a["lon"] < -109 else "ZDV"
    if st in ("AZ", "NM"):
        return "ZAB"
    if st == "CO":
        return "ZDV"
    return "Z" + st  # placeholder for centres east of the Rockies


def local_to_min(day, hhmm, airport, month=M, year=Y):
    hhmm = int(float(hhmm))
    d = date(year, month, int(day))
    if hhmm == 2400:
        hhmm, d = 0, d + timedelta(days=1)
    h, m = divmod(hhmm, 100)
    t = datetime(d.year, d.month, d.day, h, m, tzinfo=ZoneInfo(AP[airport]["tz"]))
    return round((t - EPOCH).total_seconds() / 60)


def num(v):
    return None if v in ("", None) else float(v)


def load_t100():
    p = f"{RAW}/t100_nov2024_routes.csv"
    out = {}
    if not os.path.exists(p):
        return out
    for row in csv.reader(open(p)):
        if not row or row[0].lower() == "carrier":
            continue
        car, o, d, dep, seats, pax = row[:6]
        dep, seats, pax = int(float(dep)), int(float(seats)), int(float(pax))
        if dep >= 3 and seats > 0:
            out[(car, o, d)] = (round(seats / dep), round(pax / seats, 3), dep)
    return out


def load_od():
    """Ticket-based connection shares (DB1B Market, 10% sample, Q4 2024):
    od[family][org][dst] = share of a family's org->SFO passengers who change
    planes at SFO for dst. Ticketing carriers are mapped to the same families
    as the engine (regional partners fly under their mainline brand)."""
    p, p2 = f"{RAW}/db1b_q4_2024_sfo_connect.csv", f"{RAW}/db1b_q4_2024_sfo_inbound.csv"
    if not (os.path.exists(p) and os.path.exists(p2)):
        return None
    fam = lambda c: {"OO": "UA", "QX": "AS", "YX": "UA", "MQ": "AA", "9E": "DL"}.get(c, c)
    conn, tot = {}, {}
    for row in csv.DictReader(open(p)):
        f, o, d, n = fam(row["carrier"]), row["org"], row["dst"], float(row["passengers"])
        conn.setdefault(f, {}).setdefault(o, {})[d] = conn.get(f, {}).get(o, {}).get(d, 0) + n
    for row in csv.DictReader(open(p2)):
        k = (fam(row["carrier"]), row["org"])
        tot[k] = tot.get(k, 0) + float(row["passengers"])
    od = {}
    for f, oo in conn.items():
        for o, dd in oo.items():
            t = tot.get((f, o))
            if t and t >= 50:          # need a usable sample on the inbound segment
                od.setdefault(f, {})[o] = {d: round(n / t, 5) for d, n in dd.items() if n > 0}
    return od


def load_metar():
    p = f"{RAW}/ksfo_metar_20241120_22.csv"
    obs = []
    if not os.path.exists(p):
        return obs
    for r in csv.DictReader(open(p)):
        t = datetime.strptime(r["valid_pst"], "%Y-%m-%d %H:%M").replace(tzinfo=TZ)
        mins = round((t - EPOCH).total_seconds() / 60)
        cig = 99999
        for cov, h in re.findall(r"\b(BKN|OVC|VV)(\d{3})", r["metar"]):
            cig = min(cig, int(h) * 100)
        vis = r["vsby"]
        obs.append({"t": mins, "ceiling": cig, "dir": num(r["drct"]), "kt": num(r["sknt"]), "gust": None if r["gust"] == "M" else num(r["gust"]),
                    "vis": None if vis == "M" else float(vis), "precip": r["p01i"], "raw": r["metar"].split(" ", 2)[2] if " " in r["metar"] else r["metar"]})
    return obs


def main():
    t100 = load_t100()
    flights = []
    with open(ONTIME) as fh:
        rd = csv.DictReader(fh)
        for r in rd:
            day = int(r["DayofMonth"])
            org, dst = r["Origin"], r["Dest"]
            if org not in AP or dst not in AP:
                continue
            s_dep = local_to_min(day, r["CRSDepTime"], org)
            s_arr = s_dep + int(float(r["CRSElapsedTime"])) if r["CRSElapsedTime"] else None
            if s_arr is None:
                continue
            cxl, div = r["Cancelled"] in ("1", "1.00"), r["Diverted"] in ("1", "1.00")
            dd, ad = num(r["DepDelay"]), num(r["ArrDelay"])
            a_arr = None
            if not cxl and not div and ad is not None:
                a_arr = s_arr + int(ad)
            elif div and r.get("DivReachedDest") in ("1", "1.00") and num(r.get("DivArrDelay")) is not None:
                a_arr = s_arr + int(num(r["DivArrDelay"]))
            tail = (r["Tail_Number"] or "").strip()
            f = {
                "mkt": r["Marketing_Airline_Network"], "op": r["Operating_Airline"].strip(), "fn": f'{r["Marketing_Airline_Network"]}{r["Flight_Number_Marketing_Airline"]}',
                "tail": tail or None, "org": org, "dst": dst, "dist": num(r["Distance"]),
                "s_dep": s_dep, "s_arr": s_arr, "s_block": int(float(r["CRSElapsedTime"])),
                "a_dep": None if cxl or dd is None else s_dep + int(dd), "a_arr": a_arr,
                "taxi_out": num(r["TaxiOut"]), "taxi_in": num(r["TaxiIn"]), "air": None if div else num(r["AirTime"]),
                "cxl": cxl, "cxl_code": r["CancellationCode"] or None, "div": div,
                "div_apt": r.get("Div1Airport") or None, "div_reached": r.get("DivReachedDest") in ("1", "1.00"),
                "gate_return": num(r.get("TotalAddGTime")),
                "dly_carrier": num(r["CarrierDelay"]), "dly_wx": num(r["WeatherDelay"]), "dly_nas": num(r["NASDelay"]),
                "dly_security": num(r["SecurityDelay"]), "dly_late_ac": num(r["LateAircraftDelay"]),
            }
            s = t100.get((f["op"], org, dst)) or t100.get((f["mkt"], org, dst))
            if s:
                f["seats"], f["lf"], f["seat_src"] = s[0], s[1], "T-100"
            else:
                f["lf"] = LF_FALLBACK   # [H] IATA: US domestic load factor Nov 2024 83.5%
            f["core"] = (dst == HUB and ARR_WIN[0] <= s_arr <= ARR_WIN[1]) or (org == HUB and DEP_WIN[0] <= s_dep <= DEP_WIN[1])
            flights.append(f)

    # one row per physical flight: the marketing file can list a flight once per
    # marketing network; keep the first row for each (tail, origin, scheduled dep)
    seen, uniq = set(), []
    for f in flights:
        k = (f["tail"], f["org"], f["s_dep"], f["op"])
        if f["tail"] and k in seen:
            continue
        seen.add(k)
        uniq.append(f)
    flights = uniq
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
            if a["dst"] == b["org"] and b["s_dep"] >= a["s_arr"] - 5:
                a["next"], b["prev"] = b["id"], a["id"]
                links += 1

    airports = {}
    for c in sorted({f["org"] for f in flights} | {f["dst"] for f in flights}):
        a = AP[c]
        airports[c] = {"name": a["name"], "city": a["city"], "lat": a["lat"], "lon": a["lon"], "tz": a["tz"], "country": a["country"],
                       "state": STATE.get(a.get("subd"), a.get("subd")), "center": center(c, a)}

    case = {"day": DAY, "hub": HUB, "timeBase": f"minutes after 00:00 local {DAY}",
            "sources": {"flights": "BTS On-Time Marketing Carrier On-Time Performance, Nov 2024",
                        "seats": "BTS T-100 Segment (all carriers), Nov 2024, route averages" if t100 else "operator defaults (T-100 not loaded)",
                        "connections": "DB1B Market Q4 2024, itineraries via SFO" if os.path.exists(f"{RAW}/db1b_q4_2024_sfo_connect.csv") else "airline connecting shares (estimate)",
                        "weather": "Iowa Environmental Mesonet, KSFO METARs"},
            "airports": airports, "flights": flights, "weather": load_metar()}
    od = load_od()
    if od:
        case["odFlows"] = od
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(case, open(OUT, "w"), separators=(",", ":"))
    core = [f for f in flights if f["core"]]
    print(f"{len(flights)} legs, {len(core)} core SFO flights ({sum(f['dst']==HUB for f in core)} arr, {sum(f['org']==HUB for f in core)} dep), "
          f"{len(by_tail)} aircraft, {links} rotation links, seats from T-100 on {sum('seats' in f for f in flights)} legs, "
          f"cancelled core {sum(f['cxl'] for f in core)}, diverted core {sum(f['div'] for f in core)}")


if __name__ == "__main__":
    main()
