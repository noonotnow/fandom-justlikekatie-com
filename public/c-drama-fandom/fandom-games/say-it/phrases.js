// Say It Like a Drama: shared phrase list.
// The same list feeds the web game and the printable deck and journal.
// Pinyin uses dictionary tones (no tone-sandhi marks); neutral tones carry no mark.
export const GAME_ID = "say-it-like-a-drama";
export const GAME_URL = "https://fandom.justlikekatie.com/c-drama-fandom/fandom-games/say-it/";

export const DECKS = Object.freeze([
  { id: "palace", zh: "宫斗", name: "Palace intrigue", blurb: "Hairpins, poison and very polite threats" },
  { id: "xianxia", zh: "仙侠", name: "Xianxia", blurb: "Immortals, realms and tribulation lightning" },
  { id: "wuxia", zh: "武侠", name: "Wuxia", blurb: "Inns, rooftops and the jianghu" },
  { id: "modern", zh: "都市", name: "Modern rom-com", blurb: "Umbrellas, CEOs and convenience stores" },
]);

export const PHRASES = Object.freeze([
  // 宫斗 Palace intrigue
  { id: "you-du", deck: "palace", zh: "有毒", pinyin: "yǒu dú", meaning: "It's poisoned!",
    scene: "The new consort lifts her teacup. A silver hairpin dipped in it turns black. Someone has to shout something, NOW.",
    deng: "Literally “has poison.” Two syllables, maximum panic. Usually shouted one sip too late." },
  { id: "bi-xia", deck: "palace", zh: "陛下", pinyin: "bìxià", meaning: "Your Majesty",
    scene: "She kneels before the throne, eyes shining with tears, and begins her plea to the emperor.",
    deng: "Literally “below the steps” of the throne. You address the steps, not the man. Very polite. Very far away." },
  { id: "huang-shang-jia-dao", deck: "palace", zh: "皇上驾到", pinyin: "huángshang jiàdào", meaning: "His Majesty has arrived!",
    scene: "A eunuch's voice rings down the corridor and every single person in the room drops to their knees.",
    deng: "Announced, never assumed. If you hear it, kneel first and panic second." },
  { id: "ping-shen", deck: "palace", zh: "平身", pinyin: "píngshēn", meaning: "Rise. (You may stand.)",
    scene: "Twenty people are kneeling. The emperor waves one lazy sleeve. What does he say?",
    deng: "Only someone above you can say this. Saying it to your boss is a career-ending move." },
  { id: "lai-ren", deck: "palace", zh: "来人", pinyin: "lái rén", meaning: "Guards! (Someone, come here!)",
    scene: "The empress has seen the forged letter. She needs backup, and she needs it dramatically.",
    deng: "Literally “come, people.” Guards appear instantly. Nobody asks where they were standing." },
  { id: "nu-bi-gai-si", deck: "palace", zh: "奴婢该死", pinyin: "núbì gāi sǐ", meaning: "This servant deserves to die! (I'm so sorry!)",
    scene: "A maid spills tea on the consort's best robe and throws herself to the floor.",
    deng: "An apology so intense it includes a death sentence. Usually for spilled tea. Nobody actually wants her to die." },
  { id: "niang-niang", deck: "palace", zh: "娘娘", pinyin: "niángniang", meaning: "Your Ladyship (to a consort or empress)",
    scene: "The loyal maid rushes in with news about the rival concubine. How does she address her mistress?",
    deng: "What servants call a consort or empress. Said with worry roughly ninety percent of the time." },
  { id: "chen-qie-zuo-bu-dao", deck: "palace", zh: "臣妾做不到啊", pinyin: "chénqiè zuò bù dào a", meaning: "Your concubine cannot do it!",
    scene: "She is asked to do the impossible. She clutches her handkerchief and cries out in despair.",
    deng: "臣妾 is how a consort humbly says “I.” The line became a meme for “I simply can't.” Use at work with caution." },
  { id: "wan-sui", deck: "palace", zh: "万岁万岁万万岁", pinyin: "wànsuì wànsuì wànwànsuì", meaning: "Long live the emperor!",
    scene: "The whole court bows in unison and chants as the emperor takes his seat.",
    deng: "“Ten thousand years, ten thousand years, ten thousand ten thousand years.” Optimistic, for a job with this much poison." },

  // 仙侠 Xianxia
  { id: "shi-zun", deck: "xianxia", zh: "师尊", pinyin: "shīzūn", meaning: "Master (honored teacher)",
    scene: "The disciple runs up the mountain, robes flying, desperate to see the person who taught them everything.",
    deng: "An honored teacher. Expect cold eyes, a white robe, and at least one secret that ruins everyone's life." },
  { id: "shi-xiong", deck: "xianxia", zh: "师兄", pinyin: "shīxiōng", meaning: "Senior martial brother",
    scene: "The youngest disciple is in trouble and calls out to the older student who always covers for her.",
    deng: "An older fellow student, not a blood brother. 师姐 shījiě is a senior sister. Seniority is everything." },
  { id: "hui-fei-yan-mie", deck: "xianxia", zh: "灰飞烟灭", pinyin: "huī fēi yān miè", meaning: "Scattered to ash and smoke (gone forever)",
    scene: "The demon lord raises his hand. One more strike and her soul won't even be reborn. Someone screams a warning.",
    deng: "“Ash flies, smoke vanishes.” Not dying, which is temporary in xianxia. Gone. No reincarnation. Very bad." },
  { id: "du-jie", deck: "xianxia", zh: "渡劫", pinyin: "dù jié", meaning: "To face a heavenly tribulation",
    scene: "Dark clouds gather over the peak. Lightning is about to strike her ninety-nine times. What is she doing?",
    deng: "Surviving the lightning trial before leveling up. Usually happens at the worst possible moment for the romance." },
  { id: "fei-sheng", deck: "xianxia", zh: "飞升", pinyin: "fēishēng", meaning: "To ascend (to immortality)",
    scene: "After a thousand years of cultivation, golden light lifts him into the sky toward the heavens.",
    deng: "Literally “fly up.” The goal of all that meditating. Leaving your love interest behind is optional but common." },
  { id: "mo-tou", deck: "xianxia", zh: "魔头", pinyin: "mótóu", meaning: "Demon lord (fiend)",
    scene: "The righteous sects point their swords at the figure in black. What do they call him?",
    deng: "An insult for the scariest demon around. He is also, statistically, the male lead." },
  { id: "ling-li", deck: "xianxia", zh: "灵力", pinyin: "línglì", meaning: "Spiritual power",
    scene: "Her hands glow blue as she pours energy into the wounded immortal. What is she using?",
    deng: "The fuel for every glowing hand. Running out of it mid-fight is a plot device." },
  { id: "qian-shi", deck: "xianxia", zh: "前世", pinyin: "qiánshì", meaning: "Past life",
    scene: "One look at him and she remembers: they were lovers, three hundred years ago, before everything went wrong.",
    deng: "Your previous incarnation. In xianxia it is never a quiet one." },
  { id: "ben-zuo", deck: "xianxia", zh: "本座", pinyin: "běn zuò", meaning: "This venerable one (an arrogant “I”)",
    scene: "The ancient sect leader refuses to say a simple “I.” How does he refer to himself?",
    deng: "A lofty way to say “I,” used by people who own a throne. Sounds powerful. Sounds even better while losing." },

  // 武侠 Wuxia
  { id: "zhan-zhu", deck: "wuxia", zh: "你给我站住", pinyin: "nǐ gěi wǒ zhànzhù", meaning: "Stop right there!",
    scene: "The thief leaps onto the rooftops with the stolen scroll. The hero gives chase and yells…",
    deng: "Literally “you, stand still for me.” It has never once worked." },
  { id: "jiang-hu", deck: "wuxia", zh: "江湖", pinyin: "jiānghú", meaning: "The jianghu (the martial world)",
    scene: "The old swordsman warns her: out there, beyond the village, the rules are different. What world is he talking about?",
    deng: "“Rivers and lakes.” The world of wandering fighters, sects and grudges. Once you're in, you're in." },
  { id: "shao-xia", deck: "wuxia", zh: "少侠", pinyin: "shàoxiá", meaning: "Young hero",
    scene: "A grateful innkeeper bows to the young swordsman who just saved his shop. How does he address him?",
    deng: "A polite way to address a young martial artist. 大侠 dàxiá is the grown-up version." },
  { id: "zai-xia", deck: "wuxia", zh: "在下", pinyin: "zàixià", meaning: "This humble one (a polite “I”)",
    scene: "The stranger in the bamboo hat cups his fist and introduces himself very, very politely.",
    deng: "A modest way to say “I.” The opposite of 本座. Usually said right before revealing he's unbeatable." },
  { id: "hou-hui-you-qi", deck: "wuxia", zh: "后会有期", pinyin: "hòu huì yǒu qī", meaning: "Until we meet again",
    scene: "They part at the crossroads under falling leaves. She rides off, and calls back over her shoulder…",
    deng: "“We will meet again, at a time to come.” Guaranteed to come true in about four episodes." },
  { id: "de-zui-le", deck: "wuxia", zh: "得罪了", pinyin: "dézuì le", meaning: "Pardon my offense",
    scene: "He needs to grab her and leap out the window to escape. He says something polite first.",
    deng: "An apology said BEFORE the rude thing: grabbing, carrying, or attacking. Very courteous. Very fast." },
  { id: "zou-huo-ru-mo", deck: "wuxia", zh: "走火入魔", pinyin: "zǒu huǒ rù mó", meaning: "Qi deviation (losing control of your power)",
    scene: "His eyes turn red, his veins glow, and he can't stop attacking. What happened to his training?",
    deng: "Practicing a forbidden technique wrong and losing your mind. Also used for fans who are a bit too into a drama." },
  { id: "shei-pai-ni-lai-de", deck: "wuxia", zh: "谁派你来的", pinyin: "shéi pài nǐ lái de", meaning: "Who sent you?",
    scene: "She pins the assassin to the wall with her blade at his throat and demands an answer.",
    deng: "Asked to every assassin. The assassin will bite a poison capsule rather than answer." },
  { id: "lu-si-shei-shou", deck: "wuxia", zh: "鹿死谁手尚未可知", pinyin: "lù sǐ shéi shǒu shàng wèi kě zhī", meaning: "Who wins is yet to be seen",
    scene: "The villain thinks he's already won. The hero wipes the blood from his lip and smiles.",
    deng: "“Into whose hands the deer will fall is not yet known.” The deer is the prize. The smile means a comeback." },

  // 都市 Modern rom-com
  { id: "zai-kan-yi-ji", deck: "modern", zh: "再看一集", pinyin: "zài kàn yī jí", meaning: "One more episode",
    scene: "It's 1 a.m. The episode ends on a cliffhanger. You reach for the remote and whisper…",
    deng: "The most dangerous phrase in the language. Usually spoken around 1 a.m., never only once. (一 sounds like yì here.)" },
  { id: "wu-hui", deck: "modern", zh: "误会", pinyin: "wùhuì", meaning: "It's a misunderstanding!",
    scene: "She walks in and sees him hugging another woman. He drops everything and shouts…",
    deng: "The engine of every romance. One honest conversation would end the drama, so nobody ever has one." },
  { id: "chi-cu", deck: "modern", zh: "你吃醋了", pinyin: "nǐ chīcù le", meaning: "You're jealous",
    scene: "He has been glaring at her coworker all evening. She finally leans in and teases him…",
    deng: "Literally “you ate vinegar.” Jealousy is sour. He will deny it while still glaring." },
  { id: "xi-huan-ni", deck: "modern", zh: "我喜欢你", pinyin: "wǒ xǐhuan nǐ", meaning: "I like you",
    scene: "Rain. An umbrella. Episode 16. He finally says it.",
    deng: "The real confession. 我爱你 wǒ ài nǐ, “I love you,” is heavier and saved for later." },
  { id: "ba-dao-zong-cai", deck: "modern", zh: "霸道总裁", pinyin: "bàdào zǒngcái", meaning: "Domineering CEO",
    scene: "He owns the company, the building and the elevator, and he just told her she's not allowed to quit.",
    deng: "A whole genre in two words. Expensive suit, cold stare, secretly cooks noodles." },
  { id: "duo-he-re-shui", deck: "modern", zh: "多喝热水", pinyin: "duō hē rè shuǐ", meaning: "Drink more hot water",
    scene: "She texts him that she has a cold and feels terrible. His entire reply is…",
    deng: "The classic well-meaning, useless advice. Fans joke it's the worst thing a boyfriend can text." },
  { id: "bie-zou", deck: "modern", zh: "别走", pinyin: "bié zǒu", meaning: "Don't go",
    scene: "She's walking out the door with her suitcase. He grabs her wrist.",
    deng: "Two syllables, one wrist grab. Works better than any speech." },
  { id: "sha-gua", deck: "modern", zh: "傻瓜", pinyin: "shǎguā", meaning: "Silly / dummy (affectionate)",
    scene: "She cries because she thinks he forgot her birthday. He pats her head and says…",
    deng: "Literally “silly melon.” Mean words, soft voice. It's a love language." },
  { id: "nv-ren", deck: "modern", zh: "女人，你成功引起了我的注意", pinyin: "nǚrén, nǐ chénggōng yǐnqǐ le wǒ de zhùyì", meaning: "Woman, you've caught my attention",
    scene: "She spilled coffee on his suit and didn't apologize. The CEO smirks.",
    deng: "The most famous CEO line on the internet. Usually quoted as a joke. Do not say this to anyone real." },
]);

export const phrasesInDeck = (deck) => PHRASES.filter((p) => p.deck === deck);

// Four options: the answer plus three others from the same deck, order shuffled.
export function optionsFor(phrase, rand = Math.random) {
  const others = phrasesInDeck(phrase.deck).filter((p) => p.id !== phrase.id);
  const picks = shuffle(others, rand).slice(0, 3);
  return shuffle([phrase, ...picks], rand);
}

export function shuffle(list, rand = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function roundFor(deck, size = 5, rand = Math.random) {
  const pool = deck === "all" ? PHRASES : phrasesInDeck(deck);
  return shuffle(pool, rand).slice(0, size);
}
