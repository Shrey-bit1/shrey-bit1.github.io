// Makes the media on a project page behave: images load lazily and warn when they have no alt,
// looping video runs only while seen and motion is on, and live iframes wait for a click.

const seen = new WeakMap();

// Before the page is on screen (in an inert document, where nothing loads): pictures wait until they come near, live
// apps and autoplaying videos wait for enhance(). Without this an iframe or video starts the moment it is inserted.
export function prepare(root) {
  for (const img of root.querySelectorAll('img')) {
    if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
  }
  for (const f of root.querySelectorAll('iframe.live[src]')) { f.setAttribute('data-src', f.getAttribute('src')); f.removeAttribute('src'); f.tabIndex = -1; }   // no Tab stop until it runs
  for (const f of root.querySelectorAll('iframe:not(.live)')) if (!f.hasAttribute('loading')) f.setAttribute('loading', 'lazy');
  for (const v of root.querySelectorAll('video[autoplay]')) { v.removeAttribute('autoplay'); v.setAttribute('data-autoplay', ''); }
}

export function enhance(root, { still }) {
  for (const img of root.querySelectorAll('img')) {
    if (!img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
    if (!img.hasAttribute('alt')) {
      img.setAttribute('alt', '');
      console.warn('Image without alt text:', img.getAttribute('src'));
    }
  }

  const videos = [...root.querySelectorAll('video')];
  const visible = new Set();
  seen.set(root, visible);
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.intersectionRatio >= 0.4) visible.add(entry.target);
      else visible.delete(entry.target);
      if (visible.has(entry.target) && !still()) entry.target.play().catch(() => {});
      else entry.target.pause();
    }
  }, { threshold: [0, 0.4] });
  for (const video of videos) {
    video.playsInline = true;
    if (!video.hasAttribute('preload')) video.setAttribute('preload', 'metadata');
    if (video.hasAttribute('autoplay') || video.hasAttribute('data-autoplay') || video.hasAttribute('loop')) {
      video.muted = true;
      video.setAttribute('muted', '');
      video.removeAttribute('autoplay');
      observer.observe(video);
    }
  }

  for (const frame of root.querySelectorAll('iframe')) {
    if (!frame.classList.contains('live')) {
      frame.setAttribute('loading', 'lazy');
      continue;
    }
    if (frame.hasAttribute('src')) {
      frame.setAttribute('data-src', frame.getAttribute('src'));
      frame.removeAttribute('src');
    }
    const button = document.createElement('button');
    button.className = 'live-run';   // not 'run': that is the running heads' class
    button.type = 'button';
    button.textContent = frame.getAttribute('data-label') || 'Run';
    button.addEventListener('click', () => {
      const src = frame.getAttribute('data-src');
      if (src) frame.src = src;
      frame.removeAttribute('tabindex');
      button.remove();
      frame.focus();
    });
    frame.before(button);
  }

  // Crop marks stop at the picture, above its caption (index.html: --cap on figure::before).
  const caps = new ResizeObserver((entries) => { for (const e of entries) e.target.parentElement?.style.setProperty('--cap', `${e.target.offsetHeight + 18}px`); });
  for (const cap of root.querySelectorAll('figure > figcaption:last-child')) caps.observe(cap);

  return () => {
    observer.disconnect();
    caps.disconnect();
    for (const video of videos) video.pause();
  };
}

export function motionChanged(root, still) {
  const visible = seen.get(root);
  if (!visible) return;
  for (const video of visible) {
    if (still()) video.pause();
    else video.play().catch(() => {});
  }
}