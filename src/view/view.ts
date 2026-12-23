import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, ImageSource, Sprite, Texture, type WebGLRenderer } from 'pixi.js';
import { STRIP_LEN } from '../content/borimok';
import { ENEMIES } from '../content/enemies';
import { TINT, GEAR, gradeOf } from '../content/gear';
import { clamp, DIR_X, DIR_Y, DOWN, lerp } from '../core/math';
import { loadSheet, Sheet } from '../core/assets';
import { CUT } from '../sim/cut';
import type { SimEvent } from '../sim/events';
import type { Enemy, Shot } from '../sim/enemy';
import { HOP, SCRAP, type Drop } from '../sim/loot';
import type { Npc } from '../sim/npc';
import type { Warn } from '../sim/story';
import { CHARGE_TIME, ROLL } from '../sim/player';
import type { Wave, World } from '../sim/world';
import { Actor, type WeaponSheets } from './actor';
import { Fx } from './fx';
import { Ground } from './ground';
import { Soil } from './soil';
import { Smithy } from './steel';
import { textTexture } from './text';
import type { LpcFile, MonsterFile } from './types';
import { iconAt, iconImage } from '../ui/icons';

const T = 32;
/** 공격 그림에서 칼이 앞을 지나는 장. 이 장이 판정 순간에 오게 맞춘다 */
const IMPACT = { attack1: 3, attack2: 2, attack3: 2, release: 2, spin: 2 };

/** SPEC 10-1. 세로 360 을 기준으로 정수배. 세로로 긴 화면에서는 가로 480 도 지킨다 */
export const scaleFor = (w: number, h: number, dpr = 1) => Math.max(1, Math.floor(dpr), Math.min(Math.floor(h / 360), Math.floor(w / 480)));

/** 아스테리아 시각마다 화면에 곱하는 색. 사이는 섞는다 */
const LIGHT: [number, number][] = [[0, 0x5d6fae], [5, 0x5d6fae], [6, 0xf8e3cf], [7.5, 0xfff4e4], [9, 0xffffff], [16, 0xffffff], [18, 0xffd9a0], [19.5, 0xe09a7c], [21.5, 0x7a78b4], [23, 0x5d6fae], [24, 0x5d6fae]];
function lightAt(h: number) {
  const i = Math.max(1, LIGHT.findIndex(([t]) => t >= h)), [t0, a] = LIGHT[i - 1], [t1, b] = LIGHT[i], k = (h - t0) / (t1 - t0 || 1);
  const mix = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, k)) << s;
  return mix(16) | mix(8) | mix(0);
}

/** 사람 몸을 쓰는 허수아비의 동작 길이를 몬스터 표처럼 */
const SCARECROW: MonsterFile[string] = { name: '', w: 64, h: 64, foot: 62, anims: { idle: { row: 0, frames: 2, dirs: 4 }, walk: { row: 0, frames: 8, dirs: 4 }, attack: { row: 0, frames: 6, dirs: 4 }, die: { row: 0, frames: 6, dirs: 1 } } };

/** 바닥 그림에서 한 줌 떼어 위쪽을 들쭉날쭉하게 자른다 */
function tuft(sheet: CanvasImageSource, gx: number, gy: number) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 30; c.height = 17;
  g.drawImage(sheet, gx + 33, gy + 96, 30, 17, 0, 0, 30, 17);
  for (let x = 0; x < 30; x++) { const edge = Math.abs(x - 14.5) / 14.5; g.clearRect(x, 0, 1, Math.round(((x * 7) % 5) + 1 + edge ** 3 * 9)); }
  return new Texture({ source: new ImageSource({ resource: c, scaleMode: 'nearest' }) });
}

const hue = (id: string) => (id === SCRAP ? 0xc9d2dc : parseInt(TINT[GEAR[id].grade].slice(1), 16));
/** 등급마다 빛기둥의 높이, 너비, 진하기. 희귀부터 선다. 흔한 것까지 빛나면 귀한 것이 안 보인다 */
const BEAM: [number, number, number][] = [[0, 0, 0], [0, 0, 0], [0.9, 0.8, 0.6], [1.8, 1.1, 0.8], [3.2, 1.5, 0.9]];
/** 두 색을 곱한다 */
const times = (a: number, b: number) => (Math.round((((a >> 16) & 255) * ((b >> 16) & 255)) / 255) << 16) | (Math.round((((a >> 8) & 255) * ((b >> 8) & 255)) / 255) << 8) | Math.round(((a & 255) * (b & 255)) / 255);

interface EnemyArt { view: Container; body: Sprite; bar: Graphics; label: Sprite; shadow: Sprite; age: number; doll?: Actor }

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
  private soil!: Soil;
  private mills: { s: Sprite; frames: Texture[]; at: number }[] = [];
  /** 키 큰 풀에 들어가면 다리를 가리는 풀포기 */
  private tufts = new Map<string, Texture>();
  private tuftOf = new Map<unknown, Sprite>();
  private bolts = new Map<Shot, Container>();
  private blades = new Map<Wave, Sprite>();
  private goods = new Map<Drop, { c: Container; art: Sprite; shade: Sprite; beam?: Container }>();
  private icons!: Sheet;
  private smithy = new Smithy();
  /** 주인공이 지금 든 칼의 그림. 칼마다 쇠 색이 다르다 */
  private steel!: WeaponSheets;
  /** 한칼을 쓰는 동안 세상이 어두워진 정도, 터지는 순간의 빛 */
  private hush = 0; private blaze = 0;
  private flash = new Sprite(Texture.WHITE);
  /** 소개하는 동안 카메라가 가는 길. 0~1 로 나아간다 */
  tour?: { see: [number, number]; to: [number, number]; k: number };
  private gauge = new Graphics();
  private post!: Texture;
  private props: { s: Sprite; x0: number; x1: number; y0: number; y1: number; /** 뒤에 사람이 서면 비쳐 보이는지 */ tall?: boolean }[] = [];
  /** 물이나 불처럼 세 장을 번갈아 트는 소품 */
  private flicker: { s: Sprite; frames: Texture[] }[] = [];
  private hero!: Actor;
  private heroShadow!: Sprite;
  private npcs = new Map<Npc, { a: Actor; shadow: Sprite; tag: Sprite }>();
  private foes = new Map<Enemy, EnemyArt>();
  private dummies: Sprite[] = [];
  private dummyArt!: Record<string, Texture>;
  private ghosts: { c: Container; t: number }[] = [];
  private cam = { x: 0, y: 0, lx: 0, ly: 0 };
  private shake = 0; private shakeT = 0;
  private time = 0;
  private monsterSheets = new Map<string, Sheet>();
  private weapons = new Map<string, WeaponSheets>();
  private hoe!: WeaponSheets;

  constructor(private sim: World, private lpc: LpcFile, private monsters: MonsterFile) {}

  async init(host: HTMLElement) {
    await this.app.init({ preference: 'webgl', antialias: false, background: 0x1d2b1c, autoStart: false, sharedTicker: false, width: 8, height: 8, roundPixels: true, powerPreference: 'high-performance' });
    // 한 번에 묶는 그림을 16장으로 못 박는다. PixiJS 8.24 는 그래픽 메모리를 잃었다 되살아날 때 16번째 칸까지만 비워서, 더 묶으면 나머지가 검게 나온다
    (this.app.renderer as WebGLRenderer).limits.maxBatchableTextures = 16;
    host.appendChild(this.app.canvas);
    this.decals.addChild(this.shadows, this.warn, this.fx.low);
    this.dark.blendMode = 'multiply';
    this.above.addChild(this.fx.high, this.gauge, this.tags);
    this.flash.blendMode = 'add'; this.flash.visible = false;
    this.app.stage.addChild(this.world, this.dark, this.lamps, this.above, this.flash);
    this.icons = new Sheet(iconImage!);
    const { area, tiles, props } = this.sim.map;
    const ground = await loadSheet('tiles/ground.png');
    this.ground = new Ground(this.sim.map, ground.image);
    const sheets = { town: await loadSheet('tiles/town.png'), field: await loadSheet('tiles/field.png') };
    this.soil = new Soil(this.sim, ground, sheets.field, this.actors);
    this.world.addChild(this.ground.view, this.soil.view, this.decals, this.actors);
    for (const name of ['wheat', 'tallgrass']) this.tufts.set(name, tuft(ground.image, ...tiles.ground[name]));
    const doll = tiles.props.scarecrow;
    this.post = sheets.town.get(doll.x, doll.y, doll.w, doll.h);

    // 동서 성벽은 위에서 본 돌길 모양으로 세운다
    const wall = tiles.props.city_wall;
    for (const [x, y0, y1] of area.sideWalls) for (let y = y0; y < y1; y++) {
      const s = new Sprite(sheets.town.get(wall.x, wall.y + 32, 32, 32));
      s.position.set(x * T, y * T); s.tint = 0xd8d2cc; s.zIndex = 0;
      this.actors.addChild(s);
      this.props.push({ s, x0: x * T, x1: x * T + 32, y0: y * T, y1: y * T + 32 });
    }
    for (const p of props) {
      const d = tiles.props[p.name], w = p.cell ? 32 : d.w, h = p.cell ? 32 : d.h;
      const s = new Sprite(sheets[d.sheet].get(d.x + (p.cell ? p.cell[0] : p.frame ?? 0) * 32, d.y + (p.cell ? p.cell[1] * 32 : 0), w, h));
      s.position.set(Math.round(p.x * T - w / 2), Math.round(p.y * T - h));
      s.zIndex = (p.sort ?? p.y) * T;
      this.actors.addChild(s);
      this.props.push({ s, x0: s.x, x1: s.x + w, y0: s.y, y1: s.y + h, tall: h >= 80 });
      if (p.name === 'fountain_1' || p.name === 'forge_1') this.flicker.push({ s, frames: [1, 2, 3].map((n) => { const f = tiles.props[p.name.replace('1', String(n))]; return sheets.town.get(f.x, f.y, f.w, f.h); }) });
      if (p.name === 'windmill') {
        const b = tiles.props.mill_blade, frames = Array.from({ length: b.frames! }, (_, i) => sheets.field.get(b.x + i * b.w, b.y, b.w, b.h)), blade = new Sprite(frames[0]);
        blade.position.set(s.x - 5, s.y + 8); blade.zIndex = s.zIndex + 1;
        this.actors.addChild(blade);
        this.mills.push({ s: blade, frames, at: p.x % 8 });
        this.props.push({ s: blade, x0: blade.x, x1: blade.x + b.w, y0: blade.y, y1: blade.y + b.h });
      }
      if (/^(lamp|lantern|forge)/.test(p.name)) {
        const l = new Sprite(this.fx.glow);
        l.anchor.set(0.5); l.blendMode = 'add'; l.position.set(p.x * T, p.y * T - (p.name === 'forge_1' ? 22 : 14));
        this.lamps.addChild(l);
      }
    }
    // 창문에서 새는 불빛
    for (const p of props) if (/^(inn|guild|manor|house|bookstore|shop|barracks|exchange|farm_)/.test(p.name)) {
      const l = new Sprite(this.fx.glow);
      l.anchor.set(0.5); l.blendMode = 'add'; l.position.set(p.x * T, p.y * T - 24); l.scale.set(1.6, 0.8);
      this.lamps.addChild(l);
    }
    const dummy = (n: string, white: boolean) => { const d = tiles.props[n]; return sheets.town.get(d.x, d.y, d.w, d.h, white); };
    this.dummyArt = { old: dummy('dummy_old', false), new: dummy('dummy_new', false), oldWhite: dummy('dummy_old', true), newWhite: dummy('dummy_new', true), broken: dummy('dummy_broken', false), brokenWhite: dummy('dummy_broken', true) };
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
    await Promise.all(Object.values(ENEMIES).map(async ({ sheet, lpc }) => { this.monsterSheets.set(sheet, await loadSheet(`${lpc ? 'chars' : 'monsters'}/${sheet}.png`)); }));
    this.hoe = await this.weapon('hoe');
    await Promise.all(['sword_iron', 'sword_wood'].map((id) => this.weapon(id)));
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
  private dressing = 0;
  /** 외형이나 무기가 바뀌었을 때 다시 입힌다 */
  async dress() {
    const { look, weapon } = this.sim.player, turn = ++this.dressing;
    const [sheet, base] = await Promise.all([loadSheet(`chars/${look}.png`), this.weapon(weapon.sheet!)]);
    // 그림을 읽는 사이에 또 바꿔 들었으면 나중 것만 입힌다
    if (turn !== this.dressing) return;
    this.hero?.view.destroy({ children: true });
    this.steel = weapon.ramp ? this.smithy.dyed(weapon.name, base, weapon.ramp) : base;
    this.hero = new Actor(this.lpc, look, sheet, weapon.sheet, this.steel);
    this.actors.addChild(this.hero.view);
    this.smithy.tidy();
  }

  resize() {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const host = this.app.canvas.parentElement!;
    this.width = Math.max(1, Math.round(host.clientWidth * this.dpr)); this.height = Math.max(1, Math.round(host.clientHeight * this.dpr));
    this.scale = scaleFor(this.width, this.height, this.dpr);
    this.app.renderer.resize(this.width, this.height);
    for (const c of [this.world, this.lamps, this.above]) c.scale.set(this.scale);
    for (const s of [this.dark, this.flash]) { s.width = this.width; s.height = this.height; }
    this.fx.scale = this.scale;
  }
  /** 불러오거나 하루가 지나 밭이 통째로 바뀌었을 때 */
  refresh() { this.soil.refresh(); }
  /** 카메라를 주인공에게 바로 붙인다 */
  snap() { const p = this.sim.player; this.cam = { x: p.x, y: p.y - 0.7, lx: 0, ly: 0 }; }

  handle(e: SimEvent) {
    const fx = this.fx;
    switch (e.t) {
      case 'hit': fx.hit(e.x * T, e.y * T - (e.what === 'straw' ? 30 : 14), e.angle, e.heavy, e.what === 'straw'); break;
      case 'number': fx.number(e.x * T, e.y * T - (e.kind === 'hurt' ? 50 : 30), e.value, e.kind); break;
      case 'gold': fx.number(e.x * T, e.y * T - 34, e.value, 'gold'); break;
      case 'dig': fx.dig(e.x * T, e.y * T, e.good); break;
      case 'straw': fx.straw(e.x * T, e.y * T, e.count); break;
      case 'soil': this.soil.refresh(e.x, e.y); break;
      case 'dress': void this.dress(); break;
      case 'shake': this.shake = Math.max(this.shake, e.power); this.shakeT = 0; break;
      case 'dust': fx.dust(e.x * T, e.y * T, e.angle, e.count, this.sim.map.isStone(e.x, e.y) ? 0xb9b3ab : 0xcdb58a); break;
      case 'spark': fx.spark(e.x * T, e.y * T - 18); break;
      case 'justDodge': fx.ring(e.x * T, e.y * T - 20, 0x9fe3ff, 10, 120); break;
      case 'charged': fx.ring(e.x * T, e.y * T - 24, 0xfff0b8, 8, 70); break;
      case 'parry': fx.parry(e.x * T, e.y * T - 22, e.angle); break;
      case 'sweep': if (e.round) fx.round(e.x * T, e.y * T - 22); else fx.sweep(e.x * T, e.y * T - 24, e.angle, 1.15); break;
      case 'word': fx.word(e.x * T, e.y * T - 18, e.text, e.color, e.big); break;
      case 'bolt': fx.bolt(e.from[0] * T, e.from[1] * T - 16, e.to[0] * T, e.to[1] * T - 16); break;
      case 'flame': fx.flame(e.x * T, e.y * T - 8); break;
      case 'quake': fx.quake(e.x * T, e.y * T, e.r * T); break;
      case 'ready': fx.ready(e.x * T, e.y * T - 22); break;
      case 'land': fx.land(e.x * T, e.y * T, hue(e.id), e.id === SCRAP ? 0 : gradeOf(e.id)); break;
      case 'cut': {
        const [x0, y0, x1, y1] = [e.from[0] * T, e.from[1] * T - 22, e.to[0] * T, e.to[1] * T - 22];
        if (e.what === 'draw') fx.ring(x0, y0, 0xffffff, 10, 60);
        else if (e.what === 'line') fx.gashAt(x0, y0, x1, y1, CUT.hush + 0.04);
        else { fx.slashes(x0, y0, x1, y1); this.blaze = 1; }
        break;
      }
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
    this.drawEnemies(alpha, still, dt);
    if (sim.story.warn) { const v = sim.story.warn; this.telegraph(v, v.x * T, v.y * T); }
    this.drawShots(alpha); this.drawWaves(alpha); this.drawDrops(alpha);
    this.drawField();
    for (const [k, s] of this.tuftOf) if (k instanceof Object && 'type' in k && !this.foes.has(k as Enemy)) { s.destroy(); this.tuftOf.delete(k); }
    sim.dummies.forEach((d, i) => {
      const s = this.dummies[i], fresh = sim.newDummy, flash = d.sinceHit < 0.02;
      s.texture = this.dummyArt[`${d.broken ? 'broken' : fresh ? 'new' : 'old'}${flash ? 'White' : ''}`];
      const swing = Math.exp(-d.sinceHit * 7) * Math.cos(d.sinceHit * 34);
      s.rotation = clamp(Math.cos(d.angle) * swing * 0.22, -0.3, 0.3);
      s.skew.x = Math.sin(d.angle) * swing * 0.06;
      s.x = d.x * T + (still && d.sinceHit < 0.02 ? (Math.floor(this.time * 60) % 2) * 2 - 1 : 0);
    });
    for (const m of this.mills) m.s.texture = m.frames[Math.floor(this.time * 5 + m.at) % m.frames.length];
    for (const f of this.flicker) f.s.texture = f.frames[Math.floor(this.time * 6) % 3];
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      if ((g.t += dt) > 0.3) { g.c.destroy({ children: true }); this.ghosts.splice(i, 1); } else g.c.alpha = 0.55 * (1 - g.t / 0.3);
    }
    this.fx.step(dt * (still || (sim.slow > 0 && !sim.cut.on) ? 0.4 : 1));
    // 한칼을 뽑으면 세상이 어두워지고 주인공만 남는다. 터질 때 한 번 번쩍인다
    const { on } = sim.cut;
    this.hush = on && on.next === undefined ? Math.min(1, this.hush + dt * 9) : Math.max(0, this.hush - dt * 8);
    this.blaze = Math.max(0, this.blaze - dt * 6);
    this.flash.visible = this.blaze > 0; this.flash.alpha = this.blaze * 0.22;
    this.moveCamera(ix, iy, dt);
    this.app.render();
  }

  private drawHero(x: number, y: number, still: boolean) {
    const p = this.sim.player, a = this.hero;
    a.view.visible = this.heroShadow.visible = !this.attract;
    if (this.attract) return;
    let anim = 'idle', frame = Math.floor(this.time / 1.1) % 2, armed = p.armed, white = false, alpha = 1, face = p.face;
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
      case 'attack': case 'release': {
        const { look, hitAt, time } = p.swing, half: [string, number][] = Array.from({ length: 6 }, (_, i) => ['halfslash', i]);
        swing(look === 'release' || look === 'spin' ? half : this.lpc.sequences[look], IMPACT[look], hitAt, time);
        // 온몸으로 도는 칼은 판정 앞뒤로 네 방향을 한 바퀴 돈다
        if (look === 'spin') { const k = clamp((p.t - hitAt * 0.5) / (time * 0.55), 0, 1); face = ([p.face, 3, 0, 1] as number[])[k >= 1 ? 0 : Math.floor(k * 4)] as typeof p.face; if (k > 0 && k < 1) frame = 3; }
        break;
      }
      case 'cut': {
        // 칼을 뒤로 뺀 자세로 숨을 멈췄다가, 지나간 뒤에는 다 휘두른 자세로 굳어 있다
        anim = 'halfslash'; armed = true; frame = p.t < CUT.draw ? 0 : p.t < CUT.draw + CUT.dash ? 2 : 5;
        if (p.t < 0.05) white = true;
        break;
      }
      case 'charge': anim = 'halfslash'; frame = 0; white = p.t >= CHARGE_TIME && p.t < CHARGE_TIME + 0.07; if (p.t > CHARGE_TIME * 0.5) x += (Math.floor(this.time * 40) % 2) / T; break;
      case 'roll': anim = 'roll'; frame = Math.min(5, Math.floor((p.t / ROLL.time) * 6)); armed = false; break;
      case 'dead': case 'down': anim = 'hurt'; frame = Math.min(5, Math.floor(p.t / 0.13)); break;
      case 'talk': break;
      case 'hoe': case 'till': {
        // 내리친 순간부터 다시 들어 올릴 때까지. 0 이 다 든 자세고 5 가 땅에 박힌 자세다
        const beat = p.state === 'till' ? 0.8 : Math.min(this.sim.farm.beat, 1.3), k = p.t / beat;
        anim = 'thrust'; armed = true;
        frame = p.t < 0.035 ? 3 : k < 0.24 ? 5 : Math.max(0, 4 - Math.floor(((k - 0.24) / 0.5) * 5));
        break;
      }
    }
    const digging = p.state === 'hoe' || p.state === 'till';
    if (digging !== (a.weapon === 'hoe')) { if (digging) a.setWeapon('hoe', this.hoe); else a.setWeapon(p.weapon.sheet, this.steel); }
    // 어두워진 세상 위에 주인공만 밝게 남긴다
    const { cut, loot } = this.sim, home = cut.on ? this.above : this.actors;
    if (a.view.parent !== home) { if (cut.on) this.above.addChildAt(a.view, 0); else this.actors.addChild(a.view); }
    const plus = loot.plus(p.weapon.name);
    if (cut.ready || cut.on) a.shine(0xffd25a, cut.on ? 0.6 : 0.3);
    else if (plus >= 5) a.shine(plus >= 10 ? 0xff9a2a : plus >= 7 ? 0xb08aff : 0x6fbcff, plus >= 10 ? 0.5 : plus >= 7 ? 0.35 : 0.2);
    else a.shine(0, 0);
    if (plus >= 10 && armed && Math.random() < 0.12) this.fx.mote(x * T + (Math.random() - 0.5) * 40, y * T - 8 - Math.random() * 34, 0xffb03a);
    if (p.safe > 0 && p.state !== 'dead' && p.state !== 'down' && !p.counter) { white = white || this.sim.sinceHurt < 0.08; if (Math.floor(this.time * 18) % 2) alpha = 0.55; }
    a.pose(anim, frame, p.state === 'dead' || p.state === 'down' ? DOWN : face, Math.round(x * T * this.scale) / this.scale, Math.round(y * T * this.scale) / this.scale, { white, alpha, armed });
    this.heroShadow.position.set(x * T, y * T - 2);
    this.wade('hero', x, y, p.state !== 'dead', this.heroShadow);
    this.beatGauge(x * T, y * T - 66);
    const dash = !!cut.on && p.t > CUT.draw && p.t < CUT.draw + CUT.dash + 0.03, trail = dash || (p.state === 'roll' && this.sim.slow > 0) || (p.state === 'release' && p.counter);
    if (trail && !still && (dash || !this.ghosts.length || this.ghosts[this.ghosts.length - 1].t > 0.035)) {
      const c = a.ghost(); c.tint = dash ? 0xffe9a8 : 0x7fd0ff; (dash ? this.above : this.actors).addChildAt(c, 0); this.ghosts.push({ c, t: 0 });
    }
    const swept = p.state === 'release' && !p.counter && p.struck;
    if (swept && !this.swept) this.fx.sweep(x * T, y * T - 24, p.aim);
    this.swept = swept;
  }
  private swept = false;

  /** 키 큰 풀 속이면 다리를 풀로 덮고 그림자를 지운다 */
  private wade(who: unknown, x: number, y: number, on: boolean, shadow: Sprite) {
    const tex = on ? this.tufts.get(this.sim.map.groundAt(x, y - 0.1)) : undefined;
    let s = this.tuftOf.get(who);
    if (!s) {
      if (!tex) return;
      s = new Sprite(); s.anchor.set(0.5, 1);
      this.actors.addChild(s); this.tuftOf.set(who, s);
    }
    s.visible = !!tex;
    if (!tex) return;
    s.texture = tex; shadow.visible = false;
    s.position.set(Math.round(x * T), Math.round(y * T) + 3); s.zIndex = y * T + 0.5;
  }

  /** 괭이를 내리칠 때를 알려 주는 막대. 차오르다가 밝은 칸에 들어왔을 때 누른다 */
  private beatGauge(x: number, y: number) {
    const { farm, player } = this.sim, g = this.gauge.clear();
    if (player.state !== 'hoe' || !farm.taught) return;
    const w = 52, all = farm.beat + farm.window * 2, at = (t: number) => Math.round((clamp(t / all, 0, 1) * w)), z0 = at(farm.beat - farm.window), z1 = at(farm.beat + farm.window), now = at(farm.t), hot = now >= z0 && now <= z1;
    const left = Math.round(x - w / 2), top = Math.round(y);
    g.rect(left - 2, top - 2, w + 4, 9).fill(0x1a1420).rect(left, top, w, 5).fill(0x4a3a2c).rect(left + z0, top, z1 - z0, 5).fill(hot ? 0xfff2a8 : 0xc58a3a);
    g.rect(left + Math.min(w - 2, now), top - 1, 2, 7).fill(0xffffff);
    if (farm.last && player.t < 0.18) g.rect(left - 2, top - 2, w + 4, 9).stroke({ color: farm.last === 'good' ? 0xffe27a : farm.last === 'early' ? 0xff6b5a : 0x9a8a78, width: 1 });
  }

  /** 손이 닿는 이랑을 바닥에 표시한다 */
  private drawField() {
    const near = this.attract ? undefined : this.sim.near;
    if (!near || near.what === 'talk') return;
    if (near.what === 'look') { const { x, y } = near.sight, a = 0.5 + Math.sin(this.time * 5) * 0.25; this.warn.ellipse(x * T, y * T, 11, 5).stroke({ color: 0xffffff, alpha: a, width: 1 }); return; }
    const i = near.what === 'hoe' ? near.spot.i : near.i, s = this.sim.farm.strips[i], a = 0.55 + Math.sin(this.time * 5) * 0.2, color = near.what === 'reap' ? 0xffe27a : near.what === 'sow' ? 0x9fe38a : 0xffffff;
    this.warn.rect(s.x * T + 1, s.y * T + 1, STRIP_LEN * T - 2, T - 2).stroke({ color, alpha: a, width: 1 });
    if (near.what !== 'hoe') return;
    // 어느 쪽으로 갈지 화살표로
    const [x, y] = this.sim.farm.stand(near.spot), d = near.spot.dir;
    for (const k of [0, 1]) { const ax = (x + d * (0.75 + k * 0.3)) * T, ay = (y - 0.16) * T; this.warn.poly([ax, ay - 4, ax + d * 5, ay, ax, ay + 4]).fill({ color, alpha: a }); }
  }

  private drawShots(alpha: number) {
    for (const [s, c] of this.bolts) if (!this.sim.shots.includes(s)) { c.destroy({ children: true }); this.bolts.delete(s); }
    for (const s of this.sim.shots) {
      let c = this.bolts.get(s);
      if (!c) {
        c = new Container();
        const glow = new Sprite(this.fx.glow);
        glow.anchor.set(0.5); glow.blendMode = 'add'; glow.scale.set(0.55);
        const ball = new Graphics().circle(0, 0, 4).fill(0xff7a2a).circle(0, 0, 2).fill(0xfff0a8);
        ball.label = 'ball';
        c.addChild(glow, ball);
        this.above.addChildAt(c, 0); this.bolts.set(s, c);
      }
      const x = lerp(s.px, s.x, alpha) * T, y = lerp(s.py, s.y, alpha) * T - 18;
      // 튕겨낸 것은 색이 바뀐다
      if (s.mine) c.tint = 0x9fe3ff;
      c.position.set(Math.round(x), Math.round(y));
      if (Math.floor(s.t * 30) % 2) this.fx.ember(x, y);
    }
  }

  /** 바닥에 떨어진 것. 등급의 색으로 빛기둥이 선다 */
  private drawDrops(alpha: number) {
    const { drops } = this.sim.loot;
    for (const [d, v] of this.goods) if (!drops.includes(d)) { v.c.destroy({ children: true }); v.shade.destroy(); v.beam?.destroy({ children: true }); this.goods.delete(d); }
    for (const d of drops) {
      let v = this.goods.get(d);
      if (!v) {
        const c = new Container(), art = new Sprite(this.icons.get(...iconAt(d.id), 34, 34)), shade = this.addShadow(), [tall, wide, thick] = BEAM[d.id === SCRAP ? 0 : gradeOf(d.id)];
        // 그림의 도트가 화면 픽셀에 딱 맞게 줄인다
        art.anchor.set(0.5, 1); art.scale.set(Math.max(1, Math.round(this.scale * (d.id === SCRAP ? 0.5 : 0.75))) / this.scale); shade.scale.set(0.6);
        // 나무나 밀에 가려 못 줍는 일이 없게 사람들 위에 그린다
        c.addChild(art); this.above.addChildAt(c, 0);
        v = { c, art, shade };
        if (thick) {
          // 등급의 색은 덮어 칠하고 가운데 심지만 빛을 더한다. 다 더하면 풀밭 위에서 색이 죽는다
          const beam = new Container();
          for (const [w, h, add] of [[wide, tall, false], [wide * 0.4, tall * 0.8, true]] as const) { const s = new Sprite(this.fx.beam); s.anchor.set(0.5, 1); s.scale.set(w, h); s.tint = hue(d.id); if (add) s.blendMode = 'add'; beam.addChild(s); }
          this.above.addChildAt(beam, 0); v.beam = beam;
        }
        this.goods.set(d, v);
      }
      const x = lerp(d.px, d.x, alpha) * T, y = lerp(d.py, d.y, alpha) * T, hop = d.t < HOP ? Math.sin((d.t / HOP) * Math.PI) * 30 : d.pulled ? 10 : 3 + Math.sin(this.time * 4 + d.to[0]) * 2;
      v.c.position.set(Math.round(x), Math.round(y)); v.art.y = Math.round(3 - hop); v.art.rotation = d.t < HOP ? (1 - d.t / HOP) * 5 : 0;
      v.shade.position.set(x, y);
      if (v.beam) { v.beam.visible = d.t > HOP * 0.8; v.beam.position.set(Math.round(x), Math.round(y) + 2); v.beam.alpha = BEAM[gradeOf(d.id)][2] * clamp((d.t - HOP * 0.8) * 5, 0, 1); }
    }
  }

  private drawWaves(alpha: number) {
    for (const [v, s] of this.blades) if (!this.sim.waves.includes(v)) { s.destroy(); this.blades.delete(v); }
    for (const v of this.sim.waves) {
      let s = this.blades.get(v);
      if (!s) { s = new Sprite(this.fx.blade); s.anchor.set(0.5); s.tint = 0xcdf1ff; s.rotation = v.aim; this.above.addChildAt(s, 0); this.blades.set(v, s); }
      s.position.set(Math.round(lerp(v.px, v.x, alpha) * T), Math.round(lerp(v.py, v.y, alpha) * T - 20)); s.alpha = clamp((0.42 - v.t) / 0.12, 0, 1);
    }
  }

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
      if (n.lie) { anim = 'hurt'; frame = 5; }
      if (n.swing >= 0) {
        if (n.def.weapon === 'hoe') { anim = 'thrust'; frame = n.swing < 0.5 ? 0 : n.swing < 0.6 ? 3 : n.swing < 0.8 ? 5 : Math.max(0, 4 - Math.floor((n.swing - 0.8) * 25)); }
        else if (n.def.weapon === 'watering_can') { anim = 'thrust'; frame = n.swing < 0.3 ? Math.floor(n.swing * 13) : n.swing < 0.85 ? 4 + (Math.floor(n.swing * 12) % 2) : 2; }
        else if (n.def.weapon === 'hammer') { anim = 'slash'; frame = [5, 5, 4, 4, 1, 0, 0, 0, 0][Math.floor(n.swing * 9)] ?? 0; }
        else { anim = 'slash'; frame = Math.min(5, Math.floor(n.swing * 7)); }
      }
      if (n.blade) {
        if (a.weapon !== n.blade) a.setWeapon(n.blade, this.weapons.get(n.blade));
        if (!n.moving && n.swing < 0) { anim = 'combat'; frame = Math.floor(this.time / 0.4) % 2; }
      } else if (a.weapon !== n.def.weapon) a.setWeapon(n.def.weapon, n.def.weapon ? this.weapons.get(n.def.weapon) : undefined);
      a.view.visible = shadow.visible = !n.gone;
      this.wade(n, n.x, n.y, !n.gone, shadow);
      a.pose(anim, frame, n.face, Math.round(x * this.scale) / this.scale, Math.round(y * this.scale) / this.scale);
      shadow.position.set(x, y - 2);
      this.tagAt(tag, x, y - (n.lie ? 26 : n.def.pose?.[0] === 'sit' ? 46 : 54), !this.attract && !n.gone && Math.hypot(n.x - p.x, n.y - p.y) < 7);
    }
  }

  /** 결투하는 이방인의 몸짓. 창은 찌르고 칼은 벤다. 지면 무릎을 꿇는다 */
  private duel(e: Enemy): [anim: string, frame: number, face?: number] {
    const { act, t } = e, lance = e.kind.weapon === 'halberd', wide = act.shape !== 'lane', k = clamp(t / act.strike, 0, 0.99);
    switch (e.state) {
      case 'dead': return ['hurt', Math.min(3, Math.floor(t / 0.16))];
      case 'stuck': return ['hurt', 2];
      case 'drink': return ['emote', Math.floor(t * 4) % 2];
      case 'windup': return lance ? (wide ? ['slash', Math.min(2, Math.floor((t / act.windup) * 3))] : ['thrust', 0]) : ['halfslash', 0];
      case 'strike':
        if (lance) return wide ? ['slash', 3 + Math.floor(k * 3)] : ['thrust', 4 + Math.floor(k * 2)];
        return wide ? ['halfslash', 3, [e.face, 3, 0, 1][Math.floor(k * 4)]] : ['halfslash', 1 + Math.floor(k * 5)];
      case 'flinch': return lance ? ['walk', 3] : ['jump', 2];
    }
    if (Math.hypot(e.x - e.px, e.y - e.py) > 0.008) return ['walk', 1 + (Math.floor((e.walked / 1.7) * 8) % 8)];
    return lance ? ['idle', Math.floor(this.time / 0.9) % 2] : ['combat', Math.floor(this.time / 0.4) % 2];
  }

  private drawEnemies(alpha: number, still: boolean, dt: number) {
    this.warn.clear();
    for (const [e, art] of this.foes) if (!this.sim.enemies.includes(e)) { art.view.destroy({ children: true }); art.shadow.destroy(); art.label.destroy(); this.foes.delete(e); }
    const p = this.sim.player, near = this.sim.enemies.filter((e) => e.alive && e.angry).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    for (const e of this.sim.enemies) {
      const m = this.monsters[e.kind.sheet] ?? SCARECROW, sheet = this.monsterSheets.get(e.kind.sheet);
      if (!sheet) continue;
      let art = this.foes.get(e);
      if (!art) {
        const view = new Container(), body = new Sprite(), bar = new Graphics(), label = new Sprite(textTexture(`Lv.${e.level} ${e.name}`, e.crowned ? '#ffcf6a' : e.kind.runs ? '#ffe27a' : '#ffc9b8'));
        body.position.set(-m.w / 2, -m.foot); label.anchor.set(0.5, 1);
        view.addChild(body, bar); this.actors.addChild(view); this.tags.addChild(label);
        this.foes.set(e, (art = { view, body, bar, label, shadow: this.addShadow(), age: 0 }));
        art.shadow.scale.set(e.radius / 0.36);
        body.scale.set(e.size); body.position.set((-m.w / 2) * e.size, -m.foot * e.size);
        if (e.kind.lpc) { const arm = e.kind.weapon; art.doll = new Actor(this.lpc, e.kind.sheet, sheet, arm, arm ? this.weapons.get(arm) : undefined); art.doll.view.scale.set(e.size); view.addChildAt(art.doll.view, 0); }
      }
      art.age += dt;
      let x = lerp(e.px, e.x, alpha) * T; const y = lerp(e.py, e.y, alpha) * T;
      let anim = 'idle', f = Math.floor(this.time / 0.5 + e.id) % m.anims.idle.frames;
      const last = (n: string) => m.anims[n].frames - 1, charging = e.act.lunge > 5;
      if (e.state === 'dead') { anim = 'die'; f = Math.min(last('die'), Math.floor(e.t / 0.11)); }
      else if (e.state === 'windup') {
        anim = 'attack'; f = 0;
        if (e.t > 0.12) x += ((Math.floor(this.time * 30) % 2) * 2 - 1) * 0.5;
        if (charging && Math.floor(e.t * 9) !== Math.floor((e.t - dt) * 9)) this.fx.dust(x - Math.cos(e.aim) * 26, y, e.aim + Math.PI, 3);
      } else if (e.state === 'strike' && charging) { anim = 'walk'; f = Math.floor(this.time * 18) % m.anims.walk.frames; }
      else if (e.state === 'strike') { anim = 'attack'; f = 1 + Math.min(last('attack') - 1, Math.floor((e.t / e.act.strike) * last('attack'))); }
      else if (e.state === 'stuck') { anim = e.broken && !e.kind.boss ? 'die' : 'attack'; f = anim === 'die' ? Math.floor(last('die') / 3) : last('attack'); x += (Math.floor(this.time * 12) % 2) - 0.5; }
      else if (e.state === 'chase' || e.state === 'wander' || e.state === 'return' || (e.state === 'flee' && e.until > 1)) { anim = (e.state === 'chase' || e.state === 'flee') && 'run' in m.anims && Math.hypot(e.x - e.px, e.y - e.py) > 0.045 ? 'run' : 'walk'; f = Math.floor(e.walked * (anim === 'run' ? 2.2 : 3.2)) % m.anims[anim].frames; }
      else if (e.state === 'idle' && 'eat' in m.anims && e.id % 3) { anim = 'eat'; f = Math.floor(this.time * 3 + e.id) % m.anims.eat.frames; }
      if (still && e.sinceHit < 0.02) x += (Math.floor(this.time * 60) % 2) * 2 - 1;
      // 한칼에 베인 놈은 다 터질 때까지 하얗게 굳어 있다
      const cut = this.sim.cut.on, sliced = cut?.next !== undefined && cut.marks.indexOf(e) >= 0 && cut.marks.indexOf(e) < cut.next;
      const white = sliced || (e.sinceHit < 0.07 && e.state !== 'dead') || (e.state === 'windup' && e.t < 0.08);
      if (art.doll) {
        const asleep = e.state === 'post';
        art.doll.view.visible = !asleep; art.body.visible = asleep;
        if (asleep) { art.body.texture = this.post; art.body.position.set(-16, -62); }
        else if (e.kind.weapon) { const [a, i, turn] = this.duel(e); art.doll.pose(a, i, turn ?? e.face, 0, 0, { white }); }
        else art.doll.pose({ die: 'hurt', attack: 'spellcast' }[anim] ?? anim, anim === 'walk' ? 1 + (Math.floor(e.walked * 4.5) % 8) : anim === 'attack' ? (e.state === 'windup' ? Math.min(4, Math.floor((e.t / e.act.windup) * 5)) : 5) : f, e.face, 0, 0, { white });
      } else art.body.texture = sheet.get(f * m.w, (m.anims[anim].row + e.face) * m.h, m.w, m.h, white);
      // 정예의 색, 얼어붙은 색
      const tint = white ? 0xffffff : times(e.tint ?? 0xffffff, e.chill > 0 ? 0x86c4ff : e.burn ? 0xffb08a : 0xffffff);
      art.body.tint = tint; if (art.doll) art.doll.view.tint = tint;
      art.view.position.set(Math.round(x * this.scale) / this.scale, Math.round(y * this.scale) / this.scale);
      art.view.zIndex = e.state === 'dead' ? y - 12 : y;
      art.view.alpha = e.kind.weapon ? 1 : e.state === 'dead' ? clamp((1.6 - e.t) / 0.5, 0, 1) : clamp(art.age / 0.4, 0, 1);
      art.view.visible = e.state !== 'hidden' && !e.under;
      art.shadow.position.set(x, y - 2); art.shadow.visible = e.solid;
      this.wade(e, x / T, y / T, e.solid && !e.kind.boss, art.shadow);
      const hurt = e.alive && e.hp < e.maxHp && !e.crowned, top = art.doll ? -58 * e.size : (-e.kind.radius * 32 - 26) * e.size;
      art.bar.clear();
      if (hurt) art.bar.rect(-14, top, 28, 4).fill(0x1a1420).rect(-13, top + 1, Math.max(1, Math.round((26 * e.hp) / e.maxHp)), 2).fill(0xe2503c);
      // 큰 놈은 튕겨낼 때마다 머리 위의 표가 하나씩 깨진다. 무너지면 별이 돈다
      if (e.alive && e.angry && e.fullGuard && !e.broken) for (let i = 0; i < e.fullGuard; i++) { const gx = (i - (e.fullGuard - 1) / 2) * 9; art.bar.poly([gx, top - 4, gx + 4, top, gx, top + 4, gx - 4, top]).fill(0x1a1420); if (i < e.guard) art.bar.poly([gx, top - 2.5, gx + 2.5, top, gx, top + 2.5, gx - 2.5, top]).fill(0x9fe3ff); }
      if (e.broken) for (let i = 0; i < 4; i++) { const a = this.time * 5 + (i * Math.PI) / 2; art.bar.rect(Math.round(Math.cos(a) * 14 * e.size) - 1, Math.round(top + Math.sin(a) * 4) - 1, 3, 3).fill(0xffe27a); }
      this.tagAt(art.label, x, y + top - 1, e.alive && !e.under && !this.attract && ((e === near && !e.crowned) || (e.crowned && !e.angry) || !!e.kind.runs));
      // 튕겨내기를 겨누기 쉽게 무초검에게는 덤비기 직전에 자리가 한 번 밝아진다
      if (e.state === 'windup') this.telegraph(e, x, y, p.rank > 0);
    }
  }

  /** 덤빌 자리를 바닥에 붉게 깐다. 다 차면 덤빈다 */
  private telegraph(e: Enemy | Warn, x: number, y: number, cue = true) {
    const { act } = e, k = clamp(e.t / act.windup, 0, 1), g = this.warn, soon = cue && act.windup - e.t < 0.2, red = soon ? 0xffb03a : 0xff3b2f, line = { color: soon ? 0xfff0b8 : 0xff7a5c, alpha: soon ? 1 : 0.7, width: soon ? 2 : 1 };
    if (act.shape === 'ring') { const r = (act.reach + 0.2) * T; g.circle(x, y, r).fill({ color: red, alpha: 0.18 }).circle(x, y, r * k).fill({ color: red, alpha: 0.28 }).circle(x, y, r).stroke(line); return; }
    if (act.shape === 'fan') {
      const r = (act.reach + 0.2) * T, wedge = (l: number) => [x, y, ...Array.from({ length: 13 }, (_, i) => { const a = e.aim - 1 + i / 6; return [x + Math.cos(a) * l, y + Math.sin(a) * l]; }).flat()];
      g.poly(wedge(r)).fill({ color: red, alpha: 0.2 }).poly(wedge(r * k)).fill({ color: red, alpha: 0.3 }).poly(wedge(r)).stroke(line);
      return;
    }
    const shot = act.shape === 'shot', long = (shot ? act.reach + 1 : act.lunge + act.reach) * T, half = shot ? 5 : (act.reach + 0.05) * T * 0.8, c = Math.cos(e.aim), s = Math.sin(e.aim);
    const quad = (l: number) => [[0, -half], [l, -half], [l, half], [0, half]].flatMap(([a, b]) => [x + a * c - b * s, y - 6 + a * s + b * c]);
    g.poly(quad(long)).fill({ color: red, alpha: 0.2 }).poly(quad(long * k)).fill({ color: red, alpha: 0.3 }).poly(quad(long)).stroke(line);
  }

  private moveCamera(x: number, y: number, dt: number) {
    const { area } = this.sim.map, p = this.sim.player, cam = this.cam;
    const vw = this.width / this.scale, vh = this.height / this.scale;
    if (this.attract) {
      const a = this.time * 0.05;
      cam.x = 30.5 + Math.sin(a) * 7; cam.y = 16.5;
    } else if (this.tour) {
      const { see, to, k } = this.tour;
      cam.x = lerp(see[0], to[0], k); cam.y = lerp(see[1], to[1], k); cam.lx = cam.ly = 0;
    } else if (this.sim.story.focus) {
      const [fx, fy] = this.sim.story.focus, follow = 1 - Math.exp(-dt * 5);
      cam.x += (fx - cam.x) * follow; cam.y += (fy - cam.y) * follow;
    } else {
      const go = p.speed > 1 && p.state === 'move' ? 2 : 0, ease = 1 - Math.exp(-dt * 2.2);
      cam.lx += (DIR_X[p.face] * go - cam.lx) * ease; cam.ly += (DIR_Y[p.face] * go * 0.8 - cam.ly) * ease;
      const follow = 1 - Math.exp(-dt * (Math.hypot(x - cam.x, y - cam.y) > 4 ? 5 : 12));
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
    this.ground.show(x0, y0, x1, y1); this.soil.show(x0, y0, x1, y1);
    // 탑이나 나무 뒤로 들어가면 가린 것이 비쳐 보인다
    const hx = x * T, hy = y * T;
    for (const q of this.props) {
      q.s.visible = q.x1 > x0 && q.x0 < x1 && q.y1 > y0 && q.y0 < y1;
      if (!q.tall || !q.s.visible) continue;
      const hides = !this.attract && !this.tour && q.s.zIndex > hy && hx > q.x0 + 4 && hx < q.x1 - 4 && hy - 40 < q.y1 && hy - 20 > q.y0 + 6;
      q.s.alpha += ((hides ? 0.42 : 1) - q.s.alpha) * Math.min(1, dt * 10);
    }
    const h = this.sim.clock.asteria, tint = lightAt(this.attract ? 17.4 : h);
    this.dark.tint = this.hush > 0 ? times(tint, (Math.round(lerp(255, 46, this.hush)) << 16) | (Math.round(lerp(255, 48, this.hush)) << 8) | Math.round(lerp(255, 92, this.hush))) : tint;
    this.dark.visible = this.dark.tint !== 0xffffff;
    const night = 1 - ((tint >> 16) & 255) / 255;
    this.lamps.visible = night > 0.2; this.lamps.alpha = clamp((night - 0.2) * 2.4, 0, 1);
  }

  /** 세계 좌표(타일)를 화면 CSS 좌표로 */
  toScreen(x: number, y: number): [number, number] {
    return [(x * T * this.scale + this.world.x) / this.dpr, (y * T * this.scale + this.world.y) / this.dpr];
  }
}
