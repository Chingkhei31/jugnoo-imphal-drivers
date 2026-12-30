/* Jugnoo Imphal – Driver Management System
   core.js: constants, helpers, data access, shared UI pieces */
'use strict';

// the font is added after the page has started, so it never holds up the first screen
document.querySelectorAll('link[media="print"][data-late]').forEach((l) => { l.media = 'all'; });

const CFG = window.DMS_CONFIG || {};

// ---------------------------------------------------------------- constants
const CAT = { bike: 'Bike', taxi_comfort: 'Taxi / Comfort', pocket: 'Pocket', e_auto: 'E-Auto', e_rickshaw: 'E-Rickshaw',
  bike_parcel: 'Bike Parcel', e_rickshaw_parcel: 'E-Rickshaw Parcel' };
const CAT_ORDER = ['bike', 'taxi_comfort', 'pocket', 'e_auto', 'e_rickshaw', 'bike_parcel', 'e_rickshaw_parcel'];
const CAT_SLUG = { bike: 'bike', taxi_comfort: 'comfort', pocket: 'pocket', e_auto: 'e-auto', e_rickshaw: 'e-rickshaw',
  bike_parcel: 'bike-parcel', e_rickshaw_parcel: 'e-rickshaw-parcel' };
const SLUG_CAT = Object.fromEntries(Object.entries(CAT_SLUG).map(([k, v]) => [v, k]));
const CAT_COLOR = { bike: '#2563eb', taxi_comfort: '#7c3aed', pocket: '#f5a300', e_auto: '#0d9488', e_rickshaw: '#db2777',
  bike_parcel: '#ea580c', e_rickshaw_parcel: '#65a30d' };
// a driver has one main category and may also work in more service categories (one record, one Driver ID)
const driverCats = (d) => [d.category].concat(d.extra_categories || []).filter((c, i, a) => c && a.indexOf(c) === i);
const hasCat = (d, c) => !!d && (d.category === c || (d.extra_categories || []).includes(c));
const catNames = (d) => driverCats(d).map((c) => CAT[c]).join(', ');
// a ban or unban belongs to a category when its driver works in it (or, for a removed driver, by the category saved with the ban)
const banInCat = (b, c) => { const d = S.byId.get(b.driver_id); return d ? hasCat(d, c) : b.driver_category === c; };

const JOIN = {
  new_enquiry: ['New Visitor', 'blue'], documents_pending: ['Documents Pending', 'amber'],
  verification_pending: ['Registration in Progress', 'purple'], approved: ['Approved', 'purple'],
  registered: ['Joined', 'green'], rejected: ['Not Joined', 'red'], on_hold: ['On Hold', 'grey']
};
// New Registration: the stage shown to staff. Transferred = Joined and moved to the Driver Database (no longer in the list).
const REG = { new: ['New Visitor', 'blue'], progress: ['Registration in Progress', 'purple'], documents: ['Documents Pending', 'amber'], joined: ['Joined', 'green'], not_joined: ['Not Joined', 'red'],
  transferred: ['Moved to Driver Database', 'dark'] };
const REG_OF = { new_enquiry: 'new', documents_pending: 'documents', registered: 'joined', rejected: 'not_joined' };
const regStage = (j) => (j.converted_driver_id ? 'transferred' : REG_OF[j.joining_status] || 'progress');
const regPill = (j) => pill(REG[regStage(j)][0], REG[regStage(j)][1]);
const JOIN_OPEN = ['new_enquiry', 'documents_pending', 'verification_pending', 'approved', 'on_hold'];
// New Registration (the former Office Visit Register)
const PRIORITY = { high: ['High', 'red'], medium: ['Medium', 'amber'], low: ['Low', 'blue'] };
const YES_NO = [['yes', 'Yes'], ['no', 'No']];
const VISIT_RESPONSES = ['Interested, will join', 'Will come with documents', 'Thinking about it', 'Asked to call later', 'Did not pick up', 'Number not reachable', 'Not interested', 'Joined another company'];
const visitJoined = (j) => j.joining_status === 'registered';
const visitCount = (j) => Number(j.visit_count) || 1;
const visitFollowUp = (j) => !visitJoined(j) && j.joining_status !== 'rejected' && (j.called !== 'yes' || j.priority === 'high');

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
  'Pollution Certificate (PUC)', 'Vehicle Permit', 'Bank Passbook / Details', 'Driver Profile Photo', 'Vehicle Photo', 'Police Verification'];
// photo slots on every driver: the main one of each is shown in the driver list
const PHOTO_SLOT = { driver: 'Driver Profile Photo', vehicle: 'Vehicle Photo' };
const ROLE = { admin: 'Admin', manager: 'Manager', staff: 'Staff' };

const ACTION_LABEL = {
  'driver.created': 'Driver added', 'driver.updated': 'Driver edited', 'driver.deleted': 'Driver deleted',
  'driver.verification_verified': 'Driver verified', 'driver.verification_pending': 'Verification set to pending',
  'driver.verification_rejected': 'Verification rejected', 'driver.verification_cleared': 'Verification cleared',
  'driver.whatsapp_added': 'Added to WhatsApp group', 'driver.whatsapp_removed': 'WhatsApp status changed',
  'driver.activated': 'Driver set Active', 'driver.deactivated': 'Driver set Inactive', 'driver.category_changed': 'Main category changed',
  'driver.category_added': 'Service category added', 'driver.category_removed': 'Service category removed',
  'joining.created': 'Office visit recorded', 'joining.visit': 'Visited again', 'joining.updated': 'Registration edited', 'joining.status_changed': 'Registration status changed',
  'undo.done': 'Change undone', 'undo.redone': 'Change done again', 'joining.converted': 'Moved to Driver Database', 'joining.deleted': 'Joining record deleted',
  'ban.created': 'Ban recorded', 'ban.verified': 'Ban verified', 'ban.rejected': 'Ban rejected', 'ban.cancelled': 'Ban cancelled',
  'ban.unbanned': 'Ban closed (unbanned)', 'evidence.uploaded': 'Evidence uploaded',
  'unban.requested': 'Unban requested', 'unban.approved': 'Unban approved', 'unban.rejected': 'Unban rejected',
  'ban.reminder_sent': 'Unban reminder e-mailed',
  'staff.created': 'Staff added', 'staff.updated': 'Staff changed', 'staff.login_linked': 'Staff login created',
  'staff.login_reset': 'Staff login reset', 'settings.updated': 'Settings changed', 'import.completed': 'Spreadsheet imported',
  'file.uploaded': 'Document uploaded', 'file.removed': 'Document removed',
  'photo.driver': 'Driver photo', 'photo.vehicle': 'Vehicle photo', 'photo.optimised': 'Photo copies created',
  'vehicle_model.added': 'Vehicle model added', 'vehicle_model.updated': 'Vehicle model changed',
  'face.search': 'Driver photo search', 'face.confirmed': 'Identity confirmed (photo search)', 'face.index_updated': 'Driver photo search prepared',
  'vehicle.search': 'Vehicle photo search', 'vehicle.confirmed': 'Vehicle confirmed (vehicle search)', 'vehicle.index_updated': 'Vehicle photo search prepared',
  'incident.created': 'Incident added', 'incident.updated': 'Incident edited', 'incident.status_changed': 'Incident status changed', 'incident.closed': 'Incident closed', 'incident.reopened': 'Incident reopened',
  'incident.call': 'Call recorded', 'incident.push': 'Push notification recorded', 'incident.call_push': 'Call and push notification recorded', 'incident.action': 'Incident action recorded',
  'feedback.created': 'Feedback call added', 'feedback.updated': 'Feedback call edited', 'driver.duplicate_warning': 'Duplicate driver warning',
  'complaint.created': 'Complaint registered', 'complaint.updated': 'Complaint edited', 'complaint.status_changed': 'Complaint status changed', 'complaint.reopened': 'Complaint reopened', 'complaint.followup': 'Complaint follow-up added',
  'complaint.evidence': 'Complaint evidence added', 'complaint.evidence_removed': 'Complaint evidence removed', 'complaint.removed': 'Complaint removed', 'complaint.restored': 'Complaint brought back', 'complaint.linked': 'Complaint linked to a driver case', 'complaint.unlinked': 'Complaint link removed',
  'case.created': 'Driver case created', 'case.updated': 'Driver case edited', 'case.status_changed': 'Driver case status changed', 'case.verified': 'Violation verified', 'case.dismissed': 'Driver case dismissed', 'case.remark': 'Driver case remark added',
  'case.linked_customer': 'Customer complaint linked to a case', 'case.linked_driver': 'Driver complaint linked to a case', 'case.linked_ride': 'Ride record linked to a case', 'case.linked_ban': 'Ban linked to a case', 'case.unlinked': 'Link removed from a case',
  'case.evidence': 'Case evidence added', 'case.evidence_removed': 'Case evidence removed', 'case.removed': 'Driver case removed', 'case.restored': 'Driver case brought back', 'warning.issued': 'Warning recorded', 'warning.removed': 'Warning withdrawn',
  'casenote.imported': 'Old driver remarks imported', 'casenote.reviewed': 'Old driver remark reviewed', 'casenote.import_undone': 'Import of old remarks taken back'
};

// ---------------------------------------------------------------- helpers
const esc = (s) => s == null ? '' : String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const IST = 'Asia/Kolkata';

// made once: making a date formatter is slow, and the lists use them thousands of times
const YMD_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' });
const DT_FMT = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const ymdMemo = new Map();
function todayIST() { return YMD_FMT.format(new Date()); }
function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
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
  const d = new Date(v);
  return isNaN(d) ? '' : DT_FMT.format(d);
}
function dateOfTs(v) { // timestamp → YYYY-MM-DD in IST
  if (!v) return '';
  let s = ymdMemo.get(v);
  if (s === undefined) {
    const d = new Date(v);
    s = isNaN(d) ? '' : YMD_FMT.format(d);
    if (ymdMemo.size > 20000) ymdMemo.clear();
    ymdMemo.set(v, s);
  }
  return s;
}
function mobileKey(p) {
  const x = String(p || '').replace(/\D/g, '');
  if (!x) return '';
  if (x.length === 10) return x;
  if (x.length === 12 && x.startsWith('91')) return x.slice(2);
  if (x.length === 11 && x.startsWith('0')) return x.slice(1);
  return x;
}
const normMemo = new Map();
function norm(s) {
  const key = String(s || '');
  let v = normMemo.get(key);
  if (v === undefined) {
    v = key.toLowerCase().replace(/\s+/g, ' ').trim();
    if (normMemo.size > 30000) normMemo.clear();
    normMemo.set(key, v);
  }
  return v;
}
function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }
function num(n) { return Number(n || 0).toLocaleString('en-IN'); }
function uid() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); }
function fileSize(b) { if (!b && b !== 0) return ''; if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(0) + ' KB'; return (b / 1048576).toFixed(1) + ' MB'; }

// pills
const pill = (t, c = '') => `<span class="pill ${c}">${esc(t)}</span>`;
const catPill = (c) => c ? `<span class="pill outline"><i style="width:8px;height:8px;border-radius:50%;background:${CAT_COLOR[c]}"></i>${esc(CAT[c])}</span>` : pill('No category');
// main category first, then the additional ones (marked +)
const catPills = (d) => !d.category && !(d.extra_categories || []).length ? pill('No category')
  : driverCats(d).map((c, i) => i === 0 && c === d.category ? catPill(c) : `<span class="pill outline" title="Additional service category"><i style="width:8px;height:8px;border-radius:50%;background:${CAT_COLOR[c]}"></i>+ ${esc(CAT[c])}</span>`).join(' ');
const statusPill = (s) => s === 'active' ? pill('Active', 'green') : s === 'inactive' ? pill('Inactive', 'grey') : pill('Not recorded', 'outline');
const waPill = (s) => s === 'added' ? pill('In WhatsApp', 'green') : s === 'not_added' ? pill('Not added', 'amber') : pill('Not recorded', 'outline');
const verPill = (s) => s === 'verified' ? pill('Verified', 'green') : s === 'pending' ? pill('Pending', 'amber') : s === 'rejected' ? pill('Rejected', 'red') : pill('Not recorded', 'outline');
// the same marks where no heading says what they are about
const statusTag = (s) => (s === 'active' || s === 'inactive' ? statusPill(s) : pill('Status not recorded', 'outline'));
const waTag = (s) => (s === 'added' ? waPill(s) : s === 'not_added' ? pill('Not in WhatsApp', 'amber') : pill('WhatsApp not recorded', 'outline'));
const verTag = (s) => (s === 'verified' ? verPill(s) : s === 'pending' ? pill('Verification pending', 'amber') : s === 'rejected' ? pill('Verification rejected', 'red') : pill('Verification not recorded', 'outline'));
// short ones for lists
const listTags = (d) => `${d.status === 'active' || d.status === 'inactive' ? statusPill(d.status) : pill('No status', 'outline')}<span class="st-cat">${catPills(d)}</span>${d.whatsapp_status ? waTag(d.whatsapp_status) : pill('WhatsApp unknown', 'outline')}${d.verification_status ? verTag(d.verification_status) : pill('Not verified yet', 'outline')}`;
const banPill = (s) => s && BAN[s] ? pill(BAN[s][0], BAN[s][1]) : '';
const joinPill = (s) => JOIN[s] ? pill(JOIN[s][0], JOIN[s][1]) : '';
const rolePill = (r) => pill(ROLE[r] || r, r === 'admin' ? 'dark' : r === 'manager' ? 'purple' : 'outline');

// bans that have reached their last day (a 3-day ban from 22 Dec: 24 Dec) and are not unbanned yet
const unbanDue = () => S.bans.filter((b) => b.unban_due);
const unbanDueDrivers = () => new Set(unbanDue().map((b) => b.driver_id));
// anyone may unban from the last day of a ban; before that only a Manager / Admin (or a request, if allowed)
const unbanDirect = (b) => isManager() || !!b.unban_due;
const unbanAllowed = (b) => b.status === 'verified' && (unbanDirect(b) || !!S.settings?.staff_can_request_unban);
function lastDayText(b) {
  if (!b.last_day) return 'no end date';
  const t = todayIST();
  if (b.last_day === t) return 'last day today';
  if (b.last_day < t) return `last day was ${fmtDate(b.last_day)}`;
  return `last day ${fmtDate(b.last_day)}`;
}
function driverBanBadge(d) {
  if (S.bans && S.bans.some((b) => b.driver_id === d.id && b.unban_due)) return pill('Unban due', 'amber');
  if (d.ban_state === 'active') return pill(d.active_permanent ? 'Banned · permanent' : `Banned till ${fmtDate(d.active_until)}`, 'solid-red');
  if (d.ban_state === 'pending_verification') return pill('Ban pending verification', 'amber');
  if (d.ban_state === 'scheduled') return pill('Ban verified (starts later)', 'blue');
  return '';
}

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M4 4.5V10h5.5"/><path d="M4.6 14.5a8 8 0 1 0 1-7.3L4 10"/><path d="M12 8.5V12l2.5 1.5"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 19.5l1.3-3.6A8 8 0 1 1 8.6 19z"/><path d="M9 9.5c.3 1.7 1.8 3.6 3.6 4.4l1.3-1 1.8.9"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  filter: '<svg viewBox="0 0 24 24"><path d="M4 5h16l-6 8v5l-4 2v-7z"/></svg>',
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
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/></svg>',
  car: '<svg viewBox="0 0 24 24"><path d="M3.5 16.5v-3.8l2-5.2c.3-.7.9-1 1.6-1h9.8c.7 0 1.3.3 1.6 1l2 5.2v3.8"/><path d="M3.5 12.7h17M3.5 16.5h17"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/></svg>'
};

// ---------------------------------------------------------------- state
const S = {
  me: null, staff: [], settings: null, drivers: [], joining: [], bans: [], unbans: [],
  keys: {}, byId: new Map(), f: {}, ui: {}, page: null, redraw: null, loading: false, seen: {}
};
const isManager = () => S.me && (S.me.role === 'admin' || S.me.role === 'manager');
const isAdmin = () => S.me && S.me.role === 'admin';
const staffName = (id) => (S.staff.find((s) => s.id === id) || {}).full_name || '';
const activeStaff = () => S.staff.filter((s) => s.is_active).sort((a, b) => a.full_name.localeCompare(b.full_name));
const F = (page) => (S.f[page] = S.f[page] || {});

// ---------------------------------------------------------------- backend (see api.js)
function errMsg(e) {
  if (!e) return 'Something went wrong.';
  const m = e.message || String(e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Cannot reach the server. Check the internet connection and try again.';
  return m;
}

// byId for profiles; dupMobile = how many drivers share each 10-digit mobile number
function indexDrivers() {
  S.byId = new Map(S.drivers.map((x) => [x.id, x]));
  const m = new Map();
  S.drivers.forEach((x) => { const k = x.mobile_digits; if (k && k.length === 10) m.set(k, (m.get(k) || 0) + 1); });
  S.dupMobile = m;
}
const dupCount = (d) => (d.mobile_digits && S.dupMobile ? (S.dupMobile.get(d.mobile_digits) || 1) - 1 : 0);
// WhatsApp chat link for an Indian 10-digit mobile number
const waHref = (digits) => (digits && digits.length === 10 ? 'https://wa.me/91' + digits : '');
const waButton = (digits, cls = 'btn sm wa') => waHref(digits) ? `<a class="${cls}" href="${waHref(digits)}" target="_blank" rel="noopener" data-act="wa-open" title="Open a WhatsApp chat" aria-label="WhatsApp chat">${ICON.chat}<span>WhatsApp</span></a>` : '';
// call button for an Indian 10-digit mobile number
const telLink = (digits, cls = 'btn') => digits && digits.length === 10 ? `<a class="${cls}" href="tel:+91${digits}" data-act="tel" title="Call" aria-label="Call">${ICON.phone}<span>Call</span></a>` : '';
// filters that fold away on phones and tablets; the search box always shows
function foldFilters(f, inner, search = '') {
  const n = Object.entries(f).filter(([k, v]) => v && k !== 'q' && !k.startsWith('_')).length;
  return `<div class="filters fold ${S.ui.fOpen ? 'open' : ''}">${search}<button type="button" class="btn fold-btn" data-act="toggle-filters" aria-expanded="${S.ui.fOpen ? 'true' : 'false'}">${ICON.filter} Filters${n ? ` <span class="n">${n}</span>` : ''}</button>${inner}</div>`;
}
// ---------------------------------------------------------------- copy on this device
const CACHE_V = 1;
const CACHE_KEYS = ['staff', 'settings', 'drivers', 'joining', 'bans', 'unbans', 'vehicle_models'];
let cacheTimer = null;
function saveCache() {
  clearTimeout(cacheTimer); cacheTimer = null;
  if (!S.me || !Session.token || S.fromCache) return; // only a copy that came from the server
  const v = { v: CACHE_V, tk: Session.tag(), at: (S.loadedAt || new Date()).getTime(), me: S.me, keys: S.keys };
  CACHE_KEYS.forEach((k) => { v[k] = S[k]; });
  DataCache.put(v);
}
const saveCacheSoon = () => { clearTimeout(cacheTimer); cacheTimer = setTimeout(saveCache, 1500); };
async function restoreCache() {
  const c = await DataCache.get();
  if (!c || c.v !== CACHE_V || !c.me || c.tk !== Session.tag()) return false;
  CACHE_KEYS.forEach((k) => { if (c[k] !== undefined) { S[k] = c[k]; S.seen[k] = { t: 0, by: new Map() }; } });
  S.me = c.me;
  S.keys = c.keys || {};
  indexDrivers();
  S.loadedAt = new Date(c.at);
  S.fromCache = true;
  return true;
}

// A full list arrived (t = server time when it was read). A record saved while the list was on its way is newer: keep it.
function putList(k, rows, t) {
  const seen = S.seen[k], late = new Map();
  if (seen && t) seen.by.forEach((at, id) => { if (at > t) late.set(id, at); });
  if (late.size && Array.isArray(S[k]) && Array.isArray(rows)) {
    const mine = S[k].filter((x) => late.has(x.id)), at = new Map(rows.map((x, i) => [x.id, i]));
    const fresh = mine.filter((x) => { if (at.has(x.id)) { rows[at.get(x.id)] = x; return false; } return true; });
    const kept = new Set(mine.map((x) => x.id));
    rows = fresh.concat(rows.filter((x) => !late.has(x.id) || kept.has(x.id))); // late but not on screen = deleted meanwhile
  }
  S[k] = rows;
  S.seen[k] = { t, by: late };
}
async function loadCore(parts, opts = {}) {
  const seq = S.syncSeq || 0;
  const want = parts || ['staff', 'settings', 'drivers', 'joining', 'bans', 'unbans', 'vehicle_models'];
  // bans change the driver list (ban badges), so they always come together
  if (want.includes('bans') && !want.includes('drivers')) want.push('drivers');
  // lite: without the original spreadsheet rows (the profile loads those); compact: a third of the size
  const d = await api('bootstrap', { parts: want, lite: true, compact: true, fresh: !!opts.fresh, have: S.keys }); // have: lists that did not change are not sent again
  if (d.me) S.me = d.me;
  for (const k of want) {
    if (d[k] === undefined) continue;
    putList(k, unpackRows(d[k]), d.t || 0);
    S.keys[k] = (d.keys || {})[k];
  }
  // a save answered while this list was on its way: its records are newer, so read once more
  if ((S.syncSeq || 0) !== seq && !opts.again) return loadCore(parts, Object.assign({}, opts, { again: true }));
  indexDrivers();
  S.loadedAt = new Date();
  S.syncOK = String(d.version || '') >= '2026-12-22.5'; // this backend sends changed records back after every save
  if (!parts) { S.fromCache = false; saveCache(); } else saveCacheSoon();
}
// Records sent back with a save: put them in place of the old ones (no need to download everything again)
const tsOf = (v) => { const t = Date.parse(v); return isNaN(t) ? 0 : t; };
function applySync(s) {
  S.syncSeq = (S.syncSeq || 0) + 1;
  if (S.dashLog) S.dashLog.at = 0; // a save adds a line to the activity
  saveCacheSoon();
  if (s.reload) { Promise.all([loadCore(), S.incidents ? loadCare(true) : null]).then(() => { if (S.page && !modalStack.length) render(); }).catch((e) => toast(errMsg(e), 'err')); return; }
  const removed = s.removed || {}, t = s.t || 0;
  // answers can arrive out of order (uploads run side by side): never put an older record over a newer one
  const newer = (key, id) => {
    const seen = S.seen[key] || (S.seen[key] = { t: 0, by: new Map() });
    if (t && (t < seen.t || t < (seen.by.get(id) || 0))) return false;
    seen.by.set(id, t);
    return true;
  };
  const merge = (key, list, cmp) => {
    const gone = (removed[key] || []).filter((id) => newer(key, id));
    const keep = (list || []).filter((x) => newer(key, x.id));
    if (!keep.length && !gone.length) return;
    const m = new Map(S[key].map((x) => [x.id, x]));
    keep.forEach((x) => m.set(x.id, x));
    gone.forEach((id) => m.delete(id));
    S[key] = Array.from(m.values()).sort(cmp);
  };
  merge('drivers', s.drivers, (a, b) => a.serial_no - b.serial_no);
  merge('bans', s.bans, (a, b) => b.ban_no - a.ban_no);
  merge('unbans', s.unbans, (a, b) => tsOf(b.created_at) - tsOf(a.created_at));
  merge('joining', s.joining, (a, b) => b.serial_no - a.serial_no);
  if (S.incidents) merge('incidents', s.incidents, (a, b) => b.inc_no - a.inc_no);
  if (S.feedback) merge('feedback', s.feedback, (a, b) => b.fb_no - a.fb_no);
  ['cases', 'case_links', 'case_remarks', 'case_warnings', 'case_notes'].forEach((k) => { if (S[k]) merge(k, s[k], (a, b) => (b.case_no || b.warn_no || b.note_no || 0) - (a.case_no || a.warn_no || a.note_no || 0) || tsOf(b.created_at) - tsOf(a.created_at)); });
  if (S.complaints) merge('complaints', s.complaints, (a, b) => tsOf(b.created_at) - tsOf(a.created_at) || b.cmp_no - a.cmp_no);
  if (s.staff && newer('staff', '*')) S.staff = s.staff;
  if (s.settings && newer('settings', '*')) S.settings = s.settings;
  if (s.vehicle_models && newer('vehicle_models', '*')) S.vehicle_models = s.vehicle_models;
  if (s.drivers || (removed.drivers || []).length) indexDrivers();
}
onSync = applySync;
onRepeat = async () => { try { await Promise.all([loadCore(), S.incidents ? loadCare(true) : null]); } catch (_) { /* the save itself is done */ } };
// after a save: the changed records already came back with the answer; older backends need a reload
async function afterSave(parts) { if (!S.syncOK) await loadCore(parts); }
const reloadBans = () => afterSave(['bans', 'unbans', 'drivers']);

// Save an edited record. rec = the record as the form showed it, so the server can see what was really changed and
// never puts an older value over someone else's newer one. If both changed the same field, ask which one to keep.
// Resolves to the answer, or null when the person went back to the form.
const conflictText = (k, v) => {
  if (v == null || v === '') return 'empty';
  const s = String(v);
  return staffName(s) || (k === 'category' || k === 'vehicle_category' ? CAT[s] : '') || (/^\d{4}-\d{2}-\d{2}$/.test(s) ? fmtDate(s) : '') || (/^[a-z]+(_[a-z]+)*$/.test(s) ? s.replace(/_/g, ' ') : s);
};
async function saveEdit(action, args, rec, key = 'row') {
  const base = {}, row = Object.assign({}, args[key]);
  Object.keys(row).forEach((k) => { base[k] = rec[k] === undefined ? null : rec[k]; });
  let asked = false;
  for (;;) {
    try {
      const res = await api(action, Object.assign({}, args, { [key]: row, base }));
      if (res.unchanged && asked) await onRepeat(); // kept the other person's values: show them
      return res;
    } catch (e) {
      if (e.code !== 'conflict' || !e.info) throw e;
      const list = e.info.fields.map((f) => `<tr><td><b>${esc(f.k.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()))}</b></td><td>${esc(conflictText(f.k, f.now))}</td><td>${esc(conflictText(f.k, f.mine))}</td></tr>`).join('');
      const c = await chooseBox('Someone else changed this too', `<b>${esc(e.info.by)}</b> changed this record while your form was open. Nothing has been saved yet. Which value should be kept?
        <div class="tbl-wrap" style="margin-top:12px"><table class="t"><thead><tr><th class="nosort">Field</th><th class="nosort">Saved by ${esc(e.info.by)}</th><th class="nosort">Yours</th></tr></thead><tbody>${list}</tbody></table></div>`,
        [['theirs', `Keep ${e.info.by}'s`], ['mine', 'Save mine', 'primary']]);
      asked = true;
      if (!c) { loadCore().catch(() => { /* the form stays open */ }); return null; }
      e.info.fields.forEach((f) => { if (c === 'mine') base[f.k] = f.now; else { delete row[f.k]; delete base[f.k]; } });
      if (!Object.keys(row).length) { await onRepeat(); return { unchanged: true, kept: true }; }
    }
  }
}

// A button that saves: disabled (with all buttons beside it) until the answer comes, so it cannot be sent twice
async function withBusy(btn, label, fn) {
  if (!btn || btn.dataset.busy) return;
  const bar = btn.closest('.modal-f, .actions') || btn.parentElement;
  const all = bar ? Array.from(bar.querySelectorAll('button')) : [btn];
  const was = all.map((b) => b.disabled), txt = btn.textContent;
  btn.dataset.busy = '1'; all.forEach((b) => { b.disabled = true; }); btn.textContent = label;
  try { return await fn(); } finally {
    delete btn.dataset.busy;
    all.forEach((b, i) => { b.disabled = was[i]; });
    btn.textContent = txt;
  }
}

// ---------------------------------------------------------------- toasts
// After a save the message has an Undo button. The server says what can be undone; the next "saved" message takes it.
const undoWait = { list: [], files: [], own: {}, timer: null };
const UNDO_FILES = ['uploadFile', 'uploadChunk', 'uploadFinish'], UNDO_OWN = ['undo', 'moveJoined'];
onUndo = (action, list) => {
  if (UNDO_OWN.includes(action)) { (undoWait.own[action] = undoWait.own[action] || []).push(...list); return; }
  if (UNDO_FILES.includes(action)) { undoWait.files.push(...list); return; } // uploads finish in the background: their own message takes them
  undoWait.list.push(...list);
  clearTimeout(undoWait.timer);
  undoWait.timer = setTimeout(() => { if (undoWait.list.length) toast('Saved.', 'ok'); }, 1200);
};
const takeUndo = (action) => (undoWait.own[action] || []).splice(0);
function toast(msg, type = '', opts = {}) {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  const undo = opts.undo || (type === 'ok' ? (opts.files ? undoWait.files : undoWait.list).splice(0) : []);
  if (undo.length) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = opts.redo ? 'Redo' : 'Undo';
    b.onclick = () => { t.remove(); undoNow(undo.map((e) => e.id), !!opts.redo); };
    t.appendChild(b);
  }
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), undo.length ? 10000 : type === 'err' ? 7000 : 3500);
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
  const m = { el: bg, dirty: false, close: () => { bg.querySelectorAll('.file-row img[src^="blob:"]').forEach((x) => URL.revokeObjectURL(x.src)); bg.remove(); const i = modalStack.indexOf(m); if (i >= 0) modalStack.splice(i, 1); onClose && onClose(); } };
  modalStack.push(m);
  // typed something and tapped outside, × or Esc by accident: ask before it is lost (Cancel closes at once)
  const typed = (e) => { if (e.target.closest('form') && !e.target.closest('.picker')) m.dirty = true; };
  bg.addEventListener('input', typed); bg.addEventListener('change', typed);
  m.leave = async () => {
    if (m.dirty && !(await confirmBox('What you entered in this form has not been saved.', { title: 'Close without saving?', ok: 'Close without saving', danger: true, cancel: 'Keep editing' }))) return;
    m.close();
  };
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) bg.dataset.downOnBg = '1'; else delete bg.dataset.downOnBg; });
  bg.addEventListener('click', (e) => {
    const x = e.target.closest('[data-close]');
    if (x && !x.classList.contains('x')) m.close(); else if (x || (e.target === bg && bg.dataset.downOnBg)) m.leave();
  });
  setTimeout(() => { const f = bg.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea'); if (f && window.innerWidth > 700 && !bg.contains(document.activeElement)) f.focus(); }, 30);
  return m;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('.viewer')) { $('.viewer').remove(); return; }
    const m = modalStack[modalStack.length - 1];
    if (m) m.leave();
  }
});
// closing or reloading the page with a half-filled form: the browser asks first
window.addEventListener('beforeunload', (e) => { if (modalStack.some((m) => m.dirty)) { e.preventDefault(); e.returnValue = ''; } });

function confirmBox(message, { title = 'Please confirm', ok = 'Yes, continue', danger = false, cancel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = openModal({
      title, body: `<p style="margin:0">${message}</p>`,
      footer: `<button class="btn" data-close>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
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
let fieldNo = 0;
function field(label, inner, { full = false, req = false, hint = '' } = {}) {
  let id = (/<(?:input|select|textarea)\b[^>]*?\sid="([^"]+)"/.exec(inner) || [])[1];
  if (!id) { id = 'fld' + (++fieldNo); inner = inner.replace(/<(input|select|textarea)\b/, `<$1 id="${id}"`); }
  return `<div class="f ${full ? 'full' : ''}"><label for="${id}">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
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
  // each row's sort value is worked out once, not on every comparison
  const keyed = rows.map((r, i) => ({ r, k: fn(r), i }));
  keyed.sort((a, b) => {
    const x = a.k, y = b.k;
    const ex = x == null || x === '', ey = y == null || y === '';
    if (ex || ey) return ex && ey ? a.i - b.i : ex ? 1 : -1;
    return (x > y ? 1 : x < y ? -1 : 0) * dir || a.i - b.i;
  });
  return keyed.map((x) => x.r);
}
function tableHTML(key, cols, rows, { rowAttrs, pageSize = 50, empty = 'Nothing to show.', cards = false, sizes = null } = {}) {
  const st = (S.ui[key] = S.ui[key] || { sort: null, dir: 'asc', page: 0 });
  if (sizes && sizes.includes(st.ps)) pageSize = st.ps;
  const sorted = sortRows(rows, cols, st);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  if (st.page >= pages) st.page = pages - 1;
  const slice = sorted.slice(st.page * pageSize, st.page * pageSize + pageSize);
  const head = cols.map((c, i) => `<th class="${c.nosort ? 'nosort' : ''}${c.hcls ? ' ' + c.hcls : ''}" ${c.nosort ? '' : `data-act="sort" data-t="${key}" data-i="${i}"`}>${esc(c.label)}${st.sort === i ? `<span class="arr">${st.dir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`).join('');
  const body = slice.length ? slice.map((r) => `<tr ${rowAttrs ? rowAttrs(r) : ''}>${cols.map((c) => { const h = String(c.get(r) ?? ''), no = cards && c.label && h.length < 90 && /^(—)?$/.test(h.replace(/<[^>]*>/g, '').trim()) && !/<(svg|img|input)/.test(h); return `<td class="${c.cls || ''}${no ? ' none' : ''}"${cards ? ` data-label="${esc(c.label)}"` : ''}>${/\bp2\b/.test(c.cls) ? `<div>${h}</div>` : h}</td>`; }).join('')}</tr>`).join('')
    : `<tr><td colspan="${cols.length}"><div class="empty">${esc(empty)}</div></td></tr>`;
  const from = sorted.length ? st.page * pageSize + 1 : 0;
  const sizeSel = sizes ? `<label class="ps">Show <select data-ps="${key}" aria-label="Rows per page">${sizes.map((n) => `<option value="${n}" ${n === pageSize ? 'selected' : ''}>${n}</option>`).join('')}</select> per page</label>` : '';
  const foot = `<div class="t-foot"><span>Showing ${num(from)}–${num(Math.min(sorted.length, (st.page + 1) * pageSize))} of ${num(sorted.length)}${sizeSel}</span>
    ${pages > 1 ? `<span class="actions"><button class="btn sm" data-act="page" data-t="${key}" data-d="-1" ${st.page === 0 ? 'disabled' : ''}>‹ Previous</button>
    <span>Page ${st.page + 1} of ${pages}</span><button class="btn sm" data-act="page" data-t="${key}" data-d="1" ${st.page >= pages - 1 ? 'disabled' : ''}>Next ›</button></span>` : ''}</div>`;
  // phones and tablets show cards without headings, so the order is chosen here
  const sorter = cards && sorted.length > 1 ? `<div class="t-sort${cards === 'compact' ? ' compact' : ''}"><label>Sort by <select data-sort="${key}"><option value="">Usual order</option>${cols.map((c, i) => (c.nosort || !c.label ? '' : `<option value="${i}" ${st.sort === i ? 'selected' : ''}>${esc(c.label)}</option>`)).join('')}</select></label>${st.sort != null ? `<button type="button" class="btn sm" data-act="sort" data-t="${key}" data-i="${st.sort}">${st.dir === 'asc' ? '↑ Low to high' : '↓ High to low'}</button>` : ''}</div>` : '';
  return `${sorter}<div class="tbl-wrap"><table class="t${cards ? ' t-cards' : ''}${cards === 'compact' ? ' compact' : ''}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${foot}`;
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
    // text that starts like a formula is kept as text (phone numbers such as +91… stay as they are)
    const q = (v) => { let s = String(v ?? ''); if (/^[=@\t]|^[+\-](?![\d\s.]*$)/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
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
    ws['!cols'] = sh.cols.map(([l]) => ({ wch: Math.min(40, Math.max(10, l.length + 2)) }));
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
  ['Mobile Number', (d) => d.mobile], ['Vehicle Category', (d) => CAT[d.category]],
  ['Additional Service Categories', (d) => (d.extra_categories || []).map((c) => CAT[c]).join(', ')], ['Registration Date', (d) => d.registration_date],
  ['Status', (d) => d.status ? (d.status === 'active' ? 'Active' : 'Inactive') : ''],
  ['WhatsApp Group', (d) => d.whatsapp_status === 'added' ? 'Added' : d.whatsapp_status === 'not_added' ? 'Not Added' : ''],
  ['WhatsApp Added By', (d) => d.whatsapp_added_by_name], ['WhatsApp Note', (d) => d.whatsapp_note],
  ['Verification Status', (d) => d.verification_status ? d.verification_status[0].toUpperCase() + d.verification_status.slice(1) : ''],
  ['Verified By', (d) => d.verified_by_name], ['Verification Date', (d) => d.verification_date],
  ['Physical Verification', (d) => d.physical_verification], ['Digital Verification', (d) => d.digital_verification],
  ['Ban Status', (d) => unbanDueDrivers().has(d.id) ? 'Ban ended, not unbanned yet' : d.ban_state ? (BAN[d.ban_state] || ['No current ban'])[0] : ''], ['Total Bans', (d) => d.ban_count],
  ['Vehicle Reg No', (d) => d.vehicle_reg_no], ['Vehicle Make', (d) => d.vehicle_make], ['Vehicle Model', (d) => d.vehicle_model],
  ['Vehicle Colour', (d) => d.vehicle_colour], ['Vehicle Model Year', (d) => d.vehicle_year], ['Vehicle Ownership', (d) => d.vehicle_ownership],
  ['Driver Photo', (d) => d.photo_file_id ? 'Yes' : 'No'], ['Vehicle Photo', (d) => d.vehicle_photo_file_id ? 'Yes' : 'No'],
  ['HQ Suspension Status', (d) => d.hq_suspension_status], ['Call Status', (d) => d.call_status], ['Call Dates', (d) => d.call_dates],
  ['Office Visit', (d) => d.office_visit], ['Timeline Days', (d) => d.timeline_days], ['Remarks', (d) => d.remarks],
  ['Added By', (d) => d.created_by_name], ['Source', (d) => d.source + (d.source_sheet ? ` (${d.source_sheet} row ${d.source_row})` : '')],
  ['Last Updated', (d) => fmtDateTime(d.updated_at)], ['Last Updated By', (d) => d.updated_by_name]
];

// ---------------------------------------------------------------- files (stored in Google Drive, read through the backend)
const isImg = (e) => /^image\/(png|jpe?g|webp|gif)/.test(e.mime_type || '') || /\.(png|jpe?g|webp|gif)$/i.test(e.file_name);
function extOf(n) { const m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toUpperCase() : 'FILE'; }
const fileKey = (e) => e.file_path || e.id;

// a preview that cannot be shown: the file type (documents) or the empty photo frame instead
document.addEventListener('error', (e) => {
  const t = e.target;
  if (!t || t.tagName !== 'IMG' || t.dataset.alt === undefined || !t.parentNode) return;
  if (t.dataset.alt) t.parentNode.textContent = t.dataset.alt; else { t.parentNode.classList.add('none'); t.remove(); }
}, true);
function evidenceGrid(list, urls) {
  if (!list.length) return '';
  return `<div class="ev-grid">${list.map((e, i) => `<button type="button" class="ev" data-act="view-ev" data-i="${i}" title="${esc(e.file_name)}">
    <div class="th">${urls[fileKey(e)] ? `<img src="${esc(urls[fileKey(e)])}" alt="" loading="lazy" data-alt="${esc(extOf(e.file_name))}">` : esc(extOf(e.file_name))}</div>
    <div class="cap"><b>${esc(e.evidence_type || e.doc_type)}</b>${esc(fmtDate(dateOfTs(e.uploaded_at)))} · ${esc(e.uploaded_by_name || staffName(e.uploaded_by))}${e.size_bytes ? ' · ' + esc(fileSize(e.size_bytes)) : ''}</div></button>`).join('')}</div>`;
}
// Full-screen preview with download. onRemove(file) is offered to Admins for documents.
// extras: [{ label, show(file) → bool, run(file, close) }] – more buttons in the top bar
function openViewer(list, i, urls, onRemove, { extras = [] } = {}) {
  let cur = i, wantOrig = false;
  const show = async (k, keepMode) => {
    if (!keepMode) wantOrig = false;
    cur = k;
    const e = list[k];
    // driver and vehicle photos open as the optimised copy; the original is one tap away
    const hasOpt = !!(e.has_optimised || e.optimised_drive_file_id);
    const version = hasOpt && !wantOrig ? 'optimised' : 'original';
    const dims = e.width && e.height ? ' · ' + e.width + '×' + e.height : '';
    const sizes = hasOpt ? `${version === 'optimised' ? 'Showing the optimised copy' : 'Showing the original'} · original ${esc(fileSize(e.size_bytes))}${e.width && e.height ? ' (' + e.width + '×' + e.height + ')' : ''} · optimised ${esc(fileSize(e.optimised_size))}${e.thumbnail_size ? ' · thumbnail ' + esc(fileSize(e.thumbnail_size)) : ''} · `
      : e.original_size ? (e.original_size > e.size_bytes
        ? `Image compressed: ${esc(photoSize(e.original_size))} → ${esc(photoSize(e.size_bytes))} (${Math.round((1 - e.size_bytes / e.original_size) * 100)}% smaller)${dims} · `
        : `Under 1 MB, uploaded without compression: ${esc(photoSize(e.size_bytes))}${dims} · `)
        : (e.size_bytes ? esc(fileSize(e.size_bytes)) + ' · ' : '');
    const more = extras.map((x, n) => (!x.show || x.show(e)) ? `<button class="btn sm" data-extra="${n}">${esc(x.label)}</button>` : '').join('');
    const head = `<div class="viewer-top"><div><b>${esc(e.evidence_type || e.doc_type)}</b>${e.is_main ? ' <span class="pill green">Main photo</span>' : ''} · ${esc(e.file_name)}<div class="small" style="color:#b9c0cc">${sizes}Uploaded ${esc(fmtDateTime(e.uploaded_at))} by ${esc(e.uploaded_by_name || staffName(e.uploaded_by))}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
      ${list.length > 1 ? `<button class="btn sm" data-k="${(k - 1 + list.length) % list.length}">‹</button><span class="small">${k + 1} / ${list.length}</span><button class="btn sm" data-k="${(k + 1) % list.length}">›</button>` : ''}
      ${more}${hasOpt ? `<button class="btn sm" data-orig>${wantOrig ? 'View optimised copy' : 'View original (full quality)'}</button>` : ''}<button class="btn sm" data-dl>${ICON.dl} ${hasOpt ? 'Download original' : 'Download'}</button>${onRemove && e.kind !== 'ban_evidence' && isAdmin() ? '<button class="btn sm danger" data-rm>Remove</button>' : ''}<button class="x" data-x aria-label="Close">×</button></div>`;
    v.innerHTML = head + `<div class="viewer-body"><div style="color:#fff;text-align:center"><div class="spin"></div><div id="vprog" class="small">Opening the file from Google Drive…</div></div></div>`;
    const big = e.size_bytes > 40 * 1024 * 1024 && !/^image\//.test(e.mime_type || '');
    if (big) {
      v.querySelector('.viewer-body').innerHTML = `<p style="color:#fff;text-align:center">This file is ${esc(fileSize(e.size_bytes))}. Use <b>Download</b> to save it to this device and open it there.</p>`;
      return;
    }
    let url;
    try {
      url = await fileBlobUrl(e, (p) => { const el = v.querySelector('#vprog'); if (el) el.textContent = `Opening… ${Math.round(p * 100)}%`; }, version);
    } catch (err) {
      if (cur === k) v.querySelector('.viewer-body').innerHTML = `<p style="color:#fff">Could not open the file: ${esc(errMsg(err))}</p>`;
      return;
    }
    if (cur !== k || !v.isConnected || (hasOpt && version !== (wantOrig ? 'original' : 'optimised'))) return;
    const m = e.mime_type || '';
    let inner = `<p style="color:#fff;text-align:center">This type of file cannot be shown here.<br>Use <b>Download</b> to open it on this device.</p>`;
    if (isImg(e) || version === 'optimised') inner = `<img src="${esc(url)}" alt="${esc(e.file_name)}">`;
    else if (m === 'application/pdf') inner = `<iframe src="${esc(url)}" title="${esc(e.file_name)}"></iframe><p class="small" style="color:#b9c0cc;margin:6px 0 0">If the PDF does not show on this phone, use Download.</p>`;
    else if (/^video\/(mp4|webm|quicktime)/.test(m)) inner = `<video src="${esc(url)}" controls playsinline></video>`;
    else if (/^audio\//.test(m)) inner = `<audio src="${esc(url)}" controls></audio>`;
    v.querySelector('.viewer-body').innerHTML = inner;
  };
  const v = document.createElement('div');
  v.className = 'viewer';
  v.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-k]');
    if (b) return show(Number(b.dataset.k));
    if (ev.target.closest('[data-orig]')) { wantOrig = !wantOrig; return show(cur, true); }
    if (ev.target.closest('[data-dl]')) {
      const btn = ev.target.closest('[data-dl]'); btn.disabled = true;
      try { await downloadFile(list[cur]); } catch (err) { toast('Download failed: ' + errMsg(err), 'err'); } finally { btn.disabled = false; }
      return;
    }
    const xb = ev.target.closest('[data-extra]');
    if (xb) { const x = extras[Number(xb.dataset.extra)]; return x.run(list[cur], () => v.remove()); }
    if (ev.target.closest('[data-rm]')) { v.remove(); return onRemove(list[cur]); }
    if (ev.target.closest('[data-x]') || ev.target.classList.contains('viewer-body')) v.remove();
  });
  document.body.appendChild(v);
  show(i);
}

// ---------------------------------------------------------------- driver and vehicle photo previews
// Small previews are kept in the Google backend; this tab keeps a copy only until it is closed.
const THUMB_STORE = 'jdms_thumbs_v1';
const photoThumbs = new Map(); // file id -> data URL ('' = this photo has no preview)
try { Object.entries(JSON.parse(sessionStorage.getItem(THUMB_STORE) || '{}')).forEach(([k, v]) => photoThumbs.set(k, v)); } catch (_) { /* fresh start */ }
function keepThumbs() {
  try {
    const list = [...photoThumbs.entries()].filter(([, v]) => v && v.length < 40000).slice(-300);
    sessionStorage.setItem(THUMB_STORE, JSON.stringify(Object.fromEntries(list)));
  } catch (_) { try { sessionStorage.removeItem(THUMB_STORE); } catch (__) { /* storage off */ } }
}
function forgetThumbs() { photoThumbs.clear(); try { sessionStorage.removeItem(THUMB_STORE); } catch (_) { /* storage off */ } }
const thumbQueue = new Set();
let thumbTimer = null, thumbBusy = false;
function wantThumbs(ids) {
  ids.forEach((id) => { if (id && !photoThumbs.has(id)) thumbQueue.add(id); });
  if (thumbQueue.size && !thumbTimer && !thumbBusy) thumbTimer = setTimeout(loadThumbs, 20);
}
async function loadThumbs() {
  thumbTimer = null;
  const ids = [...thumbQueue].slice(0, 100);
  if (!ids.length) return;
  ids.forEach((id) => thumbQueue.delete(id));
  thumbBusy = true;
  try {
    const got = await api('photoThumbs', { file_ids: ids });
    ids.forEach((id) => photoThumbs.set(id, got[id] || ''));
    keepThumbs();
  } catch (e) { console.warn('photo previews', e); } finally { thumbBusy = false; }
  paintThumbs(ids);
  if (thumbQueue.size) thumbTimer = setTimeout(loadThumbs, 0);
}
function thumbInner(fid, slot) {
  const u = photoThumbs.get(fid);
  if (u) return `<img src="${esc(u)}" alt="" data-alt="">`;
  return `<span class="ico">${slot === 'driver' ? ICON.person : ICON.car}</span>`;
}
function paintThumbs(ids) {
  ids.forEach((id) => $$(`[data-thumb="${id}"]`).forEach((el) => {
    el.innerHTML = thumbInner(id, el.dataset.slot);
    el.classList.toggle('loading', !photoThumbs.has(id));
  }));
}
// The photo box shown in the driver list and on the profile
function photoBox(d, slot, size = '') {
  const fid = slot === 'driver' ? d.photo_file_id : d.vehicle_photo_file_id;
  const what = slot === 'driver' ? 'driver photo' : 'vehicle photo';
  if (!fid) return `<button type="button" class="pth empty ${size}" data-act="photo-add" data-id="${d.id}" data-slot="${slot}" title="Add ${what}" aria-label="Add ${what} for ${esc(d.full_name)}">${slot === 'driver' ? ICON.person : ICON.car}<b>+</b></button>`;
  return `<button type="button" class="pth ${size}" data-act="photo-open" data-id="${d.id}" data-slot="${slot}" data-file="${esc(fid)}" title="Open ${what}" aria-label="Open ${what} of ${esc(d.full_name)}"><span class="pimg ${photoThumbs.has(fid) ? '' : 'loading'}" data-thumb="${esc(fid)}" data-slot="${slot}">${thumbInner(fid, slot)}</span></button>`;
}
// after drawing: fetch the previews that are on screen
function thumbsOnScreen(root = document) { wantThumbs($$('[data-thumb]', root).map((el) => el.dataset.thumb)); }

// ---------------------------------------------------------------- driver picker (type to search)
function driverMatches(q, limit = 8, pool = S.drivers) {
  const n = norm(q), k = mobileKey(q), plate = n.replace(/[\s-]/g, '');
  if (!n) return [];
  const out = [];
  for (const d of pool) {
    const hit = norm(d.full_name).includes(n) || (d.driver_uid && norm(d.driver_uid).includes(n)) ||
      (k.length >= 4 && d.mobile_digits && d.mobile_digits.includes(k)) || (plate.length >= 3 && d.vehicle_reg_no && norm(d.vehicle_reg_no).replace(/[\s-]/g, '').includes(plate)) ||
      (n.length >= 3 && (d.vehicle_make || d.vehicle_model) && norm(`${d.vehicle_make || ''} ${d.vehicle_model || ''}`).includes(n));
    if (hit) { out.push(d); if (out.length >= limit) break; }
  }
  return out;
}
function driverLine(d) {
  return `<b>${esc(d.full_name)}</b> <small>${esc(d.driver_uid || 'no ID')} · ${esc(d.mobile || 'no mobile')} · ${esc(catNames(d))}</small>`;
}
// Renders a search box; calls onPick(driver) when chosen
function mountPicker(root, onPick, placeholder = 'Type driver name, Driver ID, mobile or vehicle number') {
  root.innerHTML = `<div class="picker"><input type="search" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off"><div class="picker-list hidden"></div></div>`;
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
