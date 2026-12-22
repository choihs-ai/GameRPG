import { clamp } from '../core/math';
import { loadJson, pixels } from '../core/assets';
import { hhmm } from '../sim/clock';
import type { SimEvent } from '../sim/events';
import type { Npc } from '../sim/npc';
import { attackPower, critRate, defense, maxHp, needExp, STATS } from '../sim/stats';
import type { World } from '../sim/world';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (el: HTMLElement, on: boolean) => { if (el.hidden === on) el.hidden = !on; };

const SWORD = ['..............WW', '.............WLW', '............WLW.', '...........WLW..', '..........WLW...', '.........WLW....', '........WLW.....', '.......WLW......', '..G...WLW.......', '..GG.WLW........', '...GGLW.........', '....GG..........', '...BGGG.........', '..BB..GG........', '.BB.............', 'BB..............'];
const TUMBLE = ['....WWWWW...', '..WWW...WWW.', '.WW.......WW', '.W.........W', 'WW..........', 'W.......W...', 'W......WWW..', 'WW....WWWWW.', '.W.....WWW..', '.WW...WWW...', '..WWWWWW....', '....WW......'];

interface Said { npc: Npc; lines: string[]; i: number; n: number; done: () => void }
interface Credit { title: string; url: string; authors: string; license: string }
interface Credits { art: Credit[]; sound: Credit[]; lpc: string[] }

export interface UiHooks {
  sound: (id: string) => void;
  spend: (stat: (typeof STATS)[number]) => void;
  volume: (v?: number) => number;
  opened: (on: boolean) => void;
}

export class Ui {
  private queue: { text: string; kind: string }[] = [];
  private lines: { el: HTMLElement; left: number }[] = [];
  private said?: Said;
  private tab = 'stat';
  private cache = new Map<string, string>();
  private barkFor?: { npc: string; left: number };
  private credits = false;

  constructor(private w: World, private hooks: UiHooks) {
    const icon = (id: string, art: string[]) => {
      const c = $(id).querySelector('canvas')!, p = pixels(art, { W: '#ffffff', L: '#bfe6f7', G: '#e7c75a', B: '#b07a45' });
      c.width = p.width; c.height = p.height; c.getContext('2d')!.drawImage(p, 0, 0);
    };
    icon('attack', SWORD); icon('roll', TUMBLE);
    $('dialog').addEventListener('pointerdown', () => this.next());
    $('close').addEventListener('click', () => this.toggleStatus(false));
    $('status').addEventListener('pointerdown', (e) => { if (e.target === $('status')) this.toggleStatus(false); });
    for (const b of document.querySelectorAll<HTMLElement>('#status nav button')) b.addEventListener('click', () => { this.tab = b.dataset.tab!; this.credits = false; hooks.sound('tap'); this.page(); });
    $('page').addEventListener('click', (e) => this.act((e.target as HTMLElement).closest('button')?.dataset ?? {}));
  }

  get talking() { return !!this.said; }
  get statusOpen() { return !$('status').hidden; }

  handle(e: SimEvent) {
    if (e.t === 'message') this.message(e.text, e.kind);
    else if (e.t === 'bark') this.barkFor = { npc: e.npc, left: 4 }, this.set('bark', e.text);
    else if (e.t === 'dead') $('fade').classList.add('dead');
    else if (e.t === 'respawn') $('fade').classList.remove('dead');
  }

  // ---- 시스템 메시지 (4-3): 한 번에 셋까지 쌓인다 ----
  message(text: string, kind = 'normal') { this.queue.push({ text, kind }); }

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
    this.bar('.bar.hp', p.hp, w.maxHp); this.bar('.bar.mp', p.mp, w.maxMp); this.bar('.bar.xp', p.exp, needExp(p.level), false);
    this.set('lv', `Lv.${p.level}`); this.set('nick', p.name);
    this.set('real', hhmm(w.clock.real)); this.set('phase', w.clock.phase);
    $('open').classList.toggle('new', p.points > 0);
    $('roll').classList.toggle('wait', p.rollCd > 0 && p.state !== 'roll');
    document.body.classList.toggle('fight', w.inCombat);
    document.body.classList.toggle('busy', this.talking || this.statusOpen);
    show($('talk'), !this.said && !!w.nearNpc);

    while (this.lines.length < 3 && this.queue.length) {
      const { text, kind } = this.queue.shift()!, li = document.createElement('li');
      li.className = kind; li.textContent = text;
      $('log').append(li);
      this.lines.push({ el: li, left: 2.5 + text.length * 0.02 });
      this.hooks.sound('system');
    }
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      l.left -= dt;
      if (l.left < 0.3) l.el.classList.add('out');
      if (l.left < 0) { l.el.remove(); this.lines.splice(i, 1); }
    }

    if (this.barkFor) {
      const n = w.npcs.find((o) => o.def.id === this.barkFor!.npc)!, [x, y] = toScreen(n.x, n.y - 2.1);
      $('bark').style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
      if ((this.barkFor.left -= dt) <= 0) this.barkFor = undefined;
    }
    show($('bark'), !!this.barkFor);

    if (this.said) {
      const s = this.said, line = s.lines[s.i];
      s.n = Math.min(line.length, s.n + dt * 42);
      this.set('line', line.slice(0, Math.floor(s.n)));
      $('dialog').firstElementChild!.classList.toggle('typing', s.n < line.length);
    }
  }

  // ---- 대화 ----
  say(npc: Npc, lines: string[], done: () => void) {
    const box = $('dialog');
    box.querySelector('b')!.textContent = npc.def.name;
    box.querySelector('p')!.id = 'line';
    this.said = { npc, lines, i: 0, n: 0, done };
    box.hidden = false;
    this.hooks.sound('tap');
  }
  next() {
    const s = this.said;
    if (!s) return;
    if (s.n < s.lines[s.i].length) { s.n = 999; return; }
    this.hooks.sound('tap');
    if (++s.i < s.lines.length) { s.n = 0; return; }
    this.said = undefined;
    $('dialog').hidden = true;
    s.done();
  }

  // ---- 상태창 (5장) ----
  toggleStatus(on = !this.statusOpen) {
    if (on === this.statusOpen || this.said) return;
    $('status').hidden = !on;
    this.hooks.sound(on ? 'window_open' : 'window_close');
    this.hooks.opened(on);
    this.credits = false;
    if (on) this.page();
  }
  private act(d: DOMStringMap) {
    if (d.stat) { this.hooks.spend(d.stat as (typeof STATS)[number]); this.hooks.sound('tap'); }
    if (d.wear !== undefined) { this.w.player.shownTitle = this.w.player.shownTitle === d.wear ? '' : d.wear; this.hooks.sound('tap'); }
    if (d.opt === 'sound') this.hooks.volume(this.hooks.volume() > 0 ? (this.hooks.volume() > 0.6 ? 0.5 : 0) : 1);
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
    const { w } = this, p = w.player, pct = (n: number) => `${(n * 100).toFixed(1)}%`;
    for (const b of document.querySelectorAll<HTMLElement>('#status nav button')) b.setAttribute('aria-pressed', String(b.dataset.tab === this.tab));
    $('page').innerHTML = {
      stat: () => `<dl><dt>닉네임</dt><dd>${esc(p.name)}</dd><dt>칭호</dt><dd>${esc(p.shownTitle || '없음')}</dd><dt>레벨</dt><dd>${p.level}</dd><dt>경험치</dt><dd>${p.exp} / ${needExp(p.level)}</dd>
        <dt>직업</dt><dd>무직</dd><dt>HP</dt><dd>${Math.ceil(p.hp)} / ${maxHp(p.stats, p.level)}</dd></dl><hr>
        <div class="stats">${STATS.map((s) => `<div><dfn>${s}</dfn><span>${p.stats[s]}</span>${p.points ? `<button type="button" data-stat="${s}" aria-label="${s} 올리기">+</button>` : ''}</div>`).join('')}<div><dfn style="width:auto">남은 포인트</dfn><span>${p.points}</span></div></div>`,
      skill: () => `<ul><li>[기본 공격]</li></ul><hr><small>배운 스킬이 없습니다.</small>`,
      title: () => (p.titles.length ? `<ul>${p.titles.map((t) => `<li>${esc(t)} <button type="button" data-wear="${esc(t)}">${p.shownTitle === t ? '내리기' : '내걸기'}</button></li>`).join('')}</ul><hr><small>얻은 칭호의 효과는 내걸지 않아도 전부 적용됩니다.</small>` : '<small>획득한 칭호가 없습니다.</small>'),
      gear: () => `<dl><dt>무기</dt><dd>${esc(p.weapon.name)}</dd><dt>공격력</dt><dd>${p.weapon.power}</dd></dl><hr><dl><dt>물리 공격력</dt><dd>${attackPower(p.stats, p.weapon.power).toFixed(1)}</dd><dt>방어력</dt><dd>${defense(p.stats)}</dd><dt>치명타</dt><dd>${pct(critRate(p.stats))}</dd></dl>`,
      opt: () => { const v = this.hooks.volume(); return `<div class="opt"><button type="button" data-opt="sound">소리: ${v > 0.6 ? '크게' : v > 0 ? '작게' : '끔'}</button><button type="button" data-opt="full">전체 화면</button><button type="button" data-opt="who">만든 사람들</button></div><hr><small>5초마다 저절로 저장합니다.</small>`; },
    }[this.tab]!();
  }
  private async people() {
    const c = await loadJson<Credits>('credits.json');
    const item = (x: Credit) => `<h3>${esc(x.title)}</h3><p>${esc(x.authors)}<br>${esc(x.license)} · <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a></p>`;
    $('page').innerHTML = `<div class="credit"><h3>캐릭터 조각</h3><p>${c.lpc.map(esc).join(', ')}</p><p>Universal LPC Spritesheet Character Generator</p>${c.art.map(item).join('')}<h3>소리</h3>${c.sound.map(item).join('')}<h3>글꼴</h3><p>갈무리 (Galmuri), Lee Minseo · SIL Open Font License 1.1</p></div>`;
    $('page').scrollTop = 0;
  }
}
