// The site's own mouse cursor: a fine technical drawing that follows the pointer.
// Only on devices with a fine pointer. Kinds: 'arrow' (default), 'pick' (over clickable
// things), 'text' (over selectable text). The html gets class 'own-cursor' once the
// svg is in the page, so if anything fails the normal cursor stays.

const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (tag, attrs) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export function initCursor() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const svg = el('svg', { id: 'cursor', 'aria-hidden': 'true', width: 32, height: 32, viewBox: '-16 -16 32 32' });
  Object.assign(svg.style, {
    position: 'fixed', left: '0', top: '0', pointerEvents: 'none',
    zIndex: '10', overflow: 'visible', color: 'var(--ink)', opacity: '0'
  });

  const stroke = {
    stroke: 'currentColor', fill: 'none', 'stroke-width': '1',
    'vector-effect': 'non-scaling-stroke', 'shape-rendering': 'geometricPrecision'
  };
  const wrap = el('g', {});
  const kinds = {};
  const add = (kind, nodes) => {
    const g = el('g', { 'data-kind': kind });
    g.style.display = 'none';   // a style, not the display attribute: setKind clears the style, which would leave an attribute hiding it
    for (const n of nodes) g.appendChild(n);
    wrap.appendChild(g);
    kinds[kind] = g;
  };
  add('arrow', [
    el('path', { ...stroke, d: 'M0 0 L3.2 10.4 L5 6.2 L9.4 5.8 Z', fill: 'var(--paper)' }),
    el('path', { ...stroke, d: 'M5 6.2 L11 12' })
  ]);
  add('pick', [
    el('rect', { ...stroke, x: -4, y: -4, width: 8, height: 8 }),
    el('path', { ...stroke, d: 'M-8 -8h3M-8 -8v3M8 -8h-3M8 -8v3M-8 8h3M-8 8v-3M8 8h-3M8 8v-3' })
  ]);
  add('text', [el('path', { ...stroke, d: 'M0 -8V8M-3 -8h6M-3 8h6' })]);
  svg.appendChild(wrap);
  document.body.appendChild(svg);

  let x = 0, y = 0, frame = 0, kind = '', shown = false, target = null;
  const kindOf = (t) => (t.closest('a, button, label, [data-cursor=pick]') ? 'pick'
    : t.closest('[data-cursor=text], p, h1, h2, h3, li, small') ? 'text' : 'arrow');
  const draw = () => {
    frame = 0;
    svg.style.transform = `translate(${x - 16}px, ${y - 16}px)`;
    if (target) setKind(kindOf(target));   // in the frame: the page's own hover (data-cursor) is set by now
  };
  const setKind = (next) => {
    if (next === kind) return;
    kind = next;
    for (const k of Object.keys(kinds)) kinds[k].style.display = k === next ? '' : 'none';
  };

  let watching = false;
  const watch = () => { if (!shown) { watching = false; return; } if (target) setKind(kindOf(target)); requestAnimationFrame(watch); };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    if (!frame) frame = requestAnimationFrame(draw);
    target = e.target;
    if (!shown) { shown = true; svg.style.opacity = '1'; }
    if (!watching) { watching = true; requestAnimationFrame(watch); }   // checks once a frame while shown, stops when hidden
  });

  const hide = () => { svg.style.opacity = '0'; shown = false; };   // the next move shows it again
  document.addEventListener('pointerleave', hide);
  addEventListener('blur', () => { hide(); wrap.setAttribute('transform', 'scale(1)'); });   // a press let go outside the window
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) hide(); });

  addEventListener('pointerdown', () => wrap.setAttribute('transform', 'scale(0.85)'));
  addEventListener('pointerup', () => wrap.setAttribute('transform', 'scale(1)'));

  // The page may change what is under a still mouse (an object's hover ends when a flight starts): check once a frame while shown.

  document.documentElement.classList.add('own-cursor');
}