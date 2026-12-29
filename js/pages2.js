/* pages2.js: unbans, activity, data quality & import, staff & settings (continued from pages.js) */
'use strict';

// ---------------------------------------------------------------- unbans
function pageUnbans() {
  const f = F('unbans');
  if (f.tab == null) f.tab = S.unbans.some((u) => u.approval_status === 'pending') ? 'pending' : 'all';
  const n = (s) => S.unbans.filter((u) => u.approval_status === s).length;
  S.redraw = () => { const el = $('#unban-table'); if (el) el.innerHTML = unbansTable(); };
  const sel = f.driver ? S.byId.get(f.driver) : null;
  const selBans = sel ? S.bans.filter((b) => b.driver_id === sel.id) : [];
  return `<div class="ph"><div><h1>Unban drivers</h1><p>Search a driver to see their ban status. ${isManager() ? 'Your unbans are approved immediately.' : 'You can unban a driver yourself from the last day of the ban. Earlier unbans need a Manager or Admin.'} The original ban record is never deleted.</p></div>
    <div class="actions">${exportButtons('export-unbans')}</div></div>
  <div class="card"><div class="card-b"><div id="unban-picker"></div>
    ${sel ? `<div style="margin-top:14px" class="chosen"><div style="flex:1">${driverLine(sel)}<div style="margin-top:6px">${catPills(sel)} ${statusPill(sel.status)} ${driverBanBadge(sel) || pill(sel.ban_count ? 'Not banned now' : 'Never banned', 'green')}</div></div><a class="btn sm" href="#/driver/${sel.id}">Open profile</a></div>
      <div style="margin-top:12px">${selBans.length ? selBans.map((b) => {
        const canUnban = unbanAllowed(b) && !S.unbans.some((u) => u.ban_id === b.id && u.approval_status === 'pending');
        return `<div class="ban-card ${b.effective_status === 'active' ? 'active' : ''}"><div class="row1"><div><b>Ban #${b.ban_no} · ${esc(b.reason_category)}</b> ${banPill(b.effective_status)}</div>
          <div class="actions"><button class="btn sm" data-act="ban" data-id="${b.id}">Details</button>${canUnban ? `<button class="btn sm primary" data-act="unban" data-id="${b.id}">${unbanDirect(b) ? 'Unban' : 'Request unban'}</button>` : ''}</div></div>
          <div class="small muted" style="margin-top:4px">${esc(b.reason)} · ${esc(fmtDate(b.ban_date))} · ${esc(b.duration_label)} · by ${esc(b.banned_by_name)}</div></div>`;
      }).join('') : '<div class="note">This driver has no bans.</div>'}</div>` : ''}
  </div></div>
  <div class="sec-title"><h2>Unban register</h2></div>
  <div class="tabs">${[['pending', 'Waiting for approval'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => `<button class="${f.tab === k ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${k}">${l}<span class="n ${k === 'pending' && n('pending') ? 'alert' : ''}">${k === 'all' ? S.unbans.length : n(k)}</span></button>`).join('')}</div>
  <div class="filters"><input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search driver" aria-label="Search unbans">${optSel('cat', f.cat, catOptions(), 'All categories')}${staffSelect('staff', f.staff)}${dateRange(f, 'Unban date')}</div>
  <div id="unban-table">${unbansTable()}</div>`;
}
function filterUnbans(f) {
  return S.unbans.filter((u) => (!f.tab || f.tab === 'all' || u.approval_status === f.tab) && (!f.cat || banInCat(u, f.cat))
    && (!f.staff || u.requested_by === f.staff || u.approved_by === f.staff) && inRange(u.unban_date, f.from, f.to) && searchHit(f.q, u.driver_name, u.driver_uid, u.driver_mobile));
}
function unbansTable() {
  return tableHTML('unbans', [
    { label: 'Driver', cls: 'name', get: (u) => `<b>${esc(u.driver_name)}</b><small>${esc(u.driver_uid || 'no ID')}</small>`, sort: (u) => norm(u.driver_name) },
    { label: 'Original ban', cls: 'wrap', get: (u) => `#${u.ban_no} · ${esc(u.original_ban_reason)}<small class="muted" style="display:block">banned ${esc(fmtDate(u.original_ban_date))}</small>`, sort: (u) => u.ban_no },
    { label: 'Unban date', get: (u) => esc(fmtDate(u.unban_date)), sort: (u) => u.unban_date },
    { label: 'Unbanned by', get: (u) => esc(u.requested_by_name), sort: (u) => u.requested_by_name },
    { label: 'Reason / remarks', cls: 'wrap', get: (u) => esc(u.reason), nosort: true },
    { label: 'Approval', get: (u) => pill(u.approval_status === 'approved' ? 'Approved' : u.approval_status === 'pending' ? 'Waiting' : 'Rejected', u.approval_status === 'approved' ? 'green' : u.approval_status === 'pending' ? 'amber' : 'red') + (u.approved_by_name ? `<small class="muted" style="display:block">${esc(u.approved_by_name)} · ${esc(fmtDate(dateOfTs(u.approved_at)))}</small>` : ''), sort: (u) => u.approval_status }
  ], filterUnbans(F('unbans')), { rowAttrs: (u) => `class="click" data-act="${u.approval_status === 'pending' && isManager() ? 'unban-decide' : 'ban'}" data-id="${u.approval_status === 'pending' && isManager() ? u.id : u.ban_id}"`, empty: 'No unbans here.' });
}
function afterUnbans() {
  const box = $('#unban-picker');
  if (box) mountPicker(box, (d) => { F('unbans').driver = d.id; render(); }, 'Search driver by name, Driver ID or mobile number');
}
ACT.unban = (el) => { const b = S.bans.find((x) => x.id === el.dataset.id); if (b) unbanForm(b); };
ACT['unban-decide'] = (el) => { const u = S.unbans.find((x) => x.id === el.dataset.id); if (u) unbanDecision(u); };
ACT['export-unbans'] = (el) => exportRows('Unbans', [
  ['Driver Name', (u) => u.driver_name], ['Driver ID', (u) => u.driver_uid], ['Category', (u) => CAT[u.driver_category]], ['Ban No', (u) => u.ban_no],
  ['Original Ban Reason', (u) => u.original_ban_reason], ['Original Ban Date', (u) => u.original_ban_date], ['Unban Date', (u) => u.unban_date],
  ['Unbanned By', (u) => u.requested_by_name], ['Unban Reason / Remarks', (u) => u.reason], ['Approval Status', (u) => u.approval_status],
  ['Approved By', (u) => u.approved_by_name], ['Decided At', (u) => fmtDateTime(u.approved_at)], ['Decision Note', (u) => u.decision_note]
], filterUnbans(F('unbans')), el.dataset.fmt);

// ---------------------------------------------------------------- activity & accountability
const ACTION_GROUPS = [
  ['driver.created', 'Driver added'], ['driver.updated', 'Driver information edited'], ['photo.driver', 'Driver photo updated'], ['photo.vehicle', 'Vehicle photo updated'],
  ['driver.verification_', 'Verification status changed'], ['ban.created', 'Ban applied'], ['unban|ban.unbanned', 'Unban processed'], ['joining.', 'Office visit record updated'],
  ['driver.', 'All driver changes'], ['driver.verification_verified', 'Driver verified'], ['driver.whatsapp_added', 'Added to WhatsApp'],
  ['ban.', 'Bans'], ['evidence.', 'Evidence'], ['file.', 'Documents'], ['photo.', 'Photos'], ['unban.', 'Unbans'], ['staff.', 'Staff'], ['settings.', 'Settings'], ['vehicle_model.', 'Vehicle models'], ['import.', 'Imports'], ['face.', 'Driver photo search'], ['vehicle.', 'Vehicle photo search'],
  ['incident.', 'Ride incidents: all'], ['incident.call', 'Calls recorded'], ['incident.push|incident.call_push', 'Push notifications recorded'], ['incident.closed|incident.reopened', 'Incidents closed / reopened'],
  ['complaint.', 'Complaints: all'], ['complaint.created', 'Complaints registered'], ['complaint.followup', 'Complaint follow-ups'], ['feedback.', 'Customer feedback calls'], ['undo.', 'Undone changes'], ['joining.status_changed', 'Registration status changed'], ['joining.converted', 'Moved to Driver Database'], ['driver.duplicate_warning', 'Duplicate warnings']
];
function pageActivity() {
  const f = F('activity');
  if (!f.from && !f.to && !f._init) { f.from = addDays(todayIST(), -30); f.to = todayIST(); f._init = 1; }
  S.redraw = () => drawActivity();
  return `<div class="ph"><div><h1>Staff activity & accountability</h1><p>Every important change is recorded automatically and cannot be edited or deleted.</p></div>
    <div class="actions">${exportButtons('export-activity')}</div></div>
  <div class="filters"><input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search driver name, Driver ID or details" aria-label="Search activity">
    ${staffSelect('staff', f.staff)}${optSel('grp', f.grp, ACTION_GROUPS, 'All actions')}${dateRange(f)}</div>
  <div id="act-body"><div class="loading" style="min-height:20vh"><div><div class="spin"></div>Loading activity…</div></div></div>`;
}
async function afterActivity() {
  const f = F('activity');
  const key = (f.from || '') + '|' + (f.to || '');
  if (S.actKey !== key) {
    try {
      S.activity = await api('activity', { from: f.from ? f.from + 'T00:00:00+05:30' : null, to: f.to ? f.to + 'T23:59:59+05:30' : null, limit: 20000 });
      S.actKey = key;
    } catch (e) { const b = $('#act-body'); if (b) b.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  }
  drawActivity();
}
function filterActivity(f) {
  return (S.activity || []).filter((a) => (!f.staff || a.actor_id === f.staff) && (!f.grp || f.grp.split('|').some((g) => a.action.startsWith(g))) && searchHit(f.q, a.entity_label, a.summary, actDriverUid(a)));
}
const actDriverUid = (a) => (a.driver_id && S.byId.has(a.driver_id) ? S.byId.get(a.driver_id).driver_uid || '' : '');
function actDriverUidCell(a) {
  const u = actDriverUid(a);
  return u ? `<a class="mono" href="#/driver/${a.driver_id}">${esc(u)}</a>` : '<span class="muted">—</span>';
}
function drawActivity() {
  const box = $('#act-body'); if (!box) return;
  const f = F('activity');
  const key = (f.from || '') + '|' + (f.to || '');
  if (S.actKey !== key) { afterActivity(); return; }
  const rows = filterActivity(f);
  const per = new Map();
  const bump = (id, name, k) => { if (!per.has(id)) per.set(id, { name, c: {} }); const p = per.get(id); p.c[k] = (p.c[k] || 0) + 1; };
  const map = { 'driver.created': 'added', 'driver.verification_verified': 'verified', 'driver.whatsapp_added': 'wa', 'joining.created': 'visits', 'joining.visit': 'visits',
    'joining.converted': 'converted', 'ban.created': 'bans', 'ban.verified': 'bver', 'ban.rejected': 'brej', 'ban.cancelled': 'brej', 'unban.requested': 'ureq', 'unban.approved': 'uapp', 'unban.rejected': 'urej', 'evidence.uploaded': 'ev',
    'incident.created': 'inc', 'incident.call': 'iact', 'incident.push': 'iact', 'incident.call_push': 'iact', 'incident.action': 'iact', 'feedback.created': 'fb', 'complaint.created': 'cmp', 'complaint.followup': 'cfu' };
  for (const a of (S.activity || [])) if (map[a.action] && a.actor_id && (!f.staff || a.actor_id === f.staff)) bump(a.actor_id, a.actor_name, map[a.action]);
  const cols = [['added', 'Drivers added'], ['verified', 'Drivers verified'], ['wa', 'Added to WhatsApp'], ['visits', 'Office visits'], ['converted', 'Moved to Driver Database'],
    ['inc', 'Incidents added'], ['iact', 'Incident actions'], ['fb', 'Feedback calls'], ['cmp', 'Complaints registered'], ['cfu', 'Complaint follow-ups'],
    ['bans', 'Bans recorded'], ['ev', 'Evidence uploaded'], ['bver', 'Bans verified'], ['brej', 'Bans rejected / cancelled'], ['ureq', 'Unban requests'], ['uapp', 'Unbans approved'], ['urej', 'Unbans rejected']];
  const people = [...per.values()].sort((a, b) => a.name.localeCompare(b.name));
  // all-time credit stored on driver records (includes the old spreadsheet)
  const rec = activeStaff().concat(S.staff.filter((s) => !s.is_active)).map((s) => ({
    s, ver: S.drivers.filter((d) => d.verified_by === s.id).length, wa: S.drivers.filter((d) => d.whatsapp_added_by === s.id).length,
    wac: S.drivers.filter((d) => d.whatsapp_checked_by === s.id).length, join: S.joining.filter((j) => j.handled_by === s.id).length,
    bans: S.bans.filter((b) => b.banned_by === s.id).length, bver: S.bans.filter((b) => b.verified_by === s.id).length,
    unb: S.unbans.filter((u) => u.requested_by === s.id).length
  }));
  box.innerHTML = `<div class="card"><div class="card-h"><h2>Actions per staff member (selected dates)</h2></div>
    <div class="tbl-wrap" style="border:0;box-shadow:none"><table class="t"><thead><tr><th class="nosort">Staff</th>${cols.map(([, l]) => `<th class="nosort">${esc(l)}</th>`).join('')}</tr></thead>
    <tbody>${people.length ? people.map((p) => `<tr><td><b>${esc(p.name)}</b></td>${cols.map(([k]) => `<td class="mono">${p.c[k] || ''}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length + 1}"><div class="empty">No staff actions in these dates.</div></td></tr>`}</tbody></table></div></div>
  <details class="card" style="margin-top:14px"><summary class="card-h" style="cursor:pointer"><h2>Credit on records, all time (includes the old spreadsheet)</h2></summary>
    <div class="tbl-wrap" style="border:0;box-shadow:none"><table class="t"><thead><tr><th class="nosort">Staff</th><th class="nosort">Drivers verified</th><th class="nosort">Added to WhatsApp</th><th class="nosort">WhatsApp checked</th><th class="nosort">Joining handled</th><th class="nosort">Bans recorded</th><th class="nosort">Bans verified / rejected</th><th class="nosort">Unbans recorded</th></tr></thead>
    <tbody>${rec.map((r) => `<tr><td><b>${esc(r.s.full_name)}</b>${r.s.is_active ? '' : ' <span class="small muted">(switched off)</span>'}</td><td class="mono">${r.ver}</td><td class="mono">${r.wa}</td><td class="mono">${r.wac}</td><td class="mono">${r.join}</td><td class="mono">${r.bans}</td><td class="mono">${r.bver}</td><td class="mono">${r.unb}</td></tr>`).join('')}</tbody></table></div></details>
  <div class="sec-title"><h2>Activity log</h2><span class="small muted">${num(rows.length)} entries</span></div>
  ${tableHTML('activity', [
    { label: 'When', get: (a) => `<span class="small nowrap">${esc(fmtDateTime(a.at))}</span>`, sort: (a) => a.at },
    { label: 'Staff', get: (a) => `<b>${esc(a.actor_name)}</b>`, sort: (a) => a.actor_name },
    { label: 'Action', get: (a) => esc(ACTION_LABEL[a.action] || a.action), sort: (a) => a.action },
    { label: 'Driver ID', get: actDriverUidCell, sort: actDriverUid },
    { label: 'Record', get: (a) => a.driver_id && S.byId.has(a.driver_id) ? `<a href="#/driver/${a.driver_id}">${esc(a.entity_label || '')}</a>` : esc(a.entity_label || ''), sort: (a) => a.entity_label },
    { label: 'Details', cls: 'wrap', get: (a) => `<span class="small">${esc(a.summary || '')}</span>${a.changes && a.action.endsWith('updated') ? `<details class="raw"><summary>What changed</summary><table>${Object.entries(a.changes).map(([k, v]) => `<tr><td class="muted">${esc(k.replace(/_/g, ' '))}</td><td>${esc(JSON.stringify(Array.isArray(v) ? v[0] : ''))} → ${esc(JSON.stringify(Array.isArray(v) ? v[1] : v))}</td></tr>`).join('')}</table></details>` : ''}`, nosort: true }
  ], rows, { pageSize: 100, empty: 'No activity in these dates.' })}`;
}
ACT['export-activity'] = (el) => exportRows('Activity log', [['When', (a) => fmtDateTime(a.at)], ['Staff', (a) => a.actor_name], ['Action', (a) => ACTION_LABEL[a.action] || a.action],
  ['Driver ID', actDriverUid], ['Record', (a) => a.entity_label], ['Details', (a) => a.summary], ['Changes', (a) => a.changes ? JSON.stringify(a.changes) : '']], filterActivity(F('activity')), el.dataset.fmt);

// ---------------------------------------------------------------- data quality & import
function pageQuality() {
  const byMob = new Map();
  S.drivers.forEach((d) => { if (d.mobile_digits && d.mobile_digits.length === 10) { if (!byMob.has(d.mobile_digits)) byMob.set(d.mobile_digits, []); byMob.get(d.mobile_digits).push(d); } });
  const dupMob = [...byMob.values()].filter((l) => l.length > 1);
  const unlinked = S.joining.filter((j) => !j.converted_driver_id && j.matching_driver_id);
  const checks = [
    ['no-uid', 'Drivers without Driver ID', S.drivers.filter((d) => !d.driver_uid)],
    ['no-mob', 'Drivers without mobile number', S.drivers.filter((d) => !d.mobile)],
    ['bad-mob', 'Mobile number not 10 digits', S.drivers.filter((d) => d.mobile && (d.mobile_digits || '').length !== 10)],
    ['no-status', 'Active / Inactive not recorded', S.drivers.filter((d) => !d.status)],
    ['no-ver', 'Verification not recorded', S.drivers.filter((d) => !d.verification_status)],
    ['no-wa', 'WhatsApp status not recorded', S.drivers.filter((d) => !d.whatsapp_status)],
    ['no-reg', 'Registration date not recorded', S.drivers.filter((d) => !d.registration_date)],
    ['ban-remark', 'Remarks mention a ban, but no ban recorded', S.drivers.filter((d) => /\bban/i.test(d.remarks || '') && !d.ban_count)]
  ];
  const f = F('quality');
  const pick = checks.find((c) => c[0] === f.check);
  return `<div class="ph"><div><h1>Data quality & import</h1><p>Duplicates, missing information, and the spreadsheet import.</p></div></div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h2>Duplicate mobile numbers (${dupMob.length})</h2></div><div class="card-b">
      ${dupMob.length ? dupMob.map((l) => `<div class="note" style="margin-bottom:6px"><b class="mono">+91${esc(l[0].mobile_digits)}</b> – ${l.map((d) => `<a href="#/driver/${d.id}">${esc(d.full_name)}</a> (${esc(d.driver_uid || 'no ID')}, ${esc(CAT[d.category])})`).join(', ')}</div>`).join('') : '<div class="muted">No two drivers share a mobile number.</div>'}
      <p class="small muted" style="margin-bottom:0">Duplicate Driver IDs cannot exist: the database refuses them.</p></div></div>
    <div class="card"><div class="card-h"><h2>Joining entries that match a registered driver (${unlinked.length})</h2></div><div class="card-b">
      ${unlinked.length ? unlinked.slice(0, 30).map((j) => { const d = S.byId.get(j.matching_driver_id); return `<div class="note" style="margin-bottom:6px"><a href="#" data-act="joining" data-id="${j.id}">${esc(j.full_name)}</a> (${esc(j.mobile)}) has the same mobile as driver ${d ? `<a href="#/driver/${d.id}">${esc(d.full_name)}</a>` : ''}</div>`; }).join('') : '<div class="muted">None.</div>'}
    </div></div>
  </div>
  <div class="sec-title"><h2>Missing or unusual information</h2></div>
  <div class="chips">${checks.map(([k, l, list]) => `<button class="chip ${f.check === k ? 'on' : ''}" data-act="set-f" data-k="check" data-v="${f.check === k ? '' : k}">${esc(l)} <span class="n">${list.length}</span></button>`).join('')}</div>
  ${pick ? `<div class="actions" style="justify-content:flex-end;margin-bottom:8px">${exportButtons('export-quality')}</div>${tableHTML('quality-' + pick[0], [
    { label: 'Driver', cls: 'name', get: (d) => `<b>${esc(d.full_name)}</b><small>${esc(d.mobile || 'No mobile')}</small>`, sort: (d) => norm(d.full_name) },
    { label: 'Driver ID', get: (d) => esc(d.driver_uid || '—'), sort: (d) => d.driver_uid },
    { label: 'Category', get: (d) => catPills(d), sort: (d) => d.category },
    { label: 'Status', get: (d) => statusPill(d.status), sort: (d) => d.status },
    { label: 'Remarks', cls: 'wrap', get: (d) => `<span class="small">${esc((d.remarks || '').slice(0, 160))}</span>`, nosort: true }
  ], pick[2], { rowAttrs: (d) => `class="click" data-act="go" data-href="#/driver/${d.id}"` })}` : '<p class="small muted">Choose a check above to see the drivers.</p>'}
  <div class="sec-title"><h2>Spreadsheet import</h2></div>
  ${isAdmin() ? `<div class="card"><div class="card-b">
    <p style="margin-top:0">Upload the old driver workbook (.xlsx). The tabs <b>Pocket, Comfort, Erickshaw, Bike, E-auto</b> become registered drivers; <b>Register</b> tabs become office-visit / joining records. Nothing is guessed: unclear values are left blank and every original row is stored. Importing the same file again only adds what is new.</p>
    <label class="drop" id="imp-drop"><input type="file" id="imp-file" accept=".xlsx,.xls" hidden><b>Choose the spreadsheet file</b><br><span class="small">.xlsx downloaded from Google Sheets (File → Download → Microsoft Excel)</span></label>
    <div id="imp-preview"></div></div></div>` : '<div class="note">Only an Admin can run an import.</div>'}
  <div class="sec-title"><h2>Import history</h2></div><div id="imp-history"><div class="muted small">Loading…</div></div>`;
}
ACT['export-quality'] = (el) => {
  const f = F('quality');
  const list = { 'no-uid': (d) => !d.driver_uid, 'no-mob': (d) => !d.mobile, 'bad-mob': (d) => d.mobile && (d.mobile_digits || '').length !== 10, 'no-status': (d) => !d.status,
    'no-ver': (d) => !d.verification_status, 'no-wa': (d) => !d.whatsapp_status, 'no-reg': (d) => !d.registration_date, 'ban-remark': (d) => /\bban/i.test(d.remarks || '') && !d.ban_count }[f.check];
  exportRows('Data check ' + f.check, DRIVER_EXPORT, S.drivers.filter(list), el.dataset.fmt);
};
// Photos uploaded before optimised copies existed: make the copies on this device (the originals are not touched)
async function fillPhotoCopies() {
  const box = $('#photo-copies'); if (!box) return;
  let list;
  try { list = await api('photosWithoutVersions'); } catch (e) { box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  if (!box.isConnected) return;
  const busy = new Set(UP.jobs.filter((j) => j.backfill && (j.running || j.stage === 'waiting')).map((j) => j.backfill.id));
  const todo = list.filter((f) => !busy.has(f.id));
  if (!list.length) { box.innerHTML = '<div class="muted small">Every driver and vehicle photo has its original, optimised copy and thumbnail.</div>'; return; }
  box.innerHTML = `<p class="small" style="margin-top:0"><b>${plural(list.length, 'photo')}</b> uploaded earlier ${list.length === 1 ? 'has' : 'have'} only the original. This device can make the optimised copy and thumbnail for ${list.length === 1 ? 'it' : 'them'} and save them in the Optimised and Thumbnail folders. The originals stay exactly as they are.</p>
    ${todo.length ? `<button type="button" class="btn primary sm" id="photo-copies-go">Create copies for ${plural(todo.length, 'photo')}</button>` : '<div class="small muted">Already in progress in the Uploads panel.</div>'}`;
  const go = $('#photo-copies-go');
  if (go) go.onclick = () => {
    go.disabled = true;
    queueUploads(todo.map((f) => ({ backfill: f, label: (f.doc_type === PHOTO_SLOT.driver ? 'Driver photo' : 'Vehicle photo') + ' · ' + ((S.byId.get(f.driver_id) || {}).full_name || '') })), {
      onSettled: (okN, failN) => {
        if (okN) toast(`Optimised copies created for ${plural(okN, 'older photo')}.`, 'ok');
        if (failN) toast(`${plural(failN, 'photo')} could not get copies. See Uploads at the bottom of the screen.`, 'err');
        if (S.page === 'quality') fillPhotoCopies();
      }
    });
    box.innerHTML = '<div class="small muted">Started. Progress is shown in the Uploads panel; you can keep working.</div>';
  };
}

async function afterQuality() {
  const inp = $('#imp-file');
  if (inp) {
    inp.addEventListener('change', (e) => { if (e.target.files[0]) previewImport(e.target.files[0]); e.target.value = ''; });
    const drop = $('#imp-drop');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) previewImport(e.dataTransfer.files[0]); });
  }
  const box = $('#imp-history'); if (!box) return;
  if (!isManager()) { box.innerHTML = '<div class="note">Import history is visible to Managers and Admins.</div>'; return; }
  let data;
  try { data = await api('importBatches'); } catch (e) { box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  S.importBatches = data;
  box.innerHTML = data.length ? data.map((b) => {
    const r = b.summary.result || {}, t = b.summary.totals || {};
    return `<div class="card" style="margin-bottom:10px"><div class="card-h"><div><b>${esc(b.file_name)}</b><div class="small muted">${esc(fmtDateTime(b.imported_at))} by ${esc(b.imported_by || '')}</div></div>
      <div class="actions"><button class="btn sm" data-act="imp-report" data-id="${b.id}">${ICON.dl} Full import report</button><button class="btn sm" data-act="imp-rows" data-id="${b.id}">Original rows</button></div></div>
      <div class="card-b small">Added <b>${num(r.drivers_added)}</b> drivers and <b>${num(r.joining_added)}</b> joining records · ${num(r.drivers_already_in_database)} drivers were already in the database · ${num(r.rows_stored)} original rows stored · ${num(t.duplicate_rows_merged)} duplicate rows merged · ${num(t.empty_rows)} empty rows</div></div>`;
  }).join('') : '<div class="note">No spreadsheet imported yet.</div>';
}

function importSummaryHTML(s) {
  const t = s.totals, inc = s.incomplete;
  return `<div class="stats" style="margin-top:14px">
      ${[['Registered drivers', t.drivers], ['Joining / office visits', t.joining], ['Visits linked to a registered driver', t.joining_linked_to_registered_driver], ['Duplicate rows merged', t.duplicate_rows_merged], ['Empty rows skipped', t.empty_rows], ['Records to review', s.review.length]]
        .map(([l, n]) => `<div class="stat" style="cursor:default"><div class="lbl">${esc(l)}</div><div class="num">${num(n)}</div></div>`).join('')}</div>
    <div class="grid g2">
      <div><h3 style="margin-bottom:8px">Per tab</h3><div class="tbl-wrap"><table class="t"><thead><tr><th class="nosort">Tab</th><th class="nosort">Type</th><th class="nosort">Rows with data</th><th class="nosort">Drivers</th><th class="nosort">Joining</th><th class="nosort">Duplicates</th><th class="nosort">Empty</th></tr></thead>
        <tbody>${s.sheets.map((x) => `<tr><td><b>${esc(x.sheet)}</b></td><td class="small">${esc(x.kind)}</td><td class="mono">${x.records}</td><td class="mono">${x.drivers}</td><td class="mono">${x.joining}</td><td class="mono">${x.duplicates}</td><td class="mono">${x.blank}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h3 style="margin-bottom:8px">Drivers per category</h3><div class="tbl-wrap"><table class="t"><thead><tr><th class="nosort">Category</th><th class="nosort">Registered drivers</th><th class="nosort">Joining records</th></tr></thead>
        <tbody>${CAT_ORDER.map((k) => `<tr><td>${catPill(k)}</td><td class="mono">${s.drivers_by_category[k] || 0}</td><td class="mono">${s.joining_by_category[k] || 0}</td></tr>`).join('')}${s.joining_by_category.unknown ? `<tr><td>No category</td><td></td><td class="mono">${s.joining_by_category.unknown}</td></tr>` : ''}</tbody></table></div></div>
    </div>
    <h3 style="margin:16px 0 8px">Missing or unclear information (left blank, not guessed)</h3>
    <div class="chips">${[['Drivers without Driver ID', inc.drivers_missing_driver_id], ['Unusual Driver ID', inc.drivers_unusual_driver_id], ['Drivers with invalid mobile', inc.drivers_invalid_mobile],
      ['Drivers without verification status', inc.drivers_no_verification_recorded], ['Drivers without WhatsApp status', inc.drivers_no_whatsapp_status], ['Remarks mentioning a ban', inc.drivers_ban_mentioned_in_remarks],
      ['Joining without mobile', inc.joining_missing_mobile], ['Joining with invalid mobile', inc.joining_invalid_mobile], ['Joining without Driver ID', inc.joining_missing_driver_id], ['Joining without a readable visit date', inc.joining_without_visit_date]]
      .map(([l, n]) => `<span class="chip" style="cursor:default">${esc(l)} <span class="n">${n}</span></span>`).join('')}</div>
    ${s.duplicate_driver_ids.length ? `<h3 style="margin:16px 0 8px">Same Driver ID found more than once (${s.duplicate_driver_ids.length})</h3><div class="tbl-wrap"><table class="t"><thead><tr><th class="nosort">Driver ID</th><th class="nosort">Name</th><th class="nosort">Rows</th><th class="nosort">Kept as</th></tr></thead><tbody>
      ${s.duplicate_driver_ids.map((d) => `<tr><td class="mono">${esc(d.driver_uid)}</td><td>${esc(d.name)}</td><td class="small">${esc(d.rows)}</td><td class="small">${esc(d.kept)}${d.cross_category ? ' ' + pill('category changed – please check', 'amber') : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <details style="margin-top:14px"><summary style="cursor:pointer"><b>All ${s.review.length} items to review</b></summary><div class="tbl-wrap" style="margin-top:8px"><table class="t"><thead><tr><th class="nosort">Type</th><th class="nosort">Tab · row</th><th class="nosort">Name</th><th class="nosort">Issue</th></tr></thead><tbody>
      ${s.review.map((r) => `<tr><td>${esc(r.type)}</td><td class="nowrap small">${esc(r.sheet)} · ${r.row}</td><td>${esc(r.name)}</td><td class="small wrap">${esc(r.issue)}</td></tr>`).join('')}</tbody></table></div></details>`;
}
async function previewImport(file) {
  const box = $('#imp-preview');
  box.innerHTML = '<div class="loading" style="min-height:120px"><div><div class="spin"></div>Reading the spreadsheet…</div></div>';
  try {
    await loadXLSX();
    if (!window.DMSImporter) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/importer.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const buf = await file.arrayBuffer();
    const { payload, summary } = DMSImporter.parseWorkbook(XLSX, buf, file.name, S.staff.map((s) => s.full_name));
    S.importPayload = payload;
    const already = S.drivers.length;
    box.innerHTML = `<div style="margin-top:16px" class="banner ${already ? 'amber' : 'green'}">${already ? `The database already has ${num(already)} drivers. Drivers whose Driver ID is already there will be skipped; nothing existing is changed.` : 'Preview ready. Nothing has been saved yet.'}</div>
      ${importSummaryHTML(summary)}
      <div class="actions" style="margin-top:16px;justify-content:flex-end"><button class="btn" data-act="imp-report-preview">${ICON.dl} Download this summary</button><button class="btn primary" data-act="imp-run">Import ${num(summary.totals.drivers)} drivers and ${num(summary.totals.joining)} joining records</button></div>`;
  } catch (e) {
    console.error(e);
    box.innerHTML = `<div class="err" style="margin-top:12px">Could not read this file: ${esc(errMsg(e))}</div>`;
  }
}
ACT['imp-run'] = async (el) => {
  if (!S.importPayload) return;
  if (!(await confirmBox('Import this spreadsheet into the live database now?', { ok: 'Import now' }))) return;
  el.disabled = true; el.textContent = 'Importing…';
  let data;
  try { data = await api('importSpreadsheet', { payload: S.importPayload }); } catch (e) { el.disabled = false; el.textContent = 'Try again'; return toast(errMsg(e), 'err'); }
  S.importPayload = null;
  await loadCore();
  toast(`Import complete: ${data.drivers_added} drivers and ${data.joining_added} joining records added.`, 'ok');
  render();
};
function summarySheets(s) {
  return [
    { name: 'Summary', cols: [['Item', (r) => r[0]], ['Count', (r) => r[1]]], rows: [
      ['Registered drivers', s.totals.drivers], ['Joining / office-visit records', s.totals.joining], ['Joining linked to a registered driver', s.totals.joining_linked_to_registered_driver],
      ['Joining not yet registered', s.totals.joining_not_yet_registered], ['Duplicate rows merged', s.totals.duplicate_rows_merged], ['Empty rows', s.totals.empty_rows],
      ...CAT_ORDER.map((k) => ['Drivers – ' + CAT[k], s.drivers_by_category[k] || 0]), ...CAT_ORDER.map((k) => ['Joining – ' + CAT[k], s.joining_by_category[k] || 0]),
      ...Object.entries(s.incomplete).map(([k, v]) => [k.replace(/_/g, ' '), v])] },
    { name: 'Per tab', cols: [['Tab', (x) => x.sheet], ['Type', (x) => x.kind], ['Rows with data', (x) => x.records], ['Drivers', (x) => x.drivers], ['Joining', (x) => x.joining], ['Duplicates', (x) => x.duplicates], ['Empty', (x) => x.blank]], rows: s.sheets },
    { name: 'Duplicate Driver IDs', cols: [['Driver ID', (d) => d.driver_uid], ['Name', (d) => d.name], ['Rows', (d) => d.rows], ['Kept', (d) => d.kept], ['Different categories', (d) => d.cross_category ? 'Yes' : 'No']], rows: s.duplicate_driver_ids },
    { name: 'Duplicate joining', cols: [['Driver ID / mobile', (d) => d.key], ['Name', (d) => d.name], ['Rows', (d) => d.rows]], rows: s.duplicate_joining },
    { name: 'To review', cols: [['Type', (r) => r.type], ['Tab', (r) => r.sheet], ['Row', (r) => r.row], ['Name', (r) => r.name], ['Driver ID', (r) => r.driver_uid], ['Issue', (r) => r.issue]], rows: s.review }
  ];
}
ACT['imp-report-preview'] = () => S.importPayload && exportWorkbook('Import summary ' + todayIST(), summarySheets(S.importPayload.summary));
ACT['imp-report'] = (el) => { const b = (S.importBatches || []).find((x) => x.id === el.dataset.id); if (b && b.summary.totals) exportWorkbook('Import report ' + dateOfTs(b.imported_at), summarySheets(b.summary)); };
ACT['imp-rows'] = async (el) => {
  let out;
  try { out = await api('importRows', { batch_id: el.dataset.id }); } catch (e) { return toast(errMsg(e), 'err'); }
  exportRows('Original rows', [['Tab', (r) => r.sheet], ['Row', (r) => r.row_number], ['List', (r) => r.block], ['Outcome', (r) => r.outcome], ['Issues', (r) => (r.issues || []).join(' | ')], ['Original values', (r) => Object.entries(r.raw || {}).map(([k, v]) => `${k}: ${v}`).join(' | ')]], out, 'xlsx');
};

// ---------------------------------------------------------------- staff & settings
function pageStaff() {
  const st = S.settings || {};
  return `<div class="ph"><div><h1>Staff & settings</h1><p>Who can sign in, what they may do, and how bans are checked.</p></div>
    <div class="actions">${isAdmin() ? `<button class="btn" data-act="backup">${ICON.dl} Full backup (Excel)</button><button class="btn primary" data-act="new-staff">${ICON.plus} Add staff member</button>` : ''}</div></div>
  ${tableHTML('staff', [
    { label: 'Name', cls: 'name', get: (s) => `<b>${esc(s.full_name)}</b><small>${esc(s.email || 'No login email')}</small>`, sort: (s) => s.full_name },
    { label: 'Role', get: (s) => rolePill(s.role), sort: (s) => s.role },
    { label: 'Login', get: (s) => s.user_id ? pill('Login created', 'green') : s.email ? pill('Not signed up yet', 'amber') : pill('No email', 'outline'), sort: (s) => !!s.user_id },
    { label: 'Account', get: (s) => s.is_active ? pill('Active', 'green') : pill('Switched off', 'red'), sort: (s) => s.is_active },
    { label: 'Phone', get: (s) => esc(s.phone || ''), nosort: true },
    { label: '', get: (s) => isAdmin() ? `<span class="actions"><button class="btn sm" data-act="edit-staff" data-id="${s.id}">Edit</button>${s.user_id && s.id !== S.me.staff_id ? `<button class="btn sm" data-act="reset-login" data-id="${s.id}">Reset login</button>` : ''}</span>` : '', nosort: true }
  ], S.staff, { pageSize: 100 })}
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="card-h"><h2>Ban rules</h2></div><div class="card-b">
      <label class="switch" style="margin-bottom:14px"><input type="checkbox" data-setting="require_independent_ban_verifier" ${st.require_independent_ban_verifier ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}>
        <span><b>Independent verifier required</b><br><span class="small muted">A Manager/Admin cannot verify a ban they recorded, or approve an unban they requested.</span></span></label>
      <label class="switch" style="margin-bottom:14px"><input type="checkbox" data-setting="staff_can_request_unban" ${st.staff_can_request_unban ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}>
        <span><b>Staff may request early unbans</b><br><span class="small muted">Before the last day of a ban, staff requests wait for a Manager or Admin. From the last day, any staff member can unban directly. Managers and Admins can always unban.</span></span></label>
      <label class="switch"><input type="checkbox" data-setting="ban_alert_email" ${st.ban_alert_email !== false ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}>
        <span><b>E-mail staff on the last day of a ban</b><br><span class="small muted">One e-mail at 8 AM to every active staff member, on the ban's last day (a 3-day ban from 22 Dec is reminded on 24 Dec). Each ban is reminded once. The app also shows these under Ban management › Unban due.</span></span></label>
    </div></div>
    <div class="card"><div class="card-h"><h2>How a new staff member gets access</h2></div><div class="card-b small">
      <ol style="margin:0;padding-left:18px;display:grid;gap:6px"><li>An Admin adds them here with their email and role.</li><li>They open this app's link and choose <b>Create my login</b> with that same email.</li><li>They can sign in straight away. Emails not added here cannot create a login.</li><li>To remove access, edit the person and switch the account off. Their history stays.</li></ol>
      <p class="muted" style="margin-bottom:0">Forgotten password: an Admin clicks <b>Reset login</b> next to the person. They then use <b>Create my login</b> again with the same email. Their history stays.</p></div></div>
    <div class="card"><div class="card-h"><h2>Where the data is kept</h2></div><div class="card-b small">
      <p style="margin-top:0">All records are saved in a private Google Sheets database and every uploaded file in a private Google Drive folder, sorted by category, Driver ID and document type. Nothing is shared publicly; staff open files only through this app after signing in.</p>
      <p style="margin-bottom:0">A full copy of the database is saved in Google Drive every night. Admins can also download a full Excel backup with the button above.</p></div></div>
  </div>
  <div class="sec-title"><h2>Vehicle makes & models</h2>${isAdmin() ? `<button class="btn sm" data-act="new-vmodel">${ICON.plus} Add make & model</button>` : ''}</div>
  <p class="small muted" style="margin-top:-6px">Suggestions offered in the driver form, by service category. Staff can still type a make or model that is not listed. ${isAdmin() ? 'Switch off old models instead of deleting them.' : 'Only an Admin can change this list.'}</p>
  ${tableHTML('vmodels', [
    { label: 'Service category', get: (x) => catPill(x.category), sort: (x) => CAT_ORDER.indexOf(x.category) },
    { label: 'Make', get: (x) => esc(x.make), sort: (x) => norm(x.make) },
    { label: 'Model', get: (x) => esc(x.model), sort: (x) => norm(x.model) },
    { label: 'In the list', get: (x) => x.is_active ? pill('Shown', 'green') : pill('Switched off', 'outline'), sort: (x) => !x.is_active },
    { label: 'Drivers', get: (x) => num(S.drivers.filter((d) => hasCat(d, x.category) && norm(d.vehicle_make) === norm(x.make) && norm(d.vehicle_model) === norm(x.model)).length), nosort: true },
    { label: '', nosort: true, get: (x) => isAdmin() ? `<span class="actions"><button class="btn sm" data-act="edit-vmodel" data-id="${x.id}">Edit</button><button class="btn sm" data-act="toggle-vmodel" data-id="${x.id}">${x.is_active ? 'Switch off' : 'Switch on'}</button></span>` : '' }
  ], S.vehicle_models || [], { pageSize: 50, empty: 'No vehicle models in the list yet.' })}`;
}
function vehicleModelForm(x = {}) {
  const isNew = !x.id;
  const m = openModal({
    title: isNew ? 'Add vehicle make & model' : `Edit ${x.make} ${x.model}`,
    body: `<form class="form" novalidate>
      ${field('Service category', selectHTML('category', catOptions(), x.category || S.route.q.cat || '', { req: true, blank: 'Choose category' }), { req: true, full: true })}
      ${field('Make', `<input name="make" required maxlength="60" value="${val(x.make)}" placeholder="e.g. Maruti Suzuki" list="dl-vm-make" autocomplete="off">`, { req: true })}
      ${field('Model', `<input name="model" required maxlength="60" value="${val(x.model)}" placeholder="e.g. Alto K10" autocomplete="off">`, { req: true })}
      <datalist id="dl-vm-make">${[...new Set((S.vehicle_models || []).map((v) => v.make))].map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
      <div class="f full"><label class="switch"><input type="checkbox" name="is_active" ${isNew || x.is_active ? 'checked' : ''}><span><b>Show in the driver form</b><br><span class="small muted">Switched-off models stay on drivers that already use them.</span></span></label></div>
    </form>`,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Add' : 'Save'}</button>`
  });
  bindForm(m, async (fd) => {
    await api('saveVehicleModel', { id: x.id || null, category: fd.category, make: (fd.make || '').trim(), model: (fd.model || '').trim(), is_active: !!fd.is_active });
    await afterSave(['vehicle_models']);
    toast(isNew ? 'Added to the list.' : 'Saved.', 'ok');
    render();
  });
}
ACT['new-vmodel'] = () => vehicleModelForm();
ACT['edit-vmodel'] = (el) => vehicleModelForm((S.vehicle_models || []).find((x) => x.id === el.dataset.id));
ACT['toggle-vmodel'] = async (el) => {
  const x = (S.vehicle_models || []).find((v) => v.id === el.dataset.id);
  if (!x) return;
  el.disabled = true;
  try { await api('saveVehicleModel', { id: x.id, category: x.category, make: x.make, model: x.model, is_active: !x.is_active }); } catch (e) { el.disabled = false; return toast(errMsg(e), 'err'); }
  await afterSave(['vehicle_models']);
  toast(x.is_active ? `${x.make} ${x.model} switched off.` : `${x.make} ${x.model} switched on.`, 'ok');
  render();
};
ACT['reset-login'] = async (el) => {
  const st = S.staff.find((x) => x.id === el.dataset.id);
  if (!st || !(await confirmBox(`Reset the login of <b>${esc(st.full_name)}</b>? Their current password stops working. They then choose <b>Create my login</b> with the same email (${esc(st.email)}) and set a new password. Their history stays.`, { ok: 'Reset login', danger: true }))) return;
  try { await api('resetLogin', { staff_id: st.id }); } catch (e) { return toast(errMsg(e), 'err'); }
  await afterSave(['staff']); toast(`${st.full_name} can now create a new login.`, 'ok'); render();
};
ACT['new-staff'] = () => staffForm();
ACT['edit-staff'] = (el) => staffForm(S.staff.find((s) => s.id === el.dataset.id));
ACT.backup = async (el) => {
  el.disabled = true;
  try {
    // the full records (with the original spreadsheet rows), so the backup keeps everything
    const [act, ev, all] = await Promise.all([api('activity', { limit: 20000 }), api('allFiles'), api('bootstrap', { parts: ['drivers', 'joining'], compact: true })]);
    const drivers = unpackRows(all.drivers), joining = unpackRows(all.joining);
    const j = (o) => Object.keys(o[0] || {}).filter((k) => typeof o[0][k] !== 'object' || o[0][k] === null || Array.isArray(o[0][k])).map((k) => [k, (r) => Array.isArray(r[k]) ? r[k].join(', ') : r[k]]);
    await exportWorkbook('Jugnoo Imphal DMS backup ' + todayIST(), [
      { name: 'Drivers', cols: DRIVER_EXPORT, rows: drivers },
      { name: 'Drivers (raw)', cols: j(drivers), rows: drivers },
      { name: 'Joining', cols: j(joining), rows: joining },
      { name: 'Bans', cols: j(S.bans), rows: S.bans },
      { name: 'Complaints', cols: j(S.complaints || []), rows: S.complaints || [] },
      { name: 'Files', cols: j(ev), rows: ev },
      { name: 'Unbans', cols: j(S.unbans), rows: S.unbans },
      { name: 'Staff', cols: j(S.staff), rows: S.staff },
      { name: 'Activity log', cols: [['at', (a) => a.at], ['actor', (a) => a.actor_name], ['action', (a) => a.action], ['record', (a) => a.entity_label], ['summary', (a) => a.summary], ['changes', (a) => a.changes ? JSON.stringify(a.changes) : '']], rows: act }
    ]);
    toast('Backup downloaded. All files stay safely in Google Drive.', 'ok');
  } catch (e) { toast(errMsg(e), 'err'); } finally { el.disabled = false; }
};
document.addEventListener('change', async (e) => {
  const c = e.target.closest('[data-setting]');
  if (!c || c.disabled) return;
  c.disabled = true; // one change at a time
  try { await api('updateSetting', { key: c.dataset.setting, value: c.checked }); } catch (err) { c.checked = !c.checked; return toast(errMsg(err), 'err'); } finally { c.disabled = false; }
  await afterSave(['settings']);
  toast('Setting saved.', 'ok');
});

// ---------------------------------------------------------------- photo search (Admins and Managers)
// Driver photo search (js/faces.js) and vehicle photo search (js/vehicles.js) and their tools
// are loaded only when one of these pages is opened.
const photoSearchAllowed = () => isManager();
const photoTabs = (on) => `<div class="chips ps-tabs"><a class="chip ${on === 'face' ? 'on' : ''}" href="#/photo-search">${ICON.person} Driver photo</a><a class="chip ${on === 'vehicle' ? 'on' : ''}" href="#/vehicle-search">${ICON.car} Vehicle photo</a></div>`;
const lazyScripts = {};
function lazyScript(src) {
  if (!lazyScripts[src]) {
    lazyScripts[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + '?v=' + APP_VERSION; s.onload = res; s.onerror = () => { delete lazyScripts[src]; rej(new Error('load')); }; document.head.appendChild(s); });
  }
  return lazyScripts[src];
}
function lazyPage(route, global, file, title) {
  return {
    html() {
      if (!photoSearchAllowed()) return `<div class="ph"><div><h1>${esc(title)}</h1></div></div><div class="note">${esc(title)} is only for Admins and Managers.</div>`;
      return window[global] ? window[global].page() : `<div class="loading" style="min-height:240px"><div><div class="spin"></div>Opening ${esc(title.toLowerCase())}…</div></div>`;
    },
    async after() {
      if (!photoSearchAllowed()) return;
      if (window[global]) return window[global].after();
      try { await lazyScript(file); } catch (_) {
        const p = $('#page'); if (p && S.page === route) p.innerHTML = `<div class="err">${esc(title)} could not be opened. Check the internet connection and try again.</div>`;
        return;
      }
      if (S.page === route && !modalStack.length) render();
    }
  };
}
const PHOTO_PAGE = lazyPage('photo-search', 'DMSFaces', 'js/faces.js', 'Driver photo search');
const VEHICLE_PAGE = lazyPage('vehicle-search', 'DMSVehicles', 'js/vehicles.js', 'Vehicle photo search');
