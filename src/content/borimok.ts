import { Rng } from '../core/math';
import type { Area, Prop, Rect } from '../sim/map';

type Cells = [number, number, number, number][];
const p = (name: string, x: number, y: number, more: Partial<Prop> = {}): Prop => ({ name, x, y, ...more });

/** 점을 잇는 길. width 칸짜리 붓으로 긋는다 */
function road(width: number, ...points: [number, number][]): Cells {
  const out: Cells = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
    for (let k = 0; k <= n; k++) out.push([Math.round(ax + ((bx - ax) * k) / n - width / 2), Math.round(ay + ((by - ay) * k) / n - width / 2), width, width]);
  }
  return out;
}
/** 가장자리가 조금 들쭉날쭉한 밭 */
function patch(x: number, y: number, w: number, h: number, seed: number): Cells {
  const r = new Rng(seed), out: Cells = [];
  let a = 0, b = 0;
  for (let i = 0; i < h; i++) {
    if (i % 3 === 0 && i <= h - 3) { a = Math.floor(r.range(0, 2)); b = Math.floor(r.range(0, 2)); }
    const corner = i < 1 || i > h - 2 ? 1 : 0;
    out.push([x + a + corner, y + i, w - a - b - corner * 2, 1]);
  }
  return out;
}

/**
 * 농가 주인의 밭. 여섯 칸짜리 이랑이 열 줄씩 열 뙈기, 모두 백 이랑이다.
 * 하루에 한 뙈기를 맡긴다. 백 이랑을 다 갈면 이 밭이 통째로 갈린 땅이 된다.
 */
export const STRIP_LEN = 6;
export const STRIPS: { x: number; y: number }[] = Array.from({ length: 100 }, (_, i) => {
  const plot = Math.floor(i / 10);
  return { x: 62 + Math.floor(plot / 2) * 7, y: (plot % 2 ? 73 : 62) + (i % 10) };
});
export const FARM: Rect = { x: 61, y: 61, w: 37, h: 23 };

const WHEAT: Cells = [
  ...patch(35, 62, 11, 11, 3), ...patch(12, 69, 16, 9, 5), ...patch(12, 80, 18, 12, 7), ...patch(39, 77, 15, 12, 9),
  ...patch(10, 103, 16, 11, 11), ...patch(70, 98, 17, 9, 13), ...patch(3, 49, 11, 8, 15), ...patch(88, 92, 9, 9, 17),
];
const TALLGRASS: Cells = [...patch(17, 50, 7, 5, 21), ...patch(43, 48, 8, 5, 23), ...patch(27, 103, 6, 5, 25), ...patch(85, 108, 9, 6, 27), ...patch(49, 98, 9, 3, 29)];
const ROADS: Cells = [
  ...road(5, [30.5, 52.5], [30.5, 54]), ...road(3, [30.5, 52], [30.5, 62], [31.5, 72], [35.5, 82], [36.5, 97], [41, 105]),
  ...road(3, [30.5, 58.5], [44.5, 57.5], [58.5, 59.5], [96.5, 59.5]),
  ...road(3, [30.5, 66.5], [20.5, 66.5], [10.5, 67.5], [6.5, 75.5], [8.5, 92.5]),
  ...road(2, [60, 61], [60, 85], [66, 92], [67, 98], [61, 107]),
];
const STREAM = road(3, [101, 87.5], [88.5, 88.5], [77.5, 87.5], [70.5, 91.5], [58.5, 94.5], [46.5, 93.5], [36.5, 96.5], [24.5, 100.5], [12.5, 98.5], [-2, 101.5]);
const FORDS: Cells = [[35, 93, 4, 7], [65, 89, 4, 7]];
/** 멧돼지가 헤집어 놓은 밭 */
export const RUINED: Rect = { x: 45, y: 103, w: 17, h: 12 };

/** 몬스터가 사는 곳. area 안 아무 데나 나온다 */
export interface Nest {
  kind: string; area: Rect; count: number; back: number;
  /** 새로 나올 때 기어 나오는 구멍 */
  mouth?: [number, number];
  /** 정해진 자리마다 하나씩. 밤에만 움직이고 낮에는 그냥 허수아비다 */
  posts?: [number, number][];
}
export const NESTS: Nest[] = [
  { kind: 'horned_rabbit', area: { x: 15, y: 48, w: 12, h: 9 }, count: 5, back: 22 },
  { kind: 'horned_rabbit', area: { x: 37, y: 47, w: 16, h: 7 }, count: 5, back: 22 },
  { kind: 'horned_rabbit', area: { x: 48, y: 78, w: 10, h: 10 }, count: 3, back: 26 },
  { kind: 'field_rat', area: { x: 37, y: 64, w: 7, h: 7 }, count: 3, back: 24 },
  { kind: 'field_rat', area: { x: 14, y: 71, w: 12, h: 5 }, count: 4, back: 24 },
  { kind: 'field_rat', area: { x: 14, y: 82, w: 14, h: 8 }, count: 4, back: 24 },
  { kind: 'field_rat', area: { x: 41, y: 79, w: 11, h: 8 }, count: 4, back: 24 },
  { kind: 'stray_dog', area: { x: 14, y: 93, w: 6, h: 3 }, count: 3, back: 34 },
  { kind: 'stray_dog', area: { x: 27, y: 103, w: 6, h: 5 }, count: 3, back: 34 },
  { kind: 'stray_dog', area: { x: 74, y: 92, w: 8, h: 4 }, count: 3, back: 34 },
  { kind: 'stray_dog', area: { x: 84, y: 107, w: 8, h: 6 }, count: 4, back: 34 },
  { kind: 'scarecrow', area: { x: 12, y: 70, w: 75, h: 45 }, count: 6, back: 60, posts: [[20.5, 73.6], [17.5, 85.4], [23.5, 88.4], [46.5, 81.4], [18.5, 108.4], [77.5, 102.4]] },
  { kind: 'black_boar', area: { x: 53, y: 109, w: 0.1, h: 0.1 }, count: 1, back: 9999 },
];

const props: Prop[] = [
  // 남문 앞
  p('sign_right', 34.4, 50.4), p('sign', 26.4, 50.4), p('barrel', 25.2, 46.4), p('crate', 24.1, 46.5), p('cart', 37.6, 48.2), p('hay_bale', 40, 48), p('logs', 21.6, 47.2),
  p('lamp_off', 27.6, 47.6), p('lamp_off', 33.4, 47.6), p('lamp_off', 33.4, 57.2), p('lamp_off', 27.8, 61), p('bench', 34.8, 60.8), p('sign', 28.4, 57.2),

  // 외곽 농가
  p('farm_c', 68, 57.4), p('barn', 75.6, 56.8), p('shed', 82, 57.2), p('windmill', 91.5, 57.4),
  p('barrel', 63.7, 57), p('churn', 72.2, 57.3), p('tool_rake', 72.9, 57.2), p('hay_round', 79, 57.4), p('hay_pile', 86.2, 56.8), p('hay_cart', 87.2, 54.4), p('trough_water', 60.2, 56.8), p('hives', 57.6, 53.6),
  p('outhouse', 95.8, 57), p('stump_axe', 78.2, 54.2), p('log_pile', 79.6, 54.2), p('lamp_off', 71.6, 58), p('lamp_off', 61.3, 58), p('flowers_a', 64.6, 57.8), p('flowers_c', 71, 57.9), p('sunflower', 65.4, 57.6), p('sunflower', 70.4, 57.6), p('tree_big', 62.6, 53.6), p('tree_round', 86.5, 51.6),
  p('plough', 58.6, 84.6), p('hay_small', 97.2, 60.8), p('barrow', 94.6, 86.2),

  // 옥수수아재와 참깨여사의 밭. 농가 바로 옆 (1-5)
  ...[67, 68.2, 69.4].flatMap((y) => [48.6, 49.6, 50.6, 51.6, 52.6, 53.6].map((x, i) => p('crop_corn', x, y + 0.6, { frame: (i * 7 + Math.floor(y)) % 3 === 0 ? 4 : 3 }))),
  ...[71.6, 72.6].flatMap((y) => [48.6, 49.6, 50.6, 51.6, 52.6, 53.6, 54.6].map((x) => p('crop_pepper', x, y + 0.4, { frame: 3 }))),
  ...[73.6, 74.6].flatMap((y) => [48.6, 49.6, 50.6, 51.6, 52.6, 53.6, 54.6].map((x) => p('crop_cabbage', x, y + 0.4, { frame: 3 }))),
  p('bench', 57.8, 76.8), p('bucket', 56.6, 74.4), p('tool_fork', 58.6, 70.4), p('trough_water', 50.2, 64.9), p('hay_small', 53.4, 64.8),

  // 풍차 둘과 서쪽 농가
  p('windmill', 10.5, 65.4), p('windmill', 9.5, 82.6), p('farm_a', 5, 72.4), p('farm_b', 20.5, 64.8), p('barrel', 23.2, 64.8), p('haystack', 15.6, 64.4), p('hay_bales', 25.8, 63.2), p('sheaf', 17.6, 65), p('sheaf', 14, 65.2), p('hay_fork', 7.6, 72.3), p('flowers_d', 3.4, 73), p('hay_round', 4.6, 86.4), p('hay_round', 3.6, 88.6), p('sheaf', 31.4, 80), p('cart_tipped', 5.2, 94),
  p('scarecrow', 41.5, 68.4), // 이건 밤에도 그냥 허수아비다

  // 개울
  p('willow', 27.6, 97.4), p('willow', 52.6, 91.4), p('willow', 81.6, 86.4), p('reeds', 41.6, 93.6), p('reeds', 42.5, 94), p('reeds', 55.4, 93), p('reeds', 62.6, 92.4), p('reeds', 73.4, 88.6), p('reeds', 92.6, 87), p('reeds', 20.4, 98.6), p('reeds', 8.4, 97.4), p('lily', 49.4, 94.6), p('lily', 30.4, 99.4), p('lily', 84.4, 88.9), p('lily', 14.6, 99.4), p('log', 45.2, 97.8),

  // 멧돼지가 망친 밭
  p('sign', 43.6, 103.4), p('hay_cart', 46.4, 102.6), p('scrap_a', 48.6, 105.8), p('scrap_b', 58, 106.6), p('wheel_broken', 56.2, 104.6), p('weeds_a', 51.5, 112.6), p('weeds_b', 59.3, 111.4), p('crop_corn', 47.5, 112.4, { frame: 0 }), p('crop_corn', 60.4, 108.4, { frame: 1 }), p('hay_small', 61.6, 113.4), p('stump', 63.4, 104.4),
];

/** 남의 자리와 겹치지 않게 나무와 풀을 흩뿌린다. 씨앗이 같아서 늘 같은 숲이다 */
function scatter() {
  const W = 100, busy = new Uint8Array(W * 120), rng = new Rng(20260301);
  const mark = (x: number, y: number, w: number, h: number) => {
    for (let j = Math.max(0, Math.floor(y)); j < Math.min(120, Math.ceil(y + h)); j++) for (let i = Math.max(0, Math.floor(x)); i < Math.min(W, Math.ceil(x + w)); i++) busy[j * W + i] = 1;
  };
  for (const c of [...ROADS, ...STREAM]) mark(c[0] - 1, c[1] - 1, c[2] + 2, c[3] + 2);
  for (const c of [...WHEAT, ...TALLGRASS]) mark(c[0], c[1], c[2], c[3] + 1);
  mark(FARM.x - 1, FARM.y - 1, FARM.w + 2, FARM.h + 2); mark(46, 64, 14, 14); mark(RUINED.x - 2, RUINED.y - 2, RUINED.w + 4, RUINED.h + 4); mark(56, 50, 42, 9);
  for (const q of props) mark(q.x - 1.5, q.y - 1.5, 3, 2.5);
  const free = (x: number, y: number, r: number) => {
    for (let j = Math.floor(y - r); j <= Math.floor(y + r * 0.5); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (i < 0 || j < 45 || i >= W || j >= 120 || busy[j * W + i]) return false;
    return true;
  };
  const out: Prop[] = [];
  const sow = (names: string[], n: number, r: number, box: Rect) => {
    for (let i = 0, tries = 0; i < n && tries < n * 12; tries++) {
      const x = rng.range(box.x, box.x + box.w), y = rng.range(box.y, box.y + box.h);
      if (!free(x, y, r)) continue;
      out.push(p(rng.pick(names), Math.round(x * 32) / 32, Math.round(y * 32) / 32));
      if (r > 0.6) mark(x - r, y - r * 0.8, r * 2, r * 1.2);
      i++;
    }
  };
  // 가장자리는 숲으로 막는다
  const edge = ['tree_round', 'tree_oak', 'tree_elm', 'pine', 'tree_poplar', 'tree_big'];
  const wall = (x: number, y: number) => { out.push(p(rng.pick(edge), x + rng.range(-0.3, 0.3), y + rng.range(-0.3, 0.3))); mark(x - 1, y - 1, 2, 1); };
  for (let y = 48; y < 121; y += 1.7) for (const x of [0.4, 99.4]) if (y < 97 || y > 104 || x > 50) if (y < 85 || y > 91 || x < 50) wall(x, y);
  for (let x = 1; x < 100; x += 1.9) { wall(x, 119.6); wall(x + 0.9, 118.2); }
  for (let x = 61.5; x < 100; x += 1.8) { wall(x, 46.8); wall(x + 0.8, 44.6); wall(x, 42.4); wall(x + 0.6, 40.2); wall(x, 38); }
  for (let y = 2; y < 38; y += 1.7) { wall(61.4, y); wall(63.4, y + 0.8); wall(65.6, y); wall(68, y + 0.6); }

  const all: Rect = { x: 2, y: 47, w: 96, h: 70 }, south: Rect = { x: 2, y: 101, w: 96, h: 16 };
  sow(['tree_round', 'tree_oak', 'tree_thin', 'tree_elm', 'tree_poplar'], 46, 1.6, all);
  sow(['tree_big', 'pine', 'tree_oak'], 22, 1.7, south);
  sow(['bush_a', 'bush_b', 'bush_light', 'tree_small', 'stump'], 34, 1.1, all);
  sow(['flowers_a', 'flowers_b', 'flowers_c', 'flowers_d', 'poppies', 'sunflower'], 90, 0.4, all);
  sow(['weeds_a', 'weeds_b', 'weeds_c'], 120, 0.4, all);
  return out;
}

/** SPEC 12장 ② 보리목 들녘. 린데 남문 바로 아래에 붙는다 */
export const borimok: Omit<Area, 'name' | 'w' | 'h' | 'base'> = {
  regions: [{ name: '보리목 들녘', x: 0, y: 45, w: 100, h: 75 }],
  sideWalls: [],
  layers: [
    // 남문 앞은 린데의 자갈길이 이어지게 비워 둔다
    ['field_grass', [0, 45, 27, 75], [34, 45, 66, 75], [27, 49, 7, 71], [60, 0, 40, 46]],
    ['field_soil', [47, 66, 9, 9], ...patch(RUINED.x, RUINED.y, RUINED.w, RUINED.h, 31)],
    ['field_water', ...STREAM],
    ['field_path', ...ROADS.filter(([, y]) => y < 91 || y > 98), [62, 58, 33, 3]],
    ['stones', ...FORDS, [28, 47, 5, 4]],
    ['tallgrass', ...TALLGRASS],
    ['wheat', ...WHEAT],
  ],
  props: [...props, ...scatter()],
  fences: [
    { name: 'fence_rail', path: [[98, 61], [98, 84], [62, 84]] },
    { name: 'fence_wattle', path: [[46, 65], [46, 75], [55, 75]] },
    { name: 'fence_wood', path: [[1, 78], [5, 78]] },
    { name: 'fence_wood', path: [[43, 101], [50, 101]] },
    { name: 'fence_wood', path: [[62, 110], [62, 114]] },
  ],
  // 숲 바깥과 린데 동쪽 언덕은 아직 못 간다
  solids: [{ x: 60, y: 0, w: 40, h: 46.6 }, { x: 0, y: 45, w: 0.9, h: 75 }, { x: 99.1, y: 45, w: 0.9, h: 75 }, { x: 0, y: 117.4, w: 100, h: 2.6 }],
};
