/* Jugnoo Imphal – Driver Management System
   faces.js: photo search. Loaded only when an Admin or Manager opens "Photo search",
   so it never slows down the normal app.
   - The face tools (face-api, MIT licence, by Vladimir Mandic) run in this browser.
     They are downloaded once from jsDelivr (pinned version, checked with an integrity hash).
   - Each driver profile photo gets a "face fingerprint" (128 numbers), made here and kept
     in the private Google backend (face_index tab). Only Admins and Managers can read them.
   - The photo being searched stays on this device: it is never uploaded or saved.
   - Results are possible matches only. Staff confirm identity by checking documents;
     every search and every confirmation is written to the activity log. */
'use strict';

const FACE_LIB = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/';
const FACE_LIB_SRI = 'sha384-M5nePoB6/w/a9JhtegEibSLGiJy/+QMZZMfvcxjWVCQW/HPwrQ7i21V/Px/8AyVA';
const FACE_MODEL = 'faceapi-1.7.15-tiny-lm68'; // saved with every fingerprint; a new value indexes all photos again
const FACE_MAX_SIDE = 1280;  // a searched photo is shrunk to this before looking for faces
const FACE_SHOW_MIN = 50;    // similarity (%) below which a driver is not shown
const FACE_SAVE_BATCH = 10;
// distance between two fingerprints → similarity %: 0.2 or less is the same photo, 0.6 is the usual limit
const FACE_SIM = [[0.2, 99], [0.4, 85], [0.5, 70], [0.6, 50], [0.8, 0]];

const FX = { lib: null, ssd: false, index: null, loading: null, building: false, built: 0, toBuild: 0, buildErr: '', query: null, results: null, pick: 0, busy: '', err: '' };

// ---------------------------------------------------------------- the face tools
function loadFaceLib() {
  if (FX.lib) return FX.lib;
  FX.lib = (async () => {
    if (!window.faceapi) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = FACE_LIB + 'dist/face-api.js'; s.integrity = FACE_LIB_SRI; s.crossOrigin = 'anonymous';
        s.onload = res; s.onerror = () => rej(new Error('Could not load the photo search tools. Check the internet connection and try again.'));
        document.head.appendChild(s);
      });
    }
    const api = window.faceapi;
    try { await api.tf.setBackend('webgl'); } catch (_) { /* this device has no WebGL: the slower way is used */ }
    await api.tf.ready();
    const m = FACE_LIB + 'model';
    await Promise.all([api.nets.tinyFaceDetector.loadFromUri(m), api.nets.faceLandmark68Net.loadFromUri(m), api.nets.faceRecognitionNet.loadFromUri(m)]);
    return api;
  })();
  FX.lib.catch(() => { FX.lib = null; });
  return FX.lib;
}
// All faces in a picture, largest first, each with its fingerprint
async function facesIn(pic, large) {
  const api = await loadFaceLib();
  let found = await api.detectAllFaces(pic, new api.TinyFaceDetectorOptions({ inputSize: large ? 608 : 416, scoreThreshold: 0.45 })).withFaceLandmarks().withFaceDescriptors();
  if (!found.length) { // a second, more careful look (its tool is only downloaded when needed)
    if (!FX.ssd) { await api.nets.ssdMobilenetv1.loadFromUri(FACE_LIB + 'model'); FX.ssd = true; }
    found = await api.detectAllFaces(pic, new api.SsdMobilenetv1Options({ minConfidence: 0.5 })).withFaceLandmarks().withFaceDescriptors();
  }
  return found.map((r) => ({ v: r.descriptor, score: r.detection.score, box: r.detection.box }))
    .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
}
// A picture file or address → canvas (at most FACE_MAX_SIDE), turned the right way up
async function pictureOf(src) {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.decoding = 'async'; img.src = url;
    try { await img.decode(); } catch (_) { throw new Error('This picture could not be opened here. Use a JPEG or PNG photo.'); }
    const k = Math.min(1, FACE_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
}
const vecToB64 = (v) => { const b = new Uint8Array(new Float32Array(v).buffer); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
const b64ToVec = (s) => new Float32Array(base64ToBytes(s).buffer);
function faceDist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }
function faceSim(d) {
  if (d <= FACE_SIM[0][0]) return FACE_SIM[0][1];
  for (let i = 1; i < FACE_SIM.length; i++) {
    const [d0, s0] = FACE_SIM[i - 1], [d1, s1] = FACE_SIM[i];
    if (d <= d1) return Math.round(s0 + (s1 - s0) * (d - d0) / (d1 - d0));
  }
  return 0;
}
const simLabel = (s) => (s >= 85 ? ['Strong possible match', 'green'] : s >= 70 ? ['Possible match', 'blue'] : ['Weak – check very carefully', 'amber']);

// ---------------------------------------------------------------- the index (fingerprints of driver photos)
async function loadFaceIndex() {
  const r = await api('faceIndex', { model: FACE_MODEL });
  FX.index = { faces: r.faces.map((x) => ({ f: x.f, d: x.d, v: b64ToVec(x.v) })), pending: r.pending, no_face: r.no_face };
  return FX.index;
}
// Reads one driver photo (the small thumbnail first, the full photo only if no face was found)
async function photoForIndex(p, version) {
  const key = version === 'original' ? p.f : p.f + ':' + version;
  const had = blobCache.has(key);
  const url = await fileBlobUrl({ id: p.f }, null, version);
  try { return await pictureOf(url); } finally { if (!had) { blobCache.delete(key); URL.revokeObjectURL(url); } }
}
async function indexOne(p) {
  try {
    let found = p.t ? await facesIn(await photoForIndex(p, 'thumbnail'), false) : [];
    if (!found.length) found = await facesIn(await photoForIndex(p, 'original'), true);
    if (!found.length) return { file_id: p.f, status: 'no_face' };
    const best = found[0], b = best.box;
    return { file_id: p.f, status: 'ok', descriptor: vecToB64(best.v), score: best.score, box: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }, _v: best.v, _d: p.d };
  } catch (e) {
    console.warn('photo search index', p.f, e);
    if (/photo search tools/.test(e.message || '')) throw e;
    return null; // tried again next time
  }
}
async function buildFaceIndex() {
  if (FX.building || !FX.index || !FX.index.pending.length) return;
  FX.building = true; FX.built = 0; FX.toBuild = FX.index.pending.length; FX.buildErr = '';
  drawFaceIndex();
  const todo = FX.index.pending.slice(), batch = [];
  const flush = async () => {
    if (!batch.length) return;
    const items = batch.splice(0);
    await api('faceIndexSave', { model: FACE_MODEL, items: items.map(({ _v, _d, ...x }) => x) });
    items.forEach((it) => {
      FX.index.pending = FX.index.pending.filter((p) => p.f !== it.file_id);
      if (it.status === 'ok') FX.index.faces.push({ f: it.file_id, d: it._d, v: it._v });
      else FX.index.no_face.push({ f: it.file_id, d: (todo.find((p) => p.f === it.file_id) || {}).d });
    });
  };
  try {
    for (const p of todo) {
      if (S.page !== 'photo-search') break; // left the page: the rest is done next time
      const it = await indexOne(p);
      if (it) { if (it.status !== 'ok') it._d = p.d; batch.push(it); }
      FX.built++;
      if (batch.length >= FACE_SAVE_BATCH) await flush();
      drawFaceIndex();
    }
    await flush();
  } catch (e) { FX.buildErr = errMsg(e); } finally { FX.building = false; drawFaceIndex(); }
}

// ---------------------------------------------------------------- page
function pagePhotoSearchReal() {
  if (!isManager()) return `<div class="ph"><div><h1>Driver photo search</h1></div></div><div class="note">Driver photo search is only for Admins and Managers.</div>`;
  return `<div class="ph"><div><h1>Driver photo search</h1><p>Find possible matches among driver profile photos</p></div></div>
  ${photoTabs('face')}
  <div class="banner amber ps-warn"><b>Possible matches only.</b> A photo match is never proof of identity: always check the person's driving licence, Aadhaar or RC before you act. Every search is recorded in Staff activity.</div>
  <div class="grid g2 ps-top">
    <div class="card"><div class="card-h"><h2>Photo to search</h2></div><div class="card-b">
      <div class="ps-pic" id="ps-pic"></div>
      <div class="actions ps-btns">
        <label class="btn primary">${ICON.camera}<span>Choose photo</span><input type="file" accept="image/*" id="ps-file" hidden></label>
        <label class="btn">${ICON.camera}<span>Take photo</span><input type="file" accept="image/*" capture="user" id="ps-cam" hidden></label>
      </div>
      <p class="small muted" style="margin:8px 0 0">The photo stays on this device: it is not uploaded or saved.</p>
      <div id="ps-faces"></div>
    </div></div>
    <div class="card"><div class="card-h"><h2>Driver photos ready to search</h2></div><div class="card-b" id="ps-index"><div class="muted small">Loading…</div></div></div>
  </div>
  <div class="sec-title"><h2>Possible matches</h2></div>
  <div id="ps-results"></div>`;
}
async function afterPhotoSearchReal() {
  if (!isManager()) return;
  const onPick = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) searchPhoto(f); };
  $('#ps-file').addEventListener('change', onPick);
  $('#ps-cam').addEventListener('change', onPick);
  drawQuery(); drawResults();
  if (!FX.index) {
    try { FX.loading = FX.loading || loadFaceIndex(); await FX.loading; } catch (e) { FX.buildErr = errMsg(e); } finally { FX.loading = null; }
  }
  drawFaceIndex();
  if (FX.index && FX.index.pending.length) buildFaceIndex();
}

function drawFaceIndex() {
  const el = $('#ps-index');
  if (!el) return;
  const ix = FX.index;
  if (!ix) { el.innerHTML = FX.buildErr ? `<div class="err">${esc(FX.buildErr)}</div>` : '<div class="muted small">Loading…</div>'; return; }
  const drivers = new Set(ix.faces.map((x) => x.d)).size;
  const noFace = ix.no_face.filter((x) => S.byId.has(x.d));
  el.innerHTML = `<div class="ps-stats"><div><b class="mono">${num(ix.faces.length)}</b><span>photos ready (${num(drivers)} driver${drivers === 1 ? '' : 's'})</span></div>
      <div><b class="mono">${num(ix.pending.length)}</b><span>waiting to be prepared</span></div>
      <div><b class="mono">${num(noFace.length)}</b><span>no clear face found</span></div></div>
    ${FX.building ? `<div class="ps-prog"><div class="small">Preparing driver photos on this device: ${num(FX.built)} of ${num(FX.toBuild)}…</div><div class="bar"><span style="width:${FX.toBuild ? (FX.built / FX.toBuild) * 100 : 0}%;background:var(--brand)"></span></div><div class="small muted">Keep this page open. You can already search the photos that are ready.</div></div>` : ''}
    ${FX.buildErr ? `<div class="err" style="margin-top:8px">${esc(FX.buildErr)} <button type="button" class="btn sm" data-act="ps-retry">Try again</button></div>` : ''}
    ${!FX.building && ix.pending.length && !FX.buildErr ? `<button type="button" class="btn sm" data-act="ps-retry" style="margin-top:8px">Prepare the waiting photos</button>` : ''}
    ${noFace.length ? `<details class="ps-noface"><summary class="small">Photos without a clear face (${noFace.length}) – replace them so these drivers can be found</summary><ul>${noFace.map((x) => { const d = S.byId.get(x.d); return `<li><a href="#/driver/${d.id}">${esc(d.full_name)}</a>${d.driver_uid ? ` <span class="muted mono">${esc(d.driver_uid)}</span>` : ''}</li>`; }).join('')}</ul></details>` : ''}
    <p class="small muted" style="margin:10px 0 0">New driver photos are prepared the next time an Admin or Manager opens this page.</p>`;
}
ACT['ps-retry'] = async () => {
  FX.buildErr = '';
  if (!FX.index) { try { await loadFaceIndex(); } catch (e) { FX.buildErr = errMsg(e); drawFaceIndex(); return; } }
  buildFaceIndex();
};

// ---------------------------------------------------------------- searching
async function searchPhoto(file) {
  FX.query = null; FX.results = null; FX.err = ''; FX.pick = 0; FX.busy = 'Looking for faces in the photo…';
  drawQuery(); drawResults();
  try {
    if (!FX.lib) FX.busy = 'Getting the photo search tools ready (first time only, about 7 MB)…';
    drawResults();
    await loadFaceLib();
    FX.busy = 'Looking for faces in the photo…'; drawResults();
    const pic = await pictureOf(file);
    const faces = await facesIn(pic, true);
    FX.query = { pic, faces, url: pic.toDataURL('image/jpeg', 0.85) };
    if (!faces.length) { FX.err = 'No face was found in this photo. Use a clear photo where the face is looking at the camera.'; FX.busy = ''; drawQuery(); drawResults(); return; }
    if (!FX.index) await (FX.loading || loadFaceIndex());
    FX.busy = '';
    runMatch(true);
  } catch (e) { FX.busy = ''; FX.err = errMsg(e); drawQuery(); drawResults(); }
}
function faceCrop(pic, box, size = 120) {
  const pad = Math.max(box.width, box.height) * 0.35;
  const sx = Math.max(0, box.x - pad), sy = Math.max(0, box.y - pad);
  const sw = Math.min(pic.width - sx, box.width + pad * 2), sh = Math.min(pic.height - sy, box.height + pad * 2);
  const c = document.createElement('canvas'); const k = size / Math.max(sw, sh);
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(pic, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
function runMatch(log) {
  const q = FX.query;
  if (!q || !q.faces.length || !FX.index) return;
  const face = q.faces[FX.pick] || q.faces[0];
  const best = new Map(); // driver id → best photo
  FX.index.faces.forEach((x) => {
    if (!S.byId.has(x.d)) return;
    const dist = faceDist(face.v, x.v);
    const cur = best.get(x.d);
    if (!cur || dist < cur.dist) best.set(x.d, { d: x.d, f: x.f, dist });
  });
  FX.results = [...best.values()].map((r) => Object.assign(r, { sim: faceSim(r.dist) }))
    .filter((r) => r.sim >= FACE_SHOW_MIN).sort((a, b) => a.dist - b.dist).slice(0, 10);
  FX.crop = faceCrop(q.pic, face.box);
  drawQuery(); drawResults();
  if (log) api('faceSearchLog', { faces: q.faces.length, results: FX.results.slice(0, 5).map((r) => ({ driver_id: r.d, similarity: r.sim })) })
    .catch((e) => toast('The search could not be recorded in Staff activity: ' + errMsg(e), 'err'));
}
ACT['ps-face'] = (el) => { FX.pick = Number(el.dataset.i) || 0; runMatch(true); };

function drawQuery() {
  const pic = $('#ps-pic'), fl = $('#ps-faces');
  if (!pic) return;
  const q = FX.query;
  if (!q) { pic.innerHTML = `<div class="ps-empty">${ICON.person}<span>Choose or take a photo of a face</span></div>`; fl.innerHTML = ''; return; }
  const W = q.pic.width, H = q.pic.height;
  pic.innerHTML = `<div class="ps-frame"><img src="${q.url}" alt="Photo being searched">${q.faces.map((f, i) => `<button type="button" class="ps-box ${i === FX.pick ? 'on' : ''}" data-act="ps-face" data-i="${i}" style="left:${(f.box.x / W) * 100}%;top:${(f.box.y / H) * 100}%;width:${(f.box.width / W) * 100}%;height:${(f.box.height / H) * 100}%" aria-label="Search face ${i + 1}"><span>${i + 1}</span></button>`).join('')}</div>`;
  fl.innerHTML = q.faces.length > 1 ? `<p class="small" style="margin:10px 0 6px"><b>${q.faces.length} faces found.</b> Tap a face to search for that person:</p><div class="chips">${q.faces.map((f, i) => `<button type="button" class="chip ${i === FX.pick ? 'on' : ''}" data-act="ps-face" data-i="${i}">Face ${i + 1}</button>`).join('')}</div>` : '';
}
function drawResults() {
  const el = $('#ps-results');
  if (!el) return;
  if (FX.busy) { el.innerHTML = `<div class="note"><span class="spin sm"></span> ${esc(FX.busy)}</div>`; return; }
  if (FX.err) { el.innerHTML = `<div class="err">${esc(FX.err)}</div>`; return; }
  if (!FX.results) { el.innerHTML = '<div class="note">Choose a photo to search. Results show the closest driver photos with a similarity score.</div>'; return; }
  if (!FX.results.length) {
    el.innerHTML = `<div class="note">No driver photo looks similar enough${FX.index && FX.index.pending.length ? ` (${num(FX.index.pending.length)} photos are still being prepared – search again when they are ready)` : ''}. This does not prove the person is not a registered driver: search by name, phone or Driver ID too.</div>`;
    return;
  }
  el.innerHTML = `<div class="ps-results">${FX.results.map((r, i) => {
    const d = S.byId.get(r.d); const [lbl, col] = simLabel(r.sim);
    return `<div class="card ps-res"><div class="ps-pair">
        <div><img src="${FX.crop}" alt="Searched face"><small>Searched</small></div>
        <div><span class="pimg ${photoThumbs.has(r.f) ? '' : 'loading'}" data-thumb="${esc(r.f)}" data-slot="driver">${thumbInner(r.f, 'driver')}</span><small>Driver photo</small></div>
      </div>
      <div class="ps-info">
        <div class="ps-sim"><b class="mono">${r.sim}%</b>${pill(lbl, col)}</div>
        <div class="bar"><span style="width:${r.sim}%;background:var(--${col === 'green' ? 'green' : col === 'blue' ? 'blue' : 'amber'})"></span></div>
        <a class="dname" href="#/driver/${d.id}">${esc(d.full_name)}</a>
        <div class="small muted">${d.driver_uid ? 'ID ' + esc(d.driver_uid) + ' · ' : ''}${esc(d.mobile || '')}</div>
        <div class="badges">${catPills(d)}${statusPill(d.status)}${driverBanBadge(d)}</div>
        <div class="actions"><a class="btn sm" href="#/driver/${d.id}">Open profile</a><button type="button" class="btn sm primary" data-act="ps-confirm" data-i="${i}">Confirm identity…</button></div>
      </div></div>`;
  }).join('')}</div>
  <p class="small muted">Similarity compares the two faces only. Lighting, age, beards, glasses and photo quality change the score. Results are not saved.</p>`;
  thumbsOnScreen(el);
}

ACT['ps-confirm'] = (el) => {
  const r = FX.results && FX.results[Number(el.dataset.i)];
  const d = r && S.byId.get(r.d);
  if (!d) return;
  const body = `<form class="form" novalidate>
    <div class="full ps-pair big"><div><img src="${FX.crop}" alt="Searched face"><small>Searched photo</small></div>
      <div><span class="pimg" data-thumb="${esc(r.f)}" data-slot="driver">${thumbInner(r.f, 'driver')}</span><small>${esc(d.full_name)}</small></div></div>
    <p class="full" style="margin:0">Similarity <b>${r.sim}%</b>. Only confirm after you have checked, in person, that the documents of this person belong to <b>${esc(d.full_name)}</b>${d.driver_uid ? ' (Driver ID ' + esc(d.driver_uid) + ')' : ''}.</p>
    ${field('Document checked', '<input name="note" required maxlength="300" placeholder="e.g. Driving licence MN01 2019 0001234, Aadhaar">', { req: true, full: true })}
    <div class="f full"><label class="switch"><input type="checkbox" name="checked" required> <span><b>I checked the person's documents myself</b><br><span class="small muted">and they belong to this driver.</span></span></label></div>
  </form>`;
  const m = openModal({ title: 'Confirm identity', body, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Confirm and record</button>' });
  thumbsOnScreen(m.el);
  bindForm(m, async (fd) => {
    await api('faceConfirm', { driver_id: d.id, checked: fd.checked === 'on', note: (fd.note || '').trim(), similarity: r.sim });
    toast(`Identity confirmed and recorded in ${d.full_name}'s activity history.`, 'ok');
  });
};

// signing out: nothing of photo search stays in this tab
function forgetFaces() { Object.assign(FX, { index: null, loading: null, query: null, results: null, crop: null, pick: 0, busy: '', err: '', buildErr: '' }); }

window.DMSFaces = { page: pagePhotoSearchReal, after: afterPhotoSearchReal, forget: forgetFaces };
