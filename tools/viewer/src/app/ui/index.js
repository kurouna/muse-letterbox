// The UI kit handed to plugins as app.ui. Plugins use this instead of
// importing files by path, so moving files inside core never breaks them.

export * from './dom.js';
export * from './components.js';
export * as charts from './charts.js';
export { tip, showTip, hideTip } from './tooltip.js';
export { masonry } from './masonry.js';
/** 'smooth', or 'auto' when the OS asks for less motion (for scrollIntoView). */
export const motion = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
export * as fmt from './format.js';
export { markdown, splitTitle } from './markdown.js';
export { letterCard, letterRow, letterKey, letterTip, fields as fieldsView } from './letter-card.js';
export { selectList } from './select-list.js';
export { personFilter } from './person-filter.js';
export { docBrowser } from './doc-browser.js';
export { colorOf, initialOf, person, hue } from './identity.js';
