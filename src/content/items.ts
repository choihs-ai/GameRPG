/** 가방에 드는 것. price 는 잡화점이 쳐주는 값(G) */
export interface Item { name: string; price: number; note: string; food?: Buff }
/** 먹으면 걸리는 효과. 값은 배율이나 초당 비율 */
export interface Buff { seconds: number; hp?: number; defense?: number; attack?: number; regen?: number }

const item = (name: string, price: number, note: string, food?: Buff): Item => ({ name, price, note, food });
export const ITEMS: Record<string, Item> = Object.fromEntries([
  item('쥐 꼬리', 3, '하수도 쥐에게서 나왔다.'),
  item('토끼 뿔', 30, '단추를 만든다고 한다.'),
  item('밭쥐 꼬리', 16, '농가에서 세어 보고 값을 쳐준다.'),
  item('들개 가죽', 50, '털이 많이 빠진다.'),
  item('타다 만 짚', 70, '밤에 움직이던 허수아비의 속.'),
  item('멧돼지 엄니', 900, '밭을 망치던 멧돼지의 엄니.'),
  item('볶은 보리', 110, '먹으면 3분 동안 최대 HP가 15% 오른다.', { seconds: 180, hp: 0.15 }),
  item('삶은 콩', 170, '먹으면 3분 동안 방어력이 15 오른다.', { seconds: 180, defense: 15 }),
  item('매운 고추', 190, '먹으면 3분 동안 공격력이 12% 오른다.', { seconds: 180, attack: 0.12 }),
  item('찐 호박', 320, '먹으면 3분 동안 HP가 초마다 1% 찬다.', { seconds: 180, regen: 0.01 }),
].map((i) => [i.name, i]));

/** 만묘농이 제 밭에 심는 것 (8-4). days 는 자라는 데 걸리는 현실 날 */
export interface Crop { name: string; seed: number; days: number; gives: string; art: [name: string, frame: number][] }
export const CROPS: Record<string, Crop> = {
  보리: { name: '보리', seed: 15, days: 1, gives: '볶은 보리', art: [['sprout_1', 0], ['wheat', 0]] },
  콩: { name: '콩', seed: 25, days: 2, gives: '삶은 콩', art: [['crop_eggplant', 0], ['crop_eggplant', 1], ['crop_eggplant', 4]] },
  고추: { name: '고추', seed: 30, days: 2, gives: '매운 고추', art: [['crop_pepper', 0], ['crop_pepper', 1], ['crop_pepper', 3]] },
  호박: { name: '호박', seed: 45, days: 3, gives: '찐 호박', art: [['crop_pumpkin', 0], ['crop_pumpkin', 1], ['crop_pumpkin', 2], ['crop_pumpkin', 4]] },
};
/** 한 이랑에서 거두는 양과 농가가 하루에 내주는 씨앗 */
export const YIELD = 3, SEEDS_A_DAY = 10;

/** 무기. market 은 거래소 시세(G). 있으면 접속을 마친 뒤 현금으로 팔 수 있다 */
export interface Weapon { name: string; sheet: string; power: number; price: number; grade: '일반' | '희귀'; note: string; perk?: string; /** 튕겨낼 때 차는 HP */ mend?: number; market?: number }
export const WEAPONS: Record<string, Weapon> = {
  목검: { name: '목검', sheet: 'sword_wood', power: 8, price: 0, grade: '일반', note: '이방인이 눈을 뜰 때 손에 쥐여 있는 것.' },
  철검: { name: '철검', sheet: 'sword_iron', power: 13, price: 4000, grade: '일반', note: '잡화점에서 판다. 물이 닿으면 닦아 줘야 한다.' },
  '이 빠진 장검': { name: '이 빠진 장검', sheet: 'sword_iron', power: 12, price: 0, grade: '일반', note: '브람이 쓰던 칼. 날이 스무 군데 넘게 나갔다. 전부 막다가 그렇게 됐다.' },
  '이빨 자국 난 장검': { name: '이빨 자국 난 장검', sheet: 'sword_steel', power: 17, price: 0, grade: '희귀', note: '들개 우두머리가 물고 다니던 칼. 자루에 이름이 있었는데 이빨 자국에 지워졌다.', perk: '튕겨낼 때마다 HP가 5% 찬다', mend: 0.05, market: 45_000 },
};
