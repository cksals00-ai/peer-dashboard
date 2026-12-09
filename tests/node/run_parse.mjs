// 사용법: node tests/node/run_parse.mjs <엑셀.xlsx> <출력.json> [파일이름]
// 파일이름을 안 주면 경로의 파일명을 쓴다(기준월 추정에 쓰임).
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { readWorkbook } from '../../js/xlsx-read.js';
import { parseCollected } from '../../js/parse-collected.js';

const [, , input, output, nameArg] = process.argv;
if (!input || !output) {
  console.error('사용법: node tests/node/run_parse.mjs <xlsx> <out.json> [fileName]');
  process.exit(2);
}
const wb = await readWorkbook(await readFile(input));
const res = parseCollected(wb, nameArg || basename(input));
await writeFile(output, JSON.stringify(res, null, 1));
if (!res.ok) {
  console.log('오류', res.errors.length, '건');
  for (const e of res.errors.slice(0, 10)) console.log('  ', e);
  process.exit(1);
}
console.log(`기준월 ${res.data.period}, 회사 ${res.data.entities.length}곳, 경고 ${res.warnings.length}건`);
for (const w of res.warnings) console.log('  ', w.code, '|', w.text);
