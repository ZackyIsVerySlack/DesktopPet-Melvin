import { pick } from './i18n';

export type Slot = 'weapon' | 'armor' | 'cape' | 'helmet' | 'shoes';

export interface Cosmetic {
  id: string;
  name: string;
  slot: Slot;
  price: number;
  tagline: string;
  glow: string;
  /** 立绘自身坐标（0–100，原点在 512 方图左上角）：x/y 是左上角，size 是边长，换算成 px 时按 286px 立绘高走 */
  anchor: { x: number; y: number; size: number; rotate?: number };
  svg: string;
}

const PIXEL = 'shape-rendering="crispEdges"';

/** 所有时装都是 16×16 手绘像素图，避免再拉一套贴图，也保证放大后仍是硬边像素。 */
export const COSMETICS: Cosmetic[] = [
  {
    id: 'durian',
    name: '榴莲大锤',
    slot: 'weapon',
    price: 120,
    tagline: '一锤下去，整座组屋都闻得到',
    glow: '#C7D94A',
    anchor: { x: 61, y: 58, size: 22, rotate: -12 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="4" y="4" width="8" height="8" fill="#7E9A2B"/>
      <rect x="5" y="3" width="6" height="1" fill="#A8C23C"/>
      <rect x="3" y="6" width="1" height="4" fill="#A8C23C"/>
      <rect x="12" y="6" width="1" height="4" fill="#A8C23C"/>
      <rect x="6" y="12" width="4" height="1" fill="#6B8423"/>
      <rect x="1" y="3" width="2" height="1" fill="#C7D94A"/>
      <rect x="13" y="3" width="2" height="1" fill="#C7D94A"/>
      <rect x="2" y="2" width="1" height="1" fill="#C7D94A"/>
      <rect x="13" y="2" width="1" height="1" fill="#C7D94A"/>
      <rect x="7" y="6" width="2" height="2" fill="#E8F07A"/>
      <rect x="7" y="13" width="2" height="2" fill="#8A6A3A"/>
    </g></svg>`,
  },
  {
    id: 'chili',
    name: '辣椒螃蟹钳',
    slot: 'weapon',
    price: 260,
    tagline: '钳一下，辣到对手直喊 enough lah',
    glow: '#FF5B4A',
    anchor: { x: 60, y: 56, size: 22, rotate: -8 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="2" y="7" width="7" height="4" fill="#D8352A"/>
      <rect x="9" y="5" width="2" height="6" fill="#B3261E"/>
      <rect x="11" y="3" width="3" height="2" fill="#E8452F"/>
      <rect x="11" y="10" width="3" height="2" fill="#E8452F"/>
      <rect x="13" y="5" width="1" height="1" fill="#FFB199"/>
      <rect x="13" y="9" width="1" height="1" fill="#FFB199"/>
      <rect x="3" y="8" width="5" height="1" fill="#FF6A55"/>
      <rect x="4" y="11" width="4" height="1" fill="#8A1A15"/>
      <rect x="1" y="5" width="3" height="1" fill="#FFD24A"/>
    </g></svg>`,
  },
  {
    id: 'prata',
    name: '印度煎饼飞盘',
    slot: 'weapon',
    price: 220,
    tagline: '甩出去还能自己转回来',
    glow: '#FFE2A8',
    anchor: { x: 60, y: 48, size: 18, rotate: 6 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="3" y="4" width="10" height="8" fill="#E8B96A"/>
      <rect x="4" y="3" width="8" height="1" fill="#F7D9A0"/>
      <rect x="4" y="12" width="8" height="1" fill="#C89448"/>
      <rect x="2" y="6" width="1" height="4" fill="#F7D9A0"/>
      <rect x="13" y="6" width="1" height="4" fill="#C89448"/>
      <rect x="5" y="6" width="2" height="1" fill="#B87A2E"/>
      <rect x="9" y="8" width="2" height="1" fill="#B87A2E"/>
      <rect x="6" y="9" width="1" height="1" fill="#FFE2A8"/>
    </g></svg>`,
  },
  {
    id: 'batik',
    name: '峇迪花衬衫',
    slot: 'armor',
    price: 300,
    tagline: '穿这件去巴刹，摊主都多给两根葱',
    glow: '#9BFF6A',
    anchor: { x: 36, y: 58, size: 26 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="2" y="5" width="2" height="3" fill="#1F6B8A"/>
      <rect x="12" y="5" width="2" height="3" fill="#1F6B8A"/>
      <rect x="4" y="4" width="8" height="6" fill="#1F6B8A"/>
      <rect x="4" y="4" width="8" height="1" fill="#3E9CBE"/>
      <rect x="4" y="9" width="8" height="1" fill="#144C64"/>
      <rect x="7" y="4" width="2" height="1" fill="#0F3A4C"/>
      <rect x="8" y="5" width="1" height="4" fill="#0F3A4C"/>
      <rect x="5" y="6" width="1" height="1" fill="#FFD24A"/>
      <rect x="10" y="6" width="1" height="1" fill="#FF6FB5"/>
      <rect x="5" y="8" width="1" height="1" fill="#9BFF6A"/>
      <rect x="9" y="8" width="1" height="1" fill="#FFD24A"/>
    </g></svg>`,
  },
  {
    id: 'apron',
    name: '小贩中心围裙',
    slot: 'armor',
    price: 380,
    tagline: '油渍越多，功力越深',
    glow: '#C9A0FF',
    anchor: { x: 39, y: 62, size: 22 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="4" y="3" width="8" height="7" fill="#F0EDE0"/>
      <rect x="6" y="2" width="4" height="1" fill="#F0EDE0"/>
      <rect x="5" y="2" width="1" height="1" fill="#C9C4B4"/>
      <rect x="10" y="2" width="1" height="1" fill="#C9C4B4"/>
      <rect x="6" y="4" width="2" height="2" fill="#C98A3A"/>
      <rect x="9" y="6" width="1" height="1" fill="#8A5A22"/>
      <rect x="4" y="9" width="8" height="1" fill="#CFC8B4"/>
      <rect x="7" y="3" width="2" height="1" fill="#E23B2E"/>
    </g></svg>`,
  },
  {
    id: 'towel',
    name: '黄毛巾披风',
    slot: 'cape',
    price: 240,
    tagline: 'Good Morning 毛巾，擦汗也拉风',
    glow: '#FF6FB5',
    anchor: { x: 32, y: 54, size: 36 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="4" y="3" width="8" height="7" fill="#F2C230"/>
      <rect x="3" y="4" width="10" height="5" fill="#E0AC1E"/>
      <rect x="4" y="9" width="8" height="1" fill="#C08E12"/>
      <rect x="5" y="5" width="1" height="1" fill="#E23B2E"/>
      <rect x="10" y="6" width="1" height="1" fill="#E23B2E"/>
      <rect x="7" y="7" width="1" height="1" fill="#FFF0A8"/>
      <rect x="4" y="3" width="8" height="1" fill="#FFD75E"/>
    </g></svg>`,
  },
  {
    id: 'merlion',
    name: '鱼尾狮头套',
    slot: 'helmet',
    price: 420,
    tagline: '一开口就喷水，记得别对着人',
    glow: '#7CF9FF',
    anchor: { x: 31, y: 15, size: 38 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="6" y="3" width="4" height="1" fill="#FFFFFF"/>
      <rect x="2" y="4" width="12" height="2" fill="#EDF2F5"/>
      <rect x="1" y="4" width="1" height="3" fill="#C9D6DD"/>
      <rect x="14" y="4" width="1" height="3" fill="#C9D6DD"/>
      <rect x="5" y="4" width="1" height="1" fill="#2B3A44"/>
      <rect x="10" y="4" width="1" height="1" fill="#2B3A44"/>
      <rect x="7" y="5" width="2" height="1" fill="#B9C8D0"/>
      <rect x="4" y="6" width="8" height="1" fill="#3E9CBE"/>
      <rect x="6" y="2" width="1" height="1" fill="#FFD24A"/>
      <rect x="9" y="2" width="1" height="1" fill="#FFD24A"/>
    </g></svg>`,
  },
  {
    id: 'helmet',
    name: '榜鹅工地金帽',
    slot: 'helmet',
    price: 180,
    tagline: '工地上最靓的仔，安全又显眼',
    glow: '#FFD24A',
    anchor: { x: 37, y: 14, size: 26 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="4" y="3" width="8" height="2" fill="#FFD24A"/>
      <rect x="3" y="5" width="10" height="2" fill="#E8B21C"/>
      <rect x="1" y="7" width="14" height="1" fill="#C48F10"/>
      <rect x="7" y="4" width="2" height="2" fill="#FFF0A8"/>
      <rect x="2" y="7" width="2" height="1" fill="#FFE066"/>
    </g></svg>`,
  },
  {
    id: 'slippers',
    name: '限量人字拖',
    slot: 'shoes',
    price: 160,
    tagline: '啪嗒啪嗒，走路自带音效',
    glow: '#58E1FF',
    anchor: { x: 42, y: 82, size: 16 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="1" y="7" width="6" height="2" fill="#1F4E8A"/>
      <rect x="2" y="6" width="4" height="1" fill="#2E6BB5"/>
      <rect x="9" y="7" width="5" height="2" fill="#1F4E8A"/>
      <rect x="10" y="6" width="3" height="1" fill="#2E6BB5"/>
      <rect x="0" y="9" width="4" height="1" fill="#FFD24A"/>
      <rect x="9" y="9" width="4" height="1" fill="#FFD24A"/>
      <rect x="5" y="10" width="1" height="1" fill="#58E1FF"/>
      <rect x="13" y="10" width="1" height="1" fill="#58E1FF"/>
    </g></svg>`,
  },
  {
    id: 'kopi',
    name: '咖啡乌大杯',
    slot: 'weapon',
    price: 140,
    tagline: '一杯下肚，通宵也不怕',
    glow: '#C7A17A',
    anchor: { x: 61, y: 56, size: 20, rotate: 4 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="4" y="5" width="8" height="7" fill="#6B4226"/>
      <rect x="4" y="4" width="8" height="1" fill="#8B5A34"/>
      <rect x="5" y="7" width="6" height="1" fill="#C7A17A"/>
      <rect x="12" y="6" width="2" height="3" fill="#6B4226"/>
      <rect x="13" y="7" width="1" height="1" fill="#8B5A34"/>
      <rect x="3" y="12" width="10" height="1" fill="#3F2617"/>
      <rect x="6" y="2" width="1" height="2" fill="#D9C7B0"/>
      <rect x="9" y="2" width="1" height="2" fill="#D9C7B0"/>
    </g></svg>`,
  },
  {
    id: 'vest',
    name: '工地反光背心',
    slot: 'armor',
    price: 150,
    tagline: '夜班车远远就看得见你',
    glow: '#FFB03A',
    anchor: { x: 37, y: 60, size: 24 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g>
      <rect x="5" y="4" width="6" height="6" fill="#F57C1F"/>
      <rect x="3" y="5" width="2" height="3" fill="#F57C1F"/>
      <rect x="11" y="5" width="2" height="3" fill="#F57C1F"/>
      <rect x="5" y="6" width="6" height="1" fill="#FFF3B0"/>
      <rect x="5" y="8" width="6" height="1" fill="#FFF3B0"/>
      <rect x="3" y="6" width="2" height="1" fill="#FFF3B0"/>
      <rect x="11" y="6" width="2" height="1" fill="#FFF3B0"/>
      <rect x="6" y="4" width="4" height="1" fill="#FFD98A"/>
      <rect x="5" y="9" width="6" height="1" fill="#C25A10"/>
    </g></svg>`,
  },
  {
    id: 'poncho',
    name: '塑料雨衣',
    slot: 'cape',
    price: 130,
    tagline: '下雨天五块钱一件，穿一次就懂',
    glow: '#BFE9FF',
    anchor: { x: 32, y: 54, size: 36 },
    svg: `<svg viewBox="0 0 16 16" ${PIXEL}><g opacity="0.82">
      <rect x="6" y="3" width="4" height="1" fill="#BFE9FF"/>
      <rect x="4" y="4" width="8" height="2" fill="#BFE9FF"/>
      <rect x="2" y="6" width="12" height="3" fill="#BFE9FF"/>
      <rect x="2" y="9" width="12" height="1" fill="#A6DCF2"/>
      <rect x="7" y="4" width="2" height="5" fill="#8FD0EA"/>
      <rect x="4" y="7" width="1" height="1" fill="#FFFFFF" opacity="0.85"/>
      <rect x="11" y="7" width="1" height="1" fill="#FFFFFF" opacity="0.85"/>
    </g></svg>`,
  },
];

export function slotOf(itemId: string): Slot | undefined {
  return COSMETICS.find((item) => item.id === itemId)?.slot;
}

export function cosmeticById(itemId: string): Cosmetic | undefined {
  return COSMETICS.find((item) => item.id === itemId);
}

export const SLOT_LABEL: Record<Slot, string> = {
  weapon: '兵器',
  armor: '战甲',
  cape: '披风',
  helmet: '头套',
  shoes: '拖鞋',
};

/** 英文版商品文案单列一张表：中文名本身带新加坡梗，硬塞进 Cosmetic 字段会把像素数据段拉得很长。 */
const EN_TEXT: Record<string, { name: string; tagline: string }> = {
  durian: { name: 'Durian Hammer', tagline: 'One swing and the whole block smells it' },
  chili: { name: 'Chilli Crab Claw', tagline: 'One pinch and they scream enough lah' },
  prata: { name: 'Prata Frisbee', tagline: 'Throw it and it comes spinning back' },
  batik: { name: 'Batik Shirt', tagline: 'Wear this to the market, extra spring onions free' },
  apron: { name: 'Hawker Apron', tagline: 'The more oil stains, the deeper the skill' },
  towel: { name: 'Yellow Towel Cape', tagline: 'Good Morning towel — wipes sweat, still stylish' },
  merlion: { name: 'Merlion Head', tagline: 'Sprays water when it talks, aim away from people' },
  helmet: { name: 'Punggol Gold Helmet', tagline: 'Brightest thing on site, safe and loud' },
  slippers: { name: 'Limited Flip-flops', tagline: 'Flip-flop flip-flop, walk with sound effects' },
  kopi: { name: 'Kopi-O Mug', tagline: 'One cup and the whole night is yours' },
  vest: { name: 'Site Safety Vest', tagline: 'Night shift can spot you from the next block' },
  poncho: { name: 'Plastic Raincoat', tagline: 'Five bucks a piece, you only understand after wearing one' },
};

const SLOT_LABEL_EN: Record<Slot, string> = {
  weapon: 'Weapon',
  armor: 'Armour',
  cape: 'Cape',
  helmet: 'Head',
  shoes: 'Shoes',
};

export function cosmeticName(item: Cosmetic): string {
  return pick(item.name, EN_TEXT[item.id]?.name ?? item.name);
}

export function cosmeticTagline(item: Cosmetic): string {
  return pick(item.tagline, EN_TEXT[item.id]?.tagline ?? item.tagline);
}

export function slotLabel(slot: Slot): string {
  return pick(SLOT_LABEL[slot], SLOT_LABEL_EN[slot]);
}
