// Who is who: colour and initial per 名前. Pinned colours come from the
// names provider (NAMES.md); anyone else gets render.py's _hue() hash.

const registry = new Map();

export function hue(name) {
  let sum = 0;
  for (const ch of String(name)) sum += ch.codePointAt(0) * 37;
  return sum % 360;
}

export function setPeople(people = []) {
  registry.clear();
  for (const p of people) registry.set(p.name, p);
}

export function person(name) {
  return registry.get(name) || null;
}

export function colorOf(name) {
  return registry.get(name)?.color || `hsl(${hue(name)} 62% 68%)`;
}

export function initialOf(name) {
  const s = String(name || '?').trim();
  return [...s][0] || '?';
}
