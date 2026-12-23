# The voices

Every debrief, handover note and exam question is recorded, so it sounds the same for everyone and works offline. Four instructors each record every debrief. Learners pick one and can switch in the middle of a sentence.

The cast is in `content/cast.json`. No voice belongs to a real person. Each is a blend of the stock voices that come with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), an open voice model under the Apache 2.0 licence.

## Changing what they say

Fetch the model once:

```bash
tools/voice/setup.sh
```

Edit the text in the mission file, then record whatever is new or reworded:

```bash
.voice/venv/bin/python tools/voice/render.py --all
```

A whole mission takes two or three minutes on two processor cores. Lines that haven't changed are reused, so a small edit takes seconds.

Nothing goes wrong if you forget. Each recording carries a fingerprint of the words it was made from, and the page won't play one that no longer matches. On claude.ai the conversation is then spoken live, with a voice for each speaker. Elsewhere it's shown as text until you record it. `npm run check` lists the missions that need it.

## Changing who says it

`blend` in `content/cast.json` mixes stock voices by weight, such as `am_michael:0.6+bm_george:0.4`. `speed` is 1 for normal. Record the samples again to hear it:

```bash
.voice/venv/bin/python tools/voice/render.py --samples
```

To use real people instead, record the same lines and save each file under the same name. The page needs the start and end of every turn, in seconds, in `assets/audio/marks/<mission>.json`. Leave `said` and `asked` out of that file and the page won't compare the words.

## Where things are

| Folder | What's in it |
| --- | --- |
| `assets/audio/<instructor>/` | One debrief for each mission |
| `assets/audio/x/` | Handover notes and the examiner's questions. Exam questions sit in files of their own, so nobody hears them early |
| `assets/audio/cast/` | The samples in the voice picker |
| `assets/audio/marks/` | When each turn starts and ends, and the fingerprints. `--index` packs these into `assets/audio/index.json` |

espeak-ng, under the GPL, helps with unusual words while recording. None of it ships with the site.
