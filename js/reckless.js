/* reckless.js: Reckless and Irregular Drivers: overview, recorded drivers, cases, warnings, bans, repeat offenders, reports, import of the old sheet.
   A case (RC-0001) belongs to a driver of the Driver Database. Complaints, ride records and bans are linked to it, never copied or changed.
   Only an Admin verifies. Nothing here bans, unbans or punishes anyone by itself. The records come with the ride incidents and complaints. */
'use strict';

const RC_GROUP = { reckless: 'Reckless driving and road safety', irregular: 'Irregular behaviour and operating violations' };
const RC_VIOL = {
  reckless: { rash_driving: 'Dangerous or rash driving', overspeeding: 'Overspeeding', wrong_side: 'Wrong-side driving', aggressive: 'Aggressive driving', overtaking: 'Dangerous overtaking', signals: 'Ignoring traffic signals',
    unsafe_passenger: 'Unsafe passenger handling', alcohol: 'Suspected driving under alcohol influence', phone_use: 'Using a phone while driving', other_safety: 'Other road-safety violation' },
  irregular: { repeated_cancellations: 'Repeated ride cancellations', repeated_missed: 'Repeated missed rides', not_completing: 'Accepting rides but not completing them', refusing_accepted: 'Refusing accepted rides',
    irregular_activity: 'Irregular driver activity', repeated_complaints: 'Repeated customer complaints', unprofessional: 'Unprofessional customer behaviour', extra_charges: 'Unauthorised extra charges',
    outside_app: 'Taking rides outside the app', other_operating: 'Other operating violation' }
};
const RC_LABEL = Object.assign({}, RC_VIOL.reckless, RC_VIOL.irregular);
const RC_STATUS = { new: ['New Report', 'amber'], review: ['Under Review', 'blue'], verified: ['Verified', 'red'], warning: ['Warning Issued', 'purple'], observation: ['Under Observation', 'dark'], resolved: ['Resolved', 'green'], dismissed: ['Dismissed / False Report', 'grey'] };
const RC_WARN = { verbal: ['Verbal Warning', 'amber'], first: ['First Warning', 'amber'], second: ['Second Warning', 'purple'], final: ['Final Warning', 'red'], official: ['Official Warning', 'red'], other: ['Other Admin Action', 'blue'] };
const RC_REPEAT = 2; // "repeat offender" = at least this many VERIFIED cases
ICON.shield = '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M12 8v5M12 16v.3"/></svg>';

const rcNo = (c) => 'RC-' + pad4(c.case_no), wNo = (w) => 'W-' + pad4(w.warn_no);
const rcViol = (c) => (RC_LABEL[c.violation] || '') + (c.violation_note ? ': ' + c.violation_note : '');
const rcAll = () => (S.cases || []).filter((c) => !c.removed_at);
const rcById = (id) => (S.cases || []).find((c) => c.id === id);
const rcVerified = (c) => !!c.verified_at && c.status !== 'dismissed'; // only an Admin's check makes it a violation
const rcDone = (c) => c.status === 'resolved' || c.status === 'dismissed';
const rcToReview = (c) => c.status === 'new' || c.status === 'review';
const rcOpenN = () => rcAll().filter(rcToReview).length;
const rcCan = (c) => !c.removed_at && (isAdmin() || (!c.verified_at && rcToReview(c)));
const rcLinks = (c, kind) => (S.case_links || []).filter((l) => l.case_id === c.id && l.kind === kind);
const rcOfTarget = (kind, id) => { const m = new Set((S.case_links || []).filter((l) => l.kind === kind && l.target_id === id).map((l) => l.case_id)); return rcAll().filter((c) => m.has(c.id)); };
const rcVerPill = (c) => (rcVerified(c) ? (c.status === 'verified' ? '' : pill('Verified violation', 'red')) : c.status === 'warning' || c.status === 'observation' || c.status === 'resolved' ? pill('Not verified', 'outline') : '');
const noteBan = (n) => /\b(un)?-?\s?bann?(ed|ing)?\b|unban/i.test(n.remarks || '');
const ridesOf = (d) => (S.incidents || []).filter((i) => i.driver_id === d.id || (d.driver_uid && i.driver_uid === d.driver_uid));
const rcOpts = () => [['g:reckless', 'All: ' + RC_GROUP.reckless], ...opts(RC_VIOL.reckless).map(([k, l]) => ['v:' + k, l]), ['g:irregular', 'All: ' + RC_GROUP.irregular], ...opts(RC_VIOL.irregular).map(([k, l]) => ['v:' + k, l])];
const rcTypeHit = (c, f) => !f || (f[0] === 'g' ? c.violation_group === f.slice(2) : c.violation === f.slice(2));
// violation list in its two groups
const violSelect = (cur, attrs) => `<select name="violation" ${attrs || ''}><option value="">Choose</option>${Object.keys(RC_GROUP).map((g) => `<optgroup label="${esc(RC_GROUP[g])}">${opts(RC_VIOL[g]).map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</optgroup>`).join('')}</select>`;

// account status comes only from Ban Management
const ACC = { active: ['Active', 'green'], banned: ['Banned', 'solid-red'], waiting: ['Ban waiting for verification', 'amber'], unknown: ['Not in Driver Database', 'outline'] };
const accOf = (d) => (!d ? 'unknown' : d.ban_state === 'active' ? 'banned' : d.ban_state === 'pending_verification' ? 'waiting' : 'active');

// ---------------------------------------------------------------- one line per recorded driver (worked out once, until something changes)
let rcMemo = null;
function rcModel() {
  const src = [S.cases, S.case_links, S.case_warnings, S.case_notes, S.bans, S.unbans, S.drivers, S.complaints, S.incidents];
  if (rcMemo && src.every((x, i) => x === rcMemo.src[i])) return rcMemo;
  const uid2 = new Map(S.drivers.filter((d) => d.driver_uid).map((d) => [d.driver_uid.trim().toLowerCase(), d])), rows = new Map(), group = (l, k) => { const m = new Map(); l.forEach((x) => { if (!m.has(x[k])) m.set(x[k], []); m.get(x[k]).push(x); }); return m; };
  const links = group(S.case_links || [], 'case_id'), cmp = new Map(cmpAll().map((c) => [c.id, c])), inc = new Map((S.incidents || []).map((i) => [i.id, i])), bans = group(S.bans, 'driver_id'), unbans = group(S.unbans.filter((u) => u.approval_status === 'approved'), 'driver_id');
  const rowOf = (key, id, n) => {
    let r = rows.get(key);
    if (!r) {
      const d = id && S.byId.get(id);
      r = { key, id: d ? d.id : null, d, name: d ? d.full_name : n.driver_name || n.sheet_name || 'Name not recorded', uid: d ? d.driver_uid : n.driver_uid || (n.sheet_uid || '').trim(), mobile: d ? d.mobile : n.driver_mobile || n.sheet_mobile, cat: d ? d.category : n.vehicle_category || null, reg: d ? d.vehicle_reg_no : n.vehicle_reg_no,
        cases: [], warnings: [], withdrawn: [], notes: [], bans: d ? bans.get(d.id) || [] : [], unbans: d ? unbans.get(d.id) || [] : [], acc: accOf(d) };
      rows.set(key, r);
    }
    return r;
  };
  const noteDriver = (n) => (n.driver_id && S.byId.get(n.driver_id)) || (n.sheet_uid && uid2.get(n.sheet_uid.trim().toLowerCase())) || null;
  rcAll().forEach((c) => rowOf('d' + c.driver_id, c.driver_id, c).cases.push(c));
  (S.case_warnings || []).forEach((w) => { const r = rowOf('d' + w.driver_id, w.driver_id, w); (w.removed_at ? r.withdrawn : r.warnings).push(w); });
  (S.case_notes || []).forEach((n) => { const d = noteDriver(n); (d ? rowOf('d' + d.id, d.id, n) : rowOf(n.sheet_uid && n.sheet_uid.trim() ? 'u' + n.sheet_uid.trim().toLowerCase() : 'n' + n.id, null, n)).notes.push(n); });
  const list = [...rows.values()];
  list.forEach((r) => {
    const cc = new Set(), dc = new Set(), rides = new Set(), hay = [r.name, r.uid, r.mobile, r.reg];
    r.cases.forEach((c) => {
      hay.push(rcNo(c), c.ride_id);
      (links.get(c.id) || []).forEach((l) => {
        if (l.kind === 'complaint') { const k = cmp.get(l.target_id); if (k) { (k.kind === 'customer' ? cc : dc).add(k.id); hay.push(cmpNo(k), k.ride_id); } }
        if (l.kind === 'ride') { const i = inc.get(l.target_id); if (i) { rides.add(i.id); hay.push(incNo(i), i.ride_id); } }
      });
    });
    r.warnings.sort((a, b) => (a.warning_date < b.warning_date ? 1 : a.warning_date > b.warning_date ? -1 : b.warn_no - a.warn_no));
    r.warnings.concat(r.withdrawn).forEach((w) => hay.push(wNo(w)));
    r.notes.forEach((n) => hay.push(n.sheet_name, n.sheet_mobile));
    Object.assign(r, { cc: cc.size, dc: dc.size, rides: rides.size, hay: hay.filter(Boolean) }, rcCount(r.cases));
    r.lastWarn = r.warnings[0] || null;
  });
  list.sort((a, b) => ((a.latest || '') < (b.latest || '') ? 1 : (a.latest || '') > (b.latest || '') ? -1 : 0) || b.cases.length - a.cases.length || norm(a.name).localeCompare(norm(b.name)));
  rcMemo = { src, list, by: new Map(list.map((r) => [r.key, r])), links, cmp, inc, noteDriver };
  return rcMemo;
}
function rcCount(cases) {
  let verified = 0, dismissed = 0, review = 0, obs = 0, latest = '';
  cases.forEach((c) => { if (rcVerified(c)) verified++; if (c.status === 'dismissed') dismissed++; if (rcToReview(c)) review++; if (c.status === 'observation') obs++; if ((c.incident_date || '') > latest) latest = c.incident_date; });
  return { reported: cases.length, verified, dismissed, review, obs, latest };
}
const rcRowOf = (d) => rcModel().by.get('d' + d.id) || null;
// the drivers and only those of their cases that fit the incident type and the dates
function rcSlice(f) {
  const cut = !!(f.viol || f.from || f.to || f.cst);
  return rcModel().list.map((r) => {
    if (f.cat && r.cat !== f.cat && !(r.d && hasCat(r.d, f.cat))) return null;
    if (f.acc && r.acc !== f.acc) return null;
    if (!cut) return r;
    const cases = r.cases.filter((c) => rcTypeHit(c, f.viol) && inRange(c.incident_date, f.from, f.to) && (!f.cst || c.status === f.cst));
    const warnings = f.viol || f.cst ? r.warnings.filter((w) => cases.some((c) => c.id === w.case_id)) : r.warnings.filter((w) => inRange(w.warning_date, f.from, f.to));
    return cases.length || (warnings.length && !f.viol && !f.cst) ? Object.assign({}, r, { cases, warnings, lastWarn: warnings[0] || null }, rcCount(cases)) : null;
  }).filter(Boolean);
}
const RC_FLAG = { obs: ['Under observation', (r) => r.obs > 0], warn: ['With warnings', (r) => r.warnings.length > 0], repeat: ['Repeat offenders', (r) => r.verified >= RC_REPEAT], review: ['Cases to review', (r) => r.review > 0],
  banned: ['Banned now', (r) => r.acc === 'banned'], active: ['Active / unbanned', (r) => r.acc === 'active' || r.acc === 'waiting'], notes: ['Old remarks to review', (r) => r.notes.some((n) => !n.reviewed_at)] };
function rcSearch(r, q) {
  if (!q) return true;
  const m = /^(rc|cc|dc|inc|w)[-\s]?0*(\d+)$/i.exec(q.trim());
  if (m) { const no = m[1].toUpperCase() + '-' + pad4(Number(m[2])); return r.hay.includes(no); }
  return searchHit(q, ...r.hay);
}
const rcFilterDrivers = (f) => rcSlice(f).filter((r) => (!f.flag || RC_FLAG[f.flag][1](r)) && (!f.lvl || (r.lastWarn && r.lastWarn.level === f.lvl)) && rcSearch(r, f.q));
const rcHref = (r) => (r.id ? `data-act="go" data-href="#/driver/${r.id}?to=rc"` : `data-act="rc-note" data-id="${r.notes[0] ? r.notes[0].id : ''}"`);

// ---------------------------------------------------------------- the pages
const RC_TABS = [['reckless', 'Overview'], ['reckless-drivers', 'All Recorded Drivers'], ['reckless-cases', 'Incident Records'], ['reckless-warnings', 'Warning History'], ['reckless-bans', 'Ban & Unban History'], ['reckless-repeat', 'Repeat Offenders'], ['reckless-reports', 'Reports']];
const rcTabs = (on) => `<div class="chips cmp-tabs" role="navigation" aria-label="Reckless and irregular driver sections">${RC_TABS.map(([r, l]) => `<a class="chip ${on === r ? 'on' : ''}" href="#/${r}">${esc(l)}</a>`).join('')}</div>`;
const rcHead = (page, title, sub, actions = '') => `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${S.cases ? actions : ''}</div></div>${rcTabs(page)}`;
const rcNewBtn = () => `<button class="btn primary" data-act="rc-new">${ICON.plus} New incident</button>`;
const accPill = (k) => pill(ACC[k][0], ACC[k][1]);
const rcSearchBox = (f, ph) => `<input type="search" data-f="q" value="${esc(f.q || '')}" placeholder="${ph}" aria-label="${ph}">`;
const accOpts = () => opts(ACC);

function pageReckless() {
  const f = F('reckless'), head = rcHead('reckless', 'Reckless & Irregular Drivers', 'Cases, warnings, bans and complaints of drivers in one place.', rcNewBtn());
  if (!S.cases) return head + careWait();
  S.redraw = () => render();
  const R = rcSlice(f), C = R.flatMap((r) => r.cases), n = (fn) => R.filter(fn).length, q = datePart(f) + (f.cat ? '&cat=' + f.cat : '') + (f.viol ? '&viol=' + f.viol : ''), a = f.acc ? '&acc=' + f.acc : '';
  const bars = (g) => { const rows = opts(RC_VIOL[g]).map(([k, l]) => { const X = C.filter((c) => c.violation === k); return [k, l, X.length, X.filter(rcVerified).length]; }).filter((r) => r[2]).sort((x, y) => y[2] - x[2]), max = Math.max(1, ...rows.map((r) => r[2]));
    return rows.length ? `<div class="bars cmp-bars rc-bars">${rows.map(([k, l, t, v]) => `<div class="bar-row"><a href="#/reckless-cases?tab=all&viol=v:${k}${datePart(f)}">${esc(l)}</a><div class="bar"><span style="width:${(t / max) * 100}%;background:var(--${g === 'reckless' ? 'red' : 'amber'})"></span></div><b class="mono" style="text-align:right" title="${t} reported, ${v} verified">${num(t)} <small class="muted">(${v})</small></b></div>`).join('')}</div>` : '<div class="muted">Nothing reported.</div>'; };
  const waiting = C.filter(rcToReview).sort((x, y) => (x.created_at < y.created_at ? -1 : 1)).slice(0, 8), notes = R.flatMap((r) => r.notes).filter((x) => !x.reviewed_at).length;
  return `${head}${careMore()}${dateChips(f)}
  <div class="filters">${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('viol', f.viol, rcOpts(), 'Any incident type')}${optSel('acc', f.acc, accOpts(), 'Any account status')}${dateRange(f, 'Incident date')}${clearBtn(f)}</div>
  ${dashGroup(['Drivers', [['Drivers recorded', R.length, '#/reckless-drivers?x=1' + q + a, 'var(--ink)'], ['Under observation', n(RC_FLAG.obs[1]), '#/reckless-drivers?flag=obs' + q + a, 'var(--purple)'], ['With warnings', n(RC_FLAG.warn[1]), '#/reckless-drivers?flag=warn' + q + a, 'var(--amber)'],
    ['Repeat offenders', n(RC_FLAG.repeat[1]), '#/reckless-repeat?x=1' + q + a, 'var(--red)', true], ['Banned now', n(RC_FLAG.banned[1]), '#/reckless-drivers?flag=banned' + q + a, 'var(--red)'], ['Active / unbanned', n(RC_FLAG.active[1]), '#/reckless-drivers?flag=active' + q + a, 'var(--green)']]])}
  ${dashGroup(['Incidents', [['Total incidents', C.length, '#/reckless-cases?tab=all' + q + a, 'var(--ink)'], ['Waiting for review', C.filter(rcToReview).length, '#/reckless-cases?tab=open' + q + a, 'var(--amber)', true], ['Verified violations', C.filter(rcVerified).length, '#/reckless-cases?tab=ver' + q + a, 'var(--red)'], ['Dismissed / false', C.filter((c) => c.status === 'dismissed').length, '#/reckless-cases?tab=dismissed' + q + a, 'var(--grey)']]])}
  <p class="small muted" style="margin:-6px 0 16px">Only cases an Admin has verified count as violations. Repeat offender: ${RC_REPEAT} or more verified cases.</p>
  ${notes ? `<div class="banner amber"><span><b>${plural(notes, 'old remark')}</b> from the spreadsheet not reviewed yet.</span><span style="flex:1"></span><a class="btn sm" href="#/reckless-drivers?flag=notes">Review them</a></div>` : ''}
  <div class="grid g2"><div class="card"><div class="card-h"><h2>${RC_GROUP.reckless}</h2><span class="small muted">Reported (verified)</span></div><div class="card-b">${bars('reckless')}</div></div><div class="card"><div class="card-h"><h2>${RC_GROUP.irregular}</h2><span class="small muted">Reported (verified)</span></div><div class="card-b">${bars('irregular')}</div></div></div>
  <div class="sec-title"><h2>Waiting for review, oldest first</h2></div>${waiting.length ? rcMini(waiting, 'rc-wait') : '<div class="note">No case is waiting.</div>'}`;
}

// ---------------------------------------------------------------- all recorded drivers
function pageRecklessDrivers() {
  const f = F('reckless-drivers'), head = rcHead('reckless-drivers', 'All Recorded Drivers', 'Every driver with a case, a warning or an old remark.', `${exportButtons('rc-x-drivers')}${isAdmin() ? '<a class="btn" href="#/reckless-import">Import old spreadsheet</a>' : ''}${rcNewBtn()}`);
  if (!S.cases) return head + careWait();
  S.redraw = () => { const el = $('#rc-table'); if (el) el.innerHTML = rcDriversTable(); };
  const base = rcSlice(Object.assign({}, f, { flag: '' }));
  return `${head}${careMore()}
  <div class="chips">${[['', 'All', base.length]].concat(Object.entries(RC_FLAG).map(([k, [l, fn]]) => [k, l, base.filter(fn).length])).map(([k, l, n]) => `<button type="button" class="chip ${(f.flag || '') === k ? 'on' : ''}" data-act="set-f" data-k="flag" data-v="${k}">${esc(l)} <span class="n">${num(n)}</span></button>`).join('')}</div>
  ${rcDriverFilters(f)}<div id="rc-table">${rcDriversTable()}</div>`;
}
const rcDriverFilters = (f) => foldFilters(Object.assign({}, f, { flag: '' }), `${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('viol', f.viol, rcOpts(), 'Any violation')}${optSel('cst', f.cst, opts(RC_STATUS), 'Any incident status')}${optSel('acc', f.acc, accOpts(), 'Any account status')}${optSel('lvl', f.lvl, opts(RC_WARN), 'Latest warning: any')}
  ${dateRange(f, 'Incident date')}${clearBtn(Object.assign({}, f, { flag: '' }))}`, rcSearchBox(f, 'Search name, Driver ID, phone, vehicle no., RC / CC / INC number or ride ID'));
const rcDriverCols = () => [
  { label: 'Driver', cls: 'name', get: (r) => `<span class="dname">${esc(r.name)}</span><small>${esc([r.uid ? 'ID ' + r.uid : 'No Driver ID', r.mobile].filter(Boolean).join(' · '))}</small>`, sort: (r) => norm(r.name) },
  { label: 'Category', get: (r) => (r.cat ? catPill(r.cat) : `<span class="small muted">${esc((r.notes[0] && r.notes[0].sheet_taxi) || '—')}</span>`), sort: (r) => r.cat },
  { label: 'Account', get: (r) => accPill(r.acc), sort: (r) => r.acc },
  { label: 'Incidents', cls: 'p2', get: (r) => `<b class="mono">${r.reported}</b> reported<small>${r.verified} verified · ${r.dismissed} dismissed</small>`, sort: (r) => r.verified * 1000 + r.reported },
  { label: 'Complaints linked', get: (r) => `<span class="mono">${r.cc + r.dc}</span>`, sort: (r) => r.cc + r.dc },
  { label: 'Warnings', cls: 'p2', get: (r) => `<b class="mono">${r.warnings.length}</b>${r.lastWarn ? '<small>' + esc(lab(RC_WARN, r.lastWarn.level)) + '</small>' : ''}`, sort: (r) => r.warnings.length },
  { label: 'Bans / unbans', get: (r) => `<span class="mono">${r.bans.length} / ${r.unbans.length}</span>`, sort: (r) => r.bans.length },
  { label: 'Latest incident', get: (r) => esc(fmtDate(r.latest)) || '<span class="muted small">—</span>', sort: (r) => r.latest },
  { label: 'Marks and old remarks', cls: 'wrap p2', get: (r) => `${r.verified >= RC_REPEAT ? pill('Repeat offender', 'red') + ' ' : ''}${r.obs ? pill('Under observation', 'dark') + ' ' : ''}${r.review ? pill('To review', 'amber') : ''}${r.notes.length ? `<span class="small clamp">${esc(r.notes.map((n) => n.remarks).filter(Boolean).join(' · ') || 'No remark in the sheet')}</span>` : ''}`, nosort: true }];
const rcDriversTable = () => tableHTML('rc-drivers', rcDriverCols(), rcFilterDrivers(F('reckless-drivers')), { rowAttrs: (r) => `class="click" ${rcHref(r)}`, cards: true, pageSize: 25, sizes: [25, 50, 100], empty: rcModel().list.length ? 'No drivers match these filters.' : 'No driver recorded yet. Press "New incident", or import the old spreadsheet.' });
const rcMobile = (r) => r.mobile;
const RC_X_DRIVERS = [['Driver Name', (r) => r.name], ['Driver ID', (r) => r.uid], ['Phone', rcMobile], ['Vehicle Category', (r) => CAT[r.cat] || (r.notes[0] && r.notes[0].sheet_taxi)], ['Vehicle Reg No', (r) => r.reg], ['Account Status', (r) => ACC[r.acc][0]], ['Reported Incidents', (r) => r.reported], ['Verified Incidents', (r) => r.verified],
  ['Dismissed Incidents', (r) => r.dismissed], ['Waiting for Review', (r) => r.review], ['Under Observation', (r) => (r.obs ? 'Yes' : 'No')], ['Repeat Offender', (r) => (r.verified >= RC_REPEAT ? 'Yes' : 'No')], ['Customer Complaints Linked', (r) => r.cc], ['Driver Complaints Linked', (r) => r.dc],
  ['Warnings', (r) => r.warnings.length], ['Latest Warning', (r) => (r.lastWarn ? `${lab(RC_WARN, r.lastWarn.level)} (${r.lastWarn.warning_date})` : '')], ['Bans', (r) => r.bans.length], ['Unbans', (r) => r.unbans.length], ['Latest Incident', (r) => r.latest], ['Old Remarks', (r) => r.notes.map((n) => n.remarks).filter(Boolean).join('\n')]];
ACT['rc-x-drivers'] = (el) => exportRows('Reckless and irregular drivers', RC_X_DRIVERS, rcFilterDrivers(F('reckless-drivers')), el.dataset.fmt);

// ---------------------------------------------------------------- incident records
const RC_CASE_TABS = [['all', 'All', () => true], ['open', 'To review', rcToReview], ['ver', 'Verified violations', rcVerified], ['warning', 'Warning issued', (c) => c.status === 'warning'], ['observation', 'Observation', (c) => c.status === 'observation'], ['resolved', 'Resolved', (c) => c.status === 'resolved'], ['dismissed', 'Dismissed', (c) => c.status === 'dismissed']];
function rcFilterCases(f) {
  const tab = RC_CASE_TABS.find((t) => t[0] === f.tab) || RC_CASE_TABS[0], M = rcModel();
  return (S.cases || []).filter((c) => {
    if (!!c.removed_at !== (f.tab === 'removed') || (f.tab !== 'removed' && !tab[2](c))) return false;
    const d = S.byId.get(c.driver_id);
    if (!rcTypeHit(c, f.viol) || (f.cst && c.status !== f.cst) || (f.by && c.reported_by !== f.by) || (f.cat && !(d ? hasCat(d, f.cat) : c.vehicle_category === f.cat)) || (f.acc && accOf(d) !== f.acc) || !inRange(c.incident_date, f.from, f.to)) return false;
    if (!f.q) return true;
    const L = (M.links.get(c.id) || []).map((l) => (l.kind === 'complaint' ? M.cmp.get(l.target_id) : l.kind === 'ride' ? M.inc.get(l.target_id) : null)).filter(Boolean), nos = L.map((x) => (x.cmp_no ? cmpNo(x) : incNo(x)));
    const m = /^(rc|cc|dc|inc)[-\s]?0*(\d+)$/i.exec(f.q.trim());
    if (m) return [rcNo(c)].concat(nos).includes(m[1].toUpperCase() + '-' + pad4(Number(m[2])));
    return searchHit(f.q, rcNo(c), c.ride_id, c.driver_name, c.driver_uid, c.driver_mobile, d && d.full_name, d && d.driver_uid, d && d.mobile, d && d.vehicle_reg_no, c.complainant_name, c.complainant_mobile, ...nos, ...L.map((x) => x.ride_id));
  });
}
function pageRecklessCases() {
  const f = F('reckless-cases'); if (!f.tab) f.tab = 'all';
  const head = rcHead('reckless-cases', 'Incident Records', 'Every reported case has its own number and is never overwritten.', exportButtons('rc-x-cases') + rcNewBtn());
  if (!S.cases) return head + careWait();
  S.redraw = () => { const el = $('#rc-table'); if (el) el.innerHTML = rcCasesTable(rcFilterCases(f), 'rc-cases'); };
  const L = rcAll(), gone = S.cases.length - L.length, tabs = RC_CASE_TABS.map(([k, l, fn]) => [k, l, L.filter(fn).length]).concat(gone ? [['removed', 'Removed', gone]] : []), bare = Object.assign({}, f, { tab: '' });
  return `${head}${careMore()}<div class="tabs">${tabs.map(([k, l, n]) => `<button class="${f.tab === k ? 'on' : ''}" data-act="set-f" data-k="tab" data-v="${k}">${l}<span class="n ${k === 'open' && n ? 'alert' : ''}">${num(n)}</span></button>`).join('')}</div>${dateChips(f)}
  ${foldFilters(bare, `${optSel('viol', f.viol, rcOpts(), 'Any violation')}${optSel('cst', f.cst, opts(RC_STATUS), 'Any status')}${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('acc', f.acc, accOpts(), 'Any account status')}${optSel('by', f.by, staffOpts(), 'Reported by: anyone')}${dateRange(f, 'Incident date')}${clearBtn(bare)}`, rcSearchBox(f, 'Search RC number, driver, phone, vehicle no., complaint ID or ride ID'))}
  <div id="rc-table">${rcCasesTable(rcFilterCases(f), 'rc-cases')}</div>`;
}
function rcCasesTable(list, key, o = {}) {
  const M = rcModel(), cnt = (c, k) => (M.links.get(c.id) || []).filter((l) => l.kind === k).length;
  return tableHTML(key, [
    { label: 'Record', cls: 'name', get: (c) => `<a class="dname mono" href="#/case/${c.id}">${rcNo(c)}</a><small>${esc(fmtDate(c.incident_date) || 'Date not known')}</small>`, sort: (c) => (c.incident_date || '') + pad4(c.case_no) },
    { label: 'Violation', cls: 'wrap p2', get: (c) => `<b>${esc(rcViol(c))}</b><span class="small clamp">${esc(c.description)}</span>`, sort: (c) => rcViol(c) },
    ...(o.noDriver ? [] : [{ label: 'Driver', cls: 'p2', get: (c) => { const d = S.byId.get(c.driver_id) || c; return who2(d.full_name || c.driver_name, [(d.driver_uid || c.driver_uid) && 'ID ' + (d.driver_uid || c.driver_uid), CAT[d.category || c.vehicle_category]].filter(Boolean).join(' · ')); }, sort: (c) => norm(c.driver_name) }]),
    { label: 'Linked', cls: 'p2', get: (c) => { const p = [[cnt(c, 'complaint'), 'complaint'], [cnt(c, 'ride'), 'ride record'], [cnt(c, 'ban'), 'ban']].filter((x) => x[0]).map(([n, w]) => plural(n, w)); return p.length ? `<span class="small">${p.join(', ')}</span>` : '<span class="muted small">—</span>'; }, sort: (c) => (M.links.get(c.id) || []).length },
    { label: 'Reported by', get: (c) => `<span class="small">${esc(c.reported_by_name || '')}</span>`, sort: (c) => norm(c.reported_by_name) },
    { label: 'Status', cls: 'p2', get: (c) => (c.removed_at ? pill('Removed', 'outline') : `${mpill(RC_STATUS, c.status)} ${rcVerPill(c)}`), sort: (c) => Object.keys(RC_STATUS).indexOf(c.status) }
  ], list, { rowAttrs: (c) => `class="click" data-act="go" data-href="#/case/${c.id}"`, cards: true, pageSize: o.size || 25, sizes: o.size ? null : [25, 50, 100], empty: rcAll().length ? 'No cases match these filters.' : 'No case recorded yet.' });
}
const rcMini = (list, key, o) => rcCasesTable(list, key, Object.assign({ size: 10 }, o));
const drvNow = (c) => S.byId.get(c.driver_id) || { full_name: c.driver_name, driver_uid: c.driver_uid, mobile: c.driver_mobile, category: c.vehicle_category, vehicle_reg_no: c.vehicle_reg_no };
const linkNos = (c, kind) => { const M = rcModel(); return (M.links.get(c.id) || []).filter((l) => l.kind === kind).map((l) => (kind === 'complaint' ? M.cmp.get(l.target_id) : M.inc.get(l.target_id))).filter(Boolean); };
const RC_X_CASES = [['Record', rcNo], ['Incident Date', (c) => c.incident_date], ['Time', (c) => c.incident_time], ['Group', (c) => RC_GROUP[c.violation_group]], ['Violation', rcViol], ['Status', (c) => lab(RC_STATUS, c.status)], ['Verified Violation', (c) => (rcVerified(c) ? 'Yes' : 'No')], ['Driver Name', (c) => drvNow(c).full_name], ['Driver ID', (c) => drvNow(c).driver_uid], ['Phone', (c) => drvNow(c).mobile],
  ['Vehicle Category', (c) => CAT[drvNow(c).category]], ['Vehicle Reg No', (c) => drvNow(c).vehicle_reg_no], ['Location', (c) => c.location], ['Description', (c) => c.description], ['Complainant', (c) => c.complainant_name], ['Complainant Phone', (c) => c.complainant_mobile], ['Ride ID', (c) => c.ride_id],
  ['Linked Complaints', (c) => linkNos(c, 'complaint').map(cmpNo).join(', ')], ['Linked Ride Records', (c) => linkNos(c, 'ride').map((i) => incNo(i) + (i.ride_id ? ' (' + i.ride_id + ')' : '')).join(', ')], ['Admin Remarks', (c) => [c.admin_remarks].concat((S.case_remarks || []).filter((x) => x.case_id === c.id).flatMap((x) => [x.remark, x.action_taken && 'Action: ' + x.action_taken])).filter(Boolean).join('\n')],
  ['Reported By', (c) => c.reported_by_name], ['Verified By', (c) => (c.verified_at ? c.verified_by_name : '')], ['Entered By', (c) => c.created_by_name], ['Entered At', (c) => fmtDateTime(c.created_at)]];
ACT['rc-x-cases'] = (el) => exportRows('Driver incidents', RC_X_CASES, rcFilterCases(F('reckless-cases')), el.dataset.fmt);

// ---------------------------------------------------------------- warnings
function rcFilterWarnings(f) {
  return (S.case_warnings || []).filter((w) => {
    const d = S.byId.get(w.driver_id), c = w.case_id && rcById(w.case_id);
    return (!f.lvl || w.level === f.lvl) && (!f.st || (f.st === 'gone') === !!w.removed_at) && (!f.by || w.issued_by === f.by) && (!f.cat || (d && hasCat(d, f.cat))) && inRange(w.warning_date, f.from, f.to) && searchHit(f.q, wNo(w), w.driver_name, w.driver_uid, d && d.full_name, d && d.driver_uid, d && d.mobile, d && d.vehicle_reg_no, w.reason, c && rcNo(c));
  });
}
const warnTable = (list, key, o = {}) => tableHTML(key, [
  { label: 'Warning', cls: 'name', get: (w) => `<b class="mono">${wNo(w)}</b><small>${esc(fmtDate(w.warning_date))}</small>`, sort: (w) => w.warning_date + pad4(w.warn_no) }, { label: 'Kind', get: (w) => `${mpill(RC_WARN, w.level)} ${w.removed_at ? pill('Withdrawn', 'outline') : ''}`, sort: (w) => Object.keys(RC_WARN).indexOf(w.level) },
  ...(o.noDriver ? [] : [{ label: 'Driver', cls: 'p2', get: (w) => { const d = S.byId.get(w.driver_id) || {}; return who2(d.full_name || w.driver_name, 'ID ' + (d.driver_uid || w.driver_uid || '—')); }, sort: (w) => norm(w.driver_name) }]),
  { label: 'Reason', cls: 'wrap p2', get: (w) => `<span class="small clamp">${esc(w.reason)}</span>`, nosort: true }, { label: 'Case', get: (w) => { const c = w.case_id && rcById(w.case_id); return c ? `<a class="mono" href="#/case/${c.id}">${rcNo(c)}</a>` : '<span class="muted small">—</span>'; }, nosort: true },
  { label: 'Issued by', get: (w) => `<span class="small">${esc(w.issued_by_name || '')}</span>`, sort: (w) => norm(w.issued_by_name) }
], list, { rowAttrs: (w) => `class="click" data-act="rc-warn-open" data-id="${w.id}"`, cards: true, pageSize: o.size || 25, empty: 'No warning found.' });
function pageRecklessWarnings() {
  const f = F('reckless-warnings'), head = rcHead('reckless-warnings', 'Warning History', 'Every warning given to a driver. Earlier warnings are never overwritten.', exportButtons('rc-x-warnings') + (isAdmin() ? `<button class="btn primary" data-act="rc-warn">${ICON.plus} Record warning</button>` : ''));
  if (!S.cases) return head + careWait();
  S.redraw = () => { const el = $('#rc-table'); if (el) el.innerHTML = warnTable(rcFilterWarnings(f), 'rc-warnings'); };
  return `${head}${dateChips(f)}${foldFilters(f, `${optSel('lvl', f.lvl, opts(RC_WARN), 'Any warning level')}${optSel('st', f.st, [['ok', 'Valid'], ['gone', 'Withdrawn']], 'Valid and withdrawn')}${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('by', f.by, staffOpts(), 'Issued by: anyone')}${dateRange(f, 'Warning date')}${clearBtn(f)}`, rcSearchBox(f, 'Search driver, Driver ID, phone, vehicle no. or case number'))}
  <div id="rc-table">${warnTable(rcFilterWarnings(f), 'rc-warnings')}</div>`;
}
const RC_X_WARN = [['Warning', wNo], ['Date', (w) => w.warning_date], ['Kind', (w) => lab(RC_WARN, w.level)], ['Driver Name', (w) => drvNow(w).full_name], ['Driver ID', (w) => drvNow(w).driver_uid], ['Reason', (w) => w.reason], ['Message Sent', (w) => w.message], ['Case', (w) => { const c = w.case_id && rcById(w.case_id); return c ? rcNo(c) : ''; }], ['Issued By', (w) => w.issued_by_name], ['Remarks', (w) => w.remarks], ['Withdrawn', (w) => (w.removed_at ? w.remove_reason : '')]];
ACT['rc-x-warnings'] = (el) => exportRows('Driver warnings', RC_X_WARN, rcFilterWarnings(F('reckless-warnings')), el.dataset.fmt);
ACT['rc-warn-open'] = (el) => {
  const w = (S.case_warnings || []).find((x) => x.id === el.dataset.id); if (!w) return;
  const c = w.case_id && rcById(w.case_id), d = S.byId.get(w.driver_id);
  const m = openModal({ title: `${wNo(w)} · ${lab(RC_WARN, w.level)}`, body: `${w.removed_at ? `<div class="banner amber" style="margin-top:0"><span><b>Withdrawn</b> by ${esc(w.removed_by_name || '')} on ${esc(fmtDateTime(w.removed_at))}: ${esc(w.remove_reason)}</span></div>` : ''}
    ${kvHTML([['Driver', d ? `<a href="#/driver/${d.id}?to=rc" data-close>${esc(d.full_name)}</a>` : esc(w.driver_name)], ['Date', esc(fmtDate(w.warning_date))], ['Case', c ? `<a href="#/case/${c.id}" data-close>${rcNo(c)}</a>` : ''], ['Issued by', esc(w.issued_by_name)], ['Reason', esc(w.reason)], ['Remarks', esc(w.remarks)]])}
    ${w.message ? `<div class="small muted" style="margin-top:14px">Message or notification sent</div><blockquote class="push">${esc(w.message)}</blockquote>` : ''}`,
    footer: `${isAdmin() && !w.removed_at ? '<button class="btn" data-w>Withdraw…</button>' : ''}<button class="btn primary" data-close>Close</button>` });
  const b = m.el.querySelector('[data-w]');
  if (b) b.onclick = () => { m.close(); const k = openModal({ title: `Withdraw ${wNo(w)}?`, body: `<form class="form" novalidate><div class="full note">Nothing is deleted: the warning stays in the history, marked Withdrawn, and no longer counts.</div>${field('Why is it withdrawn?', '<textarea name="reason" required maxlength="500"></textarea>', { full: true, req: true })}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" data-submit>Withdraw warning</button>' });
    bindForm(k, async (fd) => { await api('removeWarning', { id: w.id, reason: fd.reason }); toast(`${wNo(w)} withdrawn.`, 'ok'); render(); }); };
};

// ---------------------------------------------------------------- bans and unbans (from Ban Management)
const lastUnban = (b) => S.unbans.filter((u) => u.ban_id === b.id && u.approval_status === 'approved').sort((x, y) => tsOf(y.created_at) - tsOf(x.created_at))[0] || null;
function rcFilterBans(f) {
  const known = f.only ? new Set(rcModel().list.map((r) => r.id)) : null;
  return S.bans.filter((b) => (!f.st || b.effective_status === f.st) && (!f.cat || banInCat(b, f.cat)) && (!known || known.has(b.driver_id)) && inRange(b.ban_date, f.from, f.to) && searchHit(f.q, 'Ban #' + b.ban_no, b.driver_name, b.driver_uid, b.driver_mobile, b.reason, (S.byId.get(b.driver_id) || {}).vehicle_reg_no));
}
const rcBansTable = () => tableHTML('rc-bans', [
  { label: 'Ban', cls: 'name', get: (b) => `<b class="mono">#${b.ban_no}</b><small>${esc(fmtDate(b.ban_date))}</small>`, sort: (b) => b.ban_no }, { label: 'Driver', cls: 'p2', get: (b) => who2(b.driver_name, 'ID ' + (b.driver_uid || '—')), sort: (b) => norm(b.driver_name) },
  { label: 'Reason', cls: 'wrap p2', get: (b) => `<b>${esc(b.reason_category)}</b><span class="small clamp">${esc(b.reason)}</span>`, sort: (b) => b.reason_category }, { label: 'Duration', cls: 'p2', get: (b) => `<span class="small">${esc(b.duration_label)}</span><small>${b.expiry_date ? 'ends ' + esc(fmtDate(b.expiry_date)) : 'no end date'}</small>`, sort: (b) => b.duration_days || 99999 },
  { label: 'Banned by', get: (b) => `<span class="small">${esc(b.banned_by_name || '')}</span>`, sort: (b) => norm(b.banned_by_name) }, { label: 'Status', get: (b) => banPill(b.effective_status), sort: (b) => BAN_ORDER.indexOf(b.effective_status) },
  { label: 'Unban', cls: 'wrap p2', get: (b) => { const u = lastUnban(b); return u ? `<span class="small">${esc(fmtDate(u.unban_date))} by ${esc(u.approved_by_name || u.requested_by_name || '')}</span><small>${esc(u.reason)}</small>` : unbanAllowed(b) && b.status === 'verified' ? `<button type="button" class="btn sm" data-act="unban" data-id="${b.id}">Unban…</button>` : '<span class="muted small">—</span>'; }, sort: (b) => (lastUnban(b) || {}).unban_date },
  { label: 'Cases and warnings', cls: 'p2', get: (b) => { const C = rcOfTarget('ban', b.id), W = (S.case_warnings || []).filter((w) => w.driver_id === b.driver_id && !w.removed_at && w.warning_date <= b.ban_date); return `${C.map((c) => `<a class="mono" href="#/case/${c.id}">${rcNo(c)}</a>`).join(', ')}${W.length ? `<small>${plural(W.length, 'warning')} before this ban</small>` : C.length ? '' : '<span class="muted small">—</span>'}`; }, nosort: true }
], rcFilterBans(F('reckless-bans')), { rowAttrs: (b) => `class="click" data-act="ban" data-id="${b.id}"`, cards: true, pageSize: 25, empty: 'No bans found.' });
function pageRecklessBans() {
  const f = F('reckless-bans'), head = rcHead('reckless-bans', 'Ban & Unban History', 'The same records as in Ban management. Banning and unbanning is always done by a person.', `${exportButtons('rc-x-bans')}<button class="btn danger" data-act="new-ban">${ICON.ban} Record ban</button>`);
  if (!S.cases) return head + careWait();
  S.redraw = () => { const el = $('#rc-table'); if (el) el.innerHTML = rcBansTable(); };
  const notes = (S.case_notes || []).filter(noteBan);
  return `${head}${dateChips(f)}${foldFilters(f, `${optSel('st', f.st, BAN_ORDER.map((k) => [k, BAN[k][0]]), 'Any ban status')}${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('only', f.only, [['1', 'Only recorded drivers']], 'All drivers')}${dateRange(f, 'Ban date')}${clearBtn(f)}`, rcSearchBox(f, 'Search driver, Driver ID, phone, vehicle no. or reason'))}
  <div id="rc-table">${rcBansTable()}</div>
  ${notes.length ? `<div class="sec-title"><h2>Old remarks that mention a ban or unban (${notes.length})</h2></div><p class="small muted" style="margin:-4px 0 10px">From the old spreadsheet. The date and the person are not known, so these are not counted as bans.</p>${notesTable(notes, 'rc-bannotes')}` : ''}`;
}
ACT['rc-x-bans'] = (el) => exportRows('Ban and unban history', RC_X_BANS, rcFilterBans(F('reckless-bans')), el.dataset.fmt);
const RC_X_BANS = [['Ban No', (b) => b.ban_no], ['Driver Name', (b) => b.driver_name], ['Driver ID', (b) => b.driver_uid], ['Phone', (b) => b.driver_mobile], ['Vehicle Category', (b) => CAT[b.driver_category]], ['Reason Category', (b) => b.reason_category], ['Reason', (b) => b.reason], ['Ban Start', (b) => b.ban_date], ['Duration', (b) => b.duration_label], ['Ban Expiry', (b) => b.expiry_date], ['Banned By', (b) => b.banned_by_name],
  ['Status', (b) => BAN[b.effective_status][0]], ['Unban Date', (b) => (lastUnban(b) || {}).unban_date], ['Unbanned By', (b) => { const u = lastUnban(b); return u ? u.approved_by_name || u.requested_by_name : ''; }], ['Unban Reason', (b) => (lastUnban(b) || {}).reason], ['Cases', (b) => rcOfTarget('ban', b.id).map(rcNo).join(', ')]];
const notesTable = (list, key) => tableHTML(key, [
  { label: 'Name in the sheet', cls: 'name', get: (n) => `<span class="dname">${esc(n.sheet_name || 'No name')}</span><small>${esc([n.sheet_uid && 'ID ' + n.sheet_uid, n.sheet_mobile].filter(Boolean).join(' · '))}</small>`, sort: (n) => norm(n.sheet_name) },
  { label: 'Original remark', cls: 'wrap p2', get: (n) => `<span class="rc-orig">${esc(n.remarks || '')}</span>`, nosort: true }, { label: 'Driver', get: (n) => { const d = rcModel().noteDriver(n); return d ? `<a href="#/driver/${d.id}?to=rc">${esc(d.full_name)}</a>` : pill('Not in Driver Database', 'outline'); }, nosort: true },
  { label: 'Review', cls: 'p2', get: (n) => (n.reviewed_at ? `${pill('Reviewed', 'green')}<small>${esc(RC_LABEL[n.violation] || '')}</small>` : pill('To review', 'amber')), sort: (n) => n.reviewed_at }
], list, { rowAttrs: (n) => `class="click" data-act="rc-note" data-id="${n.id}"`, cards: true, pageSize: 25 });

// ---------------------------------------------------------------- repeat offenders
const rcRepeat = (f) => rcSlice(f).filter((r) => r.verified >= Number(f.min || RC_REPEAT) && rcSearch(r, f.q)).sort((a, b) => b.verified - a.verified || ((a.latest || '') < (b.latest || '') ? 1 : -1));
function pageRecklessRepeat() {
  const f = F('reckless-repeat'), head = rcHead('reckless-repeat', 'Repeat Offenders', `Drivers with ${RC_REPEAT} or more verified cases. Reports that are not verified, or were dismissed, are not counted.`, exportButtons('rc-x-repeat'));
  if (!S.cases) return head + careWait();
  const cols = rcDriverCols(), body = () => tableHTML('rc-repeat', [cols[0], cols[1], cols[2], { label: 'Verified', get: (r) => `<b class="mono" style="color:var(--red);font-size:17px">${r.verified}</b>`, sort: (r) => r.verified }, { label: 'What was verified', cls: 'wrap p2', get: (r) => `<span class="small">${esc([...new Set(r.cases.filter(rcVerified).map(rcViol))].join(', '))}</span>`, nosort: true }, cols[5], cols[6], cols[7]],
    rcRepeat(f), { rowAttrs: (r) => `class="click" ${rcHref(r)}`, cards: true, pageSize: 25, empty: 'No driver has this many verified cases.' });
  S.redraw = () => { const el = $('#rc-table'); if (el) el.innerHTML = body(); };
  return `${head}${dateChips(f)}${foldFilters(f, `${optSel('min', f.min, [['3', '3 or more verified'], ['5', '5 or more verified'], ['10', '10 or more verified']], RC_REPEAT + ' or more verified')}${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${optSel('viol', f.viol, rcOpts(), 'Any violation')}${optSel('acc', f.acc, accOpts(), 'Any account status')}${dateRange(f, 'Incident date')}${clearBtn(f)}`, rcSearchBox(f, 'Search driver, Driver ID, phone or vehicle no.'))}
  <div id="rc-table">${body()}</div><p class="small muted" style="margin:10px 0 0">This list is only information. No driver is warned or banned automatically.</p>`;
}
ACT['rc-x-repeat'] = (el) => exportRows('Repeat offenders', RC_X_DRIVERS, rcRepeat(F('reckless-repeat')), el.dataset.fmt);

// ---------------------------------------------------------------- reports
function rcRideCounts(f) { // drivers and their missed and cancelled rides in the ride records
  const m = new Map();
  (S.incidents || []).forEach((i) => {
    if ((i.incident_type !== 'driver_cancelled' && i.incident_type !== 'driver_missed') || !inRange(i.incident_date, f.from, f.to)) return;
    const d = (i.driver_id && S.byId.get(i.driver_id)) || null, k = d ? 'd' + d.id : i.driver_uid ? 'u' + i.driver_uid : ''; if (!k) return;
    if (f.cat && !(d ? hasCat(d, f.cat) : i.vehicle_category === f.cat)) return;
    if (!m.has(k)) m.set(k, { id: d && d.id, name: d ? d.full_name : i.driver_name, uid: d ? d.driver_uid : i.driver_uid, mobile: d ? d.mobile : i.driver_mobile, cat: d ? d.category : i.vehicle_category, acc: accOf(d), cancelled: 0, missed: 0, latest: '', rides: [], notes: [] });
    const r = m.get(k); r[i.incident_type === 'driver_missed' ? 'missed' : 'cancelled']++; r.rides.push(i); if ((i.incident_date || '') > r.latest) r.latest = i.incident_date;
  });
  return [...m.values()];
}
function rcComplaintCounts(f) {
  const m = new Map();
  cmpAll().forEach((c) => {
    if (c.kind !== 'customer' || !c.verified_at || c.status === 'rejected' || !inRange(c.complaint_date, f.from, f.to)) return;
    const x = cmpDrv(c), k = cmpDrvKey(c); if (!k || (f.cat && x.cat !== f.cat)) return;
    if (!m.has(k)) m.set(k, { id: x.d && x.d.id, name: x.name, uid: x.uid, mobile: x.mobile, cat: x.cat, acc: accOf(x.d), n: 0, latest: '', list: [], notes: [] });
    const r = m.get(k); r.n++; r.list.push(c); if (c.complaint_date > r.latest) r.latest = c.complaint_date;
  });
  return [...m.values()];
}
const X_WHO = [['Driver Name', (r) => r.name], ['Driver ID', (r) => r.uid], ['Phone', rcMobile], ['Vehicle Category', (r) => CAT[r.cat]], ['Account Status', (r) => ACC[r.acc][0]]];
const whoCols = () => rcDriverCols().slice(0, 3), numCol = (label, k) => ({ label, get: (r) => `<b class="mono">${num(r[k])}</b>`, sort: (r) => r[k] }), lateCol = { label: 'Latest', get: (r) => esc(fmtDate(r.latest)) || '—', sort: (r) => r.latest };
// key: [name, what it shows, rows(f), export columns, table(rows)]
const RC_REPORTS = {
  all: ['All reckless and irregular drivers', 'Every recorded driver with all totals.', (f) => rcSlice(f), RC_X_DRIVERS, (l) => driverRep(l, rcDriverCols())],
  repeat: ['Repeat offenders', `${RC_REPEAT} or more verified cases.`, (f) => rcRepeat(f), RC_X_DRIVERS, (l) => driverRep(l, rcDriverCols())],
  complaints: ['Drivers with several verified complaints', '2 or more customer complaints that an Admin marked Verified.', (f) => rcComplaintCounts(f).filter((r) => r.n > 1).sort((a, b) => b.n - a.n), X_WHO.concat([['Verified Complaints', (r) => r.n], ['Complaint IDs', (r) => r.list.map(cmpNo).join(', ')], ['Latest', (r) => r.latest]]),
    (l) => driverRep(l, whoCols().concat([numCol('Verified complaints', 'n'), { label: 'Complaints', cls: 'wrap', get: (r) => r.list.map((c) => `<a class="mono small" href="#/complaint/${c.id}">${cmpNo(c)}</a>`).join(', '), nosort: true }, lateCol]))],
  cancel: ['Drivers with repeated cancellations', '2 or more driver-cancelled rides in Ride Incident Management. A count alone is not a violation.', (f) => rcRideCounts(f).filter((r) => r.cancelled > 1).sort((a, b) => b.cancelled - a.cancelled), X_WHO.concat([['Cancelled Rides', (r) => r.cancelled], ['Missed Rides', (r) => r.missed], ['Ride IDs', (r) => r.rides.map((i) => i.ride_id).filter(Boolean).join(', ')], ['Latest', (r) => r.latest]]),
    (l) => driverRep(l, whoCols().concat([numCol('Cancelled rides', 'cancelled'), numCol('Missed rides', 'missed'), lateCol]))],
  warnings: ['Drivers with several warnings', '2 or more valid warnings.', (f) => rcSlice(f).filter((r) => r.warnings.length > 1).sort((a, b) => b.warnings.length - a.warnings.length), RC_X_DRIVERS, (l) => driverRep(l, rcDriverCols())],
  bans: ['Banned and unbanned drivers', 'Every ban with its unban.', (f) => S.bans.filter((b) => (!f.cat || banInCat(b, f.cat)) && inRange(b.ban_date, f.from, f.to)), RC_X_BANS, (l) => tableHTML('rc-rep', [{ label: 'Ban', get: (b) => `<b class="mono">#${b.ban_no}</b>`, sort: (b) => b.ban_no }, { label: 'Driver', cls: 'p2', get: (b) => who2(b.driver_name, 'ID ' + (b.driver_uid || '—')), sort: (b) => norm(b.driver_name) }, { label: 'Banned', get: (b) => esc(fmtDate(b.ban_date)), sort: (b) => b.ban_date },
    { label: 'Duration', get: (b) => esc(b.duration_label), nosort: true }, { label: 'Reason', cls: 'wrap', get: (b) => esc(b.reason_category), sort: (b) => b.reason_category }, { label: 'Status', get: (b) => banPill(b.effective_status), nosort: true }, { label: 'Unbanned', get: (b) => { const u = lastUnban(b); return u ? esc(fmtDate(u.unban_date)) : '—'; }, nosort: true }], l, { rowAttrs: (b) => `class="click" data-act="ban" data-id="${b.id}"`, cards: true, pageSize: 25, empty: 'Nothing in this report.' })],
  cases: ['Incidents in a date range', 'Choose the dates above.', (f) => rcAll().filter((c) => rcTypeHit(c, f.viol) && inRange(c.incident_date, f.from, f.to) && (!f.cat || drvNow(c).category === f.cat)), RC_X_CASES, (l) => rcMini(l, 'rc-rep', { size: 25 })],
  types: ['Incidents by category', 'How many of each violation were reported, verified and dismissed.', (f) => { const C = RC_REPORTS.cases[2](f); return Object.entries(RC_VIOL).flatMap(([g, m]) => Object.entries(m).map(([k, l]) => { const X = C.filter((c) => c.violation === k); return { g: RC_GROUP[g], l, n: X.length, v: X.filter(rcVerified).length, x: X.filter((c) => c.status === 'dismissed').length, o: X.filter(rcToReview).length, d: new Set(X.map((c) => c.driver_id)).size }; })).filter((r) => r.n); },
    [['Group', (r) => r.g], ['Violation', (r) => r.l], ['Reported', (r) => r.n], ['Verified', (r) => r.v], ['Waiting for Review', (r) => r.o], ['Dismissed', (r) => r.x], ['Drivers', (r) => r.d]],
    (l) => tableHTML('rc-rep', [{ label: 'Violation', cls: 'name', get: (r) => `<b>${esc(r.l)}</b><small>${esc(r.g)}</small>`, sort: (r) => r.l }, numCol('Reported', 'n'), numCol('Verified', 'v'), numCol('To review', 'o'), numCol('Dismissed', 'x'), numCol('Drivers', 'd')], l, { cards: true, pageSize: 50, empty: 'Nothing in this report.' })]
};
const driverRep = (l, cols) => tableHTML('rc-rep', cols, l, { rowAttrs: (r) => (r.id || (r.notes && r.notes.length) ? `class="click" ${rcHref(r)}` : ''), cards: true, pageSize: 25, empty: 'Nothing in this report.' });
function pageRecklessReports() {
  const f = F('reckless-reports'), k = RC_REPORTS[f.rep] ? f.rep : 'all', R = RC_REPORTS[k], head = rcHead('reckless-reports', 'Reports', 'Choose a report, narrow it down, then download it.', exportButtons('rc-x-report'));
  if (!S.cases) return head + careWait();
  const rows = R[2](f), typed = ['all', 'repeat', 'cases', 'types', 'warnings'].includes(k), bare = { from: f.from, to: f.to, cat: f.cat, viol: f.viol };
  S.redraw = () => render();
  return `${head}${careMore()}<div class="chips">${Object.entries(RC_REPORTS).map(([x, r]) => `<button type="button" class="chip ${x === k ? 'on' : ''}" data-act="rc-rep" data-v="${x}">${esc(r[0])}</button>`).join('')}</div>${dateChips(f)}
  <div class="filters">${optSel('cat', f.cat, catOptions(), 'All vehicle categories')}${typed ? optSel('viol', f.viol, rcOpts(), 'Any violation') : ''}${dateRange(f, 'Custom dates')}${Object.values(bare).some(Boolean) ? '<button class="btn sm ghost" data-act="rc-rep" data-v="' + k + '" data-clear="1">Clear filters</button>' : ''}</div>
  <div class="sec-title"><h2>${esc(R[0])} (${num(rows.length)})</h2></div><p class="small muted" style="margin:-4px 0 10px">${esc(R[1])}</p>${R[4](rows)}`;
}
ACT['rc-rep'] = (el) => { const f = F('reckless-reports'); if (el.dataset.clear) S.f['reckless-reports'] = { rep: el.dataset.v }; else f.rep = el.dataset.v; S.ui['rc-rep'] = null; render(); };
ACT['rc-x-report'] = (el) => { const f = F('reckless-reports'), R = RC_REPORTS[f.rep] || RC_REPORTS.all; return exportRows(R[0], R[3], R[2](f), el.dataset.fmt); };

// ---------------------------------------------------------------- one case
const rcDetail = new Map(); // id -> { followups, files } as last seen
function linkedComplaint(c, l) {
  const k = cmpById(l.target_id), x = rcDetail.get(c.id);
  if (!k) return `<div class="note">A linked complaint is not in the list (removed, or an older record).</div>`;
  const fu = x ? x.followups.filter((y) => y.complaint_id === k.id) : null, ev = x ? x.files.filter((y) => y.complaint_id === k.id) : null;
  return `<div class="card rc-linked"><div class="card-h"><div><a class="dname mono" href="#/complaint/${k.id}">${cmpNo(k)}</a> <b>${esc(cmpCat(k))}</b> ${mpill(CMP_STATUS, k.status)}<div class="small muted">${CMP_KIND[k.kind]} · ${esc(fmtDate(k.complaint_date))}${((w) => (w ? ' · by ' + esc(w) : ''))(k.kind === 'driver' ? cmpDrv(k).name : k.customer_name || k.customer_mobile)}${k.ride_id ? ' · Ride ' + esc(k.ride_id) : ''}</div></div>
    ${isAdmin() && !c.removed_at ? `<button type="button" class="btn sm ghost" data-act="rc-unlink" data-id="${l.id}">Remove link</button>` : ''}</div><div class="card-b"><div class="act-text" style="margin-top:0">${esc(k.description)}</div>
    ${ev && ev.length ? `<div class="small muted" style="margin:12px 0 6px">Evidence of the complaint (${ev.length})</div><div data-cev="${k.id}"></div>` : ''}
    <details class="raw"><summary>Follow-up history${fu ? ` (${fu.length})` : ''}</summary><div style="margin-top:10px">${fu ? followList(fu) : 'Loading…'}</div></details></div></div>`;
}
function pageCase(id) {
  if (!S.cases) return careWait();
  const c = rcById(id);
  if (!c) return `<div class="empty"><h2>Case not found</h2><p>${CARE.more ? 'It may be an older record. <button class="btn sm" data-act="care-all">Load older records</button>' : ''} <a href="#/reckless-cases">Back to incident records</a></p></div>`;
  const d = drvNow(c), real = S.byId.get(c.driver_id), can = rcCan(c), adm = isAdmin() && !c.removed_at, live = !c.removed_at, L = (k) => rcLinks(c, k);
  const rides = L('ride').map((l) => [l, (S.incidents || []).find((i) => i.id === l.target_id)]).filter((x) => x[1]), bans = L('ban').map((l) => [l, S.bans.find((b) => b.id === l.target_id)]).filter((x) => x[1]), cl = L('complaint');
  const W = (S.case_warnings || []).filter((w) => w.case_id === id), rem = (S.case_remarks || []).filter((x) => x.case_id === id).sort((a, b) => tsOf(b.created_at) - tsOf(a.created_at)), others = rcAll().filter((x) => x.driver_id === c.driver_id && x.id !== id), x = rcDetail.get(id), note = (S.case_notes || []).find((n) => n.case_id === id);
  const sec = (t, btn) => `<div class="sec-title"><h2>${t}</h2><span class="actions">${btn}</span></div>`, b = (act, l, extra = '') => `<button class="btn sm" data-act="${act}" data-id="${id}" ${extra}>${ICON.plus} ${l}</button>`;
  return `<p class="small" style="margin:0 0 8px"><a href="#/reckless-cases">← Incident Records</a></p>
  ${c.removed_at ? `<div class="banner amber" style="margin-top:0"><span><b>This case was removed</b> by ${esc(c.removed_by_name || '')} on ${esc(fmtDateTime(c.removed_at))}. Reason: ${esc(c.remove_reason)}</span>${isAdmin() ? `<button class="btn sm" data-act="rc-restore" data-id="${id}">Bring it back</button>` : ''}</div>` : ''}
  <div class="ph"><div><h1><span class="mono">${rcNo(c)}</span> · ${esc(rcViol(c))}</h1><p>${esc(RC_GROUP[c.violation_group])} · ${esc(fmtDate(c.incident_date) || 'date not known')}${c.incident_time ? ', ' + fmtTime(c.incident_time) : ''}</p><div class="badges" style="margin-top:8px">${mpill(RC_STATUS, c.status)} ${rcVerPill(c)}</div></div>
    <div class="actions">${live ? `<button class="btn primary" data-act="rc-remark" data-id="${id}">${ICON.plus} Add remark or action</button>` : ''}${can ? `<button class="btn" data-act="rc-status" data-id="${id}">Update status</button>` : ''}${adm ? `<button class="btn" data-act="rc-warn" data-case="${id}">Record warning</button>` : ''}${can ? `<button class="btn" data-act="rc-edit" data-id="${id}">${ICON.edit} Edit</button>` : ''}${live && real ? `<button class="btn danger" data-act="rc-ban" data-id="${id}">${ICON.ban} Record ban</button>` : ''}</div></div>
  ${live && !can ? '<div class="note" style="margin-bottom:12px">An Admin has decided this case, so only an Admin can change it. You can still add remarks and evidence.</div>' : ''}
  <div class="card"><div class="card-h"><h2>What happened</h2></div><div class="card-b"><div class="act-text" style="margin:0 0 14px;font-size:15px">${esc(c.description)}</div>${kvHTML([['Location', esc(c.location)], ['Ride ID', esc(c.ride_id)], ['Reported by', esc(c.reported_by_name)], ['Entered by', `${esc(c.created_by_name)} · ${esc(fmtDateTime(c.created_at))}`], ['Admin remarks', esc(c.admin_remarks)], ...(c.verified_at ? [['Verified by', `${esc(c.verified_by_name)} · ${esc(fmtDateTime(c.verified_at))}`]] : []), ...(c.closed_at ? [[lab(RC_STATUS, c.status), `${esc(c.closed_by_name)} · ${esc(fmtDateTime(c.closed_at))}`]] : [])])}</div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><div class="card-h"><h2>Driver</h2><span class="actions">${telBtn(d.mobile)}${real ? `<a class="btn sm" href="#/driver/${c.driver_id}?to=rc">Open profile</a>` : ''}</span></div><div class="card-b">${kvHTML([['Name', real ? `<a href="#/driver/${c.driver_id}">${esc(d.full_name)}</a>` : esc(d.full_name)], ['Driver ID', esc(d.driver_uid)], ['Phone', esc(d.mobile)], ['Vehicle category', esc(CAT[d.category])], ['Vehicle registration no.', esc(d.vehicle_reg_no)], ['Account status', accPill(accOf(real))]])}</div></div>
    <div class="card"><div class="card-h"><h2>Customer or complainant</h2><span class="actions">${telBtn(c.complainant_mobile)}</span></div><div class="card-b">${kvHTML([['Name', esc(c.complainant_name)], ['Phone', esc(c.complainant_mobile)]])}</div></div></div>
  ${note ? `<div class="note" style="margin-top:14px">Made from an old remark of the spreadsheet: <span class="rc-orig">“${esc(note.remarks || '')}”</span> <button type="button" class="btn sm" data-act="rc-note" data-id="${note.id}">Open</button></div>` : ''}
  ${sec(`Linked complaints (${cl.length})`, adm ? b('rc-link-cmp', 'Link Existing Customer Complaint', 'data-kind="customer"') + b('rc-link-cmp', 'Link Driver Complaint', 'data-kind="driver"') : '')}${cl.length ? cl.map((l) => linkedComplaint(c, l)).join('') : '<div class="note">No complaint linked.</div>'}
  ${sec(`Linked ride records (${rides.length})`, can && real ? b('rc-link-ride', 'Link ride records') : '')}${rides.length ? tableHTML('rc-rides', [{ label: 'Ride record', cls: 'name', get: ([, i]) => `<a class="dname mono" href="#/incident/${i.id}">${incNo(i)}</a><small>${esc(fmtDate(i.incident_date) || 'No date')}</small>`, nosort: true }, { label: 'What happened', cls: 'wrap p2', get: ([, i]) => `<b>${esc(lab(INC_TYPE, i.incident_type))}</b><small>${esc(INC_REASON[i.reason] || '')}</small>`, nosort: true }, { label: 'Ride ID', get: ([, i]) => `<span class="mono">${dash(i.ride_id)}</span>`, nosort: true }, { label: '', get: ([l]) => (adm ? `<button type="button" class="btn sm ghost" data-act="rc-unlink" data-id="${l.id}">Remove link</button>` : ''), nosort: true }], rides, { cards: true, pageSize: 25 }) : '<div class="note">No ride record linked.</div>'}
  ${sec(`Warnings (${W.filter((w) => !w.removed_at).length})`, adm ? `<button class="btn sm" data-act="rc-warn" data-case="${id}">${ICON.plus} Record warning</button>` : '')}${W.length ? warnTable(W, 'rc-cw', { noDriver: true, size: 10 }) : '<div class="note">No warning recorded for this case.</div>'}
  ${sec(`Linked bans (${bans.length})`, adm && real && S.bans.some((y) => y.driver_id === c.driver_id && !bans.some(([, z]) => z.id === y.id)) ? b('rc-link-ban', 'Link a ban') : '')}${bans.length ? bans.map(([l, y]) => banCard(y, []) + (adm ? `<p style="margin:-4px 0 12px"><button type="button" class="btn sm ghost" data-act="rc-unlink" data-id="${l.id}">Remove link to this ban</button></p>` : '')).join('') : '<div class="note">No ban linked.</div>'}
  ${sec('Evidence of this case', live ? b('rc-evidence', 'Add evidence') : '')}<div class="card"><div class="card-b" id="rc-ev">${x ? '' : '<div class="muted small">Loading…</div>'}</div></div>
  ${sec(`Remarks and actions taken (${rem.length})`, live ? b('rc-remark', 'Add') : '')}<div class="card"><div class="card-b">${rem.length ? `<ul class="timeline">${rem.map((r) => `<li><span class="when">${esc(fmtDateTime(r.created_at))}</span><div><b>${esc(r.created_by_name || '')}</b>${r.status_after ? ' ' + mpill(RC_STATUS, r.status_after) : ''}${r.action_taken ? `<div class="act-text"><b>Action taken:</b> ${esc(r.action_taken)}</div>` : ''}${r.remark ? `<div class="act-text">${esc(r.remark)}</div>` : ''}</div></li>`).join('')}</ul>` : '<div class="muted">No remark yet.</div>'}</div></div>
  ${others.length ? sec(`Other cases of this driver (${others.length})`, '') + rcMini(others, 'rc-others', { noDriver: true }) : ''}
  <details class="card" id="cmp-log-card" style="margin-top:18px"><summary class="card-h" style="cursor:pointer"><h2>Change history</h2><span class="small muted">Show / hide</span></summary><div class="card-b" id="cmp-log"></div></details>
  ${adm ? `<p style="margin:18px 0 0"><button class="btn sm ghost" data-act="rc-remove" data-id="${id}">Remove this case…</button></p>` : ''}`;
}
async function afterCase() {
  const id = S.route.id, c = rcById(id); if (!c || !$('#rc-ev')) return;
  historyBox(id); drawCaseFiles(id);
  let x;
  try { x = await api('caseDetail', { id }); } catch (e) { const b = $('#rc-ev'); if (b && S.route.id === id) b.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
  const first = !rcDetail.has(id) || JSON.stringify(rcDetail.get(id).followups) !== JSON.stringify(x.followups) || rcDetail.get(id).files.length !== x.files.length;
  rcDetail.set(id, x);
  if (S.page !== 'case' || S.route.id !== id) return;
  if (first) { const el = $$('.rc-linked'), ls = rcLinks(c, 'complaint'); if (el.length === ls.length) ls.forEach((l, i) => { el[i].outerHTML = linkedComplaint(c, l); }); }
  drawCaseFiles(id);
}
function drawCaseFiles(id) {
  const x = rcDetail.get(id), box = $('#rc-ev'); if (!x || !box) return;
  const own = x.files.filter((f) => f.case_id === id);
  if (x.files_hidden) box.innerHTML = `<div class="muted">${plural(x.file_count, 'file')} saved. Only an Admin can open the evidence of a case.</div>`; else evGrid(box, own, 'No evidence added.');
  $$('[data-cev]').forEach((el) => evGrid(el, x.files.filter((f) => f.complaint_id === el.dataset.cev), ''));
}
