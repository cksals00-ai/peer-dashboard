// 작은 xlsx 리더 (브라우저·node 공용, 외부 라이브러리 없음).
// zip 해제는 DecompressionStream('deflate-raw'), XML은 정규식으로 읽는다(엑셀이 만든 정형 XML 전제).
// 결과: { sheetNames: [...], sheets: { [이름]: { state, cells: { 'A1': { t, v } } } } }
//   t: 'n' 숫자 · 's' 문자 · 'b' 참/거짓 · 'e' 오류(#DIV/0! 등) · 'd' 날짜 문자열

const td = new TextDecoder('utf-8');
const MAX_ENTRY_BYTES = 50 * 1024 * 1024; // zip 폭탄 방지

export async function readWorkbook(buffer) {
  const zip = openZip(buffer);
  const text = async (path) => {
    const bytes = await zip.read(path);
    return bytes ? td.decode(bytes) : null;
  };
  const wbXml = await text('xl/workbook.xml');
  if (!wbXml) throw new Error('엑셀(xlsx) 파일이 아닙니다');
  const rels = parseRels((await text('xl/_rels/workbook.xml.rels')) || '');
  const shared = parseSharedStrings((await text('xl/sharedStrings.xml')) || '');

  const sheetNames = [];
  const sheets = {};
  for (const m of wbXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    const target = rels[a['r:id']];
    if (!a.name || !target) continue;
    const xml = await text(resolveTarget(target));
    if (xml == null) continue;
    sheetNames.push(a.name);
    sheets[a.name] = { state: a.state || 'visible', cells: parseSheet(xml, shared) };
  }
  return { sheetNames, sheets };
}

// 칸 값 꺼내기: 숫자·문자·참거짓은 값, 오류·빈 칸은 null
export function val(sheet, ref) {
  const c = sheet && sheet.cells[ref];
  if (!c || c.t === 'e') return null;
  return c.v;
}

// 칸 원본(종류 포함)
export function cell(sheet, ref) {
  return (sheet && sheet.cells[ref]) || null;
}

export function colToNum(col) {
  let n = 0;
  for (const ch of col.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function numToCol(n) {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function ref(col, row) {
  return (typeof col === 'number' ? numToCol(col) : col) + row;
}

// ---------- zip ----------
function openZip(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀(xlsx) 파일이 아닙니다');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('엑셀 파일이 손상됐습니다(zip 목록)');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!name.endsWith('/')) entries.set(name, { method, csize, usize, lho });
  }
  return {
    async read(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (e.usize > MAX_ENTRY_BYTES) throw new Error('엑셀 안의 내용이 너무 큽니다');
      if (dv.getUint32(e.lho, true) !== 0x04034b50) throw new Error('엑셀 파일이 손상됐습니다(zip 항목)');
      const start = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
      const data = u8.subarray(start, start + e.csize);
      if (e.method === 0) return data.slice();
      if (e.method === 8) return inflateRaw(data);
      throw new Error('지원하지 않는 압축 방식입니다');
    },
  };
}

async function inflateRaw(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---------- xml ----------
function attrs(s) {
  const out = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = decodeXml(m[2]);
  return out;
}

// XML 규칙: 글자 그대로의 CRLF·CR은 LF로 바꾼 뒤 &#13; 같은 표기를 푼다
function decodeXml(s) {
  return s.replace(/\r\n?/g, '\n').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, g) => {
    if (g[0] === '#') {
      const code = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return String.fromCodePoint(code);
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[g];
  });
}

// 엑셀 문자열 안의 _x000D_ 같은 표기 풀기
function unescapeX(s) {
  return s.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
}

function textOf(fragment) {
  const noPhonetic = fragment.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let s = '';
  for (const m of noPhonetic.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) s += m[1] || '';
  return unescapeX(decodeXml(s));
}

function resolveTarget(target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ('xl/' + target).split('/');
  const out = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

function parseRels(xml) {
  const out = {};
  for (const m of xml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    if (a.Id) out[a.Id] = a.Target;
  }
  return out;
}

function parseSharedStrings(xml) {
  const out = [];
  for (const m of xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) out.push(textOf(m[1] || ''));
  return out;
}

function parseSheet(xml, shared) {
  const cells = {};
  const dataStart = xml.indexOf('<sheetData');
  if (dataStart < 0) return cells;
  const body = xml.slice(dataStart);
  let rowNo = 0;
  for (const rm of body.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ra = attrs(rm[1]);
    rowNo = ra.r ? parseInt(ra.r, 10) : rowNo + 1;
    let colNo = 0;
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = attrs(cm[1]);
      let r;
      if (ca.r) {
        r = ca.r;
        colNo = colToNum(r.replace(/\d+/g, ''));
      } else {
        colNo += 1;
        r = numToCol(colNo) + rowNo;
      }
      const inner = cm[2] || '';
      const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
      const raw = vm ? decodeXml(vm[1]) : null;
      const t = ca.t || 'n';
      if (t === 'inlineStr') {
        const im = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner);
        if (im) cells[r] = { t: 's', v: textOf(im[1]) };
      } else if (raw == null) {
        continue; // 서식만 있는 빈 칸
      } else if (t === 's') {
        cells[r] = { t: 's', v: shared[parseInt(raw, 10)] ?? '' };
      } else if (t === 'str') {
        cells[r] = { t: 's', v: unescapeX(raw) };
      } else if (t === 'b') {
        cells[r] = { t: 'b', v: raw === '1' };
      } else if (t === 'e') {
        cells[r] = { t: 'e', v: raw };
      } else if (t === 'd') {
        cells[r] = { t: 'd', v: raw };
      } else {
        cells[r] = { t: 'n', v: Number(raw) };
      }
    }
  }
  return cells;
}
