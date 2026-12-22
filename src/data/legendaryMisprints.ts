/**
 * Legendary Misprints: the times the algorithm got it so wrong it was right.
 * Each one is a one-time preserved event (see
 * .agents/memory/legendary-misprint-scope.md); these cards are their holo
 * collectibles, and the "Oops Hall of Fame" pin series features them.
 *
 * Copy is bilingual; the Chinese was written alongside the English and is due
 * a native-speaker read before launch. The Auditions specimen is the 2026-07-28
 * Cold Jade Immortal grid that Frank recovered from Notion (six tiles with co-stars).
 */
import type { Bilingual } from './thirstCards';
import type { MisprintReason } from '../utils/collectionDB';

export type LegendaryEnergy = 'grass' | 'psychic' | 'water';

export interface LegendaryMove {
  cost: number;
  name: Bilingual;
  text: Bilingual;
  damage: string;
}

export interface LegendaryStat {
  label: Bilingual;
  hearts: number;
}

export interface LegendaryMisprint {
  id: string;
  /** Misprint edition code, as printed on the original pull. */
  code: string;
  date: string;
  name: Bilingual;
  /** Who is (and isn't) on the card. */
  starring: Bilingual;
  evolvesFrom: Bilingual;
  /** The number where HP would go. */
  oops: string;
  energy: LegendaryEnergy;
  /** The saved specimen and where its 3×3 grid sits (x, y, w, h). */
  specimen?: { src: string; crop: [number, number, number, number] };
  dex: Bilingual;
  moves: [LegendaryMove, LegendaryMove];
  stats: [LegendaryStat, LegendaryStat, LegendaryStat, LegendaryStat];
  weakness: Bilingual;
  resistance: Bilingual;
  retreat: number;
  flavor: Bilingual;
  /** One-line setup so a stranger gets the joke before reading the card. */
  origin: Bilingual;
  seal: MisprintReason;
}

export const LEGENDARY_MISPRINTS: LegendaryMisprint[] = [
  {
    id: 'man-becoming-melon',
    code: '0815-01',
    date: '2026-08-15',
    name: { en: 'Man Becoming Melon', zh: '人瓜合一' },
    starring: { en: 'Dylan Wang (as a watermelon)', zh: '王鹤棣（饰 西瓜）' },
    evolvesFrom: { en: 'Variety Chaos with Cheekbones', zh: '综艺混乱与颧骨' },
    oops: '999',
    energy: 'grass',
    specimen: {
      src: '/assets/c-drama-fandom/legendary-misprint-dylan-wangtermelon-2026-08-15.webp',
      crop: [147, 396, 785, 787],
    },
    dex: {
      en: 'Star of the Day · Variety Show Vibe Pack · Height: one melon · Weight: nine melons',
      zh: '今日之星 · 综艺氛围包 · 身高：一个瓜 · 体重：九个瓜',
    },
    moves: [
      {
        cost: 1,
        name: { en: 'Rind Armor', zh: '瓜皮护甲' },
        text: { en: 'Prevent all damage to your dignity. It does not work.', zh: '保护你的尊严不受伤害。没用。' },
        damage: '0',
      },
      {
        cost: 3,
        name: { en: 'Seed Spit Barrage', zh: '瓜子连发' },
        text: { en: 'Flip 9 coins. For each heads, one more melon appears.', zh: '抛9枚硬币，每个正面多出一个瓜。' },
        damage: '120',
      },
    ],
    stats: [
      { label: { en: 'Melon commitment', zh: '入瓜程度' }, hearts: 5 },
      { label: { en: 'Visible cheekbones', zh: '颧骨可见度' }, hearts: 1 },
      { label: { en: 'Terror', zh: '惊吓值' }, hearts: 4 },
      { label: { en: 'Hilarity', zh: '好笑程度' }, hearts: 5 },
    ],
    weakness: { en: 'fruit knives', zh: '水果刀' },
    resistance: { en: 'shame', zh: '羞耻心' },
    retreat: 3,
    flavor: {
      en: 'A vibe we never want to repeat and will never forget.',
      zh: '再也不想重来，但永远忘不了。',
    },
    origin: {
      en: 'We asked for Dylan Wang’s funniest variety moments. The algorithm served watermelon.',
      zh: '我们想要王鹤棣最好笑的综艺瞬间，算法端上来的是西瓜。',
    },
    seal: 'bad_asset',
  },
  {
    id: 'you-shall-not-pass',
    code: '0828-01',
    date: '2026-08-28',
    name: { en: 'You Shall Not Pass', zh: '你不能过去' },
    starring: { en: 'Gandalf × Ao Ruipeng', zh: '甘道夫 × 敖瑞鹏' },
    evolvesFrom: { en: 'Prince Charming Left Unattended', zh: '无人看管的白马王子' },
    oops: '∞',
    energy: 'psychic',
    specimen: {
      src: '/assets/c-drama-fandom/legendary-misprint-gandalf-collection-2026-08-28.webp',
      crop: [127, 355, 825, 827],
    },
    dex: {
      en: 'Collection-level oops · LOTR Memeforge × C-drama · Walls in storage: none',
      zh: '收藏级失误 · 魔戒梗图工坊 × 华语剧 · 仓库隔墙：无',
    },
    moves: [
      {
        cost: 1,
        name: { en: 'Study Hour: Sealed', zh: '自习封印' },
        text: { en: 'Your opponent cannot scroll until the end of their turn.', zh: '对手在回合结束前不能刷手机。' },
        damage: '60',
      },
      {
        cost: 3,
        name: { en: 'No Walls in Storage', zh: '仓库没墙' },
        text: { en: 'Shuffle one wizard into your opponent\u2019s collection.', zh: '往对手的收藏里塞一位巫师。' },
        damage: '150',
      },
    ],
    stats: [
      { label: { en: 'Wizard presence', zh: '巫师气场' }, hearts: 5 },
      { label: { en: 'Prince energy', zh: '王子感' }, hearts: 5 },
      { label: { en: 'Crossover legality', zh: '跨界合法性' }, hearts: 1 },
      { label: { en: 'Storage walls', zh: '仓库隔墙' }, hearts: 0 },
    ],
    weakness: { en: 'walls', zh: '隔墙' },
    resistance: { en: 'homework', zh: '作业' },
    retreat: 0,
    flavor: {
      en: 'Two fandoms, one grid. We forgot to put the walls up.',
      zh: '两个圈子，一张图。我们忘了砌墙。',
    },
    origin: {
      en: 'Two of our collections got mixed up. Gandalf ended up on Ao Ruipeng’s grid.',
      zh: '两个收藏串了，甘道夫跑进了敖瑞鹏的格子。',
    },
    seal: 'ranking_bug',
  },
  {
    id: 'liu-xueyi-auditions',
    code: '0728-01',
    date: '2026-07-28',
    name: { en: 'The Liu Xueyi Auditions', zh: '刘学义海选现场' },
    starring: { en: 'Liu Xueyi (allegedly)', zh: '刘学义（据说）' },
    evolvesFrom: { en: 'Cold Jade Immortal', zh: '仙门冷玉' },
    oops: '9×',
    energy: 'water',
    specimen: {
      src: '/assets/c-drama-fandom/legendary-misprint-liu-xueyi-auditions-2026-07-28.webp',
      crop: [147, 396, 785, 786],
    },
    dex: {
      en: 'Star of the Day · Cold Jade Immortal pack · Co-stars on the grid: six · Liu Xueyi: some',
      zh: '今日之星 · 仙门冷玉氛围包 · 混进来的同剧演员：六位 · 刘学义：部分',
    },
    moves: [
      {
        cost: 1,
        name: { en: 'Callback', zh: '复试通知' },
        text: { en: 'Search your deck for a man in white robes. Any man.', zh: '从牌组里找一位白衣男子。谁都行。' },
        damage: '50',
      },
      {
        cost: 3,
        name: { en: 'Nine Men in a Trench Coat', zh: '九人风衣' },
        text: { en: '30 damage for each person on the grid who is not Liu Xueyi.', zh: '图里每有一位不是刘学义的人，造成30点伤害。' },
        damage: '30×',
      },
    ],
    stats: [
      { label: { en: 'Robe whiteness', zh: '白衣程度' }, hearts: 5 },
      { label: { en: 'Actually Liu Xueyi', zh: '真·刘学义' }, hearts: 2 },
      { label: { en: 'Confidence of the others', zh: '其他人的自信' }, hearts: 5 },
      { label: { en: 'Casting accuracy', zh: '选角准确度' }, hearts: 1 },
    ],
    weakness: { en: 'face recognition', zh: '人脸识别' },
    resistance: { en: 'being told no', zh: '被拒绝' },
    retreat: 1,
    flavor: {
      en: 'A bunch of dudes auditioning for Liu Xueyi. Somebody call casting.',
      zh: '一群人来试镜刘学义。快叫选角导演。',
    },
    origin: {
      en: 'We asked for Liu Xueyi in white robes. His co-stars crashed the grid.',
      zh: '我们想要白衣刘学义，结果同剧演员们闯进了格子。',
    },
    seal: 'wrong_actor',
  },
];
