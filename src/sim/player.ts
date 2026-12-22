import { DOWN, type Dir } from '../core/math';
import { WEAPONS } from '../content/items';
import { newStats, type Stats } from './stats';

/** SPEC 10-3. time 전체 시간, hitAt 판정 순간, push 앞으로 내딛는 거리, stop 히트스톱 */
export interface Swing { time: number; hitAt: number; mult: number; reach: number; arc: number; push: number; stop: number; knock: number; shake: number }
const deg = Math.PI / 180;
export const COMBO: Swing[] = [
  { time: 0.28, hitAt: 0.1, mult: 1, reach: 1.45, arc: 130 * deg, push: 0.22, stop: 0.05, knock: 0.45, shake: 1.2 },
  { time: 0.28, hitAt: 0.1, mult: 1, reach: 1.45, arc: 130 * deg, push: 0.22, stop: 0.05, knock: 0.45, shake: 1.2 },
  { time: 0.42, hitAt: 0.17, mult: 1.6, reach: 1.7, arc: 150 * deg, push: 0.45, stop: 0.1, knock: 1.2, shake: 3 },
];
export const CHARGED: Swing = { time: 0.46, hitAt: 0.13, mult: 2.6, reach: 1.95, arc: 200 * deg, push: 0.6, stop: 0.14, knock: 1.7, shake: 4 };
export const CHARGE_TIME = 0.6;
/** 다음 공격을 받아 주는 구간. 각 타의 뒤쪽 40% */
export const CHAIN_FROM = 0.6;
/** 구간보다 조금 일찍 눌러도 기억해 둔다 */
export const BUFFER = 0.15;
/** 마지막 타 뒤로 이 시간 안에 누르면 콤보가 이어진다 */
export const COMBO_KEEP = 0.35;

export const ROLL = { distance: 3, time: 0.35, safeFrom: 0.05, safeTo: 0.27, justUntil: 0.17 };
export const HURT_SAFE = 0.6;
export const PLAYER_R = 0.28;

export type PlayerState = 'move' | 'attack' | 'charge' | 'release' | 'roll' | 'talk' | 'dead' | 'hoe' | 'till';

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
  wantAttack = 0; wantRoll = 0;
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
  weapon = WEAPONS.목검;
  weapons = ['목검'];
  /** 가진 골드와 가방 */
  gold = 0; bag: Record<string, number> = {};
  job: '무직' | '만묘농' = '무직'; grade = 0;
  /** 숨은 스탯. 열리기 전에는 줄 자체가 없다 (5-4) */
  hidden: { 인내?: number } = {};
  /** 먹은 것과 남은 시간 */
  fed: { name: string; left: number }[] = [];
  tillCd = 0;
  dummyHits = 0; kills = 0; dodges = 0; hurtSum = 0;
  /** 행동으로 오른 오늘 치 */
  grown: Partial<Record<keyof Stats, number>> = {};
  titles: string[] = [];
  shownTitle = '';

  get armed() { return this.calm < 3 || this.state === 'attack' || this.state === 'charge' || this.state === 'release'; }
}
