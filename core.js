/* ECA calculator core: geometry and fuel change-over. Works in the browser (window.ECA) and in Node (module.exports). */
(function (root) {
  'use strict';
  var R = 3440.065;               // Earth radius, nautical miles
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var STEP_NM = 10;                // densify boundary lines to 10 nm pieces

  function vec(lat, lon) { var a = lat * D2R, b = lon * D2R, c = Math.cos(a); return [c * Math.cos(b), c * Math.sin(b), Math.sin(a)]; }
  function toLL(v) { return [Math.atan2(v[2], Math.hypot(v[0], v[1])) * R2D, Math.atan2(v[1], v[0]) * R2D]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; }
  function ang(a, b) { return Math.atan2(Math.hypot.apply(null, cross(a, b)), dot(a, b)); }
  function gcDist(la1, lo1, la2, lo2) { return ang(vec(la1, lo1), vec(la2, lo2)) * R; }
  function wrap(lon) { while (lon > 180) lon -= 360; while (lon < -180) lon += 360; return lon; }
  function merc(lat) { lat = Math.max(-89.5, Math.min(89.5, lat)); return Math.log(Math.tan(Math.PI / 4 + lat * D2R / 2)); }
  function imerc(y) { return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * R2D; }
  function bearing(la1, lo1, la2, lo2) {
    var p1 = la1 * D2R, p2 = la2 * D2R, dl = (lo2 - lo1) * D2R;
    var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * R2D + 360) % 360;
  }
  // Point reached after d nm on a rhumb line (constant course)
  function rhumbDest(lat, lon, crs, d) {
    var c = crs * D2R, dl = d * Math.cos(c) / R, lat2 = lat + dl * R2D;
    if (lat2 > 89.5) lat2 = 89.5; if (lat2 < -89.5) lat2 = -89.5;
    var dpsi = merc(lat2) - merc(lat);
    var q = Math.abs(dpsi) > 1e-12 ? (lat2 - lat) * D2R / dpsi : Math.cos(lat * D2R);
    return [lat2, wrap(lon + d * Math.sin(c) / (R * q) * R2D)];
  }

  // Split one boundary line into short pieces: along the parallel when par, else along the great circle (geodesic)
  function densify(pts, par) {
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      if (par) {
        var dlon = wrap(b[1] - a[1]), n = Math.max(1, Math.ceil(Math.abs(dlon) * 60 * Math.cos(a[0] * D2R) / STEP_NM));
        for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, wrap(a[1] + dlon * k / n)]);
      } else {
        var va = vec(a[0], a[1]), vb = vec(b[0], b[1]), w = ang(va, vb), m = Math.max(1, Math.ceil(w * R / STEP_NM));
        for (var j = 1; j <= m; j++) {
          var f = j / m, s = Math.sin(w);
          if (s < 1e-12) { out.push(b); continue; }
          var A = Math.sin((1 - f) * w) / s, B = Math.sin(f * w) / s;
          out.push(toLL([A * va[0] + B * vb[0], A * va[1] + B * vb[1], A * va[2] + B * vb[2]]));
        }
      }
    }
    return out;
  }

  // Build zones: ring (for inside test) and official boundary pieces
  function prepare(raw) {
    var zones = raw.map(function (z) {
      var ring = [], lines = [];
      z.parts.forEach(function (p) {
        if (!p.pts.length) return;
        if (p.b) { var d = densify(p.pts, p.par); lines.push(d); ring = ring.concat(d); }
        else ring = ring.concat(p.pts);
      });
      var lo = [999, 999], hi = [-999, -999];
      ring.forEach(function (q) { lo[0] = Math.min(lo[0], q[0]); lo[1] = Math.min(lo[1], q[1]); hi[0] = Math.max(hi[0], q[0]); hi[1] = Math.max(hi[1], q[1]); });
      return { id: z.id, name: z.name, src: z.src, sox: z.sox, ring: ring, lines: lines, bbox: [lo, hi] };
    });
    var pieces = [];
    zones.forEach(function (z, zi) {
      z.lines.forEach(function (l) {
        for (var i = 1; i < l.length; i++) {
          var a = l[i - 1], b = l[i];
          pieces.push({ z: zi, a: a, b: b, va: vec(a[0], a[1]), vb: vec(b[0], b[1]) });
        }
      });
    });
    var model = { zones: zones, pieces: pieces };
    // A piece is "internal" when there is ECA on both sides (e.g. 60°N between the North American and Canadian Arctic ECAs)
    pieces.forEach(function (p) {
      var m = norm([p.va[0] + p.vb[0], p.va[1] + p.vb[1], p.va[2] + p.vb[2]]), n = cross(p.va, p.vb), nl = Math.hypot(n[0], n[1], n[2]);
      if (nl < 1e-12) { p.internal = false; return; }
      var e = 1.5 / R / nl;
      var s1 = toLL(norm([m[0] + n[0] * e, m[1] + n[1] * e, m[2] + n[2] * e])), s2 = toLL(norm([m[0] - n[0] * e, m[1] - n[1] * e, m[2] - n[2] * e]));
      p.internal = !!(whichZone(model, s1[0], s1[1]) && whichZone(model, s2[0], s2[1]));
    });
    return model;
  }

  function inRing(ring, lat, lon) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var yi = ring[i][0], xi = ring[i][1], yj = ring[j][0], xj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function whichZone(model, lat, lon) {
    lon = wrap(lon);
    for (var i = 0; i < model.zones.length; i++) {
      var z = model.zones[i], b = z.bbox;
      if (lat < b[0][0] || lat > b[1][0] || lon < b[0][1] || lon > b[1][1]) continue;
      if (inRing(z.ring, lat, lon)) return z;
    }
    return null;
  }

  // Shortest distance from P to a piece (great-circle arc)
  function pieceDist(P, p) {
    var n = cross(p.va, p.vb), nl = Math.hypot(n[0], n[1], n[2]);
    if (nl > 1e-12) {
      n = [n[0] / nl, n[1] / nl, n[2] / nl];
      var s = dot(P, n), C = norm([P[0] - s * n[0], P[1] - s * n[1], P[2] - s * n[2]]);
      if (dot(cross(p.va, C), n) >= 0 && dot(cross(C, p.vb), n) >= 0) return { d: Math.asin(Math.min(1, Math.abs(s))) * R, pt: toLL(C) };
    }
    var da = ang(P, p.va), db = ang(P, p.vb);
    return da < db ? { d: da * R, pt: p.a } : { d: db * R, pt: p.b };
  }

  // Nearest boundary point overall and per zone. When inside an ECA, internal boundaries are skipped.
  function nearest(model, lat, lon, inside) {
    var P = vec(lat, lon), best = null, perZone = model.zones.map(function () { return null; });
    model.pieces.forEach(function (p) {
      var r = pieceDist(P, p);
      if (!perZone[p.z] || r.d < perZone[p.z].d) perZone[p.z] = r;
      if (inside && p.internal) return;
      if (!best || r.d < best.d) best = { d: r.d, pt: r.pt, z: p.z };
    });
    if (best) best.brg = bearing(lat, lon, best.pt[0], best.pt[1]);
    return { best: best, perZone: perZone };
  }

  // Crossings of the rhumb line from (lat, lon) on course crs with official boundary lines, up to maxNm ahead
  function crossings(model, lat, lon, crs, maxNm) {
    var c = crs * D2R, dx = Math.sin(c), dy = Math.cos(c), x0 = lon * D2R, y0 = merc(lat), cosc = Math.cos(c), out = [];
    model.pieces.forEach(function (p) {
      var xa = p.a[1] * D2R, xb = p.b[1] * D2R;
      while (xa - x0 > Math.PI) xa -= 2 * Math.PI; while (xa - x0 < -Math.PI) xa += 2 * Math.PI;
      while (xb - xa > Math.PI) xb -= 2 * Math.PI; while (xb - xa < -Math.PI) xb += 2 * Math.PI;
      var ya = merc(p.a[0]), yb = merc(p.b[0]), ex = xb - xa, ey = yb - ya;
      var den = dx * ey - dy * ex; if (Math.abs(den) < 1e-15) return;
      var wx = xa - x0, wy = ya - y0, t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
      if (t <= 0 || u < 0 || u > 1) return;
      var yi = y0 + t * dy, xi = x0 + t * dx, lati = imerc(yi);
      var d = Math.abs(cosc) > 1e-9 ? R * (lati - lat) * D2R / cosc : R * Math.abs(xi - x0) * Math.cos(lat * D2R);
      if (d > 0 && d <= maxNm) out.push({ d: d, pt: [lati, wrap(xi * R2D)], z: p.z });
    });
    out.sort(function (a, b) { return a.d - b.d; });
    var ev = [], last = -1;
    out.forEach(function (x) {
      if (x.d - last < 0.02) return; last = x.d;
      var b = rhumbDest(lat, lon, crs, Math.max(0, x.d - 0.05)), f = rhumbDest(lat, lon, crs, x.d + 0.05);
      var zb = whichZone(model, b[0], b[1]), zf = whichZone(model, f[0], f[1]);
      if (!zb && zf) ev.push({ type: 'entry', d: x.d, pt: x.pt, zone: zf });
      else if (zb && !zf) ev.push({ type: 'exit', d: x.d, pt: x.pt, zone: zb });
    });
    return ev;
  }

  // Fuel change-over time, HSFO -> LSFO, linear blending in the service system (0.1 h steps,
  // minimum 0.3 h, maximum 200 h), as in the change-over spreadsheet supplied by the user.
  function changeover(q, vol, sHs, sLs, sReq) {
    if (!(q > 0) || !(vol >= 0) || !(sHs >= 0) || !(sLs >= 0) || !(sReq > 0)) return { error: 'Fill in all values' };
    if (sLs > sHs || sLs > sReq) return { error: 'LSFO sulphur must be below HSFO sulphur and the required limit' };
    if (sHs <= sReq) return { hours: 0, note: 'HSFO already meets the limit' };
    var ls = (sLs > 0.099 && sLs <= 0.1) ? 0.099 : (sLs > 0.499 && sLs <= 0.5) ? 0.499 : sLs;
    var g = Math.max(vol, 0.001), dt = 0.1, m = sHs;
    for (var n = 1; n <= 2000; n++) {
      m = m + (ls * dt * q - dt * q * m) / g;
      if (n >= 3 && m <= sReq + 1e-12) return { hours: Math.round(n * dt * 10) / 10, adjusted: ls !== sLs ? ls : null };
    }
    return { hours: null, over: true };
  }

  function parseCoord(str, isLat) {
    if (str == null) return NaN;
    var s = String(str).trim().toUpperCase().replace(/,/g, '.');
    if (!s) return NaN;
    var h = (s.match(/[NSEW]/) || [''])[0], neg = /^-/.test(s) || h === 'S' || h === 'W';
    if (h && (isLat ? /[EW]/ : /[NS]/).test(h)) return NaN;
    var nums = s.match(/\d+(\.\d+)?/g); if (!nums) return NaN;
    var v = +nums[0] + (nums[1] ? +nums[1] / 60 : 0) + (nums[2] ? +nums[2] / 3600 : 0);
    if (nums[1] && +nums[1] >= 60) return NaN;
    v = neg ? -v : v;
    return Math.abs(v) <= (isLat ? 90 : 180) ? v : NaN;
  }
  function fmtCoord(v, isLat) {
    var h = isLat ? (v < 0 ? 'S' : 'N') : (v < 0 ? 'W' : 'E'), a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
    if (m >= 59.95) { d += 1; m = 0; }
    return (isLat ? String(d).padStart(2, '0') : String(d).padStart(3, '0')) + '°' + m.toFixed(1).padStart(4, '0') + '′' + h;
  }

  var api = { R: R, prepare: prepare, whichZone: whichZone, nearest: nearest, crossings: crossings, changeover: changeover,
    rhumbDest: rhumbDest, gcDist: gcDist, bearing: bearing, merc: merc, imerc: imerc, parseCoord: parseCoord, fmtCoord: fmtCoord, wrap: wrap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ECA = api;
})(this);
