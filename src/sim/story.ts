import { NESTS } from '../content/borimok';
import { CHAT, type Talk } from '../content/chat';
import { ANSWERS, CURIOUS, GUARD, LINES, NEED, TRAINING, WATCH } from '../content/opening';
import type { Act } from '../content/enemies';
import { FORGE } from '../content/gear';
import { TITLE_BOAR, TITLE_DUMMY } from '../content/titles';
import { BOUNTY } from '../content/npcs';
import { dirOf, dist } from '../core/math';
import { SESSION } from './clock';
import { FULL } from './cut';
import { Enemy } from './enemy';
import { A_DAY } from './farm';
import type { Npc } from './npc';
import { MASTERY } from './player';
import type { Line, Speech } from './speech';
import { needExp } from './stats';
import type { Dummy, World } from './world';

/**
 * 시작 이야기의 마디. none 은 이야기가 없는 판(규칙 시험), after 는 다 지난 판.
 * land 접속 → raid 남문 습격 → saved 브람 → bram 말 걸기 → train 300번 → offer 전직 → gift → spar 튕겨내기 → return 되갚기 → won → after
 */
export type Stage = 'none' | 'land' | 'raid' | 'saved' | 'bram' | 'train' | 'offer' | 'gift' | 'spar' | 'return' | 'won' | 'after';
/** 화면에 늘 떠 있는 할 일 */
export interface Goal { text: string; note?: string; at?: [number, number]; /** 0~1 */ done?: number; /** 지금 가지 않으면 놓치는 일 */ hot?: boolean }
/** 바닥에 붉게 까는 예고. 브람이 칠 때 쓴다 */
export interface Warn { x: number; y: number; t: number; aim: number; act: Act }

const GATE: [number, number] = [30.5, 40], SPAR: Act = { windup: 0.85, strike: 0.2, lunge: 0.5, reach: 1.5, shape: 'lane', mult: 1 }, SPAR_NEED = 3;
/** 되갚을 때 한꺼번에 들어오는 수 */
const WAVES = [4, 5];
const FANG = '이빨 자국 난 장검', GIFT = '이 빠진 장검';
/** 허수아비를 다 치면 해가 기운다 */
const DUSK = 575;

export class Story {
  stage: Stage = 'none';
  /** 마지막에 유저에게 뭐라고 둘러댔는지. 게시판과 채팅이 이걸 안다 */
  told = '';
  /** 재료를 팔아 본 적이 있는지 */
  sold = false;
  /** 카메라가 주인공 대신 비출 자리 */
  focus?: [number, number];
  /** 지금 공격을 누르라고 알려 주는지 */
  now = false;
  /** 이 단추를 누를 때까지 세상이 멈춘다 */
  frozen: '' | 'attack' | 'cut' = '';
  /** 한칼을 가르치느라 멈춰 세운 우두머리. 첫 한칼은 이놈을 벤다 */
  mark?: Enemy;
  /** 한칼을 가르쳤는지 */
  taught = false;
  warn?: Warn;
  /** 쓰러졌다 일어난 횟수 */
  fell = 0;
  /** 첫 습격에서 졌는지 */
  lost = true;
  /** 허수아비를 치기 시작한 시각과 그때까지 친 횟수. 300번에 해가 지도록 시간을 당긴다 */
  private noon = { t: 0, n: 0 };
  private t = 0;
  private pack: Enemy[] = [];
  private wave = 0;
  private met = 0;
  private round = 0; private rounds = 0;
  private later: { t: number; f: () => void }[] = [];
  private feed: { t: number; who: string; text: string }[] = [];
  private hush = 14;
  private heard = new Set<Talk>();

  constructor(private w: World) {}

  private npc(id: string) { return this.w.npcs.find((n) => n.def.id === id)!; }
  soon(t: number, f: () => void) { this.later.push({ t, f }); }
  private bark(npc: string, text: string) { this.w.emit({ t: 'bark', npc, text }); }
  private to(stage: Stage) { this.stage = stage; this.t = 0; }
  private get live() { return this.pack.filter((e) => e.alive); }
  /** 이야기가 몸을 붙들고 있는지 */
  get busy() { return this.stage === 'raid' || this.stage === 'saved' || this.stage === 'spar' || this.stage === 'return' || this.stage === 'won' || this.w.rival.busy; }

  /** 새로 만든 캐릭터가 광장에 내려섰다 */
  begin() { this.to('land'); }
  /** 불러왔거나 하루가 지났을 때. 도중에 끊긴 장면은 그 마디의 처음부터 다시 한다 */
  resume() {
    const { w } = this, p = w.player;
    this.later = []; this.pack = []; this.feed = []; this.focus = this.warn = this.mark = undefined; this.now = false; this.frozen = '';
    for (const n of w.npcs) { n.hold = false; n.errand = n.blade = undefined; n.swing = -1; }
    if (this.stage === 'raid' || this.stage === 'saved') this.to('land');
    else if (this.stage === 'spar') this.to('gift');
    else if (this.stage === 'won') this.to(p.own.includes(FANG) ? 'after' : 'return');
    if (this.stage === 'return') this.comeBack();
    if (this.stage === 'train') this.noon = { t: w.clock.t, n: p.dummyHits };
    if (this.stage === 'none' || (p.job === '만묘농' && this.stage !== 'after')) this.to(p.job === '무직' ? 'bram' : 'after');
  }
  newDay() { if (this.stage !== 'none') this.resume(); }

  /** 허수아비를 칠수록 손이 빨라진다 */
  get haste() { return this.stage === 'train' ? 1 + Math.min(1, this.w.player.dummyHits / NEED) * 0.5 : 1; }

  /** 접속 시간이 흐르는 빠르기. 허수아비를 치는 동안은 하루가 휙휙 지나간다. 싸움 도중에 접속이 끊기지는 않는다 */
  get rate() {
    if (this.busy && this.w.clock.t > SESSION - 40) return 0;
    if (this.stage !== 'train') return 1;
    const { t, n } = this.noon, want = t + (DUSK - t) * Math.min(1, (this.w.player.dummyHits - n) / Math.max(1, NEED - n));
    return Math.max(1, (want - this.w.clock.t) * 2);
  }

  learn(id: string) {
    const { lore } = this.w.life;
    if (lore.includes(id)) return;
    lore.push(id); this.w.emit({ t: 'lore', id });
  }

  // ---- 채팅 ----

  chat(lines: readonly [string, string][], gap = 1.9, wait = 0.4) { let t = Math.max(wait, this.feed.length ? this.feed[this.feed.length - 1].t + gap : 0); for (const [who, text] of lines) { this.feed.push({ t, who, text }); t += gap * (0.7 + text.length * 0.02); } this.hush = 14; }
  private stepChat(dt: number) {
    for (const f of this.feed) f.t -= dt;
    while (this.feed.length && this.feed[0].t <= 0) { const { who, text } = this.feed.shift()!; this.w.emit({ t: 'chat', who, text }); }
    if (this.feed.length || this.stage === 'none' || this.stage === 'raid' || this.stage === 'saved' || (this.hush -= dt) > 0) return;
    const open = CHAT.filter((c) => !this.heard.has(c) && (!c.when || c.when(this.w)));
    if (!open.length) { this.heard.clear(); return; }
    // 뒤에 나온 사건에 대한 말일수록 먼저 나온다
    const hot = open.filter((c) => c.when), c = this.w.rng.pick(hot.length && this.w.rng.next() < 0.5 ? hot : open);
    this.heard.add(c); this.chat(c.lines); this.hush = this.w.rng.range(16, 28);
    if (c.lore) { const { lore } = c; this.soon(4, () => this.learn(lore)); }
  }

  // ---- 걸음마다 ----

  /** real 은 느려지지 않은 시간. 구경꾼과 채팅은 이걸 따른다 */
  step(real: number, dt: number) {
    this.stepChat(real);
    for (const s of this.later) s.t -= dt;
    const due = this.later.filter((s) => s.t <= 0);
    if (due.length) { this.later = this.later.filter((s) => s.t > 0); for (const s of due) s.f(); }
    this.t += dt;
    const p = this.w.player;
    switch (this.stage) {
      case 'land': if ((p.y > 32.5 && p.y < 44 && Math.abs(p.x - 30.5) < 9) || this.t > 24) this.raid(); break;
      case 'raid': {
        if (this.live.some((e) => dist(e.x, e.y, p.x, p.y) < 3)) this.met += dt;
        if (p.state === 'down' || p.hp < this.w.maxHp * 0.35 || !this.live.length || this.met > 20 || this.t > 34) this.rescue();
        break;
      }
      case 'spar': this.stepSpar(dt); break;
      case 'return':
        if (this.wave === 0 && p.y > 29 && Math.abs(p.x - 30.5) < 12) this.next();
        else if (this.wave > 0 && this.wave <= WAVES.length && this.live.length <= 1) this.next();
        this.teach();
        break;
    }
  }

  // ---- 남문 습격 ----

  /** 들개를 남문에 풀어 놓는다. 광장까지는 쫓아온다 */
  private loose(n: number, y: number, hp: number, kind = 'stray_dog', level = 5) {
    for (let i = 0; i < n; i++) {
      const x = 30.5 + (i - (n - 1) / 2) * 1.15, e = new Enemy(9000 + this.pack.length, kind, level, x, y + (i % 2) * 0.9);
      if (hp) e.hp = e.maxHp = hp;
      e.homeX = 30.5 + (i % 3) - 1; e.homeY = 36 + (i % 2);
      this.pack.push(e); this.w.enemies.push(e);
      e.to('chase'); e.cool = 0.5 + i * 0.35;
    }
  }
  private raid() {
    const { w } = this;
    this.to('raid'); this.pack = []; this.met = 0;
    this.loose(3, 46.6, 0, 'stray_dog', 6);
    w.message('[돌발 퀘스트 「남문으로 들어온 들개 떼」]', 'warn');
    w.sound('dog_bark', 30.5, 40, 1.6);
    this.bark('guard_e', '들개다! 문 닫아!'); this.bark('u_walk2', '뛰어요 뛰어'); this.soon(1.1, () => this.bark('u_walk1', '으악 저 포션 없는데!'));
    this.flee('u_walk1', 27.5, 23.4); this.flee('u_walk2', 33.4, 22.4);
  }
  private flee(id: string, x: number, y: number, pace = 4.6) { const n = this.npc(id); n.hold = true; this.send(n, x, y, pace); }
  /** 구경을 마치고 하던 일로 돌아간다 */
  release(n: Npc) { n.hold = false; n.step = n.t = 0; if (!n.def.routine) this.send(n, ...n.def.at, 2.4, () => { n.face = n.def.face; }); }
  send(n: Npc, x: number, y: number, pace?: number, then: () => void = () => {}) { n.errand = { trail: this.w.map.path(n.x, n.y, x, y), then, pace }; }

  /** 브람이 끼어들어 한칼에 끝낸다. 앞으로 될 수 있는 모습을 먼저 보여 준다 */
  private rescue() {
    const { w } = this, p = w.player, b = this.npc('bram'), won = !this.live.length, dogs = this.live;
    this.lost = !won;
    this.to('saved');
    if (p.state !== 'down') { w.work.stop(); w.enter('talk'); }
    p.kx = p.ky = 0;
    for (const e of dogs) { e.to('flinch', 9); e.kx = e.ky = 0; }
    const mid = dogs[0] ?? p, [bx, by] = w.map.push(mid.x + (mid.x >= p.x ? 1.1 : -1.1), mid.y + 0.2, 0.3), side = bx > p.x ? 1 : -1, from: [number, number] = [bx + side * 6.5, by - 1.2];
    b.errand = undefined; b.hold = true; b.talking = false; b.blade = 'sword_iron';
    this.focus = [(p.x + bx) / 2, (p.y + by) / 2 - 0.7];
    let t = 0, cut = false;
    const run = () => {
      if (this.stage !== 'saved') return;
      t += 1 / 60;
      const k = Math.min(1, Math.max(0, (t - 0.25) / 0.32)), q = 1 - (1 - k) ** 2;
      b.px = b.x; b.py = b.y; b.x = from[0] + (bx - from[0]) * q; b.y = from[1] + (by - from[1]) * q;
      b.moving = k < 1; b.walked += 0.12; b.face = dirOf(k < 1 ? -side : mid.x - bx || -side, 0, b.face);
      if (k > 0 && k < 1 && Math.floor(t * 30) % 2) w.emit({ t: 'dust', x: b.x, y: b.y, angle: side > 0 ? 0 : Math.PI, count: 2 });
      b.swing = !won && t > 0.5 && t < 0.95 ? (t - 0.5) / 0.45 : -1;
      if (!won && !cut && t > 0.66) {
        cut = true;
        const a = Math.atan2(p.y - by, p.x - bx);
        w.emit({ t: 'sweep', x: bx, y: by, angle: a, round: true }); w.emit({ t: 'shake', power: 7 });
        w.sound('swing_heavy', bx, by, 1.4); w.sound('hit_heavy', bx, by, 1.3);
        for (const e of dogs) {
          const g = Math.atan2(e.y - by, e.x - bx);
          e.hp = 0; e.to('dead'); e.sinceHit = 0; e.kx = Math.cos(g) * 15; e.ky = Math.sin(g) * 15;
          w.emit({ t: 'hit', x: e.x, y: e.y, angle: g, heavy: true, what: 'flesh' }); w.emit({ t: 'number', x: e.x, y: e.y, value: Math.round(w.rng.range(1180, 1390)), kind: 'crit' });
        }
        w.sound('dog_hurt', bx, by); w.freeze = 0.4; w.slow = 0.7;
      }
      if (t < (won ? 1.1 : 2.3)) this.later.push({ t: 1e-9, f: run }); else { b.swing = -1; w.emit({ t: 'speech', npc: 'bram' }); }
    };
    run();
  }
  private afterRescue(won: boolean) {
    const { w } = this, p = w.player, b = this.npc('bram');
    this.focus = undefined; this.to('bram');
    p.hp = Math.max(p.hp, Math.round(w.maxHp * 0.6));
    b.blade = undefined; b.hold = false; this.send(b, ...b.def.at, 3.2, () => { b.face = b.def.face; });
    if (won) w.message('[돌발 퀘스트를 완료했습니다.]', 'gain'); else w.message('[돌발 퀘스트에 실패했습니다.]', 'warn');
    this.soon(6, () => { for (const id of ['u_walk1', 'u_walk2']) this.release(this.npc(id)); });
    this.soon(0.8, () => this.bark('u_walk2', won ? '방금 목검 아니었어요?' : '와 죽는 줄'));
    this.soon(2.6, () => this.bark('u_walk1', won ? '대박. 저도 저렇게 하고 싶다' : '괜찮으세요? 포션 드릴까요?'));
    this.chat([['무과금전사', '남문에 들개 들어왔다면서요'], ['새벽반장', won ? '목검 든 분이 혼자 다 잡았어요' : '훈련장 할아버지가 한 번에 다 잡음'], ['무과금전사', '헐']], 2, 5);
    this.learn('bram');
  }

  // ---- 허수아비 300번 ----

  hitDummy(was: number, now: number, d: Dummy) {
    const { w } = this, p = w.player;
    if (this.stage === 'train') for (const b of TRAINING) {
      if (was >= b.at || now < b.at) continue;
      if (b.bark) this.bark(...b.bark);
      if (b.message) w.message(b.message);
      if (b.chat) this.chat(b.chat);
      if (b.power) { p.stats.힘++; w.message('[힘이 1 올랐습니다.]'); }
      if (b.title) { w.gainTitle(TITLE_DUMMY); w.emit({ t: 'straw', x: d.x, y: d.y, count: 24 }); }
      // 구경하러 왔다가 간다
      if (b.come) for (const [id, x, y] of [['u_board', 40.7, 39.5], ['u_walk1', 41.6, 40.1]] as const) this.flee(id, x, y, 4.4);
      if (b.leave) for (const id of ['u_board', 'u_walk1']) this.release(this.npc(id));
      if (b.leave) { const u = this.npc('u_dummy'); u.hold = true; this.send(u, 29.6, 30.4, 2.6); }
    }
    if (now >= NEED && p.job === '무직' && (this.stage === 'train' || this.stage === 'bram' || this.stage === 'none')) this.breaks(d);
  }
  /** 허수아비가 먼저 쪼개진다 */
  private breaks(d: Dummy) {
    const { w } = this, p = w.player, b = this.npc('bram');
    d.broken = true; d.sinceHit = 0;
    this.to('offer');
    w.freeze = 0.35; w.slow = 0.6; p.auto = false; p.onDummy = false;
    w.emit({ t: 'shake', power: 7 }); w.emit({ t: 'straw', x: d.x, y: d.y - 0.2, count: 60 }); w.emit({ t: 'sweep', x: p.x, y: p.y, angle: p.aim });
    w.sound('dummy_break', d.x, d.y, 1.6); w.sound('hit_heavy', d.x, d.y);
    this.soon(0.5, () => { if (p.state === 'dead') return; w.work.stop(); w.enter('talk'); p.face = dirOf(b.x - p.x, b.y - p.y, p.face); });
    this.soon(0.9, () => {
      let told = false;
      const speak = () => { if (told || this.stage !== 'offer') return; told = true; w.emit({ t: 'speech', npc: 'bram' }); };
      b.hold = true; this.send(b, ...this.beside(b), 2.6, speak); this.soon(4.5, speak);
    });
  }
  /** 주인공 옆에 설 자리 */
  beside(n: Npc, gap = 1.35): [number, number] {
    const p = this.w.player, a = Math.atan2(n.y - p.y, n.x - p.x);
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, 3.1]) { const x = p.x + Math.cos(a + turn) * gap, y = p.y + Math.sin(a + turn) * gap; if (!this.w.map.blocked(x, y, 0.3) && !this.w.dummies.some((d) => dist(d.x, d.y, x, y) < 0.9)) return [x, y]; }
    return [n.x, n.y];
  }

  private offer(lines: Line[]): Speech {
    return { lines, choices: [{ label: '배우겠습니다', pick: (): Speech => ({
      system: true,
      lines: ['[직업 「무초검」을 배울 수 있습니다.]', '[따로 배우는 스킬이 없습니다. 대신 싸울수록 기본 공격이 강해집니다.]', '[직업은 한 번 정하면 바꿀 수 없습니다.]'],
      choices: [{ label: '배운다', pick: () => this.become() }, { label: '나중에 정한다', pick: () => {} }],
    }) }, { label: '생각해 보겠습니다', pick: () => {} }] };
  }
  /** 직업이 생긴 날. 요란하게 알리지 않는다. 배운 사람과 가르친 사람만 안다 */
  private settle(lore: string) {
    const { w } = this, p = w.player;
    w.life.jobDay = w.clock.day;
    w.emit({ t: 'levelUp', x: p.x, y: p.y }); w.sound('level_up', p.x, p.y, 1.2);
    this.learn(lore);
  }
  farmer() { this.settle('manmyo'); if (this.stage !== 'none') this.to('after'); }
  private become() {
    const { w } = this, p = w.player;
    if (p.job !== '무직') return;
    p.job = '무초검'; p.grade = 0; p.mastery = 0; p.hp = w.maxHp;
    this.settle('muchogeom');
    w.message('[직업 「무초검」을 얻었습니다.]', 'gain');
    this.to('gift');
    // 밀린 경험치가 한꺼번에 들어온다
    if (p.level < 5) { let n = -p.exp; for (let lv = p.level; lv < 5; lv++) n += needExp(lv); this.soon(1.6, () => w.gainExp(n)); }
    this.soon(3.6, () => { if (this.stage === 'gift') w.emit({ t: 'speech', npc: 'bram' }); });
  }

  // ---- 튕겨내기 연습 ----

  private spar() {
    const { w } = this, b = this.npc('bram');
    this.to('spar'); this.round = this.rounds = 0; b.hold = true; b.blade = 'sword_wood'; // 제 칼은 방금 줬다
    if (!w.player.own.includes(GIFT)) w.give(GIFT);
  }
  private stepSpar(dt: number) {
    const { w } = this, p = w.player, b = this.npc('bram'), d = dist(b.x, b.y, p.x, p.y), v = this.warn;
    this.now = false;
    if (this.round >= SPAR_NEED) return;
    if (!v) {
      if (d > 7) { if (this.t > 5) { this.t = 0; this.bark('bram', '어디 가. 이리 와.'); } return; }
      if (d > 1.9) { if (!b.errand && p.state === 'move') this.send(b, ...this.beside(b), 3); return; }
      if (this.t > 1.1 && !b.errand && (p.state === 'move' || p.state === 'attack')) {
        this.rounds++; this.warn = { x: b.x, y: b.y, t: 0, aim: Math.atan2(p.y - b.y, p.x - b.x), act: SPAR };
        w.sound('draw', b.x, b.y);
      }
      return;
    }
    v.t += dt; b.errand = undefined;
    if (v.t < SPAR.windup * 0.6) v.aim = Math.atan2(p.y - b.y, p.x - b.x);
    b.face = dirOf(Math.cos(v.aim), Math.sin(v.aim), b.face);
    b.swing = v.t < SPAR.windup ? Math.min(0.3, v.t * 0.5) : 0.35 + ((v.t - SPAR.windup) / SPAR.strike) * 0.6;
    const left = SPAR.windup - v.t;
    this.now = left < 0.24 && left > -SPAR.strike;
    // 첫 번은 누를 때까지 세상이 기다려 준다
    if (this.round === 0 && left < 0.12 && left + dt >= 0.12 && p.state !== 'roll' && d < 2.3) this.frozen = 'attack';
    if (left <= 0) {
      const hit = w.strikePlayer({ damage: 6, level: p.level, aim: v.aim }, (x, y) => dist(x, y, b.x, b.y) < 2.2);
      if (hit || v.t >= SPAR.windup + SPAR.strike) {
        if (this.warn) { this.bark('bram', p.pressGap < 0.3 && p.sincePress < 0.6 ? '마구 누르지 마라. 기다렸다가 한 번.' : p.sincePress < 0.7 ? '너무 빨라. 더 기다려.' : '늦었다. 다시.'); p.hp = Math.max(p.hp, 20); }
        this.warn = undefined; this.now = false; this.t = 0; b.swing = -1;
      }
    }
  }
  /** 첫 연습에서는 눌렀으면 튕긴 것으로 쳐준다 */
  get sure() { return this.stage === 'spar' && this.round === 0; }
  /** 브람도 칼을 겨눌 상대로 친다 */
  get rival() { return this.stage === 'spar' ? this.npc('bram') : undefined; }
  parried() {
    const { w } = this;
    if (this.stage !== 'spar' || !this.warn) return;
    this.warn = undefined; this.now = false; this.t = -0.5; this.npc('bram').swing = -1; this.round++;
    w.message(`[튕겨내기 ${this.round} / ${SPAR_NEED}]`, 'gain');
    if (this.round < SPAR_NEED) { this.soon(0.6, () => this.bark('bram', this.round === 1 ? '좋아. 이번엔 제대로 친다.' : '한 번 더.')); return; }
    this.soon(1.2, () => { if (this.stage === 'spar') w.emit({ t: 'speech', npc: 'bram' }); });
  }

  // ---- 되갚기 ----

  private comeBack() {
    const { w } = this;
    this.to('return'); this.taught = false; this.wave = 0; this.pack = []; this.fell = 0; this.npc('bram').hold = false; this.npc('bram').blade = undefined;
    w.message('[돌발 퀘스트 「돌아온 들개 떼」]', 'warn');
    w.sound('dog_bark', w.player.x, w.player.y, 1.2);
    this.bark('guard_e', '들개다! 아침보다 많다!');
    for (const [id, x, y] of [['u_walk1', 27.3, 34.4], ['u_walk2', 33.8, 34.6], ['u_board', 33.2, 33.5]] as const) this.flee(id, x, y, 4.6);
    const b = this.npc('bram'); b.hold = true; this.soon(2, () => this.send(b, 34.8, 35.6, 3));
  }
  private next() {
    const { w } = this, i = this.wave++, line = (k: number) => { const s = WATCH[k]; if (s) this.bark(...s); };
    if (i < WAVES.length) {
      this.loose(WAVES[i], i ? 45.8 : 42.6, i ? 62 : 54);
      this.soon(1.4, () => line(i * 2)); this.soon(6.5, () => line(i * 2 + 1));
      return;
    }
    // 우두머리가 들어오는 것은 잠깐 멈춰 보여 준다
    this.soon(0.8, () => {
      if (this.stage !== 'return') return;
      this.loose(1, 46.8, 0, 'dog_chief', 6);
      const chief = this.pack[this.pack.length - 1], p = w.player;
      chief.homeX = 30.5; chief.homeY = 40.4; chief.to('return', 9);
      if (p.state !== 'down') w.enter('talk');
      this.focus = [30.5, 39.4]; w.sound('dog_bark', 30.5, 41, 1.8); w.sound('rat_king_roar', 30.5, 41, 0.7); w.emit({ t: 'shake', power: 5 });
      w.emit({ t: 'card', small: 'Lv.6 들개 우두머리', big: '회색 목덜미', note: '' });
      this.soon(1.9, () => { this.focus = undefined; if (p.state === 'talk') w.enter('move'); chief.to('chase'); this.loose(2, 46, 62); line(4); });
      this.soon(9, () => line(5));
    });
  }
  /** 우두머리가 비틀거리면 기세가 다 찬다. 한칼을 써 본 적이 없으면 누를 때까지 멈춰 기다린다 */
  private teach() {
    const { w } = this, p = w.player, e = this.live.find((o) => o.kind.chief);
    if (!e || this.taught || !(e.broken || e.hp < e.maxHp * 0.45) || dist(e.x, e.y, p.x, p.y) > 5 || !['move', 'attack', 'charge', 'release'].includes(p.state)) return;
    this.taught = true; p.fury = FULL;
    w.emit({ t: 'ready', x: p.x, y: p.y }); w.sound('draw', p.x, p.y, 1.2);
    this.bark('bram', '지금이다! 한 번에 베어라!');
    if (w.cut.used) return;
    this.mark = e; this.frozen = 'cut';
  }
  /** 가르치기 전에는 기세가 여기까지만 찬다. 처음 다 차는 순간이 우두머리 앞이게 한다 */
  get brim() { return this.stage === 'return' && !this.taught ? 88 : FULL; }
  killed(e: Enemy) {
    if (e === this.mark) this.mark = undefined;
    if (e.kind.boss) this.learn('boar');
    if (this.stage !== 'return' || !e.kind.chief) return;
    const { w } = this, p = w.player;
    this.to('won');
    w.freeze = 0.45; w.slow = 0.9; w.emit({ t: 'shake', power: 7 }); this.bark('bram', '그렇지!');
    // 남은 놈들은 꼬리를 내리고 나간다
    for (const o of this.live) { o.homeX = 30.5; o.homeY = 52; o.to('return', 5); }
    this.soon(3, () => { w.enemies = w.enemies.filter((o) => !this.pack.includes(o) || !o.alive); });
    w.message('[돌발 퀘스트를 완료했습니다.]', 'gain');
    for (const id of ['u_walk1', 'u_walk2', 'u_board']) this.soon(1 + w.rng.next(), () => this.bark(id, w.rng.pick(['와', '와 잡았다', '대박', '헐', 'ㄷㄷ'])));
    this.soon(1.8, () => { w.give(FANG); w.emit({ t: 'item', id: FANG }); });
    this.soon(2.4, () => {
      const g = this.npc('guard_w'); p.hp = Math.max(p.hp, w.maxHp * 0.5);
      g.hold = true;
      let told = false; const speak = () => { if (!told && this.stage === 'won') { told = true; w.emit({ t: 'speech', npc: 'guard_w' }); } };
      this.send(g, ...this.beside(g), 3.4, speak); this.soon(5, speak);
    });
  }
  /** 우두머리를 잃고 달아나는 놈인지. 맞아도 돌아서지 않는다 */
  leaving(e: Enemy) { return this.stage === 'won' && this.pack.includes(e); }
  /** HP가 바닥났을 때 이야기가 받아 주는지. 받아 주면 죽지 않고 주저앉는다 */
  falls() {
    if (this.w.rival.bout) { this.w.rival.fell(); return true; }
    if (this.stage === 'raid' || this.stage === 'spar') return true;
    if (this.stage !== 'return') return false;
    const { w } = this, p = w.player;
    this.fell++;
    this.soon(1.5, () => {
      if (p.state !== 'down') return;
      this.bark('bram', this.fell === 1 ? '일어나! 아직 안 끝났다!' : this.fell === 2 ? '괜찮다. 다시 해 봐!' : '튕겨내기를 써라!');
      w.enter('move'); p.hp = Math.round(w.maxHp * 0.7); p.safe = 2;
      w.emit({ t: 'charged', x: p.x, y: p.y });
    });
    return true;
  }

  // ---- 말 걸기 ----

  /** 이야기가 맡은 대사. 없으면 그 사람의 평소 대사가 나온다 */
  talk(n: Npc): Speech | undefined {
    const { w } = this, p = w.player, duel = w.rival.talk(n);
    if (duel) return duel;
    if (n.def.id === 'guard_w' && this.stage === 'won') return { lines: this.lost ? GUARD : [GUARD[0], ...GUARD.slice(2)], end: () => {
      w.gainGold(1500, p.x, p.y, 'coins_many');
      w.message(`[1,500G를 받았습니다. 오늘 시세로 ${w.life.worth(1500, w.clock.day).toLocaleString()}원입니다.]`, 'gain'); for (const id of ['dogs', 'boar', 'gold']) this.learn(id);
      n.hold = false; this.send(n, ...n.def.at, 2.6, () => { n.face = n.def.face; });
      const u = this.npc('u_walk1');
      let told = false; const speak = () => { if (!told && this.stage === 'won') { told = true; w.emit({ t: 'speech', npc: 'u_walk1' }); } };
      this.soon(1, () => { this.send(u, ...this.beside(u), 3.6, speak); this.soon(6, speak); });
    } };
    if (n.def.id === 'u_walk1' && this.stage === 'won') return { lines: CURIOUS, choices: ANSWERS.map((a) => ({ label: a.label, pick: (): Speech => ({ lines: a.reply, end: () => {
      this.told = a.tag; this.to('after');
      for (const o of w.npcs) if (o.def.id !== 'bram' && o.hold) this.release(o);
      const b = this.npc('bram'); b.hold = false; this.bark('bram', '잘했다. 내일도 나와라.'); this.soon(1.5, () => this.send(b, ...b.def.at, 2.6, () => { b.face = b.def.face; }));
    } }) })) };
    if (n.def.id !== 'bram') return;
    switch (this.stage) {
      case 'saved': return { lines: this.lost ? LINES.lost : LINES.won, end: () => this.afterRescue(!this.lost) };
      case 'none': case 'bram':
        if (p.job !== '무직') return;
        if (p.dummyHits >= NEED) { this.to('offer'); return this.offer(LINES.done); }
        if (this.stage === 'none') return;
        return { lines: LINES.ask, choices: [{ label: '300번이나요?', pick: (): Speech => ({ lines: LINES.why, choices: this.yesno() }) }, ...this.yesno()] };
      case 'offer': return p.job === '무직' ? this.offer(n.tags.has('물어봄') ? LINES.again : (n.tags.add('물어봄'), LINES.done)) : undefined;
      case 'gift': return { lines: LINES.gift, end: () => this.spar() };
      case 'spar': return this.round >= SPAR_NEED ? { lines: LINES.enough, end: () => this.comeBack() } : { lines: LINES.spar, end: () => { this.t = 0; } };
      case 'return': case 'won': return { lines: ['지금 나랑 얘기할 때냐! 저쪽부터 막아!'] };
    }
  }
  private yesno() {
    const { w } = this;
    return [{ label: '하겠습니다', pick: (): Speech => {
      this.to('train'); this.noon = { t: w.clock.t, n: w.player.dummyHits }; w.message('[퀘스트 「허수아비 300번 치기」를 받았습니다.]', 'gain');
      this.soon(1.5, () => w.message('[공격을 누르고 있으면 계속 칩니다. 박자에 맞춰 누르면 2번으로 셉니다.]'));
      return { lines: LINES.go };
    } }, { label: '안 합니다', pick: (): Speech => ({ lines: LINES.no }) }];
  }

  // ---- 할 일 ----

  get goal(): Goal | undefined {
    const { w } = this, p = w.player, { farm } = w, where = (id: string): [number, number] => { const n = this.npc(id); return [n.x, n.y]; };
    switch (this.stage) {
      case 'land': return { text: '남문으로 내려가 보기', at: [30.5, 37] };
      case 'raid': return { text: '들개 막기', note: '공격으로 베고 구르기로 피한다' };
      case 'saved': case 'won': return undefined;
      case 'bram': return { text: '브람에게 말 걸기', note: '남문 옆 훈련장', at: where('bram') };
      case 'train': { const d = w.dummies.reduce((a, b) => (dist(a.x, a.y, p.x, p.y) < dist(b.x, b.y, p.x, p.y) ? a : b)); return { text: `허수아비 ${Math.min(NEED, p.dummyHits)} / ${NEED}`, note: '남문 옆 훈련장', at: [d.x, d.y], done: p.dummyHits / NEED }; }
      case 'offer': return p.state === 'talk' ? undefined : { text: '브람에게 대답하기', at: where('bram') };
      case 'gift': return { text: '브람과 이야기하기', at: where('bram') };
      case 'spar': return { text: `튕겨내기 ${this.round} / ${SPAR_NEED}`, note: '붉은 자리가 다 찰 때 공격', at: this.warn ? undefined : where('bram'), done: this.round / SPAR_NEED };
      case 'return': return { text: '돌아온 들개 떼 막기', note: this.live.length ? `남은 들개 ${this.live.length}` : undefined, at: this.wave ? this.nearest : GATE };
    }
    // 들판에서 벌어지는 일이 있으면 그게 먼저다
    const affair = this.stage === 'after' ? w.rival.goal ?? w.field.goal : undefined;
    if (affair) return affair;
    if (farm.quest) { const s = farm.strips.findIndex((q, i) => q.done < 12 && i >= farm.plot); return { text: `밭 갈기 ${farm.today} / ${A_DAY}`, note: '풀이 난 줄 끝에서 시작', at: s < 0 ? undefined : [farm.strips[s].x, farm.strips[s].y + 0.5], done: farm.today / A_DAY }; }
    const worth = w.bagWorth(false), m = MASTERY[p.rank], prey = this.prey;
    const grow = (): Goal => ({ text: `「${m.name}」까지 ${(m.at - p.mastery).toLocaleString()}타`, note: `몬스터를 공격하면 오른다. 지금은 ${prey.name}가 알맞다`, at: prey.at, done: (p.mastery - MASTERY[p.rank - 1].at) / (m.at - MASTERY[p.rank - 1].at) });
    if (w.life.bounty === 'due') return { text: '농가 주인에게 알리기', note: `멧돼지 현상금 ${BOUNTY.toLocaleString()}G`, at: where('farmer') };
    if (p.job === '무초검' && p.rank < 2) return grow();
    if (!this.sold && worth > 0) return { text: '잡화점에서 재료 팔기', note: `${worth.toLocaleString()}G를 받을 수 있다`, at: where('shopkeeper') };
    if (p.job === '무직') return { text: '브람에게 말 걸기', note: '남문 옆 훈련장', at: where('bram') };
    if (!Object.keys(p.plus).length && p.scrap >= FORGE[0].scrap && p.gold >= FORGE[0].gold) return { text: '대장간에서 장비 강화하기', note: `훈련장 옆. ${FORGE[0].gold}G와 쇳조각 ${FORGE[0].scrap}개가 든다`, at: where('smith') };
    if (w.rival.invite) return w.rival.invite;
    if (p.level >= 9 && !p.titles.includes(TITLE_BOAR)) return { text: w.rival.met ? '카이제르 길드보다 먼저 멧돼지 잡기' : '검은 갈기 멧돼지 잡기', note: '개울 건너 남쪽 밭', at: [53, 109] };
    if (p.job === '무초검' && m) return grow();
    if (p.level < 9) return { text: '레벨 9까지 사냥하기', note: `지금은 ${prey.name}가 알맞다`, at: prey.at, done: p.level / 9 };
    return w.life.owed > 0 ? { text: `밀린 월세 ${w.life.owed.toLocaleString()}원`, note: '접속을 마치면 갚을 수 있다' } : undefined;
  }
  /** 가장 가까운 들개. 물러났을 때 어디로 돌아가야 하는지 알려 준다 */
  private get nearest(): [number, number] | undefined {
    const p = this.w.player, near = this.live.sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
    return near && dist(near.x, near.y, p.x, p.y) > 5 ? [near.x, near.y] : undefined;
  }
  /** 지금 레벨에 알맞은 사냥감과 가장 가까운 자리 */
  private get prey(): { name: string; at: [number, number] } {
    const p = this.w.player, kind = p.level < 5 ? 'horned_rabbit' : p.level < 7 ? 'field_rat' : 'stray_dog';
    const spots = NESTS.filter((n) => n.kind === kind).map((n): [number, number] => [n.area.x + n.area.w / 2, n.area.y + n.area.h / 2]);
    return { name: { horned_rabbit: '뿔토끼', field_rat: '밭쥐', stray_dog: '들개' }[kind]!, at: spots.reduce((a, b) => (dist(...a, p.x, p.y) < dist(...b, p.x, p.y) ? a : b)) };
  }
}
