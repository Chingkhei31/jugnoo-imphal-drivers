/* Jugnoo Imphal – Driver Management System
   api.js: talks to the private Google Apps Script backend (Google Sheets + Drive).
   Only the staff member's own sign-in session is kept in this browser; all
   records and files stay in Google Drive. */
'use strict';

const SESSION_KEY = 'jdms_session_v1';
const SMALL_UPLOAD = 5 * 1024 * 1024; // larger files are sent in pieces
const READ_ACTIONS = new Set(['ping', 'whoami', 'bootstrap', 'activity', 'driverExtras', 'joiningFiles', 'banFiles', 'allFiles',
  'importBatches', 'importRows', 'fileData', 'fileChunk', 'thumbs']);

const Session = {
  token: null,
  load() { try { this.token = localStorage.getItem(SESSION_KEY); } catch (_) { this.token = null; } return this.token; },
  save(t) { this.token = t || null; try { if (t) localStorage.setItem(SESSION_KEY, t); else localStorage.removeItem(SESSION_KEY); } catch (_) { /* private mode */ } }
};

let onSignedOut = null; // set by main.js: shows the sign-in page
let apiInFlight = 0; // requests still waiting for an answer (an automatic update waits for these)
async function api(action, args = {}) {
  apiInFlight++;
  try { return await apiCall(action, args); } finally { apiInFlight--; }
}
async function apiCall(action, args) {
  if (!CFG.apiUrl) throw new Error('This copy of the app is not connected to its Google backend yet (apiUrl in config.js).');
  const body = JSON.stringify({ action, args, token: Session.token });
  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(CFG.apiUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
      if (res.status >= 500 && READ_ACTIONS.has(action) && attempt < 2) { await sleep(700 * (attempt + 1)); continue; }
      break;
    } catch (e) {
      // only repeat requests that do not change anything
      if (!READ_ACTIONS.has(action) || attempt >= 2) throw new Error('Cannot reach the server. Check the internet connection and try again.');
      await sleep(700 * (attempt + 1));
    }
  }
  if (!res.ok) throw new Error(`The server answered with an error (${res.status}). Please try again.`);
  let out;
  try { out = await res.json(); } catch (e) { throw new Error('The server sent an unexpected answer. Please try again.'); }
  if (!out.ok) {
    const err = new Error(out.error || 'Something went wrong.');
    err.code = out.code;
    if (out.code === 'auth' && action !== 'login' && action !== 'createLogin') {
      Session.save(null);
      if (onSignedOut) onSignedOut(err.message);
    }
    throw err;
  }
  return out.data;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- files: base64 helpers
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Could not read the file from this device.'));
    r.readAsDataURL(blob);
  });
}
function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// Types the browser may show inside the app; anything else is only downloaded
const PREVIEW_MIME = /^(image\/(png|jpeg|webp|gif)|application\/pdf|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|ogg|aac|wav|webm|x-m4a))$/;
const safeType = (m) => (PREVIEW_MIME.test(m || '') ? m : 'application/octet-stream');

// ---------------------------------------------------------------- upload one file into Drive
// target: { kind: 'ban_evidence', ban_id } | { kind: 'driver_document', driver_id } | { kind: 'joining_document', joining_id }
async function uploadToDrive(target, file, docType, note, onProgress) {
  const meta = Object.assign({}, target, { doc_type: docType, file_name: file.name, mime_type: file.type || '', note: note || null });
  const tick = (n) => { if (onProgress) onProgress(Math.min(1, n / Math.max(file.size, 1))); };
  if (file.size <= SMALL_UPLOAD) {
    tick(0);
    const rec = await api('uploadFile', Object.assign(meta, { data: await blobToBase64(file) }));
    tick(file.size);
    return rec;
  }
  const start = await api('uploadStart', Object.assign(meta, { size: file.size }));
  let off = 0;
  while (off < file.size) {
    const part = file.slice(off, off + start.chunk_bytes);
    let res;
    for (let attempt = 0; ; attempt++) {
      try { res = await api('uploadChunk', { upload_id: start.upload_id, offset: off, data: await blobToBase64(part) }); break; }
      catch (e) { if (attempt >= 2 || /expired|another staff|out of range/i.test(e.message)) throw e; await sleep(1500); }
    }
    if (res.done) { tick(file.size); return res.file; }
    off = res.received;
    tick(off);
  }
  throw new Error('The upload did not finish. Please try again.');
}

// ---------------------------------------------------------------- read a file back from Drive (through the backend)
const blobCache = new Map(); // file id -> object URL
async function fileBlobUrl(f, onProgress) {
  if (blobCache.has(f.id)) return blobCache.get(f.id);
  const info = await api('fileData', { file_id: f.id });
  let blob;
  if (!info.chunked) blob = new Blob([base64ToBytes(info.data)], { type: safeType(info.mime) });
  else {
    const parts = [];
    for (let s = 0; s < info.size; s += info.chunk_bytes) {
      const c = await api('fileChunk', { file_id: f.id, start: s });
      parts.push(base64ToBytes(c.data));
      if (onProgress) onProgress(Math.min(1, (s + c.length) / info.size));
    }
    blob = new Blob(parts, { type: safeType(info.mime) });
  }
  const url = URL.createObjectURL(blob);
  blobCache.set(f.id, url);
  return url;
}
const thumbCache = new Map();
async function thumbUrls(list) {
  const want = list.filter((f) => /^(image\/(png|jpeg|webp|gif)|application\/pdf|video\/)/.test(f.mime_type || '') && !thumbCache.has(f.id)).map((f) => f.id);
  for (let i = 0; i < want.length; i += 30) {
    try {
      const got = await api('thumbs', { file_ids: want.slice(i, i + 30) });
      want.slice(i, i + 30).forEach((id) => thumbCache.set(id, got[id] || null));
    } catch (e) { console.warn('thumbnails', e); break; }
  }
  return Object.fromEntries(list.map((f) => [f.file_path || f.id, thumbCache.get(f.id) || null]));
}
function downloadFile(f) {
  return fileBlobUrl(f).then((url) => {
    const a = document.createElement('a');
    a.href = url; a.download = f.file_name || 'file';
    document.body.appendChild(a); a.click(); a.remove();
  });
}
