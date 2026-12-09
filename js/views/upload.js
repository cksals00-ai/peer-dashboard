// 엑셀 올리기: 브라우저에서 읽기 → 형식 검사 → 미리보기 → 반영(숫자만 서버로)
import { el, clear, msg, card, pageHeader } from '../dom.js';
import { call, errorText } from '../api.js';
import { readWorkbook } from '../xlsx-read.js';
import { parseCollected } from '../parse-collected.js';
import { fmtPct, fmtInt, fmtMillionFromThousand, fmtThousandFromWon } from '../format.js';

export function renderUpload(main, ctx) {
  clear(main);
  const out = el('div', { id: 'upload-out' });
  const fileInput = el('input', { type: 'file', accept: '.xlsx', id: 'file-input' });
  main.append(pageHeader('엑셀 올리기', 'UPLOAD'),
    card('파일 고르기',
      el('p', { class: 'note', style: 'margin:0 0 10px' }, '실적 취합 파일(1월~12월·누계 시트)을 고르세요. 파일은 이 브라우저에서 읽고, 숫자만 서버에 저장합니다. 사업장 현황 파일은 2단계에서 올릴 수 있습니다.'),
      fileInput),
    out);

  let current = null;
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    clear(out);
    out.append(el('p', { class: 'note' }, '읽는 중…'));
    try {
      current = { file: f, wb: await readWorkbook(await f.arrayBuffer()) };
      showPreview();
    } catch (e) {
      clear(out);
      out.append(msg('err', e.message || String(e)));
    }
  });

  function showPreview(baseMonth) {
    const res = parseCollected(current.wb, current.file.name, baseMonth ? { baseMonth } : {});
    clear(out);
    if (!res.ok) {
      out.append(msg('err', '올릴 수 없습니다. 아래를 고쳐 주세요.', el('ul', {}, res.errors.slice(0, 20).map((e) => el('li', {}, e)))));
      return;
    }
    const d = res.data;
    const mains = d.entities.filter((e) => e.group === 'main');
    const pairs = d.entities.filter((e) => e.group === 'pair');
    const saved = ctx.state.settings.ownCompany;
    const ownSel = el('select', { id: 'own-select' },
      el('option', { value: '' }, '선택하세요'),
      mains.map((e) => el('option', { value: e.name, selected: e.name === saved }, e.name)));
    const monthSel = el('select', { id: 'base-month' },
      Array.from({ length: 12 }, (_, i) => el('option', { value: String(i + 1), selected: i + 1 === d.baseMonth }, `${i + 1}월`)));
    monthSel.addEventListener('change', () => showPreview(Number(monthSel.value)));

    const rep = el('div');
    const renderRep = () => {
      clear(rep);
      const me = mains.find((e) => e.name === ownSel.value);
      if (!me) { rep.append(el('p', { class: 'note' }, '우리 회사를 고르면 대표 숫자가 보입니다.')); return; }
      const m = d.months[String(d.baseMonth)][me.id];
      rep.append(el('div', { class: 'card-title', style: 'margin-bottom:8px' }, `${me.short} · ${d.baseMonth}월 · 올해`), el('dl', { class: 'kv', id: 'rep-numbers' },
        el('dt', {}, 'Occ'), el('dd', {}, fmtPct(m.occ.cur)),
        el('dt', {}, '객실수'), el('dd', {}, `${fmtInt(m.rn.total.cur)}실`),
        el('dt', {}, '매출'), el('dd', {}, `${fmtMillionFromThousand(m.rev.total.cur)}백만원`),
        el('dt', {}, 'ADR'), el('dd', {}, `${fmtThousandFromWon(m.adr.avg.cur)}천원`)));
    };
    ownSel.addEventListener('change', renderRep);

    const status = el('div', { id: 'save-status' });
    const saveBtn = el('button', { type: 'button', class: 'primary', id: 'save-btn' }, '반영');
    saveBtn.addEventListener('click', async () => {
      clear(status);
      if (!ownSel.value) { status.append(msg('err', '우리 회사를 골라 주세요.')); return; }
      saveBtn.disabled = true;
      status.append(el('p', { class: 'note' }, '저장하는 중…'));
      try {
        const r = await call('save_data', { kind: 'collected', period: d.period, data: d, fileName: current.file.name });
        clear(status);
        if (!r.ok) { status.append(msg('err', errorText(r))); saveBtn.disabled = false; return; }
        if (ownSel.value !== saved) {
          const s = await call('save_settings', { settings: { ownCompany: ownSel.value } });
          if (!s.ok) status.append(msg('warn', `숫자는 저장했지만 우리 회사 설정은 저장하지 못했습니다. ${errorText(s)}`));
        }
        status.append(msg('ok', `${d.year}년 ${d.baseMonth}월 자료를 반영했습니다.`));
        await ctx.reload('company');
      } catch (e) {
        clear(status);
        status.append(msg('err', e.message || String(e)));
        saveBtn.disabled = false;
      }
    });

    const warns = d.warnings || [];
    out.append(card('미리보기',
      el('div', { class: 'grid2' },
        el('dl', { class: 'kv' },
          el('dt', {}, '파일'), el('dd', {}, current.file.name),
          el('dt', {}, '연도'), el('dd', {}, `${d.year}년 (전년 ${d.prevYear}년)`),
          el('dt', {}, '기준월'), el('dd', {}, monthSel),
          el('dt', {}, '회사'), el('dd', {}, `${mains.length}곳 + 비교 ${pairs.length}곳`),
          el('dt', {}, '우리 회사'), el('dd', {}, ownSel)),
        rep),
      ctx.state.periods.includes(d.period) ? msg('warn', `같은 기준월(${d.period}) 자료가 이미 있습니다. 반영하면 이 파일로 바뀝니다.`) : null,
      warns.length
        ? msg('warn', `원본 점검 경고 ${warns.length}건 (반영은 됩니다)`,
          el('ul', { class: 'warn-list', id: 'preview-warnings' }, warns.map((w) => el('li', {}, w.text, w.details ? el('ul', {}, w.details.map((x) => el('li', { class: 'sub' }, x))) : null))))
        : msg('ok', '원본 점검: 이상 없음'),
      el('div', { class: 'row' }, saveBtn),
      status));
    renderRep();
  }
}
