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
