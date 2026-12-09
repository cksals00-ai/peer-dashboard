// Apps Script 서버(gas/Code.gs)를 가짜 구글 서비스 위에서 돌려 보는 시험.
//   node --test tests/node/test_gas.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import crypto from 'node:crypto';

const CODE = await readFile(new URL('../../gas/Code.gs', import.meta.url), 'utf8');
const signed = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const bytes = (v) => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map((b) => (b + 256) % 256)));

function makeEnv() {
  const env = { failWrites: false, offset: 0, props: new Map(), cache: new Map(), sheets: new Map(), logs: [] };
  const guard = () => { if (env.failWrites) throw new Error('드라이브 용량 초과(시험)'); };
  function makeSheet() {
    const rows = [];
    let maxRows = 1000;
    return {
      rows,
      getLastRow: () => rows.length,
      getMaxRows: () => maxRows,
      insertRowsAfter: (after, n) => { guard(); maxRows += n; },
      setFrozenRows: () => {},
      deleteRow: (r) => { guard(); rows.splice(r - 1, 1); },
      getRange(r, c, nr = 1, nc = 1) {
        if (r + nr - 1 > maxRows) throw new Error('범위가 시트를 벗어남');
        const range = {
          setNumberFormat: () => range,
          setValues(vals) {
            guard();
            for (let i = 0; i < nr; i++) {
              const row = rows[r - 1 + i] || (rows[r - 1 + i] = []);
              for (let j = 0; j < nc; j++) row[c - 1 + j] = String(vals[i][j]);
            }
          },
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((rows[r - 1 + i] || [])[c - 1 + j] ?? ''))),
        };
        return range;
      },
    };
  }
  class FakeDate extends Date {
    static now() { return Date.now() + env.offset; }
  }
  const ctx = {
    Date: FakeDate,
    console: { error: (m) => env.logs.push(String(m)), warn: (m) => env.logs.push(String(m)), log: () => {} },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      DigestAlgorithm: { SHA_256: 'sha256' },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' '),
      newBlob: (data) => ({ getBytes: () => signed(bytes(data)), getDataAsString: () => bytes(data).toString('utf8') }),
      computeHmacSha256Signature: (value, key) => signed(crypto.createHmac('sha256', bytes(key)).update(bytes(value)).digest()),
      computeDigest: (alg, value) => signed(crypto.createHash('sha256').update(bytes(value)).digest()),
      base64Encode: (v) => bytes(v).toString('base64'),
      base64EncodeWebSafe: (v) => bytes(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: (s) => signed(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => env.sheets.get(n) || null,
        insertSheet: (n) => { guard(); const s = makeSheet(); env.sheets.set(n, s); return s; },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (env.props.has(k) ? env.props.get(k) : null),
        setProperty: (k, v) => { env.props.set(k, String(v)); },
        deleteProperty: (k) => { env.props.delete(k); },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const e = env.cache.get(k); return e && e.exp > Date.now() + env.offset ? e.v : null; },
        put: (k, v, sec) => { env.cache.set(k, { v, exp: Date.now() + env.offset + sec * 1000 }); },
        remove: (k) => { env.cache.delete(k); },
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  env.responses = [];
  env.post = (body) => {
    const r = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).s);
    env.responses.push(JSON.stringify(r));
    return r;
  };
  env.get = () => JSON.parse(ctx.doGet().s);
  return env;
}

const ADMIN = { email: 'admin@test.local', name: '관리자', password: 'admin-pass-1234' };
const VIEWER = { email: 'viewer@test.local', name: '보기', temp: 'temp-pass-1234', password: 'viewer-pass-5678' };

function ready() {
  const env = makeEnv();
  env.props.set('SETUP_CODE', 'one-time-code-xyz');
  const r = env.post({ action: 'setup', code: 'one-time-code-xyz', ...ADMIN });
  assert.equal(r.ok, true);
  env.admin = r.token;
  return env;
}

test('처음 설정: 코드가 없거나 틀리면 막고, 맞으면 관리자를 만든 뒤 닫힌다', () => {
  const env = makeEnv();
  assert.deepEqual(env.get(), { ok: true, needsSetup: true });
  assert.equal(env.post({ action: 'setup', code: 'x', ...ADMIN }).error, 'setup_closed');
  env.props.set('SETUP_CODE', 'one-time-code-xyz');
  assert.equal(env.post({ action: 'setup', code: 'wrong', ...ADMIN }).error, 'bad_code');
  assert.equal(env.post({ action: 'setup', code: 'one-time-code-xyz', ...ADMIN, password: 'short' }).error, 'weak_password');
  const r = env.post({ action: 'setup', code: 'one-time-code-xyz', ...ADMIN });
  assert.equal(r.ok, true);
  assert.equal(r.user.role, 'admin');
  assert.equal(env.props.has('SETUP_CODE'), false);
  assert.equal(env.post({ action: 'ping' }).needsSetup, false);
  assert.equal(env.post({ action: 'setup', code: 'one-time-code-xyz', ...ADMIN }).error, 'setup_closed');
});

test('설정 코드도 5번 틀리면 잠긴다', () => {
  const env = makeEnv();
  env.props.set('SETUP_CODE', 'one-time-code-xyz');
  for (let i = 0; i < 5; i++) env.post({ action: 'setup', code: `w${i}`, ...ADMIN });
  assert.equal(env.post({ action: 'setup', code: 'one-time-code-xyz', ...ADMIN }).error, 'locked');
});

test('계정: 만들기 → 임시 비밀번호 로그인 → 바꾸기 → 권한 막힘', () => {
  const env = ready();
  assert.equal(env.post({ action: 'users_upsert', token: env.admin, user: { email: VIEWER.email, name: VIEWER.name, role: 'viewer', status: 'active' }, tempPassword: 'short' }).error, 'weak_password');
  assert.equal(env.post({ action: 'users_upsert', token: env.admin, user: { email: VIEWER.email, name: VIEWER.name, role: 'viewer', status: 'active' }, tempPassword: VIEWER.temp }).ok, true);
  const l = env.post({ action: 'login', email: VIEWER.email, password: VIEWER.temp });
  assert.equal(l.ok, true);
  assert.equal(l.user.mustChange, true);
  assert.equal(env.post({ action: 'change_password', token: l.token, oldPassword: 'x', newPassword: VIEWER.password }).error, 'bad_login');
  assert.equal(env.post({ action: 'change_password', token: l.token, oldPassword: VIEWER.temp, newPassword: VIEWER.temp }).error, 'same_password');
  const c = env.post({ action: 'change_password', token: l.token, oldPassword: VIEWER.temp, newPassword: VIEWER.password });
  assert.equal(c.ok, true);
  assert.equal(c.user.mustChange, false);
  const v = env.post({ action: 'login', email: VIEWER.email, password: VIEWER.password }).token;
  assert.equal(env.post({ action: 'save_data', token: v, kind: 'collected', period: '2026-11', data: { kind: 'collected', period: '2026-11' } }).error, 'forbidden');
  assert.equal(env.post({ action: 'users_list', token: v }).error, 'forbidden');
  assert.equal(env.post({ action: 'save_settings', token: v, settings: { ownCompany: 'x' } }).error, 'forbidden');
  const list = env.post({ action: 'users_list', token: env.admin });
  assert.deepEqual(list.users.map((u) => u.email), [ADMIN.email, VIEWER.email]);
  assert.ok(list.users.every((u) => !('hash' in u) && !('salt' in u)));
});

test('로그인 잠금: 5번째 틀리면 잠기고 맞는 비밀번호도 막힘, 관리자 초기화로 풀림', () => {
  const env = ready();
  env.post({ action: 'users_upsert', token: env.admin, user: { email: VIEWER.email, name: VIEWER.name, role: 'viewer', status: 'active' }, tempPassword: VIEWER.temp });
  const res = [];
  for (let i = 0; i < 5; i++) res.push(env.post({ action: 'login', email: VIEWER.email, password: `bad-${i}` }).error);
  assert.deepEqual(res, ['bad_login', 'bad_login', 'bad_login', 'bad_login', 'locked']);
  assert.equal(env.post({ action: 'login', email: VIEWER.email, password: VIEWER.temp }).error, 'locked');
  assert.equal(env.post({ action: 'login', email: 'nobody@test.local', password: 'whatever-123' }).error, 'bad_login');
  assert.equal(env.post({ action: 'users_reset', token: env.admin, email: VIEWER.email, tempPassword: 'temp-pass-9999' }).ok, true);
  assert.equal(env.post({ action: 'login', email: VIEWER.email, password: 'temp-pass-9999' }).ok, true);
  env.offset = 11 * 60 * 1000; // 10분 지나면 잠금 풀림
  for (let i = 0; i < 4; i++) env.post({ action: 'login', email: ADMIN.email, password: `bad-${i}` });
  assert.equal(env.post({ action: 'login', email: ADMIN.email, password: ADMIN.password }).ok, true);
});

test('토큰: 위조·만료·중지된 계정은 unauthorized', () => {
  const env = ready();
  const [p, s] = env.admin.split('.');
  assert.equal(env.post({ action: 'me', token: `${p}.${s.slice(0, -2)}xx` }).error, 'unauthorized');
  const forged = Buffer.from(JSON.stringify({ email: ADMIN.email, exp: Date.now() + 9e9 })).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  assert.equal(env.post({ action: 'me', token: `${forged}.${s}` }).error, 'unauthorized');
  assert.equal(env.post({ action: 'get_data', kind: 'collected' }).error, 'unauthorized');
  env.post({ action: 'users_upsert', token: env.admin, user: { email: VIEWER.email, name: VIEWER.name, role: 'viewer', status: 'active' }, tempPassword: VIEWER.temp });
  const v = env.post({ action: 'login', email: VIEWER.email, password: VIEWER.temp }).token;
  assert.equal(env.post({ action: 'users_upsert', token: env.admin, user: { email: VIEWER.email, name: VIEWER.name, role: 'viewer', status: 'disabled' } }).ok, true);
  assert.equal(env.post({ action: 'me', token: v }).error, 'unauthorized');
  assert.equal(env.post({ action: 'login', email: VIEWER.email, password: VIEWER.temp }).error, 'disabled');
  assert.equal(env.post({ action: 'users_upsert', token: env.admin, user: { email: ADMIN.email, name: ADMIN.name, role: 'viewer', status: 'active' } }).error, 'self_change');
  env.offset = 13 * 3600 * 1000; // 12시간 지나면 만료
  assert.equal(env.post({ action: 'me', token: env.admin }).error, 'unauthorized');
});

test('데이터: 조각 저장·같은 기준월 덮어쓰기·최근 기준월·설정', () => {
  const env = ready();
  const big = { kind: 'collected', schema: 1, period: '2026-11', note: '=SUM(A1)', filler: '-'.repeat(95000), warnings: [{ code: 'X' }] };
  assert.equal(env.post({ action: 'save_data', token: env.admin, kind: 'collected', period: '2026-11', data: big, fileName: '=evil.xlsx' }).ok, true);
  const dataSheet = env.sheets.get('DATA');
  assert.equal(dataSheet.rows.length, 1 + 3);
  assert.ok(dataSheet.rows.slice(1).every((r) => r[3].startsWith('J')));
  assert.ok(dataSheet.rows.slice(1).every((r) => r[6] === 'evil.xlsx'));
  let g = env.post({ action: 'get_data', token: env.admin, kind: 'collected' });
  assert.deepEqual(g.data, big);
  assert.deepEqual(g.periods, ['2026-11']);
  assert.equal(g.meta.fileName, 'evil.xlsx');
  assert.equal(env.post({ action: 'save_data', token: env.admin, kind: 'collected', period: '2026-11', data: { ...big, filler: 'a' } }).ok, true);
  assert.equal(dataSheet.rows.length, 1 + 1);
  const oct = { kind: 'collected', period: '2026-10', schema: 1, warnings: [] };
  env.post({ action: 'save_data', token: env.admin, kind: 'collected', period: '2026-10', data: oct });
  g = env.post({ action: 'get_data', token: env.admin, kind: 'collected' });
  assert.deepEqual(g.periods, ['2026-11', '2026-10']);
  assert.equal(g.data.period, '2026-11');
  assert.equal(env.post({ action: 'get_data', token: env.admin, kind: 'collected', period: '2026-10' }).data.period, '2026-10');
  assert.equal(env.post({ action: 'save_data', token: env.admin, kind: 'collected', period: '2026-12', data: oct }).error, 'bad_request');
  assert.deepEqual(env.post({ action: 'save_settings', token: env.admin, settings: { ownCompany: '우리회사' } }).settings, { ownCompany: '우리회사' });
  assert.equal(env.post({ action: 'get_data', token: env.admin, kind: 'collected' }).settings.ownCompany, '우리회사');
  assert.equal(env.sheets.get('UPLOADS').rows.length, 1 + 3);
});

test('드라이브가 꽉 차도 로그인·보기는 되고, 저장만 save_failed', () => {
  const env = ready();
  env.post({ action: 'save_data', token: env.admin, kind: 'collected', period: '2026-11', data: { kind: 'collected', period: '2026-11', warnings: [] } });
  env.failWrites = true;
  const l = env.post({ action: 'login', email: ADMIN.email, password: ADMIN.password });
  assert.equal(l.ok, true);
  assert.equal(env.post({ action: 'get_data', token: l.token, kind: 'collected' }).data.period, '2026-11');
  assert.equal(env.post({ action: 'save_data', token: l.token, kind: 'collected', period: '2026-11', data: { kind: 'collected', period: '2026-11' } }).error, 'save_failed');
});

test('이름의 수식 글자 제거, 모르는 동작, 비밀값이 응답에 안 나옴', () => {
  const env = ready();
  env.post({ action: 'users_upsert', token: env.admin, user: { email: 'x@test.local', name: '=HYPERLINK("a")', role: 'viewer', status: 'active' }, tempPassword: VIEWER.temp });
  const u = env.post({ action: 'users_list', token: env.admin }).users.find((x) => x.email === 'x@test.local');
  assert.equal(u.name, 'HYPERLINK("a")');
  assert.equal(env.post({ action: 'users_upsert', token: env.admin, user: { email: '=x@test.local', name: 'n', role: 'viewer', status: 'active' }, tempPassword: VIEWER.temp }).error, 'bad_request');
  assert.equal(env.post({ action: 'hashPw_' }).error, 'bad_request');
  assert.equal(env.post({ action: 'toString' }).error, 'bad_request');
  const secret = env.props.get('AUTH_SECRET');
  assert.ok(secret && secret.length > 30);
  assert.ok(env.responses.every((r) => !r.includes(secret) && !r.includes('one-time-code-xyz')));
});
