"""CC0 곡을 끊김 없이 도는 배경 음악으로 다듬는다.

작곡가가 도는 판을 따로 낸 곡은 그대로 쓰고, 끝이 있는 곡은 서로 가장 닮은 두 곳을 찾아 겹쳐 잇는다.
싸움 음악은 첫머리를 한 번 튼 다음부터 돈다.
mp3 는 여는 기기마다 앞에 붙는 빈 곳이 달라서, 도는 구간 뒤에 그 구간의 처음을 조금 더 붙여 둔다.
게임은 start 초부터 seconds 초 동안을 돌리므로 빈 곳이 LEAD 초보다 짧기만 하면 이음매가 맞는다.

    python3 tools/assets/music.py
"""
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from packs import OUT, fetch

RATE = 44100
LEAD, TAIL = 0.25, 0.75
LOUD = -21.0  # 모든 곡을 같은 크기로 (LUFS)

# 이름: (묶음, 파일, 구간). 구간이 없으면 원래 도는 곡, 있으면 (처음 찾을 범위, 길이 범위, 첫머리도 넣을지)
MUSIC = {
    "town_a": ("mus_inn", "Loop_The_Old_Tower_Inn.wav", None),
    "town_b": ("mus_bard", "Loop_The_Bards_Tale.wav", None),
    "field": ("mus_harvest", "harvestseason_2.mp3", ((40, 80), (79, 84), False)),
    "night": ("mus_moon", "Rising_Moon_0.mp3", ((1.5, 12), (54, 56), True)),
    "battle": ("mus_battle", "battleThemeA.mp3", ((24, 32), (51, 54), True)),
    "boss": ("mus_boss", "Juhani Junkala - Epic Boss Battle [Seamlessly Looping].wav", None),
}
# 한 번만 트는 짧은 것: (묶음, 파일, 몇 초부터, 몇 초까지, 잦아드는 시간)
STING = {"victory": ("mus_victory", "victory_0.mp3", 0.0, 9.0, 3.5)}


def read(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def features(x, hop):
    """반음 단위로 모은 소리 지도. 닮은 곳을 찾을 때만 쓴다."""
    m, n = x.mean(1), 8192
    k = (len(m) - n) // hop
    mag = np.stack([np.abs(np.fft.rfft(m[i * hop:i * hop + n] * np.hanning(n))) for i in range(k)])
    f = np.fft.rfftfreq(n, 1 / RATE)
    edges = 55 * 2 ** (np.arange(0, 85) / 12)
    bank = np.stack([mag[:, (f >= a) & (f < b)].sum(1) if ((f >= a) & (f < b)).any() else np.zeros(k)
                     for a, b in zip(edges, edges[1:])], 1)
    bank = np.log1p(bank)
    return (bank - bank.mean(1, keepdims=True)) / (np.linalg.norm(bank - bank.mean(1, keepdims=True), axis=1, keepdims=True) + 1e-9)


def seam(x, starts, lengths):
    """앞뒤 4초가 가장 닮은 두 곳 (처음, 끝)과 닮은 정도."""
    hop = 1024
    F = features(x, hop)
    fr, W = RATE / hop, int(4 * RATE / hop)
    best = (-1, 0, 0)
    for lag in range(int(lengths[0] * fr), int(lengths[1] * fr)):
        lo, hi = int(starts[0] * fr), min(int(starts[1] * fr), len(F) - lag - W)
        if hi <= lo:
            break
        same = np.concatenate([[0], np.cumsum((F[lo:hi + W] * F[lo + lag:hi + W + lag]).sum(1))])
        score = (same[W:] - same[:-W]) / W
        i = int(score.argmax())
        if score[i] > best[0]:
            best = (float(score[i]), lo + i, lag)
    score, at, lag = best
    # 파형까지 맞춘다. 반 박자 어긋남은 귀에 걸린다
    a, n = at * hop + 2 * RATE, RATE
    m = x.mean(1)
    base = m[a:a + n]
    window = range(-3 * hop, 3 * hop + 1)
    ref = np.array([np.dot(base, m[a + lag * hop + d:a + lag * hop + d + n]) for d in window])
    return a, a + lag * hop + window[int(ref.argmax())], score


def loudness(x):
    r = subprocess.run(["ffmpeg", "-nostats", "-f", "f64le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-af", "ebur128", "-f", "null", "-"],
                       input=x.tobytes(), capture_output=True, check=True).stderr.decode()
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r)[-1])


def write(name, x):
    x = x * 10 ** ((LOUD - loudness(x)) / 20)
    peak = np.abs(x).max()
    if peak > 0.9:
        x = np.tanh(x / 0.9) * 0.9
    out = OUT / "music" / f"{name}.mp3"
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f64le", "-ar", str(RATE), "-ac", "2", "-i", "-",
                    "-map_metadata", "-1", "-codec:a", "libmp3lame", "-joint_stereo", "1", "-b:a", "96k", str(out)],
                   input=x.tobytes(), check=True)
    return out


def loop(job):
    name, (pack, file, cut) = job
    x = read(fetch(pack, file))
    at, note = 0, "원래 도는 곡"
    if cut:
        a, b, score = seam(x, *cut[:2])
        n = int(1.2 * RATE)
        t = np.linspace(0, np.pi / 2, n)[:, None]
        end = x[b - n:b] * np.cos(t) + x[a - n:a] * np.sin(t)
        at = a if cut[2] else 0
        x = np.concatenate([x[a - at:b - n], end])
        note = f"{a / RATE:.1f}초와 {b / RATE:.1f}초를 이음, 닮은 정도 {score:.2f}"
    seconds = len(x) / RATE - at / RATE
    write(name, np.concatenate([x, x[at:at + int((LEAD + TAIL) * RATE)]]))
    return name, {"file": f"{name}.mp3", "start": round(at / RATE + LEAD, 5), "seconds": round(seconds, 5)}, note


def sting(job):
    name, (pack, file, a, b, fade) = job
    x = read(fetch(pack, file))[int(a * RATE):int(b * RATE)].copy()
    n = int(fade * RATE)
    x[-n:] *= (np.linspace(1, 0, n) ** 1.6)[:, None]
    write(name, x)
    return name, {"file": f"{name}.mp3", "seconds": 0}, "한 번"


def main():
    with ThreadPoolExecutor(4) as pool:
        done = [*pool.map(loop, MUSIC.items()), *pool.map(sting, STING.items())]
    (OUT / "music.json").write_text(json.dumps({n: t for n, t, _ in done}, ensure_ascii=False, indent=1) + "\n")
    for n, t, note in done:
        size = (OUT / "music" / t["file"]).stat().st_size
        print(f"{n:8} 도는 길이 {t['seconds']:6.1f}초 {size // 1024:5}KB  {note}")


if __name__ == "__main__":
    main()
