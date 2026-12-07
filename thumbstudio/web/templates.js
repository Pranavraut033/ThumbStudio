'use strict';
// Helpers and the 16 templates (cinema ... lantern) plus `custom`, which draws any generated design.
// A classic script: its top-level names (SLOTS, TITLE_BOX, settings(), ...) stay global for editor.js and the tests.
const $ = id => document.getElementById(id);
const W = 2560, H = 1440;
let LABEL = 'COMPLETE EDITION';   // the small label line: the adapter's caps.defaults.label replaces it at start
// per-book colours are not served by the API: every book gets the defaults
const ACC = 'rgb(168,28,34)', INK = 'rgb(26,22,18)', TONE = [[16, 14, 12], [236, 214, 160]];
const SL = [['title_size', 'Title size', .5, 1.6, .001, 1], ['title_x', 'Title x', -.3, .3, .001, 0], ['title_y', 'Title y', -.3, .3, .001, 0]];
// the Mac system face first (on a Mac it wins, so renders stay as designed), then an open fallback (web/fonts, tools/fetch_fonts.py)
const FONTS = {caslon: '400 Spx "Big Caslon", "Libre Caslon Text"', clar: '400 Spx "Superclarendon", "Zilla Slab"', clarb: '900 Spx "Superclarendon", "Zilla Slab"',
               didot: '400 Spx "Didot", "Playfair Display"', didotb: '700 Spx "Didot", "Playfair Display"', copper: '700 Spx "Copperplate", "Cinzel"',
               hoefi: 'italic 400 Spx "Hoefler Text", "EB Garamond"', bodoni: '700 Spx "Bodoni 72", "Bodoni Moda"',
               snell: '900 Spx "Snell Roundhand", "Pinyon Script"', hoefbi: 'italic 900 Spx "Hoefler Text", "EB Garamond"',
               iowan: '400 Spx "Iowan Old Style", "Sorts Mill Goudy"', baskerville: '400 Spx "Baskerville", "Libre Baskerville"', cochin: '400 Spx "Cochin", "Cormorant"',
               futura: '400 Spx "Futura", "Jost"', rockwell: '400 Spx "Rockwell", "Arvo"'};
// the same fallbacks by family name, for the families a generated design names
const FB = {'Big Caslon': 'Libre Caslon Text', 'Superclarendon': 'Zilla Slab', 'Didot': 'Playfair Display', 'Bodoni 72': 'Bodoni Moda',
            'Copperplate': 'Cinzel', 'Hoefler Text': 'EB Garamond', 'Snell Roundhand': 'Pinyon Script', 'Iowan Old Style': 'Sorts Mill Goudy',
            'Baskerville': 'Libre Baskerville', 'Cochin': 'Cormorant', 'Futura': 'Jost', 'Rockwell': 'Arvo'};
// per-template colour defaults: ground (board / paper / dark), accent (red ink, rules, gilt), text (title ink)
const COLS = {cinema: {ground: '#060504', accent: '#e8d6aa', text: '#f6eede'}, bigtype: {ground: '#100e0c', accent: '#ecd6a0', text: '#faf6ec'},
              label: {ground: '#f1e8d0', accent: '#a81c22', text: '#14100c'}, yellowback: {ground: '#eec434', accent: '#a81c22', text: '#100c08'},
              periodical: {ground: '#ece4d2', accent: '#a81c22', text: '#16120e'}, triptych: {ground: '#0a0908', accent: '#d6be8c', text: '#f6eede'},
              playbill: {ground: '#f0e4c8', accent: '#a81c22', text: '#1a1612'}, vignette: {ground: '#0a0807', accent: '#c9a45c', text: '#f4ecd8'},
              card: {ground: '#0f3d2a', accent: '#c9a14a', text: '#f0cf6a'}, linocut: {ground: '#efe6cf', accent: '#b3262c', text: '#14110e'},
              inksketch: {ground: '#f2ead6', accent: '#8a3a24', text: '#4a3220'}, frame: {ground: '#3a2418', accent: '#e2be70', text: '#f0d898'},
              chapbook: {ground: '#eadfc4', accent: '#b0242a', text: '#1b1612'}, deco: {ground: '#1d3b4a', accent: '#e0b04a', text: '#f3ead2'},
              cigcard: {ground: '#2a1d17', accent: '#b8862e', text: '#2a1d17'}, lantern: {ground: '#0b0907', accent: '#c9a24e', text: '#1a140e'}};
const FONT_KEYS = Object.keys(FONTS);   // before custom() adds its own ct / ca keys
// the Type panel's resting values: every template then draws exactly as it always did
const TYPE0 = {title_font: '', author_font: '', shadow: 'own', shadow_col: '#000000', shadow_size: 40, outline_w: 0, outline_col: '#000000'};
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const cols = s => [s.c_ground, s.c_accent, s.c_text].map(hx);   // [ground, accent, text] as [r,g,b]
const rgba = (a, o) => 'rgba(' + a.join(',') + ',' + o + ')';

let books = [], cur = null, fontsOk = false, cost = 0;
// pictures: slot 0 is the main one, a triptych draws all three left to right; x/y = focus 0..1, z = zoom 1..4
let pics = [], activeSlot = 0;
let SLOTS = [], TITLE_BOX = null;   // canvas-px rectangles of the last render: pictures {i,x,y,w,h} and the title {x,y,w,h}
const slot = (i, x, y, w, h) => { SLOTS.push({i, x, y, w, h}); };
const imgs = {};
let onLoaded = null;   // the open gallery sets this: a tile that needed an image still loading is drawn again when one arrives

// ---------- small canvas helpers ----------
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rgb = a => 'rgb(' + a.join(',') + ')';
function fnt(k, s) { return FONTS[k].replace('S', Math.floor(s)) + ',serif'; }
function tw(g, t, sp) { g.letterSpacing = sp + 'px'; return g.measureText(t).width - (t.length ? sp : 0); }
function fit(g, k, t, maxw, start, sp = 0) {
  let s = start;
  while (s > 10) { g.font = fnt(k, s); if (tw(g, t, sp) <= maxw) break; s -= 2; }
  return s;
}
function text(g, k, size, t, x, y, fill, sp = 0, anchor = 'l') {
  g.font = fnt(k, size); g.fillStyle = fill; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const w = tw(g, t, sp);
  g.fillText(t, anchor === 'm' ? x - w / 2 : anchor === 'r' ? x - w : x, y);
}
const tk = (s, k) => s.title_font || k, ak = (s, k) => s.author_font || k;   // the Type panel's font choice, or the template's own
// every title line and author line goes through here: the Type panel's shadow / outline, and TITLE_BOX for the editor
function titleText(g, s, role, k, size, t, x, y, fill, sp = 0, anchor = 'l') {
  const sh = s.shadow !== 'own', ol = s.outline_w > 0;
  if (sh || ol) g.save();
  if (sh) {
    const z = +s.shadow_size || 0;
    g.shadowColor = s.shadow === 'none' ? 'rgba(0,0,0,0)' : s.shadow_col;
    g.shadowBlur = s.shadow === 'soft' ? z : 0;
    g.shadowOffsetX = g.shadowOffsetY = s.shadow === 'soft' ? z * .15 : s.shadow === 'hard' ? z * .3 : 0;
  }
  if (ol) {
    g.font = fnt(k, size); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const w = tw(g, t, sp);
    g.strokeStyle = s.outline_col; g.lineWidth = s.outline_w * 2; g.lineJoin = 'round';
    g.strokeText(t, anchor === 'm' ? x - w / 2 : anchor === 'r' ? x - w : x, y);
  }
  text(g, k, size, t, x, y, fill, sp, anchor);
  if (role === 'title' && t && g.canvas === $('canvas')) {
    const w = tw(g, t, sp), x0 = anchor === 'm' ? x - w / 2 : anchor === 'r' ? x - w : x, m = g.measureText(t), M = g.getTransform();
    const ys = [y - m.actualBoundingBoxAscent, y + m.actualBoundingBoxDescent], xs = [x0, x0 + w], px = [], py = [];
    for (const a of xs) for (const b of ys) { px.push(a * M.a + b * M.c + M.e); py.push(a * M.b + b * M.d + M.f); }
    const b = {x0: Math.min(...px), y0: Math.min(...py), x1: Math.max(...px), y1: Math.max(...py)};
    if (TITLE_BOX) { b.x0 = Math.min(b.x0, TITLE_BOX.x); b.y0 = Math.min(b.y0, TITLE_BOX.y); b.x1 = Math.max(b.x1, TITLE_BOX.x + TITLE_BOX.w); b.y1 = Math.max(b.y1, TITLE_BOX.y + TITLE_BOX.h); }
    TITLE_BOX = {x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0};
  }
  if (sh || ol) g.restore();
}
function box(g, x0, y0, x1, y1, w, col) { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(x0 + w / 2, y0 + w / 2, x1 - x0 - w, y1 - y0 - w); }
function line(g, x0, y, x1, w, col) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// PIL ImageChops.overlay with a gaussian-noise layer of sigma amt, same noise on all three channels
function grain(g, w, h, amt, seed = 1) {
  const id = g.getImageData(0, 0, w, h), d = id.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() + r() + r() - 1.5) * 2 * amt;
    for (let c = 0; c < 3; c++) { const b = d[i + c] / 255; d[i + c] += n * 2 * Math.min(b, 1 - b); }
  }
  g.putImageData(id, 0, 0);
}
function paper(g, w, h, col) { g.fillStyle = rgb(col); g.fillRect(0, 0, w, h); grain(g, w, h, 10); }
function lut(hist, total, cutoff) {
  const cut = total * cutoff / 100; let lo = 0, hi = 255, a = 0;
  while (lo < 255 && a + hist[lo] <= cut) a += hist[lo++];
  a = 0; while (hi > 0 && a + hist[hi] <= cut) a += hist[hi--];
  const L = new Uint8Array(256);
  for (let i = 0; i < 256; i++) L[i] = hi > lo ? Math.max(0, Math.min(255, Math.round((i - lo) * 255 / (hi - lo)))) : i;
  return L;
}
function grayAC(c, cutoff) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = c.width * c.height;
  const g = new Uint8Array(n), h = new Array(256).fill(0);
  for (let i = 0; i < n; i++) { g[i] = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000 | 0; h[g[i]]++; }
  const L = lut(h, n, cutoff);
  for (let i = 0; i < n; i++) g[i] = L[g[i]];
  return g;
}
// grey values -> lo..hi (optionally through mid at 127), then k of the way toward lo
function colorize(g, w, h, lo, hi, mid, k = 0) {
  const c = mk(w, h), x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data;
  for (let i = 0; i < w * h; i++) {
    const v = g[i];
    for (let j = 0; j < 3; j++) {
      let o = mid ? (v < 127 ? lo[j] + (mid[j] - lo[j]) * v / 127 : mid[j] + (hi[j] - mid[j]) * (v - 127) / 128) : lo[j] + (hi[j] - lo[j]) * v / 255;
      d[4 * i + j] = o * (1 - k) + lo[j] * k;
    }
    d[4 * i + 3] = 255;
  }
  x.putImageData(id, 0, 0); return c;
}
// the stills carry a cream deckled fade: keep the middle unless the plate is wide
function inner(im) {
  const w = im.naturalWidth, h = im.naturalHeight;
  if (Math.abs(w / h - 1) > .2) return [0, 0, w, h];
  const x = Math.floor(w * .09), y = Math.floor(h * .09);
  return [x, y, Math.floor(w * .91) - x, Math.floor(h * .91) - y];
}
function crop(im, w, h, ax = .5, ay = .5, zoom = 1) {
  const c = mk(w, h), g = c.getContext('2d');
  if (!im) { g.fillStyle = '#28241f'; g.fillRect(0, 0, w, h); return c; }
  const [x, y, sw, sh] = inner(im), s = Math.max(w / sw, h / sh) * zoom, vw = w / s, vh = h / s;
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, x + (sw - vw) * ax, y + (sh - vh) * ay, vw, vh, 0, 0, w, h);
  return c;
}
function img(p) {
  if (!p || !cur) return null;
  const k = cur.slug + '|' + p;
  if (!imgs[k]) { const im = new Image(); im.onload = () => { redraw(); if (onLoaded) onLoaded(); }; im.src = '/img?book=' + encodeURIComponent(cur.slug) + '&p=' + encodeURIComponent(p); imgs[k] = im; }
  return imgs[k].complete && imgs[k].naturalWidth ? imgs[k] : null;
}
const art = (s, w, h, i = 0) => {
  const q = s.pics[i] || {p: '', x: .5, y: .5, z: 1}, c = crop(img(q.p), w, h, q.x, q.y, q.z);
  if (s.tone !== 'grey') return c;
  const o = mk(w, h), x = o.getContext('2d'); x.filter = 'grayscale(1)'; x.drawImage(c, 0, 0); return o;
};

// ---------- templates (2x of the original print designs) ----------
let shade = null, shadeK = '';
function cinema(g, s) {
  const [G, A, T] = cols(s);
  g.drawImage(art(s, W, H), 0, 0); slot(0, 0, 0, W, H);
  if (!shade || shadeK !== s.c_ground) {
    shadeK = s.c_ground; shade = mk(W, H);
    const x = shade.getContext('2d'), id = x.createImageData(W, H), d = id.data;
    for (let y = 0; y < H; y++) {
      const b = Math.min(1, Math.max(0, 1.6 * (y / H - 60 / 255)));
      for (let px = 0; px < W; px++) {
        const i = 4 * (y * W + px);
        d[i] = G[0]; d[i + 1] = G[1]; d[i + 2] = G[2]; d[i + 3] = 255 * .92 * Math.max(b, Math.max(0, 1 - 1.25 * px / W));
      }
    }
    x.putImageData(id, 0, 0);
  }
  g.drawImage(shade, 0, 0);
  const n = s.lines.length, fs = fit(g, tk(s, 'caslon'), s.longest, 1640, 340, 12) * s.title_size, y = H - 140 - (n - 1) * fs;
  g.save(); g.translate(s.dx, s.dy);
  g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 56;
  titleText(g, s, 'author', ak(s, 'hoefi'), 88, s.author, 128, y - fs * .95, rgb(A), 2);
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'caslon'), fs, t, 120, y + i * fs, rgb(T), 12));
  g.restore();
}
function bigtype(g, s) {
  const [lo, hi, T] = cols(s), mid = lo.map((a, i) => ((a + hi[i]) >> 1) - 10);
  slot(0, 0, 0, W, H);
  if (s.tone === 'auto') g.drawImage(colorize(grayAC(art(s, W, H), 2), W, H, lo, hi, mid, .45), 0, 0);
  else { g.drawImage(art(s, W, H), 0, 0); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, W, H); }   // colour / grey: the painting itself, dimmed for the type
  const n = s.lines.length, fs = fit(g, tk(s, 'bodoni'), s.longest, W - 280, 520) * s.title_size, y0 = (H - fs * .92 * n) / 2 + fs * .78;
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'copper'), 60, s.author.toUpperCase(), W / 2, y0 - fs * .95, rgb(hi), 16, 'm');
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'bodoni'), fs, t, W / 2, y0 + i * fs * .92, rgb(T), 0, 'm'));
  text(g, 'copper', 44, LABEL, W / 2, y0 + (n - 1) * fs * .92 + 128, rgb(hi), 12, 'm');
  g.restore();
}
function label(g, s) {
  const [G, A, T] = cols(s), ACC = rgb(A), INK = rgb(T);
  g.drawImage(art(s, W, H), 0, 0); slot(0, 0, 0, W, H);
  const lw = 1200, lh = 660, lab = mk(lw, lh), l = lab.getContext('2d');
  paper(l, lw, lh, G);
  box(l, 28, 28, lw - 28, lh - 28, 12, ACC); box(l, 52, 52, lw - 52, lh - 52, 4, ACC);
  const fs = fit(l, tk(s, 'clarb'), s.longest, lw - 160, 220) * s.title_size;
  let y = 140 + fs * .8;
  titleText(l, s, 'author', ak(s, 'hoefi'), 72, 'by ' + s.author, lw / 2, y - fs * .9 + 8, INK, 0, 'm');
  y += 36;
  for (const t of s.lines) { titleText(l, s, 'title', tk(s, 'clarb'), fs, t, lw / 2, y, INK, 0, 'm'); y += fs * .98; }
  text(l, 'copper', 36, LABEL, lw / 2, lh - 88, ACC, 8, 'm');
  const a = 2.2 * Math.PI / 180, ew = lw * Math.cos(a) + lh * Math.sin(a), eh = lw * Math.sin(a) + lh * Math.cos(a);
  if (g.canvas === $('canvas')) TITLE_BOX = {x: 88 + s.dx, y: 80 + s.dy, w: ew, h: eh};   // the title is drawn on the label, so the label is the box
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 48; g.shadowOffsetX = 28; g.shadowOffsetY = 36;
  g.translate(88 + s.dx + ew / 2, 80 + s.dy + eh / 2); g.rotate(-a);
  g.drawImage(lab, -lw / 2, -lh / 2);
  g.restore();
}
function yellowback(g, s) {
  const [G, A, T] = cols(s), ACC = rgb(A);
  paper(g, W, H, G);
  const pa = art(s, 1200, 1240), px = pa.getContext('2d'), id = px.getImageData(0, 0, 1200, 1240), d = id.data;
  for (let c = 0; c < 3; c++) {   // autocontrast cutoff 1 per channel, then posterize to 3 bits
    const h = new Array(256).fill(0);
    for (let i = c; i < d.length; i += 4) h[d[i]]++;
    const L = lut(h, 1200 * 1240, 1);
    for (let i = c; i < d.length; i += 4) d[i] = L[d[i]] & 0xE0;
  }
  px.putImageData(id, 0, 0);
  const K = rgb(T);
  box(g, 28, 28, W - 28, H - 28, 10, K); box(g, 52, 52, W - 52, H - 52, 4, K);
  g.filter = 'blur(1px)'; g.drawImage(pa, 100, 100); g.filter = 'none';   // ponytail: blur(1px) stands in for SMOOTH_MORE
  slot(0, 100, 100, 1200, 1240);
  box(g, 100, 100, 1300, 1340, 12, K);
  const cx = 1930, n = s.lines.length, fs = fit(g, tk(s, 'clarb'), s.longest, 1080, 300) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  let y = H / 2 - (n * fs * 1.02 + 240) / 2 + 40;
  titleText(g, s, 'author', ak(s, 'clar'), 72, s.author.toUpperCase(), cx, y, ACC, 6, 'm');
  line(g, cx - 240, y + 52, cx + 240, 6, K);
  y += 72 + fs;
  for (const t of s.lines) { titleText(g, s, 'title', tk(s, 'clarb'), fs, t, cx, y, K, 0, 'm'); y += fs * 1.02; }
  line(g, cx - 240, y - fs * .55, cx + 240, 6, K);
  text(g, 'clar', 48, LABEL, cx, y - fs * .55 + 104, ACC, 6, 'm');
  g.restore();
  grain(g, W, H, 6);
}
function periodical(g, s) {
  const [G, , T] = cols(s);
  paper(g, W, H, G);
  const band = 500, K = rgb(T);
  // ponytail: no SHARPEN pass on the engraving
  slot(0, 80, band, W - 160, H - band - 80);
  if (s.tone === 'colour') g.drawImage(art(s, W - 160, H - band - 80), 80, band);
  else g.drawImage(colorize(grayAC(art(s, W - 160, H - band - 80), 2), W - 160, H - band - 80, T, G), 80, band);
  box(g, 80, band, W - 80, H - 80, 6, K);
  const fs = fit(g, tk(s, 'didotb'), s.lines.join(' '), W - 200, 300) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  const dl = (s.kicker ? s.kicker.toUpperCase() + '  ·  ' : '') + s.author.toUpperCase() + '  ·  ' + LABEL;
  titleText(g, s, 'author', ak(s, 'copper'), fit(g, ak(s, 'copper'), dl, W - 200, 48, 10), dl, W / 2, 124, K, 10, 'm');
  titleText(g, s, 'title', tk(s, 'didotb'), fs, s.lines.join(' '), W / 2, 184 + fs * .82, K, 0, 'm');
  g.restore();
  line(g, 80, 160, W - 80, 8, K); line(g, 80, 176, W - 80, 2, K);
  line(g, 80, band - 44, W - 80, 2, K); line(g, 80, band - 28, W - 80, 8, K);
  grain(g, W, H, 4);
}
function triptych(g, s) {
  const [G, A, T] = cols(s);
  g.fillStyle = rgb(G); g.fillRect(0, 0, W, H);
  const pw = 840, gap = 20;
  for (let i = 0; i < 3; i++) { g.drawImage(art(s, pw, H, i), i * (pw + gap), 0); slot(i, i * (pw + gap), 0, pw, H); }
  const bh = 440, by = 500, K = rgb(A);
  g.fillStyle = rgba(G, 225 / 255); g.fillRect(0, by, W, bh);
  const tt = s.lines.join(' '), fs = fit(g, tk(s, 'didot'), tt, W - 320, 240, 8) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'copper'), 52, s.author.toUpperCase(), W / 2, by + 120, K, 16, 'm');
  titleText(g, s, 'title', tk(s, 'didot'), fs, tt, W / 2, by + 140 + fs * .82, rgb(T), 8, 'm');
  g.restore();
  text(g, 'copper', 40, LABEL, W / 2, by + bh - 44, K, 12, 'm');
  line(g, 0, by, W, 4, K); line(g, 0, by + bh, W, 4, K);
}
function playbill(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length;
  paper(g, W, H, G); grain(g, W, H, 4);
  const px = 80, py = 560, pw = W - 160, ph = H - 60 - py;
  g.drawImage(art(s, pw, ph), px, py); slot(0, px, py, pw, ph);
  box(g, px, py, px + pw, py + ph, 6, rgb(T));
  const sz = s.lines.map(t => fit(g, tk(s, 'clarb'), t, W - 200, 170)), avail = 330, tot = sz.reduce((a, b) => a + b * .92, 0), k = Math.min(1, (avail - 28 * n) / tot) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  const au = s.author.toUpperCase(), ay = 100;
  titleText(g, s, 'author', ak(s, 'clar'), 48, au, W / 2, ay, rgb(A), 10, 'm');
  g.font = fnt(ak(s, 'clar'), 48); const aw2 = tw(g, au, 10);
  line(g, 100, ay - 16, W / 2 - aw2 / 2 - 30, 4, rgb(A)); line(g, W / 2 + aw2 / 2 + 30, ay - 16, W - 100, 4, rgb(A));
  let y = ay + 30;
  s.lines.forEach((t, i) => {
    const fs = sz[i] * k; y += fs * .9;
    titleText(g, s, 'title', tk(s, 'clarb'), fs, t, W / 2, y, rgb(i % 2 ? A : T), 0, 'm');
    y += fs * .08 + 14;
    if (i < n - 1) { line(g, 100, y, W - 100, 4, rgb(T)); y += 14; }
  });
  text(g, 'copper', 34, LABEL, W / 2, y + 40, rgb(T), 10, 'm');
  g.restore();
}
function vignette(g, s) {
  const [G, A, T] = cols(s);
  g.drawImage(art(s, W, H), 0, 0); slot(0, 0, 0, W, H);
  g.save(); g.translate(W / 2, H / 2); g.scale(1, H / W);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, W * .55);
  rg.addColorStop(0, rgba(G, 0)); rg.addColorStop(.4, rgba(G, 0)); rg.addColorStop(1, rgba(G, .96));
  g.fillStyle = rg; g.fillRect(-W, -W, 2 * W, 2 * W); g.restore();
  const lg = g.createLinearGradient(0, 0, 0, 620);
  lg.addColorStop(0, rgba(G, .92)); lg.addColorStop(1, rgba(G, 0));
  g.fillStyle = lg; g.fillRect(0, 0, W, 620);
  const n = s.lines.length, fs = fit(g, tk(s, 'caslon'), s.longest.toUpperCase(), 1800, 200, 24) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 28;
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'caslon'), fs, t.toUpperCase(), W / 2, 70 + fs * .8 + i * fs * 1.05, rgb(T), 24, 'm'));
  const ry = 70 + fs * .8 + (n - 1) * fs * 1.05 + 44;
  line(g, W / 2 - 120, ry, W / 2 + 120, 4, rgb(A));
  titleText(g, s, 'author', ak(s, 'hoefi'), 72, s.author, W / 2, ry + 84, rgb(T), 2, 'm');
  g.restore();
  text(g, 'copper', 32, LABEL, W / 2, H - 56, rgb(A), 10, 'm');
}
function card(g, s) {
  const [G, A, T] = cols(s);
  g.fillStyle = rgb(G); g.fillRect(0, 0, W, H);
  box(g, 36, 36, W - 36, H - 36, 3, rgb(A)); box(g, 52, 52, W - 52, H - 52, 3, rgb(A));
  const pw = W - 220, ph = H - 220;
  g.save(); g.beginPath(); g.roundRect(110, 110, pw, ph, 40); g.clip(); g.drawImage(art(s, pw, ph), 110, 110); g.restore(); slot(0, 110, 110, pw, ph);
  g.strokeStyle = rgb(A); g.lineWidth = 4; g.beginPath(); g.roundRect(112, 112, pw - 4, ph - 4, 38); g.stroke();
  text(g, 'copper', 30, LABEL, 112, 94, rgb(A), 10);
  const n = s.lines.length, fs = fit(g, tk(s, 'snell'), s.longest, 1700, 300) * s.title_size;
  g.save(); g.translate(s.dx, s.dy); g.translate(210, H - 230); g.rotate(-6 * Math.PI / 180);
  const top = -(n - 1) * fs * .9 - fs * .8 - 50, bw = (g.font = fnt(tk(s, 'snell'), fs), tw(g, s.longest, 0));
  g.filter = 'blur(40px)'; g.fillStyle = 'rgba(10,14,10,.72)'; g.beginPath(); g.roundRect(-60, top - 60, bw + 120, fs * .3 - top + 120, 60); g.fill(); g.filter = 'none';
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 24; g.shadowOffsetX = 4; g.shadowOffsetY = 8;
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'snell'), fs, t, 0, (i - (n - 1)) * fs * .9, rgb(T)));
  g.shadowColor = 'transparent';
  titleText(g, s, 'author', ak(s, 'copper'), 50, s.author.toUpperCase(), 0, -(n - 1) * fs * .9 - fs * .8, rgb(A), 12);
  g.restore();
}
function linocut(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length, bw = W - 160, bh = Math.round(H * .7) - 80;
  paper(g, W, H, G);
  const a = art(s, bw, bh); slot(0, 80, 80, bw, bh);
  if (s.tone === 'auto') {
    const c = mk(bw, bh), x = c.getContext('2d'), d = a.getContext('2d').getImageData(0, 0, bw, bh), o = d.data;
    for (let i = 0; i < o.length; i += 4) {
      const v = (o[i] * .299 + o[i + 1] * .587 + o[i + 2] * .114) / 255, k = v < .36 ? T : v < .58 ? A : G;
      o[i] = k[0]; o[i + 1] = k[1]; o[i + 2] = k[2]; o[i + 3] = 255;
    }
    x.putImageData(d, 0, 0); grain(x, bw, bh, 24, 3); g.drawImage(c, 80, 80);
  } else g.drawImage(a, 80, 80);
  box(g, 80, 80, 80 + bw, 80 + bh, 6, rgb(T));
  const fs = Math.min(fit(g, tk(s, 'clarb'), s.longest, 1800, 200), 250 / (n * .95)) * s.title_size, y0 = 80 + bh;
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'clar'), 40, s.author.toUpperCase(), 100, y0 + 64, rgb(A), 8);
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'clarb'), fs, t, 100, y0 + 74 + fs * .9 + i * fs * .95, rgb(T)));
  text(g, 'copper', 32, LABEL, 100, y0 + 74 + fs * .9 + (n - 1) * fs * .95 + 56, rgb(A), 10);
  g.restore();
  grain(g, W, H, 3);
}
function inksketch(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length;
  paper(g, W, H, G);
  const a = art(s, W, H); slot(0, 0, 0, W, H);
  if (s.tone === 'auto') {
    const w = W / 2, h = H / 2, sm = mk(w, h), sx = sm.getContext('2d');
    sx.drawImage(a, 0, 0, w, h);
    const d = sx.getImageData(0, 0, w, h).data, L = new Float32Array(w * h), e = sx.createImageData(w, h), o = e.data;
    for (let i = 0; i < w * h; i++) L[i] = d[4 * i] * .299 + d[4 * i + 1] * .587 + d[4 * i + 2] * .114;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1];
      const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
      o[4 * i] = T[0]; o[4 * i + 1] = T[1]; o[4 * i + 2] = T[2]; o[4 * i + 3] = Math.max(0, Math.min(255, (Math.hypot(gx, gy) - 40) * 2));
    }
    sx.putImageData(e, 0, 0); g.drawImage(sm, 0, 0, W, H);
    g.save(); g.globalAlpha = .28; g.globalCompositeOperation = 'multiply'; g.drawImage(a, 0, 0); g.restore();
  } else g.drawImage(a, 0, 0);
  const fs = fit(g, tk(s, 'hoefbi'), s.longest, 1800, 200) * s.title_size;
  g.save(); g.translate(s.dx, s.dy);
  g.font = fnt(tk(s, 'hoefbi'), fs);
  const bw = tw(g, s.longest, 0), bh = n * fs + 130, cx = 120 + bw / 2, cy = 100 + bh / 2 - 20;
  g.save(); g.translate(cx, cy); g.scale(bw / 2 + 80, bh / 2 + 40);
  const bg = g.createRadialGradient(0, 0, 0, 0, 0, 1.6);
  bg.addColorStop(0, rgba(G, .96)); bg.addColorStop(.625, rgba(G, .96)); bg.addColorStop(1, rgba(G, 0));
  g.fillStyle = bg; g.fillRect(-2, -2, 4, 4); g.restore();
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'hoefbi'), fs, t, 120, 100 + fs * .8 + i * fs, rgb(T)));
  titleText(g, s, 'author', ak(s, 'hoefi'), 64, s.author, 120, 100 + fs * .8 + (n - 1) * fs + 90, rgb(T));
  g.restore();
  text(g, 'copper', 32, LABEL, 120, H - 60, rgb(A), 10);
}
// ---------- custom: draws any generated design (a spec, boxes as fractions of W/H) ----------
const fontOf = (f, b, i) => (i ? 'italic ' : '') + (b ? 700 : 400) + ' Spx "' + f + '"' + (FB[f] ? ', "' + FB[f] + '"' : '');
function shp(c, x, y, w, h, k) {
  if (k === 'rounded') c.roundRect(x, y, w, h, 40);
  else if (k === 'oval' || k === 'circle') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
  else if (k === 'arch') { const r = Math.min(w / 2, h); c.moveTo(x, y + r); c.arc(x + w / 2, y + r, r, Math.PI, 0); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath(); }
  else c.rect(x, y, w, h);
}
function filt(c, f, G, T) {
  const w = c.width, h = c.height, o = mk(w, h), x = o.getContext('2d');
  if (f === 'duotone') return colorize(grayAC(c, 2), w, h, hx(G), hx(T));
  if (f === 'grey') x.filter = 'grayscale(1)'; else if (f === 'sepia') x.filter = 'sepia(1)';
  x.drawImage(c, 0, 0); x.filter = 'none';
  if (f === 'darken') { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, w, h); }
  if (f === 'posterize') { const id = x.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = Math.round(d[i] / 85) * 85; x.putImageData(id, 0, 0); }
  return o;
}
const accOf = sp => (sp.rules[0] || {}).colour || (sp.border.width > 0 ? sp.border.colour : sp.label.colour);
const specCols = sp => ({ground: sp.background.colour, accent: accOf(sp), text: sp.title.colour});
function custom(g, s) {
  const sp = s.spec, bg = sp.background, pi = sp.picture, ti = sp.title, au = sp.author, bo = sp.border, G = s.c_ground, T = s.c_text;
  const aDef = accOf(sp), P = o => s.c_accent.toLowerCase() === aDef.toLowerCase() ? o : s.c_accent;   // accent picker overrides all accent-group colours once changed
  // background
  if (bg.kind === 'gradient') { const lg = g.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, G); lg.addColorStop(1, bg.colour2); g.fillStyle = lg; }
  else g.fillStyle = G;
  g.fillRect(0, 0, W, H);
  if (bg.kind === 'cloth') {
    g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.10)'; g.beginPath(); for (let y = 0; y < H; y += 6) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); for (let x = 0; x < W; x += 6) { g.moveTo(x, 0); g.lineTo(x, H); } g.stroke();
  }
  if (bg.grain > 0) grain(g, W, H, bg.grain * 20);
  if (bg.kind === 'paper') {
    const r = rng(11); g.lineWidth = 1.5; g.strokeStyle = 'rgba(90,70,50,.07)'; g.beginPath();
    for (let i = 0; i < 1400; i++) { const x = r() * W, y = r() * H, a = r() * 6.3, l = 30 + r() * 60; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); }
    g.stroke();
  }
  // picture
  let x = pi.x * W, y = pi.y * H, w = pi.w * W, h = pi.h * H;
  if (pi.shape === 'full') { x = y = 0; w = W; h = H; }
  if (pi.shape === 'circle') { const r = Math.min(w, h); x += (w - r) / 2; y += (h - r) / 2; w = h = r; }
  const pic = filt(art(s, Math.round(w), Math.round(h)), pi.filter, G, T); slot(0, x, y, Math.round(w), Math.round(h));
  if (pi.shape === 'full' || !(pi.fade > 0)) {
    g.save(); g.beginPath(); shp(g, x, y, w, h, pi.shape); g.clip(); g.drawImage(pic, x, y); g.restore();
    if (pi.border_width > 0 && pi.shape !== 'full') { g.strokeStyle = P(pi.border_colour); g.lineWidth = pi.border_width; g.beginPath(); shp(g, x, y, w, h, pi.shape); g.stroke(); }
  } else {   // fade: draw the picture through a blurred copy of the shape
    const b = pi.fade * Math.min(w, h) * .15, m = mk(W, H), mx = m.getContext('2d'), t = mk(W, H), tx = t.getContext('2d');
    mx.filter = 'blur(' + b + 'px)'; mx.fillStyle = '#fff'; mx.beginPath(); shp(mx, x + 2 * b, y + 2 * b, Math.max(1, w - 4 * b), Math.max(1, h - 4 * b), pi.shape); mx.fill();
    tx.drawImage(pic, x, y); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(m, 0, 0); g.drawImage(t, 0, 0);
  }
  // rules and border
  for (const r of sp.rules) { g.strokeStyle = P(r.colour); g.lineWidth = r.width; g.beginPath(); g.moveTo(r.x1 * W, r.y1 * H); g.lineTo(r.x2 * W, r.y2 * H); g.stroke(); }
  if (bo.width > 0) {
    const i = bo.inset * W; box(g, i, i, W - i, H - i, bo.width, P(bo.colour));
    if (bo.double) box(g, i + 12, i + 12, W - i - 12, H - i - 12, Math.max(2, bo.width / 2), P(bo.colour));
  }
  // title block: author, lines, label
  const n = s.lines.length, L = s.lines.map(t => ti.case === 'upper' ? t.toUpperCase() : t.toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()));
  FONTS.ct = fontOf(ti.font, ti.bold, false); FONTS.ca = fontOf(au.font, false, au.italic);
  const kt = tk(s, 'ct'), ka = ak(s, 'ca');
  const bx = ti.x * W, by = ti.y * H, bw = ti.w * W, bh = ti.h * H, hasA = au.placement !== 'none', lab = sp.label.show;
  const hk = n * 1.08 + (hasA ? au.size * 1.35 : 0) + (lab ? .3 : 0), lg = L.reduce((a, b) => b.length > a.length ? b : a, '');
  let fs = Math.min(400, bh / hk);
  for (; fs > 12; fs -= 2) { g.font = fnt(kt, fs); if (tw(g, lg, ti.spacing * fs) <= bw) break; }
  const anc = {left: 'l', centre: 'm', right: 'r'}[ti.align], ax = {left: bx, centre: bx + bw / 2, right: bx + bw}[ti.align];
  // the size slider scales the fitted size, but the block never leaves the canvas (60 px margin)
  const M = 60, room = anc === 'l' ? W - M - ax : anc === 'r' ? ax - M : 2 * Math.min(ax - M, W - M - ax);
  let k = s.title_size;
  g.font = fnt(kt, fs * k); while (k > .2 && (tw(g, lg, ti.spacing * fs * k) > room || fs * k * hk > H - 2 * M)) { k *= .97; g.font = fnt(kt, fs * k); }
  fs *= k;
  const asz = Math.max(14, au.size * fs), tot = fs * hk, sx = ti.spacing * fs;
  const ty = Math.min(H - M - tot, Math.max(M, by + (bh - tot) / 2));
  const lsz = Math.max(24, fs * .12);
  g.font = fnt(kt, fs); let bW = tw(g, lg, sx);
  if (hasA) { g.font = fnt(ka, asz); bW = Math.max(bW, tw(g, s.author, 2)); }
  if (lab) { g.font = fnt('copper', lsz); bW = Math.max(bW, tw(g, LABEL, 8)); }
  g.save(); g.translate(s.dx, s.dy);
  if (ti.plate) {
    const pad = 50, px = {l: ax, m: ax - bW / 2, r: ax - bW}[anc] - pad;
    g.filter = 'blur(30px)'; g.globalAlpha = .88; g.fillStyle = ti.plate; g.beginPath(); g.roundRect(px, ty - pad, bW + 2 * pad, tot + 2 * pad, 50); g.fill(); g.filter = 'none'; g.globalAlpha = 1;
  }
  if (ti.shadow) { g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 24; }
  let cy = ty;
  const author = () => { titleText(g, s, 'author', ka, asz, s.author, ax, cy + asz, P(au.colour), 2, anc); cy += asz * 1.35; };
  if (hasA && au.placement === 'above') author();
  L.forEach((t, i) => titleText(g, s, 'title', kt, fs, t, ax, cy + fs * .85 + i * fs * 1.08, T, sx, anc));
  cy += n * fs * 1.08;
  if (hasA && au.placement === 'below') author();
  if (lab) text(g, 'copper', lsz, LABEL, ax, cy + lsz * 1.2, P(sp.label.colour), 8, anc);
  g.restore();
}

// ---------- frame: a painted binding plate with a black window; the picture shows through the window ----------
const FR = {};
function frameData(p) {
  if (!p || !cur) return null;
  const k = cur.slug + '|' + p;
  if (!FR[k]) {
    const q = '?book=' + encodeURIComponent(cur.slug) + '&p=' + encodeURIComponent(p), f = FR[k] = {}, m = new Image();
    api('/api/frame/info' + q).then(r => { if (r.ok) { f.info = r.data; COLS.frame.ground = r.data.cloth; redraw(); if (onLoaded) onLoaded(); } });
    m.onload = () => {
      const c = mk(W, H), x = c.getContext('2d');
      x.drawImage(m, 0, 0, W, H);
      const id = x.getImageData(0, 0, W, H), d = id.data;
      for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i];   // grey -> alpha (white = window)
      x.putImageData(id, 0, 0); f.mask = c;
      const o = mk(W, H), ox = o.getContext('2d'), e = mk(W, H), ex = e.getContext('2d');   // soft shadow just inside the window edge
      ox.fillStyle = 'rgba(0,0,0,.75)'; ox.fillRect(0, 0, W, H); ox.globalCompositeOperation = 'destination-out'; ox.drawImage(c, 0, 0);
      ex.filter = 'blur(24px)'; ex.drawImage(o, 0, 0); f.edge = e;
      redraw(); if (onLoaded) onLoaded();
    };
    m.src = '/frame_mask.png' + q;
  }
  const f = FR[k]; return f.info && f.mask ? f : null;
}
function frame(g, s) {
  const [G, A, T] = cols(s), pl = img(s.frame), f = frameData(s.frame);
  g.fillStyle = rgb(G); g.fillRect(0, 0, W, H);
  if (!pl || !f) return;
  g.drawImage(pl, 0, 0, W, H);
  const [x0, y0, x1, y1] = f.info.window;
  if (x1 - x0 > 8 && y1 - y0 > 8) {
    const t = mk(W, H), x = t.getContext('2d');
    x.drawImage(art(s, x1 - x0, y1 - y0), x0, y0); slot(0, x0, y0, x1 - x0, y1 - y0);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(f.mask, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.drawImage(f.edge, 0, 0);
    g.drawImage(t, 0, 0);
  }
  const [a0, b0, a1, b1] = f.info.text_box, bw = a1 - a0, bh = b1 - b0, left = a1 <= x0;
  const L = s.lines.map(t => t.toUpperCase()), n = L.length, lg = L.reduce((a, b) => b.length > a.length ? b : a, '');
  const fs = Math.min(fit(g, tk(s, 'caslon'), lg, bw, 340, 6), bh / (1.32 + (n - 1) * 1.05 + .75)) * s.title_size;
  const top = b0 + (bh - fs * (1.32 + (n - 1) * 1.05 + .75)) / 2, cx = left ? a0 : (a0 + a1) / 2, an = left ? 'l' : 'm';
  const hi = T.map(v => Math.round(v + (255 - v) * .3));
  const ink = (y, size) => { const lgr = g.createLinearGradient(0, y - size * .8, 0, y); lgr.addColorStop(0, rgb(hi)); lgr.addColorStop(1, rgb(T)); return lgr; };
  g.save(); g.translate(s.dx, s.dy);
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 10; g.shadowOffsetY = 4;
  const ya = top + fs * .4;
  titleText(g, s, 'author', ak(s, 'hoefi'), fs * .5, s.author, cx, ya, ink(ya, fs * .5), 2, an);
  let y = top + fs * 1.32;
  L.forEach((t, i) => { const yy = y + i * fs * 1.05; titleText(g, s, 'title', tk(s, 'caslon'), fs, t, cx, yy, ink(yy, fs), 6, an); });
  y += (n - 1) * fs * 1.05;
  const rw = Math.min(bw, fs * 1.2), rx = left ? cx : cx - rw / 2;
  line(g, rx, y + fs * .3, rx + rw, 4, rgb(A));
  text(g, 'copper', Math.max(24, fs * .14), LABEL, cx, y + fs * .75, rgb(A), 8, an);
  g.restore();
}

// ---------- M-P: chapbook, deco, cigcard, lantern ----------
const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));   // a, k of the way toward b
const lumc = c => c[0] * .299 + c[1] * .587 + c[2] * .114;
function chapbook(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length;
  paper(g, W, H, G); grain(g, W, H, 4);
  // a border of printer's flowers (a four-petal flower, then a small diamond) every 48 px along all four edges
  const flower = (x, y) => {
    g.fillStyle = rgb(T); g.beginPath(); g.ellipse(x, y, 16, 6, 0, 0, 2 * Math.PI); g.ellipse(x, y, 16, 6, Math.PI / 2, 0, 2 * Math.PI); g.fill();
    g.fillStyle = rgb(A); g.beginPath(); g.arc(x, y, 5, 0, 2 * Math.PI); g.fill();
  };
  const diamond = (x, y) => { g.fillStyle = rgb(A); g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.lineTo(x - 7, y); g.closePath(); g.fill(); };
  const nx = Math.round((W - 60) / 48), ny = Math.round((H - 60) / 48), sx = (W - 60) / nx, sy = (H - 60) / ny;
  for (let i = 0; i <= nx; i++) for (const y of [30, H - 30]) (i % 2 ? diamond : flower)(30 + i * sx, y);
  for (let j = 1; j < ny; j++) for (const x of [30, W - 30]) (j % 2 ? diamond : flower)(x, 30 + j * sy);
  box(g, 62, 62, W - 62, H - 62, 5, rgb(T)); box(g, 74, 74, W - 74, H - 74, 2, rgb(T));
  // the woodcut: blurred, stretched, then cut hard to ink and paper (the darkest ~42%)
  const bx = 120, by = 120, bw = Math.round(W * .55) - bx, bh = H - 2 * by;
  const a = art(s, bw, bh); slot(0, bx, by, bw, bh);
  if (s.tone === 'auto') {
    // adaptive cut: ink where a pixel is darker than its neighbourhood (box mean, radius 18) or in the darkest 18% overall, then fattened
    const boxMean = (src, r) => {
      const t = new Float32Array(bw * bh), o = new Float32Array(bw * bh);
      for (let y = 0; y < bh; y++) {
        let sum = 0; const row = y * bw;
        for (let x = -r; x < bw; x++) {
          if (x + r < bw) sum += src[row + x + r];
          if (x - r - 1 >= 0) sum -= src[row + x - r - 1];
          if (x >= 0) t[row + x] = sum / (Math.min(bw - 1, x + r) - Math.max(0, x - r) + 1);
        }
      }
      for (let x = 0; x < bw; x++) {
        let sum = 0;
        for (let y = -r; y < bh; y++) {
          if (y + r < bh) sum += t[(y + r) * bw + x];
          if (y - r - 1 >= 0) sum -= t[(y - r - 1) * bw + x];
          if (y >= 0) o[y * bw + x] = sum / (Math.min(bh - 1, y + r) - Math.max(0, y - r) + 1);
        }
      }
      return o;
    };
    const v = grayAC(a, 2), h = new Array(256).fill(0);
    for (let i = 0; i < v.length; i++) h[v[i]]++;
    let cut = 0, acc = 0; while (cut < 255 && acc + h[cut] < v.length * .18) acc += h[cut++];
    const mean = boxMean(v, 18), m = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) m[i] = v[i] < mean[i] - 6 || v[i] < cut ? 255 : 0;
    const fat = boxMean(m, 1);
    const c = mk(bw, bh), x = c.getContext('2d'), id = x.createImageData(bw, bh), d = id.data;
    for (let i = 0; i < v.length; i++) { const k = fat[i] > 85 ? T : G; d[4 * i] = k[0]; d[4 * i + 1] = k[1]; d[4 * i + 2] = k[2]; d[4 * i + 3] = 255; }
    x.putImageData(id, 0, 0); grain(x, bw, bh, 8, 5); g.drawImage(c, bx, by);
  } else g.drawImage(a, bx, by);
  box(g, bx, by, bx + bw, by + bh, 8, rgb(T));
  // the type column: author in small caps, the first title line in red, the rest in black, the label between short rules
  const cx = (bx + bw + W - 120) / 2 + 20, cw = W - 120 - (bx + bw) - 100;
  const sz = s.lines.map(t => fit(g, tk(s, 'caslon'), t, cw, 320)), au = s.author.toUpperCase();
  const asz = fit(g, ak(s, 'caslon'), au, cw, 56, 8), tot = sz.reduce((p, q) => p + q * 1.02, 0), k = Math.min(1, 700 / tot) * s.title_size;
  const full = asz + 56 + tot * k + 44 + 34 + 24, top = by + Math.max(0, (bh - full) / 2);
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'caslon'), asz, au, cx, top + asz, rgb(T), 8, 'm');
  line(g, cx - 110, top + asz + 28, cx + 110, 4, rgb(A));
  let y = top + asz + 56;
  s.lines.forEach((t, i) => {
    const fs = sz[i] * k; y += fs * .8;
    titleText(g, s, 'title', tk(s, 'caslon'), fs, t, cx, y, rgb(i ? T : A), 0, 'm');
    y += fs * .22;
  });
  y += 22; line(g, cx - 110, y, cx + 110, 4, rgb(A));
  text(g, 'copper', 34, LABEL, cx, y + 56, rgb(T), 8, 'm');
  line(g, cx - 110, y + 84, cx + 110, 4, rgb(A));
  g.restore();
}
function deco(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length;
  g.fillStyle = rgb(G); g.fillRect(0, 0, W, H);
  const px = 860, py = 70, pw = W - 70 - px, ph = 800, by = 930, st = 36;
  // sunburst behind the left of the poster, rising from a half-sun on the band
  g.save(); g.beginPath(); g.rect(0, 0, 820, by); g.clip();
  for (let i = 0; i < 14; i++) {
    const a0 = Math.PI + i * Math.PI / 14, a1 = a0 + Math.PI / 28;
    g.fillStyle = rgba(A, .2); g.beginPath(); g.moveTo(420, by); g.lineTo(420 + 1400 * Math.cos(a0), by + 1400 * Math.sin(a0)); g.lineTo(420 + 1400 * Math.cos(a1), by + 1400 * Math.sin(a1)); g.closePath(); g.fill();
  }
  [[170, A], [135, G], [100, A], [65, G], [30, A]].forEach(([r, c]) => { g.fillStyle = rgb(c); g.beginPath(); g.arc(420, by, r, Math.PI, 2 * Math.PI); g.fill(); });
  g.restore();
  // the picture in a tall panel with stepped corners, posterised to four flat tones
  const step = (x0, y0, x1, y1, m) => {
    const p = [[x0 + 2 * m, y0], [x1 - 2 * m, y0], [x1 - 2 * m, y0 + m], [x1 - m, y0 + m], [x1 - m, y0 + 2 * m], [x1, y0 + 2 * m], [x1, y1 - 2 * m], [x1 - m, y1 - 2 * m], [x1 - m, y1 - m], [x1 - 2 * m, y1 - m], [x1 - 2 * m, y1], [x0 + 2 * m, y1],
               [x0 + 2 * m, y1 - m], [x0 + m, y1 - m], [x0 + m, y1 - 2 * m], [x0, y1 - 2 * m], [x0, y0 + 2 * m], [x0 + m, y0 + 2 * m], [x0 + m, y0 + m], [x0 + 2 * m, y0 + m]];
    g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
  };
  let pic = art(s, pw, ph);
  if (s.tone === 'auto') {
    // autocontrast, then four flat tones: ground darkened 45%, ground lightened 20%, a mid of ground and accent, the light text
    const v = grayAC(pic, 1), tn = [mixc(G, [0, 0, 0], .45), mixc(G, [255, 255, 255], .2), mixc(G, A, .5), T];
    const c = mk(pw, ph), x = c.getContext('2d'), id = x.createImageData(pw, ph), d = id.data;
    for (let i = 0; i < v.length; i++) { const k = tn[Math.min(3, v[i] >> 6)]; d[4 * i] = k[0]; d[4 * i + 1] = k[1]; d[4 * i + 2] = k[2]; d[4 * i + 3] = 255; }
    x.putImageData(id, 0, 0); pic = c;
  }
  g.save(); step(px, py, px + pw, py + ph, st); g.clip(); g.fillStyle = rgb(mixc(G, [0, 0, 0], .25)); g.fillRect(px, py, pw, ph); g.drawImage(pic, px, py); g.restore(); slot(0, px, py, pw, ph);
  g.lineJoin = 'miter'; g.strokeStyle = rgb(A);
  step(px, py, px + pw, py + ph, st); g.lineWidth = 10; g.stroke();
  step(px - 24, py - 24, px + pw + 24, py + ph + 24, st + 12); g.lineWidth = 4; g.stroke();
  step(px - 44, py - 44, px + pw + 44, py + ph + 44, st + 24); g.lineWidth = 3; g.stroke();
  // the band: a solid slab at the bottom, wide futura caps
  g.fillStyle = rgb(T); g.fillRect(0, by, W, H - by);
  line(g, 0, by + 18, W, 6, rgb(A)); line(g, 0, by + 34, W, 3, rgb(A));
  const L = s.lines.map(t => t.toUpperCase()), au = s.author.toUpperCase();
  const fs = Math.min(fit(g, tk(s, 'futura'), s.longest.toUpperCase(), W - 220, 260, 26), 320 / (n * 1.03)) * s.title_size, top = by + 130 + Math.max(0, (340 - n * fs * 1.03) / 2);
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'futura'), 46, au, W / 2, by + 108, rgb(G), 18, 'm');
  L.forEach((t, i) => titleText(g, s, 'title', tk(s, 'futura'), fs, t, W / 2, top + fs * .8 + i * fs * 1.03, rgb(G), 26, 'm'));
  g.restore();
}
function cigcard(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length, face = mixc([239, 227, 196], G, .1);
  paper(g, W, H, G);
  const cx = 230, cy = 60, cw = W - 2 * cx, ch = H - 2 * cy;
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 70; g.shadowOffsetY = 26;
  g.fillStyle = rgb(face); g.beginPath(); g.roundRect(cx, cy, cw, ch, 56); g.fill(); g.restore();
  g.strokeStyle = rgb(A); g.lineWidth = 6; g.beginPath(); g.roundRect(cx + 20, cy + 20, cw - 40, ch - 40, 40); g.stroke();
  g.lineWidth = 2.5; g.beginPath(); g.roundRect(cx + 36, cy + 36, cw - 72, ch - 72, 28); g.stroke();
  // the picture in an oval in the upper part of the card
  const ow = 1860, oh = 700, ox = (W - ow) / 2, oy = cy + 60, ex = W / 2, ey = oy + oh / 2;
  g.save(); g.beginPath(); g.ellipse(ex, ey, ow / 2, oh / 2, 0, 0, 2 * Math.PI); g.clip(); g.drawImage(art(s, ow, oh), ox, oy); g.restore(); slot(0, ox, oy, ow, oh);
  g.strokeStyle = rgb(A); g.lineWidth = 8; g.beginPath(); g.ellipse(ex, ey, ow / 2, oh / 2, 0, 0, 2 * Math.PI); g.stroke();
  g.strokeStyle = rgb(T); g.lineWidth = 3; g.beginPath(); g.ellipse(ex, ey, ow / 2 + 14, oh / 2 + 14, 0, 0, 2 * Math.PI); g.stroke();
  // the caption plate: No. 1, the title, the author
  const fs = Math.min(fit(g, tk(s, 'clarb'), s.longest, cw - 260, 240), 320 / (n * .95)) * s.title_size, blk = n * fs * .95 + 66;
  const top = oy + oh + 85 + Math.min(60, Math.max(0, (cy + ch - 36 - oy - oh - 85 - blk) / 2));
  g.save(); g.translate(s.dx, s.dy);
  text(g, 'copper', 38, 'No. 1  ·  ' + LABEL, W / 2, oy + oh + 76, rgb(T), 8, 'm');
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'clarb'), fs, t, W / 2, top + fs * .78 + i * fs * .95, rgb(T), 0, 'm'));
  titleText(g, s, 'author', ak(s, 'rockwell'), 46, s.author.toUpperCase(), W / 2, top + n * fs * .95 + 66, rgb(T), 8, 'm');
  g.restore();
}
function lantern(g, s) {
  const [G, A, T] = cols(s), n = s.lines.length;
  g.fillStyle = rgb(G); g.fillRect(0, 0, W, H);
  const R = 625, cx = 760, cy = H / 2, d = 2 * R, x0 = cx - R, y0 = cy - R;
  const gl = g.createRadialGradient(cx, cy, R * .9, cx, cy, R * 1.4); gl.addColorStop(0, rgba(A, .16)); gl.addColorStop(1, rgba(A, 0));
  g.fillStyle = gl; g.fillRect(0, 0, W, H);
  // the slide: hand-tinted (desaturated, then a warm tint multiplied in), edges falling away to the dark
  let pic = art(s, d, d);
  if (s.tone === 'auto') {
    const t = mk(d, d), x = t.getContext('2d'); x.filter = 'saturate(.4) brightness(1.2)'; x.drawImage(pic, 0, 0); x.filter = 'none';
    x.globalCompositeOperation = 'multiply'; x.fillStyle = rgb(mixc(A, [255, 255, 255], .4)); x.fillRect(0, 0, d, d); pic = t;
  }
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.clip(); g.drawImage(pic, x0, y0);
  const vg = g.createRadialGradient(cx, cy, R * .55, cx, cy, R); vg.addColorStop(0, rgba(G, 0)); vg.addColorStop(1, rgba(G, .88));
  g.fillStyle = vg; g.fillRect(x0, y0, d, d); g.restore(); slot(0, x0, y0, d, d);
  // the brass ring: two strokes and a highlight
  g.lineCap = 'round'; g.strokeStyle = rgb(A); g.lineWidth = 26; g.beginPath(); g.arc(cx, cy, R + 16, 0, 2 * Math.PI); g.stroke();
  g.lineWidth = 8; g.beginPath(); g.arc(cx, cy, R - 4, 0, 2 * Math.PI); g.stroke();
  g.strokeStyle = rgb(mixc(A, [255, 255, 255], .6)); g.lineWidth = 8; g.beginPath(); g.arc(cx, cy, R + 16, Math.PI * 1.05, Math.PI * 1.45); g.stroke(); g.lineCap = 'butt';
  // the paper slide label
  const lx = 1470, ly = 200, lw = W - 70 - lx, lh = H - 2 * ly, lc = lx + lw / 2, cw = lw - 140;
  g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 40; g.shadowOffsetY = 14; g.fillStyle = '#ebe0c2'; g.fillRect(lx, ly, lw, lh); g.restore();
  grain(g, W, H, 3);
  box(g, lx + 16, ly + 16, lx + lw - 16, ly + lh - 16, 3, rgb(T)); box(g, lx + 28, ly + 28, lx + lw - 28, ly + lh - 28, 1.5, rgb(T));
  const zt = ly + 220, zh = lh - 440, fs = Math.min(fit(g, tk(s, 'didotb'), s.longest, cw, 240), zh / (n * 1.02)) * s.title_size, top = zt + (zh - n * fs * 1.02) / 2;
  g.save(); g.translate(s.dx, s.dy);
  titleText(g, s, 'author', ak(s, 'hoefi'), fit(g, ak(s, 'hoefi'), s.author, cw, 66), s.author, lc, ly + 150, rgb(T), 2, 'm');
  line(g, lc - 120, ly + 182, lc + 120, 3, rgb(T));
  s.lines.forEach((t, i) => titleText(g, s, 'title', tk(s, 'didotb'), fs, t, lc, top + fs * .8 + i * fs * 1.02, rgb(T), 0, 'm'));
  line(g, lc - 120, ly + lh - 150, lc + 120, 3, rgb(T));
  text(g, 'copper', 34, LABEL, lc, ly + lh - 90, rgb(T), 8, 'm');
  g.restore();
}
const TPL = {cinema, bigtype, label, yellowback, periodical, triptych, playbill, vignette, card, linocut, inksketch, frame, chapbook, deco, cigcard, lantern};
