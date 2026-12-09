// 안전한 DOM 만들기: 글자는 항상 텍스트 노드로 넣는다(innerHTML 쓰지 않음).
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'value' && 'value' in node) node.value = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function msg(kind, ...children) {
  return el('div', { class: `msg ${kind}`, role: kind === 'err' ? 'alert' : 'status' }, ...children);
}

// GS 리포트 모양의 카드: 위 머리줄(제목 + 오른쪽 도구) + 내용
export function card(title, ...children) {
  let right = null;
  if (children.length && children[0] && children[0].__headRight) right = children.shift().node;
  return el('section', { class: 'card' },
    title ? el('div', { class: 'card-head' }, el('h2', { class: 'card-title' }, title), right) : null,
    ...children);
}

export function headRight(node) {
  return { __headRight: true, node };
}

// 제목줄: 큰 제목 + 작은 영문 부제 + 오른쪽 태그
export function pageHeader(title, sub, right = null) {
  return el('div', { class: 'page-header' },
    el('div', { class: 'page-title' }, title, sub ? el('span', { class: 'sub' }, sub) : null),
    right);
}
