import type { Area, Prop } from '../sim/map';

const p = (name: string, x: number, y: number, more: Partial<Prop> = {}): Prop => ({ name, x, y, ...more });
const wall = (from: number, to: number, y: number) =>
  Array.from({ length: to - from }, (_, i) => p('city_wall', from + i + 0.5, y));

/** SPEC 12장 ① 린데. 북쪽이 위다 */
export const linde: Omit<Area, 'name' | 'w' | 'h' | 'base'> = {
  regions: [{ name: '린데', x: 0, y: 0, w: 60, h: 45 }],
  sideWalls: [[0, 3, 45], [59, 3, 45]],
  layers: [
    ['meadow', [41, 11, 3, 4], [54, 4, 4, 4], [2, 27, 4, 4], [22, 37, 5, 4], [55, 15, 4, 4], [12, 5, 4, 3]],
    ['path', [37, 33, 20, 8]],
    ['path_dark', [3, 37, 14, 4], [4, 4, 9, 6]],
    ['cobble_worn', [44, 6, 10, 7]],
    ['stones',
      [22, 20, 17, 10], [28, 15, 5, 34], [3, 23, 54, 3], [22, 14, 17, 4],
      [21, 9, 3, 13], [10, 9, 13, 3], [38, 8, 3, 14], [38, 8, 7, 3],
      [4, 34, 25, 3], [32, 35, 6, 3]],
  ],
  props: [
    // 성벽. 남쪽은 큰길만큼 비우고 망루를 세운다
    ...wall(0, 60, 4), ...wall(0, 26, 45), ...wall(35, 60, 45),
    p('tower', 27, 45), p('tower', 34, 45),
    p('banner_blue', 27, 42.6, { sort: 45.1 }), p('banner_blue', 34, 42.6, { sort: 45.1 }),

    // 북쪽: 남작 저택과 결투장, 신전 폐허 터, 하수도
    p('manor', 30.5, 14), p('hedge', 25, 14.9), p('hedge', 36, 14.9), p('lamp_off', 27.6, 15), p('lamp_off', 33.4, 15),
    p('sewer_open', 7.5, 4.15), p('barrel', 5.3, 5), p('crate', 10, 5), p('scrap_b', 9.2, 6.4), p('bucket', 11.3, 5.2), p('weeds_a', 5.2, 8.6), p('weeds_c', 12.2, 7.8),
    p('wheel_broken', 4.6, 6.8), p('tree_round', 17.5, 7.6), p('tree_small', 14.6, 6.2), p('bush_a', 20, 6), p('tree_oak', 2.8, 11.6), p('log_pile', 13.7, 13.1),
    p('statue_nameless', 49, 8.6), p('pillar', 45, 7.4), p('pillar', 53, 7.4), p('pillar', 45, 12.4), p('statue_stub', 53, 12.6),
    p('statue_broken', 50.8, 10.8), p('scrap_c', 47, 11.5), p('weeds_b', 46.4, 9.2), p('weeds_b', 52, 9.6), p('weeds_a', 48.3, 12.8), p('weeds_c', 44.4, 10),
    p('tree_elm', 56.4, 9.6), p('tree_thin', 42, 6.8), p('pine', 57.6, 14.2), p('bush_b', 55.3, 6),

    // 광장
    p('fountain_1', 30.5, 25.4), p('bench', 25, 21.6), p('bench', 36, 21.6), p('board', 27.2, 20.9),
    p('stall_orange', 24.4, 29.2), p('stall_green', 36.6, 29.2), p('barrel', 22.6, 28.6), p('crate', 38.4, 28.4), p('lantern_off', 26, 28.9), p('lamp_off', 22.5, 22.8), p('lamp_off', 38.5, 22.8),

    // 큰길 서쪽: 여관, 잡화점
    p('inn', 16.6, 22.9), p('shop', 7.2, 22.9), p('barrel', 11.6, 22.8), p('crate', 21.3, 22.7), p('sign', 3.2, 22.8), p('tree_round', 1.9, 21.6), p('hedge', 3.2, 26.9),
    // 큰길 동쪽: 직업 길드, 거래소
    p('guild', 45, 22.9), p('exchange', 53.2, 22.9), p('board_empty', 49.1, 23), p('barrel', 57.4, 22.9), p('barrow', 57, 27.4),

    // 남서: 헌책방과 살림집, 뒷골목 고물상
    p('bookstore', 19, 33.9), p('house_a', 14, 33.9), p('house_b', 9, 33.9), p('tree_round', 24.6, 32.6), p('bush_light', 26.6, 32.8), p('flowers_a', 23, 33.4), p('table', 22.7, 35, {}),
    p('laundry', 5.2, 32.6), p('tree_small', 4, 31), p('crate', 6.2, 33.9), p('lamp_off', 11.6, 33.9), p('lamp_off', 21.7, 33.9),
    p('junk_heap', 7, 40.2), p('cart_tipped', 12.4, 40.4), p('wheel', 4, 38.4), p('scrap_a', 10, 39.2), p('scrap_c', 14.6, 38.8), p('barrow', 15.4, 40.6), p('stool', 10.8, 38),
    p('well', 20.6, 40.2), p('tree_oak', 24.6, 40.6), p('flowers_b', 22.9, 38.6), p('flowers_c', 18.6, 38.4), p('poppies', 26.4, 39.4),

    // 남동: 경비대 훈련장
    p('barracks', 53, 32.6), p('house_c', 41, 31.9), p('rack_swords', 47.6, 33.9), p('arrows', 49.2, 33.8), p('barrel', 50.8, 33.4), p('logs', 47, 31.6), p('tree_thin', 36, 32.6),
    p('target', 55.6, 36.2), p('target_hay', 55.6, 38.6), p('rack_bows', 55.9, 34.6), p('bench', 39.6, 34.2), p('bucket', 38.3, 40.4), p('flowers_d', 35.6, 34.2), p('bush_a', 35.6, 40.6),
    p('banner_red', 46.4, 31.2, { sort: 31.95 }),
    // 대장간. 화덕은 집 옆에 붙었고 모루는 훈련장 쪽으로 나와 있다
    p('forge_1', 44.2, 33.1), p('anvil_big', 42.75, 34.5), p('tool_rack', 40, 32.7), p('tub', 45.6, 33.6), p('coal', 42.55, 32.75),
  ],
  fences: [
    { name: 'fence_rail', path: [[37, 34], [37, 32], [38, 32]] },
    { name: 'fence_rail', path: [[46, 32], [49, 32]] },
    { name: 'fence_rail', path: [[37, 38], [37, 40]] },
  ],
  // 동서 성벽과 남쪽 성벽 위
  solids: [{ x: 0, y: 0, w: 1.1, h: 45 }, { x: 58.9, y: 0, w: 1.1, h: 45 }],
};

export const LINDE_START: [number, number] = [30.5, 28.2];
export const DUMMIES: [number, number][] = [[41.5, 37.6], [45.5, 37.6], [49.5, 37.6]];
/** 하수도에서 기어 나온 쥐가 노는 곳 */
export const RAT_NEST = { x: 8.5, y: 7.2, spread: 3, mouth: [7.5, 4.7] as [number, number] };
