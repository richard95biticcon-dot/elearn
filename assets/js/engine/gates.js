// Four steps from watching an agent to leaving it alone, with the evidence that
// opens each one and the sign that sends you back.

import { targetsFor } from './sim.js';

export function gatesFor(mission, desk) {
  const t = targetsFor(mission);
  const person = desk.person;
  return [
    { name: 'Shadow', what: 'It works beside you and touches nothing.', when: `it matches your ${person} on ${Math.round(t.right * 100)}% of at least 100 real ${desk.units}, and you can explain every miss.`, back: 'it makes the same kind of mistake twice.' },
    { name: 'Supervised', what: 'It prepares the work. A person presses the button.', when: `two weeks pass with no harm and fewer than one in ten of its suggestions changed.`, back: 'people start approving without reading. Time a few and see.' },
    { name: 'Limited', what: 'It acts alone inside tight limits.', when: 'a month passes inside the limits, and the daily check has caught at least one thing on purpose: plant one.', back: `anything gets through that costs more than the limit was meant to allow.` },
    { name: 'On its own', what: 'It runs the ordinary work. People take the rest.', when: 'never quite. Keep the daily check, and re-test after any change to the model, the documents or the tools.', back: 'the check hasn\u2019t been looked at for a week.' },
  ];
}
