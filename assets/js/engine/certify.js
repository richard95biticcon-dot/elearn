// Certificates that can be run again. The setup and the seeds are inside the
// certificate, so anyone can replay the five days and see the same result.

import { prove, settingsOf, solutionConfig, targetsFor } from './sim.js';
import { plantFaults, gradeAudit } from './audit.js';

export const PASS = {
  operator: { oral: 3 },
  systems: { oral: 4, field: true },
  examiner: { oral: 4, audit: 1 },
};
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function certificateId(seed) {
  let h = 2166136261;
  const out = [];
  for (let i = 0; i < 12; i++) {
    for (const ch of `${seed}:${i}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    out.push(ALPHABET[(h >>> 7) % ALPHABET.length]);
  }
  return `${out.slice(0, 4).join('')}-${out.slice(4, 8).join('')}-${out.slice(8).join('')}`;
}

// The setup as positions, so a certificate stays short and can't name a value
// that doesn't exist.
export const packSetup = (mission, config) => mission.controls.map((c) => settingsOf(c).findIndex((v) => String(v) === String(config[c.id])));
export function unpackSetup(mission, picks) {
  return Object.fromEntries(mission.controls.map((c, i) => {
    const v = settingsOf(c)[picks?.[i]];
    if (v === undefined) throw new Error(`The certificate names a setting that doesn\u2019t exist: ${c.label}`);
    return [c.id, v];
  }));
}

export function replay(mission, cert) {
  const config = unpackSetup(mission, cert.setup);
  const result = prove(mission, config, { seedBase: cert.seed });
  const sound = (cert.oral || []).filter((x) => x >= 0.5).length;
  const need = PASS[cert.cert] || PASS.operator;
  const audit = need.audit ? auditOf(mission, cert) : null;
  const checks = {
    sealed: result.ok,
    oral: sound >= need.oral,
    ...(need.field ? { field: Boolean(cert.field) } : {}),
    ...(audit ? { audit: audit.score >= need.audit } : {}),
  };
  return { config, result, sound, need, audit, checks, ok: Object.values(checks).every(Boolean) };
}

export function auditOf(mission, cert) {
  const { faults } = plantFaults(mission, cert.seed, 3);
  return { faults, ...gradeAudit(faults, cert.named || []) };
}

export function encode(cert) {
  const bytes = new TextEncoder().encode(JSON.stringify(cert));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decode(code) {
  const clean = String(code).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
  const cert = JSON.parse(new TextDecoder().decode(bytes));
  if (!cert || typeof cert !== 'object' || !cert.cert || !Array.isArray(cert.setup)) throw new Error('That isn\u2019t a certificate code.');
  return cert;
}

export function expires(cert, months = 12) {
  const d = new Date(cert.at);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}
export { solutionConfig, targetsFor };
