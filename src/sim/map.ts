import { clamp } from '../core/math';

/** 좌표 단위는 전부 타일(32픽셀) 하나다 */
export interface Rect { x: number; y: number; w: number; h: number }
export interface PropDef { sheet: 'town' | 'field'; x: number; y: number; w: number; h: number; frames?: number; door?: [number, number] }
export interface TileSet { tile: number; ground: Record<string, [number, number]>; props: Record<string, PropDef> }
export interface Prop {
  name: string;
  /** 그림 바닥선의 가운데 */
  x: number; y: number;
  /** 울타리처럼 시트 안의 한 칸만 쓸 때 */
  cell?: [number, number];
  /** 앞뒤 순서를 y 대신 이 값으로 정한다 */
  sort?: number;
  /** 자라는 단계처럼 옆으로 이어 붙인 그림 가운데 몇 번째인지 */
  frame?: number;
}
export interface Layer { ground: string; cells: Set<number> }
export interface Area {
  name: string; w: number; h: number; base: string;
  layers: [ground: string, ...rects: [number, number, number, number][]][];
  props: Prop[];
  fences: { name: string; path: [number, number][] }[];
  solids: Rect[];
  /** 이름이 뜨는 구역 */
  regions: (Rect & { name: string })[];
  /** 옆에서 본 성벽. x 줄을 y0 부터 y1 까지 돌길 모양으로 세운다 */
  sideWalls: [x: number, y0: number, y1: number][];
}

/** 구역들을 한 좌표계에 이어 붙인다. 경계에서 불러오기가 없게 하려는 것 (2-4) */
export function join(name: string, w: number, h: number, base: string, ...parts: Omit<Area, 'name' | 'w' | 'h' | 'base'>[]): Area {
  return {
    name, w, h, base,
    layers: parts.flatMap((a) => a.layers), props: parts.flatMap((a) => a.props), fences: parts.flatMap((a) => a.fences),
    solids: parts.flatMap((a) => a.solids), regions: parts.flatMap((a) => a.regions), sideWalls: parts.flatMap((a) => a.sideWalls),
  };
}

/** 발치 크기 [너비, 깊이]. 여기 없으면 그림 너비의 80% 에 깊이 0.5 */
const FOOT: Record<string, [number, number]> = {
  tree_round: [0.8, 0.5], tree_oak: [0.9, 0.5], tree_big: [1.1, 0.6], tree_elm: [0.9, 0.5], tree_thin: [0.6, 0.4], tree_small: [0.6, 0.4],
  tree_poplar: [0.7, 0.4], pine: [0.7, 0.4], willow: [0.9, 0.5], lamp_off: [0.4, 0.3], pillar: [0.9, 0.6], statue_nameless: [0.9, 0.6],
  fountain_1: [2, 1.5], well: [1.8, 1.1], stall_green: [2.1, 1.7], stall_orange: [2.1, 1.7], junk_heap: [3.6, 1.5], steps: [2.5, 1.7],
  bench: [1.9, 0.5], table: [1.9, 1], tower: [2, 1.6], cart: [1.8, 0.8], barrow: [2.4, 0.8], sewer_gate: [2, 0.6], sewer_open: [2, 0.6],
  campfire_1: [0.8, 0.5], hedge: [2, 0.6], bush_a: [1.5, 0.7], bush_b: [1.5, 0.7], logs: [1.8, 0.8], city_wall: [1, 3.6],
  forge_1: [1.9, 1.1], anvil_big: [1.3, 0.5], tub: [0.9, 0.6], coal: [0.9, 0.5], tool_rack: [1.9, 0.5],
  scarecrow: [0.4, 0.3], hives: [3.4, 0.8], hay_round: [1.4, 1], haystack: [1.6, 0.9], hay_pile: [1.6, 0.8], hay_bales: [2.7, 0.9], hay_cart: [2.4, 0.8], plough: [2.8, 0.5], outhouse: [1.5, 1.2], stump: [0.6, 0.4],
};
/** 밟고 지나가는 것 */
const FLAT = /^(flowers|weeds|poppies|scrap|lily|lantern|torch|banner|laundry|saws|wheel_broken|statue_broken|sunflower|dummy|crop|sprout|reeds)/;
const BUILDING = /^(manor|guild|inn|bookstore|house|barracks|exchange|shop|farm|shed|windmill|barn)/;

const STONE = /^(cobble|stones)/;
/** 들어가면 다리가 가려지는 키 큰 풀 */
const TALL = /^(wheat|tallgrass)/;
const WATER = /water/;
/** 괭이가 들어가는 땅 */
const LOOSE = /^(grass|meadow|field_grass|field_meadow|soil|field_soil)$/;
const BUCKET = 4;

export class GameMap {
  readonly layers: Layer[];
  readonly props: Prop[];
  readonly solids: Rect[];
  /** 칸마다 맨 위에 깔린 바닥. 0 은 기본 바닥 */
  private top: Uint8Array;
  private grid = new Map<number, Rect[]>();

  constructor(readonly area: Area, readonly tiles: TileSet) {
    const { w, h } = area;
    this.top = new Uint8Array(w * h);
    this.layers = area.layers.map(([ground, ...rects], n) => {
      if (!tiles.ground[ground]) throw new Error(`없는 바닥: ${ground}`);
      const cells = new Set<number>();
      for (const [rx, ry, rw, rh] of rects)
        for (let y = Math.max(0, ry); y < Math.min(h, ry + rh); y++)
          for (let x = Math.max(0, rx); x < Math.min(w, rx + rw); x++) cells.add(y * w + x);
      for (const c of cells) this.top[c] = n + 1;
      return { ground, cells };
    });

    this.props = [...area.props];
    this.solids = [...area.solids];
    for (const f of area.fences) this.fence(f.name, f.path);
    this.water();
    for (const p of area.props) {
      const def = tiles.props[p.name];
      if (!def) throw new Error(`없는 소품: ${p.name}`);
      if (p.cell || FLAT.test(p.name)) continue;
      const pw = def.w / 32, ph = def.h / 32;
      const [fw, fd] = BUILDING.test(p.name) ? [pw - 0.5, ph - 1.4] : FOOT[p.name] ?? [pw * 0.8, 0.5];
      this.solids.push({ x: p.x - fw / 2, y: p.y - fd, w: fw, h: fd });
    }
    for (const s of this.solids)
      for (let by = Math.floor((s.y - 1) / BUCKET); by <= Math.floor((s.y + s.h + 1) / BUCKET); by++)
        for (let bx = Math.floor((s.x - 1) / BUCKET); bx <= Math.floor((s.x + s.w + 1) / BUCKET); bx++) {
          const k = by * 1000 + bx;
          (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s);
        }
  }

  /** 꺾은선을 따라 이웃에 맞는 울타리 조각을 놓는다 */
  private fence(name: string, path: [number, number][]) {
    const on = new Set<string>();
    for (let i = 1; i < path.length; i++) {
      let [x, y] = path[i - 1];
      const [tx, ty] = path[i];
      on.add(`${x},${y}`);
      while (x !== tx || y !== ty) { x += Math.sign(tx - x); y += Math.sign(ty - y); on.add(`${x},${y}`); }
    }
    for (const k of on) {
      const [x, y] = k.split(',').map(Number);
      const n = on.has(`${x},${y - 1}`), s = on.has(`${x},${y + 1}`), e = on.has(`${x + 1},${y}`), w = on.has(`${x - 1},${y}`);
      const col = e && w ? 1 : e ? 0 : w ? 2 : 1;
      let cell: [number, number];
      if (n && s) cell = e || w ? [col, 3] : [1, 1];
      else if (s) cell = e || w ? [col, 2] : [2, 1];
      else if (n) cell = e || w ? [col, 4] : [0, 1];
      else cell = [col, 0];
      this.props.push({ name, x: x + 0.5, y: y + 1, cell, sort: y + 0.85 });
      this.solids.push(e || w ? { x: w ? x : x + 0.3, y: y + 0.35, w: (e ? 1 : 0.7) - (w ? 0 : 0.3), h: 0.45 } : { x: x + 0.3, y, w: 0.4, h: 1 });
      if ((e || w) && (n || s)) this.solids.push({ x: x + 0.3, y: n ? y : y + 0.4, w: 0.4, h: 0.6 });
    }
  }

  /** 물 칸을 가로로 이어 벽으로 만든다. 둑이 그려진 가장자리는 조금 밟을 수 있다 */
  private water() {
    const { w, h } = this.area, wet = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || WATER.test(this.groundAt(x, y));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!wet(x, y) || (x > 0 && wet(x - 1, y))) continue;
        let to = x;
        while (to < w && wet(to, y)) to++;
        // 위아래가 뭍인 칸은 그만큼 얇다
        const up = wet(x, y - 1) && wet(to - 1, y - 1) ? 0 : 0.4, down = wet(x, y + 1) && wet(to - 1, y + 1) ? 0 : 0.35;
        this.solids.push({ x: x + 0.2, y: y + up, w: to - x - 0.4, h: 1 - up - down });
      }
  }

  groundAt(x: number, y: number) {
    const { w, h, base } = this.area, n = this.top[clamp(Math.floor(y), 0, h - 1) * w + clamp(Math.floor(x), 0, w - 1)];
    return n ? this.layers[n - 1].ground : base;
  }
  isStone(x: number, y: number) { return STONE.test(this.groundAt(x, y)); }
  isTall(x: number, y: number) { return TALL.test(this.groundAt(x, y)); }
  /** 갈 수 있는 땅인지 */
  isLoose(x: number, y: number) { return LOOSE.test(this.groundAt(x, y)) && !this.blocked(x, y, 0.3); }
  regionAt(x: number, y: number) { return this.area.regions.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)?.name ?? ''; }

  private near(x: number, y: number) {
    return this.grid.get(Math.floor(y / BUCKET) * 1000 + Math.floor(x / BUCKET)) ?? [];
  }

  /** 반지름 r 인 원을 벽 밖으로 밀어낸 자리 */
  push(x: number, y: number, r: number): [number, number] {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const s of this.near(x, y)) {
        const cx = clamp(x, s.x, s.x + s.w), cy = clamp(y, s.y, s.y + s.h);
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
        if (d >= r) continue;
        moved = true;
        if (d > 1e-6) { x = cx + (dx / d) * r; y = cy + (dy / d) * r; continue; }
        const out = [x - s.x, s.x + s.w - x, y - s.y, s.y + s.h - y];
        const side = out.indexOf(Math.min(...out));
        if (side === 0) x = s.x - r; else if (side === 1) x = s.x + s.w + r;
        else if (side === 2) y = s.y - r; else y = s.y + s.h + r;
      }
      if (!moved) break;
    }
    return [clamp(x, r, this.area.w - r), clamp(y, r, this.area.h - r)];
  }

  blocked(x: number, y: number, r: number) {
    return this.near(x, y).some((s) => Math.hypot(x - clamp(x, s.x, s.x + s.w), y - clamp(y, s.y, s.y + s.h)) < r);
  }

  /** 사람이 걸어갈 길. 한 칸 눈금으로 찾고 꺾이는 데만 남긴다. 길이 없으면 곧장 간다 */
  path(x0: number, y0: number, x1: number, y1: number, r = 0.28): [number, number][] {
    const { w, h } = this.area, at = (x: number, y: number) => Math.floor(y) * w + Math.floor(x), open = (c: number) => !this.blocked((c % w) + 0.5, Math.floor(c / w) + 0.5, r);
    const from = at(x0, y0), to = at(x1, y1), prev = new Map<number, number>([[to, to]]);
    let edge = [to];
    // 도착한 데서 거꾸로 퍼뜨리면 따라 걷기만 하면 된다
    for (let n = 0; edge.length && !prev.has(from) && n < 160; n++) {
      const next: number[] = [];
      for (const c of edge) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const x = (c % w) + dx, y = Math.floor(c / w) + dy, k = y * w + x;
        if (x < 0 || y < 0 || x >= w || y >= h || prev.has(k) || (k !== from && !open(k))) continue;
        if (dx && dy && (!open(c + dx) || !open(c + dy * w))) continue;
        prev.set(k, c); next.push(k);
      }
      edge = next;
    }
    const out: [number, number][] = [];
    if (prev.has(from)) {
      let c = from, dir = 0;
      while (c !== to) { const n = prev.get(c)!; if (n - c !== dir && c !== from) out.push([(c % w) + 0.5, Math.floor(c / w) + 0.5]); dir = n - c; c = n; }
    }
    out.push([x1, y1]);
    return out;
  }

  /** (x,y) 에서 걸어서 갈 수 있는 칸을 반 타일 눈금으로 모두 찾는다 */
  reach(x: number, y: number, r: number) {
    const W = this.area.w * 2, H = this.area.h * 2, seen = new Uint8Array(W * H);
    const start = Math.floor(y * 2) * W + Math.floor(x * 2), queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const c = queue.pop()!, cx = c % W, cy = (c - cx) / W;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        const n = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[n] || this.blocked(nx / 2 + 0.25, ny / 2 + 0.25, r)) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    return (px: number, py: number) => seen[Math.floor(py * 2) * W + Math.floor(px * 2)] === 1;
  }
}
