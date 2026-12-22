// 主人公の種類（キャラクター）と、山を下りたあとの成長（お金・能力・装備）
// 数字はゲームとしての目安。性別・年齢・体重・身長・暮らしぶりを掛け合わせて、体の強さや得意なことを決める
import { clamp } from './noise.ts';
import type { Fitness } from './body.ts';
import { applyCareer, careerFromOld, type CareerSave } from './career.ts';
import { normalizeZukan, type ZukanSave } from './zukan.ts';
import { normalizeSouvenirs, type SouvenirSave } from './souvenir.ts';
import { emptyLocker, type Locker } from './wardrobe.ts';

export type Skill =
  | 'cook' // 料理がうまい：ごはんの元気が多い
  | 'survival' // 野営に慣れている：ビバークで寒くない
  | 'forecast' // 天気が読める：崩れる前に知らせる
  | 'navi' // 地図が読める：道に迷わない
  | 'veteran' // 山に慣れている：休むと早く回復
  | 'magic' // 手品：すれ違う人や仲間を元気にする
  | 'rich' // お金持ち：軽くて良い道具
  | 'baby' // 赤ちゃんを背負っている
  | 'gentle' // 急いではいけない（妊娠中など）
  | 'kid' // 小さな子：すれ違う人がおやつをくれる。ビールでなくジュース
  | 'stream' // 配信者：山頂と写真で投げ銭（お金）と応援（元気）
  | 'ultra' // トレラン：平らな所と下りは走る
  | 'giant' // 大きな体：ハシゴ・鎖場がきゅうくつ
  | 'naked' // 服を着ない：雨と風はじかにこたえる。すれ違う人が二度見する
  | 'porter' // 歩荷：小屋に荷を届けて運び賃
  | 'gorilla' // ゴリラ：岩場・鎖・ハシゴが大得意。地図は読めない
  | 'bear'; // クマ：四つ足。小屋は使えない。ほかのクマに襲われない

export const SKILL_LABEL: Record<Skill, string> = {
  cook: '料理上手（ごはんの元気 1.4 倍）',
  survival: '野営に慣れている（ビバークが暖かい）',
  forecast: '天気が読める（崩れる前にわかる）',
  navi: '地図が読める（道迷いしにくい）',
  veteran: '山慣れ（休むと早く回復・高山病になりにくい）',
  magic: '手品（仲間とすれ違う人を元気にする）',
  rich: '良い道具（持ち物が 2 割軽い）',
  baby: '赤ちゃんを背負う（+9 kg・ご機嫌に左右される）',
  gentle: '急げない（息が上がらないペースに抑える）',
  kid: '小 1（すれ違う人がおやつをくれる・ジュースを飲む）',
  stream: '配信中（山頂と写真で投げ銭と応援コメント）',
  ultra: '走って登る（平らな所と下りを走る・荷物は少しだけ）',
  giant: '大きな体（たくさん背負えて寒さに強いが、ハシゴ・鎖場はきゅうくつ）',
  naked: 'ふんどし一丁（鍛えた肌で寒さに強いが、雨と風はじかにこたえる）',
  porter: '歩荷（小屋に荷を届けると運び賃）',
  gorilla: 'ゴリラ（岩場・鎖・ハシゴは大得意・地図は読めない）',
  bear: 'クマ（四つ足で速い・小屋は使えない・クマに襲われない）',
};

/** かぶり物：なし・ヘルメット・ニット帽・キャップ・つば広の帽子・シルクハット・手ぬぐい */
export type HeadKind = 'none' | 'helmet' | 'knit' | 'cap' | 'brim' | 'tophat' | 'towel';
/** 髪型：短い・坊主・肩まで・ポニーテール・おだんご・ぼさぼさ・はげ */
export type HairKind = 'short' | 'buzz' | 'long' | 'pony' | 'bun' | 'messy' | 'bald';

export interface CharaLook {
  jacket: number;
  /** 上着の肩の切り替え・袖口の色 */
  accent: number;
  pants: number;
  pack: number;
  hat: number;
  head: HeadKind;
  skin: number;
  hair: HairKind;
  hairColor: number;
  /** 1 めがね・2 サングラス */
  glasses?: 1 | 2;
  /** 1 口ひげ・2 短いあごひげ */
  beard?: 1 | 2;
  gloves?: number;
  boots?: number;
  shorts?: boolean;
  shortSleeve?: boolean;
  coat?: boolean;
  bowtie?: boolean;
  muscle?: number;
}

export interface CharaDef {
  id: string;
  name: string;
  /** 一言の説明 */
  catch: string;
  desc: string;
  icon: string;
  sex: '男性' | '女性' | 'オス';
  age: number;
  heightCm: number;
  weightKg: number;
  /** 最初の所持金（円） */
  money: number;
  fit: Fitness;
  skills: Skill[];
  look: CharaLook;
  /** 解放の条件（クリア回数）。なければ最初から選べる */
  unlockClears?: number;
  /** 最初からけがをしている（1 骨折・未処置 / 2 固定済み） */
  injury?: 0 | 1 | 2;
}

const F = (label: string, maxW: number, fatigueKJ: number, hrRest: number, hrMax: number, o: Partial<Fitness> = {}): Fitness =>
  ({ label, maxW, fatigueKJ, hrRest, hrMax, ...o });

export const CHARAS: CharaDef[] = [
  {
    id: 'salaryman', name: 'ふつうの会社員', icon: '👔', catch: '平日は机、週末は山',
    desc: '体力も荷物もお金もほどほど。基準になる人',
    sex: '男性', age: 34, heightCm: 172, weightKg: 68, money: 40000,
    fit: F('ふつう', 930, 185, 66, 184, { bodyKg: 68 }),
    skills: [],
    look: { jacket: 0x2f6fd0, accent: 0x1c2f55, pants: 0x3a3f4a, pack: 0x2d6b3c, hat: 0x2b2f38, head: 'cap', skin: 0xe0b48c, hair: 'short', hairColor: 0x17120e, glasses: 1, boots: 0x6a4a32 },
  },
  {
    id: 'cook', name: '元自衛隊員の料理人', icon: '🍳', catch: '重い荷物と野営はおまかせ',
    desc: '背負う力と寒さへの強さは一番。山ごはんで元気が大きく戻る。少し重い体で登りは並',
    sex: '男性', age: 41, heightCm: 178, weightKg: 80, money: 50000,
    fit: F('鍛えている', 1150, 250, 56, 178, { bodyKg: 80, loadMul: 0.72, maxPackKg: 35, coldMul: 0.85, mentalMul: 0.8, foodMul: 1.4 }),
    skills: ['cook', 'survival'],
    look: { jacket: 0x5b6b3a, accent: 0x353d22, pants: 0x4a4a3c, pack: 0x3d4a2c, hat: 0xf2f0ea, head: 'towel', skin: 0xc89870, hair: 'buzz', hairColor: 0x15110d, beard: 1, boots: 0x2e2620, muscle: 0.5 },
  },
  {
    id: 'runner', name: '貧乏なトレイルランナー', icon: '🏃‍♀️', catch: '速い・軽い・お金がない',
    desc: '軽い体で登りも速く、疲れにくい。重い荷物は苦手で、寒さに弱い。所持金がほとんどないので小屋泊は厳しい',
    sex: '女性', age: 27, heightCm: 160, weightKg: 48, money: 6000,
    fit: F('健脚（速い）', 960, 235, 48, 190, { bodyKg: 48, speedMul: 1.12, loadMul: 1.3, maxPackKg: 16, coldMul: 1.2 }),
    skills: [],
    look: { jacket: 0xe0405a, accent: 0x2a2a34, pants: 0x222630, pack: 0x30c0c8, hat: 0xffffff, head: 'cap', skin: 0xe8c09a, hair: 'pony', hairColor: 0x2a1a12, glasses: 2, boots: 0xd8dce0, shorts: true, shortSleeve: true },
  },
  {
    id: 'lifter', name: 'パワーだけの重量挙げ選手', icon: '🏋️', catch: '荷物は軽々、でも息が続かない',
    desc: 'どんなに重い荷物も平気。体が重いので登りで息が上がりやすく、岩場で足をとられやすい',
    sex: '男性', age: 30, heightCm: 175, weightKg: 105, money: 30000,
    fit: F('力持ち', 1120, 170, 68, 180, { bodyKg: 105, loadMul: 0.55, maxPackKg: 40, speedMul: 0.95, slipMul: 1.25, altMul: 1.2 }),
    skills: [],
    look: { jacket: 0xd06020, accent: 0x222222, pants: 0x30303a, pack: 0x202020, hat: 0x202020, head: 'none', skin: 0xd8a880, hair: 'buzz', hairColor: 0x15110d, beard: 2, boots: 0x3a3a3e, shortSleeve: true, muscle: 1 },
  },
  {
    id: 'scientist', name: '天才科学者のガリ勉', icon: '🧪', catch: '体は弱いが、頭で登る',
    desc: '体力は少なめ。天気の崩れを前もって読み、地図を読んで道に迷わない',
    sex: '男性', age: 22, heightCm: 168, weightKg: 55, money: 30000,
    fit: F('体力に自信なし', 760, 150, 74, 195, { bodyKg: 55, loadMul: 1.15, mentalMul: 0.9 }),
    skills: ['forecast', 'navi'],
    look: { jacket: 0xf0f0f0, accent: 0xb8c0c8, pants: 0x50586a, pack: 0x4060a0, hat: 0x303030, head: 'none', skin: 0xf0cca8, hair: 'messy', hairColor: 0x2a2018, glasses: 1, boots: 0x5a5e66, coat: true },
  },
  {
    id: 'rich', name: '金持ちの引きこもり', icon: '💰', catch: 'お金と最新の道具はある',
    desc: '体力も気持ちも弱いが、お金はいくらでもある。軽くて良い道具で荷物が 2 割軽い。小屋のサービスは使い放題',
    sex: '男性', age: 38, heightCm: 170, weightKg: 82, money: 300000,
    fit: F('運動不足', 720, 135, 80, 180, { bodyKg: 82, mentalMul: 1.4, coldMul: 1.05, gearKgMul: 0.8 }),
    skills: ['rich'],
    look: { jacket: 0xd4af37, accent: 0x1a1a1a, pants: 0x202024, pack: 0x8a1c2c, hat: 0xf0e8d4, head: 'brim', skin: 0xf2d0b0, hair: 'short', hairColor: 0x3a2818, glasses: 2, beard: 1, boots: 0x7a4a2a },
  },
  {
    id: 'granny', name: '元気なおばあちゃん', icon: '👵', catch: '山歴 50 年。ゆっくり、でも止まらない',
    desc: '力は弱く足も遅いが、疲れにくく、足運びが確か。高山にも慣れていて、休めばすぐ回復する。寒さには少し弱い',
    sex: '女性', age: 72, heightCm: 150, weightKg: 46, money: 60000,
    fit: F('ベテラン', 520, 220, 70, 150, { bodyKg: 46, speedMul: 0.88, loadMul: 1.2, maxPackKg: 14, slipMul: 0.7, coldMul: 1.15, altMul: 0.7, restMul: 1.6, mentalMul: 0.7 }),
    skills: ['veteran'],
    look: { jacket: 0x9a4ab0, accent: 0x5a2a70, pants: 0x505060, pack: 0xc06030, hat: 0xe8d8a0, head: 'brim', skin: 0xe0b898, hair: 'bun', hairColor: 0xc4c2be, glasses: 1, gloves: 0xf2f0ea, boots: 0x6a5a4a },
  },
  {
    id: 'magician', name: '小学生のマジシャン', icon: '🪄', catch: 'いつでも元気、荷物は小さく',
    desc: '体は小さく、荷物は重く感じ、寒さに弱い。でもめげない。手品で仲間やすれ違う人を元気にする。小屋は子ども料金',
    sex: '男性', age: 11, heightCm: 140, weightKg: 35, money: 5000,
    fit: F('子ども', 560, 130, 80, 205, { bodyKg: 35, speedMul: 0.9, loadMul: 1.5, maxPackKg: 10, coldMul: 1.3, mentalMul: 0.55, priceMul: 0.6 }),
    skills: ['magic'],
    look: { jacket: 0x202060, accent: 0xb01828, pants: 0x202020, pack: 0xf0c020, hat: 0x101010, head: 'tophat', skin: 0xf2d0b0, hair: 'short', hairColor: 0x2a1a10, boots: 0x202022, bowtie: true },
  },
  // ---- 山を下りると解放
  {
    id: 'injured', name: '先週骨折した上級者', icon: '🦯', catch: '腕は一流、足はギプス',
    desc: '技術と体力は最高だが、足を骨折して固定したまま。速く歩けない。天気も地図も読める',
    sex: '男性', age: 45, heightCm: 174, weightKg: 70, money: 80000,
    fit: F('上級者（けが）', 1250, 260, 52, 176, { bodyKg: 70, slipMul: 0.8, mentalMul: 0.8, restMul: 1.3 }),
    skills: ['navi', 'forecast', 'veteran'], injury: 2, unlockClears: 1,
    look: { jacket: 0x1c7a6a, accent: 0x0e3f37, pants: 0x303038, pack: 0x606a70, hat: 0xe8e8e4, head: 'helmet', skin: 0xd8a880, hair: 'short', hairColor: 0x4a4440, beard: 2, boots: 0x4a3a2c },
  },
  {
    id: 'papa', name: '赤ちゃんを背負ったパパ', icon: '👶', catch: '背中に 9 kg の宝物',
    desc: 'ベビーキャリアで赤ちゃんを背負う。荷物が 9 kg 増え、赤ちゃんの機嫌で気持ちが上下する。高い所では赤ちゃんがぐずりやすい',
    sex: '男性', age: 33, heightCm: 176, weightKg: 72, money: 45000,
    fit: F('ふつう', 980, 195, 62, 186, { bodyKg: 72, extraKg: 9, maxPackKg: 30 }),
    skills: ['baby'], unlockClears: 2,
    look: { jacket: 0xf08a30, accent: 0x3a4050, pants: 0x3a4050, pack: 0x7a5a9a, hat: 0x3a4050, head: 'cap', skin: 0xe0b48c, hair: 'short', hairColor: 0x17120e, beard: 2, boots: 0x6a4a32 },
  },
  {
    id: 'guide', name: '妊娠中の山岳ガイド', icon: '🤰', catch: '安定期。医師と相談して、無理せずに',
    desc: '経験と知識は一流。息が上がらないペースより速くは歩かない。重い荷物は持たない',
    sex: '女性', age: 32, heightCm: 163, weightKg: 62, money: 70000,
    fit: F('ガイド（ゆっくり）', 900, 220, 64, 182, { bodyKg: 62, loadMul: 1.4, maxPackKg: 8, altMul: 1.3, mentalMul: 0.8 }),
    skills: ['navi', 'forecast', 'veteran', 'gentle'], unlockClears: 3,
    look: { jacket: 0x40a0c0, accent: 0x1a3a50, pants: 0x404858, pack: 0x2a6a8a, hat: 0xf0f0f0, head: 'helmet', skin: 0xe8c4a0, hair: 'long', hairColor: 0x2a1810, boots: 0x5a5048 },
  },
  {
    id: 'kid', name: '小学 1 年生', icon: '🎒', catch: '黄色い帽子で、はじめての山',
    desc: '力も体力もいちばん小さく、荷物は少ししか持てない。でもすぐ元気になり、すれ違う人がおやつをくれる。小屋は子ども料金、ビールの代わりにジュース',
    sex: '男性', age: 7, heightCm: 122, weightKg: 23, money: 3000,
    fit: F('小学 1 年生', 400, 115, 86, 210, { bodyKg: 23, speedMul: 0.82, loadMul: 1.8, maxPackKg: 5, coldMul: 1.4, mentalMul: 0.5, priceMul: 0.5, restMul: 1.8, greetMul: 3 }),
    skills: ['kid'], unlockClears: 1,
    look: { jacket: 0x3aa0e0, accent: 0x1a4a80, pants: 0x30384a, pack: 0xc0182a, hat: 0xf6d21c, head: 'cap', skin: 0xf2d0b0, hair: 'short', hairColor: 0x1a120c, boots: 0xe0e0e0 },
  },
  {
    id: 'youtuber', name: '登山系 YouTuber', icon: '📹', catch: '自撮り棒で生配信しながら登る',
    desc: '体力はふつう。山頂に立つと投げ銭が入り、写真を撮ると応援のコメントで元気が出る。あいさつも得意',
    sex: '女性', age: 26, heightCm: 162, weightKg: 52, money: 20000,
    fit: F('ふつう', 880, 175, 66, 190, { bodyKg: 52, mentalMul: 0.85, greetMul: 2, photoMul: 2 }),
    skills: ['stream'], unlockClears: 2,
    look: { jacket: 0xff4f9a, accent: 0x2a2a34, pants: 0x2a2a34, pack: 0xf2f2f2, hat: 0xffffff, head: 'cap', skin: 0xf0cca8, hair: 'long', hairColor: 0x6a3a20, glasses: 2, boots: 0xf0f0f0 },
  },
  {
    id: 'ultra', name: 'トレランのガチ勢', icon: '⚡', catch: '1 日で槍・穂高をつなぐ男',
    desc: '心肺も脚も最強クラスで、平らな所と下りは走る。そのかわり荷物はベストに入るだけ。寒さに弱いので天気の急変に注意',
    sex: '男性', age: 31, heightCm: 170, weightKg: 58, money: 15000,
    fit: F('トレラン（ガチ勢）', 1200, 310, 42, 192, { bodyKg: 58, speedMul: 1.3, loadMul: 1.6, maxPackKg: 7, coldMul: 1.3, slipMul: 0.85 }),
    skills: ['ultra'], unlockClears: 3,
    look: { jacket: 0x20c060, accent: 0x111111, pants: 0x111111, pack: 0x111111, hat: 0x111111, head: 'cap', skin: 0xd8a880, hair: 'buzz', hairColor: 0x15110d, glasses: 2, boots: 0xf05020, shorts: true, shortSleeve: true },
  },
  {
    id: 'giant', name: 'でかい外国人ハイカー', icon: '🗻', catch: '身長 198 cm。北アルプスが大好き',
    desc: '大きな体で荷物をたくさん背負え、寒さにも強い。でもハシゴや鎖場はきゅうくつで遅く、小屋の布団は足がはみ出る',
    sex: '男性', age: 35, heightCm: 198, weightKg: 115, money: 60000,
    fit: F('大きくて強い', 1300, 235, 58, 182, { bodyKg: 115, loadMul: 0.6, maxPackKg: 45, coldMul: 0.7, slipMul: 1.1 }),
    skills: ['giant'], unlockClears: 4,
    look: { jacket: 0xd03030, accent: 0x202020, pants: 0x4a5a3a, pack: 0x404a58, hat: 0x2a2a2a, head: 'cap', skin: 0xf0c8a8, hair: 'short', hairColor: 0xc89040, beard: 2, boots: 0x5a4030 },
  },
  {
    id: 'naked', name: 'ふんどし一丁の裸族', icon: '🩲', catch: '服は着ない主義。鍛えた肌が自慢',
    desc: '寒さには異常に強く、気持ちも折れない。ただし雨と風はじかに体にこたえる。すれ違う人はみんな二度見する（雨具とダウンは着ずに持つだけ）',
    sex: '男性', age: 45, heightCm: 172, weightKg: 70, money: 20000,
    fit: F('鍛えている', 1050, 220, 55, 180, { bodyKg: 70, coldMul: 0.55, mentalMul: 0.6 }),
    skills: ['naked'], unlockClears: 5,
    look: { jacket: 0xf2f0ea, accent: 0xf2f0ea, pants: 0xf2f0ea, pack: 0x8a6a40, hat: 0xf2f0ea, head: 'towel', skin: 0x8a5a42, hair: 'buzz', hairColor: 0x15110d, boots: 0x2a2a2a, muscle: 1 },
  },
  {
    id: 'porter', name: '伝説の歩荷（超人）', icon: '🦾', catch: '背中に 80 kg、それでも速い',
    desc: '小屋に荷を揚げて 30 年。とんでもなく重い荷物でも平気で、足どりも確か。途中の小屋に荷を届けると運び賃がもらえる',
    sex: '男性', age: 52, heightCm: 176, weightKg: 78, money: 30000,
    fit: F('伝説の歩荷', 1450, 380, 48, 178, { bodyKg: 78, extraKg: 60, loadMul: 0.3, maxPackKg: 100, slipMul: 0.6, altMul: 0.6, coldMul: 0.8, restMul: 1.4 }),
    skills: ['porter', 'veteran'], unlockClears: 6,
    look: { jacket: 0x6a7a8a, accent: 0x303840, pants: 0x3a3a34, pack: 0x8a6a40, hat: 0xf2f0ea, head: 'towel', skin: 0xb88060, hair: 'buzz', hairColor: 0x3a3836, boots: 0x2a2a2a, muscle: 0.8 },
  },
  {
    id: 'gorilla', name: 'ゴリラ', icon: '🦍', catch: '森の賢者、北アルプスへ',
    desc: '怪力で、岩場・鎖・ハシゴは大の得意。重い荷物も平気。ただし地図は読めず、寒さは苦手。すれ違う人はびっくりする',
    sex: 'オス', age: 20, heightCm: 172, weightKg: 160, money: 10000,
    fit: F('ゴリラ', 2000, 300, 52, 170, { bodyKg: 160, loadMul: 0.35, maxPackKg: 60, coldMul: 1.25, slipMul: 0.6, rockSlipMul: 0.4, mentalMul: 0.8 }),
    skills: ['gorilla'], unlockClears: 8,
    look: { jacket: 0x1c1a1a, accent: 0x1c1a1a, pants: 0x1c1a1a, pack: 0xe0b020, hat: 0x1c1a1a, head: 'none', skin: 0x3a3634, hair: 'bald', hairColor: 0x1c1a1a, boots: 0x2a2626, muscle: 1 },
  },
  {
    id: 'bear', name: 'ツキノワグマ', icon: '🐻', catch: '山はもともと自分の家',
    desc: '四つ足で急な坂もぐんぐん登り、寒さにも強い。ほかのクマには襲われない。ただし小屋は使えず（大騒ぎになる）、すれ違う人は逃げていく',
    sex: 'オス', age: 8, heightCm: 140, weightKg: 100, money: 0,
    fit: F('クマ', 1600, 320, 50, 190, { bodyKg: 100, speedMul: 1.3, loadMul: 0.5, maxPackKg: 25, coldMul: 0.5, slipMul: 0.5, foodMul: 1.5, animalMul: 0 }),
    skills: ['bear', 'survival'], unlockClears: 10,
    look: { jacket: 0x1a1816, accent: 0x1a1816, pants: 0x1a1816, pack: 0x3a6a3a, hat: 0x1a1816, head: 'none', skin: 0x1a1816, hair: 'bald', hairColor: 0x1a1816, boots: 0x1a1816 },
  },
];

export const charaById = (id: string) => CHARAS.find((c) => c.id === id) ?? CHARAS[0];

// ---------------------------------------------------------------- 成長（山を下りたあと）

export type UpgradeId = 'heart' | 'legs' | 'back' | 'cold' | 'mind';
export const UPGRADES: { id: UpgradeId; name: string; note: string }[] = [
  { id: 'heart', name: '心肺', note: '息が上がりにくい（最大の力 +4%／段）' },
  { id: 'legs', name: '脚力', note: '疲れにくい・少し速い（+5%／段）' },
  { id: 'back', name: '背負う力', note: '荷物が軽く感じる（-5%／段、上限 +2 kg）' },
  { id: 'cold', name: '寒さ', note: '体が冷えにくい（-6%／段）' },
  { id: 'mind', name: '心', note: '気持ちが折れにくい（-8%／段）' },
];
export const UPGRADE_MAX = 5;

export type ShopId = 'ulpack' | 'shoes' | 'down' | 'battery' | 'carbon' | 'insurance';
export const SHOP: { id: ShopId; name: string; price: number; note: string }[] = [
  { id: 'ulpack', name: '軽量ザック', price: 18000, note: 'ザックの重さ -0.6 kg' },
  { id: 'shoes', name: '良い登山靴', price: 25000, note: '滑りにくい（-20%）・少し速い' },
  { id: 'down', name: '高性能ダウン', price: 30000, note: 'ダウンを着たときの暖かさ +40%' },
  { id: 'battery', name: '大容量バッテリー', price: 6000, note: 'スマートフォンの電池が長持ち（減り方 半分）' },
  { id: 'carbon', name: 'カーボンのストック', price: 12000, note: '下りの膝の負担が減る（ストックを持っているとき）' },
  { id: 'insurance', name: '山岳保険', price: 4000, note: '救助されても所持金が減らない（1 回分）' },
];

export interface CharaSave {
  money: number;
  points: number;
  up: Partial<Record<UpgradeId, number>>;
  owned: ShopId[];
  clears: number;
  trips: number;
}

export interface SaveData {
  v: 1;
  charas: Record<string, CharaSave>;
  /** 全体のクリア回数（解放に使う） */
  clears: number;
  /** コースごとのクリア回数 */
  courses: Record<string, number>;
  last?: string;
  /** 登山家の記録（レベル・勲章・スキル・コネ・登った山）。主人公を替えても引き継ぐ */
  career?: CareerSave;
  /** 身につける物・害獣対策の持ち物（みんなで使う） */
  locker?: Locker;
  /** 図鑑（山・鳥・けもの・木・花の観察と最大記録）。古い保存データには無い */
  zukan?: ZukanSave;
  /** 小屋で買ったおみやげ */
  souvenirs?: SouvenirSave;
}

export const emptySave = (): SaveData => ({ v: 1, charas: {}, clears: 0, courses: {} });

export function careerOf(sv: SaveData): CareerSave {
  if (!sv.career) sv.career = careerFromOld(sv.clears, sv.courses);
  return sv.career;
}

export function zukanOf(sv: SaveData): ZukanSave {
  if (!sv.zukan || !sv.zukan.e) sv.zukan = normalizeZukan(sv.zukan);
  return sv.zukan;
}

/** おみやげの記録（読み込んだばかりのデータは 1 回だけ直す） */
const souvOk = new WeakSet<object>();
export function souvenirsOf(sv: SaveData): SouvenirSave {
  if (!sv.souvenirs || !souvOk.has(sv.souvenirs)) { sv.souvenirs = normalizeSouvenirs(sv.souvenirs); souvOk.add(sv.souvenirs); }
  return sv.souvenirs;
}

export function lockerOf(sv: SaveData): Locker {
  if (!sv.locker) sv.locker = emptyLocker();
  return sv.locker;
}

export function charaSave(sv: SaveData, c: CharaDef): CharaSave {
  let cs = sv.charas[c.id];
  if (!cs) { cs = { money: c.money, points: 0, up: {}, owned: [], clears: 0, trips: 0 }; sv.charas[c.id] = cs; }
  return cs;
}

export const unlocked = (sv: SaveData, c: CharaDef) => (c.unlockClears ?? 0) <= sv.clears;

/** 成長と装備（と、登山家の特殊スキル・コネ）を入れた体の数字 */
export function effectiveFitness(c: CharaDef, cs: CharaSave | null, cr: CareerSave | null = null): Fitness {
  const f: Fitness = { ...c.fit };
  const up = cs?.up ?? {};
  const L = (k: UpgradeId) => clamp(up[k] ?? 0, 0, UPGRADE_MAX);
  f.maxW *= 1 + 0.04 * L('heart');
  f.fatigueKJ *= 1 + 0.05 * L('legs');
  f.speedMul = (f.speedMul ?? 1) * (1 + 0.012 * L('legs'));
  f.loadMul = (f.loadMul ?? 1) * (1 - 0.05 * L('back'));
  f.maxPackKg = (f.maxPackKg ?? 25) + 2 * L('back');
  f.coldMul = (f.coldMul ?? 1) * (1 - 0.06 * L('cold'));
  f.mentalMul = (f.mentalMul ?? 1) * (1 - 0.08 * L('mind'));
  const owned = new Set(cs?.owned ?? []);
  if (owned.has('shoes')) { f.slipMul = (f.slipMul ?? 1) * 0.8; f.speedMul *= 1.02; }
  if (owned.has('down')) f.downMul = 1.4;
  if (owned.has('battery')) f.phoneMul = 0.5;
  if (owned.has('carbon')) f.poleDown = 0.88;
  if (owned.has('ulpack')) f.packMinus = 0.6;
  f.skills = [...c.skills];
  return applyCareer(f, cr);
}

/** 山を下りたときのごほうび */
export interface Reward {
  money: number;
  points: number;
  lines: string[];
  unlockedNow: CharaDef[];
}

const LEVEL_PAY: Record<string, [number, number]> = { 初級: [8000, 1], 中級: [16000, 2], 上級: [30000, 3] };

/**
 * 救助されたときの費用：山岳保険があれば 1 回分を使い、なければ所持金から。
 * 公的なヘリは、長野県警は費用を請求せず、岐阜県も有料化を見送っている（県の資料）。そのためヘリの代金は取らず、
 * 治療と帰りの交通、地上の捜索に民間の隊員が出たときの費用だけにする（金額はゲームの目安）
 */
export function rescueBill(cs: CharaSave, money: number, searched = false): { left: number; line: string } {
  const ins = cs.owned.indexOf('insurance');
  if (ins >= 0) { cs.owned.splice(ins, 1); return { left: money, line: '山岳保険で、治療と捜索の費用をまかなった' }; }
  const cost = Math.min(money, RESCUE_COST + (searched ? SEARCH_COST : 0));
  return { left: money - cost, line: `治療と帰りの交通費${searched ? '・地上の捜索の費用' : ''}：-${cost.toLocaleString()} 円（山岳保険に入っておくと安心）` };
}
export const RESCUE_COST = 30000;
export const SEARCH_COST = 100000;

export function rewardFor(o: { level: string; season: string; nights: number; summits: number; rescued: boolean; hazard: number }): { money: number; points: number; lines: string[] } {
  const [base, pts] = LEVEL_PAY[o.level] ?? [10000, 1];
  const lines: string[] = [];
  let money = base, points = pts;
  lines.push(`${o.level}のコース：${base.toLocaleString()} 円・能力ポイント ${pts}`);
  if (o.season === 'winter') { money *= 2; points += 2; lines.push('冬山：お金 2 倍・ポイント +2'); }
  else if (o.season === 'spring' || o.season === 'autumn') { points += 1; lines.push('残雪期・秋：ポイント +1'); }
  if (o.nights > 0) { money += 3000 * o.nights; lines.push(`山中 ${o.nights} 泊：+${(3000 * o.nights).toLocaleString()} 円`); }
  if (o.summits > 0) { money += 2000 * o.summits; lines.push(`山頂 ${o.summits} か所：+${(2000 * o.summits).toLocaleString()} 円`); }
  if (o.hazard >= 2) { points += 1; lines.push('ハプニング多め：ポイント +1'); }
  if (o.rescued) { money = Math.round(money * 0.3); points = Math.max(0, points - 1); lines.push('救助された：ごほうびは 3 割・ポイント -1'); }
  return { money: Math.round(money), points, lines };
}

/** ごほうびを記録に入れる */
export function applyReward(sv: SaveData, c: CharaDef, courseId: string | null, r: { money: number; points: number }, cleared: boolean, tripMoneyLeft: number): Reward {
  const cs = charaSave(sv, c);
  const before = CHARAS.filter((x) => unlocked(sv, x)).map((x) => x.id);
  cs.trips++;
  cs.money = Math.max(0, Math.round(tripMoneyLeft)) + r.money;
  cs.points += r.points;
  if (cleared) {
    cs.clears++;
    sv.clears++;
    if (courseId) sv.courses[courseId] = (sv.courses[courseId] ?? 0) + 1;
  }
  const unlockedNow = CHARAS.filter((x) => unlocked(sv, x) && !before.includes(x.id));
  return { money: r.money, points: r.points, lines: [], unlockedNow };
}

export function buyUpgrade(sv: SaveData, c: CharaDef, id: UpgradeId): boolean {
  const cs = charaSave(sv, c);
  const lv = cs.up[id] ?? 0;
  if (cs.points < 1 || lv >= UPGRADE_MAX) return false;
  cs.points--;
  cs.up[id] = lv + 1;
  return true;
}

export function buyShop(sv: SaveData, c: CharaDef, id: ShopId): boolean {
  const cs = charaSave(sv, c);
  const item = SHOP.find((s) => s.id === id)!;
  if (id !== 'insurance' && cs.owned.includes(id)) return false;
  if (cs.money < item.price) return false;
  cs.money -= item.price;
  cs.owned.push(id);
  return true;
}

/** 体格の見た目（身長・体重からモデルの大きさ） */
export function bodyScale(c: CharaDef): { h: number; w: number } {
  const h = c.heightCm / 175;
  const bmi = c.weightKg / (c.heightCm / 100) ** 2;
  const w = clamp(Math.sqrt(bmi / 22), 0.85, 1.35);
  return { h, w };
}
