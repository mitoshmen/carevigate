(() => {
 'use strict';
 // Many screens were written in Russian only. When Kazakh or English is chosen,
 // this layer swaps those Russian phrases on the page for their translation and
 // restores the original when Russian is chosen again. Text typed by people
 // (inputs, AI chat, clinic names) is left alone.
 const raw = window.CarevigateDict || [];
 const exact = new Map(), patterns = [];
 const norm = s => s.replace(/\s+/g, ' ').trim();
 const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
 for (const [ru, kk, en] of raw) {
  const key = norm(ru);
  if (key.includes('{}')) patterns.push({re: new RegExp('^' + key.split('{}').map(esc).join('(.+?)') + '$'), kk, en});
  else exact.set(key, {kk, en});
 }
 patterns.sort((a, b) => b.re.source.length - a.re.source.length);
 const lang = () => {
  const l = document.documentElement.lang;
  return l === 'kk' || l === 'en' ? l : 'ru';
 };
 function tr(text, l, depth = 0) {
  const key = norm(text);
  if (!key || !/[а-яё]/i.test(key)) return null;
  const hit = exact.get(key);
  if (hit && hit[l]) return hit[l];
  if (depth > 2) return null;
  for (const p of patterns) {
   const m = key.match(p.re);
   if (!m || !p[l]) continue;
   let i = 1;
   return p[l].replace(/\{\}/g, () => { const part = m[i++] ?? ''; return tr(part, l, depth + 1) ?? part; });
  }
  // "Вход → Лифт · этаж 1", "Сейчас: Вход": translate each part when every Russian part is known.
  if (/ · | → |: /.test(key)) {
   const parts = key.split(/( · | → |: )/);
   let changed = false;
   const out = parts.map((part, i) => {
    if (i % 2 || !/[а-яё]/i.test(part) || /[әғқңөұүһі]/i.test(part)) return part;
    const t = tr(part, l, depth + 1);
    if (t !== null && t !== part) changed = true;
    return t;
   });
   if (changed && out.every(x => x !== null)) return out.join('');
  }
  const kab = key.match(/^(Кабинет|Вход в кабинет)\s+(\S+)$/);
  if (kab) return l === 'kk' ? (kab[1] === 'Кабинет' ? kab[2] + '-кабинет' : kab[2] + '-кабинетке кіру') : (kab[1] === 'Кабинет' ? 'Room ' + kab[2] : 'Entrance to room ' + kab[2]);
  const floor = key.match(/^(этаж|Этаж)\s+(\d+)$|^(\d+)\s+этаж$/);
  if (floor) { const n = floor[2] || floor[3]; return l === 'kk' ? n + '-қабат' : 'Floor ' + n; }
  return null;
 }
 const originals = new WeakMap(), attrOriginals = new WeakMap();
 const ATTRS = ['placeholder', 'aria-label', 'title'];
 const SKIP = 'script,style,textarea,input,[contenteditable],code,pre,.chat-message,[data-no-translate]';
 const touched = new Set();
 function textNode(node, l) {
  const el = node.parentElement;
  if (!el || el.closest(SKIP)) return;
  const saved = originals.get(node);
  const current = node.nodeValue;
  if (saved && current === saved.out) { if (l === 'ru') { node.nodeValue = saved.src; originals.delete(node); } return; }
  if (l === 'ru') return;
  const t = tr(current, l);
  if (t === null) return;
  const lead = current.match(/^\s*/)[0], tail = current.match(/\s*$/)[0];
  const out = lead + t + tail;
  originals.set(node, {src: current, out});
  touched.add(node);
  node.nodeValue = out;
 }
 function attrs(el, l) {
  if (el.closest('[data-no-translate]')) return;
  for (const a of ATTRS) {
   const v = el.getAttribute(a);
   if (!v) continue;
   let map = attrOriginals.get(el);
   const saved = map?.[a];
   if (saved && v === saved.out) { if (l === 'ru') { el.setAttribute(a, saved.src); delete map[a]; } continue; }
   if (l === 'ru') continue;
   const t = tr(v, l);
   if (t === null) continue;
   if (!map) attrOriginals.set(el, map = {});
   map[a] = {src: v, out: t};
   touched.add(el);
   el.setAttribute(a, t);
  }
 }
 function walk(root, l) {
  if (root.nodeType === 3) return textNode(root, l);
  if (root.nodeType !== 1) return;
  if (root.matches?.('script,style')) return;
  attrs(root, l);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = w.nextNode())) n.nodeType === 3 ? textNode(n, l) : attrs(n, l);
 }
 let queued = new Set(), scheduled = false;
 function flush() {
  scheduled = false;
  const l = lang(), list = [...queued];
  queued = new Set();
  for (const n of list) if (n.isConnected) walk(n, l);
 }
 const observer = new MutationObserver(records => {
  if (lang() === 'ru') return;
  for (const r of records) {
   if (r.type === 'characterData') queued.add(r.target);
   else if (r.type === 'attributes') queued.add(r.target);
   else r.addedNodes.forEach(n => queued.add(n));
  }
  if (!scheduled) { scheduled = true; queueMicrotask(flush); }
 });
 function all() {
  const l = lang();
  if (l === 'ru') { for (const n of touched) { if (n.isConnected) walk(n, 'ru'); } touched.clear(); return; }
  walk(document.body, l);
  document.title = tr(document.title, l) ?? document.title;
 }
 function start() {
  observer.observe(document.body, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS});
  new MutationObserver(all).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  all();
 }
 window.CarevigateI18n = {tr: (text, l = lang()) => (l === 'ru' ? null : tr(text, l)), refresh: all};
 if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
