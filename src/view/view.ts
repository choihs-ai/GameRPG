import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Texture, type WebGLRenderer } from 'pixi.js';
import { clamp, DIR_X, DIR_Y, DOWN, lerp } from '../core/math';
import { loadSheet, type Sheet } from '../core/assets';
import type { SimEvent } from '../sim/events';
import type { Enemy } from '../sim/enemy';
import type { Npc } from '../sim/npc';
import { CHARGED, CHARGE_TIME, COMBO, ROLL } from '../sim/player';
import type { World } from '../sim/world';
import { Actor, type WeaponSheets } from './actor';
import { Fx } from './fx';
import { Ground } from './ground';
import { textTexture } from './text';
import type { LpcFile, MonsterFile } from './types';

const T = 32;
/** 공격 그림에서 칼이 앞을 지나는 장. 이 장이 판정 순간에 오게 맞춘다 */
const IMPACT = { attack1: 3, attack2: 2, attack3: 2, release: 2 };

/** SPEC 10-1. 세로 360 을 기준으로 정수배. 세로로 긴 화면에서는 가로 480 도 지킨다 */
export const scaleFor = (w: number, h: number) => Math.max(1, Math.min(Math.floor(h / 360), Math.floor(w / 480)));

/** 아스테리아 시각마다 화면에 곱하는 색. 사이는 섞는다 */
const LIGHT: [number, number][] = [[0, 0x5d6fae], [5, 0x5d6fae], [6, 0xf8e3cf], [7.5, 0xfff4e4], [9, 0xffffff], [16, 0xffffff], [18, 0xffd9a0], [19.5, 0xe09a7c], [21.5, 0x7a78b4], [23, 0x5d6fae], [24, 0x5d6fae]];
function lightAt(h: number) {
  const i = Math.max(1, LIGHT.findIndex(([t]) => t >= h)), [t0, a] = LIGHT[i - 1], [t1, b] = LIGHT[i], k = (h - t0) / (t1 - t0 || 1);
  const mix = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k)) << s;
  return mix(16) | mix(8) | mix(0);
}

interface EnemyArt { view: Container; body: Sprite; bar: Graphics; label: Sprite; shadow: Sprite }

export class View {
  readonly app = new Application();
  readonly fx = new Fx();
  scale = 3; dpr = 1; width = 0; height = 0;
  /** 타이틀 화면에서는 주인공을 숨기고 카메라가 마을을 훑는다 */
  attract = true;
  private world = new Container();
  /** 시간대 색을 입지 않는 것: 이름표, 숫자, 섬광 */
  private above = new Container();
  private decals = new Container({ sortableChildren: false });
  private shadows = new Container();
  private warn = new Graphics();
  private actors = new Container({ sortableChildren: true });
  private tags = new Container();
  private lamps = new Container();
  private dark = new Sprite(Texture.WHITE);
  private ground!: Ground;
  private props: { s: Sprite; x0: number; x1: number; y0: number; y1: number }[] = [];
  private fountain?: { s: Sprite; frames: Texture[] };
  private hero!: Actor;
  private heroShadow!: Sprite;
  private npcs = new Map<Npc, { a: Actor; shadow: Sprite; tag: Sprite }>();
  private foes = new Map<Enemy, EnemyArt>();
  private dummies: Sprite[] = [];
  private dummyArt!: { old: Texture; new: Texture; oldWhite: Texture; newWhite: Texture };
  private ghosts: { c: Container; t: number }[] = [];
  private cam = { x: 0, y: 0, lx: 0, ly: 0 };
  private shake = 0; private shakeT = 0;
  private time = 0;
  private monsterSheets = new Map<string, Sheet>();
  private weapons = new Map<string, WeaponSheets>();

  constructor(private sim: World, private lpc: LpcFile, private monsters: MonsterFile) {}

  async init(host: HTMLElement) {
    await this.app.init({ preference: 'webgl', antialias: false, background: 0x1d2b1c, autoStart: false, sharedTicker: false, width: 8, height: 8, roundPixels: true, powerPreference: 'high-performance' });
    // 한 번에 묶는 그림을 16장으로 못 박는다. PixiJS 8.24 는 그래픽 메모리를 잃었다 되살아날 때 16번째 칸까지만 비워서, 더 묶으면 나머지가 검게 나온다
    (this.app.renderer as WebGLRenderer).limits.maxBatchableTextures = 16;
    host.appendChild(this.app.canvas);
    this.decals.addChild(this.shadows, this.warn, this.fx.low);
    this.dark.blendMode = 'multiply';
    this.above.addChild(this.fx.high, this.tags);
    this.app.stage.addChild(this.world, this.dark, this.lamps, this.above);
    const { area, tiles, props } = this.sim.map;
    const ground = await loadSheet('tiles/ground.png');
    this.ground = new Ground(this.sim.map, ground.image);
    this.world.addChild(this.ground.view, this.decals, this.actors);
    const sheets = { town: await loadSheet('tiles/town.png'), field: await loadSheet('tiles/field.png') };

    // 동서 성벽은 위에서 본 돌길 모양으로 세운다
    const wall = tiles.props.city_wall;
    for (let y = 3; y < area.h; y++) for (const x of [0, area.w - 1]) {
      const s = new Sprite(sheets.town.get(wall.x, wall.y + 32, 32, 32));
      s.position.set(x * T, y * T); s.tint = 0xd8d2cc; s.zIndex = 0;
      this.actors.addChild(s);
      this.props.push({ s, x0: x * T, x1: x * T + 32, y0: y * T, y1: y * T + 32 });
    }
    for (const p of props) {
      const d = tiles.props[p.name], w = p.cell ? 32 : d.w, h = p.cell ? 32 : d.h;
      const s = new Sprite(sheets[d.sheet].get(d.x + (p.cell ? p.cell[0] * 32 : 0), d.y + (p.cell ? p.cell[1] * 32 : 0), w, h));
      s.position.set(Math.round(p.x * T - w / 2), Math.round(p.y * T - h));
      s.zIndex = (p.sort ?? p.y) * T;
      this.actors.addChild(s);
      this.props.push({ s, x0: s.x, x1: s.x + w, y0: s.y, y1: s.y + h });
      if (p.name === 'fountain_1') this.fountain = { s, frames: [1, 2, 3].map((n) => { const f = tiles.props[`fountain_${n}`]; return sheets.town.get(f.x, f.y, f.w, f.h); }) };
      if (/^(lamp|lantern)/.test(p.name)) {
        const l = new Sprite(this.fx.glow);
        l.anchor.set(0.5); l.blendMode = 'add'; l.position.set(p.x * T, p.y * T - 14);
        this.lamps.addChild(l);
      }
    }
    // 창문에서 새는 불빛
    for (const p of props) if (/^(inn|guild|manor|house|bookstore|shop|barracks|exchange)/.test(p.name)) {
      const l = new Sprite(this.fx.glow);
      l.anchor.set(0.5); l.blendMode = 'add'; l.position.set(p.x * T, p.y * T - 24); l.scale.set(1.6, 0.8);
      this.lamps.addChild(l);
    }
    const dummy = (n: string, white: boolean) => { const d = tiles.props[n]; return sheets.town.get(d.x, d.y, d.w, d.h, white); };
    this.dummyArt = { old: dummy('dummy_old', false), new: dummy('dummy_new', false), oldWhite: dummy('dummy_old', true), newWhite: dummy('dummy_new', true) };
    for (const d of this.sim.dummies) {
      const s = new Sprite(this.dummyArt.old);
      s.anchor.set(0.5, 1); s.position.set(d.x * T, d.y * T); s.zIndex = d.y * T - 12; // 나란히 서면 치는 사람이 앞에 온다
      this.actors.addChild(s); this.dummies.push(s);
      this.addShadow().position.set(d.x * T, d.y * T - 2);
    }

    await Promise.all(this.sim.npcs.map(async (n) => {
      const a = new Actor(this.lpc, n.def.char, await loadSheet(`chars/${n.def.char}.png`), n.def.weapon, n.def.weapon ? await this.weapon(n.def.weapon) : undefined);
      const tag = new Sprite(textTexture(n.def.name, n.def.user ? '#ffffff' : '#b9e89a'));
      tag.anchor.set(0.5, 1);
      this.tags.addChild(tag);
      this.actors.addChild(a.view);
      this.npcs.set(n, { a, shadow: this.addShadow(), tag });
    }));
    for (const id of new Set(this.sim.enemies.map((e) => e.kind.sheet))) this.monsterSheets.set(id, await loadSheet(`monsters/${id}.png`));
    this.heroShadow = this.addShadow();
    await this.dress();
    this.resize();
    this.snap();
  }

  private addShadow() {
    const s = new Sprite(this.fx.shadow);
    s.anchor.set(0.5); s.alpha = 0.32;
    this.shadows.addChild(s);
    return s;
  }
  private async weapon(id: string): Promise<WeaponSheets> {
    let w = this.weapons.get(id);
    if (!w) { const [under, over] = await Promise.all([loadSheet(`weapons/${id}_under.png`), loadSheet(`weapons/${id}_over.png`)]); this.weapons.set(id, (w = { under, over })); }
    return w;
  }
  /** 외형이나 무기가 바뀌었을 때 다시 입힌다 */
  async dress() {
    const { look, weapon } = this.sim.player;
    const [sheet, w] = await Promise.all([loadSheet(`chars/${look}.png`), this.weapon(weapon.sheet)]);
    this.hero?.view.destroy({ children: true });
    this.hero = new Actor(this.lpc, look, sheet, weapon.sheet, w);
    this.actors.addChild(this.hero.view);
  }

  resize() {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const host = this.app.canvas.parentElement!;
    this.width = Math.max(1, Math.round(host.clientWidth * this.dpr)); this.height = Math.max(1, Math.round(host.clientHeight * this.dpr));
    this.scale = scaleFor(this.width, this.height);
    this.app.renderer.resize(this.width, this.height);
    for (const c of [this.world, this.lamps, this.above]) c.scale.set(this.scale);
    this.dark.width = this.width; this.dark.height = this.height;
    this.fx.textScale = Math.max(1, this.scale - 1) / this.scale;
  }
  /** 카메라를 주인공에게 바로 붙인다 */
  snap() { const p = this.sim.player; this.cam = { x: p.x, y: p.y - 0.7, lx: 0, ly: 0 }; }

  handle(e: SimEvent) {
    const fx = this.fx;
    switch (e.t) {
      case 'hit': fx.hit(e.x * T, e.y * T - (e.what === 'straw' ? 30 : 14), e.angle, e.heavy, e.what === 'straw'); break;
      case 'number': fx.number(e.x * T, e.y * T - (e.kind === 'hurt' ? 50 : 30), e.value, e.kind); break;
      case 'shake': this.shake = Math.max(this.shake, e.power); this.shakeT = 0; break;
      case 'dust': fx.dust(e.x * T, e.y * T, e.angle, e.count, this.sim.map.isStone(e.x, e.y) ? 0xb9b3ab : 0xcdb58a); break;
      case 'justDodge': fx.ring(e.x * T, e.y * T - 20, 0x9fe3ff, 18, 130); break;
      case 'charged': fx.ring(e.x * T, e.y * T - 24, 0xfff0b8, 12, 80); break;
      case 'levelUp': fx.rise(e.x * T, e.y * T); break;
      case 'respawn': this.snap(); break;
    }
  }

  draw(alpha: number, dt: number) {
    const { sim } = this, p = sim.player;
    this.time += dt;
    const still = sim.freeze > 0;
    const ix = lerp(p.px, p.x, alpha), iy = lerp(p.py, p.y, alpha);
    this.shadows.visible = true;
    this.drawHero(ix, iy, still);
    this.drawNpcs(alpha);
    this.drawEnemies(alpha, still);
    sim.dummies.forEach((d, i) => {
      const s = this.dummies[i], fresh = sim.newDummy, flash = d.sinceHit < 0.02;
      s.texture = this.dummyArt[`${fresh ? 'new' : 'old'}${flash ? 'White' : ''}`];
      const swing = Math.exp(-d.sinceHit * 7) * Math.cos(d.sinceHit * 34);
      s.rotation = clamp(Math.cos(d.angle) * swing * 0.22, -0.3, 0.3);
      s.skew.x = Math.sin(d.angle) * swing * 0.06;
      s.x = d.x * T + (still && d.sinceHit < 0.02 ? (Math.floor(this.time * 60) % 2) * 2 - 1 : 0);
    });
    if (this.fountain) this.fountain.s.texture = this.fountain.frames[Math.floor(this.time * 6) % 3];
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      if ((g.t += dt) > 0.3) { g.c.destroy({ children: true }); this.ghosts.splice(i, 1); } else g.c.alpha = 0.55 * (1 - g.t / 0.3);
    }
    this.fx.step(dt * (still || sim.slow > 0 ? 0.4 : 1));
    this.moveCamera(ix, iy, dt);
    this.app.render();
  }

  private drawHero(x: number, y: number, still: boolean) {
    const p = this.sim.player, a = this.hero;
    a.view.visible = this.heroShadow.visible = !this.attract;
    if (this.attract) return;
    let anim = 'idle', frame = Math.floor(this.time / 1.1) % 2, armed = p.armed, white = false, alpha = 1;
    /** 준비 동작은 판정 순간까지, 나머지는 끝까지 나눠 튼다 */
    const swing = (seq: [string, number][], impact: number, hitAt: number, time: number) => {
      const i = p.t < hitAt ? (p.t / hitAt) * impact : impact + ((p.t - hitAt) / (time - hitAt)) * (seq.length - impact);
      [anim, frame] = seq[Math.min(seq.length - 1, Math.floor(i))];
    };
    switch (p.state) {
      case 'move':
        if (p.flinch > 0) { anim = 'combat'; frame = 1; armed = true; }
        else if (p.speed > 0.4) {
          const fast = p.speed > 3 && !armed;
          anim = fast ? 'run' : 'walk';
          frame = fast ? Math.floor(p.gait * 8) % 8 : 1 + (Math.floor(p.gait * 8) % 8);
        } else if (armed) { anim = 'combat'; frame = Math.floor(this.time / 0.4) % 2; }
        break;
      case 'attack': { const k = `attack${p.combo + 1}` as 'attack1' | 'attack2' | 'attack3'; swing(this.lpc.sequences[k], IMPACT[k], COMBO[p.combo].hitAt, COMBO[p.combo].time); break; }
      case 'release': swing(Array.from({ length: 6 }, (_, i) => ['halfslash', i]), IMPACT.release, CHARGED.hitAt, CHARGED.time); break;
      case 'charge': anim = 'halfslash'; frame = 0; white = p.t >= CHARGE_TIME && p.t < CHARGE_TIME + 0.07; if (p.t > CHARGE_TIME * 0.5) x += (Math.floor(this.time * 40) % 2) / T; break;
      case 'roll': anim = 'roll'; frame = Math.min(5, Math.floor((p.t / ROLL.time) * 6)); armed = false; break;
      case 'dead': anim = 'hurt'; frame = Math.min(5, Math.floor(p.t / 0.13)); break;
      case 'talk': break;
    }
    if (p.safe > 0 && p.state !== 'dead') { white = white || p.safe > 0.52; if (Math.floor(this.time * 18) % 2) alpha = 0.55; }
    a.pose(anim, frame, p.state === 'dead' ? DOWN : p.face, Math.round(x * T * this.scale) / this.scale, Math.round(y * T * this.scale) / this.scale, { white, alpha, armed });
    this.heroShadow.position.set(x * T, y * T - 2);
    const trail = p.state === 'roll' && this.sim.slow > 0;
    if (trail && !still && (!this.ghosts.length || this.ghosts[this.ghosts.length - 1].t > 0.035)) {
      const c = a.ghost(); c.tint = 0x7fd0ff; this.actors.addChild(c); this.ghosts.push({ c, t: 0 });
    }
    if (p.state === 'release' && p.struck && !this.swept) this.fx.sweep(x * T, y * T - 24, p.aim);
    this.swept = p.state === 'release' && p.struck;
  }
  private swept = false;

  private tagAt(s: Sprite, x: number, y: number, on: boolean) {
    s.visible = on;
    if (!on) return;
    s.scale.set(Math.max(1, Math.round(this.dpr)) / this.scale);
    s.position.set(Math.round(x * this.scale) / this.scale, Math.round(y * this.scale) / this.scale);
  }

  private drawNpcs(alpha: number) {
    const p = this.sim.player;
    for (const [n, { a, shadow, tag }] of this.npcs) {
      const x = lerp(n.px, n.x, alpha) * T, y = lerp(n.py, n.y, alpha) * T;
      let anim = 'idle', frame = Math.floor(this.time / 1.3 + n.x) % 2;
      if (n.def.pose) [anim, frame] = n.def.pose;
      if (n.moving) { anim = 'walk'; frame = 1 + (Math.floor((n.walked / 1.7) * 8) % 8); }
      if (n.swing >= 0) { anim = 'slash'; frame = Math.min(5, Math.floor(n.swing * 7)); }
      a.pose(anim, frame, n.face, Math.round(x * this.scale) / this.scale, Math.round(y * this.scale) / this.scale);
      shadow.position.set(x, y - 2);
      this.tagAt(tag, x, y - (n.def.pose?.[0] === 'sit' ? 46 : 54), this.attract ? false : Math.hypot(n.x - p.x, n.y - p.y) < 7);
    }
  }

  private drawEnemies(alpha: number, still: boolean) {
    this.warn.clear();
    for (const [e, art] of this.foes) if (!this.sim.enemies.includes(e)) { art.view.destroy({ children: true }); art.shadow.destroy(); art.label.destroy(); this.foes.delete(e); }
    const p = this.sim.player, near = this.sim.enemies.filter((e) => e.alive && e.angry).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    for (const e of this.sim.enemies) {
      const m = this.monsters[e.kind.sheet], sheet = this.monsterSheets.get(e.kind.sheet);
      if (!sheet) continue;
      let art = this.foes.get(e);
      if (!art) {
        const view = new Container(), body = new Sprite(), bar = new Graphics(), label = new Sprite(textTexture(`Lv.${e.level} ${e.kind.name}`, '#ffc9b8'));
        body.position.set(-m.w / 2, -m.foot); label.anchor.set(0.5, 1);
        view.addChild(body, bar); this.actors.addChild(view); this.tags.addChild(label);
        this.foes.set(e, (art = { view, body, bar, label, shadow: this.addShadow() }));
        art.shadow.scale.set(e.kind.radius / 0.36);
      }
      let x = lerp(e.px, e.x, alpha) * T; const y = lerp(e.py, e.y, alpha) * T;
      let anim = 'idle', f = Math.floor(this.time / 0.5 + e.id) % m.anims.idle.frames;
      const last = (n: string) => m.anims[n].frames - 1;
      if (e.state === 'dead') { anim = 'die'; f = Math.min(last('die'), Math.floor(e.t / 0.11)); }
      else if (e.state === 'windup') { anim = 'attack'; f = 0; if (e.t > 0.12) x += ((Math.floor(this.time * 30) % 2) * 2 - 1) * 0.5; }
      else if (e.state === 'strike') { anim = 'attack'; f = 1 + Math.min(last('attack') - 1, Math.floor((e.t / e.kind.strike) * last('attack'))); }
      else if (e.state === 'chase' || e.state === 'wander' || e.state === 'return') { anim = 'walk'; f = Math.floor(e.walked * 3.2) % m.anims.walk.frames; }
      if (still && e.sinceHit < 0.02) x += (Math.floor(this.time * 60) % 2) * 2 - 1;
      const white = (e.sinceHit < 0.07 && e.state !== 'dead') || (e.state === 'windup' && e.t < 0.08);
      art.body.texture = sheet.get(f * m.w, (m.anims[anim].row + e.face) * m.h, m.w, m.h, white);
      art.view.position.set(Math.round(x * this.scale) / this.scale, Math.round(y * this.scale) / this.scale);
      art.view.zIndex = e.state === 'dead' ? y - 12 : y;
      art.view.alpha = e.state === 'dead' ? clamp((1.6 - e.t) / 0.5, 0, 1) : 1;
      art.shadow.position.set(x, y - 2); art.shadow.visible = e.state !== 'dead';
      const hurt = e.alive && e.hp < e.maxHp, top = -e.kind.radius * 32 - 26;
      art.bar.clear();
      if (hurt) art.bar.rect(-14, top, 28, 4).fill(0x1a1420).rect(-13, top + 1, Math.max(1, Math.round((26 * e.hp) / e.maxHp)), 2).fill(0xe2503c);
      this.tagAt(art.label, x, y + top - 1, e === near && !this.attract);
      if (e.state === 'windup') this.telegraph(e, x, y);
    }
  }

  /** 덤빌 자리를 바닥에 붉게 깐다. 다 차면 덤빈다 */
  private telegraph(e: Enemy, x: number, y: number) {
    const k = clamp(e.t / e.kind.windup, 0, 1), long = (e.kind.lunge + e.kind.reach) * T, half = (e.kind.reach + 0.05) * T * 0.8, c = Math.cos(e.aim), s = Math.sin(e.aim);
    const quad = (l: number) => [[0, -half], [l, -half], [l, half], [0, half]].flatMap(([a, b]) => [x + a * c - b * s, y - 6 + a * s + b * c]);
    this.warn.poly(quad(long)).fill({ color: 0xff3b2f, alpha: 0.2 }).poly(quad(long * k)).fill({ color: 0xff3b2f, alpha: 0.3 }).poly(quad(long)).stroke({ color: 0xff7a5c, alpha: 0.7, width: 1 });
  }

  private moveCamera(x: number, y: number, dt: number) {
    const { area } = this.sim.map, p = this.sim.player, cam = this.cam;
    const vw = this.width / this.scale, vh = this.height / this.scale;
    if (this.attract) {
      const a = this.time * 0.05;
      cam.x = 30.5 + Math.sin(a) * 7; cam.y = 16.5;
    } else {
      const go = p.speed > 1 && p.state === 'move' ? 2 : 0, ease = 1 - Math.exp(-dt * 2.2);
      cam.lx += (DIR_X[p.face] * go - cam.lx) * ease; cam.ly += (DIR_Y[p.face] * go * 0.8 - cam.ly) * ease;
      const follow = 1 - Math.exp(-dt * 12);
      cam.x += (x + cam.lx - cam.x) * follow; cam.y += (y - 0.7 + cam.ly - cam.y) * follow;
    }
    const fit = (v: number, view: number, all: number) => (view >= all ? all / 2 : clamp(v, view / 2, all - view / 2));
    let cx = fit(cam.x * T, vw, area.w * T), cy = fit(cam.y * T, vh, area.h * T);
    this.shakeT += dt;
    const left = this.shake * Math.max(0, 1 - this.shakeT / 0.12);
    if (left > 0.05) { cx += Math.sin(this.shakeT * 190) * left; cy += Math.cos(this.shakeT * 230) * left * 0.8; } else this.shake = 0;
    const ox = Math.round(this.width / 2 - cx * this.scale), oy = Math.round(this.height / 2 - cy * this.scale);
    for (const c of [this.world, this.lamps, this.above]) c.position.set(ox, oy);
    const x0 = -ox / this.scale, y0 = -oy / this.scale, x1 = x0 + vw, y1 = y0 + vh;
    this.ground.show(x0, y0, x1, y1);
    for (const q of this.props) q.s.visible = q.x1 > x0 && q.x0 < x1 && q.y1 > y0 && q.y0 < y1;
    const h = this.sim.clock.asteria, tint = lightAt(this.attract ? 17.4 : h);
    this.dark.tint = tint; this.dark.visible = tint !== 0xffffff;
    const night = 1 - ((tint >> 16) & 255) / 255;
    this.lamps.visible = night > 0.2; this.lamps.alpha = clamp((night - 0.2) * 2.4, 0, 1);
  }

  /** 세계 좌표(타일)를 화면 CSS 좌표로 */
  toScreen(x: number, y: number): [number, number] {
    return [(x * T * this.scale + this.world.x) / this.dpr, (y * T * this.scale + this.world.y) / this.dpr];
  }
}
