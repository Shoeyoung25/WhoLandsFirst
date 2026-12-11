/* =====================================================================
   Ground delay program simulator, engine v2
   ---------------------------------------------------------------------
   Pure functions, no DOM. Runs in the browser and in Node.
   Time unit everywhere: minutes after 00:00 local time on the case day.

   What v2 adds over v1 (the 2023 fog study), all aimed at realism:
     * The traffic management timeline is replayed as it happened:
       program issued at its real time, revised, ground stop, re-issue,
       cancellation. Every planning event re-plans only the flights that
       have not yet taken off, from what is known at that moment.
     * Periodic compression: slots freed by cancellations and late
       flights are re-used, as the FAA's adaptive compression does.
     * Cancellations are announced ahead of departure, not known from
       the start; until then the flight holds its slot.
     * Today's practice includes airline substitution: each airline may
       reorder its own flights inside its own slots (CDM slot swaps).
     * EDCT compliance window: wheels-off anywhere in EDCT -5/+5 min.
     * Realised runway rates vary around the planned rate (15-minute
       noise), taxi and en-route times vary, all from a seeded random
       stream so every scheme sees the same world (common random numbers).
     * Airborne holding has a fuel limit: past it the flight diverts,
       refuels at an alternate and comes back later.
     * Passengers who miss a connection, or whose flight is cancelled,
       are rebooked only onto seats that are actually empty on later
       flights of the same airline; if none are left that day they are
       stranded overnight.

   Schemes:
     rbs       ration by schedule, compression, no airline swaps
     today     ration by schedule + airline substitution + compression
               (closest to what actually happens)
     weighted  Shu's weighted priority, one global queue
     wcap      weighted, but no flight later than its today-slot + cap
     optimal   exact minimum expected cost assignment (benchmark)
   ===================================================================== */
(function (root) {
  "use strict";

  /* ---------- utilities ---------- */
  const R_EARTH_NM = 3440.065;
  function gcNm(a, b) {
    const k = Math.PI / 180, dLat = (b.lat - a.lat) * k, dLon = (b.lon - a.lon) * k;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * k) * Math.cos(b.lat * k) * Math.sin(dLon / 2) ** 2;
    return 2 * R_EARTH_NM * Math.asin(Math.sqrt(s));
  }
  function median(xs) {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function linearFit(pts) {
    const n = pts.length;
    if (n < 2) return { a: 20, b: 0.12 };
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { a: (sy - b * sx) / n, b };
  }
  // Seeded random streams (mulberry32). Each flight and each 15-min bin
  // draws from its own stream keyed by id, so schemes share the same world.
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(...xs) { let h = 2166136261 >>> 0; for (const x of xs) { h ^= (x | 0) >>> 0; h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; } return h >>> 0; }
  function normal(rnd) { const u = Math.max(1e-12, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  /* ---------- 1. runway capacity (realised) ---------- */
  // Piecewise-constant rate profile: [{from, rate, ...}], sorted by from.
  function rateAt(profile, t) {
    let r = profile[0].rate;
    for (const s of profile) { if (s.from <= t) r = s.rate; else break; }
    return r;
  }
  function segmentAt(profile, t) {
    let r = profile[0];
    for (const s of profile) { if (s.from <= t) r = s; else break; }
    return r;
  }

  /* ---------- 2. preparation ---------- */
  function prepare(caseData, P, S) {
    const hub = caseData.hub, ap = caseData.airports, H = ap[hub];
    const F = caseData.flights.map(f => Object.assign({}, f));
    const byId = new Map(F.map(f => [f.id, f]));

    // en-route time: own observed air time if undisturbed, else route median
    // among undisturbed flights, else a distance fit from the same day
    const dis = S.eteDisturbed;
    const undisturbed = f => f.air != null && !f.div && !(f.dst === hub && f.a_arr != null && f.a_arr > dis.from && f.a_arr < dis.to);
    const routeAir = new Map();
    for (const f of F) if (undisturbed(f)) { const k = f.org + ">" + f.dst; (routeAir.get(k) || routeAir.set(k, []).get(k)).push(f.air); }
    const fit = linearFit(F.filter(f => undisturbed(f) && f.dist).map(f => [f.dist, f.air]));
    for (const f of F) {
      const k = f.org + ">" + f.dst;
      if (undisturbed(f)) { f.ete = f.air; f.ete_src = "observed"; }
      else if (routeAir.has(k)) { f.ete = median(routeAir.get(k)); f.ete_src = "route median"; }
      else if (f.dist) { f.ete = Math.round(fit.a + fit.b * f.dist); f.ete_src = "distance fit"; }
      else { f.ete = Math.max(30, (f.s_block || 90) - P.taxi.outNominal - P.taxi.inNominal); f.ete_src = "schedule"; }
      f.taxiOut = f.taxi_out != null ? Math.min(f.taxi_out, P.taxi.outCap) : P.taxi.outNominal;
      f.taxiIn = f.taxi_in != null ? Math.min(f.taxi_in, P.taxi.inCap) : P.taxi.inNominal;
    }

    for (const f of F) {
      f.fam = P.families[f.mkt] || f.mkt;
      f.seats = f.seats || P.seatsByOperator[f.op] || P.seatsByOperator._default;
      f.lf = Math.min(1, f.lf || P.loadFactor._default);
      f.pax = Math.round(f.seats * f.lf);
      f.cls = f.seats <= P.classes.regionalMaxSeats ? "regional" : f.seats >= P.classes.widebodyMinSeats ? "widebody" : "narrowbody";
      f.minTurn = P.minTurn[f.cls];
      f.exog = P.exogenous.useReportedCarrierDelay ? (f.dly_carrier || 0) + (f.dly_security || 0) : 0;
      const o = ap[f.org];
      f.distNm = o && o.lat != null ? gcNm(o, H) : null;
      f.intl = !!(o && o.country && o.country !== "US");
      // "all contiguous US departures": Hawaii, Alaska and territories are outside
      f.offshore = !!(o && o.country === "US" && o.state && ["HI", "AK", "PR", "GU", "VI"].includes(o.state));
      f.center = o ? (o.center || null) : null;
    }

    const conns = buildConnections(F, hub, P, caseData.odFlows);
    const connsByFrom = new Map(), connsByTo = new Map();
    for (const c of conns) {
      (connsByFrom.get(c.from) || connsByFrom.set(c.from, []).get(c.from)).push(c);
      (connsByTo.get(c.to) || connsByTo.set(c.to, []).get(c.to)).push(c);
    }

    // downstream exposure: later legs of the same aircraft, with schedule slack
    for (const f of F) {
      f.downstream = []; let cur = f, slack = 0;
      while (cur.next != null && byId.has(cur.next)) {
        const nx = byId.get(cur.next);
        slack += Math.max(0, nx.s_dep - cur.s_arr - P.taxi.inNominal - cur.minTurn);
        if (!nx.cxl) f.downstream.push({ id: nx.id, slack, pax: nx.pax });
        cur = nx;
      }
    }
    return { F, byId, conns, connsByFrom, connsByTo, hub, airports: ap };
  }

  /* Connecting passengers at the hub. With O&D flow data (DB1B) the share
     of each inbound flight's passengers going to each onward destination
     comes from tickets; without it, a share per airline family. Each
     bundle goes to same-family outbound flights leaving between the
     minimum connect time and maxConnect after scheduled arrival, split by
     seats and a preference for shorter layovers. Deterministic. */
  function buildConnections(F, hub, P, od) {
    const K = P.connections;
    const out = F.filter(f => f.org === hub);
    const outByFam = new Map();
    for (const b of out) (outByFam.get(b.fam) || outByFam.set(b.fam, []).get(b.fam)).push(b);
    const bundles = [];
    for (const a of F) {
      if (a.dst !== hub) continue;
      const cands = (outByFam.get(a.fam) || []).filter(b => b.dst !== a.org && b.s_dep - a.s_arr >= K.mctSellMin && b.s_dep - a.s_arr <= K.maxConnectMin);
      if (!cands.length) continue;
      const w = b => b.seats * Math.exp(-(b.s_dep - a.s_arr - K.mctSellMin) / K.layoverDecayMin);
      const odo = od && od[a.fam] && od[a.fam][a.org];
      if (odo) {
        // ticket-based (DB1B): share of this airline's org->hub passengers continuing to dst
        const byDst = new Map();
        for (const b of cands) (byDst.get(b.dst) || byDst.set(b.dst, []).get(b.dst)).push(b);
        for (const [dst, bs] of byDst) {
          const share = odo[dst] || 0; if (!share) continue;
          const n = a.pax * share * (K.odScale || 1), tot = bs.reduce((s, b) => s + w(b), 0);
          for (const b of bs) { const m = n * w(b) / tot; if (m > 0.05) bundles.push({ from: a.id, to: b.id, n: m, schedSlack: b.s_dep - a.s_arr - K.misconnectBelowMin }); }
        }
      } else {
        const share = K.share[a.fam] ?? K.share._default, n = a.pax * share;
        if (n < 0.5) continue;
        const tot = cands.reduce((s, b) => s + w(b), 0);
        for (const b of cands) { const m = n * w(b) / tot; if (m > 0.05) bundles.push({ from: a.id, to: b.id, n: m, schedSlack: b.s_dep - a.s_arr - K.misconnectBelowMin }); }
      }
    }
    return bundles;
  }

  /* ---------- 3. allocators ----------
     Each allocator takes the controlled flights (with .erta, the earliest
     runway time they can still make) and the free slots, and returns a
     Map flightId -> slot time. */
  function featureScores(ctx, flights, P, opts) {
    const special = (opts && opts.special) || new Set();
    const tau = P.weighted.tightnessTauMin;
    for (const f of flights) {
      const cs = ctx.connsByFrom.get(f.id) || [];
      f.connPax = cs.reduce((s, c) => s + c.n, 0);
      f.feat = {
        special: special.has(f.id) ? 1 : 0,
        connRisk: cs.reduce((s, c) => s + c.n * Math.exp(-Math.max(0, c.schedSlack) / tau), 0),
        downstream: f.downstream.reduce((s, d) => s + d.pax * Math.exp(-d.slack / tau), 0),
        pax: f.pax,
      };
    }
    // normalise against the whole day's controlled population (stable across re-plans)
    const norm = ctx.featNorm || (ctx.featNorm = {});
    for (const k of ["connRisk", "downstream", "pax"]) {
      const mx = Math.max(1e-9, norm[k] || 0, ...flights.map(f => f.feat[k]));
      norm[k] = mx;
    }
    for (const f of flights) for (const k of ["connRisk", "downstream", "pax"]) f.feat[k + "N"] = f.feat[k] / norm[k];
  }
  function weightedScore(f, slotT, P) {
    const w = P.weighted.weights, waited = Math.max(0, slotT - f.erta0) / P.weighted.agingHorizonMin;
    return w.special * f.feat.special + w.connections * f.feat.connRiskN + w.downstream * f.feat.downstreamN +
      w.passengers * f.feat.paxN + w.schedule * Math.min(1, waited);
  }

  // Expected cost ($) of giving flight f a runway slot at time slotT, as a
  // planner sees it: lateness at the gate against schedule drives passenger
  // time, connections at risk and the knock-on to later legs.
  function expectedCost(f, slotT, P, ctx) {
    const v = P.costs, late = Math.max(0, slotT + f.taxiIn - f.s_arr), hold = Math.max(0, slotT - f.erta);
    let c = f.pax * v.paxValuePerHour / 60 * late + v.airlineGroundPerMin[f.cls] * hold;
    for (const b of (ctx.connsByFrom.get(f.id) || [])) if (late > b.schedSlack) c += b.n * (v.misconnectPerPax + v.paxValuePerHour / 60 * P.connections.planningMisconnectMin);
    for (const ds of f.downstream) c += ds.pax * v.paxValuePerHour / 60 * Math.max(0, late - ds.slack);
    return c;
  }

  function rbs(flights, free) {
    const order = flights.slice().sort((a, b) => a.s_arr - b.s_arr || a.id - b.id);
    const taken = new Set(), res = new Map();
    for (const f of order) {
      let i = lowerBound(free, f.erta);
      while (i < free.length && taken.has(i)) i++;
      if (i < free.length) { taken.add(i); res.set(f.id, free[i].t); }
    }
    return res;
  }
  function lowerBound(slots, t) { let lo = 0, hi = slots.length; while (lo < hi) { const m = (lo + hi) >> 1; if (slots[m].t < t - 1e-6) lo = m + 1; else hi = m; } return lo; }

  function hungarian(C, n, m) {
    const INF = 1e18, u = new Float64Array(n + 1), v = new Float64Array(m + 1);
    const p = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0;
      const minv = new Float64Array(m + 1).fill(INF), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1; const i0 = p[j0]; let delta = INF, j1 = 0; const Ci = C[i0 - 1];
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cur = Ci[j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const col = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) if (p[j]) col[p[j] - 1] = j - 1;
    return col;
  }
  // min-cost assignment of flights to slots; slots trimmed to what can matter
  function costAssign(flights, free, P, ctx) {
    const n = flights.length; if (!n) return new Map();
    const lastErta = Math.max(...flights.map(f => f.erta));
    let m = Math.min(free.length, lowerBound(free, lastErta) + n + 5);
    const S = free.slice(0, m);
    const BIG = 1e12, NONE = 1e10, cols = Math.max(m, n);
    // pad with "no slot" columns when there are more flights than slots
    const C = flights.map(f => { const row = S.map(s => s.t < f.erta - 1e-6 ? BIG : expectedCost(f, s.t, P, ctx)); while (row.length < cols) row.push(NONE); return row; });
    const col = hungarian(C, n, cols), res = new Map();
    flights.forEach((f, i) => { if (col[i] >= 0 && col[i] < m && C[i][col[i]] < NONE) res.set(f.id, S[col[i]].t); });
    return res;
  }

  const ALLOCATORS = {
    rbs(flights, free) { return rbs(flights, free); },

    /* Today's practice: FAA hands out slots by schedule; each airline then
       reorders its own flights inside the set of slots it was given, to cut
       its own cost (slot substitution). Slots an airline cannot use go back
       to the pool and are compressed by schedule order. */
    today(flights, free, P, ctx) {
      const first = rbs(flights, free), res = new Map();
      const byFam = new Map();
      for (const f of flights) (byFam.get(f.fam) || byFam.set(f.fam, []).get(f.fam)).push(f);
      const leftover = [];
      const used = new Set();
      for (const [fam, fs] of byFam) {
        const own = fs.filter(f => first.has(f.id)).map(f => ({ t: first.get(f.id) })).sort((a, b) => a.t - b.t);
        if (!P.today.substitution || fs.length < 2 || !own.length) { for (const f of fs) if (first.has(f.id)) { res.set(f.id, first.get(f.id)); used.add(first.get(f.id)); } else leftover.push(f); continue; }
        const got = costAssign(fs, own, P, ctx);
        for (const f of fs) { if (got.has(f.id)) { res.set(f.id, got.get(f.id)); used.add(got.get(f.id)); } else leftover.push(f); }
      }
      if (leftover.length) {
        const rest = free.filter(s => !used.has(s.t));
        for (const [id, t] of rbs(leftover, rest)) res.set(id, t);
      }
      return res;
    },

    /* Shu's weighted priority: each slot, in time order, goes to the
       eligible flight with the highest score. */
    weighted(flights, free, P) {
      const left = new Set(flights), res = new Map();
      for (const s of free) {
        let best = null, bestScore = -Infinity;
        for (const f of left) {
          if (f.erta > s.t + 1e-6) continue;
          const sc = weightedScore(f, s.t, P);
          if (sc > bestScore + 1e-12 || (Math.abs(sc - bestScore) <= 1e-12 && best && f.s_arr < best.s_arr)) { best = f; bestScore = sc; }
        }
        if (best) { res.set(best.id, s.t); left.delete(best); }
        if (!left.size) break;
      }
      return res;
    },

    /* Weighted with a fairness cap: no flight lands more than capMin after
       the slot today's practice would have given it. A flight whose cap
       deadline is reached takes the slot before any higher scorer. */
    wcap(flights, free, P, ctx) {
      const ref = ALLOCATORS.today(flights, free, P, ctx), cap = P.weighted.fairnessCapMin;
      const left = new Set(flights), res = new Map();
      for (const s of free) {
        let best = null, bestKey = -Infinity;
        for (const f of left) {
          if (f.erta > s.t + 1e-6) continue;
          const dl = (ref.has(f.id) ? ref.get(f.id) : Infinity) + cap;
          const key = s.t >= dl - 1e-6 ? 1e6 - dl : weightedScore(f, s.t, P);
          if (key > bestKey) { best = f; bestKey = key; }
        }
        if (best) { res.set(best.id, s.t); left.delete(best); }
        if (!left.size) break;
      }
      return res;
    },

    optimal(flights, free, P, ctx) { return costAssign(flights, free, P, ctx); },
  };

  /* ---------- 4. the day: physics with planning events inside ---------- */
  function simulate(ctx, P, S, scheme, opts) {
    const { F, byId, hub } = ctx;
    const seed = (opts && opts.seed) || 0, stoch = !!(opts && opts.stochastic);
    const T0 = S.sim.startMin, T1 = S.sim.endMin;
    const ev = new Map();
    const push = (t, e) => { const k = Math.max(T0, Math.ceil(t - 1e-9)); (ev.get(k) || ev.set(k, []).get(k)).push(e); };
    const log = [];

    // per-flight random draws (same in every scheme for a given seed)
    for (const f of F) {
      const r = mulberry(hash(seed, f.id, 7));
      f.rnd = stoch ? {
        ete: 1 + P.noise.eteCV * normal(r),
        taxi: P.noise.taxiSdMin * normal(r),
        edct: (r() * 2 - 1) * P.gdp.edctWindowMin,
      } : { ete: 1, taxi: 0, edct: 0 };
      f.r = { ready: null, gate: null, off: null, fix: null, on: null, in: null, hold: 0, gateHold: 0, depQueue: 0, released: false, diverted: false, holdUntil: -Infinity };
      f.controlled = false; f.exempt = null; f.cta = null; f.edct = null; f.gdpDelay = 0; f.ctaHistory = [];
      f.erta0 = null;
    }
    // capacity noise per 15-minute bin
    const capNoise = t => stoch ? Math.max(0.5, 1 + P.noise.capacityCV * normal(mulberry(hash(seed, Math.floor(t / 15), 99)))) : 1;

    // which legs are simulated: hub legs and everything after them on the same aircraft
    const driven = new Set();
    for (const f of F) if (f.core) { let c = f; while (c) { driven.add(c.id); c = c.next != null ? byId.get(c.next) : null; } }
    ctx.driven = driven;

    const inbound = F.filter(f => f.dst === hub && driven.has(f.id) && f.s_arr != null);
    const cxlKnownAt = f => f.cxl ? Math.min(f.s_dep - P.airline.cancelLeadMin, f.cxlAnnounce != null ? f.cxlAnnounce : Infinity) : Infinity;

    // replayed legs and first driven legs
    for (const f of F) {
      if (!driven.has(f.id)) {
        if (f.cxl || f.a_dep == null || f.a_arr == null) continue;
        f.r.gate = f.a_dep; f.r.off = f.a_dep + f.taxiOut; f.r.on = f.a_arr - f.taxiIn; f.r.in = f.a_arr; f.r.replayed = true;
        continue;
      }
      if (f.cxl) continue;
      const prev = f.prev != null ? byId.get(f.prev) : null;
      if (!prev || !driven.has(prev.id)) {
        let ready = f.s_dep + f.exog;
        if (prev && prev.r.in != null) ready = Math.max(ready, prev.r.in + f.minTurn);
        else if (prev && prev.cxl) ready = f.s_dep + f.exog; // aircraft swapped in by the airline
        setReady(f, ready);
      }
    }
    function setReady(f, ready) { f.r.ready = ready; schedulePush(f); }
    // planned push-back: an EDCT is a wheels-off time; aim for EDCT + compliance noise
    function schedulePush(f) {
      if (f.r.gate != null || f.r.ready == null) return;
      let gate = f.r.ready;
      if (f.dst === hub && f.controlled && f.edct != null) gate = Math.max(gate, f.edct + f.rnd.edct - f.taxiOut);
      if (f.dst === hub) gate = Math.max(gate, f.r.holdUntil);
      f.r.plannedGate = gate;
      push(gate, { type: "gate", f, g: gate });
    }

    // traffic management state
    const prog = { active: false, issued: false, start: null, end: null, rates: [], postRate: null, cancelled: false, gs: null, scopeCenters: null, include: [], exemptMode: "status", label: "" };
    const tmi = (S.tmi || []).slice().sort((a, b) => a.t - b.t);
    for (const e of tmi) push(e.t, { type: "tmi", e });
    if (prog && S.compression && S.compression.everyMin) for (let t = S.compression.from; t <= S.compression.to; t += S.compression.everyMin) push(t, { type: "compress" });

    // background arrivals (non-reporting carriers, cargo, GA): exempt, take slots first
    const bg = [];
    for (const [h, n] of Object.entries(S.background.arrivalsPerHour || {})) for (let i = 0; i < n; i++) bg.push({ t: +h * 60 + (i + 0.5) * 60 / n, bg: true, id: "bg" + h + "_" + i });
    for (const b of bg) push(b.t - 0.0001, { type: "fix", bg: b });

    const arrQ = [], depQ = [], landings = [], diversions = [];
    let arrTokens = 0, depTokens = 0;

    function programRateAt(t) {
      if (!prog.active) return null;
      if (t < prog.start) return null;
      if (t > prog.end) return prog.postRate;
      return rateAt(prog.rates, t);
    }
    function inScope(f) {
      if ((f.intl || f.offshore) && !prog.include.includes(f.org)) return false;
      if (prog.scopeNm != null && (f.distNm == null || f.distNm > prog.scopeNm) && !prog.include.includes(f.org)) return false;
      if (prog.scopeCenters && f.center && !prog.scopeCenters.includes(f.center) && !prog.include.includes(f.org)) return false;
      return true;
    }
    // what the planner knows about when flight f's aircraft can be ready
    function projectedReady(f, t) {
      if (f.r.ready != null) return f.r.ready;
      const prev = f.prev != null ? byId.get(f.prev) : null;
      let base = f.s_dep + f.exog;
      if (prev && !prev.cxl) {
        let pin;
        if (prev.r.in != null) pin = prev.r.in;
        else if (prev.r.on != null) pin = prev.r.on + prev.taxiIn;
        else if (prev.r.off != null) pin = prev.r.off + prev.ete + prev.taxiIn;
        else if (prev.r.plannedGate != null) pin = prev.r.plannedGate + prev.taxiOut + prev.ete + prev.taxiIn;
        else pin = Math.max(prev.s_arr, t);
        base = Math.max(base, pin + f.minTurn);
      }
      return base;
    }

    /* Re-plan at time t: flights not yet airborne and not frozen get new slots */
    /* Compression: flights only ever move earlier. Every flight keeps its
       current slot if it can still make it; each open slot, earliest
       first, goes to the flight the scheme ranks highest among those that
       can reach it and now sit later (or have no usable slot). The slot it
       leaves opens in turn. */
    function compress(t, slots, movable, placeOcc) {
      const res = new Map(), lead = t + S.planning.minLeadMin;
      const held = new Map(), need = new Set();
      // flights keep the slots they own; exempt and airborne traffic fills around them
      for (const f of movable) {
        if (f.cta != null && f.cta >= f.erta - 1e-6) {
          const i = lowerBound(slots, f.cta);
          if (i < slots.length && !slots[i].by && Math.abs(slots[i].t - f.cta) < 1e-6) { slots[i].by = f.id; held.set(f.id, i); continue; }
        }
        need.add(f);
      }
      placeOcc();
      const prio = (f, st) => {
        if (scheme === "weighted" || scheme === "wcap") return weightedScore(f, st, P);
        if (scheme === "optimal") return (held.has(f.id) ? expectedCost(f, slots[held.get(f.id)].t, P, ctx) : expectedCost(f, st + 240, P, ctx)) - expectedCost(f, st, P, ctx);
        return -f.s_arr;
      };
      const open = [];
      for (let i = 0; i < slots.length; i++) if (!slots[i].by && slots[i].t >= lead) open.push(i);
      const heap = open.slice();
      const pop = () => { let k = 0; for (let j = 1; j < heap.length; j++) if (heap[j] < heap[k]) k = j; return heap.splice(k, 1)[0]; };
      const prevOwner = new Map();
      for (const f of movable) if (held.has(f.id)) prevOwner.set(held.get(f.id), f.fam);
      while (heap.length) {
        const i = pop(), st = slots[i].t;
        let best = null, bk = -Infinity;
        const pref = scheme === "today" ? prevOwner.get(i) : null;   // the slot's airline gets first call on it (substitution)
        for (const f of movable) {
          if (f.erta > st + 1e-6) continue;
          const hi = held.get(f.id);
          if (hi != null && hi <= i) continue;              // already earlier
          if (hi == null && !need.has(f)) continue;
          let k = prio(f, st);
          if (pref && f.fam === pref) k += 1e9;
          if (need.has(f) && scheme !== "weighted" && scheme !== "wcap" && scheme !== "optimal") k += 0; // schedule order decides
          if (k > bk) { bk = k; best = f; }
        }
        if (!best) continue;
        const hi = held.get(best.id);
        if (hi != null) { slots[hi].by = null; heap.push(hi); prevOwner.set(hi, best.fam); }
        need.delete(best);
        slots[i].by = best.id; held.set(best.id, i);
      }
      // anyone still without a slot takes the first one open at or after it can arrive
      for (const f of [...need].sort((a, b) => a.s_arr - b.s_arr)) {
        let i = lowerBound(slots, Math.max(f.erta, lead));
        while (i < slots.length && slots[i].by) i++;
        if (i < slots.length) { slots[i].by = f.id; held.set(f.id, i); }
      }
      for (const [id, i] of held) res.set(id, slots[i].t);
      return res;
    }

    function replan(t, reason, mode) {
      if (!prog.active || prog.cancelled) return;
      const slots = [];
      let s = prog.start;
      const horizon = prog.end + S.planning.slotHorizonAfterMin;
      while (s < horizon) { const r = programRateAt(s) || prog.postRate; slots.push({ t: s, by: null }); s += 60 / r; }
      // occupants that cannot move: airborne/landed, frozen, exempt, background
      const occ = [];
      const movable = [];
      for (const f of inbound) {
        if (f.cxl && cxlKnownAt(f) <= t) continue;
        const air = f.r.off != null;
        const eta = air ? (f.r.on != null ? f.r.on : (f.r.fix != null ? f.r.fix : f.r.off + f.ete * f.rnd.ete)) : null;
        if (air) { if (eta >= prog.start) occ.push({ t: eta, f }); continue; }
        const ready = Math.max(projectedReady(f, t), t + S.planning.minLeadMin, f.r.holdUntil);
        const erta = ready + f.taxiOut + f.ete;
        if (f.erta0 == null) f.erta0 = f.s_dep + f.exog + f.taxiOut + f.ete;
        f.erta = erta;
        // frozen: the flight is about to push for a slot it can still make
        const pushAt = f.edct != null ? f.edct - f.taxiOut : null;
        if (f.controlled && f.cta != null && pushAt != null && pushAt >= t - P.gdp.edctWindowMin - 1 && pushAt - t < S.planning.frozenMin && f.r.ready != null && f.r.ready <= pushAt + P.gdp.edctWindowMin && !f.r.released) { occ.push({ t: f.cta, f }); continue; }
        // in the program: arriving inside the program window as now estimated, or already controlled
        const inWin = f.wasControlled || (erta >= prog.start && erta <= prog.end);
        if (!inWin) { if (erta >= prog.start && erta <= prog.end + S.planning.slotHorizonAfterMin) occ.push({ t: erta, f, unc: true }); continue; }
        let why = null;
        if (!inScope(f)) why = f.intl ? "international" : f.offshore ? "Hawaii or Alaska" : "outside scope";
        else if (prog.exemptMode === "time" && !f.wasControlled && f.s_dep <= prog.issueT + prog.exemptWithinMin) why = "departing soon after issue";
        if (why) { f.exempt = why; occ.push({ t: erta, f }); continue; }
        f.controlled = true; f.wasControlled = true; f.exempt = null;
        movable.push(f);
      }
      for (const b of bg) if (b.t >= Math.max(prog.start, t)) occ.push({ t: b.t, bg: true });
      occ.sort((a, b) => a.t - b.t);
      const placeOcc = () => {
        for (const o of occ) {
          let i = lowerBound(slots, o.t);
          while (i < slots.length && slots[i].by) i++;
          if (i < slots.length) slots[i].by = o.f ? o.f.id : "bg";
        }
      };
      featureScores(ctx, movable, P, opts);
      let assign;
      if (mode === "compress") assign = compress(t, slots, movable, placeOcc);
      else { placeOcc(); assign = ALLOCATORS[scheme](movable, slots.filter(x => !x.by && x.t >= t + S.planning.minLeadMin), P, ctx); }
      for (const f of movable) {
        const st = assign.has(f.id) ? assign.get(f.id) : f.erta;
        f.cta = st;
        f.edct = st - f.ete; // a wheels-off time, from the planned en-route time
        f.gdpDelay = Math.max(0, st - f.erta);   // assigned delay beyond the earliest it could land, as planned
        f.ctaHistory.push([t, st, reason]);
        f.r.released = false;
        if (f.r.gate == null && f.r.ready != null) schedulePush(f);
      }
      log.push({ t, type: "plan", reason, mode: mode || "full", controlled: movable.length });
    }

    function applyTmi(t, e) {
      if (e.type === "gdp") {
        Object.assign(prog, { active: true, issued: true, cancelled: false, start: e.start, end: e.end, rates: e.rates, postRate: e.postRate,
          scopeNm: e.scopeNm ?? null, scopeCenters: e.scopeCenters || null, include: e.include || [], exemptMode: e.exempt || "status",
          exemptWithinMin: e.exemptWithinMin || 0, issueT: prog.issueT ?? t, label: e.label || "" });
        prog.gs = null;
        for (const f of inbound) if (f.r.holdUntil > t) f.r.holdUntil = -Infinity;
        replan(t, e.label || "program");
      } else if (e.type === "gs") {
        prog.gs = { start: e.start, end: e.end };
        for (const f of inbound) {
          if (f.r.off != null || f.cxl) continue;
          const c = f.center;
          if (e.centers && !(c && e.centers.includes(c))) continue;
          f.r.holdUntil = e.end;
          if (f.r.gate == null && f.r.plannedGate != null && f.r.plannedGate < e.end) schedulePush(f);
        }
        log.push({ t, type: "gs", end: e.end });
      } else if (e.type === "cnx") {
        prog.cancelled = true; prog.active = false;
        for (const f of inbound) {
          f.r.holdUntil = -Infinity;
          if (f.r.gate == null) f.edct = null;
          if (f.controlled && f.r.gate == null && f.r.ready != null && f.r.plannedGate > t) {
            f.r.released = true;
            const g2 = Math.max(t + P.gdp.releaseResponseMin, f.r.ready); f.r.plannedGate = g2; push(g2, { type: "gate", f, g: g2 });
          }
        }
        log.push({ t, type: "cnx" });
      }
    }

    for (let t = T0; t <= T1; t++) {
      const list = ev.get(t) || [];
      // planning events first
      for (const e of list) if (e.type === "tmi") applyTmi(t, e.e);
      for (const e of list) if (e.type === "compress" && prog.active && !prog.cancelled) replan(t, "compression", "compress");
      for (const e of list) {
        if (e.type === "gate") {
          const f = e.f;
          if (f.r.gate != null || f.cxl || Math.abs(e.g - f.r.plannedGate) > 1e-6) continue;
          f.r.gate = t; f.r.gateHold = Math.max(0, t - f.r.ready);
          const taxi = Math.max(5, f.taxiOut + f.rnd.taxi);
          if (f.org === hub) push(t + taxi, { type: "rwyq", f });
          else { f.r.off = t + taxi; push(f.r.off + f.ete * f.rnd.ete, { type: "fix", f }); }
        } else if (e.type === "rwyq") depQ.push({ f: e.f, t });
        else if (e.type === "fix") {
          if (e.bg) { arrQ.push({ bg: e.bg, t: e.bg.t }); continue; }
          const f = e.f; f.r.fix = t;
          if (f.dst === hub) arrQ.push({ f, t }); else land(f, t);
        } else if (e.type === "refix") { const f = e.f; arrQ.push({ f, t, div: true }); }
      }
      // arrivals runway
      const seg = segmentAt(S.capacity.arrival, t);
      arrTokens = Math.min(arrTokens + seg.rate * capNoise(t) / 60, P.runway.burst);
      arrQ.sort((a, b) => a.t - b.t);
      // diversions: fuel limit on airborne holding
      for (let i = arrQ.length - 1; i >= 0; i--) {
        const q = arrQ[i];
        if (q.bg || q.div) continue;
        if (t - q.t > P.diversion.maxHoldMin) {
          arrQ.splice(i, 1); const f = q.f;
          f.r.diverted = true; f.r.hold = t - q.t; diversions.push({ t, id: f.id });
          push(t + P.diversion.groundMin + P.diversion.returnFlightMin, { type: "refix", f });
        }
      }
      while (arrQ.length && arrQ[0].t <= t && arrTokens >= 1) {
        const q = arrQ.shift(); arrTokens -= 1;
        if (q.bg) { landings.push({ t, bg: true }); continue; }
        if (!q.div) q.f.r.hold = t - q.f.r.fix;
        land(q.f, t); landings.push({ t, id: q.f.id });
      }
      if (!arrQ.length) arrTokens = Math.min(arrTokens, 1);
      // departures runway
      depTokens = Math.min(depTokens + rateAt(S.capacity.departure, t) * capNoise(t + 7) / 60, P.runway.burst);
      while (depQ.length && depQ[0].t <= t && depTokens >= 1) {
        const q = depQ.shift(); depTokens -= 1;
        q.f.r.depQueue = t - q.t; q.f.r.off = t;
        push(t + q.f.ete * q.f.rnd.ete, { type: "fix", f: q.f });
      }
      if (!depQ.length) depTokens = Math.min(depTokens, 1);
    }
    function land(f, t) {
      f.r.on = t; f.r.in = t + f.taxiIn;
      const nx = f.next != null ? byId.get(f.next) : null;
      if (nx && driven.has(nx.id) && !nx.cxl) setReady(nx, Math.max(nx.s_dep + nx.exog, f.r.in + nx.minTurn));
      else if (nx && nx.cxl && nx.next != null) {
        // the airline cancelled the next leg: the aircraft sits until the leg after it
        const n2 = byId.get(nx.next);
        if (n2 && driven.has(n2.id) && !n2.cxl && n2.org === f.dst) setReady(n2, Math.max(n2.s_dep + n2.exog, f.r.in + n2.minTurn));
      }
    }
    // first driven legs whose aircraft never arrived in the window are started from schedule
    return { landings, diversions, log, background: bg };
  }

  /* ---------- 5. passengers ---------- */
  function score(ctx, P, S) {
    const { F, byId, conns, hub } = ctx;
    const K = P.connections, v = P.costs;
    const arrDelay = f => (f.r.in == null || f.s_arr == null) ? null : Math.max(0, f.r.in - f.s_arr);
    const out = { paxMin: 0, paxMinLocal: 0, paxMinConnect: 0, paxMinDownstream: 0, paxMinCancelled: 0, misconnectPax: 0, strandedPax: 0,
      rebookedPax: 0, diverted: 0, gateHoldMin: 0, airborneHoldMin: 0, gateHoldCost: 0, airborneHoldCost: 0, cost: {}, byCarrier: {}, misByFlight: {} };
    const add = (c, k, x) => { const b = out.byCarrier[c] || (out.byCarrier[c] = { paxMin: 0, misconnectPax: 0, flights: 0, gdpDelay: 0, controlled: 0 }); b[k] += x; };

    // seats left on each flight that operated (booked passengers take theirs first)
    const seatsLeft = new Map();
    for (const f of F) if (!f.cxl && f.r.gate != null) seatsLeft.set(f.id, Math.max(0, Math.floor(f.seats * P.rebooking.sellableShare) - f.pax));
    const outByDest = new Map();
    for (const f of F) if (f.org === hub && !f.cxl && f.r.gate != null) { const k = f.fam + ">" + f.dst; (outByDest.get(k) || outByDest.set(k, []).get(k)).push(f); }
    for (const a of outByDest.values()) a.sort((x, y) => x.r.gate - y.r.gate);
    const byRoute = new Map();
    for (const f of F) if (!f.cxl && f.r.gate != null) { const k = f.fam + ":" + f.org + ">" + f.dst; (byRoute.get(k) || byRoute.set(k, []).get(k)).push(f); }
    for (const a of byRoute.values()) a.sort((x, y) => x.r.gate - y.r.gate);

    // overnight stranding: first flight next morning on the same route, or a fixed penalty
    const stranded = (schedArr) => Math.max(P.rebooking.overnightMinDelayMin, (24 * 60 + P.rebooking.nextMorningMin) - schedArr);

    const connIn = new Map(), connOut = new Map();
    for (const c of conns) { connIn.set(c.to, (connIn.get(c.to) || 0) + c.n); connOut.set(c.from, (connOut.get(c.from) || 0) + c.n); }

    for (const f of F) {
      if (f.cxl || f.r.in == null) continue;
      if (!(f.core || ctx.driven.has(f.id))) continue;
      const d = arrDelay(f);
      const local = Math.max(0, f.pax - (f.dst === hub ? (connOut.get(f.id) || 0) : 0));
      const joined = f.org === hub ? (connIn.get(f.id) || 0) : 0;
      const ending = Math.max(0, local - joined);
      const pm = ending * d;
      out.paxMin += pm; if (f.core) out.paxMinLocal += pm; else out.paxMinDownstream += pm;
      add(f.mkt, "paxMin", pm); if (f.core) add(f.mkt, "flights", 1);
      out.gateHoldMin += f.r.gateHold || 0; out.airborneHoldMin += f.r.hold || 0;
      out.gateHoldCost += (f.r.gateHold || 0) * v.airlineGroundPerMin[f.cls];
      out.airborneHoldCost += (f.r.hold || 0) * v.airlineAirbornePerMin[f.cls];
      if (f.r.diverted) out.diverted++;
      if (f.controlled) { add(f.mkt, "gdpDelay", f.gdpDelay); add(f.mkt, "controlled", 1); }
    }

    // disrupted passengers, earliest first, compete for the same empty seats
    const groups = [];
    for (const c of conns) {
      const a = byId.get(c.from), b = byId.get(c.to);
      if (!a || !b || a.cxl) continue;            // handled with the cancelled flight
      if (a.r.in == null) continue;
      if (b.cxl) { groups.push({ n: c.n, fam: b.fam, dst: b.dst, avail: a.r.in + K.mctSellMin, schedArr: b.s_arr, kind: "conn", from: a.id }); continue; }
      if (b.r.gate == null) continue;
      if (a.r.in + K.misconnectBelowMin <= b.r.gate) {
        const d = Math.max(0, b.r.in - b.s_arr); out.paxMin += c.n * d; out.paxMinConnect += c.n * d; add(a.mkt, "paxMin", c.n * d); continue;
      }
      out.misconnectPax += c.n; add(a.mkt, "misconnectPax", c.n); out.misByFlight[a.id] = (out.misByFlight[a.id] || 0) + c.n;
      groups.push({ n: c.n, fam: b.fam, dst: b.dst, avail: a.r.in + K.mctSellMin, schedArr: b.s_arr, kind: "conn", skip: b.id, from: a.id });
    }
    for (const f of F) {
      if (!f.cxl || !(f.core)) continue;
      const pax = f.pax - (f.dst === hub ? 0 : 0);
      groups.push({ n: pax, fam: f.fam, org: f.org, dst: f.dst, avail: f.s_dep, schedArr: f.s_arr, kind: "cxl" });
    }
    groups.sort((a, b) => a.avail - b.avail);
    for (const g of groups) {
      let left = g.n, pm = 0;
      const pool = g.kind === "cxl" ? (byRoute.get(g.fam + ":" + g.org + ">" + g.dst) || []) : (outByDest.get(g.fam + ">" + g.dst) || []);
      for (const x of pool) {
        if (left <= 1e-9) break;
        if (x.id === g.skip || x.r.gate < g.avail) continue;
        const s = seatsLeft.get(x.id) || 0; if (s <= 0) continue;
        const take = Math.min(s, left); seatsLeft.set(x.id, s - take); left -= take;
        pm += take * (Math.max(0, x.r.in - g.schedArr) + P.rebooking.handlingMin);
        out.rebookedPax += take;
      }
      if (left > 1e-9) { pm += left * stranded(g.schedArr); out.strandedPax += left; }
      out.paxMin += pm;
      if (g.kind === "cxl") out.paxMinCancelled += pm; else { out.paxMinConnect += pm; const a = byId.get(g.from); if (a) add(a.mkt, "paxMin", pm); }
    }

    out.cost.passengerTime = out.paxMin / 60 * v.paxValuePerHour;
    out.cost.airlineGround = out.gateHoldCost;
    out.cost.airlineAirborne = out.airborneHoldCost;
    out.cost.misconnect = out.misconnectPax * v.misconnectPerPax;
    out.cost.diversion = out.diverted * v.diversionPerFlight;
    out.cost.overnight = out.strandedPax * v.overnightPerPax;
    out.cost.total = out.cost.passengerTime + out.cost.airlineGround + out.cost.airlineAirborne + out.cost.misconnect + out.cost.diversion + out.cost.overnight;
    return out;
  }

  /* ---------- top level ---------- */
  function run(caseData, P, S, scheme, opts) {
    const ctx = prepare(caseData, P, S);
    const sim = simulate(ctx, P, S, scheme, opts || {});
    const metrics = score(ctx, P, S);
    const controlled = ctx.F.filter(f => f.wasControlled);
    return { scheme, ctx, sim, metrics, controlled };
  }

  const API = { run, prepare, simulate, score, rateAt, segmentAt, gcNm, hungarian, ALLOCATORS, mulberry, hash };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPSim = API;
})(typeof window !== "undefined" ? window : globalThis);
