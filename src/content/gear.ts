/** 장비 (14장). 무작위 옵션은 없다. 하나하나 이름과 사연이 있고, 끼면 싸움의 모양이 달라진다 */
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
  /** 튕겨낼 수 있는 틈, 되받아치는 칼, 기세가 차는 빠르기 */
  parry?: number; counter?: number; fury?: number;
  /** 번개가 옮겨붙는 수, 3초 동안 타는 피해, 느려지는 시간(초) */
  chain?: number; burn?: number; chill?: number;
  /** 한 번 더 벨 확률 */
  twice?: number;
  /** 한 번도 안 맞은 적, 거의 다 죽은 적에게 더 주는 피해 */
  first?: number; finish?: number;
  /** 연속 베기의 마지막 칼에서 검기가 나가는지, 땅이 울리는지 */
  wave?: number; quake?: number;
  /** 한 칼의 피해와 쓰고 나서 남는 기세 */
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
  /** 떨어뜨리는 것. 'elite' 는 이름난 놈이면 누구나 */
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
  gear('목검', '무기', '일반', 8, { sheet: 'sword_wood', note: '이방인이 눈을 뜰 때 손에 쥐여 있는 것.' }),
  gear('철검', '무기', '일반', 13, { sheet: 'sword_iron', price: 4000, note: '잡화점에서 판다. 물이 닿으면 닦아 줘야 한다.' }),
  gear('이 빠진 장검', '무기', '일반', 12, { sheet: 'sword_iron', note: '브람이 쓰던 칼. 날이 스무 군데 넘게 나갔다. 전부 막다가 그렇게 됐다.' }),
  sword('이빨 자국 난 장검', '희귀', 17, '', { market: 45_000, perks: { mend: 0.05 }, perk: '튕겨낼 때마다 HP가 5% 찬다', note: '들개 우두머리가 물고 다니던 칼. 자루에 이름이 있었는데 이빨 자국에 지워졌다. 찾는 수집가가 있다.' }),

  sword('건져 올린 검', '고급', 16, 'teal', { from: ['sewer_rat', 'rat_king'], market: 1100, perks: { parry: 0.35 }, perk: '튕겨낼 수 있는 틈이 35% 길어진다', note: '하수도 창살에 걸려 있었다. 냄새는 세 번 씻으면 빠진다. 두 번 씻어 본 사람이 하는 말이다.' }),
  sword('토끼 쫓던 검', '고급', 16, 'copper', { from: ['horned_rabbit'], market: 1300, perks: { haste: 0.16 }, perk: '칼이 16% 빨라진다', note: '토끼를 따라잡으려고 깎고 또 깎았다. 토끼는 못 잡고 검만 가벼워졌다.' }),
  sword('풀 베던 검', '고급', 17, 'grass', { from: ['field_rat'], market: 1200, perks: { drain: 0.035 }, perk: '적을 쓰러뜨릴 때마다 HP가 3.5% 찬다', note: '낫이 부러진 해에 급한 대로 이걸로 풀을 벴다. 그 뒤로 뭐든 잘 베인다.' }),
  sword('외상값', '고급', 18, 'brass', { from: ['stray_dog'], market: 1500, perks: { gold: 0.3 }, perk: '골드를 30% 더 번다', note: '술값 대신 맡긴 검. 찾으러 온 사람은 아직 없다.' }),

  sword('두 번 베는 검', '희귀', 20, 'twin', { from: ['field_rat', 'elite'], market: 5800, perks: { twice: 0.25 }, perk: '넷에 한 번은 칼이 한 번 더 지나간다', note: '한 번 휘둘렀는데 두 번 베여 있다. 대장장이도 까닭을 모른다고 한다.' }),
  sword('마무리', '희귀', 21, 'blood', { from: ['horned_rabbit', 'elite'], market: 5200, perks: { finish: 1 }, perk: 'HP가 35% 아래인 적에게는 두 배로 아프다', note: '시작은 남이 하고 끝은 이 검이 한다. 파티에서 미움받기 좋다.' }),
  sword('벼락 맞은 검', '희귀', 20, 'storm', { from: ['stray_dog', 'elite'], market: 7200, perks: { chain: 3 }, perk: '벤 자리에서 번개가 튀어 셋까지 옮겨붙는다', note: '들판에서 검을 높이 들면 안 되는 까닭. 들고 있던 사람은 멀쩡했다고 한다. 본인 말로는.' }),
  sword('덜 꺼진 검', '희귀', 22, 'ember', { from: ['scarecrow', 'elite'], market: 6900, perks: { burn: 1.1 }, perk: '벤 것에 불이 붙어 3초 동안 탄다', note: '짚불 속에서 나왔다. 물에 담가 두어도 아침이면 도로 뜨겁다.' }),
  sword('서리 앉은 검', '희귀', 21, 'frost', { from: ['sewer_rat', 'scarecrow', 'elite'], market: 6300, perks: { chill: 2.5 }, perk: '벤 것이 얼어 2.5초 동안 굼떠진다', note: '얼음 창고에서 고기를 썰던 칼. 칼집에 넣으면 칼집이 언다.' }),

  sword('달 벤 검', '영웅', 28, 'moon', { from: ['elite'], market: 31_000, perks: { wave: 1, night: 0.25 }, perk: '마지막 칼에서 검기가 나간다. 밤에는 피해가 25% 늘어난다', note: '연못에 비친 달을 벴다고 한다. 벤 것은 물이다. 그런데 날이 한 번도 안 나갔다.' }),
  sword('왕의 꼬리', '영웅', 27, 'tail', { from: ['rat_king'], market: 27_000, perks: { reach: 0.35, drain: 0.02 }, perk: '칼이 35% 더 멀리 닿고 적을 쓰러뜨릴 때마다 HP가 2% 찬다', note: '쥐왕의 꼬리에 심을 박았다. 휘두르면 제 마음대로 조금 더 나간다.' }),
  sword('검은 갈기', '영웅', 30, 'mane', { from: ['black_boar'], market: 36_000, perks: { quake: 1.2 }, perk: '마지막 칼이 땅을 울려 둘레를 다 때린다', note: '자루에 멧돼지 갈기를 감았다. 손에서 안 빠진다. 빼고 싶을 때도 안 빠진다.' }),
  sword('이름 지운 검', '전설', 40, 'bone', { from: ['elite', 'black_boar', 'rat_king'], market: 190_000, perks: { cut: 0.6, fury: 0.4, crit: 0.08 }, perk: '한 칼의 피해가 60% 늘고 기세가 40% 빨리 찬다. 치명타 확률 8% 증가', note: '이름이 있던 자리를 누가 정으로 쪼아 냈다. 이름 없는 석상의 오른손과 자루 굵기가 같다.' }),

  // ---- 옷 ----
  gear('처음 입은 옷', '옷', '일반', 0, { note: '이방인이 눈을 뜰 때 입고 있던 옷. 갈아입은 사람을 아직 못 봤다.' }),
  gear('누빈 조끼', '옷', '고급', 7, { hp: 40, from: ['sewer_rat', 'field_rat'], market: 900, perks: { regen: 0.008 }, perk: '싸우는 동안에도 HP가 조금씩 찬다', note: '솜을 넣고 누볐다. 쥐가 솜을 빼 갈 때까지는 따뜻하다.' }),
  gear('토끼털 외투', '옷', '고급', 6, { hp: 30, from: ['horned_rabbit'], market: 1200, perks: { speed: 0.1 }, perk: '걸음이 10% 빨라진다', note: '토끼 열한 마리가 들어갔다. 입으면 뛰고 싶어진다.' }),
  gear('밀가루 자루', '옷', '고급', 8, { hp: 30, from: ['field_rat', 'scarecrow'], market: 1000, perks: { haul: 0.5 }, perk: '재료를 하나 더 얻을 때가 많아진다', note: '구멍을 세 개 뚫으면 옷이 된다. 앞에 40근이라고 적혀 있다.' }),
  gear('개 물린 갑옷', '옷', '희귀', 14, { hp: 70, from: ['stray_dog', 'elite'], market: 5600, perks: { thorn: 1.6 }, perk: '맞으면 둘레를 밀쳐 내고 공격력의 1.6배로 되갚는다', note: '이빨 자국이 가슴에만 있다. 등에는 하나도 없다. 앞만 보고 싸운 사람 것이다.' }),
  gear('허수아비 저고리', '옷', '희귀', 12, { hp: 60, from: ['scarecrow', 'elite'], market: 7500, perks: { hold: 90 }, perk: '쓰러질 것을 한 번 버틴다. 90초가 지나면 다시 버틸 수 있다', note: '입고 있으면 까마귀가 안 온다. 사람도 안 온다.' }),
  gear('왕의 모피', '옷', '영웅', 20, { hp: 110, from: ['rat_king'], market: 25_000, perks: { roll: 1.8 }, perk: '구르며 지나간 적을 공격력의 1.8배로 벤다', note: '왕이 입던 것이 아니다. 왕이었던 것이다.' }),
  gear('멧돼지 가죽 갑옷', '옷', '영웅', 23, { hp: 150, from: ['black_boar'], market: 29_000, perks: { grit: 0.5 }, perk: 'HP가 30% 아래면 받는 피해가 반으로 준다', note: '짓던 사람이 바늘을 여섯 개 부러뜨렸다. 값에 바늘값이 들어 있다.' }),

  // ---- 장신구 ----
  gear('토끼 발', '장신구', '고급', 0, { from: ['horned_rabbit'], market: 1300, perks: { luck: 0.4 }, perk: '장비가 40% 더 자주 나온다', note: '행운을 준다고 한다. 토끼에게는 안 줬다.' }),
  gear('녹슨 열쇠', '장신구', '고급', 0, { from: ['sewer_rat', 'field_rat'], market: 1000, perks: { gold: 0.2 }, perk: '골드를 20% 더 번다', note: '어디 것인지 모른다. 린데에 있는 문에는 다 꽂아 봤다.' }),
  gear('씹던 뼈다귀', '장신구', '고급', 0, { from: ['stray_dog'], market: 1200, perks: { fury: 0.3 }, perk: '기세가 30% 빨리 찬다', note: '개가 사흘을 씹었다. 쥐고 있으면 왠지 오기가 난다.' }),
  gear('쥐꼬리 반지', '장신구', '희귀', 0, { from: ['field_rat', 'elite'], market: 4700, perks: { counter: 0.5 }, perk: '되받아치는 칼이 50% 세진다', note: '쥐꼬리를 땋아 만들었다. 끼고 있으면 손이 먼저 나간다.' }),
  gear('이빨 목걸이', '장신구', '희귀', 0, { from: ['stray_dog', 'elite'], market: 5900, perks: { crit: 0.14 }, perk: '치명타 확률이 14% 늘어난다', note: '스물일곱 개를 꿰었다. 그중 하나는 사람 것이라고 한다.' }),
  gear('까마귀 깃', '장신구', '희귀', 0, { from: ['scarecrow', 'elite'], market: 5400, perks: { first: 1.5 }, perk: '한 번도 안 맞은 적에게는 첫 칼이 2.5배로 들어간다', note: '허수아비를 조금도 안 무서워하던 까마귀의 것.' }),
  gear('금뿔', '장신구', '영웅', 0, { from: ['gold_rabbit'], market: 24_000, perks: { gold: 0.6, luck: 0.3 }, perk: '골드를 60% 더 벌고 장비가 30% 더 자주 나온다', note: '토끼 뿔인데 금이다. 깨물어 봤다는 사람이 벌써 여섯이다.' }),
  gear('왕의 앞니', '장신구', '영웅', 0, { from: ['rat_king'], market: 26_000, perks: { keep: 40, crit: 0.08 }, perk: '한 칼을 쓰고 나도 기세가 40 남는다. 치명타 확률 8% 증가', note: '갈아 주지 않으면 계속 자란다고 해서 매일 갈아 주고 있다.' }),
  gear('검은 엄니', '장신구', '영웅', 0, { from: ['black_boar'], market: 28_000, perks: { cut: 0.5 }, perk: '한 칼의 피해가 50% 늘어난다', note: '목에 걸면 고개가 숙여진다. 그놈이 왜 앞만 보고 달렸는지 알 것 같다.' }),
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
