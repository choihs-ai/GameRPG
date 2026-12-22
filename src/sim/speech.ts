/** 한 줄. 말하는 사람이 바뀌면 [이름, 말] 로 쓴다 */
export type Line = string | [who: string, text: string];
export interface Choice { label: string; pick: () => Speech | void }
/** 대화 한 토막. 끝에 고를 것이 있으면 choices. system 이면 푸른 시스템 창으로 뜬다 */
export interface Speech { lines: Line[]; choices?: Choice[]; system?: boolean; /** 창이 닫힐 때 */ end?: () => void }
