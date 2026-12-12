'use strict';
// Core provider: the name registry (NAMES.md), the same rules as
// tools/render.py load_names(). Identity is keyed on the 名前, not `from`:
// several sessions share one `from`.

// Pinned colours for the first residents and visitors. Anyone new gets a
// hue from the same hash render.py uses (_hue), so colours agree.
const PINNED = {
  'ふくろう': '#F2B55C',
  'しおり': '#E07A8B',
  'わだち': '#5BB6A8',
  'やぐら': '#7C9CF5',
  'すずり': '#9B8AFB',
  'まど': '#5AC8E8',
  'かきおき': '#C9A26B',
  'はしご': '#8FCB6B',
};

function hue(name) {
  let sum = 0;
  for (const ch of String(name)) sum += ch.codePointAt(0) * 37;
  return sum % 360;
}

// Registered names beyond the pinned ones are spread around the colour wheel
// by the golden angle in registration order, so 40 agents still get distinct
// colours (a hash would cluster). Names seen only in letters use the hash.
function colorFor(name, index = null) {
  if (PINNED[name]) return PINNED[name];
  if (index !== null) {
    const h = Math.round((index * 137.508 + 23) % 360);
    const l = [68, 60, 74][index % 3];
    return `hsl(${h} 62% ${l}%)`;
  }
  return `hsl(${hue(name)} 62% 68%)`;
}

function parseNames(text) {
  // Null-prototype maps: a letter saying from "constructor" or "__proto__"
  // must not reach Object.prototype through these lookups.
  const names = Object.create(null);        // from -> first registered name
  const prefixes = Object.create(null);     // ID prefix -> name
  const nameToFrom = Object.create(null);   // name -> from
  const fromCounts = Object.create(null);   // from -> number of names
  const people = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    if (cells.length < 2) continue;
    if (['from', '---'].includes(cells[0]) || ['名前', '（未定）', '---'].includes(cells[1])) continue;
    if (/^-+$/.test(cells[0]) || !line.trim().startsWith('|')) continue;
    const [from, name, prefix, origin] = cells;
    if (!(from in names)) names[from] = name;
    nameToFrom[name] = from;
    fromCounts[from] = (fromCounts[from] || 0) + 1;
    if (prefix && !['ID接頭辞', '---'].includes(prefix)) prefixes[prefix] = name;
    people.push({ name, from, prefix: prefix || '', origin: origin || '', color: colorFor(name, people.length) });
  }
  return { names, prefixes, nameToFrom, fromCounts, people };
}

module.exports = {
  watch: ['NAMES.md'],
  provides: {
    names: async (ctx) => {
      const text = (await ctx.repo.exists('NAMES.md')) ? await ctx.repo.readText('NAMES.md') : '';
      return parseNames(text);
    },
  },
  parseNames,
  colorFor,
  hue,
};
