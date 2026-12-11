/* In-browser extraction jobs for BTS TranStats (run inside a transtats.bts.gov tab,
   e.g. through page.evaluate). The workspace cannot reach transtats.bts.gov, so the
   files are downloaded and filtered in the browser on Shu's laptop, then saved to a
   folder there and staged into the workspace.

   1. onTime(): On-Time Marketing Carrier, Nov 2024 -> rows for 20-22 Nov: every SFO
      flight plus every leg of each aircraft that touched SFO.   (done 11 Dec 2026)
   2. db1b(): DB1B Market Q4 2024 -> passengers by org->SFO->dst itinerary and the
      org->SFO segment totals, for ticket-based connection shares.
   Each job stores its CSV on window.__out[name]; save() downloads it as a file. */
window.__out = window.__out || {};

async function unzipFirstCsv(url, onLine) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const dv = new DataView(buf.buffer);
  let e = buf.length - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true); let ent = null;
  for (let i = 0; i < n; i++) {
    const csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.slice(p + 46, p + 46 + nl));
    if (/\.csv$/i.test(name)) ent = { csize, lho, name };
    p += 46 + nl + xl + cl;
  }
  const lnl = dv.getUint16(ent.lho + 26, true), lxl = dv.getUint16(ent.lho + 28, true), start = ent.lho + 30 + lnl + lxl;
  const rd = new Blob([buf.slice(start, start + ent.csize)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader();
  let rest = '', header = null;
  for (;;) { const { value, done } = await rd.read(); if (done) break; const ls = (rest + value).split('\n'); rest = ls.pop(); for (const l of ls) { if (header === null) { header = l; continue; } onLine(l, header); } }
  if (rest) onLine(rest, header);
  return header;
}
const splitCSV = ln => { const o = []; let c = '', q = false; for (let i = 0; i < ln.length; i++) { const ch = ln[i]; if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };

async function onTime() {
  const keep = [3,6,10,15,18,19,23,32,38,39,40,45,46,47,48,49,50,51,56,57,58,59,60,61,63,65,66,67,68,69,70,71,72,73,74,76,78,81,84];
  const rows = [];
  const hdr = await unzipFirstCsv('https://www.transtats.bts.gov/PREZIP/On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018_2024_11.zip',
    l => { const d = +l.split(',', 4)[3]; if (d >= 19 && d <= 23) rows.push(splitCSV(l)); });
  const names = hdr.split(',').map(c => c.replace(/"/g, ''));
  const tails = new Set(); for (const r of rows) { const d = +r[3]; if (d >= 20 && d <= 22 && (r[23] === 'SFO' || r[32] === 'SFO') && r[18]) tails.add(r[18]); }
  const sel = rows.filter(r => { const d = +r[3]; return d >= 20 && d <= 22 && (r[23] === 'SFO' || r[32] === 'SFO' || (r[18] && tails.has(r[18]))); });
  window.__out['sfo_ontime_20241120_22.csv'] = keep.map(i => names[i]).join(',') + '\n' + sel.map(r => keep.map(i => r[i].replace(/\.00$/, '')).join(',')).join('\n') + '\n';
  return sel.length;
}

async function db1b() {
  // AirportGroup like "ORD:SFO:HNL"; Passengers per row; RPCarrier = reporting carrier
  const conn = new Map(), seg = new Map(); let iAG = -1, iP = -1, iC = -1;
  await unzipFirstCsv('https://www.transtats.bts.gov/PREZIP/Origin_and_Destination_Survey_DB1BMarket_2024_4.zip', (l, h) => {
    if (iAG < 0) { const n = h.split(',').map(c => c.replace(/"/g, '')); iAG = n.indexOf('AirportGroup'); iP = n.indexOf('Passengers'); iC = n.indexOf('TkCarrier'); }
    if (!l.includes('SFO')) return;
    const r = splitCSV(l), ag = r[iAG].split(':'), pax = +r[iP], car = r[iC];
    for (let i = 0; i + 1 < ag.length; i++) if (ag[i + 1] === 'SFO') {
      const ks = car + ',' + ag[i]; seg.set(ks, (seg.get(ks) || 0) + pax);
      if (i + 2 < ag.length) { const k = car + ',' + ag[i] + ',' + ag[i + 2]; conn.set(k, (conn.get(k) || 0) + pax); }
    }
  });
  window.__out['db1b_q4_2024_sfo_connect.csv'] = 'carrier,org,dst,passengers\n' + [...conn].map(([k, v]) => k + ',' + v).join('\n') + '\n';
  window.__out['db1b_q4_2024_sfo_inbound.csv'] = 'carrier,org,passengers\n' + [...seg].map(([k, v]) => k + ',' + v).join('\n') + '\n';
  return [conn.size, seg.size];
}

function save(name) {   // asks the browser to download window.__out[name] as a file
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([window.__out[name]], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
