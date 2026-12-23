import { angleGap, clamp, dirOf, dist, DOWN, type Dir, type Rng } from '../core/math';
import { BOAR, BURST, ELITE, ENEMIES, KING_SLAM, type Act, type EnemyKind } from '../content/enemies';
import type { GameMap } from './map';
import type { SimEvent } from './events';

export type EnemyState = 'idle' | 'wander' | 'chase' | 'windup' | 'strike' | 'rest' | 'flinch' | 'return' | 'dead' | 'hidden' | 'emerge' | 'post' | 'stuck' | 'dig' | 'flee' | 'drink';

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
  /** 지금 쓰는 기술 */
  act: Act;
  /** 멧돼지가 이어서 몇 번째 돌진 중인지 */
  chain = 0;
  /** 맞은 뒤 지난 시간. 하얗게 번쩍이는 데 쓴다 */
  sinceHit = 9;
  walked = 0;
  /** 이번 돌진이 이미 맞았거나 피해졌는지 */
  spent = false;
  /** 쫓는데 가까워지지 못한 시간과, 포기한 뒤 못 본 척하는 시간 */
  blocked = 0; bored = 0;
  /** 포기할 때 주인공이 있던 자리. 거기서 비켜나면 다시 노린다 */
  gx = 0; gy = 0;
  /** 정예면 그 이름. 크고 세고 반드시 무언가 떨어뜨린다 */
  title = '';
  /** 잡으면 전리품이 나오는지. 이야기가 부른 놈에게서는 안 나온다 */
  pays: boolean;
  /** 불이 붙은 동안과 얼어 굼뜬 동안 */
  burn?: { left: number; tick: number; each: number }; chill = 0;
  /** 버티기. 튕겨낼 때마다 하나씩 깎이고 다 깎이면 무릎을 꿇는다. 그동안은 더 아프다 */
  guard: number; broken = false;
  /** 덤빈 횟수. 몇 번째인지에 따라 큰 기술이 나온다 */
  count = 0;
  /** 땅속에 있는지 */
  under = false;
  /** 사는 자리에서 이만큼 멀어지면 돌아간다 */
  leash: number;
  /** 이 놈만의 색 */
  tint?: number;
  /** 결투하는 이방인이 다시 물러날 수 있을 때까지, 이번 빈틈에 맞은 횟수, 남은 포션 */
  hop = 2; taken = 0; potion = 1;

  /** id 는 도는 방향을 정하는 데 쓴다. 같은 씨앗이면 같은 싸움이 되게 세계가 번호를 준다 */
  constructor(readonly id: number, readonly type: string, readonly level: number, public homeX: number, public homeY: number, readonly nest = -1, title = '') {
    this.kind = ENEMIES[type]; this.title = title;
    this.act = this.kind.act;
    this.x = this.px = homeX; this.y = this.py = homeY;
    this.maxHp = this.hp = Math.round(this.kind.hp * (1 + (level - this.kind.level[0]) * 0.12) * (title ? ELITE.hp : 1));
    this.guard = this.fullGuard; this.pays = nest >= 0; this.leash = this.kind.leash; this.tint = this.kind.tint;
    if (this.kind.hides && !title) this.state = 'hidden';
  }
  get damage() { return this.kind.damage * (1 + (this.level - this.kind.level[0]) * 0.12) * (this.title ? ELITE.damage : 1); }
  get elite() { return this.title !== ''; }
  get name() { return this.title || this.kind.name; }
  /** 화면 위에 이름과 HP 를 크게 띄우는지 */
  get crowned() { return this.elite || !!this.kind.boss || !!this.kind.chief; }
  /** 반드시 장비를 떨어뜨리는지 */
  get grand() { return this.elite || !!this.kind.boss || !!this.kind.runs || this.type === 'rat_king'; }
  get kin() { return this.kind.kin; }
  get radius() { return this.kind.radius * (this.elite ? ELITE.radius : 1); }
  get size() { return (this.kind.size ?? 1) * (this.elite ? ELITE.size : 1); }
  get light() { return this.elite ? Math.min(0.15, this.kind.light) : this.kind.light; }
  get fullGuard() { return this.kind.guard ?? (this.elite ? ELITE.guard : 0); }
  get alive() { return this.state !== 'dead'; }
  /** 칼이 닿는지. 땅속에 있거나 아직 허수아비인 동안은 안 닿는다 */
  get solid() { return this.state !== 'dead' && this.state !== 'hidden' && this.state !== 'post' && !this.under; }
  get angry() { return ANGRY.has(this.state); }
  to(state: EnemyState, until = 1) {
    if (this.state === 'stuck' && this.broken) { this.broken = false; this.guard = this.fullGuard; }
    if (state !== 'windup' && state !== 'dig') this.under = false;
    this.state = state; this.t = 0; this.until = until;
  }
}
const ANGRY = new Set<EnemyState>(['chase', 'windup', 'strike', 'rest', 'flinch', 'emerge', 'stuck', 'dig', 'flee', 'drink']);

/** 날아가는 것 */
export interface Shot { x: number; y: number; px: number; py: number; aim: number; speed: number; t: number; life: number; damage: number; level: number; by?: Enemy; /** 튕겨내서 내 것이 됐는지 */ mine?: boolean }
/** 때리는 쪽에 대해 주인공이 알아야 하는 것 */
export interface Blow { damage: number; level: number; aim: number; /** 몸으로 덤빈 놈. 날아온 것이면 없다 */ from?: Enemy; shot?: Shot }

export interface EnemyWorld {
  map: GameMap; rng: Rng; enemies: Enemy[]; shots: Shot[]; events: SimEvent[];
  player: { x: number; y: number; state: string };
  night: boolean;
  /** 결투하는 동안. 몬스터는 끼어들지 않는다 */
  truce: boolean;
  isTilled: (x: number, y: number) => boolean;
  /** 맞았거나 피했으면 true. 그 공격은 거기서 끝난다 */
  strikePlayer: (by: Blow, hits: (x: number, y: number) => boolean) => boolean;
}

/** 한꺼번에 덤비는 수. 군집은 둘까지만 동시에 예고한다 */
const MAX_ATTACKERS = 2;
/** 개울이나 울타리에 막혀 이만큼 못 다가가면 포기한다. 안 그러면 건너편에서 끝없이 쫓아 전투가 안 끝난다 */
const GIVE_UP = 3.2, BORED = 25;
/** 이보다 멀면 멈춰 둔다.  화면에 안 보이는 거리다 */
const ASLEEP = 30;

/** 하나가 알아채면 같은 무리도 알아챈다 */
export function alert(e: Enemy, w: EnemyWorld) {
  if (e.kind.pack) for (const o of w.enemies)
    if (o !== e && o.nest === e.nest && !o.crowned && o.bored <= 0 && (o.state === 'idle' || o.state === 'wander') && dist(o.x, o.y, e.x, e.y) < 9) { o.to('chase'); o.cool = w.rng.range(0.4, 1.2); }
}

export function stepEnemy(e: Enemy, w: EnemyWorld, dt: number) {
  const { kind } = e, p = w.player;
  e.px = e.x; e.py = e.y;
  e.t += dt; e.sinceHit += dt; e.cool = Math.max(0, e.cool - dt); e.bored = Math.max(0, e.bored - dt); e.chill = Math.max(0, e.chill - dt);
  let vx = 0, vy = 0, chasing = false;
  const far = dist(e.x, e.y, p.x, p.y), toP = Math.atan2(p.y - e.y, p.x - e.x), prey = p.state !== 'dead' && p.state !== 'talk' && p.state !== 'down' && !(w.truce && !kind.weapon);
  if (far > ASLEEP && !e.angry && e.state !== 'dead') return;
  const head = (x: number, y: number, speed: number) => {
    const d = dist(e.x, e.y, x, y) || 1;
    vx = ((x - e.x) / d) * speed; vy = ((y - e.y) / d) * speed;
    return d;
  };
  const cry = (id: string, gain = 0.8) => w.events.push({ t: 'sound', id, x: e.x, y: e.y, gain });
  // 결투하는 이방인은 몇 대 맞으면 물러선다. HP 가 얼마 안 남았으면 더 멀리 물러나 포션을 마신다
  if (kind.weapon && (e.hop -= dt) <= 0 && e.taken > 2 && far < 2.6 && (e.state === 'rest' || e.state === 'chase')) {
    const low = !!e.potion && e.hp < e.maxHp * 0.35, push = low ? 40 : 22;
    e.hop = w.rng.range(3, 5); e.taken = 0; e.to('flinch', 0.28); e.cool = 0.25;
    e.kx = -Math.cos(toP) * push; e.ky = -Math.sin(toP) * push;
    w.events.push({ t: 'dust', x: e.x, y: e.y, angle: toP, count: 4 }); cry('roll', 0.7);
  }

  switch (e.state) {
    case 'post':
      if (w.night && e.t > 1 + (e.id % 7) * 2.5) { e.to('idle', 1.2); cry('scarecrow_laugh', 0.7); w.events.push({ t: 'straw', x: e.x, y: e.y, count: 10 }); }
      break;
    case 'hidden':
      if (prey && far < kind.sight) { e.to('emerge'); w.events.push({ t: 'straw', x: e.x, y: e.y, count: 12 }); cry(kind.sound.attack); break; }
      // 가끔 이삭이 흔들려서 눈치챌 수 있다
      if (e.t > e.until) { e.to('hidden', w.rng.range(1.6, 4)); w.events.push({ t: 'straw', x: e.x, y: e.y, count: 3 }); }
      break;
    case 'emerge':
      if (e.t > 0.35) { e.to('chase'); e.cool = w.rng.range(0.1, 0.4); }
      break;
    case 'idle': case 'wander':
      if (prey && far < kind.sight && (e.bored <= 0 || dist(p.x, p.y, e.gx, e.gy) > 2.5)) { e.to(kind.runs ? 'flee' : 'chase'); e.blocked = e.bored = 0; e.cool = w.rng.range(0.1, 0.6); alert(e, w); break; }
      if (e.state === 'wander' && head(e.tx, e.ty, kind.walk) < 0.2) e.t = e.until;
      if (e.t >= e.until) {
        if (e.state === 'wander' || w.rng.next() < 0.3) e.to('idle', w.rng.range(0.8, 2.6));
        else { e.to('wander', 3); e.tx = e.homeX + w.rng.range(-2, 2); e.ty = e.homeY + w.rng.range(-1.6, 1.6); }
      }
      break;
    case 'chase': {
      // 멧돼지는 돌진으로 멀리 가니까 제 몸이 아니라 주인공이 어디 있는지를 본다
      const [sx, sy] = kind.boss ? [p.x, p.y] : [e.x, e.y];
      if (!prey || dist(sx, sy, e.homeX, e.homeY) > e.leash) { e.to('return', kind.boss ? 14 : 6); break; }
      if (e.blocked > GIVE_UP && !kind.boss) { e.blocked = 0; e.bored = BORED; e.gx = p.x; e.gy = p.y; e.to('return', 6); break; }
      if (kind.weapon && e.potion && e.hp < e.maxHp * 0.35 && far > 3) { e.potion--; e.to('drink', 1.5); w.events.push({ t: 'word', x: e.x, y: e.y - 1.9, text: '포션', color: '#ffb0a0' }); break; }
      const busy = w.enemies.filter((o) => o !== e && (o.state === 'windup' || o.state === 'strike')).length;
      if (e.cool <= 0 && (kind.boss || busy < MAX_ATTACKERS)) {
        const act = kind.boss ? pickBoar(e, w, far) : e.crowned ? pickBig(e, far) : far < (kind.act.shape === 'shot' ? kind.act.reach : kind.act.lunge + 0.1) ? kind.act : undefined;
        if (act) {
          // 들개는 가끔 한 박자 늦게 덤빈다. 으르렁거리면 기다린다
          const late = !e.crowned && kind.feint && w.rng.next() < kind.feint;
          e.act = late ? { ...act, windup: act.windup + 0.45 } : act; e.count++; e.chain = e.taken = 0; e.to('windup'); e.aim = toP; e.spent = false;
          cry(act.lunge > 5 ? 'boar_charge' : kind.sound.attack, kind.boss ? 1.1 : 0.8);
          break;
        }
      }
      const s = kind.walk * 1.3;
      if (kind.act.shape === 'shot') {
        // 쏘는 놈은 거리를 벌린다
        if (far < 3.2) head(e.x * 2 - p.x, e.y * 2 - p.y, kind.speed); else if (far > kind.act.reach - 0.6) { head(p.x, p.y, kind.speed); chasing = true; }
        else { const spin = toP + (e.id % 2 ? 1.57 : -1.57); vx = Math.cos(spin) * s * 0.7; vy = Math.sin(spin) * s * 0.7; }
        break;
      }
      // 차례를 기다리는 동안은 적당한 거리에서 옆으로 돈다
      const reach = kind.boss ? 2 : Math.max(e.radius + 0.6, Math.min(kind.act.lunge, 2.4)), keep = e.cool > 0 || busy >= MAX_ATTACKERS ? reach + 0.7 : reach * 0.8;
      if (far > keep + 0.25) { head(p.x, p.y, kind.speed); chasing = true; }
      else {
        const spin = toP + (e.id % 2 ? 1.75 : -1.75);
        vx = Math.cos(spin) * s; vy = Math.sin(spin) * s;
        if (far < keep - 0.4) { vx -= Math.cos(toP) * s; vy -= Math.sin(toP) * s; }
      }
      break;
    }
    case 'windup':
      // 예고 앞부분에만 겨눈다. 그다음에는 방향이 굳어서 옆으로 피할 수 있다
      if (e.t < e.act.windup * (kind.boss ? 0.6 : 0.45)) e.aim = toP;
      if (e.t >= e.act.windup) {
        if (e.under) { e.under = false; w.events.push({ t: 'straw', x: e.x, y: e.y, count: 14 }, { t: 'dig', x: e.x, y: e.y, good: true }); }
        e.to('strike');
        if (e.act.shape === 'shot') { for (const off of e.elite ? [-0.32, 0, 0.32] : [0]) w.shots.push({ x: e.x, y: e.y, px: e.x, py: e.y, aim: e.aim + off, speed: 7, t: 0, life: e.act.reach / 7 + 0.35, damage: e.damage, level: e.level, by: e }); cry('swing_heavy', 0.6); }
        if (kind.weapon) w.events.push({ t: 'sweep', x: e.x, y: e.y, angle: e.aim, round: e.act.shape === 'ring' });
        else if (e.act.shape === 'ring') { const big = e.act.reach > 1.5; w.events.push({ t: 'shake', power: big ? 4 : 1.2 }); if (big) cry('hit_heavy'); for (let i = 0; i < 12; i++) w.events.push({ t: 'dust', x: e.x + Math.cos(i * 0.52) * e.act.reach * 0.6, y: e.y + Math.sin(i * 0.52) * e.act.reach * 0.45, angle: i * 0.52, count: big ? 2 : 1 }); }
      }
      break;
    case 'strike': {
      const s = e.act.lunge / e.act.strike;
      vx = Math.cos(e.aim) * s; vy = Math.sin(e.aim) * s;
      if (!e.spent && e.act.shape !== 'shot') e.spent = w.strikePlayer({ damage: e.damage * e.act.mult, level: e.level, aim: e.act.shape === 'ring' ? toP : e.aim, from: e }, (x, y) => bites(e, x, y));
      if (e.act.lunge > 5 && Math.floor(e.t * 20) !== Math.floor((e.t - dt) * 20)) w.events.push({ t: 'dust', x: e.x, y: e.y, angle: e.aim + Math.PI, count: 2 });
      if (e.t >= e.act.strike) endStrike(e, w, toP);
      break;
    }
    case 'stuck':
      if (e.t >= e.until) { e.to('rest', 0.5); e.cool = w.rng.range(...kind.rest); }
      break;
    case 'rest': case 'flinch':
      if (e.t < e.until) break;
      if (e.state === 'rest' && kind.burrow && !e.elite && far < 6 && w.rng.next() < kind.burrow) { e.to('dig', w.rng.range(0.8, 1.2)); e.under = true; w.events.push({ t: 'dig', x: e.x, y: e.y, good: true }); cry('hoe', 0.35); break; }
      e.to(kind.runs ? 'flee' : 'chase');
      break;
    case 'drink':
      if (e.t >= e.until) { const heal = Math.round(e.maxHp * 0.22); e.hp = Math.min(e.maxHp, e.hp + heal); w.events.push({ t: 'number', x: e.x, y: e.y, value: heal, kind: 'heal' }); e.to('chase'); e.cool = 0.4; }
      break;
    case 'dig': {
      // 땅속으로 다가와 발밑에서 솟는다. 흙이 들썩이는 자리로 어디쯤 오는지 보인다
      if (far > 0.3) head(p.x, p.y, 4.4);
      if (Math.floor(e.t * 14) !== Math.floor((e.t - dt) * 14)) w.events.push({ t: 'dust', x: e.x, y: e.y, angle: -1.57, count: 2 });
      if (e.t >= e.until || far < 0.35) { e.act = BURST; e.to('windup'); e.under = true; e.aim = toP; e.spent = false; }
      break;
    }
    case 'flee': {
      // 달아나다가 가끔 멈춰 돌아본다. 벽을 만나면 옆으로 꺾는다
      if (far > 13) { e.to('idle', 1); break; }
      if (e.t > e.until) { if (e.until > 1) e.to('flee', w.rng.range(0.45, 0.8)); else { e.to('flee', w.rng.range(2.2, 3.6)); e.aim = toP + Math.PI + w.rng.range(-0.9, 0.9); } }
      if (e.until <= 1 && far > 3) { e.face = dirOf(Math.cos(toP), Math.sin(toP), e.face); break; }
      if (angleGap(e.aim, toP) < 1.2) e.aim = toP + Math.PI + w.rng.range(-0.6, 0.6);
      for (let i = 0; i < 6 && w.map.blocked(e.x + Math.cos(e.aim) * 1.1, e.y + Math.sin(e.aim) * 1.1, 0.4); i++) e.aim += e.id % 2 ? 0.6 : -0.6;
      vx = Math.cos(e.aim) * kind.speed; vy = Math.sin(e.aim) * kind.speed;
      if (Math.floor(e.t * 8) !== Math.floor((e.t - dt) * 8)) w.events.push({ t: 'dust', x: e.x, y: e.y, angle: e.aim + Math.PI, count: 1 });
      break;
    }
    case 'return':
      if (head(e.homeX, e.homeY, kind.speed) < 0.4 || e.t > e.until) { e.to(kind.hides && e.nest >= 0 ? 'hidden' : 'idle'); e.hp = e.maxHp; if (kind.boss) { e.x = e.homeX; e.y = e.homeY; } }
      break;
    case 'dead': break;
  }

  if (chasing && e.blocked > 0.35) {
    // 막혔으면 한쪽으로 돌아 보고, 안 되면 반대쪽으로 돌아 본다
    const turn = toP + ((Math.floor(e.blocked / 1.4) + e.id) % 2 ? 1.25 : -1.25);
    vx = Math.cos(turn) * kind.speed; vy = Math.sin(turn) * kind.speed;
  }
  // 서로 겹치지 않게 밀어낸다
  if (e.solid) for (const o of w.enemies) {
    if (o === e || !o.solid) continue;
    const d = dist(e.x, e.y, o.x, o.y), gap = e.radius + o.radius;
    if (d < gap && d > 1e-4) { vx += ((e.x - o.x) / d) * (gap - d) * 8; vy += ((e.y - o.y) / d) * (gap - d) * 8; }
  }
  const drag = Math.exp(-dt * 11);
  const mx = (vx + e.kx) * dt, my = (vy + e.ky) * dt;
  e.kx *= drag; e.ky *= drag;
  if (mx || my) {
    const ox = e.x, oy = e.y;
    [e.x, e.y] = w.map.push(e.x + mx, e.y + my, e.radius * 0.8);
    if (chasing) {
      const closer = (e.x - ox) * Math.cos(toP) + (e.y - oy) * Math.sin(toP);
      e.blocked = closer < kind.speed * dt * 0.45 ? e.blocked + dt : Math.max(0, e.blocked - dt * 1.5);
    }
    // 돌진하다 나무나 울타리를 들이받으면 거기서 멈춘다
    if (e.state === 'strike' && e.act.lunge > 5 && dist(ox, oy, e.x, e.y) < Math.hypot(mx, my) * 0.35) { w.events.push({ t: 'shake', power: 4 }); cry('hit_heavy'); endStrike(e, w, toP); }
  }
  if (e.state === 'windup' || e.state === 'strike') e.face = dirOf(Math.cos(e.aim), Math.sin(e.aim), e.face);
  else if (e.state === 'chase' || e.state === 'emerge') e.face = dirOf(Math.cos(toP), Math.sin(toP), e.face);
  else if (vx || vy) e.face = dirOf(vx, vy, e.face);
  e.walked += clamp(Math.hypot(vx, vy), 0, kind.speed) * dt;
}

function endStrike(e: Enemy, w: EnemyWorld, toP: number) {
  if (e.kind.boss && e.act.lunge > 5) {
    if (++e.chain < BOAR.charge.length) { e.act = BOAR.charge[e.chain]; e.to('windup'); e.aim = toP; e.spent = false; w.events.push({ t: 'sound', id: 'boar_grunt', x: e.x, y: e.y }); return; }
    const soil = w.isTilled(e.x, e.y);
    e.to('stuck', soil ? BOAR.stuckInSoil : BOAR.stuck);
    w.events.push({ t: 'shake', power: 3 }, { t: 'sound', id: 'hoe', x: e.x, y: e.y, gain: 1.4 }, { t: 'dust', x: e.x + Math.cos(e.aim), y: e.y + Math.sin(e.aim), angle: e.aim, count: 10 });
    return;
  }
  const { hops } = e.kind;
  // 뿔토끼는 내려앉은 자리에서 한 번 더 뛰고, 정예는 이어서 문다
  if (e.act.shape === 'lane' && ((e.crowned && e.chain < ELITE.again.length && e.count % 3 === 1) || (!e.crowned && hops && !e.chain && w.rng.next() < hops))) {
    const windup = e.crowned ? ELITE.again[e.chain] : 0.36;
    e.chain++; e.act = { ...e.kind.act, windup }; e.to('windup'); e.aim = toP; e.spent = false;
    w.events.push({ t: 'sound', id: e.kind.sound.attack, x: e.x, y: e.y, gain: 0.6 });
    return;
  }
  e.to('rest', e.crowned && !e.kind.weapon ? 0.6 : 0.45); e.cool = w.rng.range(...e.kind.rest);
}

/** 정예와 쥐왕의 다음 기술. 세 번에 한 번은 땅을 구른다 */
function pickBig(e: Enemy, far: number): Act | undefined {
  const { act, big, dash } = e.kind, slam = big ?? (e.type === 'rat_king' ? KING_SLAM : ELITE.slam);
  if (dash && e.count % 2 === 0 && far > 3 && far < dash.lunge + dash.reach) return dash;
  if (e.count % 3 === 2 && far < slam.reach + 0.6) return slam;
  return far < (act.shape === 'shot' ? act.reach : act.lunge + 0.5) ? act : undefined;
}

/** 멧돼지가 다음에 쓸 기술. 가까우면 엄니, 멀면 돌진, 절반 아래로 깎이면 발 구르기가 섞인다 */
function pickBoar(e: Enemy, w: EnemyWorld, far: number): Act | undefined {
  const roll = w.rng.next();
  if (e.hp < e.maxHp / 2 && far < 3 && roll < 0.4) return BOAR.stomp;
  if (far < 2.4 && roll < 0.65) return e.kind.act;
  if (far < 9.5) { e.chain = 0; return BOAR.charge[0]; }
  return undefined;
}

/** 적의 공격이 (x,y) 에 닿는지 */
export const bites = (e: Enemy, x: number, y: number) => {
  const d = dist(e.x, e.y, x, y), { shape, reach } = e.act;
  if (shape === 'ring') return d < reach + 0.2;
  const gap = angleGap(Math.atan2(y - e.y, x - e.x), e.aim);
  if (shape === 'fan') return d < reach + 0.2 && (d < 0.8 || gap < 1);
  return d < reach + 0.28 && (d < 0.45 || gap < 1.2);
};
