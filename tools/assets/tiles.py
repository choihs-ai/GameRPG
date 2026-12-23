"""타일 묶음에서 린데와 보리목에 쓸 것만 골라 두 장으로 모은다.

ground.png  지형. 하나가 가로 3칸 세로 6칸인 LPC 자동 연결 묶음이다.
            0~1줄: 왼쪽은 외딴 조각 둘, 오른쪽 2x2는 안쪽으로 꺾인 모서리
            2~4줄: 3x3 가장자리와 가운데, 5줄: 가운데 변형 셋
props_*.png 건물, 나무, 소품. 건물은 벽, 지붕, 문을 미리 조립해 한 장으로 뽑는다.

    python3 tools/assets/tiles.py
"""
import json
from functools import cache

import numpy as np
from PIL import Image

from lpc import save
from packs import OUT, fetch

T = 32
SHEETS = {
    "terrain": ("terrains", "lpc-terrains/terrain-v7.png"),
    "roofs": ("roofs", "lpc-roofs-v2/roofs.png"),
    "roofs_made": ("roofs", "lpc-roofs-v2/preview/roofs-preview-recolors.png"),
    "walls": ("walls", "lpc-walls/walls.png"),
    "doors": ("doors", "lpc-windows-doors-v2/windows-doors.png"),
    "deco": ("village", "decoration_medieval/decorations-medieval.png"),
    "fence": ("village", "decoration_medieval/fence_medieval.png"),
    "cottage": ("cottage", "cottage.png"),
    "thatch": ("cottage", "thatched-roof.png"),
    "castle": ("castle", "castle8_0.png"),
    "barn": ("farm", "lpc-farm/barn.png"),
    "blade": ("farm", "lpc-farm/blade.png"),
    "trees": ("trees", "lpc-trees/trees-green.png"),
    "plants": ("plants", "lpc-flowers-plants-fungi-wood/plants.png"),
    "crops": ("crops", "crops-v2/crops.png"),
    "smith": ("smith", "lpc-blacksmith/blacksmith-smelter.png"),
    "wheat": ("wheat", "submission_daneeklu/tilesets/wheat.png"),
    "youngwheat": ("wheat", "submission_daneeklu/tilesets/youngwheat.png"),
    "tallgrass": ("wheat", "submission_daneeklu/tilesets/tallgrass.png"),
}


@cache
def sheet(name):
    return Image.open(fetch(*SHEETS[name])).convert("RGBA")


def cut(name, x, y, w, h, flip=False):
    """타일 칸 단위로 자른다. 소수점은 1/32 단위 픽셀이다."""
    box = [round(v * T) for v in (x, y, x + w, y + h)]
    img = sheet(name).crop(box)
    return img.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if flip else img


def gable(name, x, y, w, h, apex, drop, under):
    """박공지붕만 오려 낸다. 시트에서 붙어 있는 이웃 조각은 지운다.
    apex: 꼭대기 가로 위치, drop: 한 칸 옆으로 갈 때 내려가는 칸 수, under: 꼭대기에서 처마 밑선까지."""
    a = np.array(cut(name, x, y, w, h))
    ys, xs = np.mgrid[:a.shape[0], :a.shape[1]] / T
    top = np.abs(xs - apex) * drop
    a[(ys < top - 0.12) | (ys > top + under)] = 0
    keep = np.zeros(a.shape[:2], bool)  # 지붕 몸통과 이어진 점만 남긴다
    todo = [(int((under - 1) * T), int(apex * T))]
    while todo:
        j, i = todo.pop()
        if 0 <= j < a.shape[0] and 0 <= i < a.shape[1] and a[j, i, 3] and not keep[j, i]:
            keep[j, i] = True
            todo += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
    a[~keep] = 0
    return Image.fromarray(a)


class Build:
    """빈 판에 조각을 차례로 얹는다. 좌표는 타일 칸 단위."""

    def __init__(self, w, h):
        self.img = Image.new("RGBA", (round(w * T), round(h * T)))
        self.w, self.h, self.door, self.lights = w, h, None, []

    def put(self, piece, x, y):
        self.img.alpha_composite(piece, (round(x * T), round(y * T)))
        return self

    def add(self, name, sx, sy, w, h, x, y, flip=False):
        return self.put(cut(name, sx, sy, w, h, flip), x, y)

    def wall(self, name, sx, sy, w, x, y, rows=(0, 1, 2)):
        """가로 3칸짜리 벽 묶음을 폭 w 로 늘린다. rows 는 위에서부터 쓸 줄."""
        for j, r in enumerate(rows):
            for i in range(w):
                c = 0 if i == 0 else 2 if i == w - 1 else 1
                self.add(name, sx + c, sy + r, 1, 1, x + i, y + j)
        return self

    def eaves(self, w, rows, x, y):
        """앞으로 흘러내리는 붉은 기와. 왼쪽 끝은 오른쪽 끝을 뒤집어 쓴다."""
        for j in range(rows):
            r = 41 if j == 0 else 42
            top = 5 / 32 if j == 0 else 0
            low = 5 / 32 if j == rows - 1 else 0
            for i in range(w):
                self.add("roofs", 36, r - top, 1, 1 + top + low, x + i, y + j - top)
            self.add("roofs", 37, r - top, 1.2, 1 + top + low, x + w - 1, y + j - top)
            self.add("roofs", 37, r - top, 1.2, 1 + top + low, x - 0.2, y + j - top, True)
        return self

    def window(self, x, y, flowers=False):
        self.add(*WINDOW, x, y)
        return self.add(*FLOWERS, x, y + 1.0) if flowers else self

    def entrance(self, x, y):
        self.door = [round(x * T), round(y * T)]
        return self


CREAM = {"plain": (0, 4), "slant": (3, 4), "post": (9, 4)}
CLAY = {"plain": (0, 0), "slant": (3, 0), "post": (9, 0)}
WINDOW = ("doors", 4, 6, 1, 1.5)          # 세로 긴 황동색 창
FLOWERS = ("doors", 14, 7.95, 1, 0.75)    # 창 아래 거는 꽃 화분


def red_gable():
    return gable("roofs", 26.85, 38, 4.4, 5.3, 2.15, 0.97, 3.5)


def thatch_gable():
    return gable("thatch", 9.65, 0.4, 3.75, 3.5, 1.87, 0.85, 2.15)


def house_small(door, wall="slant", flowers=False):
    """박공이 앞을 보는 폭 4칸 집."""
    b = Build(4.4, 8.2)
    b.add("cottage", 1, 5, 1, 1, 1.65, 3.2).wall("cottage", *CREAM["post"], 4, 0.15, 3.6, (1, 1))
    b.wall("cottage", *CREAM[wall], 4, 0.15, 5.2)
    b.put(red_gable(), 0, 0)
    b.window(1.65, 4.05)
    b.add(*door, 0.95, 6.2)
    b.window(2.55, 5.75, flowers)
    return b.entrance(1.45, 8.2)


def house_wide(w, door, door_x, windows, wall="slant", rows=3, floors=1):
    """처마가 앞을 보는 넓은 집."""
    top = 0.2
    h = top + rows + 3 * floors - 0.1
    b = Build(w + 0.4, h)
    for f in range(floors):
        kind = wall if f == floors - 1 else "post"
        b.wall("cottage", *CREAM[kind], w, 0.2, top + rows - 0.1 + 3 * f)
    b.eaves(w, rows, 0.2, top)
    for f in range(floors):
        for x in windows[f]:
            b.window(x, top + rows + 3 * f + 0.45, f < floors - 1)
    b.add(*door, door_x, h - 2)
    return b.entrance(door_x + door[3] / 2, h)


OAK = ("doors", 4.5, 24, 1, 1.5)
OAK_BIG = ("doors", 20, 22.5, 2, 2.5)
PLANK = ("doors", 8.5, 24, 1, 1.5)
GREEN_DOOR = ("doors", 6.5, 24, 1, 1.5)


def buildings():
    out = {}

    out["house_a"] = house_small(OAK)
    out["house_b"] = house_small(GREEN_DOOR, "plain", True)
    out["house_c"] = house_wide(5, PLANK, 2.7, [[0.9, 4.1]])

    inn = house_wide(8, OAK, 3.7, [[0.9, 2.2, 5.4, 6.7], [1.2, 6.2]], floors=2)
    inn.add("deco", 8, 1, 1, 1, 5.0, 6.35).add("deco", 13, 2, 1, 1, 2.5, 6.6)
    out["inn"] = inn

    guild = house_wide(7, OAK_BIG, 2.7, [[0.8, 5.6], [0.9, 5.5]], wall="post", floors=2)
    guild.add("deco", 3, 38, 1, 2.3, 2.2, 3.4).add("deco", 3, 38, 1, 2.3, 4.2, 3.4)
    guild.door[1] = guild.img.height
    out["guild"] = guild

    shop = house_wide(6, OAK, 1.0, [[4.6]])
    shop.add("deco", 8, 27.9, 2, 1.1, 2.6, 4.2).add("deco", 8, 0, 1, 1, 0.2, 3.3)
    out["shop"] = shop

    books = house_small(PLANK)
    books.add("deco", 6, 1, 1, 1, 2.55, 5.0)
    out["bookstore"] = books

    trade = house_wide(7, OAK_BIG, 2.7, [[0.8, 5.6]], wall="post")
    trade.add("deco", 10, 0, 1, 1, 4.6, 3.6)
    out["exchange"] = trade

    guard = house_wide(6, OAK, 2.7, [[0.9, 4.6]], wall="post")
    guard.add("deco", 7, 0, 1, 1, 3.8, 3.5).add("deco", 1, 38, 1, 2.3, 1.7, 3.3)
    out["barracks"] = guard

    # 남작 저택: 크림색 돌벽 두 층, 양쪽이 솟은 붉은 지붕
    m = Build(14, 11.9)
    m.wall("walls", 28, 20, 14, 0, 5.0).wall("walls", 28, 20, 14, 0, 8.0, (1, 1, 2))
    m.wall("walls", 28, 20, 14, 0, 8.9)
    for x in (0, 8):
        m.add("roofs_made", 29, 20.9, 6, 4.95, x, 0.1)
    m.eaves(3, 3, 5.5, 2.1)
    for x in (0.9, 2.5, 4.1, 8.9, 10.5, 12.1):
        m.add("doors", 11, 9, 1, 1.4, x, 5.8).add("doors", 11, 9, 1, 1.4, x, 9.2)
    m.add("doors", 11, 9, 1, 1.4, 6.5, 5.8)
    m.add(*OAK_BIG, 6, 9.4).add("deco", 1, 38, 1, 2.3, 5.1, 8.6).add("deco", 1, 38, 1, 2.3, 7.9, 8.6)
    out["manor"] = m.entrance(7, 11.9)

    # 보리목
    def farmhouse(kind, door, window):
        b = Build(3.8, 6.4)
        b.wall("cottage", *CLAY[kind], 3, 0.35, 3.4)
        b.add("cottage", 3, 3, 3, 1, 0.35, 2.45)
        b.add("cottage", 6.6, 3, 1.8, 1, 0.95, 1.6)
        b.put(thatch_gable(), 0, 0)
        b.add(*door, 0.75, 4.75).add(*window, 2.0, 4.0)
        return b.entrance(1.25, 6.4)

    out["farm_a"] = farmhouse("slant", OAK, WINDOW)
    out["farm_b"] = farmhouse("plain", PLANK, WINDOW)

    big = Build(6.6, 6.5)
    big.wall("cottage", *CLAY["post"], 6, 0.2, 3.5)
    for i in range(6):
        big.add("barn", 16 + (0 if i == 0 else 3 if i == 5 else 1 + i % 2), 32, 1, 2.05, 0.2 + i, 1.7)
    for i in range(6):
        big.add("barn", 16 + (0 if i == 0 else 3 if i == 5 else 1 + i % 2), 32, 1, 1.9, 0.2 + i, 0.2)
    big.add(*OAK, 2.8, 4.85).add(*WINDOW, 1.0, 4.2).add(*WINDOW, 4.6, 4.2)
    out["farm_c"] = big.entrance(3.3, 6.5)

    out["barn"] = Build(4, 4.5).add("barn", 28, 10, 4, 5, 0, -0.0)
    out["shed"] = Build(4, 6.6).add("barn", 16, 25.2, 4, 6.4, 0, 0.1).entrance(1.4, 6.6)

    # 풍차: 돌탑. 날개는 따로 돌린다
    mill = Build(3.75, 8.4)
    mill.add("walls", 29, 21, 1, 1, 1.35, 1.6).wall("walls", 28, 20, 3, 0.35, 2.4, (1, 1, 1)).wall("walls", 28, 20, 3, 0.35, 5.4)
    mill.put(thatch_gable(), 0, 0)
    mill.add(*OAK, 1.35, 6.8).add("doors", 5, 7, 1, 1, 1.35, 5.6)
    out["windmill"] = mill.entrance(1.85, 8.4)
    return out


# 한 조각짜리: 이름: (시트, x, y, 폭, 높이)
PIECES = {
    "town": {
        "fountain_1": ("deco", 0, 16, 2, 2), "fountain_2": ("deco", 2, 16, 2, 2), "fountain_3": ("deco", 4, 16, 2, 2),
        "well": ("deco", 14, 13, 2, 3), "statue_nameless": ("deco", 3, 9, 1, 2), "statue_broken": ("deco", 1, 7, 1, 1),
        "statue_stub": ("deco", 2, 7, 1, 2), "pillar": ("deco", 0, 5, 1, 4), "steps": ("deco", 5.3, 10, 2.6, 2.4),
        "board": ("deco", 7, 5, 1, 1), "board_empty": ("deco", 6, 5, 1, 1), "sign_right": ("deco", 6, 4, 1, 1), "sign": ("deco", 7, 4, 1, 1),
        "stall_orange": ("deco", 5.9, 25, 2.15, 5),
        "bench": ("deco", 6, 34, 2, 1), "table": ("deco", 8, 35, 2, 1.45), "stool": ("deco", 4, 30, 1, 1),
        "cart": ("deco", 7, 20, 2, 1.6), "cart_tipped": ("deco", 7, 22, 2, 1.8), "barrow": ("deco", 6, 16, 2.8, 2),
        "crate": ("deco", 11.3, 24, 1.4, 1), "barrel": ("barn", 3, 39, 1, 2), "wheel": ("deco", 13, 45, 1, 1), "wheel_broken": ("deco", 15, 46, 1, 1),
        "logs": ("deco", 14, 20, 2, 2), "log_pile": ("deco", 11, 20.4, 1, 1), "stump_axe": ("deco", 14, 22, 1, 1), "anvil": ("deco", 13, 23, 1, 1),
        "scrap_a": ("deco", 9, 16, 1, 1), "scrap_b": ("deco", 10, 16, 1, 1), "scrap_c": ("deco", 9, 17, 1, 1), "saws": ("deco", 12, 19, 1, 1), "bucket": ("deco", 2, 15, 1, 1),
        "lamp_off": ("deco", 12, 8, 1, 1), "lantern_off": ("deco", 12, 2, 1, 1), "lantern_on": ("deco", 13, 2, 1, 1), "torch": ("deco", 13, 5, 1, 1),
        "banner_red": ("deco", 3, 38, 1, 2.3), "banner_blue": ("deco", 1, 38, 1, 2.3), "laundry": ("deco", 9, 6, 2, 1),
        "rack_empty": ("deco", 0, 47, 1, 1), "rack_swords": ("deco", 1, 47, 1.8, 1), "rack_bows": ("deco", 2, 48, 1, 2), "arrows": ("deco", 3, 49, 1, 1),
        "target": ("deco", 4.4, 47.3, 1.1, 1.7), "target_hay": ("deco", 3, 47.5, 1, 1.5),
        "sewer_gate": ("doors", 24, 22.5, 2, 2.5), "sewer_open": ("doors", 22, 22.5, 2, 2.5),
        "wall_gate": ("castle", 11, 14, 2, 2),
        "campfire_1": ("deco", 8, 47, 1, 2), "campfire_2": ("deco", 9, 47, 1, 2), "campfire_3": ("deco", 10, 47, 1, 2),
        "forge_1": ("smith", 2, 0, 2, 4), "forge_2": ("smith", 4, 0, 2, 4), "forge_3": ("smith", 6, 0, 2, 4),
        "anvil_big": ("smith", 10.3, 13, 1.6, 1), "tub": ("smith", 17, 14, 1, 1), "coal": ("smith", 15, 8.4, 1, 1.4), "tool_rack": ("smith", 16, 15.3, 2, 1.7),
        "ropes": ("fence", 12, 0, 3, 5), "fence_stone": ("fence", 6, 6, 3, 6),
    },
    "field": {
        "mill_blade": ("blade", 0, 0, 4, 32), "haystack": ("barn", 7, 36.3, 2, 2.4), "sheaf": ("barn", 6, 36.4, 1, 2.6),
        "hay_round": ("deco", 0, 20.2, 1.8, 2.6), "hay_pile": ("deco", 2, 20, 2, 1.6), "hay_bale": ("deco", 0, 22.9, 2, 1.1), "hay_small": ("deco", 3, 22, 1, 1), "hay_fork": ("deco", 6, 20, 1, 2),
        "hay_cart": ("deco", 4, 23, 3, 2), "plough": ("deco", 0.5, 24, 3.5, 1), "trough_hay": ("deco", 13.2, 16.6, 2.5, 1.4), "trough_water": ("deco", 13.2, 18, 2.5, 1),
        "tool_shovel": ("deco", 6, 18, 1, 2), "tool_rake": ("deco", 7, 18, 1, 2), "tool_hoe": ("deco", 8, 18, 1, 2), "tool_fork": ("deco", 9, 18, 1, 2),
        "hive": ("barn", 8, 31.5, 1, 1.5), "hives": ("barn", 8, 33, 4, 3), "outhouse": ("deco", 11.2, 11, 1.6, 2.9), "churn": ("deco", 2, 22, 1, 2),
        "fence_wood": ("barn", 0, 33, 3, 6), "fence_wattle": ("barn", 3, 33, 3, 6), "fence_rail": ("fence", 3, 6, 3, 6),
        "tree_oak": ("trees", 18, 7, 4, 4), "tree_round": ("trees", 4, 3, 3, 4), "tree_small": ("trees", 2, 0, 2, 2), "tree_poplar": ("trees", 0, 3, 2, 4), "tree_thin": ("trees", 5, 7, 3, 4),
        "tree_elm": ("trees", 22, 7, 4, 4), "tree_big": ("trees", 4.9, 16.5, 4.2, 5.4), "pine": ("trees", 2, 11, 2, 5), "willow": ("trees", 27, 11, 5, 5),
        "bush_a": ("plants", 6, 22, 2, 2), "bush_b": ("plants", 8, 22, 2, 2), "bush_light": ("plants", 10, 22, 2, 2), "hedge": ("plants", 8, 28, 2, 1),
        "stump": ("plants", 0, 24, 1, 1), "log": ("plants", 2, 29, 3, 1), "sunflower": ("plants", 4, 6, 1, 1), "poppies": ("plants", 5, 5, 1, 1),
        "flowers_a": ("plants", 0, 1, 1, 1), "flowers_b": ("plants", 2, 4, 1, 1), "flowers_c": ("plants", 3, 3, 1, 1), "flowers_d": ("plants", 4, 1, 1, 1),
        "weeds_a": ("plants", 0, 10, 1, 1), "weeds_b": ("plants", 3, 10, 1, 1), "weeds_c": ("plants", 0, 12, 1, 1), "reeds": ("plants", 1, 13, 1, 2), "lily": ("plants", 0, 15, 1, 1),
        "sprout_1": ("wheat", 0, 5, 1, 1), "sprout_2": ("wheat", 1, 5, 1, 1), "sprout_3": ("wheat", 2, 5, 1, 1),
    },
}

# 작물: 자라는 순서 5장 (싹, 어린 것, 자란 것, 다 익은 것, 거둔 뒤). 이름: (열, 싹 줄)
CROP_COLS = {"cabbage": (6, 11), "tomato": (26, 11), "carrot": (3, 1), "potato": (4, 1), "turnip": (11, 1), "leek": (16, 1), "pepper": (22, 1), "pumpkin": (27, 1), "corn": (31, 1), "eggplant": (16, 11)}

# 지형: 이름: (시트, 열, 줄, 가운데 변형 칸들). 변형이 없으면 가운데 칸 하나만 쓴다
GROUND = {
    "grass": ("terrain", 0, 7, [(0, 12), (1, 12), (2, 12)]),
    "meadow": ("terrain", 3, 32, [(3, 37), (4, 37), (5, 37)]),
    "path": ("terrain", 6, 39, [(21, 26), (22, 26), (23, 26)]),
    "path_dark": ("terrain", 15, 39, [(27, 26), (28, 26), (28, 26)]),
    "cobble": ("terrain", 0, 39, [(21, 37), (22, 37), (23, 37)]),
    "cobble_worn": ("terrain", 9, 39, [(24, 26), (25, 26), (26, 26)]),
    "stones": ("terrain", 24, 7, [(24, 12), (25, 12), (25, 12)]),
    "soil": ("terrain", 9, 32, []),
    "water": ("terrain", 18, 39, [(0, 19), (1, 19), (2, 19)]),
    "deep_water": ("terrain", 24, 14, [(24, 19), (25, 19), (26, 19)]),
    "grass_dark": ("terrain", 6, 7, [(6, 12), (7, 12), (8, 12)]),
    "wheat": ("wheat", 0, 0, []),
    "wheat_young": ("youngwheat", 0, 0, []),
    "tallgrass": ("tallgrass", 0, 0, []),
}
# 보리목은 풀색을 연두로 바꾼 벌을 따로 쓴다. 길과 물 가장자리에 그려진 풀까지 같이 바뀐다
FIELD_GREEN = {
    (0, 67, 55): (14, 82, 58), (0, 107, 70): (48, 122, 60), (47, 129, 54): (96, 154, 58),
    (73, 146, 49): (122, 174, 58), (100, 164, 44): (150, 194, 66),
}
FIELD_GROUND = ("grass", "meadow", "path", "soil", "water")


def ground_block(name, green=None):
    src, c, r, centers = GROUND[name]
    out = Image.new("RGBA", (3 * T, 6 * T))
    out.paste(cut(src, c, r, 3, 5), (0, 0))
    for i in range(3):
        x, y = centers[i] if centers else (c + 1, r + 3)
        out.paste(cut(src, x, y, 1, 1), (i * T, 5 * T))
    if green:
        a = np.array(out)
        old = a.copy()
        for frm, to in green.items():
            a[(old[..., :3] == frm).all(-1) & (old[..., 3] > 0), :3] = to
        out = Image.fromarray(a)
    return out


def dummies():
    """훈련장 허수아비. 낡은 것, 새것, 부서진 것."""
    old = cut("deco", 10, 4, 1, 2)
    a = np.array(old)
    rgb, on = a[..., :3].astype(float), a[..., 3] > 0
    grey = rgb.mean(-1, keepdims=True)
    worn = a.copy()
    worn[..., :3] = np.where(on[..., None], (rgb * 0.45 + grey * 0.55) * np.array([1.0, 0.95, 0.85]), 0).clip(0, 255)
    fresh = a.copy()
    green = on & (rgb[..., 1] > rgb[..., 0])  # 초록 옷을 짚색 자루로
    fresh[..., :3][green] = (grey[green] * np.array([2.5, 2.05, 1.25])).clip(0, 235)
    broken = Image.new("RGBA", (T, 2 * T))
    top = Image.fromarray(worn).crop((0, 0, T, 34)).transpose(Image.Transpose.ROTATE_90)
    broken.alpha_composite(Image.fromarray(worn).crop((0, 44, T, 64)), (0, 44))
    broken.alpha_composite(top.crop((0, 0, T, T)), (0, 32))
    return {"dummy_old": Image.fromarray(worn), "dummy_new": Image.fromarray(fresh), "dummy_broken": broken, "scarecrow": old}


def city_wall():
    """성벽 한 칸짜리들과 남문."""
    seg = Build(1, 4)
    seg.add("castle", 0, 7.2, 1, 0.8, 0, 0).add("castle", 0, 13, 1, 1, 0, 0.8).add("castle", 0, 14, 1, 1, 0, 1.8).add("castle", 0, 14.45, 1, 1, 0, 2.8)
    tower = Build(2, 6)
    tower.add("castle", 14, 3, 2, 3, 0, 0).add("castle", 14, 4, 2, 3, 0, 3)
    gate = Build(7, 6)
    for i in range(7):
        gate.add("castle", i % 2, 7.2, 1, 0.8, i, 0)
        for j in range(5):
            gate.add("castle", i % 2, 13 + j % 2, 1, 1, i, 0.8 + j)
    gate.put(Image.new("RGBA", (round(2.0 * T), round(3.0 * T)), (24, 20, 30, 255)), 2.5, 3.0)
    gate.add("castle", 4.7, 14.6, 2.6, 1.4, 2.2, 2.6)
    for j in range(2):
        gate.add("castle", 13, 13, 0.32, 1, 2.2, 4.0 + j).add("castle", 13, 13, 0.32, 1, 4.48, 4.0 + j, True)
    gate.add("deco", 1, 38, 1, 2.3, 0.7, 1.6).add("deco", 1, 38, 1, 2.3, 5.3, 1.6)
    return {"city_wall": seg.img, "city_gate": gate.img, "tower": tower.img}


def junk():
    """뒷골목 쓰레기 더미."""
    b = Build(4, 2.4)
    for piece in [("deco", 7, 22, 2, 1.8, 1.9, 0.0), ("deco", 15, 46, 1, 1, 0.2, 0.5), ("deco", 14, 45, 1, 1, 1.2, 0.2), ("deco", 9, 16, 1, 1, 2.8, 1.2),
                  ("deco", 11.3, 24, 1.4, 1, 0.5, 1.2), ("deco", 10, 16, 1, 1, 1.8, 1.3), ("deco", 12, 19, 1, 1, 0.0, 1.35), ("deco", 2, 14.9, 1, 1, 2.2, 0.9),
                  ("deco", 9, 17, 1, 1, 1.1, 1.3), ("deco", 0, 4, 1, 1, 3.0, 0.4), ("deco", 13, 21, 1, 1, 1.5, 0.8)]:
        b.add(*piece)
    return {"junk_heap": b.img}


def pack(items, width):
    """키 큰 것부터 선반에 꽂는다."""
    where, x, y, shelf = {}, 0, 0, 0
    for name, img in sorted(items.items(), key=lambda kv: (-kv[1].height, kv[0])):
        if x + img.width > width:
            x, y, shelf = 0, y + shelf + 1, 0
        where[name] = (x, y)
        x, shelf = x + img.width + 1, max(shelf, img.height)
    out = Image.new("RGBA", (width, y + shelf))
    for name, (x, y) in where.items():
        out.paste(items[name], (x, y))
    return out, where


def main():
    blocks = {name: ground_block(name) for name in GROUND}
    blocks |= {f"field_{name}": ground_block(name, FIELD_GREEN) for name in FIELD_GROUND}
    ground = Image.new("RGBA", (96 * 8, 192 * ((len(blocks) + 7) // 8)))
    table = {"tile": T, "ground": {}, "props": {}}
    for n, (name, block) in enumerate(blocks.items()):
        at = (n % 8 * 96, n // 8 * 192)
        ground.paste(block, at)
        table["ground"][name] = at
    save(ground, OUT / "tiles" / "ground.png")

    made = buildings()
    town = {k: cut(*v) for k, v in PIECES["town"].items()} | dummies() | city_wall() | junk()
    field = {k: cut(*v) for k, v in PIECES["field"].items()}
    town["stall_green"] = Build(2.15, 5).add("deco", 5.9, 25, 2.15, 5, 0, 0).add("deco", 10.9, 25, 2.15, 2.6, 0, 0).img
    field["hay_bales"] = Build(3, 1.7).add("deco", 4, 22, 3, 1, 0, 0.7).add("deco", 4.4, 21.3, 1, 1, 0.4, 0).img
    for name, b in made.items():
        (field if name in ("farm_a", "farm_b", "farm_c", "barn", "shed", "windmill") else town)[name] = b.img
    for crop, (c, r) in CROP_COLS.items():
        strip = Image.new("RGBA", (5 * T, 2 * T))
        for i in range(5):
            strip.paste(cut("crops", c, r - 1 + 2 * i, 1, 2), (i * T, 0))
        field[f"crop_{crop}"] = strip
    field["mill_blade"] = Image.new("RGBA", (8 * 128, 128))
    for i in range(8):
        field["mill_blade"].paste(cut("blade", 0, 4 * i, 4, 4), (i * 128, 0))
    for area, items in (("town", town), ("field", field)):
        img, where = pack(items, 1024)
        save(img, OUT / "tiles" / f"{area}.png")
        for name, (x, y) in where.items():
            info = {"sheet": area, "x": x, "y": y, "w": items[name].width, "h": items[name].height}
            if name == "mill_blade":
                info |= {"w": 128, "frames": 8}
            elif name.startswith("crop_"):
                info |= {"w": T, "frames": 5}
            if name in made and made[name].door:
                info["door"] = made[name].door
            table["props"][name] = info
        print(area, img.size, len(items))
    (OUT / "tiles.json").write_text(json.dumps(table, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
