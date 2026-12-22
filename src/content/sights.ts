import type { World } from '../sim/world';

/** 다가가면 들여다볼 수 있는 것. 다 보고 나면 기록에 남는다 */
export interface Sight { id: string; x: number; y: number; lore: string; lines: (w: World) => string[] }
export const SIGHTS: Sight[] = [
  {
    id: 'statue', x: 49, y: 9.3, lore: 'statue',
    lines: (w) => ['사람보다 조금 큰 석상이다. 얼굴이 닳아서 없다.', '이름이 있던 자리는 닳은 게 아니라 정으로 쪼아져 있다.', w.player.job === '무초검' ? '오른손이 뭔가를 쥐고 있던 모양이다. 자루 굵기가 손에 익다.' : '오른손이 뭔가를 쥐고 있던 모양이다. 지금은 비어 있다.'],
  },
  {
    id: 'exchange', x: 53.2, y: 23.6, lore: 'gold',
    lines: (w) => [`거래소 게시판. 오늘 시세 1,000G에 ${w.life.rate(w.clock.day).toLocaleString()}원.`, '파는 것은 접속을 마친 뒤 휴대폰으로 한다. 수수료는 12%.', w.player.gold ? `지금 가진 ${w.player.gold.toLocaleString()}G를 다 팔면 ${w.life.worth(w.player.gold, w.clock.day).toLocaleString()}원이다.` : '지금 가진 골드는 없다. 팔 것도 없다.'],
  },
  {
    id: 'board', x: 26.8, y: 21.6, lore: 'stranger',
    lines: (w) => ['[알림] 남작님은 이방인을 만나지 않으신다. 묻지 말 것.', '[모집] 들개 같이 잡으실 분. 방패 있는 분 먼저.', w.life.hiddenDay ? '[찾습니다] 첫 히든. 연락 주면 사례함. 카이제르 길드.' : '[삽니다] 히든 얻는 법. 50,000G. 거짓말이면 끝까지 찾아감.'],
  },
  {
    id: 'gate', x: 30.5, y: 16.2, lore: 'balthar',
    lines: () => ['남작의 저택. 문에 문장이 두 개 붙어 있다.', '위의 것은 로엔 왕국, 아래 것은 오스윈 남작가다.', '더 위에 못 자국만 남은 자리가 있다. 발타르 제국의 문장이 붙어 있던 자리라고 한다.'],
  },
];
