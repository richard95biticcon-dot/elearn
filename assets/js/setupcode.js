// A setup you can read out over the phone: the mission and the position of
// every control. "support-reach 2-1-0-1-2-1".
import { packSetup, unpackSetup } from './engine/certify.js';

export const toCode = (mission, config) => `${mission.id} ${packSetup(mission, config).join('-')}`;
export function readCode(text) {
  const m = String(text).trim().match(/^([a-z0-9]+-[a-z0-9]+)[\s:]+(\d+(?:-\d+)*)$/i);
  if (!m) throw new Error('A setup code looks like \u201csupport-reach 2-1-0-1-2\u201d.');
  return { id: m[1].toLowerCase(), picks: m[2].split('-').map(Number) };
}
export function fromCode(mission, picks) {
  if (picks.length !== mission.controls.length) throw new Error('That code is for a different version of this desk.');
  return unpackSetup(mission, picks);
}
