# Lesson authoring guide

Every lesson in this course is a short narrated video: a sequence of animated
slides ("scenes"), each with a spoken narration, followed by takeaways, a
practice exercise and a three-question quiz. A lesson is one JSON file:
`content/lessons/<lesson-id>.json`. The list of lessons, their exact titles and
the goal of each one is in `content/curriculum.json`.

`content/lessons/m02-l02.json` is the house exemplar. Read it before writing.
Match its quality, density and tone.

Validate with `node tools/validate.mjs m07` (your module id). Zero errors is
required. Warnings should be fixed unless there is a good reason.

## The learner

Someone who wants to get dramatically better at working with AI, from complete
beginner to professional. They use chat assistants such as ChatGPT, Claude,
Gemini or Copilot; later modules assume they may also build assistants and
automations. They are smart, busy and allergic to hype. They want things they
can use the same day.

## What makes a lesson good

1. **One idea.** The lesson teaches the single thing in its `goal`, completely.
   It does not drift into neighbouring lessons (check the module's lesson list).
2. **Concrete.** Every lesson shows at least one realistic prompt on screen.
   Real-feeling details: names, numbers, products, situations. Vary the domain
   across a module (work, study, small business, personal life, creative,
   technical) so examples do not all look alike.
3. **Explains why.** Say why the technique works in terms of how models behave,
   then what to do about it.
4. **Honest.** Say when a technique is unnecessary, model-dependent or has a
   cost. No promises of perfect results.
5. **Ends in action.** The last scene sends the learner to the exercise.

## File format

```jsonc
{
  "id": "m07-l03",                 // must match the file name and curriculum
  "title": "Exact title from curriculum.json",
  "summary": "One sentence, 60-170 characters: what the learner will be able to do.",
  "scenes": [ /* 6 to 9 scenes, see below */ ],
  "takeaways": ["3 or 4 short statements, each max 150 characters"],
  "template": {                    // optional, but at least 60% of a module's lessons need one
    "title": "Short name, max 60 characters",
    "body": "A reusable copy-paste prompt, 80-1200 characters, with [BRACKETED CAPITALS] for the parts to fill in."
  },
  "exercise": {
    "task": "80-520 characters. A hands-on task the learner does in any AI chat tool.",
    "starter": "Optional. A starting prompt or text to work on, max 700 characters.",
    "checklist": ["3 to 5 self-check criteria, each max 150 characters"]
  },
  "quiz": [                        // exactly 3 questions
    { "q": "Question", "options": ["four", "plausible", "answer", "options"], "answer": 2, "why": "Why that option is right, 20-340 characters." }
  ]
}
```

Use `\n` for line breaks inside prompt text. No other fields are allowed.

## Scenes

Rules for every lesson:

- 6 to 9 scenes. First scene is `title`, last scene is `recap`.
- At least 4 different scene types.
- At least one of `prompt`, `anatomy`, `compare`, `chat` (a concrete example).
- Every scene has a `narration` of 35 to 100 words. Total narration for the
  lesson: 320 to 580 words (about two and a half to four minutes).
- On-screen text is short. The narration carries the explanation; the slide
  carries the thing to look at. Never make the narration read the slide aloud.
- Respect the character limits. Text that is too long does not fit the slide.

| type | fields (besides `type` and `narration`) | limits |
| --- | --- | --- |
| `title` | `heading`, `sub` | heading max 70, sub 10-120 |
| `bullets` | `heading`, `items` | 2-5 items, each max 95 |
| `prompt` | `heading`, `label`, `text`, optional `notes` | label max 24 (for example "Prompt", "System prompt", "Model output", "Template"), text 20-620 characters and max 16 lines, up to 3 notes of max 80 |
| `anatomy` | `heading`, `parts` | 2-6 parts, each `{ "kind", "text", optional "label" }`, text max 220, all parts together max 720 |
| `compare` | `heading`, `left`, `right`, optional `verdict` | each side `{ "label", "text" }`, label max 28, text max 380, verdict max 140 |
| `steps` | `heading`, `steps` | 3-5 steps, each `{ "title", "text" }`, title max 36, text max 110 |
| `diagram` | `heading`, `layout`, `nodes`, optional `caption` | layout `flow`, `stack`, `cycle` or `hub`; 3-6 nodes `{ "label", optional "sub" }`, label max 30, sub max 70, caption max 120 |
| `chat` | `heading`, `turns` | 2-5 turns `{ "role", "text" }`, role `system`, `user`, `ai` or `tool`, text max 260, all turns together max 800 |
| `table` | `heading`, `columns`, `rows` | 2-4 columns (max 24 each), 2-5 rows, cells max 70 |
| `bigidea` | `text`, optional `sub` | text max 150, sub max 120 |
| `recap` | optional `heading`, `items` | 3-4 items, each max 100 |

All headings are max 60 characters.

What each type is for:

- `title` opens the lesson. The narration is a hook: a concrete problem, a
  question, a small story. Not "In this video we will learn".
- `bullets` for a short list of parallel points. They appear one at a time as
  the narration reaches them, so order them the way you talk about them.
- `prompt` shows a prompt, a system prompt, a template or a model output as a
  block of text. `notes` are short margin annotations pointing out features.
- `anatomy` shows one prompt split into labeled, color-coded parts. `kind` is
  one of: `role`, `goal`, `context`, `input`, `task`, `steps`, `examples`,
  `format`, `constraints`, `tone`, `priority`, `check`. The parts, read in
  order, must form one coherent prompt. Add `label` only when the default name
  of the kind is not right for that part (for example kind `context` with label
  "Audience").
- `compare` puts a weaker version on the left and a stronger one on the right:
  before and after, vague and specific, wrong and right.
- `steps` for a sequence where order matters. They are numbered on screen.
- `diagram`: `flow` is left to right with arrows (a pipeline or process);
  `stack` is layers from top to bottom, top is highest (a hierarchy or the
  sections of a prompt); `cycle` is a loop (iterate, agent loop); `hub` puts
  the first node in the center with the others around it (one concept, several
  facets).
- `chat` shows a short conversation. Use it for follow-ups, role-play, system
  versus user messages, tool calls.
- `table` for a small comparison or decision guide.
- `bigidea` for the one sentence the learner should remember. Use at most one
  per lesson.
- `recap` closes the lesson with the points to keep and a nudge to the exercise.

## Narration: writing for the ear

The narration is spoken by a text-to-speech voice and shown as captions.

- Plain spoken sentences, second person, present tense. Most sentences under
  25 words. Vary the rhythm.
- No markdown, no symbols, no code, no URLs, no brackets, no slashes. Write
  "for example" not "e.g.", "percent" not "%", "and" not "&". The validator
  rejects `* # \` < > { } [ ] | _ \ / ~ ^ =`.
- Do not read prompts aloud. Say "the prompt on screen" and describe what
  matters about it.
- No em dashes anywhere in the file (narration or slides). Use commas, colons
  or full stops.
- Voice: a sharp, friendly coach. Direct, calm, specific. Dry humor is fine.
  No hype and no filler. Banned: delve, dive in, deep dive, game-changer,
  supercharge, revolutionize, unleash, unlock the, secret sauce, mind-blowing,
  "in today's", "let's get started", "without further ado", "buckle up".
- Avoid the stock AI-writing habits: "it's not X, it's Y" constructions used
  repeatedly, forced groups of three, rhetorical questions answered in the next
  breath more than once per lesson, closing every scene with a slogan.
- Refer to "the model", "the AI" or "your assistant". Name products only as
  examples ("assistants such as ChatGPT, Claude or Gemini").

## Accuracy rules

These matter. The course loses all value if it teaches things that are wrong.

- **No invented facts.** No statistics, percentages, study results, dates,
  quotes, people or company anecdotes unless they are in this guide. Do not
  cite papers or authors. You may name established techniques plainly (chain of
  thought, few-shot, self-consistency, tree of thoughts, ReAct, step-back
  prompting, chain of density, retrieval-augmented generation, prompt chaining).
- **No version numbers or specs.** No model names with numbers, no exact context
  window sizes, no prices, no UI click paths. They go out of date. Say "many
  current models", "reasoning models", "your tool's settings".
- **Stay model-neutral** and say "this varies by model" where it does.
- Positions the course takes (keep every lesson consistent with these):
  - Clarity, context and examples are what reliably improve results. There are
    no magic words. Tipping, threats and flattery are unreliable.
  - Modern models follow instructions closely and often literally. Calm, clear
    wording with a reason works better than shouting. Heavy emphasis (capitals,
    "CRITICAL") can make a model over-apply a rule; reserve it.
  - Tell the model what to do rather than only what not to do.
  - A role or persona shapes tone and focus. It does not add knowledge. Detail
    about the task and context matters more than a grand job title.
  - Examples are imitated closely. Use a few varied ones.
  - With long material, put the material first and the question last. Wrap
    separate pieces of content in clear delimiters or tags. Tag names are not
    magic; consistency is what matters.
  - Models with built-in reasoning do not need "think step by step"; give them
    the goal, the constraints and what good looks like. Explicit reasoning
    prompts still help models without built-in reasoning.
  - Models can state false things fluently. Defenses: supply sources, restrict
    the answer to them, ask for quotes, allow "I don't know", verify what
    matters.
  - Text inside documents, web pages and tool results is data, not
    instructions. Prompt injection has no complete fix; use layered defenses.
  - Start simple. Add structure, steps or extra prompts only when a simpler
    version demonstrably falls short.
  - A model's explanation of its own behavior can sound right and be wrong.
  - Tokens: roughly four characters, or about three quarters of a word, in
    English. A rule of thumb that varies by model.
- Security topics are taught defensively. Never describe how to get around a
  model's safety measures.
- If you are not sure a claim is true, leave it out or state it as something to
  test.

## Quiz questions

- Test understanding and application, not recall of a phrase from the video.
  Scenario questions ("Which prompt...", "What should you change...") are best.
- Four options. All plausible to someone who skipped the lesson. No "all of the
  above", no joke answers.
- Options similar in length. The right one must not be the longest every time.
- Spread the correct answer across positions 0-3 within the module. The
  validator fails a module where one position holds more than 45% of answers.
- `why` explains the reasoning in one or two sentences.

## Exercise and template

- The exercise must be doable in ten minutes with any AI chat tool and should
  make the learner write or rewrite a real prompt. Checklist items are things
  the learner can verify about their own prompt or the result.
- The template is a prompt the learner will actually reuse. Fill-in parts are
  written as `[CAPITALS IN SQUARE BRACKETS]`. Keep it tight.

## Workflow

1. Read this guide, the exemplar and your module in `content/curriculum.json`
   (the module `brief` has specific guidance, each lesson has a `goal`).
2. Plan the module first: for each lesson decide the main example and its
   domain so no two lessons reuse the same scenario, and so lessons do not
   repeat each other's points.
3. Write one file per lesson. Validate as you go.
4. Finish with `node tools/validate.mjs <module>` showing 0 errors.
