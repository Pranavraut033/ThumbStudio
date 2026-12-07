'use strict';
// The editor: template list, controls <-> state, undo, direct editing on the canvas, books, save, think, art queue.
// Loaded after templates.js (a classic script: it uses that file's globals, and SLOTS / TITLE_BOX / settings() / applyState() stay global).

// ---------- what this server's adapter can do (/api/caps): controls whose feature is absent stay hidden ----------
let CAPS = {name: 'ThumbStudio', brains: [], features: {}, defaults: {}};
const FEAT = {art: 'Generate picture', newstill: 'New picture from the book', enhance: 'Enhance', publish: 'Publish…', seal: 'Seal', frame_new: 'New frame for this book'};
const has = f => !!(CAPS.features && CAPS.features[f]);
const lab = f => (CAPS.features && CAPS.features[f]) || FEAT[f];
const hasArt = () => ['art', 'newstill', 'enhance', 'frame_new'].some(has);   // anything that queues pictures to be made
function applyCaps(c) {
  CAPS = {name: c.name || 'ThumbStudio', brains: c.brains || [], features: c.features || {}, defaults: c.defaults || {}};
  document.title = CAPS.name;
  if (typeof CAPS.defaults.label === 'string') LABEL = CAPS.defaults.label;
  if (typeof CAPS.defaults.kicker === 'string') $('kicker').value = CAPS.defaults.kicker;
  $('seal_section').hidden = !has('seal'); $('seal_label').textContent = lab('seal');
  $('enhance').hidden = !has('enhance'); $('enhance').textContent = lab('enhance');
  $('yt_set').hidden = $('video_line').hidden = !has('publish'); $('yt_set').textContent = lab('publish');
  $('off_why').hidden = !(has('enhance') || has('publish'));
  $('newstill').hidden = !has('newstill'); $('newstill').textContent = lab('newstill');
  $('art_box').hidden = !has('art'); $('flow_go').textContent = lab('art');
  $('newart').hidden = !(has('art') || has('newstill'));
  $('frame_new').hidden = !has('frame_new'); $('frame_new').textContent = lab('frame_new');
  $('takes_section').hidden = $('logs').hidden = !hasArt();
  $('brain').replaceChildren(...CAPS.brains.map(b => new Option(b.label || b.id, b.id)));
  $('think_ctl').hidden = !CAPS.brains.length;
  $('note_field').hidden = !(CAPS.brains.length || has('newstill') || has('frame_new'));
}

// ---------- the template list: built-ins, frame, kept templates (tpl:<id>), this session's last 6 unsaved designs ----------
let tpls = [], designs = [];   // designs: newest first; designs[0] is the 'custom' option, designs[i] is 'new:<i+1>'
const specOf = v => v === 'custom' ? designs[0] : v.startsWith('new:') ? designs[+v.slice(4) - 1] : v.startsWith('tpl:') ? (tpls.find(t => 'tpl:' + t.id === v) || {}).spec : null;
const colsFor = v => COLS[v] || (specOf(v) ? specCols(specOf(v)) : COLS.cinema);
function ui() {
  const t = $('template').value;
  $('frame_row').hidden = t !== 'frame';
  $('tpl_keep').hidden = !(t === 'custom' || t.startsWith('new:'));
}
function fillTpl(sel = $('template').value) {
  const t = $('template');
  t.querySelectorAll('[data-d]').forEach(o => o.remove());
  $('tpl_group').replaceChildren(...tpls.map(x => new Option(x.name, 'tpl:' + x.id)));
  designs.forEach((d, i) => { const o = new Option('✦ new ' + (i + 1) + ': ' + d.name, i ? 'new:' + (i + 1) : 'custom'); o.dataset.d = 1; t.append(o); });
  t.value = [...t.options].some(o => o.value === sel) ? sel : 'cinema';
  $('think').textContent = thinkLabel();
  ui();
}
const thinkLabel = () => designs.length ? 'Reroll design' : 'Think';
async function loadTpls() { const r = await api('/api/templates'); if (r.ok) tpls = r.data; fillTpl(); }
// make a spec the current design: a kept template if it is one, else the newest (or matching) unsaved design
function adopt(sp, t) {
  if (t.startsWith('tpl:') && tpls.some(x => 'tpl:' + x.id === t)) fillTpl(t);
  else {
    let i = designs.findIndex(d => JSON.stringify(d) === JSON.stringify(sp));
    if (i < 0) { designs = [sp, ...designs].slice(0, 6); i = 0; }
    fillTpl(i ? 'new:' + (i + 1) : 'custom');
  }
  loadCols();
}

// ---------- controls <-> state ----------
$('sliders').innerHTML = SL.map(([id, name, mn, mx, st, df]) =>
  `<div class="field inline"><label for="${id}">${name}</label><input type="range" id="${id}" min="${mn}" max="${mx}" step="${st}" value="${df}"><output id="${id}_v" for="${id}"></output></div>`).join('');

function settings() {
  const t = $('template').value, sp = specOf(t);   // a generated design is stored as 'custom' + its spec, so a saved one reopens exactly
  const s = {template: sp && !t.startsWith('tpl:') ? 'custom' : t, spec: sp, frame: $('frame_plate').value, still: pics[0] ? pics[0].p : '', trio: pics.map(q => q.p), pics: pics.map(q => ({...q})), title_lines: $('title_lines').value.split('\n').map(x => x.trim()).filter(Boolean), author: $('author').value, kicker: $('kicker').value, seal: $('seal').checked, seal_where: $('seal_where').value, seal_style: $('seal_style').value, tone: $('tone').value, c_ground: $('c_ground').value, c_accent: $('c_accent').value, c_text: $('c_text').value,
             title_font: $('title_font').value, author_font: $('author_font').value, shadow: $('shadow').value, shadow_col: $('shadow_col').value, shadow_size: +$('shadow_size').value, outline_w: +$('outline_w').value, outline_col: $('outline_col').value};
  for (const [id] of SL) s[id] = parseFloat($(id).value);
  return s;
}
function loadCols() { const c = colsFor($('template').value); $('c_ground').value = c.ground; $('c_accent').value = c.accent; $('c_text').value = c.text; }
function sync() {
  for (const [id] of SL) $(id + '_v').textContent = (+$(id).value).toFixed(2);
  $('shadow_size_v').textContent = $('shadow_size').value; $('outline_w_v').textContent = $('outline_w').value;
}
// fill in what the templates read from the settings
function prep(s) {
  s.lines = s.title_lines.length ? s.title_lines : [''];
  s.longest = s.lines.reduce((a, b) => b.length > a.length ? b : a, '');
  s.dx = s.title_x * W; s.dy = s.title_y * H;
}
function paint(g, s) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.letterSpacing = '0px';
  const f = cur && (TPL[s.template] || (s.spec ? custom : null)); if (f) f(g, s);
}
const PREVIEWS = ['pv_search', 'pv_home', 'pv_sidebar'];
function draw() {
  if (!fontsOk) return;
  const s = settings(), g = $('canvas').getContext('2d');
  prep(s); SLOTS = []; TITLE_BOX = null;
  paint(g, s);
  if (s.seal && has('seal')) { const im = sealImg(sealUrl(s)); if (im.complete && im.naturalWidth) g.drawImage(im, 0, 0, W, H); }
  for (const id of PREVIEWS) { const c = $(id), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage($('canvas'), 0, 0, c.width, c.height); }
  ovDraw();
}
// WCAG relative luminance / contrast on '#rrggbb'
function lum(h) { const [r, g, b] = hx(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// the adapter's seal overlay (/seal.png, only when it offers the seal feature), placed as on its live thumbnails
// match: disc = the lighter of ground and text; ink = accent if it contrasts >= 3 with the disc, else the darker of ground and text
function sealUrl(s) {
  let u = '/seal.png?where=' + s.seal_where;
  if (s.seal_style === 'classic') return u;
  const light = lum(s.c_ground) >= lum(s.c_text) ? s.c_ground : s.c_text, dark = light === s.c_ground ? s.c_text : s.c_ground;
  const ink = contrast(s.c_accent, light) >= 3 ? s.c_accent : dark;
  return u + '&ink=' + encodeURIComponent(ink) + '&disc=' + encodeURIComponent(light);
}
const SEALS = {};
function sealImg(url) {
  if (!SEALS[url]) { const im = new Image(); im.onload = redraw; im.src = url; SEALS[url] = im; }
  return SEALS[url];
}
// three slots, padded with stills not used yet (as the triptych always did)
function padPics(a) {
  const r = a.slice(0, 3);
  for (const p of (cur && cur.stills) || []) if (r.length < 3 && !r.some(q => q.p === p)) r.push({p, x: .5, y: .5, z: 1});
  while (r.length < 3) r.push({p: '', x: .5, y: .5, z: 1});
  return r;
}
let pend = 0;
function redraw() { if (!pend) pend = requestAnimationFrame(() => { pend = 0; draw(); }); }
function applyState(x) {
  const sl = x.settings || x;
  const sp = x.spec || sl.spec, t = x.template || sl.template;
  if (sp && t && (t === 'custom' || t.startsWith('new:') || t.startsWith('tpl:'))) adopt(sp, t);
  else if (x.template && COLS[x.template]) { $('template').value = x.template; loadCols(); ui(); }
  if (sl.frame) $('frame_plate').value = sl.frame;
  for (const c of ['c_ground', 'c_accent', 'c_text']) if (sl[c]) $(c).value = sl[c];
  const pp = x.pics || sl.pics;
  if (pp) pics = padPics(pp.slice(0, 3).map(q => ({p: q.p || '', x: q.x ?? .5, y: q.y ?? .5, z: q.z ?? 1})));
  else if (x.still || x.trio) {   // saved before pictures had their own focus: only a triptych's middle picture used still_x/y/scale
    const T = {x: sl.still_x ?? .5, y: sl.still_y ?? .5, z: sl.still_scale ?? 1}, D = () => ({x: .5, y: .5, z: 1});
    if ($('template').value === 'triptych') {
      const t = (x.trio ? x.trio.slice(0, 3) : [x.still]).map(p => ({p, ...D()}));
      pics = padPics(t); if (pics[1]) Object.assign(pics[1], T);
    } else {
      const st = x.still || (pics[0] && pics[0].p) || '';
      pics = padPics([{p: st, ...T}, ...(x.trio || []).filter(p => p !== st).slice(0, 2).map(p => ({p, ...D()}))]);
    }
  }
  for (const [k, d] of Object.entries(TYPE0)) $(k).value = sl[k] ?? d;
  if (x.title_lines) $('title_lines').value = x.title_lines.join('\n');
  if (x.author != null) $('author').value = x.author;
  if (x.kicker != null) $('kicker').value = x.kicker;
  if (x.seal != null) $('seal').checked = !!x.seal;
  if (x.seal_where) $('seal_where').value = x.seal_where;
  if (sl.seal_style) $('seal_style').value = sl.seal_style;
  if (x.tone) $('tone').value = x.tone;
  for (const [id] of SL) if (sl[id] != null) $(id).value = sl[id];
  sync(); mark(); redraw();
}
function split(t) {
  const w = t.toUpperCase().split(/\s+/).filter(Boolean);
  if (w.length < 2 || t.length <= 12) return [w.join(' ')];
  let b = 1, bd = 1e9;
  for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; b = i; } }
  return [w.slice(0, b).join(' '), w.slice(b).join(' ')];
}
async function api(url, body) {
  const r = await fetch(url, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : undefined);
  let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
  return {ok: r.ok, status: r.status, data};
}

// ---------- stills grid ----------
function renderStills() {
  const el = $('stills'); el.innerHTML = '';
  for (const p of cur.stills) {
    const d = document.createElement('button'); d.type = 'button'; d.className = 'st'; d.dataset.path = p; d.title = p;
    d.innerHTML = `<img alt="" loading="lazy" src="/img?book=${encodeURIComponent(cur.slug)}&p=${encodeURIComponent(p)}&w=240">`;
    d.onclick = () => {
      if (pics[activeSlot]) pics[activeSlot].p = p;
      $('stills_dlg').close(); mark(); redraw(); push();
    };
    el.appendChild(d);
  }
  mark();
}
const nSlots = () => $('template').value === 'triptych' ? 3 : 1;
function openStills(i) {
  activeSlot = i; $('stills_title').textContent = 'Choose picture ' + (i + 1); mark(); $('stills_dlg').showModal();
}
$('stills_open').onclick = () => openStills(activeSlot < nSlots() ? activeSlot : 0);
$('stills_close').onclick = () => $('stills_dlg').close();
// one button per picture the current template draws
function renderSlots() {
  const el = $('slots'); el.replaceChildren();
  if (!cur) return;
  for (let i = 0; i < nSlots(); i++) {
    const p = pics[i] && pics[i].p, b = document.createElement('button'); b.type = 'button'; b.className = 'slotbtn'; b.dataset.slot = i;
    b.innerHTML = (p ? `<img alt="" src="/img?book=${encodeURIComponent(cur.slug)}&p=${encodeURIComponent(p)}&w=240">` : '<span class="thumb ph">none</span>') + '<small>Picture ' + (i + 1) + '</small>';
    b.onclick = () => openStills(i);
    el.appendChild(b);
  }
}
function mark() {
  renderSlots();
  const a = pics[activeSlot] ? pics[activeSlot].p : '', n = nSlots();
  for (const d of $('stills').children) {
    const p = d.dataset.path, on = p === a;
    d.classList.toggle('sel', on); d.dataset.sel = 'Picture ' + (activeSlot + 1);
    d.setAttribute('aria-pressed', on);
    d.querySelector('b')?.remove();
    const used = []; for (let i = 0; i < n; i++) if (i !== activeSlot && pics[i] && pics[i].p === p) used.push(i + 1);
    if (used.length) { const b = document.createElement('b'); b.textContent = used.join(','); d.appendChild(b); }
  }
}

// ---------- books ----------
async function loadBook(slug) {
  cur = books.find(b => b.slug === slug); if (!cur) return;
  updateTop(); fillPlates();
  $('title_lines').value = split(cur.title).join('\n');
  $('author').value = cur.author;
  pics = padPics(cur.stills.slice(0, 3).map(p => ({p, x: .5, y: .5, z: 1}))); activeSlot = 0;
  renderStills();
  const dr = readDraft(slug);   // an autosaved, unsaved look for this book
  $('draft_discard').hidden = !dr;
  if (dr) applyState(dr);
  resetHist(); redraw();
  $('why').textContent = ''; $('flow_takes').innerHTML = ''; $('flow_status').textContent = '';
  seen = null; flowStatus(); refreshSaved();
  ytJpg = null; video = has('publish') ? await api('/api/video?book=' + encodeURIComponent(slug)) : null; pickJpg(null);
}

// ---------- publishing a saved thumbnail, and enhancing it (only when the adapter offers them) ----------
let ytJpg = null, video = null;
const NEED_SAVE = 'Save first, or click a saved one';
const ENH_TIP = 'Relights the saved thumbnail: same composition and characters, only light and colour, for small sizes';
function pickJpg(jpg) {
  ytJpg = jpg; const v = video && video.data || {}, b = $('yt_set'), m = $('yt_msg');
  b.disabled = !ytJpg || !v.video || !!v.blocked;
  b.title = !ytJpg ? NEED_SAVE : (v.blocked || (!v.video ? 'No video id found for this book' : ''));
  $('enhance').disabled = !ytJpg;
  $('enhance').title = ytJpg ? ENH_TIP : NEED_SAVE;
  const why = !ytJpg ? NEED_SAVE : (v.blocked || (!v.video ? 'No video id found for this book' : ''));   // shown under the toolbar while a button is off
  const names = [has('enhance') && 'Enhance', has('publish') && 'Publish'].filter(Boolean).join(' and ');
  $('off_why').textContent = !names ? '' : !ytJpg ? names + ': ' + NEED_SAVE : (has('publish') && b.disabled ? 'Publish: ' + why : '');
  $('video_line').textContent = v.line || (v.video ? 'Video ' + v.video : '');
  m.className = ''; m.textContent = !has('publish') ? '' : v.blocked || (!v.video ? 'no video id found for this book' :
    (ytJpg ? `video ${v.video} ← ${ytJpg.split('/').pop()}` : `video ${v.video}: save, or click a saved one, first`));
}
$('enhance').onclick = async () => {
  const m = $('enh_msg'); m.className = ''; m.textContent = 'sending…';
  const r = await api('/api/flow/start', {book: cur.slug, enhance_jpg: ytJpg});
  if (!r.ok) { m.className = 'err'; m.textContent = r.status === 409 ? 'Busy with another run' : ((r.data && r.data.error) || r.status); return; }
  m.textContent = 'running: pick a take under New pictures; it then shows in Saved';
  seen = seen || new Set(); flowStatus();
};
$('yt_set').onclick = async () => {
  const b = $('yt_set'), m = $('yt_msg'), body = {book: cur.slug, jpg: ytJpg};
  b.disabled = true; m.className = ''; m.textContent = 'checking the video…';
  let r = await api('/api/youtube', {...body, apply: false});
  if (!r.ok) { m.className = 'err'; m.textContent = (r.data && r.data.error) || r.status; b.disabled = false; return; }
  if (!confirm(r.data.confirm || `Publish this image?\n\n${ytJpg}`)) { m.textContent = 'not sent'; b.disabled = false; return; }
  m.textContent = 'sending…';
  r = await api('/api/youtube', {...body, apply: true});
  b.disabled = false;
  if (r.ok && r.data.applied) m.textContent = `published (${r.data.video}) ✓`;
  else { m.className = 'err'; m.textContent = 'failed: ' + ((r.data && (r.data.error || r.data.out)) || r.status); }
};
async function refreshBooks() {
  const r = await api('/api/books'); if (!r.ok) return;
  books = r.data;
  const keep = cur && cur.slug;
  $('book').innerHTML = books.map(b => `<option value="${b.slug}">${b.title.replace(/</g, '&lt;')}</option>`).join('');
  if (keep) { $('book').value = keep; cur = books.find(b => b.slug === keep); }
  updateTop(); fillPlates();
}
// ---------- book picker ----------
function thumbEl(b, w) {
  if (!b.thumb) { const d = document.createElement('div'); d.className = 'thumb ph'; d.textContent = 'No live thumbnail yet'; return d; }
  const i = new Image(); i.className = 'thumb'; i.alt = '';
  i.src = '/img?book=' + encodeURIComponent(b.slug) + '&p=' + encodeURIComponent(b.thumb) + '&w=' + w; return i;
}
function updateTop() {
  if (!cur) return;
  $('book_open_thumb').replaceChildren(thumbEl(cur, 240));
  $('book_open_title').textContent = cur.title; $('book_open_author').textContent = cur.author;
}
function renderBooks() {
  const q = $('book_q').value.trim(), el = $('book_grid'); el.replaceChildren();
  const hit = books.filter(b => (b.title + ' ' + b.author).toLowerCase().includes(q.toLowerCase()));
  if (!hit.length) {
    const p = document.createElement('p'); p.className = 'empty'; p.textContent = `No book matches "${q}". `;
    const x = document.createElement('button'); x.type = 'button'; x.className = 'btn'; x.textContent = 'Clear search';
    x.onclick = () => { $('book_q').value = ''; renderBooks(); $('book_q').focus(); };
    p.appendChild(x); el.appendChild(p); return;
  }
  for (const b of hit) {
    const c = document.createElement('button'); c.type = 'button'; c.className = 'card bookcard'; c.dataset.slug = b.slug;
    const t = document.createElement('b'), a = document.createElement('small');
    t.textContent = b.title; a.textContent = b.author;
    c.append(thumbEl(b, 480), t, a);
    if (cur && cur.slug === b.slug) { c.setAttribute('aria-current', 'true'); const m = document.createElement('i'); m.className = 'cur'; m.textContent = 'current'; c.append(m); }
    c.onclick = () => { $('book').value = b.slug; $('book').dispatchEvent(new Event('change')); $('book_dlg').close(); };
    el.appendChild(c);
  }
}
$('book_open').onclick = () => { $('book_q').value = ''; renderBooks(); $('book_dlg').showModal(); $('book_q').focus(); };
$('book_q').oninput = renderBooks;
$('book_close').onclick = () => $('book_dlg').close();
// WebKit does not focus a clicked button, so return focus to the opener explicitly
$('book_dlg').onclose = () => $('book_open').focus();
$('stills_dlg').onclose = () => $('stills_open').focus();
$('book').onchange = () => loadBook($('book').value);
$('template').onchange = () => { loadCols(); ui(); mark(); redraw(); };
$('frame_plate').onchange = redraw;
$('cols_reset').onclick = () => { loadCols(); redraw(); push(); };
$('c_ground').oninput = $('c_accent').oninput = $('c_text').oninput = redraw;
$('title_lines').oninput = $('author').oninput = $('kicker').oninput = $('seal').onchange = $('seal_where').onchange = $('seal_style').onchange = $('tone').onchange = redraw;
const PRESETS = [['Railway yellowback', '#eec434', '#a81c22', '#100c08'], ['Christmas green & gold', '#1f4a2c', '#d4a640', '#f4ead2'],
                 ['Oxblood & cream', '#5e1219', '#d9b26a', '#f3e7cf'], ['Prussian blue', '#14263f', '#c8a24a', '#efe6d2'],
                 ['Sepia print', '#efe3c8', '#8a3b1e', '#2b1d12'], ['Holly red', '#9e1b1b', '#f0d27a', '#fff6e6'],
                 ['Midnight & silver', '#0d1220', '#b9c3cf', '#eef1f5'], ['Plum & gilt', '#3b1a36', '#d8b25c', '#f5e9dc'],
                 ['Sage & ink', '#cfd8c3', '#7a2e24', '#1d211b'], ['Noir ivory', '#0b0b0b', '#c9a24a', '#f2ece0']];
$('preset').innerHTML += PRESETS.map(([n], i) => `<option value="${i}">${n.replace('&', '&amp;')}</option>`).join('');
function setCols(g, a, t) { $('c_ground').value = g; $('c_accent').value = a; $('c_text').value = t; redraw(); push(); }
$('preset').onchange = () => { const p = PRESETS[$('preset').value]; if (p) setCols(p[1], p[2], p[3]); };
function hsl(h, s, l) {   // -> '#rrggbb'
  s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return '#' + [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0')).join('');
}
$('randomize').onclick = () => {
  const r = (a, b) => a + Math.random() * (b - a);
  let g, a, t;
  for (let i = 0; i < 500; i++) {
    g = hsl(r(0, 360), r(20, 75), Math.random() < .5 ? r(8, 22) : r(78, 92));
    t = contrast('#14110d', g) >= contrast('#f6f1e7', g) ? '#14110d' : '#f6f1e7';
    a = hsl(r(0, 360), r(45, 85), r(15, 85));
    if (contrast(t, g) >= 4.5 && contrast(a, g) >= 3) break;
  }
  setCols(g, a, t);
};
for (const [id] of SL) $(id).oninput = () => { sync(); redraw(); };
$('reset').onclick = () => { for (const [id, , , , , df] of SL) $(id).value = df; pics = pics.map(q => ({...q, x: .5, y: .5, z: 1})); sync(); redraw(); push(); };

// ---------- Type panel ----------
const fontName = k => { const f = FONTS[k], fam = f.match(/"([^"]+)"/)[1], w = f.match(/\b(\d{3})\b/)[1]; return fam + (w >= 900 ? ' Black' : w >= 700 ? ' Bold' : '') + (/^italic/.test(f) ? ' Italic' : ''); };
for (const id of ['title_font', 'author_font']) {
  $(id).replaceChildren(new Option("template's own", ''), ...FONT_KEYS.map(k => { const o = new Option(fontName(k), k); o.style.fontFamily = FONTS[k].match(/"([^"]+)"/)[0]; return o; }));
}
for (const id of ['title_font', 'author_font', 'shadow', 'shadow_col']) $(id).onchange = redraw;
for (const id of ['shadow_col', 'shadow_size', 'outline_w', 'outline_col']) $(id).oninput = () => { sync(); redraw(); };

// ---------- undo / redo and the draft ----------
let hist = [], hi = -1, pushT = 0;
const draftKey = () => 'studio-draft:' + (cur ? cur.slug : '');
function readDraft(slug) { try { const d = localStorage.getItem('studio-draft:' + slug); return d ? JSON.parse(d) : null; } catch (e) { return null; } }
function writeDraft(j) { try { localStorage.setItem(draftKey(), j); } catch (e) { /* storage off: no draft */ } }
function histBtns() { $('undo').disabled = hi <= 0; $('redo').disabled = hi >= hist.length - 1; }
function resetHist() { clearTimeout(pushT); hist = [JSON.stringify(settings())]; hi = 0; histBtns(); }
function push() {   // snapshot the current settings as a history step (and as the draft)
  clearTimeout(pushT);
  if (!cur || hi < 0) return;
  const j = JSON.stringify(settings());
  if (j === hist[hi]) return;
  hist = hist.slice(0, hi + 1); hist.push(j);
  if (hist.length > 50) hist.shift();
  hi = hist.length - 1; histBtns(); writeDraft(j);
}
function pushSoon() { clearTimeout(pushT); pushT = setTimeout(push, 400); }
function stepHist(d) {
  push();
  const n = hi + d; if (n < 0 || n >= hist.length) return;
  hi = n; applyState(JSON.parse(hist[hi])); histBtns(); writeDraft(hist[hi]);
}
$('undo').onclick = () => stepHist(-1);
$('redo').onclick = () => stepHist(1);
$('left').addEventListener('change', push);   // after the control's own handler has run
function bookDefaults() {
  $('title_lines').value = split(cur.title).join('\n'); $('author').value = cur.author;
  pics = padPics(cur.stills.slice(0, 3).map(p => ({p, x: .5, y: .5, z: 1}))); activeSlot = 0;
  for (const [id, , , , , df] of SL) $(id).value = df;
  for (const [k, d] of Object.entries(TYPE0)) $(k).value = d;
  $('tone').value = 'auto'; loadCols(); sync(); mark(); resetHist(); redraw();
}
$('draft_discard').onclick = () => {
  try { localStorage.removeItem(draftKey()); } catch (e) { /* storage off */ }
  $('draft_discard').hidden = true;
  if (cur) bookDefaults();
};

// ---------- direct editing on the canvas ----------
const ov = $('overlay');
let hover = null, sel = null, drag = null;   // {k: 'slot', i} | {k: 'title'}; sel = the last clicked one, for the arrow keys
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function cpos(e) { const b = ov.getBoundingClientRect(); return [(e.clientX - b.left) * W / b.width, (e.clientY - b.top) * H / b.height]; }
const inBox = (r, x, y) => !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
function hit(x, y) {   // the title first, then the pictures (the last drawn is on top)
  if (inBox(TITLE_BOX, x, y)) return {k: 'title'};
  for (let i = SLOTS.length - 1; i >= 0; i--) if (inBox(SLOTS[i], x, y)) return {k: 'slot', i: SLOTS[i].i};
  return null;
}
const same = (a, b) => a === b || (!!a && !!b && a.k === b.k && a.i === b.i);
const rectOf = h => !h ? null : h.k === 'title' ? TITLE_BOX : SLOTS.find(r => r.i === h.i) || null;
function view(i) {   // how crop() cuts slot i: s = canvas px per source px, vw/vh = the source window
  const r = SLOTS.find(q => q.i === i), p = pics[i], im = p && img(p.p);
  if (!r || !im) return null;
  const [, , sw, sh] = inner(im), s = Math.max(r.w / sw, r.h / sh) * p.z;
  return {r, p, sw, sh, s, vw: r.w / s, vh: r.h / s};
}
function pan(i, dx, dy) {   // the picture follows the pointer by dx, dy canvas px
  const v = view(i); if (!v) return;
  if (v.sw - v.vw > 1e-6) v.p.x = clamp(v.p.x - dx / v.s / (v.sw - v.vw), 0, 1);
  if (v.sh - v.vh > 1e-6) v.p.y = clamp(v.p.y - dy / v.s / (v.sh - v.vh), 0, 1);
}
function zoomAt(i, f, cx, cy) {   // zoom by f, the picture point under (cx, cy) stays put
  const v = view(i); if (!v) return;
  const z = clamp(v.p.z * f, 1, 4), u = (cx - v.r.x) / v.r.w, t = (cy - v.r.y) / v.r.h, s2 = v.s / v.p.z * z, vw2 = v.r.w / s2, vh2 = v.r.h / s2;
  if (v.sw - vw2 > 1e-6) v.p.x = clamp(((v.sw - v.vw) * v.p.x + u * (v.vw - vw2)) / (v.sw - vw2), 0, 1);
  if (v.sh - vh2 > 1e-6) v.p.y = clamp(((v.sh - v.vh) * v.p.y + t * (v.vh - vh2)) / (v.sh - vh2), 0, 1);
  v.p.z = z;
}
function setTitle(id, v) { const el = $(id); el.value = clamp(v, +el.min, +el.max); sync(); }
function setCursor() {
  const h = drag ? drag.h : hover;
  ov.style.cursor = !h ? 'default' : h.k === 'title' ? 'move' : drag ? 'grabbing' : 'grab';
}
function ovDraw() {
  const g = ov.getContext('2d'); g.clearRect(0, 0, W, H);
  if ($('safe').checked) {   // the player's timestamp chip (bottom right) and a 5% edge margin
    const mx = Math.round(W * .05), my = Math.round(H * .05);
    g.fillStyle = 'rgba(255,64,64,.22)';
    g.fillRect(0, 0, W, my); g.fillRect(0, H - my, W, my); g.fillRect(0, my, mx, H - 2 * my); g.fillRect(W - mx, my, mx, H - 2 * my);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(W - 40 - 280, H - 40 - 150, 280, 150);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 4; g.strokeRect(W - 40 - 280, H - 40 - 150, 280, 150);
  }
  const r = rectOf(drag ? drag.h : hover || sel);
  if (r) {
    g.save(); g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeRect(r.x, r.y, r.w, r.h);
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.setLineDash([22, 14]); g.strokeRect(r.x, r.y, r.w, r.h); g.restore();
  }
}
ov.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const [x, y] = cpos(e), h = hit(x, y); sel = hover = h;
  if (h) {
    drag = {h, x, y, lx: x, ly: y, moved: false, tx: +$('title_x').value, ty: +$('title_y').value};
    try { ov.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the move events still arrive over the canvas */ }
    e.preventDefault();
  }
  setCursor(); ovDraw();
});
ov.addEventListener('pointermove', e => {
  const [x, y] = cpos(e);
  if (drag) {
    if (drag.h.k === 'slot') pan(drag.h.i, x - drag.lx, y - drag.ly);
    else { setTitle('title_x', drag.tx + (x - drag.x) / W); setTitle('title_y', drag.ty + (y - drag.y) / H); }
    drag.lx = x; drag.ly = y; drag.moved = true; redraw(); return;
  }
  const h = hit(x, y);
  if (!same(h, hover)) hover = h;
  setCursor(); ovDraw();
});
function endDrag() {
  if (!drag) return;
  const moved = drag.moved; drag = null; setCursor(); ovDraw();
  if (moved) push();
}
ov.addEventListener('pointerup', endDrag);
ov.addEventListener('pointercancel', endDrag);
ov.addEventListener('pointerleave', () => { if (!drag) { hover = null; setCursor(); ovDraw(); } });
ov.addEventListener('wheel', e => {
  const [x, y] = cpos(e), h = hit(x, y); if (!h) return;
  e.preventDefault(); sel = h;
  if (h.k === 'slot') zoomAt(h.i, Math.exp(-e.deltaY * .0015), x, y);
  else setTitle('title_size', +$('title_size').value * Math.exp(-e.deltaY * .001));
  redraw(); pushSoon();
}, {passive: false});
ov.addEventListener('dblclick', e => {
  const [x, y] = cpos(e), h = hit(x, y); if (!h) return;
  if (h.k === 'slot') { const p = pics[h.i]; if (p) { p.x = .5; p.y = .5; p.z = 1; } }
  else { for (const [id, , , , , df] of SL) $(id).value = df; sync(); }
  redraw(); push();
});
const inText = () => { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(a.type))); };
const inField = () => { const a = document.activeElement; return !!a && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.tagName === 'INPUT'); };
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, k = (e.key || '').toLowerCase();
  if (mod && k === 's') { e.preventDefault(); $('save').click(); return; }
  if (mod && k === 'z') { if (inText()) return; e.preventDefault(); stepHist(e.shiftKey ? 1 : -1); return; }
  if (k === 'escape') { if (!document.querySelector('dialog[open]')) { hover = sel = null; setCursor(); ovDraw(); } return; }
  if (mod || e.altKey || !sel || inField() || !k.startsWith('arrow')) return;
  const d = e.shiftKey ? .05 : .01, dx = k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0, dy = k === 'arrowdown' ? 1 : k === 'arrowup' ? -1 : 0;
  e.preventDefault();
  if (sel.k === 'slot') { const r = SLOTS.find(q => q.i === sel.i); if (r) pan(sel.i, dx * d * r.w, dy * d * r.h); }
  else { setTitle('title_x', +$('title_x').value + dx * d); setTitle('title_y', +$('title_y').value + dy * d); }
  redraw(); pushSoon();
});
$('safe').onchange = ovDraw;

// ---------- template gallery: live mini-renders of every template for this book ----------
let gal = 0;
function openGallery() {
  const grid = $('tpl_grid'), job = ++gal, cells = []; grid.replaceChildren();
  for (const o of $('template').options) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tplc'; b.dataset.t = o.value;
    const c = mk(320, 180), l = document.createElement('small'); l.textContent = o.textContent;
    b.append(c, l);
    b.onclick = () => { $('template').value = o.value; $('template').dispatchEvent(new Event('change', {bubbles: true})); $('tpl_dlg').close(); };
    grid.appendChild(b); cells.push({v: o.value, c});
  }
  $('tpl_dlg').showModal();
  const off = mk(W, H), wait = [];   // wait: tiles drawn before their plate (the frame template) had loaded
  let n = 0;
  const tile = ({v, c}) => {
    let ready = true;
    try {
      const sp = specOf(v), cl = colsFor(v), s = {...settings(), template: v, spec: sp, c_ground: cl.ground, c_accent: cl.accent, c_text: cl.text};
      prep(s); off.width = W; paint(off.getContext('2d'), s);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(off, 0, 0, c.width, c.height);
      if (v === 'frame' && s.frame) ready = !!(img(s.frame) && frameData(s.frame));
    } catch (err) { /* one template failing leaves its tile empty */ }
    return ready;
  };
  onLoaded = () => {
    if (job !== gal || !$('tpl_dlg').open) { if (job === gal) onLoaded = null; return; }
    if (!wait.length || n < cells.length) return;   // still stepping: the pending tiles are retried when it ends
    for (const cell of wait.splice(0)) if (!tile(cell)) wait.push(cell);
    redraw();
  };
  const step = () => {
    if (job !== gal || !$('tpl_dlg').open) return;
    if (n >= cells.length) { redraw(); onLoaded(); return; }   // SLOTS / TITLE_BOX come back from the main canvas
    const cell = cells[n++];
    if (!tile(cell)) wait.push(cell);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$('tpl_open').onclick = openGallery;
$('tpl_close').onclick = () => $('tpl_dlg').close();
$('tpl_dlg').onclose = () => { gal++; redraw(); $('tpl_open').focus(); };

// ---------- save ----------
$('save').onclick = async () => {
  if (!cur) return;
  const msg = $('msg'); msg.className = ''; msg.textContent = 'saving…';
  draw();
  let url;   // toDataURL, not toBlob: toBlob waits ~4 s for an idle slot in headless Chrome
  for (const q of [.93, .88, .82, .75]) { url = $('canvas').toDataURL('image/jpeg', q); if ((url.length - 23) * .75 < 2000000) break; }
  const s = settings();
  const r = await api('/api/save', {book: cur.slug, template: s.template, settings: s, jpeg: url});
  if (r.ok) { msg.textContent = 'saved ' + r.data.jpg; pickJpg(r.data.jpg); refreshSaved(); } else { msg.className = 'err'; msg.textContent = 'save failed: ' + ((r.data && r.data.error) || r.status); }
};
async function refreshSaved() {
  if (!cur) return;
  const r = await api('/api/saved?book=' + encodeURIComponent(cur.slug)); if (!r.ok) return;
  const el = $('saved'); el.innerHTML = '';
  if (!r.data.length) { el.innerHTML = '<p class="empty">Nothing saved for this book yet. Save JPG keeps the design here.</p>'; return; }
  for (const it of r.data) {
    const w = document.createElement('div'); w.className = 'svw';
    const d = document.createElement('button'); d.type = 'button'; d.className = 'sv';
    d.innerHTML = `<img alt="" src="/img?book=${encodeURIComponent(cur.slug)}&p=${encodeURIComponent(it.jpg)}&w=240"><small></small>`;
    d.querySelector('small').textContent = it.template + ' · ' + it.saved;
    d.onclick = () => { applyState({...it.settings, template: it.settings.template || it.template, settings: it.settings}); pickJpg(it.jpg); push(); };
    const m = document.createElement('button'); m.type = 'button'; m.className = 'btn ghost sv-more';
    m.textContent = '⋯'; m.setAttribute('aria-label', 'More actions for ' + it.jpg.split('/').pop());
    m.setAttribute('aria-haspopup', 'menu'); m.setAttribute('aria-expanded', 'false');
    m.onclick = e => { e.stopPropagation(); openSavedMenu(m, it); };
    w.append(d, m); el.appendChild(w);
  }
}

// overflow menu on a saved image (a popover in the top layer, so the strip's scroll box doesn't clip it)
function openSavedMenu(btn, it) {
  const menu = $('sv_menu'), slug = cur.slug;
  menu.innerHTML = '<button type="button" role="menuitem" class="btn ghost">Show in Finder</button>';
  menu.firstChild.onclick = async () => {
    menu.hidePopover();
    const r = await api('/api/reveal', {book: slug, path: it.jpg});
    const msg = $('msg'); msg.className = r.ok ? '' : 'err';
    msg.textContent = r.ok ? 'shown in Finder: ' + it.jpg.split('/').pop() : 'could not show it: ' + ((r.data && r.data.error) || r.status);
  };
  menu.onkeydown = e => { if (e.key === 'Escape') { menu.hidePopover(); btn.focus(); } };
  menu.ontoggle = e => { btn.setAttribute('aria-expanded', e.newState === 'open'); if (e.newState === 'closed') btn.focus({preventScroll: true}); };
  const r = btn.getBoundingClientRect();
  menu.style.left = Math.max(8, r.right - 180) + 'px'; menu.style.top = (r.bottom + 4) + 'px';
  menu.showPopover(); menu.firstChild.focus();
}

// ---------- think ----------
$('think').onclick = async () => {
  if (!cur) return;
  const b = $('think'), why = $('why'); b.disabled = true; b.textContent = 'thinking…'; why.className = ''; why.textContent = '';
  const r = await api('/api/think', {book: cur.slug, backend: $('brain').value, note: $('note').value, current: {...settings(), rolled: (typeof designs !== 'undefined' ? designs : []).map(x => x && (x.name || (x.spec && x.spec.name))).filter(Boolean)}});
  b.disabled = false; b.textContent = thinkLabel();
  if (!r.ok) { why.className = 'err'; why.textContent = 'think failed: ' + ((r.data && r.data.error) || r.status); return; }
  const x = r.data, res = x.result;
  applyState(res); push();
  if (res.flow_prompt) $('flow_prompt').value = res.flow_prompt;
  let m = res.why + (res.spec ? '\n' + res.spec.name + ': ' + res.spec.idea : '') + '\n[' + x.backend + (x.fallback_from ? ' (fell back from ' + x.fallback_from + ')' : '') + ', ' + x.seconds + ' s';
  if (x.cost_usd != null) { cost += x.cost_usd; m += ', $' + x.cost_usd.toFixed(4) + ', session $' + cost.toFixed(4); }
  why.textContent = m + ']';
};

// saving is optional and only on this click: it keeps whichever generated design is selected
$('tpl_keep').onclick = async () => {
  const sp = specOf($('template').value), why = $('why'); if (!sp) return;
  const r = await api('/api/templates', {spec: sp, book: cur ? cur.slug : ''});
  if (!r.ok) { why.className = 'err'; why.textContent = 'keep failed: ' + ((r.data && r.data.error) || r.status); return; }
  why.className = ''; why.textContent = 'kept as template: ' + r.data.name;
  const t = await api('/api/templates'); if (t.ok) tpls = t.data;
  fillTpl('tpl:' + r.data.id); redraw();   // the pickers stay as they are: they already map onto this spec
};
function fillPlates() {
  const el = $('frame_plate'), keep = el.value, fr = (cur && cur.frames) || [];
  if (fr.length) el.replaceChildren(...fr.map(p => new Option(p.split('/').pop(), p)));
  else { const o = new Option(has('frame_new') ? 'no frame yet — make one below' : 'no frame plates in this book', ''); o.disabled = o.selected = true; el.replaceChildren(o); }
  if (fr.includes(keep)) el.value = keep;
}
$('frame_new').onclick = async () => {
  if (!cur) return;
  const b = $('frame_new'), why = $('why'), label = b.textContent;
  b.disabled = true; b.textContent = 'Designing a frame… (1-3 min)'; why.className = ''; why.textContent = '';
  const r = await api('/api/frame/new', {book: cur.slug, backend: $('brain').value, note: $('note').value});
  b.disabled = false; b.textContent = label;
  if (!r.ok) { why.className = 'err'; why.textContent = 'new frame failed: ' + ((r.data && r.data.error) || r.status); return; }
  const x = r.data;
  let m = x.variations.map((v, i) => `${i + 1}. ${v.name}: ${v.why}`).join('\n') + '\n[' + x.backend + (x.fallback_from ? ' (fell back from ' + x.fallback_from + ')' : '') + ', ' + x.seconds + ' s';
  if (x.cost_usd != null) { cost += x.cost_usd; m += ', $' + x.cost_usd.toFixed(4) + ', session $' + cost.toFixed(4); }
  why.textContent = m + ']';
  flowStatus();
};

// ---------- the picture queue (art, enhance, new frames: only when the adapter offers them) ----------
let timer = 0, seen = null, wasRunning = false;
function setLogs(open) { $('flow_status').hidden = !open; $('logs_toggle').setAttribute('aria-expanded', open); }
$('logs_toggle').onclick = () => setLogs($('flow_status').hidden);
async function flowStatus() {
  clearTimeout(timer);
  if (!cur || !hasArt()) return;
  const slug = cur.slug, r = await api('/api/flow/status?book=' + encodeURIComponent(slug));
  if (!r.ok || !cur || cur.slug !== slug) return;
  const st = r.data;
  if (st.running && !wasRunning) setLogs(true);
  wasRunning = st.running;
  $('logs_line').textContent = st.running ? 'Art: running' : 'Art: idle';
  $('flow_status').textContent = (st.running ? 'running…' : 'idle') + '\n' + st.log_tail.slice(-8).join('\n');
  const elE = $('flow_takes'), elA = $('art_takes'); elE.innerHTML = ''; elA.innerHTML = '';
  let again = st.running, fresh = false, ready = 0;
  const now = new Set();
  const imgUrl = rel => `/img?book=${encodeURIComponent(slug)}&p=${encodeURIComponent(rel)}&w=480`;
  for (const it of [...st.items].reverse()) {   // newest first
    const enh = !!it.source, d = document.createElement('div'); d.className = 'fi';
    const el = enh ? elE : elA;
    if (it.picked) {
      now.add(it.id);
      if (seen && !seen.has(it.id)) { fresh = true; refreshSaved(); if (it.final) pickJpg(it.final); }
    }
    if (it.picked || it.dismissed) {   // decided: one quiet line, newest few only
      if (el.children.length < 6) {
        d.innerHTML = '<p class="done"></p>';
        d.firstChild.textContent = (enh ? 'Enhance: ' : '') + (it.dismissed ? 'kept the original' : 'take used → ' + (it.final || it.picked).split('/').pop());
        d.firstChild.title = d.firstChild.textContent;
        el.appendChild(d);
      }
      continue;
    }
    if (it.takes.length) { again = true; ready += it.takes.length; }
    d.innerHTML = '<p></p>'; d.firstChild.textContent = enh ? 'Enhance: before and after' : it.prompt;
    d.firstChild.title = d.firstChild.textContent; d.classList.add('card');
    const row = document.createElement('div'); row.className = 'ba'; d.appendChild(row);
    const tile = (src, label, btn, onclick) => {
      const t = document.createElement('div'); t.className = 'tk';
      t.innerHTML = `<small></small><img alt="" src="${src}"><button type="button" class="btn"></button>`;
      t.querySelector('small').textContent = label; t.querySelector('button').textContent = btn; t.querySelector('button').onclick = onclick;
      row.appendChild(t);
    };
    if (enh) tile(imgUrl(it.source), 'Before (original)', 'None: keep the original', async () => {
      const p = await api('/api/flow/dismiss', {book: slug, id: it.id});
      if (p.ok) pickJpg(it.source); else $('flow_status').textContent = (p.data && p.data.error) || 'failed';
      flowStatus();
    });
    it.takes.forEach((u, i) => tile(u + '&w=480', (enh ? 'After, take ' : 'Take ') + (i + 1), 'Use this', async () => {
      const p = await api('/api/flow/pick', {book: slug, id: it.id, take: i + 1});
      if (!p.ok) $('flow_status').textContent = (p.data && p.data.error) || 'pick failed';
      flowStatus();
    }));
    if (!it.takes.length) { const w = document.createElement('small'); w.textContent = st.running ? 'drawing…' : 'no takes yet'; row.appendChild(w); }
    if (!enh && it.takes.length) {
      const n = document.createElement('button'); n.type = 'button'; n.className = 'btn ghost'; n.textContent = 'None of these';
      n.onclick = async () => { await api('/api/flow/dismiss', {book: slug, id: it.id}); flowStatus(); };
      d.appendChild(n);
    }
    el.appendChild(d);
  }
  if (!elE.children.length && !st.running) elE.innerHTML = '<p class="empty">No enhance runs for this book yet.</p>';
  if (!elA.children.length && !st.running) elA.innerHTML = '<p class="empty">No new pictures yet.</p>';
  seen = now;
  const em = $('enh_msg'); em.className = '';
  em.textContent = st.running ? 'Art: running — ' + (st.log_tail.filter(Boolean).slice(-1)[0] || '') : ready ? `Art: ${ready} takes ready — pick one below` : 'Art: idle';
  if (fresh) { await refreshBooks(); if (cur) { renderStills(); redraw(); } }
  if (again) timer = setTimeout(flowStatus, 5000);
}
$('flow_go').onclick = async () => {
  if (!cur) return;
  const prompt = $('flow_prompt').value.trim(); if (!prompt) return;
  const r = await api('/api/flow/start', {book: cur.slug, prompt, refs: $('flow_ref').checked && pics[activeSlot] && pics[activeSlot].p ? [pics[activeSlot].p] : []});
  if (r.status === 409) $('flow_status').textContent = 'Busy with another run';
  else if (!r.ok) $('flow_status').textContent = 'generate failed: ' + ((r.data && r.data.error) || r.status);
  else flowStatus();
};

$('newstill').onclick = async () => {
  if (!cur) return;
  const b = $('newstill'), why = $('why'), fs = $('flow_status'), label = b.textContent;
  b.disabled = true; b.textContent = 'Reading the book… (1-3 min)'; why.className = ''; why.textContent = '';
  const slug = cur.slug, r = await api('/api/newstill', {book: slug, backend: $('brain').value, note: $('note').value});
  b.disabled = false; b.textContent = label;
  if (!r.ok) { why.className = 'err'; why.textContent = 'new still failed: ' + ((r.data && r.data.error) || r.status); return; }
  const x = r.data;
  const vs = x.variations && x.variations.length ? x.variations : [{moment: x.moment, why: x.why, prompt: x.prompt, refs: x.refs}];
  let m = vs.map((v, i) => `${i + 1}. ${v.moment}: ${v.why}`).join('\n') + '\n[' + vs.length + ' variations, ' + x.backend + (x.fallback_from ? ' (fell back from ' + x.fallback_from + ')' : '') + ', ' + x.seconds + ' s';
  if (x.cost_usd != null) { cost += x.cost_usd; m += ', $' + x.cost_usd.toFixed(4) + ', session $' + cost.toFixed(4); }
  why.textContent = m + ']';
  $('flow_prompt').value = vs.map((v, i) => `[${i + 1}] ${v.prompt}`).join('\n\n');
  // the click is the owner's go-ahead: every variation goes to the picture queue in one run
  const f = await api('/api/flow/start', {book: slug, items: vs.map(v => ({prompt: v.prompt, refs: v.refs}))});
  if (f.status === 409) fs.textContent = 'Busy with another run';
  else if (!f.ok) fs.textContent = 'generate failed: ' + ((f.data && f.data.error) || f.status);
  else flowStatus();
};

// ---------- start ----------
// caps first (the label, the kicker and which controls exist), then fonts, then the books
const capsReady = api('/api/caps').then(r => { if (r.ok) applyCaps(r.data); });
loadCols(); sync(); loadTpls(); fillPlates();
Promise.all([capsReady, Promise.allSettled(Object.values(FONTS).map(f => document.fonts.load(f.replace('S', '40') + ',serif')))]).then(() => { fontsOk = true; redraw(); });
capsReady.then(refreshBooks).then(() => { if (books.length) loadBook($('book').value); });
