// 뉴스 키워드 설정(관리자): 회사별 검색어·빼는 말, 공통 빼는 말
import { el, clear, msg, card, pageHeader } from '../dom.js';
import { call, errorText } from '../api.js';
import { resetNewsCache } from './news.js';

const split = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

export async function renderNewsConfig(main, ctx) {
  clear(main);
  const out = el('div');
  main.append(pageHeader('뉴스 키워드', 'NEWS KEYWORDS'), out, el('p', { class: 'note' }, '불러오는 중…'));
  const r = await call('news_config_get');
  clear(main);
  main.append(pageHeader('뉴스 키워드', 'NEWS KEYWORDS'), out);
  if (!r.ok) { out.append(msg('err', errorText(r))); return; }
  const rows = el('div', { class: 'kw-rows' });
  const addRow = (co = { name: '', queries: [], exclude: [] }) => {
    const name = el('input', { type: 'text', value: co.name, placeholder: '회사', 'aria-label': '회사 이름' });
    const q = el('textarea', { rows: 2, 'aria-label': '검색어' });
    q.value = (co.queries || []).join(', ');
    const ex = el('input', { type: 'text', value: (co.exclude || []).join(', '), placeholder: '이 회사에서만 빼는 말', 'aria-label': '빼는 말' });
    const del = el('button', { type: 'button', onclick: () => box.remove() }, '삭제');
    const box = el('div', { class: 'kw-row' }, name, q, ex, del);
    rows.append(box);
  };
  (r.config.companies || []).forEach(addRow);
  if (!(r.config.companies || []).length) addRow();
  const common = el('textarea', { rows: 2, 'aria-label': '공통 빼는 말' });
  common.value = (r.config.exclude || []).join(', ');
  const save = el('button', { type: 'button', class: 'primary' }, '저장');
  save.addEventListener('click', async () => {
    clear(out);
    const companies = [...rows.querySelectorAll('.kw-row')].map((row) => {
      const [name, q, ex] = row.querySelectorAll('input, textarea');
      return { name: name.value.trim(), queries: split(q.value), exclude: split(ex.value) };
    }).filter((c) => c.name && c.queries.length);
    const res = await call('news_config_save', { config: { companies, exclude: split(common.value) } });
    if (!res.ok) { out.append(msg('err', errorText(res))); return; }
    resetNewsCache();
    out.append(msg('ok', `저장했습니다(${res.config.companies.length}개 회사). 다음 수집부터 쓰입니다. 바로 모으려면 뉴스 화면의 「지금 가져오기」를 누르세요.`));
  });
  main.append(
    card('회사별 검색어',
      el('p', { class: 'note', style: 'margin:0 0 10px' }, '회사 이름만 쓰면 같은 그룹 다른 회사 기사가 섞이므로, 리조트 브랜드·사업장 이름을 쉼표로 나눠 넣으세요. 제목에 검색어가 실제로 들어간 기사만 모읍니다.'),
      el('div', { class: 'kw-head' }, el('span', {}, '회사'), el('span', {}, '검색어(쉼표로 나눔)'), el('span', {}, '이 회사에서만 빼는 말'), el('span', {}, '')),
      rows,
      el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => addRow() }, '+ 회사 추가'))),
    card('모든 회사 공통으로 빼는 말', common),
    el('div', { class: 'row' }, save, el('a', { href: '#news', class: 'btn' }, '뉴스 화면으로')));
}
