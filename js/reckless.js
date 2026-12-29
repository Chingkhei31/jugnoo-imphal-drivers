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
// evidence pictures with previews; a tap opens the file
function evGrid(box, list, empty) {
  const paint = () => { if (box.isConnected) box.innerHTML = list.length ? evidenceGrid(list, urls) : `<div class="muted">${empty}</div>`; };
  let urls = evUrls(list); paint();
  if (list.some((f) => !thumbCache.has(f.id))) thumbUrls(list).then((u) => { urls = u; paint(); }).catch(() => { /* names are shown instead */ });
  box.onclick = (e) => { const t = e.target.closest('[data-act="view-ev"]'); if (t) { e.preventDefault(); e.stopPropagation(); openViewer(list, Number(t.dataset.i), urls, (f) => removeDocForm(f, () => render())); } };
}
ACT['rc-evidence'] = (el) => {
  const c = rcById(el.dataset.id); if (!c) return;
  const m = openModal({ title: 'Add evidence – ' + rcNo(c), wide: true, body: `<form class="form" novalidate><div class="full note">Saved in your private Google Drive. Only Admins can open it. Evidence of a linked complaint is already shown here and is not needed again.</div><div class="f full">${evDrop('Add photos, videos, screenshots or other files')}</div></form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Upload</button>' });
  const files = bindEvidence(m.el);
  bindForm(m, async () => { if (!files.length) throw new Error('Choose at least one file.'); sendEvidence({ kind: 'case_evidence', case_id: c.id }, rcNo(c), files, 'case', c.id); });
};

// ---------------------------------------------------------------- new case, edit
const driverCard = (d, change) => `<div class="cmp-drv"><div class="avatar">${esc(initials(d.full_name))}</div><div class="who"><b>${esc(d.full_name)}</b><small>${esc([d.driver_uid ? 'Driver ID ' + d.driver_uid : 'No Driver ID', d.mobile, catNames(d), d.vehicle_reg_no].filter(Boolean).join(' · '))}</small></div>${accPill(accOf(d))}${change ? '<button type="button" class="btn sm" data-change>Change</button>' : ''}</div>`;
ACT['rc-new'] = (el) => rcForm(null, { driver_id: el.dataset.driver || null });
ACT['rc-edit'] = (el) => { const c = rcById(el.dataset.id); if (c) rcForm(c); };
// p: { driver_id, lock, origin, links: [{kind,target_id,label}], note_id, + first values of the fields }
function rcForm(c, p = {}) {
  const isNew = !c, v = c || Object.assign({ incident_date: p.note_id ? '' : todayIST(), reported_by: S.me.staff_id }, p), newId = uid(), dated = isNew ? !p.note_id : !!c.incident_date;
  let drv = S.byId.get(v.driver_id) || null;
  const m = openModal({ title: isNew ? 'New reckless / irregular driver case' : 'Edit ' + rcNo(c), wide: true, body: `<form class="form" novalidate>
    ${p.links && p.links.length ? `<div class="full note">Linked to this case when you save: <b>${esc(p.links.map((l) => l.label).join(', '))}</b>. ${p.origin === 'complaint' ? 'The complaint itself stays exactly as it is, and its evidence shows in the case.' : 'The ride records stay exactly as they are.'}</div>` : ''}
    <div class="f full"><span class="lab">Driver <span class="req">*</span></span><div data-drv></div></div><div class="full" data-prev></div>
    ${field('Incident type', violSelect(v.violation, 'required'), { req: true })}
    <div data-other class="hidden">${field('What kind of violation?', `<input name="violation_note" maxlength="300" value="${val(v.violation_note)}">`, { req: true })}</div>
    ${field('Incident date', `<input type="date" name="incident_date" ${dated ? 'required' : ''} max="${todayIST()}" value="${val(v.incident_date)}">`, { req: dated, hint: p.note_id ? 'Leave empty when the date is not known.' : '' })}
    ${field('Incident time', `<input type="time" name="incident_time" value="${val(v.incident_time)}">`)}
    ${field('What happened', `<textarea name="description" required maxlength="4000" rows="4">${val(v.description)}</textarea>`, { full: true, req: true })}
    ${field('Location', `<input name="location" maxlength="300" value="${val(v.location)}" autocomplete="off">`)}
    ${field('Related ride ID', `<input name="ride_id" maxlength="300" value="${val(v.ride_id)}" autocomplete="off">`)}
    <div class="fieldset">Customer or complainant (if any)</div>
    ${field('Name', `<input name="complainant_name" maxlength="120" value="${val(v.complainant_name)}" autocomplete="off">`)}
    ${field('Phone number', `<input name="complainant_mobile" maxlength="20" inputmode="tel" value="${val(v.complainant_mobile)}" autocomplete="off">`)}
    <div class="fieldset">${isNew ? 'Evidence and report' : 'Report'}</div>
    ${isNew ? `<div class="f full">${evDrop('Add photos, videos, screenshots or other evidence')}</div>` : ''}
    ${field('Reported by', selectHTML('reported_by', staffOptions(v.reported_by), v.reported_by, { req: true, blank: 'Choose' }), { req: true })}
    ${field('Admin remarks', `<textarea name="admin_remarks" maxlength="4000" rows="2">${val(v.admin_remarks)}</textarea>`)}
    ${isNew ? '<div class="full small muted">The case is saved as a New Report. It counts as a violation only after an Admin marks it Verified.</div>' : ''}
  </form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${isNew ? 'Save case' : 'Save changes'}</button>` });
  const form = m.el.querySelector('form'), q = (s) => form.querySelector(s), files = isNew ? bindEvidence(m.el) : [];
  const draw = () => {
    const box = q('[data-drv]'), fixed = !isNew || p.lock;
    if (drv) { box.innerHTML = driverCard(drv, !fixed); const b = box.querySelector('[data-change]'); if (b) b.onclick = () => { drv = null; draw(); box.querySelector('input').focus(); }; }
    else if (!isNew) box.innerHTML = `<b>${esc(c.driver_name)}</b>`; else mountPicker(box, (d) => { drv = d; draw(); }, 'Find the driver: name, Driver ID, phone or vehicle number');
    const had = isNew && drv ? rcAll().filter((x) => x.driver_id === drv.id) : [];
    q('[data-prev]').innerHTML = had.length ? `<details class="cmp-prev" ${p.links ? '' : ''}><summary class="small"><b>This driver already has ${plural(had.length, 'case')}</b>. Is it the same incident?</summary>${had.slice(0, 8).map((x) => `<div class="fb-prev small"><a href="#/case/${x.id}" target="_blank" rel="noopener"><b>${rcNo(x)}</b></a> · ${esc(fmtDate(x.incident_date) || 'no date')} · ${esc(rcViol(x))} · ${esc(lab(RC_STATUS, x.status))}</div>`).join('')}</details>` : '';
  };
  draw();
  const upd = () => { const o = /^other_/.test(form.violation.value); q('[data-other]').classList.toggle('hidden', !o); form.violation_note.required = o; };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    let row = formRow(fd, ['violation', 'violation_note', 'incident_date', 'incident_time', 'description', 'location', 'ride_id', 'complainant_name', 'complainant_mobile', 'reported_by', 'admin_remarks']);
    if (!/^other_/.test(row.violation)) row.violation_note = null;
    if (!isNew) {
      row = changedOnly(row, c); if (!Object.keys(row).length) return true;
      if (!(await saveEdit('saveCase', { id: c.id, row }, c))) return false;
      toast('Changes saved.', 'ok'); render(); return true;
    }
    if (!drv) throw new Error('Choose the driver from the Driver Database.');
    Object.assign(row, { driver_id: drv.id, origin: p.origin || 'manual' });
    const r = await api('saveCase', { new_id: newId, row, links: (p.links || []).map(({ kind, target_id }) => ({ kind, target_id })), note_id: p.note_id || null });
    toast(`Case ${rcNo(r)} saved.${files.length ? ' The evidence is uploading at the bottom of the screen.' : ''}`, 'ok');
    if (files.length) sendEvidence({ kind: 'case_evidence', case_id: r.id }, rcNo(r), files, 'case', r.id);
    if (!rcById(r.id)) await loadCare(true);
    location.hash = '#/case/' + r.id;
  });
}

// ---------------------------------------------------------------- status, remark, warning
ACT['rc-status'] = (el) => {
  const c = rcById(el.dataset.id); if (!c) return;
  const list = opts(RC_STATUS).filter(([k]) => isAdmin() || k === 'new' || k === 'review');
  const m = openModal({ title: 'Update status – ' + rcNo(c), body: `<form class="form" novalidate>${field('Incident status', selectHTML('status', list, c.status, { req: true }), { full: true, req: true, hint: isAdmin() ? '' : 'Only an Admin can verify, dismiss or decide a case.' })}
    <div class="full note hidden" data-info></div>${field('Reason or remark', '<textarea name="note" maxlength="2000" rows="3"></textarea>', { full: true, hint: 'Saved in the remarks of this case.' })}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save status</button>' });
  const form = m.el.querySelector('form'), info = form.querySelector('[data-info]');
  const upd = () => {
    const s = form.status.value, back = c.verified_at && (s === 'new' || s === 'review');
    const t = s === c.status ? '' : s === 'verified' ? 'You confirm that this violation really happened. It then counts in the driver\'s verified violations.' : s === 'dismissed' ? 'The case stays in the records as false or not proven, and does not count as a violation.' : back ? 'The case will no longer count as a verified violation.' : !c.verified_at && ['warning', 'observation', 'resolved'].includes(s) ? 'This case is not verified, so it will not count as a violation. Choose Verified first if you checked it.' : '';
    info.textContent = t; info.classList.toggle('hidden', !t); form.note.required = s !== c.status && (s === 'dismissed' || back || rcDone(c));
  };
  form.addEventListener('change', upd); upd();
  bindForm(m, async (fd) => {
    if (fd.status === c.status) { if (!(fd.note || '').trim()) return true; await api('addCaseRemark', { case_id: c.id, new_id: uid(), remark: fd.note }); toast('Remark saved.', 'ok'); render(); return true; }
    if (!(await saveEdit('saveCase', { id: c.id, row: { status: fd.status }, note: (fd.note || '').trim() || null }, c))) return false;
    toast(`${rcNo(c)}: ${lab(RC_STATUS, fd.status)}.`, 'ok'); render();
  });
};
ACT['rc-remark'] = (el) => {
  const c = rcById(el.dataset.id), newId = uid(); if (!c) return;
  const m = openModal({ title: 'Add remark or action – ' + rcNo(c), body: `<form class="form" novalidate>${field('Action taken', '<textarea name="action_taken" maxlength="4000" rows="2" placeholder="e.g. Called the driver to the office"></textarea>', { full: true })}${field('Remark', '<textarea name="remark" maxlength="4000" rows="3"></textarea>', { full: true })}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save</button>' });
  bindForm(m, async (fd) => { const r = formRow(fd, ['action_taken', 'remark']); if (!r.action_taken && !r.remark) throw new Error('Write a remark or the action taken.'); await api('addCaseRemark', Object.assign({ case_id: c.id, new_id: newId }, r)); toast('Saved in the remarks.', 'ok'); render(); });
};
ACT['rc-warn'] = (el) => warningForm(el.dataset.case ? rcById(el.dataset.case) : null, el.dataset.driver ? S.byId.get(el.dataset.driver) : null);
function warningForm(c, d) {
  const newId = uid(); let drv = c ? S.byId.get(c.driver_id) : d;
  const m = openModal({ title: 'Record a warning', wide: true, body: `<form class="form" novalidate><div class="f full"><span class="lab">Driver <span class="req">*</span></span><div data-drv></div></div><div class="full" data-prev></div>
    ${field('Warning', selectHTML('level', opts(RC_WARN), '', { req: true, blank: 'Choose' }), { req: true })}${field('Warning date', `<input type="date" name="warning_date" required max="${todayIST()}" value="${todayIST()}">`, { req: true })}
    ${field('Reason', `<textarea name="reason" required maxlength="2000" rows="2">${c ? val(rcViol(c)) : ''}</textarea>`, { full: true, req: true })}<div class="f full" data-case></div>
    ${field('Message or notification sent to the driver', '<textarea name="message" maxlength="4000" rows="3" placeholder="Paste it exactly as it was sent"></textarea>', { full: true, hint: 'Send it first. It is recorded here, not sent from here.' })}
    ${field('Issued by', selectHTML('issued_by', staffOptions(), S.me.staff_id, { req: true }), { req: true })}${field('Additional remarks', '<textarea name="remarks" maxlength="2000" rows="2"></textarea>')}
    ${c && !rcDone(c) && c.status !== 'warning' ? `<div class="f full"><label class="switch"><input type="checkbox" name="set_status" checked> <span>Set the status of ${rcNo(c)} to <b>Warning Issued</b></span></label></div>` : ''}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>Save warning</button>' });
  const form = m.el.querySelector('form'), q = (s) => form.querySelector(s);
  const draw = () => {
    const box = q('[data-drv]');
    if (drv) { box.innerHTML = driverCard(drv, !c && !d); const b = box.querySelector('[data-change]'); if (b) b.onclick = () => { drv = null; draw(); }; } else mountPicker(box, (x) => { drv = x; draw(); });
    const W = drv ? (S.case_warnings || []).filter((w) => w.driver_id === drv.id && !w.removed_at) : [];
    q('[data-prev]').innerHTML = drv ? `<div class="note">${W.length ? `Earlier warnings: ${W.slice(0, 6).map((w) => `<b>${esc(lab(RC_WARN, w.level))}</b> (${esc(fmtDate(w.warning_date))})`).join(', ')}` : 'No earlier warning for this driver.'}</div>` : '';
    const C = drv && !c ? rcAll().filter((x) => x.driver_id === drv.id) : [];
    q('[data-case]').innerHTML = c ? `<span class="lab">Related case</span><div class="v">${rcNo(c)} · ${esc(rcViol(c))}</div>` : C.length ? field('Related case', selectHTML('case_id', C.map((x) => [x.id, `${rcNo(x)} · ${rcViol(x)}`]), '', { blank: 'None' })) : '';
  };
  draw();
  bindForm(m, async (fd) => {
    if (!drv) throw new Error('Choose the driver.');
    const row = formRow(fd, ['level', 'warning_date', 'reason', 'message', 'issued_by', 'remarks']);
    row.case_id = c ? c.id : fd.case_id || null; row.driver_id = drv.id;
    const r = await api('saveWarning', { new_id: newId, row, set_status: !!fd.set_status });
    toast(`Warning ${wNo(r)} saved.`, 'ok'); render();
  });
}
ACT['rc-ban'] = (el) => { const c = rcById(el.dataset.id), d = c && S.byId.get(c.driver_id); if (d) banForm(d, async (ban) => { if (isAdmin()) { try { await api('linkCase', { case_id: c.id, links: [{ kind: 'ban', target_id: ban.id }] }); } catch (e) { toast('The ban is saved, but not linked to the case: ' + errMsg(e), 'err'); } } }); };

// ---------------------------------------------------------------- linking
ACT['rc-unlink'] = async (el) => {
  if (!(await confirmBox('Remove this link? The case and the other record both stay as they are.', { ok: 'Remove link' }))) return;
  try { await api('unlinkCase', { id: el.dataset.id }); toast('Link removed.', 'ok'); render(); } catch (e) { toast(errMsg(e), 'err'); }
};
// a list to tick: items(q, date) -> [{ id, html, off }]
function tickBox({ title, intro, placeholder, date, items, ok, run }) {
  const on = new Set(), m = openModal({ title, wide: true, body: `<form class="form" novalidate>${intro ? `<div class="full">${intro}</div>` : ''}${placeholder ? field('Search', `<input type="search" name="q" placeholder="${esc(placeholder)}" autocomplete="off">`, { full: !date }) : ''}${date ? field(date, `<input type="date" name="date" max="${todayIST()}">`) : ''}<div class="full rc-ticks" data-list></div></form>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" data-submit>${ok}</button>` });
  const form = m.el.querySelector('form'), box = form.querySelector('[data-list]'), btn = m.el.querySelector('[data-submit]');
  const draw = () => {
    const l = items((form.q ? form.q.value : '').trim(), form.date ? form.date.value : ''), show = l.slice(0, 40);
    box.innerHTML = show.length ? show.map((x) => `<label class="rc-tick ${x.off ? 'off' : ''}"><input type="checkbox" value="${x.id}" ${x.off ? 'disabled' : ''} ${on.has(x.id) ? 'checked' : ''}><span>${x.html}${x.off ? `<small class="muted">${esc(x.off)}</small>` : ''}</span></label>`).join('') + (l.length > show.length ? `<div class="small muted" style="padding:8px 0">${num(l.length - show.length)} more. Type more to narrow it down.</div>` : '') : '<div class="empty" style="padding:18px">Nothing found.</div>';
    btn.textContent = on.size ? `${ok} (${on.size})` : ok;
  };
  form.addEventListener('input', (e) => { if (e.target.type !== 'checkbox') draw(); });
  box.addEventListener('change', (e) => { const x = e.target; if (x.checked) on.add(x.value); else on.delete(x.value); btn.textContent = on.size ? `${ok} (${on.size})` : ok; });
  draw();
  bindForm(m, async () => { if (!on.size) throw new Error('Tick at least one record.'); return run([...on]); });
  return m;
}
ACT['rc-link-cmp'] = (el) => {
  const c = rcById(el.dataset.id), kind = el.dataset.kind; if (!c) return;
  const had = new Set(rcLinks(c, 'complaint').map((l) => l.target_id));
  tickBox({ title: `Link ${kind === 'customer' ? 'an existing customer' : 'a driver'} complaint to ${rcNo(c)}`, intro: `<div class="note">${kind === 'customer' ? 'Complaints about this driver are shown first.' : 'A driver complaint is made by a driver. Link it only when it really belongs to this case.'} The complaint itself is not changed.</div>`, placeholder: 'Complaint ID, Driver ID, driver name or phone number', date: 'Complaint date', ok: 'Link',
    items: (q, date) => cmpAll().filter((k) => { if (k.kind !== kind || (date && k.complaint_date !== date)) return false; const d = cmpDrv(k); if (!q && !date) return k.driver_id === c.driver_id; return /^(cc|dc)[-\s]?\d+$/i.test(q) ? cmpNoHit(q, k) : !q || cmpNoHit(q, k) || searchHit(q, cmpNo(k), d.name, d.uid, d.mobile, k.driver_mobile, k.customer_mobile, k.customer_name, k.ride_id); })
      .map((k) => { const d = cmpDrv(k); return { id: k.id, off: had.has(k.id) ? 'Already linked' : kind === 'customer' && k.driver_id && k.driver_id !== c.driver_id ? 'About another driver' : '', html: `<b class="mono">${cmpNo(k)}</b> ${mpill(CMP_STATUS, k.status)} <b>${esc(cmpCat(k))}</b> · ${esc(fmtDate(k.complaint_date))}<small>${esc([d.name, d.uid && 'ID ' + d.uid, d.mobile].filter(Boolean).join(' · '))}</small><small class="clamp">${esc(k.description)}</small>` }; }),
    run: async (ids) => { await api('linkCase', { case_id: c.id, links: ids.map((id) => ({ kind: 'complaint', target_id: id })) }); toast(`${plural(ids.length, 'complaint')} linked to ${rcNo(c)}.`, 'ok'); render(); } });
};
const rideLine = (i) => `<b class="mono">${incNo(i)}</b> <b>${esc(lab(INC_TYPE, i.incident_type))}</b> · ${esc(fmtDate(i.incident_date) || 'No date')}${i.incident_time ? ', ' + fmtTime(i.incident_time) : ''}${i.ride_id ? ' · Ride ' + esc(i.ride_id) : ''}<small>${esc(INC_REASON[i.reason] || '')}</small>`;
function rideStats(d) {
  const L = ridesOf(d), from = addDays(todayIST(), -29), n = (t, r) => L.filter((i) => i.incident_type === t && (!r || (i.incident_date && i.incident_date >= from))).length;
  return `<div class="rc-counts"><div><b>${n('driver_cancelled')}</b> cancelled by driver<small>${n('driver_cancelled', 1)} in the last 30 days</small></div><div><b>${n('driver_missed')}</b> missed rides<small>${n('driver_missed', 1)} in the last 30 days</small></div><div><b>${n('customer_cancelled')}</b> cancelled by customer<small>${n('customer_cancelled', 1)} in the last 30 days</small></div></div>`;
}
ACT['rc-link-ride'] = (el) => {
  const c = rcById(el.dataset.id), d = c && S.byId.get(c.driver_id); if (!d) return;
  const had = new Set(rcLinks(c, 'ride').map((l) => l.target_id));
  tickBox({ title: `Link ride records to ${rcNo(c)}`, intro: rideStats(d) + '<div class="note">The ride records stay exactly as they are.</div>', placeholder: 'Ride ID or INC number', ok: 'Link', items: (q) => ridesOf(d).filter((i) => serialHit(q, i.inc_no) || searchHit(q, incNo(i), i.ride_id)).map((i) => ({ id: i.id, html: rideLine(i), off: had.has(i.id) ? 'Already linked' : '' })),
    run: async (ids) => { await api('linkCase', { case_id: c.id, links: ids.map((id) => ({ kind: 'ride', target_id: id })) }); toast(`${plural(ids.length, 'ride record')} linked.`, 'ok'); render(); } });
};
ACT['rc-link-ban'] = (el) => {
  const c = rcById(el.dataset.id); if (!c) return;
  const had = new Set(rcLinks(c, 'ban').map((l) => l.target_id));
  tickBox({ title: `Link a ban to ${rcNo(c)}`, ok: 'Link', items: () => S.bans.filter((b) => b.driver_id === c.driver_id).map((b) => ({ id: b.id, off: had.has(b.id) ? 'Already linked' : '', html: `<b>Ban #${b.ban_no}</b> ${banPill(b.effective_status)} · ${esc(fmtDate(b.ban_date))} · ${esc(b.duration_label)}<small>${esc(b.reason_category)}: ${esc(b.reason)}</small>` })),
    run: async (ids) => { await api('linkCase', { case_id: c.id, links: ids.map((id) => ({ kind: 'ban', target_id: id })) }); toast('Ban linked.', 'ok'); render(); } });
};
// a driver's missed and cancelled rides: look, tick, make a case
ACT['rc-rides'] = (el) => {
  const d = S.byId.get(el.dataset.driver); if (!d) return;
  const used = new Map((S.case_links || []).filter((l) => l.kind === 'ride').map((l) => [l.target_id, rcById(l.case_id)]).filter((x) => x[1] && !x[1].removed_at));
  tickBox({ title: 'Ride history – ' + d.full_name, intro: rideStats(d) + '<div class="note">Tick the rides that belong together, then make one case from them. A count alone is not a violation: check the rides first.</div>', placeholder: 'Ride ID or INC number', ok: 'Create case from ticked rides',
    items: (q) => ridesOf(d).filter((i) => serialHit(q, i.inc_no) || searchHit(q, incNo(i), i.ride_id)).map((i) => ({ id: i.id, html: rideLine(i) + (used.has(i.id) ? ` ${pill('In ' + rcNo(used.get(i.id)), 'blue')}` : '') })), run: async (ids) => { caseFromRides(d, ids.map(incById)); } });
};
function caseFromRides(d, rides) {
  const by = {}; rides.forEach((i) => { const l = lab(INC_TYPE, i.incident_type); by[l] = (by[l] || 0) + 1; });
  const dates = rides.map((i) => i.incident_date).filter(Boolean).sort(), one = rides.length === 1 ? rides[0] : null;
  rcForm(null, { driver_id: d.id, lock: true, origin: 'ride', links: rides.map((i) => ({ kind: 'ride', target_id: i.id, label: incNo(i) })), incident_date: dates[dates.length - 1] || todayIST(), incident_time: one ? one.incident_time : '', ride_id: rides.map((i) => i.ride_id).filter(Boolean).join(', ').slice(0, 300),
    complainant_name: one ? one.customer_name : '', complainant_mobile: one ? one.customer_mobile : '', description: Object.entries(by).map(([l, n]) => `${l}: ${n}`).join('\n') + '\n' + rides.map((i) => [incNo(i), fmtDate(i.incident_date), INC_REASON[i.reason], i.description].filter(Boolean).join(' · ')).join('\n').slice(0, 3500) });
}
ACT['rc-from-ride'] = (el) => { const i = incById(el.dataset.id), d = i && ((i.driver_id && S.byId.get(i.driver_id)) || S.drivers.find((x) => x.driver_uid && x.driver_uid === i.driver_uid)); if (d) caseFromRides(d, [i]); };

// from a complaint: a new case, or one that is already there
function caseFromComplaint(k) {
  const d = S.byId.get(k.driver_id);
  rcForm(null, { driver_id: k.kind === 'customer' ? k.driver_id : null, lock: k.kind === 'customer' && !!d, origin: 'complaint', links: [{ kind: 'complaint', target_id: k.id, label: cmpNo(k) }], incident_date: k.complaint_date, description: k.description, ride_id: k.ride_id, complainant_name: k.kind === 'customer' ? k.customer_name : k.driver_name, complainant_mobile: k.kind === 'customer' ? k.customer_mobile : k.driver_mobile,
    admin_remarks: [k.action_taken && 'Action taken on the complaint: ' + k.action_taken, k.internal_remarks && 'Remarks on the complaint: ' + k.internal_remarks, k.resolution && 'Resolution of the complaint: ' + k.resolution].filter(Boolean).join('\n').slice(0, 4000) });
}
ACT['rc-from-cmp'] = async (el) => {
  const k = cmpById(el.dataset.id); if (!k) return;
  if (k.kind === 'customer' && !S.byId.get(k.driver_id)) { if (await confirmBox('This complaint is not linked to a driver of the Driver Database. Choose the driver in the complaint first, then create the case.', { title: 'Choose the driver first', ok: 'Edit the complaint' })) complaintForm(k.kind, k); return; }
  const linked = rcOfTarget('complaint', k.id), had = k.kind === 'customer' ? rcAll().filter((c) => c.driver_id === k.driver_id && !linked.includes(c)) : [];
  if (!had.length && !linked.length) return caseFromComplaint(k);
  const a = await chooseBox('There are already cases', `${linked.length ? `This complaint is already linked to <b>${linked.map(rcNo).join(', ')}</b>. ` : ''}${had.length ? `This driver already has ${plural(had.length, 'other case')}. If it is the same incident, link the complaint to that case.` : ''}`, (had.length ? [['link', 'Link to an existing case', 'primary']] : []).concat([['new', 'Create a new case']]));
  if (a === 'link') linkToCase(k); else if (a === 'new') caseFromComplaint(k);
};
ACT['rc-cmp-link'] = (el) => { const k = cmpById(el.dataset.id); if (k) linkToCase(k); };
function linkToCase(k) {
  const had = new Set(rcOfTarget('complaint', k.id).map((c) => c.id)), mine = k.kind === 'customer' && k.driver_id;
  tickBox({ title: `Link ${cmpNo(k)} to a case`, intro: '<div class="note">The complaint itself is not changed.</div>', placeholder: 'RC number, driver name, Driver ID or phone', ok: 'Link', items: (q) => rcFilterCases({ tab: 'all', q }).filter((c) => !mine || c.driver_id === k.driver_id).map((c) => ({ id: c.id, off: had.has(c.id) ? 'Already linked' : '', html: `<b class="mono">${rcNo(c)}</b> ${mpill(RC_STATUS, c.status)} <b>${esc(rcViol(c))}</b> · ${esc(fmtDate(c.incident_date) || 'no date')}<small>${esc(drvNow(c).full_name)}</small><small class="clamp">${esc(c.description)}</small>` })),
    run: async (ids) => { for (const id of ids) await api('linkCase', { case_id: id, links: [{ kind: 'complaint', target_id: k.id }] }); toast(`${cmpNo(k)} linked.`, 'ok'); render(); } });
}
// shown inside a complaint and a ride incident
function rcInRecord(kind, x) {
  if (!S.cases) return '';
  const C = rcOfTarget(kind, x.id), drv = kind === 'ride' ? (x.driver_id && S.byId.get(x.driver_id)) || S.drivers.find((d) => d.driver_uid && d.driver_uid === x.driver_uid) : null, live = !x.removed_at;
  const btns = kind === 'complaint' ? (isAdmin() && live ? `<button class="btn sm" data-act="rc-from-cmp" data-id="${x.id}">${ICON.plus} Create Reckless / Irregular Driver Case</button>${rcAll().length ? `<button class="btn sm" data-act="rc-cmp-link" data-id="${x.id}">Link to an existing case</button>` : ''}` : '')
    : drv ? `<button class="btn sm" data-act="rc-from-ride" data-id="${x.id}">${ICON.plus} Create driver case</button><button class="btn sm" data-act="rc-rides" data-driver="${drv.id}">Ride history of this driver</button>` : '';
  if (!C.length && !btns) return '';
  return `<div class="sec-title"><h2>Reckless / irregular driver case</h2><span class="actions">${btns}</span></div>${C.length ? C.map((c) => `<a class="card rc-ref" href="#/case/${c.id}"><span><b class="mono">${rcNo(c)}</b> ${esc(rcViol(c))}<small class="muted">${esc(drvNow(c).full_name)} · ${esc(fmtDate(c.incident_date) || 'date not known')}</small></span><span>${mpill(RC_STATUS, c.status)} ${rcVerPill(c)}</span></a>`).join('') : `<div class="note">Not linked to a case.</div>`}`;
}

// ---------------------------------------------------------------- removing a case
ACT['rc-remove'] = (el) => {
  const c = rcById(el.dataset.id); if (!c) return;
  const m = openModal({ title: 'Remove ' + rcNo(c) + '?', body: `<form class="form" novalidate><div class="full note">Nothing is deleted. The case moves to <b>Removed</b> with its links, warnings and evidence, and you can bring it back. If the report is not true, use the status <b>Dismissed / False Report</b> instead.</div>${field('Why is it removed?', '<textarea name="reason" required maxlength="500" placeholder="e.g. Entered twice by mistake"></textarea>', { full: true, req: true })}</form>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" data-submit>Remove case</button>' });
  bindForm(m, async (fd) => { await api('removeCase', { id: c.id, reason: fd.reason }); toast(`${rcNo(c)} moved to Removed.`, 'ok'); location.hash = '#/reckless-cases?tab=all'; });
};
ACT['rc-restore'] = (el) => withBusy(el, 'Wait…', async () => { try { await api('removeCase', { id: el.dataset.id, restore: true }); toast('Case brought back.', 'ok'); } catch (e) { toast(errMsg(e), 'err'); } }).then(() => render());

// ---------------------------------------------------------------- on the driver profile: totals and everything in order of time
function rcOfDriver(d) {
  if (!S.cases) return '<div class="note">Loading…</div>';
  const r = rcRowOf(d) || { cases: [], warnings: [], withdrawn: [], notes: [], reported: 0, verified: 0, dismissed: 0, cc: 0, dc: 0, latest: '', obs: 0 }, M = rcModel(), bans = S.bans.filter((b) => b.driver_id === d.id), unb = S.unbans.filter((u) => u.driver_id === d.id && u.approval_status === 'approved'), T = [];
  const add = (date, tag, col, text, body, attr, at) => T.push({ date: date || '', at: tsOf(at), tag, col, text, body, attr }); // at: order within one day
  const linkOf = (id) => rcOfTarget('complaint', id).map(rcNo).join(', '), dcs = new Set();
  cmpAll().filter((c) => c.kind === 'customer' && c.driver_id === d.id).forEach((c) => { const l = linkOf(c.id); add(c.complaint_date, 'Customer complaint', 'purple', `${cmpNo(c)} · ${cmpCat(c)} · ${lab(CMP_STATUS, c.status)}`, c.description + (l ? `\nLinked to ${l}` : '\nNot linked to a case'), `data-act="go" data-href="#/complaint/${c.id}"`, c.created_at); });
  r.cases.forEach((c) => {
    add(c.incident_date || '', c.violation_group === 'reckless' ? 'Reckless driving' : 'Irregular activity', c.violation_group === 'reckless' ? 'red' : 'amber', `${rcNo(c)} · ${rcViol(c)} · ${lab(RC_STATUS, c.status)}${rcVerified(c) ? '' : ' (not verified)'}`, c.description + (c.admin_remarks ? '\nAdmin remarks: ' + c.admin_remarks : ''), `data-act="go" data-href="#/case/${c.id}"`, c.created_at);
    (M.links.get(c.id) || []).forEach((l) => { const k = l.kind === 'complaint' && M.cmp.get(l.target_id); if (k && k.kind === 'driver' && !dcs.has(k.id)) { dcs.add(k.id); add(k.complaint_date, 'Driver complaint', 'blue', `${cmpNo(k)} · ${cmpCat(k)} · ${lab(CMP_STATUS, k.status)}`, k.description + `\nLinked to ${linkOf(k.id)}`, `data-act="go" data-href="#/complaint/${k.id}"`, k.created_at); } });
    (S.case_remarks || []).filter((x) => x.case_id === c.id).forEach((x) => add(dateOfTs(x.created_at), x.action_taken ? 'Action taken' : 'Admin remark', 'outline', `${rcNo(c)} · ${x.created_by_name || ''}`, [x.action_taken, x.remark].filter(Boolean).join('\n'), `data-act="go" data-href="#/case/${c.id}"`, x.created_at));
  });
  r.warnings.concat(r.withdrawn).forEach((w) => add(w.warning_date, w.removed_at ? 'Warning (withdrawn)' : 'Warning', w.removed_at ? 'outline' : 'red', `${wNo(w)} · ${lab(RC_WARN, w.level)} · by ${w.issued_by_name || ''}`, w.reason, `data-act="rc-warn-open" data-id="${w.id}"`, w.created_at));
  bans.forEach((b) => add(b.ban_date, 'Ban', 'solid-red', `Ban #${b.ban_no} · ${b.duration_label} · ${BAN[b.effective_status][0]}`, `${b.reason_category}: ${b.reason}`, `data-act="ban" data-id="${b.id}"`, b.created_at));
  unb.forEach((u) => add(u.unban_date, 'Unban', 'green', `Ban #${u.ban_no} · by ${u.approved_by_name || u.requested_by_name || ''}`, u.reason, `data-act="ban" data-id="${u.ban_id}"`, u.created_at));
  r.notes.forEach((n) => add('', 'Old remark', 'grey', 'From the old spreadsheet, date not known' + (n.violation ? ' · ' + RC_LABEL[n.violation] : '') + (n.reviewed_at ? '' : ' · to review'), n.remarks || '(no remark)', `data-act="rc-note" data-id="${n.id}"`));
  T.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));
  const more = T.length > 15 && !S.ui['rcAll' + d.id], tile = (l, n) => `<div><b>${num(n)}</b> ${l}</div>`;
  return `<div class="rc-counts">${[['reported', r.reported], ['verified', r.verified], ['dismissed', r.dismissed], ['customer complaints linked', r.cc], ['driver complaints linked', r.dc], ['warnings', r.warnings.length], ['bans', bans.length], ['unbans', unb.length]].map(([l, n]) => tile(l, n)).join('')}</div>
  <div class="badges" style="margin:0 0 12px">${accPill(accOf(d))} ${r.verified >= RC_REPEAT ? pill('Repeat offender', 'red') : ''} ${r.obs ? pill('Under observation', 'dark') : ''} ${r.latest ? pill('Latest incident ' + fmtDate(r.latest), 'outline') : ''}</div>
  ${T.length ? `<div class="card"><div class="card-b"><ul class="timeline rc-tl">${(more ? T.slice(0, 15) : T).map((t) => `<li class="click" ${t.attr}><span class="when">${esc(fmtDate(t.date) || 'No date')}</span><div>${pill(t.tag, t.col)} <b>${esc(t.text)}</b><div class="small act-text">${esc((t.body || '').slice(0, 600))}</div></div></li>`).join('')}</ul>${more ? `<button type="button" class="btn sm" data-act="rc-more" data-id="${d.id}">Show all ${T.length}</button>` : ''}</div></div>` : '<div class="note">Nothing recorded for this driver.</div>'}`;
}
ACT['rc-more'] = (el) => { S.ui['rcAll' + el.dataset.id] = { page: 0 }; const x = $('#pro-rc'); if (x) x.innerHTML = rcOfDriver(S.byId.get(el.dataset.id)); };
const rcProfileBtns = (id) => `<button class="btn sm" data-act="rc-new" data-driver="${id}">${ICON.plus} New incident</button><button class="btn sm" data-act="rc-rides" data-driver="${id}">Ride history</button>${isAdmin() ? `<button class="btn sm" data-act="rc-warn" data-driver="${id}">Record warning</button>` : ''}`;

// ---------------------------------------------------------------- an old remark of the spreadsheet
ACT['rc-note'] = (el) => {
  const n = (S.case_notes || []).find((x) => x.id === el.dataset.id); if (!n) return;
  let d = rcModel().noteDriver(n); const c = n.case_id && rcById(n.case_id), canPick = !n.driver_id && !c;
  const m = openModal({ title: 'Old remark from the spreadsheet', wide: true, body: `<form class="form" novalidate><div class="full">${kvHTML([['Name', esc(n.sheet_name)], ['Taxi', esc(n.sheet_taxi)], ['ID', esc(n.sheet_uid)], ['4N No.', esc(n.sheet_mobile)], ['From', esc([n.file_name, n.sheet_tab, n.row_number && 'row ' + n.row_number].filter(Boolean).join(' · '))], ['Case', c ? `<a href="#/case/${c.id}" data-close>${rcNo(c)}</a>` : '']])}</div>
    <div class="full"><div class="small muted">Original remark, exactly as in the sheet</div><blockquote class="push rc-orig">${esc(n.remarks || '(empty)')}</blockquote>${noteBan(n) ? '<div class="small muted">It mentions a ban or unban. The date and the person are not known, so it is kept only as history.</div>' : ''}</div>
    <div class="f full"><span class="lab">Driver in the Driver Database</span><div data-drv></div></div>
    ${field('What kind of violation is it?', violSelect(n.violation), { hint: 'Only sorts the old remark. It is not counted as a violation.' })}
    ${field('Your comment', `<textarea name="review_note" maxlength="4000" rows="2">${val(n.review_note)}</textarea>`)}
    ${n.reviewed_at ? `<div class="full small muted">Reviewed by ${esc(n.reviewed_by_name || '')} · ${esc(fmtDateTime(n.reviewed_at))}</div>` : ''}</form>`, footer: `<button class="btn" data-close>Close</button>${c ? '' : '<button class="btn" type="button" data-case>Create a case from it</button>'}<button class="btn primary" data-submit>Save as reviewed</button>` });
  const box = m.el.querySelector('[data-drv]');
  const draw = () => { if (d) { box.innerHTML = driverCard(d, canPick) + (n.driver_id ? '' : '<div class="small muted" style="margin-top:6px">Linked when you save.</div>'); const b = box.querySelector('[data-change]'); if (b) b.onclick = () => { d = null; draw(); }; } else { box.innerHTML = '<div data-p></div><div class="small muted" style="margin-top:6px">Not found by Driver ID. Choose the driver if you know who it is, or leave it empty.</div>'; mountPicker(box.querySelector('[data-p]'), (x) => { d = x; draw(); }); } };
  draw();
  const row = (fd) => { const r = Object.assign({ violation: fd.violation || null, review_note: (fd.review_note || '').trim() || null }, canPick ? { driver_id: d ? d.id : null } : {}); return r; };
  bindForm(m, async (fd) => { const r = await saveEdit('reviewCaseNote', { id: n.id, row: Object.assign(row(fd), { reviewed: true }) }, Object.assign({}, n, { reviewed: null })); if (!r) return false; toast('Old remark reviewed.', 'ok'); render(); });
  const b = m.el.querySelector('[data-case]');
  if (b) b.onclick = () => { if (!d) return toast('Choose the driver first. A case needs a driver of the Driver Database.', 'err'); const f = m.el.querySelector('form'); m.close(); rcForm(null, { driver_id: d.id, lock: true, origin: 'note', note_id: n.id, violation: f.violation.value, description: n.remarks || '', admin_remarks: f.review_note.value }); };
};

// ---------------------------------------------------------------- import of the old spreadsheet
const RC_IMP_COLS = { name: /^(driver'?s?\s*)?name/i, taxi: /taxi|categor|vehicle/i, uid: /^(driver\s*)?(id|uid)\b/i, mobile: /4n|phone|mobile|contact|^ph/i, remarks: /remark|note|comment/i };
async function readOldSheet(file) {
  await loadXLSX();
  const csv = /\.csv$/i.test(file.name), wb = csv ? XLSX.read(new TextDecoder('utf-8').decode(await file.arrayBuffer()).replace(/^\ufeff/, ''), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const text = (c) => (!c || c.v == null ? '' : c.t === 'n' ? (Number.isInteger(c.v) ? String(c.v) : c.w || String(c.v)) : c.t === 'd' ? c.w || String(c.v) : String(c.v)), rows = [];
  let blank = 0;
  wb.SheetNames.forEach((tab) => {
    const ws = wb.Sheets[tab]; if (!ws || !ws['!ref']) return;
    const g = XLSX.utils.decode_range(ws['!ref']), at = (r, c) => text(ws[XLSX.utils.encode_cell({ r, c })]);
    let head = -1, map = null;
    for (let r = g.s.r; r <= Math.min(g.e.r, g.s.r + 20) && head < 0; r++) {
      const m = {};
      for (let c = g.s.c; c <= g.e.c; c++) { const t = at(r, c).trim(); if (t) Object.entries(RC_IMP_COLS).some(([k, re]) => { if (m[k] === undefined && re.test(t)) { m[k] = c; return true; } return false; }); }
      if (m.name !== undefined && Object.keys(m).length >= 3) { head = r; map = m; }
    }
    if (head < 0) return;
    for (let r = head + 1; r <= g.e.r; r++) {
      const x = { tab, row: r + 1 }; Object.keys(RC_IMP_COLS).forEach((k) => { x[k] = map[k] === undefined ? '' : at(r, map[k]); });
      // the columns right of the list that have no heading (the old sheet has none above the remarks, and a date beside some): kept with the remark, nothing is dropped
      const extra = []; for (let c = Math.max(...Object.values(map)) + 1; c <= g.e.c; c++) if (!at(head, c).trim() && at(r, c).trim()) extra.push(at(r, c));
      if (extra.length) x.remarks = [x.remarks].filter((t) => t.trim()).concat(extra).join('\n');
      if (!(x.name + x.uid + x.mobile + x.remarks + x.taxi).trim()) { blank++; continue; }
      rows.push(x);
    }
  });
  if (!rows.length) throw new Error('No list was found. The sheet needs a heading row with NAME, TAXI, ID, 4N NO. and Remarks.');
  return { rows, blank };
}
const RC_IMP = { file: '', rows: null, on: new Set(), blank: 0, result: null, batch: '', err: '' };
function rcCheckRows(rows) {
  const uids = new Map(S.drivers.filter((d) => d.driver_uid).map((d) => [d.driver_uid.trim().toLowerCase(), d])), k = (n) => JSON.stringify([n.sheet_name, n.sheet_taxi, n.sheet_uid, n.sheet_mobile, n.remarks].map((v) => v || '')), have = new Set((S.case_notes || []).map(k)), seen = new Set();
  rows.forEach((x, i) => {
    x.i = i; x.d = (x.uid.trim() && uids.get(x.uid.trim().toLowerCase())) || null; x.warn = [];
    const key = k({ sheet_name: x.name, sheet_taxi: x.taxi, sheet_uid: x.uid, sheet_mobile: x.mobile, remarks: x.remarks });
    x.had = have.has(key) ? 'Already imported' : seen.has(key) ? 'Same record twice in the file' : ''; seen.add(key);
    if (!x.uid.trim()) x.warn.push('No Driver ID'); else if (!x.d) x.warn.push('Driver ID not in Driver Database');
    if (x.d && x.name.trim() && norm(x.d.full_name) !== norm(x.name)) x.warn.push('Name in database: ' + x.d.full_name);
    if (x.d && x.mobile.trim() && mobileKey(x.mobile) !== x.d.mobile_digits) x.warn.push('Phone in database: ' + (x.d.mobile || 'none'));
    if (!x.d && mobileKey(x.mobile).length === 10) { const p = S.drivers.filter((d) => d.mobile_digits === mobileKey(x.mobile)); if (p.length) x.warn.push('Same phone as ' + p.map((d) => d.full_name + (d.driver_uid ? ' (' + d.driver_uid + ')' : '')).join(', ')); }
    if (!x.remarks.trim()) x.warn.push('No remark');
  });
}
function pageRecklessImport() {
  const head = `<p class="small" style="margin:0 0 8px"><a href="#/reckless-drivers">← All Recorded Drivers</a></p><div class="ph"><div><h1>Import the old spreadsheet</h1><p>NAME, TAXI, ID, 4N NO. and Remarks are kept exactly as they are in the sheet.</p></div></div>`;
  if (!isAdmin()) return head + '<div class="note">Only an Admin can import.</div>';
  if (!S.cases) return head + careWait();
  const I = RC_IMP, batches = new Map();
  (S.case_notes || []).forEach((n) => { if (!batches.has(n.batch_id)) batches.set(n.batch_id, []); batches.get(n.batch_id).push(n); });
  S.redraw = () => { const el = $('#rc-imp'); if (el) el.innerHTML = rcImpTable(); };
  return `${head}<div class="card"><div class="card-b"><ul class="rc-list"><li>Drivers are found by Driver ID only. No driver profile is made or changed.</li><li>A remark about a ban or unban is kept as history. It does not ban or unban anyone.</li><li>The remarks are not counted as violations until staff review them and make a case.</li><li>Your spreadsheet is only read, never changed. An import can be taken back at any time.</li></ul>
    <label class="drop" id="rc-drop"><input type="file" id="rc-file" accept=".xlsx,.xls,.csv" hidden><b>Choose the RECKLESS DRIVER spreadsheet</b><br><span class="small">.xlsx or .csv (Google Sheets: File → Download)</span></label>${I.err ? `<div class="err" style="margin-top:12px">${esc(I.err)}</div>` : ''}</div></div>
  ${I.result ? rcImpResult() : ''}${I.rows ? `<div class="sec-title"><h2>Check before importing: ${esc(I.file)}</h2></div><div id="rc-imp">${rcImpTable()}</div>` : ''}
  <div class="sec-title"><h2>Earlier imports</h2></div>${batches.size ? [...batches.entries()].map(([b, l]) => `<div class="card" style="margin-bottom:10px"><div class="card-h"><div><b>${esc(l[0].file_name || 'Spreadsheet')}</b><div class="small muted">${plural(l.length, 'remark')} · ${esc(fmtDateTime(l[0].created_at))}${l[0].created_by_name ? ' by ' + esc(l[0].created_by_name) : ''} · ${l.filter((n) => n.reviewed_at).length} reviewed</div></div><button type="button" class="btn sm" data-act="rc-imp-back" data-id="${esc(b)}">Take back this import…</button></div></div>`).join('') : '<div class="note">Nothing imported yet.</div>'}`;
}
function rcImpTable() {
  const I = RC_IMP, ok = I.rows.filter((x) => !x.had), found = I.rows.filter((x) => x.d).length;
  return `<div class="stats">${[['Records in the file', I.rows.length], ['Driver found by ID', found], ['Not found / no ID', I.rows.length - found], ['Will be skipped', I.rows.length - ok.length], ['Empty rows', I.blank]].map(([l, n]) => `<div class="stat" style="cursor:default"><div class="lbl">${l}</div><div class="num">${num(n)}</div></div>`).join('')}</div>
  <div class="move-bar"><label class="switch"><input type="checkbox" data-imp-all ${ok.length && I.on.size === ok.length ? 'checked' : ''}> <span>Select all (${num(ok.length)})</span></label><span class="small muted">${num(I.on.size)} selected</span><span style="flex:1"></span><button type="button" class="btn primary" data-act="rc-imp-run" ${I.on.size ? '' : 'disabled'}>Import ${plural(I.on.size, 'record')}</button></div><div class="move-prog hidden" id="rc-prog"><div class="bar"><span></span></div><div class="small muted"></div></div>
  ${tableHTML('rc-imp', [{ label: '', get: (x) => `<label class="pickw"><input type="checkbox" data-imp="${x.i}" ${I.on.has(x.i) ? 'checked' : ''} ${x.had ? 'disabled' : ''} aria-label="Select ${esc(x.name)}"></label>`, nosort: true }, { label: 'NAME', cls: 'name', get: (x) => `<b>${esc(x.name) || '<span class="muted">—</span>'}</b><small>row ${x.row}</small>`, sort: (x) => x.i }, { label: 'TAXI', get: (x) => esc(x.taxi), sort: (x) => x.taxi }, { label: 'ID', get: (x) => `<span class="mono">${esc(x.uid)}</span>`, sort: (x) => x.uid }, { label: '4N NO.', get: (x) => `<span class="mono">${esc(x.mobile)}</span>`, nosort: true },
    { label: 'Remarks', cls: 'wrap p2', get: (x) => `<span class="rc-orig small">${esc(x.remarks)}</span>`, nosort: true }, { label: 'Check', cls: 'wrap p2', get: (x) => `${x.had ? pill(x.had, 'grey') : x.d ? pill('Driver found', 'green') : pill('Kept without a driver', 'amber')}<small>${esc(x.warn.join(' · '))}</small>`, sort: (x) => (x.had ? 2 : x.d ? 0 : 1) }], I.rows, { cards: true, pageSize: 50, sizes: [50, 100, 500] })}`;
}
function rcImpResult() {
  const R = RC_IMP.result, n = (k) => R.filter((x) => x.result === k).length, bad = R.filter((x) => x.result !== 'imported');
  return `<div class="card" style="margin-top:14px"><div class="card-h"><h2>Import finished</h2><span class="actions"><button type="button" class="btn sm" data-act="rc-imp-rep">${ICON.dl} Result as Excel</button>${n('imported') ? `<button type="button" class="btn sm" data-act="rc-imp-back" data-id="${esc(RC_IMP.batch)}">${ICON.undo} Take back this import…</button>` : ''}<a class="btn sm primary" href="#/reckless-drivers?flag=notes">Review the remarks</a></span></div><div class="card-b"><div class="badges">${pill(n('imported') + ' imported', 'green')} ${pill(n('skipped') + ' skipped', 'grey')} ${pill(n('error') + ' errors', n('error') ? 'red' : 'outline')}</div>
    ${bad.length ? `<ul class="rc-list" style="margin-top:12px">${bad.slice(0, 50).map((x) => `<li>Row ${x.row}${x.name ? ' · ' + esc(x.name) : ''}: ${esc(x.error || '')}</li>`).join('')}</ul>` : ''}</div></div>`;
}
function afterRecklessImport() {
  const inp = $('#rc-file'); if (!inp) return;
  const drop = $('#rc-drop'), take = async (file) => {
    Object.assign(RC_IMP, { rows: null, result: null, err: '', file: file.name, on: new Set() });
    try { const r = await readOldSheet(file); rcCheckRows(r.rows); RC_IMP.rows = r.rows; RC_IMP.blank = r.blank; RC_IMP.on = new Set(r.rows.filter((x) => !x.had).map((x) => x.i)); S.ui['rc-imp'] = null; } catch (e) { RC_IMP.err = errMsg(e); }
    render();
  };
  inp.addEventListener('change', () => { if (inp.files[0]) take(inp.files[0]); });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); }); drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
  $('#page').addEventListener('change', (e) => {
    const all = e.target.closest('[data-imp-all]'), one = e.target.closest('[data-imp]');
    if (all) RC_IMP.on = new Set(all.checked ? RC_IMP.rows.filter((x) => !x.had).map((x) => x.i) : []); else if (one) RC_IMP.on[one.checked ? 'add' : 'delete'](Number(one.dataset.imp)); else return;
    S.redraw();
  });
}
ACT['rc-imp-run'] = async (el) => {
  const I = RC_IMP, list = I.rows.filter((x) => I.on.has(x.i)); if (!list.length || el.dataset.busy) return;
  if (!(await confirmBox(`Import <b>${plural(list.length, 'record')}</b> from ${esc(I.file)} as historical notes? You can take the import back afterwards.`, { ok: 'Import' }))) return;
  const batch = uid().replace(/-/g, ''), out = [], bar = $('#rc-prog');
  el.dataset.busy = '1'; el.disabled = true; if (bar) bar.classList.remove('hidden');
  const show = (n) => { const b = $('#rc-prog'); if (b) { b.querySelector('span').style.width = (n / list.length) * 100 + '%'; b.lastElementChild.textContent = `${n} of ${list.length}`; } };
  show(0);
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    try { const r = await api('importCaseNotes', { batch_id: batch, file_name: I.file, rows: part.map((x) => ({ row: x.row, tab: x.tab, name: x.name, taxi: x.taxi, uid: x.uid, mobile: x.mobile, remarks: x.remarks })) }); r.rows.forEach((x, n) => out.push(Object.assign({ name: part[n].name, uid: part[n].uid }, x))); } catch (e) { part.forEach((x) => out.push({ row: x.row, name: x.name, uid: x.uid, result: 'error', error: errMsg(e) })); }
    show(Math.min(list.length, i + 100));
  }
  if (list.length > 100) await loadCare(true);
  Object.assign(I, { result: out, batch, rows: null, on: new Set() });
  const n = out.filter((x) => x.result === 'imported').length;
  toast(`${plural(n, 'record')} imported.`, n ? 'ok' : ''); render();
};
ACT['rc-imp-rep'] = () => exportRows('Old spreadsheet import result', [['Row', (x) => x.row], ['Name', (x) => x.name], ['ID', (x) => x.uid], ['Result', (x) => x.result], ['Driver', (x) => x.driver], ['Reason', (x) => x.error]], RC_IMP.result || [], 'xlsx');
ACT['rc-imp-back'] = async (el) => {
  const l = (S.case_notes || []).filter((n) => n.batch_id === el.dataset.id), kept = l.filter((n) => n.case_id).length;
  if (!(await confirmBox(`Take back <b>${plural(l.length - kept, 'imported remark')}</b>?${kept ? ` ${plural(kept, 'remark')} from which a case was made will stay.` : ''} Reviews of these remarks are taken back too. Your spreadsheet and the drivers are not touched, and you can import again.`, { title: 'Take back this import?', ok: 'Take back', danger: true }))) return;
  await withBusy(el, 'Wait…', async () => { try { const r = await api('undoCaseImport', { batch_id: el.dataset.id }); toast(`${plural(r.removed, 'remark')} taken back.`, 'ok'); if (r.removed > 100) await loadCare(true); if (RC_IMP.batch === el.dataset.id) RC_IMP.result = null; } catch (e) { toast(errMsg(e), 'err'); } });
  render();
};

// ---------------------------------------------------------------- records in the search box at the top: RC-, CC-, DC-, INC- numbers and ride IDs
function recordHits(q) {
  const s = q.trim(), m = /^(rc|cc|dc|inc)[-\s]?0*(\d+)$/i.exec(s), out = [], add = (href, no, sub) => out.push({ href, html: `<div class="avatar" style="width:32px;height:32px;font-size:10px;border-radius:8px;background:var(--ink);color:#fff">${no.split('-')[0]}</div><div class="who"><b class="mono">${no}</b><small>${esc(sub)}</small></div>` });
  if (!m && !/^\d{5,}$/.test(s)) return out;
  const hit = (pre, no, ride) => (m ? m[1].toLowerCase() === pre && Number(m[2]) === no : !!ride && ride.split(/[,\s]+/).includes(s));
  rcAll().forEach((c) => { if (hit('rc', c.case_no, c.ride_id)) add('#/case/' + c.id, rcNo(c), `${drvNow(c).full_name} · ${rcViol(c)}`); });
  cmpAll().forEach((c) => { if (hit(c.kind === 'driver' ? 'dc' : 'cc', c.cmp_no, c.ride_id)) add('#/complaint/' + c.id, cmpNo(c), `${CMP_KIND[c.kind]} · ${cmpDrv(c).name || c.customer_name || ''}`); });
  (S.incidents || []).forEach((i) => { if (hit('inc', i.inc_no, i.ride_id)) add('#/incident/' + i.id, incNo(i), `${lab(INC_TYPE, i.incident_type)} · ${i.driver_name || ''}`); });
  return out.slice(0, 6);
}
