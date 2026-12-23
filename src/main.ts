import './ui/style.css';
import { Audio, type Song } from './audio/audio';
import { gradeOf } from './content/gear';
import { loadJson } from './core/assets';
import { asSave, pack, readOption, readSave, unpack, writeOption, writeSave, type Save } from './core/save';
import type { TileSet } from './sim/map';
import { dateOf } from './sim/life';
import type { Speech } from './sim/speech';
import { NO_INPUT, World } from './sim/world';
import { face } from './ui/face';
import { loadIcons } from './ui/icons';
import { Controls } from './ui/input';
import { settle } from './ui/settle';
import { titleScreen } from './ui/title';
import { tour } from './ui/tour';
import { Ui } from './ui/ui';
import type { LpcFile, MonsterFile } from './view/types';
import { View } from './view/view';

const STEP = 1 / 60;
const $ = (id: string) => document.getElementById(id)!;

async function boot(kept?: Save) {
  const [tiles, lpc, monsters, sounds, songs] = await Promise.all([
    loadJson<TileSet>('tiles.json'), loadJson<LpcFile>('lpc.json'), loadJson<MonsterFile>('monsters.json'), loadJson<ConstructorParameters<typeof Audio>[0]>('sounds.json'), loadJson<Record<string, Song>>('music.json'),
    document.fonts.load('12px Galmuri11', '가1'), document.fonts.load('bold 12px Galmuri11', '1'), loadIcons(),
  ]);
  const world = new World(tiles, (Date.now() & 0x7fffffff) || 1), view = new View(world, lpc, monsters), audio = new Audio(sounds, songs), controls = new Controls();
  audio.volume = Number(readOption('volume', '1')); audio.tune = Number(readOption('music', '1'));
  const ui = new Ui(world, {
    sound: (id) => audio.play(id),
    spend: (s) => world.spend(s),
    volume: (v) => { if (v !== undefined) { audio.setVolume(v); writeOption('volume', String(v)); } return audio.volume; },
    tune: (v) => { if (v !== undefined) { audio.setTune(v); writeOption('music', String(v)); } return audio.tune; },
    opened: (on) => { world.menu = on; controls.release(); },
    face: (char) => face(lpc, char),
    logout: () => { world.logout(); },
  });
  await view.init($('game'));

  /** 접속해 있는지. 카메라가 세상을 도는 동안에도 음악은 흐른다. 현실에서는 꺼진다 */
  let playing = false, online = false;
  controls.onAny = () => audio.unlock();
  addEventListener('pointerdown', () => audio.unlock(), true);
  addEventListener('pointerup', () => audio.unlock(), true);
  controls.onStatus = () => { if (ui.smithy.open) ui.smithy.shut(); else if (playing) ui.toggleStatus(); };
  controls.onTalk = () => {
    if (ui.itemOpen) { ui.shutItem(); return; }
    if (ui.smithy.open) { ui.smithy.go(); return; }
    if (!playing || ui.statusOpen || world.story.focus) return;
    if (ui.talking) { ui.next(); return; }
    if (world.player.state === 'hoe') { world.work.stop(); return; }
    const near = world.near;
    if (near?.what === 'talk') ui.say(world.talk(near.npc), near.npc.def.name, () => world.endTalk(near.npc));
    else if (near?.what === 'look') ui.say(world.look(near.sight), '', () => world.endTalk());
    else if (near?.what === 'hoe') world.work.start(near.spot);
    else if (near?.what === 'reap') world.work.reap(near.i);
    else if (near?.what === 'sow') { world.hush(); ui.say(world.work.sow(near.i), '', () => world.endTalk()); }
  };
  controls.onWear = () => { if (playing && !ui.talking && !ui.covered) ui.wearFound(); };
  controls.onSkill = () => { if (playing && !ui.talking && !ui.covered) world.work.till(); };
  addEventListener('keydown', (e) => {
    if (!e.repeat && ['Space', 'Enter'].includes(e.code)) { if (ui.itemOpen) ui.shutItem(); else ui.smithy.go(); }
    if (!ui.talking || e.repeat) return;
    if (['Space', 'Enter', 'KeyJ'].includes(e.code)) ui.next();
    if (/^Digit[1-9]$/.test(e.code)) ui.choose(Number(e.code[5]) - 1);
  });

  /** 규칙 쪽에서 건 말. 다른 창이 떠 있으면 닫힐 때까지 기다린다 */
  const waiting: { npc?: string; speech?: Speech }[] = [], gifts: string[] = [];
  const speak = () => {
    if (ui.talking || ui.covered || world.over || world.player.state === 'dead') return;
    if (gifts.length) { ui.item(gifts.shift()!, () => {}); return; }
    // 이야기가 부른 말은 싸움 기운이 남아 있어도 바로 한다
    if (!waiting.length || (world.inCombat && !world.story.busy)) return;
    const { npc, speech } = waiting.shift()!, n = world.npcs.find((o) => o.def.id === npc);
    if (n) ui.say(world.talk(n), n.def.name, () => world.endTalk(n));
    else if (speech) { world.hush(); ui.say(speech, '', () => world.endTalk()); }
  };
  /** 접속이 끝나면 현실이다. 정산이 닫히면 다음 날 새벽으로 간다 */
  let settling = false;
  const evening = async (wait: number) => {
    settling = true; waiting.length = gifts.length = 0;
    ui.clear(); controls.release();
    writeSave(pack(world));
    $('fade').className = 'out';
    await new Promise((f) => setTimeout(f, wait));
    $('hud').hidden = true;
    const picks = await settle(world, () => audio.play('tap'));
    world.nextDay(picks); world.events = [];
    writeSave(pack(world));
    await view.dress();
    view.refresh(); view.snap();
    $('hud').hidden = false; $('fade').className = '';
    settling = false;
    const { m, d } = dateOf(world.clock.day);
    ui.message(`[${world.clock.day}일째 접속. ${m}월 ${d}일]`); ui.region(world.region);
  };

  addEventListener('resize', () => view.resize());
  const keep = () => { if (playing && !settling && world.player.state !== 'dead') writeSave(pack(world)); };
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
    audio.music(online && !settling ? world.mood : '');
    if (settling && $('hud').hidden) { audio.ambient(''); requestAnimationFrame(frame); left = 0; return; }
    controls.blocked = ui.talking || ui.covered;
    while (left >= STEP - 1e-6) { world.step(STEP, playing ? controls.read() : NO_INPUT); left -= STEP; }
    audio.ear = world.player;
    for (const e of world.events) {
      if (playing || e.t !== 'sound') view.handle(e);
      if (playing) { if (e.t === 'sound') audio.play(e.id, e.x, e.y, e.gain); ui.handle(e); if (e.t === 'speech') waiting.push(e); if (e.t === 'item') gifts.push(e.id); if (e.t === 'gear') { if (gradeOf(e.id) > 2 && !e.had && !world.inCombat) gifts.push(e.id); else ui.loot(e.id, e.had); } if (e.t === 'sting') audio.sting(e.id); if (e.t === 'dayOver') void evening(900); }
    }
    world.events = [];
    if (playing) speak();
    view.draw(left < 1e-6 ? 1 : left / STEP, dt);
    if (playing) { ui.update(dt, (x, y) => view.toScreen(x, y)); audio.ambient(settling ? '' : world.clock.phase); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (location.hash === '#qa') Object.assign(globalThis, { asteria: { world, view, ui, audio, controls } });

  const chosen = await titleScreen(lpc, readSave() ?? kept, () => { audio.unlock(); audio.play('tap'); });
  world.clock.t = 0; world.clock.day = 1;
  if (chosen.save) { unpack(world, chosen.save); world.story.resume(); }
  else { world.player.name = chosen.name; world.player.look = chosen.look; }
  await view.dress();
  view.refresh(); view.attract = false; view.snap();
  online = true; audio.ready('battle');
  if (!chosen.save) { await tour(world, view, () => audio.play('tap')); world.clock.t = 0; world.events = []; }
  $('hud').hidden = false;
  playing = true;
  // 지우지 말라는 부탁. 사파리가 들어준다는 보장은 없다
  void navigator.storage?.persist?.().catch(() => {});
  if (world.over) await evening(0);
  ui.message(chosen.save ? `[${world.player.name} 님이 접속했습니다.]` : '[아스테리아에 접속했습니다.]');
  if (!chosen.save) { ui.message(`[닉네임: ${world.player.name}. 직업: 무직.]`); world.story.begin(); keep(); }

  // 아티팩트로 열었을 때 새 판이 올라와 다시 열려도 하던 데서 잇는다
  (globalThis as Hot).claude?.hot?.snapshot?.(() => pack(world));
}

interface Hot { claude?: { hot?: { ready?: (f: (d: unknown) => void) => void; data?: unknown; snapshot?: (f: () => unknown) => void } } }
const start = (d: unknown) => {
  const kept = asSave(d);
  boot(kept).catch((e) => { console.error(e); $('load').hidden = false; $('load').textContent = `열지 못했습니다. ${e instanceof Error ? e.message : ''}`; });
};
const hot = (globalThis as Hot).claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
