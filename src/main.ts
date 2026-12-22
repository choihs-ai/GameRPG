import './ui/style.css';
import { Audio } from './audio/audio';
import { loadJson } from './core/assets';
import { pack, readOption, readSave, unpack, writeOption, writeSave, type Save } from './core/save';
import type { TileSet } from './sim/map';
import { NO_INPUT, World } from './sim/world';
import { Controls } from './ui/input';
import { titleScreen } from './ui/title';
import { Ui } from './ui/ui';
import type { LpcFile, MonsterFile } from './view/types';
import { View } from './view/view';

const STEP = 1 / 60;
const $ = (id: string) => document.getElementById(id)!;

async function boot(kept?: Save) {
  const [tiles, lpc, monsters, sounds] = await Promise.all([
    loadJson<TileSet>('tiles.json'), loadJson<LpcFile>('lpc.json'), loadJson<MonsterFile>('monsters.json'), loadJson<ConstructorParameters<typeof Audio>[0]>('sounds.json'),
    document.fonts.load('12px Galmuri11', '가1'), document.fonts.load('bold 12px Galmuri11', '1'),
  ]);
  const world = new World(tiles, (Date.now() & 0x7fffffff) || 1), view = new View(world, lpc, monsters), audio = new Audio(sounds), controls = new Controls();
  audio.volume = Number(readOption('volume', '1'));
  const ui = new Ui(world, {
    sound: (id) => audio.play(id),
    spend: (s) => world.spend(s),
    volume: (v) => { if (v !== undefined) { audio.setVolume(v); writeOption('volume', String(v)); } return audio.volume; },
    opened: (on) => { world.menu = on; controls.release(); },
  });
  await view.init($('game'));

  let playing = false;
  controls.onAny = () => audio.unlock();
  addEventListener('pointerdown', () => audio.unlock(), true);
  addEventListener('pointerup', () => audio.unlock(), true);
  controls.onStatus = () => { if (playing) ui.toggleStatus(); };
  controls.onTalk = () => {
    if (!playing || ui.statusOpen) return;
    if (ui.talking) { ui.next(); return; }
    const n = world.nearNpc;
    if (n) ui.say(n, world.talk(n), () => world.endTalk(n));
  };
  addEventListener('keydown', (e) => { if (ui.talking && ['Space', 'Enter', 'KeyJ'].includes(e.code) && !e.repeat) ui.next(); });

  addEventListener('resize', () => view.resize());
  const keep = () => { if (playing && world.player.state !== 'dead') writeSave(pack(world)); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keep(); controls.release(); } });
  addEventListener('pagehide', keep);
  setInterval(keep, 5000);

  let before = performance.now(), left = 0;
  const frame = (now: number) => {
    let dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    // 60Hz 화면에서는 한 화면에 꼭 한 걸음씩 가게 맞춘다. 그러지 않으면 가끔 두 걸음을 가서 덜컹거린다
    if (Math.abs(dt - STEP) < 0.003) { dt = STEP; left = 0; }
    left += dt;
    controls.blocked = ui.talking || ui.statusOpen;
    while (left >= STEP - 1e-6) { world.step(STEP, playing ? controls.read() : NO_INPUT); left -= STEP; }
    audio.ear = world.player;
    for (const e of world.events) {
      if (playing || e.t !== 'sound') view.handle(e);
      if (playing) { if (e.t === 'sound') audio.play(e.id, e.x, e.y, e.gain); ui.handle(e); }
    }
    world.events = [];
    view.draw(left < 1e-6 ? 1 : left / STEP, dt);
    if (playing) { ui.update(dt, (x, y) => view.toScreen(x, y)); audio.ambient(world.clock.phase); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (location.hash === '#qa') Object.assign(globalThis, { asteria: { world, view, ui, audio, controls } });

  const chosen = await titleScreen(lpc, readSave() ?? kept, () => { audio.unlock(); audio.play('tap'); });
  world.clock.t = 0; world.clock.day = 1;
  if (chosen.save) unpack(world, chosen.save);
  else { world.player.name = chosen.name; world.player.look = chosen.look; }
  await view.dress();
  view.attract = false; view.snap();
  $('hud').hidden = false;
  playing = true;
  ui.message(chosen.save ? `[${world.player.name} 님이 접속했습니다.]` : '[아스테리아에 접속했습니다.]');
  if (!chosen.save) ui.message(`[닉네임: ${world.player.name}. 직업: 무직.]`);

  // 아티팩트로 열었을 때 새 판이 올라와 다시 열려도 하던 데서 잇는다
  (globalThis as Hot).claude?.hot?.snapshot?.(() => pack(world));
}

interface Hot { claude?: { hot?: { ready?: (f: (d: unknown) => void) => void; data?: unknown; snapshot?: (f: () => unknown) => void } } }
const start = (d: unknown) => {
  const kept = d && typeof d === 'object' && (d as Save).v === 1 ? (d as Save) : undefined;
  boot(kept).catch((e) => { console.error(e); $('load').hidden = false; $('load').textContent = `열지 못했습니다. ${e instanceof Error ? e.message : ''}`; });
};
const hot = (globalThis as Hot).claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
