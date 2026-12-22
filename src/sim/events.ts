/** 규칙이 화면과 소리에 알려 주는 일. 규칙 쪽은 누가 듣는지 모른다 */
export type SimEvent =
  | { t: 'sound'; id: string; x: number; y: number; gain?: number }
  | { t: 'hit'; x: number; y: number; angle: number; heavy: boolean; what: 'flesh' | 'straw' }
  | { t: 'number'; x: number; y: number; value: number; kind: 'deal' | 'crit' | 'hurt' }
  | { t: 'shake'; power: number }
  | { t: 'dust'; x: number; y: number; angle: number; count: number }
  | { t: 'justDodge'; x: number; y: number }
  | { t: 'charged'; x: number; y: number }
  | { t: 'levelUp'; x: number; y: number }
  | { t: 'message'; text: string; kind: 'normal' | 'gain' | 'warn' }
  | { t: 'bark'; npc: string; text: string }
  | { t: 'dead' }
  | { t: 'respawn' };
