import type { Speech } from './speech';

/** 규칙이 화면과 소리에 알려 주는 일. 규칙 쪽은 누가 듣는지 모른다 */
export type SimEvent =
  | { t: 'sound'; id: string; x: number; y: number; gain?: number }
  | { t: 'hit'; x: number; y: number; angle: number; heavy: boolean; what: 'flesh' | 'straw' }
  | { t: 'number'; x: number; y: number; value: number; kind: 'deal' | 'crit' | 'hurt' | 'heal' | 'fire' | 'bolt' | 'cut' }
  | { t: 'gold'; x: number; y: number; value: number }
  | { t: 'shake'; power: number }
  | { t: 'dust'; x: number; y: number; angle: number; count: number }
  | { t: 'straw'; x: number; y: number; count: number }
  /** 괭이가 흙을 팠다. good 은 박자가 맞았는지 */
  | { t: 'dig'; x: number; y: number; good: boolean }
  /** 땅 모양이 바뀐 칸. 없으면 전부 */
  | { t: 'soil'; x?: number; y?: number }
  | { t: 'spark'; x: number; y: number }
  | { t: 'justDodge'; x: number; y: number }
  /** 튕겨냈다 */
  | { t: 'parry'; x: number; y: number; angle: number }
  /** 크게 휘두른 자리에 남는 칼 자국. round 면 한 바퀴 */
  | { t: 'sweep'; x: number; y: number; angle: number; round?: boolean }
  /** 맞은 자리에서 떠오르는 글 */
  | { t: 'word'; x: number; y: number; text: string; color?: string; big?: boolean }
  /** 번개가 옮겨붙은 자리, 불이 타는 자리, 땅이 울린 자리 */
  | { t: 'bolt'; from: [number, number]; to: [number, number] }
  | { t: 'flame'; x: number; y: number }
  | { t: 'quake'; x: number; y: number; r: number }
  /** 기세가 다 찼다. 한칼을 뽑고, 지나가고, 한꺼번에 베인다 */
  | { t: 'ready'; x: number; y: number }
  | { t: 'cut'; what: 'draw' | 'line' | 'burst'; from: [number, number]; to: [number, number]; angle: number }
  /** 전리품이 튀어나왔다, 바닥에 내려앉았다, 장비를 손에 넣었다 */
  | { t: 'drop' | 'land'; id: string; x: number; y: number }
  | { t: 'gear'; id: string; had: boolean; first: boolean }
  /** 대장간 창을 연다. 강화하거나 녹이거나 */
  | { t: 'forge'; what: 'up' | 'melt' }
  /** 화면 가운데에 크게 뜨는 이름 */
  | { t: 'card'; small: string; big: string; note?: string }
  /** 모든 이방인이 보는 채팅 한 줄 */
  | { t: 'chat'; who: string; text: string }
  /** 귀한 것을 얻었을 때 뜨는 창 */
  | { t: 'item'; id: string }
  /** 기록에 새로 적힌 것 */
  | { t: 'lore'; id: string }
  | { t: 'charged'; x: number; y: number }
  | { t: 'levelUp'; x: number; y: number }
  | { t: 'message'; text: string; kind: 'normal' | 'gain' | 'warn' }
  /** 화면 맨 위를 흘러가는 월드 공지. after 는 다 흐른 뒤 한순간 비치는 줄 (4-2) */
  | { t: 'notice'; text: string; after?: string }
  | { t: 'region'; name: string }
  | { t: 'bark'; npc: string; text: string }
  /** 규칙 쪽에서 먼저 거는 대화 */
  | { t: 'speech'; npc?: string; speech?: Speech }
  | { t: 'dress' }
  /** 크게 이긴 뒤에 한 번 트는 곡 */
  | { t: 'sting'; id: string }
  | { t: 'dead' }
  | { t: 'respawn' }
  | { t: 'dayOver' };
