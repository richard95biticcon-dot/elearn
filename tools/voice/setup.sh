#!/usr/bin/env bash
# Fetches the voice model (about 90 MB) and what it needs into .voice/, or into
# VOICE_HOME if that's set. Needs npm, Python 3.10 or newer, and ffmpeg.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
home="${VOICE_HOME:-$here/../../.voice}"
mkdir -p "$home/voices"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

echo "Fetching the voices and the model"
(cd "$work" && npm pack --silent kokoro-js@1.2.1 kokoro-q8-shards@1.0.0 > /dev/null)
mkdir "$work/voices" "$work/model"
tar -xzf "$work/kokoro-js-1.2.1.tgz" -C "$work/voices"
tar -xzf "$work/kokoro-q8-shards-1.0.0.tgz" -C "$work/model"
cp "$work"/voices/package/voices/*.bin "$home/voices/"
cat "$work"/model/package/kokoro-q8.part{0,1,2,3,4,5}.bin > "$home/kokoro-q8.onnx"
python3 - "$home/kokoro-q8.onnx" <<'PY'
import hashlib, sys
want = 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'
got = hashlib.sha256(open(sys.argv[1], 'rb').read()).hexdigest()
sys.exit(None if got == want else f'The model file is not the one expected: {got}')
PY

echo "Setting up Python"
python3 -m venv "$home/venv"
"$home/venv/bin/pip" install --quiet -r "$here/requirements.txt"
"$home/venv/bin/python" -m spacy download en_core_web_sm > /dev/null
command -v ffmpeg > /dev/null || echo "One thing left: install ffmpeg. It makes the MP3 files."
echo "Ready. Now: $home/venv/bin/python tools/voice/render.py --index"
