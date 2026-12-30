/* forms.js: add / edit dialogs and ban workflow */
'use strict';

// ---------------------------------------------------------------- driver
function driverForm(d = {}, preset = {}) {
  const isNew = !d.id, newId = uid();
  const v = Object.assign({}, preset, d);
  const body = `<form class="form" novalidate>
    ${field('Driver name', `<input name="full_name" required value="${val(v.full_name)}" autocomplete="off">`, { req: true })}
    ${field('Driver ID / UID', `<input name="driver_uid" value="${val(v.driver_uid)}" inputmode="numeric" autocomplete="off">`, { hint: 'Jugnoo Driver ID. Must be unique.' })}
    ${field('Registered mobile number', `<input name="mobile" value="${val(v.mobile)}" inputmode="tel" autocomplete="off" placeholder="10-digit number">`)}
    ${field('Vehicle category', selectHTML('category', catOptions(), v.category, { req: true, blank: 'Choose category' }), { req: true })}
    ${field('Status', selectHTML('status', [['active', 'Active'], ['inactive', 'Inactive']], v.status, { blank: 'Not recorded' }))}
    ${field('Vehicle registration number', `<input name="vehicle_reg_no" value="${val(v.vehicle_reg_no)}" autocomplete="off">`)}
    <details class="full more" ${isNew ? '' : 'open'}><summary>More details <span class="small muted">WhatsApp, verification, vehicle, follow-up, remarks</span></summary><div class="form">
    ${field('Registration date', `<input type="date" name="registration_date" value="${val(v.registration_date)}">`)}
    <div class="fieldset">WhatsApp group</div>
    ${field('WhatsApp group', selectHTML('whatsapp_status', [['added', 'Added'], ['not_added', 'Not Added']], v.whatsapp_status, { blank: 'Not recorded' }))}
    ${field('Added to WhatsApp by', selectHTML('whatsapp_added_by', staffOptions(v.whatsapp_added_by), v.whatsapp_added_by ?? (isNew ? '' : ''), { blank: 'Me (automatic)' }), { hint: 'Leave as "Me" if you are adding them now.' })}
    ${field('WhatsApp note', `<input name="whatsapp_note" value="${val(v.whatsapp_note)}" placeholder="e.g. Invite sent">`, { full: true })}
    <div class="fieldset">Verification</div>
    ${field('Verification status', selectHTML('verification_status', [['verified', 'Verified'], ['pending', 'Pending'], ['rejected', 'Rejected']], v.verification_status, { blank: 'Not recorded' }))}
    ${field('Verified by', selectHTML('verified_by', staffOptions(v.verified_by), v.verified_by, { blank: 'Me (automatic)' }))}
    ${field('Verification date', `<input type="date" name="verification_date" value="${val(v.verification_date)}">`, { hint: 'Filled with today automatically when you change the status.' })}
    ${field('Physical / document check', `<input name="physical_verification" value="${val(v.physical_verification)}" placeholder="e.g. Verified, RC pending">`)}
    ${field('Digital check', `<input name="digital_verification" value="${val(v.digital_verification)}">`)}
    <div class="fieldset">Vehicle</div>
    ${field('Vehicle make', `<input name="vehicle_make" list="dl-make" value="${val(v.vehicle_make)}" autocomplete="off" maxlength="60" placeholder="e.g. Maruti Suzuki">`, { hint: 'Choose from the list or type one that is not listed.' })}
    ${field('Vehicle model', `<input name="vehicle_model" list="dl-model" value="${val(v.vehicle_model)}" autocomplete="off" maxlength="60" placeholder="e.g. Alto K10">`)}
    ${field('Vehicle colour', `<input name="vehicle_colour" value="${val(v.vehicle_colour)}" autocomplete="off" maxlength="40" placeholder="e.g. White">`)}
    ${field('Vehicle model year', `<input name="vehicle_year" value="${val(v.vehicle_year)}" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="e.g. 2021">`)}
    ${field('Vehicle ownership', `<input name="vehicle_ownership" value="${val(v.vehicle_ownership)}" placeholder="Owned / Not owned">`)}
    <datalist id="dl-make"></datalist><datalist id="dl-model"></datalist>
    <div class="fieldset">Follow-up</div>
    ${field('Call status', `<input name="call_status" value="${val(v.call_status)}" placeholder="Informed / Call not received">`)}
    ${field('Call dates', `<input name="call_dates" value="${val(v.call_dates)}">`)}
    ${field('Office visit', `<input name="office_visit" value="${val(v.office_visit)}" placeholder="Arrived / Not arrived">`)}
    ${field('Timeline days', `<input name="timeline_days" value="${val(v.timeline_days)}">`)}
    ${field('HQ suspension status', `<input name="hq_suspension_status" value="${val(v.hq_suspension_status)}">`)}
    ${field('Remarks', `<textarea name="remarks">${val(v.remarks)}</textarea>`, { full: true })}
    </div></details>
  </form>`;
  const m = openModal({
    title: isNew ? 'Add driver' : `Edit driver – ${d.full_name}`, wide: true, body,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Add driver' : 'Save changes'}</button>`
  });
  // make / model suggestions for the chosen service category (Admins keep the list in Staff & settings)
  const fm = m.el.querySelector('form');
  const fillModels = () => {
    const cat = fm.category.value, mk = norm(fm.vehicle_make.value);
    const pool = (S.vehicle_models || []).filter((x) => x.is_active && (!cat || x.category === cat));
    const makes = [...new Set(pool.map((x) => x.make))];
    const models = [...new Set(pool.filter((x) => !mk || norm(x.make) === mk).map((x) => x.model))];
    m.el.querySelector('#dl-make').innerHTML = makes.map((x) => `<option value="${esc(x)}">`).join('');
    m.el.querySelector('#dl-model').innerHTML = models.map((x) => `<option value="${esc(x)}">`).join('');
  };
  fm.category.addEventListener('change', fillModels);
  fm.vehicle_make.addEventListener('input', fillModels);
  fillModels();
  bindForm(m, async (fd) => {
    const row = {}, flags = {};
    const keys = ['full_name', 'driver_uid', 'mobile', 'category', 'registration_date', 'status', 'whatsapp_status', 'whatsapp_added_by',
      'whatsapp_note', 'verification_status', 'verified_by', 'verification_date', 'physical_verification', 'digital_verification',
      'vehicle_reg_no', 'vehicle_ownership', 'call_status', 'call_dates', 'office_visit', 'timeline_days', 'hq_suspension_status', 'remarks',
      'vehicle_make', 'vehicle_model', 'vehicle_colour', 'vehicle_year'];
    keys.forEach((k) => { const x = (fd[k] ?? '').trim(); row[k] = x === '' ? null : x; });
    if (row.vehicle_year && !/^\d{4}$/.test(row.vehicle_year)) throw new Error('Vehicle model year must be a 4-digit year, for example 2021.');
    // "Me (automatic)" keeps the earlier person unless the status changes – the database decides
    if (!row.whatsapp_added_by && !isNew) row.whatsapp_added_by = d.whatsapp_status === row.whatsapp_status ? d.whatsapp_added_by : null;
    if (!row.verified_by && !isNew) row.verified_by = d.verification_status === row.verification_status ? d.verified_by : null;
    if (!isNew && row.verification_status !== d.verification_status && row.verification_date === d.verification_date) row.verification_date = null;

    // a new driver who is already registered (same Driver ID or mobile): offer to add the category to that record instead
    const offerExisting = async (x, why) => {
      if (!isNew || !row.category || hasCat(x, row.category)) return false;
      if (!(await confirmBox(`<b>${esc(x.full_name)}</b> (${esc(x.driver_uid || 'no ID')} · ${esc(catNames(x))}) already has this ${why}.<br><br>Add them to <b>${esc(CAT[row.category])}</b> instead? No second record is made: the same Driver ID, photos, documents and history are kept.`, { ok: 'Add existing driver', title: 'Driver already registered' }))) return false;
      await api('assignCategory', { driver_id: x.id, category: row.category, note: 'Added from the new-driver form (already registered)' });
      await afterSave(['drivers']);
      toast(`${x.full_name} added to ${CAT[row.category]}.`, 'ok');
      location.hash = '#/driver/' + x.id;
      return true;
    };
    if (row.driver_uid) {
      const clash = S.drivers.find((x) => x.id !== d.id && x.driver_uid && x.driver_uid.toLowerCase() === row.driver_uid.toLowerCase());
      if (clash && (await offerExisting(clash, 'Driver ID'))) return;
      if (clash) throw new Error(`Driver ID ${row.driver_uid} already belongs to ${clash.full_name} (${catNames(clash)}).` + (isNew && hasCat(clash, row.category) ? ` They are already in ${CAT[row.category]}.` : ''));
    }
    const mk = mobileKey(row.mobile);
    if (row.mobile && mk.length !== 10) {
      if (!(await confirmBox(`The mobile number "${esc(row.mobile)}" is not a normal 10-digit number. Save it anyway?`, { ok: 'Save anyway' }))) return false;
    }
    if (mk.length === 10) {
      const same = S.drivers.filter((x) => x.id !== d.id && x.mobile_digits === mk);
      if (same.length === 1 && (await offerExisting(same[0], 'mobile number'))) return;
      if (same.length && !(await confirmBox(`This mobile number is already used by ${same.map((x) => `<b>${esc(x.full_name)}</b> (${esc(x.driver_uid || 'no ID')})`).join(', ')}. Save anyway?`, { ok: 'Save anyway' }))) return false;
      if (same.length) flags.same_phone_ok = true; // the server checks again and keeps a note of it
    }
    let res;
    try { res = isNew ? await api('saveDriver', Object.assign({ id: null, new_id: newId, row }, flags)) : await saveEdit('saveDriver', Object.assign({ id: d.id, row }, flags), d); } catch (e) {
      if (e.code === 'dup_registration') { // joined at the office, not moved yet
        const c = await chooseBox('Already in New Registration', esc(e.message), [['open', 'Open that registration', 'primary'], ['add', 'Different person, add anyway']]);
        const j = S.joining.find((x) => x.id === e.info.id);
        if (c === 'open' && j) { setTimeout(() => transferForm(j), 0); return true; }
        if (c !== 'add') return false;
        res = await api('saveDriver', Object.assign({ new_id: newId, row, registration_ok: true }, flags));
      } else throw e;
    }
    if (!res) return false;
    if (res.unchanged) { toast('No changes to save.'); render(); return true; }
    await afterSave(['drivers']);
    toast(isNew ? 'Driver added.' : 'Changes saved.', 'ok');
    if (isNew) location.hash = '#/driver/' + res.id; else render();
  });
}

const quickBusy = new Set(); // one quick change per driver at a time (no double sends)
async function quickDriverUpdate(d, patch, msg) {
  if (!d || quickBusy.has(d.id)) return;
  quickBusy.add(d.id);
  try { if (!(await saveEdit('patchDriver', { id: d.id, patch }, d, 'patch'))) return render(); } catch (e) { return toast(errMsg(e), 'err'); } finally { quickBusy.delete(d.id); }
  await afterSave(['drivers']);
  toast(msg, 'ok');
  render();
}

async function deleteDriver(d) {
  if (d.ban_count) return toast('This driver has ban records, so the driver cannot be deleted. Set them Inactive instead.', 'err');
  if (!(await confirmBox(`Delete <b>${esc(d.full_name)}</b>? The driver will disappear from all lists. The full record is kept in the activity log, and an Admin can undo this for 30 days. Their documents are kept in Google Drive under "Removed files". Usually it is better to set the driver <b>Inactive</b>.`, { ok: 'Delete driver', danger: true }))) return;
  try { await api('deleteDriver', { id: d.id }); } catch (e) { return toast(errMsg(e), 'err'); }
  await afterSave(['drivers', 'joining']);
  toast('Driver deleted.', 'ok');
  location.hash = '#/drivers';
}

// ---------------------------------------------------------------- new registration: one form to add, view and edit
// joiningForm({}, preset) adds a visitor; joiningDetail(j) / joiningForm(j) open the complete record for viewing and editing.
function visitDupOf(mobile, uid, selfId) {
  const mk = mobileKey(mobile), u = (uid || '').trim().toLowerCase();
  const pool = S.joining.filter((x) => x.id !== selfId).sort((a, b) => b.serial_no - a.serial_no);
  return (mk.length === 10 && pool.find((x) => x.mobile_digits === mk)) || (u && pool.find((x) => x.driver_uid && x.driver_uid.toLowerCase() === u)) || null;
}
function joiningDetail(j) { joiningForm(j); }
function joiningForm(j = {}, preset = {}) {
  const isNew = !j.id, newId = uid(), visitId = uid();
  const v = Object.assign({ visit_date: todayIST(), visit_count: 1, called: 'no' }, preset, j);
  const linked = j.converted_driver_id ? S.byId.get(j.converted_driver_id) : null;
  const match = !isNew && !linked && j.matching_driver_id ? S.byId.get(j.matching_driver_id) : null;
  const legacy = [
    ['Vehicle registration no.', v.vehicle_reg_no], ['Driving licence', v.dl_status], ['Documents submitted', (v.documents_submitted || []).join(', ')],
    ['Follow-up date', fmtDate(v.follow_up_date)],
    ['Old sheet visit date', !v.visit_date ? v.visit_date_text : '']
  ].filter(([, x]) => x);
  const info = isNew ? '' : `<div class="visit-info small muted">Registration no. <b class="mono">${j.serial_no}</b> · <b>${plural(visitCount(j), 'visit')}</b> · last ${esc(fmtDate(j.visit_date) || j.visit_date_text || 'date not recorded')} · recorded ${esc(fmtDateTime(j.created_at))}${j.created_by_name ? ' by ' + esc(j.created_by_name) : j.source === 'import' ? ` (from ${esc(j.source_sheet || 'old sheet')})` : ''}</div>`;
  const body = `${info}
    ${linked ? `<div class="banner green"><span>Moved to the Driver Database: <a href="#/driver/${linked.id}" data-close><b>${esc(linked.full_name)}</b> · Driver ID ${esc(linked.driver_uid || 'not recorded')}</a>${j.converted_at ? `<br><span class="small">${esc(fmtDateTime(j.converted_at))}${j.converted_by_name ? ' by ' + esc(j.converted_by_name) : ''} · registration no. ${j.serial_no}</span>` : ''}</span></div>` : ''}
    ${match ? `<div class="banner amber">This phone number matches registered driver <a href="#/driver/${match.id}" data-close><b>${esc(match.full_name)}</b></a>. It may be the same person.</div>` : ''}
    <div id="visit-dup"></div>
    <form class="form" novalidate>
    ${field('Name', `<input name="full_name" required value="${val(v.full_name)}" autocomplete="off">`, { req: true })}
    ${field('Driver ID', `<input name="driver_uid" value="${val(v.driver_uid)}" inputmode="numeric" autocomplete="off">`)}
    ${field('Phone number', `<input name="mobile" value="${val(v.mobile)}" inputmode="tel" autocomplete="off">`)}
    ${field('Category', selectHTML('category', catOptions(), v.category, { blank: 'Not decided yet' }))}
    ${field(isNew ? 'Office visit date' : 'Office visit date (latest)', `<input type="date" name="visit_date" value="${val(v.visit_date)}">`)}
    ${field('Number of visits', `<input type="number" name="visit_count" min="1" max="999" step="1" required value="${visitCount(v)}">`, { req: true })}
    ${field('Priority', selectHTML('priority', Object.entries(PRIORITY).map(([k, x]) => [k, x[0]]), v.priority, { blank: 'Not set' }))}
    ${field('Called him', selectHTML('called', YES_NO, v.called, { blank: 'Not recorded' }))}
    ${field('His response', `<input name="response" list="visit-responses" maxlength="300" value="${val(v.response)}" autocomplete="off" placeholder="Choose or type">
      <datalist id="visit-responses">${VISIT_RESPONSES.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`, { hint: 'Pick a common answer or type your own.' })}
    ${field('Registration status', linked || j.converted_driver_id ? selectHTML('joining_status', [['registered', REG.transferred[0]]], 'registered', { attrs: 'disabled' })
      : selectHTML('joining_status', ['new_enquiry', 'verification_pending', 'documents_pending', 'registered', 'rejected'].concat(['approved', 'on_hold'].filter((k) => k === v.joining_status)).map((k) => [k, JOIN[k][0]]), v.joining_status || 'new_enquiry', { req: true }), { req: true, hint: linked ? 'Linked to a driver profile.' : 'Joined puts the person in the Joined list, ready to move to the Driver Database.' })}
    ${field('Assigned admin', selectHTML('handled_by', staffOptions(v.handled_by), v.handled_by, { blank: isNew ? 'Me (automatic)' : 'Not assigned' }))}
    ${field('Remark', `<textarea name="remarks" rows="3">${val(v.remarks)}</textarea>`, { full: true })}
    <details class="full visit-more" ${!isNew && j.document_count ? 'data-docs' : ''}><summary>More details</summary>
      <div class="form" style="margin-top:10px">${field('Address', `<input name="address" value="${val(v.address)}">`, { full: true })}</div>
      ${legacy.length ? `<dl class="kv" style="margin-top:10px">${legacy.map(([k, x]) => `<div><dt>${esc(k)}</dt><dd class="v" style="margin:0">${esc(x)}</dd></div>`).join('')}</dl>` : ''}
      ${!isNew ? `<div class="sec-title"><h3>Documents${j.document_count ? ' (' + j.document_count + ')' : ''}</h3></div><div id="jdocs"></div>` : ''}<div id="jraw"></div>
    </details>
  </form>`;
  const canConvert = !isNew && !j.converted_driver_id && j.joining_status !== 'rejected';
  const m = openModal({
    title: isNew ? 'New Registration' : j.full_name, wide: true, body,
    footer: isNew ? `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save registration</button>`
      : `${isAdmin() ? '<button class="btn danger" data-del>Delete</button>' : ''}<span style="flex:1"></span>
        <button class="btn" type="button" data-visit>${ICON.plus} Record another visit</button>${canConvert ? '<button class="btn ok" type="button" data-conv>Move to Driver Database</button>' : ''}
        <button class="btn" data-close>Close</button><button class="btn primary" data-submit>Save changes</button>`
  });
  const form = m.el.querySelector('form'), btn = m.el.querySelector('[data-submit]');
  let dup = null;
  if (!isNew) {
    const more = m.el.querySelector('.visit-more');
    more.addEventListener('toggle', () => {
      if (!more.open || more.dataset.loaded) return;
      more.dataset.loaded = '1';
      const docs = m.el.querySelector('#jdocs'), raw = m.el.querySelector('#jraw');
      mountDocs(docs, { kind: 'joining_document', joining_id: j.id }, { compact: true, raw });
    });
  } else {
    // the same person again: show it before saving, and saving records the visit on their record
    const box = m.el.querySelector('#visit-dup');
    const check = () => {
      dup = visitDupOf(form.mobile.value, form.driver_uid.value, null);
      box.innerHTML = dup ? `<div class="banner amber" style="margin-top:0"><span><b>${esc(dup.full_name)}</b> is already in the register (${plural(visitCount(dup), 'visit')}, last ${esc(fmtDate(dup.visit_date) || 'date not recorded')}${visitJoined(dup) ? ', joined' : ''}). Saving records a new visit on that record – no duplicate.</span><button type="button" class="btn sm" data-open-dup>Open their record</button></div>` : '';
      btn.textContent = dup ? 'Record visit' : 'Save registration';
      form.visit_count.disabled = !!dup;
    };
    form.mobile.addEventListener('input', check); form.driver_uid.addEventListener('input', check);
    box.addEventListener('click', (e) => { if (e.target.closest('[data-open-dup]') && dup) { const d = dup; m.close(); joiningForm(d); } });
  }
  bindForm(m, async (fd) => {
    const row = {};
    ['full_name', 'driver_uid', 'mobile', 'category', 'visit_date', 'priority', 'called', 'response', 'remarks', 'address'].forEach((k) => { const x = (fd[k] ?? '').trim(); row[k] = x === '' ? null : x; });
    ['joining_status', 'handled_by'].forEach((k) => { if (k in fd) row[k] = fd[k] || null; });
    if ('visit_count' in fd) row.visit_count = Number(fd.visit_count);
    if (isNew && !dup) {
      const mk = mobileKey(row.mobile);
      const reg = mk.length === 10 && S.drivers.find((x) => x.mobile_digits === mk);
      if (reg && !(await confirmBox(`This phone number belongs to registered driver <b>${esc(reg.full_name)}</b> (${esc(reg.driver_uid || 'no ID')}, ${esc(catNames(reg))}). Save the visit anyway?`, { ok: 'Save anyway' }))) return false;
    }
    if (isNew && dup) delete row.visit_count;
    if (!isNew && row.visit_count === visitCount(j)) delete row.visit_count; // not changed: a visit recorded meanwhile stays counted
    const r = isNew ? await api('saveJoining', { id: null, new_id: newId, row }) : await saveEdit('saveJoining', { id: j.id, row }, j);
    if (!r) return false;
    if (r.unchanged) { toast('No changes to save.'); render(); return true; }
    await afterSave(['joining']);
    toast(r && r.merged ? `Repeat visit recorded for ${dup ? dup.full_name : row.full_name} – now ${plural(r.visit_count, 'visit')}.` : isNew ? 'Registration saved.' : 'Changes saved.', 'ok');
    render();
  });
  if (isNew) return;
  m.el.querySelector('[data-visit]').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const r = await api('recordVisit', { id: j.id, new_id: visitId });
      await afterSave(['joining']);
      toast(`Visit recorded – ${j.full_name} has now visited ${r.visit_count} times.`, 'ok');
      m.close(); render();
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  };
  const c = m.el.querySelector('[data-conv]'); if (c) c.onclick = () => { m.close(); transferForm(j); };
  const del = m.el.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!(await confirmBox(`Delete the registration of <b>${esc(j.full_name)}</b>? An Admin can undo this for 30 days.`, { danger: true, ok: 'Delete' }))) return;
    try { await api('deleteJoining', { id: j.id }); } catch (e) { return toast(errMsg(e), 'err'); }
    m.close(); await afterSave(['joining']); toast('Registration deleted.', 'ok'); render();
  };
}

// Move to Driver Database: review the details, complete what is missing, then the server checks for duplicates
// (Driver ID and phone number) and makes one driver record, even when two people press the button together.
function transferForm(j) {
  const match = j.matching_driver_id ? S.byId.get(j.matching_driver_id) : null;
  const m = openModal({ title: 'Move to Driver Database', wide: true, body: `<form class="form" novalidate>
    <div class="full note">Check the details of registration no. <b>${j.serial_no}</b> and fill in what is missing. The registration itself is kept. Its documents move to the driver's folder in Google Drive.</div>
    ${match ? `<div class="full banner amber" style="margin:0">The phone number matches registered driver&nbsp;<b>${esc(match.full_name)}</b> (${esc(match.driver_uid || 'no ID')}, ${esc(catNames(match))}). You will be asked whether it is the same person.</div>` : ''}
    ${field('Name', `<input name="full_name" required value="${val(j.full_name)}" autocomplete="off">`, { req: true })}
    ${field('Jugnoo Driver ID', `<input name="driver_uid" required value="${val(j.driver_uid || (match && match.driver_uid))}" inputmode="numeric" autocomplete="off">`, { req: true, hint: !j.driver_uid && match && match.driver_uid ? 'Taken from the matching driver. Change it if this is a different person.' : '' })}
    ${field('Phone number', `<input name="mobile" required value="${val(j.mobile)}" inputmode="tel" autocomplete="off">`, { req: true })}
    ${field('Vehicle category', selectHTML('category', catOptions(), j.category, { req: true, blank: 'Choose category' }), { req: true })}
    ${field('Registration date', `<input type="date" name="registration_date" required value="${todayIST()}">`, { req: true })}
    ${field('Status', selectHTML('status', [['active', 'Active'], ['inactive', 'Inactive']], 'active', { req: true }), { req: true })}
    <div class="fieldset">Vehicle</div>
    ${field('Vehicle registration number', `<input name="vehicle_reg_no" value="${val(j.vehicle_reg_no)}" autocomplete="off">`)}
    ${field('Vehicle make', '<input name="vehicle_make" maxlength="60" autocomplete="off" placeholder="e.g. Maruti Suzuki">')}
    ${field('Vehicle model', '<input name="vehicle_model" maxlength="60" autocomplete="off" placeholder="e.g. Alto K10">')}
    ${field('Vehicle colour', '<input name="vehicle_colour" maxlength="40" autocomplete="off">')}
    ${field('Vehicle model year', '<input name="vehicle_year" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="e.g. 2021">')}
    ${field('WhatsApp group', selectHTML('whatsapp_status', [['added', 'Added'], ['not_added', 'Not Added']], '', { blank: 'Not recorded' }))}
    <div class="fieldset">From the registration</div>
    ${field('Remarks', `<textarea name="remarks">${val(j.remarks)}</textarea>`, { full: true })}
    <dl class="kv full">${[['Office visit date', fmtDate(j.visit_date) || j.visit_date_text], ['Visits', visitCount(j)], ['Assigned admin', j.handled_by_name], ['Address', j.address], ['Driving licence', j.dl_status], ['Documents submitted', (j.documents_submitted || []).join(', ')]].filter(([, x]) => x).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd class="v" style="margin:0">${esc(x)}</dd></div>`).join('')}</dl>
  </form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn ok" data-submit>Move to Driver Database</button>' });
  bindForm(m, async (fd) => {
    const t = (k) => { const x = (fd[k] ?? '').trim(); return x === '' ? null : x; };
    const args = { joining_id: j.id, driver_uid: t('driver_uid'), category: fd.category, registration_date: t('registration_date'), status: fd.status,
      row: Object.fromEntries(['full_name', 'mobile', 'vehicle_reg_no', 'vehicle_make', 'vehicle_model', 'vehicle_colour', 'vehicle_year', 'whatsapp_status', 'remarks'].map((k) => [k, t(k)])) };
    let d, linkedTo = null;
    for (;;) {
      try { d = await api('convertJoining', args); break; } catch (e) {
        if (e.code !== 'dup_driver') throw e;
        const x = e.info, card = `<div class="chosen" style="margin-top:12px"><div style="flex:1"><b>${esc(x.full_name)}</b><br><span class="small muted">Driver ID ${esc(x.driver_uid || 'not recorded')} · ${esc(x.mobile || 'no phone')} · ${esc(CAT[x.category] || '')}${x.status ? ' · ' + esc(x.status) : ''}</span></div><a class="btn sm" href="#/driver/${x.id}" target="_blank" rel="noopener">Open</a></div>`;
        const c = x.by === 'uid'
          ? await chooseBox('Driver ID already registered', `This Driver ID already belongs to:${card}<p style="margin:12px 0 0">No second record can be made. If this is the same person, link the registration to that record${hasCat(S.byId.get(x.id), fd.category) ? '' : ` (<b>${esc(CAT[fd.category])}</b> is added as a service category)`}.</p>`, [['link', 'Same person, link to this driver', 'primary']])
          : await chooseBox('Phone number already registered', `This phone number already belongs to:${card}<p style="margin:12px 0 0">Is <b>${esc(args.row.full_name)}</b> the same person?</p>`, [['new', 'Different person, add as new'], ['link', 'Same person, link to this driver', 'primary']]);
        if (!c) return false;
        if (c === 'link') { args.link_driver_id = x.id; linkedTo = x; } else args.same_phone_ok = true;
      }
    }
    await afterSave(['drivers', 'joining']);
    render();
    openModal({ title: d.already ? 'Already moved' : linkedTo ? 'Registration linked' : 'Moved to the Driver Database', body: `<div class="banner green" style="margin-top:0"><b>${d.already ? 'This registration was already moved' + (d.transferred_by ? ' by ' + esc(d.transferred_by) : '') + '. No second driver was made.' : linkedTo ? 'The registration is linked to the existing driver. No second driver was made.' : 'One new driver record was made.'}</b></div>
      <dl class="kv"><div><dt>Driver</dt><dd class="v" style="margin:0">${esc(d.full_name || '')}</dd></div><div><dt>Driver ID</dt><dd class="v mono" style="margin:0">${esc(d.driver_uid || 'not recorded')}</dd></div><div><dt>Registration no.</dt><dd class="v mono" style="margin:0">${j.serial_no}</dd></div><div><dt>Status</dt><dd class="v" style="margin:0">${REG.transferred[0]}</dd></div></dl>`,
      footer: `<button class="btn" data-close>Done</button><a class="btn primary" href="#/driver/${d.id}" data-close>Open driver profile</a>` });
  });
}

function rawDetails(od) {
  const rows = od && od.rows ? od.rows : [];
  if (!rows.length) return '';
  return `<details class="raw" style="margin-top:16px"><summary>Original spreadsheet data (${rows.map((r) => esc(r.sheet) + ' row ' + r.row).join(', ')})</summary>
    ${rows.map((r) => `<table><tr><td colspan="2"><b>${esc(r.sheet)} · row ${r.row}${r.list ? ' · ' + esc(r.list) : ''}</b></td></tr>${Object.entries(r.values || {}).map(([k, v]) => `<tr><td class="muted">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}</details>`;
}

// ---------------------------------------------------------------- bans
function banForm(driver, onSaved) { // onSaved(ban): e.g. link it to a driver case
  let chosen = driver || null;
  const newId = uid(), files = []; // {file, type, url}
  const body = `<form class="form" novalidate>
    <div class="f full"><span class="lab">Driver <span class="req" style="color:var(--red)">*</span></span><div id="ban-driver"></div></div>
    ${field('Ban date', `<input type="date" name="ban_date" required value="${todayIST()}">`, { req: true })}
    ${field('Ban duration', selectHTML('duration', BAN_DURATIONS, '7', { req: true }), { req: true })}
    <div class="f hidden" id="custom-days">${'<label>Number of days <span class="req">*</span></label><input type="number" name="custom_days" min="1" max="3650" inputmode="numeric">'}</div>
    <div class="f"><span class="lab">Ban expiry date</span><div id="expiry" class="v" style="height:40px;display:flex;align-items:center;font-weight:600"></div></div>
    ${field('Ban reason', selectHTML('reason_category', BAN_REASONS.map((x) => [x, x]), '', { req: true, blank: 'Choose a reason' }), { req: true })}
    ${field('Short reason', `<input name="reason" required maxlength="200" placeholder="e.g. Rude to customer on 20 Dec ride">`, { req: true, full: true })}
    ${field('Detailed explanation', `<textarea name="details" placeholder="What happened, who complained, ride details…"></textarea>`, { full: true })}
    <div class="f full"><span class="lab">Supporting evidence</span>
      <label class="drop" id="drop"><input type="file" id="ev-input" multiple accept="image/*,application/pdf,video/*,audio/*,.doc,.docx,.xls,.xlsx,.txt" hidden>
        <b>Tap to add screenshots, videos or documents</b><br><span class="small">or drop files here · images, PDF, audio, video · up to 500 MB each · saved in Google Drive</span></label>
      <div class="files" id="ev-list"></div></div>
    <div class="f full"><label class="switch"><input type="checkbox" name="no_evidence" id="no-ev"> <span><b>Evidence is not available</b><br><span class="small muted">The ban is recorded with a clear "No evidence" mark.</span></span></label></div>
    <div class="f full hidden" id="no-ev-note"><label>Why is there no evidence?</label><input name="no_evidence_note" placeholder="e.g. Customer complained by phone"></div>
    <div class="full note">The ban is saved as <b>Pending Verification</b>. A Manager or Admin${S.settings?.require_independent_ban_verifier ? ' other than you' : ''} must verify it. Once saved, the ban details cannot be edited or deleted.</div>
  </form>`;
  const m = openModal({ title: 'Record a driver ban', wide: true, body, footer: `<button class="btn" data-close>Cancel</button><button class="btn danger" data-submit>Record ban</button>` });
  const form = m.el.querySelector('form');
  const box = m.el.querySelector('#ban-driver');
  const showChosen = () => {
    if (!chosen) { mountPicker(box, (d) => { chosen = d; showChosen(); }); return; }
    box.innerHTML = `<div class="chosen"><div style="flex:1">${driverLine(chosen)} ${driverBanBadge(chosen)}</div>${driver ? '' : '<button type="button" class="btn sm" id="chg">Change</button>'}</div>`;
    const c = box.querySelector('#chg'); if (c) c.onclick = () => { chosen = null; showChosen(); };
  };
  showChosen();
  const upd = () => {
    const dur = form.duration.value;
    m.el.querySelector('#custom-days').classList.toggle('hidden', dur !== 'custom');
    const days = dur === 'custom' ? parseInt(form.custom_days.value, 10) : dur === 'perm' ? null : parseInt(dur, 10);
    const start = form.ban_date.value;
    m.el.querySelector('#expiry').innerHTML = dur === 'perm' ? 'Permanent – no expiry' : (start && days ? `${fmtDate(addDays(start, days))} <span class="muted small" style="margin-left:6px">(driver can work again from this date)</span>` : '—');
  };
  form.addEventListener('input', upd); upd();
  form.no_evidence.addEventListener('change', () => m.el.querySelector('#no-ev-note').classList.toggle('hidden', !form.no_evidence.checked));

  const list = m.el.querySelector('#ev-list');
  const drawFiles = () => {
    list.innerHTML = files.map((f, i) => `<div class="file-row"><div class="th">${f.url ? `<img src="${f.url}" alt="">` : esc(extOf(f.file.name))}</div>
      <div><b class="small" style="word-break:break-all">${esc(f.file.name)}</b><div class="small muted">${fileSize(f.file.size)}</div></div>
      <select data-i="${i}" aria-label="Evidence type">${EVIDENCE_TYPES.map((t) => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <button type="button" class="x" data-rm="${i}" aria-label="Remove">×</button></div>`).join('');
  };
  const addFiles = (fl) => {
    for (const f of fl) {
      if (f.size > 500 * 1024 * 1024) { toast(`${f.name} is larger than 500 MB.`, 'err'); continue; }
      files.push({ file: f, type: /image/.test(f.type) ? 'Customer complaint screenshot' : 'Other document', url: /^image\/(png|jpe?g|webp|gif)/.test(f.type) ? URL.createObjectURL(f) : null });
    }
    if (files.length) { form.no_evidence.checked = false; m.el.querySelector('#no-ev-note').classList.add('hidden'); }
    drawFiles();
  };
  m.el.querySelector('#ev-input').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const drop = m.el.querySelector('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
  list.addEventListener('change', (e) => { const s = e.target.closest('select'); if (s) files[+s.dataset.i].type = s.value; });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); drawFiles(); } });

  bindForm(m, async (fd) => {
    if (!chosen) throw new Error('Choose the driver to ban.');
    const dur = fd.duration;
    let days = null, label = 'Permanent';
    if (dur === 'custom') {
      days = parseInt(fd.custom_days, 10);
      if (!days || days < 1) throw new Error('Enter the number of days for the ban.');
      label = plural(days, 'day');
    } else if (dur !== 'perm') { days = parseInt(dur, 10); label = BAN_DURATIONS.find(([k]) => k === dur)[1].replace(/\s*\(.*\)/, ''); }
    if (!files.length && !fd.no_evidence) throw new Error('Add evidence, or tick "Evidence is not available".');
    if (chosen.ban_state === 'active' || chosen.ban_state === 'pending_verification') {
      if (!(await confirmBox(`${esc(chosen.full_name)} already has ${chosen.ban_state === 'active' ? 'an active ban' : 'a ban waiting for verification'}. Record another ban?`, { ok: 'Record another ban', danger: true }))) return false;
    }
    const ban = await api('createBan', {
      new_id: newId, // pressed again after a lost answer: still one ban
      driver_id: chosen.id, ban_date: fd.ban_date, duration_days: days, duration_label: label,
      reason_category: fd.reason_category, reason: fd.reason.trim(), details: (fd.details || '').trim() || null,
      no_evidence_note: fd.no_evidence ? ((fd.no_evidence_note || '').trim() || 'Evidence not available') : null
    });
    if (onSaved) await onSaved(ban);
    await reloadBans();
    if (files.length) {
      uploadEvidence(ban, files, null);
      toast(`Ban #${ban.ban_no} recorded. It now needs verification. The evidence is uploading at the bottom of the screen.`, 'ok');
    } else toast(`Ban #${ban.ban_no} recorded. It now needs verification.`, 'ok');
    render();
  });
}

// Saves the files into the ban's folder in Google Drive, through the Uploads panel (staff can keep working)
function uploadEvidence(ban, files, note) {
  const who = `${ban.driver_name || (S.byId.get(ban.driver_id) || {}).full_name || 'Driver'} · Ban #${ban.ban_no}`;
  return queueUploads(files.map((f) => ({ file: f.file, target: { kind: 'ban_evidence', ban_id: ban.id }, docType: f.type, note_text: note || null, label: 'Evidence · ' + who })), {
    onSettled: async (okN, failN) => {
      if (okN) toast(`${plural(okN, 'evidence file')} saved for Ban #${ban.ban_no}.`, 'ok', { files: true });
      if (failN) toast(`${plural(failN, 'evidence file')} for Ban #${ban.ban_no} not uploaded. Open Uploads at the bottom of the screen and press Retry.`, 'err');
      if (okN) { await reloadBans(); if (S.page === 'bans' || S.page === 'driver') render(); }
    }
  });
}

// A ban's evidence and previews, kept while the number of files stays the same
const banEvCache = new Map();
async function loadBanEvidence(b) {
  const c = banEvCache.get(b.id);
  if (c && c.n === b.evidence_count) return c.files;
  const r = await api('banEvidence', { ban_id: b.id });
  r.files.forEach((f) => { if (r.thumbs[f.id] || !thumbCache.has(f.id)) thumbCache.set(f.id, r.thumbs[f.id] || null); });
  banEvCache.set(b.id, { n: b.evidence_count, files: r.files });
  return r.files;
}
const evUrls = (list) => Object.fromEntries(list.map((f) => [f.file_path || f.id, thumbCache.get(f.id) || null]));

async function banDetail(banId) {
  const b = S.bans.find((x) => x.id === banId);
  if (!b) return toast('Ban not found.', 'err');
  const unb = S.unbans.filter((u) => u.ban_id === banId);
  // the window opens at once; the evidence fills in when it arrives
  let ev = [], urls = {};
  const noEv = `<div class="note">${b.no_evidence_note ? '<b>No evidence available.</b> ' + esc(b.no_evidence_note) : 'No evidence uploaded.'}</div>`;
  const eff = b.effective_status;
  const selfBan = b.banned_by === S.me.staff_id && S.settings?.require_independent_ban_verifier;
  const kv = [
    ['Driver', `<a href="#/driver/${b.driver_id}" data-close>${esc(b.driver_name)}</a>`], ['Driver ID', esc(b.driver_uid || '—')],
    ['Mobile', esc(b.driver_mobile || '—')], ['Category', esc(CAT[b.driver_category])],
    ['Ban date', esc(fmtDate(b.ban_date))], ['Duration', esc(b.duration_label)],
    ['Last day of ban', b.last_day ? esc(fmtDate(b.last_day)) : 'Permanent'], ['Reason', esc(b.reason_category)],
    ['Banned by', esc(b.banned_by_name)], ['Recorded at', esc(fmtDateTime(b.created_at))],
    ['Verification', b.verified_at ? `${b.status === 'rejected' && !b.closed_at ? 'Rejected' : 'Verified'} by ${esc(b.verified_by_name)} · ${esc(fmtDateTime(b.verified_at))}` : 'Not verified yet'],
    ['Current ban status', banPill(eff) + (b.unban_due ? ' ' + pill('Unban due', 'amber') : '')],
    ['Unban reminder', !b.last_day ? 'None (permanent ban)' : b.end_alert_sent_at ? `E-mailed to staff · ${esc(fmtDateTime(b.end_alert_sent_at))}` : b.status === 'verified' ? `E-mail to staff on ${esc(fmtDate(b.last_day))}` : '—']
  ];
  const body = `
    ${b.unban_due && !unb.some((u) => u.approval_status === 'pending') ? `<div class="banner amber" style="margin-top:0"><b>This ban has reached its last day (${esc(fmtDate(b.last_day))}).</b> Any staff member can unban the driver now.</div>` : ''}
    <dl class="kv">${kv.map(([k, v]) => `<div><dt>${k}</dt><dd class="v" style="margin:0">${v}</dd></div>`).join('')}</dl>
    <div style="margin-top:14px"><div class="small muted">Short reason</div><div><b>${esc(b.reason)}</b></div></div>
    ${b.details ? `<div style="margin-top:10px"><div class="small muted">Detailed explanation</div><div style="white-space:pre-wrap">${esc(b.details)}</div></div>` : ''}
    ${b.verification_note ? `<div style="margin-top:10px"><div class="small muted">Verifier's note</div><div>${esc(b.verification_note)}</div></div>` : ''}
    ${b.closed_at ? `<div style="margin-top:10px" class="note"><b>${b.status === 'unbanned' ? 'Unbanned' : 'Cancelled'}</b> by ${esc(b.closed_by_name)} on ${esc(fmtDateTime(b.closed_at))}: ${esc(b.close_reason)}</div>` : ''}
    <div class="sec-title"><h3>Evidence (${b.evidence_count || 0})</h3><button class="btn sm" data-addev>${ICON.plus} Add evidence</button></div>
    <div id="ban-ev">${b.evidence_count ? `<div class="ev-loading"><span class="spin sm"></span> Loading ${plural(b.evidence_count, 'file')}…</div>` : noEv}</div>
    ${unb.length ? `<div class="sec-title"><h3>Unban history</h3></div>${unb.map((u) => `<div class="note" style="margin-bottom:6px">${pill(u.approval_status === 'approved' ? 'Approved' : u.approval_status === 'pending' ? 'Waiting for approval' : 'Rejected', u.approval_status === 'approved' ? 'green' : u.approval_status === 'pending' ? 'amber' : 'red')}
      Unban date ${esc(fmtDate(u.unban_date))} · recorded by ${esc(u.requested_by_name)}${u.approved_by_name ? ' · decided by ' + esc(u.approved_by_name) : ''}<br>${esc(u.reason)}${u.decision_note ? '<br><i>' + esc(u.decision_note) + '</i>' : ''}</div>`).join('')}` : ''}
    ${eff === 'pending_verification' && isManager() ? `<div class="sec-title"><h3>Verify this ban</h3></div>
      ${selfBan ? '<div class="note">You recorded this ban, so another Manager or Admin must verify it.</div>' : `<div class="f"><label>Note (required when rejecting)</label><textarea id="vnote" placeholder="e.g. Checked the screenshots and spoke to the customer"></textarea></div>`}` : ''}`;
  const pendingUnban = unb.find((u) => u.approval_status === 'pending');
  const btns = [];
  if (eff === 'pending_verification' && isManager() && !selfBan) btns.push('<button class="btn" data-rej>Reject ban</button><button class="btn ok" data-ok>Confirm / approve ban</button>');
  if (['active', 'scheduled', 'expired'].includes(eff) && b.status === 'verified') {
    if (isManager()) btns.push('<button class="btn" data-cancel>Cancel ban (recorded by mistake)</button>');
    if (!pendingUnban && unbanAllowed(b)) btns.push(`<button class="btn primary" data-unban>${unbanDirect(b) ? 'Unban driver' : 'Request unban'}</button>`);
  }
  if (pendingUnban && isManager()) btns.push('<button class="btn primary" data-decide>Decide unban request</button>');
  const m = openModal({ title: `Ban #${b.ban_no} – ${b.driver_name}`, wide: true, body, footer: `<button class="btn" data-close>Close</button>${btns.join('')}` });
  m.el.addEventListener('click', (e) => { const t = e.target.closest('[data-act="view-ev"]'); if (t) openViewer(ev, +t.dataset.i, urls); });
  if (b.evidence_count) {
    loadBanEvidence(b).then((list) => {
      ev = list; urls = evUrls(list);
      const box = m.el.querySelector('#ban-ev');
      if (box) box.innerHTML = ev.length ? evidenceGrid(ev, urls) : noEv;
    }).catch((e) => { const box = m.el.querySelector('#ban-ev'); if (box) box.innerHTML = `<div class="err">Could not load the evidence: ${esc(errMsg(e))} <button class="btn sm" data-evretry>Try again</button></div>`; });
  }
  m.el.addEventListener('click', (e) => { if (e.target.closest('[data-evretry]')) { m.close(); banDetail(b.id); } });
  const on = (sel, fn) => { const el = m.el.querySelector(sel); if (el) el.onclick = () => fn(el); };
  const decide = (approve, btn) => withBusy(btn, approve ? 'Verifying…' : 'Rejecting…', async () => {
    const note = (m.el.querySelector('#vnote') || {}).value || '';
    if (!approve && !note.trim()) return toast('Write why the ban is rejected.', 'err');
    try { await api('verifyBan', { ban_id: b.id, approve, note: note.trim() || null }); } catch (e) { return toast(errMsg(e), 'err'); }
    await reloadBans(); m.close(); toast(approve ? 'Ban verified.' : 'Ban rejected.', 'ok'); render();
  });
  on('[data-ok]', (el) => decide(true, el));
  on('[data-rej]', (el) => decide(false, el));
  on('[data-unban]', () => { m.close(); unbanForm(b); });
  on('[data-decide]', () => { m.close(); unbanDecision(pendingUnban); });
  on('[data-addev]', () => { m.close(); addEvidenceForm(b); });
  on('[data-cancel]', () => {
    m.close();
    const c = openModal({
      title: `Cancel ban #${b.ban_no}`, body: `<form class="form"><div class="full note">Use this only when the ban was recorded by mistake. The ban stays in the history marked <b>Rejected / Cancelled</b>.</div>${field('Why is it being cancelled?', '<textarea name="reason" required></textarea>', { full: true, req: true })}</form>`,
      footer: '<button class="btn" data-close>Back</button><button class="btn danger" data-submit>Cancel ban</button>'
    });
    bindForm(c, async (fd) => {
      await api('cancelBan', { ban_id: b.id, reason: fd.reason });
      await reloadBans(); toast('Ban cancelled.', 'ok'); render();
    });
  });
}

function addEvidenceForm(b) {
  const files = [];
  const m = openModal({
    title: `Add evidence – Ban #${b.ban_no}`, wide: true,
    body: `<form class="form"><div class="f full"><label class="drop"><input type="file" id="ev2" multiple hidden accept="image/*,application/pdf,video/*,audio/*,.doc,.docx,.xls,.xlsx,.txt"><b>Tap to choose files</b><br><span class="small">up to 500 MB each · saved in Google Drive</span></label><div class="files" id="l2"></div></div>
      ${field('Note (optional)', '<input name="note">', { full: true })}</form>`,
    footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Upload</button>'
  });
  const l = m.el.querySelector('#l2');
  const draw = () => { l.innerHTML = files.map((f, i) => `<div class="file-row"><div class="th">${esc(extOf(f.file.name))}</div><div class="small"><b>${esc(f.file.name)}</b><br>${fileSize(f.file.size)}</div><select data-i="${i}">${EVIDENCE_TYPES.map((t) => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><button type="button" class="x" data-rm="${i}">×</button></div>`).join(''); };
  m.el.querySelector('#ev2').addEventListener('change', (e) => {
    for (const f of e.target.files) {
      if (f.size > 500 * 1024 * 1024) { toast(`${f.name} is larger than 500 MB.`, 'err'); continue; }
      files.push({ file: f, type: /image/.test(f.type) ? 'Customer complaint screenshot' : 'Other document' });
    }
    e.target.value = ''; draw();
  });
  l.addEventListener('change', (e) => { const s = e.target.closest('select'); if (s) files[+s.dataset.i].type = s.value; });
  l.addEventListener('click', (e) => { const r = e.target.closest('[data-rm]'); if (r) { files.splice(+r.dataset.rm, 1); draw(); } });
  bindForm(m, async (fd) => {
    if (!files.length) throw new Error('Choose at least one file.');
    uploadEvidence(b, files, fd.note);
    toast(`Uploading ${plural(files.length, 'file')} to Ban #${b.ban_no}. You can keep working; progress is shown at the bottom of the screen.`);
  });
}

// ---------------------------------------------------------------- unbans
function unbanForm(b) {
  const auto = unbanDirect(b);
  const m = openModal({
    title: auto ? `Unban ${b.driver_name}` : `Request unban – ${b.driver_name}`,
    body: `<form class="form">
      <div class="full note">Ban #${b.ban_no} · ${esc(b.reason_category)} – ${esc(b.reason)} · banned on ${esc(fmtDate(b.ban_date))} by ${esc(b.banned_by_name)}.<br>The original ban record is kept permanently.</div>
      ${field('Unban date', `<input type="date" name="unban_date" required value="${todayIST()}">`, { req: true })}
      ${field('Approval', auto ? `<div class="v" style="height:40px;display:flex;align-items:center">${isManager() ? 'Approved by you' : 'Ban has reached its last day: no approval needed'}</div>` : '<div class="v" style="height:40px;display:flex;align-items:center">Will wait for a Manager / Admin</div>')}
      ${field('Unban reason / remarks', '<textarea name="reason" required placeholder="e.g. Paid fine, apologised to customer"></textarea>', { full: true, req: true })}
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${auto ? 'Unban driver' : 'Send request'}</button>`
  });
  bindForm(m, async (fd) => {
    await api('requestUnban', { ban_id: b.id, reason: fd.reason, unban_date: fd.unban_date });
    await reloadBans();
    toast(auto ? `${b.driver_name} has been unbanned.` : 'Unban request sent for approval.', 'ok');
    render();
  });
}

function unbanDecision(u) {
  const self = u.requested_by === S.me.staff_id && S.settings?.require_independent_ban_verifier;
  const m = openModal({
    title: `Unban request – ${u.driver_name}`,
    body: `<form class="form"><div class="full note">Requested by <b>${esc(u.requested_by_name)}</b> on ${esc(fmtDateTime(u.created_at))} for ban #${u.ban_no} (${esc(u.original_ban_reason)}, banned ${esc(fmtDate(u.original_ban_date))}).<br>Unban date: <b>${esc(fmtDate(u.unban_date))}</b><br>Reason: ${esc(u.reason)}</div>
      ${self ? '<div class="full err">You made this request, so another Manager or Admin must decide it.</div>' : field('Note (required when rejecting)', '<textarea name="note"></textarea>', { full: true })}</form>`,
    footer: `<button class="btn" data-close>Close</button>${self ? '' : '<button class="btn" data-no>Reject</button><button class="btn ok" data-submit>Approve unban</button>'}`
  });
  if (self) return;
  const go = (approve, btn) => withBusy(btn, approve ? 'Approving…' : 'Rejecting…', async () => {
    const note = m.el.querySelector('textarea[name=note]').value.trim();
    if (!approve && !note) return toast('Write why the unban is rejected.', 'err');
    try { await api('decideUnban', { unban_id: u.id, approve, note: note || null }); } catch (e) { return toast(errMsg(e), 'err'); }
    await reloadBans(); m.close(); toast(approve ? 'Unban approved.' : 'Unban rejected.', 'ok'); render();
  });
  const yes = m.el.querySelector('[data-submit]'), no = m.el.querySelector('[data-no]');
  yes.onclick = () => go(true, yes);
  no.onclick = () => go(false, no);
}

// ---------------------------------------------------------------- staff
function staffForm(s = {}) {
  const isNew = !s.id;
  const linked = !!s.user_id;
  const m = openModal({
    title: isNew ? 'Add staff member' : `Edit ${s.full_name}`,
    body: `<form class="form">
      ${field('Full name', `<input name="full_name" required value="${val(s.full_name)}">`, { req: true })}
      ${field('Login email', `<input type="email" name="email" value="${val(s.email)}" ${linked ? 'readonly' : ''}>`, { hint: linked ? 'This person already has a login.' : 'They create their login with this exact email.' })}
      ${field('Role', selectHTML('role', [['staff', 'Staff'], ['manager', 'Manager'], ['admin', 'Admin']], s.role || 'staff', { req: true }), { req: true })}
      ${field('Phone', `<input name="phone" value="${val(s.phone)}">`)}
      ${!isNew ? `<div class="f full"><label class="switch"><input type="checkbox" name="is_active" ${s.is_active ? 'checked' : ''}> <span><b>Account active</b><br><span class="small muted">Switch off to block this person from the system. Their history stays.</span></span></label></div>` : ''}
      <div class="full note"><b>Staff</b> can add/edit drivers and joining records, record bans with evidence, and request unbans. <b>Managers</b> also verify or reject bans and approve unbans. <b>Admins</b> also manage staff, settings, imports and backups.</div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Add staff member' : 'Save'}</button>`
  });
  bindForm(m, async (fd) => {
    const row = { full_name: fd.full_name.trim(), role: fd.role, phone: (fd.phone || '').trim() || null };
    if (!linked) row.email = (fd.email || '').trim().toLowerCase() || null;
    if (!isNew) row.is_active = !!fd.is_active;
    if (isNew) await api('saveStaff', { id: null, row }); else if (!(await saveEdit('saveStaff', { id: s.id, row }, s))) return false;
    await afterSave(['staff']);
    toast('Saved.', 'ok'); render();
  });
}

function passwordForm() {
  const m = openModal({
    title: 'Change my password',
    body: `<form class="form">${field('New password', '<input type="password" name="p1" required minlength="8" autocomplete="new-password">', { req: true, full: true, hint: 'At least 8 characters.' })}
      ${field('Type it again', '<input type="password" name="p2" required minlength="8" autocomplete="new-password">', { req: true, full: true })}</form>`,
    footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Change password</button>'
  });
  bindForm(m, async (fd) => {
    if (fd.p1 !== fd.p2) throw new Error('The two passwords are different.');
    await api('changePassword', { password: fd.p1 });
    toast('Password changed. Other devices must sign in again.', 'ok');
  });
}

// ---------------------------------------------------------------- service categories (one driver, several categories)
const CAT_ACTION = { registered: ['Registered', 'green'], added: ['Added', 'blue'], removed: ['Removed', 'red'], main_changed: ['Main category changed', 'amber'] };
function categoryHistoryHTML(list) {
  if (!list.length) return '<div class="small muted" id="pro-cathist">No category changes recorded yet (categories set at the spreadsheet import are shown above).</div>';
  return `<div id="pro-cathist"><div class="small" style="font-weight:600;margin:4px 0 6px">Category history</div>${tableHTML('pro-cathist-t', [
    { label: 'Date', get: (r) => esc(fmtDateTime(r.at)), nosort: true },
    { label: 'Change', get: (r) => pill(...(CAT_ACTION[r.action] || [r.action, 'outline'])), nosort: true },
    { label: 'Category', get: (r) => catPill(r.category), nosort: true },
    { label: 'By', get: (r) => esc(r.by_name || '—'), nosort: true },
    { label: 'Note / reason', cls: 'wrap', get: (r) => esc(r.note || ''), nosort: true }
  ], list, { pageSize: 50 })}</div>`;
}
// Add a service category to a driver who is already registered (no new record)
function addCategoryForm(driver, cat) {
  let chosen = driver || null;
  const body = `<form class="form" novalidate>
    ${field('Service category', selectHTML('category', catOptions(), cat || '', { req: true, blank: 'Choose category' }), { req: true, full: true })}
    <div class="f full"><label>Driver <span class="req">*</span></label><div id="cat-driver"></div><div class="hint">Search the existing driver database by name, Driver ID or mobile number.</div></div>
    ${field('Note', '<input name="note" maxlength="200" placeholder="Optional, e.g. Started parcel deliveries">', { full: true })}
    <div class="full note">The driver keeps one record: the same Driver ID, personal details, photos, documents, Drive folder and history. Only the new service category is added.</div>
  </form>`;
  const m = openModal({ title: driver ? `Add service category – ${driver.full_name}` : `Add existing driver${cat ? ' to ' + CAT[cat] : ''}`, wide: true, body,
    footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Add to category</button>' });
  const form = m.el.querySelector('form'), box = m.el.querySelector('#cat-driver');
  const show = () => {
    const c = form.category.value;
    if (!chosen) { mountPicker(box, (d) => { chosen = d; show(); }); return; }
    const already = c && hasCat(chosen, c);
    box.innerHTML = `<div class="chosen"><div style="flex:1">${driverLine(chosen)}<div style="margin-top:6px">${catPills(chosen)}</div>${already ? `<div class="err" style="margin:8px 0 0">${esc(chosen.full_name)} is already in ${esc(CAT[c])}.</div>` : ''}</div>${driver ? '' : '<button type="button" class="btn sm" id="chg">Change</button>'}</div>`;
    const b = box.querySelector('#chg'); if (b) b.onclick = () => { chosen = null; show(); };
  };
  form.category.addEventListener('change', show);
  show();
  bindForm(m, async (fd) => {
    if (!fd.category) throw new Error('Choose a service category.');
    if (!chosen) throw new Error('Choose the driver from the existing driver database.');
    if (hasCat(chosen, fd.category)) throw new Error(`${chosen.full_name} is already in ${CAT[fd.category]}.`);
    await api('assignCategory', { driver_id: chosen.id, category: fd.category, note: (fd.note || '').trim() || null });
    await afterSave(['drivers']);
    toast(`${chosen.full_name} added to ${CAT[fd.category]}.`, 'ok');
    render();
  });
}
function removeCategoryForm(d, cat) {
  const body = `<form class="form" novalidate>
    <p class="full" style="margin:0">Remove <b>${esc(CAT[cat])}</b> from <b>${esc(d.full_name)}</b>? Their main category (${esc(CAT[d.category])}) and everything else stay. The change is kept in the category history.</p>
    ${field('Reason', '<input name="reason" required maxlength="200" placeholder="e.g. Stopped parcel deliveries">', { req: true, full: true })}
  </form>`;
  const m = openModal({ title: 'Remove service category', body, footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" data-submit>Remove category</button>' });
  bindForm(m, async (fd) => {
    await api('removeCategory', { driver_id: d.id, category: cat, reason: (fd.reason || '').trim() });
    await afterSave(['drivers']);
    toast(`${CAT[cat]} removed from ${d.full_name}.`, 'ok');
    render();
  });
}
