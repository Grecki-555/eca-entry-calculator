{
'use strict';
const E = window.ECA, M = E.prepare(window.ECA_ZONES), $ = id => document.getElementById(id);
const MAXNM = 3000, D2R = Math.PI / 180;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- state ----------
const DEF = { lat: '48 00.0 N', lon: '008 00.0 W', crs: '050', spd: '14.0', shs: '0.486', sls: '0.017', sreq: '0.10', margin: '0.5', usegps: true, sample: true,
  sys: [{ name: 'Main engine', on: true, q: '1.3', g: '0.68' }, { name: 'Auxiliary engines', on: true, q: '0.56', g: '0.53' }, { name: 'Boilers', on: false, q: '0.07', g: '0.125' }] };
let S;
try { S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('eca-calc') || '{}')); } catch (e) { S = Object.assign({}, DEF); }
if (!Array.isArray(S.sys) || S.sys.length !== 3) S.sys = DEF.sys;
const save = () => { try { localStorage.setItem('eca-calc', JSON.stringify(S)); } catch (e) {} };

['lat', 'lon', 'crs', 'spd', 'shs', 'sls', 'sreq', 'margin'].forEach(k => {
  const el = $(k); el.value = S[k];
  el.addEventListener('input', () => { S[k] = el.value; if (['lat', 'lon', 'crs', 'spd'].includes(k)) S.sample = false; save(); update(); });
});
$('usegps').checked = S.usegps;
$('usegps').addEventListener('change', e => { S.usegps = e.target.checked; save(); });

function renderSys() {
  $('sys').innerHTML = S.sys.map((s, i) => `<tr><td><input type="checkbox" data-i="${i}" data-k="on" ${s.on ? 'checked' : ''} aria-label="Use ${esc(s.name)}" style="width:22px;height:22px;min-height:0"></td>
  <td>${esc(s.name)}</td><td class="n"><input data-i="${i}" data-k="q" inputmode="decimal" value="${esc(s.q)}" aria-label="${esc(s.name)} consumption t/h"></td>
  <td class="n"><input data-i="${i}" data-k="g" inputmode="decimal" value="${esc(s.g)}" aria-label="${esc(s.name)} service system t"></td><td class="n num" id="co${i}">–</td></tr>`).join('');
}
renderSys();
$('sys').addEventListener('input', e => {
  const t = e.target, i = +t.dataset.i, k = t.dataset.k; if (isNaN(i)) return;
  S.sys[i][k] = k === 'on' ? t.checked : t.value; save(); update();
});

// ---------- formatting ----------
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
const fUTC = d => `${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} UTC`;
const tz = () => { const o = -new Date().getTimezoneOffset(), s = o < 0 ? '−' : '+', a = Math.abs(o); return 'UTC' + s + Math.floor(a / 60) + (a % 60 ? ':' + p2(a % 60) : ''); };
const fLoc = d => `${p2(d.getDate())} ${MON[d.getMonth()]} ${p2(d.getHours())}:${p2(d.getMinutes())} (${tz()})`;
function fDur(h) {
  if (!isFinite(h)) return '–';
  const m = Math.round(h * 60); if (m < 1) return 'now';
  const d = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d} d ${hh} h` : hh ? `${hh} h ${p2(mm)} min` : `${mm} min`;
}
const fNm = d => (d < 100 ? d.toFixed(1) : Math.round(d).toLocaleString('en')) + ' nm';
const f3 = n => String(Math.round(n) % 360).padStart(3, '0') + '°';
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN; };
function soxNote(z) {
  const d = new Date(z.sox + 'T00:00:00Z');
  return d > new Date() ? `0.10% S applies from ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : '';
}

// ---------- calculation ----------
let R = null;
function calc() {
  const lat = E.parseCoord(S.lat, true), lon = E.parseCoord(S.lon, false), crs = num(S.crs), spd = num(S.spd);
  $('lat').classList.toggle('bad', isNaN(lat)); $('lon').classList.toggle('bad', isNaN(lon));
  $('crs').classList.toggle('bad', !(crs >= 0 && crs <= 360)); $('spd').classList.toggle('bad', !(spd >= 0));
  if (isNaN(lat) || isNaN(lon)) return null;
  const c = crs >= 0 && crs <= 360 ? crs % 360 : null, v = spd > 0 ? spd : 0;
  const zone = E.whichZone(M, lat, lon), near = E.nearest(M, lat, lon, !!zone);
  const ev = c === null ? [] : E.crossings(M, lat, lon, c, MAXNM);
  const entry = ev.find(e => e.type === 'entry'), exit = ev.find(e => e.type === 'exit');
  // change-over
  const shs = num(S.shs), sls = num(S.sls), sreq = num(S.sreq), margin = Math.max(0, num(S.margin) || 0);
  let co = null, coErr = '';
  S.sys.forEach((s, i) => {
    const el = $('co' + i);
    if (!s.on) { el.textContent = 'off'; return; }
    const r = E.changeover(num(s.q), num(s.g), shs, sls, sreq);
    if (r.error) { el.textContent = '–'; coErr = r.error; return; }
    el.textContent = r.over ? '> 200 h' : r.hours.toFixed(1) + ' h';
    const h = r.over ? 200 : r.hours;
    if (!co || h > co.h) co = { h: h, name: s.name };
  });
  return { lat, lon, c, v, zone, near, ev, entry, exit, co, coErr, margin, now: new Date() };
}

function renderResult() {
  const r = R, el = $('result'), chip = $('chip');
  if (!r) { el.innerHTML = '<div class="label">Enter a valid position to start.</div>'; chip.textContent = '–'; chip.className = 'chip'; return; }
  chip.textContent = r.zone ? 'Inside ECA' : 'Outside ECA'; chip.className = 'chip' + (r.zone ? ' in' : '');
  const at = h => new Date(r.now.getTime() + h * 3600e3);
  const tline = (lbl, d) => `<span class="label">${lbl}</span><b>${fUTC(d)}</b><span class="label">Ship time</span><b>${fLoc(d)}</b>`;
  const posline = `<div class="label" style="margin-top:4px">${E.fmtCoord(r.lat, true)} ${E.fmtCoord(r.lon, false)} · ${r.c === null ? 'no course' : 'course ' + f3(r.c)} · ${r.v ? r.v.toFixed(1) + ' kn' : 'speed 0'}</div>`;
  let h = '';
  const nb = r.near.best, nz = M.zones[nb.z];
  const nearTxt = `<div class="row2"><span class="label">${r.zone ? 'Nearest exit boundary' : 'Nearest ECA boundary (shortest distance)'}</span><div class="sub"><b>${fNm(nb.d)}</b>, bearing ${f3(nb.brg)} · ${esc(nz.name)}${r.v ? ` · direct at ${r.v.toFixed(1)} kn: <b>${fDur(nb.d / r.v)}</b>, ${fUTC(at(nb.d / r.v))}` : ''}</div></div>`;
  if (!r.zone) {
    if (r.entry) {
      const z = r.entry.zone, hrs = r.v ? r.entry.d / r.v : NaN, note = soxNote(z);
      h += `<div class="label">ECA entry after:</div><div class="big mag">${r.v ? fDur(hrs) : fNm(r.entry.d)}</div>
      <div class="sub"><b>${esc(z.name)}</b> · ${fNm(r.entry.d)} ahead at ${E.fmtCoord(r.entry.pt[0], true)} ${E.fmtCoord(r.entry.pt[1], false)}</div>${note ? `<div class="label" style="color:var(--amber)">${note}</div>` : ''}`;
      if (r.v) h += `<div class="times">${tline('Entry', at(hrs))}</div>`;
      if (r.co && r.v) {
        const lead = r.co.h + r.margin, start = hrs - lead, late = start < 0;
        h += `<div class="co"><span class="label">Start change-over to LSFO by</span><div class="when ${late ? 'late' : ''}">${late ? 'Now: ' + fDur(-start) + ' late' : fUTC(at(start))}</div>
        ${late ? '' : `<div class="label">Ship time ${fLoc(at(start))} · in ${fDur(start)}</div>`}
        <div class="cotime">Change-over time for equipment: <b>${r.co.h.toFixed(1)} h</b></div><div class="label">${esc(r.co.name)} is slowest · plus ${r.margin.toFixed(1)} h safety margin</div></div>`;
      } else if (r.coErr) h += `<div class="co label">Change-over: ${esc(r.coErr)}</div>`;
    } else {
      h += `<div class="label">ECA entry after:</div><div class="big">None ahead</div><div class="sub">No ECA boundary within ${MAXNM.toLocaleString('en')} nm on ${r.c === null ? 'this course' : f3(r.c)}.</div>`;
    }
    h += nearTxt;
  } else {
    h += `<div class="label">You are inside</div><div class="big mag">${esc(r.zone.name)}</div>`;
    const note = soxNote(r.zone); if (note) h += `<div class="label" style="color:var(--amber)">${note}</div>`;
    if (r.exit) {
      const hrs = r.v ? r.exit.d / r.v : NaN;
      h += `<div class="row2"><span class="label">Exit on present course</span><div class="sub"><b>${r.v ? fDur(hrs) : ''}</b> · ${fNm(r.exit.d)} ahead</div>${r.v ? `<div class="times">${tline('Exit', at(hrs))}</div><div class="label" style="margin-top:6px">Change back to HSFO only after this time.</div>` : ''}</div>`;
    } else h += `<div class="row2 sub">No exit within ${MAXNM.toLocaleString('en')} nm on present course.</div>`;
    h += nearTxt;
  }
  el.innerHTML = h + posline;
}

function renderZones() {
  const r = R;
  $('zones').innerHTML = M.zones.map((z, i) => {
    const pz = r && r.near.perZone[i], d = pz ? pz.d : NaN, note = soxNote(z);
    return `<tr><td>${esc(z.name)}</td><td><span class="src ${z.src}">${z.src === 'doc' ? 'Your document' : z.src === 'kr' ? 'Korea, national' : 'IMO text'}</span></td>
    <td>${note ? esc(note.replace('0.10% S applies from ', '')) : 'In force'}</td><td class="n">${isFinite(d) ? fNm(d) : '–'}</td><td class="n">${r && r.v && isFinite(d) ? fDur(d / r.v) : '–'}</td></tr>`;
  }).join('');
}

function labelCells() {
  document.querySelectorAll('table.stack').forEach(t => { const hs = [...t.rows[0].cells].map(c => c.textContent); [...t.tBodies[0].rows].forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = hs[i] || ''; })); });
}
function update() {
  R = calc(); renderResult(); renderZones(); labelCells();
  $('sample').hidden = !S.sample;
  if (!userMoved) fitView(); draw();
}

// ---------- GPS ----------
let watch = null;
$('gps').addEventListener('click', () => {
  const b = $('gps'), msg = $('gpsmsg');
  if (watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; b.textContent = 'Use phone GPS'; b.classList.remove('off'); msg.textContent = 'GPS off. Values below are typed.'; return; }
  if (!navigator.geolocation) { msg.textContent = 'This browser has no location service. Type the position from the bridge GPS.'; return; }
  msg.textContent = 'Waiting for GPS fix…';
  try {
    watch = navigator.geolocation.watchPosition(p => {
      const c = p.coords; S.lat = E.fmtCoord(c.latitude, true); S.lon = E.fmtCoord(c.longitude, false); S.sample = false;
      $('lat').value = S.lat; $('lon').value = S.lon;
      const kn = c.speed != null && c.speed >= 0 ? c.speed * 1.943844 : null;
      if (S.usegps && kn != null && kn >= 0.5) {
        S.spd = kn.toFixed(1); $('spd').value = S.spd;
        if (c.heading != null && !isNaN(c.heading)) { S.crs = String(Math.round(c.heading)).padStart(3, '0'); $('crs').value = S.crs; }
      }
      const t = new Date(p.timestamp);
      msg.textContent = `GPS fix ${p2(t.getHours())}:${p2(t.getMinutes())}:${p2(t.getSeconds())}, accuracy ±${Math.round(c.accuracy)} m` + (kn != null ? `, SOG ${kn.toFixed(1)} kn` : ', no speed from GPS yet');
      save(); update();
    }, err => {
      msg.textContent = err.code === 1 ? 'Location is blocked here. Allow location for this site in the phone settings, or open the installed app link. You can still type the position.' :
        err.code === 3 ? 'No GPS fix yet. Inside the hull the signal is weak: try near a window or the bridge wing.' : 'GPS unavailable. Type the position from the bridge GPS.';
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    b.textContent = 'Stop GPS'; b.classList.add('off');
  } catch (e) { msg.textContent = 'Location is not allowed in this viewer. Type the position, or open the installed app link.'; }
});

// ---------- map ----------
const cv = $('map'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, view = { cx: 0, cy: 0, k: 100 }, userMoved = false;
const X = lon => lon * D2R, Y = lat => E.merc(lat);
let land50 = null, land10 = null, loading10 = false;
const zonePaths = M.zones.map(z => {
  const fill = new Path2D(); z.ring.forEach((p, i) => i ? fill.lineTo(X(p[1]), Y(p[0])) : fill.moveTo(X(p[1]), Y(p[0]))); fill.closePath();
  const line = new Path2D(); z.lines.forEach(l => l.forEach((p, i) => i ? line.lineTo(X(p[1]), Y(p[0])) : line.moveTo(X(p[1]), Y(p[0]))));
  return { fill, line };
});
function landPath(topo) {
  const g = topojson.feature(topo, topo.objects.land), path = new Path2D();
  const polys = g.type === 'FeatureCollection' ? g.features.map(f => f.geometry) : [g.geometry || g];
  polys.forEach(geom => {
    const list = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    // Rings that cross the 180° meridian are unwrapped so no edge runs across the whole map; world copies are drawn at ±360°
    list.forEach(poly => poly.forEach(ring => {
      let off = 0, prev = null;
      ring.forEach((p, i) => {
        if (prev !== null) { const d = p[0] + off - prev; if (d > 180) off -= 360; else if (d < -180) off += 360; }
        const lon = p[0] + off; prev = lon;
        const x = X(lon), y = Y(Math.max(-85, p[1])); i ? path.lineTo(x, y) : path.moveTo(x, y);
      });
      path.closePath();
    }));
  });
  return path;
}
fetch('land-50m.json').then(r => r.json()).then(t => { land50 = landPath(t); draw(); }).catch(() => {});
function need10() {
  if (land10 || loading10 || W / view.k > 0.3) return;
  loading10 = true; fetch('land-10m.json').then(r => r.json()).then(t => { land10 = landPath(t); draw(); }).catch(() => {});
}
function resize() {
  const b = cv.getBoundingClientRect(); DPR = window.devicePixelRatio || 1; W = b.width; H = b.height;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); if (!userMoved) fitView(); draw();
}
const ro = new ResizeObserver(resize); ro.observe($('mapwrap'));
function fitView() {
  if (!R || !W) return;
  const pts = [[R.lat, R.lon]], tgt = R.zone ? R.exit : R.entry;
  if (tgt) pts.push(tgt.pt); else if (R.near.best) pts.push(R.near.best.pt);
  if (R.near.best && (!tgt || R.near.best.d < tgt.d * 1.5)) pts.push(R.near.best.pt);
  let x0 = X(R.lon), xs = pts.map(p => { let x = X(p[1]); while (x - x0 > Math.PI) x -= 2 * Math.PI; while (x - x0 < -Math.PI) x += 2 * Math.PI; return x; }), ys = pts.map(p => Y(p[0]));
  let minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  const minSpan = 120 / 3440 / Math.cos(R.lat * D2R);
  if (maxx - minx < minSpan) { const c = (minx + maxx) / 2; minx = c - minSpan / 2; maxx = c + minSpan / 2; }
  if (maxy - miny < minSpan) { const c = (miny + maxy) / 2; miny = c - minSpan / 2; maxy = c + minSpan / 2; }
  view.cx = (minx + maxx) / 2; view.cy = (miny + maxy) / 2;
  view.k = Math.min((W - 140) / (maxx - minx), (H - 110) / (maxy - miny)); view.cx += 20 / view.k;
}
const sx = x => (x - view.cx) * view.k + W / 2, sy = y => H / 2 - (y - view.cy) * view.k;
function near(x) { while (x - view.cx > Math.PI) x -= 2 * Math.PI; while (x - view.cx < -Math.PI) x += 2 * Math.PI; return x; }
const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
function css(v) { probe.style.color = 'var(' + v + ')'; return getComputedStyle(probe).color; }
function draw() {
  if (!W || !H) return;
  need10();
  const col = { sea: css('--sea'), land: css('--land'), coast: css('--coast'), mag: css('--mag'), ink: css('--ink'), mute: css('--mute'), amber: css('--amber'), line: css('--line') };
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = col.sea; ctx.fillRect(0, 0, W, H);
  const k = view.k, offs = []; for (let o = Math.floor((view.cx - W / 2 / k - Math.PI) / (2 * Math.PI)) * 2 * Math.PI; o <= view.cx + W / 2 / k + Math.PI; o += 2 * Math.PI) offs.push(o);
  const world = (o, fn) => { ctx.save(); ctx.setTransform(DPR * k, 0, 0, -DPR * k, DPR * (W / 2 - (view.cx - o) * k), DPR * (H / 2 + view.cy * k)); fn(); ctx.restore(); };
  offs.forEach(o => world(o, () => {
    ctx.globalAlpha = 0.13; ctx.fillStyle = col.mag; zonePaths.forEach(z => ctx.fill(z.fill)); ctx.globalAlpha = 1;
    const L = land10 && W / k < 0.3 ? land10 : land50;
    if (L) { ctx.fillStyle = col.land; ctx.fill(L, 'evenodd'); ctx.strokeStyle = col.coast; ctx.lineWidth = 0.8 / k; ctx.stroke(L); }
    ctx.strokeStyle = col.mag; ctx.lineWidth = 2.2 / k; ctx.setLineDash([7 / k, 4 / k]); zonePaths.forEach(z => ctx.stroke(z.line)); ctx.setLineDash([]);
  }));
  graticule(col);
  if (!R) return;
  const shx = sx(near(X(R.lon))), shy = sy(Y(R.lat));
  // nearest point
  if (R.near.best) {
    const p = R.near.best.pt; ctx.strokeStyle = col.mute; ctx.lineWidth = 1.2; ctx.setLineDash([2, 4]);
    ctx.beginPath(); for (let i = 0; i <= 24; i++) { const q = interp(R.lat, R.lon, p[0], p[1], i / 24); const x = sx(near(X(q[1]))), y = sy(Y(q[0])); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); ctx.setLineDash([]);
    dot(sx(near(X(p[1]))), sy(Y(p[0])), 4, col.mute);
  }
  // course line (straight in Mercator)
  if (R.c !== null) {
    const tgt = R.zone ? R.exit : R.entry, end = tgt ? tgt.pt : E.rhumbDest(R.lat, R.lon, R.c, Math.max(200, 2 * Math.max(W, H) / k * 3440));
    let ex = X(end[1]); const x0 = X(R.lon); while (ex - x0 > Math.PI) ex -= 2 * Math.PI; while (ex - x0 < -Math.PI) ex += 2 * Math.PI;
    ex = ex - x0 + near(x0);
    ctx.strokeStyle = col.ink; ctx.lineWidth = 2; ctx.setLineDash([9, 5]); ctx.beginPath(); ctx.moveTo(shx, shy); ctx.lineTo(sx(ex), sy(Y(end[0]))); ctx.stroke(); ctx.setLineDash([]);
    if (tgt) {
      const px = sx(ex), py = sy(Y(end[0]));
      ctx.fillStyle = col.sea; ctx.strokeStyle = col.mag; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill(); ctx.stroke();
      const t = R.v ? new Date(R.now.getTime() + tgt.d / R.v * 3600e3) : null;
      tag(px, py, (tgt.type === 'entry' ? 'Entry ' : 'Exit ') + (t ? `${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())} UTC` : fNm(tgt.d)), col);
    }
  }
  // own ship
  ctx.save(); ctx.translate(shx, shy); ctx.rotate((R.c || 0) * D2R);
  ctx.fillStyle = col.ink; ctx.strokeStyle = col.sea; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(8, 10); ctx.lineTo(0, 5); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}
function dot(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
function tag(x, y, s, col) {
  ctx.font = '600 15px "Barlow Condensed", Barlow, sans-serif'; const w = ctx.measureText(s).width + 14;
  let tx = x + 12, ty = y - 30; if (tx + w > W - 60) tx = x - 12 - w; if (ty < 6) ty = y + 12;
  ctx.fillStyle = col.mag; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(tx, ty, w, 24, 6) : ctx.rect(tx, ty, w, 24); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(s, tx + 7, ty + 17);
}
function interp(la1, lo1, la2, lo2, f) {
  const a = [la1, lo1].map(v => v * D2R), b = [la2, lo2].map(v => v * D2R);
  const va = [Math.cos(a[0]) * Math.cos(a[1]), Math.cos(a[0]) * Math.sin(a[1]), Math.sin(a[0])], vb = [Math.cos(b[0]) * Math.cos(b[1]), Math.cos(b[0]) * Math.sin(b[1]), Math.sin(b[0])];
  const w = Math.acos(Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])); if (w < 1e-9) return [la1, lo1];
  const A = Math.sin((1 - f) * w) / Math.sin(w), B = Math.sin(f * w) / Math.sin(w), v = [0, 1, 2].map(i => A * va[i] + B * vb[i]);
  return [Math.atan2(v[2], Math.hypot(v[0], v[1])) / D2R, Math.atan2(v[1], v[0]) / D2R];
}
function graticule(col) {
  const spanDeg = W / view.k / D2R, steps = [30, 20, 10, 5, 2, 1, 0.5, 0.25, 1 / 6, 1 / 12];
  const st = steps.find(s => spanDeg / s >= 3) || steps[steps.length - 1];
  ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.fillStyle = col.mute; ctx.font = '12px Barlow, sans-serif';
  const lonL = (view.cx - W / 2 / view.k) / D2R, lonR = (view.cx + W / 2 / view.k) / D2R;
  for (let l = Math.ceil(lonL / st) * st; l <= lonR; l += st) {
    const x = sx(l * D2R); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    if (W > 380 || Math.round(l / st) % 2 === 0) ctx.fillText(lbl(E.wrap(l), false), x + 3, 14);
  }
  const latB = E.imerc(view.cy - H / 2 / view.k), latT = E.imerc(view.cy + H / 2 / view.k);
  for (let l = Math.ceil(latB / st) * st; l <= latT; l += st) {
    const y = sy(Y(l)); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); ctx.fillText(lbl(l, true), 4, y - 3);
  }
}
function lbl(v, isLat) {
  const a = Math.abs(v), d = Math.floor(a + 1e-9), m = Math.round((a - d) * 60);
  return d + '°' + (m ? p2(m) + '′' : '') + (isLat ? (v < 0 ? 'S' : v > 0 ? 'N' : '') : (v < 0 ? 'W' : v > 0 ? 'E' : ''));
}
// pan / zoom
const ptrs = new Map(); let pinch0 = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); if (ptrs.size === 2) pinch0 = pinchState(); });
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; const old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (ptrs.size === 1) { view.cx -= (e.offsetX - old[0]) / view.k; view.cy += (e.offsetY - old[1]) / view.k; }
  else if (ptrs.size === 2 && pinch0) { const p = pinchState(); zoomAt(p.mx, p.my, p.d / pinch0.d); pinch0 = p; }
  userMoved = true; draw();
});
const up = e => { ptrs.delete(e.pointerId); pinch0 = ptrs.size === 2 ? pinchState() : null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function pinchState() { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; }
function zoomAt(mx, my, f) {
  const nk = Math.max(W / (2 * Math.PI), 20, Math.min(2e6, view.k * f)); f = nk / view.k;
  const wx = view.cx + (mx - W / 2) / view.k, wy = view.cy - (my - H / 2) / view.k;
  view.k = nk; view.cx = wx - (mx - W / 2) / nk; view.cy = wy + (my - H / 2) / nk;
}
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); userMoved = true; draw(); }, { passive: false });
$('zin').onclick = () => { zoomAt(W / 2, H / 2, 1.6); userMoved = true; draw(); };
$('zout').onclick = () => { zoomAt(W / 2, H / 2, 1 / 1.6); userMoved = true; draw(); };
$('fit').onclick = () => { userMoved = false; fitView(); draw(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

update();
setInterval(() => { R = calc(); renderResult(); draw(); }, 30000);
if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }
}
