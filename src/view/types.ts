export interface Anim { row: number; frames: number; dirs: number }
export interface WeaponAnim { y: number; size: number; frames: number; dirs: number }
export interface LpcFile {
  frame: number;
  sequences: Record<string, [string, number][]>;
  characters: Record<string, { name: string; set: string; anims: Record<string, Anim> }>;
  weapons: Record<string, { name: string; anims: Record<string, WeaponAnim> }>;
}
export interface MonsterFile { [id: string]: { name: string; w: number; h: number; foot: number; anims: Record<string, Anim> } }
