/**
 * บัญชีทีม: ส่งยอดสรุปจากชีตนี้ขึ้นเว็บทางเดียว เว็บไม่แก้อะไรในชีต
 * Attached to the template sheet; every "Make a copy" brings it along. Cell positions come from template.ts.
 * @OnlyCurrentDoc
 */
// Public values by design (same as the website's). The per-team key is typed in once and kept in document properties,
// which are not copied with the file.
const SITE_URL = 'https://ksidfxawxogrrjlcdgcs.supabase.co';
const SITE_KEY = 'sb_publishable_-KyVqPL0NYI3dEH3MdnPlQ_d-drKryV';

const TAB = { sum: 'สรุป', month: 'ยอดรายเดือน', cfg: 'ตั้งค่า', base: 'ฐานเริ่มต้น' };
const ROUND_TAB = /^25-(\d{2})-(\d{4})$/;
const ROUNDS = 12, SITES = 5, STORY_ROW = 12, TOTAL_COL = 14;
const MONTH_ROW = 6, MEMBER_ROW = 9, MEMBERS = 12, PEOPLE_ROW = 33;
const LATEST_COLS = [3, 6, 9, 12];
const SEP = ' · ';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('บัญชีทีม')
    .addItem('ส่งยอดขึ้นเว็บตอนนี้', 'sendNow')
    .addItem('ดึงสมาชิกและเรื่องใหม่จากเว็บ', 'pullNames')
    .addItem('ใส่รหัสหน้าชื่อเรื่อง', 'labelCodes')
    .addSeparator()
    .addItem('เชื่อมกับเว็บ', 'connect')
    .addItem('เลิกส่งขึ้นเว็บ', 'disconnect')
    .addToUi();
}

/** Simple trigger: only marks that there is something to send. */
function onEdit() {
  PropertiesService.getDocumentProperties().setProperty('dirty', '1');
}

// ---------- menu ----------
function connect() {
  const ui = SpreadsheetApp.getUi(), props = PropertiesService.getDocumentProperties();
  const a = ui.prompt('เชื่อมกับเว็บ', 'วางรหัสเชื่อมจากหน้า "บัญชีทีม" บนเว็บ', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const key = a.getResponseText().trim();
  try {
    const info = call_('ledger_pull', { p_key: key });
    const ss = SpreadsheetApp.getActive();
    if (!hasEntries_(ss)) {
      const now = currentRound_(new Date());
      const b = ui.prompt('รอบแรกของชีตนี้', 'พิมพ์ เดือน/ปี พ.ศ. ของรอบแรก หรือเว้นว่าง = รอบปัจจุบัน ' + roundName_(now), ui.ButtonSet.OK_CANCEL);
      if (b.getSelectedButton() !== ui.Button.OK) return;
      const first = b.getResponseText().trim() ? parseMonth_(b.getResponseText()) : now;
      if (!first) return ui.alert('อ่านเดือนไม่ได้ ใส่แบบ 12/2569 แล้วกดเชื่อมใหม่อีกครั้ง');
      setFirstRound_(ss, first);
    }
    ss.setSpreadsheetTimeZone('Asia/Bangkok');
    ss.getSheetByName(TAB.cfg).getRange('B7').setValue(info.team);
    const added = addNames_(ss, info);
    warnOnFormulas_(ss);
    props.setProperty('key', key);
    removeTriggers_();
    ScriptApp.newTrigger('autoSend').timeBased().everyMinutes(5).create();
    send_();
    ui.alert('เชื่อมกับ ' + info.team + ' แล้ว', added + '\nยอดจะขึ้นเว็บเองหลังแก้ชีตภายในประมาณ 5 นาที', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('เชื่อมไม่สำเร็จ', e.message, ui.ButtonSet.OK);
  }
}

function pullNames() {
  const ui = SpreadsheetApp.getUi();
  try {
    const added = addNames_(SpreadsheetApp.getActive(), call_('ledger_pull', { p_key: key_() }));
    onEdit();
    ui.alert(added);
  } catch (e) {
    ui.alert('ดึงชื่อไม่สำเร็จ', e.message, ui.ButtonSet.OK);
  }
}

/** Same change in every tab, so the rounds keep finding each other's rows. */
function labelCodes() {
  const ui = SpreadsheetApp.getUi();
  try {
    const ss = SpreadsheetApp.getActive(), stories = call_('ledger_pull', { p_key: key_() }).stories;
    const done = {};
    [ss.getSheetByName(TAB.base)].concat(roundTabs_(ss)).forEach((s) => {
      const range = s.getRange(STORY_ROW, 1, s.getLastRow() - STORY_ROW + 1, 1);
      relabel_(range.getValues().map((r) => r[0]), range.getFormulas().map((r) => r[0]), stories).forEach((c) => {
        range.getCell(c.at + 1, 1).setValue(c.name);
        done[c.name] = true;
      });
    });
    onEdit();
    ui.alert('ใส่รหัสแล้ว ' + Object.keys(done).length + ' เรื่อง');
  } catch (e) {
    ui.alert('ใส่รหัสไม่สำเร็จ', e.message, ui.ButtonSet.OK);
  }
}

function sendNow() {
  try {
    send_();
    SpreadsheetApp.getActive().toast('ส่งยอดขึ้นเว็บแล้ว', 'บัญชีทีม');
  } catch (e) {
    SpreadsheetApp.getUi().alert('ส่งไม่สำเร็จ', e.message, SpreadsheetApp.getUi().ButtonSet.OK);
  }
}

function disconnect() {
  PropertiesService.getDocumentProperties().deleteProperty('key');
  removeTriggers_();
  status_('เลิกส่งแล้ว');
  SpreadsheetApp.getUi().alert('เลิกส่งแล้ว ยอดเดิมบนเว็บยังอยู่ ถ้าจะเอาออกให้กด "เลิกเชื่อม" บนเว็บ');
}

/** Every 5 minutes: sends after an edit, and once a day because a new round changes the totals by date. */
function autoSend() {
  const props = PropertiesService.getDocumentProperties();
  if (!props.getProperty('key')) return;
  const stale = Date.now() - Number(props.getProperty('sentAt') || 0) > 20 * 3600 * 1000;
  if (!props.getProperty('dirty') && !stale) return;
  try {
    send_();
  } catch (e) {
    status_('⚠ ส่งไม่สำเร็จ: ' + e.message);
  }
}

// ---------- sending ----------
function send_() {
  const lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  const props = PropertiesService.getDocumentProperties();
  try {
    const key = key_(), ss = SpreadsheetApp.getActive();
    // Cleared before reading, so an edit made while sending is sent next time.
    props.deleteProperty('dirty');
    call_('ledger_push', { p_key: key, p_url: 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/edit', p_summary: readSummary_(ss) });
    props.setProperty('sentAt', String(Date.now()));
    status_(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'd/M/yyyy HH:mm'));
  } catch (e) {
    props.setProperty('dirty', '1');
    throw e;
  } finally {
    lock.releaseLock();
  }
}

function readSummary_(ss) {
  SpreadsheetApp.flush();
  const tab = (n) => {
    const s = ss.getSheetByName(n);
    if (!s) throw new Error('ไม่พบแท็บ "' + n + '" (ถูกเปลี่ยนชื่อหรือลบ)');
    return s;
  };
  const mon = tab(TAB.month);
  const months = mon.getRange(MONTH_ROW, 1, ROUNDS, 16).getValues();
  return buildSummary_({
    team: tab(TAB.cfg).getRange('B7').getValue(),
    sharers: tab(TAB.cfg).getRange('B3').getValue(),
    sites: mon.getRange(4, 2, 1, SITES).getValues()[0],
    current: roundName_(currentRound_(new Date())),
    months: months,
    people: tab(TAB.sum).getRange(PEOPLE_ROW, 1, MEMBERS, 8).getValues(),
    rounds: months.map((m) => {
      const s = tab(String(m[0])), n = s.getLastRow() - STORY_ROW + 1;
      return { warning: s.getRange('A6').getValue(), rows: s.getRange(STORY_ROW, 1, n, TOTAL_COL).getValues() };
    }),
  });
}

/** Plain values in, the JSON the website reads out. Shape is checked by src/features/ledger/summary.ts. */
function buildSummary_(d) {
  const num = (v) => {
    if (typeof v === 'number' && isFinite(v)) return Math.round(v * 100) / 100;
    if (v === '' || v === null || v === undefined) return 0;
    throw new Error('มีช่องยอดที่คำนวณไม่ได้ (' + v + ') ตรวจสูตรหรือตัวเลขที่กรอก');
  };
  const order = (name) => { const m = ROUND_TAB.exec(name); return m ? Number(m[2] + m[1]) : 0; };
  const rounds = [];
  d.months.forEach((m, i) => {
    const name = String(m[0]), r = d.rounds[i];
    const used = m.slice(1, 14).some((v) => num(v) !== 0);
    if (order(name) > order(d.current) && !used) return;
    rounds.push({
      name: name,
      sites: m.slice(1, 1 + SITES).map(num),
      income: num(m[6]), facebook: num(m[7]), tiktok: num(m[8]), clips: num(m[9]), other: num(m[10]),
      fixed: num(m[11]), episodes: num(m[12]), expense: num(m[13]), net: num(m[14]), each: num(m[15]),
      warning: order(name) > order(d.current) ? '' : String(r.warning || ''),
      stories: r.rows
        .filter((x) => x[0] !== '' && num(x[TOTAL_COL - 1]) !== 0)
        .map((x) => ({ name: String(x[0]), total: num(x[TOTAL_COL - 1]) }))
        .sort((a, b) => b.total - a.total),
    });
  });
  return {
    v: 1, team: String(d.team), sharers: num(d.sharers), current: d.current, sites: d.sites.map(String), rounds: rounds,
    people: d.people.filter((p) => p[0] !== '').map((p) => ({
      name: String(p[0]), carried: num(p[1]), share: num(p[4]), refund: num(p[5]), paid: num(p[6]), left: num(p[7]),
    })),
  };
}

// ---------- names from the website ----------
/** Only adds: names already in the sheet, or once removed from a later round, are left alone. */
function addNames_(ss, info) {
  const cfg = ss.getSheetByName(TAB.cfg), base = ss.getSheetByName(TAB.base), tabs = roundTabs_(ss);
  const mRange = cfg.getRange(MEMBER_ROW, 1, MEMBERS, 1);
  const members = mergeNames_(mRange.getValues().map((r) => r[0]), info.members);
  members.put.forEach((p) => mRange.getCell(p.at + 1, 1).setValue(p.name));

  // Before any totals are entered new stories go to the opening tab; afterwards to the current round, which carries them on.
  const column = (s) => s.getRange(STORY_ROW, 1, s.getLastRow() - STORY_ROW + 1, 1).getValues().map((r) => r[0]);
  const all = [base].concat(tabs).map(column);
  let t = 0;
  if (hasEntries_(ss)) {
    const cur = roundName_(currentRound_(new Date()));
    const i = tabs.findIndex((s) => s.getName() === cur);
    t = i < 0 ? tabs.length : i + 1;
  }
  const target = [base].concat(tabs)[t];
  // A row is free only if it is empty from the target round onwards.
  const rows = all[t].map((_, r) => all.slice(t).map((c) => c[r]).find((v) => v !== '') || '');
  const known = [].concat.apply([], all);
  const stories = mergeNames_(rows, newStories_(known, info.stories), known);
  stories.put.forEach((p) => target.getRange(STORY_ROW + p.at, 1).setValue(p.name));

  const full = members.left + stories.left;
  return 'เพิ่มสมาชิก ' + members.put.length + ' คน, เพิ่มเรื่อง ' + stories.put.length + ' เรื่อง (แท็บ ' + target.getName() + ')' +
    (full ? '\n⚠ แถวไม่พอ เหลืออีก ' + full + ' ชื่อที่ใส่ไม่ได้' : '');
}

function mergeNames_(rows, names, known) {
  const have = {};
  (known || rows).concat(rows).forEach((n) => { have[String(n).trim()] = true; });
  const free = rows.map((n, i) => (n === '' ? i : -1)).filter((i) => i >= 0);
  const missing = names.filter((n) => { const k = String(n).trim(); if (!k || have[k]) return false; have[k] = true; return true; });
  return { put: missing.slice(0, free.length).map((n, i) => ({ at: free[i], name: n })), left: Math.max(0, missing.length - free.length) };
}

/** "code · name" in one cell: rounds match stories by this whole text. */
function storyLabel_(s) {
  return s.code ? s.code + SEP + s.name : s.name;
}
function cleanStories_(stories) {
  return stories.map((s) => ({ code: String(s.code || '').trim(), name: String(s.name || '').trim() || String(s.code || '').trim() })).filter((s) => s.name);
}
/** Finds the website story a cell stands for. The name decides, as codes change; the code only tells equal names apart. */
function storyFinder_(stories) {
  const byName = {}, exact = {};
  stories.forEach((s) => {
    (byName[s.name] = byName[s.name] || []).push(s);
    exact[storyLabel_(s)] = s;
    if (s.code) exact[s.name + ' [' + s.code + ']'] = s;
  });
  const only = (name) => (byName[name] && byName[name].length === 1 ? byName[name][0] : null);
  return (cell) => {
    const t = String(cell).trim(), at = t.indexOf(SEP);
    // People also type the code themselves: "3-18-92 name".
    const typed = t.match(/^(\d+(?:-\d+)+)[\s·:.|-]+(.+)$/);
    return exact[t] || only(t) || (at > 0 ? only(t.slice(at + SEP.length)) : null)
      || (typed ? exact[typed[1] + SEP + typed[2]] || only(typed[2]) : null);
  };
}
/** Labels of the stories that none of the sheet's names stands for. */
function newStories_(known, stories) {
  const clean = cleanStories_(stories), find = storyFinder_(clean), have = known.map(find);
  return clean.filter((s) => have.indexOf(s) < 0).map(storyLabel_);
}
/** Typed names whose label differs: [{ at, name }]. Formula cells follow the tab they read. */
function relabel_(values, formulas, stories) {
  const find = storyFinder_(cleanStories_(stories)), out = [];
  values.forEach((v, i) => {
    if (v === '' || formulas[i]) return;
    const s = find(v);
    if (s && storyLabel_(s) !== v) out.push({ at: i, name: storyLabel_(s) });
  });
  return out;
}

// ---------- formulas ----------
/** Google Sheets drops the workbook's own locks, so typing over a formula asks first (it can still be done). */
function warnOnFormulas_(ss) {
  const mark = 'บัญชีทีม: ช่องสูตร';
  ss.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach((p) => { if (p.getDescription() === mark) p.remove(); });
  const guard = (s, open) => {
    const p = s.protect().setDescription(mark).setWarningOnly(true);
    if (open.length) p.setUnprotectedRanges(open.map((a) => s.getRange(a)));
  };
  guard(ss.getSheetByName(TAB.month), []);
  guard(ss.getSheetByName(TAB.sum), ['B3']);
  roundTabs_(ss).forEach((s) => {
    const end = s.getMaxRows();
    guard(s, ['B4:C4', 'C5'].concat(['A', 'C', 'F', 'I', 'L'].map((c) => c + STORY_ROW + ':' + c + end)));
  });
}

// ---------- rounds ----------
function roundTabs_(ss) {
  return ss.getSheets().filter((s) => ROUND_TAB.test(s.getName()));
}
function hasEntries_(ss) {
  return roundTabs_(ss).some((s) => {
    if (s.getRange('B4').getValue() !== '' || s.getRange('C5').getValue() !== '') return true;
    const v = s.getRange(STORY_ROW, 1, s.getLastRow() - STORY_ROW + 1, TOTAL_COL).getValues();
    return v.some((r) => LATEST_COLS.some((c) => r[c - 1] !== ''));
  });
}
/** Formulas follow the settings date; only the tab names have to be renamed here. Two passes, as names can overlap. */
function setFirstRound_(ss, first) {
  const tabs = roundTabs_(ss);
  if (tabs.length !== ROUNDS) throw new Error('แท็บรอบไม่ครบ ' + ROUNDS + ' แท็บ ให้สร้างชีตใหม่จากเว็บ');
  // Noon UTC keeps the calendar date the same whatever the sheet's time zone is.
  ss.getSheetByName(TAB.cfg).getRange('B5').setFormula('=DATE(' + first.y + ',' + first.m + ',1)');
  tabs.forEach((s, i) => s.setName('~' + i));
  tabs.forEach((s, i) => s.setName(roundName_(addMonths_(first, i))));
}
function addMonths_(r, n) {
  const k = r.y * 12 + r.m - 1 + n;
  return { y: Math.floor(k / 12), m: (k % 12) + 1 };
}
/** From the 26th on, a date belongs to next month's round. */
function currentRound_(date) {
  const p = Utilities.formatDate(date, 'Asia/Bangkok', 'yyyy-M-d').split('-').map(Number);
  return addMonths_({ y: p[0], m: p[1] }, p[2] > 25 ? 1 : 0);
}
function roundName_(r) {
  return '25-' + ('0' + r.m).slice(-2) + '-' + (r.y + 543);
}
function parseMonth_(text) {
  const x = /^\s*(?:25\s*[-\/]\s*)?(\d{1,2})\s*[-\/]\s*(\d{4})\s*$/.exec(text);
  if (!x) return null;
  const m = Number(x[1]), y = Number(x[2]) > 2400 ? Number(x[2]) - 543 : Number(x[2]);
  return m >= 1 && m <= 12 && y >= 2020 && y <= 2100 ? { y: y, m: m } : null;
}

// ---------- plumbing ----------
function key_() {
  const key = PropertiesService.getDocumentProperties().getProperty('key');
  if (!key) throw new Error('ชีตนี้ยังไม่ได้เชื่อม กดเมนู บัญชีทีม → เชื่อมกับเว็บ');
  return key;
}
function call_(fn, args) {
  const res = UrlFetchApp.fetch(SITE_URL + '/rest/v1/rpc/' + fn, {
    method: 'post', contentType: 'application/json', headers: { apikey: SITE_KEY }, payload: JSON.stringify(args), muteHttpExceptions: true,
  });
  let body = null;
  try { body = JSON.parse(res.getContentText()); } catch (e) { /* not JSON: handled below */ }
  if (res.getResponseCode() >= 300) throw new Error((body && body.message) || 'เว็บตอบกลับผิดปกติ (' + res.getResponseCode() + ')');
  return body;
}
function status_(text) {
  SpreadsheetApp.getActive().getSheetByName(TAB.cfg).getRange('E4').setValue(text);
}
function removeTriggers_() {
  ScriptApp.getProjectTriggers().forEach((t) => { if (t.getHandlerFunction() === 'autoSend') ScriptApp.deleteTrigger(t); });
}
