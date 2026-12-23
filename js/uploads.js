/* uploads.js: photo compression and the Uploads panel.
   Driver and vehicle photos are kept three times in Google Drive:
     Original  – the photo exactly as it was chosen (never changed or replaced)
     Optimised – a high-quality copy for normal viewing (made on this device)
     Thumbnail – a small copy for lists
   Uploads run in the panel at the bottom of the screen, so staff can keep working.
   Progress counts only bytes that Google Drive has confirmed. */
'use strict';

const PHOTO_OPT_MAX = 2560;    // longest side of the optimised copy, in pixels (faces and number plates stay sharp)
const PHOTO_OPT_Q = 0.88;      // JPEG quality of the optimised copy
const PHOTO_THUMB_MAX = 320;   // longest side of the thumbnail file
const PHOTO_THUMB_Q = 0.8;
const UP_UNIT = 256 * 1024;    // Google Drive takes pieces in steps of 256 KB
const UP_DIRECT = 256 * 1024;  // documents up to this size go in one request
const UP_PARALLEL = 2;         // files uploading at the same time
const SHOWABLE = /^image\/(jpeg|png|webp)$/i;

const isPhotoSlot = (target, docType) => target.kind === 'driver_document' && Object.values(PHOTO_SLOT).includes(docType);
const isPicture = (f) => /^image\//i.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || '');

// ---------------------------------------------------------------- compression (on this device)
async function decodePhoto(file) {
  if (window.createImageBitmap) {
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { bmp = await createImageBitmap(file); }
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close && bmp.close() };
    } catch (_) { /* try the slower way below */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}
function canvasOf(src, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { alpha: false });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // see-through PNGs get a white background
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
// Smaller copy in halving steps, so fine detail stays clean instead of jagged
function shrinkTo(canvas, max) {
  let c = canvas;
  while (Math.max(c.width, c.height) > max * 2) c = canvasOf(c, c.width / 2, c.height / 2);
  const k = Math.min(1, max / Math.max(c.width, c.height));
  return k < 1 ? canvasOf(c, c.width * k, c.height * k) : c;
}
const canvasBlob = (c, q) => new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('This device could not compress the photo.'))), 'image/jpeg', q));

// Optimised copy, thumbnail and list preview of one photo. Returns null when this
// browser cannot open the photo (for example HEIC on some phones): only the original is saved then.
async function preparePhoto(file) {
  let img;
  try { img = await decodePhoto(file); } catch (_) { return null; }
  try {
    const { w, h } = img;
    const k = Math.min(1, PHOTO_OPT_MAX / Math.max(w, h));
    const big = k < 1 ? shrinkTo(canvasOf(img.src, w, h), PHOTO_OPT_MAX) : canvasOf(img.src, w, h);
    img.close();
    let optimised = await canvasBlob(big, PHOTO_OPT_Q);
    let note = '';
    // already small and well compressed: the optimised copy is the original picture itself
    if (optimised.size >= file.size * 0.95 && SHOWABLE.test(file.type || '') && k === 1) { optimised = file.slice(0, file.size, file.type); note = 'already optimised'; }
    const th = shrinkTo(big, PHOTO_THUMB_MAX);
    let thumb = await canvasBlob(th, PHOTO_THUMB_Q);
    if (thumb.size > 300000) thumb = await canvasBlob(th, 0.6);
    const pv = shrinkTo(th, 160);
    let preview = pv.toDataURL('image/jpeg', 0.72);
    if (preview.length > 38000) preview = pv.toDataURL('image/jpeg', 0.5);
    if (preview.length > 38000) preview = null;
    [big, th, pv].forEach((c) => { c.width = 0; c.height = 0; }); // free the memory at once
    return { optimised, thumb, preview, width: w, height: h, note };
  } catch (e) { try { img.close(); } catch (_) { /* already closed */ } console.warn('compress', e); return null; }
}

// ---------------------------------------------------------------- the uploads panel
const UP = { jobs: [], el: null, min: false, seq: 0, raf: 0 };
const STAGES = [['preparing', 'Preparing'], ['compressing', 'Compressing'], ['uploading', 'Uploading'], ['processing', 'Processing'], ['done', 'Completed']];
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');

// job: { label, file, target, docType, note, extra, photo } or { label, backfill: fileRecord }
// group: { onSuccess(file, job), onSettled(okCount, failCount) } shared by the files of one form
function queueUploads(items, group = {}) {
  const g = Object.assign({ jobs: [] }, group);
  items.forEach((it) => {
    const job = Object.assign({ id: ++UP.seq, key: newKey(), stage: 'waiting', sent: 0, total: 0, error: '', group: g, parts: {} }, it);
    job.photo = !job.backfill && isPhotoSlot(job.target, job.docType) && isPicture(job.file);
    job.total = job.backfill ? 0 : job.file.size;
    g.jobs.push(job);
    UP.jobs.push(job);
  });
  UP.min = false;
  paintUploads();
  pumpUploads();
  return g;
}
const activeUploads = () => UP.jobs.filter((j) => j.running || j.stage === 'waiting');
function pumpUploads() {
  while (UP.jobs.filter((j) => j.running).length < UP_PARALLEL) {
    const next = UP.jobs.find((j) => j.stage === 'waiting' && !j.running);
    if (!next) break;
    runUpload(next);
  }
}
function setStage(job, stage) { job.stage = stage; paintUploads(); }

async function runUpload(job) {
  if (job.running) return; // a second tap on Retry does nothing while it runs
  job.running = true; job.error = '';
  try {
    if (job.backfill) await runBackfill(job);
    else await runFileUpload(job);
    job.stage = 'done';
    if (job.group.onSuccess) try { job.group.onSuccess(job.result, job); } catch (e) { console.error(e); }
  } catch (e) {
    console.error('upload', e);
    job.error = errMsg(e);
    job.stage = 'failed';
    if (/expired|start again/i.test(job.error)) { job.session = null; job.parts = {}; job.sent = 0; }
  } finally {
    job.running = false;
    paintUploads();
    settleGroup(job.group);
    pumpUploads();
    autoClearUploads();
  }
}
// when everything finished well, the panel tidies itself away after a few seconds (failures stay until Retry or Remove)
let upClearTimer = 0;
function autoClearUploads() {
  clearTimeout(upClearTimer);
  if (activeUploads().length || UP.jobs.some((j) => j.stage === 'failed')) return;
  upClearTimer = setTimeout(() => {
    if (activeUploads().length || UP.jobs.some((j) => j.stage === 'failed')) return;
    UP.jobs = UP.jobs.filter((j) => j.stage !== 'done');
    paintUploads();
  }, 6000);
}
function settleGroup(g) {
  if (g.jobs.some((j) => j.running || j.stage === 'waiting')) return;
  const okN = g.jobs.filter((j) => j.stage === 'done' && !j.reported).length;
  const failN = g.jobs.filter((j) => j.stage === 'failed').length;
  g.jobs.forEach((j) => { if (j.stage === 'done') j.reported = true; });
  if (g.onSettled && (okN || failN)) Promise.resolve().then(() => g.onSettled(okN, failN)).catch((e) => console.error(e));
}

// one file: prepare, compress (photos), upload every part, then let the server record it
async function runFileUpload(job) {
  const f = job.file;
  if (!job.prepared) {
    setStage(job, 'preparing');
    job.preview = null;
    if (job.photo) {
      setStage(job, 'compressing');
      job.prep = await preparePhoto(f);
      if (job.prep) {
        job.preview = job.prep.preview;
        job.note = `Original ${fileSize(f.size)} · optimised ${fileSize(job.prep.optimised.size)}` +
          (job.prep.note ? ' (already small, kept as it is)' : (job.prep.optimised.size < f.size ? ` (${Math.round((1 - job.prep.optimised.size / f.size) * 100)}% smaller)` : '')) +
          ` · thumbnail ${fileSize(job.prep.thumb.size)} · ${job.prep.width}×${job.prep.height}`;
      } else job.note = 'This device cannot open this photo type, so only the original is saved. Google Drive makes its own preview.';
    } else if (/^image\//i.test(f.type || '')) job.preview = await makeThumb(f);
    job.prepared = true;
  }
  const meta = Object.assign({}, job.target, { doc_type: job.docType, file_name: f.name, mime_type: f.type || '', note: job.note_text || null }, job.extra || {});
  if (job.preview) meta.thumb = job.preview;
  // small documents: one request, and the server answers only after Google Drive has the file
  if (!job.photo && f.size <= UP_DIRECT) {
    setStage(job, 'uploading');
    const rec = await api('uploadFile', Object.assign(meta, { client_key: job.key, data: await blobToBase64(f) }));
    job.sent = job.total;
    job.result = rec;
    if (job.preview) photoThumbs.set(rec.id, job.preview);
    return;
  }
  const blobs = { file: f, original: f };
  if (job.prep) blobs.optimised = job.prep.optimised;
  job.total = f.size + (job.prep ? job.prep.optimised.size : 0);
  setStage(job, 'uploading');
  if (!job.session) {
    const startArgs = Object.assign(meta, { size: f.size, explicit_finish: true, client_key: job.key });
    if (job.photo) {
      startArgs.versions = true;
      if (job.prep) startArgs.optimised = { size: job.prep.optimised.size, mime_type: job.prep.optimised.type || 'image/jpeg' };
    }
    job.session = await api('uploadStart', startArgs);
    job.parts = {};
  }
  await sendAllParts(job, Object.keys(job.session.parts).map((k) => [k, blobs[k]]));
  setStage(job, 'processing');
  const fin = { upload_id: job.session.upload_id };
  if (job.prep) Object.assign(fin, { thumb_data: await blobToBase64(job.prep.thumb), width: job.prep.width, height: job.prep.height });
  if (job.preview) fin.thumb = job.preview;
  const res = await api('uploadFinish', fin);
  job.result = res.file;
  if (job.preview) photoThumbs.set(res.file.id, job.preview);
}

// The parts go up side by side; if one fails the other stops too, and the job fails only when both
// have stopped (so a Retry never runs next to a part that is still sending)
async function sendAllParts(job, list) {
  job.stopParts = false;
  const res = await Promise.allSettled(list.map(([k, blob]) => sendUploadPart(job, k, blob).catch((e) => { job.stopParts = true; throw e; })));
  const bad = res.find((r) => r.status === 'rejected' && !r.reason.stopped) || res.find((r) => r.status === 'rejected');
  if (bad) throw bad.reason;
}
// Piece size: about six pieces per part (so progress moves), between 256 KB and 4 MB
const pieceSize = (size) => Math.max(UP_UNIT, Math.min(16 * UP_UNIT, Math.ceil(size / 6 / UP_UNIT) * UP_UNIT));
async function sendUploadPart(job, key, blob) {
  const uid = job.session.upload_id;
  const st = job.parts[key] || (job.parts[key] = { size: blob.size, sent: 0, done: false, resume: false });
  const count = () => { job.sent = Object.values(job.parts).reduce((a, p) => a + p.sent, 0); paintUploads(); };
  const ask = async () => { // how much Google Drive really has (after a lost answer or a Retry)
    const r = await api('uploadChunk', { upload_id: uid, part: key, status: true });
    if (r.part_done || r.done) { st.sent = st.size; st.done = true; } else st.sent = r.received;
    count();
  };
  if (st.resume) await ask();
  st.resume = true; // from now on a Retry first asks Google Drive
  const step = pieceSize(blob.size);
  let fails = 0;
  while (!st.done) {
    if (job.stopParts) { const e = new Error('Stopped because another part of this upload failed.'); e.stopped = true; throw e; }
    const from = st.sent;
    try {
      const data = await blobToBase64(blob.slice(from, Math.min(blob.size, from + step)));
      const r = await api('uploadChunk', { upload_id: uid, part: key, offset: from, data });
      if (r.part_done || r.done) { st.sent = st.size; st.done = true; } else st.sent = r.received;
      fails = 0;
      count();
    } catch (e) {
      if (/expired|another staff/i.test(e.message) || ++fails > 2) throw e;
      await sleep(1500 * fails);
      try { await ask(); } catch (e2) { if (/expired|another staff/i.test(e2.message)) throw e2; }
    }
  }
}

// An older photo: read its original from Drive, make the copies here, upload only the copies
async function runBackfill(job) {
  const f = job.backfill;
  if (!job.prep) {
    setStage(job, 'preparing');
    job.reading = 0;
    const url = await fileBlobUrl(f, (p) => { job.reading = p; paintUploads(); });
    const blob = await (await fetch(url)).blob();
    setStage(job, 'compressing');
    const file = new File([blob], f.file_name, { type: f.mime_type || blob.type });
    job.prep = await preparePhoto(file);
    if (!job.prep) throw new Error('This photo could not be opened on this device.');
    if (job.prep.note) job.prep.optimised = file; // already small: the copy is the same picture
    job.total = job.prep.optimised.size;
    job.note = `Original ${fileSize(f.size_bytes)} stays unchanged · optimised ${fileSize(job.prep.optimised.size)} · thumbnail ${fileSize(job.prep.thumb.size)}`;
  }
  setStage(job, 'uploading');
  if (!job.session) {
    job.session = await api('uploadStart', { attach_file_id: f.id, optimised: { size: job.prep.optimised.size, mime_type: job.prep.optimised.type || 'image/jpeg' }, client_key: job.key });
    job.parts = {};
  }
  await sendAllParts(job, [['optimised', job.prep.optimised]]);
  setStage(job, 'processing');
  const res = await api('uploadFinish', { upload_id: job.session.upload_id, thumb_data: await blobToBase64(job.prep.thumb), width: job.prep.width, height: job.prep.height, thumb: job.prep.preview || undefined });
  job.result = res.file;
  if (job.prep.preview && !photoThumbs.get(f.id)) photoThumbs.set(f.id, job.prep.preview);
}

// ---------------------------------------------------------------- drawing the panel
function paintUploads() {
  if (UP.raf) return;
  UP.raf = requestAnimationFrame(() => { UP.raf = 0; drawUploads(); });
}
function drawUploads() {
  if (!UP.jobs.length) { if (UP.el) { UP.el.remove(); UP.el = null; } document.body.classList.remove('has-upl'); return; }
  if (!UP.el) {
    UP.el = document.createElement('section');
    UP.el.className = 'upl';
    UP.el.setAttribute('aria-label', 'Uploads');
    UP.el.addEventListener('click', onUploadsClick);
    document.body.appendChild(UP.el);
  }
  document.body.classList.add('has-upl');
  const act = activeUploads().length, failed = UP.jobs.filter((j) => j.stage === 'failed').length, done = UP.jobs.filter((j) => j.stage === 'done').length;
  const head = act ? `${act} uploading` : failed ? `${failed} not uploaded` : `${done} completed`;
  const allPct = (() => { const t = UP.jobs.filter((j) => j.running || j.stage === 'waiting'); const tot = t.reduce((a, j) => a + (j.total || 0), 0); return tot ? Math.round(t.reduce((a, j) => a + j.sent, 0) / tot * 100) : null; })();
  UP.el.classList.toggle('min', UP.min);
  UP.el.innerHTML = `<div class="upl-h"><b>Uploads</b><span class="small ${failed && !act ? 'red' : 'muted'}" aria-live="polite">${head}${act && allPct != null ? ' · ' + allPct + '%' : ''}</span>
      ${!act && (done || failed) ? '<button type="button" class="btn sm" data-upl-clear>Clear</button>' : ''}
      <button type="button" class="x" data-upl-min aria-label="${UP.min ? 'Show uploads' : 'Hide uploads'}" title="${UP.min ? 'Show' : 'Hide'}">${UP.min ? '▴' : '▾'}</button></div>
    ${UP.min ? '' : `<div class="upl-list">${UP.jobs.slice().reverse().map(jobHTML).join('')}</div>`}`;
  document.body.style.setProperty('--upl-h', UP.el.offsetHeight + 'px'); // messages appear just above the panel
}
function jobHTML(j) {
  const name = j.backfill ? j.backfill.file_name : j.file.name;
  const pct = j.total ? Math.min(100, Math.round(j.sent / j.total * 100)) : (j.stage === 'done' ? 100 : 0);
  const stIdx = STAGES.findIndex(([k]) => k === j.stage);
  const steps = STAGES.filter(([k]) => k !== 'compressing' || j.photo || j.backfill)
    .map(([k, l]) => { const i = STAGES.findIndex(([x]) => x === k); return `<span class="${j.stage === 'failed' ? '' : i < stIdx ? 'past' : i === stIdx ? 'now' : ''}">${l}</span>`; }).join('<i>›</i>');
  let line;
  if (j.stage === 'waiting') line = 'Waiting for the other uploads to finish…';
  else if (j.stage === 'preparing') line = j.backfill ? `Reading the original from Google Drive${j.reading ? ' · ' + Math.round(j.reading * 100) + '%' : '…'}` : 'Reading the file on this device…';
  else if (j.stage === 'compressing') line = 'Making the optimised copy and thumbnail on this device…';
  else if (j.stage === 'uploading') line = `${fileSize(j.sent)} of ${fileSize(j.total)} confirmed by Google Drive`;
  else if (j.stage === 'processing') line = 'All bytes received · Google Drive is saving the record…';
  else if (j.stage === 'done') line = 'Saved in Google Drive';
  else line = '';
  return `<div class="upl-item ${j.stage}">
    <div class="upl-top"><span class="upl-name" title="${esc(name)}">${esc(name)}</span><span class="upl-pct">${j.stage === 'done' ? '✓' : j.stage === 'failed' ? '!' : pct + '%'}</span></div>
    <div class="small muted upl-ctx">${esc(j.label || '')}${j.total ? ' · ' + esc(fileSize(j.total)) : ''}</div>
    <div class="upl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(name)}"><i style="width:${j.stage === 'failed' ? Math.max(pct, 2) : pct}%"></i></div>
    <div class="upl-steps small">${steps}</div>
    ${line ? `<div class="small upl-line">${esc(line)}</div>` : ''}
    ${j.note ? `<div class="small muted upl-note">${esc(j.note)}</div>` : ''}
    ${j.stage === 'failed' ? `<div class="upl-err small"><span>${esc(j.error)}</span><span class="upl-btns"><button type="button" class="btn sm primary" data-upl-retry="${j.id}">Retry</button><button type="button" class="btn sm" data-upl-drop="${j.id}">Remove</button></span></div>` : ''}
  </div>`;
}
function onUploadsClick(e) {
  const r = e.target.closest('[data-upl-retry]');
  if (r) {
    const j = UP.jobs.find((x) => x.id === Number(r.dataset.uplRetry));
    if (j && !j.running && j.stage === 'failed') { j.stage = 'waiting'; j.error = ''; paintUploads(); pumpUploads(); }
    return;
  }
  const d = e.target.closest('[data-upl-drop]');
  if (d) {
    const j = UP.jobs.find((x) => x.id === Number(d.dataset.uplDrop));
    if (j && !j.running) { UP.jobs.splice(UP.jobs.indexOf(j), 1); j.group.jobs.splice(j.group.jobs.indexOf(j), 1); paintUploads(); }
    return;
  }
  if (e.target.closest('[data-upl-clear]')) { UP.jobs = UP.jobs.filter((j) => j.running || j.stage === 'waiting'); paintUploads(); return; }
  if (e.target.closest('[data-upl-min]')) { UP.min = !UP.min; paintUploads(); }
}
// closing or reloading the page would stop the uploads: ask first
window.addEventListener('beforeunload', (e) => { if (activeUploads().length) { e.preventDefault(); e.returnValue = ''; } });
