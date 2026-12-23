// What is said aloud in a mission, and a short fingerprint of it. A recording
// carries the fingerprint of the words it was made from, so when somebody edits
// the words the old recording stops being used. tools/voice/render.py does the
// same sum.

const said = (m) => [m.brief?.text || '', ...(m.debrief || []).map((t) => `${t.who}: ${t.say}`)].join('\n');
const asked = (m) => (m.oral || []).map((o) => o.q).join('\n');

export function fingerprint(text) {
  let n = 2166136261;
  for (const b of new TextEncoder().encode(text)) n = Math.imul(n ^ b, 16777619) >>> 0;
  return n.toString(16).padStart(8, '0');
}

export const spoken = (m) => ({ said: fingerprint(said(m)), asked: fingerprint(asked(m)) });
