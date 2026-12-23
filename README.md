# Promptwright

A complete video course platform for learning to communicate with AI, from a
first prompt to production systems.

- **285 video lessons** in 27 modules and 6 stages, about 17 hours in total
- Every lesson: a narrated, animated video, key takeaways, a hands-on exercise
  with a checklist, a three-question quiz and (for most) a reusable prompt template
- **Prompt library** with 276 copy-and-fill templates, a **glossary** of 178 terms,
  a **level finder**, a **review drill** and per-stage **certificates**
- A copyable **cheat sheet** of takeaways on every module page, autoplay to the next
  lesson, and search across lessons, terms and templates
- An **AI coach** for practice attempts: built in when the site runs as a Claude
  artifact, and a copy-paste coaching prompt for any other AI chat everywhere else
- Progress, XP, ranks (Novice to Master), bookmarks and notes, saved in the browser
- No build step, no backend, no dependencies: plain HTML, CSS and JavaScript modules

## What "video" means here

Lessons are not filmed. Each one is a script of scenes that the built-in player
renders as animated slides with spoken narration, captions, a seek bar, speed
control and full screen. Narration uses, in order of preference:

1. Claude's voice, when the site runs as a Claude artifact
2. The browser's built-in speech (Web Speech API)
3. Captions only, timed like the narration, when no voice is available

Because lessons are data, they stay sharp at any size, reflow into a portrait
layout on phones, and can be edited in a text editor.

## Run it

Any static file server works. From the repository root:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` straight from disk does
not work, because browsers block module scripts and `fetch` on `file://`.

## Deploy it

The repository root is the site. For GitHub Pages: Settings, Pages, "Deploy from
a branch", pick the branch and `/ (root)`. Netlify, Vercel, Cloudflare Pages or
any web server work the same way with no build command.

## Layout

```
index.html                 page shell
assets/css/app.css         site styles and design tokens
assets/css/stage.css       the video stage and player controls
assets/js/main.js          boot, top bar, hash router
assets/js/player.js        lesson player (clock, reveals, captions, controls)
assets/js/scenes.js        renders each scene type as a slide
assets/js/narrator.js      narration engines
assets/js/store.js         progress, XP, ranks, settings (localStorage)
assets/js/views/           one file per page
content/curriculum.json    the course outline: stages, modules, lesson titles and goals
content/lessons/*.json     one file per lesson (the source you edit)
content/modules/*.json     generated: each module's lessons bundled for the player
content/glossary.json      glossary terms
content/AUTHORING.md       how to write a lesson (schema, style, accuracy rules)
tools/validate.mjs         checks lesson files against the schema
tools/build-catalog.mjs    builds the generated files the site loads
```

## Editing content

1. Edit or add a file in `content/lessons/` following `content/AUTHORING.md`.
   New lessons also need an entry in `content/curriculum.json`.
2. Check it: `node tools/validate.mjs m07` (one module) or `node tools/validate.mjs` (all).
3. Rebuild the indexes the site loads: `node tools/build-catalog.mjs`.

The generated files (`content/catalog.json`, `library.json`, `quizbank.json`,
`placement.json` and `content/modules/`) are committed so the site runs without
Node. The player reads lessons from `content/modules/`, so a lesson edit shows
up only after the rebuild.

## Renaming the course

The name appears in `index.html` (title, description, loading screen), in
`assets/js/main.js` (`BRAND` and the top bar), in `assets/js/certificate.js` and
in the progress storage key in `assets/js/store.js`.
