// Shorts editor core (dev tool, never part of the game build). ONE module shared by the editor page (live preview),
// the export page (Playwright, frame by frame) and the export script (audio plan), so preview and export cannot drift.
// Plain classic script: sets window.EditCore in a browser, module.exports in Node.
//
// Edit JSON (all times are SOURCE seconds = seconds of the master video, unless said otherwise):
//   { version:1, clip, name, hpbars, ramp:0.15,
//     trim:{in,out}, cuts:[{id,a,b}], speed:[{id,a,b,v}],
//     crop:[{id,t,cx,cy,h,ease:'linear'|'ease'|'hold'}]      // 9:16 box: centre (0..1 of master w/h), height (0..1 of master h)
//     fx:[{id,type,t,dur,...}]                                // dur = OUTPUT (viewing) seconds
//     music:{track,vol(dB)}, sfx:{vol(dB)} }
// fx types: punch{amt} shake{amt} flash{color,a} invert rgb{amt} blur{amt} vignette{a} freeze{frames,zoom} text{text,x,y,size,color}
(function (root) {
  'use strict';
  var FPS = 60;
  var RATIO = 9 / 16;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var EASE = { linear: function (t) { return t; }, ease: smooth, hold: function () { return 0; } };
  var FX_TYPES = ['punch', 'shake', 'flash', 'invert', 'rgb', 'blur', 'vignette', 'freeze', 'text'];
  var FX_DEFAULT = {
    punch: { dur: 0.35, amt: 0.3 },
    shake: { dur: 0.4, amt: 16 },
    flash: { dur: 0.2, color: '#ffffff', a: 0.85 },
    invert: { dur: 0.06 },
    rgb: { dur: 0.45, amt: 14 },
    blur: { dur: 0.4, amt: 0.04 },
    vignette: { dur: 1.5, a: 0.6 },
    freeze: { dur: 0.5, frames: 24, zoom: 0.15 },
    text: { dur: 1.1, text: 'BOOM!', x: 0.5, y: 0.22, size: 150, color: '#ffe14d' },
  };
  var uid = 0;
  var newId = function () { return 'i' + Date.now().toString(36) + (uid++).toString(36); };

  function blank(clip, name, meta) {
    return { version: 1, clip: clip, name: name, hpbars: meta ? !!meta.hpbars : true, ramp: 0.15, trim: { in: 0, out: meta ? meta.frames / FPS : 10 }, cuts: [], speed: [], crop: [], fx: [], music: { track: 'none', vol: -12 }, sfx: { vol: 0 } };
  }
  function normalize(e, meta) {
    var d = blank(e.clip, e.name, meta);
    var o = {};
    for (var k in d) o[k] = e[k] != null ? e[k] : d[k];
    o.trim = { in: Math.max(0, Number(o.trim.in) || 0), out: Number(o.trim.out) || d.trim.out };
    ['cuts', 'speed', 'crop', 'fx'].forEach(function (k2) { o[k2] = (o[k2] || []).map(function (x) { var y = {}; for (var q in x) y[q] = x[q]; if (!y.id) y.id = newId(); return y; }); });
    o.crop.sort(function (a, b) { return a.t - b.t; });
    return o;
  }

  // ---- crop interpolation (source time)
  function cropAt(edit, t) {
    var k = edit.crop;
    if (!k.length) return { cx: 0.5, cy: 0.5, h: 1 };
    if (t <= k[0].t) return { cx: k[0].cx, cy: k[0].cy, h: k[0].h };
    var last = k[k.length - 1];
    if (t >= last.t) return { cx: last.cx, cy: last.cy, h: last.h };
    var i = 0;
    while (i < k.length - 2 && k[i + 1].t <= t) i++;
    var a = k[i], b = k[i + 1];
    var u = (EASE[a.ease] || EASE.ease)((t - a.t) / Math.max(1e-6, b.t - a.t));
    return { cx: a.cx + (b.cx - a.cx) * u, cy: a.cy + (b.cy - a.cy) * u, h: a.h + (b.h - a.h) * u };
  }

  // ---- speed at a source time (segments ramp in and out with edit.ramp seconds)
  function speedAt(edit, t) {
    var best = 1, bd = 0;
    var r = edit.ramp > 0 ? edit.ramp : 0.0001;
    for (var i = 0; i < edit.speed.length; i++) {
      var s = edit.speed[i];
      if (t < s.a || t > s.b) continue;
      var rr = Math.min(r, (s.b - s.a) / 2);
      var w = smooth((t - s.a) / rr) * smooth((s.b - t) / rr);
      var v = 1 + (clamp(s.v, 0.25, 3) - 1) * w;
      var dev = Math.abs(Math.log(v));
      if (dev > bd) { bd = dev; best = v; }
    }
    return best;
  }

  // ---- compile: source frames kept, with their output time. P = pieces in output order.
  function compile(edit, meta) {
    var n = meta.frames;
    var tin = clamp(Math.round(edit.trim.in * FPS), 0, n - 1);
    var tout = clamp(Math.round(edit.trim.out * FPS), tin + 1, n);
    var cut = new Uint8Array(n);
    edit.cuts.forEach(function (c) { for (var f = Math.max(0, Math.round(c.a * FPS)); f < Math.min(n, Math.round(c.b * FPS)); f++) cut[f] = 1; });
    var freezes = {};
    edit.fx.forEach(function (e) { if (e.type === 'freeze') freezes[clamp(Math.round(e.t * FPS), 0, n - 1)] = e; });
    var P = { f: [], s: [], d: [], fz: [] };
    var T = 0;
    for (var f = tin; f < tout; f++) {
      if (cut[f]) continue;
      var d = 1 / (FPS * speedAt(edit, f / FPS));
      P.f.push(f); P.s.push(T); P.d.push(d); P.fz.push(null);
      T += d;
      var fe = freezes[f];
      if (fe) { var fd = Math.max(1, Math.round(fe.frames)) / FPS; P.f.push(f); P.s.push(T); P.d.push(fd); P.fz.push(fe); T += fd; }
    }
    var c = { edit: edit, meta: meta, P: P, total: T, outFrames: Math.max(1, Math.round(T * FPS)), tin: tin, tout: tout };
    c.fxStart = edit.fx.map(function (e) {
      var ff = Math.round(e.t * FPS);
      var lo = 0, hi = P.f.length;
      while (lo < hi) { var m = (lo + hi) >> 1; if (P.f[m] < ff) lo = m + 1; else hi = m; }
      return lo < P.f.length ? P.s[lo] : T;
    });
    return c;
  }

  function pieceAt(c, T) {
    var P = c.P, lo = 0, hi = P.s.length - 1;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (P.s[m] <= T) lo = m; else hi = m - 1; }
    return lo;
  }
  // output time of a source time (first kept frame at or after it)
  function srcToOut(c, t) {
    var ff = Math.round(t * FPS), P = c.P, lo = 0, hi = P.f.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (P.f[m] < ff) lo = m + 1; else hi = m; }
    return lo < P.f.length ? P.s[lo] : c.total;
  }
  // instantaneous playback rate of the source at output time T (0 while frozen)
  function rateAt(c, T) {
    var i = pieceAt(c, T);
    return c.P.fz[i] ? 0 : 1 / (FPS * c.P.d[i]);
  }

  var noise = function (t, s) { return Math.sin(t * 61 + s * 7.3) * 0.6 + Math.sin(t * 97 + s * 3.1) * 0.4; };
  var pulse = function (p) { return p < 0.22 ? 1 - Math.pow(1 - p / 0.22, 3) : 1 - smooth((p - 0.22) / 0.78); };

  // ---- everything to draw for output frame k
  function frameAt(c, k) {
    var T = (k + 0.5) / FPS;
    var i = pieceAt(c, Math.min(T, c.total - 1e-6));
    var f = c.P.f[i];
    var crop = cropAt(c.edit, f / FPS);
    var st = { k: k, T: T, piece: i, f: f, srcTime: f / FPS, frozen: !!c.P.fz[i], cx: crop.cx, cy: crop.cy, h: crop.h, zoom: 0, shake: 0, flash: null, invert: false, rgb: 0, blur: 0, vig: 0, texts: [] };
    var fz = c.P.fz[i];
    if (fz) { var fp = (T - c.P.s[i]) / c.P.d[i]; st.zoom += (fz.zoom || 0) * smooth(Math.min(1, fp * 3)); }
    for (var j = 0; j < c.edit.fx.length; j++) {
      var e = c.edit.fx[j];
      if (e.type === 'freeze') continue;
      var p = (T - c.fxStart[j]) / Math.max(0.01, e.dur);
      if (p < 0 || p >= 1) continue;
      if (e.type === 'punch') st.zoom += (e.amt || 0.3) * pulse(p);
      else if (e.type === 'shake') st.shake += (e.amt || 16) * (1 - p) * (1 - p);
      else if (e.type === 'flash') { var fa = (e.a == null ? 0.85 : e.a) * (1 - p) * (1 - p); if (!st.flash || fa > st.flash.a) st.flash = { color: e.color || '#ffffff', a: fa }; }
      else if (e.type === 'invert') st.invert = true;
      else if (e.type === 'rgb') st.rgb += (e.amt || 14) * (1 - p);
      else if (e.type === 'blur') st.blur += (e.amt || 0.04) * (1 - p);
      else if (e.type === 'vignette') st.vig = Math.max(st.vig, (e.a == null ? 0.6 : e.a) * Math.min(1, p * 6, (1 - p) * 6));
      else if (e.type === 'text') {
        var sc = p < 0.14 ? 0.3 + 0.95 * (1 - Math.pow(1 - p / 0.14, 2)) : p < 0.24 ? 1.25 - 0.25 * smooth((p - 0.14) / 0.1) : 1;
        st.texts.push({ text: e.text || '', x: e.x == null ? 0.5 : e.x, y: e.y == null ? 0.22 : e.y, size: e.size || 150, color: e.color || '#ffe14d', scale: sc, alpha: p > 0.85 ? (1 - p) / 0.15 : 1, rot: (1 - Math.min(1, p / 0.14)) * -0.08 });
      }
    }
    return st;
  }

  // source rectangle (in source pixels) of the 9:16 crop for state st
  function srcRect(st, srcW, srcH) {
    var h = clamp(st.h, 0.15, 1) / (1 + st.zoom);
    var ch = h * srcH, cw = ch * RATIO;
    var cx = st.cx * srcW, cy = st.cy * srcH;
    var sx = clamp(cx - cw / 2, 0, Math.max(0, srcW - cw));
    var sy = clamp(cy - ch / 2, 0, Math.max(0, srcH - ch));
    return { sx: sx, sy: sy, sw: cw, sh: ch };
  }

  var scratch = null;
  function getScratch(W, H) {
    if (!scratch) scratch = [document.createElement('canvas'), document.createElement('canvas')];
    scratch.forEach(function (s) { if (s.width !== W || s.height !== H) { s.width = W; s.height = H; } });
    return scratch;
  }

  // draw state st into ctx (W x H); `src` = <video>/<img>/<canvas> of size srcW x srcH
  function draw(ctx, src, srcW, srcH, st, W, H) {
    var r = srcRect(st, srcW, srcH);
    var sx = r.sx, sy = r.sy;
    if (st.shake > 0) {
      var kk = Math.round(st.T * 60);
      sx = clamp(sx + (noise(kk, 1) * st.shake * r.sw) / 1080, 0, srcW - r.sw);
      sy = clamp(sy + (noise(kk, 2) * st.shake * r.sw) / 1080, 0, srcH - r.sh);
    }
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, sx, sy, r.sw, r.sh, 0, 0, W, H);
    if (st.blur > 0.002) {
      for (var j = 1; j <= 3; j++) {
        var s = 1 - j * st.blur, w2 = r.sw * s, h2 = r.sh * s;
        ctx.globalAlpha = 0.22 / j;
        ctx.drawImage(src, sx + (r.sw - w2) / 2, sy + (r.sh - h2) / 2, w2, h2, 0, 0, W, H);
      }
      ctx.globalAlpha = 1;
    }
    if (st.rgb > 0.5) {
      var sc = getScratch(W, H), a = sc[0], b = sc[1];
      var actx = a.getContext('2d'), bctx = b.getContext('2d');
      actx.globalCompositeOperation = 'copy';
      actx.drawImage(ctx.canvas, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      var u = W / 1080;
      var chans = [['#ff0000', -st.rgb * u], ['#00ff00', 0], ['#0000ff', st.rgb * u]];
      for (var q = 0; q < 3; q++) {
        bctx.globalCompositeOperation = 'copy';
        bctx.drawImage(a, chans[q][1], 0);
        bctx.globalCompositeOperation = 'multiply';
        bctx.fillStyle = chans[q][0];
        bctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(b, 0, 0);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (st.invert) {
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (st.vig > 0.01) {
      var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,' + st.vig + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (st.flash && st.flash.a > 0.005) {
      ctx.globalAlpha = Math.min(1, st.flash.a);
      ctx.fillStyle = st.flash.color;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    for (var t = 0; t < st.texts.length; t++) drawText(ctx, st.texts[t], W, H);
    ctx.restore();
  }

  function drawText(ctx, tx, W, H) {
    var size = tx.size * (W / 1080);
    ctx.save();
    ctx.globalAlpha = tx.alpha;
    ctx.translate(tx.x * W, tx.y * H);
    ctx.rotate(tx.rot);
    ctx.scale(tx.scale, tx.scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + size + 'px Impact, "Arial Black", "Segoe UI Black", sans-serif';
    var w = ctx.measureText(tx.text).width;
    var fit = Math.min(1, (W * 0.92) / Math.max(1, w * tx.scale));
    ctx.scale(fit, fit);
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = '#120a1c';
    ctx.strokeText(tx.text, 0, size * 0.08);
    ctx.lineWidth = size * 0.1;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(tx.text, 0, 0);
    ctx.fillStyle = tx.color;
    ctx.fillText(tx.text, 0, 0);
    ctx.restore();
  }

  // ---- audio plan: contiguous source runs with a rate, in output order; gaps = silence (frozen pieces, jumps)
  function audioPlan(c) {
    var P = c.P, runs = [], cur = null;
    for (var i = 0; i < P.f.length; i++) {
      if (P.fz[i]) { cur = null; continue; }
      var rate = 1 / (FPS * P.d[i]);
      if (cur && P.f[i] === cur.lastF + 1 && (cur.outDur < 0.12 || Math.abs(rate - cur.rate) / cur.rate < 0.04) && Math.abs(P.s[i] - (cur.outStart + cur.outDur)) < 1e-6) {
        cur.lastF = P.f[i]; cur.outDur += P.d[i]; cur.frames++; cur.rate = cur.frames / (FPS * cur.outDur);
      } else {
        cur = { a: P.f[i] / FPS, lastF: P.f[i], outStart: P.s[i], outDur: P.d[i], frames: 1, rate: rate };
        runs.push(cur);
      }
    }
    return runs.map(function (r) { return { a: r.a, b: (r.lastF + 1) / FPS, outStart: r.outStart, outDur: r.outDur, rate: ((r.lastF + 1) / FPS - r.a) / r.outDur }; });
  }
  function atempoChain(r) {
    var out = [];
    while (r > 2) { out.push(2); r /= 2; }
    while (r < 0.5) { out.push(0.5); r /= 0.5; }
    out.push(r);
    return out.map(function (x) { return 'atempo=' + x.toFixed(5); }).join(',');
  }

  // ---- markers and helpers built from the clip JSON + render facts
  function tickToTime(meta, tick) {
    var ft = meta.frameTicks, lo = 0, hi = ft.length - 1;
    if (!ft.length) return 0;
    while (lo < hi) { var m = (lo + hi) >> 1; if (ft[m] < tick) lo = m + 1; else hi = m; }
    return lo / FPS;
  }
  function markers(clip, meta) {
    var out = [];
    (clip.highlights || []).forEach(function (h) {
      var who = clip.roster && clip.roster[h.who] ? clip.roster[h.who].hero || clip.roster[h.who].name : '';
      out.push({ t: tickToTime(meta, h.tick), type: h.type, who: who, detail: h.detail || '' });
    });
    return out.filter(function (m) { return m.t < meta.frames / FPS; });
  }

  function addFx(edit, type, t, extra) {
    var d = FX_DEFAULT[type], e = { id: newId(), type: type, t: t };
    for (var k in d) e[k] = d[k];
    if (extra) for (var q in extra) e[q] = extra[q];
    edit.fx.push(e);
    return e;
  }

  // "Hype pass": zoom punches + flashes + slow-mos on kill / super / form events (all editable afterwards)
  function hype(edit, clip, meta) {
    var ms = markers(clip, meta);
    var lastKill = -1;
    ms.forEach(function (m, i) { if (m.type === 'kill') lastKill = i; });
    var added = 0;
    ms.forEach(function (m, i) {
      var t = m.t;
      if (m.type === 'kill') {
        edit.speed.push({ id: newId(), a: Math.max(0, t - 0.2), b: t + (i === lastKill ? 0.9 : 0.5), v: i === lastKill ? 0.3 : 0.45 });
        addFx(edit, 'punch', t, { amt: 0.35 });
        addFx(edit, 'flash', t, { dur: 0.16 });
        addFx(edit, 'shake', t, { amt: 18 });
        if (i === lastKill) { addFx(edit, 'text', t + 0.1, { text: 'K.O.!', dur: 1.2 }); addFx(edit, 'vignette', t - 0.2, { dur: 2 }); }
        added++;
      } else if (m.type === 'super') {
        addFx(edit, 'punch', t, { amt: 0.4, dur: 0.5 });
        addFx(edit, 'rgb', t, { amt: 16, dur: 0.6 });
        addFx(edit, 'text', t + 0.05, { text: String(m.detail || 'SUPER').toUpperCase() + '!', size: 120 });
        added++;
      } else if (m.type === 'form') {
        addFx(edit, 'punch', t, { amt: 0.3 });
        addFx(edit, 'flash', t, { color: '#ffe9a0', dur: 0.3 });
        addFx(edit, 'text', t + 0.05, { text: String(m.who || 'HERO').toUpperCase() + ' POWER UP!', size: 110 });
        added++;
      } else if (m.type === 'explosion') {
        addFx(edit, 'shake', t, { amt: 20, dur: 0.5 });
        addFx(edit, 'flash', t, { dur: 0.14, a: 0.6 });
        added++;
      } else if (m.type === 'parry') {
        addFx(edit, 'invert', t, { dur: 0.05 });
        addFx(edit, 'punch', t, { amt: 0.2, dur: 0.25 });
        added++;
      }
    });
    return added;
  }

  // "Auto-track": crop keys that follow the closest pair of fighters (track samples every 6 ticks)
  function autoTrack(edit, clip, meta) {
    var n = (clip.roster || []).length || 2;
    var z = meta.map.z, ox = meta.map.ox, oy = meta.map.oy;
    var keys = [], pair = null, since = -1e9, lastT = -1e9, solo = -1, lx = 0, ly = 0;
    var native = 360 * RATIO; // width of a full-height crop in native px
    (clip.track || []).forEach(function (s) {
      var alive = [];
      for (var i = 0; i < Math.min(n, s.fighters.length); i++) if (s.fighters[i][2]) alive.push(i);
      if (!alive.length) return;
      var d = function (a, b) { return Math.hypot(s.fighters[a][0] - s.fighters[b][0], s.fighters[a][1] - s.fighters[b][1]); };
      var best = null, bd = Infinity;
      for (var a = 0; a < alive.length; a++) for (var b = a + 1; b < alive.length; b++) { var dd = d(alive[a], alive[b]); if (dd < bd) { bd = dd; best = [alive[a], alive[b]]; } }
      if (pair && alive.indexOf(pair[0]) >= 0 && alive.indexOf(pair[1]) >= 0) {
        if (s.tick - since < 60 || bd > d(pair[0], pair[1]) * 0.75) best = pair;
      }
      if (!best || best[0] !== (pair && pair[0]) || best[1] !== (pair && pair[1])) since = s.tick;
      pair = best;
      var t = tickToTime(meta, s.tick);
      if (t - lastT < 0.4) return;
      lastT = t;
      var xs, ys, wNeed, hNeed;
      if (pair) {
        var A = s.fighters[pair[0]], B = s.fighters[pair[1]];
        xs = (A[0] + B[0]) / 2; ys = (A[1] + B[1]) / 2 - 12;
        wNeed = Math.abs(A[0] - B[0]) * z + 120; hNeed = Math.abs(A[1] - B[1]) * z + 90;
        if (wNeed > native) {
          var pick = Math.abs(A[0] - lx) <= Math.abs(B[0] - lx) ? A : B;
          if (solo < 0 || (solo !== pair[0] && solo !== pair[1])) solo = pick === A ? pair[0] : pair[1];
          var F = s.fighters[solo]; xs = F[0]; ys = F[1] - 12; wNeed = 0; hNeed = 0;
        } else solo = -1;
      } else { var F0 = s.fighters[alive[0]]; xs = F0[0]; ys = F0[1] - 12; wNeed = 0; hNeed = 0; }
      lx = xs; ly = ys;
      var hNative = clamp(Math.max(wNeed / RATIO, hNeed, 170), 170, 360);
      keys.push({ id: newId(), t: t, cx: (xs * z + ox) / 640, cy: (ys * z + oy) / 360, h: hNative / 360, ease: 'ease' });
    });
    edit.crop = keys;
    return keys.length;
  }

  root.EditCore = {
    FPS: FPS, RATIO: RATIO, FX_TYPES: FX_TYPES, FX_DEFAULT: FX_DEFAULT, EASE: EASE, newId: newId,
    blank: blank, normalize: normalize, cropAt: cropAt, speedAt: speedAt, compile: compile, pieceAt: pieceAt,
    srcToOut: srcToOut, rateAt: rateAt, frameAt: frameAt, srcRect: srcRect, draw: draw, audioPlan: audioPlan,
    atempoChain: atempoChain, tickToTime: tickToTime, markers: markers, addFx: addFx, hype: hype, autoTrack: autoTrack,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.EditCore;
})(typeof window !== 'undefined' ? window : globalThis);
