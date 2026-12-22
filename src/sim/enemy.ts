import { angleGap, clamp, dirOf, dist, DOWN, type Dir, type Rng } from '../core/math';
import { ENEMIES, type EnemyKind } from '../content/enemies';
import type { GameMap } from './map';
import type { SimEvent } from './events';

export type EnemyState = 'idle' | 'wander' | 'chase' | 'windup' | 'strike' | 'rest' | 'flinch' | 'return' | 'dead';

export class Enemy {
  readonly kind: EnemyKind;
  x: number; y: number; px: number; py: number;
  hp: number; maxHp: number;
  state: EnemyState = 'idle';
  t = 0; until = 1;
  face: Dir = DOWN;
  aim = 0;
  tx = 0; ty = 0;
  kx = 0; ky = 0;
  cool = 0;
  /** 맞은 뒤 지난 시간. 하얗게 번쩍이는 데 쓴다 */
  sinceHit = 9;
  walked = 0;
  /** 이번 돌진이 이미 맞았거나 피해졌는지 */
  spent = false;

  /** id 는 도는 방향을 정하는 데 쓴다. 같은 씨앗이면 같은 싸움이 되게 세계가 번호를 준다 */
  constructor(readonly id: number, readonly type: string, readonly level: number, readonly homeX: number, readonly homeY: number) {
    this.kind = ENEMIES[type];
    this.x = this.px = homeX; this.y = this.py = homeY;
    this.maxHp = this.hp = Math.round(this.kind.hp * (1 + (level - this.kind.level[0]) * 0.12));
  }
  get damage() { return this.kind.damage * (1 + (this.level - this.kind.level[0]) * 0.12); }
  get alive() { return this.state !== 'dead'; }
  get angry() { return this.state === 'chase' || this.state === 'windup' || this.state === 'strike' || this.state === 'rest' || this.state === 'flinch'; }
  to(state: EnemyState, until = 1) { this.state = state; this.t = 0; this.until = until; }
}

export interface EnemyWorld {
  map: GameMap; rng: Rng; enemies: Enemy[]; events: SimEvent[];
  player: { x: number; y: number; state: string };
  strikePlayer: (e: Enemy) => void;
}

/** 한꺼번에 덤비는 수. 군집은 둘까지만 동시에 예고한다 */
const MAX_ATTACKERS = 2;

export function stepEnemy(e: Enemy, w: EnemyWorld, dt: number) {
  const { kind } = e, p = w.player;
  e.px = e.x; e.py = e.y;
  e.t += dt; e.sinceHit += dt; e.cool = Math.max(0, e.cool - dt);
  let vx = 0, vy = 0;
  const far = dist(e.x, e.y, p.x, p.y), toP = Math.atan2(p.y - e.y, p.x - e.x), prey = p.state !== 'dead' && p.state !== 'talk';
  const head = (x: number, y: number, speed: number) => {
    const d = dist(e.x, e.y, x, y) || 1;
    vx = ((x - e.x) / d) * speed; vy = ((y - e.y) / d) * speed;
    return d;
  };

  switch (e.state) {
    case 'idle': case 'wander':
      if (prey && far < kind.sight) { e.to('chase'); e.cool = w.rng.range(0.1, 0.6); break; }
      if (e.state === 'wander' && head(e.tx, e.ty, kind.walk) < 0.2) e.t = e.until;
      if (e.t >= e.until) {
        if (e.state === 'wander' || w.rng.next() < 0.3) e.to('idle', w.rng.range(0.8, 2.6));
        else { e.to('wander', 3); e.tx = e.homeX + w.rng.range(-2, 2); e.ty = e.homeY + w.rng.range(-1.6, 1.6); }
      }
      break;
    case 'chase': {
      if (!prey || dist(e.x, e.y, e.homeX, e.homeY) > kind.leash) { e.to('return', 6); break; }
      const busy = w.enemies.filter((o) => o !== e && (o.state === 'windup' || o.state === 'strike')).length;
      const range = kind.lunge + 0.1;
      if (far < range && e.cool <= 0 && busy < MAX_ATTACKERS) {
        e.to('windup'); e.aim = toP; e.spent = false;
        w.events.push({ t: 'sound', id: kind.sound.attack, x: e.x, y: e.y, gain: 0.8 });
        break;
      }
      // 차례를 기다리는 동안은 적당한 거리에서 옆으로 돈다
      const keep = e.cool > 0 || busy >= MAX_ATTACKERS ? kind.lunge + 0.7 : kind.lunge * 0.8;
      if (far > keep + 0.25) head(p.x, p.y, kind.speed);
      else {
        const spin = toP + (e.id % 2 ? 1.75 : -1.75), s = kind.walk * 1.3;
        vx = Math.cos(spin) * s; vy = Math.sin(spin) * s;
        if (far < keep - 0.4) { vx -= Math.cos(toP) * s; vy -= Math.sin(toP) * s; }
      }
      break;
    }
    case 'windup':
      // 예고 앞부분에만 겨눈다. 그다음에는 방향이 굳어서 옆으로 피할 수 있다
      if (e.t < kind.windup * 0.45) e.aim = toP;
      if (e.t >= kind.windup) e.to('strike');
      break;
    case 'strike': {
      const s = kind.lunge / kind.strike;
      vx = Math.cos(e.aim) * s; vy = Math.sin(e.aim) * s;
      if (!e.spent) w.strikePlayer(e);
      if (e.t >= kind.strike) { e.to('rest', 0.45); e.cool = w.rng.range(...kind.rest); }
      break;
    }
    case 'rest': case 'flinch':
      if (e.t >= e.until) e.to('chase');
      break;
    case 'return':
      if (head(e.homeX, e.homeY, kind.speed) < 0.4 || e.t > e.until) { e.to('idle'); e.hp = e.maxHp; }
      break;
    case 'dead': break;
  }

  // 서로 겹치지 않게 밀어낸다
  if (e.alive) for (const o of w.enemies) {
    if (o === e || !o.alive) continue;
    const d = dist(e.x, e.y, o.x, o.y), gap = kind.radius + o.kind.radius;
    if (d < gap && d > 1e-4) { vx += ((e.x - o.x) / d) * (gap - d) * 8; vy += ((e.y - o.y) / d) * (gap - d) * 8; }
  }
  const drag = Math.exp(-dt * 11);
  const mx = (vx + e.kx) * dt, my = (vy + e.ky) * dt;
  e.kx *= drag; e.ky *= drag;
  [e.x, e.y] = w.map.push(e.x + mx, e.y + my, kind.radius * 0.8);
  if (e.state === 'windup' || e.state === 'strike') e.face = dirOf(Math.cos(e.aim), Math.sin(e.aim), e.face);
  else if (e.state === 'chase') e.face = dirOf(Math.cos(toP), Math.sin(toP), e.face);
  else if (vx || vy) e.face = dirOf(vx, vy, e.face);
  e.walked += clamp(Math.hypot(vx, vy), 0, kind.speed) * dt;
}

/** 돌진하는 적의 이빨이 (x,y) 에 닿는지 */
export const bites = (e: Enemy, x: number, y: number) => {
  const d = dist(e.x, e.y, x, y);
  return d < e.kind.reach + 0.28 && (d < 0.45 || angleGap(Math.atan2(y - e.y, x - e.x), e.aim) < 1.2);
};
