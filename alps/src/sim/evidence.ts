// 根拠の台帳をゲームの中で見る（指示書 7・9・10-3）。くわしい台帳は data/sources/。ここは、その要点を場所ごとにまとめたもの
import { fallsOf } from './falls.ts';
import { HUTS } from './huts.ts';
import { PRACTICE } from './practice.ts';
import { gearEnds, RIDGE_GEAR } from './ridgegear.ts';
import { koyariRail } from './koyari.ts';
import { fineWeight } from './finedem.ts';
import { ALPS_RUNS, ALPS_SEGS } from './alpsgear.ts';
import { TENT_SITES } from './hutsites.ts';
import { DAM, ICHI, ICHI_LOTS, ICHI_SPOTS } from './ichi.ts';
import { yokXZ } from './yokoo.ts';
import { shiXZ } from './shinmura.ts';
import { TAS } from './tashiro.ts';
import { spanXZ, type SpanStyle } from './spans.ts';
import { wayPoint } from './ways.ts';
import type { RouteBitKind } from './routebits.ts';
import { ROCKS, graniteXZ, rockMid, rocksOf } from './granite.ts';
import { HAISHO, OKU, TORII } from './okumiya.ts';
import { fromLonLat, placeByName, type Terrain } from './terrain.ts';
import { summitSpots } from './summits.ts';
import { onHutDem } from './hutplace.ts';

export type Sure = 'verified' | 'estimated';
export const SURE_LABEL: Record<Sure, string> = { verified: '確かめた', estimated: '推定' };
export type SourceId = 'dem5' | 'dem1' | 'dem10' | 'vector' | 'photo' | 'osm' | 'yamap' | 'pics' | 'spire' | 'search' | 'hutinfo';
export const SOURCES: Record<SourceId, { label: string; url?: string }> = {
  dem1: { label: '国土地理院の 1 m 間隔の標高', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
  dem5: { label: '国土地理院の 5 m 間隔の標高', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
  dem10: { label: '国土地理院の 10 m 間隔の標高', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
  vector: { label: '国土地理院の地図の建物・道', url: 'https://maps.gsi.go.jp/' },
  photo: { label: '国土地理院の空中写真', url: 'https://maps.gsi.go.jp/' },
  osm: { label: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' },
  yamap: { label: '山行記録の写真（見て確かめただけ）' },
  pics: { label: '外観の写真（見て確かめただけ）' },
  spire: { label: '穂先のルートの紹介ページ', url: 'https://souraku.jp/' },
  search: { label: '登山記録・案内の検索の要約（本文は未確認）' },
  hutinfo: { label: '山小屋の案内（検索の要約）' },
};

export interface Evidence { name: string; sure: Sure; text: string; from: SourceId[]; x: number; z: number; d: number }
type Row = [name: string, sure: Sure, text: string, from: SourceId[]];

/** 短い橋（spans.ts） */
const SPAN_NOTE: Record<SpanStyle, [Sure, string, SourceId[]]> = {
  ichi: ['verified', '両端の位置と長さ 24 m は地図から。床の標高 1706.3 m（±0.3 m）と、沢のいちばん低い所（手前の端から 17 m）は 1 m 標高から。横板の床、低い丸太の手すり、外へ張り出した控え、コンクリートの橋台は 2024〜2026 年の写真から。幅と手すりの高さは推定', ['osm', 'dem1', 'pics']],
  nino: ['verified', '両端の位置と長さ 19 m は地図から。床の標高 1708 m（±0.4 m）は 1 m 標高の両岸から。赤さびた鉄の桁、縦板の床、角材の柱と丸太の手すりは写真から。幅と手すりの高さ、手前の岸の盛り土は推定', ['osm', 'dem1', 'pics']],
  logs: ['verified', '位置（±10 m）は、1 m 標高に出る、道を横切る沢の筋から。2025 年に架け直された、角材を並べただけの橋で、形は写真から。長さと幅は推定', ['dem1', 'pics']],
  plank: ['estimated', '長さは地図から。車も通る道なので、幅の広い板の橋にした。形は推定', ['osm']],
  wire: ['verified', '本谷橋。両端は空中写真に写った橋から、長さは約 21 m、床の標高（1787 m 前後）は 1 m 標高の両岸から。赤茶の横板の床、角材、銀色の柱と 3 段のワイヤ、左岸の灰色の角柱は記録の写真から。4 月下旬に架けて冬の前に外す。幅・たわみ・柱の間と、架ける日・外す日は推定', ['photo', 'dem1', 'pics']],
  spare: ['estimated', '本谷橋のすぐ上流の、板 2 枚の仮の橋。2019 年 10 月の写真から。位置と、いまもあるかは推定', ['pics']],
  ford: ['verified', '勘七ノ沢の渡り。橋が流されて、いまは飛び石で渡ることは 2026 年 12 月の記録 2 件から。流れの幅（約 8 m）と谷底の高さは 1 m 標高から。石の並びと大きさ、流れの中の細かい位置は推定', ['yamap', 'dem1']],
  pier: ['verified', '岩の斜面に木の桟橋が掛かっていることは道案内の写真から。長さ約 5 m・幅約 0.6 m と、丸太を組んだ脚の形、位置（±40 m）は推定', ['pics']],
  ike: ['verified', '鏡平のひょうたん池と東の池のあいだの橋。両端は空中写真から。厚い板 2 枚、白っぽい丸太の杭、緑のロープと、10 月の中ごろに外すことは記録の写真から。水面からの高さ、杭の間隔、架ける日は推定', ['photo', 'yamap', 'dem1']],
  yoko: ['verified', '丸太の台に横木を並べた、手すりのない低い橋があることと形は 2026 年 12 月の記録の写真から。沢の位置（±5 m）は 5 m 標高の谷底に合わせた。長さと幅、本沢の橋がわだちの上流側にあることは推定', ['yamap', 'dem5']],
  ridge: ['verified', '位置（±8 m）は、5 m 標高で尾根がいちばん低い所。板の床と滑り止めの横木、右の青い鉄パイプと網、左の杭とロープは写真から。長さと幅は推定', ['dem5', 'pics']],
};

/** 小屋：建物の外形と見た目 */
const HUT: Record<string, Row> = {
  殺生小屋: ['建物', 'verified', '長い 1 棟（約 39×11 m）と離れ 4 つの位置・大きさは空中写真、からし色の横板と、壁を外から支える斜めの丸太、南東の側が 2 階建てに見えることは記録の写真から。地面の高さは 5 m 標高から。軒の高さ、支えの本数、窓の数、離れの用途は推定', ['photo', 'dem5', 'yamap']],
  ヒュッテ大槍: ['建物', 'verified', '赤い屋根の平屋が段違いに一列に続くこと（全体で約 43×10 m）は空中写真と記録の写真から。入口は稜線の道の側。地面の高さは 5 m 標高から。棟の切れ目、窓の数、軒の高さは推定', ['photo', 'dem5', 'yamap']],
  ヒュッテ西岳: ['建物', 'verified', '約 22×11 m の平屋、南の別棟、外のトイレの位置と大きさは空中写真、北の妻の玄関とからし色の横板は記録の写真から。地面の高さは 5 m 標高から。窓の数、タンクの数、軒の高さは推定', ['photo', 'dem5', 'yamap']],
  大天荘: ['建物', 'verified', '北の 2 階建てと南の低い棟、離れの位置と大きさは空中写真、黒っぽい板壁・あいだの入口・石積みの土台は記録の写真から。地面の高さは 5 m 標高（北東の角だけ 10 m 標高）から。窓の数、軒の高さ、離れの用途は推定', ['photo', 'dem5', 'yamap']],
  大天井ヒュッテ: ['建物', 'verified', '黒い板壁の本館と西・北の棟の位置と大きさは空中写真、手前の低い張り出しと明るい木の玄関、机の台数は記録の写真から。地面の高さは 5 m 標高から。窓の数と軒の高さは推定', ['photo', 'dem5', 'yamap']],
  槍ヶ岳山荘: ['建物', 'verified', '棟の数・並び・屋根の形と色、正面の玄関・柵・風よけ、東のふちの一列の長い机と長いす（10 m 以上）は空中写真と山行記録の写真で確かめた。敷地の地面は 1 m 標高で測り、棟の床の高さはそれに合わせた。長い机の両端（いまは 14.5 m）、軒の高さ、西側、南の端のデッキ、小さな棟の用途、机の板の数と厚さ、細かい寸法は推定', ['vector', 'photo', 'dem1', 'yamap']],
  北穂高小屋: ['建物', 'verified', '棟の並び・色・北東のテラスは確かめた。北の棟の下の階は推定', ['vector', 'photo', 'yamap']],
  穂高岳山荘: ['建物', 'verified', '棟・色と、約 35×12 m の石畳の前庭、東のふちの石積み、石で囲んだ丸い席、西の壁ぎわの太陽光の板の列は、空中写真と記録の写真で確かめた。北のテント場が石を積んだ段になることは写真から。席と机の数、段の数と高さ、水場の位置と形は推定。前庭の東にある白い屋根の物は、何か分からないので置いていない', ['vector', 'photo', 'yamap']],
  涸沢小屋: ['建物', 'verified', '3 階建て・色と、東の端で幅 10 m に広がる長いテラス、高い石垣とその途中の白い壁、東の端の青い屋根の売店は、空中写真と記録の写真で確かめた。山側の掘り込み、床の高さ、机の細かい並びは推定', ['vector', 'photo', 'yamap']],
  涸沢ヒュッテ: ['建物', 'verified', '棟の並び・色と、約 26×16 m のテラス、上に続く一段高い板の台、売店の棟、黒い屋根の離れは、空中写真と記録の写真で確かめた。階数の一部、机の 1 台ずつの位置、東屋の寸法は推定', ['vector', 'photo', 'yamap']],
  燕山荘: ['建物', 'verified', '棟の並び・色・玄関の向き、入口の前が石垣で囲んだ白い砂れきの庭であること、庭の形、東の帯のテーブル 5 台と杭、北の石段は、空中写真と山行記録の写真で確かめた。敷地の東側の高さは 5 m 標高から。西側の高さ、庭の標高（2702.8 m）、テーブルと長いすの細かい位置と数、案内板・方位盤の位置と形、杭の間の綱は推定', ['vector', 'photo', 'dem5', 'yamap']],
  南岳小屋: ['建物', 'verified', '棟の並び・色、前の石敷きの机 3 台、道の両わきの石積みの風よけ、白い貯水タンク 2 つ、案内板、水色の H のヘリポートは、空中写真と記録の写真で確かめた。別棟の用途、石積みの高さは推定', ['vector', 'photo', 'yamap']],
  岳沢小屋: ['建物', 'verified', '小さい平屋が段になって並ぶこと（主棟、東・西・南西の棟、白い屋根の作業場）は空中写真、赤茶の横板と暗い赤の屋根、透明の波板のひさしと柱 4 本、平たい大石のテラスは記録の写真から。寸法の誤差は 1.5 m。作業場の用途、白い物置の寸法、石の机と丸太のいすの並びは推定', ['photo', 'dem1', 'yamap']],
  西穂山荘: ['建物', 'verified', '棟の並び・色・本館の 3 階建ては確かめた', ['vector', 'photo', 'yamap']],
  横尾山荘: ['建物', 'estimated', '屋根の並びと色は空中写真、赤茶の板壁と妻の飾りの木は記録の写真から。階数・窓・入口、トイレがどの棟かは推定', ['photo', 'pics']],
  横尾避難小屋: ['建物', 'estimated', '位置と大きさは地図の外形、枯れた縦板・丸太の柱・石積みは記録の写真から。窓と戸の並びは推定', ['vector', 'pics']],
  槍沢ロッヂ: ['建物', 'estimated', '棟の位置と大きさは地図の外形と空中写真、赤茶の横板・黒っぽい屋根・張り出し窓・売店の棟・砂利の庭は記録の写真から。庭の地面（標高 1824 m あまり）は 1 m 標高で測った。庭の広さ、窓の数、山側の細長い棟の使い方は推定', ['vector', 'photo', 'dem1', 'pics']],
  徳澤園: ['建物', 'estimated', '棟の位置と大きさは地図の外形、本館の濃い板壁・白い窓枠・2 階のベランダは記録の写真から。本館のほかの棟の壁と、窓の数は推定', ['vector', 'pics']],
  合戦小屋: ['建物', 'verified', '棟の位置・向き・屋根の色（緑の本館、青緑のトイレ）は空中写真、正面の左半分に壁がないこと・黒い縦の丸太の壁・緑の机・青いのぼりは 2026 年の記録の写真で確かめた。敷地の高さは 5 m 標高から。軒の高さ、奥行き、トイレと物置の戸の並び、机の細かい位置は推定', ['photo', 'dem5', 'pics']],
  黒部五郎小舎: ['建物', 'estimated', '屋根の並びは空中写真から（2 m ほどのずれ）。階数・壁・入口は推定', ['photo']],
};
/** 大倉尾根の小屋（routehuts.ts） */
const HUT_OKURA: Record<string, Row> = {
  花立山荘: ['建物', 'estimated', '位置と大きさは地図の外形、白い横板・朱色の屋根のふち・黒い窓・前の砂利の広場は記録の写真から。青い屋根は空中写真（2016 年）と 2025 年の記録から。前の広場の高さは 5 m 標高から（±0.5 m）。奥の 2 階の広さ、窓の並び、屋根の青の濃さは推定', ['vector', 'photo', 'dem5', 'pics']],
  見晴茶屋: ['建物', 'estimated', '位置と大きさは地図の外形、焦げ茶の横板・黒っぽい屋根・木のデッキは記録の写真から。前の地面 612 m は 1 m 標高で測り、デッキはその上の石積みにのせた。デッキの広さと高さ、窓の並びは推定', ['vector', 'dem1', 'pics']],
  駒止茶屋: ['建物', 'verified', '位置と大きさは地図の外形から。2 階建てと平屋の物置、片流れの屋根、明るい緑の波板、窓・ひさし・戸の並びは 2019 年 3 月の写真から。前の地面 894.9 m は 1 m 標高で測った。2 階建てと物置の幅の分け方（±0.5 m）、軒の高さ、奥の面は推定。2019 年のあとに変わった所があるかは確かめていない', ['vector', 'dem1', 'yamap']],
  堀山の家: ['建物', 'estimated', '現実の小屋は 2026 年 1 月の火災で焼失した。ゲームの形は火災の前の写真から。位置と大きさは地図の外形。尾根の道より 9 m ほど低い棚に建つこと（地面 947 m）は 1 m 標高で測った。2 階の広さと屋根の傾き、小屋のまわりの道の線は推定', ['vector', 'dem1', 'pics']],
};
/** 塔ノ岳と鍋割山の山荘（routehuts.ts） */
const HUT_TANZAWA: Record<string, Row> = {
  尊仏山荘: ['尊仏山荘', 'verified', '位置と大きさ（14.6×8.5 m）は空中写真の屋根、橙がかった茶色の横板・2 階建て・南の妻の四角い煙突と白い縦の字・煙突の下の入口・東の斜めの支えは 2026 年の記録の写真から。地面の高さは 5 m 標高から。窓の並びの一部、軒と煙突の高さは推定', ['photo', 'dem5', 'pics']],
  鍋割山荘: ['鍋割山荘', 'verified', '位置と大きさは地図の外形、焦げ茶の板壁・屋根裏の窓・太陽光パネル・縦の木札は記録の写真から。屋根裏の窓の数と位置、パネルの枚数、軒の高さは推定', ['vector', 'dem1', 'pics']],
};
/** 谷川岳の小屋（routehuts.ts） */
const HUT_TANIGAWA: Record<string, Row> = {
  谷川岳肩ノ小屋: ['肩の小屋', 'verified', '2 棟の並び・向き・屋根の形は空中写真、黒い板の壁・赤い屋根・太陽光パネル・白っぽい石の土台・入口の縦の木札は 2025 年 10 月と 2026 年の写真から。地面の高さは 5 m 標高から。建物の寸法は ±1.5 m、窓の並びの一部は推定', ['photo', 'dem5', 'pics']],
  熊穴沢避難小屋: ['熊穴沢避難小屋', 'verified', '赤い横板の壁、低い片流れの屋根、茶色の石の土台、壁の黄色い字は 2025 年 10 月の写真から。位置と大きさは地図の外形から（空中写真の赤い屋根は、約 8 m 西に写る）。戸の位置と壁の高さは推定', ['vector', 'dem1', 'pics']],
};
/** 専用の形で描く建物（routehuts.ts の ROUTE_BLDS。離れた棟は、まとめて 1 つに書く） */
const OWN: Record<string, Row> = {
  babahut: ['ババ平の石の小屋とトイレ', 'estimated', '位置は空中写真、丸石の壁・赤い屋根・石垣・水場は記録の写真から。地面の高さ 1996.5 m は 1 m 標高で測った。向きと石垣の並びは推定', ['photo', 'dem1', 'pics']],
  myojinkan: ['明神館', 'estimated', '位置と大きさは地図の外形と空中写真、白い壁に焦げ茶の柱・2 階の長いベランダは記録の写真から。地面の高さは 1 m 標高で確かめた。軒の高さと、奥の 2 棟の形は推定', ['vector', 'photo', 'dem1', 'pics']],
  kannon: ['観音茶屋', 'estimated', '小屋は空中写真の屋根と案内記事の写真から。地面の高さ（道の西の平らな所、474 m）は 1 m 標高で測った。トイレ・デッキ・祠の細かい位置と大きさは推定', ['photo', 'dem1', 'pics']],
  tenjin: ['天神平駅', 'estimated', '位置と L 字の屋根は空中写真、薄いベージュの横板の壁・焦げ茶の屋根・銀色のはしご・入口の上の茶色の札は 2025 年 10 月の写真から。窓の並びと軒の高さは推定', ['vector', 'photo', 'pics']],
  katahut2: ['肩の小屋の北西の棟', 'verified', '黒い横板の壁と、赤い四角すいの屋根の形は写真と空中写真から。寸法は ±1.5 m', ['photo', 'dem5', 'pics']],
  sonannex: ['尊仏山荘の別館', 'estimated', '山荘の西で建て替え中の 2 階建て。灰色がかった板壁・緑の屋根・コンクリートの基礎・まわりの足場は 2026 年の記録の写真から。位置と大きさは ±1.5 m、裏と横の窓、足場の組み方は推定。足場は、外せるように分けて作ってある', ['photo', 'yamap', 'pics']],
  sonwc: ['塔ノ岳の公衆トイレ', 'estimated', '山荘と別館のあいだの焦げ茶の棟と、青い「トイレ」の札は 2026 年の記録の写真から。大きさ（±1.5 m）と窓は推定', ['yamap', 'pics']],
  tanbase: ['丹沢ベースの小屋', 'estimated', 'あることと道のりは記録から。道のどちら側か、大きさと形は推定。床の高さは、そこの 1 m 標高に合わせた', ['yamap', 'dem1']],
};
const OWN_ENZAN: Record<string, Row> = {
  tsubawc: ['燕山荘のテント場のトイレ', 'estimated', '2023 年に建て替わった建物。位置と向きは空中写真の屋根、焦げ茶の縦の板壁・低い切妻・コンクリートの台・緑のタンクは 2023 年 7 月の写真から。大きさと床の高さは推定', ['photo', 'pics']],
  nakabusa: ['中房温泉の登山口の日帰り湯', 'estimated', '位置と大きさは地図の外形、板壁と丸い大石の石垣は記録の写真から。2 つある外形のどちらがこの建物かと、軒の高さは推定。もう 1 棟は、登山道と重なるので作っていない', ['vector', 'pics']],
};
/** 燕岳の稜線の岩（granite.ts の ROCKS の名前） */
const ROCK: Record<string, Row> = {
  蛙岩: ['蛙岩', 'estimated', 'V 字に割れた大きな岩の群れで、道が東の側を巻くことは記録の写真から。位置（±40 m）、高さ、1 つずつの形は推定', ['yamap', 'photo']],
  カブリ岩: ['カブリ岩', 'estimated', 'ひさしのように張り出した岩が道のわきにあることは記録の写真から。位置と大きさは推定', ['yamap']],
  イルカ岩: ['イルカ岩', 'verified', '位置（±3 m）と根もとの広さは空中写真、とがった口先と斜めに落ちる背は記録の写真から。高さ 5.6 m は影の長さと写真の人の背丈から測ったので、1 m ほどのずれがありうる', ['photo', 'pics']],
  とがった岩: ['とがった岩', 'estimated', '位置は空中写真、高さは影の長さから。形は推定', ['photo', 'pics']],
  大きな岩: ['大きな岩', 'estimated', '位置と広さは空中写真、高さは影の長さから。形は推定', ['photo', 'pics']],
  メガネ岩: ['メガネ岩', 'estimated', '縦長の穴が 2 つ並ぶ壁の形は記録の写真から。位置は、写真の撮影時刻と太陽の向きから選んだ推定。高さ 7 m も推定', ['photo', 'pics']],
  カメ岩: ['カメ岩', 'estimated', '北穂高岳と涸沢岳の間の最低コルに、甲羅のような丸い大岩があることは記録から。場所は ±60 m、大きさと形は推定', ['yamap']],
  間ノ岳の赤茶の岩: ['間ノ岳の赤茶の岩', 'verified', '頂上に赤茶の四角い大岩があり、白いペンキの丸が 1 つあること、標識がないことは記録の写真から。岩の寸法と、道のどちら側かは推定', ['yamap']],
  燕岳の山頂の岩: ['燕岳の山頂の岩', 'estimated', '丸い白い岩が道の両わきに重なることと、「燕岳頂上」の低い石は記録の写真から。岩の 1 つずつの位置と大きさは、空中写真に合わせた推定', ['photo', 'pics']],
};
/** 大倉尾根の階段・木道のうち、標高や空中写真で端まで測った区間 */
const WAY_SURE: Record<string, Row> = {
  駒止茶屋の手前の急な階段: ['駒止茶屋の手前の急な階段', 'verified', '始まり（±20 m）は、2 件の記録の撮影時刻と 1 m 標高の傾きから。幅と段の高さは推定', ['yamap', 'dem1']],
  花立の階段: ['花立の階段', 'verified', '始まり（±12 m）は 3 件の記録の撮影時刻と標高から。段の高さ 0.21 m は、現地の看板の段数と標高差から。幅は推定', ['yamap', 'dem1', 'dem5']],
  花立ノ頭の木道: ['花立ノ頭の木道', 'verified', '2 列で長さ 25 m（±3 m）は空中写真から。板の幅は推定', ['photo', 'pics']],
  やせた鞍部へ下る急な木の階段: ['やせた鞍部へ下る急な木の階段', 'verified', 'あることは登山記録から、区間（±8 m）と 8〜10 m 下ることは 5 m 標高から。段の数と幅は推定', ['yamap', 'dem5']],
  金冷シへの登りの階段: ['金冷シへの登りの階段', 'verified', '始まり（±8 m）は、鞍部の橋を渡り切った所。終わりの位置、幅、段の高さは推定', ['dem5', 'pics']],
  合戦尾根の丸太に板をのせた階段: ['合戦尾根の丸太に板をのせた階段', 'estimated', '第三ベンチと富士見ベンチの間に続くことと、丸太の桁に板をのせた作りは 2026 年 9 月の写真から。1 本ごとの端と本数は、5 m 標高で急な所に合わせた推定。段の高さと幅も推定', ['yamap', 'dem5', 'pics']],
  燕岳の山頂の下の丸太の階段: ['燕岳の山頂の下の丸太の階段', 'estimated', '皮をむいた丸太 2 本の間に段を渡した作りと、3〜4 本続くことは 2019 年 9 月の写真から。本数（ここでは 4 本）と 1 本ごとの端、段の数は推定', ['yamap', 'photo', 'pics']],
  岳沢小屋の先の涸れ沢: ['岳沢小屋の両側の涸れ沢', 'verified', '白い石の帯の広がり（幅 約 20〜25 m）と、道が横切る所は空中写真から。石の 1 つずつの形は推定', ['photo', 'dem1']],
  涸沢ヒュッテの南の石段: ['涸沢ヒュッテの南の石段', 'verified', '建物の間を、自然の石を積んだ幅 約 2.2 m の石段で上がることと、左の石積みは記録の写真、両端は空中写真から。段の数は推定', ['photo', 'yamap']],
  天狗ノ頭の逆層スラブ: ['逆層スラブの一枚岩', 'verified', '茶と灰のつるつるの一枚岩が斜めに続くことは記録の写真から。広がりは推定', ['yamap']],
  青ガレ: ['青ガレ', 'verified', '白い石の斜面の広がり（幅 約 65 m）と、道が横切る所は空中写真から。石の 1 つずつの形と、名前の板の位置は推定', ['photo', 'dem1']],
  本谷橋の先の大きな石の急登: ['本谷橋の先の大きな石の急登', 'verified', '道の線と高さは 1 m 標高から。大きな石が敷かれ、丸太の段がないことは 2026 年 6 月の記録の写真から。石の 1 つずつの形は推定', ['dem1', 'yamap', 'pics']],
  クロユリスラブ: ['クロユリスラブ', 'estimated', '傾いた大きな一枚岩を横切ることは記録の写真から。区間の端（±30 m）と幅は推定', ['yamap', 'pics']],
  南稜の角材の階段: ['南稜の角材の階段', 'estimated', '2 本の太い角材の間に段を渡した作りは 2025 年 9 月の写真から。端（±30 m）は写真の撮影時刻と標高から。段の数と寸法は推定。2026 年の様子は確かめていない', ['yamap', 'dem1', 'pics']],
  南稜の新しい角材の階段: ['南稜の新しい角材の階段', 'estimated', '新しい木の色と、金具と土留めの角材があることは 2025 年 9 月の写真から。端（±30 m）は写真の撮影時刻と標高から。段の数と寸法は推定', ['yamap', 'dem1', 'pics']],
  北穂高小屋から北峰への石段: ['北穂高小屋から北峰への石段', 'verified', '小屋のわきから北峰へ、石を積んだ段で上がることは 2021・2024 年の写真から。線は空中写真（±3 m）から。段の数は推定', ['photo', 'yamap', 'dem1']],
  山頂直下の階段: ['山頂直下の階段', 'verified', '線と折れる所（±2 m）は空中写真から。幅と段の高さは推定', ['photo', 'pics']],
};
/** 谷川岳の区間（ways.ts）のうち、端や順番に書き分けがあるもの */
const WAY_NABEWARI: Record<string, Row> = {
  西山林道の砂利の道: ['西山林道の砂利の道', 'verified', '砂利の林道であることは 2026 年 12 月の記録の写真から。線は、1 m 標高に出る道の段に合わせた（本沢から先は地図の線）。幅約 3 m と落ち葉の量は推定', ['yamap', 'dem1']],
  鍋割山荘の下のすのこの階段: ['鍋割山荘の下のすのこの階段', 'verified', '横板をすき間をあけて並べた幅約 1.2 m の階段、両わきの杭とロープ、背の高いススキ、上の半分に石がまじることは 2020 年と 2026 年の写真から。両端の位置と段の数は推定', ['yamap', 'dem1']],
  木のはしご階段: ['木のはしご階段', 'verified', '丸太 2 本に角材を渡した 7 段の階段があることは 2026 年 12 月の写真から。位置（±60 m）と寸法は推定', ['yamap']],
  後沢乗越の先のやせ尾根: ['後沢乗越の先のやせ尾根', 'verified', '両側が落ちた、砂利まじりのやせ尾根であることは記録の写真と 1 m 標高から。道の幅は推定', ['yamap', 'dem1']],
  金冷シの西の丸太の階段: ['金冷シの西の丸太の階段', 'estimated', '傾きから、丸太の階段があると見た推定', ['dem5']],
};
const WAY_TANIGAWA: Record<string, Row> = {
  天神平から熊穴沢への厚い板の木道: ['天神平から熊穴沢への厚い板の木道', 'estimated', '厚い縦板に滑り止めの細い横木を打った、幅の広い木道が大部分を占めることは 2025 年 10 月の写真から。木道の切れ目の位置は推定', ['yamap', 'pics']],
  熊穴沢避難小屋の上の岩の溝: ['熊穴沢避難小屋の上の岩の溝', 'verified', '深くえぐれた白っぽい岩の溝と、中に垂れる 1 本のロープは 2026 年 7 月の写真から。深さと端の位置は推定', ['yamap', 'dem1']],
  天神尾根の1つ目の鎖場: ['天神尾根の1つ目の鎖場', 'verified', '鎖があることは記録の写真から。端の位置は推定', ['yamap', 'dem1']],
  天神尾根の2つ目の鎖場: ['天神尾根の2つ目の鎖場', 'verified', '天狗の留まり場の手前にあり、右が切れ落ちて鎖が山側にあることは記録の写真と標高から。端の位置は推定。ここから上に鎖はない', ['yamap', 'dem5']],
  天狗の留まり場の先の短い木道: ['天狗の留まり場の先の短い木道', 'estimated', 'あることは写真から。位置は推定', ['pics']],
  ササの中の土止めの階段: ['ササの中の土止めの階段', 'verified', '横木で土を止めた形は写真から。端の位置と段の数は推定', ['pics', 'dem5']],
  肩の広場の下の枕木の階段: ['肩の広場の下の枕木の階段', 'verified', '板 2 枚で 1 段、木の杭、間の砂利、両わきの緑のロープは 2025 年 10 月の写真から。位置は空中写真でも板の列が見える。幅と段の寸法は推定', ['photo', 'pics']],
  'ガレ沢のコルの上の岩の溝': ['ガレ沢のコルの上の岩の溝', 'verified', '両側を岩にはさまれた溝に約 30 m の鎖があることは記録の写真から。端の位置は推定', ['yamap', 'dem5']],
  ラクダの背の岩の道: ['ラクダの背の岩の道', 'verified', '階段も木道もない岩の尾根であることは 2025〜2026 年の写真から。岩の 1 つずつの形と、印の位置は推定', ['yamap', 'pics']],
  西黒尾根の岩の道: ['西黒尾根の岩の道', 'verified', '階段も木道もない岩の尾根で、岩に黄色い短い線の印が付くことは 2025〜2026 年の写真から。印の 1 つずつの位置は推定', ['yamap', 'pics']],
  氷河の跡の滑らかな一枚岩: ['氷河の跡の滑らかな一枚岩', 'estimated', 'ガレ沢のコルとザンゲ岩の間にあることは記録の順番から。位置と大きさは推定', ['yamap']],
  肩の広場のへりの砂利の道: ['肩の広場のへりの砂利の道', 'estimated', '広場の砂利が道に続くことは空中写真から。幅と端の位置は推定', ['photo']],
  ササの中の石くずの道: ['ササの中の石くずの道', 'verified', 'ザンゲ岩から肩の広場まで、ササの中に石くずの道が続くことは 2025 年 10 月の写真から。幅は推定', ['pics']],
};
const CHAIN3: Row = ['西黒尾根の鎖場', 'estimated', 'ラクダの背の手前に鎖場が 3 つ並ぶことと、縦に割れた一枚岩・滑り台のような一枚岩の形は記録の写真から。位置は、傾きの急な所に合わせた推定（±40 m）', ['yamap', 'dem5']];
/** 谷川岳の名前のある岩（granite.ts の ROCKS_TANIGAWA） */
const ROCK_TANIGAWA: Record<string, Row> = {
  天狗の留まり場: ['天狗の留まり場', 'estimated', '空中写真に写る大きな岩を、この岩とみなした（記録の標高は 1,665 m、国土地理院の標高ではここは約 1,678 m）。丸い形と高さ（約 5 m）は写真から。寸法と、道が岩のどちら側を通るかは推定', ['photo', 'yamap', 'dem5']],
  天神ザンゲ岩: ['天神ザンゲ岩', 'verified', '1,820 m という標高の記録と、空中写真の岩の位置が合う。灰色の波打った一枚岩の形は写真から。寸法は推定', ['photo', 'yamap', 'dem5']],
  ザンゲ岩: ['ザンゲ岩', 'verified', '道のすぐ左の丸い大岩。位置は空中写真、形と高さ（約 5 m）は写真から。寸法は推定', ['photo', 'pics']],
  ラクダの背のこぶ: ['ラクダの背のこぶ', 'estimated', '岩のこぶが並ぶことは写真から。1 つずつの位置と大きさは推定', ['pics']],
};
/** 谷川岳の小物（同じ種類でも、ほかの山とは根拠がちがう） */
const BIT_TANIGAWA: Partial<Record<RouteBitKind, Row>> = {
  cairn: ['肩の広場のケルン', 'estimated', '平たい石を積んだ塔の上に黒い鉄の柱と細長い札が立つことは 2025 年 10 月の写真から。位置は空中写真の影から、高さは推定', ['photo', 'pics']],
  drum: ['肩の小屋のトイレ', 'estimated', 'クリーム色の円筒のトイレが 3 基並ぶことは記録の写真から。並び方と寸法は推定。建て替えの工事が進むと変わる', ['pics', 'yamap']],
  pylon: ['送電線の鉄塔', 'estimated', '道が 4 本の脚の間を通ることは写真と空中写真から。高さと腕の形は推定。電線は、向きが分からないので描いていない', ['photo', 'pics']],
  natural: ['巌剛新道の石標', 'estimated', 'ガレ沢のコルに、三角の自然石に付けた板があることは写真から。向きと大きさは推定', ['pics']],
  stick: ['岩の名前の白木の棒', 'estimated', '天狗の留まり場・天神ザンゲ・ザンゲ岩・ラクダの背に、石で囲んだ白木の棒の板があることは写真から。細かい位置は推定', ['pics']],
  board: ['案内の板', 'estimated', '板があることと字は 2025 年 10 月の写真から。位置と大きさは推定', ['pics']],
};
/** 道ばたの小物（routebits.ts）：まとめて 1 か所に書く */
const BIT: Partial<Record<RouteBitKind, Row>> = {
  disc: ['岳沢の番号札', 'estimated', '登山口から岳沢小屋まで、丸い木の札が 10 番から 1 番へ減っていくことは記録の写真から。10・7・1 番の場所は写真と目印から、ほかの番号は間を等しく割った推定', ['yamap']],
  letters: ['岩に書いた地名', 'verified', '重太郎新道の雷鳥広場・岳沢パノラマ・カモシカの立場に、岩へ白いペンキで地名が書いてあることは記録の写真から。場所は ±40 m、岩の形は推定。字の形は写していない', ['yamap']],
  brace: ['長いハシゴの根もと', 'estimated', '丸太とワイヤーで支えていることは記録の写真から。丸太の太さと、ワイヤーの張り方は推定', ['yamap']],
  pegs: ['岩に打った足場の鉄', 'estimated', '飛騨泣きと、涸沢岳の下のチムニー状の岩に足場の鉄があることは記録から。数、形、場所は推定', ['yamap']],
  blades: ['馬の背の薄い岩', 'estimated', '縦に薄く割れた灰緑の岩が刃のように並び、鎖がないことは記録の写真から。1 枚ずつの形と並びは推定。尾根の幅は標高データのままなので、実物より広く見えるところがある', ['yamap', 'dem1']],
  num: ['番号標識', 'verified', '46 本のうち 34 本の場所は、小屋や分岐の目印と、2026 年 5 月の記録の撮影時刻、警察の図から（±25 m）。1・3・4・6〜11・19・35・41 番は両どなりの間を割った推定。道のどちら側かも推定。電話番号と団体名は入れていない', ['yamap', 'pics']],
  pillar: ['登山口の門柱と案内板', 'estimated', '石の門柱と字、案内板があることは写真から。大きさ、向き、絵地図の中身は推定', ['pics']],
  tap: ['配水場の柵と蛇口', 'estimated', 'あることは記録から。形と細かい位置は推定', ['yamap']],
  low: ['低いベンチ', 'estimated', 'あることと台数は記録の写真から。向きと細かい位置は推定', ['pics']],
  gabion: ['石を詰めた護岸', 'estimated', '川の側に約 30 m 続くことは記録の写真から。高さと厚みは推定', ['pics']],
  wall: ['低い石積みの広場', 'estimated', '石積みと丸太のベンチがあることは写真から。広さと高さは推定', ['pics']],
  plank: ['渡し板', 'estimated', '短い板を渡した所があることは写真から。位置と長さは推定', ['pics']],
  mark: ['登山口の柱', 'estimated', '太い木の柱に山の名と標高を書いた柱があることは写真から。細かい位置は推定', ['pics']],
  postbox: ['登山ポスト', 'estimated', 'あることは写真から。形と位置は推定', ['pics']],
  stick: ['石で囲んだ小さな板', 'estimated', 'Sガレと標高 3000 m に、白木の棒を石で囲んで立てた板があることは記録の写真から。標高 3000 m の板の所は 1 m 標高で 2,998 m。細かい位置は推定', ['pics', 'dem1']],
  seat: ['小屋の前のベンチと机', 'estimated', '砂利のテラスに長い木のベンチ 2 台と机があることは 2021 年 8 月の写真から。並べ方は推定', ['pics']],
  board: ['案内の板', 'estimated', '横尾から涸沢の地名の板は、並ぶ順が 2026 年 6 月の記録から、位置は ±80 m の推定。合戦小屋の緑の板と、「あと 10 分」などの板があることと字は写真から。岳沢の登山口の板と風穴の札、奥穂高岳の先の注意書き、涸沢ヒュッテの札の字は記録の写真から（風穴の場所は、山行記録の地図の目印から）。位置と大きさは推定', ['yamap', 'pics']],
  nobori: ['のぼり', 'estimated', '小屋の前に青いのぼりが立つことは写真から。位置は推定', ['pics']],
  sankaku: ['合戦沢ノ頭の三角点', 'estimated', '石で囲んだ三角点と丸太の長いすがあることは写真から。道のどちら側かは推定', ['vector', 'pics']],
  logrow: ['丸太の土留め', 'estimated', 'テント場の段と丸太の土留めは空中写真と記録の写真から。段の高さと傾きは推定', ['photo', 'pics']],
  cable: ['合戦小屋の荷揚げケーブル', 'estimated', '道の上を越えることは記録から。線の向き、両端の位置、高さは推定', ['yamap', 'dem5']],
  relief: ['切通岩のレリーフ', 'estimated', '岩に埋めた、顔の浮き彫りの銅板があることは記録の写真から。だれの顔とも分からない形にして、字は入れていない。位置と大きさは推定', ['yamap']],
  paint: ['岩のペンキの印', 'estimated', '白い丸と矢印があることは写真から。1 つずつの位置は推定', ['pics']],
};
/** 丹沢の小物（同じ種類でも、北アルプスとは根拠が違う物） */
const BIT_TANZAWA: Partial<Record<RouteBitKind, Row>> = {
  ...BIT,
  gate: ['西山林道の門', 'verified', '灰色の柱 2 本と黄色い帯の低い鉄の扉は 2026 年 12 月の記録の写真から。わきを歩いて通る。細かい位置は推定', ['yamap']],
  net: ['青緑の獣よけの網', 'estimated', '門の手前の道ばたに、丸太の土止めと並んで続くことは 2026 年 12 月の写真から。続く長さと、道のどちら側かは推定', ['yamap']],
  trisign: ['国定公園の三角の看板', 'estimated', '門のわきに大きな三角の木の看板があることは写真から。大きさと細かい位置は推定。マークは描いていない', ['yamap']],
  statue: ['銅像と案内板', 'estimated', '二俣の手前の道ばたに銅像があることは記録から。位置（±80 m）は推定。像の姿は写していない', ['yamap']],
  depot: ['小屋へ運ぶ水の置き場', 'verified', '西山林道の終点の、材木の台に水のボトルを並べた置き場と、白い案内の板は 2026 年 12 月の写真から。台の大きさと細かい位置は推定', ['yamap']],
  falls: ['岩の壁の細い滝', 'estimated', 'ミズヒ沢を渡った先の岩の壁に細い流れが落ちることは写真から。位置と高さは推定', ['yamap']],
  stake: ['後沢乗越の赤い杭', 'verified', '乗越に赤い杭があることは写真から。細かい位置は推定', ['yamap']],
  treetag: ['マツの幹の黄色い札', 'estimated', '後沢乗越の少し上にあることは写真から。位置は推定', ['yamap']],
  logrow: ['丸太の土止め', 'estimated', '杉林の道ばたと小丸の休み場に、丸太の土止めがあることは記録の写真から。端の位置は推定', ['yamap']],
  board: ['案内の板', 'estimated', '林道の門の行き先の板、鍋割山の説明の板、小丸尾根の注意の板があることは記録の写真から。細かい位置と向き、一部の字は推定', ['yamap']],
};
const HUT_REST: Row = ['建物', 'estimated', '外形・向き・棟の数は地図から、屋根の色は空中写真から。壁の色・階数・玄関の側は推定', ['vector', 'photo']];
const PAD: Record<string, Row> = {
  槍ヶ岳山荘: ['ヘリポート', 'verified', '山荘の前の広場と取り付きのあいだの平地。広さと H の向き・大きさは推定', ['photo', 'dem5']],
  穂高岳山荘: ['ヘリポート', 'verified', '空中写真に直径約 9 m の円と H', ['photo', 'yamap']],
  涸沢ヒュッテ: ['ヘリポート', 'verified', '空中写真に H の印。まわりの面の作りは推定', ['photo']],
  南岳小屋: ['ヘリポート', 'estimated', '写真に木を並べた H がある。位置は 5 m ほどのずれがありうる', ['yamap']],
  西穂山荘: ['ヘリポート', 'estimated', 'ならした地面はあるが、印は確かめられないので描いていない', ['yamap', 'photo']],
};
/** 岩稜の鎖・ハシゴ：あることを確かめた区間と、位置まで決めきれない区間 */
const GEAR_SURE = /獅子鼻の長いハシゴ|穂高岳山荘のすぐ上/;
/** 写真に付いた座標が、何件かの記録でそろう所 */
const GEAR_NOTE: Record<string, Row> = {
  '中岳の直下のハシゴ（下）': ['中岳の直下のハシゴ（下）', 'verified', '中岳の北の直下に、約 70° の鉄のハシゴが 2 本続き、その上に鎖があることは記録の写真と座標から。1 本ごとの長さ（ここでは約 6 m）は 1 m 標高からの推定', ['yamap', 'dem1']],
  '中岳の直下のハシゴ（上）': ['中岳の直下のハシゴ（上）', 'verified', '2 本続きの上の 1 本。長さは 1 m 標高からの推定', ['yamap', 'dem1']],
  '中岳の直下の鎖': ['中岳の直下の鎖', 'verified', 'ハシゴの上に鎖があることは記録の写真から。始まりと終わりは推定', ['yamap', 'dem1']],
  'D 沢のコルの手前のハシゴ（下）': ['D 沢のコルの手前のハシゴ（下）', 'verified', '約 4 m のハシゴの先に、短い 1 本が続くことは記録の写真と座標から。短いほうの長さは推定', ['yamap', 'dem1']],
  'D 沢のコルの手前のハシゴ（上）': ['D 沢のコルの手前のハシゴ（上）', 'verified', '2 本続きの上の短い 1 本。場所は記録の写真の座標から。長さと角度は推定', ['yamap', 'dem1']],
  '重太郎新道の長いハシゴ': ['重太郎新道の長いハシゴ', 'verified', '長さ 7〜8 m、約 75° で、根もとを丸太とワイヤーで支えることは記録の写真から。場所は写真の座標。ゲームの高さは 1 m 標高に合わせて約 6.4 m', ['yamap', 'dem1']],
  '岳沢パノラマの上のハシゴ（下）': ['岳沢パノラマの上のハシゴ（下）', 'verified', '2 本続きのハシゴの場所は記録の写真の座標から。1 本ごとの長さは 1 m 標高からの推定', ['yamap', 'dem1']],
  '岳沢パノラマの上のハシゴ（上）': ['岳沢パノラマの上のハシゴ（上）', 'verified', '2 本続きのハシゴの場所は記録の写真の座標から。1 本ごとの長さは 1 m 標高からの推定', ['yamap', 'dem1']],
  '紀美子平の下の短いハシゴ': ['紀美子平の下の短いハシゴ', 'estimated', '紀美子平と雷鳥広場の間に短いハシゴが 1 本あることは記録から。場所と長さは推定', ['yamap', 'dem1']],
  '吊尾根の最低コルの前後': ['吊尾根の最低コルの前後', 'estimated', '最低コルの前後に約 30 m の鎖があることは記録から。場所は ±100 m の推定', ['yamap', 'dem1']],
  '天狗ノ頭の逆層スラブ': ['天狗ノ頭の逆層スラブ', 'verified', '天狗ノ頭の西に、茶と灰のつるつるの一枚岩が斜めに続き、黒い鎖が 1 本下がることは記録の写真と座標から。鎖の端は推定', ['yamap', 'dem1']],
  'ロバの耳': ['ロバの耳', 'estimated', '黒っぽい岩壁を足幅の棚で横切り、鎖があることは記録の写真から。始まりと終わりは推定', ['yamap', 'dem1']],
  東鎌尾根の三連ハシゴ: ['東鎌尾根の三連ハシゴ', 'verified', '位置は何件かの記録の写真の座標、登る高さ（約 15 m）は 1 m 標高から。黒い細い鉄のハシゴが 3 本続くことと、赤茶の岩は写真から。1 本ごとの長さと、まわりの岩の形は推定', ['yamap', 'dem1']],
  切通岩のハシゴ: ['切通岩のハシゴ', 'estimated', '切通岩の場所は地図の名前から、鎖で下って短い鉄のハシゴで鞍部に下りることは記録の写真から。ここには 10 m 標高しかなく、切れ込みの深さ（約 8 m）と、両わきの岩の形は推定', ['vector', 'dem10', 'yamap']],
  切通岩の鎖: ['切通岩の鎖', 'estimated', 'あることは記録の写真から。始まりと終わりは推定', ['yamap']],
  赤岩岳のそばの短い鎖: ['赤岩岳のそばの短い鎖', 'estimated', 'やせ尾根に短い鎖が 1 か所あることは記録から。位置は ±150 m の推定', ['yamap']],
  西岳の下の横切りの鎖: ['西岳の下の横切りの鎖', 'estimated', '約 6 m の横切りの鎖があることは記録の写真から。位置は推定', ['yamap']],
};
/** 丸太のハシゴ（東鎌尾根） */
const GEAR_LOG = /丸太のハシゴ|西岳の下り始めの短いハシゴ/;
const GEAR_AT = /前常念岳の手前|燕山荘の手前|西岳の下|東鎌尾根の三連ハシゴ|ザイテングラートの/;

/** 山の池とテント場 */
/** 頂上に立つ物（sim/summits.ts） */
const SUMMIT: Record<string, [Sure, string, SourceId[]]> = {
  奥穂高岳: ['verified', '石を積んだ高い台の上に木の小さい祠、となりに方位盤があることは写真から。台と祠の寸法、道のどちら側かは推定', ['pics']],
  常念岳: ['verified', '灰色の木の小さい祠（高さ約 1 m）、丸い石の台の方位盤と金属の輪 2 本、黒い矢羽の道標は写真から。並びと間隔は推定', ['pics']],
  三俣蓮華岳: ['verified', '三角点の場所は国土地理院の地図から。前はゲームの頂上が約 65 m 西にあったので直した。木の頂上標の形は推定', ['vector', 'pics']],
  双六岳: ['verified', '三角点の場所は国土地理院の地図から。道標があることは記録から。頂上標と道標の形と位置は推定', ['vector', 'pics']],
  大喰岳: ['estimated', '小さい木の標識があることは記録の写真から。形と字は推定', ['pics']], 中岳: ['estimated', '小さい木の標識があることは記録の写真から。形と字は推定', ['pics']], 南岳: ['estimated', '小さい木の標識があることは記録の写真から。形と字は推定。三角点の場所は国土地理院の地図から', ['vector', 'pics']],
  ジャンダルム: ['verified', '平たい割れ石の頂上に、焦げ茶の箱形の標識（高さ 約 0.6 m）があり、上の面に山の名と標高の白い字、黄色い帯があることは記録の写真から。標識の細かい位置と向きは推定', ['yamap']],
  蝶ヶ岳: ['estimated', '木の頂上標があることは記録の写真から。柱か板かは推定', ['pics']],
};
/** 穂高の、道標と休める平場 */
const HOTAKA_AT: [string, Sure, number, number, string][] = [
  ['紀美子平', 'verified', 36.281268, 137.658067, '小さい平らな岩の段に道標が 1 本あることは記録の写真から。平場の広さは推定'],
  ['天狗のコル', 'verified', 36.284568, 137.637696, '灰色に枯れた角材に、白い字の腕が 3 本（西穂高岳・奥穂高岳・岳沢）あることと、砂利の小さい平場は記録の写真から。広さと、道のどちら側かは推定'],
  ['吊尾根の最低コルの道標', 'estimated', 36.284845, 137.654933, '小さい道標があることは記録から。場所は ±60 m の推定、腕の字も推定'],
  ['A 沢のコル', 'estimated', 36.307086, 137.650286, '休める狭い平場にした。広さは推定'],
  ['滝谷展望台', 'estimated', 36.306003, 137.651179, '休める狭い平場にした。場所と広さは推定'],
];
const POND_REST: [Sure, string, SourceId[]] = ['verified', '岸の形は空中写真、水面の高さは 1 m 標高から。深さ、水の色、岸の泥の幅は推定', ['photo', 'dem1']];
const POND: Record<string, [Sure, string, SourceId[]]> = {
  鷲羽池: ['verified', '岸の形と青い水は空中写真から。水面の高さは 10 m 標高からなので推定。深さ、岸の砂の幅も推定', ['photo', 'dem10']],
  妖精ノ池: ['verified', '岸の形は空中写真から。水面の高さは 10 m 標高からなので推定。深さ、夏の終わりに減る水の量も推定', ['photo', 'dem10']],
  蝶ヶ池: ['estimated', '場所は地図の名前の位置と、1 m 標高に出る山荘の南のくぼ地から。空中写真に水は写っていないので、形、深さ、夏の終わりに減る水の量は推定', ['vector', 'dem1']],
};
/** 滝（sim/falls.ts） */
const FALL: Record<string, [Sure, string, SourceId[]]> = {
  白出大滝: ['verified', '岩の溝を何段にも落ちる形は記録の写真、場所と高さ（35 m の間に約 37 m 下がる）は 1 m 標高から。水の幅と量、岩の並びは推定', ['dem1', 'pics']],
  不動滝: ['estimated', '5 m 標高に出る約 12 m の段の所に置いた（地図の名前の約 30 m 北西）。落差、水の幅、岩の並びは推定', ['vector', 'dem5']],
  大滝: ['verified', '早戸大滝。場所と崖の形は 1 m 標高から（測った高さは約 42 m。案内では落差 50 m、上の段 40 m と下の段 10 m）。水の幅と岩の並びは推定', ['vector', 'dem1', 'search']],
  琵琶滝: ['verified', '崖の口から細く弧を描いて落ちる形は写真から。場所（±5 m）、落差 4.6 m、崖の形と幅は推定。まわりの柵や灯籠はまだ置いていない', ['pics', 'dem1']],
  蛇滝: ['verified', '西の棚から東の谷へ落ちる場所と高さ（約 4 m）は 1 m 標高から。水の幅、岩の並びは推定', ['vector', 'dem1']],
};
const TENT: Record<'verified' | 'estimated', [Sure, string, SourceId[]]> = {
  verified: ['verified', '場所は空中写真のテントや砂地から。張る範囲の端と、テント 1 つずつの場所は推定', ['photo']],
  estimated: ['estimated', '場所は小屋の案内や記録と、空中写真の平らな所から決めた推定。張る範囲も推定', ['photo', 'yamap']],
};
const cache = new WeakMap<object, Omit<Evidence, 'd'>[]>();
function all(t: Terrain): Omit<Evidence, 'd'>[] {
  const old = cache.get(t.places);
  if (old) return old;
  const out: Omit<Evidence, 'd'>[] = [];
  const put = (x: number, z: number, [name, sure, text, from]: Row) => out.push({ name, sure, text, from, x, z });
  const ll = (lat: number, lon: number) => { const [x, z] = fromLonLat(t, lon, lat); return { x, z }; };
  for (const s of t.spans) { const e = SPAN_NOTE[s.style]; put(...spanXZ(s, s.len / 2, 0), [s.name || '徳沢の沢の橋', ...e]); }
  for (const w of t.ways) if (w.form !== 'path') { const p = wayPoint(t, w, 0.5); put(p.x, p.z, WAY_SURE[w.name] ?? WAY_NABEWARI[w.name] ?? WAY_TANIGAWA[w.name] ?? (/^西黒尾根の.つ目の鎖場/.test(w.name) ? CHAIN3 : null) ?? [w.name, 'estimated', '階段・木道・岩の形と、並ぶ順は記録の写真から。区間の端は 30〜80 m ずれている可能性がある。幅と段の高さは推定', ['yamap', 'pics']]); }
  for (const b of t.blds) if (b.own && (OWN[b.own] ?? OWN_ENZAN[b.own])) put(b.x, b.z, OWN[b.own] ?? OWN_ENZAN[b.own]);
  // 小物は、同じ種類の物が 150 m より離れるごとに 1 つ
  const B = t.region.id === 'tanigawa' ? BIT_TANIGAWA : t.region.id === 'tanzawa' ? BIT_TANZAWA : BIT;
  for (const k of Object.keys(B) as RouteBitKind[]) {
    const at: { x: number; z: number }[] = [];
    for (const q of t.marks?.things ?? []) if (q.kind === k && !at.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 150)) { at.push(q); put(q.x, q.z, B[k]!); }
  }
  if (t.region.id === 'tanigawa') {
    for (const q of rocksOf(t)) put(...rockMid(t, q), ROCK_TANIGAWA[q.name ?? 'ラクダの背のこぶ']);
    const p = ll(36.833, 138.9306); put(p.x, p.z, ['肩の広場', 'verified', 'ササのない砂利の広場の形は、空中写真をなぞった（誤差 3〜5 m）。地面の高さは 5 m 標高から', ['photo', 'dem5']]);
    for (const n of ['トマの耳', 'オキの耳']) { const k = placeByName(t, n), s = k?.top ?? k; if (s) put(s.x, s.z, [`${n}の柱`, 'estimated', '角材の柱に白い縦の字、黄色い頭と、まわりの岩・土の色は 2025 年 10 月と 2026 年 5 月の写真から。柱と岩の寸法、細かい位置は推定。山頂の高さは標識に合わせた', ['pics']]); }
  }
  const tn = t.marks?.tono;
  if (tn) {
    put(tn.marker.x, tn.marker.z, ['塔ノ岳の山頂標', 'verified', 'はちみつ色の丸太 3 本、橙色の板に黒い縦の字、銅色のふた、東向き（±8°。正面から見ると後ろに富士山）は 2026 年 11〜12 月の記録の写真から。高さ 4 m・2.9 m・2 m と太さ、位置（±3 m）は推定', ['yamap', 'pics']]);
    for (const w of tn.lanes) put(w.x0 + (w.s * w.d * w.n) / 2, (w.z0 + w.z1) / 2, [w.s < 0 ? '西のまっすぐな段' : '東のまっすぐな段', 'estimated', '2026 年秋に整備された、角材で縁どった砂利の段。あることと作りは 2026 年 9〜12 月の写真から。位置（±3 m）、段の数と奥行きは推定', ['yamap', 'pics']]);
    put(tn.arc.x, tn.arc.z + tn.rows[2].r1, ['南の弧の段', 'verified', '弧の向きと範囲は空中写真（2016 年）、新しい角材の色は 2026 年の写真から。段の数と高さは推定', ['photo', 'dem5', 'pics']]);
    put(tn.table.x, tn.table.z, ['大きな方位盤', 'estimated', '円い石の台 2 段に円い卓がのる形は 2026 年 9 月の写真から。位置（±3 m）と寸法は推定', ['yamap', 'pics']]);
    put(tn.disc.x, tn.disc.z, ['低い方位盤', 'verified', '位置は空中写真の白い円、円いみかげ石の台は写真から。直径 約 2.4 m は推定', ['photo', 'pics']]);
    put(tn.mound.x, tn.mound.z, ['石碑と石仏の塚', 'estimated', '石を積んだ塚に、石碑 3 つと石仏 2 体が東を向いて並ぶことは写真から。塚の形、石仏と小さな灯籠の寸法は推定。石碑の字は描いていない', ['yamap', 'pics']]);
    put(tn.solar.x, tn.solar.z, ['太陽光パネルの台', 'estimated', '山荘の南東に、壁のない銀色の枠とパネル、黄色と青のタンクがあることは 2026 年の写真から。傾きと枚数は推定', ['yamap', 'pics']]);
    put(tn.x + 0.5, tn.z - 26, ['敷石の広場', 'estimated', '広場のまん中から山荘の前まで、平たい石を敷いてあることは 2026 年の写真から。敷いた範囲と、石の 1 つずつの形は推定', ['yamap', 'pics']]);
  }
  if (t.region.id === 'fuji') { const p = placeByName(t, '剣ヶ峰'); if (p) { const q = summitSpots(t, p); put(q.x, q.z, ['剣ヶ峰の頂上', 'verified', '山の名前を彫った石の柱と三角点があることは写真から、三角点の場所は国土地理院の地図から。石の柱の寸法と、道からの向きは推定（ゲームの道は本当の頂上の約 17 m 東を通る）', ['vector', 'pics']]); } }
  if (t.region.id === 'alps') {
    for (const q of ROCKS) if (q.name && ROCK[q.name]) { put(...rockMid(t, q), ROCK[q.name]); }
    put(...graniteXZ(t, -60, -100), ['燕岳の白い砂れき', 'verified', '白い花こう岩の砂の広がりは空中写真から測った（ふちの誤差は 3〜5 m）。日かげで見分けにくい所は推定。地形は 10 m 間隔の標高のまま', ['photo', 'dem10']]);
    const Y = t.yari;
    if (Y) {
      const at = (r: number) => [Y.x + Y.fx * r, Y.z + Y.fz * r] as const;
      put(...at(50), ['穂先のルート・鎖・ハシゴ', 'estimated', '順番と本数は紹介ページと写真から。位置は写真と地形を重ねて決めたので、数 m のずれがありうる', ['spire', 'dem5', 'yamap']]);
      put(...at(20), ['穂先の形', 'verified', '5 m 間隔の標高を読み直した形。頂の岩場の 2〜3 m だけ、寸法に合わせて尖らせた', ['dem5']]);
      put(Y.x, Y.z, ['山頂の岩場と祠', 'estimated', '広さ（長さ 13 m・幅 4.4 m ほど）と祠の位置は、動画と写真で人の背丈と比べて測った', ['yamap', 'dem5']]);
      const k = koyariRail(t)?.top;
      if (k) put(k[0], k[2], ['小槍', 'estimated', '塔の形は標高から 4 m 高くした。登る道・段・懸垂下降の線は推定', ['dem5', 'hutinfo']]);
    }
    for (const g of ALPS_SEGS) { const a = ll(...g.a); put(a.x, a.z, [g.kind === 'stairs' ? '階段' : '木道', 'verified', '区間は地図で確かめた。段の数と形は推定', ['osm']]); }
    for (const g of ALPS_RUNS) { const a = ll(...g.a); put(a.x, a.z, [g.name, g.sure, g.sure === 'verified' ? '何件かの記録の写真の座標と説明から。区間の端と段の数は推定' : '記録 1 件の写真の座標から。区間の長さは推定', ['yamap', 'dem10']]); }
    for (const h of HUTS) { const p = placeByName(t, h.name); if (p) put(p.x, p.z, HUT[h.name] ?? HUT_REST); }
    for (const p of t.ponds?.list ?? []) put(p.x, p.z, [p.name, ...(POND[p.name] ?? POND_REST)]);
    for (const f of fallsOf(t)) if (FALL[f.name]) put(f.pool.x, f.pool.z, [f.name, ...FALL[f.name]]);
    for (const n of Object.keys(SUMMIT)) { const p = placeByName(t, n); if (p) { const q = summitSpots(t, p); put(q.x, q.z, [n, ...SUMMIT[n]]); } }
    for (const p of t.places) if (p.kind === 'tentsite' && p.tentOf && TENT_SITES[p.tentOf]) put(p.x, p.z, [p.name, ...TENT[TENT_SITES[p.tentOf].sure]]);
    if (t.yokoo) put(...yokXZ(36, 0), ['横尾大橋', 'verified', '位置・長さ（塔から塔まで 72 m）・吊り材の間隔・石段の形は空中写真で、塔の高さと段の数は記録の写真で測った。床と水面の標高、対岸の坂、部材の太さは推定', ['photo', 'dem5', 'osm']]);
    if (t.kappa) put(TAS.x, TAS.z, ['穂高橋と田代橋', 'verified', '中州をはさんで並ぶ 2 本の橋。位置・長さ・幅は空中写真、岸と中州の高さは測量の標高で測った。床の高さ、桁の厚み、欄干の寸法は写真からの推定', ['photo', 'dem5']]);
    if (t.kappa) {
      put(HAISHO.x, HAISHO.z, ['穂高神社奥宮', 'estimated', '社務所・休憩所・本殿の位置と大きさは地図の外形から、拝所・本殿・狛犬・社務所の形は旅の記録の写真から。地面の高さは 1 m 標高で確かめた。拝所の細かい位置、建物の高さ、色は推定', ['vector', 'photo', 'dem1', 'search']]);
      put(TORII.x, TORII.z, ['奥宮の鳥居', 'estimated', '位置は地図の点、柱・笠木・金具の形は写真から。地面の高さは 1 m 標高で確かめた。鳥居の高さは推定', ['osm', 'dem1', 'pics']]);
      put(OKU.x, OKU.z, ['明神池', 'verified', '岸の形・浅い砂地・岩の小島・桟橋・御船の位置は空中写真、水面の高さは測量の標高で測った。水の深さ、小島の木、流木と立ち枯れの木の形は推定', ['photo', 'dem5']]);
      put(6543, 19668, ['上高地バスターミナル', 'estimated', '駐車場の区画線・舗装・屋根の形・テーブルの並びは空中写真、建物の位置は地図の外形、インフォメーションセンターと観光センターの形は旅の記録の写真から。地面の高さは 1 m 標高で確かめた。建物の高さ・色・お手洗いと郵便局の細かい形、停まっているバスと車の数は推定', ['photo', 'vector', 'dem1', 'search']]);
      put(6885, 19290, ['上高地ビジターセンター', 'estimated', '北東の高い棟と南西の低い棟、玄関、縁側の石段、丸石の塀、手すりのテラス、壁の色分けは外観の写真と見比べた。屋根の外形・棟の線・塀の位置・前のテラスは空中写真から。地面の高さは 1 m 標高で確かめた。建物の高さ全般、北東の妻、南東の窓、三角の窓の位置、お手洗いは推定', ['pics', 'photo', 'dem1', 'vector']]);
    }
    if (t.shin) put(...shiXZ(40, 0), ['新村橋（架け替え前の吊り橋）', 'verified', '本物は 2022 年の秋から通行止めで、アーチ橋に架け替えている途中。ゲームでは前の吊り橋のまま渡れる。長さ（塔から塔まで 80 m）と柱の間隔は空中写真で、塔の高さは記録の写真で測った。床の標高と部材の太さは推定', ['photo', 'dem5', 'yamap', 'search']]);
    if (t.ichi) {
      put(ICHI.x, ICHI.z, ['一ノ沢登山口', 'verified', '位置は地図の道の終点と、記録の写真の座標。建物の形は写真から。寸法と細かい位置は推定', ['vector', 'yamap']]);
      for (const q of ICHI_SPOTS) { const p = ll(...q.at); put(p.x, p.z, [q.name, 'verified', '位置は記録の写真の座標、標高と距離は現地の標識から。標識が道のどちら側かは推定', ['yamap', 'vector']]); }
      for (const q of ICHI_LOTS) put(q.at.x, q.at.z, [q.name, 'verified', '位置と広さは空中写真から。車の数と色は推定', ['photo']]);
      put((DAM.a.x + DAM.b.x) / 2, (DAM.a.z + DAM.b.z) / 2, ['砂防の堰堤', 'verified', '位置と向きは空中写真から。高さと水通しの幅は推定', ['photo']]);
    }
    for (const q of t.helipads) {
      let best: string | null = null, bd = 200;
      for (const n of Object.keys(PAD)) { const p = placeByName(t, n), d = p ? Math.hypot(p.x - q.x, p.z - q.z) : 1e9; if (d < bd) { bd = d; best = n; } }
      if (best) put(q.x, q.z, PAD[best]);
    }
    for (const [n, sure, lat, lon, text] of HOTAKA_AT) { const p = ll(lat, lon); put(p.x, p.z, [n, sure, text, ['yamap', 'dem1']]); }
    for (const g of RIDGE_GEAR) {
      const [a, b] = gearEnds(t, g), sure = GEAR_SURE.test(g.name);
      const note = GEAR_NOTE[g.name] ?? (GEAR_LOG.test(g.name) ? [g.name, 'estimated', 'あることと並ぶ順は記録の写真から。位置は、1 m 標高で急な所に合わせた ±40 m の推定。長さも推定', ['yamap', 'dem1']] as Row : null);
      if (note) { put((a.x + b.x) / 2, (a.z + b.z) / 2, note); continue; }
      if (GEAR_AT.test(g.name)) { put((a.x + b.x) / 2, (a.z + b.z) / 2, [g.name, 'verified', '位置は、何件かの記録の写真の座標がそろう所。長さと傾きは写真と地形からの推定', ['yamap', 'dem10']]); continue; }
      put((a.x + b.x) / 2, (a.z + b.z) / 2, [g.name, sure ? 'verified' : 'estimated', sure ? 'あることは複数の記録で確かめた。1 本ずつの位置と長さは推定' : '区間にあることは記録から。位置と本数は推定', ['search', 'dem1']]);
    }
  } else {
    const R = PRACTICE.find((r) => r.id === t.region.id);
    const text = { verified: '位置は地図で確かめた。形と色の細かい所は推定', estimated: '位置も推定' };
    for (const q of [...(R?.huts ?? []), ...(R?.points ?? []), ...(R?.heads ?? [])]) { const p = ll(q.lat, q.lon), h = HUT_OKURA[q.name] ?? HUT_TANZAWA[q.name] ?? HUT_TANIGAWA[q.name]; if (!ROCK_TANIGAWA[q.name]) put(p.x, p.z, h ?? [q.name, q.sure, text[q.sure], ['osm', 'photo']]); }
    for (const g of t.region.id === 'tanigawa' ? [] : R?.segs ?? []) { const a = ll(...g.a); put(a.x, a.z, [{ stairs: '階段', board: '木道', rope: 'ロープ', chain: '鎖' }[g.kind], g.sure, g.sure === 'verified' ? '区間は地図で確かめた。段の数と形は推定' : '区間も推定', ['osm']]); }
  }
  // 山頂の位置と高さ
  for (const p of t.places) if (p.kind === 'peak') put(p.x, p.z, ['山頂の位置と標高', 'verified', '地図の標高点と公表の標高から', ['vector', t.region.id === 'alps' ? 'dem10' : 'dem5']]);
  cache.set(t.places, out);
  return out;
}

/** 見ている点の近くの根拠（近い順、同じ物は 1 つだけ） */
export function evidenceNear(t: Terrain, x: number, z: number, r = 180, max = 5): Evidence[] {
  const seen = new Set<string>();
  return all(t).map((e) => ({ ...e, d: Math.hypot(e.x - x, e.z - z) })).filter((e) => e.d < r).sort((a, b) => a.d - b.d)
    .filter((e) => !seen.has(e.name) && !!seen.add(e.name)).slice(0, max);
}
/** どこでも同じ、地形の根拠 */
export function groundEvidence(t: Terrain, x: number, z: number): { text: string; from: SourceId[] } {
  if (t.yari && Math.hypot(x - t.yari.x, z - t.yari.z) < 100) return { text: '地形は 5 m 間隔の標高から、0.75 m の細かさで作り直した', from: ['dem5'] };
  const w5 = t.way.filter((w) => !w.made && fineWeight(w, x, z) > 0.3);
  if (!w5.length && t.way.some((w) => w.made && fineWeight(w, x, z) > 0.3)) return { text: 'ハシゴを立てかけるために作った岩の段。高さと形は推定', from: ['dem10', 'yamap'] };
  if (w5.length && w5.every((w) => w.dem5)) return { text: '地形は 5 m 間隔の標高（航空レーザ測量）から、3 m の細かさで作った。1 m 標高は、ここではまだ公開されていない', from: ['dem5'] };
  if ((t.ridge && fineWeight(t.ridge, x, z) > 0.3) || w5.length) return t.region.id === 'tanigawa' ? { text: '地形は 5 m 間隔の標高（航空レーザ測量）から、3 m の細かさで作った。熊穴沢のあたりは 1 m 間隔の標高がある', from: ['dem5', 'dem1'] } : t.region.id === 'tanzawa' ? { text: '地形は 1 m 間隔の標高（航空レーザ測量）から、3 m の細かさで作った。1 m 標高の無い花立から上は、5 m 間隔の標高で補った', from: ['dem1', 'dem5'] } : { text: '地形は 1 m 間隔の標高（航空レーザ測量）から、3 m の細かさで作った', from: ['dem1'] };
  if (t.region.id === 'alps' && t.sites && onHutDem(t.sites, x, z)) return { text: '小屋の敷地の地形は 5 m 間隔の標高（航空レーザ測量）から、3 m の細かさで作った', from: ['dem5'] };
  return { text: `地形は ${t.cell} m の細かさ。それより小さい岩・段差・木の位置は、本物の写しではない`, from: ['dem10', 'vector'] };
}
