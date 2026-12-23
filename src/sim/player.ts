import { DOWN, type Dir } from '../core/math';
import { GEAR, type Slot } from '../content/gear';
import { newStats, type Stats } from './stats';

/** SPEC 10-3. time 전체 시간, hitAt 판정 순간, push 앞으로 내딛는 거리, stop 히트스톱 */
export interface Swing {
  time: number; hitAt: number; mult: number; reach: number; arc: number; push: number; stop: number; knock: number; shake: number;
  /** 어떤 그림으로 휘두르는지 */
  look: 'attack1' | 'attack2' | 'attack3' | 'release' | 'spin';
  heavy?: boolean;
}
const deg = Math.PI / 180;
export const COMBO: Swing[] = [
  { time: 0.28, hitAt: 0.1, mult: 1, reach: 1.45, arc: 130 * deg, push: 0.22, stop: 0.05, knock: 0.45, shake: 1.2, look: 'attack1' },
  { time: 0.28, hitAt: 0.1, mult: 1, reach: 1.45, arc: 130 * deg, push: 0.22, stop: 0.05, knock: 0.45, shake: 1.2, look: 'attack2' },
  { time: 0.42, hitAt: 0.17, mult: 1.6, reach: 1.7, arc: 150 * deg, push: 0.45, stop: 0.1, knock: 1.2, shake: 3, look: 'attack3', heavy: true },
];
export const CHARGED: Swing = { time: 0.46, hitAt: 0.13, mult: 2.6, reach: 1.95, arc: 200 * deg, push: 0.6, stop: 0.14, knock: 1.7, shake: 4, look: 'release', heavy: true };
export const CHARGE_TIME = 0.6;

// ---- 무초검 (8-1) ----

const [ONE, TWO, THREE] = COMBO;
/** 튕겨낸 자리에서 저절로 나가는 한 칼 */
export const COUNTER: Swing = { ...CHARGED, time: 0.36, hitAt: 0.07, mult: 3.4, reach: 2.15, arc: 240 * deg, push: 0.5, stop: 0.12, knock: 1.5, shake: 5 };
const SPIN: Swing = { ...THREE, time: 0.46, hitAt: 0.16, mult: 2.4, reach: 2.05, arc: 360 * deg, push: 0.2, shake: 4, look: 'spin' };
const CHAIN4: Swing[] = [ONE, TWO, { ...ONE, mult: 1.2 }, { ...THREE, mult: 1.9 }];
const CHAIN5: Swing[] = [ONE, TWO, { ...ONE, mult: 1.2 }, { ...TWO, mult: 1.3 }, SPIN];

/** 숙련 구간. at 은 살아 있는 것을 벤 횟수. 넘을 때마다 기본 공격 자체가 바뀐다 */
export const MASTERY: { at: number; name: string; note: string }[] = [
  { at: 0, name: '튕겨내기', note: '맞기 직전에 베면 튕겨내고 되받아친다' },
  { at: 60, name: '네 번째 칼', note: '연속 베기가 네 번으로 늘어난다' },
  { at: 160, name: '긴 칼끝', note: '칼이 닿는 거리와 너비가 늘어난다' },
  { at: 320, name: '다섯 번째 칼', note: '마지막 칼이 온몸으로 돌며 둘레를 벤다' },
  { at: 600, name: '검기', note: '되받아치는 칼이 앞으로 뻗어 나간다' },
  { at: 1000, name: '버티는 칼', note: '베는 동안 앞에서 받는 피해가 30% 줄어든다' },
  { at: 1600, name: '무거운 되받아치기', note: '되받아치는 칼이 더 세진다' },
  { at: 2500, name: '뻗는 칼', note: '연속 베기의 마지막 칼에서도 검기가 나간다' },
  { at: 4000, name: '잇단 튕겨내기', note: '튕겨낼 수 있는 틈이 길어진다' },
  { at: 6000, name: '검', note: '기본 공격이라는 이름이 없어진다' },
];
export const rankOf = (hits: number) => MASTERY.filter((m) => hits >= m.at).length;
/** 맞기 전 이 시간 안에 새로 누른 칼만 튕겨낸다 */
export const PARRY = 0.3;
/** 바로 앞에 누른 것과 이만큼은 떨어져야 한다. 마구 누르면 안 튕긴다 */
export const PARRY_GAP = 0.3;
/** 다음 공격을 받아 주는 구간. 각 타의 뒤쪽 40% */
export const CHAIN_FROM = 0.6;
/** 구간보다 조금 일찍 눌러도 기억해 둔다 */
export const BUFFER = 0.15;
/** 마지막 타 뒤로 이 시간 안에 누르면 콤보가 이어진다 */
export const COMBO_KEEP = 0.35;

export const ROLL = { distance: 3, time: 0.35, safeFrom: 0.05, safeTo: 0.27, justUntil: 0.17 };
export const HURT_SAFE = 0.6;
export const PLAYER_R = 0.28;

export type PlayerState = 'move' | 'attack' | 'charge' | 'release' | 'roll' | 'talk' | 'dead' | 'down' | 'hoe' | 'till' | 'cut';
export type Job = '무직' | '만묘농' | '무초검';

export class Player {
  x = 0; y = 0; px = 0; py = 0;
  face: Dir = DOWN;
  /** 칼이나 구르기가 향하는 각도 */
  aim = Math.PI / 2;
  state: PlayerState = 'move';
  t = 0;
  combo = 0;
  sinceSwing = 9;
  /** 이번 휘두르기의 판정을 이미 했는지 */
  struck = false;
  /** 바로 앞 타가 허수아비에 맞았는지. 길게 누르면 콤보를 되풀이하는 조건 */
  onDummy = false;
  auto = false;
  wantAttack = 0; wantRoll = 0; wantCut = 0;
  /** 마지막으로 공격을 새로 누른 뒤 지난 시간과, 그때 그 앞의 것과 벌어진 틈 */
  sincePress = 9; pressGap = 9;
  /** 되받아치는 칼을 휘두르는 중인지 */
  counter = false;
  /** 이번 칼을 박자에 맞춰 이었는지, 이번 칼 도중에 너무 일찍 눌렀는지, 몇 번 이어 맞췄는지 */
  onBeat = false; rushed = false; beats = 0;
  rollCd = 0; rollFrom: [number, number] = [0, 0];
  safe = 0; flinch = 0;
  /** 저스트 회피로 얻은 2배 */
  boost = false;
  kx = 0; ky = 0;
  /** 실제로 움직인 속도 (타일/초) 와 걸음 (두 발짝이 1). 걸음 그림과 발소리가 이걸 따른다 */
  speed = 0; gait = 0;
  /** 마지막으로 싸운 뒤 지난 시간. 3초가 넘으면 칼을 넣는다 */
  calm = 99;

  name = '이방인'; look = 'hero_a';
  level = 1; exp = 0; points = 0;
  stats: Stats = newStats();
  hp = 1; mp = 1;
  /** 가진 장비와 지금 낀 것, 강화 수치, 같은 것이 더 있는 수, 여태 본 것 */
  own = ['목검', '처음 입은 옷'];
  worn: Record<Slot, string> = { 무기: '목검', 옷: '처음 입은 옷', 장신구: '' };
  plus: Record<string, number> = {};
  spare: Record<string, number> = {};
  seen: string[] = [];
  scrap = 0;
  /** 기세 0~100. 다 차면 한 칼을 쓴다 */
  fury = 0;
  /** 싸움이 없을 때 이어서 달린 정도 0~1 */
  run = 0;
  /** 한 번 더 지나갈 칼까지 남은 시간, 구르면서 이미 벤 놈 */
  echo = 0; rolled = new Set<number>();
  /** 가진 골드와 가방 */
  gold = 0; bag: Record<string, number> = {};
  job: Job = '무직'; grade = 0;
  /** 무초검의 숙련. 살아 있는 것을 벤 횟수 */
  mastery = 0;
  /** 숨은 스탯. 열리기 전에는 줄 자체가 없다 (5-4) */
  hidden: { 인내?: number } = {};
  /** 먹은 것과 남은 시간 */
  fed: { name: string; left: number }[] = [];
  tillCd = 0;
  dummyHits = 0; parries = 0; kills = 0; dodges = 0; hurtSum = 0;
  /** 행동으로 오른 오늘 치 */
  grown: Partial<Record<keyof Stats, number>> = {};
  titles: string[] = [];
  shownTitle = '';

  get weapon() { return GEAR[this.worn.무기]; }
  get rank() { return this.job === '무초검' ? rankOf(this.mastery) : 0; }
  /** 지금 이어 가는 칼 순서 */
  get chain() { return this.rank >= 4 ? CHAIN5 : this.rank >= 2 ? CHAIN4 : COMBO; }
  /** 지금 휘두르는 칼 */
  get swing(): Swing { return this.state === 'release' ? (this.counter ? COUNTER : CHARGED) : this.chain[Math.min(this.combo, this.chain.length - 1)]; }
  get armed() { return this.calm < 3 || this.state === 'attack' || this.state === 'charge' || this.state === 'release'; }
}
