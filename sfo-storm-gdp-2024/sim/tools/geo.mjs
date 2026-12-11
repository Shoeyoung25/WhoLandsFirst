// US outline and airport positions on an Albers USA projection.
// Usage (from sim/tools): node geo.mjs <case.json> <geo.json>
import fs from 'fs';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import * as simp from 'topojson-simplify';
const [, , CASE = '../../data/build/case.json', OUT = '../../data/build/geo.json'] = process.argv;
const us = JSON.parse(fs.readFileSync('node_modules/us-atlas/states-10m.json'));
const pre = simp.presimplify(us);
const s = simp.simplify(pre, simp.quantile(pre, 0.06));
const proj = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const path = geoPath(proj);
const nation = path(topojson.feature(s, s.objects.nation)).replace(/(\.\d)\d+/g, '$1');
const states = path(topojson.mesh(s, s.objects.states, (a, b) => a !== b)).replace(/(\.\d)\d+/g, '$1');
const caseData = JSON.parse(fs.readFileSync(CASE));
const ap = {};
for (const [k, a] of Object.entries(caseData.airports)) { const p = proj([a.lon, a.lat]); ap[k] = p ? [+p[0].toFixed(1), +p[1].toFixed(1)] : null; }
fs.writeFileSync(OUT, JSON.stringify({ w: 975, h: 610, nation, states, ap }));
console.log('nation', nation.length, 'states', states.length, 'airports', Object.keys(ap).length, 'off-map', Object.entries(ap).filter(([k, v]) => !v).map(([k]) => k).join(' '));
