/* docs.js: driver and office-visit documents, saved in Google Drive.
   Folders in Drive: Files / Drivers / <Category> / <Driver ID - Name> / <Document type> */
'use strict';

const DOC_TYPES = DOCS.concat(['Joining form / agreement', 'Vehicle video', 'Other document']);

// Loads the documents of a driver or a visit into el
async function mountDocs(el, target, opts = {}) {
  if (!el) return;
  el.innerHTML = '<div class="muted small">Loading documents…</div>';
  let list;
  try {
    if (target.kind === 'joining_document') {
      const x = await api('joiningExtras', { joining_id: target.joining_id });
      list = x.files;
      if (opts.raw && opts.raw.isConnected) opts.raw.innerHTML = x.original_data ? rawDetails(x.original_data) : '';
    } else list = (await api('driverExtras', { driver_id: target.driver_id })).files.filter((f) => f.kind !== 'ban_evidence');
  } catch (e) { el.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  drawDocs(el, target, list, opts);
}

function drawDocs(el, target, list, opts = {}) {
  if (!el || !el.isConnected) return;
  let urls = {};
  el.innerHTML = `<div class="docs-head"><span class="muted small">${list.length ? plural(list.length, 'document') + ' · stored in Google Drive' : 'No documents uploaded yet.'}</span>
    <button type="button" class="btn sm" data-docup>${ICON.plus} Upload documents</button></div><div class="docs-list"></div>`;
  const paint = () => { const box = el.querySelector('.docs-list'); if (box) box.innerHTML = evidenceGrid(list, urls); };
  paint();
  if (list.length) thumbUrls(list).then((u) => { urls = u; paint(); }).catch(() => { /* names are shown instead */ });
  const refresh = async () => { if (opts.onChange) await opts.onChange(); mountDocs(el, target, opts); };
  el.onclick = (e) => {
    if (e.target.closest('[data-docup]')) { e.preventDefault(); return uploadDocsForm(target, refresh); }
    const t = e.target.closest('[data-act="view-ev"]');
    if (t) { e.preventDefault(); e.stopPropagation(); openViewer(list, Number(t.dataset.i), urls, (f) => removeDocForm(f, refresh)); }
  };
}

function uploadDocsForm(target, done) {
  const files = []; // { file, type }
  // driver and vehicle photos belong to a driver, not to an office visit
  const types = target.kind === 'joining_document' ? DOC_TYPES.filter((t) => !Object.values(PHOTO_SLOT).includes(t)) : DOC_TYPES;
  const m = openModal({
    title: 'Upload documents', wide: true,
    body: `<form class="form" novalidate>
      <div class="f full"><label class="drop" id="ddrop"><input type="file" id="dinp" multiple hidden accept="image/*,application/pdf,video/*,audio/*,.doc,.docx,.xls,.xlsx,.txt">
        <b>Tap to choose photos, PDFs or videos</b><br><span class="small">or drop files here · up to 500 MB each · saved in Google Drive</span></label>
        <div class="files" id="dlist"></div></div>
      ${field('Note (optional)', '<input name="note" maxlength="300" placeholder="e.g. Front and back of licence">', { full: true })}
      <div class="full note">Each file is saved in the person's folder in Google Drive, sorted by document type. Only signed-in staff can open it.</div>
    </form>`,
    footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Upload</button>'
  });
  const list = m.el.querySelector('#dlist');
  const draw = () => {
    list.innerHTML = files.map((f, i) => `<div class="file-row"><div class="th">${f.url ? `<img src="${f.url}" alt="">` : esc(extOf(f.file.name))}</div>
      <div><b class="small" style="word-break:break-all">${esc(f.file.name)}</b><div class="small muted">${fileSize(f.file.size)}</div></div>
      <select data-i="${i}" aria-label="Document type"><option value="">Choose document type</option>${types.map((t) => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <button type="button" class="x" data-rm="${i}" aria-label="Remove">×</button></div>`).join('');
  };
  const add = (fl) => {
    for (const f of fl) {
      if (f.size > 500 * 1024 * 1024) { toast(`${f.name} is larger than 500 MB.`, 'err'); continue; }
      files.push({ file: f, type: /^video\//.test(f.type) ? 'Vehicle video' : '', url: /^image\/(png|jpe?g|webp|gif)/.test(f.type) ? URL.createObjectURL(f) : null });
    }
    draw();
  };
  m.el.querySelector('#dinp').addEventListener('change', (e) => { add(e.target.files); e.target.value = ''; });
  const drop = m.el.querySelector('#ddrop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); });
  list.addEventListener('change', (e) => { const s = e.target.closest('select'); if (s) files[+s.dataset.i].type = s.value; });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); draw(); } });
  bindForm(m, async (fd) => {
    if (!files.length) throw new Error('Choose at least one file.');
    if (files.some((f) => !f.type)) throw new Error('Choose the document type for every file.');
    const who = target.kind === 'joining_document' ? (S.joining.find((j) => j.id === target.joining_id) || {}).full_name : (S.byId.get(target.driver_id) || {}).full_name;
    // the uploads continue in the Uploads panel; this window closes so staff can keep working
    queueUploads(files.map((f) => ({ file: f.file, target, docType: f.type, note_text: fd.note || null, label: f.type + (who ? ' · ' + who : '') })), {
      onSettled: async (okN, failN) => {
        if (okN) toast(`${plural(okN, 'document')} saved in Google Drive${who ? ' for ' + who : ''}.`, 'ok', { files: true });
        if (failN) toast(`${plural(failN, 'file')} not uploaded. Open Uploads at the bottom of the screen and press Retry.`, 'err');
        if (okN) await done();
      }
    });
    toast(`Uploading ${plural(files.length, 'file')}. You can keep working; progress is shown at the bottom of the screen.`);
  });
}

function removeDocForm(f, done) {
  const m = openModal({
    title: 'Remove document',
    body: `<form class="form"><div class="full note">Remove <b>${esc(f.file_name)}</b> (${esc(f.doc_type)}) from this record? The file is not deleted: it moves to "Removed files" in Google Drive and the removal is recorded in the activity log.</div>
      ${field('Why is it being removed?', '<textarea name="reason" required placeholder="e.g. Wrong person\'s licence uploaded"></textarea>', { full: true, req: true })}</form>`,
    footer: '<button class="btn" data-close>Back</button><button class="btn danger" data-submit>Remove document</button>'
  });
  bindForm(m, async (fd) => {
    await api('removeFile', { file_id: f.id, reason: fd.reason });
    toast('Document removed.', 'ok');
    await done();
  });
}

// ---------------------------------------------------------------- driver and vehicle photos
// After a photo change: fresh driver list (main photos), then the page again
async function photosChanged() {
  await afterSave(['drivers']);
  if (S.page) render();
}

// Upload a driver photo (replaces the main one) or vehicle photos (one can become the main one)
function photoUploadForm(d, slot) {
  const isDriver = slot === 'driver';
  if (photoUploadBusy()) return toast(photoBusyText(), 'err'); // one photo upload at a time
  const files = [];
  const hasMain = !!(isDriver ? d.photo_file_id : d.vehicle_photo_file_id);
  const m = openModal({
    title: (isDriver ? (hasMain ? 'Replace driver photo' : 'Add driver photo') : 'Add vehicle photo') + ' – ' + d.full_name,
    body: `<form class="form" novalidate>
      <div class="f full"><label class="drop" id="pdrop"><input type="file" id="pinp" accept="image/*" ${isDriver ? '' : 'multiple'} hidden>
        <b>${isDriver ? 'Tap to take or choose the driver\'s photo' : 'Tap to take or choose vehicle photos'}</b><br><span class="small">JPG, JPEG, PNG, WEBP or HEIC · up to 50 MB · saved in Google Drive</span></label>
        <div class="files" id="plist"></div></div>
      ${isDriver ? '' : `<label class="switch full"><input type="checkbox" name="make_primary" ${hasMain ? '' : 'checked'}><span><b>Show this as the main vehicle photo</b><br><span class="small muted">The main photo is the one shown in the driver list. If you choose several photos, the first one becomes the main photo.</span></span></label>`}
      <div class="full note">${isDriver ? `Saved in the driver's <b>Driver Profile Photo</b> folder in Google Drive.${hasMain ? ' The earlier photo is kept in the upload history.' : ''}` : 'Saved in the driver\'s <b>Vehicle Photo</b> folder in Google Drive. Earlier vehicle photos stay.'}
        Every photo is stored <b>under 1 MB</b>. Photos of 1 MB or more are compressed on this device first, keeping faces, the vehicle and the number plate clear; smaller photos are uploaded without compression. Only the final photo and a small thumbnail are stored – never the uncompressed original. Only signed-in staff can see them.</div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isDriver && hasMain ? 'Replace photo' : 'Upload'}</button>`
  });
  const list = m.el.querySelector('#plist');
  const draw = () => {
    list.innerHTML = files.map((f, i) => `<div class="file-row"><div class="th">${f.url ? `<img src="${f.url}" alt="">` : esc(extOf(f.file.name))}</div>
      <div><b class="small" style="word-break:break-all">${esc(f.file.name)}</b><div class="small muted">${fileSize(f.file.size)}</div></div>
      <span></span><button type="button" class="x" data-rm="${i}" aria-label="Remove">×</button></div>`).join('');
  };
  const add = (fl) => {
    for (const f of fl) {
      if (!/^image\//.test(f.type || '') && !/\.(heic|heif)$/i.test(f.name)) { toast(`${f.name} is not a photo.`, 'err'); continue; }
      if (f.size > 50 * 1024 * 1024) { toast(`${f.name} is larger than 50 MB.`, 'err'); continue; }
      if (isDriver) files.length = 0;
      files.push({ file: f, url: /^image\/(png|jpe?g|webp|gif)/.test(f.type) ? URL.createObjectURL(f) : null });
    }
    draw();
  };
  m.el.querySelector('#pinp').addEventListener('change', (e) => { add(e.target.files); e.target.value = ''; });
  const drop = m.el.querySelector('#pdrop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); draw(); } });
  bindForm(m, async (fd) => {
    if (!files.length) throw new Error(isDriver ? 'Choose a photo.' : 'Choose at least one photo.');
    if (photoUploadBusy()) throw new Error(photoBusyText());
    const notes = [];
    const what = isDriver ? 'Driver photo' : 'Vehicle photo';
    // the first photo becomes the main vehicle photo when that box is ticked
    queueUploads(files.map((f, i) => ({
      file: f.file, target: { kind: 'driver_document', driver_id: d.id }, docType: PHOTO_SLOT[slot], label: what + ' · ' + d.full_name,
      extra: !isDriver && fd.make_primary && i === 0 ? { make_primary: true } : {}
    })), {
      onSuccess: (file, job) => { if (job.note) notes.push(job.note.split(' · ')[0]); },
      onSettled: async (okN, failN) => {
        const sizes = notes.splice(0).join('; ');
        if (okN) toast((isDriver ? `Driver photo saved in Google Drive (${d.full_name}).` : `${plural(okN, 'vehicle photo')} saved in Google Drive (${d.full_name}).`) + (sizes ? ' ' + sizes + '.' : ''), 'ok', { files: true });
        if (failN) toast(`${plural(failN, 'photo')} not uploaded. Open Uploads at the bottom of the screen and press Retry.`, 'err');
        if (okN) await photosChanged();
      }
    });
    toast(`Uploading ${files.length > 1 ? plural(files.length, 'photo') : 'the photo'}. You can keep working; progress is shown at the bottom of the screen.`);
  });
}

// Larger view of a driver's photos, with replace / add / make-main buttons
async function openDriverPhotos(driverId, slot, fileId) {
  const d = S.byId.get(driverId);
  if (!d) return;
  const wait = document.createElement('div');
  wait.className = 'viewer';
  wait.innerHTML = '<div class="viewer-body"><div style="color:#fff;text-align:center"><div class="spin"></div><div class="small">Opening photos…</div></div></div>';
  document.body.appendChild(wait);
  let res;
  try { res = await api('driverPhotos', { driver_id: driverId }); } catch (e) { wait.remove(); return toast(errMsg(e), 'err'); }
  wait.remove();
  const list = res.photos.filter((f) => f.doc_type === PHOTO_SLOT[slot]).sort((a, b) => (b.is_main - a.is_main));
  if (!list.length) return photoUploadForm(d, slot);
  const urls = {};
  list.forEach((f) => { if (photoThumbs.get(f.id)) urls[f.id] = photoThumbs.get(f.id); });
  const start = Math.max(0, list.findIndex((f) => f.id === fileId));
  openViewer(list, start, urls, (f) => removeDocForm(f, photosChanged), {
    extras: [
      { label: slot === 'driver' ? 'Replace photo' : 'Add vehicle photo', run: (f, close) => { close(); photoUploadForm(S.byId.get(driverId) || d, slot); } },
      {
        label: 'Make main photo', show: (f) => !f.is_main,
        run: async (f, close) => {
          try { await api('setMainPhoto', { file_id: f.id }); } catch (e) { return toast(errMsg(e), 'err'); }
          close();
          toast(slot === 'driver' ? 'Main driver photo changed.' : 'Main vehicle photo changed.', 'ok');
          await photosChanged();
        }
      }
    ]
  });
}
