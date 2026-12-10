// 엑셀 올리기: 브라우저에서 읽기 → 형식 검사 → 미리보기 → 반영(숫자만 서버로)
import { el, clear, msg, card, pageHeader } from '../dom.js';
import { call, errorText } from '../api.js';
import { readWorkbook } from '../xlsx-read.js';
import { parseCollected } from '../parse-collected.js';
import { isRatesWorkbook, parseRates } from '../parse-rates.js';
import { isStatusWorkbook, parseStatus } from '../parse-status.js';
import { expandRates, monthsOf } from '../rates-model.js';
import { fmtPct, fmtInt, fmtMillionFromThousand, fmtThousandFromWon } from '../format.js';

export function renderUpload(main, ctx) {
  clear(main);
  const out = el('div', { id: 'upload-out' });
  const fileInput = el('input', { type: 'file', accept: '.xlsx,.json', id: 'file-input' });
  main.append(pageHeader('엑셀 올리기', 'UPLOAD'),
    card('파일 고르기',
      el('p', { class: 'note', style: 'margin:0 0 10px' }, '올릴 수 있는 파일: ① 실적 취합(1월~12월·누계 시트) ② 동종사 실적 현황(Occ·ADR·Revpar 시트) ③ 회원가 표준 양식(요금표준 시트) ④ 비회원 판매가(.json). 파일은 이 브라우저에서 읽고, 숫자만 서버에 저장합니다.'),
      fileInput),
    out);

  let current = null;
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    clear(out);
    out.append(el('p', { class: 'note' }, '읽는 중…'));
    try {
      if (/\.json$/i.test(f.name)) {
        let d = null;
        try { d = JSON.parse(await f.text()); } catch (_) { d = null; }
        current = { file: f };
        showOta(d);
        return;
      }
      current = { file: f, wb: await readWorkbook(await f.arrayBuffer()) };
      if (isStatusWorkbook(current.wb)) showStatus();
      else if (isRatesWorkbook(current.wb)) showRates();
      else showPreview();
    } catch (e) {
      clear(out);
      out.append(msg('err', e.message || String(e)));
    }
  });

  // 비회원 판매가(OTA 가격 수집을 권역·호텔·체크인별 최저가로 묶은 JSON)
  function showOta(d) {
    clear(out);
    const ymd = /^\d{4}-\d{2}-\d{2}$/;
    const errs = [];
    if (!d || d.kind !== 'ota') errs.push('비회원 판매가 파일(kind=ota)이 아닙니다.');
    else {
      if (!ymd.test(d.period)) errs.push('수집일(period)이 YYYY-MM-DD가 아닙니다.');
      if (!Array.isArray(d.dates) || !d.dates.length || !d.dates.every((x) => ymd.test(x))) errs.push('체크인 날짜 목록이 올바르지 않습니다.');
      if (!Array.isArray(d.markets) || !d.markets.length) errs.push('권역이 없습니다.');
      else for (const mk of d.markets) {
        if (typeof mk.market !== 'string' || !Array.isArray(mk.hotels)) { errs.push('권역 형식이 올바르지 않습니다.'); break; }
        const bad = mk.hotels.find((h) => typeof h.name !== 'string' || typeof h.own !== 'boolean' || !Array.isArray(h.min) || h.min.length !== d.dates.length || h.min.some((v) => v != null && !(typeof v === 'number' && v > 0)));
        if (bad) { errs.push(`${mk.market}: 호텔 값 형식이 올바르지 않습니다.`); break; }
      }
    }
    if (errs.length) { out.append(msg('err', '올릴 수 없습니다.', el('ul', {}, errs.map((e) => el('li', {}, e))))); return; }
    const hotels = d.markets.flatMap((m) => m.hotels);
    const status = el('div', { id: 'save-status' });
    const saveBtn = el('button', { type: 'button', class: 'primary', id: 'save-btn' }, '반영');
    saveBtn.addEventListener('click', async () => {
      clear(status);
      saveBtn.disabled = true;
      status.append(el('p', { class: 'note' }, '저장하는 중…'));
      try {
        const r = await call('save_data', { kind: 'ota', period: d.period, data: d, fileName: current.file.name });
        clear(status);
        if (!r.ok) { status.append(msg('err', errorText(r))); saveBtn.disabled = false; return; }
        status.append(msg('ok', `비회원 판매가(${d.period} 수집)를 반영했습니다.`));
        await ctx.reload('rates');
      } catch (e) {
        clear(status);
        status.append(msg('err', e.message || String(e)));
        saveBtn.disabled = false;
      }
    });
    out.append(card('미리보기 · 비회원 판매가(OTA)',
      el('dl', { class: 'kv' },
        el('dt', {}, '파일'), el('dd', {}, current.file.name),
        el('dt', {}, '수집일'), el('dd', {}, d.period),
        el('dt', {}, '체크인'), el('dd', {}, `${d.dates[0]} ~ ${d.dates[d.dates.length - 1]} (${d.dates.length}일)`),
        el('dt', {}, '권역'), el('dd', {}, `${d.markets.length}곳`),
        el('dt', {}, '호텔'), el('dd', {}, `${hotels.length}곳 · 소노 ${hotels.filter((h) => h.own).length}곳`)),
      el('div', { class: 'row' }, saveBtn),
      status));
  }

  function showStatus() {
    const res = parseStatus(current.wb, current.file.name);
    clear(out);
    if (!res.ok) {
      out.append(msg('err', '올릴 수 없습니다. 아래를 고쳐 주세요.', el('ul', {}, res.errors.slice(0, 20).map((e) => el('li', {}, e)))));
      return;
    }
    const d = res.data;
    const status = el('div', { id: 'save-status' });
    const saveBtn = el('button', { type: 'button', class: 'primary', id: 'save-btn' }, '반영');
    saveBtn.addEventListener('click', async () => {
      clear(status);
      saveBtn.disabled = true;
      status.append(el('p', { class: 'note' }, '저장하는 중…'));
      try {
        const r = await call('save_data', { kind: 'status', period: d.period, data: d, fileName: current.file.name });
        clear(status);
        if (!r.ok) { status.append(msg('err', errorText(r))); saveBtn.disabled = false; return; }
        status.append(msg('ok', `사업장 현황 ${d.year}년 ${d.baseMonth}월 자료를 반영했습니다.`));
        await ctx.reload('news');
      } catch (e) {
        clear(status);
        status.append(msg('err', e.message || String(e)));
        saveBtn.disabled = false;
      }
    });
    const byRegion = {};
    for (const p of d.properties) byRegion[p.region] = (byRegion[p.region] || 0) + 1;
    out.append(card('미리보기 · 동종사 실적 현황(사업장별)',
      el('dl', { class: 'kv' },
        el('dt', {}, '파일'), el('dd', {}, current.file.name),
        el('dt', {}, '기준'), el('dd', {}, `${d.year}년 ${d.baseMonth}월 (값이 있는 마지막 달)`),
        el('dt', {}, '사업장'), el('dd', {}, `${d.properties.length}곳 · 소노 ${d.properties.filter((p) => p.own).length}곳`),
        el('dt', {}, '지역'), el('dd', {}, Object.entries(byRegion).map(([g, n]) => `${g} ${n}`).join(' · '))),
      (d.warnings || []).length ? msg('warn', `확인할 점 ${d.warnings.length}건`, el('ul', {}, d.warnings.slice(0, 10).map((w) => el('li', {}, w.text)))) : msg('ok', '형식 점검: 이상 없음'),
      ctx.state.status ? msg('warn', '이미 올린 사업장 현황이 있습니다. 같은 달이면 이 파일로 바뀝니다.') : null,
      el('div', { class: 'row' }, saveBtn),
      status));
  }

  function showRates(year) {
    const y = year || new Date().getFullYear();
    const res = parseRates(current.wb, current.file.name, { year: y });
    clear(out);
    if (!res.ok) {
      out.append(msg('err', '올릴 수 없습니다. 아래를 고쳐 주세요.', el('ul', {}, res.errors.slice(0, 20).map((e) => el('li', {}, e)))));
      return;
    }
    const d = res.data;
    const rows = expandRates(d);
    const months = monthsOf(rows);
    const byCo = {};
    for (const r of rows) byCo[r.company] = (byCo[r.company] || 0) + 1;
    const yearSel = el('select', { id: 'rates-year' }, [y - 1, y, y + 1].map((v) => el('option', { value: String(v), selected: v === y }, `${v}년`)));
    yearSel.addEventListener('change', () => showRates(Number(yearSel.value)));
    const status = el('div', { id: 'save-status' });
    const saveBtn = el('button', { type: 'button', class: 'primary', id: 'save-btn' }, '반영');
    saveBtn.addEventListener('click', async () => {
      clear(status);
      saveBtn.disabled = true;
      status.append(el('p', { class: 'note' }, '저장하는 중…'));
      try {
        const r = await call('save_data', { kind: 'rates', period: d.period, data: d, fileName: current.file.name });
        clear(status);
        if (!r.ok) { status.append(msg('err', errorText(r))); saveBtn.disabled = false; return; }
        status.append(msg('ok', `회원가 ${d.period}년 자료를 반영했습니다.`));
        await ctx.reload('rates');
      } catch (e) {
        clear(status);
        status.append(msg('err', e.message || String(e)));
        saveBtn.disabled = false;
      }
    });
    out.append(card('미리보기 · 회원가 표준 양식',
      el('div', { class: 'grid2' },
        el('dl', { class: 'kv' },
          el('dt', {}, '파일'), el('dd', {}, current.file.name),
          el('dt', {}, '요금 연도'), el('dd', {}, yearSel),
          el('dt', {}, '행'), el('dd', {}, `${fmtInt(rows.length)}행`),
          el('dt', {}, '월별 요금'), el('dd', {}, months.length ? `${months[0]} ~ ${months[months.length - 1]}` : '없음'),
          el('dt', {}, '지역'), el('dd', {}, [...new Set(rows.map((r) => r.region))].join(' · '))),
        el('dl', { class: 'kv', id: 'rates-companies' }, Object.entries(byCo).flatMap(([c, n]) => [el('dt', {}, c), el('dd', {}, `${fmtInt(n)}행`)]))),
      (d.warnings || []).length ? msg('warn', `확인할 점 ${d.warnings.length}건`, el('ul', {}, d.warnings.slice(0, 10).map((w) => el('li', {}, w.text)))) : msg('ok', '형식 점검: 이상 없음'),
      ctx.state.rates ? msg('warn', '이미 올린 회원가 자료가 있습니다. 같은 연도면 이 파일로 바뀝니다.') : null,
      el('div', { class: 'row' }, saveBtn),
      status));
  }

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
