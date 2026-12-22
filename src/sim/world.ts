import { angleGap, clamp, dirOf, dist, DIR_X, DIR_Y, Rng } from '../core/math';
import { DUMMIES, LINDE_START, RAT_NEST, linde } from '../content/linde';
import { ENEMIES } from '../content/enemies';
import { NPCS } from '../content/npcs';
import { Clock } from './clock';
import { Enemy, bites, stepEnemy } from './enemy';
import type { SimEvent } from './events';
import { GameMap, type TileSet } from './map';
import { Npc } from './npc';
import {
  BUFFER, CHAIN_FROM, CHARGED, CHARGE_TIME, COMBO, COMBO_KEEP, HURT_SAFE, PLAYER_R, Player, ROLL, type Swing,
} from './player';
import {
  JOBLESS_CAP, attackPower, attackSpeed, critRate, defense, levelGap, maxHp, maxMp, moveSpeed, needExp, rollCooldown, taken, type Stat,
} from './stats';

/** 스틱은 -1~1, attack 은 누르고 있는지, 나머지는 이번에 새로 눌렀는지 */
export interface Input { x: number; y: number; attack: boolean; attackHit: boolean; rollHit: boolean }
export const NO_INPUT: Input = { x: 0, y: 0, attack: false, attackHit: false, rollHit: false };

export interface Dummy { x: number; y: number; sinceHit: number; angle: number }
interface Target { x: number; y: number; r: number; enemy?: Enemy; dummy?: Dummy }

const RAT_COUNT = 4, RAT_BACK = 18;
export const TITLE_DUMMY = '허수아비의 단짝';

export class World {
  readonly map: GameMap;
  readonly player = new Player();
  readonly npcs = NPCS.map((d) => new Npc(d));
  readonly dummies: Dummy[] = DUMMIES.map(([x, y]) => ({ x, y, sinceHit: 9, angle: 0 }));
  readonly clock = new Clock();
  readonly rng: Rng;
  enemies: Enemy[] = [];
  events: SimEvent[] = [];
  /** 히트스톱으로 멈춘 시간 */
  freeze = 0;
  /** 저스트 회피 슬로모션이 남은 시간 */
  slow = 0;
  /** 상태창을 열었는지. 전투 중이면 0.2배속이 된다 */
  menu = false;
  sinceHurt = 99;
  private respawns: number[] = [];
  private nextId = 1;

  constructor(tiles: TileSet, seed = 1) {
    this.rng = new Rng(seed);
    this.map = new GameMap(linde, tiles);
    const p = this.player;
    [p.x, p.y] = LINDE_START; p.px = p.x; p.py = p.y;
    this.heal();
    for (let i = 0; i < RAT_COUNT; i++) this.spawnRat();
  }

  get maxHp() { return maxHp(this.player.stats, this.player.level); }
  get maxMp() { return maxMp(this.player.stats, this.player.level); }
  get inCombat() { return this.enemies.some((e) => e.angry); }
  heal() { this.player.hp = this.maxHp; this.player.mp = this.maxMp; }
  private emit(e: SimEvent) { this.events.push(e); }
  private sound(id: string, x: number, y: number, gain?: number) { this.emit({ t: 'sound', id, x, y, gain }); }
  private message(text: string, kind: 'normal' | 'gain' | 'warn' = 'normal') { this.emit({ t: 'message', text, kind }); }

  /** 죽은 쥐의 빈자리는 하수도 입구에서 기어 나온 쥐가 채운다 */
  spawnRat(crawl = false) {
    const [lo, hi] = ENEMIES.sewer_rat.level;
    for (let i = 0; i < 20; i++) {
      const x = RAT_NEST.x + this.rng.range(-1, 1) * RAT_NEST.spread, y = RAT_NEST.y + this.rng.range(-0.6, 0.6) * RAT_NEST.spread;
      if (this.map.blocked(x, y, 0.5)) continue;
      const e = new Enemy(this.nextId++, 'sewer_rat', lo + Math.floor(this.rng.next() * (hi - lo + 1)), x, y);
      if (crawl) { [e.x, e.y] = RAT_NEST.mouth; e.to('return', 6); }
      this.enemies.push(e);
      return;
    }
  }

  step(dtReal: number, input: Input) {
    const p = this.player;
    if (input.attackHit) p.wantAttack = BUFFER;
    if (input.rollHit) p.wantRoll = BUFFER;
    if (this.freeze > 0 && (this.freeze -= dtReal) > 0) return;
    if (this.slow > 0) this.slow -= dtReal;
    const menu = this.menu && this.inCombat ? 0.2 : 1;
    const dt = dtReal * menu, mine = dt * (this.slow > 0 ? 0.85 : 1), theirs = dt * (this.slow > 0 ? 0.25 : 1);

    this.clock.step(dt);
    this.stepPlayer(mine, this.menu ? NO_INPUT : input);
    for (const e of this.enemies) stepEnemy(e, this, theirs);
    this.enemies = this.enemies.filter((e) => e.alive || e.t < 1.6);
    for (let i = this.respawns.length - 1; i >= 0; i--)
      if ((this.respawns[i] -= dt) <= 0) { this.respawns.splice(i, 1); this.spawnRat(true); }
    for (const d of this.dummies) d.sinceHit += dt;
    for (const n of this.npcs)
      if (n.update(dt, p)) {
        const d = this.dummies.reduce((a, b) => (dist(a.x, a.y, n.x, n.y) < dist(b.x, b.y, n.x, n.y) ? a : b));
        d.sinceHit = 0; d.angle = Math.atan2(d.y - n.y, d.x - n.x);
        this.sound('hit_dummy', d.x, d.y, 0.7);
      }
    this.sinceHurt += dt;
    // 싸움이 끝나고 5초가 지나면 천천히 숨을 고른다
    if (this.sinceHurt > 5 && !this.inCombat && p.state !== 'dead' && p.hp < this.maxHp) p.hp = Math.min(this.maxHp, p.hp + this.maxHp * 0.03 * dt);
  }

  // ---- 주인공 ----

  private stepPlayer(dt: number, input: Input) {
    const p = this.player;
    p.px = p.x; p.py = p.y;
    p.t += dt; p.sinceSwing += dt; p.calm += dt;
    p.rollCd = Math.max(0, p.rollCd - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.flinch = Math.max(0, p.flinch - dt);
    let vx = p.kx, vy = p.ky;
    const drag = Math.exp(-dt * 12);
    p.kx *= drag; p.ky *= drag;

    const power = Math.min(1, Math.hypot(input.x, input.y)), steer = power > 0.2;
    const free = p.state !== 'dead' && p.state !== 'talk' && p.state !== 'roll';

    if (free && p.wantRoll > 0 && p.rollCd <= 0) this.startRoll(input, steer);
    else if (p.state === 'move' && p.wantAttack > 0 && p.flinch <= 0) this.startSwing(input, steer);

    switch (p.state) {
      case 'move': {
        const s = p.flinch > 0 ? 0 : moveSpeed(p.stats) * (steer ? Math.max(0.35, power) : 0);
        if (steer) {
          vx += (input.x / Math.hypot(input.x, input.y)) * s; vy += (input.y / Math.hypot(input.x, input.y)) * s;
          p.face = dirOf(input.x, input.y, p.face);
        }
        break;
      }
      case 'attack': case 'release': {
        const s = p.state === 'release' ? CHARGED : COMBO[p.combo], k = p.t * attackSpeed(p.stats), rate = attackSpeed(p.stats);
        // 이미 코앞이면 더 파고들지 않는다. 칼이 상대에게 가려진다
        const close = this.targets().some((t) => dist(p.x, p.y, t.x, t.y) < t.r + 0.62 && angleGap(Math.atan2(t.y - p.y, t.x - p.x), p.aim) < 1);
        if (k < s.hitAt * 1.4 && !close) { const v = (s.push / (s.hitAt * 1.4)) * rate; vx += Math.cos(p.aim) * v; vy += Math.sin(p.aim) * v; }
        if (!p.struck && k >= s.hitAt) { p.struck = true; this.swingHits(s, p.state === 'release'); }
        if (k >= s.time) this.endSwing(input, steer, (k - s.time) / rate);
        break;
      }
      case 'charge':
        if (steer) { p.face = dirOf(input.x, input.y, p.face); p.aim = Math.atan2(input.y, input.x); }
        p.calm = 0;
        if (p.t >= CHARGE_TIME && p.t - dt < CHARGE_TIME) { this.emit({ t: 'charged', x: p.x, y: p.y }); this.sound('draw', p.x, p.y); }
        if (!input.attack) {
          if (p.t >= CHARGE_TIME) { this.aimAssist(input, steer); this.enter('release'); p.struck = false; this.sound('swing_heavy', p.x, p.y); }
          else this.enter('move');
        }
        break;
      case 'roll': {
        // 처음이 빠르고 끝이 느리다. 다 더하면 3타일
        const q = clamp(p.t / ROLL.time, 0, 1), v = (ROLL.distance / ROLL.time) * (1.45 - 0.9 * q);
        vx = Math.cos(p.aim) * v; vy = Math.sin(p.aim) * v;
        if (p.t >= ROLL.time) { this.enter('move'); p.rollCd = Math.max(0, rollCooldown(p.stats) - ROLL.time); }
        break;
      }
      case 'dead':
        vx = vy = 0;
        if (p.t > 3.2) this.respawn();
        break;
      case 'talk': vx = vy = 0; break;
    }
    if (p.wantAttack > 0 && p.state !== 'attack') p.wantAttack -= dt;
    else if (p.state === 'attack') {
      // 이른 입력은 0.15초만 기억하고, 받아 주는 구간에 들어오면 끝날 때까지 들고 있는다
      const k = (p.t * attackSpeed(p.stats)) / COMBO[p.combo].time;
      if (k < CHAIN_FROM) p.wantAttack -= dt;
    }
    p.wantRoll -= dt;

    const ox = p.x, oy = p.y;
    let [nx, ny] = this.map.push(p.x + vx * dt, p.y + vy * dt, PLAYER_R);
    if (p.state !== 'roll') [nx, ny] = this.pushBodies(nx, ny);
    [p.x, p.y] = this.map.push(nx, ny, PLAYER_R);
    const went = dist(p.x, p.y, ox, oy);
    p.speed = dt > 0 ? went / dt : 0;
    if (p.state === 'move' && steer) {
      const before = Math.floor(p.gait * 2 + 0.5);
      p.gait += went / (1.7 + Math.min(1, p.speed / 4.5) * 1.2);
      if (Math.floor(p.gait * 2 + 0.5) !== before) {
        const stone = this.map.isStone(p.x, p.y);
        this.sound(stone ? 'step_stone' : 'step_grass', p.x, p.y, 0.5 + power * 0.25);
        if (!stone) this.emit({ t: 'dust', x: p.x, y: p.y, angle: Math.atan2(-vy, -vx), count: 1 });
      }
    }
  }

  private enter(state: Player['state']) { this.player.state = state; this.player.t = 0; }

  /** 사람과 허수아비, 적은 통과하지 못하고 비켜난다 */
  private pushBodies(x: number, y: number): [number, number] {
    const away = (ox: number, oy: number, r: number) => {
      const d = dist(x, y, ox, oy);
      if (d < r && d > 1e-4) { x = ox + ((x - ox) / d) * r; y = oy + ((y - oy) / d) * r; }
    };
    for (const n of this.npcs) away(n.x, n.y, 0.55);
    for (const d of this.dummies) away(d.x, d.y - 0.1, 0.8);
    for (const e of this.enemies) if (e.alive && e.state !== 'strike') away(e.x, e.y, PLAYER_R + e.kind.radius * 0.8);
    return [x, y];
  }

  private targets(): Target[] {
    return [
      ...this.enemies.filter((e) => e.alive).map((enemy) => ({ x: enemy.x, y: enemy.y, r: enemy.kind.radius, enemy })),
      ...this.dummies.map((dummy) => ({ x: dummy.x, y: dummy.y - 0.1, r: 0.3, dummy })),
    ];
  }

  /** 스틱 방향을 먼저 따르되 그 근처에 적이 있으면 그쪽으로 칼끝을 돌린다 */
  private aimAssist(input: Input, steer: boolean) {
    const p = this.player;
    let aim = steer ? Math.atan2(input.y, input.x) : Math.atan2(DIR_Y[p.face], DIR_X[p.face]);
    let best: Target | undefined, score = Infinity;
    for (const t of this.targets()) {
      const d = dist(p.x, p.y, t.x, t.y) - t.r, gap = angleGap(Math.atan2(t.y - p.y, t.x - p.x), aim);
      if (d > 2.3 || gap > (steer ? 1.1 : d < 1.3 ? Math.PI : 1.2)) continue;
      const s = d + gap * 0.9 + (t.dummy ? 0.5 : 0);
      if (s < score) { score = s; best = t; }
    }
    if (best) aim = Math.atan2(best.y - p.y, best.x - p.x);
    p.aim = aim;
    p.face = dirOf(Math.cos(aim), Math.sin(aim), p.face);
    return best;
  }

  private startSwing(input: Input, steer: boolean) {
    const p = this.player;
    p.combo = p.sinceSwing < COMBO_KEEP && p.combo < 2 ? p.combo + 1 : 0;
    if (!p.armed) this.sound('draw', p.x, p.y, 0.6);
    this.aimAssist(input, steer);
    this.enter('attack');
    p.wantAttack = 0; p.struck = false; p.calm = 0;
    this.sound(p.combo === 2 ? 'swing_heavy' : 'swing', p.x, p.y);
  }

  /** over 는 끝난 뒤 이미 흐른 시간. 이어지는 타가 그만큼 먼저 시작한 셈으로 쳐서 박자가 안 밀린다 */
  private endSwing(input: Input, steer: boolean, over: number) {
    const p = this.player, was = p.state;
    p.sinceSwing = 0;
    this.enter('move');
    if (was === 'release') { p.combo = 2; return; }
    if (p.wantAttack > 0) { p.auto = false; this.startSwing(input, steer); p.t = over; }
    else if (input.attack && p.onDummy) { p.auto = true; this.startSwing(input, steer); p.t = over; }
    else if (input.attack) this.enter('charge');
  }

  private swingHits(s: Swing, charged: boolean) {
    const p = this.player;
    let hit = false, dummy = false, crit = false;
    const boost = p.boost ? 2 : 1;
    for (const t of this.targets()) {
      const d = dist(p.x, p.y, t.x, t.y), a = Math.atan2(t.y - p.y, t.x - p.x);
      if (d > s.reach + t.r || (d > 0.5 && angleGap(a, p.aim) > s.arc / 2)) continue;
      hit = true;
      const heavy = charged || p.combo === 2;
      if (t.dummy) {
        dummy = true;
        t.dummy.sinceHit = 0; t.dummy.angle = p.aim;
        this.emit({ t: 'hit', x: t.x, y: t.y, angle: p.aim, heavy, what: 'straw' });
        this.sound('hit_dummy', t.x, t.y, heavy ? 1.2 : 1);
        this.countDummy(charged);
      } else if (t.enemy) crit = this.damageEnemy(t.enemy, s, a, heavy, boost) || crit;
    }
    p.onDummy = dummy;
    if (!hit) return;
    if (boost > 1 && !dummy) p.boost = false;
    // 길게 눌러 되풀이할 때는 멈춤을 줄여 만 번을 버틸 만하게 한다
    this.freeze = dummy && p.auto ? 0.02 : s.stop + (crit ? 0.03 : 0);
    this.emit({ t: 'shake', power: dummy && p.auto ? s.shake * 0.35 : s.shake });
  }

  private damageEnemy(e: Enemy, s: Swing, angle: number, heavy: boolean, boost: number) {
    const p = this.player, crit = this.rng.next() < critRate(p.stats);
    const [give] = levelGap(p.level, e.level);
    const raw = attackPower(p.stats, p.weapon.power) * s.mult * boost * give * (crit ? 1.5 : 1) * this.rng.range(0.94, 1.06);
    const dmg = Math.max(1, Math.round(raw * (p.titles.includes(TITLE_DUMMY) ? 1.03 : 1)));
    e.hp -= dmg; e.sinceHit = 0;
    const push = s.knock * e.kind.light * 11;
    e.kx = Math.cos(angle) * push; e.ky = Math.sin(angle) * push;
    this.emit({ t: 'hit', x: e.x, y: e.y, angle, heavy: heavy || crit, what: 'flesh' });
    this.emit({ t: 'number', x: e.x, y: e.y, value: dmg, kind: crit ? 'crit' : 'deal' });
    this.sound(heavy || crit ? 'hit_heavy' : 'hit', e.x, e.y);
    if (e.hp <= 0) {
      e.hp = 0; e.to('dead');
      this.sound(e.kind.sound.die, e.x, e.y);
      this.respawns.push(RAT_BACK);
      p.kills++;
      this.gainExp(e.kind.exp * e.level);
    } else {
      this.sound(e.kind.sound.hurt, e.x, e.y, 0.7);
      if (e.kind.light > 0.5 && e.state !== 'strike') e.to('flinch', heavy ? 0.42 : 0.28);
    }
    return crit;
  }

  private countDummy(charged: boolean) {
    const p = this.player, bram = this.npcs.find((n) => n.def.id === 'bram')!;
    if (charged) return; // 기본 공격만 센다 (8-1)
    const n = ++p.dummyHits;
    if (n === 1000) this.gainTitle(TITLE_DUMMY);
    if (n === 3000) {
      bram.face = dirOf(p.x - bram.x, p.y - bram.y, bram.face);
      this.emit({ t: 'bark', npc: 'bram', text: '…손목을 덜 꺾어.' });
      bram.tags.add('지켜봄');
    }
  }
  /** 6천 번부터는 브람이 가져다 둔 새 허수아비다 */
  get newDummy() { return this.player.dummyHits >= 6000; }

  gainTitle(title: string) {
    const p = this.player;
    if (p.titles.includes(title)) return;
    p.titles.push(title);
    if (!p.shownTitle) p.shownTitle = title;
    this.message(`[칭호 「${title}」을 획득했습니다.]`, 'gain');
  }

  gainExp(n: number) {
    const p = this.player;
    if (p.level >= JOBLESS_CAP) return;
    p.exp += n;
    while (p.exp >= needExp(p.level) && p.level < JOBLESS_CAP) {
      p.exp -= needExp(p.level);
      p.level++; p.points += 5;
      this.heal();
      this.emit({ t: 'levelUp', x: p.x, y: p.y });
      this.sound('level_up', p.x, p.y);
      this.message('[레벨이 올랐습니다.]');
    }
    if (p.level >= JOBLESS_CAP) p.exp = 0;
  }

  spend(stat: Stat) {
    const p = this.player;
    if (p.points <= 0) return;
    const hp = p.hp / this.maxHp, mp = p.mp / this.maxMp;
    p.points--; p.stats[stat]++;
    p.hp = hp * this.maxHp; p.mp = mp * this.maxMp;
  }

  /** SPEC 5-3 의 행동 성장. 하루에 스탯마다 하나까지 */
  private grow(stat: Stat) {
    const p = this.player;
    if (p.grown[stat] === this.clock.day) return;
    p.grown[stat] = this.clock.day;
    p.stats[stat]++;
    this.message(`[${stat}이 1 올랐습니다.]`);
  }

  // ---- 피하기와 맞기 ----

  private startRoll(input: Input, steer: boolean) {
    const p = this.player;
    p.aim = steer ? Math.atan2(input.y, input.x) : Math.atan2(DIR_Y[p.face], DIR_X[p.face]);
    p.face = dirOf(Math.cos(p.aim), Math.sin(p.aim), p.face);
    this.enter('roll');
    p.wantRoll = 0; p.wantAttack = 0; p.kx = p.ky = 0; p.flinch = 0;
    p.rollFrom = [p.x, p.y];
    p.rollCd = rollCooldown(p.stats);
    this.sound('roll', p.x, p.y);
    this.emit({ t: 'dust', x: p.x, y: p.y, angle: p.aim + Math.PI, count: 5 });
  }

  /** 적의 돌진이 닿는지 보고 맞거나 피한 것을 처리한다 */
  strikePlayer(e: Enemy) {
    const p = this.player;
    if (p.state === 'dead' || p.state === 'talk') return;
    if (p.state === 'roll') {
      // 굴러서 이미 빠져나갔어도 원래 서 있던 자리가 물렸다면 피한 것으로 친다
      if (!bites(e, p.x, p.y) && !bites(e, ...p.rollFrom)) return;
      if (p.t >= ROLL.safeFrom && p.t <= ROLL.safeTo) {
        e.spent = true;
        if (++p.dodges % 100 === 0) this.grow('민첩');
        if (p.t <= ROLL.justUntil) {
          this.slow = 0.4; p.boost = true;
          this.emit({ t: 'justDodge', x: p.x, y: p.y });
        }
        return;
      }
    }
    if (!bites(e, p.x, p.y)) return;
    e.spent = true;
    if (p.safe > 0) return;
    const [, take] = levelGap(p.level, e.level);
    const dmg = Math.max(1, Math.round(taken(e.damage * take * this.rng.range(0.92, 1.08), defense(p.stats))));
    p.hp -= dmg; p.safe = HURT_SAFE; p.calm = 0; p.boost = false;
    this.sinceHurt = 0; this.freeze = 0.07;
    p.kx = Math.cos(e.aim) * 5; p.ky = Math.sin(e.aim) * 5;
    this.emit({ t: 'number', x: p.x, y: p.y, value: dmg, kind: 'hurt' });
    this.emit({ t: 'hit', x: p.x, y: p.y, angle: e.aim, heavy: false, what: 'flesh' });
    this.emit({ t: 'shake', power: 2.5 });
    this.sound('hurt', p.x, p.y);
    const before = Math.floor(p.hurtSum / (this.maxHp * 20));
    p.hurtSum += dmg;
    if (Math.floor(p.hurtSum / (this.maxHp * 20)) > before) this.grow('체력');
    if (p.hp <= 0) {
      p.hp = 0; this.enter('dead');
      this.emit({ t: 'dead' });
      this.message('[사망하였습니다.]', 'warn');
    } else if (p.state !== 'roll') { this.enter('move'); p.flinch = 0.16; }
  }

  private respawn() {
    const p = this.player, lost = Math.min(p.exp, Math.round(needExp(p.level) * 0.05));
    p.exp -= lost;
    [p.x, p.y] = LINDE_START; p.px = p.x; p.py = p.y;
    this.heal();
    this.enter('move'); p.safe = 2; p.calm = 99;
    this.emit({ t: 'respawn' });
    if (lost) this.message(`[경험치를 ${lost} 잃었습니다.]`, 'warn');
  }

  // ---- 말 걸기 ----

  /** 말을 걸 수 있는 가장 가까운 사람 */
  get nearNpc(): Npc | undefined {
    const p = this.player;
    if (p.state !== 'move' || this.inCombat) return;
    let best: Npc | undefined, near = 1.5;
    for (const n of this.npcs) {
      const d = dist(p.x, p.y, n.x, n.y) + angleGap(Math.atan2(n.y - p.y, n.x - p.x), Math.atan2(DIR_Y[p.face], DIR_X[p.face])) * 0.12;
      if (d < near) { near = d; best = n; }
    }
    return best;
  }

  talk(n: Npc): string[] {
    const p = this.player;
    this.enter('talk');
    n.talking = true;
    if (!n.def.pose) n.face = dirOf(p.x - n.x, p.y - n.y, n.face);
    p.face = dirOf(n.x - p.x, n.y - p.y, p.face);
    const lines = n.def.talk({
      name: p.name, level: p.level, dummyHits: p.dummyHits, times: n.times, remembers: (t) => n.tags.has(t), phase: this.clock.phase,
    });
    n.times++; n.tags.add('인사함');
    return lines;
  }
  endTalk(n: Npc) {
    n.talking = false;
    if (!n.def.routine && !n.def.pose) n.face = n.def.face;
    if (this.player.state === 'talk') this.enter('move');
  }
}
