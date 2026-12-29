/* main.js: sign-in, layout, navigation, search, start-up */
'use strict';

// ---------------------------------------------------------------- routing
const ID_PAGES = ['driver', 'incident', 'complaint', 'customer', 'case'];
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const name = parts[0] || 'dashboard';
  const r = { name, q, id: null, cat: null };
  if (name === 'drivers' || name === 'joining') r.cat = parts[1] ? (parts[1] === 'none' ? 'none' : SLUG_CAT[parts[1]] || null) : null;
  if (ID_PAGES.includes(name)) r.id = parts[1];
  return r;
}

const NAV = [
  { sec: 'Overview' },
  { r: 'dashboard', label: 'Dashboard', icon: 'dash' },
  { sec: 'Drivers' },
  { r: 'drivers', label: 'Driver database', icon: 'users', count: () => S.drivers.length },
  ...CAT_ORDER.map((c) => ({ r: 'drivers', cat: c, label: CAT[c], sub: true, count: () => S.drivers.filter((d) => hasCat(d, c)).length })),
  { r: 'joining', label: 'New Registration', icon: 'join', count: () => S.joining.filter((j) => JOIN_OPEN.includes(j.joining_status)).length },
  { sec: 'Rides and customers' },
  { r: 'incidents', label: 'Ride Incident Management', icon: 'alert', count: () => (S.incidents ? S.incidents.filter(incOpen).length : 0), alert: true },
  { r: 'feedback', label: 'Customer Feedback Calls', icon: 'phone', count: () => (S.feedback ? S.feedback.filter(fbOpen).length : 0), alert: true },
  { sec: 'Complaints' },
  { r: 'customer-complaints', label: 'Customer Complaints', icon: 'flag', count: () => cmpOpenN('customer'), alert: true, on: (r) => r.name === 'complaint' && (cmpById(r.id) || {}).kind === 'customer' },
  { r: 'driver-complaints', label: 'Driver Complaints', icon: 'flag', count: () => cmpOpenN('driver'), alert: true, on: (r) => r.name === 'complaint' && (cmpById(r.id) || {}).kind === 'driver' },
  { r: 'complaint-reports', label: 'Complaint Reports', icon: 'chart' },
  { sec: 'Reckless & Irregular Drivers' },
  { r: 'reckless', label: 'Overview', icon: 'shield' },
  { r: 'reckless-drivers', label: 'All Recorded Drivers', icon: 'users', on: (r) => r.name === 'reckless-import' },
  { r: 'reckless-cases', label: 'Incident Records', icon: 'alert', count: () => rcOpenN(), alert: true, on: (r) => r.name === 'case' },
  { r: 'reckless-warnings', label: 'Warning History', icon: 'flag' },
  { r: 'reckless-bans', label: 'Ban & Unban History', icon: 'ban' },
  { r: 'reckless-repeat', label: 'Repeat Offenders', icon: 'log' },
  { r: 'reckless-reports', label: 'Reports', icon: 'chart' },
  { sec: 'Bans' },
  { r: 'bans', label: 'Ban management', icon: 'ban', count: () => S.bans.filter((b) => b.effective_status === 'pending_verification' || b.unban_due).length, alert: true },
  { r: 'unbans', label: 'Unban', icon: 'unban', count: () => S.unbans.filter((u) => u.approval_status === 'pending').length, alert: true },
  { sec: 'Records' },
  { r: 'activity', label: 'Staff activity', icon: 'log' },
  { r: 'quality', label: 'Data quality & import', icon: 'check' },
  { r: 'staff', label: 'Staff & settings', icon: 'gear' }
];

function shell(inner) {
  const r = S.route;
  const nav = NAV.map((n) => {
    if (n.sec) return `<div class="sec">${esc(n.sec)}</div>`;
    if (n.show && !n.show()) return '';
    const on = r.name === n.r && (n.cat ? r.cat === n.cat : !(n.r === 'drivers' && r.cat)) || (n.r === 'drivers' && !n.cat && r.name === 'driver') || (n.r === 'incidents' && r.name === 'incident') || !!(n.on && n.on(r));
    const c = n.count ? n.count() : null;
    return `<a href="#/${n.r}${n.cat ? '/' + CAT_SLUG[n.cat] : ''}" class="${on ? 'on' : ''} ${n.sub ? 'sub' : ''}">${n.icon ? ICON[n.icon] : ''}<span>${esc(n.label)}</span>${c != null && (c > 0 || !n.alert) ? `<span class="cnt ${n.alert && c ? 'alert' : ''}">${num(c)}</span>` : ''}</a>`;
  }).join('');
  return `<div class="app">
    <aside class="side" id="side"><div class="brand"><div class="brand-mark">J</div><div><b>${esc(CFG.orgName || 'Jugnoo Imphal')}</b><small>Driver Management</small></div></div>
      <nav class="nav" aria-label="Main">${nav}</nav>
      <div class="side-foot"><b>${esc(S.me.full_name)}</b><span>${esc(ROLE[S.me.role])}</span> · <a href="#" data-act="password" style="color:#c9ced8">Password</a> · <a href="#" data-act="logout" style="color:#c9ced8">Sign out</a><div data-install-slot="side">${installLink('side')}</div></div></aside>
    <div class="main">
      <header class="top"><button class="btn menu-btn" data-act="menu" aria-label="Menu">${ICON.menu}</button>
        ${navAt > 0 || S.page !== 'dashboard' ? `<button type="button" class="btn back-btn" data-act="go-back" title="Go back to the page before" aria-label="Back">${ICON.back}<span>Back</span></button>` : ''}
        <div class="search" role="search">${ICON.search}<input id="gsearch" type="search" placeholder="Search driver, Driver ID, phone, vehicle no., RC / CC / INC number or ride ID" autocomplete="off" aria-label="Search drivers"><div class="search-drop hidden" id="gdrop"></div></div>
        <div class="top-right"><button type="button" class="btn sm undo-btn" data-act="undo-list" title="See recent changes and undo a mistake">${ICON.undo}<span>Undo</span></button>${S.refreshing ? '<span class="upd-pill" id="upd-pill">Updating…</span>' : ''}<span class="small muted who-name">${esc(S.me.full_name)} · ${esc(ROLE[S.me.role])}</span></div></header>
      ${dueStrip()}<main class="content" id="page">${inner}</main>
    </div></div>`;
}

// shown on every page while any ban has reached its last day and is not unbanned
function dueStrip() {
  const due = unbanDue();
  if (!due.length || (S.route.name === 'bans' && F('bans').tab === 'due')) return '';
  const names = due.slice(0, 3).map((b) => esc(b.driver_name)).join(', ') + (due.length > 3 ? ` and ${due.length - 3} more` : '');
  return `<a class="due-strip" href="#/bans?tab=due">${ICON.ban}<span><b>${due.length === 1 ? '1 driver' : due.length + ' drivers'} reached the last day of the ban:</b> ${names}. Unban now →</span></a>`;
}

const PAGES = {
  dashboard: { html: pageDashboard, after: afterDashboard },
  drivers: { html: () => pageDrivers(S.route.cat) },
  driver: { html: () => pageProfile(S.route.id), after: afterProfile },
  joining: { html: () => pageJoining(S.route.cat) },
  bans: { html: pageBans },
  unbans: { html: pageUnbans, after: afterUnbans },
  activity: { html: pageActivity, after: afterActivity },
  quality: { html: pageQuality, after: afterQuality },
  staff: { html: pageStaff },
  incidents: { html: pageIncidents }, incident: { html: () => pageIncident(S.route.id), after: afterIncident }, feedback: { html: pageFeedback },
  complaints: { html: pageComplaints }, 'customer-complaints': { html: pageComplaints }, 'driver-complaints': { html: pageComplaints }, 'complaint-reports': { html: pageComplaintReports },
  complaint: { html: () => pageComplaint(S.route.id), after: afterComplaint }, customer: { html: () => pageCustomer(S.route.id) },
  reckless: { html: pageReckless }, 'reckless-drivers': { html: pageRecklessDrivers }, 'reckless-cases': { html: pageRecklessCases }, 'reckless-warnings': { html: pageRecklessWarnings }, 'reckless-bans': { html: pageRecklessBans },
  'reckless-repeat': { html: pageRecklessRepeat }, 'reckless-reports': { html: pageRecklessReports }, 'reckless-import': { html: pageRecklessImport, after: afterRecklessImport }, case: { html: () => pageCase(S.route.id), after: afterCase },
  'photo-search': { html: () => PHOTO_PAGE.html(), after: () => PHOTO_PAGE.after() },
  'vehicle-search': { html: () => VEHICLE_PAGE.html(), after: () => VEHICLE_PAGE.after() }
};

ACT['reload-page'] = () => location.reload();
let lastHash = null;
function render() {
  if (!S.me) return;
  const r = parseRoute();
  const page = PAGES[r.name] ? r.name : 'dashboard';
  // filters passed in the link (e.g. from dashboard tiles) replace the page's filters once
  if (location.hash !== lastHash && Object.keys(r.q).length) S.f[page] = Object.assign({}, r.q);
  const changedPage = S.page !== page || (location.hash !== lastHash && ID_PAGES.includes(r.name));
  lastHash = location.hash;
  S.route = r; S.page = page; S.redraw = null;
  const scroll = changedPage ? 0 : window.scrollY;
  const active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : null;
  $('#root').innerHTML = shell(PAGES[page].html());
  if (active) { const el = $(`[data-f="${active}"]`); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'search') el.setSelectionRange(el.value.length, el.value.length); } }
  window.scrollTo(0, scroll);
  bindSearch();
  if (PAGES[page].after) PAGES[page].after();
  careAfterRender();
}
// Back button: every page opened in this website gets a number in the browser history, so Back
// goes to the page before and never leaves the website. Opened from a link: Back goes one level up.
let navAt = (history.state && history.state.navAt) || 0;
if (!history.state || history.state.navAt == null) history.replaceState({ navAt }, '');
function countNav() {
  if (history.state && history.state.navAt != null) navAt = history.state.navAt;
  else history.replaceState({ navAt: ++navAt }, '');
}
function parentPage() {
  const r = S.route, c = r.name === 'complaint' ? cmpById(r.id) : null;
  if (r.name === 'driver') return '#/drivers';
  if (r.name === 'incident') return '#/incidents';
  if (r.name === 'complaint') return c ? `#/${c.kind}-complaints` : '#/complaints';
  if (r.name === 'customer') return '#/customer-complaints';
  if (r.name === 'case') return '#/reckless-cases';
  if (r.name === 'reckless-import') return '#/reckless-drivers';
  return '#/dashboard';
}
ACT['go-back'] = () => { if (navAt > 0) history.back(); else { navAt = -1; location.replace(parentPage()); } };
window.addEventListener('hashchange', () => { countNav(); $('#side')?.classList.remove('open'); render(); });

// ---------------------------------------------------------------- events
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('.viewer')) return;
  const act = el.dataset.act;
  if (act === 'view-ev') return; // handled where the grid lives
  if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
  if (act === 'sort') { const st = S.ui[el.dataset.t]; const i = +el.dataset.i; st.dir = st.sort === i && st.dir === 'asc' ? 'desc' : 'asc'; st.sort = i; st.page = 0; return S.redraw ? S.redraw() : render(); }
  if (act === 'page') { S.ui[el.dataset.t].page += +el.dataset.d; (S.redraw || render)(); return; }
  if (act === 'menu') return $('#side').classList.toggle('open');
  if (act === 'logout') return signOut();
  if (act === 'password') return passwordForm();
  if (ACT[act]) { e.preventDefault(); ACT[act](el); }
});
document.addEventListener('click', (e) => { const s = $('#side'); if (s && s.classList.contains('open') && !e.target.closest('#side') && !e.target.closest('.menu-btn')) s.classList.remove('open'); });
let ftimer = null;
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-f]');
  if (!el || !S.page) return;
  F(S.page)[el.dataset.f] = el.value;
  Object.keys(S.ui).forEach((k) => { if (S.ui[k]) S.ui[k].page = 0; });
  clearTimeout(ftimer);
  const go = () => (S.redraw ? S.redraw() : render());
  if (el.type === 'search' || el.type === 'text') ftimer = setTimeout(go, 160); else go();
});
document.addEventListener('change', (e) => {
  const ps = e.target.closest('select[data-ps]');
  if (ps) { const st = S.ui[ps.dataset.ps]; if (st) { st.ps = Number(ps.value); st.page = 0; (S.redraw || render)(); } return; }
  const el = e.target.closest('select[data-f], input[type=date][data-f]');
  if (!el || !S.page) return;
  F(S.page)[el.dataset.f] = el.value;
  render(); // selects change the "clear filters" button and counts
});

// ---------------------------------------------------------------- global search
function bindSearch() {
  const inp = $('#gsearch'), drop = $('#gdrop');
  if (!inp) return;
  let hits = [], hl = 0;
  const draw = () => {
    const q = inp.value.trim();
    if (!q) { drop.classList.add('hidden'); return; }
    const d = driverMatches(q, 8);
    const j = driverMatches(q, 5, S.joining.filter((x) => !x.converted_driver_id).map((x) => Object.assign({}, x, { _j: true, mobile_digits: x.mobile_digits })));
    const rec = recordHits(q);
    hits = rec.concat(d.map((x) => ({ href: '#/driver/' + x.id, html: `<div class="avatar" style="width:32px;height:32px;font-size:12px;border-radius:8px">${esc(initials(x.full_name))}</div><div class="who"><b>${esc(x.full_name)}</b><small>${esc(x.driver_uid || 'no ID')} · ${esc(x.mobile || '')} · ${esc(catNames(x))}</small></div>${driverBanBadge(x) || statusPill(x.status)}` })))
      .concat(j.map((x) => ({ joining: x.id, html: `<div class="avatar" style="width:32px;height:32px;font-size:12px;border-radius:8px;background:var(--blue-bg);color:var(--blue)">${esc(initials(x.full_name))}</div><div class="who"><b>${esc(x.full_name)}</b><small>Registration · ${esc(x.mobile || '')}${x.category ? ' · ' + esc(CAT[x.category]) : ''}</small></div>${joinPill(x.joining_status)}` })));
    hl = 0;
    drop.innerHTML = hits.length ? `${hits.map((h, i) => (i === 0 && rec.length ? '<div class="grp">RECORDS</div>' : i === rec.length && d.length ? '<div class="grp">REGISTERED DRIVERS</div>' : i === rec.length + d.length && j.length ? '<div class="grp">REGISTRATIONS</div>' : '') + `<button type="button" data-i="${i}" class="${i === hl ? 'hl' : ''}">${h.html}</button>`).join('')}`
      : '<div class="empty" style="padding:16px">No driver, registration or record found.</div>';
    drop.classList.remove('hidden');
  };
  const open = (i) => { const h = hits[i]; if (!h) return; drop.classList.add('hidden'); inp.value = ''; if (h.href) location.hash = h.href; else joiningDetail(S.joining.find((x) => x.id === h.joining)); };
  inp.addEventListener('input', draw);
  inp.addEventListener('focus', draw);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(0, Math.min(hits.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1))); $$('button', drop).forEach((b, i) => b.classList.toggle('hl', i === hl)); }
    if (e.key === 'Enter') { e.preventDefault(); open(hl); }
    if (e.key === 'Escape') { drop.classList.add('hidden'); inp.blur(); }
  });
  drop.addEventListener('mousedown', (e) => { const b = e.target.closest('button[data-i]'); if (b) { e.preventDefault(); open(+b.dataset.i); } });
  inp.addEventListener('blur', () => setTimeout(() => drop.classList.add('hidden'), 150));
}
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $('#gsearch')) { e.preventDefault(); $('#gsearch').focus(); }
});

// ---------------------------------------------------------------- sign in
function loginPage(msg = '', tab = 'in') {
  $('#root').innerHTML = `<div class="login-wrap">
    <div class="login-art"><div class="brand" style="padding:0"><div class="brand-mark">J</div><div><b>${esc(CFG.orgName || 'Jugnoo Imphal')}</b><small>Driver Management</small></div></div>
      <div><h1>Every driver, every ban, every decision – on record.</h1><p>One place for the Jugnoo Imphal team to register drivers, verify documents, manage bans with evidence and see who did what.</p>
      <ul><li><i></i>Driver master database by category</li><li><i></i>Office visits and joining register</li><li><i></i>Ban and unban workflow with screenshots</li><li><i></i>Full staff activity history</li></ul></div>
      <p class="small">For Jugnoo Imphal staff only.</p></div>
    <main class="login-box"><div class="login-card">
      <div class="tabs"><button class="${tab === 'in' ? 'on' : ''}" data-tab="in">Sign in</button><button class="${tab === 'up' ? 'on' : ''}" data-tab="up">Create my login</button></div>
      ${msg ? `<div class="${/^✓/.test(msg) ? 'note' : 'err'}">${esc(msg.replace(/^✓\s*/, ''))}</div>` : ''}
      <form id="auth-form" novalidate>
        <div class="f"><label for="em">Email</label><input id="em" name="email" type="email" required autocomplete="username"></div>
        <div class="f"><label for="pw">Password</label><input id="pw" name="password" type="password" required minlength="${tab === 'up' ? 8 : 1}" autocomplete="${tab === 'up' ? 'new-password' : 'current-password'}"></div>
        ${tab === 'up' ? '<div class="f"><label for="pw2">Type the password again</label><input id="pw2" name="password2" type="password" required minlength="8" autocomplete="new-password"></div><p class="small muted">Use the email the Admin added for you in Staff & Settings. Password: at least 8 characters.</p>' : ''}
        <button class="btn primary" style="width:100%;height:44px" type="submit">${tab === 'up' ? 'Create my login' : 'Sign in'}</button>
      </form>
      ${tab === 'in' ? '<p class="small muted" style="margin-top:16px">Forgot your password? Ask an Admin to reset it.</p>' : ''}
      <div data-install-slot="login">${installLink('login')}</div>
    </div></main></div>`;
  $$('[data-tab]').forEach((b) => b.onclick = () => loginPage('', b.dataset.tab));
  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; if (!f.reportValidity()) return;
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Please wait…';
    const email = f.email.value.trim().toLowerCase(), pw = f.password.value;
    try {
      let r;
      if (tab === 'up') {
        if (pw !== f.password2.value) throw new Error('The two passwords are different.');
        // only emails added by an Admin in Staff & Settings can create a login
        r = await api('createLogin', { email, password: pw });
      } else {
        r = await api('login', { email, password: pw });
      }
      Session.save(r.token);
      await start();
    } catch (err) {
      loginPage(errMsg(err), tab);
    }
  });
}
async function signOut() {
  try { await api('logout'); } catch (_) { /* signed out here anyway */ }
  Session.save(null); S.me = null; forgetThumbs(); location.hash = ''; loginPage();
}

function setupPage() {
  $('#root').innerHTML = `<div class="loading"><div class="card" style="max-width:560px;padding:24px"><h1>Almost ready</h1>
    <p>This copy of the app is not connected to its Google backend yet. Open <b>config.js</b> and fill in <b>apiUrl</b> with the web app address of the Apps Script project.</p></div></div>`;
}

// ---------------------------------------------------------------- start
async function start() {
  if (!Session.token) return loginPage();
  // the copy on this device: show the screen at once, then bring it up to date
  if (await restoreCache()) { S.refreshing = true; render(); refreshInBackground(); return; }
  $('#root').innerHTML = '<div class="loading"><div><div class="spin"></div>Loading drivers…</div></div>';
  try { await loadCore(); } catch (e) {
    if (e.code === 'auth') return; // the sign-in page is already shown
    $('#root').innerHTML = `<div class="loading"><div class="err">Could not load data: ${esc(errMsg(e))} <button class="btn sm" data-act="reload-page">Try again</button></div></div>`;
    return;
  }
  render();
}

async function refreshInBackground() {
  S.refreshing = true;
  try { await loadCore(); } catch (e) {
    S.refreshing = false;
    if (e.code === 'auth') return; // the sign-in page is already shown
    $('#upd-pill')?.remove();
    toast('Showing the copy saved on this device. Could not get the latest data: ' + errMsg(e), 'err');
    return;
  }
  S.refreshing = false;
  const show = () => {
    if (!S.me) return;
    if (modalStack.length) { setTimeout(show, 1500); return; } // a form is open: wait until it is closed
    render();
  };
  show();
}

// ---------------------------------------------------------------- automatic updates
// The version of this copy of the app. When a new version is published, change it here,
// in version.json and in every ?v= in index.html, all to the same value.
const APP_VERSION = '2026-12-30.1';
const UPDATE_KEY = 'jdms_update_try';
let updateTimer = null;
let updateNoted = false;
function updateBusy() {
  const a = document.activeElement;
  const typing = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file)$/i.test(a.type))) && a.value;
  return modalStack.length > 0 || apiInFlight > 0 || !!typing;
}
async function checkForUpdate() {
  let latest = '';
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    latest = String((await r.json()).version || '');
  } catch (_) { return; } // offline or no version file: try again later
  if (!latest || latest === APP_VERSION) { try { sessionStorage.removeItem(UPDATE_KEY); } catch (_) { /* ignore */ } return; }
  let tried = null;
  try { tried = sessionStorage.getItem(UPDATE_KEY); } catch (_) { /* ignore */ }
  if (tried === latest) { // a reload did not bring the new version; never loop
    if (!updateNoted) {
      const t = document.createElement('div');
      t.className = 'toast';
      t.textContent = 'A new version of this app is ready. Close this tab and open the link again to get it.';
      $('#toasts').appendChild(t);
      setTimeout(() => t.remove(), 15000);
    }
    updateNoted = true;
    return;
  }
  reloadWhenIdle(latest);
}
function reloadWhenIdle(latest) {
  clearTimeout(updateTimer);
  if (updateBusy()) { updateTimer = setTimeout(() => reloadWhenIdle(latest), 5000); return; } // wait for forms, uploads and saves
  try { sessionStorage.setItem(UPDATE_KEY, latest); } catch (_) { /* ignore */ }
  location.reload();
}

// ---------------------------------------------------------------- install as an app
// Android / computer: Chrome offers an install prompt, shown from our "Install app" link.
// iPhone / iPad: Safari has no prompt, so the link shows the Add to Home Screen steps.
let installEvt = null;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installLink(where) {
  if (isStandalone() || !(installEvt || isIOS())) return '';
  return where === 'side'
    ? `<a href="#" data-act="install-app" class="install-link">${ICON.dl}<span>Install app on this device</span></a>`
    : `<button type="button" class="btn" data-act="install-app" style="width:100%;margin-top:14px">${ICON.dl} Install app on this phone</button>`;
}
function refreshInstallLinks() { $$('[data-install-slot]').forEach((el) => { el.innerHTML = installLink(el.dataset.installSlot); }); }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; refreshInstallLinks(); });
window.addEventListener('appinstalled', () => { installEvt = null; refreshInstallLinks(); toast('App installed. Open it from the home screen icon.', 'ok'); });
ACT['install-app'] = async () => {
  if (installEvt) {
    const e = installEvt; installEvt = null;
    try { await e.prompt(); await e.userChoice; } catch (_) { /* closed */ }
    refreshInstallLinks();
    return;
  }
  openModal({
    title: 'Install on iPhone / iPad',
    body: `<ol style="margin:0 0 12px;padding-left:20px;line-height:1.9"><li>Open this page in <b>Safari</b>.</li>
      <li>Tap the <b>Share</b> button (the square with an arrow).</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>
      <p class="small muted" style="margin:0">A <b>J</b> icon appears on the home screen and opens the app full-screen. Sign in once inside the app.</p>`,
    footer: '<button class="btn primary" data-close>OK</button>'
  });
};
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* the app works without it */ }); });
}

(function boot() {
  if (window.top !== window.self) return; // never shown inside another website
  if (!CFG.apiUrl) return setupPage();
  Session.load();
  onSignedOut = (msg) => { S.me = null; forgetThumbs(); while (modalStack.length) modalStack[modalStack.length - 1].close(); loginPage(msg); };
  start();
  checkForUpdate();
  setInterval(() => { if (document.visibilityState === 'visible') checkForUpdate(); }, 10 * 60 * 1000);
  // keep numbers fresh when staff come back to the tab
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') checkForUpdate();
    if (document.visibilityState === 'visible' && S.me && S.loadedAt && Date.now() - S.loadedAt > 120000 && !modalStack.length) {
      try { await loadCore(); render(); } catch (e) { if (e.code !== 'auth') toast(errMsg(e), 'err'); }
    }
  });
})();
