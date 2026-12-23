/** 덤비는 방식 하나. 예고(windup) 뒤에 판정(strike). 거리는 타일, 시간은 초 (SPEC 10-3) */
export interface Act {
  windup: number; strike: number;
  /** 몸을 던지는 거리 */
  lunge: number;
  /** 이빨이 닿는 거리. 부채꼴과 원에서는 반지름 */
  reach: number;
  shape: 'lane' | 'fan' | 'ring' | 'shot';
  mult: number;
}
export interface EnemyKind {
  name: string; sheet: string;
  /** 사람 몸을 쓰는 몬스터. LPC 시트에서 그린다 */
  lpc?: boolean;
  level: [number, number]; hp: number; damage: number; exp: number; gold: [number, number];
  loot?: [item: string, chance: number];
  speed: number; walk: number; radius: number; sight: number; leash: number;
  act: Act; rest: [number, number];
  /** 넉백 배수. 소형 1, 중형 0.4, 대형과 보스 0 */
  light: number;
  /** 하나가 덤비면 근처 무리가 다 덤빈다 */
  pack?: boolean;
  /** 숨어 있다가 가까이 오면 튀어나온다 */
  hides?: boolean;
  boss?: boolean;
  /** 이름을 화면 위에 띄우는 우두머리 */
  chief?: boolean;
  /** 몇 번 튕겨내야 무릎을 꿇는지 */
  guard?: number;
  /** 뛰어든 자리에서 다시 뛰어들 확률, 한 박자 늦게 덤빌 확률, 땅속으로 파고들 확률 */
  hops?: number; feint?: number; burrow?: number;
  /** 싸우지 않고 달아난다 */
  runs?: boolean;
  /** 전리품을 정할 때 같은 것으로 치는 종류 */
  kin?: string;
  /** 결투하는 이방인이 든 무기. 있으면 사람처럼 움직인다 */
  weapon?: string;
  /** 세 번에 한 번 쓰는 큰 기술과, 멀리서 파고드는 기술 */
  big?: Act; dash?: Act;
  /** 같은 그림을 키우고 물들여 쓴다 */
  size?: number; tint?: number;
  sound: { attack: string; hurt: string; die: string };
}
const bite = (windup: number, lunge: number, reach: number, strike = 0.2): Act => ({ windup, strike, lunge, reach, shape: 'lane', mult: 1 });

/** SPEC 13장. 골드와 재료는 14장의 하루 수입에 맞춘 가안 */
export const ENEMIES: Record<string, EnemyKind> = {
  sewer_rat: {
    name: '하수도 쥐', sheet: 'sewer_rat', level: [1, 3], hp: 30, damage: 9, exp: 7, gold: [4, 9], loot: ['쥐 꼬리', 0.4],
    speed: 3.3, walk: 1.1, radius: 0.42, sight: 5.5, leash: 11, act: bite(0.45, 1.7, 0.62), rest: [0.7, 1.4], light: 1,
    sound: { attack: 'rat_attack', hurt: 'rat_hurt', die: 'rat_die' },
  },
  horned_rabbit: {
    name: '뿔토끼', sheet: 'horned_rabbit', level: [3, 5], hp: 74, damage: 15, exp: 5, gold: [24, 38], loot: ['토끼 뿔', 0.3],
    speed: 3.6, walk: 1.3, radius: 0.36, sight: 4.6, leash: 12, act: bite(0.5, 3.6, 0.55, 0.36), rest: [1, 1.9], light: 1, hops: 0.4,
    sound: { attack: 'rabbit_hurt', hurt: 'rabbit_hurt', die: 'rabbit_die' },
  },
  gold_rabbit: {
    name: '금뿔토끼', sheet: 'horned_rabbit', level: [5, 9], hp: 330, damage: 0, exp: 30, gold: [550, 750], loot: ['토끼 뿔', 1],
    speed: 5.3, walk: 1.6, radius: 0.36, sight: 7, leash: 99, act: bite(9, 0, 0), rest: [1, 1], light: 0.5, runs: true, tint: 0xffd24a, kin: 'horned_rabbit',
    sound: { attack: 'rabbit_hurt', hurt: 'rabbit_hurt', die: 'rabbit_die' },
  },
  field_rat: {
    name: '밭쥐', sheet: 'field_rat', level: [3, 6], hp: 56, damage: 12, exp: 4, gold: [18, 30], loot: ['밭쥐 꼬리', 0.35],
    speed: 3.7, walk: 1.2, radius: 0.42, sight: 2.6, leash: 9, act: bite(0.45, 1.9, 0.62), rest: [0.6, 1.2], light: 1, hides: true, burrow: 0.4,
    sound: { attack: 'rat_attack', hurt: 'rat_hurt', die: 'rat_die' },
  },
  stray_dog: {
    name: '들개', sheet: 'stray_dog', level: [5, 8], hp: 118, damage: 15, exp: 5, gold: [40, 62], loot: ['들개 가죽', 0.3],
    speed: 4.1, walk: 1.4, radius: 0.46, sight: 6.2, leash: 14, act: bite(0.45, 2.2, 0.66), rest: [0.8, 1.6], light: 0.4, pack: true, feint: 0.3,
    sound: { attack: 'dog_bark', hurt: 'dog_hurt', die: 'dog_hurt' },
  },
  dog_chief: {
    name: '회색 목덜미', sheet: 'stray_dog', level: [6, 6], hp: 620, damage: 17, exp: 14, gold: [900, 900],
    speed: 4.4, walk: 1.5, radius: 0.62, sight: 20, leash: 40, act: bite(0.62, 3.2, 0.85, 0.24), rest: [0.7, 1.3], light: 0.12, pack: true, chief: true, guard: 3, size: 1.5, tint: 0xaeb6c8, kin: 'stray_dog',
    sound: { attack: 'dog_bark', hurt: 'dog_hurt', die: 'dog_hurt' },
  },
  scarecrow: {
    name: '허수아비 도깨비', sheet: 'scarecrow', lpc: true, level: [7, 10], hp: 200, damage: 22, exp: 8, gold: [75, 110], loot: ['타다 만 짚', 0.35],
    speed: 2.6, walk: 1.1, radius: 0.36, sight: 7.5, leash: 12, act: { windup: 0.6, strike: 0.25, lunge: 0, reach: 6.5, shape: 'shot', mult: 1 }, rest: [1.3, 2.2], light: 0.4,
    sound: { attack: 'scarecrow_laugh', hurt: 'hit_dummy', die: 'scarecrow_die' },
  },
  black_boar: {
    name: '검은 갈기 멧돼지', sheet: 'black_boar', level: [10, 10], hp: 4800, damage: 42, exp: 60, gold: [1500, 1500], loot: ['멧돼지 엄니', 1],
    speed: 3, walk: 1.2, radius: 0.95, sight: 7, leash: 15, act: { windup: 0.6, strike: 0.2, lunge: 0.5, reach: 2.5, shape: 'fan', mult: 0.8 }, rest: [0.9, 1.4], light: 0, boss: true, guard: 4,
    sound: { attack: 'boar_grunt', hurt: 'boar_grunt', die: 'boar_die' },
  },
  rat_king: {
    name: '살찐 쥐왕', sheet: 'rat_king', level: [5, 12], hp: 1500, damage: 19, exp: 40, gold: [900, 1200], loot: ['쥐 꼬리', 1],
    speed: 2.5, walk: 1, radius: 0.95, sight: 14, leash: 26, act: { windup: 0.7, strike: 0.24, lunge: 1.8, reach: 1.35, shape: 'lane', mult: 1 }, rest: [0.8, 1.4], light: 0, chief: true, guard: 3, kin: 'sewer_rat',
    sound: { attack: 'rat_king_roar', hurt: 'rat_hurt', die: 'rat_king_roar' },
  },
  // 결투하는 이방인. 한 번 물러나고, HP 가 줄면 한 번 포션을 마신다
  kuro: {
    name: '쿠로', sheet: 'kuro', lpc: true, weapon: 'sword_iron', level: [7, 12], hp: 3400, damage: 27, exp: 30, gold: [0, 0],
    speed: 4.4, walk: 1.7, radius: 0.36, sight: 30, leash: 99, act: bite(0.46, 1.7, 0.95), rest: [0.4, 0.9], light: 0.2, chief: true, guard: 3,
    big: { windup: 0.7, strike: 0.2, lunge: 0, reach: 2, shape: 'ring', mult: 1.15 },
    sound: { attack: 'swing', hurt: 'hurt', die: 'hurt' },
  },
  kaizer: {
    name: '카이제르', sheet: 'kaizer', lpc: true, weapon: 'halberd', level: [10, 16], hp: 7600, damage: 38, exp: 40, gold: [0, 0],
    speed: 4.4, walk: 1.7, radius: 0.36, sight: 30, leash: 99, act: bite(0.5, 1.9, 1.5, 0.18), rest: [0.35, 0.8], light: 0.12, chief: true, guard: 4,
    big: { windup: 0.72, strike: 0.2, lunge: 0.6, reach: 2.5, shape: 'fan', mult: 1.2 }, dash: { windup: 0.7, strike: 0.28, lunge: 4.6, reach: 1.4, shape: 'lane', mult: 1.3 },
    sound: { attack: 'swing', hurt: 'hurt', die: 'hurt' },
  },
};

/** 정예는 같은 몬스터를 키우고 물들인 것이다. 세 번에 한 번은 땅을 구르고, 물 때는 이어서 문다 */
export const ELITE = {
  hp: 8.5, damage: 1.25, exp: 7, gold: 9, size: 1.5, radius: 1.35, guard: 3,
  slam: { windup: 0.85, strike: 0.2, lunge: 0, reach: 2.3, shape: 'ring', mult: 1.25 } as Act,
  /** 이어서 물 때의 예고. 뒤로 갈수록 빠르다 */
  again: [0.4, 0.34],
};
/** 쥐왕이 엉덩방아를 찧는다 */
export const KING_SLAM: Act = { windup: 1, strike: 0.2, lunge: 0, reach: 3.1, shape: 'ring', mult: 1.2 };
/** 땅속에서 발밑으로 솟는다 */
export const BURST: Act = { windup: 0.55, strike: 0.2, lunge: 0, reach: 0.95, shape: 'ring', mult: 1 };

/** 멧돼지의 큰 기술. 돌진은 세 번 이어지고 끝나면 땅에 박힌다 (12장 ②) */
export const BOAR = {
  charge: [0.9, 0.55, 0.55].map((windup): Act => ({ windup, strike: 0.75, lunge: 8.5, reach: 1.15, shape: 'lane', mult: 1.2 })),
  stomp: { windup: 1.1, strike: 0.2, lunge: 0, reach: 3.4, shape: 'ring', mult: 1 } as Act,
  /** 박혀 있는 시간. 만묘농이 간 땅이면 더 깊이 박힌다 */
  stuck: 2, stuckInSoil: 4,
};
