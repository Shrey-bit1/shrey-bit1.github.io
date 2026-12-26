// Motion on or off for the whole site: as the visitor set it with the switch in the foot (kept),
// else the system's reduced-motion setting. The head script puts it on <html data-motion> before
// anything draws; everything reads it live, so the switch takes effect without a reload.

const root = document.documentElement;
export const still = () => root.dataset.motion === 'off';

export function motionButton(button, then) {
  const show = () => {
    const on = !still();
    button.textContent = on ? 'Motion on' : 'Motion off';
    button.setAttribute('aria-pressed', String(on));
  };
  button.addEventListener('click', () => {
    root.dataset.motion = still() ? 'on' : 'off';
    try { localStorage.setItem('motion', root.dataset.motion); } catch {}
    show();
    then?.(!still());
  });
  show();
}
