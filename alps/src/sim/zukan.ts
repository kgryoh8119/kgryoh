// 図鑑：山・鳥・けもの・木・花を集める。種の一覧、個体の大きさ（本物の幅の中で決める）、観察の登録、最大記録。
//
// ・数値（大きさの幅・標高・時期）の出典は data/sources/zukan.md の台帳（確かさ：verified＝出典で確かめた、estimated＝推定）。
//   北アルプス南部（槍・穂高・常念・燕の一帯）にいる・咲くかどうかも、台帳で種ごとに確かめる（region の欄）。
// ・保存は SaveData.zukan（backup.ts・cloud.ts がそのまま運ぶ）。古い保存データには無いので、読むときに空から作る。
// ・見つけ方：近くで一定時間見る（watch）か、写真に撮る（photo）。見ていない種は、図鑑では影だけ。
import type { GameState, Animal } from './state.ts';
import { F, S, heightAt, type Terrain } from './terrain.ts';
import { treesNear, hash2, type TreeKind } from './trees.ts';
import { dateText, dayOfYear, type SeasonId } from './season.ts';
import { PEAKS } from './mountains.ts';
import { say } from './log.ts';
import { clamp } from './noise.ts';

export type ZCat = 'peak' | 'bird' | 'mammal' | 'tree' | 'flower';
export const CAT_LABEL: Record<ZCat, string> = { peak: '山', bird: '鳥', mammal: 'けもの', tree: '木', flower: '花' };
export const CAT_ORDER: ZCat[] = ['peak', 'bird', 'mammal', 'tree', 'flower'];

/** 場所の種類（花・木・動物の出る所） */
export type Habitat = 'forest' | 'haimatsu' | 'meadow' | 'wet' | 'gravel' | 'rock' | 'snow' | 'trail' | 'water' | 'road';

export interface SizeSpec {
  /** 記録の名前（全長・体長・高さ・花の数） */
  label: string;
  unit: string;
  /** 本物の幅（これを超えない）と平均。sd は個体差（標準偏差） */
  min: number;
  mean: number;
  max: number;
  sd: number;
  /** 数字の確かさ */
  sure: 'verified' | 'estimated';
  /** 小数の桁 */
  digits: number;
}

export interface Species {
  id: string;
  cat: ZCat;
  name: string;
  sci?: string;
  /** 図鑑の説明（出典は台帳。数字を入れたものは台帳に根拠がある） */
  note: string;
  /** 北アルプス南部にいる・咲くか：verified＝出典で確かめた、estimated＝推定（要確認） */
  region: 'verified' | 'estimated';
  /** 見られる標高の範囲（m） */
  alt: [number, number];
  /** 見られる月（から・まで。花は咲く月） */
  months: [number, number];
  habitat: Habitat[];
  size?: SizeSpec;
  /** ゲームの中に出る動物（動くもの）か、鳴き声・飛んでいく姿だけのもの */
  ambient?: boolean;
  /** 声を聞き分けて見つける鳥（姿は出ない） */
  voice?: boolean;
  /** 花の見た目 */
  flower?: { shape: 'star5' | 'star6' | 'bell' | 'spike' | 'cluster'; color: [number, number, number]; height: number; size: number; petals: number };
  src: string[];
}

const S1 = (label: string, unit: string, min: number, mean: number, max: number, sd: number, sure: 'verified' | 'estimated', digits = 0): SizeSpec => ({ label, unit, min, mean, max, sd, sure, digits });

// 出典の略号（data/sources/zukan.md）：ENV＝環境省 中部山岳国立公園・ライチョウ、BR＝バードリサーチ ライチョウ、各種図鑑の値は「推定」
export const SPECIES: Species[] = [
  // ---- 鳥
  {
    id: 'raicho', cat: 'bird', name: 'ライチョウ', sci: 'Lagopus muta japonica', region: 'verified', alt: [2200, 3100], months: [1, 12], habitat: ['haimatsu', 'rock', 'gravel', 'meadow'],
    size: S1('全長', 'cm', 35.0, 36.9, 37.8, 0.4, 'verified', 1),
    note: '国の特別天然記念物。日本では本州中部の高い山（標高 2,200〜2,400 m 以上のハイマツ帯・岩場）にすむ。夏は茶と黒のまだら、冬は尾を除いて真っ白。足の指まで羽毛が生える。体重 425〜604 g。',
    src: ['ENV-raicho', 'BR-raicho'],
  },
  {
    id: 'hoshigarasu', cat: 'bird', name: 'ホシガラス', sci: 'Nucifraga caryocatactes', region: 'verified', alt: [1800, 3000], months: [1, 12], habitat: ['haimatsu', 'forest'], ambient: true,
    size: S1('全長', 'cm', 32, 35, 37, 1.0, 'estimated', 1),
    note: 'ハイマツの実を食べ、土に埋めてたくわえる。茶色の体に白い星のような斑点がある。（全長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-birds'],
  },
  {
    id: 'inuwashi', cat: 'bird', name: 'イヌワシ', sci: 'Aquila chrysaetos', region: 'verified', alt: [1500, 3200], months: [1, 12], habitat: ['rock', 'meadow', 'haimatsu', 'gravel'], ambient: true,
    size: S1('全長', 'cm', 75, 84, 95, 3.5, 'estimated', 0),
    note: '大きな翼で稜線の上を舞う猛禽。ライチョウを狙うこともある。（全長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-birds'],
  },
  {
    id: 'kumataka', cat: 'bird', name: 'クマタカ', sci: 'Nisaetus nipalensis', region: 'verified', alt: [900, 2400], months: [1, 12], habitat: ['forest'], ambient: true,
    size: S1('全長', 'cm', 70, 76, 85, 3.0, 'estimated', 0),
    note: '森の上を飛ぶ大きな猛禽。後頭部の短い冠羽が目印。（全長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-birds'],
  },
  {
    id: 'iwahibari', cat: 'bird', name: 'イワヒバリ', sci: 'Prunella collaris', region: 'estimated', alt: [2300, 3190], months: [5, 10], habitat: ['rock', 'gravel', 'haimatsu'], ambient: true,
    size: S1('全長', 'cm', 17, 18, 19.5, 0.5, 'estimated', 1),
    note: '高山の岩場で、ちょこちょこ歩いて虫や種を食べる。山小屋のまわりにも来る。（北アルプス南部にいるかは要確認）',
    src: ['EST-birds'],
  },
  {
    id: 'kayakuguri', cat: 'bird', name: 'カヤクグリ', sci: 'Prunella rubida', region: 'estimated', alt: [1800, 2900], months: [5, 10], habitat: ['haimatsu', 'rock'], ambient: true,
    size: S1('全長', 'cm', 13, 14, 15, 0.4, 'estimated', 1),
    note: 'ハイマツやササの茂みにすむ、地味な茶灰色の小鳥。（北アルプス南部にいるかは要確認）',
    src: ['EST-birds'],
  },
  {
    id: 'ruribitaki', cat: 'bird', name: 'ルリビタキ', sci: 'Tarsiger cyanurus', region: 'estimated', alt: [1500, 2800], months: [5, 10], habitat: ['forest', 'haimatsu'], ambient: true,
    size: S1('全長', 'cm', 13.5, 14, 15, 0.3, 'estimated', 1),
    note: 'オスは背が青く、わきがオレンジ色。亜高山帯の林で夏を過ごす。（北アルプス南部にいるかは要確認）',
    src: ['EST-birds'],
  },
  {
    id: 'meboso', cat: 'bird', name: 'メボソムシクイ', sci: 'Phylloscopus xanthodryas', region: 'estimated', alt: [1500, 2600], months: [6, 9], habitat: ['forest'], ambient: true,
    size: S1('全長', 'cm', 11.5, 12, 13, 0.3, 'estimated', 1),
    note: '夏に亜高山帯の針葉樹林で「ジュリジュリ」と鳴く、小さな渡り鳥。（北アルプス南部にいるかは要確認）',
    src: ['EST-birds'],
  },
  {
    id: 'uso', cat: 'bird', name: 'ウソ', sci: 'Pyrrhula pyrrhula', region: 'estimated', alt: [1500, 2600], months: [5, 11], habitat: ['forest', 'haimatsu'], ambient: true,
    size: S1('全長', 'cm', 14.5, 15.5, 16.5, 0.4, 'estimated', 1),
    note: 'オスは頬とのどが桃色。「フィー」と口笛のように鳴く。（北アルプス南部にいるかは要確認）',
    src: ['EST-birds'],
  },
  // ---- 声で見つける鳥（birdsong.ts）
  {
    id: 'uguisu', cat: 'bird', name: 'ウグイス', sci: 'Horornis diphone', region: 'estimated', alt: [0, 2500], months: [3, 8], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 13.5, 15, 16.5, 0.5, 'estimated', 1),
    note: '「ホーホケキョ」と鳴く。やぶの中にいて、姿はなかなか見えない。高い山では夏のさかりまで鳴く。',
    src: ['KIKI-shimane', 'EST-birds'],
  },
  {
    id: 'komadori', cat: 'bird', name: 'コマドリ', sci: 'Larvivora akahige', region: 'estimated', alt: [1200, 2500], months: [5, 8], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 13.5, 14, 15, 0.3, 'estimated', 1),
    note: '馬のいななきのような「ヒンカラカラ」という声が名前のもと。ササやぶにいて見つけにくい。',
    src: ['YK-kamikochi', 'EST-birds'],
  },
  {
    id: 'ooruri', cat: 'bird', name: 'オオルリ', sci: 'Cyanoptila cyanomelana', region: 'estimated', alt: [200, 1700], months: [4, 8], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 15.5, 16.5, 17, 0.3, 'estimated', 1),
    note: 'オスは背中がつやのある青。沢ぞいの木のてっぺんで、ゆっくりと美しく鳴く。',
    src: ['YK-kamikochi', 'EST-birds'],
  },
  {
    id: 'kibitaki', cat: 'bird', name: 'キビタキ', sci: 'Ficedula narcissina', region: 'estimated', alt: [200, 1800], months: [4, 8], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 13, 13.5, 14, 0.25, 'estimated', 1),
    note: 'オスは黄色いのどとまゆが目立つ。明るい広葉樹の森で鳴く夏鳥。',
    src: ['EST-birds'],
  },
  {
    id: 'misosazai', cat: 'bird', name: 'ミソサザイ', sci: 'Troglodytes troglodytes', region: 'estimated', alt: [500, 2500], months: [3, 8], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 10, 10.5, 11, 0.2, 'estimated', 1),
    note: '日本でいちばん小さい鳥のひとつ。沢ぞいの森で、体に似合わない大きな声で長くさえずる。',
    src: ['KIKI-shimane', 'EST-birds'],
  },
  {
    id: 'kakkou', cat: 'bird', name: 'カッコウ', sci: 'Cuculus canorus', region: 'estimated', alt: [300, 2000], months: [5, 7], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 33, 35, 36, 0.6, 'estimated', 1),
    note: '声がそのまま名前になった夏鳥。草原や明るい林に来る。ほかの鳥の巣に卵を産む。',
    src: ['NG-natsudori', 'EST-birds'],
  },
  {
    id: 'hototogisu', cat: 'bird', name: 'ホトトギス', sci: 'Cuculus poliocephalus', region: 'estimated', alt: [200, 1900], months: [5, 7], habitat: ['forest'], voice: true,
    size: S1('全長', 'cm', 26, 27.5, 29, 0.6, 'estimated', 1),
    note: '山地の林に来る夏鳥。飛びながらよく鳴き、夜にも鳴く。ウグイスの巣に卵を産む。',
    src: ['NG-natsudori', 'CN-birds', 'EST-birds'],
  },
  // ---- けもの
  {
    id: 'tsukinowa', cat: 'mammal', name: 'ツキノワグマ', sci: 'Ursus thibetanus', region: 'verified', alt: [600, 2500], months: [4, 11], habitat: ['forest', 'meadow'],
    size: S1('体長', 'cm', 110, 125, 150, 7, 'estimated', 0),
    note: '胸の白い三日月が目印。冬は穴で眠る。（体長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-mammals'],
  },
  {
    id: 'kamoshika', cat: 'mammal', name: 'ニホンカモシカ', sci: 'Capricornis crispus', region: 'verified', alt: [900, 2700], months: [1, 12], habitat: ['rock', 'forest', 'meadow'],
    size: S1('体長', 'cm', 100, 108, 112, 2.5, 'estimated', 0),
    note: '国の特別天然記念物。急な斜面や岩場にもすむ。シカの仲間ではなくウシの仲間。（体長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-mammals'],
  },
  {
    id: 'saru', cat: 'mammal', name: 'ニホンザル', sci: 'Macaca fuscata', region: 'verified', alt: [600, 2000], months: [1, 12], habitat: ['forest'],
    size: S1('体長', 'cm', 47, 55, 60, 3, 'estimated', 0),
    note: '群れで暮らす。人の食べ物をねらうことがある。（体長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-mammals'],
  },
  {
    id: 'ocojo', cat: 'mammal', name: 'オコジョ', sci: 'Mustela erminea', region: 'verified', alt: [1500, 3000], months: [1, 12], habitat: ['rock', 'haimatsu', 'gravel'], ambient: true,
    size: S1('体長', 'cm', 15, 19, 24, 1.5, 'estimated', 0),
    note: '岩の隙間をすばやく走る小さな肉食獣。冬は全身が白くなる。（体長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-mammals'],
  },
  {
    id: 'shika', cat: 'mammal', name: 'ニホンジカ', sci: 'Cervus nippon', region: 'verified', alt: [900, 2700], months: [4, 11], habitat: ['meadow', 'forest'],
    size: S1('体長', 'cm', 100, 125, 150, 8, 'estimated', 0),
    note: '高山の花を食べてしまい、増えすぎが問題になっている。（体長は図鑑の値からの推定）',
    src: ['ENV-chubu', 'EST-mammals'],
  },
  {
    id: 'inoshishi', cat: 'mammal', name: 'イノシシ', sci: 'Sus scrofa', region: 'estimated', alt: [500, 1800], months: [4, 11], habitat: ['forest'],
    size: S1('体長', 'cm', 100, 125, 150, 8, 'estimated', 0),
    note: '牙で地面を掘る。向かってきたら離れる。（標高の上限と体長は推定）',
    src: ['EST-mammals'],
  },
  // ---- 木（高さと幹の太さは、ゲームの木の高さから決める。幅は図鑑の値からの推定）
  {
    id: 'haimatsu', cat: 'tree', name: 'ハイマツ', sci: 'Pinus pumila', region: 'verified', alt: [2200, 3100], months: [1, 12], habitat: ['haimatsu'],
    size: S1('高さ', 'm', 0.3, 1.0, 3.0, 0.5, 'estimated', 1),
    note: '地面をはうように広がる松。ライチョウのすみかで、ホシガラスは実を食べる。',
    src: ['ENV-chubu', 'EST-trees'],
  },
  {
    id: 'shirabiso', cat: 'tree', name: 'シラビソ', sci: 'Abies veitchii', region: 'estimated', alt: [1500, 2500], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 3, 15, 25, 4, 'estimated', 1),
    note: '亜高山帯の針葉樹林をつくる木。（本州中部の亜高山帯。北アルプス南部の分布は要確認）',
    src: ['ENV-chubu', 'EST-trees'],
  },
  {
    id: 'oshirabiso', cat: 'tree', name: 'オオシラビソ', sci: 'Abies mariesii', region: 'estimated', alt: [1800, 2600], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 3, 12, 22, 4, 'estimated', 1),
    note: 'アオモリトドマツとも呼ばれ、枝が横に広がる。森林限界近くまで生える。（北アルプス南部の分布は要確認）',
    src: ['ENV-chubu', 'EST-trees'],
  },
  {
    id: 'komatsuga', cat: 'tree', name: 'コメツガ', sci: 'Tsuga diversifolia', region: 'estimated', alt: [1500, 2500], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 3, 12, 25, 4, 'estimated', 1),
    note: '岩の多い急な斜面に多い針葉樹。（北アルプス南部の分布は要確認）',
    src: ['EST-trees'],
  },
  {
    id: 'karamatsu', cat: 'tree', name: 'カラマツ', sci: 'Larix kaempferi', region: 'estimated', alt: [1000, 2400], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 5, 18, 30, 5, 'estimated', 1),
    note: '落葉する針葉樹。秋は金色に色づく。（北アルプス南部の分布は要確認）',
    src: ['EST-trees'],
  },
  {
    id: 'dakekanba', cat: 'tree', name: 'ダケカンバ', sci: 'Betula ermanii', region: 'estimated', alt: [1500, 2500], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 2, 10, 20, 3.5, 'estimated', 1),
    note: '白い幹の、亜高山帯の広葉樹。雪の重みで幹が曲がる。（北アルプス南部の分布は要確認）',
    src: ['ENV-chubu', 'EST-trees'],
  },
  {
    id: 'buna', cat: 'tree', name: 'ブナ', sci: 'Fagus crenata', region: 'estimated', alt: [600, 1600], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 5, 20, 30, 5, 'estimated', 1),
    note: '山地帯の広葉樹林をつくる、白っぽい幹の木。（北アルプス南部の分布は要確認）',
    src: ['ENV-chubu', 'EST-trees'],
  },
  {
    id: 'mizunara', cat: 'tree', name: 'ミズナラ', sci: 'Quercus crispula', region: 'estimated', alt: [600, 1700], months: [1, 12], habitat: ['forest'],
    size: S1('高さ', 'm', 5, 20, 35, 6, 'estimated', 1),
    note: 'どんぐりのなる、山地帯の広葉樹。（北アルプス南部の分布は要確認）',
    src: ['EST-trees'],
  },
  {
    id: 'keshoyanagi', cat: 'tree', name: 'ケショウヤナギ', sci: 'Chosenia arbutifolia', region: 'verified', alt: [1400, 1700], months: [1, 12], habitat: ['forest', 'wet'],
    size: S1('高さ', 'm', 5, 20, 30, 5, 'estimated', 1),
    note: '上高地の梓川の川原に生える、日本では珍しいヤナギ。（分布は環境省の資料。高さは推定）',
    src: ['ENV-chubu', 'EST-trees'],
  },
  // ---- 花（花の数は、ひとかたまりに咲く数。幅は推定）
  {
    id: 'chinguruma', cat: 'flower', name: 'チングルマ', sci: 'Geum pentapetalum', region: 'estimated', alt: [2100, 2900], months: [6, 8], habitat: ['wet', 'meadow'],
    size: S1('花の数', '輪', 3, 20, 60, 10, 'estimated', 0),
    note: '雪どけのあとの湿った草地に咲く、白い 5 枚の花びらの花。花が終わると、ふわふわの穂になる。',
    flower: { shape: 'star5', color: [248, 248, 240], height: 0.12, size: 0.05, petals: 5 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'hakusanichige', cat: 'flower', name: 'ハクサンイチゲ', sci: 'Anemone narcissiflora', region: 'estimated', alt: [2000, 2900], months: [7, 8], habitat: ['meadow', 'wet'],
    size: S1('花の数', '輪', 3, 12, 30, 5, 'estimated', 0),
    note: '高山の草原に咲く白い花。花びらに見えるのはがく片。',
    flower: { shape: 'star6', color: [250, 250, 246], height: 0.28, size: 0.055, petals: 6 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'kuroyuri', cat: 'flower', name: 'クロユリ', sci: 'Fritillaria camtschatcensis', region: 'estimated', alt: [1800, 2800], months: [6, 7], habitat: ['meadow', 'wet'],
    size: S1('花の数', '輪', 1, 2, 5, 1, 'estimated', 0),
    note: '暗い紫色の、うつむいて咲く花。',
    flower: { shape: 'bell', color: [70, 34, 58], height: 0.2, size: 0.035, petals: 6 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'iwagikyo', cat: 'flower', name: 'イワギキョウ', sci: 'Campanula lasiocarpa', region: 'estimated', alt: [2200, 3100], months: [7, 8], habitat: ['gravel', 'rock'],
    size: S1('花の数', '輪', 1, 3, 8, 1.5, 'estimated', 0),
    note: '稜線の砂れきの地面に咲く、青紫色の釣り鐘の形の花。',
    flower: { shape: 'bell', color: [96, 96, 200], height: 0.08, size: 0.03, petals: 5 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'iwakagami', cat: 'flower', name: 'イワカガミ', sci: 'Schizocodon soldanelloides', region: 'estimated', alt: [1500, 2900], months: [6, 8], habitat: ['rock', 'haimatsu'],
    size: S1('花の数', '輪', 2, 4, 8, 1.5, 'estimated', 0),
    note: '岩場に咲く桃色の花。花びらのふちが細かく裂けていて、葉につやがある。',
    flower: { shape: 'star5', color: [238, 132, 168], height: 0.12, size: 0.035, petals: 5 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'kobaikeiso', cat: 'flower', name: 'コバイケイソウ', sci: 'Veratrum stamineum', region: 'estimated', alt: [1500, 2700], months: [6, 8], habitat: ['wet'],
    size: S1('花の数', '輪', 200, 600, 1200, 200, 'estimated', 0),
    note: '湿った草地に大きな穂を立てる。白い小さな花が数百つく。',
    flower: { shape: 'spike', color: [236, 240, 214], height: 0.8, size: 0.07, petals: 6 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'miyamarindo', cat: 'flower', name: 'ミヤマリンドウ', sci: 'Gentiana nipponica', region: 'estimated', alt: [2000, 2900], months: [7, 9], habitat: ['meadow', 'wet'],
    size: S1('花の数', '輪', 1, 3, 10, 2, 'estimated', 0),
    note: '地面に近く咲く青紫の小さな花。晴れると開き、曇ると閉じる。',
    flower: { shape: 'bell', color: [110, 120, 210], height: 0.06, size: 0.025, petals: 5 }, src: ['ALPEN-flora', 'EST-flora'],
  },
  {
    id: 'komakusa', cat: 'flower', name: 'コマクサ', sci: 'Dicentra peregrina', region: 'verified', alt: [2300, 3000], months: [7, 8], habitat: ['gravel'],
    size: S1('花の数', '輪', 2, 5, 12, 2, 'estimated', 0),
    note: '高山植物の女王。白い砂れきの地面に咲く桃色の花。燕岳の群生が有名（環境省）。',
    flower: { shape: 'bell', color: [232, 120, 170], height: 0.1, size: 0.025, petals: 2 }, src: ['ENV-chubu', 'EST-flora'],
  },
  {
    id: 'miyamakinbai', cat: 'flower', name: 'ミヤマキンバイ', sci: 'Potentilla matsumurae', region: 'estimated', alt: [2000, 3000], months: [6, 8], habitat: ['rock', 'gravel', 'meadow'],
    size: S1('花の数', '輪', 1, 4, 10, 2, 'estimated', 0),
    note: '岩の多い所に咲く、黄色い 5 枚の花びらの花。',
    flower: { shape: 'star5', color: [244, 206, 40], height: 0.09, size: 0.03, petals: 5 }, src: ['EST-flora'],
  },
  {
    id: 'hakusanfuro', cat: 'flower', name: 'ハクサンフウロ', sci: 'Geranium yesoense', region: 'estimated', alt: [1500, 2700], months: [7, 8], habitat: ['meadow'],
    size: S1('花の数', '輪', 3, 12, 30, 5, 'estimated', 0),
    note: '草原に咲く、紫がかった桃色の花。',
    flower: { shape: 'cluster', color: [176, 120, 200], height: 0.4, size: 0.04, petals: 5 }, src: ['EST-flora'],
  },
];

export const speciesById = (id: string): Species | undefined => SPECIES.find((s) => s.id === id);
export const speciesOf = (cat: ZCat) => SPECIES.filter((s) => s.cat === cat);

/** 山も図鑑に入る（山頂に立つと登録）。日本百名山・二百名山の印つき */
export const peakEntries = () => PEAKS.map((p) => ({ id: `peak:${p.name}`, name: p.name, alt: p.alt, rank: p.rank, area: p.area, note: p.note }));

// ---------------------------------------------------------------- 大きさ

/** 本物の幅の中の値。平均のまわりに正規分布で散らばり、幅の外に出たらやり直す（大きい個体ほどまれ） */
export function rollSize(sp: SizeSpec, rng: () => number): number {
  for (let k = 0; k < 40; k++) {
    // Box-Muller
    const u = Math.max(1e-9, rng()), v = rng();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    const x = sp.mean + sp.sd * z;
    if (x >= sp.min && x <= sp.max) return roundTo(x, sp.digits);
  }
  return roundTo(sp.mean, sp.digits);
}
const roundTo = (x: number, d: number) => { const k = 10 ** d; return Math.round(x * k) / k; };

/** ライチョウの体重（g）：全長に合わせて、425〜604 g の中で決める（体重は全長の約 3 乗に比例させる。ばらつきは推定） */
export function raichoWeight(sizeCm: number, rng: () => number): number {
  const sp = speciesById('raicho')!.size!;
  const rel = ((sizeCm / sp.mean) ** 3) * 505;
  return Math.round(clamp(rel + (rng() - 0.5) * 60, 425, 604));
}

export const sizeText = (sp: Species, v: number) => `${sp.size!.label} ${v.toFixed(sp.size!.digits)} ${sp.size!.unit}`;

/** その種の幅の中で、大きさがどのあたりか（0〜1） */
export const sizeRank = (sp: Species, v: number) => clamp((v - sp.size!.min) / (sp.size!.max - sp.size!.min), 0, 1);

/** 木の幹の太さ（直径 cm）：高さに比例（種ごとの比は推定）。個体差つき */
const DBH_PER_M: Record<string, number> = {
  haimatsu: 6, shirabiso: 2.4, oshirabiso: 2.6, komatsuga: 2.8, karamatsu: 2.6, dakekanba: 3.2, buna: 3.6, mizunara: 4, keshoyanagi: 3,
};
export function treeGirth(id: string, h: number, g: number): number {
  return Math.round((DBH_PER_M[id] ?? 3) * h * (0.8 + 0.4 * g));
}

// ---------------------------------------------------------------- 場所と花

/** 足もとの場所の種類（花・木の出し分け） */
export function habitatAt(t: Terrain, x: number, z: number): Habitat {
  const ix = clamp(Math.round(x / t.cell), 0, t.nx - 1), iz = clamp(Math.round(z / t.cell), 0, t.nz - 1);
  const i = iz * t.nx + ix;
  if (t.snow[i] > 0.25) return 'snow';
  if (t.flags[i] & F.WATER) return 'water';
  if (t.flags[i] & F.GRAVEL) return 'gravel';
  const g = t.ground[i];
  if (g === S.FOREST) return 'forest';
  if (g === S.HAIMATSU) return 'haimatsu';
  if (g === S.ROCK) return 'rock';
  if (g === S.SCREE) return 'gravel';
  if (g === S.ROAD) return 'road';
  if (g === S.MEADOW || g === S.TRAIL || g === S.CHAIN) {
    // 草原のうち、水のそば（15 m 格子で 2 つ以内）と、まだらに湿った所は湿地・雪田
    let wet = false;
    for (let dz = -2; dz <= 2 && !wet; dz++) for (let dx = -2; dx <= 2; dx++) {
      const jx = ix + dx, jz = iz + dz;
      if (jx >= 0 && jz >= 0 && jx < t.nx && jz < t.nz && (t.flags[jz * t.nx + jx] & F.WATER)) { wet = true; break; }
    }
    if (!wet && hash2(Math.floor(x / 60), Math.floor(z / 60), 17) < 0.3) wet = true;
    return wet ? 'wet' : g === S.TRAIL || g === S.CHAIN ? 'trail' : 'meadow';
  }
  return 'meadow';
}

/** 月（1〜12）。doy は 1 月 1 日から数えた日 */
export function monthOfDoy(doy: number): number {
  const d = ((doy - 1) % 365 + 365) % 365 + 1;
  const ends = [31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
  return ends.findIndex((e) => d <= e) + 1;
}

export const FLOWERS = speciesOf('flower');
/** 花の見た目の形（render/flora.ts の形の番号） */
export const FLOWER_SHAPES = ['star5', 'star6', 'bell', 'spike', 'cluster'] as const;

/** この場所・標高・月に咲く花の候補 */
export function bloomingAt(hab: Habitat, alt: number, month: number): Species[] {
  const habs: Habitat[] = hab === 'trail' ? ['meadow'] : [hab];
  return FLOWERS.filter((f) => f.alt[0] <= alt && alt <= f.alt[1] && month >= f.months[0] && month <= f.months[1] && f.habitat.some((h) => habs.includes(h)));
}

/** 乱数 r（0〜1）で、咲く花を 1 種選ぶ。咲く花がなければ null（季節を外れた花は咲かせない）。花の描き方と観察の登録で同じ式を使う */
export function flowerPick(hab: Habitat, alt: number, month: number, r: number): Species | null {
  const c = bloomingAt(hab, alt, month);
  if (!c.length) return null;
  return c[Math.min(c.length - 1, Math.floor(r * c.length))];
}

/** その場所に咲く花。標高の表は北アルプスのものなので、谷川岳のように植生の帯が低い山域では、その差（vegShift）を足して引く */
export function flowerAt(t: Terrain, x: number, z: number, alt: number, month: number, r: number): Species | null {
  // 富士山は若い火山で、北アルプスの高山植物の多くが生えていない（ハイマツ・コマクサなど）。違う花を咲かせないように、花は出さない
  if (t.region.above === 'lava') return null;
  const sp = flowerPick(habitatAt(t, x, z), alt + t.region.vegShift, month, r);
  // コマクサは北アルプスの砂れき地だけに咲かせる（練習の山域では、咲くことを確かめていない）
  return sp?.id === 'komakusa' && t.region.id !== 'alps' ? null : sp;
}

// ---------------------------------------------------------------- 保存

export interface ZEntry {
  /** 見た回数（観察の登録 1 回で 1） */
  n: number;
  /** 初めて見た日（ゲームの中の日付）・場所・季節 */
  first: { when: string; where: string; season: SeasonId; how: 'watch' | 'photo' | 'listen' };
  /** 最大記録（大きさ）と、その日・場所 */
  max?: number;
  maxWhen?: string;
  maxWhere?: string;
  /** いちばんよい写真（アルバムの写真の id）。最大記録の写真 */
  photoId?: string;
  /** 写真に撮った大きさ */
  photoSize?: number;
}

export interface ZukanSave {
  v: 1;
  e: Record<string, ZEntry>;
}

export const emptyZukan = (): ZukanSave => ({ v: 1, e: {} });

/** 古い保存データ（図鑑のないもの）や壊れたものから、使える形にする */
export function normalizeZukan(z: unknown): ZukanSave {
  const out = emptyZukan();
  if (!z || typeof z !== 'object') return out;
  const e = (z as ZukanSave).e;
  if (!e || typeof e !== 'object') return out;
  for (const [k, v] of Object.entries(e)) {
    if (!v || typeof v !== 'object' || typeof v.n !== 'number' || !v.first) continue;
    out.e[k] = v;
  }
  return out;
}

export interface Seen {
  first: boolean;
  /** 最大記録を更新した */
  record: boolean;
  entry: ZEntry;
}

/** 観察を登録する。size があれば最大記録を調べる。同じ見かけを何度も数えないのは呼ぶ側で（観察 1 回＝1 回） */
export function observe(z: ZukanSave, id: string, o: { when: string; where: string; season: SeasonId; how: 'watch' | 'photo' | 'listen'; size?: number; photoId?: string }): Seen {
  let e = z.e[id];
  const first = !e;
  if (!e) { e = { n: 0, first: { when: o.when, where: o.where, season: o.season, how: o.how } }; z.e[id] = e; }
  e.n++;
  let record = false;
  if (o.size !== undefined) {
    if (e.max === undefined || o.size > e.max) {
      // 初めて見たときは記録にするが、「更新」とは言わない
      record = e.max !== undefined;
      e.max = o.size; e.maxWhen = o.when; e.maxWhere = o.where;
    }
    if (o.photoId && (e.photoSize === undefined || o.size >= e.photoSize)) { e.photoId = o.photoId; e.photoSize = o.size; }
  } else if (o.photoId && !e.photoId) e.photoId = o.photoId;
  return { first, record, entry: e };
}

export const seenCount = (z: ZukanSave, cat: ZCat) => SPECIES.filter((s) => s.cat === cat && z.e[s.id]).length;

// ---------------------------------------------------------------- 山の中での観察

/** 山行のあいだだけ持つ、観察の途中経過 */
export interface ZukanRun {
  /** 種ごとの、近くで見ていた秒数 */
  acc: Record<string, number>;
  /** 動物 1 頭ごとに、登録したか */
  done: Set<number>;
  /** 1 秒ごとの調べの間隔 */
  tick: number;
  /** 空を飛ぶ鳥・小さなけものの出会いをまだ出さない時間（秒） */
  quiet: number;
}
export const newRun = (): ZukanRun => ({ acc: {}, done: new Set(), tick: 0, quiet: 60 });

export const WATCH_RANGE = 18;
export const WATCH_SECONDS = 4;
export const PHOTO_RANGE = 30;

const ANIMAL_ID: Record<Animal['kind'], string> = {
  raicho: 'raicho', kamoshika: 'kamoshika', bear: 'tsukinowa', saru: 'saru', inoshishi: 'inoshishi', shika: 'shika',
};
export const animalSpeciesId = (k: Animal['kind']) => ANIMAL_ID[k];

/** 木の種類（ゲーム内の 6 種）から、図鑑の種へ。シラビソとオオシラビソ・ブナとミズナラは標高と木ごとの乱数で分ける */
export function treeSpecies(kind: TreeKind, alt: number, r: number): string {
  switch (kind) {
    // 低い山のモミとスギは図鑑の種にない（北アルプスの木だけを載せている）
    case 'sugi': return '';
    case 'fir': return alt < 1400 ? '' : alt > 2000 + 150 * r ? 'oshirabiso' : 'shirabiso';
    case 'hemlock': return 'komatsuga';
    case 'larch': return 'karamatsu';
    case 'willow': return 'keshoyanagi';
    case 'birch': return 'dakekanba';
    default: return r < 0.55 ? 'buna' : 'mizunara';
  }
}

export function ctxOf(s: GameState, where?: string) {
  const pl = s.near ? s.terrain.places.find((q) => q.name === s.near) : null;
  return {
    when: dateText(s.season, s.day),
    where: where ?? (pl ? pl.name : `標高 ${Math.round(s.player.y).toLocaleString()} m`),
    season: s.season.id,
  };
}

export const gameDoy = (s: GameState) => dayOfYear(s.season.month, s.season.day) + s.day;

/** 空を飛ぶ鳥・小さなけものの、出会いやすさ（1 時間あたり）。標高・月・場所・天気・昼かどうかで決める */
function ambientRate(sp: Species, hab: Habitat, alt: number, month: number, s: GameState): number {
  if (alt < sp.alt[0] || alt > sp.alt[1] || month < sp.months[0] || month > sp.months[1]) return 0;
  if (!(sp.habitat.includes(hab) || hab === 'trail')) return 0;
  const w = s.weather.kind;
  if (w === 'storm' || w === 'thunder' || w === 'blizzard') return 0.1;
  if (s.light < 0.25) return 0;
  const base: Record<string, number> = { inuwashi: 0.35, kumataka: 0.3, ocojo: 0.2, hoshigarasu: 1.2, iwahibari: 1.2, kayakuguri: 0.9, ruribitaki: 0.9, meboso: 0.8, uso: 0.7 };
  return (base[sp.id] ?? 0.3) * (w === 'rain' || w === 'fog' ? 0.5 : 1);
}

const AMBIENT_LINE: Record<string, string> = {
  hoshigarasu: 'ホシガラスが近くに降りて、何かをついばんでいる',
  inuwashi: '頭の上を、大きな鳥が舞っている。イヌワシだ',
  kumataka: '森の上を、大きな猛禽が横切った。クマタカ',
  iwahibari: '近くで、イワヒバリがちょこちょこ歩いている',
  kayakuguri: '茂みから、カヤクグリが出てきた',
  ruribitaki: 'すぐそばに、青い背のルリビタキが降りてきた',
  meboso: '「ジュリジュリ」と鳴いて、メボソムシクイが降りてきた',
  uso: '口笛のような声がして、ウソが降りてきた',
  ocojo: '目の前を、オコジョがすばやく走り抜けていく',
};

export interface ZNote { id: string; seen: Seen; sp: Species; how: 'watch' | 'photo' | 'ambient' | 'listen'; size?: number }

/** 1 フレームの観察。1 秒に 1 回だけ調べる。登録したものを返す */
export function zukanTick(s: GameState, z: ZukanSave, run: ZukanRun, dt: number, rng: () => number = s.rng): ZNote[] {
  const out: ZNote[] = [];
  run.tick += dt;
  run.quiet = Math.max(0, run.quiet - dt);
  if (run.tick < 1) return out;
  const step = run.tick;
  run.tick = 0;
  const p = s.player, t = s.terrain;
  const c = ctxOf(s);
  const doy = gameDoy(s), month = monthOfDoy(doy);
  const reg = (sp: Species, how: 'watch' | 'photo' | 'ambient', size?: number) => {
    const r = observe(z, sp.id, { ...c, how: how === 'photo' ? 'photo' : 'watch', size });
    out.push({ id: sp.id, seen: r, sp, how, size });
  };
  // 動物：近く（18 m）に 4 秒いる
  for (const a of s.animals) {
    if (run.done.has(a.id) || a.size === undefined && a.kind === 'raicho') continue;
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    const id = ANIMAL_ID[a.kind];
    if (d > WATCH_RANGE) continue;
    run.acc[`a${a.id}`] = (run.acc[`a${a.id}`] ?? 0) + step;
    if (run.acc[`a${a.id}`] >= WATCH_SECONDS) {
      run.done.add(a.id);
      const sp = speciesById(id)!;
      reg(sp, 'watch', a.size ?? (sp.size ? rollSize(sp.size, rng) : undefined));
    }
  }
  // 山頂以外の植物：このあたりに咲く花・生える木に、数秒いる
  const hab = habitatAt(t, p.x, p.z);
  const alt = p.y;
  if (hab !== 'snow' && hab !== 'water' && hab !== 'road') {
    for (let k = 0; k < 6; k++) {
      const x = p.x + (rng() - 0.5) * 10, zz = p.z + (rng() - 0.5) * 10;
      const f = flowerAt(t, x, zz, heightAt(t, x, zz), month, rng());
      if (!f || z.e[f.id]) continue;
      run.acc[f.id] = (run.acc[f.id] ?? 0) + step / 3;
      if (run.acc[f.id] >= 3) reg(f, 'watch', f.size ? rollSize(f.size, rng) : undefined);
    }
    if (hab === 'haimatsu' && !z.e.haimatsu) {
      run.acc.haimatsu = (run.acc.haimatsu ?? 0) + step;
      if (run.acc.haimatsu >= 3) reg(speciesById('haimatsu')!, 'watch', rollSize(speciesById('haimatsu')!.size!, rng));
    }
  }
  for (const tr of treesNear(t, p.x, p.z, 10)) {
    const id = treeSpecies(tr.kind, tr.y, tr.r1);
    const sp = speciesById(id);
    if (!sp) continue;
    const key = `t${id}`;
    run.acc[key] = (run.acc[key] ?? 0) + step * 0.34;
    if (run.acc[key] >= 3 && !run.done.has(-1 - SPECIES.indexOf(sp))) {
      run.done.add(-1 - SPECIES.indexOf(sp));
      reg(sp, 'watch', treeHeight(sp, tr.h));
    }
  }
  // 飛んでいく鳥・走るけもの：まれに、その場の条件で出会う（姿は render/visitors.ts が、登録と同時にカメラの前へ出す）
  if (run.quiet <= 0 && !s.sandbox && !s.quake) {
    for (const sp of SPECIES) {
      if (!sp.ambient) continue;
      // 練習の山域では、クマタカだけ（ほかの種は標高の表が北アルプスのもの。推定）
      if (t.region.id !== 'alps' && sp.id !== 'kumataka') continue;
      const rate = ambientRate(sp, hab, alt, month, s);
      if (rate <= 0 || rng() > (rate * step) / 3600 * (z.e[sp.id] ? 0.4 : 1)) continue;
      const fresh = !z.e[sp.id];
      const size = sp.size ? rollSize(sp.size, rng) : undefined;
      reg(sp, 'ambient', size);
      say(s, `${AMBIENT_LINE[sp.id] ?? `${sp.name}に出会った`}${fresh ? '（図鑑に載った）' : ''}`, fresh ? 'good' : 'info', fresh ? 2.5 : 0);
      run.quiet = 120;
      break;
    }
  }
  return out;
}

/** ゲーム内の木の高さを、その種の本物の幅におさめる */
export function treeHeight(sp: Species, h: number): number {
  const z = sp.size!;
  return roundTo(clamp(h, z.min, z.max), 1);
}

// ---------------------------------------------------------------- 写真に撮る

/** 画面に姿だけ出ている鳥・けもの（render/visitors.ts）。写真に写る */
export interface Extra { id: string; size?: number; x: number; y: number; z: number }
export interface Cam { x: number; y: number; z: number; dx: number; dy: number; dz: number; fovY: number; aspect: number }

/**
 * 写真に撮ったもの：画面のまん中（視野の半分より内側）で、一定の距離（30 m）より近い動物。
 * 花・木は、カメラの前（6 m 以内）にあるもの。カメラに近い・まん中に近いものを優先して 1 つ。
 */
export function photoTargets(s: GameState, cam: Cam, extra: Extra | null = null): { sp: Species; size?: number; dist: number; animalId?: number }[] {
  const out: { sp: Species; size?: number; dist: number; animalId?: number }[] = [];
  const dl = Math.hypot(cam.dx, cam.dy, cam.dz) || 1;
  const fx = cam.dx / dl, fy = cam.dy / dl, fz = cam.dz / dl;
  const half = (cam.fovY * Math.PI) / 360;
  const list: { id: string; size?: number; x: number; y: number; z: number; animalId?: number }[] = s.animals.map((a) => ({ id: ANIMAL_ID[a.kind], size: a.size, x: a.x, y: a.y + 0.2, z: a.z, animalId: a.id }));
  if (extra) list.push({ ...extra });
  for (const a of list) {
    const vx = a.x - cam.x, vy = a.y - cam.y, vz = a.z - cam.z;
    const d = Math.hypot(vx, vy, vz);
    // 空を舞う猛禽は大きいので、少し遠くても写る（推定）
    if (d > (a.animalId === undefined ? PHOTO_RANGE * 1.6 : PHOTO_RANGE) || d < 0.3) continue;
    const cos = (vx * fx + vy * fy + vz * fz) / d;
    // 画面のまん中：視野の縦の半分の 0.6 倍より内側
    if (Math.acos(clamp(cos, -1, 1)) > half * 0.6) continue;
    const sp = speciesById(a.id);
    if (sp) out.push({ sp, size: a.size, dist: d, animalId: a.animalId });
  }
  return out.sort((x, y) => x.dist - y.dist);
}

/** 写真を撮ったとき：図鑑に登録する（写った動物と、足もとの花・木）。登録したものを返す */
export function photograph(s: GameState, z: ZukanSave, cam: Cam, photoId: string, rng: () => number = s.rng, extra: Extra | null = null): ZNote[] {
  const out: ZNote[] = [];
  const c = ctxOf(s);
  for (const tg of photoTargets(s, cam, extra)) {
    const size = tg.size ?? (tg.sp.size ? rollSize(tg.sp.size, rng) : undefined);
    out.push({ id: tg.sp.id, seen: observe(z, tg.sp.id, { ...c, how: 'photo', size, photoId }), sp: tg.sp, how: 'photo', size });
  }
  // カメラの 6 m 先までの花（咲いているもの）と、近くの木
  const t = s.terrain, month = monthOfDoy(gameDoy(s));
  const px = cam.x + cam.dx * 3, pz = cam.z + cam.dz * 3;
  const f = flowerAt(t, px, pz, heightAt(t, px, pz), month, hash2(Math.floor(px), Math.floor(pz), 5));
  if (f && !out.some((o) => o.id === f.id)) {
    const size = f.size ? rollSize(f.size, rng) : undefined;
    out.push({ id: f.id, seen: observe(z, f.id, { ...c, how: 'photo', size, photoId }), sp: f, how: 'photo', size });
  }
  for (const tr of treesNear(t, px, pz, 8).slice(0, 1)) {
    const sp = speciesById(treeSpecies(tr.kind, tr.y, tr.r1));
    if (sp && !out.some((o) => o.id === sp.id)) out.push({ id: sp.id, seen: observe(z, sp.id, { ...c, how: 'photo', size: treeHeight(sp, tr.h), photoId }), sp, how: 'photo', size: treeHeight(sp, tr.h) });
  }
  return out;
}

/** 山頂に立ったとき */
export function observePeak(z: ZukanSave, name: string, s: GameState): Seen {
  return observe(z, `peak:${name}`, { ...ctxOf(s, `${name} 山頂`), how: 'watch', size: PEAKS.find((p) => p.name === name)?.alt });
}

/** 山の上から見えた山（札が出ていたもの）。km は、見た所からの距離 */
export const observeView = (z: ZukanSave, name: string, km: number, s: GameState): Seen => observe(z, `view:${name}`, { ...ctxOf(s), how: 'watch', size: km });

/** 星座を見つけたとき */
export const observeStar = (z: ZukanSave, id: string, s: GameState): Seen => observe(z, `con:${id}`, { ...ctxOf(s), how: 'watch' });

/** 観察の知らせの文 */
export function noteText(n: ZNote): string {
  const nm = n.sp.name;
  const sz = n.size !== undefined && n.sp.size ? `${sizeText(n.sp, n.size)}` : '';
  if (n.seen.first) return `図鑑に載った：${nm}${sz ? `（${sz}）` : ''}`;
  if (n.seen.record) return `${nm}：${sz}・最大記録を更新`;
  return sz ? `${nm}：${sz}` : nm;
}
