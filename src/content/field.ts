import type { World } from '../sim/world';

/** 정예 몬스터. 같은 종류보다 크고 튼튼하고 색이 다르다. tint 로 물들여 멀리서도 알아본다 */
export interface Named { type: string; name: string; tint: number; note: string; chat: [string, string][]; when?: (w: World) => boolean }
export const NAMED: Named[] = [
  { type: 'horned_rabbit', name: '성난 뿔토끼', tint: 0xff9c8a, note: '세 번 연속으로 뛰어든다', chat: [['주말만접속', '성난 뿔토끼 나왔어요'], ['길치', '어디요?'], ['주말만접속', '밭 옆이요']] },
  { type: 'horned_rabbit', name: '늙은 뿔토끼', tint: 0xb8a0ff, note: '세 번 연속으로 뛰어든다', chat: [['곰탱이', '보라색 토끼 이거 뭐예요?'], ['블랙윈드', '정예요. 장비 잘 줘요']] },
  { type: 'horned_rabbit', name: '이끼 뿔토끼', tint: 0x9fd07a, note: '세 번 연속으로 뛰어든다', chat: [['도토리묵', '초록 토끼한테 죽음 ㅋㅋ']] },
  { type: 'field_rat', name: '왕밭쥐', tint: 0xffcf70, note: '땅속으로 파고들었다가 튀어나온다', chat: [['새벽반장', '왕밭쥐 나왔어요. 밀밭 쪽'], ['무과금전사', '갑니다']] },
  { type: 'field_rat', name: '은털 밭쥐', tint: 0xc9d4e8, note: '땅속으로 파고들었다가 튀어나온다', chat: [['칼만판다', '은털 밭쥐 같이 잡으실 분'], ['하늘이88', '저요']] },
  { type: 'stray_dog', name: '외귀', tint: 0xd8705c, note: '한 박자 늦게 덤빌 때가 있다', chat: [['블랙윈드', '외귀 떴어요. 파티 구해요'], ['곰탱이', '저요 지금 가요']] },
  { type: 'stray_dog', name: '검둥개', tint: 0x7d8fe0, note: '한 박자 늦게 덤빌 때가 있다', when: (w) => w.night, chat: [['감자수프', '밤에 짖는 거 뭐예요 무서운데'], ['새벽반장', '검둥개요. 정예예요']] },
  { type: 'stray_dog', name: '누렁이', tint: 0xe0b060, note: '한 박자 늦게 덤빌 때가 있다', chat: [['주말만접속', '누렁이한테 또 죽었네'], ['블랙윈드', '이름만 귀여워요 걔']] },
  { type: 'scarecrow', name: '웃는 허수아비', tint: 0xff8fb0, note: '도깨비불을 연달아 던진다', when: (w) => w.night, chat: [['무과금전사', '밀밭에서 웃음소리 나는데요'], ['길치', '저 그거 듣고 로그아웃할 뻔']] },
  { type: 'scarecrow', name: '까마귀 허수아비', tint: 0x8fa0b8, note: '도깨비불을 연달아 던진다', when: (w) => w.night, chat: [['유럽가고싶다', '까마귀 앉은 허수아비 있어요'], ['공략왕', '정예입니다. 혼자 가지 마세요']] },
];
/** 하수도의 보스. 저녁부터 린데 북쪽에 올라온다 */
export const KING: Omit<Named, 'type'> = {
  name: '살찐 쥐왕', tint: 0xffffff, note: '하수도에서 올라온 보스',
  chat: [['무과금전사', '쥐왕 올라왔어요. 린데 북쪽'], ['길치', '크기 실화냐'], ['블랙윈드', '저 지금 가요']],
};

/** 떼로 몰려다니는 것 */
export const HORDES: { type: string; n: [number, number]; name: string; note: string; level: number; chat: [string, string][] }[] = [
  { type: 'field_rat', n: [14, 18], name: '밭쥐 떼', note: '한꺼번에 모아서 잡는 게 빠르다', level: 3, chat: [['도토리묵', '밭쥐가 왜 이렇게 많아요?'], ['새벽반장', '가끔 떼로 나와요. 골드 많이 줘요']] },
  { type: 'horned_rabbit', n: [11, 14], name: '뿔토끼 떼', note: '여러 방향에서 뛰어든다', level: 3, chat: [['유럽가고싶다', '토끼 엄청 많이 지나가요 귀엽다'], ['유럽가고싶다', '이쪽으로 오는데요?']] },
  { type: 'stray_dog', n: [8, 10], name: '들개 떼', note: '둘러싸이지 않게 움직인다', level: 7, chat: [['블랙윈드', '들개 떼 나왔어요 여덟 마리 넘음'], ['곰탱이', '우리 둘로는 안 되겠는데']] },
];

export const GOLD: { name: string; note: string; chat: [string, string][] } = {
  name: '금뿔토끼', note: '굴로 들어가기 전에 잡아야 한다',
  chat: [['칼퇴기원', '금토끼 지나감'], ['골드장수', '어디요'], ['칼퇴기원', '놓쳤어요 엄청 빨라요']],
};

/** 쫓기는 유저. 앞의 것은 달려오면서, 뒤의 것은 살고 나서 하는 말 */
export const CHASED: { type: string; n: number; level: number; cries: string[]; thanks: string[] }[] = [
  { type: 'field_rat', n: 8, level: 3, cries: ['살려 주세요!!', '쥐가 너무 많아요!'], thanks: ['감사합니다 진짜 죽는 줄 알았어요', '이거 아까 주운 건데 가지세요'] },
  { type: 'horned_rabbit', n: 7, level: 3, cries: ['으악 도와주세요!', '한 마리만 쳤는데 다 와요!'], thanks: ['와 감사합니다', '전 못 쓰는 거라 드릴게요'] },
  { type: 'stray_dog', n: 5, level: 6, cries: ['들개요 들개!!', '저 피 없어요!!'], thanks: ['살았다… 감사합니다', '이거라도 받아 주세요'] },
];

/** 남이 귀한 것을 주웠을 때 채팅이 떠드는 말. {n} 은 물건 이름 */
/** 강화 +7 부터 나오는 채팅. {n} 은 이름과 수치 */
export const PROUD: [string, string][][] = [
  [['무과금전사', '{n} 축하드려요'], ['주말만접속', '쇳조각 몇 개 들어갔어요?']],
  [['국밥에소주', '와 {n}'], ['골드장수', '파실 거면 귓 주세요']],
  [['길치', '난 +6에서 네 번 실패했는데'], ['공략왕', '실패하면 확률 올라요. 계속 하세요'], ['길치', '쇳조각이 없어요 ㅠ']],
];
export const ENVY: Record<'영웅' | '전설', [string, string][][]> = {
  영웅: [
    [['무과금전사', '방금 누가 「{n}」 먹었는데'], ['골드장수', '파실 거면 귓 주세요']],
    [['칼퇴기원', '「{n}」 실제로 나오네'], ['길치', '부럽다 진짜']],
    [['도토리묵', '「{n}」 시세 아시는 분?'], ['골드장수', '아직 매물이 없어요']],
  ],
  전설: [
    [['무과금전사', '「{n}」??????'], ['칼퇴기원', '전설 나오는 거였어요?'], ['골드장수', '저 살게요 진짜로'], ['쿠로', '길드장님이 가격 물어보시네요. 귓 주세요']],
  ],
};
