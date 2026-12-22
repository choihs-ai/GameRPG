"""opengameart 에서 받은 동물 시트를 게임용 몬스터 시트로 바꾼다.

방향 순서(위, 왼쪽, 아래, 오른쪽)와 프레임 크기를 통일하고 색을 바꾼다.
보스는 EPX 로 2배 키워서 도트 굵기가 다른 그림과 섞여 보이지 않게 한다.

    python3 tools/assets/monsters.py
"""
import json

import numpy as np
from PIL import Image

from packs import OUT, fetch
from lpc import save

UP, LEFT, DOWN, RIGHT = range(4)


def grid(img, w, h):
    return lambda c, r: img.crop((c * w, r * h, c * w + w, r * h + h))


def ramp(img, stops, keep=None):
    """밝기에 따라 색을 바꾼다. keep(r, g, b)가 참인 색은 그대로 둔다."""
    a = np.array(img)
    flat = a.reshape(-1, 4)
    colors, back = np.unique(flat, axis=0, return_inverse=True)
    out = colors.copy()
    xs = [s[0] for s in stops]
    for n, (r, g, b, alpha) in enumerate(colors):
        if alpha == 0 or (keep and keep(int(r), int(g), int(b))):
            continue
        lum = 0.3 * r + 0.59 * g + 0.11 * b
        out[n, :3] = [round(np.interp(lum, xs, [s[1][k] for s in stops])) for k in range(3)]
    return Image.fromarray(out[back.reshape(-1)].reshape(a.shape))


def epx(img):
    """Scale2x. 모서리를 이웃 픽셀로 다듬으며 2배로 키운다."""
    a = np.array(img)
    a[a[..., 3] == 0] = 0
    p = a.view(np.uint32)[..., 0]
    q = np.pad(p, 1, mode="edge")
    n, s, w, e = q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]
    out = np.repeat(np.repeat(p, 2, 0), 2, 1).copy()
    edge = (n != s) & (w != e)
    out[0::2, 0::2] = np.where(edge & (w == n), w, p)
    out[0::2, 1::2] = np.where(edge & (n == e), e, p)
    out[1::2, 0::2] = np.where(edge & (w == s), w, p)
    out[1::2, 1::2] = np.where(edge & (s == e), e, p)
    return Image.fromarray(out[..., None].view(np.uint8).reshape(*out.shape, 4).copy())


def solid(img):
    """불투명한 칸의 좌표 (ys, xs)."""
    return np.nonzero(np.array(img)[..., 3])


def place(img, size, x, y):
    out = Image.new("RGBA", (size, size))
    out.paste(img, (x, y))
    return out


def flat_on_back(img, foot):
    """죽는 그림이 없는 몬스터용: 뒤집어 바닥에 눕힌다."""
    f = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    ys, _ = solid(f)
    out = Image.new("RGBA", img.size)
    out.paste(f, (0, foot - int(ys.max()) - 1))
    return out


def rat(src, colors=None):
    """걷기 4, 공격 4, 죽기 4. 원본의 죽기는 웅크리기만 해서 마지막 장은 뒤집어 눕힌다."""
    a = np.array(src)
    a[(a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 220)] = 0  # 빈칸 표시용 분홍
    src = Image.fromarray(a)
    if colors:
        src = ramp(src, colors, keep=lambda r, g, b: r > g + 30)
    f = grid(src, 80, 64)
    row = {DOWN: 0, LEFT: 1, RIGHT: 2, UP: 3}
    pick = lambda cols: [[place(f(c, row[d]), 80, 0, 8) for c in cols(d)] for d in range(4)]
    die = pick(lambda d: [8, 9, 10])
    for frames in die:
        frames.append(flat_on_back(frames[0], int(solid(frames[0])[0].max()) + 1))
    return {
        "idle": pick(lambda d: [0, 2]),
        "walk": pick(lambda d: [0, 1, 2, 3]),
        "attack": pick(lambda d: [4, 5, 6, 7]),
        "die": die,
    }


CROWN = """
.#..#..#.
#y##y##y#
#yY#Y#Yy#
#yYYyYYy#
#yrYyYry#
#oooooooo
.#######.
"""
CROWN_COLORS = {"#": (58, 34, 14), "y": (232, 178, 48), "Y": (255, 226, 120), "o": (176, 116, 26), "r": (190, 40, 44)}


def crown():
    rows = CROWN.strip().split("\n")
    img = Image.new("RGBA", (9, len(rows)))
    for y, line in enumerate(rows):
        for x, ch in enumerate(line):
            if ch in CROWN_COLORS:
                img.putpixel((x, y), CROWN_COLORS[ch] + (255,))
    return img


def rat_king(src):
    """배를 늘려 살을 찌우고 왕관을 씌운 다음 2배로 키운다."""
    small, cap, out = rat(src, [(20, (30, 24, 24)), (80, (92, 70, 62)), (105, (122, 100, 88)), (130, (158, 134, 116)), (240, (246, 232, 214))]), crown(), {}

    def fatten(img, d):
        ys, xs = solid(img)
        box = img.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        side = d in (LEFT, RIGHT)
        w = round(box.width * (1.08 if side else 1.55))
        h = round(box.height * (1.42 if side else 1.05))
        fat = box.resize((w, h), Image.Resampling.NEAREST)
        out = Image.new("RGBA", (104, 88))  # 왕관과 불어난 몸이 안 잘리게 칸을 넓힌다
        mid = (int(xs.min()) + int(xs.max())) // 2
        out.paste(fat, (12 + mid - w // 2, int(ys.max()) + 17 - h))  # 발 높이는 그대로
        return out

    def wear(img, d):
        ys, xs = solid(img)
        img = img.copy()
        if d in (LEFT, RIGHT):
            hx = int(xs.min()) + 13 if d == LEFT else int(xs.max()) - 13
            top = int(ys[np.abs(xs - hx) <= 2].min())
            img.alpha_composite(cap, (hx - 4, max(0, top - 4)))
        elif d == DOWN:
            cx = int(round((xs.min() + xs.max()) / 2))
            img.alpha_composite(cap, (cx - 4, int(ys.max()) - 27))
        else:
            cx = int(round((xs.min() + xs.max()) / 2))
            img.alpha_composite(cap, (cx - 4, max(0, int(ys.min()) - 1)))
        return img

    for name, rows in small.items():
        out[name] = [[fatten(f, d) for f in fr] for d, fr in enumerate(rows)]
        for d, frames in enumerate(out[name]):
            for n, f in enumerate(frames):
                dead = name == "die" and n == 3  # 죽으면 왕관이 벗겨진다
                frames[n] = epx(f if dead else wear(f, d))
    return out


def horned_rabbit(src):
    f = grid(src, 72, 72)
    nose = (205, 174, 103)
    ivory, shade, line = (250, 240, 206, 255), (206, 178, 122, 255), (70, 52, 40, 255)

    def horn(img, d):
        a = np.array(img)
        ys, xs = solid(img)
        if d == UP:
            x = int(round((xs.min() + xs.max()) / 2))
            col = ys[xs == x]
            pts = [(x, int(col.min()) - k) for k in range(1, 7)]
        else:
            ny, nx = np.nonzero((a[..., :3] == nose).all(-1))
            nx, ny = int(round(nx.mean())), int(round(ny.mean()))
            if d == DOWN:
                pts = [(nx, ny - 7 - k) for k in range(8)]
            else:
                s = -1 if d == LEFT else 1
                pts = [(nx - s * 3 + s * (k * 2 // 3), ny - 6 - k) for k in range(8)]
        hare = ramp(img, [(50, (62, 44, 34)), (124, (124, 94, 66)), (180, (168, 134, 96)), (234, (214, 184, 142))],
                    keep=lambda r, g, b: r > b + 40)
        hare = hare.copy()
        px = hare.load()
        tip = pts[-1]
        for n, (x, y) in enumerate(pts):
            wide = n < len(pts) // 2
            for dx in ((-2, 2) if wide else (-1, 1)):
                if (n < 6) and px[x + dx, y][3] == 0:
                    px[x + dx, y] = line
            if wide:
                px[x - 1, y], px[x + 1, y] = ivory, shade
            px[x, y] = shade if n % 3 == 2 else ivory
        px[tip[0], tip[1] - 1] = line
        return hare

    hop = [[horn(f(c, r), r) for c in range(4)] for r in range(4)]
    rest = [[horn(f(c, r + 4), r) for c in range(4)] for r in range(4)]
    die = [[rest[d][1], rest[d][2], flat_on_back(rest[d][3], int(solid(rest[d][3])[0].max()) + 1)] for d in range(4)]
    return {"idle": [[r[0], r[1]] for r in rest], "eat": rest, "walk": hop, "attack": [[r[1], r[2], r[2], r[3]] for r in hop], "die": die}


def stray_dog(src):
    src = ramp(src, [(0, (24, 18, 16)), (12, (30, 22, 18)), (32, (74, 58, 44)), (64, (134, 110, 80)), (80, (174, 146, 104)), (118, (222, 200, 158))],
               keep=lambda r, g, b: min(r, g, b) > 140 or b > r)

    def side(y, n, tall=False):
        h = 64 if tall else 32
        return [place(src.crop((320 + 64 * c, y, 384 + 64 * c, y + h)), 64, 0, 60 - h) for c in range(n)]

    def front(c0, y, n):
        return [place(src.crop((32 * (c0 + c), y, 32 * (c0 + c) + 32, y + 64)), 64, 16, -2) for c in range(n)]

    return {
        "idle": [front(5, 192, 1), side(288, 1), front(0, 192, 1), side(96, 1)],
        "walk": [front(5, 192, 5), side(288, 5), front(0, 192, 5), side(96, 5)],
        "run": [front(5, 128, 4), side(320, 4), front(0, 128, 4), side(128, 4)],
        "attack": [front(5, 256, 5), side(352, 5), front(0, 256, 5), side(160, 5)],
        "die": [front(5, 64, 4), side(192, 4), front(0, 64, 4), side(0, 4)],
    }


def black_mane(sheets):
    """등줄기 갈기를 검게 칠하고 2배로 키운다."""
    body = [(5, (20, 14, 14)), (30, (46, 32, 30)), (56, (84, 60, 50)), (72, (122, 86, 66)), (105, (168, 116, 100)), (182, (226, 212, 186)), (221, (250, 246, 236))]
    mane = [(5, (8, 8, 12)), (30, (18, 18, 26)), (56, (34, 34, 46)), (72, (56, 56, 72)), (105, (80, 80, 98))]
    tusk = lambda r, g, b: r > 110 and b > 100

    def paint(img, d):
        base, dark = np.array(ramp(img, body)), np.array(ramp(img, mane, keep=tusk))
        a = np.array(img)
        ys, xs = solid(img)
        lo, hi = int(xs.min()), int(xs.max())
        for x in range(lo, hi + 1):
            col = np.nonzero(a[:, x, 3])[0]
            if not len(col):
                continue
            if d in (LEFT, RIGHT):
                back = (x - lo) if d == LEFT else (hi - x)  # 코끝에서 떨어진 거리
                deep = 0 if back < 8 else 11 if back < 30 else 7 if back < 44 else 3
                span = slice(col[0], col[0] + deep)
            else:
                mid = (lo + hi) / 2
                if abs(x - mid) > 4:
                    continue
                span = slice(col[0], col[-1] - 14) if d == DOWN else slice(col[0] + 10, col[-1] - 4)
            base[span, x] = dark[span, x]
        return epx(Image.fromarray(base))

    out = {}
    for name, img in sheets.items():
        f = grid(img, 64, 64)
        if name == "idle":
            out[name] = [[paint(f(d, 0), d)] for d in range(4)]
        else:
            out[name] = [[paint(f(c, d), d) for c in range(img.width // 64)] for d in range(4)]
    return out


def write(mid, name, anims, manifest):
    w, h = next(iter(anims.values()))[0][0].size
    cols = max(len(r) for rows in anims.values() for r in rows)
    sheet = Image.new("RGBA", (cols * w, len(anims) * 4 * h))
    meta = {}
    for n, (a, rows) in enumerate(anims.items()):
        for d, frames in enumerate(rows):
            for c, fr in enumerate(frames):
                sheet.paste(fr, (c * w, (n * 4 + d) * h))
        meta[a] = {"row": n * 4, "frames": len(rows[0]), "dirs": 4}
    save(sheet, OUT / "monsters" / f"{mid}.png")
    foot = int(solid(anims["idle"][LEFT][0])[0].max()) + 1  # 칸 위에서 발밑까지. 그림자와 앞뒤 순서의 기준
    manifest[mid] = {"name": name, "w": w, "h": h, "foot": foot, "anims": meta}


def main():
    m = {}
    src = Image.open(fetch("animals", "individual creature spritesheets/giant rat (Sevarihk).png")).convert("RGBA")
    write("sewer_rat", "하수도 쥐", rat(src), m)
    write("field_rat", "밭쥐", rat(src, [(20, (40, 28, 20)), (80, (96, 66, 40)), (105, (140, 102, 60)), (130, (180, 140, 88)), (240, (250, 236, 210))]), m)
    write("rat_king", "살찐 쥐왕", rat_king(src), m)
    write("horned_rabbit", "뿔토끼", horned_rabbit(Image.open(fetch("rabbit", "rabbit_3.png")).convert("RGBA")), m)
    write("stray_dog", "들개", stray_dog(Image.open(fetch("wolf", "wolfsheet4_0.png")).convert("RGBA")), m)
    boar = {a: Image.open(fetch("boar", f"Wild Boar/Boar/Boar {f}.png")).convert("RGBA")
            for a, f in (("idle", "Stand"), ("walk", "Walk"), ("attack", "Attack"), ("die", "Die"))}
    write("black_boar", "검은 갈기 멧돼지", black_mane(boar), m)
    (OUT / "monsters.json").write_text(json.dumps(m, ensure_ascii=False, indent=1) + "\n")
    print("몬스터", len(m))


if __name__ == "__main__":
    main()
