#!/usr/bin/env python3
"""Découpe UNE génération audio (toutes les phrases à la suite, séparées par du silence) en fichiers mp3 nommés.
Usage : python3 scripts/split-voice.py <audio.wav|mp3> docs/voix/generation-longue-noms.txt [--out apps/web/src/ww/voice] [--noise -35] [--gap 1.5]
Il faut ffmpeg dans le PATH. Coupe le silence en début et fin de chaque phrase (garde 0,15 s) et exporte en mp3 mono 112 kbps.
Le nombre de phrases trouvées doit être égal au nombre de noms : sinon rien n'est écrit (ajuste --noise / --gap)."""
import re, subprocess, sys, pathlib

def arg(k, d):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d

src, names_file = sys.argv[1], sys.argv[2]
out = pathlib.Path(arg("--out", "apps/web/src/ww/voice")); noise, gap = arg("--noise", "-35"), float(arg("--gap", "1.5"))
names = [l.split(" ", 1)[1].strip() for l in open(names_file, encoding="utf8") if l.strip()]
log = subprocess.run(["ffmpeg", "-i", src, "-af", f"silencedetect=noise={noise}dB:d={gap}", "-f", "null", "-"], capture_output=True, text=True).stderr
h, m, sec = re.search(r"Duration: (\d+):(\d+):([\d.]+)", log).groups(); dur = int(h) * 3600 + int(m) * 60 + float(sec)
starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
# phrases = intervalles entre la fin d'un silence et le début du suivant
seg, t = [], 0.0
for s, e in zip(starts, ends + [dur] * (len(starts) - len(ends) + 1)):
    if s - t > 0.2: seg.append((t, s))
    t = e
if dur - t > 0.2: seg.append((t, dur))
print(f"{len(seg)} phrases trouvées pour {len(names)} noms")
if len(seg) != len(names):
    sys.exit("Le compte ne tombe pas juste : réessaie avec --gap plus petit/grand ou --noise (ex. -40).")
out.mkdir(parents=True, exist_ok=True)
for (a, b), n in zip(seg, names):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{max(0, a - 0.15):.3f}", "-to", f"{b + 0.15:.3f}", "-i", src, "-ac", "1", "-b:a", "112k", str(out / n)], check=True)
    print("écrit", out / n)
