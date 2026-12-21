/* Jugnoo Imphal – Driver Management System
   core.js: constants, helpers, data access, shared UI pieces */
'use strict';

const CFG = window.DMS_CONFIG || {};

// ---------------------------------------------------------------- constants
const CAT = { bike: 'Bike', taxi_comfort: 'Taxi / Comfort', pocket: 'Pocket', e_auto: 'E-Auto', e_rickshaw: 'E-Rickshaw' };
const CAT_ORDER = ['bike', 'taxi_comfort', 'pocket', 'e_auto', 'e_rickshaw'];
const CAT_SLUG = { bike: 'bike', taxi_comfort: 'comfort', pocket: 'pocket', e_auto: 'e-auto', e_rickshaw: 'e-rickshaw' };
const SLUG_CAT = Object.fromEntries(Object.entries(CAT_SLUG).map(([k, v]) => [v, k]));
const CAT_COLOR = { bike: '#2563eb', taxi_comfort: '#7c3aed', pocket: '#f5a300', e_auto: '#0d9488', e_rickshaw: '#db2777' };

const JOIN = {
  new_enquiry: ['New Enquiry', 'blue'], documents_pending: ['Documents Pending', 'amber'],
  verification_pending: ['Verification Pending', 'amber'], approved: ['Approved', 'purple'],
  registered: ['Registered', 'green'], rejected: ['Rejected', 'red'], on_hold: ['On Hold', 'grey']
};
const JOIN_ORDER = Object.keys(JOIN);
const JOIN_OPEN = ['new_enquiry', 'documents_pending', 'verification_pending', 'approved', 'on_hold'];

// effective ban states (see database view bans_v)
const BAN = {
  pending_verification: ['Pending Verification', 'amber'], scheduled: ['Verified', 'blue'],
  active: ['Active Ban', 'solid-red'], expired: ['Ban Expired', 'grey'],
  unbanned: ['Unbanned', 'green'], rejected: ['Rejected / Cancelled', 'outline']
};
const BAN_ORDER = ['pending_verification', 'active', 'scheduled', 'expired', 'unbanned', 'rejected'];
const BAN_REASONS = ['Customer complaint', 'Misbehaviour / rude conduct', 'Overcharging / fare dispute',
  'Ride cancellation abuse', 'Payment / cash issue', 'Fake rides / GPS fraud', 'Unsafe driving / safety incident',
  'Document issue', 'Inactivity', 'Account sharing', 'Other'];
const BAN_DURATIONS = [['1', '1 day'], ['3', '3 days'], ['7', '7 days'], ['15', '15 days'], ['30', '1 month (30 days)'],
  ['90', '3 months (90 days)'], ['180', '6 months (180 days)'], ['365', '1 year (365 days)'], ['perm', 'Permanent'], ['custom', 'Custom number of days']];
const EVIDENCE_TYPES = ['Customer complaint screenshot', 'Driver conversation screenshot', 'Ride cancellation record',
  'Payment-related evidence', 'Other document'];
const DOCS = ['Driving Licence', 'RC (Registration Certificate)', 'Aadhaar Card', 'PAN Card', 'Vehicle Insurance',
  'Pollution Certificate (PUC)', 'Vehicle Permit', 'Bank Passbook / Details', 'Driver Photo', 'Vehicle Photo', 'Police Verification'];
const DL_STATUS = ['Valid licence', 'Learner licence', 'Expired', 'Not available', 'To be checked'];
const ROLE = { admin: 'Admin', manager: 'Manager', staff: 'Staff' };

const ACTION_LABEL = {
  'driver.created': 'Driver added', 'driver.updated': 'Driver edited', 'driver.deleted': 'Driver deleted',
  'driver.verification_verified': 'Driver verified', 'driver.verification_pending': 'Verification set to pending',
  'driver.verification_rejected': 'Verification rejected', 'driver.verification_cleared': 'Verification cleared',
  'driver.whatsapp_added': 'Added to WhatsApp group', 'driver.whatsapp_removed': 'WhatsApp status changed',
  'driver.activated': 'Driver set Active', 'driver.deactivated': 'Driver set Inactive', 'driver.category_changed': 'Category changed',
  'joining.created': 'Office visit recorded', 'joining.updated': 'Joining record edited', 'joining.status_changed': 'Joining status changed',
  'joining.converted': 'Registered from joining', 'joining.deleted': 'Joining record deleted',
  'ban.created': 'Ban recorded', 'ban.verified': 'Ban verified', 'ban.rejected': 'Ban rejected', 'ban.cancelled': 'Ban cancelled',
  'ban.unbanned': 'Ban closed (unbanned)', 'evidence.uploaded': 'Evidence uploaded',
  'unban.requested': 'Unban requested', 'unban.approved': 'Unban approved', 'unban.rejected': 'Unban rejected',
  'staff.created': 'Staff added', 'staff.updated': 'Staff changed', 'staff.login_linked': 'Staff login created',
  'staff.login_reset': 'Staff login reset', 'settings.updated': 'Settings changed', 'import.completed': 'Spreadsheet imported'
};

// ---------------------------------------------------------------- helpers
const esc = (s) => s == null ? '' : String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const IST = 'Asia/Kolkata';

function todayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  const p = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86400000);
}
function fmtDate(v) {
  if (!v) return '';
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split('-').map(Number);
  if (!y) return esc(v);
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`;
}
function fmtDateTime(v) {
  if (!v) return '';
  return new Date(v).toLocaleString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function dateOfTs(v) { // timestamp → YYYY-MM-DD in IST
  if (!v) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v));
}
function mobileKey(p) {
  const x = String(p || '').replace(/\D/g, '');
  if (!x) return '';
  if (x.length === 10) return x;
  if (x.length === 12 && x.startsWith('91')) return x.slice(2);
  if (x.length === 11 && x.startsWith('0')) return x.slice(1);
  return x;
}
function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }
function num(n) { return Number(n || 0).toLocaleString('en-IN'); }
function uid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); }
function safeFileName(n) { return String(n || 'file').normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').slice(-80); }
function fileSize(b) { if (!b && b !== 0) return ''; if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; return (b / 1048576).toFixed(1) + ' MB'; }

// pills
const pill = (t, c = '') => `<span class="pill ${c}">${esc(t)}</span>`;
const catPill = (c) => c ? `<span class="pill outline"><i style="width:8px;height:8px;border-radius:50%;background:${CAT_COLOR[c]}"></i>${esc(CAT[c])}</span>` : pill('No category');
const statusPill = (s) => s === 'active' ? pill('Active', 'green') : s === 'inactive' ? pill('Inactive', 'grey') : pill('Not recorded', 'outline');
const waPill = (s) => s === 'added' ? pill('In WhatsApp', 'green') : s === 'not_added' ? pill('Not added', 'amber') : pill('Not recorded', 'outline');
const verPill = (s) => s === 'verified' ? pill('Verified', 'green') : s === 'pending' ? pill('Pending', 'amber') : s === 'rejected' ? pill('Rejected', 'red') : pill('Not recorded', 'outline');
const banPill = (s) => s && BAN[s] ? pill(BAN[s][0], BAN[s][1]) : '';
const joinPill = (s) => JOIN[s] ? pill(JOIN[s][0], JOIN[s][1]) : '';
const rolePill = (r) => pill(ROLE[r] || r, r === 'admin' ? 'dark' : r === 'manager' ? 'purple' : 'outline');

function driverBanBadge(d) {
  if (d.ban_state === 'active') return pill(d.active_permanent ? 'Banned · permanent' : `Banned till ${fmtDate(d.active_until)}`, 'solid-red');
  if (d.ban_state === 'pending_verification') return pill('Ban pending verification', 'amber');
  if (d.ban_state === 'scheduled') return pill('Ban verified (starts later)', 'blue');
  return '';
}

const ICON = {
  dash: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.4.2 4 1.8 4.6 4.5"/></svg>',
  join: '<svg viewBox="0 0 24 24"><circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.8-3.6 3.4-5.5 6.5-5.5 1.4 0 2.6.3 3.7 1"/><path d="M18 14v6M15 17h6"/></svg>',
  ban: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>',
  unban: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>',
  log: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
};

// ---------------------------------------------------------------- state
const S = {
  me: null, staff: [], settings: null, drivers: [], joining: [], bans: [], unbans: [],
  byId: new Map(), f: {}, ui: {}, page: null, redraw: null, loading: false
};
const isManager = () => S.me && (S.me.role === 'admin' || S.me.role === 'manager');
const isAdmin = () => S.me && S.me.role === 'admin';
const staffName = (id) => (S.staff.find((s) => s.id === id) || {}).full_name || '';
const activeStaff = () => S.staff.filter((s) => s.is_active).sort((a, b) => a.full_name.localeCompare(b.full_name));
const F = (page) => (S.f[page] = S.f[page] || {});

// ---------------------------------------------------------------- supabase
let sb = null;
function initSupabase() {
  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) return false;
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  return true;
}

function errMsg(e) {
  if (!e) return 'Something went wrong.';
  let m = e.message || e.error_description || e.msg || String(e);
  if (/STAFF_NOT_REGISTERED|Database error saving new user/i.test(m)) {
    return 'This email is not registered as Jugnoo Imphal staff. Ask the admin to add your email in Staff & Settings first.';
  }
  if (/drivers_uid_key/.test(m)) return 'Another driver already has this Driver ID. Each driver must have a unique Driver ID.';
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/not authorized|confirmation email|sending.*email/i.test(m)) return 'Supabase could not send a confirmation email. An Admin must turn off "Confirm email" in Supabase → Authentication → Sign In / Providers → Email, then try again.';
  if (/Email not confirmed/i.test(m)) return 'This login has not been confirmed yet. An Admin can confirm it in Supabase → Authentication → Users.';
  if (/User already registered/i.test(m)) return 'A login already exists for this email. Use Sign in instead.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Cannot reach the server. Check the internet connection and try again.';
  if (/row-level security/i.test(m)) return 'You do not have permission to do this.';
  return m.replace(/^ERROR:\s*/, '');
}

async function fetchAll(table, select = '*', orderCol = 'created_at', asc = false) {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    let q = sb.from(table).select(select).range(from, from + size - 1);
    if (orderCol) q = q.order(orderCol, { ascending: asc, nullsFirst: false });
    const { data, error } = await q;
    if (error) throw error;
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}

async function loadCore(parts) {
  const want = parts || ['staff', 'settings', 'drivers', 'joining', 'bans', 'unbans'];
  const jobs = {
    staff: () => fetchAll('staff_members', '*', 'full_name', true).then((r) => (S.staff = r)),
    settings: () => sb.from('app_settings').select('*').maybeSingle().then(({ data, error }) => { if (error) throw error; S.settings = data; }),
    drivers: () => fetchAll('drivers_v', '*', 'serial_no', true).then((r) => (S.drivers = r)),
    joining: () => fetchAll('joining_v', '*', 'serial_no', false).then((r) => (S.joining = r)),
    bans: () => fetchAll('bans_v', '*', 'ban_no', false).then((r) => (S.bans = r)),
    unbans: () => fetchAll('unbans_v', '*', 'created_at', false).then((r) => (S.unbans = r))
  };
  await Promise.all(want.map((k) => jobs[k]()));
  S.byId = new Map(S.drivers.map((d) => [d.id, d]));
  S.loadedAt = new Date();
}
// after a ban / unban action the driver view changes too
const reloadBans = () => loadCore(['bans', 'unbans', 'drivers']);

// ---------------------------------------------------------------- toasts
function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), type === 'err' ? 7000 : 3500);
}

// ---------------------------------------------------------------- modals
const modalStack = [];
function openModal({ title, body, footer, wide, onClose }) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-h"><h2>${esc(title)}</h2><button class="x" type="button" data-close aria-label="Close">×</button></div>
    <div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
  $('#modals').appendChild(bg);
  const m = { el: bg, close: () => { bg.remove(); const i = modalStack.indexOf(m); if (i >= 0) modalStack.splice(i, 1); onClose && onClose(); } };
  modalStack.push(m);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) bg.dataset.downOnBg = '1'; else delete bg.dataset.downOnBg; });
  bg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || (e.target === bg && bg.dataset.downOnBg)) m.close();
  });
  setTimeout(() => { const f = bg.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea'); if (f && window.innerWidth > 700) f.focus(); }, 30);
  return m;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('.viewer')) { $('.viewer').remove(); return; }
    const m = modalStack[modalStack.length - 1];
    if (m) m.close();
  }
});

function confirmBox(message, { title = 'Please confirm', ok = 'Yes, continue', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title, body: `<p style="margin:0">${message}</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
      onClose: () => { if (!done) resolve(false); }
    });
    m.el.querySelector('[data-ok]').onclick = () => { done = true; m.close(); resolve(true); };
  });
}

function formErr(form, msg) {
  let box = form.querySelector('.err');
  if (!msg) { if (box) box.remove(); return; }
  if (!box) { box = document.createElement('div'); box.className = 'err'; form.prepend(box); }
  box.textContent = msg;
  box.scrollIntoView({ block: 'nearest' });
}

// Wire a modal form: runs handler(formData) with a busy button and error display
function bindForm(m, handler) {
  const form = m.el.querySelector('form');
  const btn = m.el.querySelector('[data-submit]');
  const run = async (e) => {
    if (e) e.preventDefault();
    if (btn.disabled) return;
    formErr(form, '');
    if (!form.reportValidity()) return;
    const txt = btn.textContent;
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const fd = Object.fromEntries(new FormData(form).entries());
      const ok = await handler(fd, form);
      if (ok !== false) m.close();
    } catch (err) {
      console.error(err);
      formErr(form, errMsg(err));
    } finally {
      btn.disabled = false; btn.textContent = txt;
    }
  };
  form.addEventListener('submit', run);
  btn.addEventListener('click', run);
}

// ---------------------------------------------------------------- form field builders
const val = (v) => (v == null ? '' : esc(v));
function field(label, inner, { full = false, req = false, hint = '' } = {}) {
  return `<div class="f ${full ? 'full' : ''}"><label>${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
}
function selectHTML(name, options, current, { blank = null, req = false, attrs = '' } = {}) {
  const opts = (blank != null ? `<option value="">${esc(blank)}</option>` : '') +
    options.map(([v, l]) => `<option value="${esc(v)}" ${String(current ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<select name="${name}" ${req ? 'required' : ''} ${attrs}>${opts}</select>`;
}
const catOptions = () => CAT_ORDER.map((c) => [c, CAT[c]]);
const staffOptions = (includeId) => activeStaff().concat(S.staff.filter((s) => s.id === includeId && !s.is_active)).map((s) => [s.id, s.full_name]);

// ---------------------------------------------------------------- tables
// columns: [{ label, get(row) → html, sort(row) → value, cls, nosort }]
function sortRows(rows, cols, st) {
  if (st.sort == null) return rows;
  const c = cols[st.sort];
  if (!c) return rows;
  const fn = c.sort || ((r) => (c.text ? c.text(r) : ''));
  const dir = st.dir === 'desc' ? -1 : 1;
  return rows.slice().sort((a, b) => {
    const x = fn(a), y = fn(b);
    if (x == null || x === '') return 1;
    if (y == null || y === '') return -1;
    return (x > y ? 1 : x < y ? -1 : 0) * dir;
  });
}
function tableHTML(key, cols, rows, { rowAttrs, pageSize = 50, empty = 'Nothing to show.' } = {}) {
  const st = (S.ui[key] = S.ui[key] || { sort: null, dir: 'asc', page: 0 });
  const sorted = sortRows(rows, cols, st);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  if (st.page >= pages) st.page = pages - 1;
  const slice = sorted.slice(st.page * pageSize, st.page * pageSize + pageSize);
  const head = cols.map((c, i) => `<th class="${c.nosort ? 'nosort' : ''}" ${c.nosort ? '' : `data-act="sort" data-t="${key}" data-i="${i}"`}>${esc(c.label)}${st.sort === i ? `<span class="arr">${st.dir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`).join('');
  const body = slice.length ? slice.map((r) => `<tr ${rowAttrs ? rowAttrs(r) : ''}>${cols.map((c) => `<td class="${c.cls || ''}">${c.get(r) ?? ''}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${cols.length}"><div class="empty">${esc(empty)}</div></td></tr>`;
  const from = sorted.length ? st.page * pageSize + 1 : 0;
  const foot = `<div class="t-foot"><span>Showing ${num(from)}–${num(Math.min(sorted.length, (st.page + 1) * pageSize))} of ${num(sorted.length)}</span>
    ${pages > 1 ? `<span class="actions"><button class="btn sm" data-act="page" data-t="${key}" data-d="-1" ${st.page === 0 ? 'disabled' : ''}>‹ Previous</button>
    <span>Page ${st.page + 1} of ${pages}</span><button class="btn sm" data-act="page" data-t="${key}" data-d="1" ${st.page >= pages - 1 ? 'disabled' : ''}>Next ›</button></span>` : ''}</div>`;
  return `<div class="tbl-wrap"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${foot}`;
}

// ---------------------------------------------------------------- export
let xlsxPromise = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxPromise) {
    xlsxPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.integrity = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw'; s.crossOrigin = 'anonymous';
      s.onload = res; s.onerror = () => { xlsxPromise = null; rej(new Error('Could not load the Excel exporter.')); };
      document.head.appendChild(s);
    });
  }
  return xlsxPromise;
}
// cols: [[label, row => value]]
function rowsToObjects(cols, rows) {
  return rows.map((r) => Object.fromEntries(cols.map(([l, fn]) => { const v = fn(r); return [l, v == null ? '' : v]; })));
}
async function exportRows(name, cols, rows, fmt = 'xlsx') {
  const stamp = todayIST();
  const fname = `${name} ${stamp}`.replace(/[^\w\- ]+/g, '').trim();
  const objs = rowsToObjects(cols, rows);
  if (fmt === 'csv') {
    const q = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [cols.map(([l]) => q(l)).join(',')].concat(objs.map((o) => cols.map(([l]) => q(o[l])).join(',')));
    download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fname + '.csv');
  } else {
    await loadXLSX();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(objs, { header: cols.map(([l]) => l) });
    ws['!cols'] = cols.map(([l]) => ({ wch: Math.min(40, Math.max(10, l.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
    XLSX.writeFile(wb, fname + '.xlsx');
  }
  toast(`Exported ${plural(rows.length, 'row')}.`, 'ok');
}
async function exportWorkbook(fname, sheets) { // sheets: [{name, cols, rows}]
  await loadXLSX();
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.json_to_sheet(rowsToObjects(sh.cols, sh.rows), { header: sh.cols.map(([l]) => l) });
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fname + '.xlsx');
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function exportButtons(act) {
  return `<button class="btn sm" data-act="${act}" data-fmt="xlsx">${ICON.dl} Excel</button><button class="btn sm" data-act="${act}" data-fmt="csv">CSV</button>`;
}

// shared export columns
const DRIVER_EXPORT = [
  ['Serial No', (d) => d.serial_no], ['Driver Name', (d) => d.full_name], ['Driver ID / UID', (d) => d.driver_uid],
  ['Mobile Number', (d) => d.mobile], ['Vehicle Category', (d) => CAT[d.category]], ['Registration Date', (d) => d.registration_date],
  ['Status', (d) => d.status ? (d.status === 'active' ? 'Active' : 'Inactive') : ''],
  ['WhatsApp Group', (d) => d.whatsapp_status === 'added' ? 'Added' : d.whatsapp_status === 'not_added' ? 'Not Added' : ''],
  ['WhatsApp Added By', (d) => d.whatsapp_added_by_name], ['WhatsApp Note', (d) => d.whatsapp_note],
  ['Verification Status', (d) => d.verification_status ? d.verification_status[0].toUpperCase() + d.verification_status.slice(1) : ''],
  ['Verified By', (d) => d.verified_by_name], ['Verification Date', (d) => d.verification_date],
  ['Physical Verification', (d) => d.physical_verification], ['Digital Verification', (d) => d.digital_verification],
  ['Ban Status', (d) => d.ban_state ? (BAN[d.ban_state] || ['No current ban'])[0] : ''], ['Total Bans', (d) => d.ban_count],
  ['Vehicle Reg No', (d) => d.vehicle_reg_no], ['Vehicle Ownership', (d) => d.vehicle_ownership],
  ['HQ Suspension Status', (d) => d.hq_suspension_status], ['Call Status', (d) => d.call_status], ['Call Dates', (d) => d.call_dates],
  ['Office Visit', (d) => d.office_visit], ['Timeline Days', (d) => d.timeline_days], ['Remarks', (d) => d.remarks],
  ['Added By', (d) => d.created_by_name], ['Source', (d) => d.source + (d.source_sheet ? ` (${d.source_sheet} row ${d.source_row})` : '')],
  ['Last Updated', (d) => fmtDateTime(d.updated_at)], ['Last Updated By', (d) => d.updated_by_name]
];

// ---------------------------------------------------------------- evidence files
const urlCache = new Map();
async function signedUrls(paths) {
  const need = paths.filter((p) => { const c = urlCache.get(p); return !c || c.exp < Date.now(); });
  if (need.length) {
    const { data, error } = await sb.storage.from('ban-evidence').createSignedUrls(need, 3600);
    if (error) throw error;
    for (const r of data) if (r.signedUrl) urlCache.set(r.path, { url: r.signedUrl, exp: Date.now() + 3300 * 1000 });
  }
  return Object.fromEntries(paths.map((p) => [p, (urlCache.get(p) || {}).url]));
}
const isImg = (e) => /^image\/(png|jpe?g|webp|gif)/.test(e.mime_type || '') || /\.(png|jpe?g|webp|gif)$/i.test(e.file_name);
function extOf(n) { const m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toUpperCase() : 'FILE'; }

function evidenceGrid(list, urls) {
  if (!list.length) return '';
  return `<div class="ev-grid">${list.map((e, i) => `<button type="button" class="ev" data-act="view-ev" data-i="${i}" title="${esc(e.file_name)}">
    <div class="th">${isImg(e) && urls[e.file_path] ? `<img src="${esc(urls[e.file_path])}" alt="${esc(e.evidence_type)}" loading="lazy">` : esc(extOf(e.file_name))}</div>
    <div class="cap"><b>${esc(e.evidence_type)}</b>${esc(fmtDate(dateOfTs(e.uploaded_at)))} · ${esc(e.uploaded_by_name || staffName(e.uploaded_by))}</div></button>`).join('')}</div>`;
}
function openViewer(list, i, urls) {
  const show = (k) => {
    const e = list[k]; const u = urls[e.file_path];
    let inner = `<p style="color:#fff">Preview not available. <a style="color:#ffd166" href="${esc(u)}" target="_blank" rel="noopener">Open the file</a></p>`;
    if (isImg(e)) inner = `<img src="${esc(u)}" alt="${esc(e.file_name)}">`;
    else if (/pdf/.test(e.mime_type || '') || /\.pdf$/i.test(e.file_name)) inner = `<iframe src="${esc(u)}" title="${esc(e.file_name)}"></iframe>`;
    else if (/^video\//.test(e.mime_type || '')) inner = `<video src="${esc(u)}" controls></video>`;
    v.innerHTML = `<div class="viewer-top"><div><b>${esc(e.evidence_type)}</b> · ${esc(e.file_name)}<div class="small" style="color:#b9c0cc">Uploaded ${esc(fmtDateTime(e.uploaded_at))} by ${esc(e.uploaded_by_name || staffName(e.uploaded_by))}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
      ${list.length > 1 ? `<button class="btn sm" data-k="${(k - 1 + list.length) % list.length}">‹</button><span class="small">${k + 1} / ${list.length}</span><button class="btn sm" data-k="${(k + 1) % list.length}">›</button>` : ''}
      <a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">Open in new tab</a><button class="x" data-x aria-label="Close">×</button></div>
      <div class="viewer-body">${inner}</div>`;
  };
  const v = document.createElement('div');
  v.className = 'viewer';
  v.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-k]');
    if (b) show(Number(b.dataset.k));
    else if (ev.target.closest('[data-x]') || ev.target.classList.contains('viewer-body')) v.remove();
  });
  document.body.appendChild(v);
  show(i);
}

// ---------------------------------------------------------------- driver picker (type to search)
function driverMatches(q, limit = 8, pool = S.drivers) {
  const n = norm(q); const k = mobileKey(q);
  if (!n) return [];
  const out = [];
  for (const d of pool) {
    const hit = norm(d.full_name).includes(n) || (d.driver_uid && norm(d.driver_uid).includes(n)) ||
      (k.length >= 4 && d.mobile_digits && d.mobile_digits.includes(k));
    if (hit) { out.push(d); if (out.length >= limit) break; }
  }
  return out;
}
function driverLine(d) {
  return `<b>${esc(d.full_name)}</b> <small>${esc(d.driver_uid || 'no ID')} · ${esc(d.mobile || 'no mobile')} · ${esc(CAT[d.category])}</small>`;
}
// Renders a search box; calls onPick(driver) when chosen
function mountPicker(root, onPick, placeholder = 'Type driver name, Driver ID or mobile number') {
  root.innerHTML = `<div class="picker"><input type="search" placeholder="${esc(placeholder)}" autocomplete="off"><div class="picker-list hidden"></div></div>`;
  const inp = root.querySelector('input'), list = root.querySelector('.picker-list');
  let res = [];
  inp.addEventListener('input', () => {
    res = driverMatches(inp.value, 10);
    list.innerHTML = res.length ? res.map((d, i) => `<button type="button" data-i="${i}">${driverLine(d)} ${driverBanBadge(d)}</button>`).join('')
      : (inp.value.trim() ? '<div class="empty" style="padding:14px">No driver found. Add the driver first from the Drivers page.</div>' : '');
    list.classList.toggle('hidden', !inp.value.trim());
  });
  list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { list.classList.add('hidden'); onPick(res[Number(b.dataset.i)]); } });
}
