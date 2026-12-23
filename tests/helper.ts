import { readFileSync } from 'node:fs';
import type { TileSet } from '../src/sim/map';
import { NO_INPUT, World, type Input } from '../src/sim/world';
import { Enemy } from '../src/sim/enemy';
import type { SimEvent } from '../src/sim/events';
import type { Speech } from '../src/sim/speech';
import { dist } from '../src/core/math';

export const tiles: TileSet = JSON.parse(readFileSync('public/assets/tiles.json', 'utf8'));
export const DT = 1 / 60;
export const NO = NO_INPUT;
export const press = (more: Partial<Input>): Input => ({ ...NO_INPUT, ...more });

/** 몬스터가 없는 세계. 필요하면 원하는 자리에 하나 놓는다 */
export function quiet(seed = 1) {
  const w = new World(tiles, seed);
  w.enemies = [];
  w.spawn = () => undefined;
  return w;
}
export function put(w: World, x: number, y: number) { const p = w.player; p.x = p.px = x; p.y = p.py = y; }
export function foe(w: World, kind: string, x: number, y: number, level: number) { const e = new Enemy(w.enemies.length + 1, kind, level, x, y); w.enemies.push(e); return e; }
export const rat = (w: World, x: number, y: number, level = 1) => foe(w, 'sewer_rat', x, y, level);
export function run(w: World, seconds: number, input: Input | ((i: number) => Input) = NO_INPUT) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) w.step(DT, typeof input === 'function' ? input(i) : input);
}

/** 사람처럼 싸우는 봇의 한 걸음. 고른 종류만 쫓는다 */
export function hunter(w: World, kinds: string[]) {
  let wait = 0, i = 0, stuck = 0, lx = 0, ly = 0;
  /** 길이 막혀 못 간 놈은 한동안 거른다 */
  const skip = new Map<number, number>();
  return (): Input => {
    const p = w.player;
    i++; wait--;
    const e = w.enemies.filter((o) => o.alive && o.state !== 'post' && kinds.includes(o.type) && (skip.get(o.id) ?? 0) < i).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
    const danger = w.enemies.find((o) => o.state === 'windup' && o.t > o.act.windup - 0.15 && dist(o.x, o.y, p.x, p.y) < o.act.lunge + o.act.reach + 0.6);
    const shot = w.shots.find((s) => dist(s.x, s.y, p.x, p.y) < 1.1);
    if ((danger || shot) && wait < 0) { const a = (danger ? Math.atan2(p.y - danger.y, p.x - danger.x) : shot!.aim) + 1.4; wait = 20; return press({ x: Math.cos(a), y: Math.sin(a), rollHit: true }); }
    if (!e) return NO_INPUT;
    const d = dist(e.x, e.y, p.x, p.y), near = 0.9 + e.kind.radius;
    stuck = d > near && p.state === 'move' && dist(p.x, p.y, lx, ly) < 0.02 ? stuck + 1 : 0; lx = p.x; ly = p.y;
    if (stuck > 40) { stuck = 0; skip.set(e.id, i + 900); }
    return press({ x: d > near ? (e.x - p.x) / d : 0, y: d > near ? (e.y - p.y) / d : 0, attackHit: d < near + 0.5 && i % 9 === 0 });
  };
}

/** 화면이 하는 일을 흉내 낸다. 규칙이 말을 걸면 끝까지 듣고 고른다 */
export class Seat {
  log: SimEvent[] = []; t = 0; pick: (labels: string[]) => number = () => 0;
  lines: string[] = [];
  constructor(readonly w: World) {}
  hear(s: Speech, done: () => void) {
    for (const l of s.lines) this.lines.push(typeof l === 'string' ? l : l[1]);
    if (s.choices) { const then = s.choices[this.pick(s.choices.map((c) => c.label))].pick(); if (then) { this.hear(then, done); return; } }
    done(); s.end?.();
  }
  talk(id: string) { const n = this.w.npcs.find((o) => o.def.id === id)!; this.hear(this.w.talk(n), () => this.w.endTalk(n)); }
  step(input: Input = NO_INPUT) {
    this.w.step(DT, input); this.t += DT;
    const ev = this.w.events; this.w.events = []; this.log.push(...ev);
    for (const e of ev) if (e.t === 'speech') { if (e.npc) this.talk(e.npc); else if (e.speech) this.hear(e.speech, () => this.w.endTalk()); }
  }
  until(what: string, ok: () => boolean, input: () => Input = () => NO_INPUT, limit = 200) { const from = this.t; while (!ok()) { this.step(input()); if (this.t - from > limit) throw new Error(`${what}에서 멈춤: ${this.w.story.stage} (${this.w.player.x.toFixed(1)}, ${this.w.player.y.toFixed(1)}) ${this.w.player.state}`); } return this.t - from; }
  /** 길을 따라 걷는다 */
  walk(x: number, y: number) {
    const p = this.w.player, trail = this.w.map.path(p.x, p.y, x, y);
    this.until('걷기', () => !trail.length, () => { const [tx, ty] = trail[0], d = dist(p.x, p.y, tx, ty); if (d < 0.2) { trail.shift(); return NO_INPUT; } return press({ x: (tx - p.x) / d, y: (ty - p.y) / d }); }, 60);
  }
}
/** 고를 것 가운데 이 말이 든 것. 없으면 첫 번째 */
export const labels = (...want: string[]) => (have: string[]) => Math.max(0, have.findIndex((l) => want.some((k) => l.includes(k))));
