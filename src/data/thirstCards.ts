/**
 * Thirst Trap Trading Card copy, one entry per Vibe Atlas vibe, keyed by
 * `<actorId>:<vibe label_en>` (see netlify/functions/lib/actor-packs.js).
 * Every string has English and Simplified Chinese. The jokes are about the
 * vibe and the roles, never about anyone's body beyond "handsome".
 * Chinese copy should get a native-speaker read before launch.
 */

export interface Bilingual {
  en: string;
  zh: string;
}

export interface ThirstMove {
  /** Heart "energy" cost, 1–3. */
  cost: 1 | 2 | 3;
  name: Bilingual;
  text: Bilingual;
  damage: string;
}

export interface ThirstStat {
  label: Bilingual;
  /** 1–5 hearts. */
  hearts: 1 | 2 | 3 | 4 | 5;
}

export interface ThirstCardCopy {
  thirst: number;
  evolves: Bilingual;
  dex: Bilingual;
  moves: [ThirstMove, ThirstMove];
  stats: [ThirstStat, ThirstStat, ThirstStat, ThirstStat];
  weakness: Bilingual;
  resistance: Bilingual;
  retreat: 1 | 2 | 3;
}

const b = (en: string, zh: string): Bilingual => ({ en, zh });
const move = (cost: 1 | 2 | 3, name: Bilingual, text: Bilingual, damage: string): ThirstMove => ({ cost, name, text, damage });
const stat = (label: Bilingual, hearts: 1 | 2 | 3 | 4 | 5): ThirstStat => ({ label, hearts });

export const THIRST_CARDS: Readonly<Record<string, ThirstCardCopy>> = {
  // ── Liu Yuning ──
  'liu-yuning:Skyscraper Energy': {
    thirst: 180, evolves: b('Night-Shift Commuter', '加班打工人'), dex: b('Ht: skyline · Wt: quiet authority', '身高：天际线 · 体重：沉默的气场'),
    moves: [move(1, b('City Lights', '城市灯光'), b('every window in the building turns on for him.', '整栋楼的灯都为他亮起。'), '60'),
      move(3, b('Corner Office Glance', '顶层办公室的眼神'), b('you forget which floor you were going to.', '你忘了自己要去几楼。'), '140')],
    stats: [stat(b('Brooding at night', '夜色沉思'), 5), stat(b('Long coat', '长款大衣'), 5), stat(b('Says three words', '只说三个字'), 4), stat(b('Danger to your commute', '危害通勤'), 4)],
    weakness: b('daylight', '大白天'), resistance: b('small talk', '寒暄'), retreat: 2,
  },
  'liu-yuning:Beauty Mark Close-Up': {
    thirst: 170, evolves: b('Background Extra', '路人甲'), dex: b('Ht: zoomed in · Wt: one (1) mole', '身高：放大一百倍 · 体重：一颗痣'),
    moves: [move(1, b('Enhance', '放大'), b('zoom 100×. still him.', '放大一百倍，还是他。'), '50'),
      move(2, b('Signature Detail', '标志性细节'), b('you could pick him out of a crowd of thousands.', '人山人海里你一眼认出。'), '120')],
    stats: [stat(b('Close-up survival', '特写抗打'), 5), stat(b('Recognizability', '辨识度'), 5), stat(b('Camera loves him', '镜头偏爱'), 5), stat(b('Subtlety', '低调程度'), 2)],
    weakness: b('wide shots', '远景'), resistance: b('blurry fancams', '糊图'), retreat: 1,
  },
  'liu-yuning:Boyfriend Lighting': {
    thirst: 160, evolves: b('Golden Hour Passerby', '黄昏路人'), dex: b('Ht: warm · Wt: one golden hour', '身高：暖光 · 体重：一个黄金时刻'),
    moves: [move(1, b('Soft Glow', '柔光'), b('the sun sets slower so he can stay.', '太阳都舍不得落山。'), '50'),
      move(3, b('Almost Unfair', '犯规的温柔'), b('heals nothing. hurts everyone.', '治愈不了谁，但谁都被击中。'), '130')],
    stats: [stat(b('Tenderness', '温柔'), 5), stat(b('Candid energy', '抓拍感'), 4), stat(b('Golden hour access', '黄金时刻通行证'), 5), stat(b('Danger to your heart', '心脏危险'), 4)],
    weakness: b('fluorescent lights', '日光灯'), resistance: b('bad angles', '死亡角度'), retreat: 1,
  },
  'liu-yuning:Moonlighting as an aura farmer': {
    thirst: 190, evolves: b('Rooftop Loiterer', '屋顶闲人'), dex: b('Ht: rooftop · Wt: the plot owes him money', '身高：屋顶 · 体重：剧情欠他钱'),
    moves: [move(2, b('Masked Arrival', '蒙面登场'), b('stands on the roof. that is the whole move.', '站在屋顶。这就是全部招式。'), '70'),
      move(3, b('Aura Harvest', '收割氛围'), b('collects 200% of the scene’s atmosphere.', '收走全场百分之两百的氛围。'), '150')],
    stats: [stat(b('Aura farming', '氛围种植'), 5), stat(b('Mask mystery', '面具神秘感'), 5), stat(b('Rooftop balance', '屋顶平衡感'), 4), stat(b('Dialogue needed', '需要台词'), 1)],
    weakness: b('ladders', '梯子'), resistance: b('gravity', '地心引力'), retreat: 3,
  },

  // ── Liu Xueyi ──
  'liu-xueyi:Cold Jade Immortal': {
    thirst: 180, evolves: b('Junior Disciple', '外门弟子'), dex: b('Ht: on a mountain · Wt: discipline', '身高：山巅 · 体重：清规戒律'),
    moves: [move(2, b('Snowfield Stillness', '雪原静立'), b('the wind stops to look at him.', '风都停下来看他。'), '70'),
      move(3, b('Rule Broken Once', '为你破例'), b('the sect’s rules were never tested like this.', '门规从没受过这种考验。'), '140')],
    stats: [stat(b('White robe flow', '白衣飘飘'), 5), stat(b('Emotional restraint', '克制'), 5), stat(b('Secretly cares', '暗中在意'), 4), stat(b('Warmth (outside)', '表面温度'), 1)],
    weakness: b('being smiled at', '被人笑着看'), resistance: b('the cold', '寒冷'), retreat: 2,
  },
  'liu-xueyi:Court Menace': {
    thirst: 190, evolves: b('Junior Official', '七品小官'), dex: b('Ht: one step above the throne · Wt: the whole court', '身高：比龙椅高一步 · 体重：整个朝堂'),
    moves: [move(1, b('One Look', '一个眼神'), b('the whole court goes silent.', '满朝文武噤声。'), '60'),
      move(3, b('Long Game', '下一盘大棋'), b('you lose in three episodes. you don’t know yet.', '三集后你才知道自己输了。'), '150')],
    stats: [stat(b('Scheming', '谋略'), 5), stat(b('Dark green robes', '深绿官袍'), 4), stat(b('Pause before speaking', '开口前的停顿'), 5), stat(b('Mercy', '心软'), 1)],
    weakness: b('one honest person', '一个老实人'), resistance: b('impeachment', '弹劾'), retreat: 3,
  },
  'liu-xueyi:Polished Danger': {
    thirst: 170, evolves: b('Mild-Mannered Scholar', '斯文书生'), dex: b('Ht: tall, in glasses · Wt: extremely polite', '身高：戴眼镜的高 · 体重：极其礼貌'),
    moves: [move(1, b('Adjusts Glasses', '推眼镜'), b('flip a coin. if heads, you forget your question.', '抛硬币，正面你就忘了要问什么。'), '50'),
      move(3, b('Polite Threat', '礼貌威胁'), b('says “please.” it is not a request.', '他说“请”，但不是请求。'), '130')],
    stats: [stat(b('Glasses push', '推眼镜'), 5), stat(b('Tailored suit', '西装剪裁'), 5), stat(b('Courtesy', '礼貌'), 5), stat(b('Actual safety', '实际安全性'), 1)],
    weakness: b('fogged-up lenses', '镜片起雾'), resistance: b('raised voices', '大声说话'), retreat: 2,
  },
  'liu-xueyi:Professionally Devastated': {
    thirst: 170, evolves: b('Background Scholar', '背景书生'), dex: b('Ht: tall enough to cry on · Wt: 3 tragic backstories', '身高：刚好可以靠着哭 · 体重：三段悲惨身世'),
    moves: [move(1, b('Single Tear', '一滴泪'), b('flip a coin. if heads, you cry too.', '抛硬币，正面你也哭。'), '70'),
      move(3, b('Beautiful Suffering', '破碎美学'), b('+20 damage for every episode he’s sad.', '他每虐一集，伤害 +20。'), '120+')],
    stats: [stat(b('Single-tear accuracy', '落泪精准度'), 5), stat(b('Brooding', '忧郁'), 5), stat(b('Robe flow', '衣袂飘飘'), 4), stat(b('Will ruin your week', '毁掉你一周'), 5)],
    weakness: b('happiness', '快乐'), resistance: b('plot armor', '主角光环'), retreat: 2,
  },

  // ── Song Weilong ──
  'song-weilong:First Love Filter': {
    thirst: 150, evolves: b('Seatmate', '同桌'), dex: b('Ht: summer · Wt: one white shirt', '身高：夏天 · 体重：一件白衬衫'),
    moves: [move(1, b('Eye Contact (Failed)', '对视失败'), b('you both look away. you both lose.', '你们同时移开视线，双双败北。'), '40'),
      move(2, b('Summer Breeze', '夏日微风'), b('white shirt in the wind. instant nostalgia.', '白衬衫被风吹起，瞬间回忆杀。'), '110')],
    stats: [stat(b('White shirt', '白衬衫'), 5), stat(b('Shy smile', '害羞笑'), 5), stat(b('Nostalgia', '回忆感'), 5), stat(b('Courage to confess', '表白勇气'), 1)],
    weakness: b('graduation', '毕业'), resistance: b('homework', '作业'), retreat: 1,
  },
  'song-weilong:Campus Heartthrob': {
    thirst: 160, evolves: b('Benchwarmer', '替补队员'), dex: b('Ht: three-pointer · Wt: the whole bleachers', '身高：三分线 · 体重：整个看台'),
    moves: [move(1, b('Turns Around', '回头'), b('the whole field goes slow-motion.', '全场进入慢动作。'), '50'),
      move(3, b('Buzzer Beater', '绝杀'), b('scores. looks at the stands. you’re done.', '进球，看向看台，你没了。'), '130')],
    stats: [stat(b('Slow-motion entrance', '慢动作登场'), 5), stat(b('School uniform', '校服'), 5), stat(b('Basketball form', '投篮姿势'), 4), stat(b('Knows he’s famous', '自知人气'), 2)],
    weakness: b('pop quizzes', '随堂测验'), resistance: b('PE class', '体育课'), retreat: 1,
  },
  'song-weilong:Cold-Face Puppy': {
    thirst: 150, evolves: b('Stray Kitten', '流浪小猫'), dex: b('Ht: unapproachable · Wt: secretly soft', '身高：生人勿近 · 体重：其实很软'),
    moves: [move(1, b('Cold Shoulder', '冷脸'), b('pretends not to notice. noticed everything.', '假装没看到，其实全看到了。'), '40'),
      move(2, b('Easily Won Over', '很好哄'), b('one snack and the ice melts.', '一包零食，冰山融化。'), '120')],
    stats: [stat(b('Cold face', '冷脸'), 5), stat(b('Actually soft', '其实很软'), 5), stat(b('Pouting', '委屈'), 4), stat(b('Hard to coax', '难哄程度'), 1)],
    weakness: b('head pats', '摸头'), resistance: b('first impressions', '第一印象'), retreat: 1,
  },
  'song-weilong:Domestic Boyfriend': {
    thirst: 160, evolves: b('Roommate', '室友'), dex: b('Ht: couch-height · Wt: your secret phone folder', '身高：沙发高度 · 体重：你手机里的私藏'),
    moves: [move(1, b('Just Sits There', '随便一坐'), b('that’s it. that’s the attack.', '就这样。这就是攻击。'), '60'),
      move(2, b('Made You Breakfast', '给你做了早饭'), b('heals you 50. damages your standards 200.', '回血 50，择偶标准受损 200。'), '120')],
    stats: [stat(b('Cozy sweater', '居家毛衣'), 5), stat(b('Candid quality', '随拍质感'), 5), stat(b('Soft voice', '温柔声线'), 4), stat(b('Leaves the house', '出门意愿'), 1)],
    weakness: b('alarm clocks', '闹钟'), resistance: b('chores', '家务'), retreat: 1,
  },

  // ── Zhang Linghe ──
  "zhang-linghe:If you're a doctor, I'm dying": {
    thirst: 180, evolves: b('Intern', '实习医生'), dex: b('Ht: white coat · Wt: one prognosis (poor)', '身高：白大褂 · 体重：预后不良'),
    moves: [move(1, b('Checks Your Pulse', '把脉'), b('your heart rate goes up. diagnosis: him.', '心率飙升。诊断：是他。'), '60'),
      move(3, b('Bedside Manner', '温柔问诊'), b('you schedule five more appointments.', '你又挂了五个号。'), '140')],
    stats: [stat(b('White coat', '白大褂'), 5), stat(b('Calm voice', '冷静声线'), 5), stat(b('Handwriting', '字迹'), 2), stat(b('Danger to your health', '危害健康'), 5)],
    weakness: b('a long shift', '连轴转'), resistance: b('panicking', '慌乱'), retreat: 2,
  },
  'zhang-linghe:No misunderstanding, just mortality': {
    thirst: 170, evolves: b('Mortal Wanderer', '凡间游子'), dex: b('Ht: four seas · Wt: one honest heart', '身高：四海 · 体重：一颗真心'),
    moves: [move(2, b('Says It Plainly', '有话直说'), b('no misunderstanding. you are not ready.', '毫无误会。你还没准备好。'), '80'),
      move(3, b('Mortal Stakes', '凡人之躯'), b('love isn’t stupid here. that’s what hurts.', '爱得清醒，才最疼。'), '130')],
    stats: [stat(b('Communication', '沟通能力'), 5), stat(b('Sincerity', '真诚'), 5), stat(b('Robes in the wind', '风中衣袂'), 4), stat(b('Plot-convenient silence', '狗血沉默'), 1)],
    weakness: b('time', '时间'), resistance: b('misunderstandings', '误会'), retreat: 2,
  },
  'zhang-linghe:Investigation compromised': {
    thirst: 170, evolves: b('Junior Constable', '小捕快'), dex: b('Ht: crime scene · Wt: zero solved cases', '身高：案发现场 · 体重：零破案'),
    moves: [move(1, b('Examines the Clue', '查看线索'), b('everyone examines him instead.', '大家都在看他。'), '50'),
      move(3, b('Case Closed (Not)', '结案（没有）'), b('the case stays unsolved. no one minds.', '案子没破，但没人在意。'), '130')],
    stats: [stat(b('Detective pose', '探案姿势'), 5), stat(b('Distraction factor', '分散注意力'), 5), stat(b('Cases solved', '破案率'), 1), stat(b('Iconic scenes', '名场面'), 4)],
    weakness: b('actual evidence', '真实证据'), resistance: b('suspicion', '嫌疑'), retreat: 2,
  },
  'zhang-linghe:Jade-Faced Calamity': {
    thirst: 190, evolves: b('Second Lead', '男二'), dex: b('Ht: unfairly tall · Wt: all of your attention', '身高：高得犯规 · 体重：你全部的注意力'),
    moves: [move(2, b('Polished Glance', '玉色一瞥'), b('looks up from one scroll. the court forgets the plot.', '从书卷上抬眼，满朝忘了剧情。'), '60'),
      move(3, b('Natural Disaster', '天灾'), b('discard your plans, your sleep & your watchlist.', '弃掉你的计划、睡眠和片单。'), '150')],
    stats: [stat(b('Longing stare', '深情凝视'), 5), stat(b('Jawline', '下颌线'), 5), stat(b('Hair ornament drama', '发冠戏份'), 4), stat(b('Danger to your sleep', '危害睡眠'), 5)],
    weakness: b('being told no', '被拒绝'), resistance: b('consequences', '后果'), retreat: 3,
  },
  'zhang-linghe:Second lead, first wound': {
    thirst: 180, evolves: b('Loyal Friend', '好兄弟'), dex: b('Ht: noble · Wt: unrequited', '身高：君子之风 · 体重：求而不得'),
    moves: [move(1, b('Steps Aside', '默默退出'), b('wishes them well. means it. ouch.', '真心祝福，你更痛了。'), '70'),
      move(3, b('First Wound', '第一道伤'), b('you switch ships mid-episode.', '你中途换了 CP。'), '140')],
    stats: [stat(b('Nobility', '君子之风'), 5), stat(b('Quiet devotion', '默默守护'), 5), stat(b('Screen time', '戏份'), 3), stat(b('Gets the girl', '抱得美人归'), 1)],
    weakness: b('the main lead', '男主'), resistance: b('jealousy', '嫉妒'), retreat: 1,
  },

  // ── Ao Ruipeng ──
  'ao-ruipeng:Prince Charming left unattended': {
    thirst: 160, evolves: b('Unsupervised Prince', '没人管的小王子'), dex: b('Ht: princely · Wt: one (1) bouquet', '身高：王子 · 体重：一束花'),
    moves: [move(1, b('Unsupervised Sword', '无人看管的剑'), b('swings with total confidence. accuracy not guaranteed.', '自信挥剑，准头不保证。'), '50'),
      move(3, b('Royal Smirk', '王子坏笑'), b('your defenses stay down all season.', '你的防御整季清零。'), '130')],
    stats: [stat(b('Smirk', '坏笑'), 5), stat(b('Sword confidence', '拿剑自信'), 5), stat(b('Needs supervision', '需要看管'), 5), stat(b('Princely manners', '王子礼仪'), 3)],
    weakness: b('adult supervision', '大人看管'), resistance: b('responsibility', '责任'), retreat: 1,
  },
  'ao-ruipeng:Soft face, quest behavior': {
    thirst: 160, evolves: b('Village Boy', '村口少年'), dex: b('Ht: gentle · Wt: one side quest', '身高：温柔 · 体重：一个支线任务'),
    moves: [move(1, b('Gentle Smile', '温柔一笑'), b('you agree to the quest before reading it.', '你没看任务就接了。'), '50'),
      move(2, b('Off the Map', '跑出地图'), b('he looked gentle. that’s how the trouble got in.', '看着温柔，麻烦就是这么来的。'), '120')],
    stats: [stat(b('Soft face', '温柔脸'), 5), stat(b('Adventure drive', '冒险心'), 5), stat(b('Sense of direction', '方向感'), 2), stat(b('Trouble magnet', '麻烦体质'), 4)],
    weakness: b('maps', '地图'), resistance: b('danger', '危险'), retreat: 1,
  },
  'ao-ruipeng:Baby xianxia menace': {
    thirst: 150, evolves: b('Sect Mascot', '门派吉祥物'), dex: b('Ht: very young immortal · Wt: one complaint file', '身高：年幼仙人 · 体重：一份投诉档案'),
    moves: [move(1, b('Borrowed Artifact', '借来的法宝'), b('he borrowed it. no one said yes.', '他借的。没人同意。'), '50'),
      move(2, b('Celestial HR Incident', '天庭人事事故'), b('the heavens open a ticket. he is fine.', '天庭开了工单，他毫发无伤。'), '120')],
    stats: [stat(b('Mischief', '捣蛋'), 5), stat(b('Spell accuracy', '法术准头'), 2), stat(b('Cute escape', '卖萌脱身'), 5), stat(b('Elders’ patience', '长老耐心'), 1)],
    weakness: b('sect rules', '门规'), resistance: b('punishment', '惩罚'), retreat: 1,
  },
  'ao-ruipeng:Sunshine prince, bad decisions': {
    thirst: 160, evolves: b('Golden Retriever', '金毛'), dex: b('Ht: sunny · Wt: zero second thoughts', '身高：阳光 · 体重：零犹豫'),
    moves: [move(1, b('Smile First', '先笑为敬'), b('the smile arrives before the consequences.', '笑容先到，后果后到。'), '60'),
      move(3, b('Bad Idea, Great Hair', '馊主意好发型'), b('it goes wrong. he still looks perfect.', '事情搞砸了，他依旧完美。'), '120')],
    stats: [stat(b('Sunshine', '阳光'), 5), stat(b('Hair', '发型'), 5), stat(b('Decision making', '决策能力'), 1), stat(b('Charm save', '靠脸脱险'), 5)],
    weakness: b('thinking ahead', '提前思考'), resistance: b('regret', '后悔'), retreat: 1,
  },

  // ── Ding Yuxi ──
  'ding-yuxi:The reaction gif is sentient': {
    thirst: 160, evolves: b('Meme Template', '表情包模板'), dex: b('Ht: three seconds early · Wt: one iconic face', '身高：提前三秒 · 体重：一张名场面脸'),
    moves: [move(1, b('Face First', '脸先入场'), b('his face reacts before the plot happens.', '剧情还没到，他的脸先到了。'), '60'),
      move(2, b('Saved to Camera Roll', '已存相册'), b('you will use this in a group chat tonight.', '今晚就会出现在你的群聊里。'), '110')],
    stats: [stat(b('Expressiveness', '表情丰富'), 5), stat(b('Meme potential', '表情包潜力'), 5), stat(b('Comic timing', '喜剧节奏'), 5), stat(b('Poker face', '面无表情'), 1)],
    weakness: b('a still camera', '固定机位'), resistance: b('awkward silence', '尴尬沉默'), retreat: 1,
  },
  'ding-yuxi:Rom-com assassin': {
    thirst: 170, evolves: b('Polite Stranger', '礼貌路人'), dex: b('Ht: meet-cute · Wt: one fatal smile', '身高：浪漫邂逅 · 体重：一个致命微笑'),
    moves: [move(1, b('Polite Smile', '礼貌微笑'), b('the genre collapses.', '类型片当场崩塌。'), '60'),
      move(3, b('Sweet Ending', '甜蜜暴击'), b('100% sugar. your dentist is worried.', '百分百糖分，牙医很担心。'), '140')],
    stats: [stat(b('Sweetness', '甜度'), 5), stat(b('Charm', '魅力'), 5), stat(b('Hidden menace', '暗藏杀机'), 4), stat(b('Subtlety', '低调'), 2)],
    weakness: b('a second-act breakup', '第二幕分手'), resistance: b('cringe', '尴尬'), retreat: 2,
  },
  'ding-yuxi:Softboy with a knife in the dialogue': {
    thirst: 170, evolves: b('Gentle Tutor', '温柔先生'), dex: b('Ht: soft-spoken · Wt: one sharp line', '身高：轻声细语 · 体重：一句狠话'),
    moves: [move(1, b('Gentle Delivery', '轻声细语'), b('says it softly. lands like a sword.', '说得很轻，落下像剑。'), '60'),
      move(3, b('Lethal Timing', '致命时机'), b('pauses. smiles. ends the argument.', '停顿，微笑，吵赢了。'), '140')],
    stats: [stat(b('Soft voice', '温柔嗓音'), 5), stat(b('Sharp lines', '台词杀伤力'), 5), stat(b('Fox smile', '狐狸笑'), 5), stat(b('Raises voice', '提高音量'), 1)],
    weakness: b('being out-talked', '被说赢'), resistance: b('shouting', '吼叫'), retreat: 2,
  },
  'ding-yuxi:Costume drama emotional support menace': {
    thirst: 170, evolves: b('Palace Attendant', '宫中侍从'), dex: b('Ht: ancient robes · Wt: modern acting choices', '身高：古装长袍 · 体重：现代表演选择'),
    moves: [move(2, b('Emotional Support', '情绪价值'), b('holds your hand through the sad episode.', '虐的那集他陪你一起过。'), '80'),
      move(3, b('Bold Acting Choice', '大胆的表演'), b('no one expected that line read. iconic.', '没人想到这样念台词，封神。'), '130')],
    stats: [stat(b('Robes', '古装造型'), 5), stat(b('Acting choices', '表演张力'), 5), stat(b('Comfort level', '治愈力'), 4), stat(b('Historical accuracy', '历史考据'), 2)],
    weakness: b('directors', '导演'), resistance: b('heartbreak', '心碎'), retreat: 2,
  },

  // ── Dylan Wang ──
  'dylan-wang:Demon lord broke the algorithm': {
    thirst: 200, evolves: b('Minor Demon', '小妖'), dex: b('Ht: three realms · Wt: one black robe', '身高：三界 · 体重：一袭黑袍'),
    moves: [move(2, b('Black Robe', '一袭黑袍'), b('the search results start screaming.', '搜索结果开始尖叫。'), '90'),
      move(3, b('Realm-Breaking Gaze', '破界一眼'), b('the algorithm submits. so do you.', '算法臣服，你也是。'), '160')],
    stats: [stat(b('Demonic aura', '魔气'), 5), stat(b('Black robe', '黑袍'), 5), stat(b('Search dominance', '搜索霸屏'), 5), stat(b('Mercy', '仁慈'), 1)],
    weakness: b('a fairy who doesn’t back down', '不退让的小仙女'), resistance: b('heavenly law', '天规'), retreat: 3,
  },
  'dylan-wang:High-volume face economy': {
    thirst: 190, evolves: b('Magazine Rookie', '杂志新人'), dex: b('Ht: cover star · Wt: too many results', '身高：封面 · 体重：结果太多'),
    moves: [move(1, b('Another Cover', '又一个封面'), b('there were too many results. all correct.', '结果太多，张张都对。'), '60'),
      move(3, b('Market Flood', '刷屏'), b('your feed is now 90% him.', '你的首页九成都是他。'), '140')],
    stats: [stat(b('Photoshoot output', '大片产量'), 5), stat(b('Fashion', '时尚'), 5), stat(b('Bad photos', '废片'), 1), stat(b('Scroll stopping', '让人停下滑动'), 5)],
    weakness: b('storage space', '手机内存'), resistance: b('bad lighting', '烂光线'), retreat: 2,
  },
  'dylan-wang:Meteor Garden collateral damage': {
    thirst: 180, evolves: b('F4 Hopeful', 'F4 预备役'), dex: b('Ht: school uniform · Wt: one red card', '身高：校服 · 体重：一张红牌'),
    moves: [move(1, b('Uniform Activated', '校服启动'), b('the school uniform did what it came to do.', '校服完成了它的使命。'), '60'),
      move(3, b('Rich Boy Pout', '大少爷嘟嘴'), b('you remember 2018 like it was yesterday.', '2018 年仿佛就在昨天。'), '130')],
    stats: [stat(b('Uniform fit', '校服合身度'), 5), stat(b('Hair volume', '发量'), 5), stat(b('Nostalgia', '回忆杀'), 5), stat(b('Emotional maturity', '情商'), 2)],
    weakness: b('being ignored', '被无视'), resistance: b('school rules', '校规'), retreat: 2,
  },
  'dylan-wang:Variety chaos with cheekbones': {
    thirst: 180, evolves: b('Variety Guest', '综艺嘉宾'), dex: b('Ht: center frame · Wt: the camera’s neutrality', '身高：C 位 · 体重：镜头的中立'),
    moves: [move(1, b('Enters the Room', '进门'), b('the camera stops pretending to be neutral.', '镜头放弃了中立。'), '60'),
      move(2, b('Unscripted Chaos', '临场发挥'), b('no one knows what happens next. not even him.', '没人知道接下来会怎样，包括他。'), '120')],
    stats: [stat(b('Cheekbones', '颧骨'), 5), stat(b('Chaos', '混乱值'), 5), stat(b('Laugh', '笑声'), 5), stat(b('Following the script', '按台本走'), 1)],
    weakness: b('watermelons', '西瓜'), resistance: b('embarrassment', '尴尬'), retreat: 1,
  },

  // ── Riley Wang ──
  'riley-wang:Dream logic, real problem': {
    thirst: 160, evolves: b('Sleepwalker', '梦游者'), dex: b('Ht: sideways plot · Wt: the correct answer', '身高：歪掉的剧情 · 体重：正确答案'),
    moves: [move(1, b('Plot Bends', '剧情转弯'), b('the plot goes sideways. he stays correct.', '剧情跑偏，他依旧正确。'), '50'),
      move(2, b('Lucid Glance', '清醒一眼'), b('you wake up and still think about it.', '醒来还在想。'), '110')],
    stats: [stat(b('Dreamy vibe', '梦幻感'), 5), stat(b('Calm in chaos', '乱中不惊'), 4), stat(b('Logic', '逻辑'), 2), stat(b('Correct answer energy', '正确答案感'), 5)],
    weakness: b('alarm clocks', '闹钟'), resistance: b('plot holes', '剧情漏洞'), retreat: 1,
  },
  'riley-wang:The search engine owes him an apology': {
    thirst: 150, evolves: b('Hidden Result', '隐藏结果'), dex: b('Ht: page 3 of results · Wt: one apology owed', '身高：搜索第三页 · 体重：欠他一个道歉'),
    moves: [move(1, b('Page Three', '第三页'), b('worth the scroll every single time.', '每次翻到都值得。'), '50'),
      move(2, b('Finally Found', '终于找到'), b('this should not have been this hard.', '本不该这么难找。'), '110')],
    stats: [stat(b('Handsome', '帅'), 5), stat(b('Findability', '好找程度'), 1), stat(b('Patience required', '所需耐心'), 4), stat(b('Worth it', '值得'), 5)],
    weakness: b('name confusion', '同名混淆'), resistance: b('the algorithm', '算法'), retreat: 2,
  },
  'riley-wang:Modern drama hidden gem': {
    thirst: 150, evolves: b('Background Coworker', '背景同事'), dex: b('Ht: quietly handsome · Wt: under-indexed', '身高：安静地帅 · 体重：被低估'),
    moves: [move(1, b('Quiet Handsome', '安静地帅'), b('no announcement. just correct.', '不声张，就是对。'), '50'),
      move(2, b('Hidden Gem', '宝藏'), b('you tell three friends. they all ask who.', '你安利给三个朋友，都问是谁。'), '110')],
    stats: [stat(b('Quiet charm', '安静魅力'), 5), stat(b('Suit fit', '西装合身'), 4), stat(b('Fame', '知名度'), 2), stat(b('Hidden gem value', '宝藏指数'), 5)],
    weakness: b('loud co-stars', '戏精搭档'), resistance: b('hype', '炒作'), retreat: 1,
  },
  'riley-wang:Cute but make it disambiguation': {
    thirst: 150, evolves: b('Name Twin', '同名路人'), dex: b('Ht: cute · Wt: three other people with his name', '身高：可爱 · 体重：三个同名的人'),
    moves: [move(1, b('Cute', '可爱'), b('the vibes are clear.', '氛围很明确。'), '50'),
      move(2, b('Wait, Which One', '等等，哪个'), b('the search results need supervision.', '搜索结果需要人看着。'), '100')],
    stats: [stat(b('Cuteness', '可爱'), 5), stat(b('Glasses', '眼镜'), 4), stat(b('Search clarity', '搜索清晰度'), 1), stat(b('Charm', '魅力'), 5)],
    weakness: b('namesakes', '同名的人'), resistance: b('confusion', '困惑'), retreat: 1,
  },
};

export function thirstCardKey(actorId: string, vibeLabelEn: string): string {
  return `${actorId}:${vibeLabelEn}`;
}

/**
 * The authored card for a vibe, or a gentle generic card built from the vibe's
 * own name so a newly added vibe still exports.
 */
export function thirstCardFor(actorId: string, vibeLabelEn: string, vibeLabel: string): ThirstCardCopy {
  const authored = THIRST_CARDS[thirstCardKey(actorId, vibeLabelEn)];
  if (authored) return authored;
  return {
    thirst: 150,
    evolves: b('Mysterious Newcomer', '神秘新人'),
    dex: b('Ht: unfairly tall · Wt: a brand-new vibe', '身高：高得犯规 · 体重：全新氛围'),
    moves: [
      move(1, b('First Impression', '第一印象'), b('you look twice. then a third time.', '你看了两眼，又看了第三眼。'), '50'),
      move(3, b(vibeLabelEn || 'Signature Vibe', vibeLabel || '招牌氛围'), b('the whole vibe, all at once.', '全部氛围，一次给足。'), '120'),
    ],
    stats: [stat(b('Handsome', '帅'), 5), stat(b('Mystery', '神秘感'), 4), stat(b('Screen presence', '镜头感'), 5), stat(b('Danger to your sleep', '危害睡眠'), 4)],
    weakness: b('being forgotten', '被遗忘'), resistance: b('bad lighting', '烂光线'), retreat: 1,
  };
}
