import type { World } from '../sim/world';

const KEY = 'asteria.save.1';
export type Save = ReturnType<typeof pack>;

export function pack(w: World) {
  const p = w.player;
  return {
    v: 1, name: p.name, look: p.look, level: p.level, exp: p.exp, points: p.points, stats: { ...p.stats }, hp: p.hp,
    x: p.x, y: p.y, dummyHits: p.dummyHits, kills: p.kills, dodges: p.dodges, hurtSum: p.hurtSum, grown: { ...p.grown }, titles: [...p.titles], shownTitle: p.shownTitle,
    day: w.clock.day, t: w.clock.t, people: Object.fromEntries(w.npcs.filter((n) => n.times).map((n) => [n.def.id, { times: n.times, tags: [...n.tags] }])),
  };
}
export function unpack(w: World, s: Save) {
  const p = w.player;
  Object.assign(p, {
    name: s.name, look: s.look, level: s.level, exp: s.exp, points: s.points, stats: { ...p.stats, ...s.stats }, dummyHits: s.dummyHits, kills: s.kills, dodges: s.dodges,
    hurtSum: s.hurtSum, grown: { ...s.grown }, titles: [...s.titles], shownTitle: s.shownTitle,
  });
  // 지도가 바뀌어 벽 속이 됐을 수도 있으니 밀어낸 자리에서 시작한다
  [p.x, p.y] = w.map.push(s.x, s.y, 0.3); p.px = p.x; p.py = p.y;
  w.heal();
  if (s.hp > 0) p.hp = Math.min(w.maxHp, s.hp);
  w.clock.day = s.day; w.clock.t = s.t;
  for (const n of w.npcs) { const m = s.people[n.def.id]; if (m) { n.times = m.times; n.tags = new Set(m.tags); } }
}

/** 저장 공간을 못 쓰는 창에서도 게임은 돌아가야 한다 */
export function readSave(): Save | undefined {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return s?.v === 1 ? s : undefined; } catch { return undefined; }
}
export function writeSave(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }
export function readOption(name: string, or: string) { try { return localStorage.getItem(`asteria.${name}`) ?? or; } catch { return or; } }
export function writeOption(name: string, v: string) { try { localStorage.setItem(`asteria.${name}`, v); } catch { /* 이번 접속에만 쓴다 */ } }
