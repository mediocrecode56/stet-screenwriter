// STET starts with its window hidden (main.js) and shows it in one go once everything it restores
// (theme, panels, toolbar, the screenplay) is in place and painted. Until then the page has the
// class "starting": panels and menus take their place without moving (motion.js), and no CSS
// transition runs (style.css).
//
// Once the window is on screen, its contents come up in one soft fade (class "opening": style.css),
// so nothing the window system does as it shows the window (a resize, a last layout pass) is seen
// as a jump: the bar colour first, then everything in place. The fade waits until the page has the
// window's size: on a Mac a maximized window grows only as it is shown (on Windows it has its size before
// that: main.js). Nothing glides to its new place meanwhile either.

let done = false;
const SIZE_MS = 400; // the longest the page is waited for

/** The page is laid out at `size`, the window's own. */
function sized(size) {
  return new Promise((resolve) => {
    const end = performance.now() + SIZE_MS;
    const look = () => {
      // (a pixel or two apart is only the rounding of a display scale)
      if (!size?.width || (Math.abs(innerWidth - size.width) <= 2 && Math.abs(innerHeight - size.height) <= 2) || performance.now() > end) resolve();
      else setTimeout(look, 8);
    };
    look();
  });
}

/** STET has started (or needs to be seen now: a question while starting): show the window. */
export function started() {
  if (done) return;
  done = true;
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) root.classList.add('opening');
  root.classList.remove('starting');
  const open = () => {
    if (!root.classList.contains('opening')) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      root.classList.replace('opening', 'opened');
      setTimeout(() => root.classList.remove('opened'), 340); // (so a menu added later doesn't fade up the same way)
    }));
  };
  // (with no fade to cover them, the contents are painted before the window is shown)
  const painted = still ? new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) : Promise.resolve();
  painted.then(() => window.stet.invoke('app:ready')).then(sized).then(open, open);
  setTimeout(() => root.classList.remove('opening'), 2000); // (never left faded, whatever happens)
}
setTimeout(started, 6000); // (nor hidden, should starting stop halfway)
