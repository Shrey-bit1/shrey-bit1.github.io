// Loads the project list and one project's page from content/.
// Also fixes relative urls in a loaded page so they point at the project's folder.

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
let projectsPromise = null;
const introSet = new Set();   // categories with their own lines ("intros" in projects.json)

export function loadProjects() {
  if (projectsPromise) return projectsPromise;
  projectsPromise = fetch('content/projects.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : []))
    .then((data) => {
      for (const c of (data && Array.isArray(data.intros) && data.intros) || []) if (typeof c === 'string') introSet.add(c);
      const seen = new Set();
      const out = [];
      for (const entry of (data && data.projects) || []) {
        const ok = entry &&
          typeof entry.slug === 'string' && SLUG.test(entry.slug) &&
          typeof entry.category === 'string' && entry.category !== '' &&
          typeof entry.title === 'string' && entry.title !== '';
        if (!ok || seen.has(entry.slug)) {
          console.warn('content/projects.json: left out', entry);
          continue;
        }
        seen.add(entry.slug);
        const clean = { slug: entry.slug, category: entry.category, title: entry.title };
        if (typeof entry.year === 'number' || typeof entry.year === 'string') clean.year = String(entry.year);
        out.push(clean);
      }
      return out;
    })
    .catch(() => []);
  return projectsPromise;
}

export function projectsIn(list, category) {
  return list.filter((p) => p.category === category);
}

export async function loadProject(slug) {
  const r = await fetch('content/' + slug + '/index.html', { cache: 'no-cache' });
  if (!r.ok) throw new Error('No page for ' + slug);
  return r.text();
}

const isRelative = (v) =>
  v !== '' && v[0] !== '#' && v[0] !== '/' && v[0] !== '?' && !SCHEME.test(v);

export function fixUrls(root, base) {
  for (const el of root.querySelectorAll('[src], [href], [poster], [data-src], [data-poster], [srcset]')) {
    for (const attr of ['src', 'href', 'poster', 'data-src', 'data-poster']) {
      if (el.hasAttribute(attr)) {
        const v = el.getAttribute(attr);
        if (isRelative(v)) el.setAttribute(attr, base + v);
      }
    }
    if (el.hasAttribute('srcset')) {
      const parts = el.getAttribute('srcset').split(',').map((c) => {
        const m = c.trim().match(/^(\S+)(\s[\s\S]*)?$/);
        if (!m) return c;
        return (isRelative(m[1]) ? base + m[1] : m[1]) + (m[2] || '');
      });
      el.setAttribute('srcset', parts.join(', '));
    }
  }
  for (const a of root.querySelectorAll('a')) {
    const href = a.getAttribute('href');
    if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
      a.target = '_blank';
      a.rel = 'noopener';
    }
  }
}

// A category's own few lines (content/<category>.html, for example about.html), shown beside the menu with its list.
// Only categories named in projects.json's "intros" are asked for, so no missing file is ever requested. null if none.
const intros = new Map();
export function loadIntro(category) {
  if (!intros.has(category)) {
    intros.set(category, loadProjects().then(() => (introSet.has(category)
      ? fetch(`content/${category}.html`, { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : null)).catch(() => null)
      : null)));
  }
  return intros.get(category);
}
