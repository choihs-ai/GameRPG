import { clamp, dist } from '../core/math';
import { loadBytes } from '../core/assets';

type Manifest = Record<string, { file: string; seconds: number }[]>;
/** 소리마다 기본 크기. 없으면 0.7 */
const LEVEL: Record<string, number> = {
  step_grass: 0.2, step_stone: 0.22, swing: 0.4, swing_heavy: 0.55, draw: 0.3, hit: 0.75, hit_heavy: 0.95, hit_dummy: 0.7, hurt: 0.7, roll: 0.5,
  tap: 0.4, window_open: 0.6, window_close: 0.5, system: 0.5, level_up: 0.8, rat_attack: 0.5, rat_hurt: 0.5, rat_die: 0.6,
  hoe: 0.75, hoe_stone: 0.45, plant: 0.55, water: 0.3, harvest: 0.55, pickup: 0.45, coins: 0.4, coins_many: 0.55,
  rabbit_hurt: 0.5, rabbit_die: 0.55, dog_bark: 0.5, dog_hurt: 0.5, boar_grunt: 0.7, boar_charge: 0.85, boar_die: 0.9, scarecrow_laugh: 0.45, scarecrow_die: 0.6,
};
/** 구역과 시간대에 깔리는 소리 */
const AMBIENT: Record<string, Partial<Record<string, number>>> = { 아침: { amb_birds: 0.3 }, 낮: { amb_birds: 0.16, amb_wind: 0.1 }, 저녁: { amb_wind: 0.16 }, 밤: { amb_crickets: 0.22 } };

/** 배경 음악 한 곡. start 초부터 seconds 초 동안을 되풀이한다. seconds 가 0 이면 한 번만 튼다 */
export interface Song { file: string; start?: number; seconds: number }
/** 어디서 무슨 일이 있는지에 따라 트는 곡. 여럿이면 쉬었다가 번갈아 튼다. 현실에는 음악이 없다 */
const SCORE: Record<string, { songs: string[]; gain: number; quick?: boolean }> = {
  town: { songs: ['town_a', 'town_b'], gain: 0.5 }, field: { songs: ['field'], gain: 0.46 }, night: { songs: ['night'], gain: 0.5 },
  battle: { songs: ['battle'], gain: 0.55, quick: true }, boss: { songs: ['boss'], gain: 0.62, quick: true },
};
/** 같은 곡을 이만큼 되풀이하면 이만큼 쉰다. 쉬는 동안은 새소리와 바람만 남는다 */
const ROUNDS = 2, REST = 14;
/** 펼쳐 둔 곡은 큰 그림만큼 자리를 먹는다. 이보다 많으면 오래 안 튼 것부터 버린다 */
const KEEP = 3;

export class Audio {
  private ctx?: AudioContext;
  private out!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private turn = new Map<string, number>();
  private last = new Map<string, number>();
  private beds = new Map<string, GainNode>();
  volume = 1;
  ear = { x: 0, y: 0 };

  /** 음악만 따로 줄이는 크기 */
  tune = 1;
  private hall!: GainNode;
  private mood = '';
  private on?: { id: string; src: AudioBufferSourceNode; g: GainNode; at: number; from: number };
  private rest = 0;
  /** 멈춘 곡이 어디까지 갔는지. 들판으로 돌아오면 거기서 잇는다 */
  private left = new Map<string, { pos: number; when: number }>();
  private open = new Map<string, Promise<AudioBuffer | undefined>>();
  private next = new Map<string, number>();

  constructor(private list: Manifest, private songs: Record<string, Song>) {}

  /** 아이폰과 아이패드는 손가락이 닿은 순간에만 소리를 켤 수 있다. 누를 때마다 불러도 된다 */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      this.ctx = new C({ latencyHint: 'interactive' });
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume;
      const squash = this.ctx.createDynamicsCompressor();
      squash.threshold.value = -10; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.12;
      this.out.connect(squash).connect(this.ctx.destination);
      // 음악은 따로 흘린다. 타격음 때마다 음악이 눌리면 어지럽다
      this.hall = this.ctx.createGain();
      this.hall.gain.value = this.volume * this.tune;
      this.hall.connect(this.ctx.destination);
      void this.decodeAll();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }
  private async decodeAll() {
    const order = Object.entries(this.list).sort(([a], [b]) => Number(a.startsWith('amb')) - Number(b.startsWith('amb')));
    for (const [, files] of order)
      await Promise.all(files.map(async ({ file }) => {
        try {
          const raw = await loadBytes(`sounds/${file}`);
          this.buffers.set(file, await new Promise((ok, no) => this.ctx!.decodeAudioData(raw, ok, no)));
        } catch (e) { console.warn('소리를 못 열었다', file, e); }
      }));
  }
  setVolume(v: number) { this.volume = v; this.level(); }
  setTune(v: number) { this.tune = v; this.level(); }
  private level() {
    if (!this.ctx) return;
    this.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    this.hall.gain.setTargetAtTime(this.volume * this.tune, this.ctx.currentTime, 0.05);
  }

  play(id: string, x?: number, y?: number, gain = 1) {
    const { ctx } = this, files = this.list[id];
    if (!ctx || !files || ctx.state !== 'running' || this.volume === 0) return;
    if (ctx.currentTime - (this.last.get(id) ?? -1) < 0.03) return;
    let near = 1, pan = 0;
    if (x !== undefined && y !== undefined) {
      near = clamp(1 - (dist(x, y, this.ear.x, this.ear.y) - 2) / 11, 0, 1) ** 1.5;
      pan = clamp((x - this.ear.x) / 12, -0.7, 0.7);
      if (near <= 0.01) return;
    }
    const n = ((this.turn.get(id) ?? Math.floor(Math.random() * files.length)) + 1) % files.length, buffer = this.buffers.get(files[n].file);
    if (!buffer) return;
    this.turn.set(id, n); this.last.set(id, ctx.currentTime);
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buffer;
    s.playbackRate.value = 1 + (Math.random() * 0.16 - 0.08);
    g.gain.value = (LEVEL[id] ?? 0.7) * gain * near * 10 ** ((Math.random() * 4 - 2) / 20);
    s.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out);
    s.start();
  }

  /** 빈 글자를 주면 게임 소리가 잦아든다 */
  ambient(phase: string) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const want = AMBIENT[phase] ?? {};
    for (const id of ['amb_birds', 'amb_wind', 'amb_crickets']) {
      let g = this.beds.get(id);
      if (!g) {
        const b = this.buffers.get(this.list[id][0].file);
        if (!b || !want[id]) continue;
        const s = ctx.createBufferSource();
        s.buffer = b; s.loop = true;
        g = ctx.createGain(); g.gain.value = 0;
        s.connect(g).connect(this.out); s.start();
        this.beds.set(id, g);
      }
      g.gain.setTargetAtTime(want[id] ?? 0, ctx.currentTime, 2.5);
    }
  }

  // ---- 음악 ----

  private load(id: string) {
    let b = this.open.get(id);
    if (b) { this.open.delete(id); this.open.set(id, b); return b; }
    const song = this.songs[id];
    if (!song || !this.ctx) return Promise.resolve(undefined);
    b = loadBytes(`music/${song.file}`).then((raw) => new Promise<AudioBuffer>((ok, no) => this.ctx!.decodeAudioData(raw, ok, no)))
      .catch((e) => { console.warn('곡을 못 열었다', id, e); this.open.delete(id); return undefined; });
    this.open.set(id, b);
    for (const old of this.open.keys()) { if (this.open.size <= KEEP) break; if (old !== id && old !== this.on?.id) this.open.delete(old); }
    return b;
  }
  /** 프레임마다 부른다. 분위기가 바뀌면 곡을 갈아 끼운다. 빈 글자면 조용해진다 */
  music(mood: string) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime, score = SCORE[mood];
    if (mood !== this.mood) {
      this.mood = mood; this.rest = 0;
      this.fade(score?.quick ? 0.35 : 1.4);
      if (score) this.start(mood);
      return;
    }
    if (!score || !this.on || score.quick) { if (score && this.rest && now > this.rest) { this.rest = 0; this.start(mood); } return; }
    const song = this.songs[this.on.id];
    if (now - this.on.at > (song.start ?? 0) + song.seconds * ROUNDS - this.on.from - 5) { this.fade(5); this.rest = now + 5 + REST; this.next.set(mood, (this.next.get(mood) ?? 0) + 1); }
  }
  /** 싸움이 벌어질 것 같으면 미리 펼쳐 둔다. 그러지 않으면 첫머리가 늦는다 */
  ready(mood: string) { for (const id of SCORE[mood]?.songs ?? []) void this.load(id); }
  private start(mood: string) {
    const { songs, gain, quick } = SCORE[mood], id = songs[(this.next.get(mood) ?? 0) % songs.length], song = this.songs[id];
    void this.load(id).then((buffer) => {
      const { ctx } = this;
      if (!buffer || !ctx || this.mood !== mood || this.on) return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), was = this.left.get(id), now = ctx.currentTime;
      src.buffer = buffer;
      if (song.seconds) { src.loop = true; src.loopStart = song.start ?? 0; src.loopEnd = src.loopStart + song.seconds; }
      // 싸움 음악은 첫머리부터. 방금 끊긴 것이면 이어서
      const from = was && now - was.when < (quick ? 15 : 90) ? was.pos : 0;
      g.gain.value = 0; g.gain.setTargetAtTime(gain, now, quick ? 0.03 : 0.9);
      src.connect(g).connect(this.hall); src.start(0, from);
      this.on = { id, src, g, at: now, from };
    });
  }
  private fade(seconds: number) {
    const { ctx, on } = this;
    if (!ctx || !on) return;
    const now = ctx.currentTime, song = this.songs[on.id], start = song.start ?? 0;
    let pos = on.from + now - on.at;
    if (song.seconds && pos > start + song.seconds) pos = start + ((pos - start) % song.seconds);
    this.left.set(on.id, { pos, when: now });
    on.g.gain.cancelScheduledValues(now); on.g.gain.setTargetAtTime(0, now, seconds / 3.5);
    on.src.stop(now + seconds * 1.6);
    on.src.onended = () => on.g.disconnect();
    this.on = undefined;
  }
  /** 크게 이겼을 때 한 번. 깔린 곡은 그동안 비켜 준다 */
  sting(id: string, gain = 0.6) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    this.fade(0.8); this.rest = ctx.currentTime + 7;
    void this.load(id).then((buffer) => {
      if (!buffer) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer; g.gain.value = gain;
      src.connect(g).connect(this.hall); src.start();
    });
  }
  /** 검사할 때 지금 무엇이 나오는지 본다 */
  get playing() { return this.on?.id ?? ''; }
}
