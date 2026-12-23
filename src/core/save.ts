import { GEAR, SLOTS } from '../content/gear';
import { LORE } from '../content/lore';
import { TITLE_BOAR } from '../content/titles';
import type { World } from '../sim/world';

const KEY = 'asteria.save.1';
export type Save = ReturnType<typeof pack>;
/** 린데만 있던 첫 판의 저장. 없는 칸은 새로 시작한 값으로 채운다 */
type Old = { v: 1 } & Pick<Save, 'name' | 'look' | 'level' | 'exp' | 'points' | 'stats' | 'hp' | 'x' | 'y' | 'dummyHits' | 'kills' | 'dodges' | 'hurtSum' | 'grown' | 'titles' | 'shownTitle' | 'day' | 't' | 'people'>;

export function pack(w: World) {
  const p = w.player, f = w.farm, l = w.life;
  return {
    v: 2, name: p.name, look: p.look, level: p.level, exp: p.exp, points: p.points, stats: { ...p.stats }, hp: p.hp,
    x: p.x, y: p.y, dummyHits: p.dummyHits, mastery: p.mastery, parries: p.parries, kills: p.kills, dodges: p.dodges, hurtSum: p.hurtSum, grown: { ...p.grown }, titles: [...p.titles], shownTitle: p.shownTitle,
    day: w.clock.day, t: w.clock.t, people: Object.fromEntries(w.npcs.filter((n) => n.times || n.tags.size).map((n) => [n.def.id, { times: n.times, tags: [...n.tags] }])),
    gold: p.gold, bag: { ...p.bag }, own: [...p.own], worn: { ...p.worn }, plus: { ...p.plus }, spare: { ...p.spare }, seen: [...p.seen], scrap: p.scrap, fury: p.fury, job: p.job, grade: p.grade, hidden: { ...p.hidden }, fed: p.fed.map((x) => ({ ...x })), tillCd: p.tillCd,
    farm: {
      total: f.total, today: f.today, quest: f.quest, taught: f.taught, strokes: f.strokes, good: f.good, seeds: f.seeds, mine: f.mine, patch: [...f.patch],
      strips: Object.fromEntries(f.strips.flatMap((s, i) => (s.done || s.crop ? [[i, [s.done * s.dir, s.day, s.crop, s.planted] as [number, number, string, number]]] : []))),
    },
    loot: { dry: w.loot.dry, plain: w.loot.plain, glut: { ...w.loot.glut }, heat: { ...w.loot.heat }, cuts: w.cut.used },
    rival: w.rival.save(),
    story: { stage: w.story.stage, told: w.story.told, sold: w.story.sold, lost: w.story.lost },
    life: { lore: [...l.lore], seed: l.seed, won: l.won, owed: l.owed, arrived: l.arrived, jobToday: l.jobToday, jobsDone: l.jobsDone, jobDay: l.jobDay, bounty: l.bounty, paid: l.paid, lastPay: l.lastPay, today: { ...l.today }, report: l.report && { ...l.report } },
  };
}

/** 장비가 무기뿐이던 때의 저장도 읽는다. 없어진 이름은 버리고 맨손이나 맨몸이 되지 않게 채운다 */
function wardrobe(s: Partial<Save> & { weapon?: string; weapons?: string[] }) {
  const real = (ids: string[] = []) => [...new Set(ids)].filter((id) => GEAR[id]), own = real(['목검', '초보자의 옷', ...(s.own ?? s.weapons ?? [])]), worn = { 무기: '목검', 옷: '초보자의 옷', 장신구: '' };
  for (const slot of SLOTS) { const id = s.worn?.[slot] ?? (slot === '무기' ? s.weapon : undefined); if (id && own.includes(id) && GEAR[id].slot === slot) worn[slot] = id; }
  const kept = (r: Record<string, number> = {}) => Object.fromEntries(Object.entries(r).filter(([id, n]) => own.includes(id) && n > 0));
  return { own, worn, plus: kept(s.plus), spare: kept(s.spare), seen: real(s.seen), scrap: s.scrap ?? 0, fury: s.fury ?? 0 };
}

/** 이름이 바뀐 칭호 */
const title = (t: string) => (t === '멧돼지보다 센 고집' ? TITLE_BOAR : t);

export function unpack(w: World, save: Save | Old) {
  const p = w.player, s = save as Partial<Save> & Old;
  Object.assign(p, {
    name: s.name, look: s.look, level: s.level, exp: s.exp, points: s.points, stats: { ...p.stats, ...s.stats }, dummyHits: s.dummyHits, mastery: s.mastery ?? 0, parries: s.parries ?? 0, kills: s.kills, dodges: s.dodges,
    hurtSum: s.hurtSum, grown: { ...s.grown }, titles: s.titles.map(title), shownTitle: s.shownTitle && title(s.shownTitle),
    gold: s.gold ?? 0, bag: { ...s.bag }, ...wardrobe(s), job: s.job ?? '무직', grade: s.grade ?? 0, hidden: { ...s.hidden }, fed: s.fed ?? [], tillCd: s.tillCd ?? 0,
  });
  const f = w.farm, l = w.life;
  if (s.farm) {
    const { strips, patch, ...rest } = s.farm;
    Object.assign(f, rest);
    f.patch = new Set(patch);
    for (const [i, [done, day, crop, planted]] of Object.entries(strips)) Object.assign(f.strips[Number(i)], { done: Math.abs(done), dir: done < 0 ? -1 : 1, day, crop, planted });
  }
  if (s.life) Object.assign(l, s.life, { jobDay: s.life.jobDay ?? (s.life as { hiddenDay?: number }).hiddenDay ?? 0, today: { ...s.life.today }, lore: (s.life.lore ?? []).filter((id) => LORE[id]) });
  Object.assign(w.story, s.story);
  w.rival.load(s.rival);
  if (s.loot) { const { cuts, glut, ...rest } = s.loot; Object.assign(w.loot, rest, { glut: { ...glut } }); w.cut.used = cuts; }
  // 지도가 바뀌어 벽 속이 됐을 수도 있으니 밀어낸 자리에서 시작한다
  [p.x, p.y] = w.map.push(s.x, s.y, 0.3); p.px = p.x; p.py = p.y;
  w.region = w.map.regionAt(p.x, p.y);
  w.heal();
  if (s.hp > 0) p.hp = Math.min(w.maxHp, s.hp);
  w.clock.day = s.day; w.clock.t = s.t;
  for (const n of w.npcs) { const m = s.people[n.def.id]; if (m) { n.times = m.times; n.tags = new Set(m.tags); } }
  w.over = !!l.report;
}

const known = (s: unknown): Save | undefined => (s && typeof s === 'object' && [1, 2].includes((s as Save).v) && typeof (s as Save).name === 'string' ? (s as Save) : undefined);
export { known as asSave };

/** 저장 공간을 못 쓰는 창에서도 게임은 돌아가야 한다 */
export function readSave(): Save | undefined { try { return known(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return undefined; } }
export function writeSave(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }
export function readOption(name: string, or: string) { try { return localStorage.getItem(`asteria.${name}`) ?? or; } catch { return or; } }
export function writeOption(name: string, v: string) { try { localStorage.setItem(`asteria.${name}`, v); } catch { /* 이번 접속에만 쓴다 */ } }

// ---- 백업 코드 (18장) ----

/** 글자가 하나라도 빠지면 알아채게 붙이는 네 글자 */
function mark(text: string) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36).slice(-4).padStart(4, '0'); }
const squeeze = async (bytes: Uint8Array<ArrayBuffer>, how: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(how)).arrayBuffer());

/** 저장 전체를 한 줄로 줄인다. 압축을 못 쓰는 브라우저에서는 길어도 그냥 담는다 */
export async function toCode(s: Save) {
  const raw = new TextEncoder().encode(JSON.stringify(s)) as Uint8Array<ArrayBuffer>;
  const small = typeof CompressionStream === 'undefined' ? undefined : await squeeze(raw, new CompressionStream('deflate-raw')).catch(() => undefined);
  const body = btoa(Array.from(small ?? raw, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `AST${small ? 'z' : 'r'}-${body}-${mark(body)}`;
}
export async function fromCode(code: string): Promise<Save | undefined> {
  const m = /^AST([zr])-([\w-]+)-([0-9a-z]{4})$/.exec(code.replace(/\s+/g, ''));
  if (!m || mark(m[2]) !== m[3]) return undefined;
  try {
    const bytes = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return known(JSON.parse(new TextDecoder().decode(m[1] === 'z' ? await squeeze(bytes, new DecompressionStream('deflate-raw')) : bytes)));
  } catch { return undefined; }
}
