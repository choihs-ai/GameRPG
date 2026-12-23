import { angleGap, clamp, dirOf, dist, DIR_X, DIR_Y, Rng } from '../core/math';
import { DUMMIES, LINDE_START } from '../content/linde';
import { NESTS, realm } from '../content/realm';
import { ELITE, ENEMIES } from '../content/enemies';
import { GEAR } from '../content/gear';
import { ITEMS } from '../content/items';
import { NPCS } from '../content/npcs';
import { Clock, SESSION } from './clock';
import { Cut } from './cut';
import { Enemy, alert, stepEnemy, type Blow, type Shot } from './enemy';
import type { SimEvent } from './events';
import type { HoeSpot } from './farm';
import { Field } from './field';
import { Rival } from './rival';
import { Life, type Picks } from './life';
import { Loot } from './loot';
import { GameMap, type TileSet } from './map';
import { Npc } from './npc';
import { BOAR_DOWN } from '../content/chat';
import { SIGHTS, type Sight } from '../content/sights';
import { TITLE_BOAR, TITLE_DUEL, TITLE_DUMMY } from '../content/titles';
import type { Speech } from './speech';
import { Story } from './story';
import { Work } from './work';
import {
  BUFFER, CHAIN_FROM, CHARGE_TIME, COMBO_KEEP, HURT_SAFE, MASTERY, PARRY, PARRY_GAP, PLAYER_R, Player, ROLL, type Swing,
} from './player';
import { expGap,
  JOBLESS_CAP, LEVEL_CAP, attackPower, attackSpeed, critRate, defense, levelGap, maxHp, maxMp, moveSpeed, needExp, rollCooldown, taken, type Stat,
} from './stats';

/** 스틱은 -1~1, attack 은 누르고 있는지, 나머지는 이번에 새로 눌렀는지 */
export interface Input { x: number; y: number; attack: boolean; attackHit: boolean; rollHit: boolean; cutHit?: boolean }
export const NO_INPUT: Input = { x: 0, y: 0, attack: false, attackHit: false, rollHit: false };

export interface Dummy { x: number; y: number; sinceHit: number; angle: number; /** 끝내 쪼개졌는지 */ broken?: boolean }
/** 칼끝에서 뻗어 나가는 검기 */
export interface Wave { x: number; y: number; px: number; py: number; aim: number; t: number; hit: Set<number> }
const WAVE: Pick<Swing, 'mult' | 'knock'> = { mult: 1.5, knock: 0.7 }, WAVE_LIFE = 0.42, WAVE_SPEED = 13;
interface Target { x: number; y: number; r: number; enemy?: Enemy; dummy?: Dummy; rival?: boolean }

/** 허수아비가 새것으로 바뀌는 횟수 */
export const FRESH_DUMMY = 180;
/** 죽었을 때 가방에서 사라지는 비율 (5-10) */
const BAG_LOSS: [number, number] = [0.1, 0.2];
/** 싸움이 없으면 이만큼 빨라진다. 다 붙는 데 걸리는 시간 */
const RUN = 0.42, RUN_UP = 0.7;
/** 무릎을 꿇은 놈은 이만큼 더 아프다 */
const BROKEN = 1.7;
/** 결투하는 이방인이 칼을 막으면 이만큼만 들어간다 */
const HELD = 0.3;
/** 말을 걸 수 있는 거리 */
const TALK = 1.65;
/** 기세가 차는 양. 벨 때(한 번 휘둘러 셋까지), 쓰러뜨릴 때, 튕겨낼 때, 딱 맞춰 피할 때, 무릎 꿇릴 때 */
const FURY = { hit: 1.3, kill: 4, big: 25, parry: 16, dodge: 12, broken: 20 };
interface Wound { angle: number; push?: number; heavy?: boolean; crit?: boolean; how?: 'blade' | 'bolt' | 'fire' | 'cut' }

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
  readonly loot: Loot;
  readonly cut: Cut;
  readonly field: Field;
  readonly rival: Rival;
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
  /** 번개가 다시 튀기까지, 다시 버틸 수 있을 때까지 */
  private boltCd = 0;
  holdCd = 0;

  constructor(tiles: TileSet, seed = 1) {
    this.rng = new Rng(seed);
    this.life = new Life(seed);
    this.map = new GameMap(realm, tiles);
    this.work = new Work(this);
    this.story = new Story(this);
    this.loot = new Loot(this);
    this.cut = new Cut(this);
    this.field = new Field(this);
    this.rival = new Rival(this);
    const p = this.player;
    [p.x, p.y] = LINDE_START; p.px = p.x; p.py = p.y;
    this.region = this.map.regionAt(p.x, p.y);
    this.heal();
    this.populate();
  }

  get farm() { return this.work.farm; }
  get night() { return this.clock.phase === '밤'; }
  get truce() { return this.rival.truce; }
  get maxHp() { return Math.round((maxHp(this.player.stats, this.player.level) + this.loot.hp) * (1 + this.fed('hp'))); }
  /** 칼이 나가는 빠르기 */
  private get pace() { return attackSpeed(this.player.stats) * (1 + this.loot.perk('haste')) * this.story.haste; }
  get maxMp() { return maxMp(this.player.stats, this.player.level); }
  /** 싸우는 중인지. 달아나기만 하는 놈은 싸움으로 안 친다. 그래야 달려서 쫓는다 */
  get inCombat() { return this.enemies.some((e) => e.angry && !e.kind.runs); }
  /** 지금 어울리는 음악 (17장). 잔챙이와 싸우는 동안은 들판의 곡을 끊지 않는다 */
  get mood() {
    if (this.enemies.some((e) => e.angry && e.crowned)) return 'boss';
    if (this.story.stage === 'raid' || this.story.stage === 'return' || this.field.hot) return 'battle';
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

  /** 둥지 없이 하나를 놓는다. 이야기나 들판의 사건이 부른다 */
  add(type: string, level: number, x: number, y: number, title = '') { const e = new Enemy(this.nextId++, type, level, x, y, -1, title); this.enemies.push(e); return e; }
  /** 죽은 놈의 빈자리는 구멍에서 기어 나오거나 근처에서 새로 나온 놈이 채운다 */
  spawn(nest: number, back = false, post?: [number, number]) {
    const n = NESTS[nest], kind = ENEMIES[n.kind], [lo, hi] = kind.level, level = Math.max(lo + Math.floor(this.rng.next() * (hi - lo + 1)), Math.min(hi, this.player.level - 2));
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
    if (input.cutHit) p.wantCut = BUFFER * 1.6;
    // 튕겨내기와 한칼을 처음 배울 때는 누를 때까지 세상이 멈춰 기다린다
    if (this.story.frozen) { if (!(this.story.frozen === 'cut' ? input.cutHit : input.attackHit)) return; this.story.frozen = ''; }
    if (this.over || (this.freeze > 0 && (this.freeze -= dtReal) > 0)) return;
    if (this.cut.step(dtReal)) return;
    if (p.wantCut > 0) { p.wantCut -= dtReal; if (this.cut.start(input)) { p.wantCut = 0; return; } }
    if (this.slow > 0) this.slow -= dtReal;
    const menu = this.menu && this.inCombat ? 0.2 : 1;
    const dt = dtReal * menu, mine = dt * (this.slow > 0 ? 0.85 : 1), theirs = dt * (this.slow > 0 ? 0.25 : 1);

    const was = this.clock.t;
    if (this.clock.step(dt * this.story.rate)) { this.endDay(); return; }
    if (was < SESSION - 60 && this.clock.t >= SESSION - 60) this.message('[기기 권장 사용 시간이 20분 남았습니다.]', 'warn');
    this.stepPlayer(mine, this.menu ? NO_INPUT : input);
    this.work.step(dt);
    for (const e of this.enemies) { stepEnemy(e, this, theirs * (e.chill > 0 ? 0.5 : 1)); this.smoulder(e, dt); }
    this.boltCd -= dt; this.holdCd = Math.max(0, this.holdCd - dt);
    this.loot.step(dt); this.cut.cool(dt);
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
    this.field.step(dt); this.rival.step(dt);
    const region = this.map.regionAt(p.x, p.y);
    if (region && region !== this.region) { this.region = region; this.emit({ t: 'region', name: region }); }
    for (let i = p.fed.length - 1; i >= 0; i--) if ((p.fed[i].left -= dt) <= 0) { this.message(`[「${p.fed[i].name}」의 효과가 끝났습니다.]`); p.fed.splice(i, 1); p.hp = Math.min(p.hp, this.maxHp); }
    const regen = this.fed('regen') + this.loot.perk('regen');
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
        else if (n.def.weapon === 'hammer') { this.sound('anvil', n.x, n.y, 0.35); this.emit({ t: 'spark', x: n.x + 0.95, y: n.y }); }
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
    if (p.state === 'attack') { if ((p.t * this.pace) / p.swing.time < CHAIN_FROM) p.rushed = true; }
  }

  private stepWaves(dt: number) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const v = this.waves[i];
      v.px = v.x; v.py = v.y; v.t += dt;
      v.x += Math.cos(v.aim) * WAVE_SPEED * dt; v.y += Math.sin(v.aim) * WAVE_SPEED * dt;
      for (const e of this.enemies) if (e.solid && !v.hit.has(e.id) && dist(e.x, e.y, v.x, v.y) < 0.75 + e.radius) { v.hit.add(e.id); this.damageEnemy(e, WAVE, v.aim, true, 1); }
      if (v.t > WAVE_LIFE || this.map.blocked(v.x, v.y, 0.05)) this.waves.splice(i, 1);
    }
  }

  private stepShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.px = s.x; s.py = s.y; s.t += dt;
      s.x += Math.cos(s.aim) * s.speed * dt; s.y += Math.sin(s.aim) * s.speed * dt;
      // 튕겨낸 것은 쏜 놈에게 돌아간다
      const foe = s.mine ? this.enemies.find((e) => e.solid && dist(e.x, e.y, s.x, s.y) < 0.5 + e.radius) : undefined;
      if (foe) this.wound(foe, this.might(foe, 3), { angle: s.aim, push: 9, heavy: true, crit: true });
      const hit = s.mine ? !!foe : this.strikePlayer({ damage: s.damage, level: s.level, aim: s.aim, shot: s }, (x, y) => dist(x, y - 0.1, s.x, s.y) < 0.5);
      if ((hit && !(s.mine && !foe)) || s.t > s.life || this.map.blocked(s.x, s.y, 0.1)) { this.emit({ t: 'hit', x: s.x, y: s.y, angle: s.aim, heavy: false, what: 'straw' }); this.shots.splice(i, 1); }
    }
  }

  // ---- 하루의 끝과 시작 ----

  /** 시간이 다 됐거나 직접 나갈 때 */
  endDay() {
    if (this.over) return;
    this.over = true;
    this.loot.sweep();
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
    const goods = picks.sell ?? [], count: Record<string, number> = {};
    p.gold -= this.life.leave(p.gold, picks, goods.reduce((sum, id) => sum + this.loot.price(id, (count[id] = (count[id] ?? 0) + 1) - 1), 0));
    for (const id of goods) this.loot.sell(id);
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
    this.story.newDay(); this.field.newDay(); this.rival.place();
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
  /** 가게에서 산다. 바로 낀다 */
  buy(id: string) {
    const p = this.player, { price = 0 } = GEAR[id];
    if (p.gold < price || p.own.includes(id)) return false;
    p.gold -= price; p.own.push(id);
    this.loot.wear(id); this.sound('coins_many', p.x, p.y);
    this.message(`[「${id}」 획득]`, 'gain');
    return true;
  }
  /** 이야기가 쥐여 준다. 지금 것보다 세면 바로 낀다 */
  give(id: string) {
    const p = this.player;
    if (!p.own.includes(id)) p.own.push(id);
    if (GEAR[id].power > this.loot.force) this.loot.wear(id);
    this.message(`[「${id}」 획득]`, 'gain');
  }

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
    if (p.echo > 0 && (p.echo -= dt) <= 0) this.again();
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
        // 싸움이 없으면 걸음이 점점 빨라진다
        p.run = steer && power > 0.8 && p.calm > 2 && !this.inCombat ? Math.min(1, p.run + dt / RUN_UP) : Math.max(0, p.run - dt * 4);
        const s = p.flinch > 0 ? 0 : moveSpeed(p.stats) * (1 + this.loot.perk('speed')) * (1 + RUN * p.run) * (steer ? Math.max(0.35, power) : 0);
        if (steer) {
          vx += (input.x / Math.hypot(input.x, input.y)) * s; vy += (input.y / Math.hypot(input.x, input.y)) * s;
          p.face = dirOf(input.x, input.y, p.face);
        }
        break;
      }
      case 'attack': case 'release': {
        const s = p.swing, rate = this.pace, k = p.t * rate;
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
        this.rollOver();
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
      const k = (p.t * this.pace) / p.swing.time;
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
    for (const e of this.enemies) if (e.solid && e.state !== 'strike') away(e.x, e.y, PLAYER_R + e.radius * 0.8);
    return [x, y];
  }

  private targets(): Target[] {
    return [
      ...this.enemies.filter((e) => e.solid).map((enemy) => ({ x: enemy.x, y: enemy.y, r: enemy.radius, enemy })),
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

  private swingHits(s: Swing, charged: boolean, echo = false) {
    const p = this.player, { rank } = p, { loot } = this, last = !charged && p.combo === p.chain.length - 1;
    let dummy = false, crit = false;
    const cut: Enemy[] = [];
    const boost = (p.boost ? 2 : 1) * (p.counter ? (rank >= 7 ? 1.35 : 1) + loot.perk('counter') : 1), reach = (s.reach + (rank >= 3 ? 0.25 : 0)) * (1 + loot.perk('reach')), arc = s.arc * (rank >= 3 ? 1.2 : 1);
    if (p.counter || s.look === 'spin' || echo) this.emit({ t: 'sweep', x: p.x, y: p.y, angle: p.aim, round: s.look === 'spin' });
    if (!echo && ((p.counter && rank >= 5) || (last && (rank >= 8 || loot.perk('wave'))))) this.waves.push({ x: p.x, y: p.y, px: p.x, py: p.y, aim: p.aim, t: 0, hit: new Set() });
    for (const t of this.targets()) {
      const d = dist(p.x, p.y, t.x, t.y), a = Math.atan2(t.y - p.y, t.x - p.x);
      if (d > reach + t.r || (d > 0.5 && angleGap(a, p.aim) > arc / 2)) continue;
      const heavy = !!s.heavy;
      if (t.dummy) {
        if (echo) continue;
        dummy = true;
        t.dummy.sinceHit = 0; t.dummy.angle = p.aim;
        this.emit({ t: 'hit', x: t.x, y: t.y, angle: p.aim, heavy, what: 'straw' });
        this.sound('hit_dummy', t.x, t.y, heavy ? 1.2 : 1);
        this.countDummy(charged, t.dummy);
      } else if (t.rival) { if (echo) continue; dummy = true; this.emit({ t: 'hit', x: t.x, y: t.y, angle: a, heavy, what: 'flesh' }); this.sound('hoe_stone', t.x, t.y, 0.9); }
      else if (t.enemy) { cut.push(t.enemy); crit = this.damageEnemy(t.enemy, s, a, heavy, boost) || crit; }
    }
    if (!echo) p.onDummy = dummy && !cut.length;
    if (last && !echo && loot.perk('quake')) this.quake(loot.perk('quake'), cut);
    if (!dummy && !cut.length) return;
    if (cut.length) {
      this.cut.gain(FURY.hit * Math.min(3, cut.length));
      if (!echo && this.rng.next() < loot.perk('twice')) p.echo = 0.1;
      if (p.boost) p.boost = false;
    }
    // 길게 눌러 되풀이할 때는 멈춤을 줄여 오래 쳐도 지치지 않게 한다
    this.freeze = Math.max(this.freeze, dummy && p.auto ? 0.02 : s.stop + (crit ? 0.03 : 0));
    if (s.shake) this.emit({ t: 'shake', power: dummy && p.auto ? s.shake * 0.35 : s.shake });
  }
  /** 한 번 더 지나가는 칼 */
  private again() { const p = this.player; if (p.state === 'dead' || p.state === 'down') return; this.sound('swing', p.x, p.y, 0.9); this.swingHits({ ...p.chain[0], mult: 0.9, reach: 1.75, stop: 0.03 }, true, true); }
  /** 마지막 칼이 땅을 울린다. 이미 벤 놈은 또 안 맞는다 */
  private quake(mult: number, done: Enemy[]) {
    const p = this.player, r = 2.9, x = p.x + Math.cos(p.aim) * 0.9, y = p.y + Math.sin(p.aim) * 0.9;
    this.emit({ t: 'quake', x, y, r }); this.emit({ t: 'shake', power: 4 }); this.sound('hoe', x, y, 1.5);
    for (const e of this.enemies) if (e.solid && !done.includes(e) && dist(e.x, e.y, x, y) < r + e.radius) this.wound(e, this.might(e, mult), { angle: Math.atan2(e.y - y, e.x - x), push: 7, heavy: true });
  }
  /** 구르면서 지나간 놈을 벤다 */
  private rollOver() {
    const p = this.player, cut = this.loot.perk('roll');
    if (!cut) return;
    for (const e of this.enemies) if (e.solid && !p.rolled.has(e.id) && dist(e.x, e.y, p.x, p.y) < 0.75 + e.radius) { p.rolled.add(e.id); this.sound('swing', p.x, p.y); this.wound(e, this.might(e, cut), { angle: p.aim + 1.2, push: 5, heavy: true }); this.cut.gain(FURY.hit); }
  }

  /** 지금 이 놈을 mult 배로 때리면 얼마나 아픈지. 치명타는 따로 친다 */
  might(e: Enemy, mult: number) {
    const p = this.player, { loot } = this, [give] = levelGap(p.level, e.level);
    const more = (p.titles.includes(TITLE_DUMMY) ? 1.03 : 1) * (e.kind.boss && p.titles.includes(TITLE_BOAR) ? 1.03 : 1) * (e.crowned && p.titles.includes(TITLE_DUEL) ? 1.03 : 1) * (1 + this.fed('attack')) * (this.isTilled(p.x, p.y) ? this.work.power[0] : 1) * this.edge;
    const perks = (e.hp >= e.maxHp ? 1 + loot.perk('first') : 1) * (e.hp < e.maxHp * 0.35 ? 1 + loot.perk('finish') : 1) * (this.night ? 1 + loot.perk('night') : 1) * (e.broken ? BROKEN : 1);
    return attackPower(p.stats, loot.force) * mult * give * more * perks * this.rng.range(0.94, 1.06);
  }
  /** 칼로 벤 한 번. 검에 걸린 효과가 여기서 터진다 */
  private damageEnemy(e: Enemy, s: Pick<Swing, 'mult' | 'knock'>, angle: number, heavy: boolean, boost: number) {
    const p = this.player, { loot } = this, crit = this.rng.next() < Math.min(0.75, critRate(p.stats) + loot.perk('crit')), base = attackPower(p.stats, loot.force) * this.edge;
    this.practise();
    const chain = loot.perk('chain'), burn = loot.perk('burn'), chill = loot.perk('chill');
    if (burn) e.burn = { left: 3, tick: e.burn?.tick ?? 0.4, each: (base * burn) / 6 };
    if (chill) e.chill = Math.max(e.chill, chill);
    this.wound(e, this.might(e, s.mult * boost * (crit ? 1.5 : 1)), { angle, push: s.knock * 11, heavy, crit });
    if (chain && this.boltCd <= 0) this.leap(e, chain, base * 0.6);
    return crit;
  }
  /** 번개가 가까운 놈에게로 옮겨 간다 */
  private leap(from: Enemy, n: number, dmg: number) {
    this.boltCd = 0.32;
    const hit = new Set([from]); let at = from;
    for (let i = 0; i < n; i++) {
      const next = this.enemies.filter((e) => e.solid && !hit.has(e) && dist(e.x, e.y, at.x, at.y) < 3.4).sort((a, b) => dist(a.x, a.y, at.x, at.y) - dist(b.x, b.y, at.x, at.y))[0];
      if (!next) break;
      hit.add(next); this.emit({ t: 'bolt', from: [at.x, at.y], to: [next.x, next.y] });
      this.wound(next, dmg * this.rng.range(0.9, 1.1), { angle: Math.atan2(next.y - at.y, next.x - at.x), push: 3, how: 'bolt' });
      at = next;
    }
    if (hit.size > 1) this.sound('swing_heavy', from.x, from.y, 0.8);
  }
  /** 붙은 불이 탄다 */
  private smoulder(e: Enemy, dt: number) {
    const b = e.burn;
    if (!b || !e.alive) return;
    b.left -= dt; b.tick -= dt;
    if (b.tick <= 0) { b.tick = 0.5; if (e.solid) { this.emit({ t: 'flame', x: e.x, y: e.y }); this.wound(e, b.each, { angle: 0, how: 'fire' }); } }
    if (b.left <= 0) e.burn = undefined;
  }

  /** 피해가 실제로 들어간다. 검, 번개, 불, 한칼이 다 여기를 지난다 */
  wound(e: Enemy, raw: number, o: Wound) {
    if (!e.alive) return;
    const p = this.player, { loot } = this, how = o.how ?? 'blade', soft = how === 'fire' || how === 'bolt', loud = o.heavy || o.crit;
    // 결투하는 이방인은 겨누고 있을 때 칼을 막는다. 덤빈 직후와 무너졌을 때, 그리고 한칼은 못 막는다
    const held = !!e.kind.weapon && how === 'blade' && e.state === 'chase', dmg = Math.max(1, Math.round(raw * (held ? HELD : 1)));
    if (held) { if (e.sinceHit > 0.5) this.emit({ t: 'word', x: e.x, y: e.y - 1.9, text: '막음', color: '#c9d2dc' }); this.emit({ t: 'spark', x: e.x, y: e.y }); this.sound('hoe_stone', e.x, e.y, 0.8); e.cool = Math.max(0, e.cool - 0.12); }
    e.hp -= dmg; if (!soft) e.taken++;
    if (how !== 'fire') e.sinceHit = 0;
    if (o.push) { const push = o.push * e.light; e.kx = Math.cos(o.angle) * push; e.ky = Math.sin(o.angle) * push; }
    if (!soft) this.emit({ t: 'hit', x: e.x, y: e.y, angle: o.angle, heavy: !!loud, what: 'flesh' });
    this.emit({ t: 'number', x: e.x, y: e.y, value: dmg, kind: soft || how === 'cut' ? how : o.crit ? 'crit' : 'deal' });
    if (!soft && !held) this.sound(loud ? 'hit_heavy' : 'hit', e.x, e.y);
    if (e.hp <= 0) {
      e.hp = 0; e.to('dead');
      this.sound(e.kind.sound.die, e.x, e.y);
      if (e.nest >= 0) this.respawns.push({ nest: e.nest, left: NESTS[e.nest].back, post: NESTS[e.nest].posts ? [e.homeX, e.homeY] : undefined });
      if (!e.kind.weapon) { p.kills++; this.life.today.kills++; }
      if (how !== 'cut') this.cut.gain(e.crowned ? FURY.big : FURY.kill);
      const drain = loot.perk('drain');
      if (drain && p.hp > 0 && p.hp < this.maxHp) p.hp = Math.min(this.maxHp, p.hp + this.maxHp * drain);
      this.gainExp(Math.max(1, Math.round(e.kind.exp * e.level * (e.elite ? ELITE.exp : 1) * expGap(p.level, e.level))));
      if (!e.kind.weapon) this.gainGold(Math.round(this.rng.range(...e.kind.gold) * (e.elite ? ELITE.gold : 1) * (1 + loot.perk('gold'))), e.x, e.y, e.grand ? 'coins_many' : 'pickup');
      if (e.kind.loot && this.rng.next() < e.kind.loot[1] * (1 + p.stats.행운 * 0.005)) this.gainItem(e.kind.loot[0], this.rng.next() < loot.perk('haul') ? 2 : 1);
      loot.fall(e);
      if (e.kind.boss) this.felled(e);
      this.story.killed(e); this.field.killed(e);
    } else {
      if (how !== 'fire') this.sound(e.kind.sound.hurt, e.x, e.y, 0.7);
      if (e.state === 'drink' && !soft) { e.to('flinch', 0.4); this.emit({ t: 'word', x: e.x, y: e.y - 1.9, text: '끊었다', color: '#ffe27a' }); return; }
      if (soft && e.angry) return;
      if (e.light > 0.5 && e.state !== 'strike' && !e.under && !(e.state === 'flinch' && e.until - e.t > 0.4)) e.to('flinch', loud ? 0.42 : 0.28);
      else if (!e.angry && !this.story.leaving(e)) { e.to(e.kind.runs ? 'flee' : 'chase'); e.bored = e.blocked = 0; }
      alert(e, this);
    }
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
    this.emit({ t: 'card', small: `기본 공격 숙련 ${p.rank}단계`, big: m.name, note: m.note });
    this.sound('level_up', p.x, p.y, 0.8);
  }

  private felled(e: Enemy) {
    const p = this.player;
    this.freeze = 0.3; this.emit({ t: 'shake', power: 5 });
    this.message(`[「${e.kind.name}」를 쓰러뜨렸습니다.]`, 'gain');
    if (p.titles.includes(TITLE_BOAR)) return;
    // 최초 달성 보상 (5-9)
    this.gainTitle(TITLE_BOAR); this.life.bounty = 'due';
    p.points += 2; this.message('[최초 달성 보상으로 스탯 포인트 2를 받았습니다.]', 'gain');
    this.emit({ t: 'notice', text: `[월드 공지] 누군가 최초로 「${e.kind.name}」를 쓰러뜨렸습니다.`, after: '[드디어.]' });
    this.story.chat(BOAR_DOWN, 1.8, 4); this.rival.scooped();
  }

  private countDummy(charged: boolean, d: Dummy) {
    const p = this.player;
    if (charged) return; // 기본 공격만 센다 (8-1)
    this.work.repeat('dummy');
    // 박자에 맞춰 이은 칼은 두 번, 다섯 번 넘게 이어지면 세 번으로 친다. 크게 내려친 칼은 한 번 더 친다
    p.beats = p.onBeat ? p.beats + 1 : p.auto ? 0 : p.sinceSwing > 0.6 ? 0 : Math.max(0, p.beats - 2);
    const was = p.dummyHits;
    p.dummyHits += (p.onBeat ? (p.beats >= 5 ? 3 : 2) : 1) + (p.swing.heavy ? 1 : 0);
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
    p.wantRoll = 0; p.wantAttack = 0; p.kx = p.ky = 0; p.flinch = 0; p.echo = 0;
    p.rollFrom = [p.x, p.y]; p.rolled.clear();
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
          this.emit({ t: 'justDodge', x: p.x, y: p.y }); this.cut.gain(FURY.dodge);
        }
        return true;
      }
    }
    if (!hits(p.x, p.y)) return false;
    if (p.safe > 0) return true;
    if (this.canParry(by)) { this.parry(by); return true; }
    const guard = p.rank >= 6 && (p.state === 'attack' || p.state === 'release') && angleGap(p.aim, by.aim + Math.PI) < 1.3 ? 0.7 : 1;
    const [, take] = levelGap(p.level, by.level), soil = this.isTilled(p.x, p.y) ? this.work.power[1] : 1;
    const grit = p.hp < this.maxHp * 0.3 ? 1 - this.loot.perk('grit') : 1, hold = this.loot.perk('hold'), thorn = this.loot.perk('thorn');
    const dmg = Math.max(1, Math.round(taken(by.damage * take * soil * guard * grit * this.rng.range(0.92, 1.08), defense(p.stats) + this.loot.armor + this.fed('defense'))));
    p.hp -= dmg; p.safe = HURT_SAFE; p.calm = 0; p.boost = false; p.echo = 0;
    if (p.hp <= 0 && hold && this.holdCd <= 0) { p.hp = 1; p.safe = 2; this.holdCd = hold; this.emit({ t: 'charged', x: p.x, y: p.y }); this.emit({ t: 'word', x: p.x, y: p.y - 1.7, text: '버텼다', color: '#ffe27a' }); }
    if (thorn && p.hp > 0) for (const e of this.enemies) if (e.solid && dist(e.x, e.y, p.x, p.y) < 2.3 + e.radius) this.wound(e, this.might(e, thorn), { angle: Math.atan2(e.y - p.y, e.x - p.x), push: 9, heavy: true });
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
    return p.rank > 0 && p.state === 'attack' && p.sincePress <= PARRY * ((p.rank >= 9 ? 1.4 : 1) + this.loot.perk('parry')) && p.pressGap >= PARRY_GAP && angleGap(p.aim, by.aim + Math.PI) < 1.75;
  }
  private parry(by: Blow) {
    const p = this.player, { from, shot } = by, mend = this.loot.perk('mend');
    p.aim = by.aim + Math.PI; p.face = dirOf(Math.cos(p.aim), Math.sin(p.aim), p.face);
    this.emit({ t: 'parry', x: p.x + Math.cos(p.aim) * 0.7, y: p.y + Math.sin(p.aim) * 0.7, angle: p.aim });
    this.emit({ t: 'word', x: p.x, y: p.y - 1.7, text: '튕겨냄', color: '#9fe3ff' });
    this.emit({ t: 'shake', power: 4 });
    this.sound('hoe_stone', p.x, p.y, 1.8); this.sound('hit_heavy', p.x, p.y, 0.8);
    this.freeze = 0.13; this.slow = 0.35;
    p.safe = 0.5; p.calm = 0; p.kx = p.ky = 0; p.wantAttack = 0;
    p.parries++;
    this.cut.gain(FURY.parry);
    if (mend) { const heal = Math.round(this.maxHp * mend); if (p.hp < this.maxHp) this.emit({ t: 'number', x: p.x, y: p.y, value: heal, kind: 'heal' }); p.hp = Math.min(this.maxHp, p.hp + heal); }
    if (from) {
      from.kx = Math.cos(p.aim) * 7 * from.light; from.ky = Math.sin(p.aim) * 7 * from.light;
      from.chain = 9;
      if (from.fullGuard && --from.guard <= 0) {
        // 버티기가 다 깎였다. 무릎을 꿇은 동안이 때릴 때다
        from.to('stuck', from.kind.boss ? 3.4 : 2.8); from.broken = true;
        this.emit({ t: 'word', x: from.x, y: from.y - 1.6 - from.radius, text: '무너졌다', color: '#ffd23f', big: true }); this.emit({ t: 'shake', power: 6 }); this.sound(from.kind.weapon ? 'hurt' : 'boar_grunt', from.x, from.y, 0.9);
        this.freeze = 0.2; this.cut.gain(FURY.broken);
      } else if (from.kind.boss) from.to('stuck', 1.1); else from.to('flinch', from.fullGuard ? 0.75 : 1);
    }
    if (shot) { const to = shot.by?.solid ? Math.atan2(shot.by.y - shot.y, shot.by.x - shot.x) : shot.aim + Math.PI; Object.assign(shot, { mine: true, aim: to, speed: 13, t: 0, life: 1.1 }); }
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

  /** 가까운 정도. 보고 있는 쪽을 조금 가깝게 친다 */
  private lean(x: number, y: number) { const p = this.player; return dist(p.x, p.y, x, y) + angleGap(Math.atan2(y - p.y, x - p.x), Math.atan2(DIR_Y[p.face], DIR_X[p.face])) * 0.12; }
  /** 말을 걸 수 있는 가장 가까운 사람. 등지고 서 있어도 가까우면 말을 걸 수 있다 */
  get nearNpc(): Npc | undefined {
    const p = this.player;
    if (p.state !== 'move' || this.inCombat || this.over) return;
    let best: Npc | undefined, near = 9;
    for (const n of this.npcs) {
      if (n.gone || dist(p.x, p.y, n.x, n.y) > TALK) continue;
      const d = this.lean(n.x, n.y);
      if (d < near) { near = d; best = n; }
    }
    return best;
  }

  /** 손을 뻗으면 닿는 것. 상호작용 버튼이 이걸 따라 바뀐다 */
  get near(): { what: 'talk'; npc: Npc } | { what: 'look'; sight: Sight } | { what: 'hoe'; spot: HoeSpot } | { what: 'sow' | 'reap'; i: number } | undefined {
    const p = this.player, npc = this.nearNpc;
    if (this.story.stage === 'spar') return;
    if (p.state !== 'move' || this.inCombat || this.over) return;
    const sight = SIGHTS.find((o) => dist(o.x, o.y, p.x, p.y) < 1.5);
    if (npc && !(sight && this.lean(sight.x, sight.y) < this.lean(npc.x, npc.y))) return { what: 'talk', npc };
    const spot = this.farm.spot(p.x, p.y), bed = this.farm.bed(p.x, p.y, this.clock.day);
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
