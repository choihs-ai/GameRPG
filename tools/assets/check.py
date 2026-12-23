"""뽑아 둔 에셋이 목록(json)과 맞는지 검사한다. 어긋나면 끝날 때 실패로 끝난다.

    python3 tools/assets/check.py
"""
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from packs import OUT, ROOT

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


def icons():
    m = json.loads((OUT / "icons.json").read_text())
    a, s, cols = alpha(OUT / "icons.png"), m["size"], m["cols"]
    for i, name in enumerate(m["ids"]):
        x, y = i % cols * s, i // cols * s
        cell = a[y:y + s, x:x + s]
        expect(cell.shape == (s, s) and cell.any(), f"아이콘 {name} 이 비었거나 시트 밖이다")
    # 장비 표에 있는 이름은 모두 아이콘이 있어야 한다
    gear = re.findall(r"^  (?:gear|sword)\('([^']+)'", (ROOT / "src" / "content" / "gear.ts").read_text(), re.M)
    expect(len(gear) > 20, "장비 표를 못 읽었다")
    for name in gear:
        expect(name in m["ids"], f"장비 {name} 의 아이콘이 없다")
    return len(m["ids"])


def frames():
    """창과 단추의 테두리. 잘라 늘이는 자리가 그림 안에 있고, 스타일이 쓰는 그림이 다 있는지"""
    folder = ROOT / "src" / "ui" / "frame"
    css = (folder / "frame.css").read_text()
    for name, *cut in re.findall(r"url\((\w+)\.png\) (\d+) (\d+) (\d+) (\d+) fill", css):
        h, w = alpha(folder / f"{name}.png").shape
        top, right, bottom, left = map(int, cut)
        expect(top + bottom < h and left + right < w, f"테두리 {name} 의 자르는 자리가 그림보다 크다")
        expect(h % 4 == 0 and w % 4 == 0, f"테두리 {name} 의 크기가 도트에 안 맞는다")
    used = set(re.findall(r"url\((\w+)\.png\)", css)) | set(re.findall(r"frame/(\w+)\.png", (ROOT / "src" / "ui" / "style.css").read_text()))
    have = {p.stem for p in folder.glob("*.png")}
    expect(used <= have, f"없는 테두리를 쓴다: {sorted(used - have)}")
    expect(have <= used, f"안 쓰는 테두리가 있다: {sorted(have - used)}")
    return len(have)


def music(job):
    name, entry = job
    path = OUT / "music" / entry["file"]
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    long = float(r.stdout or 0)
    # seconds 는 되풀이하는 길이. 0 이면 한 번만 튼다
    expect(long > 1 and entry.get("start", 0) + entry["seconds"] <= long + 0.05, f"음악 {name} 의 되풀이 자리가 곡보다 길다 ({long:.1f}초)")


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
    small, edges = icons(), frames()
    songs = json.loads((OUT / "music.json").read_text())
    table = json.loads((OUT / "sounds.json").read_text())
    jobs = [(n, e) for n, es in table.items() for e in es]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(sound, jobs))
        list(pool.map(music, songs.items()))
    listed = {e["file"] for _, e in jobs}
    expect(listed == {p.name for p in (OUT / "sounds").iterdir()}, "sounds 폴더와 목록이 다르다")
    expect({e["file"] for e in songs.values()} == {p.name for p in (OUT / "music").iterdir()}, "music 폴더와 목록이 다르다")
    for line in bad:
        print("어긋남:", line)
    print(f"캐릭터 {chars}, 무기 {weapons}, 몬스터 {mons}, 지형 {ground}, 소품 {props}, 아이콘 {small}, 테두리 {edges}, 소리 {len(jobs)}, 음악 {len(songs)}개 검사, 어긋남 {len(bad)}")
    sys.exit(bool(bad))


if __name__ == "__main__":
    main()
