import { angleGap, clamp, dirOf, dist, DIR_X, DIR_Y, Rng } from '../core/math';
import { DUMMIES, LINDE_START } from '../content/linde';
import { NESTS, realm } from '../content/realm';
import { ENEMIES } from '../content/enemies';
import { ITEMS, WEAPONS } from '../content/items';
import { NPCS } from '../content/npcs';
import { Clock, SESSION } from './clock';
import { Enemy, alert, stepEnemy, type Blow, type Shot } from './enemy';
import type { SimEvent } from './events';
import type { HoeSpot } from './farm';
import { Life, type Picks } from './life';
import { GameMap, type TileSet } from './map';
import { Npc } from './npc';
import { SIGHTS, type Sight } from '../content/sights';
import type { Speech } from './speech';
import { Story } from './story';
import { Work } from './work';
import {
  BUFFER, CHAIN_FROM, CHARGE_TIME, COMBO_KEEP, HURT_SAFE, MASTERY, PARRY, PARRY_GAP, PLAYER_R, Player, ROLL, type Swing,
} from './player';
import {
  JOBLESS_CAP, LEVEL_CAP, attackPower, attackSpeed, critRate, defense, levelGap, maxHp, maxMp, moveSpeed, needExp, rollCooldown, taken, type Stat,
} from './stats';

/** 스틱은 -1~1, attack 은 누르고 있는지, 나머지는 이번에 새로 눌렀는지 */
export interface Input { x: number; y: number; attack: boolean; attackHit: boolean; rollHit: boolean }
export const NO_INPUT: Input = { x: 0, y: 0, attack: false, attackHit: false, rollHit: false };

export interface Dummy { x: number; y: number; sinceHit: number; angle: number; /** 끝내 쪼개졌는지 */ broken?: boolean }
/** 칼끝에서 뻗어 나가는 검기 */
export interface Wave { x: number; y: number; px: number; py: number; aim: number; t: number; hit: Set<number> }
const WAVE: Pick<Swing, 'mult' | 'knock'> = { mult: 1.5, knock: 0.7 }, WAVE_LIFE = 0.42, WAVE_SPEED = 13;
interface Target { x: number; y: number; r: number; enemy?: Enemy; dummy?: Dummy; rival?: boolean }

export const TITLE_DUMMY = '허수아비의 단짝', TITLE_HOE = '괭이질 입문', TITLE_BOAR = '멧돼지보다 센 고집';
/** 허수아비가 새것으로 바뀌는 횟수 */
export const FRESH_DUMMY = 180;
/** 죽었을 때 가방에서 사라지는 비율 (5-10) */
const BAG_LOSS: [number, number] = [0.1, 0.2];

export class World {
  readonly map: GameMap;
  readonly player = new Player();
  readonly npcs = NPCS.map((d) => new Npc(d));
  readonly dummies: Dummy[] = DUMMIES.map(([x, y]) => ({ x, y, sinceHit: 9, angle: 0 }));
  readonly clock = new Clock();
  readonly rng: Rng;
  readonly work: Work;
  readonly life: Life;
  readonly story: Story;
  enemies: Enemy[] = [];
  shots: Shot[] = [];
  waves: Wave[] = [];
  events: SimEvent[] = [];
  /** 히트스톱으로 멈춘 시간 */
  freeze = 0;
  /** 저스트 회피 슬로모션이 남은 시간 */
  slow = 0;
  /** 상태창을 열었는지. 전투 중이면 0.2배속이 된다 */
  menu = false;
  sinceHurt = 99;
  region = '';
  /** 오늘 접속이 끝났는지. 정산 화면이 닫힐 때까지 멈춰 있는다 */
  over = false;
  private respawns: { nest: number; post?: [number, number]; left: number }[] = [];
  private nextId = 1;

  constructor(tiles: TileSet, seed = 1) {
    this.rng = new Rng(seed);
    this.life = new Life(seed);
    this.map = new GameMap(realm, tiles);
    this.work = new Work(this);
    this.story = new Story(this);
    const p = this.player;
    [p.x, p.y] = LINDE_START; p.px = p.x; p.py = p.y;
    this.region = this.map.regionAt(p.x, p.y);
    this.heal();
    this.populate();
  }

  get farm() { return this.work.farm; }
  get night() { return this.clock.phase === '밤'; }
  get maxHp() { return Math.round(maxHp(this.player.stats, this.player.level) * (1 + this.fed('hp'))); }
  get maxMp() { return maxMp(this.player.stats, this.player.level); }
  get inCombat() { return this.enemies.some((e) => e.angry); }
  /** 지금 어울리는 음악 (17장). 잔챙이와 싸우는 동안은 들판의 곡을 끊지 않는다 */
  get mood() {
    if (this.enemies.some((e) => e.angry && (e.kind.boss || e.kind.chief))) return 'boss';
    if (this.story.stage === 'raid' || this.story.stage === 'return') return 'battle';
    return this.night ? 'night' : this.region === '린데' ? 'town' : 'field';
  }
  /** 먹은 것들의 효과를 더한 값 */
  fed(what: 'hp' | 'defense' | 'attack' | 'regen') { return this.player.fed.reduce((sum, f) => sum + (ITEMS[f.name]?.food?.[what] ?? 0), 0); }
  heal() { this.player.hp = this.maxHp; this.player.mp = this.maxMp; }
  emit(e: SimEvent) { this.events.push(e); }
  sound(id: string, x: number, y: number, gain?: number) { this.emit({ t: 'sound', id, x, y, gain }); }
  message(text: string, kind: 'normal' | 'gain' | 'warn' = 'normal') { this.emit({ t: 'message', text, kind }); }

  /** 새 날의 몬스터를 전부 제자리에 놓는다 */
  private populate() {
    this.enemies = []; this.shots = []; this.waves = []; this.respawns = [];
    NESTS.forEach((n, i) => { if (n.posts) for (const post of n.posts) this.spawn(i, false, post); else for (let k = 0; k < n.count; k++) this.spawn(i); });
  }

  /** 죽은 놈의 빈자리는 구멍에서 기어 나오거나 근처에서 새로 나온 놈이 채운다 */
  spawn(nest: number, back = false, post?: [number, number]) {
    const n = NESTS[nest], kind = ENEMIES[n.kind], [lo, hi] = kind.level, level = lo + Math.floor(this.rng.next() * (hi - lo + 1));
    for (let i = 0; i < 30; i++) {
      const x = post ? post[0] : n.area.x + this.rng.next() * n.area.w, y = post ? post[1] : n.area.y + this.rng.next() * n.area.h;
      if (!post && (this.map.blocked(x, y, kind.radius) || (kind.hides && !this.map.isTall(x, y)))) continue;
      if (back && !n.mouth && dist(x, y, this.player.x, this.player.y) < 5) continue;
      const e = new Enemy(this.nextId++, n.kind, level, x, y, nest);
      if (post) { e.state = this.night && back ? 'idle' : 'post'; e.face = 2; }
      if (back && n.mouth) { [e.x, e.y] = n.mouth; e.to('return', 6); }
      this.enemies.push(e);
      return e;
    }
  }

  step(dtReal: number, input: Input) {
    const p = this.player;
    if (input.attackHit) this.press();
    if (input.rollHit) p.wantRoll = BUFFER;
    // 튕겨내기를 처음 배울 때는 누를 때까지 세상이 멈춰 기다린다
    if (this.story.frozen) { if (!input.attackHit) return; this.story.frozen = false; }
    if (this.over || (this.freeze > 0 && (this.freeze -= dtReal) > 0)) return;
    if (this.slow > 0) this.slow -= dtReal;
    const menu = this.menu && this.inCombat ? 0.2 : 1;
    const dt = dtReal * menu, mine = dt * (this.slow > 0 ? 0.85 : 1), theirs = dt * (this.slow > 0 ? 0.25 : 1);

    const was = this.clock.t;
    if (this.clock.step(dt * this.story.rate)) { this.endDay(); return; }
    if (was < SESSION - 60 && this.clock.t >= SESSION - 60) this.message('[기기 권장 사용 시간이 20분 남았습니다.]', 'warn');
    this.stepPlayer(mine, this.menu ? NO_INPUT : input);
    this.work.step(dt);
    for (const e of this.enemies) stepEnemy(e, this, theirs);
    this.stepShots(theirs);
    this.stepWaves(mine);
    this.enemies = this.enemies.filter((e) => e.alive || e.t < 1.6);
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const q = this.respawns[i];
      // 눈앞에서 솟아나지 않게 주인공이 물러날 때까지 기다린다
      if ((q.left -= dt) > 0) continue;
      if (this.spawn(q.nest, true, q.post)) this.respawns.splice(i, 1); else q.left = 3;
    }
    for (const d of this.dummies) d.sinceHit += dt;
    this.stepNpcs(dt);
    this.story.step(dtReal, dt);
    const region = this.map.regionAt(p.x, p.y);
    if (region && region !== this.region) { this.region = region; this.emit({ t: 'region', name: region }); }
    for (let i = p.fed.length - 1; i >= 0; i--) if ((p.fed[i].left -= dt) <= 0) { this.message(`[「${p.fed[i].name}」의 효과가 끝났습니다.]`); p.fed.splice(i, 1); p.hp = Math.min(p.hp, this.maxHp); }
    const regen = this.fed('regen');
    if (regen && p.state !== 'dead' && p.state !== 'down') p.hp = Math.min(this.maxHp, p.hp + this.maxHp * regen * dt);
    this.sinceHurt += dt;
    // 싸움이 끝나고 5초가 지나면 천천히 숨을 고른다
    if (this.sinceHurt > 5 && !this.inCombat && p.state !== 'dead' && p.state !== 'down' && p.hp < this.maxHp) p.hp = Math.min(this.maxHp, p.hp + this.maxHp * 0.03 * dt);
  }

  private stepNpcs(dt: number) {
    const p = this.player, { phase } = this.clock;
    for (const n of this.npcs) {
      if (n.update(dt, p, phase)) {
        if (n.def.weapon === 'hoe') { const s = n.face === 1 ? -0.8 : n.face === 3 ? 0.8 : 0; this.sound('hoe', n.x, n.y, 0.35); this.emit({ t: 'dust', x: n.x + s, y: n.y + 0.1, angle: -1.5, count: 2 }); }
        else if (n.def.weapon === 'watering_can') this.sound('water', n.x, n.y, 0.3);
        else {
          const d = this.dummies.reduce((a, b) => (dist(a.x, a.y, n.x, n.y) < dist(b.x, b.y, n.x, n.y) ? a : b));
          d.sinceHit = 0; d.angle = Math.atan2(d.y - n.y, d.x - n.x);
          this.sound('hit_dummy', d.x, d.y, 0.7);
        }
      }
      // 정해진 시각에 나가는 유저 (1-5). 가까이에 있으면 인사가 들린다
      const { leaves } = n.def;
      if (leaves && !n.gone && this.clock.t >= leaves.at) {
        if (!n.tags.has('나가는 중')) { n.tags.add('나가는 중'); if (dist(n.x, n.y, p.x, p.y) < 10) this.emit({ t: 'bark', npc: n.def.id, text: leaves.say }); }
        if (this.clock.t >= leaves.at + 4 && !n.talking) { n.gone = true; n.tags.delete('나가는 중'); this.emit({ t: 'charged', x: n.x, y: n.y }); }
      }
      if (n.def.mutters && !n.gone && !n.talking && p.state !== 'talk' && dist(n.x, n.y, p.x, p.y) < 6 && (n.mutter -= dt) <= 0) {
        n.mutter = this.rng.range(14, 24);
        const lines = n.def.mutters(this);
        if (lines.length) this.emit({ t: 'bark', npc: n.def.id, text: this.rng.pick(lines) });
      }
    }
  }

  /** 공격을 새로 눌렀다. 박자가 맞는지, 너무 급한지를 여기서 가린다 */
  private press() {
    const p = this.player;
    p.wantAttack = BUFFER; p.auto = false;
    p.pressGap = p.sincePress; p.sincePress = 0;
    if (p.state === 'attack') { if ((p.t * attackSpeed(p.stats)) / p.swing.time < CHAIN_FROM) p.rushed = true; }
  }

  private stepWaves(dt: number) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const v = this.waves[i];
      v.px = v.x; v.py = v.y; v.t += dt;
      v.x += Math.cos(v.aim) * WAVE_SPEED * dt; v.y += Math.sin(v.aim) * WAVE_SPEED * dt;
      for (const e of this.enemies) if (e.solid && !v.hit.has(e.id) && dist(e.x, e.y, v.x, v.y) < 0.75 + e.kind.radius) { v.hit.add(e.id); this.damageEnemy(e, WAVE, v.aim, true, 1); }
      if (v.t > WAVE_LIFE || this.map.blocked(v.x, v.y, 0.05)) this.waves.splice(i, 1);
    }
  }

  private stepShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.px = s.x; s.py = s.y; s.t += dt;
      s.x += Math.cos(s.aim) * s.speed * dt; s.y += Math.sin(s.aim) * s.speed * dt;
      const hit = this.strikePlayer(s, (x, y) => dist(x, y - 0.1, s.x, s.y) < 0.5);
      if (hit || s.t > s.life || this.map.blocked(s.x, s.y, 0.1)) { this.emit({ t: 'hit', x: s.x, y: s.y, angle: s.aim, heavy: false, what: 'straw' }); this.shots.splice(i, 1); }
    }
  }

  // ---- 하루의 끝과 시작 ----

  /** 시간이 다 됐거나 직접 나갈 때 */
  endDay() {
    if (this.over) return;
    this.over = true;
    this.life.close(this.clock.day);
    this.emit({ t: 'dayOver' });
  }
  logout() {
    if (this.inCombat) { this.message('[전투 중에는 접속을 끊을 수 없습니다.]', 'warn'); return false; }
    this.endDay();
    return true;
  }
  /** 정산 화면에서 고른 것을 들고 다음 날 접속한다 */
  nextDay(picks: Picks) {
    const p = this.player;
    if (picks.sell) this.partWith(picks.sell);
    p.gold -= this.life.leave(p.gold, picks);
    this.clock.next(this.life.jobToday);
    this.over = false; this.freeze = this.slow = 0; this.menu = false;
    p.fed = []; p.tillCd = p.rollCd = 0; p.boost = false; p.kx = p.ky = p.flinch = 0; p.calm = 99; p.safe = 2; this.sinceHurt = 99;
    if (p.state === 'dead') [p.x, p.y] = LINDE_START;
    p.state = 'move'; p.t = 0; p.px = p.x; p.py = p.y;
    this.heal();
    for (const n of this.npcs) n.reset();
    for (const d of this.dummies) d.broken = false;
    this.farm.newDay();
    this.populate();
    this.story.newDay();
    // 몬스터 한가운데서 눈뜨지 않는다
    this.enemies = this.enemies.filter((e) => e.kind.boss || e.state === 'post' || dist(e.x, e.y, p.x, p.y) > 7);
    this.emit({ t: 'soil' });
  }

  // ---- 가방과 골드 ----

  gainGold(n: number, x: number, y: number, sound = 'pickup') { this.player.gold += n; this.life.today.gold += n; this.emit({ t: 'gold', x, y, value: n }); this.sound(sound, x, y, 0.7); }
  gainItem(name: string, n = 1) { const { bag } = this.player; bag[name] = (bag[name] ?? 0) + n; this.message(`[${name}${n > 1 ? ` ${n}개` : ''} 획득]`); }
  takeItem(name: string, n = 1) { const { bag } = this.player; bag[name] -= n; if (!(bag[name] > 0)) delete bag[name]; }
  bagWorth(food = true) { return Object.entries(this.player.bag).reduce((sum, [k, n]) => sum + (food || !ITEMS[k].food ? ITEMS[k].price * n : 0), 0); }
  eat(name: string) {
    const p = this.player, food = ITEMS[name]?.food;
    if (!food || !p.bag[name] || p.state === 'dead') return;
    this.takeItem(name);
    const had = p.fed.find((f) => f.name === name), top = this.maxHp;
    if (had) had.left = food.seconds; else p.fed.push({ name, left: food.seconds });
    p.hp += Math.max(0, this.maxHp - top);
    this.sound('harvest', p.x, p.y);
    this.message(`[「${name}」을 먹었습니다.]`);
  }
  buyWeapon(id: string) {
    const p = this.player, w = WEAPONS[id];
    if (p.gold < w.price || p.weapons.includes(id)) return false;
    p.gold -= w.price; p.weapons.push(id);
    this.wield(id); this.sound('coins_many', p.x, p.y);
    this.message(`[${w.name} 획득]`, 'gain');
    return true;
  }
  /** 무기가 생긴다. 지금 것보다 세면 바로 든다 */
  gainWeapon(id: string) {
    const p = this.player;
    if (!p.weapons.includes(id)) p.weapons.push(id);
    if (WEAPONS[id].power > p.weapon.power) this.wield(id);
    this.message(`[「${id}」 획득]`, 'gain');
  }
  /** 거래소에 내놓는다. 들고 있던 것이면 남은 것 가운데 가장 센 것을 든다 */
  private partWith(id: string) {
    const p = this.player;
    if (!p.weapons.includes(id) || !WEAPONS[id].market) return;
    p.weapons = p.weapons.filter((k) => k !== id);
    if (p.weapon.name === id) this.wield(p.weapons.reduce((a, b) => (WEAPONS[b].power > WEAPONS[a].power ? b : a)));
  }
  wield(id: string) { if (this.player.weapons.includes(id)) { this.player.weapon = WEAPONS[id]; this.emit({ t: 'dress' }); } }

  /** 내가 간 땅 위에 서 있는지. 만묘농에게만 뜻이 있다 (8-4) */
  isTilled = (x: number, y: number) => this.player.job === '만묘농' && this.farm.tilled(x, y);

  // ---- 주인공 ----

  private stepPlayer(dt: number, input: Input) {
    const p = this.player;
    p.px = p.x; p.py = p.y;
    p.t += dt; p.sinceSwing += dt; p.calm += dt; p.sincePress += dt;
    p.rollCd = Math.max(0, p.rollCd - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.flinch = Math.max(0, p.flinch - dt);
    p.tillCd = Math.max(0, p.tillCd - dt);
    let vx = p.kx, vy = p.ky;
    const drag = Math.exp(-dt * 12);
    p.kx *= drag; p.ky *= drag;

    const power = Math.min(1, Math.hypot(input.x, input.y)), steer = power > 0.2;
    const free = p.state !== 'dead' && p.state !== 'down' && p.state !== 'talk' && p.state !== 'roll';

    if (p.state === 'hoe' && (p.wantRoll > 0 || (power > 0.4 && p.t > 0.15))) this.work.stop();
    if (free && p.wantRoll > 0 && p.rollCd <= 0) this.startRoll(input, steer);
    else if (p.state === 'move' && p.wantAttack > 0 && !steer && this.work.goOn()) p.wantAttack = 0;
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
        const s = p.swing, k = p.t * attackSpeed(p.stats), rate = attackSpeed(p.stats);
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
          if (p.t >= CHARGE_TIME) { this.aimAssist(input, steer); this.enter('release'); p.struck = false; p.counter = false; this.sound('swing_heavy', p.x, p.y); }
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
      case 'talk': case 'down': vx = vy = 0; break;
      case 'hoe': [vx, vy] = this.work.hoe(dt, input); break;
      case 'till': vx = vy = 0; p.calm = 99; if (p.t >= 0.4) this.enter('move'); break;
    }
    if (p.wantAttack > 0 && p.state !== 'attack') p.wantAttack -= dt;
    else if (p.state === 'attack') {
      // 이른 입력은 0.15초만 기억하고, 받아 주는 구간에 들어오면 끝날 때까지 들고 있는다
      const k = (p.t * attackSpeed(p.stats)) / p.swing.time;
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

  enter(state: Player['state']) { this.player.state = state; this.player.t = 0; }

  /** 사람과 허수아비, 적은 통과하지 못하고 비켜난다 */
  private pushBodies(x: number, y: number): [number, number] {
    const away = (ox: number, oy: number, r: number) => {
      const d = dist(x, y, ox, oy);
      if (d < r && d > 1e-4) { x = ox + ((x - ox) / d) * r; y = oy + ((y - oy) / d) * r; }
    };
    if (this.player.state === 'hoe') return [x, y];
    for (const n of this.npcs) if (!n.gone) away(n.x, n.y, 0.55);
    for (const d of this.dummies) away(d.x, d.y - 0.1, 0.8);
    for (const e of this.enemies) if (e.solid && e.state !== 'strike') away(e.x, e.y, PLAYER_R + e.kind.radius * 0.8);
    return [x, y];
  }

  private targets(): Target[] {
    return [
      ...this.enemies.filter((e) => e.solid).map((enemy) => ({ x: enemy.x, y: enemy.y, r: enemy.kind.radius, enemy })),
      ...this.dummies.filter((d) => !d.broken).map((dummy) => ({ x: dummy.x, y: dummy.y - 0.1, r: 0.3, dummy })),
      ...(this.story.rival ? [{ x: this.story.rival.x, y: this.story.rival.y, r: 0.3, rival: true }] : []),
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
    p.combo = p.sinceSwing < COMBO_KEEP && p.combo < p.chain.length - 1 ? p.combo + 1 : 0;
    p.onBeat = !p.auto && !p.rushed && p.sinceSwing < 0.12; p.rushed = false;
    if (!p.armed) this.sound('draw', p.x, p.y, 0.6);
    this.aimAssist(input, steer);
    this.enter('attack');
    p.wantAttack = 0; p.struck = false; p.calm = 0;
    this.sound(p.swing.heavy ? 'swing_heavy' : 'swing', p.x, p.y);
  }

  /** over 는 끝난 뒤 이미 흐른 시간. 이어지는 타가 그만큼 먼저 시작한 셈으로 쳐서 박자가 안 밀린다 */
  private endSwing(input: Input, steer: boolean, over: number) {
    const p = this.player, was = p.state;
    p.sinceSwing = 0;
    this.enter('move');
    if (was === 'release') { p.combo = 9; p.counter = false; return; }
    if (p.wantAttack > 0) { p.auto = false; this.startSwing(input, steer); p.t = over; }
    else if (input.attack && p.onDummy) { p.auto = true; this.startSwing(input, steer); p.t = over; }
    else if (input.attack) this.enter('charge');
  }

  private swingHits(s: Swing, charged: boolean) {
    const p = this.player, { rank } = p, last = !charged && p.combo === p.chain.length - 1;
    let hit = false, dummy = false, crit = false;
    const boost = (p.boost ? 2 : 1) * (p.counter && rank >= 7 ? 1.35 : 1), reach = s.reach + (rank >= 3 ? 0.25 : 0), arc = s.arc * (rank >= 3 ? 1.2 : 1);
    if (p.counter || s.look === 'spin') this.emit({ t: 'sweep', x: p.x, y: p.y, angle: p.aim, round: s.look === 'spin' });
    if ((p.counter && rank >= 5) || (last && rank >= 8)) this.waves.push({ x: p.x, y: p.y, px: p.x, py: p.y, aim: p.aim, t: 0, hit: new Set() });
    for (const t of this.targets()) {
      const d = dist(p.x, p.y, t.x, t.y), a = Math.atan2(t.y - p.y, t.x - p.x);
      if (d > reach + t.r || (d > 0.5 && angleGap(a, p.aim) > arc / 2)) continue;
      hit = true;
      const heavy = !!s.heavy;
      if (t.dummy) {
        dummy = true;
        t.dummy.sinceHit = 0; t.dummy.angle = p.aim;
        this.emit({ t: 'hit', x: t.x, y: t.y, angle: p.aim, heavy, what: 'straw' });
        this.sound('hit_dummy', t.x, t.y, heavy ? 1.2 : 1);
        this.countDummy(charged, t.dummy);
      } else if (t.rival) { this.emit({ t: 'hit', x: t.x, y: t.y, angle: a, heavy, what: 'flesh' }); this.sound('hoe_stone', t.x, t.y, 0.9); }
      else if (t.enemy) crit = this.damageEnemy(t.enemy, s, a, heavy, boost) || crit;
    }
    p.onDummy = dummy;
    if (!hit) return;
    if (p.boost && !dummy) p.boost = false;
    // 길게 눌러 되풀이할 때는 멈춤을 줄여 오래 쳐도 지치지 않게 한다
    this.freeze = Math.max(this.freeze, dummy && p.auto ? 0.02 : s.stop + (crit ? 0.03 : 0));
    this.emit({ t: 'shake', power: dummy && p.auto ? s.shake * 0.35 : s.shake });
  }

  private damageEnemy(e: Enemy, s: Pick<Swing, 'mult' | 'knock'>, angle: number, heavy: boolean, boost: number) {
    const p = this.player, crit = this.rng.next() < critRate(p.stats);
    const [give] = levelGap(p.level, e.level);
    const raw = attackPower(p.stats, p.weapon.power) * s.mult * boost * give * (crit ? 1.5 : 1) * this.rng.range(0.94, 1.06);
    const more = (p.titles.includes(TITLE_DUMMY) ? 1.03 : 1) * (e.kind.boss && p.titles.includes(TITLE_BOAR) ? 1.03 : 1) * (1 + this.fed('attack')) * (this.isTilled(p.x, p.y) ? this.work.power[0] : 1) * this.edge;
    const dmg = Math.max(1, Math.round(raw * more));
    e.hp -= dmg; e.sinceHit = 0;
    this.practise();
    const push = s.knock * e.kind.light * 11;
    e.kx = Math.cos(angle) * push; e.ky = Math.sin(angle) * push;
    this.emit({ t: 'hit', x: e.x, y: e.y, angle, heavy: heavy || crit, what: 'flesh' });
    this.emit({ t: 'number', x: e.x, y: e.y, value: dmg, kind: crit ? 'crit' : 'deal' });
    this.sound(heavy || crit ? 'hit_heavy' : 'hit', e.x, e.y);
    if (e.hp <= 0) {
      e.hp = 0; e.to('dead');
      this.sound(e.kind.sound.die, e.x, e.y);
      if (e.nest >= 0) this.respawns.push({ nest: e.nest, left: NESTS[e.nest].back, post: NESTS[e.nest].posts ? [e.homeX, e.homeY] : undefined });
      p.kills++; this.life.today.kills++;
      this.gainExp(e.kind.exp * e.level);
      this.gainGold(Math.round(this.rng.range(...e.kind.gold)), e.x, e.y);
      if (e.kind.loot && this.rng.next() < e.kind.loot[1] * (1 + p.stats.행운 * 0.005)) this.gainItem(e.kind.loot[0]);
      if (e.kind.boss) this.felled(e);
      this.story.killed(e);
    } else {
      this.sound(e.kind.sound.hurt, e.x, e.y, 0.7);
      if (e.kind.light > 0.5 && e.state !== 'strike' && !(e.state === 'flinch' && e.until - e.t > 0.4)) e.to('flinch', heavy ? 0.42 : 0.28);
      else if (!e.angry && !this.story.leaving(e)) { e.to('chase'); e.bored = e.blocked = 0; }
      alert(e, this);
    }
    return crit;
  }

  /** 무초검의 기본 공격 위력. 끝까지 가도 천 번마다 1% 씩 는다 (8-1) */
  get edge() {
    const { rank, mastery } = this.player;
    return rank ? 1.15 + 0.06 * (rank - 1) + Math.floor(Math.max(0, mastery - MASTERY[MASTERY.length - 1].at) / 1000) * 0.01 : 1;
  }
  /** 살아 있는 것을 벨 때마다 기본 공격이 는다 */
  private practise() {
    const p = this.player;
    if (p.job !== '무초검') return;
    const was = p.rank;
    p.mastery++;
    if (p.rank === was) return;
    const m = MASTERY[p.rank - 1];
    this.emit({ t: 'card', small: `기본 공격 숙련 ${p.rank}`, big: m.name, note: m.note });
    this.sound('level_up', p.x, p.y, 0.8);
  }

  private felled(e: Enemy) {
    const p = this.player;
    this.freeze = 0.3; this.emit({ t: 'shake', power: 5 });
    this.message(`[「${e.kind.name}」를 쓰러뜨렸습니다.]`, 'gain');
    if (p.titles.includes(TITLE_BOAR)) return;
    // 최초 달성 보상 (5-9)
    this.gainTitle(TITLE_BOAR);
    p.points += 2; this.message('[최초 달성 보상으로 스탯 포인트 2를 받았습니다.]', 'gain');
    this.emit({ t: 'notice', text: `[월드 공지] 누군가 최초로 「${e.kind.name}」를 쓰러뜨렸습니다.` });
  }

  private countDummy(charged: boolean, d: Dummy) {
    const p = this.player;
    if (charged) return; // 기본 공격만 센다 (8-1)
    this.work.repeat('dummy');
    // 박자에 맞춰 이은 칼은 두 번, 다섯 번 넘게 이어지면 세 번으로 친다
    p.beats = p.onBeat ? p.beats + 1 : p.auto ? 0 : p.sinceSwing > 0.6 ? 0 : Math.max(0, p.beats - 2);
    const was = p.dummyHits;
    p.dummyHits += p.onBeat ? (p.beats >= 5 ? 3 : 2) : 1;
    if (p.onBeat) this.emit({ t: 'word', x: d.x, y: d.y - 1.5, text: p.beats > 1 ? `정타 ×${p.beats}` : '정타', color: p.beats >= 5 ? '#ffd23f' : '#fff3cf' });
    this.story.hitDummy(was, p.dummyHits, d);
  }
  /** 브람이 새 허수아비를 가져다 둔 뒤인지 */
  get newDummy() { return this.player.dummyHits >= FRESH_DUMMY; }

  gainTitle(title: string) {
    const p = this.player;
    if (p.titles.includes(title)) return;
    p.titles.push(title);
    if (!p.shownTitle) p.shownTitle = title;
    this.message(`[칭호 「${title}」을 획득했습니다.]`, 'gain');
  }

  gainExp(n: number) {
    const p = this.player;
    const cap = p.job === '무직' ? JOBLESS_CAP : LEVEL_CAP;
    if (p.level >= cap) return;
    p.exp += n;
    const was = p.level;
    while (p.exp >= needExp(p.level) && p.level < cap) {
      p.exp -= needExp(p.level);
      p.level++; p.points += 5;
    }
    if (p.level > was) {
      this.heal();
      this.emit({ t: 'levelUp', x: p.x, y: p.y });
      this.sound('level_up', p.x, p.y);
      this.message(p.level - was > 1 ? `[레벨이 ${p.level - was} 올랐습니다. 지금 레벨 ${p.level}.]` : '[레벨이 올랐습니다.]');
    }
    if (p.level >= cap) p.exp = 0;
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

  /** 공격이 닿는지 보고 맞거나 피한 것을 처리한다. 그 공격이 여기서 끝나면 true */
  strikePlayer = (by: Blow, hits: (x: number, y: number) => boolean): boolean => {
    const p = this.player;
    if (p.state === 'dead' || p.state === 'talk' || p.state === 'down') return false;
    if (p.state === 'roll') {
      // 굴러서 이미 빠져나갔어도 원래 서 있던 자리가 물렸다면 피한 것으로 친다
      if (!hits(p.x, p.y) && !hits(...p.rollFrom)) return false;
      if (p.t >= ROLL.safeFrom && p.t <= ROLL.safeTo) {
        if (++p.dodges % 100 === 0) this.grow('민첩');
        if (p.t <= ROLL.justUntil) {
          this.slow = 0.4; p.boost = true;
          this.emit({ t: 'justDodge', x: p.x, y: p.y });
        }
        return true;
      }
    }
    if (!hits(p.x, p.y)) return false;
    if (p.safe > 0) return true;
    if (this.canParry(by)) { this.parry(by); return true; }
    const guard = p.rank >= 6 && (p.state === 'attack' || p.state === 'release') && angleGap(p.aim, by.aim + Math.PI) < 1.3 ? 0.7 : 1;
    const [, take] = levelGap(p.level, by.level), soil = this.isTilled(p.x, p.y) ? this.work.power[1] : 1;
    const dmg = Math.max(1, Math.round(taken(by.damage * take * soil * guard * this.rng.range(0.92, 1.08), defense(p.stats) + this.fed('defense'))));
    p.hp -= dmg; p.safe = HURT_SAFE; p.calm = 0; p.boost = false;
    this.sinceHurt = 0; this.freeze = 0.07;
    p.kx = Math.cos(by.aim) * 5; p.ky = Math.sin(by.aim) * 5;
    this.emit({ t: 'number', x: p.x, y: p.y, value: dmg, kind: 'hurt' });
    this.emit({ t: 'hit', x: p.x, y: p.y, angle: by.aim, heavy: false, what: 'flesh' });
    this.emit({ t: 'shake', power: 2.5 });
    this.sound('hurt', p.x, p.y);
    const before = Math.floor(p.hurtSum / (this.maxHp * 20));
    p.hurtSum += dmg;
    if (Math.floor(p.hurtSum / (this.maxHp * 20)) > before) this.grow('체력');
    if (p.hp <= 0 && this.story.falls()) { p.hp = 0; this.enter('down'); }
    else if (p.hp <= 0) {
      p.hp = 0; this.enter('dead');
      this.emit({ t: 'dead' });
      this.message('[사망하였습니다.]', 'warn');
    } else if (p.state !== 'roll') { this.work.stop(); this.enter('move'); p.flinch = 0.16; }
    return true;
  };

  /** 닿기 직전에 새로 누른 칼이고, 마구 누르던 것이 아니고, 그쪽을 보고 있어야 튕긴다 */
  private canParry(by: Blow) {
    const p = this.player;
    if (this.story.sure && p.state === 'attack' && p.sincePress <= PARRY) return true;
    return p.rank > 0 && p.state === 'attack' && p.sincePress <= PARRY * (p.rank >= 9 ? 1.4 : 1) && p.pressGap >= PARRY_GAP && angleGap(p.aim, by.aim + Math.PI) < 1.75;
  }
  private parry(by: Blow) {
    const p = this.player, { from } = by;
    p.aim = by.aim + Math.PI; p.face = dirOf(Math.cos(p.aim), Math.sin(p.aim), p.face);
    this.emit({ t: 'parry', x: p.x + Math.cos(p.aim) * 0.7, y: p.y + Math.sin(p.aim) * 0.7, angle: p.aim });
    this.emit({ t: 'word', x: p.x, y: p.y - 1.7, text: '튕겨냄', color: '#9fe3ff' });
    this.emit({ t: 'shake', power: 4 });
    this.sound('hoe_stone', p.x, p.y, 1.8); this.sound('hit_heavy', p.x, p.y, 0.8);
    this.freeze = 0.13; this.slow = 0.35;
    p.safe = 0.5; p.calm = 0; p.kx = p.ky = 0; p.wantAttack = 0;
    p.parries++;
    if (p.weapon.mend) { const heal = Math.round(this.maxHp * p.weapon.mend); if (p.hp < this.maxHp) this.emit({ t: 'number', x: p.x, y: p.y, value: heal, kind: 'heal' }); p.hp = Math.min(this.maxHp, p.hp + heal); }
    if (from) {
      from.kx = Math.cos(p.aim) * 7 * from.kind.light; from.ky = Math.sin(p.aim) * 7 * from.kind.light;
      if (from.kind.boss) { from.to('stuck', 1.1); from.chain = 9; } else from.to('flinch', 1);
    }
    // 튕겨낸 칼이 그대로 되받아친다
    this.enter('release'); p.counter = true; p.struck = false;
    this.story.parried();
  }

  private respawn() {
    const p = this.player, lost = Math.min(p.exp, Math.round(needExp(p.level) * 0.05));
    p.exp -= lost;
    [p.x, p.y] = LINDE_START; p.px = p.x; p.py = p.y;
    this.heal();
    this.enter('move'); p.safe = 2; p.calm = 99;
    this.emit({ t: 'respawn' });
    if (lost) this.message(`[경험치를 ${lost} 잃었습니다.]`, 'warn');
    this.dropBag();
  }

  /** 가방에서 무작위로 10~20% 가 사라진다. 돌아가도 없다 (5-10) */
  private dropBag() {
    const { bag } = this.player, all = Object.entries(bag).flatMap(([k, n]) => Array<string>(n).fill(k));
    const n = Math.min(all.length, Math.round(all.length * this.rng.range(...BAG_LOSS) + 0.3));
    if (!n) return;
    for (let i = 0; i < n; i++) { const [k] = all.splice(Math.floor(this.rng.next() * all.length), 1); this.life.today.lost += ITEMS[k].price; this.takeItem(k); }
    this.message(`[가방에서 물건 ${n}개가 사라졌습니다.]`, 'warn');
  }

  // ---- 말 걸기 ----

  /** 말을 걸 수 있는 가장 가까운 사람 */
  get nearNpc(): Npc | undefined {
    const p = this.player;
    if (p.state !== 'move' || this.inCombat || this.over) return;
    let best: Npc | undefined, near = 1.5;
    for (const n of this.npcs) {
      if (n.gone) continue;
      const d = dist(p.x, p.y, n.x, n.y) + angleGap(Math.atan2(n.y - p.y, n.x - p.x), Math.atan2(DIR_Y[p.face], DIR_X[p.face])) * 0.12;
      if (d < near) { near = d; best = n; }
    }
    return best;
  }

  /** 손을 뻗으면 닿는 것. 상호작용 버튼이 이걸 따라 바뀐다 */
  get near(): { what: 'talk'; npc: Npc } | { what: 'look'; sight: Sight } | { what: 'hoe'; spot: HoeSpot } | { what: 'sow' | 'reap'; i: number } | undefined {
    const p = this.player, npc = this.nearNpc;
    if (this.story.stage === 'spar') return;
    if (npc) return { what: 'talk', npc };
    if (p.state !== 'move' || this.inCombat || this.over) return;
    const spot = this.farm.spot(p.x, p.y), bed = this.farm.bed(p.x, p.y, this.clock.day);
    const sight = SIGHTS.find((o) => dist(o.x, o.y, p.x, p.y) < 1.5);
    if (sight) return { what: 'look', sight };
    if (bed?.ripe) return { what: 'reap', i: bed.i };
    if (spot) return { what: 'hoe', spot };
    if (bed) return { what: 'sow', i: bed.i };
  }

  /** 서 있는 것을 들여다본다 */
  look(s: Sight): Speech { this.hush(); this.story.learn(s.lore); return { lines: s.lines(this) }; }

  /** 대화에 들어간다. 괭이질하던 중이면 끝나고 이어서 한다 */
  private resume = false;
  hush() { if (this.player.state !== 'talk') { this.resume = this.player.state === 'hoe'; this.enter('talk'); } }
  unhush() { if (this.player.state === 'talk') { this.enter(this.resume && this.farm.at ? 'hoe' : 'move'); this.player.wantAttack = this.player.wantRoll = 0; } }

  talk(n: Npc): Speech {
    const p = this.player;
    this.hush();
    n.talking = true;
    if (!n.def.pose) n.face = dirOf(p.x - n.x, p.y - n.y, n.face);
    if (!this.resume) p.face = dirOf(n.x - p.x, n.y - p.y, p.face);
    const said = this.story.talk(n) ?? n.def.talk({
      name: p.name, level: p.level, dummyHits: p.dummyHits, times: n.times, remembers: (t) => n.tags.has(t), remember: (t) => { n.tags.add(t); }, phase: this.clock.phase, w: this,
    });
    n.times++; n.tags.add('인사함');
    return Array.isArray(said) ? { lines: said } : said;
  }
  endTalk(n?: Npc) {
    if (n) { n.talking = false; if (!n.routine() && !n.def.pose) n.face = n.def.face; }
    this.unhush();
  }
}
