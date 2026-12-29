/* undo.js: 1. the Undo button (after every save, and the list of recent changes)  2. moving many joined registrations at once */
'use strict';

// ---------------------------------------------------------------- undo and redo
const UNDO_BATCH = 10;
// Undo these changes (newest first). Answers { done, failed, again: the entries that turn it back }
async function runUndo(ids, onProgress) {
  const list = ids.slice().sort((a, b) => b - a), out = { done: [], failed: [], again: [] };
  for (let i = 0; i < list.length; i += UNDO_BATCH) {
    const part = list.slice(i, i + UNDO_BATCH);
    const r = await api('undo', { ids: part });
    out.done.push(...r.done); out.failed.push(...r.failed); out.again.push(...takeUndo('undo'));
    if (onProgress) onProgress(Math.min(list.length, i + UNDO_BATCH), list.length);
  }
  await afterSave(['drivers', 'joining', 'bans', 'unbans', 'staff', 'settings']);
  return out;
}
let undoBusy = false;
async function undoNow(ids, redo) {
  if (undoBusy || !ids.length) return false;
  undoBusy = true;
  try {
    const r = await runUndo(ids);
    if (r.done.length) toast((redo ? 'Done again.' : 'Undone.') + (r.failed.length ? ` ${plural(r.failed.length, 'change')} could not be undone: ${r.failed[0].error}` : ''), 'ok', { undo: r.again, redo: !redo });
    else toast(r.failed[0] ? r.failed[0].error : 'Nothing was undone.', 'err');
    render();
    return true;
  } catch (e) { toast(errMsg(e), 'err'); return false; } finally { undoBusy = false; }
}

// ---------------------------------------------------------------- recent changes
const undoTitle = (e) => (UNDO_TITLE[e.action] || 'Change');
const UNDO_TITLE = { saveDriver: 'Driver saved', patchDriver: 'Driver changed', deleteDriver: 'Driver deleted', assignCategory: 'Category added', removeCategory: 'Category removed',
  saveJoining: 'Registration saved', recordVisit: 'Visit recorded', deleteJoining: 'Registration deleted', convertJoining: 'Moved to Driver Database', moveJoined: 'Moved to Driver Database',
  createBan: 'Ban recorded', verifyBan: 'Ban checked', cancelBan: 'Ban cancelled', requestUnban: 'Unban', decideUnban: 'Unban decided', saveStaff: 'Staff changed', updateSetting: 'Setting changed',
  saveVehicleModel: 'Vehicle list changed', uploadFile: 'File added', uploadChunk: 'File added', uploadFinish: 'File added', setMainPhoto: 'Main photo changed', removeFile: 'File removed',
  saveIncident: 'Ride incident saved', addIncidentAction: 'Incident action saved', saveFeedback: 'Feedback call saved',
  saveComplaint: 'Complaint saved', addComplaintFollowup: 'Complaint follow-up saved', removeComplaint: 'Complaint removed or brought back',
  saveCase: 'Driver case saved', addCaseRemark: 'Case remark saved', linkCase: 'Record linked to a case', unlinkCase: 'Link removed', saveWarning: 'Warning saved', removeWarning: 'Warning withdrawn', removeCase: 'Driver case removed or brought back', reviewCaseNote: 'Old remark reviewed' };
function undoGroups(list) {
  const out = [], by = new Map();
  list.forEach((e) => {
    if (!e.grp) { out.push({ items: [e] }); return; }
    let g = by.get(e.grp);
    if (!g) { g = { items: [] }; by.set(e.grp, g); out.push(g); }
    g.items.push(e);
  });
  return out;
}
function undoRow(e, inGroup) {
  const state = e.undone ? `<span class="pill outline">Undone${e.undone_by_name ? ' by ' + esc(e.undone_by_name) : ''}</span>` : '';
  const btn = e.undone ? (e.redo_id ? `<button type="button" class="btn sm" data-undo="${e.redo_id}" data-redo="1">Redo</button>` : '') : `<button type="button" class="btn sm" data-undo="${e.id}">${ICON.undo} Undo</button>`;
  return `<li class="undo-row${e.undone ? ' off' : ''}"><div class="txt">${inGroup ? '' : `<small class="muted">${esc(undoTitle(e))} · ${esc(fmtDateTime(e.at))} · ${esc(e.by_name || '')}</small>`}<span>${esc(e.label)}</span></div>${state}${btn}</li>`;
}
function undoListHTML(list, q) {
  const groups = undoGroups(list.filter((e) => searchHit(q, e.label, e.by_name, undoTitle(e))));
  if (!groups.length) return `<div class="empty">${q ? 'No change matches this search.' : 'No changes to undo yet. Changes made from today on are listed here.'}</div>`;
  return `<ul class="undo-list">${groups.slice(0, 150).map((g) => {
    if (g.items.length === 1) return undoRow(g.items[0]);
    const e = g.items[0], open = g.items.filter((x) => !x.undone);
    return `<li class="undo-group"><div class="undo-row${open.length ? '' : ' off'}"><div class="txt"><small class="muted">${esc(undoTitle(e))} · ${esc(fmtDateTime(e.at))} · ${esc(e.by_name || '')}</small><span><b>${plural(g.items.length, 'registration')} moved together</b></span></div>${open.length ? `<button type="button" class="btn sm" data-undo="${open.map((x) => x.id).join(',')}">${ICON.undo} Undo all ${open.length}</button>` : '<span class="pill outline">Undone</span>'}</div>
      <details><summary>Show each one</summary><ul class="undo-list">${g.items.map((x) => undoRow(x, true)).join('')}</ul></details></li>`;
  }).join('')}</ul>`;
}
ACT['undo-list'] = async () => {
  const m = openModal({ title: 'Undo a change', wide: true, body: `<p class="small muted" style="margin:0 0 10px">${isAdmin() ? 'Changes made by all staff' : 'Changes you made'} in the last 30 days. Undo puts the old information back.</p>
    <input type="search" class="undo-q" placeholder="Search name, Driver ID or change" aria-label="Search changes"><div class="undo-box"><div class="muted small">Loading…</div></div>`, footer: '<button class="btn" data-close>Close</button>' });
  const box = m.el.querySelector('.undo-box'), q = m.el.querySelector('.undo-q');
  let list = [];
  const draw = () => { box.innerHTML = undoListHTML(list, q.value.trim()); };
  const load = async () => { list = await api('undoList'); draw(); };
  q.addEventListener('input', draw);
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-undo]'); if (!b || undoBusy) return;
    b.disabled = true; b.textContent = 'Wait…';
    await undoNow(b.dataset.undo.split(',').map(Number), !!b.dataset.redo);
    try { await load(); } catch (err) { toast(errMsg(err), 'err'); draw(); }
  });
  try { await load(); } catch (e) { box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; }
};

// ---------------------------------------------------------------- New Registration: choose joined people and move them
const picked = new Set(); // registration ids ticked in the Joined list
const joinedWaiting = () => S.joining.filter((j) => regStage(j) === 'joined');
function moveBar(rows) {
  const ids = rows.map((j) => j.id), n = ids.filter((id) => picked.has(id)).length;
  if (!rows.length) return '';
  return `<div class="move-bar"><label class="switch"><input type="checkbox" data-act="pick-all" ${n === ids.length ? 'checked' : ''}> <b>Select all (${num(ids.length)})</b></label>
    <span class="muted small">${n ? num(n) + ' selected' : 'Tick the people to move'}</span><span style="flex:1"></span>
    <button type="button" class="btn ok" data-act="move-picked" ${n ? '' : 'disabled'}>Move ${n ? num(n) + ' ' : ''}to Driver Database</button></div>`;
}
const pickBox = (j) => `<span class="pickw" data-act="pick" data-id="${j.id}"><input type="checkbox" ${picked.has(j.id) ? 'checked' : ''} aria-label="Select ${esc(j.full_name)}"></span>`;
const refocus = (sel) => { const el = $(sel); if (el) el.focus({ preventScroll: true }); };
const pickedRows = () => filterJoining(F('joining')).filter((j) => regStage(j) === 'joined');
ACT.pick = (el) => { if (picked.has(el.dataset.id)) picked.delete(el.dataset.id); else picked.add(el.dataset.id); S.redraw(); refocus(`.pickw[data-id="${el.dataset.id}"] input`); };
ACT['pick-all'] = () => { const rows = pickedRows(), all = rows.every((j) => picked.has(j.id)); rows.forEach((j) => (all ? picked.delete(j.id) : picked.add(j.id))); S.redraw(); refocus('[data-act="pick-all"]'); };
ACT['move-picked'] = () => moveReview(pickedRows().filter((j) => picked.has(j.id)));
ACT['move-all-joined'] = () => moveReview(joinedWaiting());

// What will happen to each one, worked out from the lists on screen; the server checks everything again
function movePlan(list) {
  const uid = new Map(), phone = new Map();
  S.drivers.forEach((d) => { if (d.driver_uid) uid.set(d.driver_uid.toLowerCase(), d); if ((d.mobile_digits || '').length === 10 && !phone.has(d.mobile_digits)) phone.set(d.mobile_digits, d); });
  return list.map((j) => {
    const same = j.driver_uid && uid.get(j.driver_uid.toLowerCase()), p = (j.mobile_digits || '').length === 10 ? phone.get(j.mobile_digits) : null;
    return { j, link: same || null, phone: !same && p ? p : null, needUid: !same && !j.driver_uid, needCat: !j.category };
  });
}
function moveReview(list) {
  if (!list.length) return toast('Nobody is waiting to be moved.', 'err');
  const plan = movePlan(list), ask = plan.filter((x) => x.phone || x.needUid || x.needCat), ready = plan.filter((x) => !ask.includes(x));
  const who = (j) => `<b>${esc(j.full_name)}</b><small class="muted">${esc(j.driver_uid ? 'Driver ID ' + j.driver_uid : 'No Driver ID')} · ${esc(j.mobile || 'no phone')}${j.category ? ' · ' + esc(CAT[j.category]) : ''}</small>`;
  const askRow = (x) => `<li data-id="${x.j.id}"><div class="who">${who(x.j)}</div>
    ${x.phone ? `<div class="q"><span class="small">Same phone as driver <a href="#/driver/${x.phone.id}" target="_blank" rel="noopener"><b>${esc(x.phone.full_name)}</b></a> (${esc(x.phone.driver_uid || 'no ID')})</span>
      <select data-k="same" aria-label="Same person?"><option value="">Choose…</option><option value="same">Same person, join with this driver</option><option value="different">Different person, add as new driver</option></select></div>` : ''}
    ${x.needUid ? `<div class="q" data-uid><span class="small">Driver ID is missing</span><input data-k="uid" inputmode="numeric" maxlength="30" placeholder="Type Driver ID" aria-label="Driver ID"></div>` : ''}
    ${x.needCat ? `<div class="q"><span class="small">Category is missing</span>${selectHTML('', catOptions(), '', { blank: 'Choose category', attrs: 'data-k="cat" aria-label="Category"' })}</div>` : ''}</li>`;
  const m = openModal({ title: 'Move to Driver Database', wide: true, body: `<div class="move-review">
    <p style="margin:0 0 10px">They leave New Registration and are kept in the Driver Database with all their details, visits and documents. You can undo this.</p>
    ${ask.length ? `<h3>${plural(ask.length, 'person', 'people')} need${ask.length === 1 ? 's' : ''} your answer</h3><p class="small muted" style="margin:0 0 8px">Anyone you leave unanswered stays in New Registration.</p><ul class="move-ask">${ask.map(askRow).join('')}</ul>` : ''}
    ${ready.length ? `<details ${ready.length <= 12 && !ask.length ? 'open' : ''}><summary><b>${plural(ready.length, 'person', 'people')} ready to move</b></summary><ul class="move-ready">${ready.map((x) => `<li><div class="who">${who(x.j)}</div>${x.link ? `<span class="small muted">Already a driver: joined with that record</span>` : ''}</li>`).join('')}</ul></details>` : ''}
    <div class="q" style="margin-top:12px"><label class="small" for="mv-date">Registration date of the new drivers</label><select id="mv-date"><option value="blank">Leave blank</option><option value="today">Today</option><option value="visit">Office visit date</option></select></div>
    <div class="move-prog hidden"><div class="bar"><span></span></div><div class="small muted"></div></div></div>`,
  footer: '<button class="btn" data-close>Cancel</button><button class="btn ok" data-go></button>' });
  const go = m.el.querySelector('[data-go]');
  // the answer given for one person: null = leave in New Registration
  const answer = (x) => {
    const li = m.el.querySelector(`li[data-id="${x.j.id}"]`), v = (k) => { const el = li && li.querySelector(`[data-k="${k}"]`); return el ? el.value.trim() : ''; };
    const it = { id: x.j.id };
    if (x.phone) { const s = v('same'); if (!s) return null; if (s === 'same') it.same = x.phone.id; else it.different = true; }
    if (x.needUid && !it.same) { if (!v('uid')) return null; it.driver_uid = v('uid'); }
    if (x.needCat) { if (!v('cat')) return null; it.category = v('cat'); }
    return it;
  };
  const items = () => plan.map(answer).filter(Boolean);
  const draw = () => {
    ask.forEach((x) => { const li = m.el.querySelector(`li[data-id="${x.j.id}"]`), u = li.querySelector('[data-uid]'), s = li.querySelector('[data-k="same"]'); if (u && s) u.classList.toggle('hidden', s.value === 'same'); });
    const n = items().length; go.disabled = !n; go.textContent = n ? `Move ${n} to Driver Database` : 'Move to Driver Database';
  };
  m.el.addEventListener('input', draw); m.el.addEventListener('change', draw); draw();
  go.onclick = async () => {
    const todo = items(), grp = crypto.randomUUID ? crypto.randomUUID() : 'g' + Date.now() + Math.random().toString(36).slice(2), mode = m.el.querySelector('#mv-date').value;
    const res = {}, undo = [], prog = m.el.querySelector('.move-prog');
    let stop = null;
    m.el.querySelectorAll('button,select,input').forEach((b) => { b.disabled = true; });
    prog.classList.remove('hidden');
    const show = (n) => { prog.querySelector('span').style.width = (n / todo.length) * 100 + '%'; prog.querySelector('.small').textContent = `Moving ${n} of ${todo.length}… keep this page open.`; };
    show(0); prog.scrollIntoView({ block: 'nearest' });
    for (let i = 0; i < todo.length; i += 10) {
      try {
        const r = await api('moveJoined', { items: todo.slice(i, i + 10), grp, reg_date: mode });
        Object.assign(res, r.results); undo.push(...takeUndo('moveJoined'));
      } catch (e) { stop = errMsg(e); break; }
      show(Math.min(todo.length, i + 10));
    }
    await afterSave(['drivers', 'joining']);
    picked.clear(); m.close(); render(); moveResult(plan, res, undo, stop);
  };
}
function moveResult(plan, res, undo, stop) {
  const ok = plan.filter((x) => (res[x.j.id] || {}).ok), left = plan.filter((x) => !(res[x.j.id] || {}).ok);
  const linked = ok.filter((x) => res[x.j.id].how === 'linked').length;
  const m = openModal({ title: ok.length ? 'Moved to Driver Database' : 'Nobody was moved', wide: true, body: `
    ${stop ? `<div class="banner red" style="margin-top:0">${esc(stop)} Check the Joined list, then move the rest again. Nobody is added twice.</div>` : ''}
    ${ok.length ? `<div class="banner green" style="margin-top:0"><b>${plural(ok.length, 'person', 'people')} moved.${linked ? ` ${linked} ${linked === 1 ? 'was' : 'were'} already in the Driver Database and joined with that record.` : ''}</b></div>
    <ul class="move-ready">${ok.map((x) => { const d = S.byId.get(res[x.j.id].driver_id); return `<li><div class="who"><b>${esc(x.j.full_name)}</b><small class="muted">${esc(d && d.driver_uid ? 'Driver ID ' + d.driver_uid : '')}</small></div>${d ? `<a class="btn sm" href="#/driver/${d.id}" data-close>Open driver</a>` : ''}</li>`; }).join('')}</ul>` : ''}
    ${left.length ? `<h3>${plural(left.length, 'person', 'people')} still in New Registration</h3><ul class="move-ready">${left.map((x) => `<li><div class="who"><b>${esc(x.j.full_name)}</b><small class="muted">${esc((res[x.j.id] || {}).error || (stop ? 'Not moved yet' : 'No answer given'))}</small></div></li>`).join('')}</ul>` : ''}`,
  footer: `${undo.length ? `<button class="btn" data-undo-all>${ICON.undo} Undo this move</button>` : ''}<span style="flex:1"></span><button class="btn primary" data-close>Done</button>` });
  const u = m.el.querySelector('[data-undo-all]');
  if (u) u.onclick = async () => { u.disabled = true; u.textContent = 'Undoing…'; if (await undoNow(undo.map((e) => e.id))) m.close(); else { u.disabled = false; u.innerHTML = ICON.undo + ' Undo this move'; } };
}
