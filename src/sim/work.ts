import { dist } from '../core/math';
import { CROPS, SEEDS_A_DAY, YIELD } from '../content/items';
import { A_DAY, COINS, Farm, FOR_HIDDEN, GRADES, SOIL_POWER, STROKES, TILL_COOL, facing, type HoeSpot } from './farm';
import type { Speech } from './speech';
import { TITLE_HOE, type Input, type World } from './world';

/** 인내가 열리는 시간과 자라는 속도 (5-4) */
const ENDURE_AT = 90, ENDURE_EVERY = 60, ENDURE_A_DAY = 2;

/** 밭일. 괭이질의 박자, 이랑 세기, 만묘농이 열리는 순간을 맡는다 */
export class Work {
  readonly farm: Farm;
  /** 쉬지 않고 이어 온 같은 행동 */
  private streak = { what: '', t: 0, idle: 0 };
  /** 한 이랑을 끝낸 뒤 바로 이어 갈 수 있는 시간 */
  private flow = 0;
  private endureDay = { day: 0, n: 0 };
  private first = false;
  /** 백 이랑을 채우고 시스템 창이 뜨기까지 */
  private answer = 0;

  constructor(private w: World) { this.farm = new Farm(w.map.area.w); }

  get power() { return SOIL_POWER[this.w.player.grade]; }
  get endure() { return this.w.player.hidden.인내 ?? 0; }

  step(dt: number) {
    const s = this.streak;
    if ((s.idle += dt) > 4) { s.t = 0; s.what = ''; } else if (s.what) s.t += dt;
    if (s.t >= ENDURE_AT && this.w.player.hidden.인내 === undefined) {
      this.w.player.hidden.인내 = 1;
      this.w.message('[숨겨진 스탯 「인내」가 개방되었습니다.]', 'gain');
    }
    if (this.w.player.state !== 'hoe' && this.flow > 0 && (this.flow -= dt) <= 0) this.farm.beat = 9;
    if (this.answer > 0 && (this.answer -= dt) <= 0) this.w.emit({ t: 'speech', speech: this.offer() });
  }
  /** 같은 행동을 한 번 더 했다 */
  repeat(what: string) { const s = this.streak; if (s.what !== what) { s.what = what; s.t = 0; } s.idle = 0; }

  // ---- 괭이질 ----

  start(spot: HoeSpot) {
    const { w, farm } = this, p = w.player;
    farm.start(spot, this.endure);
    p.face = facing(farm.strips[spot.i].dir); p.calm = 99; p.wantAttack = 0;
    this.first = true;
    w.enter('hoe');
  }
  stop() {
    if (!this.farm.at) return;
    this.farm.stop();
    if (this.w.player.state === 'hoe') this.w.enter('move');
  }
  /** 이랑 끝에서 공격 버튼을 계속 누르면 바로 옆 이랑으로 넘어간다 */
  goOn() {
    if (this.flow <= 0) return false;
    const spot = this.farm.spot(this.w.player.x, this.w.player.y, 1.7);
    if (spot) this.start(spot);
    return !!spot;
  }

  /** 괭이질하는 동안의 한 걸음. 움직일 속도를 돌려준다 */
  hoe(dt: number, input: Input): [number, number] {
    const { w, farm } = this, p = w.player, { at } = farm;
    if (!at) { w.enter('move'); return [0, 0]; }
    farm.t += dt; p.calm = 99; p.wantAttack = 0;
    const [tx, ty] = farm.stand(at), d = dist(p.x, p.y, tx, ty), go = Math.min(d / Math.max(dt, 1e-4), this.first ? 5 : 2.4);
    if (this.first) { if (d < 0.08 || p.t > 0.6) { this.first = false; this.stroke(); } }
    else if (input.attackHit) this.stroke();
    // 누르고만 있으면 기본 박자로 느릿느릿 이어 간다
    else if (input.attack && farm.t > farm.base(this.endure) * 1.12) this.stroke(true);
    return d > 0.01 ? [((tx - p.x) / d) * go, ((ty - p.y) / d) * go] : [0, 0];
  }

  /** 괭이를 한 번 내리친다 */
  stroke(held = false) {
    const { w, farm } = this, p = w.player, at = farm.at;
    if (!at || farm.t < 0.16) return;
    const s = farm.strips[at.i], how = farm.strike(this.endure, held);
    p.t = 0;
    const cx = s.dir === 1 ? s.x + s.done / 2 + 0.25 : s.x + STROKES / 2 - s.done / 2 - 0.25, cy = s.y + 0.6;
    this.repeat('hoe');
    if (how === 'early') { w.sound('hoe_stone', cx, cy, 0.5); w.emit({ t: 'dust', x: cx, y: cy, angle: -1.5, count: 1 }); this.lesson(); return; }
    s.done++;
    w.sound('hoe', cx, cy, how === 'good' ? 1.15 : 0.85);
    w.emit({ t: 'dig', x: cx, y: cy, good: how === 'good' });
    w.emit({ t: 'soil', x: Math.floor(cx), y: s.y });
    if (how === 'good') { w.emit({ t: 'shake', power: 0.8 }); if (farm.good % ENDURE_EVERY === 0) this.growEndure(); }
    if (s.done >= STROKES) this.finish(at); else this.lesson();
  }

  private growEndure() {
    const { w, endureDay: e } = this, h = w.player.hidden;
    if (h.인내 === undefined) return;
    if (e.day !== w.clock.day) { e.day = w.clock.day; e.n = 0; }
    if (e.n++ >= ENDURE_A_DAY) return;
    h.인내++;
    w.message('[인내가 1 올랐습니다.]');
  }

  private finish({ i }: HoeSpot) {
    const { w, farm } = this, p = w.player;
    farm.strips[i].day = w.clock.day;
    farm.total++; farm.today++; w.life.today.dug++;
    farm.at = undefined; this.flow = 4;
    w.enter('move');
    if (!farm.mine) {
      w.gainGold(COINS, p.x, p.y, 'coins');
      w.message(`[밭 갈기 ${farm.today} / ${A_DAY}]`);
      if (farm.today >= A_DAY) { farm.quest = false; this.flow = 0; farm.beat = 9; w.emit({ t: 'bark', npc: 'farmer', text: '오늘은 됐네. 내일 또 오게.' }); }
    }
    if (farm.total === 10) { w.gainTitle(TITLE_HOE); p.hidden.인내 = (p.hidden.인내 ?? 0) + 1; }
    if (farm.total === FOR_HIDDEN && p.job === '무직') { w.message('[밭을 100이랑 갈았습니다.]'); this.answer = 2.2; }
    if (p.job === '만묘농') this.awaken();
  }

  /** 1천 이랑에 영웅, 1만 이랑에 전설. 신화의 조건은 아직 아무도 모른다 */
  private awaken() {
    const { w, farm } = this, p = w.player, grade = farm.total >= 10_000 ? 2 : farm.total >= 1000 ? 1 : 0;
    if (grade <= p.grade) return;
    p.grade = grade;
    if (grade === 2) { w.message('[밭을 1만 이랑 갈았습니다.]', 'gain'); w.message('[……정말로요?]'); }
    else w.message('[밭을 1천 이랑 갈았습니다.]', 'gain');
    w.message(`[히든 클래스 「만묘농」의 등급이 ${GRADES[grade]}으로 올랐습니다.]`, 'gain');
    w.emit({ t: 'levelUp', x: p.x, y: p.y });
  }

  /** 옆 밭의 어머니가 보다 못해 온다 (1-5). 첫 괭이질 세 번쯤에 */
  private lesson() {
    const { w, farm } = this;
    if (farm.taught) return;
    farm.fumbled = true;
    const n = w.npcs.find((o) => o.def.id === 'sesame')!;
    if (n.errand || n.tags.has('가르치러 옴') || farm.strokes + (farm.last === 'early' ? 1 : 0) < 3) return;
    n.tags.add('가르치러 옴');
    w.emit({ t: 'bark', npc: 'sesame', text: '학생, 괭이질 그래 하면 허리 나간다' });
    const p = w.player;
    n.errand = { x: p.x + (p.x > 65 ? 1.3 : -1.3), y: p.y + 0.5, then: () => { if (w.player.state !== 'dead' && !w.over && dist(w.player.x, w.player.y, n.x, n.y) < 7) w.emit({ t: 'speech', npc: 'sesame' }); else { n.tags.delete('가르치러 옴'); farm.strokes = 0; } } };
  }

  // ---- 만묘농 ----

  /** 백 이랑을 간 손에 땅이 답한다 */
  offer(): Speech {
    return {
      system: true,
      lines: ['[히든 퀘스트가 발생했습니다.]', '[히든 클래스 「만묘농」으로 전직할 수 있습니다.]', '[전직하면 바꿀 수 없습니다. 기본 직업과 다른 히든 클래스의 길은 닫힙니다.]'],
      choices: [{ label: '전직한다', pick: () => this.become() }, { label: '나중에 정한다', pick: () => {} }],
    };
  }
  get waiting() { return this.farm.total >= FOR_HIDDEN && this.w.player.job === '무직'; }
  private become() {
    const { w, farm } = this, p = w.player;
    if (p.job !== '무직') return;
    p.job = '만묘농'; p.grade = 0; farm.mine = true; w.life.hiddenDay = w.clock.day;
    w.message('[히든 클래스 「만묘농」으로 전직했습니다.]', 'gain');
    w.message('[내가 간 땅은 경작지가 됩니다.]');
    w.message('[스킬 「밭갈이」를 얻었습니다.]', 'gain');
    w.emit({ t: 'levelUp', x: p.x, y: p.y }); w.sound('level_up', p.x, p.y);
    w.emit({ t: 'soil' });
    w.emit({ t: 'notice', text: '[월드 공지] 최초의 히든 클래스 플레이어가 탄생했습니다.', after: '[드디어.]' });
  }

  /** 스킬 「밭갈이」. 발밑 3×3 을 단숨에 간다 */
  till() {
    const { w, farm } = this, p = w.player;
    if (p.job !== '만묘농' || p.state !== 'move' || p.tillCd > 0) return false;
    const W = w.map.area.w, fx = Math.floor(p.x), fy = Math.floor(p.y);
    const cells = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [fx + dx, fy + dy])).filter(([x, y]) => w.map.isLoose(x + 0.5, y + 0.5) && !farm.stripAt(x, y));
    if (!cells.length) { w.message('[여기는 갈 수 없는 땅입니다.]', 'warn'); return false; }
    for (const [x, y] of cells) { farm.patch.add(y * W + x); w.emit({ t: 'dig', x: x + 0.5, y: y + 0.5, good: true }); w.emit({ t: 'soil', x, y }); }
    p.tillCd = TILL_COOL; p.wantAttack = 0;
    w.enter('till');
    w.sound('hoe', p.x, p.y, 1.3); w.emit({ t: 'shake', power: 2.5 });
    return true;
  }

  /** 간 이랑에 무엇을 심을지 */
  sow(i: number): Speech {
    const left = SEEDS_A_DAY - this.farm.seeds;
    if (left <= 0) return { system: true, lines: ['[오늘 받을 수 있는 씨앗을 다 썼습니다.]'] };
    return {
      system: true, lines: [`[무엇을 심겠습니까? 오늘 남은 씨앗 ${left}자루]`],
      choices: [...Object.values(CROPS).map((c) => ({ label: `${c.name} ${c.seed}G · ${c.days}일`, pick: () => this.plant(i, c.name) })), { label: '그만둔다', pick: () => {} }],
    };
  }
  private plant(i: number, crop: string): Speech | void {
    const { w, farm } = this, p = w.player, c = CROPS[crop], s = farm.strips[i];
    if (p.gold < c.seed) return { system: true, lines: ['[골드가 모자랍니다.]'] };
    p.gold -= c.seed; farm.seeds++;
    s.crop = crop; s.planted = w.clock.day;
    w.sound('plant', p.x, p.y);
    w.emit({ t: 'soil' });
  }
  reap(i: number) {
    const { w, farm } = this, s = farm.strips[i];
    if (!farm.ripe(s, w.clock.day)) return;
    const c = CROPS[s.crop];
    s.crop = ''; s.planted = 0; s.done = 0; s.day = 0;
    w.sound('harvest', w.player.x, w.player.y);
    w.gainItem(c.gives, YIELD);
    w.emit({ t: 'soil' });
  }
}
