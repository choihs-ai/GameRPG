"""LPC 캐릭터 생성기 원본에서 게임용 시트를 뽑는다.

레시피(recipes/characters.json, recipes/weapons.json)에 적힌 조각을 받아
색을 바꾸고 zPos 순서로 겹쳐 캐릭터 한 명당 PNG 한 장을 만든다.
무기는 몸 뒤와 앞으로 나눠 따로 뽑아서 어떤 캐릭터에게든 들릴 수 있다.

    python3 tools/assets/lpc.py

원본은 .cache/lpc 에 고정된 커밋으로 받는다.
"""
import json
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RECIPES = Path(__file__).resolve().parent / "recipes"
CACHE = ROOT / ".cache" / "lpc"
OUT = ROOT / "public" / "assets"
REPO = "https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator.git"
COMMIT = "5062450da9533a28e24c80fb5da959af3c225b82"

F = 64
DIRS = 4  # 위, 왼쪽, 아래, 오른쪽
# 이름: (폴더, 프레임 수, 방향 수)
ANIMS = {
    "idle": ("idle", 2, 4),
    "walk": ("walk", 9, 4),
    "run": ("run", 8, 4),
    "combat": ("combat_idle", 2, 4),
    "slash": ("slash", 6, 4),
    "backslash": ("backslash", 13, 4),
    "halfslash": ("halfslash", 6, 4),
    "thrust": ("thrust", 8, 4),
    "spellcast": ("spellcast", 7, 4),
    "jump": ("jump", 5, 4),
    "sit": ("sit", 3, 4),
    "emote": ("emote", 3, 4),
    "hurt": ("hurt", 6, 1),
}
# 원본에 프레임이 더 크게 따로 그려진 무기 동작
BIG = {"slash_128": ("slash", 128), "backslash_128": ("backslash", 128), "halfslash_128": ("halfslash", 128), "tool_hammer": ("slash", 128),
       "walk_128": ("walk", 128), "thrust_oversize": ("thrust", 192), "slash_oversize": ("slash", 192)}
# 이름 붙인 동작: [원본 동작, 프레임]을 순서대로 튼다. 시간은 전투 수치와 함께 게임 쪽에서 정한다
SEQUENCES = {
    "attack1": [["slash", i] for i in range(6)],
    "attack2": [["backslash", i] for i in range(7)],
    "attack3": [["backslash", i] for i in range(7, 13)],
    "pickup": [["jump", 1], ["sit", 0], ["sit", 0], ["jump", 1]],
    "hoe": [["thrust", i] for i in range(8)],
    "cheer": [["emote", 0], ["emote", 1], ["emote", 2]],
}
FOOT = 62  # 64칸 안에서 발이 닿는 줄
WEAPON_UNDER = 9  # 이 값 이하는 몸 뒤, 140 이상은 몸 앞


def git(*args):
    subprocess.run(["git", "-C", str(CACHE), *args], check=True, stdout=subprocess.DEVNULL)


def ensure_clone():
    if not (CACHE / ".git").exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        git("init", "-q")
        git("remote", "add", "origin", REPO)
        git("config", "remote.origin.promisor", "true")
        git("config", "remote.origin.partialclonefilter", "blob:none")
        git("sparse-checkout", "set", "--no-cone", "/sheet_definitions/", "/palette_definitions/", "/CREDITS.csv")
        git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", COMMIT)
        git("checkout", "-q", COMMIT)


def fetch_files(paths):
    """필요한 그림만 한 번에 받는다."""
    want = sorted("/" + p for p in paths)
    rules = ["/sheet_definitions/", "/palette_definitions/", "/CREDITS.csv", *want]
    subprocess.run(
        ["git", "-C", str(CACHE), "sparse-checkout", "set", "--no-cone", "--stdin"],
        input="\n".join(rules), text=True, check=True, stdout=subprocess.DEVNULL,
    )


def tree():
    r = subprocess.run(["git", "-C", str(CACHE), "ls-tree", "-r", "--name-only", COMMIT, "spritesheets"],
                       check=True, capture_output=True, text=True)
    return set(r.stdout.splitlines())


def to_rgb(colors):
    return [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in colors]


class Palettes:
    def __init__(self):
        self.meta, self.rgb = {}, {}
        for d in (CACHE / "palette_definitions").iterdir():
            if not d.is_dir():
                continue
            m = d / f"meta_{d.name}.json"
            if m.exists():
                self.meta[d.name] = json.loads(m.read_text())
            for f in d.glob(f"{d.name}_*.json"):
                table = json.loads(f.read_text())
                self.rgb[(d.name, f.stem[len(d.name) + 1:])] = {k: to_rgb(v) for k, v in table.items()}

    def get(self, material, name):
        """name은 'red', 'lpcr.ivory', 'metal.ulpc.steel' 꼴을 받는다."""
        parts = name.split(".")
        if len(parts) == 3:
            material, version, name = parts
        elif len(parts) == 2:
            version, name = parts
        else:
            version = self.meta[material]["default"]
        return self.rgb[(material, version)][name]


def recolor(img, swaps, pal):
    """swaps: (재질, 기본색, 바꿀 색) 목록. 정의 파일에 적힌 기본색이 실제 그림과
    다른 원본이 있어서, 같은 재질에서 더 잘 맞는 기본색이 있으면 그쪽을 쓴다."""
    a = np.array(img)
    flat = a.view(np.uint32)[..., 0]  # RGBA 한 칸을 정수 하나로
    keys, back, counts = np.unique(flat, return_inverse=True, return_counts=True)
    colors = keys.view(np.uint8).reshape(-1, 4).copy()
    rgb, seen = colors[:, :3].astype(int), colors[:, 3] > 0

    def near(src):
        return (np.abs(rgb[:, None] - np.array(src)[None]).max(-1) <= 1) & seen[:, None]

    def hits(src):
        return counts[near(src).any(1)].sum()

    done = ~seen
    out = colors.copy()
    for material, src, dst in swaps:
        base = hits(src)
        if base * 2 < counts[seen].sum():
            others = [c for (m, _), t in pal.rgb.items() if m == material for c in t.values() if len(c) >= len(dst)]
            best = max(others, key=hits, default=src)
            if hits(best) > 2 * base:
                src = best
        match = near(src[:len(dst)])
        for k in range(match.shape[1]):
            pick = match[:, k] & ~done
            out[pick, :3] = dst[k]
            done |= pick
    return Image.fromarray(out[back.reshape(flat.shape)])


class Item:
    """정의 파일 하나 + 고른 색."""

    def __init__(self, ref, color, body, skin, pal, heads):
        self.ref = ref
        self.d = json.loads((CACHE / "sheet_definitions" / f"{ref}.json").read_text())
        self.body, self.pal, self.variant, self.swaps = body, pal, None, []
        picks = color if isinstance(color, dict) else {"": color}
        rec = self.d.get("recolors")
        if rec:
            entries = [rec] if "material" in rec else list(rec.values())
            for e in entries:
                key = e.get("type_name", "")
                want = picks.get(key) or None
                if want is None and key == "" and self.d.get("match_body_color"):
                    want = skin
                if want is None:
                    continue
                src = e.get("source")
                src = to_rgb(src) if src else pal.get(e["material"], e.get("base") or pal.meta[e["material"]]["base"])
                self.swaps.append((e["material"], src, pal.get(e["material"], want)))
        else:
            self.variant = picks[""].replace(" ", "_")
        self.layers = []
        for k, layer in self.d.items():
            if not k.startswith("layer_") or body not in layer:
                continue
            path = layer[body]
            for t, table in self.d.get("replace_in_path", {}).items():
                path = path.replace("${%s}" % t, table.get(heads, ""))
            self.layers.append((layer["zPos"], path, layer.get("custom_animation")))
        if not self.layers:
            raise SystemExit(f"{ref}: 몸 유형 {body} 그림이 없다")

    def path(self, base, folder):
        """그림 경로. 색을 칠하는 조각은 폴더 이름 파일, 색별로 나뉜 조각은 폴더 안 파일."""
        p = f"spritesheets/{base}{folder}"
        return f"{p}/{self.variant}.png" if self.variant else f"{p}.png"

    def load(self, path):
        img = Image.open(CACHE / path).convert("RGBA")
        return recolor(img, self.swaps, self.pal) if self.swaps else img


def frame(img, col, row, size=F):
    return img.crop((col * size, row * size, (col + 1) * size, (row + 1) * size))


class Fitter:
    """옷 조각에 없는 동작을 채운다.

    같은 방향의 몸 그림 중 가장 비슷한 프레임을 찾아 그 프레임의 옷을
    어긋난 만큼 옮겨 붙인다. 앞치마처럼 걷기만 그려진 옷에 쓴다.
    """

    def __init__(self, sheets):
        self.body = {a: np.array(s).astype(int) for a, s in sheets.items()}

    def cut(self, anim, d, i):
        return self.body[anim][d * F:(d + 1) * F, i * F:(i + 1) * F]

    def best(self, anim, d, i, sources, mask):
        ys, xs = np.nonzero(mask)
        step = max(1, len(ys) // 120)
        ys, xs = ys[::step], xs[::step]
        near = [(dx, dy) for dy in range(-6, 9) for dx in range(-3, 4)
                if ys.min() + dy >= 0 and ys.max() + dy < F and xs.min() + dx >= 0 and xs.max() + dx < F]
        dx, dy = np.array(near).T
        target = self.cut(anim, d, i)[ys + dy[:, None], xs + dx[:, None]]
        cost, found = 40 * (np.abs(dx) + np.abs(dy)), None
        for s in sources:
            for j in range(ANIMS[s][1]):
                err = np.abs(target - self.cut(s, d, j)[ys, xs]).sum((1, 2)) + cost
                k = err.argmin()
                if found is None or err[k] < found[0]:
                    found = (err[k], s, j, int(dx[k]), int(dy[k]))
        return found[1:]


def strip(item, base, anim, files):
    p = item.path(base, ANIMS[anim][0])
    return item.load(p) if p in files else None


def character_items(rec, pal):
    head = next((r.split("heads_")[-1] for r, *_ in rec["layers"] if "/heads_" in r), "")
    head = "_".join(w.capitalize() for w in head.split("_"))  # 표정 그림 경로에 들어가는 머리 이름
    items = []
    for ref, color, *opt in [["body/body", rec["skin"]], *rec["layers"]]:
        items.append(Item(ref, color, rec["body"], rec["skin"], pal, head))
        items[-1].opt = opt[0] if opt else {}  # fit: 빈 동작을 채울 때 볼 동작, skip: 비워 둘 동작
    return items


def without_specks(sheet):
    """원본에 섞여 있는, 주변에 아무것도 없는 점 하나짜리 티끌을 지운다."""
    a = np.array(sheet)
    solid = np.pad(a[..., 3] > 0, 1).astype(int)
    near = sum(np.roll(solid, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)
    a[((solid > 0) & (near == 0))[1:-1, 1:-1]] = 0
    return Image.fromarray(a)


def turned(img, turns, flip=False):
    """그림을 90도씩 시계 방향으로 돌려 발밑 선에 놓는다. 보간이 없어 픽셀이 그대로다."""
    piece = img.crop(img.getbbox())
    if flip:
        piece = piece.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    if turns % 4:
        piece = piece.transpose((None, Image.Transpose.ROTATE_270, Image.Transpose.ROTATE_180, Image.Transpose.ROTATE_90)[turns % 4])
    out = Image.new("RGBA", (F, F))
    out.paste(piece, ((F - piece.width) // 2, FOOT - piece.height))
    return out


def roll_frames(sheet, meta):
    """구르기. LPC 에 없는 동작이라 웅크리기, 앉기, 엎어지기 자세로 만든다."""
    def at(anim, d, i):
        return frame(sheet, i, meta[anim]["row"] + d)

    rows = []
    for d in range(DIRS):
        crouch = at("jump", d, 1)
        if d in (1, 3):  # 옆으로는 몸을 만 채 한 바퀴
            way = 1 if d == 3 else -1
            ball = at("sit", d, 1)
            rows.append([crouch, *(turned(ball, way * k) for k in (1, 2, 3)), turned(ball, 0), crouch])
        else:
            tuck, back = at("sit", d, 1), at("sit", 2 - d, 1)
            rows.append([crouch, turned(tuck, 0), turned(back, 0, True), turned(tuck, 0, True), turned(tuck, 0), crouch])
    return rows


def build_character(rec, pal, files):
    items, report = character_items(rec, pal), []
    anims = rec["anims"]
    body_all = {}
    for a in ANIMS:
        s = strip(items[0], items[0].layers[0][1], a, files)
        if s is not None:
            body_all[a] = s
    fitter = Fitter(body_all)
    width = max(ANIMS[a][1] for a in anims) * F
    rows = sum(ANIMS[a][2] for a in anims)
    sheet = Image.new("RGBA", (width, rows * F))
    layers = sorted(((z, n, it, base) for n, it in enumerate(items) for z, base, big in it.layers if not big),
                    key=lambda t: (t[0], t[1]))
    meta, row = {}, 0
    for a in anims:
        folder, count, dirs = ANIMS[a]
        for z, _, it, base in layers:
            s = strip(it, base, a, files)
            if s is not None:
                sheet.alpha_composite(s.crop((0, 0, count * F, dirs * F)), (0, row * F))
                continue
            if a in it.opt.get("skip", []):
                continue
            have = [b for b in it.opt.get("fit", ["walk", "slash", "thrust", "spellcast"]) if it.path(base, ANIMS[b][0]) in files]
            if not have or a == "hurt":
                report.append(f"{rec['id']}: {it.ref} 에 {a} 없음")
                continue
            srcs = {b: strip(it, base, b, files) for b in have}
            for d in range(dirs):
                m = np.array(frame(srcs[have[0]], 0, d))[..., 3] > 0
                if not m.any():
                    continue
                for i in range(count):
                    b, j, dx, dy = fitter.best(a, d, i, have, m)
                    piece = Image.new("RGBA", (F, F))
                    piece.paste(frame(srcs[b], j, d), (dx, dy))
                    sheet.alpha_composite(piece, (i * F, (row + d) * F))
        meta[a] = {"row": row, "frames": count, "dirs": dirs}
        row += dirs
    sheet = without_specks(sheet)
    if rec["set"] == "hero":
        tall = Image.new("RGBA", (width, (rows + DIRS) * F))
        tall.paste(sheet, (0, 0))
        for d, frames in enumerate(roll_frames(sheet, meta)):
            for i, f in enumerate(frames):
                tall.paste(f, (i * F, (row + d) * F))
        sheet = tall
        meta["roll"] = {"row": row, "frames": 6, "dirs": DIRS}
    save(sheet, OUT / "chars" / f"{rec['id']}.png")
    return rec["id"], {"name": rec["name"], "set": rec["set"], "anims": meta}, report


def build_weapon(rec, pal, files):
    """몸 뒤 시트와 몸 앞 시트. 동작마다 프레임 크기가 64, 128, 192 가운데 하나다."""
    it = Item(rec["item"], rec["color"], rec.get("body", "male"), "light", pal, "")
    if "tint" in rec:  # 쇠로만 그려진 칼을 나무색으로 바꾼다
        m1, c1, m2, c2 = rec["tint"]
        it.swaps = [(m1, pal.get(m1, c1), pal.get(m2, c2))]
    parts = {}
    for z, base, big in it.layers:
        side = "under" if z <= WEAPON_UNDER else "over"
        if big in BIG:
            p = f"spritesheets/{base.rstrip('/')}" + (f"/{it.variant}.png" if it.variant else ".png")
            if p in files:
                parts.setdefault(BIG[big], {})[side] = it.load(p)
        elif not big:
            for a, (folder, _, _) in ANIMS.items():
                p = it.path(base, folder)
                if p in files:
                    parts.setdefault((a, F), {})[side] = it.load(p)
    # 같은 동작이 더 크게도 있으면 큰 것만 쓴다
    large = {a: max(s for b, s in parts if b == a) for a, _ in parts}
    parts = {k: v for k, v in parts.items() if k[1] == large[k[0]]}
    for a in rec.get("hold", []):  # 대기 그림이 없는 도구는 걷기 첫 프레임을 든다
        size = large.get("walk")
        if a not in large and size:
            parts[(a, size)] = {}
            for side, img in parts[("walk", size)].items():
                s = Image.new("RGBA", (ANIMS[a][1] * size, 4 * size))
                for d in range(4):
                    for i in range(ANIMS[a][1]):
                        s.paste(frame(img, 0, d, size), (i * size, d * size))
                parts[(a, size)][side] = s
    if "trail" in rec:  # 휘두를 때 남는 궤적이 흙바닥에 묻히지 않게 밝힌다
        for (a, size), sides in parts.items():
            if size > F:
                for side, img in sides.items():
                    px = np.array(img)
                    for old, new in rec["trail"]:
                        px[(px[..., :3] == old).all(axis=2) & (px[..., 3] > 0), :3] = new
                    sides[side] = Image.fromarray(px)
    order = [k for a in ANIMS for k in parts if k[0] == a]
    width = max(ANIMS[a][1] * s for a, s in order)
    height = sum(ANIMS[a][2] * s for a, s in order)
    sheets = {side: Image.new("RGBA", (width, height)) for side in ("under", "over")}
    meta, y = {}, 0
    for a, s in order:
        _, count, dirs = ANIMS[a]
        for side, img in parts[(a, s)].items():
            sheets[side].alpha_composite(img.crop((0, 0, min(img.width, count * s), min(img.height, dirs * s))), (0, y))
        meta[a] = {"y": y, "size": s, "frames": count, "dirs": dirs}
        y += dirs * s
    for side, img in sheets.items():
        save(img, OUT / "weapons" / f"{rec['id']}_{side}.png")
    return rec["id"], {"name": rec["name"], "anims": meta}


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    colors = img.getcolors(100000)
    alpha = {c[1][3] for c in colors} if colors else {128}
    if colors and len(colors) <= 256 and alpha <= {0, 255}:  # 색 256개 이하면 손실 없이 팔레트로 줄인다
        a = np.array(img)
        a[a[..., 3] == 0] = 0
        uniq, idx = np.unique(a.reshape(-1, 4), axis=0, return_inverse=True)
        p = Image.fromarray(idx.reshape(a.shape[:2]).astype(np.uint8), "P")
        p.putpalette(uniq[:, :3].flatten().tolist())
        p.info["transparency"] = bytes(uniq[:, 3].tolist())
        p.save(path, optimize=True, transparency=bytes(uniq[:, 3].tolist()))
    else:
        img.save(path, optimize=True)


def wanted(items, files, credits):
    """실제로 읽을 파일만 고르고, 파일마다 정의 파일에 적힌 출처를 붙인다."""
    want = set()
    for it in items:
        mine = set()
        for _, base, big in it.layers:
            if big in BIG:
                p = f"spritesheets/{base.rstrip('/')}" + (f"/{it.variant}.png" if it.variant else ".png")
                mine.add(p)
            elif not big:
                mine |= {it.path(base, f) for f, _, _ in ANIMS.values()}
        mine &= files
        for p in mine:
            rel = p[len("spritesheets/"):]
            found = [c for c in it.d.get("credits", []) if rel.startswith(c["file"].rstrip("/"))]
            credits[p] = max(found, key=lambda c: len(c["file"])) if found else None
        want |= mine
    return want


def main():
    ensure_clone()
    pal, files = Palettes(), tree()
    chars = json.loads((RECIPES / "characters.json").read_text())
    weapons = json.loads((RECIPES / "weapons.json").read_text())
    for c in chars["characters"]:
        c["anims"] = chars["sets"][c["set"]]

    need, credits = set(), {}
    for c in chars["characters"]:
        need |= wanted(character_items(c, pal), files, credits)
    for w in weapons:
        need |= wanted([Item(w["item"], w["color"], w.get("body", "male"), "light", pal, "")], files, credits)
    fetch_files(need)

    only = set(sys.argv[1:])  # 아이디를 주면 그것만 다시 뽑는다
    manifest = {"frame": F, "sequences": SEQUENCES, "characters": {}, "weapons": {}}
    with ProcessPoolExecutor() as pool:
        jobs = [pool.submit(build_character, c, pal, files)
                for c in chars["characters"] if not only or c["id"] in only]
        for job in jobs:
            cid, info, report = job.result()
            manifest["characters"][cid] = info
            for line in report:
                print("빠짐:", line)
    for w in weapons:
        if not only or w["id"] in only:
            wid, info = build_weapon(w, pal, files)
            manifest["weapons"][wid] = info
    if not only:
        (OUT / "lpc.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")
        none = sorted(p for p, c in credits.items() if not c)
        if none:
            raise SystemExit("출처를 못 찾은 그림: " + ", ".join(none))
        seen = {}
        for c in credits.values():
            seen[c["file"]] = {k: c[k] for k in ("file", "notes", "authors", "licenses", "urls")}
        (OUT / "lpc_credits.json").write_text(
            json.dumps([seen[k] for k in sorted(seen)], ensure_ascii=False, indent=1) + "\n")
    print("캐릭터", len(manifest["characters"]), "무기", len(manifest["weapons"]))


if __name__ == "__main__":
    main()
