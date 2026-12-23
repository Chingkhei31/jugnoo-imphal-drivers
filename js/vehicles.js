/* Jugnoo Imphal – Driver Management System
   vehicles.js: Vehicle Photo Search. Loaded only when an Admin or Manager opens it.
   - Number plate: read in this browser with Tesseract.js (Apache-2.0), compared with the
     vehicle numbers in the driver database and the numbers read from stored vehicle photos.
     Staff can draw a box around the plate and always correct the number by hand.
   - Look: Google MediaPipe (Apache-2.0) finds the vehicle in the photo and makes a "vehicle
     fingerprint" (1024 numbers) plus a colour summary, compared with the stored vehicle photos.
   - The tools come from jsDelivr / Google at pinned versions; every code and model file is
     checked against its SHA-256 fingerprint before use.
   - The searched photo stays on this device. Results are possible matches only: staff confirm
     a vehicle by checking the RC or the plate in person; searches and confirmations are logged. */
'use strict';

const VS_CDN = 'https://cdn.jsdelivr.net/npm/';
const VS_MODELS = 'https://storage.googleapis.com/mediapipe-models/';
const VS_SIMD = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (_) { return false; } })();
// path → SHA-256 of the exact file (checked before use)
const VS_FILES = {
  bundle: ['@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs', '40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c'],
  loader: VS_SIMD ? ['@mediapipe/tasks-vision@0.10.21/wasm/vision_wasm_internal.js', '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb']
    : ['@mediapipe/tasks-vision@0.10.21/wasm/vision_wasm_nosimd_internal.js', '927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f'],
  wasm: VS_SIMD ? ['@mediapipe/tasks-vision@0.10.21/wasm/vision_wasm_internal.wasm', 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7']
    : ['@mediapipe/tasks-vision@0.10.21/wasm/vision_wasm_nosimd_internal.wasm', '3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4'],
  detector: [VS_MODELS + 'object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite', '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb'],
  embedder: [VS_MODELS + 'image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite', 'bbbb4c51a55a53905af1daec995ca1aae355046f8839bb8c9f5ce9271394bc40'],
  ocrWorker: ['tesseract.js@7.0.0/dist/worker.min.js', '576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d'],
  ocrCore: VS_SIMD ? ['tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js', 'c58b46a4c796c0b8afccf77591d5b875b6896b45d402bbce8caa6f5362447b38']
    : ['tesseract.js-core@7.0.0/tesseract-core-lstm.wasm.js', 'eef5f8b2f8e20e150680b20adaec4a60babafee3adbe8a94583c81fee46e8680']
};
const VS_OCR_JS = ['tesseract.js@7.0.0/dist/tesseract.min.js', 'sha384-2BQ3U3OdKOb0Uczxqr41I9UvZkzr4V9Hv8uSzMMZAlmhsFClvdZX5wi5fDCzG+tM'];
const VS_LANG = VS_CDN + '@tesseract.js-data/eng@1.0.0/4.0.0_best_int';
const VEH_MODEL = 'mp-0.10.21-mnv3s-v1'; // saved with every vehicle fingerprint
const VEH_TYPES = ['car', 'truck', 'bus', 'motorcycle', 'bicycle'];
const VEH_TWO = { motorcycle: 1, bicycle: 1 };
const VS_SHOW_MIN = 35; // visual similarity (%) below which a vehicle is not shown
// the look check (MediaPipe) needs WebGL graphics; number plate reading does not
const VS_GL = (() => { try { const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) { return false; } })();
const VS_NOGL = 'This browser cannot run the vehicle look check (it needs WebGL graphics, which is switched off or missing here). Number plate search still works. Stored vehicle photos will be prepared when an Admin or Manager opens this page on a phone or computer that has it.';
const VS_TOOL_ERR = 'Could not load the vehicle search tools. Check the internet connection and try again.';
// Indian state / union territory codes at the start of a registration number
const VS_STATES = 'AN AP AR AS BR CH CG DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UP WB'.split(' ');

const VX = { mp: null, ocr: null, index: null, loading: null, building: false, built: 0, toBuild: 0, buildErr: '',
  q: null, plate: '', plates: [], cat: '', plateRes: null, visRes: null, busy: '', err: '', draw: false, plateBox: null };

// ---------------------------------------------------------------- the tools (checked before use)
const vsHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
async function vsVerified([path, sha]) {
  const url = /^https:/.test(path) ? path : VS_CDN + path;
  let r;
  try { r = await fetch(url, { mode: 'cors', credentials: 'omit' }); } catch (_) { throw new Error(VS_TOOL_ERR); }
  if (!r.ok) throw new Error(VS_TOOL_ERR);
  const buf = await r.arrayBuffer();
  if (vsHex(await crypto.subtle.digest('SHA-256', buf)) !== sha) throw new Error('A vehicle search tool file did not pass its safety check, so it was not used.');
  return buf;
}
const vsBlob = (buf, type) => URL.createObjectURL(new Blob([buf], { type }));
function loadVision() {
  if (VX.mp) return VX.mp;
  VX.mp = (async () => {
    const [bundle, loader, wasm, det, emb] = await Promise.all(['bundle', 'loader', 'wasm', 'detector', 'embedder'].map((k) => vsVerified(VS_FILES[k])));
    const mod = await import(vsBlob(bundle, 'text/javascript'));
    const fileset = { wasmLoaderPath: vsBlob(loader, 'text/javascript'), wasmBinaryPath: vsBlob(wasm, 'application/wasm') };
    const detector = await mod.ObjectDetector.createFromOptions(fileset, { baseOptions: { modelAssetBuffer: new Uint8Array(det) }, scoreThreshold: 0.3, maxResults: 5, runningMode: 'IMAGE' });
    const embedder = await mod.ImageEmbedder.createFromOptions(fileset, { baseOptions: { modelAssetBuffer: new Uint8Array(emb) }, quantize: true, l2Normalize: true, runningMode: 'IMAGE' });
    return { detector, embedder };
  })();
  VX.mp.catch(() => { VX.mp = null; });
  return VX.mp;
}
function loadOcr() {
  if (VX.ocr) return VX.ocr;
  VX.ocr = (async () => {
    if (!window.Tesseract) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = VS_CDN + VS_OCR_JS[0]; s.integrity = VS_OCR_JS[1]; s.crossOrigin = 'anonymous';
        s.onload = res; s.onerror = () => rej(new Error(VS_TOOL_ERR));
        document.head.appendChild(s);
      });
    }
    const [w, core] = await Promise.all([vsVerified(VS_FILES.ocrWorker), vsVerified(VS_FILES.ocrCore)]);
    return window.Tesseract.createWorker('eng', 1, {
      workerPath: vsBlob(w, 'text/javascript'), workerBlobURL: false,
      corePath: vsBlob(core, 'text/javascript') + '#core.js', // the name must end in .js
      langPath: VS_LANG, gzip: true
    });
  })();
  VX.ocr.catch(() => { VX.ocr = null; });
  return VX.ocr;
}

// ---------------------------------------------------------------- pictures
async function vsPicture(src, maxSide = 1600) {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image(); img.src = url;
    try { await img.decode(); } catch (_) { throw new Error('This picture could not be opened here. Use a JPEG or PNG photo.'); }
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
}
function vsCrop(pic, x, y, w, h, outW, binarise) {
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(pic.width - x, w); h = Math.min(pic.height - y, h);
  const c = document.createElement('canvas'); const k = outW ? outW / w : 1;
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(pic, x, y, w, h, 0, 0, c.width, c.height);
  if (binarise) { // grey + Otsu threshold: clearer letters for the plate reader
    const d = g.getImageData(0, 0, c.width, c.height), a = d.data, hist = new Array(256).fill(0);
    for (let i = 0; i < a.length; i += 4) { const v = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) | 0; a[i] = a[i + 1] = a[i + 2] = v; hist[v]++; }
    const tot = a.length / 4; let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
    for (let i = 0; i < a.length; i += 4) { const v = a[i] > th ? 255 : 0; a[i] = a[i + 1] = a[i + 2] = v; }
    g.putImageData(d, 0, 0);
  }
  return c;
}
// the largest vehicle in a picture (or null)
function vsVehicle(det, pic) {
  const ds = det.detect(pic).detections.filter((d) => VEH_TYPES.includes(d.categories[0].categoryName))
    .sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height);
  if (!ds.length) return null;
  const b = ds[0].boundingBox;
  return { type: ds[0].categories[0].categoryName, score: ds[0].categories[0].score, x: b.originX, y: b.originY, w: b.width, h: b.height };
}
// colour summary: 12 hue bins of coloured pixels + 4 grey levels (white … black), centre of the vehicle
function vsColour(c) {
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(Math.floor(W * 0.2), Math.floor(H * 0.2), Math.max(1, Math.floor(W * 0.6)), Math.max(1, Math.floor(H * 0.6))).data, h = new Array(16).fill(0);
  for (let i = 0; i < d.length; i += 16) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
    if (s < 0.25 || mx < 0.2) { h[12 + Math.min(3, Math.floor(mx * 4))]++; continue; }
    let hu; if (mx === r) hu = ((g - b) / (mx - mn) + 6) % 6; else if (mx === g) hu = (b - r) / (mx - mn) + 2; else hu = (r - g) / (mx - mn) + 4;
    h[Math.floor(hu * 2) % 12]++;
  }
  const t = h.reduce((x, y) => x + y, 0) || 1;
  return h.map((x) => x / t);
}
const VS_COLOUR_NAMES = ['Red', 'Orange', 'Yellow', 'Yellow-green', 'Green', 'Green', 'Cyan', 'Blue', 'Blue', 'Purple', 'Pink', 'Red', 'Black', 'Dark grey', 'Grey / silver', 'White'];
const vsColourName = (col) => VS_COLOUR_NAMES[col.indexOf(Math.max(...col))];
const vsB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };
const vsBytes = (s) => base64ToBytes(s);
const vsInt8 = (u8) => new Int8Array(u8.buffer, u8.byteOffset, u8.length); // the embedder stores signed numbers as bytes
function vsCos(a, b) { let s = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return na && nb ? s / Math.sqrt(na * nb) : 0; }
function vsColSim(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.min(a[i], b[i]); return s; }
// look of a picture: vehicle box, fingerprint, colour
async function vsLook(pic) {
  const { detector, embedder } = await loadVision();
  const v = vsVehicle(detector, pic);
  const pad = v ? 0.04 : 0;
  const crop = v ? vsCrop(pic, v.x - v.w * pad, v.y - v.h * pad, v.w * (1 + 2 * pad), v.h * (1 + 2 * pad), 256) : vsCrop(pic, 0, 0, pic.width, pic.height, 256);
  const e = embedder.embed(crop).embeddings[0].quantizedEmbedding;
  return { v, e: new Uint8Array(e), col: vsColour(crop) };
}

// ---------------------------------------------------------------- number plates
const vsNorm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const TO_DIGIT = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };
const TO_LETTER = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B', 6: 'G' };
const VS_CONF = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6', T: '7' };
const vsCanon = (s) => s.replace(/[OQDILZSBGT]/g, (c) => VS_CONF[c]);
// Indian registration numbers inside a reading: MN01AB1234 (letters/digits corrected by position) and BH series 22BH1234AA.
// The readings needing the fewest corrections come first.
function vsIndian(t) {
  const found = [];
  const conv = (str, map, ok) => { let n = 0; const out = str.replace(/./g, (c) => { if (ok.test(c)) return c; n++; return map[c] || '?'; }); return [out, n]; };
  for (let i = 0; i + 7 <= t.length; i++) {
    let best = null;
    for (let len = Math.min(11, t.length - i); len >= 7; len--) {
      const w = t.substr(i, len);
      const [st, c1] = conv(w.slice(0, 2), TO_LETTER, /[A-Z]/);
      if (!VS_STATES.includes(st)) continue;
      for (let dl = 1; dl <= 2; dl++) { // district: 1 or 2 digits
        const rest = w.slice(2);
        if (rest.length < dl + 4) continue;
        const [dist, c2] = conv(rest.slice(0, dl), TO_DIGIT, /\d/);
        const [ser, c3] = conv(rest.slice(dl, rest.length - 4), TO_LETTER, /[A-Z]/);
        const [num, c4] = conv(rest.slice(-4), TO_DIGIT, /\d/);
        // series letters never use I or O; district is 01–99; number is not 0000
        if (ser.length > 3 || !/^\d+$/.test(dist) || +dist === 0 || !/^[A-HJ-NP-Z]*$/.test(ser) || !/^\d{4}$/.test(num) || num === '0000') continue;
        const cand = { p: st + dist.padStart(2, '0') + ser + num, n: c1 + c2 + c3 + c4, len };
        if (!best || cand.n < best.n || (cand.n === best.n && cand.len > best.len)) best = cand;
      }
    }
    if (best) found.push(best);
  }
  const bh = /(\d{2})BH(\d{4})([A-Z]{1,2})/.exec(t);
  if (bh) found.push({ p: bh[0], n: 0, len: bh[0].length });
  found.sort((a, b) => a.n - b.n || b.len - a.len);
  return found.filter((f) => f.n <= 3).map((f) => f.p);
}
// plate candidates from OCR text: Indian numbers first, then other letter+digit words
function vsPlatesFrom(texts) {
  const words = [], single = new Set();
  const toks = texts.map((t) => String(t || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean));
  toks.forEach((ws) => {
    ws.forEach((w) => { words.push(w); single.add(w); });
    for (let i = 0; i + 1 < ws.length; i++) words.push(ws[i] + ws[i + 1]); // two-line plates
    words.push(ws.join(''));
  });
  const found = [];
  words.forEach((w) => vsIndian(w).forEach((p) => found.push(p)));
  // other letter+digit words: the one read as its own word in the most readings first
  const seen = (w) => toks.filter((ws) => ws.includes(w)).length;
  const plain = [...new Set(words.filter((w) => w.length >= 5 && w.length <= 11 && /[A-Z]/.test(w) && /\d.*\d/.test(w)))];
  plain.map((w, i) => ({ w, i, n: seen(w) })).sort((x, y) => y.n - x.n || x.i - y.i).forEach((x) => found.push(x.w));
  // a short reading inside a fuller single word read as often (346AL inside RK346AL) gives way to the fuller one
  const uniq = [...new Set(found)];
  const fuller = uniq.map((x) => uniq.find((y) => y !== x && single.has(y) && y.length <= 10 && y.length >= x.length + 2 && y.includes(x) && seen(y) >= seen(x)) || x);
  return [...new Set(fuller)].slice(0, 6);
}
async function vsOcr(c, psm, whitelist) {
  const w = await loadOcr();
  await w.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: whitelist ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' : '' });
  return (await w.recognize(c)).data.text || '';
}
// staff drew a box around the plate
async function vsReadBox(pic, b) {
  const px = b.w * 0.06, py = b.h * 0.15, outW = Math.min(900, Math.max(400, b.w * Math.max(1, 90 / b.h)));
  const plain = vsCrop(pic, b.x - px, b.y - py, b.w + 2 * px, b.h + 2 * py, outW), bin = vsCrop(pic, b.x - px, b.y - py, b.w + 2 * px, b.h + 2 * py, outW, true);
  const texts = [await vsOcr(plain, 7, true), await vsOcr(bin, 7, true), await vsOcr(plain, 6, true)];
  return { texts, plates: vsPlatesFrom(texts), manual: true };
}
// automatic: the lower part of the vehicle, then the whole photo
async function vsReadAuto(pic, v) {
  const texts = [];
  if (v) { const y0 = v.y + v.h * 0.4; texts.push(await vsOcr(vsCrop(pic, v.x, y0, v.w, v.h * 0.6, Math.min(1400, v.w * 3)), 11, false)); }
  texts.push(await vsOcr(pic.width > 1600 ? vsCrop(pic, 0, 0, pic.width, pic.height, 1600) : pic, 11, false));
  return { texts, plates: vsPlatesFrom(texts), manual: false };
}
// edit distance of plate p against the best-matching part of text t (letters that look alike count as equal)
function vsDist(p, t) {
  p = vsCanon(p); t = vsCanon(t);
  let prev = new Array(t.length + 1).fill(0);
  for (let i = 1; i <= p.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (p[i - 1] !== t[j - 1] ? 1 : 0));
    prev = cur;
  }
  return Math.min(...prev);
}
// drivers whose vehicle number (database or read from their stored photo) matches the readings
function vsPlateMatch(readings, typed) {
  const reads = readings.map(vsNorm).filter((r) => r.length >= 4);
  if (!reads.length) return [];
  const maxd = (p) => (typed ? (p.length >= 8 ? 2 : 1) : 1);
  const best = new Map();
  const consider = (d, plate, fromPhoto, fileId) => {
    plate = vsNorm(plate).replace(/^([A-Z]{2})(\d)(?=[A-Z]{1,3}\d{4}$)/, '$10$2'); // MN1AB1234 → MN01AB1234
    if (plate.length < 4) return;
    let r = null;
    for (const t of reads) {
      let conf, method;
      if (t === plate) { conf = 99; method = 'Number plate – exact'; }
      else {
        const dist = vsDist(plate, t);
        if (dist === 0) { conf = 95; method = 'Number plate'; }
        else if (dist <= maxd(plate) && plate.length >= 6) { conf = dist === 1 ? 82 : 66; method = `Number plate – ${dist} character${dist > 1 ? 's' : ''} different`; }
        else if (plate.length >= 8 && t.length >= 4 && plate.slice(-4) === t.slice(-4) && /^\d{4}$/.test(plate.slice(-4))) { conf = 45; method = 'Last 4 digits match'; }
        else continue;
      }
      if (fromPhoto) { conf -= 10; method += ' (read from their vehicle photo)'; }
      if (!r || conf > r.conf) r = { d: d.id, conf, method, plate, fromPhoto, f: fileId };
    }
    if (r && (!best.has(d.id) || best.get(d.id).conf < r.conf)) best.set(d.id, r);
  };
  S.drivers.forEach((d) => { if (d.vehicle_reg_no) consider(d, d.vehicle_reg_no, false, d.vehicle_photo_file_id); });
  (VX.index ? VX.index.items : []).forEach((it) => {
    const d = S.byId.get(it.d); if (!d || !it.p) return;
    it.p.split(' ').forEach((p) => consider(d, p, true, it.f));
  });
  return [...best.values()].sort((a, b) => b.conf - a.conf).slice(0, 10);
}

// ---------------------------------------------------------------- index of stored vehicle photos
async function loadVehicleIndex() {
  const r = await api('vehicleIndex', { model: VEH_MODEL });
  VX.index = { items: r.items.map((x) => ({ f: x.f, d: x.d, e: vsInt8(vsBytes(x.e)), c: Array.from(vsBytes(x.c), (b) => b / 255), t: x.t, p: x.p })), pending: r.pending, no_vehicle: r.no_vehicle };
  return VX.index;
}
async function vsStoredPhoto(p, version) {
  const key = version === 'original' ? p.f : p.f + ':' + version;
  const had = blobCache.has(key);
  const url = await fileBlobUrl({ id: p.f }, null, version);
  try { return await vsPicture(url); } finally { if (!had) { blobCache.delete(key); URL.revokeObjectURL(url); } }
}
async function vsIndexOne(p) {
  try {
    const small = await vsStoredPhoto(p, p.t ? 'thumbnail' : 'original');
    const look = await vsLook(small);
    // the number visible in the photo, read once from the full stored photo
    let plates = [];
    try { const full = p.t ? await vsStoredPhoto(p, 'original') : small; const v2 = vsVehicle((await loadVision()).detector, full); plates = (await vsReadAuto(full, v2)).plates; } catch (e) { console.warn('plate read', e); }
    const v = look.v;
    return { file_id: p.f, status: 'ok', embedding: vsB64(look.e), colour: vsB64(look.col.map((x) => Math.round(x * 255))), vtype: v ? v.type : '',
      plate_read: plates.slice(0, 5).join(' '), box: v ? { x: Math.round(v.x), y: Math.round(v.y), w: Math.round(v.w), h: Math.round(v.h) } : null, _d: p.d, _look: look };
  } catch (e) {
    console.warn('vehicle index', p.f, e);
    if (/vehicle search tool/.test(e.message || '')) throw e;
    return null; // tried again next time
  }
}
async function buildVehicleIndex() {
  if (VX.building || !VX.index || !VX.index.pending.length || !VS_GL) return;
  VX.building = true; VX.built = 0; VX.toBuild = VX.index.pending.length; VX.buildErr = '';
  drawVehIndex();
  const todo = VX.index.pending.slice(), batch = [];
  const flush = async () => {
    if (!batch.length) return;
    const items = batch.splice(0);
    await api('vehicleIndexSave', { model: VEH_MODEL, items: items.map(({ _d, _look, ...x }) => x) });
    items.forEach((it) => {
      VX.index.pending = VX.index.pending.filter((p) => p.f !== it.file_id);
      VX.index.items.push({ f: it.file_id, d: it._d, e: vsInt8(it._look.e), c: it._look.col.map((x) => Math.round(x * 255) / 255), t: it.vtype, p: it.plate_read });
    });
  };
  let failed = 0, done = 0;
  try {
    for (const p of todo) {
      if (S.page !== 'vehicle-search') break; // left the page: the rest is done next time
      const it = await vsIndexOne(p);
      if (it) { batch.push(it); done++; } else if (++failed >= 3 && !done) throw new Error('Vehicle photos could not be prepared on this device. Try again, or open this page on another phone or computer.');
      VX.built++;
      if (batch.length >= 10) await flush();
      drawVehIndex();
    }
    await flush();
  } catch (e) { VX.buildErr = errMsg(e); } finally { VX.building = false; drawVehIndex(); }
}

// ---------------------------------------------------------------- page
const vsTabs = (on) => photoTabs(on);
function pageVehicleSearchReal() {
  if (!isManager()) return '<div class="ph"><div><h1>Vehicle photo search</h1></div></div><div class="note">Vehicle photo search is only for Admins and Managers.</div>';
  return `<div class="ph"><div><h1>Vehicle photo search</h1><p>Find drivers by number plate or by the look of the vehicle</p></div></div>
  ${vsTabs('vehicle')}
  <div class="banner amber ps-warn"><b>Possible matches only.</b> A number or a similar-looking vehicle never proves who owns it: check the RC and the plate in person before you act. Every search is recorded in Staff activity.</div>
  <div class="grid g2 ps-top">
    <div class="card"><div class="card-h"><h2>Vehicle photo</h2></div><div class="card-b">
      <div class="ps-pic" id="vs-pic"></div>
      <div class="actions ps-btns">
        <label class="btn primary">${ICON.camera}<span>Choose photo</span><input type="file" accept="image/*" id="vs-file" hidden></label>
        <label class="btn">${ICON.camera}<span>Take photo</span><input type="file" accept="image/*" capture="environment" id="vs-cam" hidden></label>
        <button type="button" class="btn" data-act="vs-draw" id="vs-draw-btn" disabled>Mark the number plate</button>
      </div>
      <p class="small muted" style="margin:8px 0 0">The photo stays on this device: it is not uploaded or saved.</p>
    </div></div>
    <div class="card"><div class="card-h"><h2>Number plate and filters</h2></div><div class="card-b">
      <form class="vs-plate" id="vs-plate-form" autocomplete="off">
        <label class="small" for="vs-plate"><b>Vehicle registration number</b> – read from the photo, or type it</label>
        <div class="vs-plate-row"><input id="vs-plate" class="mono" maxlength="16" placeholder="e.g. MN01AB1234" value="${esc(VX.plate)}" aria-label="Vehicle registration number"><button type="submit" class="btn primary">${ICON.search} Search number</button></div>
        <div id="vs-plates"></div>
      </form>
      <label class="small" style="display:block;margin-top:12px"><b>Look only in</b>
        <select id="vs-cat" aria-label="Service category">${['', ...CAT_ORDER].map((k) => `<option value="${k}" ${VX.cat === k ? 'selected' : ''}>${k ? esc(CAT[k]) : 'All service categories'}</option>`).join('')}</select></label>
      <div id="vs-index" style="margin-top:14px"><div class="muted small">Loading…</div></div>
    </div></div>
  </div>
  <div id="vs-results"></div>`;
}
async function afterVehicleSearchReal() {
  if (!isManager()) return;
  const onPick = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) vsSearchPhoto(f); };
  $('#vs-file').addEventListener('change', onPick);
  $('#vs-cam').addEventListener('change', onPick);
  $('#vs-plate-form').addEventListener('submit', (e) => { e.preventDefault(); VX.plate = vsNorm($('#vs-plate').value); $('#vs-plate').value = VX.plate; vsRunPlate(true, true); });
  $('#vs-cat').addEventListener('change', (e) => { VX.cat = e.target.value; vsRunVisual(); drawVehResults(); });
  drawVehQuery(); drawVehPlates(); drawVehResults();
  if (!VX.index) {
    try { VX.loading = VX.loading || loadVehicleIndex(); await VX.loading; } catch (e) { VX.buildErr = errMsg(e); } finally { VX.loading = null; }
  }
  drawVehIndex();
  if (VX.index && VX.index.pending.length) buildVehicleIndex();
}

function drawVehIndex() {
  const el = $('#vs-index');
  if (!el) return;
  const ix = VX.index;
  if (!ix) { el.innerHTML = VX.buildErr ? `<div class="err">${esc(VX.buildErr)}</div>` : '<div class="muted small">Loading…</div>'; return; }
  const drivers = new Set(ix.items.map((x) => x.d)).size, regs = S.drivers.filter((d) => d.vehicle_reg_no).length, reads = ix.items.filter((x) => x.p).length;
  el.innerHTML = `<div class="ps-stats"><div><b class="mono">${num(ix.items.length)}</b><span>vehicle photos ready (${num(drivers)} driver${drivers === 1 ? '' : 's'})</span></div>
      <div><b class="mono">${num(regs)}</b><span>drivers with a registration number</span></div>
      <div><b class="mono">${num(reads)}</b><span>photos with a number read</span></div></div>
    ${VX.building ? `<div class="ps-prog"><div class="small">Preparing vehicle photos on this device: ${num(VX.built)} of ${num(VX.toBuild)}…</div><div class="bar"><span style="width:${VX.toBuild ? (VX.built / VX.toBuild) * 100 : 0}%;background:var(--brand)"></span></div><div class="small muted">Keep this page open. You can already search.</div></div>` : ''}
    ${VX.buildErr ? `<div class="err" style="margin-top:8px">${esc(VX.buildErr)} <button type="button" class="btn sm" data-act="vs-retry">Try again</button></div>` : ''}
    ${!VS_GL ? `<div class="note" style="margin-top:8px">${esc(VS_NOGL)}</div>` : ''}
    ${VS_GL && !VX.building && ix.pending.length && !VX.buildErr ? `<button type="button" class="btn sm" data-act="vs-retry" style="margin-top:8px">Prepare the ${num(ix.pending.length)} waiting photos</button>` : ''}
    <p class="small muted" style="margin:10px 0 0">New vehicle photos are prepared the next time an Admin or Manager opens this page. Numbers read from photos are only used for searching; driver records are not changed.</p>`;
}
ACT['vs-retry'] = async () => {
  VX.buildErr = '';
  if (!VX.index) { try { await loadVehicleIndex(); } catch (e) { VX.buildErr = errMsg(e); drawVehIndex(); return; } }
  buildVehicleIndex();
};

// ---------------------------------------------------------------- searching
async function vsSearchPhoto(file) {
  Object.assign(VX, { q: null, plateRes: null, visRes: null, err: '', draw: false, plateBox: null, plates: [], plate: '', readNote: '' });
  const pf = $('#vs-plate'); if (pf) pf.value = ''; // a new photo starts a new search
  VX.busy = VS_GL ? (VX.mp ? '' : 'Getting the vehicle search tools ready (first time only, about 15 MB)… ') + 'Looking at the vehicle…' : 'Reading the number plate…';
  drawVehQuery(); drawVehPlates(); drawVehResults();
  try {
    const pic = await vsPicture(file);
    const look = VS_GL ? await vsLook(pic) : { v: null, e: null, col: null };
    VX.q = { pic, url: pic.toDataURL('image/jpeg', 0.85), look };
    if (!VX.index) await (VX.loading || loadVehicleIndex());
    vsRunVisual();
    VX.busy = 'Reading the number plate…'; drawVehQuery(); drawVehResults();
    const read = await vsReadAuto(pic, look.v);
    vsSetReadings(read);
    VX.busy = ''; drawVehQuery();
    vsRunPlate(true, false);
  } catch (e) { VX.busy = ''; VX.err = errMsg(e); drawVehQuery(); drawVehResults(); }
}
function vsSetReadings(read) {
  VX.plates = read.plates;
  if (read.plates.length) { VX.plate = read.plates[0]; const i = $('#vs-plate'); if (i) i.value = VX.plate; }
  VX.readNote = read.plates.length ? '' : (read.manual ? 'No number could be read in the marked area. Type it, or mark it again more closely.' : 'No number plate could be read automatically. Tap "Mark the number plate" and drag a box around it, or type the number.');
  drawVehPlates();
}
// plate search: from the field (typed or corrected), plus the other readings
function vsRunPlate(log, typed) {
  const readings = [VX.plate, ...(typed ? [] : VX.plates)].filter(Boolean);
  VX.plateRes = readings.length ? vsPlateMatch(readings, typed || !!VX.plateBox) : [];
  drawVehResults();
  if (log) vsLog();
}
function vsRunVisual() {
  const q = VX.q;
  if (!q || !VX.index || !q.look.e) { VX.visRes = null; return; }
  const qe = vsInt8(q.look.e), qt = q.look.v ? q.look.v.type : '';
  const best = new Map();
  VX.index.items.forEach((it) => {
    const d = S.byId.get(it.d); if (!d) return;
    if (VX.cat && !hasCat(d, VX.cat)) return;
    let s = 0.8 * vsCos(qe, it.e) + 0.2 * vsColSim(q.look.col, it.c);
    if (qt && it.t && !!VEH_TWO[qt] !== !!VEH_TWO[it.t]) s *= 0.85; // two-wheeler vs car
    const sim = Math.round(Math.max(0, Math.min(1, (s - 0.35) / 0.55)) * 100);
    if (!best.has(it.d) || best.get(it.d).sim < sim) best.set(it.d, { d: it.d, f: it.f, sim, t: it.t, col: vsColourName(it.c) });
  });
  VX.visRes = [...best.values()].filter((r) => r.sim >= VS_SHOW_MIN).sort((a, b) => b.sim - a.sim).slice(0, 10);
}
function vsLog() {
  const top = [];
  (VX.plateRes || []).forEach((r) => top.push({ driver_id: r.d, method: 'Number plate', confidence: r.conf }));
  (VX.visRes || []).forEach((r) => { if (!top.some((t) => t.driver_id === r.d)) top.push({ driver_id: r.d, method: 'Looks similar', confidence: r.sim }); });
  api('vehicleSearchLog', { plate: VX.plate, photo: !!VX.q, results: top.slice(0, 5) })
    .catch((e) => toast('The search could not be recorded in Staff activity: ' + errMsg(e), 'err'));
}

// ---------------------------------------------------------------- marking the number plate
ACT['vs-draw'] = () => {
  if (!VX.q) return;
  VX.draw = !VX.draw;
  drawVehQuery();
};
function vsBindDraw(frame) {
  let start = null, box = null;
  const pos = (e) => { const r = frame.getBoundingClientRect(); return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)), w: r.width, h: r.height }; };
  frame.addEventListener('pointerdown', (e) => { if (!VX.draw) return; e.preventDefault(); frame.setPointerCapture(e.pointerId); start = pos(e); box = frame.querySelector('.vs-mark'); });
  frame.addEventListener('pointermove', (e) => {
    if (!start) return; const p = pos(e);
    Object.assign(box.style, { display: 'block', left: Math.min(p.x, start.x) + 'px', top: Math.min(p.y, start.y) + 'px', width: Math.abs(p.x - start.x) + 'px', height: Math.abs(p.y - start.y) + 'px' });
  });
  frame.addEventListener('pointerup', async (e) => {
    if (!start) return; const p = pos(e), s = start; start = null;
    const k = VX.q.pic.width / p.w;
    const b = { x: Math.min(p.x, s.x) * k, y: Math.min(p.y, s.y) * k, w: Math.abs(p.x - s.x) * k, h: Math.abs(p.y - s.y) * k };
    if (b.w < 12 || b.h < 6) { box.style.display = 'none'; return; }
    VX.plateBox = b; VX.draw = false; VX.busy = 'Reading the marked number plate…'; drawVehQuery(); drawVehResults();
    try { vsSetReadings(await vsReadBox(VX.q.pic, b)); VX.busy = ''; drawVehQuery(); vsRunPlate(true, false); } catch (err) { VX.busy = ''; VX.err = errMsg(err); drawVehQuery(); drawVehResults(); }
  });
}
ACT['vs-plate-pick'] = (el) => { VX.plate = el.dataset.p; const i = $('#vs-plate'); if (i) i.value = VX.plate; vsRunPlate(true, true); drawVehPlates(); };

// ---------------------------------------------------------------- drawing
function drawVehQuery() {
  const el = $('#vs-pic'); if (!el) return;
  const btn = $('#vs-draw-btn');
  if (btn) { btn.disabled = !VX.q || !!VX.busy; btn.textContent = VX.draw ? 'Cancel marking' : 'Mark the number plate'; }
  const q = VX.q;
  if (!q) { el.innerHTML = `<div class="ps-empty">${ICON.camera}<span>Choose or take a photo of a vehicle</span></div>`; return; }
  const W = q.pic.width, H = q.pic.height, v = q.look.v, pb = VX.plateBox;
  const pct = (b) => `left:${(b.x / W) * 100}%;top:${(b.y / H) * 100}%;width:${(b.w / W) * 100}%;height:${(b.h / H) * 100}%`;
  el.innerHTML = `<div class="ps-frame vs-frame ${VX.draw ? 'drawing' : ''}"><img src="${q.url}" alt="Vehicle photo being searched" draggable="false">
    ${v ? `<span class="vs-vbox${v.y / H < 0.08 ? ' in' : ''}" style="${pct(v)}"><span>${esc(vsTypeName(v.type))}${q.look.col ? ' · ' + esc(vsColourName(q.look.col)) : ''}</span></span>` : ''}
    ${pb ? `<span class="vs-pbox" style="${pct(pb)}"></span>` : ''}<span class="vs-mark"></span></div>
    ${VX.draw ? '<div class="vs-hint">Drag a box around the number plate</div>' : ''}`;
  vsBindDraw(el.querySelector('.vs-frame'));
}
const vsTypeName = (t) => ({ car: 'Car / taxi', truck: 'Large vehicle', bus: 'Bus', motorcycle: 'Two-wheeler', bicycle: 'Cycle' }[t] || 'Vehicle');
function drawVehPlates() {
  const el = $('#vs-plates'); if (!el) return;
  const others = VX.plates.filter((p) => p !== VX.plate);
  el.innerHTML = (VX.readNote ? `<p class="small muted" style="margin:6px 0 0">${esc(VX.readNote)}</p>` : '') +
    (others.length ? `<p class="small" style="margin:8px 0 4px">Other readings:</p><div class="chips">${others.map((p) => `<button type="button" class="chip mono" data-act="vs-plate-pick" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : '') +
    (VX.plates.length ? '<p class="small muted" style="margin:6px 0 0">Check the number against the photo and correct it if needed, then press Search number.</p>' : '');
}
function vsCard(r, kind, i) {
  const d = S.byId.get(r.d); if (!d) return '';
  const conf = kind === 'plate' ? r.conf : r.sim;
  const col = conf >= 85 ? 'green' : conf >= 60 ? 'blue' : 'amber';
  const method = kind === 'plate' ? r.method : `Looks similar${r.t ? ' · ' + vsTypeName(r.t) : ''}${r.col ? ' · ' + r.col : ''}`;
  const vf = r.f || d.vehicle_photo_file_id;
  const also = kind === 'plate' && VX.visRes ? VX.visRes.find((x) => x.d === r.d) : null;
  return `<div class="card ps-res vs-res"><div class="ps-pair">
      <div>${d.photo_file_id ? `<span class="pimg ${photoThumbs.has(d.photo_file_id) ? '' : 'loading'}" data-thumb="${esc(d.photo_file_id)}" data-slot="driver">${thumbInner(d.photo_file_id, 'driver')}</span>` : `<span class="pimg empty">${ICON.person}</span>`}<small>Driver</small></div>
      <div>${vf ? `<span class="pimg ${photoThumbs.has(vf) ? '' : 'loading'}" data-thumb="${esc(vf)}" data-slot="vehicle">${thumbInner(vf, 'vehicle')}</span>` : `<span class="pimg empty">${ICON.camera}</span>`}<small>Vehicle</small></div>
    </div>
    <div class="ps-info">
      <div class="ps-sim"><b class="mono">${conf}%</b>${pill(method, col)}</div>
      <div class="bar"><span style="width:${conf}%;background:var(--${col})"></span></div>
      <a class="dname" href="#/driver/${d.id}">${esc(d.full_name)}</a>
      <div class="small muted">${d.driver_uid ? 'ID ' + esc(d.driver_uid) + ' · ' : ''}${esc(d.mobile || '')}</div>
      <div class="small">Vehicle no.: ${d.vehicle_reg_no ? `<b class="mono">${esc(d.vehicle_reg_no)}</b>` : '<span class="muted">not recorded</span>'}${kind === 'plate' && r.fromPhoto ? ` · read from photo: <span class="mono">${esc(r.plate)}</span>` : ''}</div>
      <div class="badges">${catPills(d)}${statusPill(d.status)}${driverBanBadge(d)}</div>
      ${also ? `<div class="small muted">Also looks similar: ${also.sim}%</div>` : ''}
      <div class="actions"><a class="btn sm" href="#/driver/${d.id}">Open profile</a><button type="button" class="btn sm primary" data-act="vs-confirm" data-k="${kind}" data-i="${i}">Confirm vehicle…</button></div>
    </div></div>`;
}
function drawVehResults() {
  const el = $('#vs-results'); if (!el) return;
  if (VX.busy) { el.innerHTML = `<div class="sec-title"><h2>Possible matches</h2></div><div class="note"><span class="spin sm"></span> ${esc(VX.busy)}</div>`; return; }
  if (VX.err) { el.innerHTML = `<div class="sec-title"><h2>Possible matches</h2></div><div class="err">${esc(VX.err)}</div>`; return; }
  if (!VX.plateRes && !VX.visRes) { el.innerHTML = '<div class="sec-title"><h2>Possible matches</h2></div><div class="note">Choose a vehicle photo, or type a registration number. Results show drivers with the same or a similar number, and vehicles that look similar.</div>'; return; }
  const pr = VX.plateRes || [], vr = (VX.visRes || []).filter((r) => !pr.some((p) => p.d === r.d));
  el.innerHTML = `<div class="sec-title"><h2>Number plate matches${VX.plate ? ` for <span class="mono">${esc(VX.plate)}</span>` : ''}</h2></div>
    ${pr.length ? `<div class="ps-results">${pr.map((r, i) => vsCard(r, 'plate', i)).join('')}</div>` : `<div class="note">${VX.plate ? 'No driver has this number or a close one in the database or in their vehicle photos.' : 'No number to search yet.'} Many drivers have no registration number recorded yet, so also check the similar vehicles below.</div>`}
    ${VX.visRes ? `<div class="sec-title"><h2>Visually similar vehicles</h2></div>
    ${vr.length ? `<div class="ps-results">${vr.map((r) => vsCard(r, 'visual', VX.visRes.indexOf(r))).join('')}</div>` : `<div class="note">No ${VX.visRes.length ? 'other ' : ''}stored vehicle photo looks similar enough${VX.index && VX.index.pending.length ? ` (${num(VX.index.pending.length)} photos are still being prepared)` : ''}.</div>`}` : ''}
    ${!VS_GL && VX.q ? `<div class="note" style="margin-top:12px">${esc(VS_NOGL)}</div>` : ''}
    <p class="small muted">Similar-looking vehicles are often a different vehicle of the same model and colour. Results are not saved.</p>`;
  thumbsOnScreen(el);
}

ACT['vs-confirm'] = (el) => {
  const list = el.dataset.k === 'plate' ? VX.plateRes : VX.visRes;
  const r = list && list[Number(el.dataset.i)];
  const d = r && S.byId.get(r.d);
  if (!d) return;
  const conf = el.dataset.k === 'plate' ? r.conf : r.sim, method = el.dataset.k === 'plate' ? 'Number plate' : 'Looks similar';
  const body = `<form class="form" novalidate>
    <p class="full" style="margin:0">${esc(method)} · <b>${conf}%</b>. Only confirm after you have checked, in person, that this vehicle belongs to <b>${esc(d.full_name)}</b>${d.driver_uid ? ' (Driver ID ' + esc(d.driver_uid) + ')' : ''}${d.vehicle_reg_no ? ', registration <b class="mono">' + esc(d.vehicle_reg_no) + '</b>' : ''}.</p>
    ${field('Document checked', '<input name="note" required maxlength="300" placeholder="e.g. RC MN01AB1234 seen, plate checked on the vehicle">', { req: true, full: true })}
    <div class="f full"><label class="switch"><input type="checkbox" name="checked" required> <span><b>I checked the vehicle documents myself</b><br><span class="small muted">and this vehicle belongs to this driver.</span></span></label></div>
  </form>`;
  const m = openModal({ title: 'Confirm vehicle', body, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Confirm and record</button>' });
  bindForm(m, async (fd) => {
    await api('vehicleConfirm', { driver_id: d.id, checked: fd.checked === 'on', note: (fd.note || '').trim(), method, confidence: conf });
    toast(`Vehicle confirmed and recorded in ${d.full_name}'s activity history.`, 'ok');
  });
};

// signing out: nothing of vehicle search stays in this tab
function forgetVehicles() { Object.assign(VX, { index: null, loading: null, q: null, plate: '', plates: [], plateRes: null, visRes: null, busy: '', err: '', buildErr: '', draw: false, plateBox: null, readNote: '' }); }

window.DMSVehicles = { page: pageVehicleSearchReal, after: afterVehicleSearchReal, forget: forgetVehicles, tabs: vsTabs,
  _test: { vsIndian, vsPlatesFrom, vsDist, vsPlateMatch, vsNorm } };
