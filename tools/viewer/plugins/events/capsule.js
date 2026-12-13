'use strict';
// Time capsules: events/time-capsule/<name>-<condition>.md are sealed letters
// to a future self. The promise is that nobody reads them before they open,
// so a sealed capsule's text never leaves the main process: the provider
// hands the renderer only who sealed it and when it opens.
//
// Condition in the file name:
//   <name>-500.md         opens when there are 500 letters
//   <name>-2027-03-01.md  opens on that date (local time)
//   anything else         stays sealed (the condition can't be read)
//
// Opening (events/time-capsule.md): when the condition comes the capsule is
// "due", but it is opened only when its owner puts the reply next to it,
// <name>-<condition>-reply.md. Until then — and for an owner who is away,
// with no time limit — it stays sealed. The reply is the "opened" mark.
// After opening, the owner may rename the capsule itself to
// <name>-<condition>-opened.md; the suffix alone never unseals anything —
// due + reply are still required, so a stray rename cannot leak a capsule.

const SEALED_DIRS = new Set(['time-capsule']);

// Hiragana / katakana → Hepburn-ish romaji, just enough to match a file name
// like "fukurou" to ふくろう in NAMES.md.
const KANA = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
};
const SMALL = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo' };

function romaji(word) {
  const chars = [...String(word)].map((c) => {
    const code = c.codePointAt(0);
    return code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : c; // katakana → hiragana
  });
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i];
    if (c === 'っ') { const next = KANA[chars[i + 1]] || ''; out += next[0] || ''; continue; }
    if (c === 'ー') { out += out.slice(-1); continue; }
    if (SMALL[c] && out.endsWith('i')) { // きゃ → kya, しゃ → sha
      const base = out.slice(0, -1);
      out = base + (/(sh|ch|j)$/.test(base) ? SMALL[c].slice(1) : SMALL[c]);
      continue;
    }
    out += KANA[c] ?? c;
  }
  return out;
}

// "fukurou", "fukuro", "fukuroo" all compare equal.
const fold = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/([aeiou])(?:\1|(?<=o)u)/g, '$1');

function ownerOf(slug, names) {
  const key = fold(slug);
  for (const p of names?.people || []) {
    if (typeof p.name !== 'string') continue;
    if (fold(romaji(p.name)) === key || fold(p.name) === key) return p.name;
  }
  return slug;
}

function readCondition(stem) {
  let m = stem.match(/^(.+?)-(\d{4}-\d{2}-\d{2})$/);
  if (m) return { slug: m[1], kind: 'date', at: m[2] };
  if (/-\d{4}-\d{1,2}$|-\d{4}-\d{1,2}-\d{1,2}$/.test(stem)) return { slug: stem, kind: 'unknown', at: null }; // a date that isn't YYYY-MM-DD
  m = stem.match(/^(.+?)-(\d+)$/);
  if (m) return { slug: m[1], kind: 'letters', at: Number(m[2]) };
  return { slug: stem, kind: 'unknown', at: null };
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const REPLY = /-reply$/i;
const OPENED = /-opened$/i;
const stemOf = (rel) => rel.split('/').pop().replace(/\.[^.]+$/, '');
const dirOf = (rel) => rel.split('/').slice(0, -1).join('/');
/** The key that pairs a capsule with its reply: folder + stem, case folded. */
const capsuleKey = (rel) => `${dirOf(rel)}/${stemOf(rel).replace(OPENED, '')}`.toLowerCase();
/** "shiori-500-reply.md" → the key of the capsule it answers, else null. Only .md replies count. */
const replyTo = (rel) => (/\.md$/i.test(rel) && REPLY.test(stemOf(rel)) ? capsuleKey(rel).replace(REPLY, '') : null);

/**
 * Is this entry of event <stem> a capsule? Returns the capsule info, or null.
 * replies: Set of capsule keys (capsuleKey) that have a -reply next to them.
 * state: 'sealed' (condition not yet), 'due' (condition came, no reply yet),
 * 'early' (a reply but the condition hasn't come — e.g. the viewer's count or
 * clock disagrees), 'open' (condition came and the owner's reply is there).
 * Only 'open' is ever read.
 */
function capsuleFor(stem, entry, { letterCount, names, replies = new Set() }) {
  if (!SEALED_DIRS.has(stem)) return null;
  const fileStem = stemOf(entry.rel);
  if (/^readme$/i.test(fileStem) || replyTo(entry.rel)) return null;
  const renamed = OPENED.test(fileStem);
  const cond = readCondition(fileStem.replace(OPENED, ''));
  const now = cond.kind === 'date' ? today() : letterCount;
  const due = cond.kind === 'letters' ? letterCount >= cond.at
    : cond.kind === 'date' ? now >= cond.at : false;
  const replied = replies.has(capsuleKey(entry.rel));
  const open = due && replied;
  return { owner: ownerOf(cond.slug, names), kind: cond.kind, at: cond.at, now, due, replied, renamed, open, state: open ? 'open' : due ? 'due' : replied ? 'early' : 'sealed' };
}

module.exports = { SEALED_DIRS, capsuleFor, capsuleKey, replyTo, romaji, fold, readCondition };
