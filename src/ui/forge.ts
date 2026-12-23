import { FORGE, FORGE_HEAT, GEAR, MAX_PLUS, TINT, forged, gradeOf } from '../content/gear';
import { called } from '../sim/loot';
import type { World } from '../sim/world';
import { boxed } from './icons';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** 받침이 있는 말인지. 조사를 고를 때 쓴다 */
const batchim = (s: string) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 > 0; };
/** 망치가 내려오는 때와 결과가 나오는 때 (밀리초) */
const HITS = [60, 360, 660], DONE = 940;

/** 대장간 창. 왼쪽에서 고르고 오른쪽에서 두드린다 */
export class Forge {
  private what: 'up' | 'melt' = 'up';
  private id = '';
  private said = ''; private tone = '';
  /** 귀한 것은 두 번 눌러야 녹는다 */
  private sure = false;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private w: World, private hooks: { sound: (id: string) => void; opened: (on: boolean) => void }) {
    $('forge').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) { if (e.target === $('forge')) this.shut(); return; }
      b.blur();
      const { act, id, tab } = b.dataset;
      if (act === 'shut') this.shut();
      else if (act === 'go') this.go();
      else if (this.timers.length) return;
      else if (tab) { this.hooks.sound('tap'); this.turn(tab as 'up' | 'melt'); }
      else if (id) { this.hooks.sound('tap'); this.id = id; this.said = ''; this.sure = false; this.draw(); }
    });
  }

  get open() { return !$('forge').hidden; }
  private get smith() { return this.w.npcs.find((n) => n.def.id === 'smith')!; }

  show(what: 'up' | 'melt') {
    this.w.hush(); this.smith.talking = true;
    $('forge').hidden = false; this.hooks.sound('window_open'); this.hooks.opened(true);
    this.turn(what);
  }
  shut() {
    if (!this.open) return;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    $('forge').hidden = true; this.hooks.sound('window_close'); this.hooks.opened(false);
    this.w.endTalk(this.smith);
  }
  private turn(what: 'up' | 'melt') { this.what = what; this.id = ''; this.said = ''; this.sure = false; this.draw(); $('rack').scrollTop = $('rack').scrollLeft = 0; }

  private get list() {
    const { w } = this, p = w.player, on = (id: string) => (p.worn[GEAR[id].slot] === id ? 1 : 0);
    if (this.what === 'melt') return w.loot.meltable.map((m) => m.id).sort((a, b) => gradeOf(a) - gradeOf(b));
    return p.own.filter((id) => GEAR[id].slot !== '장신구' && GEAR[id].power > 0).sort((a, b) => on(b) - on(a) || forged(b, w.loot.plus(b)) - forged(a, w.loot.plus(a)));
  }

  /** 큰 단추. 강화하거나 녹인다 */
  go() {
    if (!this.open || !this.id || this.timers.length) return;
    if (this.what === 'melt') { this.melt(); return; }
    const { w, id } = this, { loot } = w, step = FORGE[loot.plus(id)];
    if (!loot.canForge(id) || w.player.gold < step.gold || w.player.scrap < step.scrap) return;
    this.said = ''; this.tone = ''; this.draw();
    const piece = $('piece');
    $('strike').setAttribute('disabled', '');
    this.timers = HITS.map((t) => setTimeout(() => { this.hooks.sound('anvil'); piece.classList.add('hit'); setTimeout(() => piece.classList.remove('hit'), 90); }, t));
    this.timers.push(setTimeout(() => {
      this.timers = [];
      const got = loot.forge(id), plus = loot.plus(id);
      this.tone = got; this.said = got === 'up' ? `강화 성공! ${called(id, plus)}` : `강화 실패. 다음 확률이 ${Math.round(FORGE_HEAT * 100)}% 오른다.`;
      this.hooks.sound(got === 'miss' ? 'hoe_stone' : plus >= 5 ? 'level_up' : 'draw');
      this.draw();
    }, DONE));
  }
  private melt() {
    const { w, id } = this;
    if (gradeOf(id) >= 2 && !this.sure) { this.sure = true; this.draw(); return; }
    const n = w.loot.melt(id);
    this.sure = false; this.tone = 'up'; this.said = `${id}${batchim(id) ? '을' : '를'} 녹여 쇳조각 ${n}개를 얻었다.`;
    if (!w.loot.meltable.some((m) => m.id === id)) this.id = '';
    this.draw();
  }

  private draw() {
    const { w, what } = this, p = w.player, { loot } = w, { list } = this;
    if (!list.includes(this.id)) this.id = list[0] ?? '';
    for (const b of document.querySelectorAll<HTMLElement>('#forge nav button')) b.setAttribute('aria-pressed', String(b.dataset.tab === what));
    const on = (id: string) => p.worn[GEAR[id].slot] === id, count = (id: string) => loot.meltable.find((m) => m.id === id)?.count ?? 0;
    $('rack').innerHTML = list.map((id) => `<li><button type="button" data-id="${esc(id)}" aria-pressed="${id === this.id}" style="--c:${TINT[GEAR[id].grade]}">${boxed(id)}<b>${esc(what === 'melt' && p.spare[id] ? id : called(id, loot.plus(id)))}</b><small>${what === 'melt' ? `${count(id)}개` : on(id) ? '장착 중' : ''}</small></button></li>`).join('');
    const box = $('bench'), { id } = this;
    if (!id) { box.innerHTML = `<p class="said ${this.tone}">${this.said}</p><p>${what === 'melt' ? '녹일 장비가 없다. 장착 중인 장비는 녹일 수 없다.' : '강화할 장비가 없다.'}</p>${this.purse()}`; return; }
    const g = GEAR[id], plus = loot.plus(id), r = (n: number) => n.toFixed(1), kind = g.slot === '무기' ? '공격력' : '방어력';
    const head = (name: string, nums: string) => `<div id="piece" style="--c:${TINT[g.grade]}">${boxed(id, 3)}<div><small>${g.grade} ${g.slot}</small><b>${esc(name)}</b><p>${nums}</p></div></div>`;
    if (what === 'melt') {
      const n = loot.yields(id), nth = p.spare[id] ?? 0;
      box.innerHTML = `${head(nth ? id : called(id, plus), `녹이면 쇳조각 ${n}개`)}
        ${g.market ? `<p>거래소에 팔면 ${loot.price(id).toLocaleString()}G <small>오늘 시세로 ${w.life.worth(loot.price(id), w.clock.day).toLocaleString()}원</small></p>` : '<p>거래소에서는 안 팔리는 물건이다.</p>'}
        <p class="said ${this.tone}">${esc(this.said)}</p><button id="strike" type="button" class="key" data-act="go">${this.sure ? '한 번 더 누르면 녹인다' : '녹이기'}</button>${this.purse()}`;
      return;
    }
    if (plus >= MAX_PLUS) { box.innerHTML = `${head(called(id, plus), `${kind} ${r(forged(id, plus))}`)}<p class="said ${this.tone}">${esc(this.said)}</p><p>더는 강화할 수 없다.</p>${this.purse()}`; return; }
    const step = FORGE[plus], heat = Math.round((loot.heat[id] ?? 0) * FORGE_HEAT * 100), poor = p.gold < step.gold, bare = p.scrap < step.scrap;
    box.innerHTML = `${head(called(id, plus), `${kind} ${r(forged(id, plus))} → <i class="up">${r(forged(id, plus + 1))}</i>`)}
      <dl><dt>성공 확률</dt><dd>${Math.round(loot.chance(id) * 100)}%${heat && step.chance < 1 ? ` <small>실패 보정 +${heat}%</small>` : ''}</dd>
      <dt>골드</dt><dd class="${poor ? 'down' : ''}">${step.gold.toLocaleString()} <small>/ ${p.gold.toLocaleString()}</small></dd><dt>쇳조각</dt><dd class="${bare ? 'down' : ''}">${step.scrap} <small>/ ${p.scrap}</small></dd></dl>
      <p class="said ${this.tone}">${esc(this.said)}</p><button id="strike" type="button" class="key" data-act="go"${poor || bare ? ' disabled' : ''}>${poor ? '골드가 모자란다' : bare ? '쇳조각이 모자란다' : `+${plus + 1} 강화`}</button>`;
    if (this.tone === 'up' && this.said) { const piece = $('piece'); piece.classList.add('won'); setTimeout(() => piece.classList.remove('won'), 140); }
  }
  private purse() { const p = this.w.player; return `<p class="purse"><span>골드 ${p.gold.toLocaleString()}</span><span>쇳조각 ${p.scrap}</span></p>`; }
}
