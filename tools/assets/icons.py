"""장비와 단추의 아이콘. 7Soul1 의 RPG 아이콘(CC0)에서 쓸 것만 골라 한 장으로 모은다.

    python3 tools/assets/icons.py

칸 하나가 34x34 이고 한 줄에 여덟 칸이다. 칼은 휘두를 때의 색(src/content/gear.ts 의 RAMP)과 맞게 물들인다.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / ".cache" / "oga" / "icons" / "x"
OUT = ROOT / "public" / "assets"
SIZE, COLS = 34, 8

WOOD = ["#2a1810", "#5a3820", "#8a5a34", "#b07a48", "#d4a468", "#f0cc92"]
TEAL = ["#12262a", "#2c5a5c", "#4a8482", "#74a89c", "#98e0cc", "#effff6"]
GRASS = ["#1c2a1c", "#3f6a3c", "#6d9a56", "#97b86e", "#bfe07f", "#f1ffd0"]
COPPER = ["#2c1a1a", "#6e4030", "#a3683f", "#c48a58", "#f0c08a", "#fff0d2"]
BRASS = ["#2e1f10", "#7a5418", "#ad7f26", "#cfa446", "#ffd873", "#fffbe0"]
BLOOD = ["#1e0e14", "#541e2c", "#84303e", "#a8565a", "#ff7a6e", "#ffe6dc"]
MOON = ["#181c36", "#465088", "#7480b8", "#a2b0dc", "#cfd8ff", "#ffffff"]
MANE = ["#080609", "#241c26", "#3c3038", "#5c484e", "#e0424a", "#ffd0b8"]
STRAW = ["#2e2010", "#6e4e1e", "#a07a30", "#c8a048", "#e6c870", "#fff0b0"]
CROW = ["#0a0a12", "#1c1c2c", "#30304a", "#4a4a6c", "#74749c", "#b8b8dc"]
GOLD = ["#3a2208", "#8a5a10", "#c88a1c", "#f0b830", "#ffdc60", "#fffbd0"]
BLACK = ["#08060a", "#1c181e", "#322c34", "#4e464e", "#7a7078", "#c8bcc0"]

# 이름: (그림, 물들일 색, 물들이는 범위). blade 는 날만, all 은 전부
PICK = {
    "목검": ("W_Sword001", WOOD, "all"),
    "철검": ("W_Sword011", None, ""),
    "이 빠진 장검": ("W_Sword022", None, ""),
    "이빨 자국 난 장검": ("W_Sword004", None, ""),
    "하수도지기의 검": ("W_Sword002", TEAL, "blade"),
    "사냥꾼의 검": ("W_Sword008", COPPER, "all"),
    "민병대 장검": ("W_Sword013", GRASS, "blade"),
    "용병의 검": ("W_Sword010", BRASS, "all"),
    "쌍날검": ("W_Sword017", None, ""),
    "처형자의 검": ("W_Sword009", BLOOD, "blade"),
    "번개검": ("W_Sword015", None, ""),
    "화염검": ("W_Sword016", None, ""),
    "서리검": ("W_Sword018", None, ""),
    "월광검": ("W_Sword007", MOON, "blade"),
    "쥐왕의 채찍검": ("W_Sword020", None, ""),
    "흑갈기 대검": ("W_Sword021", MANE, "dark"),
    "무명검": ("W_Gold_Sword", None, ""),
    "초보자의 옷": ("A_Clothing01", None, ""),
    "누비 갑옷": ("A_Clothing02", None, ""),
    "토끼털 외투": ("A_Armor04", None, ""),
    "농부의 작업복": ("A_Armour01", None, ""),
    "가시 갑옷": ("A_Armour02", None, ""),
    "허수아비 외투": ("A_Clothing02", STRAW, "all"),
    "쥐왕의 모피": ("I_WolfFur", None, ""),
    "멧돼지 가죽 갑옷": ("A_Armor05", BLACK, "all"),
    "행운의 토끼 발": ("I_RabbitPaw", None, ""),
    "녹슨 열쇠": ("I_Key01", None, ""),
    "들개 뼈 부적": ("I_Bone", None, ""),
    "쥐꼬리 반지": ("Ac_Ring01", COPPER, "all"),
    "이빨 목걸이": ("Ac_Necklace06", None, ""),
    "까마귀 깃털": ("I_Feather01", CROW, "all"),
    "황금 뿔": ("I_Fang", GOLD, "all"),
    "쥐왕의 앞니": ("I_Fang", None, ""),
    "검은 엄니": ("Ac_Necklace04", BLACK, "all"),
    "쇳조각": ("I_SilverBar", None, ""),
    "구르기": ("A_Shoes01", None, ""),
    "한칼": ("S_Sword07", None, ""),
    "괭이": ("W_Mace003", None, ""),
}


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def dye(img, ramp, how):
    """밝기 순서를 그대로 두고 색만 갈아 끼운다"""
    a = np.array(img.convert("RGBA")).astype(float)
    seen = a[..., 3] > 0
    lum = a[..., :3] @ [0.3, 0.59, 0.11]
    top, low = a[..., :3].max(-1), a[..., :3].min(-1)
    warm = (a[..., 0] > a[..., 2] + 28)
    edge = lum < 34
    pick = seen & ~edge
    if how == "blade":
        pick &= ~warm
    if not pick.any():
        return img
    lo, hi = lum[pick].min(), lum[pick].max()
    k = np.clip((lum - lo) / max(1, hi - lo), 0, 1)
    if how == "dark":
        k = np.where(top - low > 60, k, k * 0.62)
    k = k * (len(ramp) - 1)
    i = np.minimum(k.astype(int), len(ramp) - 2)
    colors = np.stack([rgb(c) for c in ramp])
    f = np.round((k - i) * 2)[..., None] / 2
    out = colors[i] * (1 - f) + colors[i + 1] * f
    a[..., :3] = np.where(pick[..., None], out, a[..., :3])
    return Image.fromarray(a.round().astype(np.uint8), "RGBA")


def hoe(img):
    """팩에 괭이가 없다. 망치 자루에 한쪽으로 꺾인 날을 달아 만든다"""
    src = np.array(img)
    out = np.zeros_like(src)
    wood = src[24:26, 20:28]
    metal = {k: list(rgb(h).astype(int)) + [255] for k, h in {"l": "#f4f4f4", "m": "#cdcdcd", "d": "#9d9d9d", "k": "#7b7b7b"}.items()}
    for y in range(SIZE):
        for x in range(SIZE):
            along, across = x + y, y - x  # 자루는 오른쪽 아래로, 날은 왼쪽 아래로 뻗는다
            if 20 <= along <= 61 and abs(across) <= 3:
                r = 24 + (y % 2)
                out[y, x] = src[r, min(33, max(0, r - across))]
            wide = 2 + max(0, across) // 5
            if -4 <= across <= 14 and abs(along - 20) <= wide:
                k = along - 20
                out[y, x] = metal["l" if k <= -wide + 1 or across >= 13 else "m" if k < 1 else "d" if k < wide - 1 else "k"]
    seen = out[..., 3] > 0
    edge = np.zeros_like(seen)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        edge |= np.roll(seen, (dy, dx), (0, 1))
    out[edge & ~seen] = [0, 0, 0, 255]
    return Image.fromarray(out, "RGBA")


def main():
    ids = list(PICK)
    rows = -(-len(ids) // COLS)
    sheet = Image.new("RGBA", (COLS * SIZE, rows * SIZE))
    for n, name in enumerate(ids):
        src, ramp, how = PICK[name]
        img = Image.open(SRC / f"{src}.png").convert("RGBA")
        if ramp:
            img = dye(img, ramp, how)
        if name == "괭이":
            img = hoe(img)
        assert img.size[0] <= SIZE and img.size[1] <= SIZE, (src, img.size)
        sheet.paste(img, (n % COLS * SIZE + (SIZE - img.width) // 2, n // COLS * SIZE + (SIZE - img.height) // 2))
    sheet.save(OUT / "icons.png", optimize=True)
    (OUT / "icons.json").write_text(json.dumps({"size": SIZE, "cols": COLS, "ids": ids}, ensure_ascii=False) + "\n")
    print(f"아이콘 {len(ids)}개, {(OUT / 'icons.png').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
