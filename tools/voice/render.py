"""Renders the studio narration.

    python tools/voice/render.py --all                      renders whatever is new or reworded
    python tools/voice/render.py support-reach growth-job   renders those missions
    python tools/voice/render.py --samples                  renders the cast samples
    python tools/voice/render.py --index                    rebuilds assets/audio/index.json

Needs the voice model, which is not in this repository. tools/voice/setup.sh
fetches it. Set VOICE_HOME to its folder if you keep it somewhere else.
"""
import hashlib, json, os, subprocess, sys, tempfile, wave
from pathlib import Path
import numpy as np
import voicelib

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/audio'
HOME = Path(os.environ.get('VOICE_HOME', ROOT / '.voice'))
CACHE = HOME / 'cache'
SR = 24000
CAST = json.load(open(ROOT / 'content/cast.json'))
THREADS = int(os.environ.get('VOICE_THREADS', '2'))


def trim(a, thr=0.004, keep=0.03):
    idx = np.flatnonzero(np.abs(a) > thr)
    if not len(idx): return a
    k = int(keep * SR)
    return a[max(0, idx[0] - k): idx[-1] + int(0.09 * SR)]


def level(a, target=0.085):
    win = 480
    n = len(a) // win
    if n < 2: return a
    rms = np.sqrt((a[:n * win].reshape(n, win) ** 2).mean(1))
    active = rms[rms > rms.max() * 0.12]
    a = a * (target / max(1e-4, float(np.sqrt((active ** 2).mean()))))
    return np.tanh(a * 1.05) / 1.05


def machine(a):
    """Echo: a slightly narrower band and a very short, quiet reflection."""
    spec = np.fft.rfft(a); f = np.fft.rfftfreq(len(a), 1 / SR)
    spec *= 1 / (1 + (170 / np.maximum(f, 1)) ** 4) * 1 / (1 + (f / 7200) ** 6)
    b = np.fft.irfft(spec, len(a)).astype(np.float32)
    d = int(0.011 * SR); c = b.copy(); c[d:] += 0.22 * b[:-d]
    return c


def say(text, who):
    v = CAST['roles'].get(who) or CAST['staff'].get(who) or next(l for l in CAST['leads'] if l['id'] == who)
    parts = voicelib.breaths(text, v['british']) if len(text) > 300 else [text]
    key = hashlib.sha1(json.dumps([text, v['blend'], v['speed'], v['british'], v.get('machine', False), 3 if len(parts) == 1 else 4]).encode()).hexdigest()
    f = CACHE / f'{key}.npy'
    if f.exists(): return np.load(f)
    said = []
    for i, part in enumerate(parts):
        said.append(level(trim(voicelib.synth(part, v['blend'], v['speed'], v['british'], THREADS))))
        if i < len(parts) - 1: said.append(gap(0.24))
    a = np.concatenate(said)
    if v.get('machine'): a = level(machine(a), 0.082)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(f, a.astype(np.float32))
    return a


def gap(seconds): return np.zeros(int(seconds * SR), dtype=np.float32)


def join(parts):
    """parts: [(audio, pause_after)] -> (audio, [[start, end], ...])"""
    out, marks, t = [gap(0.15)], [], 0.15
    for a, pause in parts:
        marks.append([round(t, 2), round(t + len(a) / SR, 2)])
        out += [a, gap(pause)]; t += len(a) / SR + pause
    return np.concatenate(out), marks


def mp3(a, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as t: name = t.name
    with wave.open(name, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(a, -0.98, 0.98) * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', name, '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '32k', '-write_xing', '0', '-id3v2_version', '0', str(path)], check=True)
    os.unlink(name)


def pause_for(turn, nxt):
    if nxt is None: return 0.4
    if nxt['who'] == turn['who']: return 0.5
    return 0.26 if turn['say'].rstrip().endswith('?') else 0.34


def fingerprint(text):
    """The same sum as assets/js/engine/words.js, so the page can tell when a recording is out of date."""
    n = 2166136261
    for b in text.encode('utf-8'): n = ((n ^ b) * 16777619) & 0xFFFFFFFF
    return f'{n:08x}'


def words(m):
    return {'said': fingerprint('\n'.join([m['brief']['text']] + [f"{t['who']}: {t['say']}" for t in m.get('debrief') or []])),
            'asked': fingerprint('\n'.join(o['q'] for o in m['oral'])),
            'cast': fingerprint(json.dumps(CAST, sort_keys=True))}


def everything():
    for f in sorted((ROOT / 'content/missions').glob('*.json')) + sorted((ROOT / 'content/checkrides').glob('*.json')):
        old = OUT / 'marks' / f.name
        was = json.load(open(old)) if old.exists() else {}
        now = words(json.load(open(f)))
        if any(was.get(k) != v for k, v in now.items()): mission(f.stem)
    index()


def mission(mid):
    p = ROOT / 'content/missions' / f'{mid}.json'
    if not p.exists(): p = ROOT / 'content/checkrides' / f'{mid}.json'
    m = json.load(open(p)); desk = json.load(open(ROOT / 'content/desks' / f"{m['desk']}.json"))
    info = words(m)
    staff = desk['staff']['voice']
    brief = [(say(m['brief']['text'], staff), 0.8)]
    asked = [(say(o['q'], 'examiner'), 0.8) for o in m['oral']]
    if mid.startswith('level'):  # an exam's questions live in their own file, so nobody hears them early
        a, marks = join(brief); mp3(a, OUT / 'x' / f'{mid}.mp3')
        b, q = join(asked); mp3(b, OUT / 'x' / f'{mid}-oral.mp3')
        info['x'] = {'brief': marks[0], 'q': q, 'apart': True, 'len': round((len(a) + len(b)) / SR, 2)}
    else:
        a, marks = join(brief + asked); mp3(a, OUT / 'x' / f'{mid}.mp3')
        info['x'] = {'brief': marks[0], 'q': marks[1:], 'len': round(len(a) / SR, 2)}
    turns = m.get('debrief') or []
    if turns:
        for lead in CAST['leads']:
            parts = []
            for i, t in enumerate(turns):
                who = {'lead': lead['id'], 'second': f"second-{lead['second']}", 'echo': 'echo'}[t['who']]
                parts.append((say(t['say'], who), pause_for(t, turns[i + 1] if i + 1 < len(turns) else None)))
            a, marks = join(parts)
            mp3(a, OUT / lead['id'] / f'{mid}.mp3')
            info[lead['id']] = {'t': marks, 'len': round(len(a) / SR, 2)}
    (OUT / 'marks').mkdir(parents=True, exist_ok=True)
    json.dump(info, open(OUT / 'marks' / f'{mid}.json', 'w'), separators=(',', ':'))
    print(mid, {k: v['len'] for k, v in info.items() if isinstance(v, dict)}, flush=True)


def samples():
    for l in CAST['leads']:
        a, _ = join([(say(l['line'], l['id']), 0.2)]); mp3(a, OUT / 'cast' / f"{l['id']}.mp3")
    for k, line in {'echo': "I'm the agent. When I get it wrong, I'll tell you what I saw and why it made sense at the time.", 'second-a': "And I'm the one who asks what happens when it's a Friday and everyone's gone home.", 'second-b': "And I'm the one who asks what happens when it's a Friday and everyone's gone home.", 'examiner': "I'll ask about the choices you made. Take your time. There are no trick questions, only follow-up ones."}.items():
        a, _ = join([(say(line, k), 0.2)]); mp3(a, OUT / 'cast' / f'{k}.mp3')
    print('samples done')


def index():
    out = {f.stem: json.load(open(f)) for f in sorted((OUT / 'marks').glob('*.json'))}
    json.dump(out, open(OUT / 'index.json', 'w'), separators=(',', ':'))
    print('indexed', len(out))


if __name__ == '__main__':
    for arg in sys.argv[1:]:
        if arg == '--all': everything()
        elif arg == '--samples': samples()
        elif arg == '--index': index()
        else: mission(arg)
