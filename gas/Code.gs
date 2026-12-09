/**
 * 실적 비교 대시보드 서버 (Google Apps Script — 시트에 붙은 스크립트)
 *
 * 시트 탭(없으면 처음 쓸 때 만든다): USERS · DATA · UPLOADS · ACCESS
 * 스크립트 속성(Script Properties):
 *   AUTH_SECRET  토큰 서명 키(없으면 자동 생성, 화면·로그에 절대 내보내지 않음)
 *   SETUP_CODE   첫 관리자 만들 때 쓰는 1회용 코드(사용자가 직접 넣음, 쓰면 지워짐)
 *   SETTINGS     화면 설정 JSON(예: 우리 회사 이름)
 * 배포: 웹앱 · 실행 = 나 · 액세스 = 모든 사용자
 * 요청: POST text/plain JSON {action, ...}  (GET은 ping만)
 */
var TOKEN_HOURS = 12;
var LOCK_MAX = 5;
var LOCK_SECONDS = 600;
var MIN_PW = 8;
var HASH_ROUNDS = 1000;
var CHUNK = 40000;
var MAX_JSON = 2000000;
var ROLES = ['admin', 'uploader', 'viewer'];
var SHEET = { users: 'USERS', data: 'DATA', uploads: 'UPLOADS', access: 'ACCESS' };
var HEADERS = {
  USERS: ['email', 'name', 'role', 'status', 'salt', 'hash', 'must_change', 'created_at', 'last_login'],
  DATA: ['kind', 'period', 'part', 'chunk', 'uploaded_at', 'uploaded_by', 'file_name'],
  UPLOADS: ['at', 'email', 'kind', 'period', 'file_name', 'warnings', 'bytes'],
  ACCESS: ['at', 'email', 'action'],
};
var EMAIL_RE = /^[A-Za-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$/;
var CHUNK_MARK = 'J'; // 데이터 조각 앞에 붙여 시트가 수식·숫자로 읽지 않게 한다(읽을 때 뗌)

var ACTIONS = {
  ping: ping_,
  setup: setup_,
  login: login_,
  me: me_,
  change_password: changePassword_,
  get_data: getData_,
  save_data: saveData_,
  save_settings: saveSettings_,
  users_list: usersList_,
  users_upsert: usersUpsert_,
  users_reset: usersReset_,
};

function doGet() {
  return out_(route_({ action: 'ping' }));
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, error: 'bad_request' });
  }
  return out_(route_(req || {}));
}

function route_(req) {
  var fn = Object.prototype.hasOwnProperty.call(ACTIONS, String(req.action || '')) ? ACTIONS[req.action] : null;
  if (!fn) return { ok: false, error: 'bad_request', message: 'unknown action' };
  try {
    return fn(req);
  } catch (err) {
    console.error(String((err && err.stack) || err));
    return { ok: false, error: 'server_error' };
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- 공통 ----------
function now_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
}

function time_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  return String(v == null ? '' : v);
}

// 사람이 넣는 글자(이름·파일명): 앞의 =,+,-,@ 를 지워 시트가 수식으로 읽지 않게 한다
function clean_(s, max) {
  return String(s == null ? '' : s).replace(/^[\s=+\-@]+/, '').trim().slice(0, max || 100);
}

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function readSheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS[name].length).getValues();
}

function writeSheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    sh = ss_().insertSheet(name);
    sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), HEADERS[name].length).setNumberFormat('@');
  }
  return sh;
}

function ensureRows_(sh, lastRowNeeded) {
  if (lastRowNeeded > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), lastRowNeeded - sh.getMaxRows() + 100);
}

// 모든 칸을 '일반 텍스트' 서식으로 쓴다(날짜·숫자 자동 변환 막기)
function appendRows_(name, rows) {
  if (!rows.length) return;
  var sh = writeSheet_(name);
  var start = sh.getLastRow() + 1;
  ensureRows_(sh, start + rows.length - 1);
  var range = sh.getRange(start, 1, rows.length, rows[0].length);
  range.setNumberFormat('@');
  range.setValues(rows.map(function (r) { return r.map(function (v) { return String(v == null ? '' : v); }); }));
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function safeEq_(a, b) {
  a = String(a);
  b = String(b);
  if (a.length !== b.length) return false;
  var x = 0;
  for (var i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

function bestEffort_(fn) {
  try { fn(); } catch (err) { console.warn('기록 실패(무시): ' + String((err && err.message) || err)); }
}

// ---------- 비밀번호·토큰·잠금 ----------
// 비밀번호 해시: salt를 키로 HMAC-SHA256을 1,000번 → 16진수(시트에서 안전한 글자만)
function hashPw_(pw, salt) {
  var key = Utilities.newBlob(salt).getBytes();
  var pwb = Utilities.newBlob(pw).getBytes();
  var h = Utilities.computeHmacSha256Signature(pwb, key);
  for (var i = 1; i < HASH_ROUNDS; i++) h = Utilities.computeHmacSha256Signature(h.concat(pwb), key);
  return h.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function secret_() {
  var p = PropertiesService.getScriptProperties();
  var s = p.getProperty('AUTH_SECRET');
  if (!s) {
    s = Utilities.getUuid() + Utilities.getUuid();
    p.setProperty('AUTH_SECRET', s);
  }
  return s;
}

function sign_(email) {
  var payload = Utilities.base64EncodeWebSafe(JSON.stringify({ email: email, exp: Date.now() + TOKEN_HOURS * 3600 * 1000 }), Utilities.Charset.UTF_8);
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
  return payload + '.' + sig;
}

function verify_(token) {
  var t = String(token || '');
  var i = t.indexOf('.');
  if (i < 1) return null;
  var p = t.slice(0, i);
  var good = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p, secret_()));
  if (!safeEq_(t.slice(i + 1), good)) return null;
  var payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(p)).getDataAsString('UTF-8'));
  } catch (err) {
    return null;
  }
  if (!payload || !payload.exp || payload.exp < Date.now()) return null;
  return payload;
}

function lockKey_(k) {
  return 'lf:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, k)).slice(0, 40);
}

function isLocked_(k) {
  return Number(CacheService.getScriptCache().get(lockKey_(k)) || 0) >= LOCK_MAX;
}

function addFail_(k) {
  var c = CacheService.getScriptCache();
  var key = lockKey_(k);
  var n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), LOCK_SECONDS);
  return n;
}

function clearFail_(k) {
  CacheService.getScriptCache().remove(lockKey_(k));
}

// ---------- 계정 ----------
function readUsers_() {
  return readSheet_(SHEET.users)
    .map(function (r, i) {
      return {
        row: i + 2,
        email: String(r[0]).trim().toLowerCase(),
        name: String(r[1]),
        role: String(r[2]),
        status: String(r[3] || 'active'),
        salt: String(r[4]),
        hash: String(r[5]),
        mustChange: r[6] === true || String(r[6]).toUpperCase() === 'TRUE',
        createdAt: time_(r[7]),
        lastLogin: time_(r[8]),
      };
    })
    .filter(function (u) { return u.email; });
}

function findUser_(email) {
  var list = readUsers_();
  for (var i = 0; i < list.length; i++) if (list[i].email === email) return list[i];
  return null;
}

function userRow_(u) {
  return [u.email, u.name, u.role, u.status, u.salt, u.hash, u.mustChange ? 'TRUE' : 'FALSE', u.createdAt, u.lastLogin];
}

function writeUser_(u) {
  var sh = writeSheet_(SHEET.users);
  var row = u.row || sh.getLastRow() + 1;
  ensureRows_(sh, row);
  var range = sh.getRange(row, 1, 1, HEADERS.USERS.length);
  range.setNumberFormat('@');
  range.setValues([userRow_(u).map(function (v) { return String(v == null ? '' : v); })]);
  u.row = row;
}

function publicUser_(u) {
  return { email: u.email, name: u.name, role: u.role, status: u.status, mustChange: !!u.mustChange, lastLogin: u.lastLogin || '' };
}

function auth_(req, roles) {
  var p = verify_(req.token);
  if (!p) return { err: { ok: false, error: 'unauthorized' } };
  var u = findUser_(String(p.email || ''));
  if (!u || u.status !== 'active') return { err: { ok: false, error: 'unauthorized' } };
  if (roles && roles.indexOf(u.role) < 0) return { err: { ok: false, error: 'forbidden' } };
  return { user: u };
}

function hasAdmin_() {
  return readUsers_().some(function (u) { return u.role === 'admin'; });
}

// ---------- 동작 ----------
function ping_() {
  return { ok: true, needsSetup: !hasAdmin_() };
}

function setup_(req) {
  return withLock_(function () {
    var props = PropertiesService.getScriptProperties();
    var code = props.getProperty('SETUP_CODE');
    if (hasAdmin_() || !code) return { ok: false, error: 'setup_closed' };
    if (isLocked_('setup')) return { ok: false, error: 'locked' };
    if (!safeEq_(String(req.code || ''), code)) {
      addFail_('setup');
      return { ok: false, error: 'bad_code' };
    }
    var email = String(req.email || '').trim().toLowerCase();
    var name = clean_(req.name, 60);
    var pw = String(req.password || '');
    if (!EMAIL_RE.test(email) || !name) return { ok: false, error: 'bad_request' };
    if (pw.length < MIN_PW) return { ok: false, error: 'weak_password' };
    var salt = Utilities.getUuid();
    var u = { email: email, name: name, role: 'admin', status: 'active', salt: salt, hash: hashPw_(pw, salt), mustChange: false, createdAt: now_(), lastLogin: now_() };
    writeUser_(u);
    props.deleteProperty('SETUP_CODE');
    return { ok: true, token: sign_(email), user: publicUser_(u) };
  });
}

function login_(req) {
  var email = String(req.email || '').trim().toLowerCase();
  var pw = String(req.password || '');
  var key = 'login:' + email;
  if (isLocked_(key)) return { ok: false, error: 'locked' };
  var u = findUser_(email);
  if (!u || hashPw_(pw, u.salt) !== u.hash) {
    var n = addFail_(key);
    return { ok: false, error: n >= LOCK_MAX ? 'locked' : 'bad_login' };
  }
  if (u.status !== 'active') return { ok: false, error: 'disabled' };
  clearFail_(key);
  u.lastLogin = now_();
  bestEffort_(function () { writeUser_(u); });
  bestEffort_(function () { appendRows_(SHEET.access, [[now_(), email, 'login']]); });
  return { ok: true, token: sign_(email), user: publicUser_(u) };
}

function me_(req) {
  var a = auth_(req);
  if (a.err) return a.err;
  return { ok: true, user: publicUser_(a.user) };
}

function changePassword_(req) {
  var a = auth_(req);
  if (a.err) return a.err;
  return withLock_(function () {
    var u = findUser_(a.user.email);
    var oldPw = String(req.oldPassword || '');
    var newPw = String(req.newPassword || '');
    if (hashPw_(oldPw, u.salt) !== u.hash) return { ok: false, error: 'bad_login' };
    if (newPw.length < MIN_PW) return { ok: false, error: 'weak_password' };
    if (newPw === oldPw) return { ok: false, error: 'same_password' };
    u.salt = Utilities.getUuid();
    u.hash = hashPw_(newPw, u.salt);
    u.mustChange = false;
    writeUser_(u);
    return { ok: true, token: sign_(u.email), user: publicUser_(u) };
  });
}

function readStore_(kind) {
  var byPeriod = {};
  readSheet_(SHEET.data).forEach(function (r) {
    if (String(r[0]) !== kind) return;
    var p = String(r[1]);
    if (!byPeriod[p]) byPeriod[p] = { parts: [], meta: null };
    var chunk = String(r[3]);
    byPeriod[p].parts[Number(r[2])] = chunk.charAt(0) === CHUNK_MARK ? chunk.slice(1) : chunk;
    byPeriod[p].meta = { period: p, uploadedAt: time_(r[4]), uploadedBy: String(r[5]), fileName: String(r[6]) };
  });
  return byPeriod;
}

function getSettings_() {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty('SETTINGS') || '{}');
  } catch (err) {
    return {};
  }
}

function getData_(req) {
  var a = auth_(req);
  if (a.err) return a.err;
  var kind = String(req.kind || 'collected');
  var store = readStore_(kind);
  var periods = Object.keys(store).sort().reverse();
  var want = String(req.period || '') || periods[0] || '';
  var item = want ? store[want] : null;
  return {
    ok: true,
    data: item ? JSON.parse(item.parts.join('')) : null,
    periods: periods,
    meta: item ? item.meta : null,
    settings: getSettings_(),
    user: publicUser_(a.user),
  };
}

function saveData_(req) {
  var a = auth_(req, ['admin', 'uploader']);
  if (a.err) return a.err;
  var kind = String(req.kind || '');
  var period = String(req.period || '');
  var data = req.data;
  if (kind !== 'collected' || !/^\d{4}-\d{2}$/.test(period) || !data || typeof data !== 'object' || data.kind !== kind || data.period !== period) {
    return { ok: false, error: 'bad_request' };
  }
  var json = JSON.stringify(data);
  if (json.length > MAX_JSON) return { ok: false, error: 'bad_request', message: '자료가 너무 큽니다' };
  var fileName = clean_(req.fileName, 200);
  try {
    return withLock_(function () {
      var sh = writeSheet_(SHEET.data);
      var values = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
      for (var i = values.length - 1; i >= 0; i--) {
        if (String(values[i][0]) === kind && String(values[i][1]) === period) sh.deleteRow(i + 2);
      }
      var at = now_();
      var rows = [];
      for (var j = 0, part = 0; j < json.length; j += CHUNK, part++) {
        rows.push([kind, period, part, CHUNK_MARK + json.slice(j, j + CHUNK), at, a.user.name, fileName]);
      }
      appendRows_(SHEET.data, rows);
      appendRows_(SHEET.uploads, [[at, a.user.email, kind, period, fileName, (data.warnings || []).length, json.length]]);
      return { ok: true };
    });
  } catch (err) {
    console.error(String((err && err.stack) || err));
    return { ok: false, error: 'save_failed' };
  }
}

function saveSettings_(req) {
  var a = auth_(req, ['admin', 'uploader']);
  if (a.err) return a.err;
  var incoming = req.settings || {};
  var cur = getSettings_();
  if (Object.prototype.hasOwnProperty.call(incoming, 'ownCompany')) cur.ownCompany = String(incoming.ownCompany).slice(0, 100);
  PropertiesService.getScriptProperties().setProperty('SETTINGS', JSON.stringify(cur));
  return { ok: true, settings: cur };
}

function usersList_(req) {
  var a = auth_(req, ['admin']);
  if (a.err) return a.err;
  var list = readUsers_().map(publicUser_);
  list.sort(function (x, y) { return x.email < y.email ? -1 : x.email > y.email ? 1 : 0; });
  return { ok: true, users: list };
}

function usersUpsert_(req) {
  var a = auth_(req, ['admin']);
  if (a.err) return a.err;
  var x = req.user || {};
  var email = String(x.email || '').trim().toLowerCase();
  var name = clean_(x.name, 60);
  var role = String(x.role || '');
  var status = String(x.status || 'active');
  if (!EMAIL_RE.test(email) || ROLES.indexOf(role) < 0 || (status !== 'active' && status !== 'disabled')) {
    return { ok: false, error: 'bad_request' };
  }
  return withLock_(function () {
    var u = findUser_(email);
    if (email === a.user.email && u && (role !== u.role || status !== u.status)) return { ok: false, error: 'self_change' };
    if (u) {
      u.role = role;
      u.status = status;
      if (name) u.name = name;
    } else {
      var tmp = String(req.tempPassword || '');
      if (!name) return { ok: false, error: 'bad_request' };
      if (tmp.length < MIN_PW) return { ok: false, error: 'weak_password' };
      var salt = Utilities.getUuid();
      u = { email: email, name: name, role: role, status: status, salt: salt, hash: hashPw_(tmp, salt), mustChange: true, createdAt: now_(), lastLogin: '' };
    }
    writeUser_(u);
    return { ok: true };
  });
}

function usersReset_(req) {
  var a = auth_(req, ['admin']);
  if (a.err) return a.err;
  var email = String(req.email || '').trim().toLowerCase();
  var tmp = String(req.tempPassword || '');
  return withLock_(function () {
    var u = findUser_(email);
    if (!u) return { ok: false, error: 'not_found' };
    if (tmp.length < MIN_PW) return { ok: false, error: 'weak_password' };
    u.salt = Utilities.getUuid();
    u.hash = hashPw_(tmp, u.salt);
    u.mustChange = true;
    writeUser_(u);
    clearFail_('login:' + email);
    return { ok: true };
  });
}
