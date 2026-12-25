// On Linux and Windows the window has no title bar of its own, so the page draws these three buttons and asks the host
// to act.
const buttons: [selector: string, act: 'close' | 'minimize' | 'maximize'][] = [
  ['.wc-close', 'close'],
  ['.wc-min', 'minimize'],
  ['.wc-max', 'maximize'],
];

// where the host first puts a Mac's own buttons (trafficLightPosition in src/host/main.ts)
const MAC_AT = { x: 14, y: 12 };
let asked = '';

// A Mac draws its own buttons. In a raised look the window is a well with a rim, and they move in by --frame-in, as the
// page's own dots do (web/style.css), so they don't sit on the rim's round corner. A prototype board and the phone
// layout have no rim. The host moves them only on a Mac, so the page asks on every system and a test sees what it asked.
function placeMacButtons() {
  const body = document.body;
  const inset = body.matches('.proto, .phone')
    ? 0
    : parseFloat(getComputedStyle(body).getPropertyValue('--frame-in')) || 0;
  const x = MAC_AT.x + inset,
    y = MAC_AT.y + inset,
    at = `${x},${y}`;
  if (at === asked) return;
  asked = at;
  void Fenmyr.placeWindowButtons(x, y);
}

export function initWindowButtons() {
  for (const [selector, act] of buttons)
    document.querySelector(`#winCtl ${selector}`)?.addEventListener('click', () => window.fenmyrWindow?.[act]());
  // the look, its Panels, a prototype board and the phone layout are each a class on the body
  new MutationObserver(placeMacButtons).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  placeMacButtons();
}
