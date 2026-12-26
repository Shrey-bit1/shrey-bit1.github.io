// Close up, the drawing is cut by the picture box. Instead of a hard crop, its last few
// centimetres dissolve into a halftone, the dots shrinking to nothing at the box's edge, like a
// print of the drawing that fades out, in the site's own dot language. A CSS mask on the canvas
// (and on the day and night snapshot), made once per box size. It comes in with the flight: the
// mask starts scaled up, so its dotted band lies outside the box, and shrinks onto it.
export function initEdge(rect, ms) {   // ms: the flight's length, a number or a function read at each move
  const root = document.documentElement;
  let url = null, on = false, key = '', timer = 0, F = 0;
  const S = 4;   // the dot pitch, CSS px
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  function build() {
    const r = rect(), w = Math.round(r.width), h = Math.round(r.height), k = `${w}x${h}`;
    if (k === key) return;
    key = k;
    F = Math.round(Math.max(28, Math.min(84, 0.13 * Math.min(w, h))));   // the band
    const dpr = Math.min(2, devicePixelRatio || 1), c = document.createElement('canvas');
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = '#000';
    g.fillRect(F, F, w - 2 * F, h - 2 * F);
    // Dots on a triangular grid; each dot's area follows how far in it is.
    const dy = S * 0.866;
    g.beginPath();
    for (let row = 0, y = dy / 2; y < h; row++, y += dy) {
      for (let x = (row % 2 ? S : S / 2); x < w; x += S) {
        const d = Math.min(x, y, w - x, h - y);
        if (d > F + S) continue;
        const a = smooth(d / F);
        if (a < 0.03) continue;
        const rad = S * 0.62 * Math.sqrt(a);   // at a = 1 the dots close up into the solid middle
        g.moveTo(x + rad, y);
        g.arc(x, y, rad, 0, Math.PI * 2);
      }
    }
    g.fill();
    c.toBlob((b) => {
      if (!b) { key = ''; return; }   // could not be encoded: try again on the next build
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(b);
      root.style.setProperty('--edge-img', `url(${url})`);
    });
  }
  // s = 1: the band on the box's edges; s = 0: the band just outside them (no effect).
  function place(s) {
    const r = rect(), m = (F + 2) * (1 - s);
    root.style.setProperty('--edge-x', `${-m}px`);   // the masked canvas is the box itself
    root.style.setProperty('--edge-y', `${-m}px`);
    root.style.setProperty('--edge-w', `${r.width + 2 * m}px`);
    root.style.setProperty('--edge-h', `${r.height + 2 * m}px`);
  }
  function to(next) {
    if (next === on) return;
    on = next;
    clearTimeout(timer);
    build();
    const d = typeof ms === 'function' ? ms() : ms;
    root.style.setProperty('--edge-ms', `${d}ms`);
    if (on) {
      root.classList.remove('edge-moving');
      place(0);
      root.classList.add('edge');
      void root.offsetWidth;   // the start, before the transition
      root.classList.add('edge-moving');
      place(1);
    } else {
      root.classList.add('edge-moving');
      place(0);
      timer = setTimeout(() => root.classList.remove('edge', 'edge-moving'), d + 50);
    }
  }
  function resize() {
    build();
    if (on) { root.classList.remove('edge-moving'); place(1); }
  }
  build();
  return { to, resize };
}
