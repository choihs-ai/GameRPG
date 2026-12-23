"""CC0 녹음 샘플을 게임 사건별로 골라 앞뒤 빈 곳을 자르고 크기를 맞춘다.

한 줄에 여러 파일을 적으면 번갈아 쓰는 변형이고, 괄호로 묶으면 겹쳐서 한 소리로 만든다.
한 음이 길게 울리는 「띵」 소리는 재 보고 자동으로 막는다.
아이폰과 아이패드에서 다 열리게 mp3 로 뽑는다.

    python3 tools/assets/sounds.py
"""
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from packs import OUT, fetch

RATE = 44100
RING_LIMIT = 0.25  # 900Hz 위에서 60Hz 폭 하나에 몰린 에너지 비율. 동물 목소리는 예외
R = "RPG Sound Pack/"
S = "Fantozzi-footsteps/ogg/Fantozzi-"
D = "qubodup-DoorSet/ogg/qubodup-Door"
Q = "qubodupSqueakyRat/qubodupSqueakyRat"

# 이름: (크기 dB, [소리 ...]). 소리는 (묶음, 파일) 또는 겹칠 것의 목록 [(묶음, 파일, 크기, 저역통과 Hz, 쓸 구간)]
SOUNDS = {
    "step_grass": (-26, [("sfx_steps", f"{S}Sand{n}.ogg") for n in ("L1", "R1", "L2", "R2", "L3", "R3")]),
    "step_stone": (-26, [("sfx_steps", f"{S}Stone{n}.ogg") for n in ("L1", "R1", "L2", "R2", "L3", "R3")]),
    "swing": (-20, [("sfx_swish", f"swish-{n}.wav") for n in (1, 3, 7, 9)]),
    "swing_heavy": (-17, [("sfx_rpg", R + "battle/swing.wav"), ("sfx_rpg", R + "battle/swing3.wav")]),
    "draw": (-22, [("sfx_rpg", R + "battle/sword-unsheathe2.wav")]),
    "hit": (-15, [("sfx_punch", f"hits/hit{n:02}.mp3.flac") for n in (9, 14, 13, 18)]),
    "hit_heavy": (-12, [("sfx_punch", f"hits/hit{n:02}.mp3.flac") for n in (20, 22, 27)]),
    "hit_dummy": (-16, [("sfx_wood", f"wood_hit_{n:02}.ogg") for n in (4, 7, 1, 8)]),
    "dummy_break": (-14, [("sfx_wood", "wood_breaking_01.ogg")]),
    "hurt": (-14, [("sfx_punch", f"hits/hit{n:02}.mp3.flac") for n in (7, 33, 35)]),
    "roll": (-20, [("sfx_rpg", R + "inventory/cloth-heavy.wav"), ("sfx_rpg", R + "inventory/cloth.wav")]),
    "hoe": (-15, [
        [("sfx_punch", "hits/hit33.mp3.flac", 0.7, 260), ("sfx_shovel", "shovel_0.ogg", 0.8, 5200), ("sfx_steps", S + "SandL1.ogg", 0.5, 6000)],
        [("sfx_punch", "hits/hit35.mp3.flac", 0.7, 240), ("sfx_shovel", "shovel_0.ogg", 0.7, 4200), ("sfx_steps", S + "SandR3.ogg", 0.6, 6000)],
        [("sfx_punch", "hits/hit07.mp3.flac", 0.7, 260), ("sfx_shovel", "shovel_0.ogg", 0.8, 4700), ("sfx_rpg80", "stones_04.ogg", 0.25, 5000)],
    ]),
    "hoe_stone": (-15, [[("sfx_shovel", "shovel_0.ogg", 0.7, 6000), ("sfx_rpg80", "item_stone_01.ogg", 0.9, 5000)]]),
    "anvil": (-20, [[("sfx_anvil", "forger_0.ogg", 0.7, 5200, cut), ("sfx_punch", f"hits/hit{n:02}.mp3.flac", 0.75, 420)] for cut, n in (((0.03, 0.34, 0.07), 20), ((0.33, 0.63, 0.06), 22), ((0.63, 0.95, 0.05), 27))]),
    "plant": (-22, [("sfx_steps", S + "SandR2.ogg")]),
    "water": (-20, [("sfx_misc", "splash_01.ogg"), ("sfx_misc", "splash_02.ogg")]),
    "harvest": (-19, [("sfx_rpg80", "item_misc_02.ogg"), ("sfx_rpg80", "item_misc_04.ogg")]),
    "pickup": (-20, [("sfx_rpg80", "item_wood_01.ogg"), ("sfx_rpg80", "item_wood_03.ogg")]),
    "coins": (-19, [("sfx_rpg80", f"item_coins_{n:02}.ogg") for n in (1, 2, 3)]),
    "coins_many": (-18, [("sfx_rpg80", "item_coins_04.ogg")]),
    "door_open": (-19, [("sfx_door", D + "Open01.ogg"), ("sfx_door", D + "Open05.ogg")]),
    "door_close": (-18, [("sfx_door", D + "Close06.ogg"), ("sfx_door", D + "Close08.ogg")]),
    "window_open": (-21, [("sfx_page", "book_flip.8.ogg")]),
    "window_close": (-23, [("sfx_page", "book_flip.4.ogg")]),
    "tap": (-25, [("sfx_misc", "switch_01.ogg")]),
    "system": (-20, [("sfx_misc", "paper_02.ogg")]),
    "level_up": (-15, [[("sfx_punch", "hits/hit24.mp3.flac", 0.8, 300), ("sfx_rpg", R + "battle/magic1.wav", 0.6, 5000)]]),
    "rat_attack": (-20, [("sfx_rat", Q + "Attack.ogg")]),
    "rat_hurt": (-20, [("sfx_rat", Q + "Pain.ogg")]),
    "rat_die": (-19, [("sfx_rat", Q + "Death.ogg")]),
    "rat_king_roar": (-13, [("sfx_rpg80", "creature_roar_03.ogg")]),
    "rabbit_hurt": (-21, [("sfx_creature", "cute_07.ogg")]),
    "rabbit_die": (-20, [("sfx_creature", "cute_06.ogg")]),
    "dog_bark": (-18, [("sfx_dog", "Dog/Dog Bark 1.wav"), ("sfx_dog", "Dog/Dog Bark.wav")]),
    "dog_hurt": (-19, [("sfx_dog", "Dog/Dog Bark 2.wav")]),
    "boar_grunt": (-17, [("sfx_creature", "grunt_01.ogg"), ("sfx_creature", "grunt_03.ogg")]),
    "boar_charge": (-12, [("sfx_creature", "roar_02.ogg")]),
    "boar_die": (-14, [("sfx_creature", "monster_06.ogg")]),
    "scarecrow_laugh": (-17, [("sfx_creature", "troll_02.ogg")]),
    "scarecrow_die": (-16, [("sfx_wood", "wood_falling_04.ogg")]),
    "amb_birds": (-30, [("amb_birds", "birds-isaiah658_0.ogg")]),
    "amb_wind": (-30, [("amb_wind", "wind woosh loop.ogg")]),
    "amb_crickets": (-32, [("amb_crickets", "crickets_1.mp3")]),
}
VOICES = ("rat_", "rabbit_", "dog_", "boar_", "scarecrow_", "amb_")


def decode(pack, name, lowpass=None, cut=None):
    """cut 은 한 파일에 여러 번 친 소리가 들어 있을 때 쓸 구간과 잦아드는 시간(초). 쇠가 길게 울면 「띵」 소리가 된다."""
    x = read(fetch(pack, name), lowpass)
    if not cut:
        return x
    x = x[int(cut[0] * RATE):int(cut[1] * RATE)]
    return x * np.exp(-np.arange(len(x)) / RATE / cut[2]).astype(np.float32)


def read(path, lowpass=None):
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE)]
    if lowpass:
        cmd += ["-af", f"lowpass=f={lowpass}"]
    raw = subprocess.run([*cmd, "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def trim(x):
    """가장 큰 곳보다 45dB 작은 앞뒤를 자르고 끝을 부드럽게 줄인다."""
    loud = np.nonzero(np.abs(x) > np.abs(x).max() * 10 ** (-45 / 20))[0]
    x = x[max(0, loud[0] - 60):loud[-1] + 1].copy()
    n = min(len(x) // 4, RATE // 50)
    x[-n:] *= np.linspace(1, 0, n)
    x[:40] *= np.linspace(0, 1, 40)
    return x


def loudness(x):
    """가장 시끄러운 50ms 의 RMS (dB)."""
    n = RATE // 20
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    power = np.convolve(x.astype(np.float64) ** 2, np.ones(n) / n, "valid")
    return 10 * np.log10(power.max() + 1e-12)


def ringing(x):
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    freq = np.fft.rfftfreq(len(x), 1 / RATE)
    high = freq > 900
    return np.bincount((freq[high] // 60).astype(int), spec[high]).max() / spec.sum()


def make(job):
    name, n, level, part = job
    if isinstance(part, list):
        layers = [trim(decode(p, f, lp, *cut)) for p, f, _, lp, *cut in part]
        layers = [k[2] * x / np.abs(x).max() for x, k in zip(layers, part)]
        x = np.zeros(max(map(len, layers)), np.float32)
        for y in layers:
            x[:len(y)] += y
    else:
        x = decode(*part)
        if not name.startswith("amb_"):
            x = trim(x)
    ring = ringing(x)
    if ring > RING_LIMIT and not name.startswith(VOICES):
        raise SystemExit(f"{name}: 한 음이 길게 울린다 ({ring:.2f}). 다른 샘플을 고른다")
    x = x * 10 ** ((level - loudness(x)) / 20)
    peak = np.abs(x).max()
    if peak > 0.88:
        x = np.tanh(x / peak * 1.5) / np.tanh(1.5) * 0.88
    out = OUT / "sounds" / f"{name}_{n}.mp3"
    out.parent.mkdir(parents=True, exist_ok=True)
    while True:  # mp3 로 줄이면 뾰족한 소리가 원래보다 커지기도 한다. 다시 열어 보고 넘치면 낮춘다
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
                        "-map_metadata", "-1", "-b:a", "80k", str(out)], input=x.astype(np.float32).tobytes(), check=True)
        peak = np.abs(read(out)).max()
        if peak <= 0.97:
            break
        x = x * 0.93 / peak
    return name, out.name, round(len(x) / RATE, 2), round(float(ring), 2)


def main():
    jobs = [(name, n, level, part) for name, (level, parts) in SOUNDS.items() for n, part in enumerate(parts, 1)]
    with ThreadPoolExecutor(4) as pool:
        done = list(pool.map(make, jobs))
    table = {}
    for name, file, seconds, _ in done:
        table.setdefault(name, []).append({"file": file, "seconds": seconds})
    (OUT / "sounds.json").write_text(json.dumps(table, ensure_ascii=False, indent=1) + "\n")
    print("소리", len(table), "종", len(done), "파일, 가장 많이 울리는 것:",
          sorted(((r, n) for n, _, _, r in done if not n.startswith(VOICES)), reverse=True)[:3])


if __name__ == "__main__":
    main()
