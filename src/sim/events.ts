import type { Speech } from './speech';

/** 규칙이 화면과 소리에 알려 주는 일. 규칙 쪽은 누가 듣는지 모른다 */
export type SimEvent =
  | { t: 'sound'; id: string; x: number; y: number; gain?: number }
  | { t: 'hit'; x: number; y: number; angle: number; heavy: boolean; what: 'flesh' | 'straw' }
  | { t: 'number'; x: number; y: number; value: number; kind: 'deal' | 'crit' | 'hurt' | 'heal' }
  | { t: 'gold'; x: number; y: number; value: number }
  | { t: 'shake'; power: number }
  | { t: 'dust'; x: number; y: number; angle: number; count: number }
  | { t: 'straw'; x: number; y: number; count: number }
  /** 괭이가 흙을 팠다. good 은 박자가 맞았는지 */
  | { t: 'dig'; x: number; y: number; good: boolean }
  /** 땅 모양이 바뀐 칸. 없으면 전부 */
  | { t: 'soil'; x?: number; y?: number }
  | { t: 'justDodge'; x: number; y: number }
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
  | { t: 'dead' }
  | { t: 'respawn' }
  | { t: 'dayOver' };
