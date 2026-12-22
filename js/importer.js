/* Jugnoo Imphal – spreadsheet importer
   Reads the old "Rider Data" workbook (5 category tabs + Register tabs),
   cleans it WITHOUT guessing, and builds the payload for import_spreadsheet().
   Works in the browser (window.XLSX) and in Node (for testing). */
(function (root) {
  'use strict';

  const CAT_SHEETS = [
    { re: /^bike[\s\-_]*parcel/i, cat: 'bike_parcel' },
    { re: /^e[\s\-_]*rick?shaw[\s\-_]*parcel/i, cat: 'e_rickshaw_parcel' },
    { re: /^pocket/i, cat: 'pocket' },
    { re: /^(comfort|taxi)/i, cat: 'taxi_comfort' },
    { re: /^e[\s\-_]*rick?shaw/i, cat: 'e_rickshaw' },
    { re: /^bike/i, cat: 'bike' },
    { re: /^e[\s\-_]*auto/i, cat: 'e_auto' }
  ];
  const WA_ADDED = ['already in', 'newly add', 'newly added', 'added', 'add'];
  const WA_NOT = ['not add', 'not added', 'kick', 'kicked', 'invite on wa', 'removed'];

  const clean = (v) => (v == null ? '' : String(v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim());
  const lc = (v) => clean(v).toLowerCase();
  const colLetter = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const pad = (n) => String(n).padStart(2, '0');

  // ---------- reading cells ----------
  function cellValue(XLSX, ws, r, c) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    if (!cell || cell.v == null || cell.v === '') return null;
    if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
      const d = XLSX.SSF.parse_date_code(cell.v);
      return { date: `${d.y}-${pad(d.m)}-${pad(d.d)}` };
    }
    if (cell.t === 'd' && cell.v instanceof Date) {
      const d = cell.v; return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
    }
    if (cell.t === 'n') return Number.isInteger(cell.v) ? String(cell.v) : String(cell.v);
    const s = String(cell.v);
    return s.trim() === '' ? null : s;
  }
  const asText = (v) => (v == null ? '' : typeof v === 'object' ? v.date : clean(v));
  const rawText = (v) => (v == null ? null : typeof v === 'object' ? v.date : String(v));

  function readSheet(XLSX, ws) {
    if (!ws || !ws['!ref']) return [];
    const range = XLSX.utils.decode_range(ws['!ref']);
    const rows = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cells = [];
      let any = false;
      for (let c = 0; c <= range.e.c; c++) {
        const v = cellValue(XLSX, ws, r, c);
        cells.push(v);
        if (v != null && asText(v) !== '') any = true;
      }
      if (any) rows.push({ n: r + 1, cells });
    }
    return rows;
  }
  // Fill colour of a cell (needs cellStyles when reading). Returns e.g. "00FF00", or null for none/white.
  function cellFill(XLSX, ws, r, c) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    const s = cell && cell.s;
    if (!s || s.patternType !== 'solid' || !s.fgColor || !s.fgColor.rgb) return null;
    const rgb = String(s.fgColor.rgb).slice(-6).toUpperCase();
    return rgb === 'FFFFFF' ? null : rgb;
  }
  function colourName(rgb) {
    if (!rgb) return null;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16));
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let name;
    if (mx - mn < 24) name = mx > 200 ? 'Light grey' : 'Grey';
    else if (g > r + 24 && g > b + 24) name = 'Green';
    else if (r > 200 && g > 200 && b < 0.85 * g) name = 'Yellow';
    else if (r > g + 24 && r > b + 24) name = (g > 0.5 * r && b < 0.45 * r) ? 'Orange' : (b > 0.6 * r ? 'Pink' : 'Red');
    else if (b > r + 24 && b > g + 24) name = r > g + 24 ? 'Purple' : 'Blue';
    else if (r > g + 24 && b > g + 24) name = 'Purple';
    else if (g > r + 24 && b > r + 24) name = 'Blue';
    else name = 'Coloured';
    return name + ' (#' + rgb + ')';
  }

  // ---------- value helpers ----------
  function digitsOf(v) { return asText(v).replace(/\D/g, ''); }
  function mobileKey(v) {
    const x = digitsOf(v);
    if (!x) return '';
    if (x.length === 10) return x;
    if (x.length === 12 && x.startsWith('91')) return x.slice(2);
    if (x.length === 11 && x.startsWith('0')) return x.slice(1);
    return x;
  }
  function tidyMobile(v) {
    const t = asText(v);
    if (!t) return { mobile: null, ok: true };
    const k = mobileKey(v);
    if (k.length === 10 && /^[6-9]/.test(k) && /^[+\d\s\-()]+$/.test(t)) return { mobile: '+91' + k, ok: true };
    return { mobile: t, ok: false };
  }
  function tidyUid(v) {
    const t = asText(v);
    if (!t) return { uid: null, ok: true };
    if (/^\d+$/.test(t)) return { uid: t, ok: t.length >= 7 && t.length <= 8 };
    return { uid: t, ok: false };
  }
  // dd\mm\yy, dd/mm/yyyy, dd-mm-yy → YYYY-MM-DD ; anything without a year stays text
  function parseDate(v) {
    if (v && typeof v === 'object') return v.date;
    const t = clean(v);
    const m = /^(\d{1,2})\s*[\\/\-.]+\s*(\d{1,2})\s*[\\/\-.]+\s*(\d{2}|\d{4})\s*$/.exec(t);
    if (!m) return null;
    const d = +m[1], mo = +m[2]; let y = +m[3];
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCDate() !== d) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  const titleStatus = (v) => { const s = lc(v); return s === 'active' ? 'active' : s === 'inactive' ? 'inactive' : null; };
  function tidySuspension(v) {
    const s = lc(v).replace(/[._]/g, ' ').trim();
    if (!s) return null;
    if (s === 'suspended') return 'Suspended';
    if (s === 'not suspended') return 'Not suspended';
    return clean(v);
  }
  function waStatus(v) {
    const s = lc(v);
    if (!s) return null;
    if (WA_ADDED.includes(s)) return 'added';
    if (WA_NOT.includes(s)) return 'not_added';
    return undefined; // unknown wording
  }
  function verifyWord(v) {
    const s = lc(v);
    if (!s) return null;
    if (s === 'verified') return 'verified';
    if (/reject/.test(s)) return 'rejected';
    return 'pending'; // e.g. Pending Insurance, RC Pending, Not Verified, On Process
  }

  // ---------- category tabs ----------
  function headerRole(h, hasPhysicalCol) {
    const s = lc(h);
    if (!s) return null;
    const map = {
      'driver_id': 'uid', 'driver id': 'uid', 'name': 'name', 'phone_no': 'phone', 'phone': 'phone',
      'autos_status': 'status', 'suspension_status': 'susp', 'vehicle_type': 'vtype', 'call': 'call', 'call date': 'call_date',
      'office': 'office', 'physical verify status': 'phys', 'digitally verify status': 'dig',
      'verified by': 'vby', 'physical verified': 'vby', 'wa verified by': 'wa_by', 'whatsapp group': 'wa', 'whatsapp': 'wa',
      'timeline days': 'timeline', 'remark': 'remark', 'remarks': 'remark', 'owend/not owned': 'owner', 'owned/not owned': 'owner',
      'vehicle no': 'vehno', 'tnc': 'tnc'
    };
    if (s === 'verify status') return hasPhysicalCol ? 'dig' : 'phys';
    return map[s] || 'other:' + clean(h);
  }

  function parseCategorySheet(XLSX, ws, sheetName, cat, staffNames, layouts) {
    const rows = readSheet(XLSX, ws);
    if (!rows.length) return { records: [], rowsOut: [] };
    const header = rows[0].cells.map(asText);
    const hasPhys = header.some((h) => lc(h) === 'physical verify status');
    const roles = header.map((h) => headerRole(h, hasPhys));
    layouts[cat] = { header, roles };
    const records = [], rowsOut = [];
    const staffSet = new Set(staffNames.map((n) => n.toLowerCase()));
    for (const row of rows.slice(1)) {
      const raw = {};
      row.cells.forEach((v, i) => { if (v != null && asText(v) !== '') raw[header[i] || 'Column ' + colLetter(i)] = rawText(v); });
      const get = (role, cells = row.cells, rl = roles) => { const i = rl.indexOf(role); return i >= 0 ? cells[i] : null; };
      const issues = [];
      let cells = row.cells, rl = roles;

      // Rows copied from the E-Rickshaw tab carry one extra column ("Vehicle No") and sit shifted by one.
      const waV = lc(get('wa')), tlV = lc(get('timeline'));
      if (staffSet.has(waV) && waStatus(tlV) && layouts.e_rickshaw && cat !== 'e_rickshaw') {
        rl = layouts.e_rickshaw.roles;
        issues.push('Columns in this row were shifted by one; read using the E-Rickshaw column layout');
      }

      const name = clean(asText(get('name', cells, rl))).replace(/^[.\s]+/, '');
      const uidInfo = tidyUid(get('uid', cells, rl));
      const mob = tidyMobile(get('phone', cells, rl));
      if (!name && !uidInfo.uid && !mob.mobile) {
        rowsOut.push({ sheet: sheetName, row_number: row.n, raw, outcome: 'blank', issues: ['Empty row (only default values)'] });
        continue;
      }
      if (!name) issues.push('Driver name missing');
      if (!uidInfo.uid) issues.push('Driver ID missing');
      else if (!uidInfo.ok) issues.push('Driver ID looks unusual: ' + uidInfo.uid);
      if (!mob.mobile) issues.push('Mobile number missing');
      else if (!mob.ok) issues.push('Mobile number is not a valid 10-digit number: ' + mob.mobile);

      const vt = lc(get('vtype', cells, rl)).replace(/[\s\-]/g, '');
      const expect = { pocket: 'pocket', taxi_comfort: 'comfort', e_rickshaw: 'erickshaw', bike: 'bike', e_auto: 'eauto' }[cat];
      if (vt && vt !== expect) issues.push('Vehicle type "' + clean(get('vtype', cells, rl)) + '" differs from the tab');

      const statusRaw = get('status', cells, rl);
      const status = titleStatus(statusRaw);
      if (asText(statusRaw) && !status) issues.push('Unrecognised status: ' + asText(statusRaw));

      const waRaw = asText(get('wa', cells, rl));
      let wa = waStatus(waRaw);
      if (wa === undefined) { issues.push('Unrecognised WhatsApp value: ' + waRaw); wa = null; }
      const waBy = clean(asText(get('wa_by', cells, rl)));
      const vby = clean(asText(get('vby', cells, rl)));
      const phys = clean(asText(get('phys', cells, rl)));
      const dig = clean(asText(get('dig', cells, rl)));
      const words = [verifyWord(phys), verifyWord(dig)].filter(Boolean);
      const ver = !words.length ? null : words.includes('rejected') ? 'rejected' : words.every((w) => w === 'verified') ? 'verified' : 'pending';
      for (const [label, who] of [['Verified by', vby], ['WA verified by', waBy]]) {
        if (who && !staffSet.has(who.toLowerCase())) issues.push(`${label} "${who}" is not a staff name`);
      }

      const notes = [];
      const remark = clean(asText(get('remark', cells, rl)));
      if (remark) notes.push(remark);
      rl.forEach((role, i) => {
        const v = asText(cells[i]);
        if (!v) return;
        if (role && role.startsWith('other:')) notes.push(role.slice(6) ? `${role.slice(6)}: ${v}` : v);
        else if (role === 'tnc') notes.push('TNC: ' + v);
        else if (role === 'vehno') notes.push('Vehicle no.: ' + v);
        else if (role == null) notes.push(v);
      });
      const remarks = notes.join(' | ');
      if (/\bban/i.test(remarks)) issues.push('Remark mentions a ban – record it in Ban Management if it is still relevant');

      const callDate = get('call_date', cells, rl);
      records.push({
        sheet: sheetName, row_number: row.n, raw, issues,
        driver: {
          driver_uid: uidInfo.uid, full_name: name || '(name missing)', mobile: mob.mobile, category: cat,
          status, hq_suspension_status: tidySuspension(get('susp', cells, rl)),
          whatsapp_status: wa, whatsapp_note: waRaw || null,
          whatsapp_checked_by_name: waBy || null,
          whatsapp_added_by_name: lc(waRaw) === 'newly add' && waBy ? waBy : null,
          verification_status: ver, physical_verification: phys || null, digital_verification: dig || null,
          verified_by_name: vby || null,
          vehicle_ownership: clean(asText(get('owner', cells, rl))) || null,
          call_status: clean(asText(get('call', cells, rl))) || null,
          call_dates: callDate && typeof callDate === 'object' ? callDate.date : (clean(asText(callDate)) || null),
          office_visit: clean(asText(get('office', cells, rl))) || null,
          timeline_days: clean(asText(get('timeline', cells, rl))) || null,
          remarks: remarks || null
        }
      });
    }
    return { records, rowsOut };
  }

  // ---------- register (office visit) tabs ----------
  // Each register tab has 2–3 lists side by side. Columns are located from the header row.
  function isDateLike(v) {
    if (v && typeof v === 'object') return true;
    const t = clean(v);
    return !!parseDate(t) || /^\d{1,2}\s*[\\/]\s*\d{1,2}\s*[\\/]*$/.test(t);
  }
  function colProfile(rows, col) {
    let n = 0, ints = 0, dates = 0;
    for (const r of rows) {
      const v = r.cells[col];
      if (v == null || asText(v) === '') continue;
      n++;
      if (typeof v !== 'object' && /^\d{1,4}(\.0)?$/.test(asText(v))) ints++;
      else if (isDateLike(v)) dates++;
    }
    return { n, ints, dates };
  }
  function findRegisterBlocks(rows) {
    const isNameHdr = (t) => /^name\s*[:;]?$/.test(t) || /^(e\s*-\s*auto|bike)$/.test(t);
    const hdrIdx = rows.findIndex((r) => r.cells.some((v) => isNameHdr(lc(v))));
    if (hdrIdx < 0) return null;
    const h = rows[hdrIdx].cells.map((v) => lc(v));
    const data = rows.slice(hdrIdx + 1);
    const blocks = [];
    h.forEach((t, i) => { if (isNameHdr(t)) blocks.push({ nameCol: i }); });
    // block start = contiguous labelled columns left of NAME, plus an unlabelled serial-number column
    blocks.forEach((b) => {
      let s = b.nameCol;
      while (s - 1 >= 0 && h[s - 1] && !isNameHdr(h[s - 1])) s--;
      if (s - 1 >= 0 && !h[s - 1]) {
        const p = colProfile(data, s - 1);
        if (p.n >= 5 && p.ints / p.n > 0.8) s--;
      }
      b.start = s;
    });
    blocks.forEach((b, k) => {
      b.end = k + 1 < blocks.length ? blocks[k + 1].start - 1 : h.length - 1;
      for (let i = b.nameCol + 1; i <= b.end; i++) {
        if (/^(4n no|phone|mobile)/.test(h[i]) && b.phoneCol == null) b.phoneCol = i;
        else if (/^(driver id|id)\b/.test(h[i]) && b.idCol == null) b.idCol = i;
        else if (/^address/.test(h[i]) && b.addrCol == null) b.addrCol = i;
        else if (/^select/.test(h[i]) && b.selCol == null) b.selCol = i;
      }
      for (let i = b.start; i < b.nameCol; i++) {
        if (/^date/.test(h[i])) { b.dateCol = i; continue; }
        const p = colProfile(data, i);
        if (p.ints / Math.max(1, p.n) > 0.8) b.serialCol = i;
        else if (p.n >= 5 && p.dates / p.n > 0.7 && b.dateCol == null) b.dateCol = i;
      }
      // category from the labels written above / beside this list
      const labels = rows.slice(0, hdrIdx + 1).map((r) => r.cells.slice(b.start, b.end + 1).map((v) => lc(v)).join(' ')).join(' ');
      b.cat = /pocket/.test(labels) ? 'pocket' : /comfort/.test(labels) ? 'taxi_comfort' : /e\s*-?\s*rick/.test(labels) ? 'e_rickshaw'
        : /e\s*-\s*auto|eauto/.test(labels) ? 'e_auto' : /bike/.test(labels) ? 'bike' : null;
    });
    return { hdrIdx, header: rows[hdrIdx].cells.map(asText), blocks };
  }

  function parseRegisterSheet(XLSX, ws, sheetName, eriBlockFix) {
    const rows = readSheet(XLSX, ws);
    const found = findRegisterBlocks(rows);
    if (!found) return { records: [], rowsOut: rows.map((r) => ({ sheet: sheetName, row_number: r.n, raw: {}, outcome: 'needs_review', issues: ['Could not understand this tab'] })) };
    const { hdrIdx, blocks } = found;
    // E-rickshaw list in Register1 has "LIST" then NAME; its date column (if any) is the one with real dates
    const records = [], rowsOut = [];
    for (const row of rows.slice(hdrIdx + 1)) {
      const segs = blocks.map((b) => {
        const vals = {};
        for (let i = b.start; i <= b.end; i++) if (row.cells[i] != null && asText(row.cells[i]) !== '') vals[i] = row.cells[i];
        return { b, vals };
      });
      const recs = [];
      let lastRec = null;
      for (const { b, vals } of segs) {
        const name = clean(asText(vals[b.nameCol])).replace(/^[.\s]+/, '');
        let phoneV = vals[b.phoneCol], idV = vals[b.idCol];
        const issues = [];
        // swapped phone / ID
        const pd = digitsOf(phoneV), idd = digitsOf(idV);
        if (pd.length >= 7 && pd.length <= 8 && (idd.length === 10 || idd.length === 12)) {
          [phoneV, idV] = [idV, phoneV];
          issues.push('Mobile number and Driver ID were in each other\'s columns; swapped');
        }
        const has = name || asText(phoneV) || asText(idV);
        const raw = {};
        Object.entries(vals).forEach(([i, v]) => { raw[(found.header[i] || '').trim() || 'Column ' + colLetter(+i)] = rawText(v); });
        if (!has) {
          // stray notes in an empty block belong to the record on the left in the same row
          const stray = Object.entries(vals).filter(([i]) => +i !== b.serialCol).map(([, v]) => asText(v)).filter((t) => t && !/^\d+(\.0)?$/.test(t));
          if (stray.length && lastRec) { lastRec.extraNotes.push(...stray); Object.assign(lastRec.raw, Object.fromEntries(Object.entries(raw).map(([k, v]) => [k + ' (next list)', v]))); }
          continue;
        }
        const uidInfo = tidyUid(idV);
        if (idV != null && uidInfo.uid && (uidInfo.uid.length === 10 || uidInfo.uid.length === 12) && /^\d+$/.test(uidInfo.uid)) {
          issues.push('Driver ID column holds a phone number (' + uidInfo.uid + '); ID left blank');
          uidInfo.uid = null; uidInfo.ok = true;
        }
        const mob = tidyMobile(phoneV);
        if (!name) issues.push('Name missing');
        if (!mob.mobile) issues.push('Mobile number missing');
        else if (!mob.ok) issues.push('Mobile number is not a valid 10-digit number: ' + mob.mobile);
        if (uidInfo.uid && !uidInfo.ok) issues.push('Driver ID looks unusual: ' + uidInfo.uid);

        let visitDate = null, visitText = null;
        const used = new Set([b.nameCol, b.phoneCol, b.idCol, b.addrCol, b.serialCol].filter((x) => x != null));
        // visit date only from a DATE column (labelled, or a column that holds nothing but dates)
        const dCol = b.dateCol;
        if (dCol != null && vals[dCol] != null) {
          const pdv = parseDate(vals[dCol]);
          if (pdv) visitDate = pdv; else visitText = asText(vals[dCol]);
          used.add(dCol);
        }
        const notes = [];
        const sl = b.serialCol != null ? asText(vals[b.serialCol]) : '';
        if (sl && !/^\d+(\.0)?$/.test(sl)) notes.push('Written in serial-number column: ' + sl);
        Object.entries(vals).forEach(([i, v]) => {
          i = +i;
          if (used.has(i)) return;
          const t = asText(v); if (!t) return;
          notes.push((i === b.selCol ? 'Select: ' : '') + t);
        });
        if (visitText) notes.unshift('Date written as: ' + visitText);
        // row colour in the sheet (the office uses green for people who joined)
        let fill = null;
        for (const ci of [b.nameCol, b.phoneCol, b.idCol]) { if (ci != null && (fill = cellFill(XLSX, ws, row.n - 1, ci))) break; }
        const colour = colourName(fill);
        if (colour) raw['Colour in sheet'] = colour;
        const rec = {
          sheet: sheetName, row_number: row.n, block: (b.cat ? b.cat : 'list') + ' list (column ' + colLetter(b.nameCol) + ')',
          raw, issues, extraNotes: [], colour, green: !!colour && /^Green/.test(colour),
          joining: {
            full_name: name || '(name missing)', mobile: mob.mobile, category: b.cat, category_note: null,
            visit_date: visitDate, visit_date_text: visitDate ? null : (visitText || null),
            driver_uid: uidInfo.uid, address: clean(asText(vals[b.addrCol])) || null, notes
          }
        };
        recs.push(rec); lastRec = rec;
      }
      if (!recs.length) {
        const raw = {};
        row.cells.forEach((v, i) => { if (v != null && asText(v) !== '') raw[(found.header[i] || '').trim() || 'Column ' + colLetter(i)] = rawText(v); });
        rowsOut.push({ sheet: sheetName, row_number: row.n, raw, outcome: 'blank', issues: ['No name, mobile or ID in this row'] });
      }
      for (const r of recs) {
        r.joining.remarks = r.joining.notes.concat(r.extraNotes).join(' | ') || null;
        delete r.joining.notes;
        if (/\bban/i.test(r.joining.remarks || '')) r.issues.push('Remark mentions a ban – check before registering');
        records.push(r);
      }
    }
    return { records, rowsOut };
  }

  // ---------- merge, link, summarise ----------
  const filled = (o) => Object.values(o).filter((v) => v != null && v !== '').length;

  function build(XLSX, wb, fileName, staffNames) {
    const layouts = {};
    const catRecords = [], regRecords = [], rowsOut = [];
    const sheetInfo = [];
    // E-Rickshaw first so its layout is known when fixing shifted rows in other tabs
    const order = wb.SheetNames.slice().sort((a, b) => (/rick/i.test(b) ? 1 : 0) - (/rick/i.test(a) ? 1 : 0));
    for (const sn of order) {
      const ws = wb.Sheets[sn];
      const c = CAT_SHEETS.find((x) => x.re.test(sn.trim()));
      if (c) {
        const res = parseCategorySheet(XLSX, ws, sn, c.cat, staffNames, layouts);
        catRecords.push(...res.records); rowsOut.push(...res.rowsOut);
        sheetInfo.push({ sheet: sn, kind: 'Registered drivers', category: c.cat, records: res.records.length, blank: res.rowsOut.length });
      } else if (/^regist/i.test(sn.trim())) {
        const res = parseRegisterSheet(XLSX, ws, sn);
        regRecords.push(...res.records); rowsOut.push(...res.rowsOut);
        sheetInfo.push({ sheet: sn, kind: 'Office visits / joining', category: null, records: res.records.length, blank: res.rowsOut.length });
      } else {
        sheetInfo.push({ sheet: sn, kind: 'Not imported (unknown tab)', records: 0, blank: 0 });
      }
    }
    sheetInfo.sort((a, b) => wb.SheetNames.indexOf(a.sheet) - wb.SheetNames.indexOf(b.sheet));

    // ---- drivers: one per Driver ID
    const drivers = []; const byUid = new Map(); const dupGroups = [];
    const sheetPos = (s) => wb.SheetNames.indexOf(s);
    for (const r of catRecords) {
      const k = r.driver.driver_uid;
      if (k && byUid.has(k)) { byUid.get(k).push(r); continue; }
      const group = [r];
      if (k) byUid.set(k, group);
      drivers.push(group);
    }
    const driverOut = [];
    drivers.forEach((group, idx) => {
      // keep: Active first, then the later tab (category change), then the fuller row
      const sorted = group.slice().sort((a, b) =>
        ((b.driver.status === 'active') - (a.driver.status === 'active')) ||
        (sheetPos(b.sheet) - sheetPos(a.sheet)) || (filled(b.driver) - filled(a.driver)) || (a.row_number - b.row_number));
      const keep = sorted[0];
      const d = Object.assign({}, keep.driver);
      const issues = keep.issues.slice();
      if (group.length > 1) {
        const others = sorted.slice(1);
        const cats = new Set(group.map((g) => g.driver.category));
        for (const o of others) {
          for (const [f, v] of Object.entries(o.driver)) {
            if ((d[f] == null || d[f] === '' || d[f] === '(name missing)') && v != null && v !== '' && f !== 'category') d[f] = v;
          }
          if (o.driver.remarks && o.driver.remarks !== d.remarks && !(d.remarks || '').includes(o.driver.remarks)) {
            d.remarks = [d.remarks, `[${o.sheet} row ${o.row_number}] ${o.driver.remarks}`].filter(Boolean).join(' | ');
          }
        }
        // parcel tabs are additional service categories: the same driver on a ride tab and a parcel tab stays one record
        const parcel = [...cats].filter((c) => /_parcel$/.test(c));
        if (parcel.length && parcel.length < cats.size) {
          if (/_parcel$/.test(d.category)) d.category = sorted.map((g) => g.driver.category).find((c) => !/_parcel$/.test(c));
          d.extra_categories = parcel;
          parcel.forEach((c) => cats.delete(c));
        } else if (parcel.length && parcel.length === cats.size && cats.size > 1) {
          d.extra_categories = parcel.filter((c) => c !== d.category);
          cats.clear(); cats.add(d.category);
        }
        const where = group.map((g) => `${g.sheet} row ${g.row_number}`).join(', ');
        issues.push(cats.size > 1 ? `Same Driver ID in more than one category tab (${where}); kept ${CATL[d.category]} – please confirm the category`
          : `Same Driver ID appears ${group.length} times (${where}); merged into one record`);
        dupGroups.push({ driver_uid: d.driver_uid, name: d.full_name, rows: where, kept: `${keep.sheet} row ${keep.row_number}`, cross_category: cats.size > 1 });
      }
      const key = 'd' + idx;
      driverOut.push(Object.assign(d, {
        key, source_sheet: keep.sheet, source_row: keep.row_number,
        original_data: { rows: group.map((g) => ({ sheet: g.sheet, row: g.row_number, values: g.raw })) },
        issues
      }));
      group.forEach((g) => rowsOut.push({
        sheet: g.sheet, row_number: g.row_number, raw: g.raw,
        outcome: g === keep ? 'driver' : 'duplicate', target_key: key,
        issues: g === keep ? issues : ['Duplicate of ' + `${keep.sheet} row ${keep.row_number}` + ' (same Driver ID); its details were merged']
      }));
    });

    // duplicate mobiles among different drivers
    const byMob = new Map();
    for (const d of driverOut) {
      const k = mobileKey(d.mobile);
      if (k.length !== 10) continue;
      if (!byMob.has(k)) byMob.set(k, []);
      byMob.get(k).push(d);
    }
    const dupMobiles = [];
    for (const [k, list] of byMob) if (list.length > 1) {
      dupMobiles.push({ mobile: '+91' + k, drivers: list.map((d) => `${d.full_name} (${d.driver_uid || 'no ID'})`).join(', ') });
      list.forEach((d) => d.issues.push('Mobile number also used by another driver'));
    }

    // ---- joining: one record per person (Driver ID, else mobile), linked to a registered driver when they match
    const driverByUid = new Map(driverOut.filter((d) => d.driver_uid).map((d) => [d.driver_uid, d]));
    const driverByMob = new Map(); driverOut.forEach((d) => { const k = mobileKey(d.mobile); if (k.length === 10 && !driverByMob.has(k)) driverByMob.set(k, d); });
    const jGroups = new Map(); const jOrder = [];
    for (const r of regRecords) {
      const k = r.joining.driver_uid ? 'id:' + r.joining.driver_uid : (mobileKey(r.joining.mobile).length === 10 ? 'm:' + mobileKey(r.joining.mobile) : 'row:' + r.sheet + r.row_number + r.block);
      if (!jGroups.has(k)) { jGroups.set(k, []); jOrder.push(k); }
      jGroups.get(k).push(r);
    }
    const joiningOut = []; const jDup = [];
    let linked = 0, greenCount = 0, greenNoDriver = 0;
    jOrder.forEach((k, idx) => {
      const g = jGroups.get(k);
      const first = g[0];
      const j = Object.assign({}, first.joining);
      const issues = first.issues.slice();
      if (g.length > 1) {
        for (const o of g.slice(1)) {
          for (const [f, v] of Object.entries(o.joining)) if ((j[f] == null || j[f] === '' || j[f] === '(name missing)') && v != null && v !== '') j[f] = v;
          const extra = [o.joining.visit_date || o.joining.visit_date_text, o.joining.category && o.joining.category !== j.category ? 'listed under ' + CATL[o.joining.category] : null, o.joining.remarks].filter(Boolean).join(' · ');
          j.remarks = [j.remarks, `[Also in ${o.sheet} row ${o.row_number}] ${extra}`].filter(Boolean).join(' | ');
          if (o.joining.visit_date && (!j.visit_date || o.joining.visit_date > j.visit_date)) j.visit_date = o.joining.visit_date;
        }
        const where = g.map((x) => `${x.sheet} row ${x.row_number}`).join(', ');
        issues.push(`Same person listed ${g.length} times (${where}); merged into one joining record`);
        jDup.push({ key: k.replace(/^(id|m):/, ''), name: j.full_name, rows: where });
      }
      let drv = j.driver_uid ? driverByUid.get(j.driver_uid) : null;
      let how = drv ? 'Driver ID' : null;
      if (!drv && mobileKey(j.mobile).length === 10 && driverByMob.has(mobileKey(j.mobile))) {
        drv = driverByMob.get(mobileKey(j.mobile)); how = 'mobile number';
        if (j.driver_uid && drv.driver_uid && j.driver_uid !== drv.driver_uid) {
          issues.push(`Mobile matches registered driver ${drv.full_name} (${drv.driver_uid}) but the Driver ID here is ${j.driver_uid}`);
          drv = null; how = null;
        }
      }
      const key = 'j' + idx;
      const green = g.some((x) => x.green);
      j.joining_status = drv || green ? 'registered' : 'new_enquiry';
      if (drv) linked++;
      if (green) greenCount++;
      if (green && !drv) {
        greenNoDriver++;
        j.remarks = [j.remarks, 'Marked green (joined) in the office-visit sheet'].filter(Boolean).join(' | ');
        issues.push('Marked green (joined) in the office-visit sheet, but no matching driver was found in the driver tabs; use "Register as driver" to create the profile');
      }
      joiningOut.push(Object.assign(j, {
        key, link_driver_key: drv ? drv.key : null, linked_by: how,
        source_sheet: first.sheet, source_row: first.row_number,
        original_data: { rows: g.map((x) => Object.assign({ sheet: x.sheet, row: x.row_number, list: x.block, values: x.raw }, x.colour ? { colour: x.colour } : {})) },
        issues
      }));
      g.forEach((x, i) => rowsOut.push({
        sheet: x.sheet, row_number: x.row_number, block: x.block, raw: x.raw,
        outcome: i === 0 ? 'joining' : 'duplicate', target_key: key,
        issues: i === 0 ? issues : ['Same person as ' + `${first.sheet} row ${first.row_number}` + '; merged']
      }));
    });

    // ---- summary
    const count = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
    const review = [];
    driverOut.forEach((d) => d.issues.forEach((i) => review.push({ type: 'Driver', sheet: d.source_sheet, row: d.source_row, name: d.full_name, driver_uid: d.driver_uid, issue: i })));
    joiningOut.forEach((j) => j.issues.forEach((i) => review.push({ type: 'Joining', sheet: j.source_sheet, row: j.source_row, name: j.full_name, driver_uid: j.driver_uid, issue: i })));
    const has = (arr, re) => arr.filter((x) => x.issues.some((i) => re.test(i))).length;
    const summary = {
      file_name: fileName,
      sheets: sheetInfo.map((s) => Object.assign(s, {
        drivers: driverOut.filter((d) => d.source_sheet === s.sheet).length,
        joining: joiningOut.filter((j) => j.source_sheet === s.sheet).length,
        duplicates: rowsOut.filter((r) => r.sheet === s.sheet && r.outcome === 'duplicate').length
      })),
      totals: {
        source_rows: rowsOut.length,
        drivers: driverOut.length,
        joining: joiningOut.length,
        joining_linked_to_registered_driver: linked,
        joining_marked_joined_green: greenCount,
        joining_joined_without_driver_profile: greenNoDriver,
        joining_not_yet_registered: joiningOut.filter((j) => j.joining_status !== 'registered').length,
        duplicate_rows_merged: rowsOut.filter((r) => r.outcome === 'duplicate').length,
        empty_rows: rowsOut.filter((r) => r.outcome === 'blank').length,
        drivers_with_issues: driverOut.filter((d) => d.issues.length).length,
        joining_with_issues: joiningOut.filter((j) => j.issues.length).length
      },
      drivers_by_category: count(driverOut, (d) => d.category),
      joining_by_category: count(joiningOut, (j) => j.category || 'unknown'),
      incomplete: {
        drivers_missing_driver_id: has(driverOut, /^Driver ID missing/),
        drivers_unusual_driver_id: has(driverOut, /^Driver ID looks unusual/),
        drivers_missing_mobile: has(driverOut, /^Mobile number missing/),
        drivers_invalid_mobile: has(driverOut, /not a valid 10-digit/),
        drivers_no_verification_recorded: driverOut.filter((d) => !d.verification_status).length,
        drivers_no_whatsapp_status: driverOut.filter((d) => !d.whatsapp_status).length,
        drivers_ban_mentioned_in_remarks: has(driverOut, /mentions a ban/),
        joining_missing_mobile: has(joiningOut, /^Mobile number missing/),
        joining_invalid_mobile: has(joiningOut, /not a valid 10-digit/),
        joining_missing_driver_id: joiningOut.filter((j) => !j.driver_uid).length,
        joining_without_visit_date: joiningOut.filter((j) => !j.visit_date).length
      },
      duplicate_driver_ids: dupGroups,
      duplicate_mobiles: dupMobiles,
      duplicate_joining: jDup,
      review
    };
    return {
      payload: {
        file_name: fileName,
        drivers: driverOut.map(({ issues, ...d }) => d),
        joining: joiningOut.map(({ issues, linked_by, ...j }) => j),
        rows: rowsOut,
        summary
      },
      summary
    };
  }
  const CATL = { bike: 'Bike', taxi_comfort: 'Taxi / Comfort', pocket: 'Pocket', e_auto: 'E-Auto', e_rickshaw: 'E-Rickshaw', bike_parcel: 'Bike Parcel', e_rickshaw_parcel: 'E-Rickshaw Parcel' };

  function parseWorkbook(XLSX, data, fileName, staffNames) {
    const wb = XLSX.read(data, { type: data instanceof ArrayBuffer ? 'array' : 'buffer', cellDates: false, cellNF: true, cellStyles: true });
    return build(XLSX, wb, fileName, staffNames);
  }

  const api = { parseWorkbook, parseDate, mobileKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DMSImporter = api;
})(typeof window !== 'undefined' ? window : globalThis);
