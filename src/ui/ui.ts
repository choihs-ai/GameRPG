import { clamp } from '../core/math';
import { loadJson } from '../core/assets';
import { hhmm } from '../sim/clock';
import type { SimEvent } from '../sim/events';
import { ENEMIES } from '../content/enemies';
import { FOUND, GEAR, SLOTS, TINT, forged, gradeOf } from '../content/gear';
import { ITEMS } from '../content/items';
import { LORE } from '../content/lore';
import { GRADES } from '../sim/farm';
import { dateOf } from '../sim/life';
import { CUT, FULL } from '../sim/cut';
import { called } from '../sim/loot';
import { MASTERY } from '../sim/player';
import type { Choice, Speech } from '../sim/speech';
import { attackPower, critRate, defense, needExp, STATS } from '../sim/stats';
import type { World } from '../sim/world';
import { Forge } from './forge';
import { boxed, icon as pic } from './icons';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (el: HTMLElement, on: boolean) => { if (el.hidden === on) el.hidden = !on; };

/** 작은 지도의 바닥 색 */
const MAP: Record<string, string> = { path: '#c8a06a', path_dark: '#a8845a', field_path: '#c8a06a', cobble: '#a9a29a', cobble_worn: '#a9a29a', stones: '#9a948e', soil: '#7a5030', field_soil: '#7a5030', water: '#3f86b8', deep_water: '#3f86b8', field_water: '#3f86b8', wheat: '#e0c04a', wheat_young: '#a8b84a', tallgrass: '#4f8f3a', grass_dark: '#4a7a3a' };

/** 작은 지도에 보이는 너비(칸) */
const NEAR = 60;

/** 크게, 작게, 끔을 돌아가며 고른다 */
const louder = (v: number) => (v > 0.6 ? 0.5 : v > 0 ? 0 : 1), loud = (v: number) => (v > 0.6 ? '크게' : v > 0 ? '작게' : '끔');

interface Said { speech: Speech; who: string; i: number; n: number; done: () => void; asked: number }
interface Credit { title: string; url: string; authors: string; license: string }
interface Credits { art: Credit[]; sound: Credit[]; music: Credit[]; lpc: string[] }

export interface UiHooks {
  sound: (id: string) => void;
  spend: (stat: (typeof STATS)[number]) => void;
  volume: (v?: number) => number;
  /** 음악만 따로 */
  tune: (v?: number) => number;
  opened: (on: boolean) => void;
  /** 말하는 사람의 얼굴 */
  face: (char: string) => Promise<HTMLCanvasElement>;
  logout: () => void;
}

type Box = { left: number; right: number; top: number; bottom: number; width: number };

export class Ui {
  private queue: { text: string; kind: string }[] = [];
  private lines: { el: HTMLElement; left: number }[] = [];
  private said?: Said;
  private tab = 'stat';
  private cache = new Map<string, string>();
  private barks = new Map<string, { el: HTMLElement; left: number; /** 말한 사람 머리 위에서 멀리 비켜났는지 */ moved?: boolean }>();
  private chats: { el: HTMLElement; left: number }[] = [];
  private cardT = 9;
  /** 아직 안 읽은 기록 */
  private unread = new Set<string>();
  private closed?: () => void;
  private band?: { t: number; time: number; after?: string };
  private bands: { text: string; after?: string }[] = [];
  private regionT = 9;
  /** 방금 주운 장비. 앞의 것부터 보여 준다 */
  private found: { id: string; had: boolean; left: number }[] = [];
  /** 도감에서 짚은 것 */
  private pick = '';
  private leaving = false;
  private credits = false;

  readonly smithy: Forge;

  constructor(private w: World, private hooks: UiHooks) {
    this.smithy = new Forge(w, hooks);
    this.stamp('roll', '구르기'); this.stamp('till', '괭이'); this.stamp('cut', '한칼');
    $('dialog').addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) this.next(); });
    $('dialog').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) this.choose(Number(b.dataset.n)); });
    this.drawMap();
    $('close').addEventListener('click', () => this.toggleStatus(false));
    $('status').addEventListener('pointerdown', (e) => { if (e.target === $('status')) this.toggleStatus(false); });
    for (const b of document.querySelectorAll<HTMLElement>('#status nav button')) b.addEventListener('click', () => { this.tab = b.dataset.tab!; this.credits = this.leaving = false; hooks.sound('tap'); this.page(); });
    $('item').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; if (b.dataset.put) w.loot.wear(b.dataset.put); this.shutItem(); });
    $('loot').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) this.wearFound(); });
    $('page').addEventListener('click', (e) => this.act((e.target as HTMLElement).closest('button')?.dataset ?? {}));
  }

  /** 둥근 단추에 그림을 박는다. 공격 단추에는 지금 든 무기가 들어간다 */
  private stamp(id: string, art: string, scale = 1) { $(id).querySelector('.icon')?.remove(); $(id).querySelector('span')!.insertAdjacentHTML('beforebegin', pic(art, scale)); }
  private mapBase!: HTMLCanvasElement;

  get talking() { return !!this.said; }
  get statusOpen() { return !$('status').hidden; }
  get itemOpen() { return !$('item').hidden; }
  /** 상태창이든 대장간이든 화면을 덮은 창이 있는지 */
  get covered() { return this.statusOpen || this.itemOpen || this.smithy.open; }

  handle(e: SimEvent) {
    if (e.t === 'message') this.message(e.text, e.kind);
    else if (e.t === 'bark') this.bark(e.npc, e.text);
    else if (e.t === 'chat') this.chat(e.who, e.text);
    else if (e.t === 'card') this.card(e.small, e.big, e.note);
    else if (e.t === 'lore') this.unread.add(e.id);
    else if (e.t === 'dead') $('fade').classList.add('dead');
    else if (e.t === 'respawn') $('fade').classList.remove('dead');
    else if (e.t === 'notice') this.bands.push(e);
    else if (e.t === 'region') this.region(e.name);
    else if (e.t === 'forge') this.smithy.show(e.what);
  }

  // ---- 시스템 메시지 (4-3): 한 번에 셋까지 쌓인다 ----
  message(text: string, kind = 'normal') { this.queue.push({ text, kind }); }

  private bark(npc: string, text: string) {
    let b = this.barks.get(npc);
    if (!b) { b = { el: document.createElement('div'), left: 0 }; $('barks').append(b.el); this.barks.set(npc, b); }
    b.el.textContent = text; b.left = 3.2 + text.length * 0.06; b.moved = false;
  }
  private chat(who: string, text: string) {
    const li = document.createElement('li');
    li.innerHTML = `<b>${esc(who)}</b> ${esc(text)}`;
    $('chat').append(li); this.chats.push({ el: li, left: 13 });
    while (this.chats.length > (innerHeight < 460 ? 3 : 6)) this.chats.shift()!.el.remove();
  }
  private card(small: string, big: string, note = '') {
    const c = $('card').children;
    c[0].textContent = small; c[1].textContent = big; c[2].textContent = note;
    this.cardT = 0;
  }
  /** 지금 낀 것과 견준 숫자 */
  private versus(id: string) {
    const { w } = this, g = GEAR[id], now = w.player.worn[g.slot], r = (n: number) => Math.round(n * 10) / 10;
    const line = (name: string, a: number, b: number) => (a || (now && now !== id && b) ? `<span>${name} ${r(a)}${now && now !== id && r(a - b) ? ` <i class="${a > b ? 'up' : 'down'}">${a > b ? '▲' : '▼'}${Math.abs(r(a - b))}</i>` : ''}</span>` : '');
    const mine = forged(id, w.loot.plus(id)), was = now ? forged(now, w.loot.plus(now)) : 0;
    return g.slot === '무기' ? line('공격력', mine, was) : g.slot === '옷' ? line('방어력', mine, was) + line('HP', g.hp ?? 0, GEAR[now]?.hp ?? 0) : '';
  }
  private cost(id: string) { const { w } = this; return w.life.worth(w.loot.price(id), w.clock.day).toLocaleString(); }

  /** 귀한 것을 얻으면 창으로 보여 준다. 값이 얼마인지도 */
  item(id: string, done: () => void) {
    const { w } = this, g = GEAR[id], on = w.player.worn[g.slot] === id, box = $('item'), nums = this.versus(id);
    box.style.setProperty('--c', TINT[g.grade]);
    box.querySelector('.got')!.innerHTML = `${boxed(id, 3)}<div><em>${g.grade} ${g.slot}</em><h2>${esc(id)}</h2>${nums ? `<div class="nums">${nums}</div>` : ''}</div>
      <dl>${g.perk ? `<dt>효과</dt><dd>${esc(g.perk)}</dd>` : ''}${g.market ? `<dt>거래소 시세</dt><dd>${w.loot.price(id).toLocaleString()}G <small>팔면 ${this.cost(id)}원</small></dd>` : ''}</dl>
      <p>${esc(g.note)}</p>${g.market ? '<small>접속을 마친 뒤 거래소에서 팔 수 있다.</small>' : ''}`;
    box.querySelector('.row')!.innerHTML = on ? '<button type="button" class="key">확인</button>' : `<button type="button" class="key" data-put="${esc(id)}">장착</button><button type="button" class="key off">가방에 넣기</button>`;
    box.hidden = false; this.closed = done;
    this.hooks.sound('window_open'); this.hooks.opened(true);
  }

  // ---- 주운 장비. 싸움을 멈추지 않고 옆에 뜬다 ----
  loot(id: string, had: boolean) {
    this.found = this.found.filter((f, i) => i === 0 || f.id !== id);
    this.found.push({ id, had, left: had ? 3.5 : 8 });
    if (this.found.length > 3) this.found.splice(1, 1);
    if (this.found.length === 1) this.lootCard(); else this.found[0].left = Math.min(this.found[0].left, 2.2);
  }
  private lootCard() {
    const f = this.found[0], box = $('loot');
    show(box, !!f);
    if (!f) return;
    const { w } = this, p = w.player, g = GEAR[f.id], on = p.worn[g.slot] === f.id;
    box.style.setProperty('--c', TINT[g.grade]);
    box.innerHTML = `${boxed(f.id, 2)}<div><small>${g.grade} ${g.slot}</small><b>${esc(called(f.id, w.loot.plus(f.id)))}</b><div class="nums">${this.versus(f.id)}</div></div>${g.perk ? `<p>${esc(g.perk)}</p>` : ''}
      <div class="row">${on ? `<em>${f.had ? '장착 중' : '장착했다'}</em>` : f.had ? `<em>${1 + (p.spare[f.id] ?? 0)}개째</em>` : '<button type="button" class="key">장착</button>'}${g.market ? `<small>팔면 ${this.cost(f.id)}원</small>` : ''}</div>`;
    // 새 것이 뜰 때마다 튀어나오는 움직임을 다시 튼다
    box.classList.remove('in'); void box.offsetWidth; box.classList.add('in');
  }
  wearFound() {
    const f = this.found[0];
    if (!f || f.had || this.w.player.worn[GEAR[f.id].slot] === f.id || this.w.player.state === 'dead') return;
    this.w.loot.wear(f.id); this.hooks.sound('draw');
    f.left = 1.4; this.lootCard();
  }
  shutItem() {
    if (!this.itemOpen) return;
    $('item').hidden = true; this.hooks.sound('window_close'); this.hooks.opened(false);
    this.closed?.(); this.closed = undefined;
  }

  region(name: string) { this.set('region', name); this.regionT = 0; }

  /** 바닥 색과 지붕만 찍은 작은 지도. 한 칸이 한 도트이고 주인공 둘레만 보인다 */
  private drawMap() {
    const { map } = this.w, { w, h } = map.area, c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = w; c.height = h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = MAP[map.groundAt(x, y)] ?? '#5f9a48'; g.fillRect(x, y, 1, 1); }
    g.fillStyle = '#2f5a2c';
    for (const p of map.props) if (/^(tree|pine|willow)/.test(p.name)) g.fillRect(Math.round(p.x - 1), Math.round(p.y - 2), 2, 2);
    for (const p of map.props) {
      const d = map.tiles.props[p.name];
      if (/^(manor|guild|inn|bookstore|house|barracks|exchange|shop|farm|shed|windmill|barn)/.test(p.name)) { g.fillStyle = '#8a3b24'; g.fillRect(Math.round(p.x - d.w / 64), Math.round(p.y - d.h / 32 + 1), Math.round(d.w / 32), Math.max(2, Math.round(d.h / 32 - 1))); }
      else if (p.name === 'city_wall') { g.fillStyle = '#d8d2cc'; g.fillRect(Math.floor(p.x), Math.floor(p.y - 1), 1, 1); }
    }
    this.mapBase = c;
    const out = $<HTMLCanvasElement>('map'); out.width = out.height = NEAR;
  }
  private mapT = 0; private blink = false;
  private plot(dt: number) {
    if ((this.mapT -= dt) > 0) return;
    this.mapT = 0.15;
    const g = $<HTMLCanvasElement>('map').getContext('2d')!, { w } = this, p = w.player, { mapBase } = this;
    const left = clamp(Math.floor(p.x) - NEAR / 2, 0, mapBase.width - NEAR), top = clamp(Math.floor(p.y) - NEAR / 2, 0, mapBase.height - NEAR);
    g.drawImage(mapBase, -left, -top);
    // 지도 밖에 있는 것은 가장자리에 걸어 어느 쪽인지 알게 한다
    const dot = (px: number, py: number, color: string, r = 1) => { const x = clamp(Math.floor(px) - left, r + 1, NEAR - r - 2), y = clamp(Math.floor(py) - top, r + 1, NEAR - r - 2); g.fillStyle = '#140c1c'; g.fillRect(x - r - 1, y - r - 1, r * 2 + 3, r * 2 + 3); g.fillStyle = color; g.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1); };
    const f = w.npcs.find((n) => n.def.id === 'farmer');
    if (f && !w.farm.mine && w.region !== '린데') dot(f.x, f.y, '#ffffff');
    const at = w.story.goal?.at;
    if (at) dot(at[0], at[1], '#ffe27a');
    this.blink = !this.blink;
    for (const [x, y] of [...w.field.dots, ...w.rival.dots]) dot(x, y, this.blink ? '#ffd23f' : '#ff7a3a', 0);
    dot(p.x, p.y, '#ff5a4a');
  }

  private set(id: string, text: string) {
    if (this.cache.get(id) === text) return;
    this.cache.set(id, text);
    $(id).textContent = text;
  }
  private bar(sel: string, now: number, max: number, label = true) {
    const v = `${Math.ceil(now)} / ${max}`;
    if (this.cache.get(sel) === v) return;
    this.cache.set(sel, v);
    const el = document.querySelector(sel)!;
    (el.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(now / max, 0, 1)})`;
    if (label) el.lastElementChild!.textContent = v;
  }

  update(dt: number, toScreen: (x: number, y: number) => [number, number]) {
    const { w } = this, p = w.player;
    const sword = p.job === '무초검', full = w.cut.ready;
    this.bar('.bar.hp', p.hp, w.maxHp); this.bar('.bar.xp', p.exp, needExp(p.level), false);
    // 무초검에게는 MP 대신 기세가 있다
    const mp = document.querySelector<HTMLElement>('.bar.mp')!;
    mp.classList.toggle('fury', sword); mp.classList.toggle('full', full);
    if (sword) { this.bar('.bar.mp', p.fury, FULL, false); this.set2(mp.lastElementChild as HTMLElement, full ? '한칼 사용 가능' : '기세'); } else this.bar('.bar.mp', p.mp, w.maxMp);
    show($('cut'), sword); $('cut').classList.toggle('full', full);
    if (this.cache.get('fury') !== String(Math.floor(p.fury))) { this.cache.set('fury', String(Math.floor(p.fury))); $('cut').style.setProperty('--k', String(p.fury / FULL)); }
    this.set('lv', `Lv.${p.level}`); this.set('nick', p.name);
    this.set('real', hhmm(w.clock.real)); this.set('phase', w.clock.phase);
    $('open').classList.toggle('new', p.points > 0 || this.unread.size > 0);
    $('roll').classList.toggle('wait', p.rollCd > 0 && p.state !== 'roll');
    document.body.classList.toggle('fight', w.inCombat);
    document.body.classList.toggle('busy', this.talking || this.statusOpen || this.itemOpen);
    document.body.classList.toggle('held', !!w.story.focus);
    document.body.classList.toggle('talking', this.talking);
    const near = this.said ? undefined : w.near, digging = p.state === 'hoe';
    show($('talk'), !!near || digging);
    if (near || digging) this.set('talk', digging ? '그만' : { talk: '대화', hoe: '밭 갈기', sow: '심기', reap: '거두기', look: '살펴보기' }[near!.what]);
    this.set('attack-label', digging ? '괭이질' : '공격');
    const hand = digging ? '괭이' : p.worn.무기;
    if (this.cache.get('hand') !== hand) { this.cache.set('hand', hand); this.stamp('attack', hand, innerHeight < 460 ? 1 : 2); }
    show($('till'), p.job === '만묘농');
    $('till').classList.toggle('wait', p.tillCd > 0);
    this.set('till-label', p.tillCd > 0 ? `${Math.ceil(p.tillCd)}` : '밭갈이');

    const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
    const state = [...(w.isTilled(p.x, p.y) ? ['경작지'] : []), ...p.fed.map((f) => `${f.name} ${mmss(f.left)}`)].join('\n');
    if (this.cache.get('state') !== state) { this.cache.set('state', state); $('state').innerHTML = state.split('\n').filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join(''); }
    this.set('gold', `${p.gold.toLocaleString()}G`);
    this.set('worth', p.gold ? `팔면 ${w.life.worth(p.gold, w.clock.day).toLocaleString()}원` : '');
    this.goal(toScreen);
    const now = w.story.now || !!w.story.frozen;
    const slice = w.story.frozen === 'cut';
    show($('now'), now); $('attack').classList.toggle('now', now && !slice); $('cut').classList.toggle('now', slice);
    if (now) { const [x, y] = toScreen(p.x, p.y - 2.3); $('now').style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`; }
    this.set('now', slice ? '지금 한칼' : w.story.frozen ? '지금 공격' : '지금');
    this.plot(dt);

    const away = (e: { x: number; y: number }) => Math.hypot(e.x - p.x, e.y - p.y), boss = w.enemies.filter((e) => e.crowned && e.alive && e.angry && away(e) < 16).sort((a, b) => away(a) - away(b))[0];
    show($('boss'), !!boss);
    if (boss) {
      const b = $('boss');
      this.set2(b.firstElementChild as HTMLElement, `Lv.${boss.level} ${boss.name}`); this.bar('#boss .bar', boss.hp, boss.maxHp, false);
      // 튕겨낼 때마다 하나씩 깨진다
      this.set2(b.lastElementChild as HTMLElement, boss.broken ? '자세가 무너졌다' : boss.fullGuard ? '◆'.repeat(Math.max(0, boss.guard)) + '◇'.repeat(boss.fullGuard - Math.max(0, boss.guard)) : '');
      b.classList.toggle('down', boss.broken);
    }
    if (this.found.length && !this.statusOpen && !this.itemOpen && (this.found[0].left -= dt) <= 0) { this.found.shift(); this.lootCard(); }

    this.regionT += dt; this.cardT += dt;
    // 제목이 떠 있는 동안 알림과 말풍선은 기다린다
    const carded = this.cardT < 3;
    document.body.classList.toggle('carded', carded);
    $('card').className = this.cardT < 0.05 ? 'pre' : carded ? 'on' : '';
    // 우두머리 이름이나 제목과 겹치면 지역 이름은 띄우지 않는다
    $('region').className = boss || carded ? '' : this.regionT < 0.1 ? 'pre' : this.regionT < 2.4 ? 'on' : '';
    if (!this.band && this.bands.length) {
      const { text, after } = this.bands.shift()!, span = $('notice').firstElementChild as HTMLElement;
      span.textContent = text; show($('notice'), true); $('notice').className = '';
      this.band = { t: 0, time: (innerWidth + span.offsetWidth) / 150, after };
      this.hooks.sound('system');
    }
    if (this.band) {
      const b = this.band, box = $('notice'), span = box.firstElementChild as HTMLElement;
      b.t += dt;
      if (b.t < b.time) span.style.transform = `translateX(${Math.round(innerWidth - b.t * 150)}px)`;
      else if (b.after && b.t < b.time + 0.4) { if (box.className !== 'after') { box.className = 'after'; span.style.transform = ''; span.textContent = b.after; } }
      else { this.band = undefined; show(box, false); }
      document.body.classList.toggle('banded', !!this.band);
    }

    while (!carded && this.lines.length < 3 && this.queue.length) {
      const { text, kind } = this.queue.shift()!, li = document.createElement('li');
      li.className = kind; li.textContent = text;
      $('log').append(li);
      this.lines.push({ el: li, left: 2.5 + text.length * 0.02 });
      this.hooks.sound('system');
    }
    for (let i = this.lines.length - 1; !carded && i >= 0; i--) {
      const l = this.lines[i];
      l.left -= dt;
      if (l.left < 0.3) l.el.classList.add('out');
      if (l.left < 0) { l.el.remove(); this.lines.splice(i, 1); }
    }

    // 말풍선은 왼쪽 위 정보, 알림, 다른 말풍선과 겹치지 않게 비켜 선다
    const taken: { r: Box; up: boolean; id?: string }[] = [];
    if (this.barks.size) {
      for (const id of ['vital', 'side', 'map', 'clock', 'open', ...(boss ? ['boss'] : []), ...(this.lines.length && !carded ? ['log'] : [])]) taken.push({ r: $(id).getBoundingClientRect(), up: false });
      if (now) taken.push({ r: $('now').getBoundingClientRect(), up: true });
    }
    // 낮은 화면은 좁으니 화면 밖에서 하는 말은 하나만 보인다. 구경꾼보다 이야기하는 사람이 먼저다
    const low = innerHeight < 460; let far = 0;
    for (const [id, b] of low ? [...this.barks].sort(([m], [n]) => +m.startsWith('u_') - +n.startsWith('u_')) : this.barks) {
      const n = w.npcs.find((o) => o.def.id === id);
      if (!n || n.gone || n.talking || (b.left -= dt) <= 0) { b.el.remove(); this.barks.delete(id); continue; }
      // 화면 밖에서 하는 말은 가장자리에 걸고 누가 하는지 밝힌다
      const [x, y] = toScreen(n.x, n.y - 2.1), half = b.el.offsetWidth / 2 + 6, high = b.el.offsetHeight, tx = clamp(x, half, Math.max(half, innerWidth - half));
      let ty = clamp(y, high + 6, innerHeight - 24);
      const away = Math.abs(tx - x) > half || Math.abs(ty - y) > 30;
      b.el.dataset.who = away || b.moved ? n.def.name : '';
      const mute = low && away && far++ > 0;
      b.el.style.visibility = mute ? 'hidden' : '';
      if (mute) continue;
      for (let i = 0, down = false; i < 8; i++) {
        const hit = taken.find(({ r }) => r.width && tx + half > r.left && tx - half < r.right && ty > r.top && ty - high < r.bottom);
        if (!hit) break;
        // 비켜 설 데가 없으면 먼저 한 말을 치운다
        if (i === 7) { const old = taken.find((o) => o.id)?.id; if (old) this.barks.get(old)!.left = 0; }
        // 위로 비켰다가 또 막히면 그다음부터는 아래로만 비킨다
        if (hit.up && !away && !down && hit.r.top - 4 - high > 60) ty = hit.r.top - 4; else { ty = hit.r.bottom + 4 + high; down = true; }
      }
      if (Math.abs(ty - y) > 44) b.moved = true;
      taken.push({ r: { left: tx - half, right: tx + half, top: ty - high, bottom: ty, width: half * 2 }, up: true, id });
      b.el.style.transform = `translate(${Math.round(tx)}px,${Math.round(ty)}px) translate(-50%,-100%)`;
    }
    for (let i = this.chats.length - 1; i >= 0; i--) {
      const c = this.chats[i];
      if ((c.left -= dt) < 1) c.el.classList.add('out');
      if (c.left < 0) { c.el.remove(); this.chats.splice(i, 1); }
    }

    if (this.said) {
      const s = this.said, [who, line] = this.lineOf(s), all = s.n >= line.length;
      s.n = Math.min(line.length, s.n + dt * 42);
      this.set('line', line.slice(0, Math.floor(s.n)));
      this.set('who', who); this.portrait(who);
      const last = s.i === s.speech.lines.length - 1, ask = all && last && !!s.speech.choices, box = $('dialog');
      if (ask && !s.asked) box.querySelector('.choices')!.innerHTML = s.speech.choices!.map((c, i) => `<button type="button" data-n="${i}">${esc(c.label)}</button>`).join('');
      if (ask) s.asked += dt;
      box.classList.toggle('typing', !all || ask);
    }
  }

  /** 지금 할 일과 그쪽을 가리키는 표시 */
  private goal(toScreen: (x: number, y: number) => [number, number]) {
    const { w } = this, p = w.player, g = this.said || w.story.focus ? undefined : w.story.goal, box = $('todo'), mark = $('mark');
    show(box, !!g);
    box.classList.toggle('hot', !!g?.hot); mark.classList.toggle('hot', !!g?.hot);
    if (g) {
      const key = `${g.text}|${g.note ?? ''}|${g.done?.toFixed(3) ?? ''}`;
      if (this.cache.get('todo') !== key) {
        this.cache.set('todo', key);
        const [t, n, bar] = [...box.children] as HTMLElement[];
        t.textContent = g.text; n.textContent = g.note ?? ''; show(n, !!g.note); show(bar, g.done !== undefined);
        (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(g.done ?? 0, 0, 1)})`;
      }
    }
    const at = g?.at, far = at ? Math.hypot(at[0] - p.x, at[1] - p.y) : 0;
    show(mark, !!at && far > 2.4);
    if (!at || far <= 2.4) return;
    const [x, y] = toScreen(at[0], at[1] - 2.3), pad = 34, top = 64, inside = x > pad && x < innerWidth - pad && y > top && y < innerHeight - pad;
    const mx = innerWidth / 2, my = innerHeight / 2, k = inside ? 1 : Math.min((x > mx ? innerWidth - pad - mx : mx - pad) / Math.max(1, Math.abs(x - mx)), (y > my ? innerHeight - pad - my : my - top) / Math.max(1, Math.abs(y - my)));
    let sx = mx + (x - mx) * k, sy = my + (y - my) * k;
    // 구석의 창과 버튼을 가리지 않게 비켜 준다
    if (!inside) {
      const left = $('side').getBoundingClientRect(), map = $('map').getBoundingClientRect();
      if (sx < left.right + 20) sy = Math.max(sy, left.bottom + 26);
      if (sx > innerWidth - 150) sy = Math.max(sy, map.bottom + 26);
      if (!document.body.classList.contains('keys')) { if (sx < 230) sy = Math.min(sy, innerHeight - 220); if (sx > innerWidth - 240) sy = Math.min(sy, innerHeight - 250); }
      const chat = $('chat').getBoundingClientRect();
      if (this.chats.length && sx > chat.left - 20 && sx < chat.right + 20) sy = Math.min(sy, chat.top - 44);
    }
    mark.style.transform = `translate(${Math.round(sx)}px,${Math.round(sy)}px)`;
    (mark.firstElementChild as HTMLElement).style.transform = inside ? '' : `rotate(${Math.atan2(y - my, x - mx) - Math.PI / 2}rad)`;
    mark.classList.toggle('edge', !inside);
    this.set2(mark.lastElementChild as HTMLElement, inside ? '' : `${Math.round(far)}m`);
  }
  /** 사람이 하는 말이면 얼굴을 같이 띄운다 */
  private portrait(who: string) {
    if (this.cache.get('face') === who) return;
    this.cache.set('face', who);
    const { w } = this, box = $<HTMLCanvasElement>('face'), char = !who ? '' : who === w.player.name ? w.player.look : w.npcs.find((n) => n.def.name === who)?.def.char ?? '';
    show(box, !!char);
    if (char) void this.hooks.face(char).then((f) => { if (this.cache.get('face') !== who) return; box.width = f.width; box.height = f.height; box.getContext('2d')!.drawImage(f, 0, 0); });
  }
  private set2(el: HTMLElement, text: string) { if (el.textContent !== text) el.textContent = text; }

  // ---- 대화 ----
  private lineOf(s: Said): [string, string] { const l = s.speech.lines[s.i]; return typeof l === 'string' ? [s.who, l] : l; }
  say(speech: Speech, who: string, done: () => void) {
    const box = $('dialog');
    box.classList.toggle('system', !!speech.system);
    box.querySelector('.choices')!.textContent = '';
    this.said = { speech, who: speech.system ? '' : who, i: 0, n: 0, done, asked: 0 };
    box.hidden = false;
    this.hooks.sound(speech.system ? 'system' : 'tap');
  }
  next() {
    const s = this.said;
    if (!s) return;
    if (s.n < this.lineOf(s)[1].length) { s.n = 999; return; }
    if (s.i === s.speech.lines.length - 1 && s.speech.choices) return;
    this.hooks.sound('tap');
    if (++s.i < s.speech.lines.length) { s.n = 0; return; }
    this.shut(s);
  }
  /** 선택지는 뜨자마자 눌리지 않는다. 대사를 넘기던 손가락이 잘못 고르는 일을 막는다 */
  choose(n: number) {
    const s = this.said, c: Choice | undefined = s?.speech.choices?.[n];
    if (!s || !c || s.asked < 0.35) return;
    this.hooks.sound('tap');
    const then = c.pick();
    if (then) this.say(then, s.who, s.done); else this.shut(s);
  }
  private shut(s: Said) { this.said = undefined; $('dialog').hidden = true; s.done(); s.speech.end?.(); }
  /** 접속이 끝나면 떠 있던 창을 다 치운다 */
  clear() {
    if (this.said) this.shut(this.said);
    if (this.statusOpen) { $('status').hidden = true; this.hooks.opened(false); }
    for (const l of this.lines) l.el.remove();
    for (const b of this.barks.values()) b.el.remove();
    for (const c of this.chats) c.el.remove();
    show($('now'), false);
    this.barks.clear(); this.chats = []; this.shutItem(); this.smithy.shut(); this.found = []; this.lootCard();
    this.lines = []; this.queue = []; this.bands = []; this.band = undefined; this.regionT = this.cardT = 9; $('card').className = ''; document.body.classList.remove('carded');
    show($('notice'), false); document.body.classList.remove('banded');
  }

  // ---- 상태창 (5장) ----
  toggleStatus(on = !this.statusOpen) {
    if (on === this.statusOpen || this.said || this.itemOpen || this.smithy.open || this.w.story.focus) return;
    $('status').hidden = !on;
    this.hooks.sound(on ? 'window_open' : 'window_close');
    this.hooks.opened(on);
    this.credits = this.leaving = false;
    if (on && this.unread.size) this.tab = 'lore';
    if (on) this.page();
  }
  private act(d: DOMStringMap) {
    if (d.stat) { this.hooks.spend(d.stat as (typeof STATS)[number]); this.hooks.sound('tap'); }
    if (d.wear !== undefined) { this.w.player.shownTitle = this.w.player.shownTitle === d.wear ? '' : d.wear; this.hooks.sound('tap'); }
    if (d.opt === 'sound') this.hooks.volume(louder(this.hooks.volume()));
    if (d.opt === 'music') this.hooks.tune(louder(this.hooks.tune()));
    if (d.eat) this.w.eat(d.eat);
    if (d.put) { this.w.loot.wear(d.put); this.hooks.sound('draw'); }
    if (d.dex) { this.pick = this.pick === d.dex ? '' : d.dex; this.hooks.sound('tap'); }
    if (d.opt === 'out') { if (!this.leaving) this.leaving = true; else { this.toggleStatus(false); this.hooks.logout(); return; } } else this.leaving = false;
    if (d.opt === 'full') this.fullscreen();
    if (d.opt === 'who') { this.credits = true; void this.people(); return; }
    this.page();
  }
  private fullscreen() {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }, doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    try {
      if (doc.fullscreenElement ?? doc.webkitFullscreenElement) void (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
      else if (el.requestFullscreen) el.requestFullscreen().catch(() => this.message('[이 창에서는 전체 화면을 쓸 수 없습니다.]', 'warn'));
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else this.message('[이 창에서는 전체 화면을 쓸 수 없습니다.]', 'warn');
    } catch { this.message('[이 창에서는 전체 화면을 쓸 수 없습니다.]', 'warn'); }
  }

  page() {
    if (this.credits) return;
    const { w } = this, p = w.player;
    for (const b of document.querySelectorAll<HTMLElement>('#status nav button')) b.setAttribute('aria-pressed', String(b.dataset.tab === this.tab));
    $('page').innerHTML = {
      stat: () => `<dl><dt>닉네임</dt><dd>${esc(p.name)}</dd><dt>칭호</dt><dd>${esc(p.shownTitle || '없음')}</dd><dt>레벨</dt><dd>${p.level}</dd><dt>경험치</dt><dd>${p.exp} / ${needExp(p.level)}</dd>
        <dt>직업</dt><dd>${p.job === '무직' ? '무직' : `${p.job} (${GRADES[p.grade]})`}</dd><dt>HP</dt><dd>${Math.ceil(p.hp)} / ${w.maxHp}</dd></dl><hr>
        <div class="stats">${STATS.map((s) => `<div><dfn>${s}</dfn><span>${p.stats[s]}</span>${p.points ? `<button type="button" data-stat="${s}" aria-label="${s} 올리기">+</button>` : ''}</div>`).join('')}${p.hidden.인내 === undefined ? '' : `<div><dfn>인내</dfn><span>${p.hidden.인내}</span></div>`}<div><dfn style="width:auto">남은 포인트</dfn><span>${p.points}</span></div></div>`,
      skill: () => (p.job === '무초검' ? this.sword() : p.job === '만묘농' ? `<ul><li>[기본 공격]</li><li>[밭갈이] 발밑 3×3 땅을 단숨에 간다. 쿨타임 20초<br><small>내가 간 땅 위에서 공격력 +${Math.round((w.work.power[0] - 1) * 100)}%, 받는 피해 −${Math.round((1 - w.work.power[1]) * 100)}%. 간 이랑 ${w.farm.total.toLocaleString()}</small></li></ul>` : '<ul><li>[기본 공격]</li></ul><hr><small>배운 스킬이 없습니다.</small>'),
      title: () => (p.titles.length ? `<ul>${p.titles.map((t) => `<li>${esc(t)} <button type="button" data-wear="${esc(t)}">${p.shownTitle === t ? '내리기' : '내걸기'}</button></li>`).join('')}</ul><hr><small>얻은 칭호의 효과는 내걸지 않아도 전부 적용됩니다.</small>` : '<small>획득한 칭호가 없습니다.</small>'),
      bag: () => { const all = Object.entries(p.bag); return `<dl><dt>골드</dt><dd>${p.gold.toLocaleString()}G</dd><dt>재료 값</dt><dd>${w.bagWorth(false).toLocaleString()}G</dd></dl><hr>${all.length ? `<ul class="bag">${all.map(([k, n]) => `<li><b>${esc(k)}</b> ×${n}${ITEMS[k].food ? `<button type="button" data-eat="${esc(k)}">먹기</button>` : ''}<small>${esc(ITEMS[k].note)}</small></li>`).join('')}</ul>` : '<small>가방이 비었습니다.</small>'}<hr><small>쓰러지면 가방에 든 것의 10~20%가 사라집니다. 재료는 잡화점에서 팔 수 있습니다.</small>`; },
      gear: () => this.wardrobe(),
      lore: () => { const all = [...w.life.lore].reverse().filter((k) => LORE[k]); const html = all.length ? `<div class="lore">${all.map((k) => `<h3>${esc(LORE[k].title)}${this.unread.has(k) ? ' <em>새 기록</em>' : ''}</h3><p>${esc(LORE[k].text)}</p>`).join('')}</div><hr><small>${all.length} / ${Object.keys(LORE).length}. 보고 들은 내용이 여기에 기록됩니다.</small>` : '<small>아직 기록이 없습니다.</small>'; this.unread.clear(); return html; },
      opt: () => { return `<div class="opt"><button type="button" data-opt="sound">소리: ${loud(this.hooks.volume())}</button><button type="button" data-opt="music">음악: ${loud(this.hooks.tune())}</button><button type="button" data-opt="full">전체 화면</button><button type="button" data-opt="out">${this.leaving ? '한 번 더 누르면 오늘 접속을 마칩니다' : '로그아웃'}</button><button type="button" data-opt="who">만든 사람들</button></div><hr><small>${w.clock.day}일째 접속 (${dateOf(w.clock.day).m}월 ${dateOf(w.clock.day).d}일). 5초마다 저절로 저장합니다.</small>`; },
    }[this.tab]!();
  }
  /** 낀 것, 가진 것, 도감. 아직 못 본 것은 그림자로만 보인다 */
  private wardrobe() {
    const { w } = this, p = w.player, pct = (n: number) => `${(n * 100).toFixed(1)}%`, name = (id: string) => esc(called(id, w.loot.plus(id))), tint = (id: string) => `--c:${id ? TINT[GEAR[id].grade] : '#5d7d95'}`;
    const worn = SLOTS.map((slot) => { const id = p.worn[slot]; return `<li style="${tint(id)}">${id ? boxed(id, 2) : '<span class="slot none"></span>'}<div><small>${slot}</small><b>${id ? name(id) : '비어 있음'}</b>${id ? `<p class="nums">${this.versus(id)}</p><p>${esc(GEAR[id].perk ?? GEAR[id].note)}</p>` : ''}</div></li>`; }).join('');
    const rest = p.own.filter((id) => p.worn[GEAR[id].slot] !== id).sort((a, b) => SLOTS.indexOf(GEAR[a].slot) - SLOTS.indexOf(GEAR[b].slot) || gradeOf(b) - gradeOf(a) || GEAR[b].power - GEAR[a].power);
    const row = (id: string) => `<li style="${tint(id)}">${boxed(id)}<div><b>${name(id)}</b>${p.spare[id] ? ` <small>${1 + p.spare[id]}개</small>` : ''}<p class="nums">${this.versus(id)}</p><p>${esc(GEAR[id].perk ?? GEAR[id].note)}</p></div><button type="button" data-put="${esc(id)}">장착</button></li>`;
    const from = (id: string) => [...new Set(GEAR[id].from!.map((k) => (k === 'elite' ? '정예 몬스터' : ENEMIES[k].name)))].join(', '), { pick } = this, seen = p.seen.includes(pick);
    return `<ul class="worn">${worn}</ul>
      <dl><dt>공격력</dt><dd>${attackPower(p.stats, w.loot.force).toFixed(1)}</dd><dt>방어력</dt><dd>${Math.round(defense(p.stats) + w.loot.armor + w.fed('defense'))}</dd><dt>치명타</dt><dd>${pct(Math.min(0.75, critRate(p.stats) + w.loot.perk('crit')))}</dd><dt>쇳조각</dt><dd>${p.scrap}개</dd></dl>
      ${rest.length ? `<hr><ul class="rest">${rest.map(row).join('')}</ul>` : ''}<hr>
      <h3>도감 ${FOUND.filter((id) => p.seen.includes(id)).length} / ${FOUND.length}</h3>
      <div class="dex">${FOUND.map((id) => `<button type="button" data-dex="${esc(id)}" style="${tint(id)}" class="${p.seen.includes(id) ? '' : 'no'}" aria-pressed="${pick === id}" aria-label="${p.seen.includes(id) ? esc(id) : '아직 못 본 것'}">${pic(id)}</button>`).join('')}</div>
      <p class="tell">${!pick ? '아직 얻지 못한 장비는 그림자로 보인다. 누르면 어디서 나오는지 볼 수 있다.' : `<b style="${tint(pick)}">${seen ? esc(pick) : `${GEAR[pick].grade} ${GEAR[pick].slot}`}</b> ${seen ? esc(GEAR[pick].note) : ''} <small>드롭: ${from(pick)}${seen ? `. 팔면 ${this.cost(pick)}원` : ''}</small>`}</p>`;
  }
  /** 무초검의 기본 공격이 어디까지 자랐는지. 다음 것 하나만 미리 보인다 */
  private sword() {
    const p = this.w.player, next = MASTERY[p.rank];
    return `<ul><li>[기본 공격] 숙련 ${p.rank}단계<br><small>공격력 +${Math.round((this.w.edge - 1) * 100)}%. 적중 ${p.mastery.toLocaleString()}회. 튕겨내기 ${p.parries.toLocaleString()}회</small></li><li>[한칼]<br><small>기세가 가득 차면 쓸 수 있다. 앞으로 돌진하며 지나온 자리의 적을 모두 베어 공격력의 ${Math.round(CUT.mult * (1 + this.w.loot.perk('cut')) * 100)}% 피해를 준다. 사용 ${this.w.cut.used.toLocaleString()}회</small></li></ul><hr>
      <ul class="bag">${MASTERY.slice(0, p.rank).map((m) => `<li><b>${m.name}</b><small>${m.note}</small></li>`).join('')}${next ? `<li class="next"><b>${next.name}</b><small>${next.note}. ${(next.at - p.mastery).toLocaleString()}회 더 적중하면 열린다</small></li>` : ''}</ul><hr><small>스킬은 배울 수 없습니다.</small>`;
  }
  private async people() {
    const c = await loadJson<Credits>('credits.json');
    const item = (x: Credit) => `<h3>${esc(x.title)}</h3><p>${esc(x.authors)}<br>${esc(x.license)} · <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a></p>`;
    $('page').innerHTML = `<div class="credit"><h3>캐릭터 조각</h3><p>${c.lpc.map(esc).join(', ')}</p><p>Universal LPC Spritesheet Character Generator</p>${c.art.map(item).join('')}<h3>음악</h3>${c.music.map(item).join('')}<h3>소리</h3>${c.sound.map(item).join('')}<h3>글꼴</h3><p>갈무리 (Galmuri), Lee Minseo · SIL Open Font License 1.1</p></div>`;
    $('page').scrollTop = 0;
  }
}
