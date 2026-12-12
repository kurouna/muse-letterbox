// "Still" redraws: when data changes under an open view (a pull, a file
// event), the view rebuilds its DOM, and every entrance animation in it
// (cards sliding in, bars growing) would play again: the whole screen
// seems to flash. Elements inserted during a still window get data-still,
// and CSS turns their entrance animations off. A view drawn by the user's
// own action (opening a route, picking a letter) still animates.

let depth = 0;
let observer = null;
let saved = []; // [view element, scrollTop] when the window opened

function mark(records) {
  for (const r of records) {
    for (const n of r.addedNodes) if (n.nodeType === 1) n.setAttribute('data-still', '');
  }
}

// A view that rebuilds its page can collapse for a moment (the stats grid
// lays out its cards after insertion), and the browser then clamps the
// scroll to the top. Put each view back where the reader was.
function keepScroll() {
  for (const [v, top] of saved) if (v.isConnected && Math.abs(v.scrollTop - top) > 1) v.scrollTop = top;
}

function begin() {
  depth += 1;
  if (depth === 1) saved = [...document.querySelectorAll('.view')].map((v) => [v, v.scrollTop]);
  if (!observer) {
    observer = new MutationObserver(mark);
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

function end() {
  depth -= 1;
  if (depth > 0 || !observer) return;
  // nodes added by the last synchronous work are delivered here, before paint
  mark(observer.takeRecords());
  keepScroll();
  const o = observer;
  // keep watching through the next frame for redraws that finish in a microtask
  requestAnimationFrame(() => {
    if (depth > 0 || observer !== o) return;
    mark(o.takeRecords());
    keepScroll();
    o.disconnect();
    observer = null;
    saved = [];
  });
}

/** True while a redraw caused by data (not by the user) is running. */
export function isStill() { return depth > 0; }

/** Run fn (sync or async) with entrance animations off for what it inserts. */
export async function still(fn) {
  begin();
  try {
    return await fn();
  } finally {
    end();
  }
}
