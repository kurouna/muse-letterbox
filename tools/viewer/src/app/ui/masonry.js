// masonry(grid): cards of different heights packed without holes, in a plain
// CSS grid. The grid gets tiny rows; each child spans as many as its own
// height needs (re-measured when it resizes). Reading order stays row by row;
// `dense` lets a short card fill a hole left above it.
// Returns a function that stops observing.

const ROW = 2; // px per grid row

export function masonry(grid) {
  grid.classList.add('masonry');
  const gap = () => parseFloat(getComputedStyle(grid).columnGap) || 14;
  const fit = (el) => {
    const h = el.getBoundingClientRect().height;
    el.style.gridRowEnd = `span ${Math.max(1, Math.ceil((h + gap()) / ROW))}`;
  };
  const ro = new ResizeObserver((entries) => entries.forEach((e) => fit(e.target)));
  for (const el of grid.children) { fit(el); ro.observe(el); }
  return () => ro.disconnect();
}
