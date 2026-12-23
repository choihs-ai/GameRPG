import { assetUrl, loadImage, loadJson } from '../core/assets';

/** 장비 아이콘 한 장. 칸마다 하나씩 들어 있다 (tools/assets/icons.py) */
let map = { size: 34, cols: 8, ids: [] as string[] }, url = '';
export let iconImage: HTMLImageElement | undefined;
export async function loadIcons() {
  map = await loadJson('icons.json'); url = assetUrl('icons.png'); iconImage = await loadImage('icons.png');
  // 한 파일로 묶은 판에서는 주소가 길다. 한 번만 적어 두고 다 같이 쓴다. 스타일시트가 있는 폴더를 기준으로 읽히지 않게 온전한 주소로 적는다
  document.documentElement.style.setProperty('--icons', `url("${new URL(url, document.baseURI).href}")`);
}
export const iconAt = (id: string): [number, number] => { const i = Math.max(0, map.ids.indexOf(id)); return [(i % map.cols) * map.size, Math.floor(i / map.cols) * map.size]; };
/** 글 사이에 넣는 아이콘. 배율은 정수만 쓴다 */
export function icon(id: string, scale = 1) {
  const [x, y] = iconAt(id), s = map.size * scale;
  return `<i class="icon" style="width:${s}px;height:${s}px;background-size:${map.cols * s}px auto;background-position:${-x * scale}px ${-y * scale}px"></i>`;
}
/** 가방 칸에 담긴 모양 */
export const boxed = (id: string, scale = 1) => `<span class="slot">${icon(id, scale)}</span>`;
