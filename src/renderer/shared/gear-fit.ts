// 时装怎么套到身上：骨架（gear.ts）给部位框，这里说明"套哪块、多大多偏"。
// 贴图都是 16×16 的 viewBox，但图案只占其中一块，所以按图案的实际范围（GEAR_ART）把图案边
// 对齐到目标矩形——不然衣服会缩在胸口中间一小条。
export type Attach =
  | 'head'   // 头套：套在头上
  | 'torso'  // 战甲：套在躯干
  | 'back'   // 披风：压在身后
  | 'feet'   // 鞋：踩在脚上
  | 'handR'  // 握在右拳：按握点定位
  | 'handCoverR'; // 把右拳整个包住（蟹钳）

export interface GearFit {
  attach: Attach;
  /** 图案要铺到的目标矩形：相对部位框的宽/高倍数与偏移（偏移按部位框的宽/高比例） */
  w?: number;
  h?: number;
  ox?: number;
  oy?: number;
  rotate?: number;
  /** 手部件：图案目标宽度（512 画布百分比）与握点（0–1，指图案范围内的位置） */
  size?: number;
  holdX?: number;
  holdY?: number;
}

/** 每件贴图里图案实际占的 [x0, y0, x1, y1]（16 单位 viewBox），用来把图案边对齐到目标矩形。 */
export const GEAR_ART: Record<string, [number, number, number, number]> = {
  durian: [1, 2, 15, 15],
  chili: [1, 3, 14, 12],
  prata: [2, 3, 14, 13],
  kopi: [3, 2, 14, 13],
  batik: [2, 4, 14, 10],
  apron: [4, 2, 12, 10],
  vest: [3, 4, 13, 10],
  towel: [3, 3, 13, 10],
  poncho: [2, 3, 14, 10],
  merlion: [1, 2, 15, 7],
  helmet: [1, 3, 15, 8],
  slippers: [0, 6, 14, 11],
};

export const GEAR_FIT: Record<string, GearFit> = {
  // 兵器：size 是图案宽度，握点落在柄身上，锤头/杯身自然探出拳外
  durian: { attach: 'handR', size: 20, rotate: -12, holdX: 0.5, holdY: 0.95 },
  chili: { attach: 'handCoverR', size: 17, rotate: -6 },
  prata: { attach: 'handR', size: 18, rotate: 8, holdX: 0.5, holdY: 0.55 },
  kopi: { attach: 'handR', size: 16, holdX: 0.86, holdY: 0.45 },
  // 战甲：躯干框含两条手臂，宽度都按肩内收
  batik: { attach: 'torso', w: 0.74, h: 1.05, oy: -0.05 },
  apron: { attach: 'torso', w: 0.56, h: 1.1, oy: -0.02 },
  vest: { attach: 'torso', w: 0.7, h: 1.0, oy: 0 },
  // 披风：画在身后，比身体宽一截才露得出来；长度到膝盖
  towel: { attach: 'back', w: 1.35, h: 1.5, oy: 0.15 },
  poncho: { attach: 'back', w: 1.4, h: 1.4, oy: 0.1 },
  // 头套：盖住上半个头
  merlion: { attach: 'head', w: 1.0, h: 0.62, oy: 0.02 },
  helmet: { attach: 'head', w: 0.95, h: 0.42, oy: 0.02 },
  // 鞋：踩在脚面
  slippers: { attach: 'feet', w: 1.08, h: 1.0, oy: 0.05 },
};

/** 拳头在 512 画布里的宽度（百分比）。 */
export const FIST_UNIT = 7;

