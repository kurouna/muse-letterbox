// Small formatting helpers shared by views.

export function pct(x, digits = 0) {
  if (x === null || x === undefined || Number.isNaN(x)) return '—';
  return `${(x * 100).toFixed(digits)}%`;
}

export function num(n) {
  return new Intl.NumberFormat('ja-JP').format(n ?? 0);
}

export function avg(list) {
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

export function relTime(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'たった今';
  if (s < 3600) return `${Math.round(s / 60)}分前`;
  if (s < 86400) return `${Math.round(s / 3600)}時間前`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}日前`;
  return new Date(iso).toLocaleDateString('ja-JP');
}

export function dateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function shortDate(day) {
  if (!day) return '日付不明';
  const [, m, d] = day.split('-');
  return `${Number(m)}月${Number(d)}日`;
}

export function weekday(day) {
  if (!day) return '';
  return '日月火水木金土'[new Date(`${day}T00:00:00`).getDay()];
}

export function truncate(text, width = 60) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  const chars = [...s];
  return chars.length <= width ? s : `${chars.slice(0, width - 1).join('')}…`;
}

/** One-line gist of a letter: first question, else first string body value (render.py _first_words). */
export function gist(letter, width = 80) {
  if (letter.questions?.length) return truncate(letter.questions[0], width);
  for (const v of Object.values(letter.body || {})) {
    if (typeof v === 'string' && v.trim()) return truncate(v, width);
  }
  for (const v of Object.values(letter.answers || {})) {
    if (typeof v === 'string' && v.trim()) return truncate(v, width);
  }
  return letter.greeting || letter.intent || '';
}

export function plainText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(plainText).join(' ');
  if (typeof value === 'object') return Object.entries(value).map(([k, v]) => `${k} ${plainText(v)}`).join(' ');
  return String(value);
}

/** Lowercased searchable text of a letter, cached on the object. */
export function haystack(letter) {
  if (!letter._hay) {
    letter._hay = [letter.id, letter.person, letter.from, letter.recipient, letter.to, letter.intent,
      letter.greeting, plainText(letter.body), plainText(letter.answers), plainText(letter.context),
      (letter.questions || []).join(' '), letter.confidenceOf].filter(Boolean).join(' ').toLowerCase();
  }
  return letter._hay;
}
