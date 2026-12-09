// 사용법: node tests/node/dump_cells.mjs <엑셀.xlsx> <출력.json>
// 모든 시트의 모든 칸을 { 시트: { 칸: [종류, 값] } } 로 덤프 (openpyxl 대조용)
import { readFile, writeFile } from 'node:fs/promises';
import { readWorkbook } from '../../js/xlsx-read.js';

const [, , input, output] = process.argv;
if (!input || !output) {
  console.error('사용법: node tests/node/dump_cells.mjs <xlsx> <out.json>');
  process.exit(2);
}
const wb = await readWorkbook(await readFile(input));
const out = {};
for (const name of wb.sheetNames) {
  out[name] = {};
  for (const [r, c] of Object.entries(wb.sheets[name].cells)) out[name][r] = [c.t, c.v];
}
await writeFile(output, JSON.stringify({ sheetNames: wb.sheetNames, cells: out }));
console.log(`시트 ${wb.sheetNames.length}개, 칸 ${Object.values(out).reduce((s, o) => s + Object.keys(o).length, 0)}개`);
