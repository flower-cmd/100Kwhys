import type { Note } from '../types/note';

const now = Date.now();
const hour = 3600 * 1000;
const day = 24 * hour;

export const SAMPLE_NOTES: Note[] = [
  {
    id: 'why_sample_sky_blue',
    title: '天空為什麼是藍色的？',
    category: '自然科學',
    tags: ['光學', '大氣層', '瑞利散射'],
    status: 'solved',
    content: [
      '太陽光看起來是白色的，但其實包含了紅、橙、黃、綠、藍、靛、紫等不同波長的可見光。',
      '',
      '### 核心原因：瑞利散射（Rayleigh Scattering）',
      '- 當陽光進入地球大氣層時，會撞擊到空氣中的氮氣與氧氣分子。',
      '- 散射強度與波長的四次方成反比：**波長越短，越容易被四面八方散射**。',
      '- 藍光波長較短，被散射的程度遠高於紅光，所以從地面抬頭看整個天空，就會呈現藍色。',
      '',
      '---',
      '',
      '### 延伸思考：那為什麼紫光波長更短，天空卻不是紫色的？',
      '1. 太陽光譜中本身藍光的能量比紫光多。',
      '2. 紫光有一部分在更高層大氣就被吸收了。',
      '3. **人眼視錐細胞對藍光比紫光敏感**，加上混入少量綠光與紅光，我們的大腦會解讀成清澈的天藍色。',
      '',
      '> 黃昏時陽光斜射穿過更厚的大氣層，藍光早已在途中散射殆盡，剩下波長較長的紅光與橘光到達眼睛，因此夕陽是橘紅色的。',
    ].join('\n'),
    images: [],
    sources: [
      {
        label: '維基百科：瑞利散射',
        url: 'https://zh.wikipedia.org/wiki/瑞利散射',
      },
      {
        label: 'NASA Space Place: Why Is the Sky Blue?',
        url: 'https://spaceplace.nasa.gov/blue-sky/en/',
      },
    ],
    createdAt: now - 3 * day,
    updatedAt: now - 2 * day,
    isSample: true,
  },
  {
    id: 'why_sample_hyakki_yagyo',
    title: '日本「百鬼夜行」的由來是什麼？',
    category: '日本怪談',
    tags: ['百鬼夜行', '平安時代', '付喪神'],
    status: 'solved',
    content: [
      '「百鬼夜行」（ひゃっきやぎょう）指的並不是真的剛好一百隻鬼，而是形容**各式各樣的妖怪在深夜成群結隊於京都街道遊行**的傳說景象。',
      '',
      '### 歷史背景',
      '- 最早的文獻記載出現在平安時代的說故事集，例如《宇治拾遺物語》、《今昔物語集》。',
      '- 當時的平安京（京都）到了夜晚幾乎沒有照明，加上戰亂、瘟疫與飢荒頻繁，人們對黑夜充滿敬畏與不安，便將無法解釋的異象歸因於妖怪出沒。',
      '- 貴族間流傳著「百鬼夜行日」的禁忌，認為特定夜晚若外出撞見隊伍，必須誦念《尊勝陀羅尼》才能保命。',
      '',
      '### 視覺定型：付喪神繪卷',
      '到了室町時代，畫師土佐光信（傳）繪製了著名的《百鬼夜行繪卷》，畫中許多妖怪其實是**被丟棄超過百年的老舊器物化成的「付喪神」**（如琵琶、木魚、傘、鍋碗瓢盆），展現了日本文化中對舊物惜福與敬畏的觀念。',
    ].join('\n'),
    images: [],
    sources: [
      {
        label: '維基百科：百鬼夜行',
        url: 'https://zh.wikipedia.org/wiki/百鬼夜行',
      },
    ],
    createdAt: now - 5 * day,
    updatedAt: now - 4 * day,
    isSample: true,
  },
  {
    id: 'why_sample_thor_lightning',
    title: '北歐神話：雷神索爾與閃電的關係',
    category: '西方神話',
    tags: ['北歐神話', '雷電', '神話與自然'],
    status: 'solved',
    content: [
      '在北歐神話中，索爾（Thor）是掌管雷電、風暴與農作豐收的神祇，也是阿斯嘉特最強大的守護者。',
      '',
      '- **雷鳴的由來**：古北歐人認為天上的轟隆雷聲，是索爾駕著由兩隻魔法山羊（坦格里斯尼爾與坦格喬斯特）拉動的戰車奔馳在雲層間所發出的巨響。',
      '- **閃電的由來**：每當索爾揮舞或投擲他的矮人神器「妙爾尼爾（Mjölnir）」擊碎巨人時，空中便會劃出耀眼的閃電。',
      '- **星期四（Thursday）**：英文的 Thursday 就是源自古英文的 *Þūnresdæg*，意即「索爾之日」。',
    ].join('\n'),
    images: [],
    sources: [
      {
        label: '維基百科：索爾（北歐神話）',
        url: 'https://zh.wikipedia.org/wiki/索爾',
      },
    ],
    createdAt: now - 7 * day,
    updatedAt: now - 6 * day,
    isSample: true,
  },
  {
    id: 'why_sample_afterlife',
    title: '人死後會到什麼地方？不同文化與科學觀點整理',
    category: '哲學生死',
    tags: ['生死觀', '哲學', '文化比較'],
    status: 'pending',
    content: [
      '（待查筆記：先記下想查的方向，之後有空慢慢補齊）',
      '',
      '- 古希臘冥界（哈帝斯、阿斯福德爾草原、至福樂土）',
      '- 佛教輪迴與中陰身概念',
      '- 現代神經科學對瀕死體驗（NDE）的研究假說',
    ].join('\n'),
    images: [],
    sources: [],
    createdAt: now - 1 * hour,
    updatedAt: now - 1 * hour,
    isSample: true,
  },
];
