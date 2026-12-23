import type { World } from '../sim/world';
import { TITLE_BOAR } from './titles';

/** 다가가면 들여다볼 수 있는 것. 다 보고 나면 기록에 남는다 */
export interface Sight { id: string; x: number; y: number; lore: string; lines: (w: World) => string[] }
export const SIGHTS: Sight[] = [
  {
    id: 'statue', x: 49, y: 9.3, lore: 'statue',
    lines: () => ['사람보다 조금 큰 석상이다. 얼굴은 닳아서 알아볼 수 없다.', '받침대에 이름을 새긴 자리가 있는데 누가 정으로 깎아 냈다.', '오른손은 무언가를 쥐고 있던 모양이다.'],
  },
  {
    id: 'exchange', x: 53.2, y: 23.6, lore: 'gold',
    lines: (w) => [`[거래소] 오늘 시세 1,000G에 ${w.life.rate(w.clock.day).toLocaleString()}원`, '골드와 장비는 접속을 마친 뒤 휴대폰으로 팔 수 있다. 수수료는 12%.', w.player.gold ? `지금 가진 ${w.player.gold.toLocaleString()}G를 모두 팔면 ${w.life.worth(w.player.gold, w.clock.day).toLocaleString()}원이다.` : '지금은 팔 골드가 없다.'],
  },
  {
    id: 'board', x: 26.8, y: 21.6, lore: 'boar',
    lines: (w) => ['[알림] 남작님은 이방인을 만나지 않으십니다. 저택 앞에서 기다리지 마십시오.', '[모집] 들개 사냥 같이 하실 분. 방패 있는 분 우대합니다.', w.player.titles.includes(TITLE_BOAR) ? '[감사] 멧돼지를 잡아 주신 분께. 보리목 농가 일동.' : '[부탁] 검은 갈기 멧돼지를 잡아 주십시오. 남쪽 밭에 있습니다. 보리목 농가 일동.'],
  },
  {
    id: 'gate', x: 30.5, y: 16.2, lore: 'balthar',
    lines: () => ['남작의 저택이다. 문 위에 로엔 왕국과 오스윈 남작가의 문장이 걸려 있다.', '그 위에 못 자국만 남은 자리가 있다. 예전에는 발타르 제국의 문장이 걸려 있었다고 한다.'],
  },
];
