/* complaints.js: Customer Complaints and Driver Complaints: register, follow up, search, reports, Excel.
   The list comes with the ride incidents after the first screen; contact history and evidence load only when a complaint is opened.
   WhatsApp and push messages are recorded here, not sent. */
'use strict';

const CMP_KIND = { customer: 'Customer Complaint', driver: 'Driver Complaint' };
const CMP_CAT = {
  customer: { driver_behaviour: 'Driver behaviour', extra_charges: 'Extra charges / overcharging', ride_refused: 'Driver cancelled or refused the ride', late_no_pickup: 'Driver late or did not reach pickup', unsafe_driving: 'Unsafe driving',
    vehicle_issue: 'Vehicle condition or different vehicle', payment_refund: 'Payment or refund', lost_item: 'Lost item', app_issue: 'App or technical issue', other: 'Other' },
  driver: { customer_behaviour: 'Customer behaviour', not_paid: 'Customer did not pay / paid less', no_show: 'Customer cancelled or did not come', wrong_location: 'Wrong pickup or drop location', fake_booking: 'Fake booking',
    vehicle_damage: 'Damage to the vehicle', payout_incentive: 'Payout or incentive', app_account: 'App or account issue', safety: 'Safety problem', other: 'Other' }
};
// the words shown to staff; the stored values are older (pending, investigating, rejected). Only an Admin sets Verified.
const CMP_STATUS = { pending: ['New', 'amber'], investigating: ['Under Review', 'blue'], verified: ['Verified', 'red'], resolved: ['Resolved', 'green'], rejected: ['Dismissed', 'grey'] };
const cmpStatusOpts = () => opts(CMP_STATUS).filter(([k]) => (k !== 'rejected' || isManager()) && (k !== 'verified' || isAdmin()));
const CMP_METHOD = { call: 'Call', whatsapp: 'WhatsApp', push: 'Push Notification', note: 'Internal note' };
const CMP_METHOD_CLS = { call: 'green', whatsapp: 'green', push: 'blue', note: 'outline' };
const CMP_EV_TYPES = ['Screenshot', 'Photo', 'Chat screenshot', 'Payment proof', 'Call recording', 'Video', 'Other document'];
ICON.flag = '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4.5c4-2 7 2 13 0v9c-6 2-9-2-13 0"/></svg>';
ICON.chart = '<svg viewBox="0 0 24 24"><path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/></svg>';

const cmpNo = (c) => (c.kind === 'driver' ? 'DC-' : 'CC-') + pad4(c.cmp_no);
const cmpCat = (c) => CMP_CAT[c.kind][c.category] || '';
const cmpDone = (c) => c.status === 'resolved' || c.status === 'rejected';
const cmpAll = () => (S.complaints || []).filter((c) => !c.removed_at);
const cmpById = (id) => (S.complaints || []).find((c) => c.id === id);
// the driver as in the Driver Database now; what was typed when the driver is not in it
function cmpDrv(c) {
  const d = c.driver_id && S.byId.get(c.driver_id);
  return d ? { d, name: d.full_name, uid: d.driver_uid, mobile: d.mobile, cat: d.category } : { d: null, name: c.driver_name, uid: c.driver_uid, mobile: c.driver_mobile, cat: c.vehicle_category };
}
const cmpDrvKey = (c) => (c.driver_id ? 'd' + c.driver_id : c.driver_uid ? 'u' + c.driver_uid.toLowerCase() : mobileKey(c.driver_mobile).length === 10 ? 'm' + mobileKey(c.driver_mobile) : '');
const cmpCusKey = (c) => { const k = mobileKey(c.customer_mobile); return k.length === 10 ? k : ''; };
const cmpOpenN = (kind) => cmpAll().filter((c) => c.kind === kind && !cmpDone(c)).length;
// who has two or more complaints against them (dismissed ones do not count)
function cmpRepeated(list) {
  const drivers = new Map(), customers = new Map(), add = (m, k, c) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
  list.forEach((c) => { if (c.status !== 'rejected') { if (c.kind === 'customer') add(drivers, cmpDrvKey(c), c); else add(customers, cmpCusKey(c), c); } });
  const top = (m) => [...m.entries()].filter(([, l]) => l.length > 1).sort((a, b) => b[1].length - a[1].length);
  return { drivers: top(drivers), customers: top(customers) };
}
// complaints about or by the same driver, or the same customer phone
const cmpOfDrv = (key, self) => (key ? cmpAll().filter((c) => c.id !== self && cmpDrvKey(c) === key) : []);
const cmpOfCus = (key, self) => (key ? cmpAll().filter((c) => c.id !== self && cmpCusKey(c) === key) : []);
function knownCustomer(key) {
  if (!key) return '';
  const hit = cmpAll().concat(S.incidents || [], S.feedback || []).find((x) => x.customer_name && mobileKey(x.customer_mobile) === key);
  return hit ? hit.customer_name : '';
}
const priPillC = (p) => (PRIORITY[p] ? pill(PRIORITY[p][0], PRIORITY[p][1]) : '');
const cusLink = (c, text) => { const k = cmpCusKey(c); return k ? `<a href="#/customer/${k}">${text}</a>` : text; };

// ---------------------------------------------------------------- lists: Customer Complaints, Driver Complaints, All
const CMP_PAGE = { 'customer-complaints': 'customer', 'driver-complaints': 'driver', complaints: '' };
const cmpTabsBar = (on) => `<div class="chips cmp-tabs" role="navigation" aria-label="Complaint sections">${[['customer-complaints', 'Customer Complaints'], ['driver-complaints', 'Driver Complaints'], ['complaints', 'All complaints'], ['complaint-reports', 'Reports']]
  .map(([r, l]) => `<a class="chip ${on === r ? 'on' : ''}" href="#/${r}">${l}</a>`).join('')}</div>`;
const newBtns = (kind) => (kind === 'driver' ? ['driver'] : kind === 'customer' ? ['customer'] : ['customer', 'driver']).map((k) => `<button class="btn primary" data-act="new-complaint" data-kind="${k}">${ICON.plus} ${CMP_KIND[k]}</button>`).join('');
function filterComplaints(f, kind) {
  const rem = f.tab === 'removed';
  let rep = null;
  if (f.rep) { const r = cmpRepeated(cmpAll()); rep = { customer: new Set(r.drivers.map(([k]) => k)), driver: new Set(r.customers.map(([k]) => k)) }; }
  return (S.complaints || []).filter((c) => {
    if (!!c.removed_at !== rem || (kind && c.kind !== kind)) return false;
    if (!rem && f.tab && f.tab !== 'all' && (f.tab === 'open' ? cmpDone(c) : c.status !== f.tab)) return false;
    if ((f.ccat && c.kind + ':' + c.category !== f.ccat) || (f.pri && c.priority !== f.pri) || (f.asg && c.assigned_to !== f.asg) || (f.by && c.created_by !== f.by)) return false;
    if (rep && !rep[c.kind].has(c.kind === 'customer' ? cmpDrvKey(c) : cmpCusKey(c))) return false;
    if (!inRange(c.complaint_date, f.from, f.to)) return false;
    const d = cmpDrv(c);
    if (f.cat && d.cat !== f.cat) return false;
    if (/^(cc|dc)[-\s]?\d+$/i.test((f.q || '').trim())) return cmpNoHit(f.q, c); // a complaint ID: only that complaint
    return !f.q || cmpNoHit(f.q, c) || searchHit(f.q, cmpNo(c), c.ride_id, c.customer_name, c.customer_mobile, d.name, d.uid, d.mobile, c.driver_mobile, c.driver_uid);
  });
}
// "CC-12", "cc 0012" or "12"
function cmpNoHit(q, c) { const m = /^(cc|dc)?[-\s]?0*(\d{1,5})$/i.exec(q.trim()); return !!m && Number(m[2]) === c.cmp_no && (!m[1] || m[1].toLowerCase() === (c.kind === 'driver' ? 'dc' : 'cc')); }
const cmpCatOpts = (kind) => (kind ? [kind] : ['customer', 'driver']).flatMap((k) => Object.entries(CMP_CAT[k]).map(([v, l]) => [k + ':' + v, kind ? l : (k === 'driver' ? 'Driver: ' : 'Customer: ') + l]));
function pageComplaints() {
  const kind = CMP_PAGE[S.page], f = F(S.page);
  if (!f.tab) f.tab = 'all';
  const title = kind ? CMP_KIND[kind] + 's' : 'All Complaints', sub = kind === 'customer' ? 'Complaints made by customers.' : kind === 'driver' ? 'Complaints made by drivers.' : 'Customer and driver complaints together.';
  const head = `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${S.complaints ? exportButtons('export-complaints') : ''}${newBtns(kind)}</div></div>${cmpTabsBar(S.page)}`;
  if (!S.complaints) return head + careWait();
  S.redraw = () => { const el = $('#cmp-table'); if (el) el.innerHTML = complaintsTable(kind); };
  const L = cmpAll().filter((c) => !kind || c.kind === kind), n = (s) => L.filter((c) => c.status === s).length, gone = S.complaints.filter((c) => c.removed_at && (!kind || c.kind === kind)).length;
  const tabs = [['all', 'All', L.length], ...Object.entries(CMP_STATUS).map(([k, v]) => [k, v[0], n(k)])];
  if (gone) tabs.push(['removed', 'Removed', gone]);
  const bare = Object.assign({}, f, { tab: '' });
  return `${head}${careMore()}
  <div class="tabs">${tabs.map(([k, l, c]) => `<button class="${f.tab === k ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${k}">${l}<span class="n ${k === 'pending' && c ? 'alert' : ''}">${num(c)}</span></button>`).join('')}</div>
  ${dateChips(f)}
  ${foldFilters(bare, `${optSel('ccat', f.ccat, cmpCatOpts(kind), 'Any complaint category')}${optSel('pri', f.pri, opts(PRIORITY), 'Any priority')}${optSel('asg', f.asg, staffOpts(), 'Assigned to: anyone')}${optSel('by', f.by, staffOpts(), 'Registered by: anyone')}
    ${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('rep', f.rep, [['1', 'Repeated complaints only']], 'Repeated: any')}${dateRange(f, 'Date')}${clearBtn(bare)}`,
    `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="Search complaint ID, ride ID, Driver ID, phone or name" aria-label="Search complaints">`)}
  <div id="cmp-table">${complaintsTable(kind)}</div>`;
}
function complaintsTable(kind) {
  const rep = cmpRepeated(cmpAll()), rd = new Map(rep.drivers.map(([k, l]) => [k, l.length])), rc = new Map(rep.customers.map(([k, l]) => [k, l.length]));
  const again = (n) => (n ? `<span class="inc-pw">${pill(n + ' complaints', 'red')}</span>` : '');
  const cus = { label: 'Customer', cls: 'p2', get: (c) => who2(c.customer_name, c.customer_mobile) + (c.kind === 'driver' ? again(rc.get(cmpCusKey(c))) : ''), sort: (c) => norm(c.customer_name) };
  const drv = { label: 'Driver', cls: 'p2', get: (c) => { const d = cmpDrv(c); return who2(d.name, [d.uid && 'ID ' + d.uid, d.mobile].filter(Boolean).join(' · ')) + (c.kind === 'customer' ? again(rd.get(cmpDrvKey(c))) : ''); }, sort: (c) => norm(cmpDrv(c).name) };
  const page = S.page;
  return tableHTML(page, [
    { label: 'Complaint ID', cls: 'name', get: (c) => `<a class="dname mono" href="#/complaint/${c.id}">${cmpNo(c)}</a><small>${esc(fmtDate(c.complaint_date))}</small>`, sort: (c) => c.complaint_date + c.created_at },
    { label: 'Complaint', cls: 'wrap p2', get: (c) => `<b>${esc(cmpCat(c))}</b><span class="small clamp">${esc(c.description)}</span>`, sort: (c) => cmpCat(c) },
    ...(kind === 'driver' ? [drv, cus] : [cus, drv]),
    { label: 'Ride ID', get: (c) => `<span class="mono">${dash(c.ride_id)}</span>`, sort: (c) => c.ride_id },
    { label: 'Priority', get: (c) => priPillC(c.priority), sort: (c) => ['high', 'medium', 'low'].indexOf(c.priority) },
    { label: 'Assigned to', cls: 'p2', get: (c) => `<span class="small">${esc(c.assigned_to_name || '')}</span><small>${c.followup_count ? `${plural(c.followup_count, 'follow-up')} · last ${esc(CMP_METHOD[c.last_method])}` : 'No follow-up yet'}</small>`, sort: (c) => norm(c.assigned_to_name) },
    { label: 'Status', get: (c) => (c.removed_at ? pill('Removed', 'outline') : mpill(CMP_STATUS, c.status)), sort: (c) => Object.keys(CMP_STATUS).indexOf(c.status) }
  ], filterComplaints(F(page), kind), { rowAttrs: (c) => `class="click" data-act="go" data-href="#/complaint/${c.id}"`, cards: true, pageSize: 25, sizes: [25, 50, 100],
    empty: S.complaints.some((c) => !kind || c.kind === kind) ? 'No complaints match these filters.' : 'No complaints registered yet.' });
}
const cmpMini = (list, key = 'cmp-mini') => tableHTML(key, [
  { label: 'Complaint', cls: 'name', get: (c) => `<a class="dname mono" href="#/complaint/${c.id}">${cmpNo(c)}</a><small>${esc(fmtDate(c.complaint_date))}</small>`, nosort: true },
  { label: 'Type', cls: 'wrap p2', get: (c) => `<b>${esc(cmpCat(c))}</b><small>${CMP_KIND[c.kind]}</small>`, nosort: true },
  { label: 'Driver', get: (c) => dash(cmpDrv(c).name), nosort: true }, { label: 'Customer', get: (c) => dash(c.customer_name || c.customer_mobile), nosort: true },
  { label: 'Status', get: (c) => mpill(CMP_STATUS, c.status), nosort: true }], list, { cards: true, pageSize: 10, rowAttrs: (c) => `class="click" data-act="go" data-href="#/complaint/${c.id}"` });

// ---------------------------------------------------------------- Excel
const CMP_EXPORT = [
  ['Complaint ID', cmpNo], ['Type', (c) => CMP_KIND[c.kind]], ['Complaint Date', (c) => c.complaint_date], ['Status', (c) => lab(CMP_STATUS, c.status)], ['Priority', (c) => lab(PRIORITY, c.priority)], ['Category', cmpCat], ['Description', (c) => c.description], ['Ride ID', (c) => c.ride_id],
  ['Customer Name', (c) => c.customer_name], ['Customer Phone', (c) => c.customer_mobile], ['Driver Name', (c) => cmpDrv(c).name], ['Driver ID', (c) => cmpDrv(c).uid], ['Driver Phone', (c) => cmpDrv(c).mobile], ['Vehicle Category', (c) => CAT[cmpDrv(c).cat]],
  ['Assigned To', (c) => c.assigned_to_name], ['Action Taken', (c) => c.action_taken], ['Internal Remarks', (c) => c.internal_remarks], ['Resolution Details', (c) => c.resolution], ['Follow-ups', (c) => c.followup_count], ['Last Contact Method', (c) => CMP_METHOD[c.last_method]],
  ['Registered By', (c) => c.created_by_name], ['Registered At', (c) => fmtDateTime(c.created_at)], ['Last Updated By', (c) => c.updated_by_name], ['Last Updated At', (c) => fmtDateTime(c.updated_at)], ['Verified', (c) => (c.verified_at ? 'Yes' : 'No')], ['Verified By', (c) => c.verified_by_name], ['Driver Cases', (c) => rcOfTarget('complaint', c.id).map(rcNo).join(', ')], ['Finished By', (c) => c.closed_by_name], ['Finished At', (c) => fmtDateTime(c.closed_at)]
];
async function complaintWorkbook(name, rows, before = []) {
  const r = await api('complaintReport', { ids: rows.map((c) => c.id) }), by = new Map(rows.map((c) => [c.id, c])), fu = unpackRows(r.followups);
  await exportWorkbook(`${name} ${todayIST()}`, before.concat([
    { name: 'Complaints', cols: CMP_EXPORT.concat([['Evidence Files', (c) => r.files[c.id] || 0]]), rows },
    { name: 'Contact history', cols: [['Complaint ID', (x) => cmpNo(by.get(x.complaint_id))], ['Date', (x) => x.contact_date], ['Time', (x) => x.contact_time], ['Contact Method', (x) => CMP_METHOD[x.method]], ['Contacted', (x) => WHO[x.contact_with]], ['Call Outcome', (x) => lab(CALL_OUT, x.outcome)],
      ['Message / Notification / What was said', (x) => x.message], ['Reply', (x) => x.reply], ['Action Taken', (x) => x.action_taken], ['Internal Remarks', (x) => x.remarks], ['Status After', (x) => lab(CMP_STATUS, x.status_after)], ['Done By', (x) => x.done_by_name], ['Entered By', (x) => x.created_by_name], ['Entered At', (x) => fmtDateTime(x.created_at)]], rows: fu }]));
  toast(`Exported ${plural(rows.length, 'complaint')} and ${plural(fu.length, 'follow-up')}.`, 'ok');
}
ACT['export-complaints'] = (el) => {
  const kind = CMP_PAGE[S.page], rows = filterComplaints(F(S.page), kind), name = kind ? CMP_KIND[kind] + 's' : 'Complaints';
  if (el.dataset.fmt === 'csv') return exportRows(name, CMP_EXPORT, rows, 'csv');
  return withBusy(el, 'Preparing…', () => complaintWorkbook(name, rows).catch((e) => toast(errMsg(e), 'err')));
};

// ---------------------------------------------------------------- reports and dashboard
const cmpIn = (f) => cmpAll().filter((c) => inRange(c.complaint_date, f.from, f.to) && (!f.cat || cmpDrv(c).cat === f.cat) && (!f.staff || c.created_by === f.staff || c.assigned_to === f.staff));
function cmpTiles(f) {
  const L = !!S.complaints, C = cmpIn(f), n = (fn) => (L ? C.filter(fn).length : null), q = datePart(f) + (f.cat ? '&cat=' + f.cat : '') + (f.staff ? '&asg=' + f.staff : ''), rep = cmpRepeated(C);
  return dashGroup(['Complaints', [
    ['Total complaints', n(() => true), '#/complaints?tab=all' + q, 'var(--ink)'], ['Customer complaints', n((c) => c.kind === 'customer'), '#/customer-complaints?tab=all' + q, 'var(--purple)'], ['Driver complaints', n((c) => c.kind === 'driver'), '#/driver-complaints?tab=all' + q, 'var(--blue)'],
    ['New complaints', n((c) => c.status === 'pending'), '#/complaints?tab=pending' + q, 'var(--amber)', true], ['Under review', n((c) => c.status === 'investigating'), '#/complaints?tab=investigating' + q, 'var(--blue)'],
    ['Resolved complaints', n((c) => c.status === 'resolved'), '#/complaints?tab=resolved' + q, 'var(--green)'], ['Verified complaints', n((c) => c.status === 'verified'), '#/complaints?tab=verified' + q, 'var(--red)'], ['Dismissed complaints', n((c) => c.status === 'rejected'), '#/complaints?tab=rejected' + q, 'var(--grey)'],
    ['Drivers with repeated complaints', L ? rep.drivers.length : null, '#/complaint-reports?x=1' + q, 'var(--red)', true], ['Customers with repeated complaints', L ? rep.customers.length : null, '#/complaint-reports?x=1' + q, 'var(--red)', true]]]);
}
function cmpBars(C, kind, f, empty = 'No complaints in these dates.') {
  const rows = Object.entries(CMP_CAT[kind]).map(([k, l]) => [k, l, C.filter((c) => c.kind === kind && c.category === k).length]).filter((r) => r[2]).sort((a, b) => b[2] - a[2]), max = Math.max(1, ...rows.map((r) => r[2]));
  return rows.length ? `<div class="bars cmp-bars">${rows.map(([k, l, n]) => `<div class="bar-row"><a href="#/${kind}-complaints?tab=all&ccat=${kind}:${k}${datePart(f)}">${esc(l)}</a><div class="bar"><span style="width:${(n / max) * 100}%;background:var(--${kind === 'driver' ? 'blue' : 'purple'})"></span></div><b class="mono" style="text-align:right">${num(n)}</b></div>`).join('')}</div>` : `<div class="muted">${empty}</div>`;
}
function cmpRepRows(list, kind) {
  return list.map(([key, l]) => {
    const c = l[0], d = kind === 'driver' ? cmpDrv(c) : null, name = d ? d.name : (l.find((x) => x.customer_name) || c).customer_name;
    return { key, name: name || (d ? 'Driver' : 'Customer'), sub: d ? [d.uid && 'ID ' + d.uid, d.mobile].filter(Boolean).join(' · ') : c.customer_mobile, n: l.length, open: l.filter((x) => !cmpDone(x)).length, last: l.reduce((a, x) => (x.complaint_date > a ? x.complaint_date : a), ''),
      cats: [...new Set(l.map(cmpCat))].join(', '), href: d ? (d.d ? '#/driver/' + d.d.id : '#/customer-complaints?tab=all&q=' + encodeURIComponent(d.uid || d.mobile || '')) : '#/customer/' + key };
  });
}
const cmpRepTable = (rows, key, who) => (rows.length ? tableHTML(key, [
  { label: who, cls: 'name', get: (r) => `<a class="dname" href="${r.href}">${esc(r.name)}</a><small>${esc(r.sub || '')}</small>`, sort: (r) => norm(r.name) }, { label: 'Complaints', get: (r) => `<b class="mono">${num(r.n)}</b>`, sort: (r) => r.n },
  { label: 'Still open', get: (r) => `<span class="mono">${num(r.open)}</span>`, sort: (r) => r.open }, { label: 'Categories', cls: 'wrap p2', get: (r) => `<span class="small">${esc(r.cats)}</span>`, nosort: true }, { label: 'Latest', get: (r) => esc(fmtDate(r.last)), sort: (r) => r.last }
], rows, { cards: true, pageSize: 10, rowAttrs: (r) => `class="click" data-act="go" data-href="${esc(r.href)}"` }) : '<div class="note">Nobody has two or more complaints in these dates.</div>');
// on the dashboard: numbers, categories and the people with repeated complaints
function cmpDash(f) {
  if (!S.complaints) return cmpTiles(f);
  const C = cmpIn(f); if (!C.length) return cmpTiles(f);
  const rep = cmpRepeated(C), list = cmpRepRows(rep.drivers.slice(0, 5), 'driver').map((r) => [r, 'Driver']).concat(cmpRepRows(rep.customers.slice(0, 5), 'customer').map((r) => [r, 'Customer']));
  return cmpTiles(f) + `<div class="grid g2" style="margin-bottom:16px"><div class="card"><div class="card-h"><h2>Complaints by category</h2><a class="small" href="#/complaint-reports">Open reports →</a></div><div class="card-b">
      <div class="small muted" style="margin-bottom:8px">Customer complaints</div>${cmpBars(C, 'customer', f)}<div class="small muted" style="margin:16px 0 8px">Driver complaints</div>${cmpBars(C, 'driver', f)}</div></div>
    <div class="card"><div class="card-h"><h2>Repeated complaints</h2></div><div class="card-b">${list.length ? `<ul class="cmp-rep">${list.map(([r, w]) => `<li><div class="who"><a href="${r.href}"><b>${esc(r.name)}</b></a><small>${w}${r.sub ? ' · ' + esc(r.sub) : ''}</small></div>${pill(plural(r.n, 'complaint'), 'red')}</li>`).join('')}</ul>` : '<div class="muted">Nobody has two or more complaints.</div>'}</div></div></div>`;
}
function pageComplaintReports() {
  const f = F('complaint-reports');
  const head = `<div class="ph"><div><h1>Complaint Reports</h1><p>Numbers by status, category, person and staff member.</p></div><div class="actions">${S.complaints ? `<button class="btn" data-act="export-cmp-report">${ICON.dl} Excel report</button>` : ''}</div></div>${cmpTabsBar('complaint-reports')}`;
  if (!S.complaints) return head + careWait();
  S.redraw = () => render();
  const C = cmpIn(f), rep = cmpRepeated(C), g = { from: f.from, to: f.to, cat: f.cat || '', staff: f.staff || '' };
  return `${head}${careMore()}${dateChips(f)}
  <div class="filters">${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${staffSelect('staff', f.staff)}${dateRange(f, 'Custom dates')}${clearBtn(g)}</div>
  ${cmpTiles(f)}
  <div class="grid g2"><div class="card"><div class="card-h"><h2>Customer complaints by category</h2></div><div class="card-b">${cmpBars(C, 'customer', f)}</div></div>
    <div class="card"><div class="card-h"><h2>Driver complaints by category</h2></div><div class="card-b">${cmpBars(C, 'driver', f)}</div></div></div>
  <div class="sec-title"><h2>Repeated complaints against drivers (${rep.drivers.length})</h2></div>${cmpRepTable(cmpRepRows(rep.drivers, 'driver'), 'cmp-rd', 'Driver')}
  <div class="sec-title"><h2>Repeated complaints against customers (${rep.customers.length})</h2></div>${cmpRepTable(cmpRepRows(rep.customers, 'customer'), 'cmp-rc', 'Customer')}
  <p class="small muted" style="margin:10px 0 0">Two or more complaints about the same person. Dismissed complaints are not counted here.</p>
  <div class="sec-title"><h2>By assigned staff member</h2></div>${tableHTML('cmp-staff', [
    { label: 'Staff', cls: 'name', get: (r) => `<b>${esc(r.name)}</b>`, sort: (r) => norm(r.name) }, ...['total', ...Object.keys(CMP_STATUS)].map((k) => ({ label: k === 'total' ? 'Total' : CMP_STATUS[k][0], get: (r) => `<span class="mono">${num(r[k])}</span>`, sort: (r) => r[k] }))
  ], cmpStaffRows(C), { cards: true, pageSize: 25, empty: 'No complaints in these dates.' })}`;
}
function cmpStaffRows(C) {
  const m = new Map();
  C.forEach((c) => { const k = c.assigned_to || ''; if (!m.has(k)) m.set(k, { name: c.assigned_to_name || 'Not assigned', total: 0, pending: 0, investigating: 0, verified: 0, resolved: 0, rejected: 0 }); const r = m.get(k); r.total++; r[c.status]++; });
  return [...m.values()].sort((a, b) => b.total - a.total);
}
ACT['export-cmp-report'] = (el) => withBusy(el, 'Preparing…', async () => {
  const f = F('complaint-reports'), C = cmpIn(f), rep = cmpRepeated(C), n = (fn) => C.filter(fn).length;
  const sum = [['Dates', f.from || f.to ? `${f.from || 'start'} to ${f.to || 'today'}` : 'All dates'], ['Total complaints', C.length], ['Customer complaints', n((c) => c.kind === 'customer')], ['Driver complaints', n((c) => c.kind === 'driver')], ...Object.entries(CMP_STATUS).map(([k, v]) => [v[0], n((c) => c.status === k)]),
    ['Drivers with repeated complaints', rep.drivers.length], ['Customers with repeated complaints', rep.customers.length]];
  const cats = ['customer', 'driver'].flatMap((k) => Object.entries(CMP_CAT[k]).map(([v, l]) => { const X = C.filter((c) => c.kind === k && c.category === v); return Object.assign({ type: CMP_KIND[k], l, total: X.length }, Object.fromEntries(Object.keys(CMP_STATUS).map((s) => [s, X.filter((c) => c.status === s).length]))); }));
  const reps = cmpRepRows(rep.drivers, 'driver').map((r) => Object.assign({ who: 'Driver' }, r)).concat(cmpRepRows(rep.customers, 'customer').map((r) => Object.assign({ who: 'Customer' }, r)));
  try {
    await complaintWorkbook('Complaint report', C, [
      { name: 'Summary', cols: [['Item', (r) => r[0]], ['Number', (r) => r[1]]], rows: sum },
      { name: 'By category', cols: [['Type', (r) => r.type], ['Category', (r) => r.l], ['Total', (r) => r.total], ...Object.entries(CMP_STATUS).map(([k, v]) => [v[0], (r) => r[k]])], rows: cats },
      { name: 'Repeated complaints', cols: [['Against', (r) => r.who], ['Name', (r) => r.name], ['ID / Phone', (r) => r.sub], ['Complaints', (r) => r.n], ['Still Open', (r) => r.open], ['Categories', (r) => r.cats], ['Latest', (r) => r.last]], rows: reps }]);
  } catch (e) { toast(errMsg(e), 'err'); }
});

// ---------------------------------------------------------------- one complaint
const cmpDetail = new Map(); // id -> { followups, files } as last seen, so the page does not flash
function pageComplaint(id) {
  if (!S.complaints) return careWait();
  const c = cmpById(id);
  if (!c) return `<div class="empty"><h2>Complaint not found</h2><p>${CARE.more ? 'It may be an older record. <button class="btn sm" data-act="care-all">Load older records</button>' : ''} <a href="#/customer-complaints">Back to complaints</a></p></div>`;
  const d = cmpDrv(c), done = cmpDone(c), can = !c.removed_at && (!done || isManager()), pd = cmpOfDrv(cmpDrvKey(c), id), pc = cmpOfCus(cmpCusKey(c), id);
  const about = (l) => `${l.length ? plural(l.length, 'other complaint') : 'None'}`;
  const cus = `<div class="card"><div class="card-h"><h2>Customer</h2><span class="actions">${telBtn(c.customer_mobile)}</span></div><div class="card-b">${kvHTML([['Name', c.customer_name ? cusLink(c, esc(c.customer_name)) : ''], ['Phone', c.customer_mobile ? cusLink(c, esc(c.customer_mobile)) : ''], ['Previous complaints', cmpCusKey(c) ? about(pc) : '']])}${c.customer_name || c.customer_mobile ? '' : '<p class="small muted" style="margin:10px 0 0">Customer details were not available.</p>'}</div></div>`;
  const drv = `<div class="card"><div class="card-h"><h2>Driver</h2><span class="actions">${telBtn(d.mobile)}</span></div><div class="card-b">${kvHTML([['Name', d.d ? `<a href="#/driver/${d.d.id}">${esc(d.name)}</a>` : esc(d.name)], ['Driver ID', esc(d.uid)], ['Phone', esc(d.mobile)], ['Vehicle category', esc(CAT[d.cat])], ['Previous complaints', cmpDrvKey(c) ? about(pd) : '']])}${d.d ? driverBanBadge(d.d) : d.name || d.uid ? '<p class="small muted" style="margin:10px 0 0">Typed by hand: not linked to the Driver Database.</p>' : ''}</div></div>`;
  return `<p class="small" style="margin:0 0 8px"><a href="#/${c.kind}-complaints">← ${CMP_KIND[c.kind]}s</a></p>
  ${c.removed_at ? `<div class="banner amber" style="margin-top:0"><span><b>This complaint was removed</b> by ${esc(c.removed_by_name || '')} on ${esc(fmtDateTime(c.removed_at))}. Reason: ${esc(c.remove_reason)}</span>${isAdmin() ? `<button class="btn sm" data-act="cmp-restore" data-id="${id}">Bring it back</button>` : ''}</div>` : ''}
  <div class="ph"><div><h1><span class="mono">${cmpNo(c)}</span> · ${esc(cmpCat(c))}</h1><p>${CMP_KIND[c.kind]} · ${esc(fmtDate(c.complaint_date))}</p><div class="badges" style="margin-top:8px">${mpill(CMP_STATUS, c.status)} ${c.verified_at && c.status !== 'verified' ? pill('Was verified', 'outline') : ''} ${pill(lab(PRIORITY, c.priority) + ' priority', (PRIORITY[c.priority] || [])[1])}</div></div>
    <div class="actions">${c.removed_at ? '' : `<button class="btn primary" data-act="cmp-follow" data-id="${id}">${ICON.plus} Add follow-up</button>`}${can ? `${c.status === 'pending' ? `<button class="btn" data-act="cmp-start" data-id="${id}">Start review</button>` : ''}<button class="btn" data-act="cmp-status" data-id="${id}">${done ? 'Reopen or change' : 'Update status'}</button><button class="btn" data-act="cmp-edit" data-id="${id}">${ICON.edit} Edit</button>` : ''}</div></div>
  <div class="card"><div class="card-h"><h2>Complaint</h2></div><div class="card-b"><div class="act-text" style="margin:0 0 14px;font-size:15px">${esc(c.description)}</div>${kvHTML([['Ride ID', esc(c.ride_id)], ['Assigned to', esc(c.assigned_to_name)], ['Registered by', `${esc(c.created_by_name)} · ${esc(fmtDateTime(c.created_at))}`], ['Last updated by', `${esc(c.updated_by_name)} · ${esc(fmtDateTime(c.updated_at))}`]])}</div></div>
  <div class="grid g2" style="margin-top:14px">${c.kind === 'driver' ? drv + cus : cus + drv}</div>
  <div class="card" style="margin-top:14px"><div class="card-h"><h2>Action and resolution</h2></div><div class="card-b">${kvHTML([['Latest action taken', esc(c.action_taken)], ['Internal remarks', esc(c.internal_remarks)], ['Resolution details', esc(c.resolution)], ...(c.closed_at ? [[lab(CMP_STATUS, c.status) + ' by', `${esc(c.closed_by_name)} · ${esc(fmtDateTime(c.closed_at))}`]] : []), ...(c.verified_at ? [['Verified by', `${esc(c.verified_by_name)} · ${esc(fmtDateTime(c.verified_at))}`]] : [])])}</div></div>
  ${rcInRecord('complaint', c)}
  <div class="sec-title"><h2>Contact history</h2>${c.removed_at ? '' : `<button class="btn sm" data-act="cmp-follow" data-id="${id}">${ICON.plus} Add follow-up</button>`}</div>
  <div class="card"><div class="card-b" id="cmp-follow">${cmpDetail.has(id) ? followList(cmpDetail.get(id).followups) : '<div class="muted small">Loading…</div>'}</div></div>
  <div class="sec-title"><h2>Evidence</h2>${c.removed_at ? '' : `<button class="btn sm" data-act="cmp-evidence" data-id="${id}">${ICON.plus} Add evidence</button>`}</div>
  <div class="card"><div class="card-b" id="cmp-ev"><div class="muted small">Loading…</div></div></div>
  ${pd.length ? `<div class="sec-title"><h2>Previous complaints with this driver (${pd.length})</h2></div>${cmpMini(pd, 'cmp-pd')}` : ''}
  ${pc.length ? `<div class="sec-title"><h2>Previous complaints with this customer (${pc.length})</h2></div>${cmpMini(pc, 'cmp-pc')}` : ''}
  <details class="card" id="cmp-log-card" style="margin-top:18px"><summary class="card-h" style="cursor:pointer"><h2>Change history</h2><span class="small muted">Show / hide</span></summary><div class="card-b" id="cmp-log"></div></details>
  ${isAdmin() && !c.removed_at ? `<p style="margin:18px 0 0"><button class="btn sm ghost" data-act="cmp-remove" data-id="${id}">Remove this complaint…</button></p>` : ''}`;
}
function followList(list) {
  if (!list.length) return '<div class="muted">No contact recorded yet.</div>';
  return `<ul class="timeline inc-tl">${list.map((x) => `<li><span class="when">${esc(fmtDate(x.contact_date))}${x.contact_time ? '<br><b>' + fmtTime(x.contact_time) + '</b>' : ''}</span><div>${pill(CMP_METHOD[x.method], CMP_METHOD_CLS[x.method])} ${x.contact_with ? `<b>${WHO[x.contact_with]}</b> ` : ''}${x.outcome ? mpill(CALL_OUT, x.outcome) : ''} <span class="muted">· ${esc(x.done_by_name || '')}${x.created_by !== x.done_by ? ` (entered by ${esc(x.created_by_name || '')})` : ''}</span>
    ${x.message ? `<blockquote class="push">${esc(x.message)}</blockquote>` : ''}${x.reply ? `<div class="act-text"><b>Reply:</b> ${esc(x.reply)}</div>` : ''}${x.action_taken ? `<div class="act-text"><b>Action taken:</b> ${esc(x.action_taken)}</div>` : ''}${x.remarks ? `<div class="act-text"><b>Internal remarks:</b> ${esc(x.remarks)}</div>` : ''}<div class="small muted">Status after: ${esc(lab(CMP_STATUS, x.status_after))}</div></div></li>`).join('')}</ul>`;
}
// the change history of a complaint or a driver case: loaded only when it is opened
function historyBox(id) {
  const log = $('#cmp-log-card');
  log.addEventListener('toggle', async () => { // loaded only when it is opened
    const el = $('#cmp-log'); if (!log.open || el.dataset.on) return;
    el.dataset.on = '1'; el.innerHTML = '<div class="muted small">Loading…</div>';
    try { const h = await api('careHistory', { id }); if (el.isConnected) el.innerHTML = changeLog(h.history); } catch (e) { delete el.dataset.on; el.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; }
  });
}
async function afterComplaint() {
  const id = S.route.id;
  if (!$('#cmp-follow')) return;
  historyBox(id);
  drawCmpEvidence(id, cmpDetail.get(id));
  let x;
  try { x = await api('complaintDetail', { id }); } catch (e) { const b = $('#cmp-follow'); if (b && S.route.id === id) b.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  cmpDetail.set(id, x);
  if (S.route.id !== id || !$('#cmp-follow')) return;
  $('#cmp-follow').innerHTML = followList(x.followups);
  drawCmpEvidence(id, x);
}
function drawCmpEvidence(id, x) {
  const box = $('#cmp-ev'); if (!box || !x) return;
  const list = x.files, paint = () => { if (box.isConnected) box.innerHTML = list.length ? evidenceGrid(list, urls) : '<div class="muted">No evidence added.</div>'; };
  let urls = evUrls(list);
  paint();
  if (list.some((f) => !thumbCache.has(f.id))) thumbUrls(list).then((u) => { urls = u; paint(); }).catch(() => { /* names are shown instead */ });
  box.onclick = (e) => { const t = e.target.closest('[data-act="view-ev"]'); if (t) { e.preventDefault(); e.stopPropagation(); openViewer(list, Number(t.dataset.i), urls, (f) => removeDocForm(f, () => render())); } };
}

// ---------------------------------------------------------------- a customer: everything known by phone number
function pageCustomer(key) {
  if (!S.complaints) return careWait();
  const all = cmpOfCus(key), I = (S.incidents || []).filter((i) => mobileKey(i.customer_mobile) === key), B = (S.feedback || []).filter((b) => mobileKey(b.customer_mobile) === key), name = knownCustomer(key);
  const made = all.filter((c) => c.kind === 'customer'), against = all.filter((c) => c.kind === 'driver'), tile = (l, n, col) => `<div class="stat" style="cursor:default"><div class="lbl"><span class="dot" style="background:${col}"></span>${l}</div><div class="num">${num(n)}</div></div>`;
  return `<p class="small" style="margin:0 0 8px"><a href="#/customer-complaints">← Customer Complaints</a></p>
  <div class="ph"><div><h1>${esc(name || 'Customer')}</h1><p>Customer · +91 ${esc(key)}</p></div><div class="actions">${telBtn(key)}<button class="btn primary" data-act="new-complaint" data-kind="customer" data-phone="${esc(key)}">${ICON.plus} Customer Complaint</button></div></div>
  <div class="stats">${tile('Complaints made', made.length, 'var(--purple)')}${tile('Complaints from drivers', against.length, 'var(--red)')}${tile('Still open', all.filter((c) => !cmpDone(c)).length, 'var(--amber)')}${tile('Ride incidents', I.length, 'var(--ink)')}${tile('Feedback calls', B.length, 'var(--green)')}</div>
  <div class="sec-title"><h2>Complaints made by this customer (${made.length})</h2></div>${made.length ? cmpMini(made, 'cus-a') : '<div class="note">None.</div>'}
  <div class="sec-title"><h2>Complaints from drivers about this customer (${against.length})</h2></div>${against.length ? cmpMini(against, 'cus-b') : '<div class="note">None.</div>'}
  ${I.length ? `<div class="sec-title"><h2>Ride incidents (${I.length})</h2></div>${careMini(I)}` : ''}${B.length ? `<div class="sec-title"><h2>Feedback calls (${B.length})</h2></div>${B.slice(0, 10).map(fbCard).join('')}` : ''}`;
}
// on the driver profile
function cmpOfDriver(d) {
  if (!S.complaints) return '<div class="note">Loading…</div>';
  const l = cmpAll().filter((c) => c.driver_id === d.id || (!c.driver_id && d.driver_uid && c.driver_uid === d.driver_uid)), a = l.filter((c) => c.kind === 'customer'), b = l.filter((c) => c.kind === 'driver');
  return `${a.length ? `<h3 class="cmp-h">Against this driver (${a.length})</h3>${cmpMini(a, 'pro-ca')}` : '<div class="note">No customer complaint about this driver.</div>'}${b.length ? `<h3 class="cmp-h">Made by this driver (${b.length})</h3>${cmpMini(b, 'pro-cb')}` : ''}`;
}

// ---------------------------------------------------------------- evidence: choose files in a form
const evDrop = (label = 'Add screenshots, photos or other evidence') => `<label class="drop" data-drop><input type="file" multiple hidden accept="image/*,application/pdf,video/*,audio/*,.doc,.docx,.xls,.xlsx,.txt"><b>${label}</b><br><span class="small">Tap to choose, drop files here, or paste a screenshot</span></label><div class="files" data-files></div>`;
function bindEvidence(root) {
  const files = [], list = root.querySelector('[data-files]'), drop = root.querySelector('[data-drop]'), inp = drop.querySelector('input');
  const draw = () => { list.innerHTML = files.map((f, i) => `<div class="file-row"><div class="th">${f.url ? `<img src="${f.url}" alt="">` : esc(extOf(f.file.name))}</div><div><b class="small" style="word-break:break-all">${esc(f.file.name)}</b><div class="small muted">${fileSize(f.file.size)}</div></div>
      <select data-i="${i}" aria-label="Evidence type">${CMP_EV_TYPES.map((t) => `<option ${t === f.type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><button type="button" class="x" data-rm="${i}" aria-label="Remove">×</button></div>`).join(''); };
  const add = (fl) => {
    for (const f of fl) {
      if (f.size > 500 * 1024 * 1024) { toast(`${f.name} is larger than 500 MB.`, 'err'); continue; }
      if (files.some((x) => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) continue; // chosen twice
      const t = f.type || '';
      files.push({ file: f, type: /^image\//.test(t) ? 'Screenshot' : /^audio\//.test(t) ? 'Call recording' : /^video\//.test(t) ? 'Video' : 'Other document', url: /^image\/(png|jpe?g|webp|gif)/.test(t) ? URL.createObjectURL(f) : null });
    }
    draw();
  };
  inp.addEventListener('change', () => { add(inp.files); inp.value = ''; });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); add(e.dataTransfer.files); });
  root.addEventListener('paste', (e) => { const fl = e.clipboardData && e.clipboardData.files; if (fl && fl.length) { e.preventDefault(); add(fl); } });
  list.addEventListener('change', (e) => { const s = e.target.closest('select'); if (s) files[+s.dataset.i].type = s.value; });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); draw(); } });
  return files;
}
const sendCmpEvidence = (id, no, files) => sendEvidence({ kind: 'complaint_evidence', complaint_id: id }, no, files, 'complaint', id);
// also used for driver cases (reckless.js)
function sendEvidence(target, no, files, page, id) {
  const g = queueUploads(files.map((f) => ({ file: f.file, target, docType: f.type, label: 'Evidence · ' + no })), {
    onSettled: (okN, failN) => {
      const dup = g.jobs.filter((j) => j.dup && !j.told).length; g.jobs.forEach((j) => { if (j.dup) j.told = true; });
      if (okN - dup > 0) toast(`${plural(okN - dup, 'evidence file')} saved for ${no}.`, 'ok', { files: true });
      if (dup) toast(`${plural(dup, 'file')} already saved for ${no}, not stored again.`);
      if (failN) toast(`${plural(failN, 'evidence file')} for ${no} not uploaded. Open Uploads at the bottom of the screen and press Retry.`, 'err');
      if (okN && S.page === page && S.route.id === id && !modalStack.length) render();
    }
  });
}
ACT['cmp-evidence'] = (el) => {
  const c = cmpById(el.dataset.id); if (!c) return;
  const m = openModal({ title: 'Add evidence – ' + cmpNo(c), wide: true, body: `<form class="form" novalidate><div class="f full">${evDrop()}</div></form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Upload</button>' });
  const files = bindEvidence(m.el);
  bindForm(m, async () => { if (!files.length) throw new Error('Choose at least one file.'); sendCmpEvidence(c.id, cmpNo(c), files); });
};

// ---------------------------------------------------------------- register or edit a complaint
ACT['new-complaint'] = (el) => complaintForm(el.dataset.kind, null, { customer_mobile: el.dataset.phone || '', customer_name: el.dataset.phone ? knownCustomer(el.dataset.phone) : '', driver_id: el.dataset.driver || null });
ACT['cmp-edit'] = (el) => { const c = cmpById(el.dataset.id); if (c) complaintForm(c.kind, c); };
function complaintForm(kind, c, preset = {}) {
  const isNew = !c, v = c || Object.assign({ complaint_date: todayIST(), priority: 'medium', assigned_to: S.me.staff_id }, preset), newId = uid();
  let drv = (v.driver_id && S.byId.get(v.driver_id)) || null, hand = !drv && !!(v.driver_name || v.driver_uid || v.driver_mobile);
  const cusPart = `<div class="fieldset">Customer</div>
    ${field('Customer phone number', `<input name="customer_mobile" value="${val(v.customer_mobile)}" autocomplete="off" inputmode="tel" maxlength="20">`)}
    ${field('Customer name', `<input name="customer_name" value="${val(v.customer_name)}" autocomplete="off" maxlength="120">`)}<div class="full" data-prevc></div>`;
  const drvPart = `<div class="fieldset">Driver${kind === 'driver' ? ' <span class="req">*</span>' : ''}</div><div class="full" data-drv></div><div class="full" data-prevd></div>`;
  const m = openModal({ title: isNew ? 'New ' + CMP_KIND[kind] : 'Edit ' + cmpNo(c), wide: true, body: `<form class="form" novalidate>
    ${field('Complaint category', selectHTML('category', opts(CMP_CAT[kind]), v.category, { req: true, blank: 'Choose' }), { req: true })}
    ${field('Priority', selectHTML('priority', opts(PRIORITY), v.priority, { req: true }), { req: true })}
    ${field('Description', `<textarea name="description" required maxlength="4000" rows="3" placeholder="What happened?">${val(v.description)}</textarea>`, { full: true, req: true })}
    ${field('Ride ID', `<input name="ride_id" value="${val(v.ride_id)}" autocomplete="off" inputmode="numeric" maxlength="60">`)}
    ${field('Complaint date', `<input type="date" name="complaint_date" required max="${todayIST()}" value="${val(v.complaint_date)}">`, { req: true })}
    <div class="full" data-ride></div>
    ${kind === 'driver' ? drvPart + cusPart : cusPart + drvPart}
    <div class="fieldset">${isNew ? 'Evidence and assignment' : 'Assignment'}</div>
    ${isNew ? `<div class="f full">${evDrop()}</div>` : ''}
    ${field('Assigned to', selectHTML('assigned_to', staffOptions(v.assigned_to), v.assigned_to, { req: true, blank: 'Choose' }), { req: true })}
  </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Save complaint' : 'Save changes'}</button>` });
  const form = m.el.querySelector('form'), q = (s) => form.querySelector(s), files = isNew ? bindEvidence(m.el) : [];
  const drvKeys = ['driver_name', 'driver_uid', 'driver_mobile', 'vehicle_category'];
  const prevHTML = (l, who) => (l.length ? `<details class="cmp-prev"><summary class="small"><b>${plural(l.length, 'earlier complaint')} with this ${who}</b></summary>${l.slice(0, 6).map((x) => `<div class="fb-prev small"><a href="#/complaint/${x.id}" target="_blank" rel="noopener"><b>${cmpNo(x)}</b></a> · ${esc(fmtDate(x.complaint_date))} · ${esc(cmpCat(x))} · ${esc(lab(CMP_STATUS, x.status))}<br>${esc(x.description.slice(0, 160))}</div>`).join('')}</details>` : '');
  const setDrv = (d) => { drv = d; hand = false; drawDrv(); };
  function drawDrv() {
    const box = q('[data-drv]');
    if (drv) box.innerHTML = `<div class="cmp-drv"><div class="avatar">${esc(initials(drv.full_name))}</div><div class="who"><b>${esc(drv.full_name)}</b><small>${esc([drv.driver_uid ? 'Driver ID ' + drv.driver_uid : 'No Driver ID', drv.mobile, catNames(drv)].filter(Boolean).join(' · '))}</small></div>${driverBanBadge(drv)}<button type="button" class="btn sm" data-change>Change</button></div>`;
    else if (hand) {
      const o = c && !c.driver_id ? c : {};
      box.innerHTML = `<div class="form cmp-hand">${field('Driver name', `<input name="driver_name" value="${val(o.driver_name)}" autocomplete="off" maxlength="120">`)}${field('Driver ID', `<input name="driver_uid" value="${val(o.driver_uid)}" autocomplete="off" inputmode="numeric" maxlength="40">`)}
        ${field('Driver phone number', `<input name="driver_mobile" value="${val(o.driver_mobile)}" autocomplete="off" inputmode="tel" maxlength="20">`)}${field('Vehicle category', selectHTML('vehicle_category', catOptions(), o.vehicle_category, { blank: 'Not known' }))}</div><button type="button" class="btn sm" data-find style="margin-top:8px">Find in the Driver Database instead</button>`;
      form.driver_uid.addEventListener('change', () => { const u = form.driver_uid.value.trim().toLowerCase(), d = u && S.drivers.find((x) => x.driver_uid && x.driver_uid.toLowerCase() === u); if (d) setDrv(d); });
    } else {
      box.innerHTML = '<div class="f" data-pick></div><button type="button" class="btn sm" data-hand style="margin-top:8px">Driver not in the list? Type the details</button>';
      mountPicker(box.querySelector('[data-pick]'), setDrv, 'Find the driver: name, Driver ID or phone number');
    }
    const on = (s, fn) => { const b = box.querySelector(s); if (b) b.onclick = fn; };
    on('[data-change]', () => { drv = null; hand = false; drawDrv(); box.querySelector('input').focus(); }); on('[data-hand]', () => { hand = true; drawDrv(); form.driver_name.focus(); }); on('[data-find]', () => { hand = false; drawDrv(); });
    q('[data-prevd]').innerHTML = drv ? prevHTML(cmpOfDrv('d' + drv.id, c && c.id), 'driver') : '';
  }
  drawDrv();
  let last = null;
  const cus = () => {
    const k = mobileKey(form.customer_mobile.value); if (k === last) return; last = k;
    const key = k.length === 10 ? k : '', name = knownCustomer(key);
    if (name && !form.customer_name.value) form.customer_name.value = name;
    q('[data-prevc]').innerHTML = prevHTML(cmpOfCus(key, c && c.id), 'customer');
  };
  form.customer_mobile.addEventListener('input', cus); cus();
  // a ride that is already recorded somewhere: its customer and driver can be filled in
  const ride = () => {
    const r = form.ride_id.value.trim().toLowerCase(), hit = r && (S.complaints || []).filter((x) => !x.removed_at).concat(S.incidents || [], S.feedback || []).find((x) => x.id !== (c && c.id) && x.ride_id && x.ride_id.toLowerCase() === r);
    const no = hit && (hit.cmp_no ? cmpNo(hit) : hit.inc_no && hit.incident_type ? incNo(hit) : fbNo(hit));
    q('[data-ride]').innerHTML = hit ? `<div class="banner amber" style="margin:0"><span>This ride is already recorded in <b>${esc(no)}</b>.</span><button type="button" class="btn sm" data-fill>Fill in its details</button></div>` : '';
    const b = q('[data-fill]');
    if (b) b.onclick = () => {
      ['customer_mobile', 'customer_name'].forEach((k) => { if (!form[k].value) form[k].value = hit[k] || ''; }); cus();
      const d = (hit.driver_id && S.byId.get(hit.driver_id)) || null;
      if (!drv && d) setDrv(d); else if (!drv && !hand && (hit.driver_name || hit.driver_uid)) { hand = true; drawDrv(); drvKeys.forEach((k) => { form[k].value = hit[k] || ''; }); }
      b.remove();
    };
  };
  form.ride_id.addEventListener('input', ride);
  bindForm(m, async (fd) => {
    let row = formRow(fd, ['category', 'priority', 'description', 'ride_id', 'complaint_date', 'customer_name', 'customer_mobile', 'assigned_to']);
    if (drv) row.driver_id = drv.id; else { row.driver_id = null; drvKeys.forEach((k) => { row[k] = hand ? (fd[k] || '').trim() || null : null; }); }
    if (kind === 'driver' && !drv && !row.driver_name) throw new Error('Choose the driver who made the complaint, or type the driver\'s name.');
    if (!isNew) {
      row = changedOnly(row, c);
      if (!Object.keys(row).length) return true;
      if (!(await saveEdit('saveComplaint', { id: c.id, row }, c))) return false;
      toast('Changes saved.', 'ok'); render(); return true;
    }
    if (!drv && !row.driver_name && !row.customer_name && !row.customer_mobile && !row.ride_id) throw new Error('Enter at least the customer, the Ride ID or the driver.');
    const miss = blankNames(Object.assign({}, row, { d: drv || row.driver_name }), kind === 'driver' ? {} : { customer_mobile: 'customer phone number', d: 'driver' });
    if (miss.length && !(await confirmBox(`Not filled in: <b>${miss.join(', ')}</b>. Save anyway? You can add it later.`, { ok: 'Save anyway' }))) return false;
    row.kind = kind;
    let r;
    try { r = await api('saveComplaint', { new_id: newId, row }); } catch (e) {
      if (e.code !== 'dup_ride') throw e;
      const a = await chooseBox('This ride already has a complaint', `<b>${esc(e.info.label)}</b> (${esc(e.info.status)}) is already registered for this ride. Usually it is better to add a follow-up there.`, [['open', 'Open that complaint', 'primary'], ['add', 'Save another one']]);
      if (a === 'open') { location.hash = '#/complaint/' + e.info.id; return true; }
      if (a !== 'add') return false;
      r = await api('saveComplaint', { new_id: newId, same_ride_ok: true, row });
    }
    const no = cmpNo(r);
    toast(`Complaint ${no} saved.${files.length ? ' The evidence is uploading at the bottom of the screen.' : ''}`, 'ok');
    if (files.length) sendCmpEvidence(r.id, no, files);
    if (!S.complaints) await loadCare(true);
    location.hash = '#/complaint/' + r.id;
  });
}

// ---------------------------------------------------------------- follow-up, status, removing
ACT['cmp-follow'] = (el) => {
  const c = cmpById(el.dataset.id); if (!c) return;
  const newId = uid(), done = cmpDone(c), free = !done || isManager(), st = cmpStatusOpts().filter(([k]) => k !== c.status);
  const m = openModal({ title: 'Add follow-up – ' + cmpNo(c), wide: true, body: `<form class="form" novalidate>
    ${field('Contact method', selectHTML('method', opts(CMP_METHOD), 'call', { req: true }), { req: true })}
    <div data-c>${field('Contacted', selectHTML('contact_with', opts(WHO), c.kind, { req: true }), { req: true })}</div>
    <div class="two full">${field('Date', `<input type="date" name="contact_date" required max="${todayIST()}" value="${todayIST()}">`, { req: true })}${field('Time', `<input type="time" name="contact_time" required value="${nowTime()}">`, { req: true })}</div>
    <div class="full" data-call>${field('Call outcome', selectHTML('outcome', opts(CALL_OUT), '', { blank: 'Choose' }), { req: true })}</div>
    <div class="full note" data-sent>Send the message first. It is recorded here, not sent from here.</div>
    <div class="full" data-c><div class="f"><label data-msg></label><textarea name="message" maxlength="4000" rows="3"></textarea></div></div>
    <div class="full" data-c>${field('Their reply', '<textarea name="reply" maxlength="4000" rows="2"></textarea>')}</div>
    ${field('Action taken', '<textarea name="action_taken" maxlength="4000" rows="2"></textarea>', { full: true })}
    ${field('Internal remarks', '<textarea name="remarks" maxlength="4000" rows="2" placeholder="Only staff see this"></textarea>', { full: true })}
    ${field('Done by', selectHTML('done_by', staffOptions(), S.me.staff_id, { req: true }), { req: true })}
    ${free ? field('Complaint status', selectHTML('status', st, c.status === 'pending' ? 'investigating' : '', { blank: `Keep: ${lab(CMP_STATUS, c.status)}` })) : ''}
    <div class="full hidden" data-res>${field('Resolution details', `<textarea name="resolution" maxlength="4000">${val(c.resolution)}</textarea>`, { req: true })}</div>
  </form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save follow-up</button>' });
  const form = m.el.querySelector('form'), all = (s, on) => form.querySelectorAll(s).forEach((e) => e.classList.toggle('hidden', !on));
  const upd = () => {
    const k = form.method.value, s = form.status ? form.status.value : '', fin = s === 'resolved' || s === 'rejected';
    all('[data-c]', k !== 'note'); all('[data-call]', k === 'call'); all('[data-sent]', k === 'whatsapp' || k === 'push'); all('[data-res]', fin);
    form.querySelector('[data-msg]').innerHTML = k === 'call' ? 'What was said' : (k === 'push' ? 'Exact push notification sent' : 'WhatsApp message sent') + ' <span class="req">*</span>';
    form.outcome.required = k === 'call'; form.message.required = k === 'whatsapp' || k === 'push'; form.resolution.required = fin; form.resolution.disabled = !fin;
  };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    const row = formRow(fd, ['method', 'contact_with', 'contact_date', 'contact_time', 'outcome', 'message', 'reply', 'action_taken', 'remarks', 'done_by', 'status', 'resolution']);
    if (row.method === 'note' && !row.action_taken && !row.remarks) throw new Error('Write the action taken or a remark.');
    await api('addComplaintFollowup', { complaint_id: c.id, new_id: newId, row });
    toast('Follow-up saved in the contact history.', 'ok'); render();
  });
};
ACT['cmp-start'] = (el) => withBusy(el, 'Saving…', async () => {
  try { if (!(await saveEdit('saveComplaint', { id: el.dataset.id, row: { status: 'investigating' } }, cmpById(el.dataset.id) || {}))) return; toast('Status changed to Under Review.', 'ok'); } catch (e) { toast(errMsg(e), 'err'); }
}).then(() => render());
ACT['cmp-status'] = (el) => {
  const c = cmpById(el.dataset.id); if (!c) return;
  const done = cmpDone(c);
  const m = openModal({ title: 'Update ' + cmpNo(c), wide: true, body: `<form class="form" novalidate>
    ${field('Status', selectHTML('status', (cmpStatusOpts().some(([k]) => k === c.status) ? cmpStatusOpts() : cmpStatusOpts().concat([[c.status, lab(CMP_STATUS, c.status)]])), c.status, { req: true }), { req: true, hint: isAdmin() ? 'Verified: you checked it and it is true. It does not make a driver case by itself.' : 'Only an Admin can verify. An Admin or Manager dismisses or reopens complaints.' })}
    ${field('Assigned to', selectHTML('assigned_to', staffOptions(c.assigned_to), c.assigned_to, { req: true }), { req: true })}
    <div class="full hidden" data-re>${field('Why is it reopened?', '<input name="note" maxlength="300">', { req: true })}</div>
    ${field('Action taken', `<textarea name="action_taken" maxlength="4000">${val(c.action_taken)}</textarea>`, { full: true })}
    ${field('Internal remarks', `<textarea name="internal_remarks" maxlength="4000">${val(c.internal_remarks)}</textarea>`, { full: true })}
    ${field('Resolution details', `<textarea name="resolution" maxlength="4000">${val(c.resolution)}</textarea>`, { full: true, hint: 'Needed for Resolved and Dismissed.' })}
  </form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save</button>' });
  const form = m.el.querySelector('form');
  const upd = () => { const fin = cmpDone({ status: form.status.value }), re = done && !fin; form.querySelector('[data-re]').classList.toggle('hidden', !re); form.note.required = re; form.resolution.required = fin; };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    const row = changedOnly(formRow(fd, ['status', 'assigned_to', 'action_taken', 'internal_remarks', 'resolution']), c);
    if (!Object.keys(row).length) return true;
    if (row.status === 'rejected' && !(await confirmBox(`Dismiss <b>${cmpNo(c)}</b>? It stays in the records as Dismissed.`, { ok: 'Dismiss complaint', danger: true }))) return false;
    if (!(await saveEdit('saveComplaint', { id: c.id, note: (fd.note || '').trim() || null, row }, c))) return false;
    toast('Changes saved.', 'ok'); render();
  });
};
ACT['cmp-remove'] = (el) => {
  const c = cmpById(el.dataset.id); if (!c) return;
  const m = openModal({ title: 'Remove ' + cmpNo(c) + '?', body: `<form class="form" novalidate><div class="full note">Nothing is deleted. The complaint moves to the <b>Removed</b> tab with its contact history and evidence, and you can bring it back. Only Admins and Managers see that tab. If the complaint is not true, use the status <b>Dismissed</b> instead.</div>
    ${field('Why is it removed?', '<textarea name="reason" required maxlength="500" placeholder="e.g. Registered twice by mistake"></textarea>', { full: true, req: true })}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" data-submit>Remove complaint</button>' });
  bindForm(m, async (fd) => { await api('removeComplaint', { id: c.id, reason: fd.reason }); toast(`${cmpNo(c)} moved to Removed.`, 'ok'); location.hash = `#/${c.kind}-complaints`; });
};
ACT['cmp-restore'] = (el) => withBusy(el, 'Wait…', async () => { try { await api('removeComplaint', { id: el.dataset.id, restore: true }); toast('Complaint brought back.', 'ok'); } catch (e) { toast(errMsg(e), 'err'); } }).then(() => render());
