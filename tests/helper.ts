import { readFileSync } from 'node:fs';
import type { TileSet } from '../src/sim/map';
import { NO_INPUT, World, type Input } from '../src/sim/world';
import { Enemy } from '../src/sim/enemy';

export const tiles: TileSet = JSON.parse(readFileSync('public/assets/tiles.json', 'utf8'));
export const DT = 1 / 60;
export const press = (more: Partial<Input>): Input => ({ ...NO_INPUT, ...more });

/** 쥐가 없는 세계. 필요하면 원하는 자리에 하나 놓는다 */
export function quiet(seed = 1) {
  const w = new World(tiles, seed);
  w.enemies = [];
  return w;
}
export function put(w: World, x: number, y: number) { const p = w.player; p.x = p.px = x; p.y = p.py = y; }
export function rat(w: World, x: number, y: number, level = 1) { const e = new Enemy(w.enemies.length + 1, 'sewer_rat', level, x, y); w.enemies.push(e); return e; }
export function run(w: World, seconds: number, input: Input | ((i: number) => Input) = NO_INPUT) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) w.step(DT, typeof input === 'function' ? input(i) : input);
}
