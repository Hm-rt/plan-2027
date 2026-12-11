/**
 * خطتي 2027 — مخزن البيانات على Google Sheets
 * الشيت للتخزين فقط، وكل العمل يتم من المنصة.
 *
 * 1) غيّر SECRET_KEY إلى كلمة سر طويلة من عندك.
 * 2) شغّل الدالة setup مرة واحدة لإنشاء الأوراق ومنح الصلاحيات.
 * 3) انشر المشروع كـ Web App (التفاصيل في ملف الإعداد).
 */
const SECRET_KEY = 'غيّر-هذه-الكلمة-إلى-مفتاح-طويل';

const HEADERS = {
  Items: ['id', 'type', 'name', 'pillar', 'status', 'frequency', 'minimum', 'start', 'end', 'done_definition', 'kind', 'target', 'unit', 'current', 'milestones', 'created_at'],
  Checkins: ['item_id', 'date'],
};

function setup() {
  sheet_('Items');
  sheet_('Checkins');
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== SECRET_KEY) return json_({ ok: false, error: 'unauthorized' });
  return json_({ ok: true, items: rows_('Items'), checkins: rows_('Checkins') });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  if (body.key !== SECRET_KEY) return json_({ ok: false, error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (body.action === 'upsert') upsert_(body.item);
    else if (body.action === 'checkin_add') addCheckin_(body.item_id, body.date);
    else if (body.action === 'checkin_remove') removeCheckin_(body.item_id, body.date);
    else return json_({ ok: false, error: 'unknown_action' });
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- helpers ---------- */

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const h = HEADERS[name];
    sh.getRange(1, 1, sh.getMaxRows(), h.length).setNumberFormat('@'); // plain text: dates stay as YYYY-MM-DD
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function fmt_(v) {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : v;
}

function rows_(name) {
  const values = sheet_(name).getDataRange().getValues();
  const head = values.shift() || [];
  return values
    .filter(r => r.some(c => c !== ''))
    .map(r => { const o = {}; head.forEach((k, i) => { o[k] = fmt_(r[i]); }); return o; });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function findRow_(sh, match) {
  const last = sh.getLastRow();
  if (last < 2) return -1;
  const data = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  for (let i = data.length - 1; i >= 0; i--) if (match(data[i].map(fmt_))) return i + 2;
  return -1;
}

function upsert_(item) {
  if (!item || !item.id) throw new Error('missing id');
  const sh = sheet_('Items');
  const row = HEADERS.Items.map(k => (item[k] === undefined || item[k] === null ? '' : String(item[k])));
  const r = findRow_(sh, d => String(d[0]) === String(item.id));
  if (r > 0) sh.getRange(r, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}

function addCheckin_(itemId, date) {
  const sh = sheet_('Checkins');
  if (findRow_(sh, d => String(d[0]) === String(itemId) && String(d[1]) === String(date)) > 0) return;
  sh.appendRow([String(itemId), String(date)]);
}

function removeCheckin_(itemId, date) {
  const sh = sheet_('Checkins');
  const r = findRow_(sh, d => String(d[0]) === String(itemId) && String(d[1]) === String(date));
  if (r > 0) sh.deleteRow(r);
}
