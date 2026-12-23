# Checkride

A practical school for people who run AI agents. There are no lectures and no prompts to copy. Learners take over a simulated desk where an agent has been set up badly, find out why it goes wrong, fix it, and prove the fix holds on five days they haven't seen.

It covers 30 desks across six kinds of work, with trainings, bootcamps and three certifications built from them. A certificate holds the setup that passed, so anyone can run it again and watch it hold.

## Look at it

The site is plain files, with nothing to build. From this folder:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. Everything works except accounts, payments and the parts that need Claude.

## What's inside

| | |
| --- | --- |
| **Missions** | Six companies, five controls each: the job, the sources, what it can reach, how it's checked, and when a person steps in |
| **The five steps** | Break it, learn why, rebuild it, prove it on sealed days, then set up the same thing at your own work |
| **Sandbox** | Any desk with nothing at stake. Run the simulator, or put a real Claude model on it with tools that refuse and approvals you answer |
| **Your own job** | Describe work you'd hand to an agent and Claude builds a simulator of it, checked before you see it |
| **Voices** | Four instructors with their own way of putting things. Switch at any point in a debrief |
| **Checkrides** | An unfamiliar desk, a clock, five sealed days, and an examiner who asks why |

The simulated agent is a stand-in that follows written rules. It lets everyone meet the same mistakes, and it's why a certificate can be replayed exactly. The page says so wherever it matters.

## Sell it

`server/` adds accounts, card payments, sealed exams, signed certificates and an owner's console. It needs Node 22.13 or newer and keeps everything in one SQLite file.

```bash
npm install
```

```bash
cp .env.example .env
```

Put your email and a password in `.env`, then start it and sign in:

```bash
npm start
```

Your console is at `/#console`. Set prices, bootcamp dates and hosts there, see who has asked for a place, and see how each learner is doing. `.env.example` explains every setting.

| To do this | Set |
| --- | --- |
| Take cards | `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Or paste a payment link from any provider into the console and give access yourself |
| Turn on the instructor, examiner, live desks and own-job simulators | `ANTHROPIC_API_KEY` and `CLAUDE_MODEL`. Without them, you mark exam answers in the console |
| Send emails | `MAIL_HOOK` |

To put it online with Docker, keep `/data` on a disk that's backed up:

```bash
docker build -t checkride .
```

```bash
docker run -p 8080:8080 --env-file .env -v checkride:/data checkride
```

The server holds back what it should: paid missions until they're paid for, sealed cases and exam questions always. On a static host, everything is public.

## Before you charge anyone

- The prices in `content/catalog.json` are suggestions. So is the name, which lives in `assets/js/brand.js`. Check that nobody else has it.
- Bootcamps need a person to host one live session a week. The site runs the rest.
- Add your terms, privacy notice and contact address in `assets/js/brand.js`.
- The certificates are yours. No outside body accredits them, and the site doesn't claim one does.

## Change it

| To change | Look in |
| --- | --- |
| A mission, desk or exam | `content/`, with `content/AUTHORING.md` as the guide |
| Programmes, what they contain and cost | `content/catalog.json` |
| The voices | `tools/voice/README.md` |
| The simulator | `assets/js/engine/` |
| The look | `assets/css/base.css` |

After changing content, check it. This runs every possible setup of every desk, and fails a mission that's too easy, can't be won, or has a control that doesn't matter:

```bash
npm run check
```

```bash
npm run build
```

## Test it

```bash
npm test
```

The browser tests need Playwright and are skipped without it:

```bash
npm install --no-save playwright && npx playwright install chromium
```

## Credits

The recordings use [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). The typefaces are Archivo, B612 and B612 Mono, from Google Fonts under the Open Font License. The companies and people in the missions are invented.
