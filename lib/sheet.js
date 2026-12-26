// The full-page sheet a project opens on: a sheet of paper covering the room, with the project's page in it.
// index.html does the routing and calls this; this module only builds the sheet and runs it.

import { mount } from './ruler.js';
import { fixUrls } from './content.js';
import { prepare, enhance, motionChanged } from './media.js';

const SVG = 'http://www.w3.org/2000/svg';

let section, pane, bar, crumbLink, titleEl, yearEl, article, nextNav;
let still, stopMedia = null, closing = false, lastFocus = null;
let mounted = false, currentSlug = '';

function build() {
  section = document.createElement('section');
  section.id = 'sheet';
  section.hidden = true;
  section.setAttribute('aria-labelledby', 'sheet-title');

  pane = document.createElement('div');
  pane.className = 'sheet-pane';
  pane.tabIndex = -1;

  const crumb = document.createElement('nav');
  crumb.className = 'sheet-crumb';
  crumbLink = document.createElement('a');
  crumb.appendChild(crumbLink);

  titleEl = document.createElement('h1');
  titleEl.id = 'sheet-title';
  titleEl.className = 'sheet-title';

  yearEl = document.createElement('p');
  yearEl.className = 'sheet-year';

  article = document.createElement('article');
  article.className = 'project';

  nextNav = document.createElement('nav');
  nextNav.className = 'sheet-next';
  nextNav.setAttribute('aria-label', 'More projects');

  pane.append(crumb, titleEl, yearEl, article, nextNav);

  bar = document.createElementNS(SVG, 'svg');
  bar.setAttribute('class', 'sheet-bar');
  bar.setAttribute('aria-hidden', 'true');

  const pen = document.createElementNS(SVG, 'svg');
  pen.setAttribute('class', 'sheet-pen');
  pen.setAttribute('aria-hidden', 'true');
  pen.setAttribute('width', '100%');
  pen.setAttribute('height', '1');
  const line = document.createElementNS(SVG, 'line');
  line.setAttribute('x1', '0');
  line.setAttribute('y1', '0.5');
  line.setAttribute('x2', '100%');
  line.setAttribute('y2', '0.5');
  pen.appendChild(line);

  section.append(pane, bar, pen);
  document.body.appendChild(section);

  section.addEventListener('animationend', (e) => {
    if (e.target !== section) return;
    if (section.classList.contains('opening')) section.classList.remove('opening');
    else if (closing) finishClose();
  });
}

function fill(html) {
  if (stopMedia) { stopMedia(); stopMedia = null; }
  if (html === null) {
    article.replaceChildren();
    section.classList.add('loading');
    return;
  }
  section.classList.remove('loading');
  if (html === 'error') {
    const p = document.createElement('p');
    p.textContent = 'Not found.';
    article.replaceChildren(p);
    return;
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  fixUrls(doc.body, 'content/' + currentSlug + '/');
  prepare(doc.body);
  article.replaceChildren(...doc.body.childNodes);
  stopMedia = enhance(article, { still });
}

// What the sheet covers can be neither tabbed to nor read out while it is open (the running heads, the lamp's button and the foot stay).
function setUnder(on) {
  for (const id of ['text', 'room', 'tag']) { const el = document.getElementById(id); if (el) el.inert = on; }
}

function finishClose() {
  closing = false;
  section.classList.remove('closing');
  section.hidden = true;
  article.replaceChildren();
  document.documentElement.classList.remove('sheet-open');
  setUnder(false);
  if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  lastFocus = null;
}

function open({ project, category, prev, next, html }) {
  if (closing) { closing = false; section.classList.remove('closing'); }
  currentSlug = project.slug;
  crumbLink.href = '#/' + category.slug;
  crumbLink.textContent = category.title;
  titleEl.textContent = project.title;
  yearEl.textContent = project.year || '';
  yearEl.hidden = !project.year;
  fill(html);
  nextNav.replaceChildren();
  if (prev) {
    const a = document.createElement('a');
    a.href = '#/' + category.slug + '/' + prev.slug;
    a.rel = 'prev';
    a.textContent = prev.title;
    nextNav.appendChild(a);
  }
  if (next) {
    const a = document.createElement('a');
    a.href = '#/' + category.slug + '/' + next.slug;
    a.rel = 'next';
    a.textContent = next.title;
    nextNav.appendChild(a);
  }
  if (section.hidden) {
    lastFocus = document.activeElement;
    section.hidden = false;
    pane.scrollTop = 0;
    section.classList.add('opening');
    if (still()) section.classList.remove('opening');
  } else {
    pane.scrollTop = 0;
  }
  pane.focus({ preventScroll: true });
  if (!mounted) { mounted = true; mount(pane, bar); }
  document.documentElement.classList.add('sheet-open');
  setUnder(true);
}

function close() {
  if (section.hidden) return;
  if (stopMedia) { stopMedia(); stopMedia = null; }
  closing = true;
  section.classList.add('closing');
  if (still()) finishClose();
}

export function initSheet({ still: stillFn }) {
  if (!section) build();
  still = stillFn;
  return {
    open,
    fill,
    close,
    isOpen: () => !section.hidden && !closing,
    motion: () => motionChanged(article, still),
  };
}