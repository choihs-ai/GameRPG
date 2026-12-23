/** 장비 (14장). 무작위 옵션은 없다. 이름이 같으면 효과도 같다 */
export const SLOTS = ['무기', '옷', '장신구'] as const;
export type Slot = (typeof SLOTS)[number];
export const GRADES = ['일반', '고급', '희귀', '영웅', '전설'] as const;
export type Grade = (typeof GRADES)[number];
/** 등급의 색. 이름, 테두리, 바닥에서 솟는 빛기둥이 다 이 색이다 */
export const TINT: Record<Grade, string> = { 일반: '#e9e1d3', 고급: '#93e27a', 희귀: '#6fbcff', 영웅: '#cf93ff', 전설: '#ffb63d' };
export const gradeOf = (id: string) => GRADES.indexOf(GEAR[id].grade);

/** 장비가 거는 효과. 여러 개를 끼면 더한다. 비율은 0.1 이 10% */
export interface Perks {
  /** 튕겨낼 때, 쓰러뜨릴 때, 싸우는 동안 1초마다 차는 HP */
  mend?: number; drain?: number; regen?: number;
  haste?: number; crit?: number; reach?: number; speed?: number; gold?: number; luck?: number; night?: number;
  /** 튕겨내기 판정 시간, 반격 피해, 기세가 차는 빠르기 */
  parry?: number; counter?: number; fury?: number;
  /** 번개가 옮겨붙는 수, 3초 동안 타는 피해, 느려지는 시간(초) */
  chain?: number; burn?: number; chill?: number;
  /** 한 번 더 벨 확률 */
  twice?: number;
  /** 한 번도 안 맞은 적, 거의 다 죽은 적에게 더 주는 피해 */
  first?: number; finish?: number;
  /** 연속 베기의 마지막 칼에서 검기가 나가는지, 땅이 울리는지 */
  wave?: number; quake?: number;
  /** 한칼의 피해와 쓰고 나서 남는 기세 */
  cut?: number; keep?: number;
  /** 맞으면 되갚는 피해, 구르며 지나간 적을 베는 피해 (공격력의 몇 배) */
  thorn?: number; roll?: number;
  /** 쓰러질 것을 한 번 버티고 나서 다시 버틸 수 있을 때까지(초) */
  hold?: number;
  /** HP 가 30% 아래일 때 줄어드는 피해 */
  grit?: number;
  /** 재료를 하나 더 얻을 확률 */
  haul?: number;
}

/** 칼 그림의 쇠 색 여섯. 어두운 것부터. 뒤의 둘이 휘두른 자리에 남는 색이다 */
export type Ramp = [string, string, string, string, string, string];
export interface Gear {
  name: string; slot: Slot; grade: Grade;
  /** 무기면 공격력, 옷이면 방어력 */
  power: number;
  hp?: number;
  perks?: Perks; perk?: string;
  note: string;
  /** 떨어뜨리는 것. 'elite' 는 정예면 누구나 */
  from?: string[];
  /** 가게에서 사는 값과 거래소 시세 (G) */
  price?: number; market?: number;
  /** 칼 그림과 그 색 */
  sheet?: string; ramp?: Ramp;
}

const RAMP: Record<string, Ramp> = {
  grass: ['#1c2a1c', '#3f6a3c', '#6d9a56', '#97b86e', '#bfe07f', '#f1ffd0'],
  copper: ['#2c1a1a', '#6e4030', '#a3683f', '#c48a58', '#f0c08a', '#fff0d2'],
  teal: ['#12262a', '#2c5a5c', '#4a8482', '#74a89c', '#98e0cc', '#effff6'],
  brass: ['#2e1f10', '#7a5418', '#ad7f26', '#cfa446', '#ffd873', '#fffbe0'],
  storm: ['#241e34', '#565074', '#8a8098', '#b4a878', '#ffe35a', '#fffff0'],
  ember: ['#24100f', '#6e2418', '#b04420', '#dc6a24', '#ff9c3a', '#fff0a8'],
  twin: ['#14203c', '#345a94', '#5a88bc', '#8ab4d4', '#8fe8ff', '#f4ffff'],
  blood: ['#1e0e14', '#541e2c', '#84303e', '#a8565a', '#ff7a6e', '#ffe6dc'],
  frost: ['#142236', '#3e6a90', '#6c9cbc', '#9cc6dc', '#c4eeff', '#ffffff'],
  moon: ['#181c36', '#465088', '#7480b8', '#a2b0dc', '#cfd8ff', '#ffffff'],
  mane: ['#080609', '#241c26', '#3c3038', '#5c484e', '#e0424a', '#ffd0b8'],
  tail: ['#241216', '#6a3a3e', '#9a5c58', '#bc8274', '#ecae9c', '#fff0e6'],
  bone: ['#2a2420', '#766c60', '#a89c8a', '#cfc4ae', '#ffd97a', '#fffff4'],
};

const gear = (name: string, slot: Slot, grade: Grade, power: number, more: Omit<Gear, 'name' | 'slot' | 'grade' | 'power'>): [string, Gear] => [name, { name, slot, grade, power, ...more }];
const sword = (name: string, grade: Grade, power: number, ramp: keyof typeof RAMP | '', more: Omit<Gear, 'name' | 'slot' | 'grade' | 'power' | 'sheet' | 'ramp'>) => gear(name, '무기', grade, power, { sheet: 'sword_steel', ramp: ramp ? RAMP[ramp] : undefined, ...more });

export const GEAR: Record<string, Gear> = Object.fromEntries([
  // ---- 무기 ----
  gear('목검', '무기', '일반', 8, { sheet: 'sword_wood', note: '처음 접속하면 들고 있는 나무 검.' }),
  gear('철검', '무기', '일반', 13, { sheet: 'sword_iron', price: 4000, note: '잡화점에서 파는 평범한 철검.' }),
  gear('이 빠진 장검', '무기', '일반', 12, { sheet: 'sword_iron', note: '브람이 젊을 때 쓰던 장검. 날이 많이 상했다.' }),
  sword('이빨 자국 난 장검', '희귀', 17, '', { market: 30_000, perks: { mend: 0.05 }, perk: '튕겨내면 HP 5% 회복', note: '들개 우두머리가 물고 있던 장검. 하나뿐이라 찾는 사람이 많다.' }),

  sword('하수도지기의 검', '고급', 16, 'teal', { from: ['sewer_rat', 'rat_king'], market: 380, perks: { parry: 0.35 }, perk: '튕겨내기 판정 시간 +35%', note: '린데 하수도를 관리하던 사람들이 쓰던 검.' }),
  sword('사냥꾼의 검', '고급', 16, 'copper', { from: ['horned_rabbit'], market: 420, perks: { haste: 0.16 }, perk: '공격 속도 +16%', note: '짐승을 쫓느라 가볍게 만든 검.' }),
  sword('민병대 장검', '고급', 17, 'grass', { from: ['field_rat'], market: 400, perks: { drain: 0.035 }, perk: '적 처치 시 HP 3.5% 회복', note: '보리목 민병대에 지급되던 검.' }),
  sword('용병의 검', '고급', 18, 'brass', { from: ['stray_dog'], market: 480, perks: { gold: 0.3 }, perk: '골드 획득량 +30%', note: '떠돌이 용병들이 즐겨 쓰는 검.' }),

  sword('쌍날검', '희귀', 20, 'twin', { from: ['field_rat', 'elite'], market: 1800, perks: { twice: 0.25 }, perk: '25% 확률로 한 번 더 벤다', note: '날이 두 겹으로 되어 있다.' }),
  sword('처형자의 검', '희귀', 21, 'blood', { from: ['horned_rabbit', 'elite'], market: 1600, perks: { finish: 1 }, perk: 'HP 35% 이하인 적에게 피해 2배', note: '끝이 뭉툭하고 무거운 검.' }),
  sword('번개검', '희귀', 20, 'storm', { from: ['stray_dog', 'elite'], market: 2300, perks: { chain: 3 }, perk: '공격하면 번개가 주변 적 3마리에게 튄다', note: '손잡이를 잡으면 손끝이 찌릿하다.' }),
  sword('화염검', '희귀', 22, 'ember', { from: ['scarecrow', 'elite'], market: 2200, perks: { burn: 1.1 }, perk: '공격한 적이 3초 동안 불탄다', note: '칼집에 넣어 둬도 식지 않는다.' }),
  sword('서리검', '희귀', 21, 'frost', { from: ['sewer_rat', 'scarecrow', 'elite'], market: 2000, perks: { chill: 2.5 }, perk: '공격한 적이 2.5초 동안 느려진다', note: '날에 늘 서리가 앉아 있다.' }),

  sword('월광검', '영웅', 28, 'moon', { from: ['elite'], market: 9800, perks: { wave: 1, night: 0.25 }, perk: '연속 공격의 마지막 타격에 검기가 나간다. 밤에는 피해 +25%', note: '밤이 되면 날이 희게 빛난다.' }),
  sword('쥐왕의 채찍검', '영웅', 27, 'tail', { from: ['rat_king'], market: 8600, perks: { reach: 0.35, drain: 0.02 }, perk: '공격 사거리 +35%. 적 처치 시 HP 2% 회복', note: '쥐왕의 꼬리로 만든 검. 휘두르면 휜다.' }),
  sword('흑갈기 대검', '영웅', 30, 'mane', { from: ['black_boar'], market: 12_000, perks: { quake: 1.2 }, perk: '연속 공격의 마지막 타격이 주변 적을 모두 때린다', note: '자루에 검은 멧돼지 갈기가 감겨 있다.' }),
  sword('무명검', '전설', 40, 'bone', { from: ['elite', 'black_boar', 'rat_king'], market: 90_000, perks: { cut: 0.6, fury: 0.4, crit: 0.08 }, perk: '한칼 피해 +60%. 기세 획득량 +40%. 치명타 확률 +8%', note: '자루에 새긴 이름을 누가 깎아 냈다.' }),

  // ---- 옷 ----
  gear('초보자의 옷', '옷', '일반', 0, { note: '처음 접속하면 입고 있는 옷.' }),
  gear('누비 갑옷', '옷', '고급', 7, { hp: 40, from: ['sewer_rat', 'field_rat'], market: 320, perks: { regen: 0.008 }, perk: '전투 중에도 HP가 초당 0.8% 회복', note: '솜을 넣고 누빈 갑옷.' }),
  gear('토끼털 외투', '옷', '고급', 6, { hp: 30, from: ['horned_rabbit'], market: 400, perks: { speed: 0.1 }, perk: '이동 속도 +10%', note: '가볍고 따뜻하다.' }),
  gear('농부의 작업복', '옷', '고급', 8, { hp: 30, from: ['field_rat', 'scarecrow'], market: 340, perks: { haul: 0.5 }, perk: '재료를 하나 더 얻을 확률 +50%', note: '주머니가 많이 달려 있다.' }),
  gear('가시 갑옷', '옷', '희귀', 14, { hp: 70, from: ['stray_dog', 'elite'], market: 1800, perks: { thorn: 1.6 }, perk: '맞으면 주변 적을 밀쳐 내고 공격력의 160% 피해', note: '겉에 쇠가시를 박은 갑옷.' }),
  gear('허수아비 외투', '옷', '희귀', 12, { hp: 60, from: ['scarecrow', 'elite'], market: 2400, perks: { hold: 90 }, perk: '죽을 피해를 한 번 버틴다 (재사용 대기시간 90초)', note: '허수아비가 걸치고 있던 외투.' }),
  gear('쥐왕의 모피', '옷', '영웅', 20, { hp: 110, from: ['rat_king'], market: 8000, perks: { roll: 1.8 }, perk: '구르면서 지나간 적에게 공격력의 180% 피해', note: '쥐왕의 가죽으로 만든 외투.' }),
  gear('멧돼지 가죽 갑옷', '옷', '영웅', 23, { hp: 150, from: ['black_boar'], market: 9600, perks: { grit: 0.5 }, perk: 'HP 30% 이하일 때 받는 피해 -50%', note: '검은 갈기 멧돼지의 가죽으로 지은 갑옷.' }),

  // ---- 장신구 ----
  gear('행운의 토끼 발', '장신구', '고급', 0, { from: ['horned_rabbit'], market: 420, perks: { luck: 0.4 }, perk: '장비 획득 확률 +40%', note: '지니고 있으면 운이 좋아진다고 한다.' }),
  gear('녹슨 열쇠', '장신구', '고급', 0, { from: ['sewer_rat', 'field_rat'], market: 320, perks: { gold: 0.2 }, perk: '골드 획득량 +20%', note: '어디에 쓰는 열쇠인지 알 수 없다.' }),
  gear('들개 뼈 부적', '장신구', '고급', 0, { from: ['stray_dog'], market: 400, perks: { fury: 0.3 }, perk: '기세 획득량 +30%', note: '들개의 뼈를 깎아 만든 부적.' }),
  gear('쥐꼬리 반지', '장신구', '희귀', 0, { from: ['field_rat', 'elite'], market: 1500, perks: { counter: 0.5 }, perk: '반격 피해 +50%', note: '쥐 꼬리를 땋아 만든 반지.' }),
  gear('이빨 목걸이', '장신구', '희귀', 0, { from: ['stray_dog', 'elite'], market: 1900, perks: { crit: 0.14 }, perk: '치명타 확률 +14%', note: '들개 이빨을 꿰어 만든 목걸이.' }),
  gear('까마귀 깃털', '장신구', '희귀', 0, { from: ['scarecrow', 'elite'], market: 1700, perks: { first: 1.5 }, perk: 'HP가 가득 찬 적에게 피해 +150%', note: '검고 윤기가 도는 깃털.' }),
  gear('황금 뿔', '장신구', '영웅', 0, { from: ['gold_rabbit'], market: 7600, perks: { gold: 0.6, luck: 0.3 }, perk: '골드 획득량 +60%. 장비 획득 확률 +30%', note: '금뿔토끼의 뿔.' }),
  gear('쥐왕의 앞니', '장신구', '영웅', 0, { from: ['rat_king'], market: 8200, perks: { keep: 40, crit: 0.08 }, perk: '한칼을 쓴 뒤에도 기세가 40 남는다. 치명타 확률 +8%', note: '어른 손바닥만 한 앞니.' }),
  gear('검은 엄니', '장신구', '영웅', 0, { from: ['black_boar'], market: 9000, perks: { cut: 0.5 }, perk: '한칼 피해 +50%', note: '검은 갈기 멧돼지의 엄니.' }),
]);

/** 줍거나 빼앗아야만 얻는 것. 상태창의 도감이 이만큼을 센다 */
export const FOUND = Object.values(GEAR).filter((g) => g.from).map((g) => g.name);

// ---- 강화 ----

export const MAX_PLUS = 10;
/** 한 번 두드릴 때마다 붙는 공격력이나 방어력 */
export const PER_PLUS = 0.07;
/** +1 부터 +10 까지 붙을 확률, 드는 골드와 쇳조각. 떨어지거나 부서지지는 않는다 (14장) */
export const FORGE: { chance: number; gold: number; scrap: number }[] = [
  [1, 200, 1], [1, 300, 1], [1, 500, 2], [0.8, 900, 3], [0.7, 1400, 4], [0.55, 2200, 5], [0.45, 3400, 7], [0.35, 5200, 9], [0.25, 8000, 12], [0.15, 12_000, 16],
].map(([chance, gold, scrap]) => ({ chance, gold, scrap }));
/** 실패할 때마다 다음 확률이 이만큼 오른다 */
export const FORGE_HEAT = 0.08;
/** 녹이면 나오는 쇳조각 */
export const MELT: Record<Grade, number> = { 일반: 1, 고급: 3, 희귀: 9, 영웅: 30, 전설: 120 };
export const forged = (id: string, plus: number) => GEAR[id].power * (1 + PER_PLUS * plus);
