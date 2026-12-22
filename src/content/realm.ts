import { join } from '../sim/map';
import { borimok, NESTS as FIELD_NESTS, type Nest } from './borimok';
import { linde, RAT_NEST } from './linde';

/** 지금까지 만든 땅 전부. 린데가 왼쪽 위 모서리라 린데 좌표가 그대로 세계 좌표다 */
export const realm = join('오스윈 남작령', 100, 120, 'grass', linde, borimok);

export const NESTS: Nest[] = [
  { kind: 'sewer_rat', area: { x: RAT_NEST.x - RAT_NEST.spread, y: RAT_NEST.y - RAT_NEST.spread * 0.6, w: RAT_NEST.spread * 2, h: RAT_NEST.spread * 1.2 }, count: 4, back: 18, mouth: RAT_NEST.mouth },
  ...FIELD_NESTS,
];
