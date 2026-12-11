/* =====================================================================
   SFO ground delay program simulator: engine
   ---------------------------------------------------------------------
   Pure functions, no DOM. Runs in the browser and in Node (for tests).

   Time unit everywhere: minutes after 00:00 PDT on the case day.

   Pipeline (one run = one allocation scheme):
     1. prepare()     derive per-flight quantities from the case data
                      and the parameter set (seats, pax, en-route time,
                      scope, exemption, connections, rotations)
     2. planGDP()     build arrival slots from the advisory, exempt
                      flights take theirs first, the chosen allocator
                      hands out the rest, EDCTs are computed
     3. simulate()    minute-by-minute physical replay: gate holds,
                      taxi, en route, SFO arrival and departure runway
                      queues with weather-driven capacity, turnarounds,
                      downstream legs, GDP cancellation release
     4. score()       passenger outcomes (local, connecting, downstream),
                      missed connections and re-accommodation, costs
   ===================================================================== */
(function (root) {
  "use strict";

  /* ---------- small utilities ---------- */
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const R_EARTH_NM = 3440.065;
  function gcNm(a, b) {
    const toR = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) ** 2;
    return 2 * R_EARTH_NM * Math.asin(Math.sqrt(s));
  }
  function median(xs) {
    if (!xs.length) return null;
    const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* ---------- 1. weather and capacity model ---------- */
  // Ceiling (ft) at time t from the METAR timeline (step function).
  function ceilingAt(weather, t) {
    let c = null;
    for (const ob of weather.obs) { if (ob.t <= t) c = ob.ceiling; else break; }
    return c == null ? 99999 : c;
  }
  // Paired (side-by-side) approaches available at time t?
  // A low ceiling degrades capacity at once; a clear report restores it
  // after a reconfiguration lag, and (optionally) only if the next report
  // is also clear, which filters brief breaks in the deck.
  function pairedAt(P, weather, t) {
    const cap = P.capacity, obs = weather.obs;
    let state = null, stateT = -Infinity;
    for (let i = 0; i < obs.length; i++) {
      const ok = obs[i].ceiling >= cap.pairedApproachCeilingFt;
      const confirmed = ok && (!cap.clearRequiresNextObClear || i === obs.length - 1 || obs[i + 1].ceiling >= cap.pairedApproachCeilingFt);
      const tt = confirmed ? obs[i].t + cap.clearTransitionLagMin : obs[i].t;
      if (tt <= t && tt >= stateT) { state = confirmed; stateT = tt; }
    }
    return state == null ? true : state;
  }
  // Arrival acceptance rate (per hour) actually available at time t.
  function arrivalRate(P, weather, t) {
    const cap = P.capacity;
    return pairedAt(P, weather, t) ? cap.aarPaired : cap.aarSingleStream;
  }
  function departureRate(P, weather, t) { return P.capacity.adr; }

  /* ---------- 2. preparation ---------- */
  function prepare(caseData, P) {
    const hub = caseData.hub;
    const ap = caseData.airports;
    const H = ap[hub];
    const F = caseData.flights.map(f => Object.assign({}, f));
    const byId = new Map(F.map(f => [f.id, f]));

    // en-route time model: each flight's own observed air time if it is
    // not an SFO arrival in the disturbed period; otherwise the median
    // air time on that origin-destination pair among undisturbed flights,
    // falling back to a linear fit on distance from the same day.
    const undisturbed = f => f.air != null && !(f.dst === hub && f.a_arr != null && f.a_arr > P.ete.disturbedFrom && f.a_arr < P.ete.disturbedTo);
    const routeAir = new Map();
    for (const f of F) if (undisturbed(f)) {
      const k = f.org + ">" + f.dst;
      (routeAir.get(k) || routeAir.set(k, []).get(k)).push(f.air);
    }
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

    // seats, load factor, passengers, aircraft class
    for (const f of F) {
      const seatsDefault = (P.seatsByOperator[f.op] || P.seatsByOperator._default);
      f.seats = f.seats || seatsDefault;
      f.lf = f.lf || (P.loadFactor[f.mkt] || P.loadFactor._default);
      f.pax = Math.round(f.seats * f.lf);
      f.cls = f.seats <= P.classes.regionalMaxSeats ? "regional" : f.seats >= P.classes.widebodyMinSeats ? "widebody" : "narrowbody";
      f.minTurn = P.minTurn[f.cls];
      f.exog = exogenousDelay(f, P);
    }

    // GDP scope: great-circle distance from origin to the hub
    for (const f of F) {
      const o = ap[f.org];
      f.distNm = o && o.lat != null ? gcNm(o, H) : null;
      f.intl = o && o.country && o.country !== "US";
    }

    // connections at the hub (estimated): see buildConnections
    const conns = buildConnections(F, hub, P);

    // downstream exposure: chain of later legs flown by the same aircraft
    for (const f of F) f.downstream = [];
    for (const f of F) {
      let cur = f, slack = 0;
      while (cur.next != null && byId.has(cur.next)) {
        const nx = byId.get(cur.next);
        slack += Math.max(0, nx.s_dep - cur.s_arr - P.taxi.inNominal - cur.minTurn);
        f.downstream.push({ id: nx.id, slack, pax: nx.pax });
        cur = nx;
      }
    }
    return { F, byId, conns, hub, airports: ap };
  }

  function exogenousDelay(f, P) {
    // Delay the flight would have had anyway, from causes outside the
    // GDP (carrier and security), as reported by the airline to BTS.
    if (!P.exogenous.useReportedCarrierDelay) return 0;
    return (f.dly_carrier || 0) + (f.dly_security || 0);
  }

  function linearFit(pts) {
    const n = pts.length;
    if (n < 2) return { a: 20, b: 0.12 };
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return { a: (sy - b * sx) / n, b };
  }

  /* Connecting passengers: each inbound hub flight sends a share of its
     passengers onward on same-family outbound flights that leave between
     MCT and maxConnect after its scheduled arrival, split in proportion
     to outbound seats. Deterministic, so every scheme sees identical
     passengers. */
  function buildConnections(F, hub, P) {
    const fam = f => P.families[f.mkt] || f.mkt;
    const out = F.filter(f => f.org === hub && !f.cxl);
    const bundles = [];
    for (const a of F) {
      if (a.dst !== hub || a.cxl) continue;
      const share = P.connections.share[fam(a)] ?? P.connections.share._default;
      const nConn = a.pax * share;
      if (nConn < 0.5) continue;
      const cands = out.filter(b => fam(b) === fam(a) && b.dst !== a.org &&
        b.s_dep - a.s_arr >= P.connections.mctSellMin && b.s_dep - a.s_arr <= P.connections.maxConnectMin);
      const w = cands.reduce((s, b) => s + b.seats * connTimeWeight(b.s_dep - a.s_arr, P), 0);
      if (!w) continue;
      for (const b of cands) {
        const n = nConn * b.seats * connTimeWeight(b.s_dep - a.s_arr, P) / w;
        // slack = how much inbound delay this connection survives if the outbound leaves on time
        if (n > 0.05) bundles.push({ from: a.id, to: b.id, n, schedSlack: b.s_dep - a.s_arr - P.connections.misconnectBelowMin });
      }
    }
    return bundles;
  }
  // Passengers prefer shorter connections: weight decays with layover.
  function connTimeWeight(layover, P) { return Math.exp(-(layover - P.connections.mctSellMin) / P.connections.layoverDecayMin); }

  /* ---------- 3. GDP planning ---------- */
  function planGDP(ctx, P, weather, scheme, opts) {
    const { F, hub } = ctx;
    const g = P.gdp;
    const issue = g.issueAt;
    const inbound = F.filter(f => f.dst === hub && !f.cxl && f.s_arr != null);

    // earliest runway time of arrival, from the filed schedule
    for (const f of inbound) f.erta = f.s_dep + P.taxi.outNominal + f.ete;

    const inProgram = f => g.enabled !== false && f.erta >= g.start && f.erta <= g.end;
    const exemptReason = f => {
      if (f.s_dep + P.taxi.outNominal <= issue) return "airborne at issue";
      if (f.s_dep <= issue + g.exemptDepartingWithinMin) return "departing soon after issue";
      if (f.intl && !g.includeAirports.includes(f.org)) return "international";
      if (f.distNm == null || f.distNm > g.scopeNm) {
        if (!g.includeAirports.includes(f.org)) return "outside scope";
      }
      return null;
    };

    // slot grid: program rate inside the window, planned post-program rate after
    const slots = [];
    let t = g.start;
    while (t < g.end + g.slotHorizonAfterMin) {
      const rate = t <= g.end ? g.programRate : g.postProgramRate;
      slots.push({ t, flight: null });
      t += 60 / rate;
    }

    // background (non-reporting carriers, GA, pop-ups): occupy slots as exempt
    const bg = backgroundArrivals(P, ctx);
    const controlled = [], exempt = [];
    for (const f of inbound) {
      f.exempt = null; f.controlled = false; f.cta = null; f.edct = null; f.gdpDelay = 0;
      if (!inProgram(f)) continue;
      const why = exemptReason(f);
      if (why) { f.exempt = why; exempt.push(f); } else { f.controlled = true; controlled.push(f); }
    }
    // exempt traffic and background take the first free slot at or after their ERTA
    const occupants = exempt.map(f => ({ t: f.erta, f })).concat(bg.filter(b => b.t >= g.start && b.t <= g.end).map(b => ({ t: b.t, f: null })));
    occupants.sort((a, b) => a.t - b.t);
    for (const o of occupants) {
      const s = slots.find(s => !s.flight && s.t >= o.t - 0.001);
      if (s) s.flight = o.f ? o.f.id : "bg";
    }

    // features for the weighted scheme and cost model
    computeFeatures(ctx, controlled, P, opts);

    const alloc = ALLOCATORS[scheme];
    if (!alloc) throw new Error("unknown scheme " + scheme);
    const free = slots.filter(s => !s.flight);
    const assign = alloc(controlled, free, P, ctx);
    for (const f of controlled) {
      const st = assign.get(f.id);
      f.cta = st != null ? st : f.erta;
      f.gdpDelay = Math.max(0, f.cta - f.erta);
      f.edct = f.cta - f.ete - P.taxi.outNominal;
    }
    return { slots, controlled, exempt, background: bg };
  }

  /* Background arrivals not in the BTS file. Profile is per hour of day
     (count), spread evenly within the hour. */
  function backgroundArrivals(P, ctx) {
    const out = [];
    const prof = P.background.arrivalsPerHour || {};
    for (const [h, n] of Object.entries(prof)) {
      for (let i = 0; i < n; i++) out.push({ t: +h * 60 + (i + 0.5) * 60 / n });
    }
    return out;
  }

  function computeFeatures(ctx, controlled, P, opts) {
    const special = (opts && opts.special) || new Set();
    const tau = P.weighted.tightnessTauMin;
    const conns = ctx.conns;
    const byFrom = new Map();
    for (const c of conns) (byFrom.get(c.from) || byFrom.set(c.from, []).get(c.from)).push(c);
    for (const f of controlled) {
      const cs = byFrom.get(f.id) || [];
      f.connPax = cs.reduce((s, c) => s + c.n, 0);
      f.feat = {
        special: special.has(f.id) ? 1 : 0,
        connRisk: cs.reduce((s, c) => s + c.n * Math.exp(-Math.max(0, c.schedSlack) / tau), 0),
        downstream: f.downstream.reduce((s, d) => s + d.pax * Math.exp(-d.slack / tau), 0),
        pax: f.pax,
      };
    }
    // normalise each feature to 0..1 across the controlled set
    for (const k of ["connRisk", "downstream", "pax"]) {
      const mx = Math.max(1e-9, ...controlled.map(f => f.feat[k]));
      for (const f of controlled) f.feat[k + "N"] = f.feat[k] / mx;
    }
  }

  /* ---------- allocators ---------- */
  const ALLOCATORS = {
    /* Ration by schedule: flights in original scheduled-arrival order,
       each takes the earliest free slot at or after its ERTA. */
    rbs(flights, free, P) {
      const order = flights.slice().sort((a, b) => a.s_arr - b.s_arr || a.id - b.id);
      const taken = new Set(), res = new Map();
      for (const f of order) {
        const s = free.find(s => !taken.has(s) && s.t >= f.erta - 0.001);
        if (s) { taken.add(s); res.set(f.id, s.t); }
      }
      return res;
    },

    /* Weighted priority (Shu's scheme): walk the slots in time order; each
       slot goes to the eligible flight (ERTA <= slot) with the highest
       score. Score = sum of weighted, normalised features plus an aging
       term that grows with time already waited (schedule-order fallback). */
    weighted(flights, free, P) {
      const w = P.weighted.weights;
      const left = new Set(flights);
      const res = new Map();
      for (const s of free) {
        let best = null, bestScore = -Infinity;
        for (const f of left) {
          if (f.erta > s.t + 0.001) continue;
          const waited = (s.t - f.erta) / P.weighted.agingHorizonMin;
          const score = w.special * f.feat.special + w.connections * f.feat.connRiskN +
            w.downstream * f.feat.downstreamN + w.passengers * f.feat.paxN +
            w.schedule * Math.min(1, waited);
          if (score > bestScore + 1e-12 || (Math.abs(score - bestScore) <= 1e-12 && best && f.s_arr < best.s_arr)) { best = f; bestScore = score; }
        }
        if (best) { res.set(best.id, s.t); left.delete(best); }
        if (!left.size) break;
      }
      return res;
    },

    /* Cost-optimal benchmark: minimum-cost assignment of flights to slots
       under the cost model, solved exactly (Hungarian algorithm). */
    optimal(flights, free, P, ctx) {
      const n = flights.length, m = free.length;
      if (!n) return new Map();
      const BIG = 1e12;
      const C = flights.map(f => free.map(s => s.t < f.erta - 0.001 ? BIG : expectedCost(f, s.t - f.erta, P, ctx)));
      const col = hungarian(C, n, m);
      const res = new Map();
      flights.forEach((f, i) => { if (col[i] >= 0 && C[i][col[i]] < BIG) res.set(f.id, free[col[i]].t); });
      return res;
    },
  };

  // Expected cost ($) of delaying flight f by d minutes at planning time.
  function expectedCost(f, d, P, ctx) {
    const v = P.costs;
    let c = f.pax * v.paxValuePerHour / 60 * d + v.airlineGroundPerMin[f.cls] * d;
    for (const b of (ctx.connsByFrom.get(f.id) || [])) if (d > b.schedSlack) c += b.n * (v.misconnectPerPax + v.paxValuePerHour / 60 * P.connections.reaccomDefaultMin);
    for (const ds of f.downstream) c += ds.pax * v.paxValuePerHour / 60 * Math.max(0, d - ds.slack);
    return c;
  }

  // Hungarian algorithm for an n x m cost matrix (n <= m). Returns row->col.
  function hungarian(C, n, m) {
    const INF = 1e18, u = new Float64Array(n + 1), v = new Float64Array(m + 1);
    const p = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0;
      const minv = new Float64Array(m + 1).fill(INF), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1; const i0 = p[j0]; let delta = INF, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cur = C[i0 - 1][j - 1] - u[i0] - v[j];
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

  /* ---------- 4. physical simulation ---------- */
  function simulate(ctx, plan, P, weather) {
    const { F, byId, hub } = ctx;
    const g = P.gdp;
    const T0 = P.sim.startMin, T1 = P.sim.endMin;
    const ev = new Map();                     // minute -> [events]
    const push = (t, e) => { const k = Math.max(T0, Math.ceil(t)); (ev.get(k) || ev.set(k, []).get(k)).push(e); };

    for (const f of F) {
      f.r = { ready: null, gate: null, off: null, fix: null, on: null, in: null, hold: 0, gateHold: 0, depQueue: 0, released: false };
    }
    // a leg is "driven" (simulated) if it is a hub leg or downstream of one;
    // legs before the hub in the rotation replay their observed times.
    const driven = new Set();
    for (const f of F) if (f.core) { let c = f; while (c) { driven.add(c.id); c = c.next != null ? byId.get(c.next) : null; } }
    for (const f of F) {
      if (f.cxl) continue;
      if (!driven.has(f.id)) {
        // replayed leg: observed times
        if (f.a_dep == null || f.a_arr == null) continue;
        f.r.gate = f.a_dep; f.r.off = f.a_dep + f.taxiOut; f.r.on = f.a_arr - f.taxiIn; f.r.in = f.a_arr; f.r.replayed = true;
        continue;
      }
      const prev = f.prev != null ? byId.get(f.prev) : null;
      if (!prev || !driven.has(prev.id)) {
        // first driven leg: ready from schedule plus exogenous delay, but not
        // before the observed arrival of a replayed previous leg
        let ready = f.s_dep + f.exog;
        if (prev && prev.r.in != null) ready = Math.max(ready, prev.r.in + f.minTurn);
        scheduleGate(f, ready);
      }
    }
    function scheduleGate(f, ready) {
      f.r.ready = ready;
      let gate = ready;
      if (f.controlled && f.edct != null) gate = Math.max(ready, f.edct);
      f.r.plannedGate = gate;
      push(gate, { type: "gate", f });
    }

    const arrQ = [], depQ = [];
    let arrTokens = 0, depTokens = 0;
    const bg = plan.background.map(b => ({ fixT: b.t - 0.0001, bg: true }));
    for (const b of bg) push(b.fixT, { type: "fix", bg: b });
    const landings = [];   // for charts: {t, id|bg}
    const cancelAt = g.cancelAt != null ? g.cancelAt : Infinity;
    let cancelled = false;

    for (let t = T0; t <= T1; t++) {
      // GDP cancellation releases flights still waiting for their EDCT
      if (!cancelled && t >= cancelAt) {
        cancelled = true;
        for (const f of F) if (f.controlled && f.r.gate == null && f.r.plannedGate != null && f.r.plannedGate > t) {
          f.r.released = true;
          const g2 = Math.max(t + P.gdp.releaseResponseMin, f.r.ready);
          f.r.plannedGate = g2; push(g2, { type: "gate", f });
        }
      }
      const list = ev.get(t) || [];
      for (const e of list) {
        if (e.type === "gate") {
          const f = e.f;
          if (f.r.gate != null || Math.ceil(f.r.plannedGate) !== t) continue;   // superseded
          f.r.gate = t;
          f.r.gateHold = Math.max(0, t - f.r.ready);
          if (f.org === hub) { push(t + f.taxiOut, { type: "rwyq", f }); }
          else { f.r.off = t + f.taxiOut; push(f.r.off + f.ete, { type: "fix", f }); }
        } else if (e.type === "rwyq") {
          depQ.push({ f: e.f, t });
        } else if (e.type === "fix") {
          if (e.bg) { arrQ.push({ bg: e.bg, t: e.bg.fixT }); continue; }
          const f = e.f;
          f.r.fix = t;
          if (f.dst === hub) arrQ.push({ f, t });
          else land(f, t);
        }
      }
      // runway service with weather-driven capacity (token bucket)
      arrTokens = Math.min(arrTokens + arrivalRate(P, weather, t) / 60, P.capacity.burst);
      arrQ.sort((a, b) => a.t - b.t);
      while (arrQ.length && arrQ[0].t <= t && arrTokens >= 1) {
        const q = arrQ.shift(); arrTokens -= 1;
        if (q.bg) { landings.push({ t, bg: true }); continue; }
        q.f.r.hold = t - q.f.r.fix;
        land(q.f, t); landings.push({ t, id: q.f.id });
      }
      if (!arrQ.length) arrTokens = Math.min(arrTokens, 1);
      depTokens = Math.min(depTokens + departureRate(P, weather, t) / 60, P.capacity.burst);
      while (depQ.length && depQ[0].t <= t && depTokens >= 1) {
        const q = depQ.shift(); depTokens -= 1;
        q.f.r.depQueue = t - q.t; q.f.r.off = t;
        push(t + q.f.ete, { type: "fix", f: q.f });
      }
      if (!depQ.length) depTokens = Math.min(depTokens, 1);
    }
    function land(f, t) {
      f.r.on = t; f.r.in = t + f.taxiIn;
      const nx = f.next != null ? byId.get(f.next) : null;
      if (nx && driven.has(nx.id) && !nx.cxl) scheduleGate(nx, Math.max(nx.s_dep + nx.exog, f.r.in + nx.minTurn));
    }
    return { landings };
  }

  /* ---------- 5. passenger outcomes and metrics ---------- */
  function score(ctx, P) {
    const { F, byId, conns, hub } = ctx;
    const fam = f => P.families[f.mkt] || f.mkt;
    const arrDelay = f => (f.r.in == null || f.s_arr == null) ? null : Math.max(0, f.r.in - f.s_arr);
    const out = { paxMin: 0, paxMinLocal: 0, paxMinConnect: 0, paxMinDownstream: 0, misconnectPax: 0,
      gateHoldMin: 0, airborneHoldMin: 0, gateHoldCost: 0, airborneHoldCost: 0, cost: {}, byCarrier: {}, flights: {} };

    // which outbound flights can re-accommodate a misconnected passenger
    const outByDest = new Map();
    for (const f of F) if (f.org === hub && !f.cxl && f.r.gate != null) {
      const k = fam(f) + ">" + f.dst; (outByDest.get(k) || outByDest.set(k, []).get(k)).push(f);
    }
    for (const v of outByDest.values()) v.sort((a, b) => a.r.gate - b.r.gate);

    const connIn = new Map(), connOut = new Map();
    for (const c of conns) { connIn.set(c.to, (connIn.get(c.to) || 0) + c.n); connOut.set(c.from, (connOut.get(c.from) || 0) + c.n); }

    const add = (carrier, k, v) => { const b = out.byCarrier[carrier] || (out.byCarrier[carrier] = { paxMin: 0, misconnectPax: 0, flights: 0, gdpDelay: 0, gateHold: 0 }); b[k] += v; };

    for (const f of F) {
      if (f.cxl || f.r.in == null) continue;
      const d = arrDelay(f);
      const touches = f.core || f.r.replayed !== true;
      if (!touches) continue;
      // passengers ending their trip on this leg: everyone except those
      // connecting onward at the hub
      const local = Math.max(0, f.pax - (f.dst === hub ? (connOut.get(f.id) || 0) : 0) - 0);
      // passengers who joined this leg by connecting are scored at the end
      const joined = f.org === hub ? (connIn.get(f.id) || 0) : 0;
      const ending = Math.max(0, local - joined);
      const pm = ending * d;
      out.paxMin += pm;
      if (f.core) out.paxMinLocal += pm; else out.paxMinDownstream += pm;
      add(f.mkt, "paxMin", pm);
      if (f.dst === hub || f.org === hub) add(f.mkt, "flights", 1);
      out.gateHoldMin += f.r.gateHold || 0; out.airborneHoldMin += f.r.hold || 0;
      out.gateHoldCost += (f.r.gateHold || 0) * P.costs.airlineGroundPerMin[f.cls];
      out.airborneHoldCost += (f.r.hold || 0) * P.costs.airlineAirbornePerMin[f.cls];
      if (f.controlled) { add(f.mkt, "gdpDelay", f.gdpDelay); }
      add(f.mkt, "gateHold", f.r.gateHold || 0);
      out.flights[f.id] = { arrDelay: d, gateHold: f.r.gateHold, hold: f.r.hold, gdpDelay: f.gdpDelay || 0 };
    }

    // connecting passengers: scored at their final destination
    const misByFlight = {};
    for (const c of conns) {
      const a = byId.get(c.from), b = byId.get(c.to);
      if (!a || !b || a.r.in == null || b.r.gate == null) continue;
      const made = a.r.in + P.connections.misconnectBelowMin <= b.r.gate;
      let delay;
      if (made) delay = Math.max(0, b.r.in - b.s_arr);
      else {
        out.misconnectPax += c.n; add(a.mkt, "misconnectPax", c.n);
        misByFlight[a.id] = (misByFlight[a.id] || 0) + c.n;
        // next same-family flight to the same destination after MCT
        const alts = (outByDest.get(fam(b) + ">" + b.dst) || []).filter(x => x.r.gate >= a.r.in + P.connections.mctSellMin && x.id !== b.id);
        delay = alts.length ? Math.max(0, alts[0].r.in - b.s_arr) + P.connections.reaccomSeatPenaltyMin
                            : P.connections.reaccomDefaultMin;
      }
      out.paxMin += c.n * delay; out.paxMinConnect += c.n * delay;
      add(a.mkt, "paxMin", c.n * delay);
    }
    out.misByFlight = misByFlight;

    const v = P.costs;
    out.cost.passengerTime = out.paxMin / 60 * v.paxValuePerHour;
    out.cost.airlineGround = out.gateHoldCost;
    out.cost.airlineAirborne = out.airborneHoldCost;
    out.cost.misconnect = out.misconnectPax * v.misconnectPerPax;
    out.cost.total = out.cost.passengerTime + out.cost.airlineGround + out.cost.airlineAirborne + out.cost.misconnect;
    return out;
  }

  /* ---------- top-level run ---------- */
  function run(caseData, P, weather, scheme, opts) {
    const ctx = prepare(caseData, P);
    ctx.connsByFrom = new Map();
    for (const c of ctx.conns) (ctx.connsByFrom.get(c.from) || ctx.connsByFrom.set(c.from, []).get(c.from)).push(c);
    const plan = planGDP(ctx, P, weather, scheme, opts);
    const sim = simulate(ctx, plan, P, weather);
    const metrics = score(ctx, P);
    return { scheme, ctx, plan, sim, metrics };
  }

  const API = { run, prepare, planGDP, simulate, score, arrivalRate, pairedAt, ceilingAt, gcNm, hungarian, ALLOCATORS };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPSim = API;
})(typeof window !== "undefined" ? window : globalThis);
