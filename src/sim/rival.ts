import { BOUT, CONGRATS, GUILD, QUARREL, RAID, SAY, TOLD, type Rank } from '../content/rival';
import { TITLE_BOAR, TITLE_DUEL } from '../content/titles';
import { clamp, dist } from '../core/math';
import type { Enemy } from './enemy';
import type { Npc } from './npc';
import type { Speech } from './speech';
import type { Goal } from './story';
import type { World } from './world';

/** 이만큼 일이 지나가면 쿠로가 자리를 막고, 쿠로가 지고 이만큼 지나면 카이제르가 찾아온다(초) */
const TURF_AT = 2, VISIT = 110;
const BOAR: [number, number] = [53, 109];
/** 길드가 멧돼지에게 갔다가 지는 데 걸리는 시간, 그 자리에 누워 있는 시간 */
const MARCH = 35, LIE = 170;
/** 누워 있을 자리 */
const FALLEN: [id: string, x: number, y: number][] = [['kuro', 49.6, 112.2], ['guild_a', 57.2, 112.6], ['guild_b', 48.4, 106.4]];

/** 사냥터를 막는 길드와의 일 (11-0). 결투는 져도 잃는 것이 없다. 이길 때까지 다시 할 수 있다 */
export class Rival {
  /** 이긴 날. 0 이면 아직 못 이겼다 */
  beat: Record<Rank, number> = { kuro: 0, kaizer: 0 };
  /** 결투에서 진 횟수, 길드가 멧돼지에게 진 횟수 */
  lost = 0; raids = 0;
  /** 카이제르가 말을 걸었는지 */
  met = false;
  /** 막아 둔 자리. quiet 이면 그냥 가겠다고 한 뒤다 */
  turf?: { at: [number, number]; t: number; line: number; cry: number; said: boolean; quiet: boolean };
  bout?: { who: Rank; foe: Enemy; npc: Npc; done: boolean };
  /** 카이제르가 걸어오는 중인지 */
  visit?: { t: number };
  private rest = 0;
  private wait = VISIT;
  private news?: 'won' | 'lost';
  /** 오늘 멧돼지에게 간 지 얼마나 됐는지. 음수면 안 갔다 */
  private raid = { day: 0, t: -1 };

  constructor(private w: World) { this.place(); }

  private npc(id: string) { return this.w.npcs.find((n) => n.def.id === id)!; }
  private bark(npc: string, text: string) { this.w.emit({ t: 'bark', npc, text }); }
  /** 결투 중이거나 곧 말을 걸 참이면 접속 시간이 끊기지 않는다 */
  get busy() { return !!this.bout || !!this.news; }
  /** 들판의 다른 일을 잠깐 미룰지. 못 본 척하고 사냥하면 곧 다른 일이 이어진다 */
  get holds() { return !!this.visit || (!!this.turf && !this.turf.quiet && this.turf.t < 40); }
  /** 결투하는 동안 몬스터는 끼어들지 않는다 */
  get truce() { return !!this.bout; }
  private get boarDown() { return this.w.player.titles.includes(TITLE_BOAR); }

  /** 새 날과 불러온 판. 하던 일은 접고, 광장에 있을 사람만 세운다 */
  place() {
    const { w } = this;
    if (this.bout) { const { foe } = this.bout; w.enemies = w.enemies.filter((e) => e !== foe); }
    this.turf = this.bout = this.visit = this.news = undefined; this.raid.t = -1; this.wait = Math.min(this.wait, 40);
    for (const id of GUILD) { const n = this.npc(id); n.lie = false; n.hold = false; n.gone = true; }
    if (this.met) this.stand('kaizer');
    if (this.beat.kuro) this.stand('kuro');
  }
  private stand(id: string) { const n = this.npc(id); [n.x, n.y] = n.def.at; n.px = n.x; n.py = n.y; n.face = n.def.face; n.gone = n.hold = n.lie = false; n.errand = undefined; }
  private leave(id: string) { const n = this.npc(id); n.gone = true; n.hold = n.lie = false; n.errand = undefined; }

  // ---- 자리 막기 ----

  /** 다음 들판의 일 대신 길드가 자리를 막을 차례인지 */
  get due() {
    const { w } = this;
    return !this.beat.kuro && !this.turf && w.field.done >= Math.max(TURF_AT, this.rest) && w.player.level >= 6 && w.clock.t < 960 && !this.npc('u_run').talking;
  }
  block(at: [number, number]) {
    const { w } = this, p = w.player, side = Math.atan2(p.y - at[1], p.x - at[0]);
    const put = (id: string, turn: number, far: number) => {
      const n = this.npc(id);
      [n.x, n.y] = w.map.push(at[0] + Math.cos(side + turn) * far, at[1] + Math.sin(side + turn) * far, 0.32);
      n.px = n.x; n.py = n.y; n.gone = n.lie = false; n.hold = true; n.errand = undefined; n.swing = -1;
    };
    put('kuro', 0, 0); put('guild_a', 1.9, 1.5); put('guild_b', -1.9, 1.5); put('u_run', 0.35, 1.7);
    this.turf = { at, t: 0, line: 0, cry: 0.6, said: false, quiet: false };
    w.message('[카이제르 길드가 근처 사냥터를 막고 있습니다.]', 'warn'); w.sound('system', p.x, p.y); w.story.learn('kaizer');
  }
  private stepTurf(dt: number) {
    const { w } = this, t = this.turf!, p = w.player, n = this.npc('kuro'), d = dist(n.x, n.y, p.x, p.y);
    t.t += dt;
    if (!t.said && d < 13 && (t.cry -= dt) <= 0 && t.line < QUARREL.length) { this.bark(...QUARREL[t.line++]); t.cry = 2.3; }
    if (!t.said && d < 3 && p.state === 'move' && !w.inCombat) { t.said = true; w.emit({ t: 'speech', npc: 'kuro' }); }
    if (d > (t.quiet ? 24 : 16) && (t.quiet || t.t > 140)) this.clear();
  }
  /** 자리를 걷는다. 다음에 다시 막는다 */
  private clear() {
    const { w } = this;
    this.turf = undefined; this.rest = w.field.done + 3;
    for (const id of ['kuro', 'guild_a', 'guild_b']) this.leave(id);
    this.stand('u_run');
  }

  // ---- 결투 ----

  private fight(who: Rank) {
    const { w } = this, p = w.player, npc = this.npc(who), { small, level, more } = BOUT[who], lv = clamp(p.level + more, ...level);
    const foe = w.add(who, lv, npc.x, npc.y);
    foe.face = npc.face; foe.to('chase'); foe.cool = 1.4; foe.leash = 99;
    npc.gone = true; npc.errand = undefined;
    this.bout = { who, foe, npc, done: false };
    w.heal(); w.shots = [];
    for (const e of w.enemies) if (e !== foe && e.angry) e.to('return', 6);
    // 구경꾼은 물러서서 본다
    for (const id of ['guild_a', 'guild_b', 'u_run']) { const n = this.npc(id); if (n.gone || dist(n.x, n.y, npc.x, npc.y) > 7) continue; const a = Math.atan2(n.y - npc.y, n.x - npc.x); w.story.send(n, npc.x + Math.cos(a) * 5, npc.y + Math.sin(a) * 5, 3.4); }
    w.emit({ t: 'card', small: `Lv.${lv} ${small}`, big: foe.name, note: '결투' });
    w.message('[결투를 시작합니다. 져도 잃는 것은 없습니다.]'); w.sound('draw', npc.x, npc.y, 1.3);
  }
  private stepBout() {
    const { w } = this, b = this.bout!, p = w.player;
    if (b.done) return;
    if (!b.foe.alive) { this.won(b); return; }
    if (dist(b.foe.x, b.foe.y, p.x, p.y) > 26) { w.message('[결투 상대에게서 너무 멀어졌습니다.]', 'warn'); this.lost++; this.end(b); }
  }
  private won(b: NonNullable<Rival['bout']>) {
    const { w } = this;
    b.done = true; this.beat[b.who] = w.clock.day;
    w.freeze = 0.35; w.slow = 0.8; w.emit({ t: 'shake', power: 5 });
    w.message('[결투에서 이겼습니다.]', 'gain');
    if (b.who === 'kaizer') w.emit({ t: 'sting', id: 'victory' });
    w.story.soon(1.4, () => { this.end(b); this.tell(b.who, 'won'); });
  }
  /** 주인공의 HP 가 바닥났다 */
  fell() {
    const { w } = this, b = this.bout!, p = w.player;
    if (b.done) return;
    b.done = true; this.lost++; b.foe.to('idle', 99);
    w.message('[결투에서 졌습니다.]', 'warn');
    w.story.soon(1.6, () => { w.enter('move'); p.hp = w.maxHp; p.safe = 2; this.end(b); this.tell(b.who, 'lost'); });
  }
  private end({ foe, npc }: NonNullable<Rival['bout']>) {
    const { w } = this;
    [npc.x, npc.y] = w.map.push(foe.x, foe.y, 0.3); npc.px = npc.x; npc.py = npc.y; npc.gone = false; npc.hold = true; npc.face = foe.face;
    w.enemies = w.enemies.filter((e) => e !== foe);
    this.bout = undefined;
  }
  private tell(who: Rank, news: 'won' | 'lost') { this.news = news; this.w.emit({ t: 'speech', npc: who }); }

  // ---- 카이제르가 찾아온다 ----

  private stepVisit(dt: number) {
    const { w } = this, p = w.player, n = this.npc('kaizer');
    if (!this.visit) {
      if (!this.beat.kuro || this.met || w.field.now || w.inCombat || w.clock.t > 940 || p.level < 7 || p.state !== 'move' || (this.wait -= dt) > 0) return;
      const at = w.region === '린데' ? undefined : w.field.spot([p.x, p.y], [9, 14]);
      if (!at) { this.wait = 4; return; }
      [n.x, n.y] = at; n.px = n.x; n.py = n.y; n.gone = false; n.hold = true; this.visit = { t: 0 };
      this.bark('kaizer', '저기요. 잠깐만요.');
      return;
    }
    const d = dist(n.x, n.y, p.x, p.y);
    this.visit.t += dt;
    if (d < 2.6 && p.state === 'move' && !w.inCombat) {
      this.visit = undefined; this.met = true; n.errand = undefined;
      w.emit({ t: 'card', small: '레벨 랭킹 1위', big: '카이제르', note: '' }); w.emit({ t: 'speech', npc: 'kaizer' });
    } else if (this.visit.t > 45) { this.visit = undefined; this.met = true; this.bark('kaizer', '바쁘신가 보네요. 린데 광장에 있을게요'); w.story.soon(3, () => this.stand('kaizer')); }
    else if (!n.errand && d > 2.2) w.story.send(n, ...w.story.beside(n), 5);
  }

  // ---- 멧돼지 ----

  /** 저녁마다 멧돼지에게 덤볐다가 지고, 한동안 그 둘레에 누워 있다 */
  private stepRaid(dt: number) {
    const { w, raid } = this, p = w.player, plan = RAID[Math.min(this.raids, RAID.length - 1)], away = dist(p.x, p.y, ...BOAR) > 18;
    if (raid.day !== w.clock.day && w.clock.day > 1 && w.clock.phase === '저녁' && !this.boarDown && !this.turf && this.raids < 4) { this.raid = { day: w.clock.day, t: 0 }; w.story.chat(plan.go, 2, 3); return; }
    if (raid.t < 0) return;
    const was = raid.t;
    raid.t += dt;
    if (was < MARCH && raid.t >= MARCH) {
      if (this.boarDown || this.turf || !away) { raid.t = -1; return; }
      this.raids++; w.story.chat(plan.back, 2, 1);
      for (const [id, x, y] of FALLEN) { const n = this.npc(id); this.stand(id); [n.x, n.y] = w.map.push(x, y, 0.3); n.px = n.x; n.py = n.y; n.lie = true; }
    }
    // 부활하러 간 사람은 안 보일 때 사라진다
    if (raid.t > MARCH + LIE && away) { raid.t = -1; for (const [id] of FALLEN) if (this.npc(id).lie) this.leave(id); if (this.beat.kuro) this.stand('kuro'); }
  }
  /** 주인공이 멧돼지를 먼저 잡았다 */
  scooped() { if (this.met) this.w.story.chat(CONGRATS, 2, 12); }

  step(dt: number) {
    const { w } = this;
    if (w.story.stage !== 'after' || w.over) return;
    if (this.bout) { this.stepBout(); return; }
    if (this.turf) this.stepTurf(dt);
    this.stepVisit(dt); this.stepRaid(dt);
  }

  // ---- 말 걸기 ----

  talk(n: Npc): Speech | undefined {
    const { w } = this, { id } = n.def, p = w.player;
    if (n.lie) return { lines: SAY.fallen[id] };
    if (id === 'u_run' && this.turf) return { lines: SAY.driven };
    if (id === 'guild_a' || id === 'guild_b') return { lines: SAY.members[id] };
    if (id === 'kuro') {
      if (this.news === 'won') return { lines: SAY.kuroLost, end: () => this.settle('kuro') };
      if (this.news === 'lost') return { lines: SAY.kuroWon, end: () => { this.news = undefined; if (this.turf) this.turf.quiet = true; } };
      if (this.beat.kuro) return { lines: this.beat.kaizer ? SAY.kuroAfter : this.met ? SAY.kuroMet : SAY.kuroTown };
      const go = { label: '결투한다', pick: () => { this.fight('kuro'); } }, no = { label: '다른 데로 간다', pick: (): Speech => { if (this.turf) this.turf.quiet = true; return { lines: SAY.leave }; } };
      if (this.lost || this.turf?.quiet) return { lines: SAY.turfAgain, choices: [go, no] };
      return { lines: SAY.turf(p.level, clamp(p.level + BOUT.kuro.more, ...BOUT.kuro.level)), choices: [go, { label: '같이 잡으면 되잖아요', pick: (): Speech => ({ lines: SAY.share, choices: [go, no] }) }, no] };
    }
    if (id !== 'kaizer') return;
    if (this.news === 'won') return { lines: SAY.kaizerLost, end: () => this.settle('kaizer') };
    if (this.news === 'lost') return { lines: SAY.kaizerWon, end: () => { this.news = undefined; this.home(n); } };
    if (this.beat.kaizer) return { lines: this.boarDown ? SAY.beatenBoar : SAY.beaten };
    const go = { label: '좋아요', pick: () => { this.fight('kaizer'); } }, no = { label: '다음에 해요', pick: (): Speech => ({ lines: SAY.later, end: () => this.home(n) }) };
    if (n.tags.has('찾아옴')) return { lines: SAY.kaizerAgain, choices: [go, no] };
    n.tags.add('찾아옴');
    return { lines: SAY.kaizer, choices: [go, { label: '지면 저는 뭘 내요?', pick: (): Speech => ({ lines: SAY.stake, choices: [go, no] }) }, no] };
  }
  /** 광장으로 돌아간다. 들판에서 걸어가는 것까지는 안 보여 준다 */
  private home(n: Npc) {
    const { w } = this;
    if (w.region === '린데') { n.hold = false; w.story.send(n, ...n.def.at, 3.4, () => { n.face = n.def.face; }); return; }
    this.walkOff(n.def.id); w.story.soon(4, () => this.stand(n.def.id));
  }
  /** 주인공 반대쪽으로 걸어가다가 사라진다 */
  private walkOff(id: string) {
    const { w } = this, p = w.player, n = this.npc(id), a = Math.atan2(n.y - p.y, n.x - p.x);
    if (n.gone) return;
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const x = n.x + Math.cos(a + turn) * 11, y = n.y + Math.sin(a + turn) * 11; if (!w.map.blocked(x, y, 0.4)) { w.story.send(n, x, y, 4.6, () => this.leave(id)); return; } }
    this.leave(id);
  }
  /** 진 쪽이 약속한 골드를 내고 물러간다 */
  private settle(who: Rank) {
    const { w } = this, p = w.player, { stake } = BOUT[who];
    this.news = undefined;
    w.gainGold(stake, p.x, p.y, 'coins_many');
    w.message(`[${stake.toLocaleString()}G를 받았습니다. 오늘 시세로 ${w.life.worth(stake, w.clock.day).toLocaleString()}원입니다.]`, 'gain');
    w.story.chat(TOLD[who], 1.9, 5);
    if (who === 'kaizer') { w.gainTitle(TITLE_DUEL); this.home(this.npc('kaizer')); return; }
    this.turf = undefined; this.wait = VISIT;
    for (const id of ['kuro', 'guild_a', 'guild_b']) this.walkOff(id);
    this.bark('guild_a', '쿠로님 졌어요?'); w.story.soon(1.8, () => this.bark('guild_b', '길마님한테 뭐라고 해요'));
    const u = this.npc('u_run');
    w.story.soon(3.2, () => this.bark('u_run', SAY.freed)); w.story.soon(8, () => w.story.send(u, ...u.def.at, 2.6, () => w.story.release(u)));
    w.field.wait = Math.min(w.field.wait, 14);
  }

  // ---- 화면에 알리기 ----

  get goal(): Goal | undefined {
    const n = this.npc('kuro'), p = this.w.player;
    if (this.bout) return this.bout.done ? undefined : { text: `${this.bout.foe.name}와 결투`, note: '맞기 직전에 공격하면 튕겨낸다', hot: true };
    if (this.turf && !this.turf.quiet) return { text: '길드가 막은 사냥터', note: '쿠로와 이야기하기', at: dist(n.x, n.y, p.x, p.y) > 4 ? [n.x, n.y] : undefined, hot: true };
  }
  /** 급하지 않은 할 일. 광장에서 기다리는 카이제르 */
  get invite(): Goal | undefined { const n = this.npc('kaizer'); return this.met && !this.beat.kaizer && !n.gone && this.w.player.level >= 8 ? { text: '카이제르와 결투하기', note: `린데 광장. 이기면 ${BOUT.kaizer.stake.toLocaleString()}G`, at: [n.x, n.y] } : undefined; }
  get dots(): [number, number][] { const n = this.npc('kuro'); return this.turf && !this.turf.quiet ? [[n.x, n.y]] : this.bout ? [[this.bout.foe.x, this.bout.foe.y]] : []; }

  save() { return { beat: { ...this.beat }, lost: this.lost, raids: this.raids, met: this.met }; }
  load(s?: ReturnType<Rival['save']>) { if (s) Object.assign(this, s, { beat: { ...this.beat, ...s.beat } }); this.place(); }
}
