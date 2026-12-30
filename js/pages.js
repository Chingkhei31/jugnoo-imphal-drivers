/* pages.js: every screen of the app */
'use strict';

const ACT = {}; // click actions: data-act="name"
// service categories (forms in forms.js)
ACT['add-existing-cat'] = (el) => addCategoryForm(null, el.dataset.cat);
ACT['add-cat'] = (el) => { const d = S.byId.get(el.dataset.id); if (d) addCategoryForm(d, ''); };
ACT['remove-cat'] = (el) => { const d = S.byId.get(el.dataset.id); if (d) removeCategoryForm(d, el.dataset.cat); };

// ---------------------------------------------------------------- shared filter helpers
function inRange(d, from, to) { if (!from && !to) return true; if (!d) return false; return (!from || d >= from) && (!to || d <= to); }
function searchHit(q, ...vals) {
  if (!q) return true;
  const n = norm(q), k = mobileKey(q);
  return vals.some((v) => v && (norm(v).includes(n) || (k.length >= 4 && String(v).replace(/\D/g, '').includes(k))));
}
function staffSelect(key, cur, label = 'Any staff') {
  return `<select data-f="${key}" aria-label="Staff member"><option value="">${esc(label)}</option>${S.staff.map((s) => `<option value="${s.id}" ${cur === s.id ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>`;
}
function dateRange(f, label = 'Date') {
  return `<label>${esc(label)} <input type="date" data-f="from" value="${esc(f.from || '')}" aria-label="${esc(label)} from"></label><label>to <input type="date" data-f="to" value="${esc(f.to || '')}" aria-label="${esc(label)} to"></label>`;
}
function optSel(key, cur, opts, blank) {
  return `<select data-f="${key}" aria-label="${esc(blank)}"><option value="">${esc(blank)}</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
const clearBtn = (f) => Object.values(f).some((v) => v) ? '<button class="btn sm ghost" data-act="clear-filters">Clear filters</button>' : '';
ACT['clear-filters'] = () => { S.f[S.page] = {}; render(); };

// ---------------------------------------------------------------- dashboard
function driverDate(d) { return d.registration_date || dateOfTs(d.created_at); }
function staffTouchesDriver(d, s) { return [d.verified_by, d.whatsapp_added_by, d.whatsapp_checked_by, d.created_by].includes(s); }

const dashTile = ([l, n, href, col, alert]) => `<a class="stat ${alert && n ? 'alert' : ''}" href="${href}"><div class="lbl"><span class="dot" style="background:${col}"></span>${esc(l)}</div><div class="num">${n == null ? '…' : num(n)}</div></a>`;
// on the dashboard, boxes with 0 and boxes that repeat another number stay out of the way until "Show all" is pressed
const dashHide = (t) => S.page === 'dashboard' && !S.ui.dashAll && (t[1] === 0 || t[5] === 'more');
function dashGroup([title, tiles]) {
  const show = tiles.filter((t) => !dashHide(t)), off = tiles.length - show.length;
  return `<div class="stat-group" data-off="${off}"><h2 class="grp">${esc(title)}</h2>${show.length ? `<div class="stats">${show.map(dashTile).join('')}</div>` : '<p class="small muted" style="margin:0 0 14px">Nothing in these dates.</p>'}</div>`;
}
function dashAllBtn() {
  const n = $$('.stat-group').reduce((a, x) => a + Number(x.dataset.off || 0), 0), b = $('#dash-all');
  if (b) b.innerHTML = n || S.ui.dashAll ? `<button type="button" class="btn" data-act="dash-all">${S.ui.dashAll ? 'Show fewer boxes' : `Show all boxes (${n} hidden: zero or repeated)`}</button>` : '';
}
ACT['dash-all'] = () => { S.ui.dashAll = !S.ui.dashAll; render(); };
ACT['more-quick'] = (el) => { S.ui.quickOpen = !S.ui.quickOpen; $('.quick').classList.toggle('open', S.ui.quickOpen); el.textContent = S.ui.quickOpen ? 'Fewer actions' : 'More actions'; };
ACT.tel = (el) => { location.href = el.href; };
// what somebody has to do now, first thing on the dashboard
function dashTodo() {
  const due = unbanDue(), pb = S.bans.filter((b) => b.effective_status === 'pending_verification'), pu = S.unbans.filter((u) => u.approval_status === 'pending'), L = !!S.incidents;
  const fb = (S.feedback || []).filter(fbOpen), one = (n, a, b) => (n === 1 ? a : b), go = (h) => `href="${h}"`, ban = (l, h) => (l.length === 1 ? `href="${h}" data-act="ban" data-id="${l[0].id}"` : go(h)), who = (l) => l.slice(0, 2).map((x) => x.driver_name).join(', ') + (l.length > 2 ? ` and ${l.length - 2} more` : '');
  const joined = S.joining.filter((j) => regStage(j) === 'joined').length, follow = S.joining.filter(visitFollowUp).length, cc = cmpOpenN('customer'), dc = cmpOpenN('driver'), inc = (S.incidents || []).filter(incOpen).length, rc = rcOpenN(), notes = (S.case_notes || []).filter((x) => !x.reviewed_at).length;
  const rows = [
    [due.length, one(due.length, 'ban has', 'bans have') + ' reached the last day: unban', who(due), ban(due, '#/bans?tab=due'), 'red'],
    [pb.length, one(pb.length, 'ban waits', 'bans wait') + ' for verification', who(pb), ban(pb, '#/bans?tab=pending_verification'), 'red'],
    [pu.length, one(pu.length, 'unban waits', 'unbans wait') + ' for approval', who(pu), go('#/unbans?tab=pending'), 'red'],
    [cc, `customer ${one(cc, 'complaint', 'complaints')} open`, '', go('#/customer-complaints?tab=all'), 'red'], [dc, `driver ${one(dc, 'complaint', 'complaints')} open`, '', go('#/driver-complaints?tab=all'), 'red'],
    [inc, `ride ${one(inc, 'incident', 'incidents')} open`, '', go('#/incidents?tab=pending'), 'red'], [rc, `driver ${one(rc, 'case', 'cases')} to review`, '', go('#/reckless-cases?tab=open'), 'red'],
    [fb.length, `feedback ${one(fb.length, 'call', 'calls')} to finish`, '', go('#/feedback?tab=' + (fb.some((x) => x.status === 'pending') ? 'pending' : 'follow_up')), 'amber'],
    [joined, one(joined, 'person has', 'people have') + ' joined: move to Driver database', '', go('#/joining?stage=joined'), 'amber'],
    [follow, one(follow, 'office visitor needs', 'office visitors need') + ' a follow-up', 'Not joined, and not called yet or High priority', go('#/joining?follow=1'), 'amber'],
    [notes, `old ${one(notes, 'remark', 'remarks')} to review`, 'Reckless & irregular drivers', go('#/reckless-drivers?flag=notes'), 'amber']].filter((r) => r[0]);
  return `<h2>Needs attention</h2>${rows.length ? `<div class="todo">${rows.map(([n, t, sub, attr, col]) => `<a class="todo-i ${col}" ${attr}><b>${num(n)}</b><span>${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></a>`).join('')}</div>` : L ? '<p class="muted" style="margin:6px 0 0">Nothing is waiting. All done.</p>' : ''}${L ? '' : '<p class="small muted" style="margin:8px 0 0">Checking rides and complaints…</p>'}`;
}
function pageDashboard() {
  const f = F('dashboard');
  const drv = S.drivers.filter((d) => (!f.cat || hasCat(d, f.cat)) && (!f.staff || staffTouchesDriver(d, f.staff)) && inRange(driverDate(d), f.from, f.to));
  const jn = S.joining.filter((j) => (!f.cat || j.category === f.cat) && (!f.staff || j.handled_by === f.staff) && inRange(j.visit_date || dateOfTs(j.created_at), f.from, f.to));
  const bn = S.bans.filter((b) => (!f.cat || banInCat(b, f.cat)) && (!f.staff || b.banned_by === f.staff || b.verified_by === f.staff) && inRange(b.ban_date, f.from, f.to));
  const ub = S.unbans.filter((u) => (!f.cat || banInCat(u, f.cat)) && (!f.staff || u.requested_by === f.staff || u.approved_by === f.staff) && inRange(u.unban_date, f.from, f.to));
  const c = (arr, fn) => arr.filter(fn).length;
  const jq = datePart(f) + (f.cat ? '&cat=' + f.cat : ''), stage = (k) => c(jn, (j) => regStage(j) === k);
  const groups = [
    ['Drivers', [
      ['Total registered drivers', drv.length, '#/drivers', '#15181e'],
      ['Active drivers', c(drv, (d) => d.status === 'active'), '#/drivers?status=active', 'var(--green)'],
      ['In WhatsApp group', c(drv, (d) => d.whatsapp_status === 'added'), '#/drivers?wa=added', 'var(--green)'],
      ['Not in WhatsApp group', c(drv, (d) => d.whatsapp_status !== 'added'), '#/drivers?wa=not', 'var(--amber)'],
      ['Verified drivers', c(drv, (d) => d.verification_status === 'verified'), '#/drivers?ver=verified', 'var(--green)'],
      ['Pending / not yet verified', c(drv, (d) => d.verification_status !== 'verified' && d.verification_status !== 'rejected'), '#/drivers?ver=open', 'var(--amber)']]],
    ['Registrations', [
      ['Total visitors', jn.length, '#/joining?stage=everyone' + jq, 'var(--blue)'],
      ['Not joined yet', c(jn, (j) => !visitJoined(j)), '#/joining?joined=no' + jq, 'var(--amber)'],
      ['Joined', c(jn, visitJoined), '#/joining?stage=everyone&joined=yes' + jq, 'var(--green)'],
      ['Follow-up required', c(jn, visitFollowUp), '#/joining?follow=1' + jq, 'var(--red)', false, 'more'],
      ['New visitors', stage('new'), '#/joining?stage=new' + jq, 'var(--blue)', false, 'more'],
      ['Registration in progress', stage('progress'), '#/joining?stage=progress' + jq, 'var(--purple)'],
      ['Documents pending', stage('documents'), '#/joining?stage=documents' + jq, 'var(--amber)'],
      ['Joined, ready to move', stage('joined'), '#/joining?stage=joined' + jq, 'var(--green)', true],
      ['Moved to Driver Database', stage('transferred'), '#/joining?stage=transferred' + jq, 'var(--green)']]],
    ['Bans', [
      ['Currently banned', c(S.drivers.filter((d) => !f.cat || hasCat(d, f.cat)), (d) => d.ban_state === 'active'), '#/bans?tab=active', 'var(--red)', true],
      ['Pending ban verification', c(bn, (b) => b.effective_status === 'pending_verification'), '#/bans?tab=pending_verification', 'var(--amber)', true],
      ['Unban due (last day reached)', unbanDue().filter((b) => !f.cat || banInCat(b, f.cat)).length, '#/bans?tab=due', 'var(--amber)', true],
      ['Unbanned drivers', new Set(ub.filter((u) => u.approval_status === 'approved').map((u) => u.driver_id)).size, '#/unbans', 'var(--green)']]]
  ];
  const catRows = CAT_ORDER.map((k) => {
    const d = drv.filter((x) => hasCat(x, k)), v = jn.filter((j) => j.category === k);
    return { k, total: d.length, active: c(d, (x) => x.status === 'active'),
      wa: c(d, (x) => x.whatsapp_status === 'added'), ver: c(d, (x) => x.verification_status === 'verified'),
      banned: c(d, (x) => x.ban_state === 'active'), visitors: v.length, joined: c(v, visitJoined), notJoined: c(v, (j) => !visitJoined(j)) };
  });
  const maxTotal = Math.max(1, ...catRows.map((r) => r.total));
  const maxV = Math.max(1, ...catRows.map((r) => r.visitors));
  const filtered = f.cat || f.staff || f.from || f.to;
  const quick = [
    ['new-driver', ICON.plus, 'Add driver', 'primary'], ['new-joining', ICON.join, 'New Registration', ''], ['new-incident', ICON.alert, 'Add New Incident', ''], ['new-feedback', ICON.phone, 'Add Feedback Call', ''],
    ['new-complaint', ICON.flag, 'Customer Complaint', '', '', 'customer'], ['new-complaint', ICON.flag, 'Driver Complaint', '', '', 'driver'],
    ['new-ban', ICON.ban, 'Record ban', ''], ['focus-search', ICON.search, 'Find a driver', '']
  ].concat(typeof photoSearchAllowed === 'function' && photoSearchAllowed() ? [['go', ICON.camera, 'Driver photo search', '', '#/photo-search'], ['go', ICON.car, 'Vehicle photo search', '', '#/vehicle-search']] : []);

  return `<div class="ph"><div><h1>Dashboard</h1><p>${esc(CFG.orgName || 'Jugnoo Imphal')} driver operations · updated ${esc(fmtDateTime(S.loadedAt))}</p></div>
    <div class="actions"><button class="btn" data-act="refresh">Refresh</button></div></div>
  <section class="card todo-card" id="dash-todo">${dashTodo()}</section>
  <div class="quick ${S.ui.quickOpen ? 'open' : ''}">${quick.map(([act, ic, label, cls, href, kind]) => `<button type="button" class="qbtn ${cls}" data-act="${act}"${href ? ` data-href="${href}"` : ''}${kind ? ` data-kind="${kind}"` : ''}>${ic}<span>${esc(label)}</span></button>`).join('')}</div><button type="button" class="btn quick-more" data-act="more-quick">${S.ui.quickOpen ? 'Fewer actions' : 'More actions'}</button>
  ${dateChips(f)}
  ${foldFilters(f, `${optSel('cat', f.cat, catOptions(), 'All categories')}${staffSelect('staff', f.staff)}${dateRange(f, 'Custom dates')}${clearBtn(f)}`)}
  ${filtered ? '<p class="small muted" style="margin:-4px 0 12px">Date filter uses registration date (or date added) for drivers, visit date for registrations, complaint date, incident date, call date, and ban / unban dates. "Currently banned" always shows today.</p>' : ''}
  ${groups.map(dashGroup).join('')}<div id="dash-care">${careGroups(f)}</div><div id="dash-all"></div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h2>Drivers by category</h2><a class="small" href="#/drivers">Open database →</a></div><div class="card-b">
      <div class="bars">${catRows.map((r) => `<div class="bar-row"><a href="#/drivers/${CAT_SLUG[r.k]}">${esc(CAT[r.k])}</a>
        <div class="bar"><span style="width:${(r.total / maxTotal) * 100}%;background:${CAT_COLOR[r.k]}"></span></div>
        <b class="mono" style="text-align:right">${num(r.total)}</b></div>`).join('')}</div>
    </div></div>
    <div class="card"><div class="card-h"><h2>Registrations by category</h2><a class="small" href="#/joining">Open register →</a></div><div class="card-b">
      <div class="bars">${catRows.map((r) => `<div class="bar-row"><a href="#/joining/${CAT_SLUG[r.k]}">${esc(CAT[r.k])}</a>
        <div class="bar" title="${r.joined} joined, ${r.notJoined} not joined"><span style="width:${(r.joined / maxV) * 100}%;background:var(--green)"></span><span style="width:${(r.notJoined / maxV) * 100}%;background:var(--amber);opacity:.55"></span></div>
        <b class="mono" style="text-align:right">${num(r.visitors)}</b></div>`).join('')}</div>
      <div class="legend"><span><i style="background:var(--green)"></i>Joined</span><span><i style="background:var(--amber);opacity:.55"></i>Not joined</span></div>
    </div></div>
  </div>
  <div class="card" style="margin-top:14px"><div class="card-h"><h2>Category-wise statistics</h2>${exportButtons('export-cat-stats')}</div>
    <div class="tbl-wrap" style="border:0;box-shadow:none;border-radius:0 0 10px 10px"><table class="t"><thead><tr><th class="nosort">Category</th><th class="nosort">Registered</th><th class="nosort">Active</th><th class="nosort">In WhatsApp</th><th class="nosort">Verified</th><th class="nosort">Banned now</th><th class="nosort">Visitors not joined</th></tr></thead>
    <tbody>${catRows.map((r) => `<tr class="click" data-act="go" data-href="#/drivers/${CAT_SLUG[r.k]}"><td>${catPill(r.k)}</td><td class="mono"><b>${num(r.total)}</b></td><td class="mono">${num(r.active)}</td><td class="mono">${num(r.wa)}</td><td class="mono">${num(r.ver)}</td><td class="mono">${r.banned ? `<span style="color:var(--red);font-weight:700">${r.banned}</span>` : 0}</td><td class="mono">${num(r.notJoined)}</td></tr>`).join('')}
    <tr><td><b>Total</b>${drv.some((x) => (x.extra_categories || []).length) ? '<small class="muted" style="display:block">each driver once</small>' : ''}</td>${[drv.length, c(drv, (x) => x.status === 'active'), c(drv, (x) => x.whatsapp_status === 'added'), c(drv, (x) => x.verification_status === 'verified'), c(drv, (x) => x.ban_state === 'active'), c(jn, (j) => !visitJoined(j))].map((n) => `<td class="mono"><b>${num(n)}</b></td>`).join('')}</tr></tbody></table></div></div>
  <div class="card" style="margin-top:14px"><div class="card-h"><h2>Recent activity</h2><a class="small" href="#/activity">All activity →</a></div><div class="card-b" id="dash-activity"><div class="muted small">Loading…</div></div></div>`;
}
// the last lines are shown at once and read again only when they are older than 30 seconds or something was saved
let dashLoading = null;
async function afterDashboard() {
  dashAllBtn();
  const show = () => { const b = $('#dash-activity'); if (b && S.dashLog) b.innerHTML = activityList(S.dashLog.rows); };
  show();
  if (S.refreshing || dashLoading || (S.dashLog && Date.now() - S.dashLog.at < 30000)) return;
  const t = Date.now(), who = Session.token, seq = S.syncSeq || 0;
  dashLoading = api('activity', { limit: 12 });
  try {
    const rows = await dashLoading;
    if (Session.token === who) S.dashLog = { rows, at: (S.syncSeq || 0) === seq ? t : 0 };
  } catch (e) { const b = $('#dash-activity'); if (b && !S.dashLog) b.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; } finally { dashLoading = null; }
  show();
}
function activityList(rows) {
  if (!rows.length) return '<div class="muted">No activity yet.</div>';
  return `<ul class="timeline">${rows.map((a) => `<li><span class="when">${esc(fmtDateTime(a.at))}</span><span><b>${esc(a.actor_name)}</b> · ${esc(ACTION_LABEL[a.action] || a.action)}${a.entity_label ? ` – ${a.driver_id && S.byId.has(a.driver_id) ? `<a href="#/driver/${a.driver_id}">${esc(a.entity_label)}</a>` : esc(a.entity_label)}` : ''}<br><span class="small muted">${esc(a.summary || '')}</span></span></li>`).join('')}</ul>`;
}
ACT.refresh = async (el) => withBusy(el, 'Refreshing…', async () => {
  try { await Promise.all([loadCore(null, { fresh: true }), loadCare(true)]); } catch (e) { return toast(errMsg(e), 'err'); } // read the spreadsheet itself
  toast('Data refreshed.', 'ok'); render();
});
ACT.go = (el) => { location.hash = el.dataset.href; };
ACT['focus-search'] = () => { const i = $('#gsearch'); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } };
ACT['export-cat-stats'] = (el) => {
  const rows = CAT_ORDER.map((k) => { const d = S.drivers.filter((x) => hasCat(x, k)); return { k, d }; });
  exportRows('Category statistics', [['Category', (r) => CAT[r.k]], ['Registered', (r) => r.d.length], ['Active', (r) => r.d.filter((x) => x.status === 'active').length],
    ['In WhatsApp group', (r) => r.d.filter((x) => x.whatsapp_status === 'added').length],
    ['Verified', (r) => r.d.filter((x) => x.verification_status === 'verified').length], ['Banned now', (r) => r.d.filter((x) => x.ban_state === 'active').length],
    ['Office visitors', (r) => S.joining.filter((j) => j.category === r.k).length], ['Visitors joined', (r) => S.joining.filter((j) => j.category === r.k && visitJoined(j)).length],
    ['Visitors not joined', (r) => S.joining.filter((j) => j.category === r.k && !visitJoined(j)).length]], rows, el.dataset.fmt);
};

// ---------------------------------------------------------------- drivers
function filterDrivers(f, cat) {
  const ended = f.ban === 'none' || f.ban === 'due' ? unbanDueDrivers() : null; // the ban has ended but nobody has unbanned the driver yet
  return S.drivers.filter((d) => {
    if (cat && !hasCat(d, cat)) return false;
    if (f.status && (f.status === 'none' ? d.status : d.status !== f.status)) return false;
    if (f.wa && (f.wa === 'not' ? d.whatsapp_status === 'added' : f.wa === 'none' ? d.whatsapp_status : d.whatsapp_status !== f.wa)) return false;
    if (f.ver) {
      if (f.ver === 'open' ? (d.verification_status === 'verified' || d.verification_status === 'rejected') : f.ver === 'none' ? d.verification_status : d.verification_status !== f.ver) return false;
    }
    if (f.ban && (f.ban === 'none' ? (d.ban_state === 'active' || d.ban_state === 'pending_verification' || ended.has(d.id)) : f.ban === 'due' ? !ended.has(d.id) : f.ban === 'ever' ? !d.ban_count : d.ban_state !== f.ban)) return false;
    if (f.dup && !dupCount(d)) return false;
    if (f.photo && (f.photo === 'yes' ? !d.photo_file_id : d.photo_file_id)) return false;
    if (f.staff && !staffTouchesDriver(d, f.staff)) return false;
    if (f.from || f.to) {
      const dt = f.dfield === 'ver' ? d.verification_date : f.dfield === 'upd' ? dateOfTs(d.updated_at) : f.dfield === 'add' ? dateOfTs(d.created_at) : d.registration_date;
      if (!inRange(dt, f.from, f.to)) return false;
    }
    return searchHit(f.q, d.full_name, d.driver_uid, d.mobile, d.vehicle_reg_no, d.vehicle_reg_no && d.vehicle_reg_no.replace(/[\s-]/g, ''), d.vehicle_make, d.vehicle_model);
  });
}
function pageDrivers(cat) {
  const f = F('drivers');
  const pool = cat ? S.drivers.filter((d) => hasCat(d, cat)) : S.drivers;
  const counts = Object.fromEntries(CAT_ORDER.map((k) => [k, S.drivers.filter((d) => hasCat(d, k)).length]));
  const dups = pool.filter((d) => dupCount(d)).length;
  S.redraw = () => { const el = $('#drv-table'); if (el) el.innerHTML = driversTable(cat); };
  const search = `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search name, Driver ID, phone or vehicle number" aria-label="Search drivers">`;
  return `<div class="ph"><div><h1>${cat ? esc(CAT[cat]) + ' drivers' : 'Driver database'}</h1>
      <p>${num(pool.length)} registered · ${num(pool.filter((d) => d.status === 'active').length)} active · ${num(pool.filter((d) => d.ban_state === 'active').length)} banned now${dups ? ` · <a href="#" data-act="set-f" data-k="dup" data-v="1">${num(dups)} share a phone number</a>` : ''}</p></div>
    <div class="actions">${exportButtons('export-drivers')}${cat ? `<button class="btn" data-act="add-existing-cat" data-cat="${cat}" title="Add a driver who is already registered to ${esc(CAT[cat])}">${ICON.users} Add existing driver</button>` : ''}<button class="btn primary" data-act="new-driver">${ICON.plus} ${cat ? 'Add new driver' : 'Add driver'}</button></div></div>
  ${cat && cat.endsWith('_parcel') ? `<p class="small muted" style="margin:-6px 0 12px">Already a Jugnoo driver in another category? Use <b>Add existing driver</b> – it keeps one record with the same Driver ID, photos, documents and history.</p>` : ''}
  <div class="chips cat-chips"><a class="chip ${!cat ? 'on' : ''}" href="#/drivers">All <span class="n">${num(S.drivers.length)}</span></a>${CAT_ORDER.map((k) => `<a class="chip ${cat === k ? 'on' : ''}" href="#/drivers/${CAT_SLUG[k]}"><i class="cdot" style="background:${CAT_COLOR[k]}"></i>${esc(CAT[k])} <span class="n">${num(counts[k])}</span></a>`).join('')}</div>
  ${foldFilters(f, `
    ${optSel('status', f.status, [['active', 'Active'], ['inactive', 'Inactive'], ['none', 'Status not recorded']], 'Any status')}
    ${optSel('wa', f.wa, [['added', 'In WhatsApp group'], ['not', 'Not in WhatsApp group'], ['none', 'WhatsApp not recorded']], 'WhatsApp: any')}
    ${optSel('ver', f.ver, [['verified', 'Verified'], ['open', 'Pending / not recorded'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['none', 'Not recorded']], 'Verification: any')}
    ${optSel('ban', f.ban, [['active', 'Banned now'], ['due', 'Unban due (not unbanned yet)'], ['pending_verification', 'Ban pending verification'], ['scheduled', 'Ban verified, starts later'], ['ever', 'Has any ban history'], ['none', 'Not banned']], 'Ban: any')}
    ${optSel('dup', f.dup, [['1', 'Phone shared with another driver']], 'Duplicate phone: any')}
    ${optSel('photo', f.photo, [['yes', 'Has driver photo'], ['no', 'No driver photo']], 'Photo: any')}
    ${staffSelect('staff', f.staff, 'Any staff member')}
    ${optSel('dfield', f.dfield, [['reg', 'Registration date'], ['ver', 'Verification date'], ['add', 'Date added'], ['upd', 'Last updated']], 'Date field')}
    ${dateRange(f, '')}${clearBtn(f)}`, search)}
  <div id="drv-table">${driversTable(cat)}</div>`;
}
const makeModel = (d) => [d.vehicle_make, d.vehicle_model].filter(Boolean).join(' ');
function driversTable(cat) {
  const f = F('drivers');
  const rows = filterDrivers(f, cat);
  const cols = [
    { label: 'Photos', cls: 'ph-cell', get: (d) => `<span class="ph2">${photoBox(d, 'driver')}${photoBox(d, 'vehicle')}</span>`, sort: (d) => (d.photo_file_id ? 0 : 1) },
    { label: 'Driver ID', cls: 'did', hcls: 'did', get: (d) => `<span class="mono">${esc(d.driver_uid || '—')}</span>`, sort: (d) => d.driver_uid },
    { label: 'Driver name', cls: 'name', get: (d) => `<a class="dname" href="#/driver/${d.id}">${esc(d.full_name)}</a>${d.driver_uid ? `<small class="uid-sm mono">ID ${esc(d.driver_uid)}</small>` : ''}${d.vehicle_reg_no ? `<small class="veh-sm mono">${esc(d.vehicle_reg_no)}</small>` : ''}${driverBanBadge(d) ? `<span class="nb">${driverBanBadge(d)}</span>` : ''}${dupCount(d) ? `<span class="nb">${pill(`Phone shared with ${dupCount(d)} other${dupCount(d) > 1 ? 's' : ''}`, 'amber')}</span>` : ''}`, sort: (d) => norm(d.full_name) },
    { label: 'Mobile', cls: 'mob', get: (d) => d.mobile ? `<span class="mob-in"><span class="mono">${esc(d.mobile)}</span>${telLink(d.mobile_digits, 'icon-btn tel')}${waButton(d.mobile_digits, 'icon-btn wa')}</span>` : '<span class="muted">No mobile number</span>', sort: (d) => d.mobile_digits },
    { label: 'Category', cls: 'c-cat', hcls: 'c-cat', get: (d) => catPills(d), sort: (d) => d.category },
    { label: 'Vehicle', cls: 'c-more', hcls: 'c-more', get: (d) => (d.vehicle_reg_no ? `<span class="mono">${esc(d.vehicle_reg_no)}</span>` : '<span class="muted">—</span>') + (makeModel(d) ? `<small class="muted" style="display:block">${esc([makeModel(d), d.vehicle_colour, d.vehicle_year].filter(Boolean).join(' · '))}</small>` : ''), sort: (d) => d.vehicle_reg_no },
    { label: 'Status', cls: 'c-st', get: (d) => `<span class="st-one">${statusPill(d.status)}</span><span class="st-all">${listTags(d)}</span>`, sort: (d) => d.status },
    { label: 'WhatsApp', cls: 'c-more', hcls: 'c-more', get: (d) => waPill(d.whatsapp_status), sort: (d) => d.whatsapp_status },
    { label: 'Verification', cls: 'c-more', hcls: 'c-more', get: (d) => `${verPill(d.verification_status)}${d.verified_by_name ? `<small class="muted" style="display:block">${esc(d.verified_by_name)}${d.verification_date ? ' · ' + esc(fmtDate(d.verification_date)) : ''}</small>` : ''}`, sort: (d) => d.verification_status },
    { label: 'Actions', cls: 'act', nosort: true, get: (d) => `<span class="actions nowrap"><button type="button" class="btn sm" data-act="edit-driver-row" data-id="${d.id}" title="Edit ${esc(d.full_name)}" aria-label="Edit ${esc(d.full_name)}">${ICON.edit}<span class="lbl"> Edit</span></button></span>` }
  ];
  setTimeout(() => thumbsOnScreen($('#drv-table') || document), 0); // previews of the rows on this page only
  return tableHTML('drivers' + (cat || ''), cols, rows, { rowAttrs: (d) => `class="click" data-act="go" data-href="#/driver/${d.id}"`, empty: 'No drivers match these filters.', cards: 'compact', sizes: [25, 50] });
}
ACT['wa-open'] = (el) => { window.open(el.href, '_blank', 'noopener'); };
ACT.jump = (el) => { const t = document.getElementById(el.dataset.to); if (t) t.scrollIntoView({ block: 'start' }); };
ACT['toggle-filters'] = (el) => { S.ui.fOpen = !S.ui.fOpen; const box = el.closest('.filters'); if (box) box.classList.toggle('open', S.ui.fOpen); el.setAttribute('aria-expanded', S.ui.fOpen ? 'true' : 'false'); };
ACT['edit-driver-row'] = (el) => { const d = S.byId.get(el.dataset.id); if (d) driverForm(d); };
ACT['photo-open'] = (el) => openDriverPhotos(el.dataset.id, el.dataset.slot, el.dataset.file);
ACT['photo-add'] = (el) => { const d = S.byId.get(el.dataset.id); if (d) photoUploadForm(d, el.dataset.slot); };
ACT['new-driver'] = () => driverForm({}, S.route.cat ? { category: S.route.cat } : {});
ACT['export-drivers'] = (el) => exportRows((S.route.cat ? CAT[S.route.cat] + ' drivers' : 'All drivers'), DRIVER_EXPORT, sortRows(filterDrivers(F('drivers'), S.route.cat), [], {}), el.dataset.fmt);

// ---------------------------------------------------------------- driver profile
function pageProfile(id) {
  const d = S.byId.get(id);
  if (!d) return `<div class="empty"><h2>Driver not found</h2><p>The driver may have been removed. <a href="#/drivers">Back to drivers</a></p></div>`;
  const bans = S.bans.filter((b) => b.driver_id === id);
  const unbans = S.unbans.filter((u) => u.driver_id === id);
  const joins = S.joining.filter((j) => j.converted_driver_id === id || j.id === d.joining_id || (d.mobile_digits && d.mobile_digits.length === 10 && j.mobile_digits === d.mobile_digits));
  const active = bans.filter((b) => b.effective_status === 'active');
  const kv = (pairs) => `<dl class="kv">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd class="v" style="margin:0">${v || '<span class="muted">—</span>'}</dd></div>`).join('')}</dl>`;
  const banner = active.length ? `<div class="banner red">${ICON.ban.replace('<svg', '<svg style="width:22px;height:22px;stroke:#fff;fill:none;stroke-width:2"')}<div><b>Currently banned</b> – ${esc(active[0].reason_category)}: ${esc(active[0].reason)}<br><span class="small">Ban #${active[0].ban_no} · since ${esc(fmtDate(active[0].ban_date))} · ${active[0].expiry_date ? 'ends ' + esc(fmtDate(active[0].expiry_date)) : 'permanent'}</span></div><span style="flex:1"></span><button class="btn sm" data-act="ban" data-id="${active[0].id}">Open ban</button></div>`
    : d.ban_state === 'pending_verification' ? `<div class="banner amber"><b>A ban is waiting for verification.</b><span style="flex:1"></span><button class="btn sm" data-act="ban" data-id="${bans.find((b) => b.effective_status === 'pending_verification').id}">Open ban</button></div>` : '';
  S.profileId = id;
  return `<div class="ph" style="align-items:flex-start"><div class="pro-head">
      ${d.photo_file_id ? photoBox(d, 'driver', 'avatar') : `<div class="avatar">${esc(initials(d.full_name))}</div>`}
      <div class="t1"><h1>${esc(d.full_name)}</h1><p class="mono">${esc(d.driver_uid ? 'Driver ID ' + d.driver_uid : 'No Driver ID')} · ${esc(d.mobile || 'No mobile')} · S.No ${d.serial_no}</p>
      <div class="badges">${catPills(d)}${statusTag(d.status)}${waTag(d.whatsapp_status)}${verTag(d.verification_status)}${driverBanBadge(d)}</div></div></div>
    <div class="actions pro-acts">${telLink(d.mobile_digits, 'btn primary tel')}${waButton(d.mobile_digits, 'btn wa')}<button class="btn" data-act="edit-driver">${ICON.edit} Edit</button>
      ${d.whatsapp_status !== 'added' ? '<button class="btn" data-act="wa-added">Mark added to WhatsApp</button>' : ''}
      ${d.verification_status !== 'verified' ? '<button class="btn" data-act="mark-verified">Mark verified</button>' : ''}
      <button class="btn danger-q" data-act="new-ban">${ICON.ban} Record ban</button>
      ${isAdmin() ? '<button class="btn" data-act="drive-folder" title="Open this driver\'s private folder in Google Drive">Drive folder</button>' : ''}
      ${isAdmin() ? '<button class="btn ghost" data-act="del-driver" title="Delete driver">Delete</button>' : ''}</div></div>
  ${banner}
  ${dupCount(d) ? `<div class="banner amber">This phone number is also used by ${S.drivers.filter((x) => x.id !== d.id && x.mobile_digits === d.mobile_digits).map((x) => `<a href="#/driver/${x.id}"><b>${esc(x.full_name)}</b>${x.driver_uid ? ' (' + esc(x.driver_uid) + ')' : ''}</a>`).join(', ')}. Check whether it is the same person.</div>` : ''}
  <nav class="jump" aria-label="Sections of this profile">${[['photos', 'Photos'], ['details', 'Details'], ['cats', 'Categories'], ['docs', 'Documents'], ['bans', `Bans (${bans.length})`], ['visits', `Office visits (${joins.length})`], ['care', 'Incidents & feedback'], ['rc', 'Reckless & irregular'], ['activity', 'Activity']].map(([k, l]) => `<button type="button" data-act="jump" data-to="sec-${k}">${esc(l)}</button>`).join('')}</nav>
  <div class="card photos-card" id="sec-photos"><div class="card-h"><h2>Photos</h2><span class="small muted">Stored in Google Drive · only signed-in staff can see them</span></div>
    <div class="card-b photo-row">
      <div class="photo-slot"><div class="lbl">Driver photo</div>${photoBox(d, 'driver', 'lg')}
        <button type="button" class="btn sm" data-act="photo-add" data-id="${d.id}" data-slot="driver">${d.photo_file_id ? 'Replace photo' : ICON.plus + ' Add photo'}</button></div>
      <div class="photo-slot"><div class="lbl">Main vehicle photo</div>${photoBox(d, 'vehicle', 'lg')}
        <button type="button" class="btn sm" data-act="photo-add" data-id="${d.id}" data-slot="vehicle">${ICON.plus} Add vehicle photo</button></div>
      <div class="photo-more"><div class="lbl">Other vehicle photos</div><div id="pro-vphotos" class="small muted">${d.vehicle_photo_file_id ? 'Loading…' : 'None yet.'}</div></div>
    </div></div>
  <div class="grid g2" style="margin-top:14px" id="sec-details">
    <div class="card"><div class="card-h"><h2>Driver & registration</h2></div><div class="card-b">${kv([
      ['Driver name', esc(d.full_name)], ['Driver ID / UID', esc(d.driver_uid)], ['Mobile number', d.mobile ? esc(d.mobile) + ' ' + telLink(d.mobile_digits, 'icon-btn tel') + ' ' + waButton(d.mobile_digits, 'icon-btn wa') : ''], ['Vehicle category (main)', esc(CAT[d.category])],
      ['Additional service categories', (d.extra_categories || []).map((c) => esc(CAT[c])).join(', ')],
      ['Registration date', esc(fmtDate(d.registration_date))], ['Active / Inactive', statusPill(d.status)], ['HQ suspension status', esc(d.hq_suspension_status)],
      ['Added', `${esc(fmtDateTime(d.created_at))}${d.created_by_name ? ' by ' + esc(d.created_by_name) : d.source === 'import' ? ' · imported from ' + esc(d.source_sheet) + ' row ' + d.source_row : ''}`],
      ['Last updated', `${esc(fmtDateTime(d.updated_at))}${d.updated_by_name ? ' by ' + esc(d.updated_by_name) : ''}`]])}</div></div>
    <div class="card"><div class="card-h"><h2>Vehicle</h2></div><div class="card-b">${kv([
      ['Vehicle registration no.', d.vehicle_reg_no ? `<span class="mono">${esc(d.vehicle_reg_no)}</span>` : ''], ['Vehicle make & model', esc(makeModel(d))],
      ['Vehicle colour', esc(d.vehicle_colour)], ['Model year', esc(d.vehicle_year)], ['Vehicle ownership', esc(d.vehicle_ownership)]])}</div></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><div class="card-h"><h2>Verification & WhatsApp</h2></div><div class="card-b">${kv([
      ['Verification status', verPill(d.verification_status)], ['Verified by', esc(d.verified_by_name)], ['Verification date', esc(fmtDate(d.verification_date))],
      ['Physical / document check', esc(d.physical_verification)], ['Digital check', esc(d.digital_verification)],
      ['WhatsApp group', waPill(d.whatsapp_status)], ['Added to WhatsApp by', esc(d.whatsapp_added_by_name)], ['WhatsApp checked by', esc(d.whatsapp_checked_by_name)],
      ['WhatsApp note', esc(d.whatsapp_note)], ['Call status', esc(d.call_status)], ['Call dates', esc(d.call_dates)], ['Office visit', esc(d.office_visit)], ['Timeline days', esc(d.timeline_days)]])}</div></div>
    <div class="card"><div class="card-h"><h2>Staff remarks</h2></div><div class="card-b" style="white-space:pre-wrap">${d.remarks ? esc(d.remarks) : '<span class="muted">No remarks.</span>'}</div></div>
  </div>
  <div class="sec-title" id="sec-cats"><h2>Service categories</h2><button class="btn sm" data-act="add-cat" data-id="${d.id}">${ICON.plus} Add service category</button></div>
  <div class="card"><div class="card-b">
    <div class="cat-list">${driverCats(d).map((c) => `<div class="cat-item">${catPill(c)}<span class="small muted">${c === d.category ? 'Main category · Drive folder: Drivers / ' + esc(CAT[c]) : 'Additional'}</span>${c !== d.category && isManager() ? `<button class="btn sm ghost" data-act="remove-cat" data-id="${d.id}" data-cat="${c}">Remove</button>` : ''}</div>`).join('') || '<span class="muted">No category</span>'}</div>
    <p class="small muted" style="margin:10px 0 6px">One driver record for all categories: same Driver ID, photos, documents, Drive folder and history.</p>
    <div id="pro-cathist" class="small muted">Loading history…</div>
  </div></div>
  <div class="sec-title" id="sec-docs"><h2>Documents</h2></div>
  <div class="card"><div class="card-b" id="pro-docs"><div class="muted small">Loading documents…</div></div></div>
  <div class="sec-title" id="sec-bans"><h2>Ban history (${bans.length})</h2><button class="btn sm danger-q" data-act="new-ban">${ICON.plus} Record ban</button></div>
  <div id="pro-bans">${bans.length ? bans.map((b) => banCard(b, unbans.filter((u) => u.ban_id === b.id))).join('') : '<div class="note">No bans recorded for this driver.</div>'}</div>
  <div class="sec-title"><h2>Unban history (${unbans.length})</h2></div>
  ${unbans.length ? tableHTML('pro-unbans', [
    { label: 'Unban date', get: (u) => esc(fmtDate(u.unban_date)), sort: (u) => u.unban_date },
    { label: 'Ban', get: (u) => `#${u.ban_no} · ${esc(u.original_ban_reason)}`, nosort: true },
    { label: 'Original ban date', get: (u) => esc(fmtDate(u.original_ban_date)), nosort: true },
    { label: 'Unbanned by', get: (u) => esc(u.requested_by_name), nosort: true },
    { label: 'Approval', get: (u) => pill(u.approval_status === 'approved' ? 'Approved' : u.approval_status === 'pending' ? 'Pending' : 'Rejected', u.approval_status === 'approved' ? 'green' : u.approval_status === 'pending' ? 'amber' : 'red') + (u.approved_by_name ? `<small class="muted" style="display:block">${esc(u.approved_by_name)}</small>` : ''), nosort: true },
    { label: 'Reason / remarks', cls: 'wrap', get: (u) => esc(u.reason) + (u.decision_note ? `<br><i class="small">${esc(u.decision_note)}</i>` : ''), nosort: true }
  ], unbans, { pageSize: 100, cards: true }) : '<div class="note">No unbans.</div>'}
  <div class="sec-title" id="sec-visits"><h2>Office visit history (${joins.length})</h2></div>
  ${joins.length ? tableHTML('pro-join', [
    { label: 'Visit date', get: (j) => esc(fmtDate(j.visit_date) || j.visit_date_text || '') || '<span class="muted">—</span>', nosort: true },
    { label: 'Visits', get: (j) => `<b class="mono">${visitCount(j)}</b>`, nosort: true },
    { label: 'Category', get: (j) => j.category ? catPill(j.category) : '', nosort: true },
    { label: 'Priority', get: (j) => priPill(j.priority), nosort: true },
    { label: 'Called', get: (j) => yn(j.called), nosort: true },
    { label: 'Response', cls: 'wrap', get: (j) => esc(j.response || '') || '<span class="muted">—</span>', nosort: true },
    { label: 'Joined', get: (j) => visitJoined(j) ? pill('Yes', 'green') : pill('No', 'amber'), nosort: true },
    { label: 'Remark', cls: 'wrap', get: (j) => esc(j.remarks || ''), nosort: true }
  ], joins, { rowAttrs: (j) => `class="click" data-act="joining" data-id="${j.id}"`, pageSize: 100, cards: true }) : '<div class="note">No office visit recorded for this driver.</div>'}
  ${joins.filter((j) => j.converted_driver_id === id).map(fromRegistration).join('')}
  <div class="sec-title" id="sec-cmp"><h2>Complaints</h2><span class="actions"><button class="btn sm" data-act="new-complaint" data-kind="customer" data-driver="${id}">${ICON.plus} Customer Complaint</button><button class="btn sm" data-act="new-complaint" data-kind="driver" data-driver="${id}">${ICON.plus} Driver Complaint</button></span></div>
  <div id="pro-cmp">${cmpOfDriver(d)}</div>
  <div class="sec-title" id="sec-care"><h2>Ride incidents and customer feedback</h2></div>
  <div id="pro-care">${careOfDriver(d)}</div>
  <div class="sec-title" id="sec-rc"><h2>Reckless & Irregular Driver History</h2><span class="actions">${rcProfileBtns(id)}</span></div>
  <div id="pro-rc">${rcOfDriver(d)}</div>
  <div class="sec-title" id="sec-activity"><h2>Staff activity history</h2></div>
  <div class="card"><div class="card-b" id="pro-activity"><div class="muted small">Loading…</div></div></div>
  <div id="pro-raw"></div>`;
}
// what New Registration knew about this driver, for the ones moved from there
function fromRegistration(j) {
  const rows = [['Registration no.', j.serial_no], ['Moved to Driver Database', [fmtDateTime(j.converted_at), j.converted_by_name && 'by ' + j.converted_by_name].filter(Boolean).join(' ')], ['Name in registration', j.full_name], ['Phone', j.mobile],
    ['Address', j.address], ['Vehicle registration no.', j.vehicle_reg_no], ['Driving licence', j.dl_status], ['Documents submitted', (j.documents_submitted || []).join(', ')], ['Assigned admin', j.handled_by_name], ['Follow-up date', fmtDate(j.follow_up_date)]].filter(([, v]) => v);
  return `<details class="raw from-reg"><summary>All details from New Registration no. ${j.serial_no}</summary><dl class="kv" style="margin-top:10px">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="v" style="margin:0">${esc(v)}</dd></div>`).join('')}</dl><button type="button" class="btn sm" data-act="joining" data-id="${j.id}" style="margin-top:10px">Open the registration</button></details>`;
}
function banCard(b, unb) {
  const eff = b.effective_status;
  return `<div class="ban-card ${eff === 'active' ? 'active' : eff === 'pending_verification' ? 'pending' : ''}">
    <div class="row1"><div><b>Ban #${b.ban_no} · ${esc(b.reason_category)}</b> ${banPill(eff)}</div><button class="btn sm" data-act="ban" data-id="${b.id}">Open</button></div>
    <div style="margin:6px 0">${esc(b.reason)}${b.details ? `<div class="small muted" style="white-space:pre-wrap;margin-top:4px">${esc(b.details)}</div>` : ''}</div>
    <div class="small muted">${esc(fmtDate(b.ban_date))} · ${esc(b.duration_label)}${b.expiry_date ? ' · ends ' + esc(fmtDate(b.expiry_date)) : ''} · recorded by ${esc(b.banned_by_name)}
      ${b.verified_by_name ? ` · ${b.status === 'rejected' && !b.closed_at ? 'rejected' : 'verified'} by ${esc(b.verified_by_name)} (${esc(fmtDate(dateOfTs(b.verified_at)))})` : ''}
      ${b.closed_at ? ` · ${b.status === 'unbanned' ? 'unbanned' : 'cancelled'} by ${esc(b.closed_by_name)} (${esc(fmtDate(dateOfTs(b.closed_at)))})` : ''}
      · ${b.evidence_count ? plural(b.evidence_count, 'evidence file') : '<b>no evidence</b>'}</div>
    <div class="ev-slot" data-ban="${b.id}"></div></div>`;
}
async function afterProfile() {
  const id = S.profileId;
  if (S.route.q.to === 'rc' && S.rcJump !== location.hash + navAt) { S.rcJump = location.hash + navAt; const t = $('#sec-rc'); if (t) t.scrollIntoView({ block: 'start' }); } // opened from the reckless / irregular lists
  thumbsOnScreen();
  let ex;
  try { ex = await api('driverExtras', { driver_id: id }); } catch (e) {
    const box = $('#pro-activity'); if (box) box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`;
    const docs = $('#pro-docs'); if (docs) docs.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`;
    return;
  }
  if (S.profileId !== id) return; // moved to another page meanwhile
  const box = $('#pro-activity');
  if (box) box.innerHTML = activityList(ex.activity);
  const ch = $('#pro-cathist');
  if (ch) ch.outerHTML = categoryHistoryHTML(ex.category_history || []);
  const raw = $('#pro-raw');
  if (raw && ex.original_data) raw.innerHTML = `<div class="card" style="margin-top:14px"><div class="card-b">${rawDetails(ex.original_data)}</div></div>`;
  drawDocs($('#pro-docs'), { kind: 'driver_document', driver_id: id }, ex.files.filter((f) => f.kind !== 'ban_evidence'));
  const dd = S.byId.get(id), vbox = $('#pro-vphotos');
  if (dd && vbox) {
    const more = ex.files.filter((f) => f.doc_type === PHOTO_SLOT.vehicle && f.kind === 'driver_document' && f.id !== dd.vehicle_photo_file_id);
    vbox.className = more.length ? 'mini-photos' : 'small muted';
    vbox.innerHTML = more.length ? more.map((f) => photoBox(Object.assign({}, dd, { vehicle_photo_file_id: f.id }), 'vehicle', 'sm')).join('') : 'None yet.';
    thumbsOnScreen(vbox);
  }
  const evAll = ex.files.filter((f) => f.kind === 'ban_evidence');
  if (!evAll.length) return;
  let urls = {};
  try { urls = await thumbUrls(evAll); } catch (e) { urls = {}; }
  for (const slot of $$('.ev-slot')) {
    const list = evAll.filter((e) => e.ban_id === slot.dataset.ban);
    if (!list.length) continue;
    slot.innerHTML = evidenceGrid(list, urls);
    slot.addEventListener('click', (e) => { const t = e.target.closest('[data-act="view-ev"]'); if (t) { e.stopPropagation(); openViewer(list, +t.dataset.i, urls); } }, true);
  }
}
const profileDriver = () => S.byId.get(S.profileId);
ACT['edit-driver'] = () => driverForm(profileDriver());
ACT['wa-added'] = () => quickDriverUpdate(profileDriver(), { whatsapp_status: 'added' }, 'Marked as added to the WhatsApp group.');
ACT['mark-verified'] = async () => {
  if (await confirmBox(`Mark <b>${esc(profileDriver().full_name)}</b> as verified by you today?`, { ok: 'Mark verified' }))
    quickDriverUpdate(profileDriver(), { verification_status: 'verified', verified_by: null, verification_date: null }, 'Driver marked as verified.');
};
ACT['new-ban'] = () => banForm(S.route.name === 'driver' ? profileDriver() : null);
ACT['del-driver'] = () => deleteDriver(profileDriver());
// Admin: open the driver's private Drive folder. The tab is opened at the click so
// phones and browsers do not block it, then pointed at the folder.
ACT['drive-folder'] = async (el) => {
  const d = profileDriver(); if (!d) return;
  const w = window.open('', '_blank');
  if (w) { try { w.opener = null; w.document.title = 'Opening Drive folder…'; w.document.body.textContent = 'Opening the Google Drive folder…'; } catch (e) { /* ignore */ } }
  el.disabled = true;
  try {
    const r = await api('driverFolder', { driver_id: d.id });
    if (w && !w.closed) w.location.href = r.url;
    else window.location.href = r.url;
  } catch (e) {
    if (w && !w.closed) w.close();
    toast(errMsg(e), 'err');
  } finally { el.disabled = false; }
};
ACT.ban = (el) => banDetail(el.dataset.id);
ACT.joining = (el) => { const j = S.joining.find((x) => x.id === el.dataset.id); if (j) joiningDetail(j); };

// ---------------------------------------------------------------- new registration (the former office visit register)
// One record per person. Older links from the dashboard (?st=…) still work as a removable filter.
const visitLast = (j) => j.visit_date || dateOfTs(j.created_at) || '';
function filterJoining(f, cat) {
  const today = todayIST();
  cat = f.cat || cat;
  const rows = S.joining.filter((j) => {
    if (cat === 'none' ? j.category : cat && j.category !== cat) return false;
    if (f.st === 'open') { if (!JOIN_OPEN.includes(j.joining_status)) return false; }
    else if (f.st === 'followup') { if (!(j.follow_up_date && j.follow_up_date <= today && JOIN_OPEN.includes(j.joining_status))) return false; }
    else if (f.st && j.joining_status !== f.st) return false;
    if (f.pri && (f.pri === 'none' ? j.priority : j.priority !== f.pri)) return false;
    if (f.joined && (f.joined === 'yes') !== visitJoined(j)) return false;
    if (f.called && (f.called === 'yes' ? j.called !== 'yes' : j.called === 'yes')) return false;
    if (f.follow && !visitFollowUp(j)) return false;
    // moved to the Driver Database: no longer in this list (stage transferred = the moved ones, everyone = both)
    if (f.stage !== 'everyone' && (f.stage ? regStage(j) !== f.stage : j.converted_driver_id)) return false;
    if ((f.from || f.to) && !inRange(visitLast(j), f.from, f.to)) return false;
    return serialHit(f.q, j.serial_no) || searchHit(f.q, j.full_name, j.mobile, j.driver_uid);
  });
  // latest office visit first
  return rows.map((j) => [visitLast(j), j]).sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[1].serial_no - a[1].serial_no)).map((x) => x[1]);
}
function pageJoining(cat) {
  const f = F('joining');
  if (cat && S.ui.joinRouteCat !== cat) { f.cat = cat; } // #/joining/<category> opens with that category chosen
  S.ui.joinRouteCat = cat;
  S.redraw = () => { const el = $('#join-table'); if (el) el.innerHTML = joiningTable(); };
  const all = S.joining.filter((j) => !j.converted_driver_id), joined = all.filter(visitJoined).length, moved = S.joining.length - all.length;
  const on = (k) => (f.stage ? false : k === 'all' ? !f.joined && !f.follow : k === 'follow' ? !!f.follow : !f.follow && f.joined === k) ? 'on' : '';
  const card = (k, label, n, col, hint) => `<button type="button" class="stat ${on(k)}" data-act="visit-card" data-v="${k}" title="${esc(hint)}"><div class="lbl"><span class="dot" style="background:${col}"></span>${esc(label)}</div><div class="num">${num(n)}</div></button>`;
  const noCat = all.some((j) => !j.category);
  const stChip = f.st ? `<span class="chip on">Status: ${esc(f.st === 'open' ? 'Open' : f.st === 'followup' ? 'Follow-up date due' : (JOIN[f.st] || [f.st])[0])} <button type="button" class="x" data-act="set-f" data-k="st" data-v="" aria-label="Remove status filter">×</button></span>` : '';
  return `<div class="ph"><div><h1>New Registration</h1><p>One record per person who visits the office. A repeat visit updates the same record.</p></div>
    <div class="actions">${exportButtons('export-joining')}<button class="btn primary" data-act="new-joining">${ICON.plus} New Registration</button></div></div>
  <div class="stats visit-stats">
    ${card('all', 'In New Registration', all.length, 'var(--blue)', 'Everyone not yet moved to the Driver Database')}
    ${card('no', 'Not Joined Yet', all.length - joined, 'var(--amber)', 'Everyone who has not joined')}
    ${card('yes', 'Joined, ready to move', joined, 'var(--green)', 'Joined and not yet moved to the Driver Database')}
    ${card('follow', 'Follow-up Required', all.filter(visitFollowUp).length, 'var(--red)', 'Not joined, and not called yet or High priority')}
  </div>
  <div class="tabs">${[['', 'All Visitors'], ['new', 'New Visitors'], ['progress', 'In Progress'], ['documents', 'Documents Pending'], ['joined', 'Joined'], ['not_joined', 'Not Joined']].map(([k, l]) => { const n = k ? all.filter((j) => regStage(j) === k).length : all.length; return `<button class="${(f.stage || '') === k ? 'on' : ''}" data-act="reg-tab" data-v="${k}">${l}<span class="n ${k === 'joined' && n ? 'alert' : ''}">${num(n)}</span></button>`; }).join('')}</div>
  ${f.stage === 'transferred' || f.stage === 'everyone' ? `<div class="note" style="margin-bottom:12px">${f.stage === 'everyone' ? 'Everyone who ever visited, with the people already moved to the Driver Database.' : 'These people were moved to the Driver Database. All their registration details are kept here and on the driver\'s profile.'} <a href="#" data-act="reg-tab" data-v="">Back to New Registration</a></div>`
    : joined && f.stage !== 'joined' ? `<div class="banner green move-hint"><span><b>${plural(joined, 'person has', 'people have')} joined.</b> Move them to the Driver Database so only open registrations stay here.</span><span style="flex:1"></span><button type="button" class="btn sm" data-act="reg-tab" data-v="joined">Choose</button><button type="button" class="btn sm ok" data-act="move-all-joined">Move all ${num(joined)}</button></div>` : ''}
  ${foldFilters(Object.assign({}, f, { stage: '' }), `
    ${optSel('cat', f.cat, catOptions().concat(noCat ? [['none', 'No category']] : []), 'All categories')}
    ${optSel('pri', f.pri, Object.entries(PRIORITY).map(([k, v]) => [k, v[0] + ' priority']).concat([['none', 'Priority not set']]), 'Any priority')}
    ${optSel('joined', f.joined, [['no', 'Not joined yet'], ['yes', 'Joined']], 'Joined / not joined')}
    ${optSel('called', f.called, [['yes', 'Called'], ['no', 'Not called']], 'Called / not called')}
    ${stChip}${f.follow ? '<span class="chip on">Follow-up required <button type="button" class="x" data-act="set-f" data-k="follow" data-v="" aria-label="Remove follow-up filter">×</button></span>' : ''}${dateRange(f, 'Visit date')}${clearBtn(Object.assign({}, f, { stage: '' }))}`,
    `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search name, phone, Driver ID or serial no." aria-label="Search visitors">`)}
  <div id="join-table">${joiningTable()}</div>
  ${moved && f.stage !== 'transferred' && f.stage !== 'everyone' ? `<p class="small muted moved-link">${plural(moved, 'person', 'people')} already moved to the Driver Database. <a href="#" data-act="reg-tab" data-v="transferred">View them</a></p>` : ''}`;
}
const yn = (v) => v === 'yes' ? '<span class="pill green">Yes</span>' : v === 'no' ? '<span class="pill outline">No</span>' : '<span class="muted small">—</span>';
const priPill = (p) => PRIORITY[p] ? `<span class="pill ${PRIORITY[p][1]}">${PRIORITY[p][0]}</span>` : '<span class="muted small">—</span>';
function joiningTable() {
  const rows = filterJoining(F('joining'));
  if (F('joining').stage === 'joined' || F('joining').stage === 'transferred') return transferTable(rows);
  return tableHTML('visits', [
    { label: 'Name', cls: 'name', get: (j) => `<b>${esc(j.full_name)}</b>`, sort: (j) => norm(j.full_name) },
    { label: 'Driver ID', get: (j) => j.driver_uid ? `<span class="mono">${esc(j.driver_uid)}</span>` : '<span class="muted small">—</span>', sort: (j) => j.driver_uid },
    { label: 'Phone', get: (j) => j.mobile ? `<span class="mono">${esc(j.mobile)}</span>` : '<span class="muted small">—</span>', sort: (j) => j.mobile },
    { label: 'Category', get: (j) => j.category ? catPill(j.category) : '<span class="muted small">—</span>', sort: (j) => j.category },
    { label: 'Visit Date', get: (j) => esc(fmtDate(j.visit_date) || j.visit_date_text || '') || '<span class="muted small">—</span>', sort: (j) => visitLast(j) },
    { label: 'Visits', get: (j) => `<b class="mono">${visitCount(j)}</b>`, sort: (j) => visitCount(j) },
    { label: 'Priority', get: (j) => priPill(j.priority), sort: (j) => ({ high: 1, medium: 2, low: 3 })[j.priority] },
    { label: 'Called', get: (j) => yn(j.called), sort: (j) => j.called },
    { label: 'Response', cls: 'wrap', get: (j) => j.response ? `<span class="small">${esc(j.response)}</span>` : '<span class="muted small">—</span>', sort: (j) => j.response },
    { label: 'Status', get: (j) => (j.converted_driver_id ? pill('Moved', 'dark') : regPill(j)), sort: (j) => Object.keys(REG).indexOf(regStage(j)) },
    { label: 'Action', cls: 'act', nosort: true, get: (j) => `<button type="button" class="btn sm" data-act="joining" data-id="${j.id}">${ICON.edit} View / Edit</button>` }
  ], rows, { rowAttrs: (j) => `class="click" data-act="joining" data-id="${j.id}"`, empty: 'No visitors match these filters.', cards: true });
}
// Joined Registrations (waiting to be moved) and the ones already transferred
function transferTable(rows) {
  const done = F('joining').stage === 'transferred';
  return (done ? '' : moveBar(rows)) + tableHTML('visits-tr', (done ? [] : [{ label: 'Select', cls: 'pickc', nosort: true, get: pickBox }]).concat([
    { label: 'S.No', get: (j) => `<span class="mono">${j.serial_no}</span>`, sort: (j) => j.serial_no },
    { label: 'Name', cls: 'name', get: (j) => `<b>${esc(j.full_name)}</b><small>${esc(j.mobile || 'no phone')}</small>`, sort: (j) => norm(j.full_name) },
    { label: 'Driver ID', get: (j) => `<span class="mono">${esc(j.driver_uid || '') || '<span class="muted small">—</span>'}</span>`, sort: (j) => j.driver_uid },
    { label: 'Category', get: (j) => j.category ? catPill(j.category) : '<span class="muted small">—</span>', sort: (j) => j.category },
    { label: 'Visit Date', get: (j) => esc(fmtDate(j.visit_date) || j.visit_date_text || '') || '<span class="muted small">—</span>', sort: (j) => visitLast(j) },
    { label: 'Status', get: (j) => (j.converted_driver_id ? pill('Moved', 'dark') : regPill(j)), nosort: true },
    { label: 'Assigned Admin', get: (j) => `<span class="small">${esc(j.handled_by_name || '') || '<span class="muted">—</span>'}</span>`, sort: (j) => j.handled_by_name },
    { label: 'Remarks', cls: 'wrap', get: (j) => `<span class="small clamp">${esc(j.remarks || '') || '<span class="muted">—</span>'}</span>`, nosort: true },
    { label: done ? 'Moved to' : 'Driver Database', cls: 'p2', get: (j) => { const d = S.byId.get(j.converted_driver_id), x = S.byId.get(j.matching_driver_id); return done ? `<span class="small">${d ? `<a href="#/driver/${d.id}">${esc(d.driver_uid || d.full_name)}</a>` : 'Linked'}</span><small>${esc(j.converted_by_name || 'Imported')}${j.converted_at ? ' · ' + esc(fmtDateTime(j.converted_at)) : ''}</small>` : `${pill('Not moved yet', 'amber')}${x ? `<small>Phone matches driver ${esc(x.full_name)}</small>` : ''}`; }, sort: (j) => j.converted_at },
    { label: 'Action', cls: 'act', nosort: true, get: (j) => (done ? (S.byId.has(j.converted_driver_id) ? `<button type="button" class="btn sm" data-act="go" data-href="#/driver/${j.converted_driver_id}">Open driver</button>` : '') : `<button type="button" class="btn sm ok two-line" data-act="transfer" data-id="${j.id}">Move to Driver Database</button>`) }
  ]), rows, { rowAttrs: (j) => `class="click" data-act="joining" data-id="${j.id}"`, empty: done ? 'Nobody moved matches these filters.' : 'Nobody is waiting to be moved.', cards: true });
}
ACT.transfer = (el) => { const j = S.joining.find((x) => x.id === el.dataset.id); if (j) transferForm(j); };
ACT['reg-tab'] = (el) => { const f = F('joining'); f.stage = el.dataset.v; f.joined = ''; f.follow = ''; f.st = ''; if (S.ui.visits) S.ui.visits.page = 0; if (S.ui['visits-tr']) S.ui['visits-tr'].page = 0; render(); };
ACT['visit-card'] = (el) => {
  const f = F('joining'), v = el.dataset.v; f.stage = '';
  f.follow = v === 'follow' ? '1' : '';
  f.joined = v === 'yes' || v === 'no' ? v : '';
  render();
};
ACT['new-joining'] = () => joiningForm({}, F('joining').cat && F('joining').cat !== 'none' ? { category: F('joining').cat } : {});
ACT['set-f'] = (el) => { F(S.page)[el.dataset.k] = el.dataset.v; render(); };
ACT['export-joining'] = (el) => {
  const c = F('joining').cat;
  exportRows('New Registration' + (c && c !== 'none' ? ' ' + CAT[c] : ''), [
    ['Name', (j) => j.full_name], ['Driver ID', (j) => j.driver_uid], ['Phone Number', (j) => j.mobile], ['Category', (j) => CAT[j.category] || ''],
    ['Office Visit Date', (j) => j.visit_date || j.visit_date_text], ['Number of Visits', (j) => visitCount(j)], ['Priority', (j) => (PRIORITY[j.priority] || [''])[0]],
    ['Called Him', (j) => j.called === 'yes' ? 'Yes' : j.called === 'no' ? 'No' : ''], ['His Response', (j) => j.response], ['Remark', (j) => j.remarks],
    ['Registration Status', (j) => REG[regStage(j)][0]], ['Joined Now', (j) => visitJoined(j) ? 'Yes' : 'No'], ['Moved to Driver Database', (j) => j.converted_driver_id ? 'Yes' : 'No'], ['Moved By', (j) => j.converted_by_name], ['Moved On', (j) => fmtDateTime(j.converted_at)], ['Linked Driver ID', (j) => (S.byId.get(j.converted_driver_id) || {}).driver_uid], ['Follow-up Required', (j) => visitFollowUp(j) ? 'Yes' : 'No'],
    ['Serial No', (j) => j.serial_no], ['Address', (j) => j.address], ['Registered Driver', (j) => j.converted_driver_id ? (S.byId.get(j.converted_driver_id) || {}).full_name : ''],
    ['Vehicle Registration Number', (j) => j.vehicle_reg_no], ['Driving Licence Status', (j) => j.dl_status],
    ['Documents Submitted', (j) => (j.documents_submitted || []).join(', ')], ['Assigned Admin', (j) => j.handled_by_name], ['Follow-up Date', (j) => j.follow_up_date],
    ['Recorded', (j) => fmtDateTime(j.created_at)], ['Source', (j) => j.source === 'import' ? `${j.source_sheet} row ${j.source_row}` : 'Entered in app']
  ], filterJoining(F('joining')), el.dataset.fmt);
};

// ---------------------------------------------------------------- bans
function filterBans(f) {
  return S.bans.filter((b) => {
    if (f.tab === 'due') { if (!b.unban_due) return false; }
    else if (f.tab && f.tab !== 'all' && b.effective_status !== f.tab) return false;
    if (f.cat && !banInCat(b, f.cat)) return false;
    if (f.staff && b.banned_by !== f.staff && b.verified_by !== f.staff && b.closed_by !== f.staff) return false;
    if (f.reason && b.reason_category !== f.reason) return false;
    if (f.ev === 'yes' && !b.evidence_count) return false;
    if (f.ev === 'no' && b.evidence_count) return false;
    if ((f.from || f.to) && !inRange(b.ban_date, f.from, f.to)) return false;
    return searchHit(f.q, b.driver_name, b.driver_uid, b.driver_mobile, b.reason, String(b.ban_no));
  });
}
function pageBans() {
  const f = F('bans');
  if (f.tab == null) f.tab = unbanDue().length ? 'due' : S.bans.some((b) => b.effective_status === 'pending_verification') ? 'pending_verification' : 'all';
  const n = (s) => S.bans.filter((b) => b.effective_status === s).length;
  S.redraw = () => { const el = $('#ban-table'); if (el) el.innerHTML = bansTable(); };
  return `<div class="ph"><div><h1>Ban management</h1><p>Every ban stays here permanently – including expired, unbanned and rejected ones.</p></div>
    <div class="actions">${exportButtons('export-bans')}<button class="btn danger" data-act="new-ban">${ICON.ban} Record ban</button></div></div>
  ${f.tab === 'due' && unbanDue().length ? `<div class="banner amber" style="margin-top:0">These bans have reached their last day. Check each one and unban the driver. ${isManager() ? '' : 'You can do this yourself; no approval is needed.'}</div>` : ''}
  <div class="tabs"><button class="${f.tab === 'due' ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="due">Unban due<span class="n ${unbanDue().length ? 'alert' : ''}">${unbanDue().length}</span></button><button class="${f.tab === 'all' ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="all">All<span class="n">${S.bans.length}</span></button>
    ${BAN_ORDER.map((s) => `<button class="${f.tab === s ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${s}">${esc(BAN[s][0])}<span class="n ${s === 'pending_verification' && n(s) ? 'alert' : ''}">${n(s)}</span></button>`).join('')}</div>
  ${foldFilters(Object.assign({}, f, { tab: '' }), `${optSel('cat', f.cat, catOptions(), 'All categories')}${optSel('reason', f.reason, BAN_REASONS.map((x) => [x, x]), 'Any reason')}
    ${optSel('ev', f.ev, [['yes', 'With evidence'], ['no', 'No evidence']], 'Evidence: any')}${staffSelect('staff', f.staff, 'Any staff member')}${dateRange(f, 'Ban date')}${clearBtn(Object.assign({}, f, { tab: '' }))}`, `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search driver, Driver ID, mobile, ban no." aria-label="Search bans">`)}
  <div id="ban-table">${bansTable()}</div>`;
}
function bansTable() {
  return tableHTML('bans', [
    ...(F('bans').tab === 'due' ? [{ label: 'Action', nosort: true, get: (b) => S.unbans.some((u) => u.ban_id === b.id && u.approval_status === 'pending') ? pill('Waiting for approval', 'amber') : `<button type="button" class="btn sm primary" data-act="unban" data-id="${b.id}">Unban</button>` }] : []),
    { label: 'Ban #', get: (b) => `<span class="mono">#${b.ban_no}</span>`, sort: (b) => b.ban_no },
    { label: 'Driver', cls: 'name', get: (b) => `<b>${esc(b.driver_name)}</b><small>${esc(b.driver_uid || 'no ID')} · ${esc(b.driver_mobile || '')}</small>`, sort: (b) => norm(b.driver_name) },
    { label: 'Category', get: (b) => catPill(b.driver_category), sort: (b) => b.driver_category },
    { label: 'Ban date', get: (b) => esc(fmtDate(b.ban_date)), sort: (b) => b.ban_date },
    { label: 'Duration / last day', get: (b) => `${esc(b.duration_label)}<small class="muted" style="display:block">${esc(lastDayText(b))}</small>${b.unban_due ? pill('Unban due', 'amber') : ''}`, sort: (b) => b.last_day || '9999' },
    { label: 'Reason', cls: 'wrap', get: (b) => `<b class="small">${esc(b.reason_category)}</b><br><span class="small">${esc(b.reason)}</span>`, sort: (b) => b.reason_category },
    { label: 'Evidence', get: (b) => b.evidence_count ? pill(plural(b.evidence_count, 'file'), 'blue') : pill('None', 'outline'), sort: (b) => b.evidence_count },
    { label: 'Banned by', get: (b) => esc(b.banned_by_name), sort: (b) => b.banned_by_name },
    { label: 'Verified by', get: (b) => esc(b.verified_by_name || '') + (b.verified_at ? `<small class="muted" style="display:block">${esc(fmtDate(dateOfTs(b.verified_at)))}</small>` : ''), sort: (b) => b.verified_by_name },
    { label: 'Status', get: (b) => banPill(b.effective_status), sort: (b) => BAN_ORDER.indexOf(b.effective_status) }
  ], filterBans(F('bans')), { rowAttrs: (b) => `class="click" data-act="ban" data-id="${b.id}"`, empty: 'No bans here.', cards: true });
}
ACT['export-bans'] = (el) => exportRows('Driver bans', [
  ['Ban No', (b) => b.ban_no], ['Driver Name', (b) => b.driver_name], ['Driver ID / UID', (b) => b.driver_uid], ['Mobile Number', (b) => b.driver_mobile],
  ['Vehicle Category', (b) => CAT[b.driver_category]], ['Ban Date', (b) => b.ban_date], ['Ban Duration', (b) => b.duration_label], ['Ban Expiry Date', (b) => b.expiry_date || 'Permanent'],
  ['Ban Reason', (b) => b.reason_category], ['Short Reason', (b) => b.reason], ['Detailed Explanation', (b) => b.details], ['Banned By', (b) => b.banned_by_name],
  ['Evidence Files', (b) => b.evidence_count], ['No-evidence Note', (b) => b.no_evidence_note], ['Verification Status', (b) => b.verified_at ? (b.status === 'rejected' && !b.closed_at ? 'Rejected' : 'Verified') : 'Pending'],
  ['Verified By', (b) => b.verified_by_name], ['Verification Date', (b) => b.verified_at ? dateOfTs(b.verified_at) : ''], ['Verifier Note', (b) => b.verification_note],
  ['Current Ban Status', (b) => BAN[b.effective_status][0]], ['Closed By', (b) => b.closed_by_name], ['Closed On', (b) => b.closed_at ? dateOfTs(b.closed_at) : ''], ['Close Reason', (b) => b.close_reason],
  ['Recorded At', (b) => fmtDateTime(b.created_at)]
], filterBans(F('bans')), el.dataset.fmt);
