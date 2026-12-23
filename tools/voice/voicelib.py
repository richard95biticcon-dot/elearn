"""Text to speech for the studio recordings: words -> sounds (misaki) -> audio
(the Kokoro-82M voice model, run on a plain CPU).

VOICE_HOME holds the model and its voices. tools/voice/setup.sh puts them there.
"""
import json, os, re
from pathlib import Path
import numpy as np

HOME = Path(os.environ.get('VOICE_HOME', Path(__file__).resolve().parents[2] / '.voice'))
SR = 24000
LIMIT = 508   # the most sounds the model can take at once. Past that it stops mid-sentence
BREATH = 330  # and well before that it starts to rush, so long passages are said in breaths
_vocab = None; _sess = None; _g2p = {}; _voices = {}


def vocab():
    global _vocab
    if _vocab is None: _vocab = json.load(open(Path(__file__).parent / 'vocab.json'))
    return _vocab


def session(threads):
    global _sess
    if _sess is None:
        import onnxruntime as ort
        o = ort.SessionOptions(); o.intra_op_num_threads = threads; o.inter_op_num_threads = 1
        _sess = ort.InferenceSession(str(HOME / 'kokoro-q8.onnx'), o, providers=['CPUExecutionProvider'])
    return _sess


def g2p(british):
    if british not in _g2p:
        import warnings; warnings.filterwarnings('ignore')
        import espeakng_loader
        from phonemizer.backend.espeak.wrapper import EspeakWrapper
        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        if hasattr(EspeakWrapper, 'set_data_path'): EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
        from misaki import en, espeak
        _g2p[british] = en.G2P(trf=False, british=british, fallback=espeak.EspeakFallback(british=british))
    return _g2p[british]


def style(spec):
    """'af_heart', or a blend such as 'am_michael:0.6+bm_george:0.4'."""
    if spec not in _voices:
        out = 0; total = 0
        for part in spec.split('+'):
            name, _, w = part.partition(':'); w = float(w or 1)
            out = out + w * np.fromfile(HOME / 'voices' / f'{name}.bin', dtype=np.float32).reshape(-1, 256); total += w
        _voices[spec] = (out / total).astype(np.float32)
    return _voices[spec]


def sounds(text, british=False):
    ps, _ = g2p(british)(text)
    return ''.join(c for c in ps if c in vocab())


def breaths(text, british=False):
    """Splits a long passage at sentence ends into parts one breath long."""
    out, now = [], ''
    for s in re.split(r'(?<=[.!?])["\u201d\u2019]?\s+', text.strip()):
        both = f'{now} {s}'.strip()
        if now and len(sounds(both, british)) > BREATH: out.append(now); now = s
        else: now = both
    return out + [now]


def synth(text, voice, speed=1.0, british=False, threads=4):
    ids = [vocab()[c] for c in sounds(text, british)]
    if len(ids) > LIMIT: raise ValueError(f'{len(ids)} sounds is too long to say in one go: {text[:60]}...')
    st = style(voice)[min(len(ids), 509)][None]
    a = session(threads).run(None, {'input_ids': np.array([[0, *ids, 0]], dtype=np.int64), 'style': st, 'speed': np.array([speed], dtype=np.float32)})[0]
    return np.asarray(a, dtype=np.float32).reshape(-1)
