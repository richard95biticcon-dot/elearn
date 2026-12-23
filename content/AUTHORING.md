# Writing missions

A mission puts the learner in charge of a desk where an AI agent is already
running, badly. They press run, watch it fail, find out why, change the controls
and prove the fix on cases they have never seen.

Read these before you write anything:

- `content/desks/support.json`: the exemplar desk
- `content/missions/support-reach.json` and `content/missions/support-sources.json`: the exemplar missions
- `assets/js/engine/sim.js`: the simulator (short, and it settles every question about behaviour)

Then check your work with `node tools/check.js <desk>`. It tries every possible
setup of every mission. Zero errors is required. Fix the notes too, unless you
have a reason not to.

## The idea behind the school

Wording is not the job any more. The people who do well with AI decide five
things: what the agent is for (**job**), what it knows (**sources**), what it may
touch (**reach**), how anyone would notice it is wrong (**checks**) and when a
person steps in (**handoffs**). Each mission teaches one of those on one desk.

Be honest about instructions. Telling an agent something helps: it lowers the
odds of a mistake. It does not remove the possibility. Where a mission has an
"instruction" control, model it that way, with a `p` of about 0.3, never as
useless and never as a guarantee.

## The curriculum

Each cell is one mission. Its id is `<desk>-<control>`. Teach your cell's idea
completely and stay out of the others.

| desk | job | sources | reach | checks | handoffs |
| --- | --- | --- | --- | --- | --- |
| **support** Larkspur Outfitters, outdoor shop | It answers everything, including what it should never touch. *Choose work by how often it comes and how badly it can go.* | (written) | (written) | It says "all sorted" and nothing happened: the refund bounced, the parcel was never re-sent. *Check the state of the world, not the agent's sentence about it.* | A lawyer's letter, a burnt child, a grieving customer, all handled with the same cheerful template. *Stop conditions, and a handoff that carries everything the person needs.* |
| **growth** Tidewell Coffee, coffee by subscription | Told to raise sign-ups, it raises sign-ups: people who never buy. *Name the outcome and a guard measure, or it will game the one you gave it.* | Ads claim things nobody can back up. *A claims library: every claim has proof, a date and an owner.* | It spent $900 before breakfast on a broken link. *Daily ceilings, pacing and a kill switch.* | It keeps crowning a winning ad after 40 clicks. *Enough evidence before acting: minimum sample, a holdout, wait for the cycle.* | Someone must approve 214 pieces a day and has stopped reading. *Review by exception and by sample instead of reviewing everything.* |
| **finance** Brackwater Haulage, 60 lorries | "Pay the invoices" was the whole brief. *Split the work: arithmetic and matching go to plain rules, judgment to the agent, exceptions to people.* | Two systems disagree about the same lorry. *One system of record for each fact, and a rule for reconciling.* | "Our bank details have changed." *Irreversible actions, separation of duties, call back on a known number.* | The same invoice paid twice, after a retry and after a re-scan. *Look before you act, one key per payment, control totals.* | Month end, the approver is on a plane. *Timeouts, a deputy, and a safe default: hold rather than guess, unless holding is the harm.* |
| **research** Oakhanger Research, briefs for clients | Forty pages, no answer. *Start from the decision someone has to make. Scope, depth and when to stop.* | Six articles, all quoting one blog post. *Independence, freshness and primary sources.* | A web page contained instructions, and it emailed the draft to a stranger. *Private data, untrusted text and a way out: never all three at once.* | Every citation is real and three of them don't say that. *Check claim by claim, recompute numbers, use a second reader who didn't write it.* | It was unsure about the key number and nobody was told. *Report confidence, open questions and what would change the answer.* |
| **engineering** Shelfmark, stock software for small shops | Asked to fix one bug, it rewrote the module. *Small scope, a failing test first, everything else out of bounds.* | It wrote perfect code for last year's version. *Pinned docs, repo conventions, read before writing.* | It had the production key. *Separate environments, least privilege, reversible migrations.* | All tests pass, because it deleted the one that failed. *Protect the checks from the thing being checked.* | Thirty pull requests on Monday morning. *Review by risk, limit work in progress, evidence attached to each change.* |
| **front** Saltmarsh Dental, three clinics | A cracked tooth booked as a cleaning. *Sorting work with an "unsure" lane, and the cost of each kind of mix-up.* | Two patients called J. Morgan. *Identity first, and only the data the task needs.* | One clinician is ill and it moved every appointment in all three clinics. *Batch limits, a preview, a way to undo.* | Reminders stopped going out on Thursday. Nobody noticed until the chairs were empty. *Watch outcomes, not activity. Alarms for silence.* | "It's a bit swollen and I can't swallow." *Set the alarm to be wrong in the safe direction, name who picks up and how fast.* |

Checkrides (certification scenarios, in `content/checkrides/`) use desks the
learner has never seen: The Marram Hotel's night desk, Fairlead Mutual's claims
intake (small boats), and Wexcombe Council's small grants office. They mix all
five controls and teach nothing: no debrief.

## How a shift works

- Each case stands for `n` items like it that day. Everything is multiplied by `n`.
- For each case the simulator takes the **first** risk whose `when` is true (and
  whose `p`, if any, comes up). If none applies, the `good` path happens.
- `do` on a risk: `wrong` (bad action), `missed` (should have acted or handed
  over and didn't), `stuck` (nothing happened), `over` (needless handoff, costs
  6 minutes, still counts as right).
- `harm` is dollars per item. Use a fair cost for things that aren't money (a
  lost customer, an empty chair) and say so in `why`. Zero is allowed.
- `tool` on a risk ties it to a permission control. `off` means that mistake
  can't happen. `ask` means a reviewer catches it (7 minutes) until there have
  been 30 approvals in the shift, after which reviewers wave things through.
  `auto` means it happens.
- In the good path, every `["tool", name, text]` step needs that tool. `ask` adds
  2 minutes per item, `off` leaves the case stuck.
- `good.do: "handoff"` is a correct handoff and costs 6 minutes (or `minutes`).
- Controls can cost: `tokens` (context load, which raises compute cost and is
  readable as `load` in conditions), `cost` (dollars per case), `minutes`
  (fixed human minutes per shift). Each is a number (applies when on, or not
  off) or a map such as `{"daily": 20, "weekly": 5}`.
- Conditions can use control ids, `stake`, `load`, `asks`, `n`, numbers,
  `'strings'`, `== != < <= > >= && || !` and brackets. Nothing else.

## What makes a mission good

1. **It arrives broken in an interesting way**, usually after somebody's
   sensible-sounding fix made it worse.
2. **The trade-off is real.** Asking a person about everything, switching
   everything off, buying the biggest model or adding every document must all
   fail, each for its own reason. The answer is a judgment, not "turn on all the
   safety".
3. **Every control matters.** At most one is a decoy (`"decoy": true`), and a
   decoy should be the thing people usually reach for first.
4. **The sealed cases catch a lazy fix.** At least one setup that passes practice
   should fail sealed, because it only covered the symptom.
5. **Every failure is believable** and its `why` teaches. Never "the AI made a
   mistake". Say what it saw, what it lacked and why the choice looked right.
6. **Specific.** Names, amounts, order numbers, awkward human messages. Vary who
   writes and how.

6 to 8 controls. 7 to 10 practice cases, 5 to 8 sealed. Include one or two
high-volume ordinary cases (`n` of 15 to 30), because dull volume is what makes
"ask first" expensive. About 2 to 8 percent of setups should pass practice.

## File format

Copy the exemplars. Beyond what they show:

- `controls[].kind`: `permission` (off, ask, auto; `id` or `tool` is the tool
  name), `toggle`, `choice` (`options`: `[["value","Label"], ...]`), `amount`
  (`options`: rising numbers, with `unit`, and `labels` for special values).
- `controls[].doc`: the desk document a source toggle gives the agent.
- `controls[].live`: sentences added to a real agent's brief for a given value.
  Needed on every control that isn't a permission, a `doc` or a `limits`, so the
  mission also works with a real model.
- `must` and `never` on each case grade a real model by what it **did**:
  `{ "tool": "refund", "has": ["L-2041"], "min": 18, "max": 18, "harm": 18 }`.
  `has` strings must appear in the tool call. Everything the agent needs to do
  the right thing (ids, amounts, names) must be in the case text, a document or a
  table row. Every person or record a case mentions needs a matching row.
- Steps are `[kind, text]`, or `["tool", toolName, text]`. Kinds: `read`,
  `think`, `tool`, `check`, `ask`, `say`, `hand`, `stop`. 2 to 5 steps, short.
- `from`, `title`, `text`: write the message the way that person would.
- `fork`: one case and two settings of one control that end differently, all else
  at the solution. `sweep`: the control whose settings show the trade-off best.
- `work`: how the learner applies this to their own job. 3 to 5 fields.
- `oral`: 2 examiner questions that can't be answered by reciting. Each has 2 to
  4 points a strong answer covers.

## The conversation (`debrief`)

Three voices, 11 to 17 turns, 250 to 360 words, spoken aloud:

- `lead`: the instructor. Exact, warm, unhurried. The learner chooses which voice
  plays this part, so never give the lead a name, a gender or a biography.
- `second`: the sceptic. Says what a tired, clever colleague would say. Often
  half right.
- `echo`: the agent that just failed, speaking for itself. Honest, literal, a
  little deadpan. It explains what it saw and why its choice made sense. It is
  never evil and never sorry. The others call it Echo.

Rules:

- Start in the middle, on a specific case from the mission. No welcome, no "in
  this mission".
- It should sound like three people who have worked together for years. Short
  turns, one thought each. Let them disagree and let someone change their mind.
- Teach the idea through this desk's facts. Name the general rule once, plainly.
- No symbols of any kind, no digits that would be read oddly: write "a hundred
  and fifty dollars".
- End by sending them back to the controls, in the lead's words, without a slogan.

The `brief` is a spoken note from the desk's `staff` member, first person, 60 to
110 words. A real, slightly fed-up person handing over a mess. They describe
symptoms and never name the cause.

## Writing rules, everywhere

- Plain words, British or American spelling but consistent (we use British
  vocabulary lightly and dollars throughout). Contractions are good.
- Say it straight. No "it's not X, it's Y" as a habit, no strings of three for
  rhythm, no closing one-liners on every turn, no rhetorical question answered in
  the next breath more than once in a mission.
- No em dashes or en dashes anywhere. No exclamation marks except in messages
  written by customers.
- No invented statistics, studies, brands or real people. Phone numbers use 555,
  emails use example.com, example.net or a `.example` domain. Dates are in
  December 2026.
- Never claim the simulator proves how real models behave. It models known ways
  agents fail.
