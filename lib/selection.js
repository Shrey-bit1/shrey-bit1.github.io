// Selected text is drawn as a diagonal hatch, like a hatched area in a drawing, in place
// of the browser's blue selection. CSS ::selection cannot draw a hatch, so the selection's
// rectangles are drawn in an SVG overlay.

export function initSelection() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.id = 'hatch';
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'fixed';
  svg.style.left = '0';
  svg.style.top = '0';
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.pointerEvents = 'none';
  svg.style.zIndex = '1';
  svg.style.overflow = 'visible';
  svg.style.color = 'var(--ink)';
  document.body.appendChild(svg);

  const defs = document.createElementNS(NS, 'defs');
  const pattern = document.createElementNS(NS, 'pattern');
  pattern.setAttribute('id', 'hatch-45');
  pattern.setAttribute('width', '4');
  pattern.setAttribute('height', '4');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('patternTransform', 'rotate(45)');
  const line = document.createElementNS(NS, 'line');
  line.setAttribute('x1', '2');
  line.setAttribute('y1', '0');
  line.setAttribute('x2', '2');
  line.setAttribute('y2', '4');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', '1.2');
  pattern.appendChild(line);
  defs.appendChild(pattern);
  svg.appendChild(defs);

  const g = document.createElementNS(NS, 'g');
  svg.appendChild(g);

  const style = document.createElement('style');
  style.textContent = '::selection { background: transparent; color: inherit; }\n' +
    '::-moz-selection { background: transparent; color: inherit; }';
  document.head.appendChild(style);

  function draw() {
    while (g.firstChild) g.removeChild(g.firstChild);
    const sel = getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    for (let ri = 0; ri < sel.rangeCount; ri++) for (const rect of sel.getRangeAt(ri).getClientRects()) {
      if (rect.width <= 0.5 || rect.height <= 0.5) continue;
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', rect.x);
      r.setAttribute('y', rect.y);
      r.setAttribute('width', rect.width);
      r.setAttribute('height', rect.height);
      r.setAttribute('fill', 'url(#hatch-45)');
      r.setAttribute('opacity', '0.55');
      g.appendChild(r);
    }
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  }

  document.addEventListener('selectionchange', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, { capture: true, passive: true });
}