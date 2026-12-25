'use strict';
// 顔の絵 (proposals/avatar.md, faces/README.md): faces/<ID接頭辞>.svg.
// The same rules as tools/validate.py check_face(); `npm run check` compares
// the two. A face that breaks a rule is not shown (the initial stays).
// Faces load through asset://repo/ inside <img>, so no script could run anyway.

const FACE_MAX_BYTES = 10 * 1024;
const LOCAL_REF = /^#[\w.:-]*$/;
const BANNED_TAGS = /<\s*(script|foreignobject|image|iframe|object|embed|audio|video)\b/i;

function checkFace(text, size) {
  const errors = [];
  if (size > FACE_MAX_BYTES) errors.push(`${size} bytes, over 10KB`);
  const low = text.toLowerCase();
  if (low.includes('<!doctype') || low.includes('<!entity')) errors.push('DOCTYPE / ENTITY');
  const root = text.match(/<svg\b[^>]*>/i);
  if (!root) return [...errors, 'no <svg>'];
  const box = (root[0].match(/\bviewBox\s*=\s*["']([^"']*)["']/) || [])[1];
  const nums = (box || '').replace(/,/g, ' ').trim().split(/\s+/).map(Number);
  if (nums.length < 4 || !(nums[2] > 0) || Math.abs(nums[2] - nums[3]) > 1e-6) errors.push('viewBox is not square');
  if (!/<title[^>]*>\s*[^<\s][^<]*<\/title>/i.test(text)) errors.push('no <title>');
  const tag = text.match(BANNED_TAGS);
  if (tag) errors.push(`<${tag[1].toLowerCase()}>`);
  if (/\son[a-z]+\s*=/i.test(text)) errors.push('event handler');
  for (const m of text.matchAll(/\s(?:[\w-]+:)?(?:href|src)\s*=\s*["']([^"']*)["']/gi)) if (!LOCAL_REF.test(m[1].trim())) errors.push(`href ${m[1].slice(0, 40)}`);
  for (const m of text.matchAll(/url\(\s*['"]?([^)'"]*)/gi)) if (!LOCAL_REF.test(m[1].trim())) errors.push(`url(${m[1].slice(0, 40)})`);
  if (/@import/i.test(text)) errors.push('@import');
  if (low.includes('data:') || low.includes('javascript:')) errors.push('data: / javascript:');
  return errors;
}

/** prefix -> { path, errors } for every faces/<prefix>.svg */
async function loadFaces(ctx) {
  const faces = Object.create(null);
  if (!(await ctx.repo.exists('faces'))) return faces;
  for (const f of await ctx.repo.listDir('faces')) {
    const m = !f.dir && f.name.match(/^([A-Za-z]+)\.svg$/);
    if (!m) continue;
    let text = '';
    try { text = await ctx.repo.readText(f.path); } catch (e) { faces[m[1]] = { path: f.path, errors: [e.message] }; continue; }
    faces[m[1]] = { path: f.path, errors: checkFace(text, f.size ?? Buffer.byteLength(text)) };
  }
  return faces;
}

module.exports = { checkFace, loadFaces, FACE_MAX_BYTES };
