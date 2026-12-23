"""화면에 뜨는 창과 버튼의 테두리.

    python3 tools/assets/ui.py

금테와 금 단추는 Buch 의 Golden UI(CC0)에서 떼어 왔고, 나머지는 같은 색으로 맞춰 그렸다.
src/ui/frame 에 아홉 조각으로 늘이는 그림을 만들고, 자르는 자리를 적은 frame.css 를 같이 쓴다.
한 도트를 4x4 로 키워 둔다. 레티나 화면에서 CSS 2px 이 한 도트라서 브라우저가 다시 키우거나 줄일 일이 없다.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image

from packs import CACHE, ROOT

OUT = ROOT / "src" / "ui" / "frame"
BIG = 4

BLACK, SHADE, SLATE, EDGE = "#140c1c", "#2b2430", "#3a363c", "#6b666c"
GOLD, SHINE, BROWN, WINE = "#d27d2c", "#dad45e", "#854c30", "#442434"
SKY, CREAM, SAND = "#6dc2ca", "#f4ecd0", "#cdbb90"


def rgba(h, a=255):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)] + [a]


def paint(rows, colors):
    return np.array([[colors[c] if isinstance(colors[c], list) else rgba(colors[c]) for c in r] for r in rows], np.uint8)


def swap(a, table):
    out = a.copy()
    for old, new in table.items():
        out[(a[..., :3] == rgba(old)[:3]).all(-1) & (a[..., 3] > 0)] = rgba(new)
    return out


class Pack:
    def __init__(self):
        self.a = np.array(Image.open(CACHE / "ui" / "ui_split.png").convert("RGBA"))

    def cut(self, x, y, w, h, gaps=((), ())):
        """gaps 는 원본에서 조각 사이를 한 점씩 띄워 둔 줄"""
        cols = [i for i in range(x, x + w) if i not in gaps[0]]
        rows = [j for j in range(y, y + h) if j not in gaps[1]]
        return self.a[np.ix_(rows, cols)]


CSS = []
FRAME = {"gold": "gold-frame"}  # --gold 는 글자 색이 쓴다


def slice9(name, a, top, right, bottom, left, col=None, row=None):
    """네 귀퉁이만 남기고 가운데는 한 줄로 줄인다. col 과 row 는 늘어날 줄"""
    h, w = a.shape[:2]
    cols = [*range(left), col if col is not None else left, *range(w - right, w)]
    rows = [*range(top), row if row is not None else top, *range(h - bottom, h)]
    save(name, a[np.ix_(rows, cols)])
    px = " ".join(f"{n * 2}px" for n in (top, right, bottom, left))
    CSS.append(f"--{FRAME.get(name, name)}:url({name}.png) {top * BIG} {right * BIG} {bottom * BIG} {left * BIG} fill/{px} stretch")


def save(name, a):
    Image.fromarray(a.repeat(BIG, 0).repeat(BIG, 1)).quantize(64).save(OUT / f"{name}.png", optimize=True)


def ring(d, fill, dark, rim=4):
    """둥근 단추. 빛은 왼쪽 위에서 온다. 테는 가운데가 솟은 고리라서 바깥 왼쪽 위와 안쪽 오른쪽 아래가 밝다"""
    a, r = np.zeros((d, d, 4), np.uint8), d / 2
    for y in range(d):
        for x in range(d):
            dx, dy = x + 0.5 - r, y + 0.5 - r
            q = math.hypot(dx, dy)
            if q > r:
                continue
            lit = -(dx + dy) / max(q, 0.01) / math.sqrt(2)
            depth = r - q
            if depth < 1 or rim + 1 <= depth < rim + 2:
                c = BLACK
            elif depth < rim + 1:
                v = lit * (1 - 2 * (depth - 1) / rim)
                c = SHINE if v > 0.5 and (x + y) % 3 else BROWN if v < -0.38 else GOLD
            else:
                c = dark if lit > 0.25 and depth < rim + 4 else fill
            a[y, x] = rgba(c)
    return a


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    p = Pack()

    # 큰 창. 원본 안쪽은 조금 밝아서 글이 잘 보이게 어둡게 바꾼다
    f = p.cut(6, 13, 78, 39, ((16, 74), (20, 44)))
    inner = np.zeros(f.shape[:2], bool)
    inner[5:-4, 5:-5] = True
    dark = swap(f, {"#4e4a4e": SLATE, "#442434": SHADE})
    f = np.where(inner[..., None], dark, f)
    slice9("gold", f, 13, 12, 9, 24, col=40, row=22)

    b = p.cut(148, 13, 30, 16)
    slice9("button", b, 7, 5, 6, 14, col=20)
    slice9("pressed", p.cut(148, 47, 30, 16), 5, 5, 5, 6, col=12)
    slice9("plain", swap(b, {GOLD: "#757161", SHINE: "#a7a693", BROWN: "#4e4a4e"}), 7, 5, 6, 14, col=20)

    # 이름표. 양 끝에 못이 박혀 있다
    plate = p.cut(85, 13, 57, 18, ((118, 131), ()))
    slice9("plate", plate, 6, 10, 6, 14, col=36, row=9)

    c = {".": [0, 0, 0, 0], "#": BLACK, "e": EDGE, "s": SLATE, "d": SHADE, "w": CREAM, "p": SAND, "c": SKY, "k": "#1f1a24", "n": [36, 46, 100, 236], "N": [24, 30, 72, 236]}
    slice9("panel", paint([".######.", "#eeeeee#", "#esssss#", "#esssss#", "#esssss#", "#sssssd#", "#dddddd#", ".######."], c), 3, 3, 3, 3)
    slice9("well", paint([".####.", "#kkkk#", "#kkkk#", "#kkkk#", ".####."], c), 2, 2, 2, 2)
    slice9("bubble", paint(["..####..", ".#wwww#.", "#wwwwww#", "#wwwwww#", "#wwwwww#", ".#pppp#.", "..####.."], c), 3, 3, 3, 3)
    slice9("system", paint(["...######...", ".##cccccc##.", ".#ccnnnncc#.", "#ccnnnnnncc#", "#cnnnnnnnnc#", "#cnnnnnnnnc#", "#cnnnnnnnnc#", "#ccnnnnnncc#", ".#ccnnnncc#.", ".##cccccc##.", "...######..."], c), 5, 5, 5, 5)
    slice9("tab", paint([".######.", "#cccccc#", "#cNNNNc#", "#cNNNNc#", "#cNNNNc#", "#cccccc#", ".######."], c), 2, 2, 2, 2)
    save("tail", paint(["#wwwww#", ".#www#.", "..#w#..", "...#..."], c))

    for d in (58, 46, 44, 42, 36, 34, 32):
        save(f"ring{d}", ring(d, SLATE, SHADE))
        save(f"ring{d}on", ring(d, BROWN, WINE))
    for d in (42, 34):
        save(f"ring{d}full", ring(d, "#e0a23a", GOLD))
    save("base", ring_base(64))
    save("knob", ring(30, SLATE, SHADE, 3))

    (OUT / "frame.css").write_text("/* tools/assets/ui.py 가 만든다 */\n:root{" + ";\n  ".join(CSS) + "}\n", encoding="utf-8")
    print("창과 버튼", len(list(OUT.glob("*.png"))), "장", sum(x.stat().st_size for x in OUT.glob("*.png")) // 1024, "KB")


def ring_base(d):
    """스틱이 놓이는 자리. 땅이 비쳐야 해서 여기만 반쯤 비운다"""
    a, r = np.zeros((d, d, 4), np.uint8), d / 2
    for y in range(d):
        for x in range(d):
            q = math.hypot(x + 0.5 - r, y + 0.5 - r)
            if q <= r:
                a[y, x] = rgba(BLACK, 150) if r - q < 1 else rgba(EDGE, 190) if r - q < 2 else rgba(BLACK, 70)
    return a


if __name__ == "__main__":
    main()
