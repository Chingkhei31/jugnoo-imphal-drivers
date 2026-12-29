/* Jugnoo Imphal – Driver Management System
   api.js: talks to the private Google Apps Script backend (Google Sheets + Drive).
   The database is the Google Sheet. This browser keeps the sign-in session and,
   so the app opens quickly, a copy of the last lists it received (DataCache).
   The copy is only for showing the screen at once; it is refreshed from the
   backend straight away and deleted when the staff member signs out. */
'use strict';

const SESSION_KEY = 'jdms_session_v1';
const READ_ACTIONS = new Set(['ping', 'whoami', 'bootstrap', 'activity', 'driverExtras', 'joiningFiles', 'joiningExtras', 'banFiles', 'banEvidence',
  'allFiles', 'importBatches', 'importRows', 'fileData', 'fileChunk', 'thumbs', 'photoThumbs', 'driverPhotos', 'photosWithoutVersions', 'faceIndex', 'vehicleIndex', 'careData', 'careHistory', 'undoList', 'complaintDetail', 'complaintReport', 'caseDetail']);

const Session = {
  token: null,
  load() { try { this.token = localStorage.getItem(SESSION_KEY); } catch (_) { this.token = null; } return this.token; },
  save(t) {
    this.token = t || null;
    try { if (t) localStorage.setItem(SESSION_KEY, t); else localStorage.removeItem(SESSION_KEY); } catch (_) { /* private mode */ }
    if (!t) DataCache.clear(); // signed out or sign-in expired: no copy of the data stays on this device
    if (!t && window.DMSFaces) window.DMSFaces.forget(); // and nothing of photo search
    if (!t && window.DMSVehicles) window.DMSVehicles.forget();
    if (!t && typeof forgetCare === 'function') forgetCare(); // incidents and customer feedback
    if (!t && typeof S !== 'undefined') { S.keys = {}; S.dashLog = null; }
    if (!t) forgetFiles(); // opened photos and documents
  },
  tag() { return this.token ? this.token.slice(-16) : ''; } // which sign-in a saved copy belongs to
};

// The copy of the lists on this device (IndexedDB). Any failure just means "no copy".
const DataCache = {
  db: null,
  open() {
    if (!this.db) {
      this.db = new Promise((res, rej) => {
        try {
          const r = indexedDB.open('jdms-data', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        } catch (e) { rej(e); }
      });
      this.db.catch(() => { this.db = null; });
    }
    return this.db;
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode), req = fn(t.objectStore('kv'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    });
  },
  async get() { try { return await this.run('readonly', (s) => s.get('core')); } catch (_) { return null; } },
  async put(v) { try { await this.run('readwrite', (s) => s.put(v, 'core')); } catch (_) { /* full or private mode */ } },
  async clear() { try { await this.run('readwrite', (s) => s.clear()); } catch (_) { /* nothing saved */ } }
};

let onSignedOut = null; // set by main.js: shows the sign-in page
let onSync = null; // set by core.js: puts the records a save sends back into the lists on screen
let onUndo = null; // set by core.js: what was just saved can be undone
let apiInFlight = 0; // requests still waiting for an answer (an automatic update waits for these)
async function api(action, args = {}) {
  apiInFlight++;
  try { return await apiCall(action, args); } finally { apiInFlight--; }
}
// how long to wait for an answer before saying so (a bad connection must never leave a form saying "Saving…" for ever)
const SLOW_ACTIONS = new Set(['importSpreadsheet', 'moveJoined', 'importCaseNotes', 'undoCaseImport', 'undo', 'uploadFile', 'uploadChunk', 'uploadFinish', 'fileData', 'fileChunk']);
const waitFor = (action) => (SLOW_ACTIONS.has(action) ? 330000 : READ_ACTIONS.has(action) ? 60000 : 100000);
const noAnswer = (args) => (args && (args.new_id || args.base || args.client_key || args.upload_id)
  ? 'No answer from the server, so it is not certain that this was saved. Check the internet connection and try again: it will not be saved twice.'
  : 'No answer from the server, so it is not certain that this was saved. Check the internet connection and look at the record before you try again.');
let onRepeat = null; // set by core.js: the server says an earlier try was already saved
async function apiCall(action, args) {
  if (!CFG.apiUrl) throw new Error('This copy of the app is not connected to its Google backend yet (apiUrl in config.js).');
  const body = JSON.stringify({ action, args, token: Session.token });
  let res, out;
  for (let attempt = 0; ; attempt++) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), waitFor(action));
    try {
      res = await fetch(CFG.apiUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, signal: stop.signal });
      if (res.status >= 500 && READ_ACTIONS.has(action) && attempt < 2) { clearTimeout(timer); await sleep(700 * (attempt + 1)); continue; }
      out = await res.text(); // the whole answer, inside the same time limit
      break;
    } catch (e) {
      // only repeat requests that do not change anything
      if (!READ_ACTIONS.has(action)) throw new Error(navigator.onLine === false ? 'This device is offline. Nothing was sent. Connect to the internet and try again.' : noAnswer(args));
      if (attempt >= 2) throw new Error('Cannot reach the server. Check the internet connection and try again.');
      await sleep(700 * (attempt + 1));
    } finally { clearTimeout(timer); }
  }
  if (!res.ok) throw new Error(`The server answered with an error (${res.status}). Please try again.`);
  try { out = JSON.parse(out); } catch (e) { throw new Error('The server sent an unexpected answer. Please try again.'); }
  if (!out.ok) {
    const err = new Error(out.error || 'Something went wrong.');
    err.code = out.code; err.info = out.info;
    if (out.code === 'auth' && action !== 'login' && action !== 'createLogin') {
      Session.save(null);
      if (onSignedOut) onSignedOut(err.message);
    }
    throw err;
  }
  if (out.sync && onSync) { try { onSync(out.sync); } catch (e) { console.error('sync', e); } }
  if (out.undo && onUndo) onUndo(action, out.undo);
  if (out.data && out.data.repeated && onRepeat && !READ_ACTIONS.has(action) && !/^upload/.test(action)) await onRepeat();
  return out.data;
}
// lists can arrive as { __cols: [...], __rows: [[...]] } (a third of the size): back to records
function unpackRows(v) {
  if (!v || !Array.isArray(v.__cols) || !Array.isArray(v.__rows)) return v;
  const c = v.__cols, n = c.length;
  return v.__rows.map((r) => { const o = {}; for (let i = 0; i < n; i++) o[c[i]] = r[i]; return o; });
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

// ---------------------------------------------------------------- small preview of a photo (made on this device, about 160 px)
async function makeThumb(file, max = 160) {
  if (!/^image\//i.test(file.type || '')) return null;
  try {
    let src, w, h, url = null;
    if (window.createImageBitmap) {
      try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { src = await createImageBitmap(file); }
      w = src.width; h = src.height;
    } else {
      url = URL.createObjectURL(file);
      src = new Image(); src.src = url; await src.decode();
      w = src.naturalWidth; h = src.naturalHeight;
    }
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    if (url) URL.revokeObjectURL(url);
    let out = c.toDataURL('image/jpeg', 0.72);
    if (out.length > 38000) out = c.toDataURL('image/jpeg', 0.5);
    return /^data:image\/jpeg;base64,/.test(out) && out.length <= 38000 ? out : null;
  } catch (_) { return null; } // e.g. a HEIC photo this browser cannot open: the backend uses Google Drive's picture
}

// Uploads (with live progress and photo copies) are in uploads.js

// ---------------------------------------------------------------- read a file back from Drive (through the backend)
const blobCache = new Map(); // file id (+ copy) -> object URL
const BLOB_KEEP = 25; // opened files kept in memory, so going back to one is instant; the oldest is let go
function keepBlob(key, url) {
  blobCache.set(key, url);
  for (const [k, u] of blobCache) { if (blobCache.size <= BLOB_KEEP) break; blobCache.delete(k); URL.revokeObjectURL(u); }
}
function forgetFiles() { blobCache.forEach((u) => URL.revokeObjectURL(u)); blobCache.clear(); thumbCache.clear(); }
// version: 'original' (default), or 'optimised' / 'thumbnail' for driver and vehicle photos
async function fileBlobUrl(f, onProgress, version = 'original') {
  const ck = version === 'original' ? f.id : f.id + ':' + version;
  if (blobCache.has(ck)) { const u = blobCache.get(ck); blobCache.delete(ck); blobCache.set(ck, u); return u; } // now the newest
  const info = await api('fileData', { file_id: f.id, version });
  let blob;
  if (!info.chunked) blob = new Blob([base64ToBytes(info.data)], { type: safeType(info.mime) });
  else {
    const parts = [];
    for (let s = 0; s < info.size; s += info.chunk_bytes) {
      const c = await api('fileChunk', { file_id: f.id, start: s, version });
      parts.push(base64ToBytes(c.data));
      if (onProgress) onProgress(Math.min(1, (s + c.length) / info.size));
    }
    blob = new Blob(parts, { type: safeType(info.mime) });
  }
  const url = URL.createObjectURL(blob);
  keepBlob(ck, url);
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
