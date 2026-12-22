"""뽑아 둔 에셋이 목록(json)과 맞는지 검사한다. 어긋나면 끝날 때 실패로 끝난다.

    python3 tools/assets/check.py
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from packs import OUT

bad = []


def expect(ok, text):
    if not ok:
        bad.append(text)


def alpha(path):
    return np.array(Image.open(path).convert("RGBA"))[..., 3] > 0


def frames_filled(name, a, anims, size_of, y_of, edge=None):
    for anim, k in anims.items():
        w, h = size_of(k)
        for d in range(k["dirs"]):
            for i in range(k["frames"]):
                y = y_of(k) + d * h
                cell = a[y:y + h, i * w:(i + 1) * w]
                expect(cell.shape == (h, w) and cell.any(), f"{name} {anim} 방향 {d} 프레임 {i} 가 비었거나 시트 밖이다")
                if edge and cell.any():
                    touch = max(cell[0].sum(), cell[-1].sum(), cell[:, 0].sum(), cell[:, -1].sum())
                    expect(touch <= edge, f"{name} {anim} 방향 {d} 프레임 {i} 가 칸 끝에서 잘렸다 ({touch}점)")


def characters():
    m = json.loads((OUT / "lpc.json").read_text())
    f = m["frame"]
    for cid, c in m["characters"].items():
        frames_filled(cid, alpha(OUT / "chars" / f"{cid}.png"), c["anims"], lambda k: (f, f), lambda k: k["row"] * f)
        for name, seq in m["sequences"].items():
            if c["set"] == "hero":
                expect(all(a in c["anims"] and i < c["anims"][a]["frames"] for a, i in seq), f"{cid} 의 {name} 에 없는 프레임이 있다")
    for wid, w in m["weapons"].items():
        both = alpha(OUT / "weapons" / f"{wid}_under.png") | alpha(OUT / "weapons" / f"{wid}_over.png")
        for anim, k in w["anims"].items():
            y, s = k["y"], k["size"]
            expect(both[y:y + s * k["dirs"], :s * k["frames"]].any(), f"{wid} {anim} 이 비었다")
    return len(m["characters"]), len(m["weapons"])


def monsters():
    m = json.loads((OUT / "monsters.json").read_text())
    for mid, k in m.items():
        frames_filled(mid, alpha(OUT / "monsters" / f"{mid}.png"), k["anims"], lambda _, k=k: (k["w"], k["h"]), lambda a, k=k: a["row"] * k["h"], 9)  # 쥐 원본이 9점까지 칸 끝에 닿아 있다
    return len(m)


def tiles():
    t = json.loads((OUT / "tiles.json").read_text())
    sheets = {n: alpha(OUT / "tiles" / f"{n}.png") for n in ("ground", "town", "field")}
    for name, (x, y) in t["ground"].items():
        for r in range(2, 6):
            for c in range(3):
                expect(sheets["ground"][y + r * 32:y + r * 32 + 32, x + c * 32:x + c * 32 + 32].any(), f"지형 {name} ({c},{r}) 이 비었다")
        middle = sheets["ground"][y + 160:y + 192, x:x + 96]
        expect(middle.all(), f"지형 {name} 의 가운데 칸에 구멍이 있다")
    for name, p in t["props"].items():
        a = sheets[p["sheet"]]
        w = p["w"] * p.get("frames", 1)
        cell = a[p["y"]:p["y"] + p["h"], p["x"]:p["x"] + w]
        expect(cell.shape == (p["h"], w) and cell.any(), f"소품 {name} 이 비었거나 시트 밖이다")
    return len(t["ground"]), len(t["props"])


def sound(job):
    name, entry = job
    path = OUT / "sounds" / entry["file"]
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, np.float32)
    expect(r.returncode == 0 and len(x) > 1000, f"소리 {path.name} 을 못 연다")
    expect(len(x) and 0.005 < np.abs(x).max() <= 1.0, f"소리 {path.name} 크기가 이상하다 ({np.abs(x).max() if len(x) else 0:.3f})")


def main():
    chars, weapons = characters()
    mons = monsters()
    ground, props = tiles()
    table = json.loads((OUT / "sounds.json").read_text())
    jobs = [(n, e) for n, es in table.items() for e in es]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(sound, jobs))
    listed = {e["file"] for _, e in jobs}
    expect(listed == {p.name for p in (OUT / "sounds").iterdir()}, "sounds 폴더와 목록이 다르다")
    for line in bad:
        print("어긋남:", line)
    print(f"캐릭터 {chars}, 무기 {weapons}, 몬스터 {mons}, 지형 {ground}, 소품 {props}, 소리 {len(jobs)}개 검사, 어긋남 {len(bad)}")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
