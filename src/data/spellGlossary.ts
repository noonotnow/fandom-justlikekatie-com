/**
 * English glosses for the words that appear in Vibe Atlas search spells
 * (`netlify/functions/lib/actor-packs.js` → `queries`). The Spell Sheet always
 * shows the spell exactly as it was cast; English-language visitors also see
 * these small glosses under each word. Drama and character names use the
 * official English title where one is well established, otherwise pinyin.
 * Actor names are glossed from the edition itself, not from this table.
 */
export const SPELL_GLOSSARY: Readonly<Record<string, string>> = {
  // Looks, moods and photo types
  夜景: 'night view',
  帅气: 'handsome',
  帅: 'handsome',
  城市: 'city',
  大片: 'photoshoot',
  商业大片: 'campaign shoot',
  建筑: 'architecture',
  近景: 'close shot',
  特写: 'close-up',
  近照: 'close photo',
  温柔: 'gentle',
  生活照: 'everyday photos',
  日常: 'daily life',
  随拍: 'candids',
  蒙面: 'masked',
  面具: 'mask',
  夜行: 'night prowl',
  屋顶: 'rooftop',
  黑衣: 'in black',
  剧照: 'drama stills',
  白衣: 'in white',
  白袍: 'white robe',
  银白: 'silver-white',
  造型: 'styling',
  清冷: 'cool & aloof',
  月光: 'moonlight',
  雪景: 'snow scene',
  冰蓝: 'ice blue',
  长袍: 'long robe',
  战斗: 'battle',
  权臣: 'power minister',
  权谋: 'scheming',
  朝堂: 'imperial court',
  谋略: 'strategy',
  宫廷: 'palace',
  深绿: 'deep green',
  权力: 'power',
  审视: 'appraising gaze',
  古装: 'costume drama',
  西装: 'suit',
  写真: 'portrait shoot',
  现代: 'modern',
  眼镜: 'glasses',
  受伤: 'wounded',
  婚服: 'wedding robes',
  抱: 'embrace',
  崩溃: 'breakdown',
  哭戏: 'crying scene',
  吐血: 'coughing blood',
  狼狈: 'disheveled',
  锦绣: 'splendor',
  初恋感: 'first-love feel',
  白衬衫: 'white shirt',
  夏天: 'summer',
  阳光: 'sunshine',
  校园: 'campus',
  篮球: 'basketball',
  校服: 'school uniform',
  冷脸: 'cold face',
  酷酷的: 'too cool',
  冷淡: 'aloof',
  居家: 'at home',
  医生: 'doctor',
  单人: 'solo',
  白大褂: 'white coat',
  医生装: 'doctor look',
  爱你: 'love you',
  个人: 'solo',
  仙侠: 'xianxia',
  探案: 'detective case',
  名场面: 'iconic scene',
  玉: 'jade',
  甜: 'sweet',
  少年感: 'youthful vibe',
  少年: 'youth',
  笑容: 'smile',
  综艺: 'variety show',
  表情包: 'reaction memes',
  表情: 'expressions',
  搞笑: 'funny',
  反应: 'reaction',
  甜宠: 'sweet romance',
  现代剧: 'modern drama',
  可爱: 'cute',
  男友感: 'boyfriend vibe',
  台词: 'lines',
  眼神: 'gaze',
  破防: 'emotional hit',
  时尚: 'fashion',
  杂志: 'magazine',
  封面: 'cover',
  精修: 'retouched',
  穿搭: 'outfits',
  书生: 'scholar',

  // Dramas
  苍兰诀: 'Love Between Fairy and Devil',
  宁安如梦: 'Story of Kunning Palace',
  流星花园: 'Meteor Garden',
  传闻中的陈芊芊: 'The Romance of Tiger and Rose',
  永夜星河: 'Love Game in Eastern Fantasy',
  度华年: 'The Prisoner of Beauty',
  书卷一梦: 'Shujuan Yimeng',
  春花焰: 'Chunhua Yan',
  桃花映江山: 'Taohua Ying Jiangshan',
  落花时节又逢君: 'Luohua Shijie You Feng Jun',
  四海重明: 'Sihai Chongming',
  少女大人: 'Shaonü Daren',

  // Characters
  离十六: 'Li Shiliu',
  南珩: 'Nan Heng',
  念无双: 'Nian Wushuang',
  源仲: 'Yuan Zhong',
  上官鹤: 'Shangguan He',
  慕容璟和: 'Murong Jinghe',
  沈在野: 'Shen Zaiye',
  眉林: 'Mei Lin',
  姜桃花: 'Jiang Taohua',
  红凝: 'Hong Ning',
  何苏叶: 'He Suye',
  南颜: 'Nan Yan',
  嵇炀: 'Ji Yang',
  长珩: 'Chang Heng',
  东方青苍: 'Dongfang Qingcang',
  道明寺: 'Daoming Si',
};

/** True when the word is already English (or Latin script) and needs no gloss. */
function isLatin(word: string): boolean {
  return !/\p{Script=Han}/u.test(word);
}

export interface SpellChip {
  word: string;
  gloss: string | null;
}

/**
 * Split a spell into chips. `actor` lets the actor's own name gloss to the
 * English name shown on the card.
 */
export function spellChips(spell: string, actor?: { zh?: string; en?: string }): SpellChip[] {
  return spell.split(/\s+/u).filter(Boolean).map(word => ({
    word,
    gloss: isLatin(word)
      ? null
      : actor?.zh && word === actor.zh
        ? actor.en || null
        : SPELL_GLOSSARY[word] || null,
  }));
}
