// A scrollbar drawn as an architect's scale bar: a ruler line, metre ticks, a striped thumb and a live metre readout.
const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
};
const LINE = { stroke: 'currentColor', 'stroke-width': 1, 'shape-rendering': 'crispEdges' };

export function mount(pane, bar) {
  bar.style.color = 'var(--ink)';
  const ticks = el('g');
  const thumb = el('g');
  const readout = el('text', { x: -4, 'text-anchor': 'end', 'font-family': 'Jost', 'font-size': 9, fill: 'currentColor' });   // left of the bar, clear of the tick numbers (as the layers readout)
  bar.append(ticks, thumb, readout);

  let hNow = null;
  const hOf = () => (hNow ??= bar.getBoundingClientRect().height);   // read once per size (the ResizeObserver clears it)

  function drawTicks() {
    ticks.textContent = '';
    const h = hOf(), sh = pane.scrollHeight;
    ticks.appendChild(el('line', { x1: 14, y1: 0, x2: 14, y2: h, ...LINE }));
    if (sh <= 0) return;
    const perM = 100 * h / sh;            // bar px per metre of content (1 m = 100 content px)
    // Only the ticks that stay at least 3 px apart, and labels at least 12 px apart.
    const dm = perM / 10 >= 3 ? 1 : perM / 2 >= 3 ? 5 : 10;
    const every = [1, 2, 5, 10, 20, 50].find((n) => n * perM >= 12) ?? 100;
    for (let d = 0; d * 10 <= sh; d += dm) {   // d counts decimetres of content
      const y = Math.round(d / 10 * perM) + 0.5;
      const whole = d % 10 === 0, half = d % 5 === 0;
      ticks.appendChild(el('line', { x1: 14, y1: y, x2: 14 + (whole ? 10 : half ? 6 : 3), y2: y, ...LINE }));
      if (whole && d > 0 && (d / 10) % every === 0) {
        const t = el('text', { x: 27, y: y, 'font-family': 'Jost', 'font-size': 9, fill: 'currentColor', 'dominant-baseline': 'middle' });
        t.textContent = String(d / 10);
        ticks.appendChild(t);
      }
    }
    drawThumb();
  }

  function drawThumb() {
    thumb.textContent = '';
    const h = hOf(), sh = pane.scrollHeight;
    if (sh <= 0) return;
    const y0 = pane.scrollTop / sh * h;
    const y1 = (pane.scrollTop + pane.clientHeight) / sh * h;
    const seg = (y1 - y0) / 4;
    for (let i = 0; i < 4; i++)
      thumb.appendChild(el('rect', { x: 4, y: y0 + i * seg, width: 10, height: seg, fill: i % 2 ? 'none' : 'currentColor', ...LINE }));
    readout.textContent = ((pane.scrollTop + pane.clientHeight) / 100).toFixed(1) + ' m';
    readout.setAttribute('y', Math.min(y1 + 9, h - 1));
  }

  let queued = false;
  pane.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; drawThumb(); });
  });
  new ResizeObserver(() => { hNow = null; drawTicks(); }).observe(pane);

  let dragging = false, grab = 0;
  bar.addEventListener('pointerdown', (e) => {
    dragging = true;
    bar.setPointerCapture(e.pointerId);
    const r = bar.getBoundingClientRect(), h = r.height, sh = pane.scrollHeight;
    const py = e.clientY - r.top;
    const y0 = pane.scrollTop / sh * h, y1 = (pane.scrollTop + pane.clientHeight) / sh * h;
    if (py < y0 || py > y1) {
      pane.scrollTo({ top: py * sh / h - pane.clientHeight / 2, behavior: 'instant' });
      grab = (y1 - y0) / 2;
    } else grab = py - y0;
    e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = bar.getBoundingClientRect();
    pane.scrollTo({ top: (e.clientY - r.top - grab) * pane.scrollHeight / r.height, behavior: 'instant' });
  });
  const end = () => { dragging = false; };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);

  drawTicks();   // it draws the thumb too
}