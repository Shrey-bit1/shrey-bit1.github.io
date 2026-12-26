// The site without WebGL: a still picture of the room and the same pages, drawn by hand.
// index.html calls startStill() on the few computers where the room cannot draw.

import { loadProjects, projectsIn, loadProject, loadIntro, fixUrls } from './content.js';
import { initSheet } from './sheet.js';
import { still } from './motion.js';

const HASH = /^#\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?\/?$/;

export function startStill(items) {
  document.documentElement.classList.add('no-gl', 'plotted');

  const img = document.createElement('img');
  img.src = 'room.png';
  img.alt = 'The room: a desk by the window, drawn in line';
  img.style.cssText = 'width:100%;height:100%;object-fit:contain';
  document.getElementById('picture').appendChild(img);

  const menu = document.getElementById('menu');
  const list = document.getElementById('list');
  const titleEl = document.getElementById('title');
  const subEl = document.getElementById('sub');
  const folio = document.getElementById('folio');
  const sheet = initSheet({ still });

  const links = items.map((item) => {
    const a = document.createElement('a');
    a.href = '#/' + item.slug;
    a.textContent = item.title;
    return a;
  });
  menu.replaceChildren(...links);

  let projects = [];
  const cache = new Map();
  let shown = null;

  function render() {
    const m = location.hash.match(HASH);
    let index = m ? items.findIndex((it) => it.slug === m[1]) : -1;
    if (m && index === -1) history.replaceState(null, '', '#/');
    const item = index === -1 ? null : items[index];
    let project = null, pIndex = -1;
    const inCat = item ? projectsIn(projects, item.slug) : [];   // the list on the category page, and the neighbours of a project
    if (item && m[2]) {
      pIndex = inCat.findIndex((p) => p.slug === m[2]);
      if (pIndex === -1) history.replaceState(null, '', '#/' + item.slug);
      else project = inCat[pIndex];
    }

    links.forEach((a, i) => (i === index ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    titleEl.textContent = item ? item.title : 'Shrey Tatamiya';
    subEl.textContent = item ? item.sub : 'Computational design and architecture';

    list.replaceChildren();
    const intro = document.getElementById('intro');
    intro.replaceChildren();
    if (item && !project) loadIntro(item.slug).then((html) => {
      if (!html || location.hash.match(HASH)?.[1] !== item.slug) return;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      fixUrls(doc.body, 'content/');
      intro.replaceChildren(...doc.body.childNodes);
    });
    if (item && !project) {
      for (const p of inCat) {
        const row = document.createElement('span');
        const a = document.createElement('a');
        a.href = `#/${item.slug}/${p.slug}`;
        a.textContent = p.title;
        row.appendChild(a);
        if (p.year) {
          const y = document.createElement('span');
          y.className = 'yr';
          y.textContent = p.year;
          row.appendChild(y);
        }
        list.appendChild(row);
      }
    }

    folio.textContent = project ? `${index + 2}.${pIndex + 1}` : index === -1 ? '1' : String(index + 2);
    document.title = project ? `${project.title} · Shrey Tatamiya` : item ? `${item.title} · Shrey Tatamiya` : 'Shrey Tatamiya';

    if (project) {
      shown = project.slug;
      sheet.open({ project, category: item, prev: inCat[pIndex - 1] ?? null, next: inCat[pIndex + 1] ?? null,
        html: cache.has(project.slug) ? cache.get(project.slug) : null });
      if (!cache.has(project.slug)) {
        loadProject(project.slug).then(
          (text) => { cache.set(project.slug, text); if (shown === project.slug) sheet.fill(text); },
          () => { if (shown === project.slug) sheet.fill('error'); },
        );
      }
    } else {
      shown = null;
      sheet.close();
    }
  }

  // Day and night by the word button (the lamp belongs to the 3D page): the colours as the head script sets them.
  const theme = document.getElementById('theme'), root = document.documentElement;
  const showTheme = () => {
    const dark = root.dataset.theme === 'dark';
    theme.textContent = dark ? 'Day' : 'Night';
    let paper = null; try { paper = localStorage.getItem(dark ? 'paper-night' : 'paper-day'); } catch {}
    root.style.setProperty('--paper', paper || (dark ? '#000000' : '#ffffff'));
  };
  theme.addEventListener('click', () => {
    if (root.dataset.theme === 'dark') delete root.dataset.theme; else root.dataset.theme = 'dark';
    try { localStorage.setItem('theme', root.dataset.theme === 'dark' ? 'dark' : 'light'); } catch {}
    showTheme();
  });
  showTheme();

  addEventListener('hashchange', render);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const m = location.hash.match(HASH);
    if (m && m[2]) location.hash = '#/' + m[1];
    else if (m) location.hash = '#/';
  });
  loadProjects().then((all) => { projects = all; render(); });
}