/* incidents.js: Ride Incident Management (missed and cancelled rides) and Customer Feedback Calls.
   The records load once after the first screen, stay only in this tab and are forgotten on sign-out.
   Push notifications are recorded here, not sent. */
'use strict';

const INC_TYPE = { driver_missed: ['Driver Missed Ride', 'red'], driver_cancelled: ['Driver Cancelled Ride', 'amber'], customer_cancelled: ['Customer Cancelled Ride', 'purple'], other: ['Other', 'outline'] };
const INC_REASON = {
  not_accepted: 'Driver did not accept the ride', no_reach: 'Driver accepted but did not reach pickup', no_response: 'Driver did not respond',
  cancelled_after_accept: 'Driver cancelled after accepting', pickup_far: 'Driver cancelled because pickup was too far', asked_cancel: 'Driver asked the customer to cancel', vehicle_problem: 'Driver\'s vehicle not working', vehicle_mismatch: 'Customer cancelled due to vehicle mismatch', driver_behaviour: 'Customer cancelled due to driver behaviour',
  extra_charges: 'Customer cancelled due to extra charges', driver_delay: 'Customer cancelled due to driver delay', no_pickup: 'Customer cancelled because driver did not reach pickup',
  booked_by_mistake: 'Customer booked by mistake', changed_plans: 'Customer changed plans', app_issue: 'App or technical issue', other: 'Other'
};
const INC_SERVICE = ['asked_cancel', 'vehicle_mismatch', 'driver_behaviour', 'extra_charges', 'driver_delay', 'no_pickup'];
const INC_STATUS = { new: ['New', 'blue'], pending_driver: ['Pending Driver Contact', 'amber'], pending_customer: ['Pending Customer Contact', 'amber'], investigating: ['Under Investigation', 'purple'],
  follow_up: ['Follow-up Required', 'red'], resolved: ['Resolved', 'green'], closed: ['Closed', 'grey'] };
const INC_ACT = { called_driver: 'Called Driver', called_customer: 'Called Customer', push_driver: 'Sent Push Notification to Driver', push_customer: 'Sent Push Notification to Customer',
  call_and_push: 'Both Call and Push Notification', investigation: 'Internal Investigation', other: 'Other', no_action: 'No Action Taken' };
const CALL_OUT = { answered: ['Answered', 'green'], no_answer: ['No Answer', 'amber'], busy: ['Busy', 'amber'], switched_off: ['Switched Off', 'grey'], unavailable: ['Number Unavailable', 'grey'], other: ['Other', 'outline'] };
const PUSH_TYPE = { warning: 'Warning', reminder: 'Reminder', information: 'Information', other: 'Other' };
const PUSH_STATUS = { sent: 'Sent (delivery not confirmed)', delivered: 'Delivery confirmed by the system', failed: 'Failed', unknown: 'Not known' };
const WHO = { driver: 'Driver', customer: 'Customer' };
const YN = { yes: 'Yes', no: 'No' };
const PROBLEM = { yes: 'Yes', no: 'No', investigate: 'Needs Investigation' };
const FB_CAT = { driver_behaviour: 'Driver Behaviour', vehicle_condition: 'Vehicle Condition', vehicle_mismatch: 'Vehicle Mismatch', pricing: 'Pricing / Extra Charges', punctuality: 'Driver Punctuality',
  pickup: 'Pickup Experience', app_issue: 'App Issue', ride_experience: 'Ride Experience', satisfaction: 'Customer Satisfaction', other: 'Other' };
const FB_RATE = { very_good: ['Very Good', 'green'], good: ['Good', 'green'], average: ['Average', 'amber'], poor: ['Poor', 'red'], very_poor: ['Very Poor', 'red'] };
const FB_STATUS = { pending: ['Pending', 'amber'], follow_up: ['Follow-up Required', 'red'], completed: ['Completed', 'green'] };
ICON.alert = '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/></svg>';
ICON.phone = '<svg viewBox="0 0 24 24"><path d="M6 3.5h3l1.6 4.2-2 1.5a12 12 0 0 0 6.2 6.2l1.5-2 4.2 1.6v3c0 1-.8 2-2 2C11 20 4 13 4 5.5c0-1.2 1-2 2-2z"/></svg>';

const lab = (m, k) => { const v = m[k]; return v ? (Array.isArray(v) ? v[0] : v) : ''; };
const mpill = (m, k) => (m[k] ? pill(m[k][0], m[k][1]) : '<span class="muted small">—</span>');
const opts = (m) => Object.entries(m).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]);
const pad4 = (n) => String(n).padStart(4, '0');
const incNo = (i) => 'INC-' + pad4(i.inc_no), fbNo = (f) => 'FB-' + pad4(f.fb_no);
const incOpen = (i) => i.status !== 'resolved' && i.status !== 'closed';
const incNeedsCall = (i) => incOpen(i) && i.contact_required === 'yes' && i.contacted !== 'yes';
const incOverdue = (i) => incOpen(i) && !!i.follow_up_date && i.follow_up_date <= todayIST();
const fbOpen = (f) => f.status !== 'completed';
const fbPoor = (f) => f.satisfaction === 'poor' || f.satisfaction === 'very_poor';
const dash = (v) => (v ? esc(v) : '<span class="muted small">—</span>');
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const nowTime = () => new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const telBtn = (m) => { const k = mobileKey(m); return k.length === 10 ? `<a class="btn sm" href="tel:+91${k}">${ICON.phone} Call</a>${waButton(k)}` : ''; };
const who2 = (name, sub) => `<b>${esc(name || '') || '<span class="muted">Not recorded</span>'}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
const kvHTML = (pairs) => `<dl class="kv">${pairs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="v" style="margin:0;white-space:pre-wrap">${v || '<span class="muted">—</span>'}</dd></div>`).join('')}</dl>`;

// ---------------------------------------------------------------- loading
const RC_KEYS = ['cases', 'case_links', 'case_remarks', 'case_warnings', 'case_notes']; // reckless.js
const CARE = { at: 0, loading: null, more: false, all: false, err: '' };
function forgetCare() { S.incidents = null; S.feedback = null; S.complaints = null; RC_KEYS.forEach((k) => { S[k] = null; }); rcMemo = null; rcDetail.clear(); Object.assign(RC_IMP, { rows: null, result: null, file: '' }); cmpDetail.clear(); Object.assign(CARE, { at: 0, loading: null, more: false, all: false, err: '', key: null }); }
function loadCare(force) {
  if (CARE.loading) return CARE.loading;
  if (S.incidents && !force && Date.now() - CARE.at < 60000) return Promise.resolve();
  const tk = Session.token, seq = S.syncSeq || 0;
  const run = api('careData', { all: CARE.all, have: S.incidents ? CARE.key : null }).then((d) => {
    if (!S.me || Session.token !== tk) return;
    if (d.same) { CARE.at = Date.now(); CARE.err = ''; return; } // nothing changed since the last time
    CARE.key = d.key || null;
    ['incidents', 'feedback', 'complaints'].concat(RC_KEYS).forEach((k) => putList(k, unpackRows(d[k]) || [], d.t || 0));
    CARE.at = (S.syncSeq || 0) === seq ? Date.now() : 0; // something was saved meanwhile: read once more
    CARE.more = !!d.more; CARE.err = '';
  }).catch((e) => { CARE.err = errMsg(e); }).finally(() => { if (CARE.loading === run) CARE.loading = null; careDrawn(); });
  CARE.loading = run;
  return run;
}
const CARE_PAGES = ['incidents', 'incident', 'feedback', 'complaints', 'customer-complaints', 'driver-complaints', 'complaint-reports', 'complaint', 'customer',
  'case', 'reckless', 'reckless-drivers', 'reckless-cases', 'reckless-warnings', 'reckless-bans', 'reckless-repeat', 'reckless-reports'];
// after new data: refresh what is on screen without disturbing an open form
function careDrawn() {
  if (!S.me) return;
  ['incidents', 'feedback', 'customer-complaints', 'driver-complaints', 'reckless-cases'].forEach((r) => { const a = $(`.nav a[href="#/${r}"]`), n = NAV.find((x) => x.r === r), c = n && n.count(); if (!a) return; $('.cnt', a)?.remove(); if (c) a.insertAdjacentHTML('beforeend', `<span class="cnt alert">${num(c)}</span>`); });
  if (S.page === 'dashboard') { const el = $('#dash-care'); if (el) el.innerHTML = careGroups(F('dashboard')); const t = $('#dash-todo'); if (t) t.innerHTML = dashTodo(); dashAllBtn(); }
  if (S.page === 'driver') { const el = $('#pro-care'), d = S.byId.get(S.profileId); if (el && d) el.innerHTML = careOfDriver(d); const cx = $('#pro-cmp'); if (cx && d) cx.innerHTML = cmpOfDriver(d); const rx = $('#pro-rc'); if (rx && d) rx.innerHTML = rcOfDriver(d); }
  if (CARE_PAGES.includes(S.page) && !modalStack.length) render();
}
// called after every screen: the first time in the background, later only on the pages that show these records
function careAfterRender() {
  const stale = !S.incidents ? !CARE.err : CARE_PAGES.concat('dashboard').includes(S.page) && Date.now() - CARE.at >= 60000;
  if (stale && !S.refreshing) loadCare();
}
const careWait = () => (CARE.err && !S.incidents ? `<div class="err">${esc(CARE.err)} <button class="btn sm" data-act="care-retry">Try again</button></div>` : '<div class="loading" style="min-height:240px"><div><div class="spin"></div>Loading…</div></div>');
ACT['care-retry'] = () => { CARE.err = ''; loadCare(true); render(); };
ACT['care-all'] = (el) => withBusy(el, 'Loading…', async () => { CARE.all = true; await loadCare(true); });
const careMore = () => (CARE.more ? '<div class="note" style="margin-bottom:12px">Showing the newest 3,000 records and everything still open. <button type="button" class="btn sm" data-act="care-all">Load older records</button></div>' : '');

// ---------------------------------------------------------------- date buttons (dashboard and lists)
const RANGES = [['', 'All dates'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days']];
function rangeOf(k) {
  const t = todayIST();
  if (!k) return ['', ''];
  if (k === 'today') return [t, t];
  if (k === 'yesterday') return [addDays(t, -1), addDays(t, -1)];
  return [addDays(t, 1 - Number(k)), t];
}
const rangeNow = (f) => { const r = RANGES.find(([k]) => { const [a, b] = rangeOf(k); return (f.from || '') === a && (f.to || '') === b; }); return r ? r[0] : 'custom'; };
const dateChips = (f) => `<div class="chips date-chips" role="group" aria-label="Dates">${RANGES.map(([k, l]) => `<button type="button" class="chip ${rangeNow(f) === k ? 'on' : ''}" data-act="range" data-r="${k}">${l}</button>`).join('')}${rangeNow(f) === 'custom' ? '<span class="chip on">Custom dates</span>' : ''}</div>`;
ACT.range = (el) => { const f = F(S.page), [a, b] = rangeOf(el.dataset.r); f.from = a; f.to = b; Object.values(S.ui).forEach((u) => { if (u && u.page) u.page = 0; }); render(); };
const datePart = (f) => (f.from ? '&from=' + f.from : '') + (f.to ? '&to=' + f.to : '');

// dashboard cards: [label, number, link, colour, alert]
function careGroups(f) {
  const L = !!S.incidents, q = datePart(f) + (f.cat ? '&cat=' + f.cat : '');
  const I = (S.incidents || []).filter((i) => inRange(i.incident_date, f.from, f.to) && (!f.cat || i.vehicle_category === f.cat) && (!f.staff || i.created_by === f.staff || i.assigned_to === f.staff));
  const B = (S.feedback || []).filter((b) => inRange(b.call_date, f.from, f.to) && (!f.cat || b.vehicle_category === f.cat) && (!f.staff || b.called_by === f.staff));
  const n = (list, fn) => (L ? list.filter(fn).length : null);
  return cmpDash(f) + dashGroup(['Ride incidents', [
    ['Total incidents', n(I, () => true), '#/incidents?tab=all' + q, 'var(--ink)'], ['Missed rides', n(I, (i) => i.incident_type === 'driver_missed'), '#/incidents?tab=driver_missed' + q, 'var(--red)'],
    ['Driver-cancelled rides', n(I, (i) => i.incident_type === 'driver_cancelled'), '#/incidents?tab=driver_cancelled' + q, 'var(--amber)'], ['Customer-cancelled rides', n(I, (i) => i.incident_type === 'customer_cancelled'), '#/incidents?tab=customer_cancelled' + q, 'var(--purple)'],
    ['Pending follow-ups', n(I, incOpen), '#/incidents?tab=pending' + q, 'var(--red)', true], ['Resolved incidents', n(I, (i) => !incOpen(i)), '#/incidents?tab=done' + q, 'var(--green)']]]) +
  dashGroup(['Customer feedback', [
    ['Total feedback calls', n(B, () => true), '#/feedback?tab=all' + q, 'var(--ink)'], ['Calls completed', n(B, (b) => b.status === 'completed'), '#/feedback?tab=completed' + q, 'var(--green)'],
    ['Calls pending', n(B, (b) => b.status === 'pending'), '#/feedback?tab=pending' + q, 'var(--amber)', true], ['Poor customer feedback', n(B, fbPoor), '#/feedback?tab=all&rate=bad' + q, 'var(--red)'],
    ['Follow-ups required', n(B, (b) => b.status === 'follow_up'), '#/feedback?tab=follow_up' + q, 'var(--red)', true]]]);
}

// ---------------------------------------------------------------- incidents: list
const INC_TABS = [['all', 'All Incidents', () => true], ['driver_missed', 'Missed Rides', (i) => i.incident_type === 'driver_missed'], ['driver_cancelled', 'Driver Cancelled', (i) => i.incident_type === 'driver_cancelled'],
  ['customer_cancelled', 'Customer Cancelled', (i) => i.incident_type === 'customer_cancelled'], ['pending', 'Pending Follow-ups', incOpen], ['done', 'Resolved', (i) => !incOpen(i)]];
const serialHit = (q, no) => /^(inc|fb)?[-\s]?0*\d{1,5}$/i.test((q || '').trim()) && Number(q.replace(/\D/g, '')) === no;
function filterIncidents(f) {
  const tab = INC_TABS.find((t) => t[0] === f.tab) || INC_TABS[0];
  return (S.incidents || []).filter((i) => tab[2](i) && (!f.type || i.incident_type === f.type) && (!f.reason || i.reason === f.reason) && (!f.st || i.status === f.st) && (!f.cat || i.vehicle_category === f.cat)
    && (!f.by || i.created_by === f.by) && (!f.asg || (f.asg === 'none' ? !i.assigned_to : i.assigned_to === f.asg)) && (!f.need || (f.need === 'call' ? incNeedsCall(i) : incOverdue(i)))
    && (!f.push || (f.push === 'yes') === (i.push_sent === 'yes')) && (!f.warn || (f.warn === 'yes') === (i.warning_given === 'yes'))
    && inRange(i.incident_date, f.from, f.to) && (serialHit(f.q, i.inc_no) || searchHit(f.q, incNo(i), i.ride_id, i.customer_name, i.customer_mobile, i.driver_name, i.driver_uid, i.driver_mobile)));
}
const staffOpts = () => S.staff.map((s) => [s.id, s.full_name]);
function pageIncidents() {
  const f = F('incidents');
  if (!f.tab) f.tab = 'all';
  const head = `<div class="ph"><div><h1>Ride Incident Management</h1><p>Missed and cancelled rides, with every call and notification on record.</p></div>
    <div class="actions">${S.incidents ? exportButtons('export-incidents') : ''}<button class="btn primary" data-act="new-incident">${ICON.plus} Add New Incident</button></div></div>`;
  if (!S.incidents) return head + careWait();
  S.redraw = () => { const el = $('#inc-table'); if (el) el.innerHTML = incidentsTable(); };
  const calls = S.incidents.filter(incNeedsCall).length, due = S.incidents.filter(incOverdue).length;
  return `${head}${careMore()}
  <div class="tabs">${INC_TABS.map(([k, l, fn]) => { const n = S.incidents.filter(fn).length; return `<button class="${f.tab === k ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${k}">${l}<span class="n ${k === 'pending' && n ? 'alert' : ''}">${num(n)}</span></button>`; }).join('')}</div>
  ${calls || due || f.need ? `<div class="chips"><button type="button" class="chip ${f.need === 'call' ? 'on' : ''}" data-act="set-f" data-k="need" data-v="${f.need === 'call' ? '' : 'call'}">Customers to call <span class="n">${num(calls)}</span></button><button type="button" class="chip ${f.need === 'due' ? 'on' : ''}" data-act="set-f" data-k="need" data-v="${f.need === 'due' ? '' : 'due'}">Follow-up date reached <span class="n">${num(due)}</span></button></div>` : ''}
  ${dateChips(f)}
  ${foldFilters(Object.assign({}, f, { tab: '' }), `${optSel('type', f.type, opts(INC_TYPE), 'Any type')}${optSel('reason', f.reason, opts(INC_REASON), 'Any reason')}${optSel('st', f.st, opts(INC_STATUS), 'Any status')}
    ${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('by', f.by, staffOpts(), 'Added by: anyone')}${optSel('asg', f.asg, [['none', 'Not assigned']].concat(staffOpts()), 'Assigned to: anyone')}${optSel('push', f.push, [['yes', 'Push sent'], ['no', 'Push not sent']], 'Push: any')}${optSel('warn', f.warn, [['yes', 'Warning given'], ['no', 'No warning']], 'Warning: any')}${dateRange(f, 'Date')}${clearBtn(Object.assign({}, f, { tab: '' }))}`,
    `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search ride ID, incident no., customer or driver" aria-label="Search incidents">`)}
  <div id="inc-table">${incidentsTable()}</div>`;
}
function incidentsTable() {
  return tableHTML('incidents', [
    { label: 'No.', cls: 'name', get: (i) => `<a class="dname mono" href="#/incident/${i.id}">${incNo(i)}</a><small>${esc(fmtDate(i.incident_date) || 'No date')}${i.incident_time ? ' · ' + fmtTime(i.incident_time) : ''}</small>`, sort: (i) => (i.incident_date || '') + (i.incident_time || '') + pad4(i.inc_no) },
    { label: 'Incident', cls: 'wrap p2', get: (i) => `${mpill(INC_TYPE, i.incident_type)}<span class="small" style="display:block;margin-top:3px">${esc(INC_REASON[i.reason] || '')}</span>`, sort: (i) => i.incident_type + i.reason },
    { label: 'Ride ID', get: (i) => `<span class="mono">${dash(i.ride_id)}</span>`, sort: (i) => i.ride_id },
    { label: 'Customer', cls: 'p2', get: (i) => who2(i.customer_name, i.customer_mobile), sort: (i) => norm(i.customer_name) },
    { label: 'Driver', cls: 'p2', get: (i) => who2(i.driver_name, [i.driver_uid && 'ID ' + i.driver_uid, i.vehicle_category && CAT[i.vehicle_category]].filter(Boolean).join(' · ')), sort: (i) => norm(i.driver_name) },
    { label: 'Last action and push', cls: 'p2', get: (i) => `${i.last_action ? `<span class="small">${esc(INC_ACT[i.last_action])}</span><small>${i.last_action_by ? esc(i.last_action_by) + ' · ' : ''}${plural(i.action_count, 'action')}</small>` : '<span class="muted small">No action yet</span>'}<span class="inc-pw">${i.push_sent === 'yes' ? pill('Push sent', 'blue') : i.push_sent === 'no' ? pill('Push not sent', 'outline') : ''}${i.warning_given === 'yes' ? pill('Warning', 'red') : ''}</span>`, sort: (i) => i.last_action_at },
    { label: 'Follow-up', cls: 'p2', get: (i) => `<span class="small">${i.follow_up_date ? esc(fmtDate(i.follow_up_date)) : '<span class="muted">—</span>'}</span>${incOverdue(i) ? pill('Due', 'red') : ''}<small>${esc(i.assigned_to_name || '')}</small>`, sort: (i) => i.follow_up_date },
    { label: 'Status', cls: 'p2', get: (i) => `${mpill(INC_STATUS, i.status)}${incNeedsCall(i) && i.status !== 'pending_customer' ? '<br>' + pill('Call customer', 'amber') : ''}`, sort: (i) => Object.keys(INC_STATUS).indexOf(i.status) }
  ], filterIncidents(F('incidents')), { rowAttrs: (i) => `class="click" data-act="go" data-href="#/incident/${i.id}"`, empty: S.incidents.length ? 'No incidents match these filters.' : 'No incidents recorded yet. Press "Add New Incident" to record the first one.', cards: true, pageSize: 25, sizes: [25, 50] });
}
ACT['new-incident'] = () => incidentForm();
ACT['export-incidents'] = (el) => exportRows('Ride incidents', [
  ['Incident No', incNo], ['Ride ID', (i) => i.ride_id], ['Incident Date', (i) => i.incident_date], ['Incident Time', (i) => i.incident_time], ['Incident Type', (i) => lab(INC_TYPE, i.incident_type)], ['Reason', (i) => INC_REASON[i.reason]],
  ['Description', (i) => i.description], ['Customer Name', (i) => i.customer_name], ['Customer Phone', (i) => i.customer_mobile], ['Driver Name', (i) => i.driver_name], ['Driver ID', (i) => i.driver_uid], ['Driver Phone', (i) => i.driver_mobile],
  ['Vehicle Category', (i) => CAT[i.vehicle_category]], ['Vehicle Details', (i) => i.vehicle_details], ['Status', (i) => lab(INC_STATUS, i.status)], ['Customer Contact Required', (i) => lab({ yes: 'Yes', no: 'No' }, i.contact_required)],
  ['Customer Contacted', (i) => lab({ yes: 'Yes', no: 'No' }, i.contacted)], ['Customer Calls', (i) => i.customer_calls], ['Actual Customer Feedback', (i) => i.customer_feedback], ['Problem Confirmed', (i) => PROBLEM[i.problem_confirmed]],
  ['Investigation Details', (i) => i.investigation], ['Further Action Required', (i) => i.further_action], ['Assigned Admin', (i) => i.assigned_to_name], ['Follow-up Date', (i) => i.follow_up_date], ['Final Remarks', (i) => i.final_remarks],
  ['Rider Called', (i) => YN[i.driver_called]], ['Push Notification Sent', (i) => YN[i.push_sent]], ['Push Notification Message', (i) => i.push_message], ['Rider Response', (i) => i.driver_response], ['Warning Given', (i) => YN[i.warning_given]],
  ['Actions Recorded', (i) => i.action_count], ['Last Action', (i) => INC_ACT[i.last_action]], ['Last Action By', (i) => i.last_action_by], ['Feedback Calls', (i) => i.feedback_count], ['Added By', (i) => i.created_by_name], ['Added At', (i) => fmtDateTime(i.created_at)],
  ['Closed By', (i) => i.closed_by_name]], filterIncidents(F('incidents')), el.dataset.fmt);

// ---------------------------------------------------------------- one incident
function pageIncident(id) {
  if (!S.incidents) return careWait();
  const i = S.incidents.find((x) => x.id === id);
  if (!i) return `<div class="empty"><h2>Incident not found</h2><p>${CARE.more ? 'It may be an older record. <button class="btn sm" data-act="care-all">Load older records</button>' : ''} <a href="#/incidents">Back to incidents</a></p></div>`;
  const d = i.driver_id && S.byId.get(i.driver_id), fbs = S.feedback.filter((f) => f.incident_id === id).slice().reverse(), closed = i.status === 'closed';
  const near = S.incidents.filter((x) => x.id !== id && ((i.driver_uid && x.driver_uid === i.driver_uid) || (i.customer_mobile && x.customer_mobile === i.customer_mobile)));
  return `<p class="small" style="margin:0 0 8px"><a href="#/incidents">← All incidents</a></p>
  <div class="ph"><div><h1><span class="mono">${incNo(i)}</span> · ${esc(lab(INC_TYPE, i.incident_type))}</h1><p>${esc(INC_REASON[i.reason])}</p><div class="badges" style="margin-top:8px">${mpill(INC_STATUS, i.status)} ${incNeedsCall(i) ? pill('Customer follow-up required', 'amber') : ''} ${incOverdue(i) ? pill('Follow-up date reached', 'red') : ''}</div></div>
    <div class="actions">${closed ? (isManager() ? `<button class="btn primary" data-act="inc-case" data-id="${id}">Reopen incident</button>` : '<span class="small muted">Closed. An Admin or Manager can reopen it.</span>')
    : `<button class="btn primary" data-act="inc-action" data-id="${id}">${ICON.plus} Record action</button><button class="btn" data-act="inc-feedback" data-id="${id}">${ICON.phone} Add feedback call</button><button class="btn" data-act="inc-case" data-id="${id}">Update status</button><button class="btn" data-act="inc-edit" data-id="${id}">${ICON.edit} Edit</button>`}</div></div>
  <div class="grid g3">
    <div class="card"><div class="card-h"><h2>Ride</h2></div><div class="card-b">${kvHTML([['Ride ID', esc(i.ride_id)], ['Date and time', esc(fmtDate(i.incident_date) || 'Not recorded') + (i.incident_time ? ', ' + fmtTime(i.incident_time) : '')], ['Vehicle category', esc(CAT[i.vehicle_category])], ['Vehicle details', esc(i.vehicle_details)], ['Description', esc(i.description)], ['Added by', `${esc(i.created_by_name || 'Imported')} · ${esc(fmtDateTime(i.created_at))}`]])}</div></div>
    <div class="card"><div class="card-h"><h2>Customer</h2><span class="actions">${telBtn(i.customer_mobile)}</span></div><div class="card-b">${kvHTML([['Name', esc(i.customer_name)], ['Phone', esc(i.customer_mobile)], ['Contact required', lab({ yes: 'Yes', no: 'No' }, i.contact_required)], ['Contacted', lab({ yes: 'Yes', no: 'No' }, i.contacted)], ['Calls made', String(i.customer_calls || 0)], ['Actual feedback', esc(i.customer_feedback)]])}</div></div>
    <div class="card"><div class="card-h"><h2>Driver</h2><span class="actions">${telBtn(i.driver_mobile)}</span></div><div class="card-b">${kvHTML([['Name', d ? `<a href="#/driver/${d.id}">${esc(i.driver_name)}</a>` : esc(i.driver_name)], ['Driver ID', esc(i.driver_uid)], ['Phone', esc(i.driver_mobile)], ['Other incidents of this driver', i.driver_uid ? String(near.filter((x) => x.driver_uid === i.driver_uid).length) : '']])}${d ? driverBanBadge(d) : i.driver_uid || i.driver_name ? '<p class="small muted" style="margin:10px 0 0">Not found in the Driver Database by Driver ID.</p>' : ''}</div></div>
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><h2>Call, push notification and warning</h2></div><div class="card-b">${kvHTML([['Rider called', YN[i.driver_called]], ['Push notification sent', YN[i.push_sent]], ['Warning given', YN[i.warning_given]], ['Rider response', esc(i.driver_response)]])}
    ${i.push_sent === 'yes' ? `<div class="small muted" style="margin-top:14px">Push notification message</div>${i.push_message ? `<blockquote class="push">${esc(i.push_message)}</blockquote>` : '<div class="muted">Not recorded</div>'}` : ''}</div></div>
  <div class="card" style="margin-top:14px"><div class="card-h"><h2>Investigation and outcome</h2></div><div class="card-b">${kvHTML([['Problem confirmed', PROBLEM[i.problem_confirmed]], ['Assigned admin', esc(i.assigned_to_name)], ['Follow-up date', esc(fmtDate(i.follow_up_date))], ['Investigation details', esc(i.investigation)], ['Further action required', esc(i.further_action)], ['Final remarks', esc(i.final_remarks)], ...(i.closed_at ? [['Closed', `${esc(i.closed_by_name)} · ${esc(fmtDateTime(i.closed_at))}`]] : [])])}</div></div>
  <div class="sec-title"><h2>Action history</h2>${closed ? '' : `<button class="btn sm" data-act="inc-action" data-id="${id}">${ICON.plus} Record action</button>`}</div>
  <div class="card"><div class="card-b" id="inc-actions"><div class="muted small">Loading…</div></div></div>
  <div class="sec-title"><h2>Customer feedback calls (${fbs.length})</h2>${closed ? '' : `<button class="btn sm" data-act="inc-feedback" data-id="${id}">${ICON.plus} Add feedback call</button>`}</div>
  ${fbs.length ? fbs.map(fbCard).join('') : '<div class="note">No feedback call linked to this incident yet.</div>'}
  ${rcInRecord('ride', i)}
  ${near.length ? `<div class="sec-title"><h2>Other incidents of this driver or customer (${near.length})</h2></div>${careMini(near)}` : ''}
  <details class="card" style="margin-top:18px"><summary class="card-h" style="cursor:pointer"><h2>Change history</h2><span class="small muted">Show / hide</span></summary><div class="card-b" id="inc-log"></div></details>`;
}
const pushCls = { delivered: 'green', failed: 'red', sent: 'blue', unknown: 'outline' };
function actionItem(a) {
  const call = a.called_person ? `<div>${a.call_outcome ? mpill(CALL_OUT, a.call_outcome) : ''} <span class="small muted">Called ${WHO[a.called_person].toLowerCase()}</span>${a.response ? `<div class="act-text">${esc(a.response)}</div>` : ''}</div>` : '';
  const push = a.push_to ? `<div>${pill((PUSH_TYPE[a.push_type] ? PUSH_TYPE[a.push_type] + ' notification to ' : 'Notification to ') + WHO[a.push_to].toLowerCase(), 'blue')} ${pill(PUSH_STATUS[a.push_status] || '', pushCls[a.push_status] || 'outline')}${a.push_message ? `<blockquote class="push">${esc(a.push_message)}</blockquote>` : '<div class="small muted">Message not recorded</div>'}</div>` : '';
  return `<li><span class="when">${esc(fmtDate(a.action_date) || 'No date')}${a.action_time ? '<br><b>' + fmtTime(a.action_time) + '</b>' : ''}</span><div><b>${esc(INC_ACT[a.action_type])}</b> <span class="muted">· ${esc(a.done_by_name || 'imported')}${a.created_by !== a.done_by ? ` (entered by ${esc(a.created_by_name || '')})` : ''}</span>${call}${push}
    ${a.remarks ? `<div class="act-text">${esc(a.remarks)}</div>` : ''}${a.further_action ? `<div class="small"><b>Further action required:</b> ${esc(a.further_action)}</div>` : ''}</div></li>`;
}
async function afterIncident() {
  const id = S.route.id, box = $('#inc-actions');
  if (!box) return;
  let h;
  try { h = await api('careHistory', { id }); } catch (e) { box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  if (S.route.id !== id || !$('#inc-actions')) return;
  $('#inc-actions').innerHTML = h.actions.length ? `<ul class="timeline inc-tl">${h.actions.map(actionItem).join('')}</ul>` : '<div class="muted">No action recorded yet.</div>';
  $('#inc-log').innerHTML = changeLog(h.history);
}
// who changed what, with the earlier and the new value
function changeLog(rows) {
  if (!rows.length) return '<div class="muted">No changes yet.</div>';
  return `<ul class="timeline">${rows.map((a) => `<li><span class="when">${esc(fmtDateTime(a.at))}</span><div><b>${esc(a.actor_name)}</b> · ${esc(ACTION_LABEL[a.action] || a.action)}<div class="small muted" style="white-space:pre-wrap">${esc(a.summary || '')}</div>
    ${a.changes && /updated$/.test(a.action) ? `<div class="small">${Object.entries(a.changes).map(([k, v]) => `${esc(k.replace(/_/g, ' '))}: <s class="muted">${esc(v[0] ?? 'blank')}</s> → ${esc(v[1] ?? 'blank')}`).join('<br>')}</div>` : ''}</div></li>`).join('')}</ul>`;
}
const careMini = (list) => tableHTML('care-mini', [
  { label: 'Incident', cls: 'name', get: (i) => `<a class="dname mono" href="#/incident/${i.id}">${incNo(i)}</a><small>${esc(fmtDate(i.incident_date) || 'No date')}</small>`, nosort: true },
  { label: 'Type', cls: 'wrap p2', get: (i) => `${esc(lab(INC_TYPE, i.incident_type))}<small class="muted" style="display:block">${esc(INC_REASON[i.reason])}</small>`, nosort: true },
  { label: 'Driver', get: (i) => dash(i.driver_name), nosort: true }, { label: 'Customer', get: (i) => dash(i.customer_name || i.customer_mobile), nosort: true },
  { label: 'Status', get: (i) => mpill(INC_STATUS, i.status), nosort: true }], list, { cards: true, pageSize: 10, rowAttrs: (i) => `class="click" data-act="go" data-href="#/incident/${i.id}"` });
// on the driver profile
function careOfDriver(d) {
  if (!S.incidents) return '<div class="note">Loading…</div>';
  const mine = (x) => x.driver_id === d.id || (d.driver_uid && x.driver_uid === d.driver_uid), I = S.incidents.filter(mine), B = S.feedback.filter(mine);
  return `${I.length ? careMini(I) : '<div class="note">No missed or cancelled ride recorded for this driver.</div>'}${B.length ? `<div class="sec-title"><h3>Customer feedback (${B.length})</h3></div>${B.slice(0, 10).map(fbCard).join('')}` : ''}`;
}

// ---------------------------------------------------------------- incident form
const incById = (id) => (S.incidents || []).find((x) => x.id === id);
ACT['inc-edit'] = (el) => incidentForm(incById(el.dataset.id));
ACT['inc-action'] = (el) => actionForm(incById(el.dataset.id));
ACT['inc-case'] = (el) => caseForm(incById(el.dataset.id));
ACT['inc-feedback'] = (el) => feedbackForm(null, incById(el.dataset.id));
const formRow = (fd, keys) => Object.fromEntries(keys.filter((k) => k in fd).map((k) => { const v = String(fd[k] ?? '').trim(); return [k, v === '' ? null : v]; }));
const changedOnly = (row, old) => Object.fromEntries(Object.entries(row).filter(([k, v]) => (old[k] ?? null) !== v));
const RIDE_KEYS = ['ride_id', 'customer_name', 'customer_mobile', 'driver_name', 'driver_uid', 'driver_mobile', 'vehicle_category'];
// the ride, customer and driver part, the same in both forms
function rideFields(v, req) {
  const r = (k) => ({ req: req.includes(k) });
  return `<div class="f full"><span class="lab">Find the driver (fills in the driver details)</span><div data-pick></div></div>
    ${field('Ride ID', `<input name="ride_id" value="${val(v.ride_id)}" autocomplete="off" inputmode="numeric" maxlength="60">`, r('ride_id'))}
    ${field('Vehicle category', selectHTML('vehicle_category', catOptions(), v.vehicle_category, { blank: 'Not known' }))}
    <div class="full" data-ride></div>
    ${field('Customer name', `<input name="customer_name" value="${val(v.customer_name)}" autocomplete="off" maxlength="120">`, r('customer_name'))}
    ${field('Customer phone number', `<input name="customer_mobile" value="${val(v.customer_mobile)}" autocomplete="off" inputmode="tel" maxlength="20">`, r('customer_mobile'))}
    ${field('Driver name', `<input name="driver_name" value="${val(v.driver_name)}" autocomplete="off" maxlength="120">`, r('driver_name'))}
    ${field('Driver ID', `<input name="driver_uid" value="${val(v.driver_uid)}" autocomplete="off" inputmode="numeric" maxlength="40">`, r('driver_uid'))}
    ${field('Driver phone number', `<input name="driver_mobile" value="${val(v.driver_mobile)}" autocomplete="off" inputmode="tel" maxlength="20">`)}`;
}
// driver picker, Driver ID look-up, and a Ride ID that was recorded before
function bindRide(form, self, onChange) {
  const fillDriver = (d) => { form.driver_name.value = d.full_name; form.driver_uid.value = d.driver_uid || ''; form.driver_mobile.value = d.mobile || ''; form.vehicle_category.value = d.category || ''; if (form.vehicle_details && !form.vehicle_details.value) form.vehicle_details.value = [d.vehicle_reg_no, makeModel(d), d.vehicle_colour].filter(Boolean).join(' · '); onChange && onChange(); };
  const pick = form.querySelector('[data-pick]');
  mountPicker(pick, (d) => { pick.querySelector('input').value = ''; fillDriver(d); });
  form.driver_uid.addEventListener('change', () => { const u = form.driver_uid.value.trim().toLowerCase(), d = u && S.drivers.find((x) => x.driver_uid && x.driver_uid.toLowerCase() === u); if (d) fillDriver(d); });
  const box = form.querySelector('[data-ride]');
  const ride = () => {
    const q = form.ride_id.value.trim().toLowerCase();
    const hit = q && (S.incidents || []).concat(S.feedback || []).find((x) => x.id !== self && x.ride_id && x.ride_id.toLowerCase() === q);
    box.innerHTML = hit ? `<div class="banner amber" style="margin:0"><span>This ride is already recorded in <a href="#/${hit.inc_no && hit.incident_type ? 'incident/' + hit.id : 'feedback'}" data-close><b>${hit.incident_type ? incNo(hit) : fbNo(hit)}</b></a>.</span><button type="button" class="btn sm" data-fill>Fill in its details</button></div>` : '';
    const b = box.querySelector('[data-fill]');
    if (b) b.onclick = () => { RIDE_KEYS.slice(1).forEach((k) => { if (!form[k].value) form[k].value = hit[k] || ''; }); if (form.ride_date && !form.ride_date.value) form.ride_date.value = hit.incident_date || hit.ride_date || ''; b.remove(); onChange && onChange(); };
  };
  form.ride_id.addEventListener('input', ride);
  form.addEventListener('input', () => onChange && onChange());
}
const blankNames = (row, m) => Object.entries(m).filter(([k]) => !row[k]).map(([, l]) => l);

function incidentForm(i) {
  const isNew = !i, v = i || { incident_date: todayIST(), incident_time: nowTime(), incident_type: '', reason: '' }, newId = uid(), dated = isNew || !!i.incident_date;
  const m = openModal({ title: isNew ? 'Add New Incident' : 'Edit ' + incNo(i), wide: true, body: `<form class="form" novalidate>
    ${field('Incident type', selectHTML('incident_type', opts(INC_TYPE), v.incident_type, { req: true, blank: 'Choose' }), { req: true })}
    ${field('Reason', selectHTML('reason', opts(INC_REASON), v.reason, { req: true, blank: 'Choose' }), { req: true })}
    ${field('Incident date', `<input type="date" name="incident_date" ${dated ? 'required' : ''} max="${todayIST()}" value="${val(v.incident_date)}">`, { req: dated })}
    ${field('Incident time', `<input type="time" name="incident_time" value="${val(v.incident_time)}">`)}
    ${rideFields(v, [])}
    ${field('Vehicle details', `<input name="vehicle_details" value="${val(v.vehicle_details)}" maxlength="200" placeholder="e.g. MN01AB1234 · white Alto">`)}
    ${field('Description', `<textarea name="description" maxlength="4000" placeholder="Anything else that happened">${val(v.description)}</textarea>`, { full: true })}
    <div class="fieldset">Call, push notification and warning</div>
    ${field('Rider called', selectHTML('driver_called', YES_NO, v.driver_called, { blank: 'Not recorded' }))}
    ${field('Push notification sent', selectHTML('push_sent', YES_NO, v.push_sent, { blank: 'Not recorded' }), { hint: 'Send it from the Jugnoo panel first. It is recorded here, not sent from here.' })}
    <div class="full hidden" data-pushmsg>${field('Push notification message', `<textarea name="push_message" maxlength="4000" rows="4" placeholder="Paste the message exactly as you sent it">${val(v.push_message)}</textarea>`, { req: isNew || !!v.push_message || v.push_sent !== 'yes' })}</div>
    ${field('Rider response', `<textarea name="driver_response" maxlength="4000" rows="2" placeholder="What did the rider say?">${val(v.driver_response)}</textarea>`)}
    ${field('Warning given', selectHTML('warning_given', YES_NO, v.warning_given, { blank: 'Not recorded' }))}
    ${isNew ? '<div class="fieldset">Follow-up</div>' : ''}
    ${isNew ? `<div class="full hidden" data-cust><div class="note" style="margin-bottom:10px">This reason may point to a service problem. Call the customer before deciding who was at fault.</div></div>
    ${field('Customer follow-up required', selectHTML('contact_required', YES_NO, '', { blank: 'Not decided' }), { hint: 'Yes puts it in the list of customers to call.' })}
    ${field('Assigned admin', selectHTML('assigned_to', staffOptions(), '', { blank: 'Not assigned' }))}
    ${field('Follow-up date', '<input type="date" name="follow_up_date">')}` : ''}
  </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Save incident' : 'Save changes'}</button>` });
  const form = m.el.querySelector('form');
  bindRide(form, i && i.id);
  const pushed = () => { const y = form.push_sent.value === 'yes'; form.querySelector('[data-pushmsg]').classList.toggle('hidden', !y); form.push_message.required = y && (isNew || !!v.push_message || v.push_sent !== 'yes'); };
  form.push_sent.addEventListener('change', pushed); pushed();
  if (isNew) {
    const upd = () => { const svc = form.incident_type.value === 'customer_cancelled' && INC_SERVICE.includes(form.reason.value); m.el.querySelector('[data-cust]').classList.toggle('hidden', !svc); if (form.incident_type.value === 'customer_cancelled') form.contact_required.value = svc ? 'yes' : 'no'; };
    form.incident_type.addEventListener('change', upd); form.reason.addEventListener('change', upd);
  }
  bindForm(m, async (fd) => {
    let row = formRow(fd, ['incident_type', 'reason', 'incident_date', 'incident_time', 'vehicle_details', 'description', 'contact_required', 'assigned_to', 'follow_up_date', 'driver_called', 'push_sent', 'push_message', 'driver_response', 'warning_given'].concat(RIDE_KEYS));
    if (!isNew) {
      row = changedOnly(row, i);
      if (!Object.keys(row).length) return true;
      if (!(await saveEdit('saveIncident', { id: i.id, row }, i))) return false;
      toast('Changes saved.', 'ok'); render(); return true;
    }
    const miss = blankNames(row, { ride_id: 'Ride ID', customer_mobile: 'customer phone number', driver_uid: 'Driver ID' });
    if (miss.length && !(await confirmBox(`Not filled in: <b>${miss.join(', ')}</b>. Save anyway? You can add it later.`, { ok: 'Save anyway' }))) return false;
    let r;
    try { r = await api('saveIncident', { new_id: newId, row }); } catch (e) {
      if (e.code !== 'dup_ride') throw e;
      const c = await chooseBox('This ride already has an incident', `<b>${esc(e.info.label)}</b> (${esc(e.info.status)}) is already recorded for this ride. Usually it is better to add an action there.`, [['open', 'Open that incident', 'primary'], ['add', 'Save another one']]);
      if (c === 'open') { location.hash = '#/incident/' + e.info.id; return true; }
      if (c !== 'add') return false;
      r = await api('saveIncident', { new_id: newId, same_ride_ok: true, row });
    }
    toast(`Incident INC-${pad4(r.inc_no)} saved.`, 'ok');
    if (!S.incidents) await loadCare(true);
    location.hash = '#/incident/' + r.id;
  });
}
// a question with more than two answers; resolves to the chosen key or null
function chooseBox(title, message, choices) {
  return new Promise((res) => {
    let got = null;
    const m = openModal({ title, body: `<div>${message}</div>`, footer: `<button class="btn" data-close>Go back</button>${choices.map(([k, l, c]) => `<button class="btn ${c || ''}" type="button" data-ch="${k}">${esc(l)}</button>`).join('')}`, onClose: () => res(got) });
    m.el.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { got = b.dataset.ch; m.close(); }; });
  });
}

function actionForm(i) {
  if (!i) return;
  const newId = uid(), who = [['driver', 'Driver'], ['customer', 'Customer']];
  const m = openModal({ title: 'Record action – ' + incNo(i), wide: true, body: `<form class="form" novalidate>
    ${field('Action', selectHTML('action_type', opts(INC_ACT), i.status === 'pending_customer' ? 'called_customer' : 'called_driver', { req: true }), { req: true, full: true })}
    ${field('Done by', selectHTML('done_by', staffOptions(), S.me.staff_id, { req: true }), { req: true })}
    <div class="two">${field('Date', `<input type="date" name="action_date" required max="${todayIST()}" value="${todayIST()}">`, { req: true })}${field('Time', `<input type="time" name="action_time" required value="${nowTime()}">`, { req: true })}</div>
    <div class="fieldset" data-call>Call</div>
    <div data-call data-both>${field('Called person', selectHTML('called_person', who, 'driver'), { req: true })}</div>
    <div data-call>${field('Call outcome', selectHTML('call_outcome', opts(CALL_OUT), '', { blank: 'Choose' }), { req: true })}</div>
    <div data-call class="full">${field('Response / conversation details', '<textarea name="response" maxlength="4000" placeholder="What did they say?"></textarea>')}</div>
    <div class="fieldset" data-push>Push notification</div>
    <div class="full note" data-push>This records a notification you already sent from the Jugnoo panel. It is not sent from here.</div>
    <div data-push data-both>${field('Notification recipient', selectHTML('push_to', who, 'driver'), { req: true })}</div>
    <div data-push>${field('Notification type', selectHTML('push_type', opts(PUSH_TYPE), 'warning'), { req: true })}</div>
    <div data-push class="full">${field('Exact push notification message', '<textarea name="push_message" maxlength="4000" rows="4" placeholder="Paste the full message exactly as it was sent"></textarea>', { req: true })}</div>
    <div data-push>${field('Notification status', selectHTML('push_status', opts(PUSH_STATUS), 'sent'), { hint: 'Choose "Delivery confirmed" only if the system showed it.' })}</div>
    <div class="full" data-warn>${field('Warning given to the rider', selectHTML('warning_given', YES_NO, '', { blank: i.warning_given ? 'Keep: ' + YN[i.warning_given] : 'Not recorded' }))}</div>
    <div class="fieldset">Next step</div>
    ${field('Further action required', '<input name="further_action" maxlength="500">', { full: true })}
    ${field('Remarks', '<textarea name="remarks" maxlength="4000"></textarea>', { full: true })}
    ${field('Incident status', selectHTML('status', opts(INC_STATUS).filter(([k]) => k !== i.status && (k !== 'closed' || isManager())), '', { blank: `Keep: ${lab(INC_STATUS, i.status)}` }), { hint: 'A call by itself never resolves an incident.' })}
    ${field('Next follow-up date', `<input type="date" name="follow_up_date" value="${val(i.follow_up_date)}">`)}
    <div class="full hidden" data-final>${field('Final remarks', `<textarea name="final_remarks" maxlength="4000">${val(i.final_remarks)}</textarea>`, { req: true })}</div>
  </form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save action</button>' });
  const form = m.el.querySelector('form');
  const upd = () => {
    const t = form.action_type.value, both = t === 'call_and_push', call = both || t.startsWith('called'), push = both || t.startsWith('push');
    form.querySelectorAll('[data-call]').forEach((e) => e.classList.toggle('hidden', !call || ('both' in e.dataset && !both)));
    form.querySelectorAll('[data-push]').forEach((e) => e.classList.toggle('hidden', !push || ('both' in e.dataset && !both)));
    form.call_outcome.required = call; form.push_message.required = push;
    form.remarks.required = t === 'investigation' || t === 'other';
    const fin = form.status.value === 'resolved' || form.status.value === 'closed';
    form.querySelector('[data-final]').classList.toggle('hidden', !fin); form.final_remarks.required = fin; form.final_remarks.disabled = !fin;
  };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    const row = formRow(fd, ['action_type', 'done_by', 'action_date', 'action_time', 'called_person', 'call_outcome', 'response', 'push_to', 'push_type', 'push_message', 'push_status', 'warning_given', 'further_action', 'remarks', 'status', 'follow_up_date', 'final_remarks']);
    if (row.follow_up_date === (i.follow_up_date || null)) delete row.follow_up_date;
    await api('addIncidentAction', { incident_id: i.id, new_id: newId, row });
    toast('Action saved in the history.', 'ok'); render();
  });
}

function caseForm(i) {
  if (!i) return;
  const closed = i.status === 'closed', done = !incOpen(i);
  const list = opts(INC_STATUS).filter(([k]) => k === i.status || (isManager() ? true : !done && k !== 'closed'));
  const m = openModal({ title: (closed ? 'Reopen ' : 'Update ') + incNo(i), wide: true, body: `<form class="form" novalidate>
    ${field('Incident status', selectHTML('status', closed ? list.filter(([k]) => INC_STATUS[k] && k !== 'closed' && k !== 'resolved') : list, closed ? 'follow_up' : i.status, { req: true }), { req: true, hint: isManager() ? '' : 'An Admin or Manager closes or reopens incidents.' })}
    ${field('Assigned admin', selectHTML('assigned_to', staffOptions(i.assigned_to), i.assigned_to, { blank: 'Not assigned' }))}
    <div class="full hidden" data-reopen>${field('Why is it reopened?', '<input name="note" maxlength="300">', { req: true })}</div>
    ${field('Customer contact required', selectHTML('contact_required', YES_NO, i.contact_required, { blank: 'Not decided' }))}
    ${field('Customer contacted', selectHTML('contacted', YES_NO, i.contacted, { blank: 'Not recorded' }))}
    ${field('Problem confirmed', selectHTML('problem_confirmed', opts(PROBLEM), i.problem_confirmed, { blank: 'Not decided' }))}
    ${field('Follow-up date', `<input type="date" name="follow_up_date" value="${val(i.follow_up_date)}">`)}
    ${field('Actual customer feedback', `<textarea name="customer_feedback" maxlength="4000">${val(i.customer_feedback)}</textarea>`, { full: true })}
    ${field('Investigation details', `<textarea name="investigation" maxlength="4000">${val(i.investigation)}</textarea>`, { full: true })}
    ${field('Further action required', `<textarea name="further_action" maxlength="4000">${val(i.further_action)}</textarea>`, { full: true })}
    ${field('Final remarks', `<textarea name="final_remarks" maxlength="4000">${val(i.final_remarks)}</textarea>`, { full: true, hint: 'Needed before an incident is Resolved or Closed.' })}
  </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${closed ? 'Reopen' : 'Save'}</button>` });
  const form = m.el.querySelector('form');
  const upd = () => { const s = form.status.value, re = done && s !== 'resolved' && s !== 'closed'; form.querySelector('[data-reopen]').classList.toggle('hidden', !re); form.note.required = re; form.final_remarks.required = s === 'resolved' || s === 'closed'; };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    const row = changedOnly(formRow(fd, ['status', 'assigned_to', 'contact_required', 'contacted', 'problem_confirmed', 'follow_up_date', 'customer_feedback', 'investigation', 'further_action', 'final_remarks']), i);
    if (!Object.keys(row).length) return true;
    if (row.status === 'closed' && !(await confirmBox(`Close <b>${incNo(i)}</b>? Confirm that no further action is needed.${incNeedsCall(Object.assign({}, i, row, { status: 'new' })) ? '<br><br>The customer has not been contacted yet.' : ''}`, { ok: 'Close incident', title: 'Close incident' }))) return false;
    if (!(await saveEdit('saveIncident', { id: i.id, note: (fd.note || '').trim() || null, row }, i))) return false;
    toast(row.status === 'closed' ? 'Incident closed.' : done && row.status ? 'Incident reopened.' : 'Changes saved.', 'ok'); render();
  });
}

// ---------------------------------------------------------------- customer feedback calls
const FB_TABS = [['all', 'All Feedback', () => true], ['pending', 'Pending Calls', (f) => f.status === 'pending'], ['follow_up', 'Follow-up Required', (f) => f.status === 'follow_up'], ['completed', 'Completed', (f) => f.status === 'completed']];
function filterFeedback(f) {
  const tab = FB_TABS.find((t) => t[0] === f.tab) || FB_TABS[0];
  return (S.feedback || []).filter((b) => tab[2](b) && (!f.fcat || b.feedback_category === f.fcat) && (!f.rate || (f.rate === 'bad' ? fbPoor(b) : b.satisfaction === f.rate)) && (!f.out || b.call_outcome === f.out) && (!f.by || b.called_by === f.by)
    && (!f.cat || b.vehicle_category === f.cat) && inRange(b.call_date, f.from, f.to) && (serialHit(f.q, b.fb_no) || searchHit(f.q, fbNo(b), b.customer_name, b.customer_mobile, b.driver_name, b.driver_uid, b.driver_mobile, b.ride_id)));
}
function pageFeedback() {
  const f = F('feedback');
  if (!f.tab) f.tab = 'all';
  const head = `<div class="ph"><div><h1>Customer Feedback Calls</h1><p>Calls to customers about their ride, with or without an incident.</p></div>
    <div class="actions">${S.feedback ? exportButtons('export-feedback') : ''}<button class="btn primary" data-act="new-feedback">${ICON.plus} Add Feedback Call</button></div></div>`;
  if (!S.feedback) return head + careWait();
  S.redraw = () => { const el = $('#fb-table'); if (el) el.innerHTML = feedbackTable(); };
  return `${head}${careMore()}
  <div class="tabs">${FB_TABS.map(([k, l, fn]) => { const n = S.feedback.filter(fn).length; return `<button class="${f.tab === k ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${k}">${l}<span class="n ${(k === 'pending' || k === 'follow_up') && n ? 'alert' : ''}">${num(n)}</span></button>`; }).join('')}</div>
  ${dateChips(f)}
  ${foldFilters(Object.assign({}, f, { tab: '' }), `${optSel('fcat', f.fcat, opts(FB_CAT), 'Any feedback category')}${optSel('rate', f.rate, [['bad', 'Poor or Very Poor']].concat(opts(FB_RATE)), 'Any satisfaction')}${optSel('out', f.out, opts(CALL_OUT), 'Any call outcome')}
    ${optSel('by', f.by, staffOpts(), 'Called by: anyone')}${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${dateRange(f, 'Call date')}${clearBtn(Object.assign({}, f, { tab: '' }))}`,
    `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search customer, driver, ride ID or serial no." aria-label="Search feedback calls">`)}
  <div id="fb-table">${feedbackTable()}</div>`;
}
function feedbackTable() {
  return tableHTML('feedback', [
    { label: 'No.', cls: 'name', get: (b) => `<b class="mono">${fbNo(b)}</b><small>${esc(fmtDate(b.call_date))}${b.call_time ? ' · ' + fmtTime(b.call_time) : ''}</small>`, sort: (b) => b.call_date + (b.call_time || '') + pad4(b.fb_no) },
    { label: 'Customer', cls: 'p2', get: (b) => who2(b.customer_name, b.customer_mobile), sort: (b) => norm(b.customer_name) },
    { label: 'Driver', cls: 'p2', get: (b) => who2(b.driver_name, b.driver_uid && 'ID ' + b.driver_uid), sort: (b) => norm(b.driver_name) },
    { label: 'Ride ID', cls: 'p2', get: (b) => `<span class="mono">${dash(b.ride_id)}</span>${b.inc_no ? `<br>${pill(incNo(b), 'outline')}` : ''}`, sort: (b) => b.ride_id },
    { label: 'Call', get: (b) => mpill(CALL_OUT, b.call_outcome), sort: (b) => b.call_outcome },
    { label: 'Customer feedback', cls: 'wrap p2', get: (b) => (b.feedback ? `<span class="small clamp">${esc(b.feedback)}</span>` : '<span class="muted small">—</span>') + (b.feedback_category ? `<small class="muted" style="display:block">${esc(FB_CAT[b.feedback_category])}</small>` : ''), sort: (b) => b.feedback },
    { label: 'Satisfaction', get: (b) => mpill(FB_RATE, b.satisfaction), sort: (b) => Object.keys(FB_RATE).indexOf(b.satisfaction) },
    { label: 'Called by', get: (b) => `<span class="small">${esc(b.called_by_name || '')}</span>`, sort: (b) => b.called_by_name },
    { label: 'Status', get: (b) => mpill(FB_STATUS, b.status), sort: (b) => Object.keys(FB_STATUS).indexOf(b.status) }
  ], filterFeedback(F('feedback')), { rowAttrs: (b) => `class="click" data-act="fb-open" data-id="${b.id}"`, empty: S.feedback.length ? 'No feedback calls match these filters.' : 'No feedback calls recorded yet. Press "Add Feedback Call" to record the first one.', cards: true, pageSize: 25, sizes: [25, 50] });
}
ACT['export-feedback'] = (el) => exportRows('Customer feedback calls', [
  ['Serial No', fbNo], ['Call Date', (b) => b.call_date], ['Call Time', (b) => b.call_time], ['Called By', (b) => b.called_by_name], ['Customer Name', (b) => b.customer_name], ['Customer Phone', (b) => b.customer_mobile], ['Driver Name', (b) => b.driver_name],
  ['Driver ID', (b) => b.driver_uid], ['Driver Phone', (b) => b.driver_mobile], ['Ride ID', (b) => b.ride_id], ['Ride Date', (b) => b.ride_date], ['Vehicle Category', (b) => CAT[b.vehicle_category]], ['Call Outcome', (b) => lab(CALL_OUT, b.call_outcome)],
  ['Customer Feedback', (b) => b.feedback], ['Feedback Category', (b) => FB_CAT[b.feedback_category]], ['Customer Satisfaction', (b) => lab(FB_RATE, b.satisfaction)], ['Further Action Required', (b) => lab({ yes: 'Yes', no: 'No' }, b.further_action_required)],
  ['Action Taken', (b) => b.action_taken], ['Follow-up Date', (b) => b.follow_up_date], ['Remarks', (b) => b.remarks], ['Status', (b) => lab(FB_STATUS, b.status)], ['Linked Incident', (b) => (b.inc_no ? incNo(b) : '')], ['Entered By', (b) => b.created_by_name], ['Entered At', (b) => fmtDateTime(b.created_at)]
], filterFeedback(F('feedback')), el.dataset.fmt);
const fbById = (id) => (S.feedback || []).find((x) => x.id === id);
ACT['new-feedback'] = () => feedbackForm();
ACT['fb-open'] = (el) => feedbackDetail(fbById(el.dataset.id));
function fbCard(b) {
  return `<div class="ban-card ${fbOpen(b) ? 'pending' : ''}" style="cursor:pointer" data-act="fb-open" data-id="${b.id}"><div class="row1"><div><b class="mono">${fbNo(b)}</b> ${mpill(CALL_OUT, b.call_outcome)} ${b.satisfaction ? mpill(FB_RATE, b.satisfaction) : ''}</div>${mpill(FB_STATUS, b.status)}</div>
    ${b.feedback ? `<div class="act-text">${esc(b.feedback)}</div>` : ''}<div class="small muted">${esc(fmtDate(b.call_date))}${b.call_time ? ', ' + fmtTime(b.call_time) : ''}${b.called_by_name ? ' · called by ' + esc(b.called_by_name) : ''}${b.customer_name ? ' · ' + esc(b.customer_name) : ''}${b.action_taken ? ' · Action: ' + esc(b.action_taken) : ''}</div></div>`;
}
// earlier calls of the same customer or driver
function fbEarlier(mobile, uidv, self) {
  const k = mobileKey(mobile), u = (uidv || '').trim();
  return (S.feedback || []).filter((b) => b.id !== self && ((k.length === 10 && mobileKey(b.customer_mobile) === k) || (u && b.driver_uid === u)));
}
const fbEarlierHTML = (list, mobile) => (list.length ? `<details ${list.length < 4 ? 'open' : ''}><summary class="small"><b>Previous feedback: ${list.filter((b) => mobileKey(b.customer_mobile) === mobileKey(mobile)).length} from this customer, ${list.length} in all for this customer or driver</b></summary>${list.slice(0, 8).map((b) => `<div class="fb-prev small"><b>${esc(fmtDate(b.call_date))}</b> · ${esc(b.customer_name || b.customer_mobile || '')} about ${esc(b.driver_name || 'driver not recorded')} · ${esc(lab(CALL_OUT, b.call_outcome))}${b.satisfaction ? ' · ' + esc(lab(FB_RATE, b.satisfaction)) : ''}<br>${esc(b.feedback || 'No feedback')}${b.action_taken ? `<br>Action taken: ${esc(b.action_taken)}` : ''} <span class="muted">· ${esc(b.called_by_name || '')}</span></div>`).join('')}</details>` : '');

async function feedbackDetail(b) {
  if (!b) return;
  const m = openModal({ title: `Feedback call ${fbNo(b)}`, wide: true, body: `<div class="badges" style="margin-bottom:12px">${mpill(CALL_OUT, b.call_outcome)} ${b.satisfaction ? mpill(FB_RATE, b.satisfaction) : ''} ${mpill(FB_STATUS, b.status)} ${b.inc_no ? `<a href="#/incident/${b.incident_id}" data-close>${pill('Linked to ' + incNo(b), 'purple')}</a>` : ''}</div>
    ${b.feedback ? `<blockquote class="push">${esc(b.feedback)}</blockquote>` : ''}
    ${kvHTML([['Customer', esc(b.customer_name)], ['Customer phone', esc(b.customer_mobile)], ['Ride ID', esc(b.ride_id)], ['Ride date', esc(fmtDate(b.ride_date))], ['Driver', b.driver_id && S.byId.has(b.driver_id) ? `<a href="#/driver/${b.driver_id}" data-close>${esc(b.driver_name)}</a>` : esc(b.driver_name)], ['Driver ID', esc(b.driver_uid)], ['Vehicle category', esc(CAT[b.vehicle_category])],
      [b.called_by_name ? 'Called by' : 'Called', `${b.called_by_name ? esc(b.called_by_name) + ' · ' : ''}${esc(fmtDate(b.call_date))}${b.call_time ? ', ' + fmtTime(b.call_time) : ''}`], ['Feedback category', esc(FB_CAT[b.feedback_category])], ['Further action required', lab({ yes: 'Yes', no: 'No' }, b.further_action_required)], ['Action taken', esc(b.action_taken)], ['Follow-up date', esc(fmtDate(b.follow_up_date))], ['Remarks', esc(b.remarks)]])}
    <div style="margin-top:14px">${fbEarlierHTML(fbEarlier(b.customer_mobile, b.driver_uid, b.id), b.customer_mobile)}</div>
    <details style="margin-top:14px"><summary class="small"><b>Change history</b></summary><div data-log><div class="muted small">Loading…</div></div></details>`,
    footer: `<span class="actions" style="flex:1">${telBtn(b.customer_mobile)}</span><button class="btn" data-again>Record another call</button><button class="btn primary" data-edit>${ICON.edit} Edit</button>` });
  m.el.querySelector('[data-edit]').onclick = () => { m.close(); feedbackForm(b); };
  m.el.querySelector('[data-again]').onclick = () => { m.close(); feedbackForm(null, b.incident_id ? incById(b.incident_id) : null, b); };
  try { const h = await api('careHistory', { id: b.id }); const el = m.el.querySelector('[data-log]'); if (el) el.innerHTML = changeLog(h.history); } catch (e) { const el = m.el.querySelector('[data-log]'); if (el) el.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; }
}
// feedbackForm(): new · feedbackForm(b): edit · feedbackForm(null, incident): linked · feedbackForm(null, incident, earlier): another call to the same customer
function feedbackForm(b, inc, prev) {
  const isNew = !b, src = inc || prev || {}, newId = uid();
  const v = b || Object.assign({ call_date: todayIST(), call_time: nowTime(), called_by: S.me.staff_id, ride_date: src.ride_date || src.incident_date || '' }, Object.fromEntries(RIDE_KEYS.map((k) => [k, src[k]])));
  const m = openModal({ title: isNew ? 'Add Feedback Call' : 'Edit ' + fbNo(b), wide: true, body: `<form class="form" novalidate>
    ${inc ? `<div class="full banner green" style="margin:0">Linked to <b>${incNo(inc)}</b>. The ride, customer and driver details are filled in from the incident.</div>` : ''}
    ${rideFields(v, ['ride_id', 'customer_name', 'customer_mobile', 'driver_name', 'driver_uid'])}
    ${field('Ride date', `<input type="date" name="ride_date" value="${val(v.ride_date)}">`)}
    <div class="full" data-prev></div>
    <div class="fieldset">Call</div>
    ${field('Date of call', `<input type="date" name="call_date" required max="${todayIST()}" value="${val(v.call_date)}">`, { req: true })}
    ${field('Call time', `<input type="time" name="call_time" value="${val(v.call_time)}">`)}
    ${field('Called by', selectHTML('called_by', staffOptions(v.called_by), v.called_by, { req: true }), { req: true })}
    ${field('Call outcome', selectHTML('call_outcome', opts(CALL_OUT), v.call_outcome, { req: true, blank: 'Choose' }), { req: true })}
    ${field('Customer feedback', `<textarea name="feedback" maxlength="4000" rows="3" placeholder="What the customer said">${val(v.feedback)}</textarea>`, { full: true, hint: 'Needed when the call was answered.' })}
    ${field('Feedback category', selectHTML('feedback_category', opts(FB_CAT), v.feedback_category, { blank: 'Not chosen' }))}
    ${field('Customer satisfaction', selectHTML('satisfaction', opts(FB_RATE), v.satisfaction, { blank: 'Not given' }))}
    <div class="fieldset">Follow-up</div>
    ${field('Further action required', selectHTML('further_action_required', YES_NO, v.further_action_required, { blank: 'Not decided' }))}
    ${field('Follow-up date', `<input type="date" name="follow_up_date" value="${val(v.follow_up_date)}">`)}
    ${field('Action taken', `<input name="action_taken" maxlength="1000" value="${val(v.action_taken)}">`, { full: true })}
    ${field('Remarks', `<textarea name="remarks" maxlength="4000">${val(v.remarks)}</textarea>`, { full: true })}
    ${field('Status', selectHTML('status', opts(FB_STATUS), v.status, isNew ? { blank: 'Automatic' } : {}), isNew ? { hint: 'Automatic: not answered = Pending, further action = Follow-up Required, otherwise Completed.' } : {})}
  </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Save feedback call' : 'Save changes'}</button>` });
  const form = m.el.querySelector('form');
  let key = null;
  const upd = () => {
    form.feedback.required = form.call_outcome.value === 'answered';
    const k = mobileKey(form.customer_mobile.value) + '|' + form.driver_uid.value;
    if (k !== key) { key = k; form.querySelector('[data-prev]').innerHTML = fbEarlierHTML(fbEarlier(form.customer_mobile.value, form.driver_uid.value, b && b.id), form.customer_mobile.value); }
  };
  bindRide(form, b && b.id, upd);
  if (inc) form.querySelector('[data-ride]').remove();
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    let row = formRow(fd, RIDE_KEYS.concat(['ride_date', 'call_date', 'call_time', 'called_by', 'call_outcome', 'feedback', 'feedback_category', 'satisfaction', 'further_action_required', 'follow_up_date', 'action_taken', 'remarks', 'status']));
    if (!isNew) {
      row = changedOnly(row, b);
      if (Object.keys(row).length && !(await saveEdit('saveFeedback', { id: b.id, row }, b))) return false;
      toast('Changes saved.', 'ok'); render(); return true;
    }
    const miss = blankNames(row, { ride_id: 'Ride ID', customer_name: 'customer name', customer_mobile: 'customer phone number', driver_name: 'driver name', driver_uid: 'Driver ID' });
    if (miss.length && !(await confirmBox(`Not filled in: <b>${miss.join(', ')}</b>. Save anyway? Leave it blank only if it is really not known.`, { ok: 'Save anyway' }))) return false;
    const r = await api('saveFeedback', { new_id: newId, incident_id: inc ? inc.id : null, row });
    toast(`Feedback call FB-${pad4(r.fb_no)} saved.${inc ? ' The incident is updated too.' : ''}`, 'ok');
    if (!S.feedback) await loadCare(true);
    render();
  });
}
