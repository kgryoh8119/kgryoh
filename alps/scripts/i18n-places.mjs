// 地名の英語（ローマ字）の表を作る：地形データの読みがなから。src/i18n/places.json に書く。
// 書き方は指示書 18-7：山は「Mt.＋日本語の名前」、小屋は「名前 (hut)」、定着している呼び方（Daikiretto・Gendarme・Zaitengrat）は優先
import fs from 'node:fs';

const D = { あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko', さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to', な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho', ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo', ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', を: 'o', ん: 'n', が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo', だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo', ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po' };
const Y = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
export function romaji(k) {
  k = k.replace(/よこお/g, 'yokoo').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  let o = '', dbl = false;
  for (let i = 0; i < k.length; i++) {
    const c = k[i], n = k[i + 1];
    if (c === 'っ') { dbl = true; continue; }
    if (c === 'ー') continue;
    let r = D[c] ?? c;
    if (n && Y[n]) { r = /^(sh|ch|j)/.test(r) ? r.replace(/i$/, Y[n]) : r.replace(/i$/, 'y' + Y[n]); i++; }
    if (dbl) { r = (r.startsWith('ch') ? 't' : r[0]) + r; dbl = false; }
    // 長音はのばさない（じょうねん → Jonen）
    if ((c === 'う' && /[ou]$/.test(o)) || (c === 'お' && /o$/.test(o))) continue;
    o += r;
  }
  return o;
}
const cap = (s) => s.replace(/(^|[\s-])([a-z])/g, (m, a, b) => (a === '-' ? m : a + b.toUpperCase()));
// 末尾の言葉（漢字, 読み, 英語）
const TAIL = [
  [/避難小屋$/, /ひなんこや$/, ' Emergency Hut'], [/山荘$/, /さんそう$/, ' Sanso (hut)'], [/ヒュッテ$/, /ひゅって$/, ' Hutte (hut)'], [/ロッ[ジヂ]$/, /ろっ[じぢ]$/, ' Lodge (hut)'],
  [/小[屋舎]$/, /ごや$/, '-goya (hut)'], [/小[屋舎]$/, /こや$/, '-koya (hut)'], [/尾根$/, /おね$/, ' Ridge'], [/温泉$/, /おんせん$/, ' Onsen'], [/新道$/, /しんどう$/, ' Shindo (trail)'], [/林道$/, /りんどう$/, ' Forest Road'],
  [/登山道$/, /とざんどう$/, ' Trail'], [/自然歩道$/, /しぜんほどう$/, ' Nature Trail'], [/乗越$/, /のっこし$/, '-nokkoshi (pass)'], [/峠$/, /とうげ$/, ' Pass'], [/池$/, /いけ$/, '-ike Pond'], [/湖$/, /こ$/, ' Lake'], [/大?滝$/, /たき$/, '-taki Falls'], [/滝$/, /だき$/, '-daki Falls'],
  [/川$/, /がわ$/, '-gawa River'], [/川$/, /かわ$/, '-kawa River'], [/トンネル$/, /とんねる$/, ' Tunnel'], [/橋$/, /ばし$/, '-bashi Bridge'], [/橋$/, /はし$/, '-hashi Bridge'], [/センター$/, /せんたー$/, ' Center'], [/茶屋$/, /ちゃや$/, ' Teahouse'], [/団地$/, /だんち$/, ' Housing Estate'],
];
const st = (n, a) => `${n}${a ?? 'th'} Station`;
const FIX = {
  大切戸: 'Daikiretto', 大キレット: 'Daikiretto', ジャンダルム: 'Gendarme', ザイテングラード: 'Zaitengrat', ザイテングラート: 'Zaitengrat', インフォメーションセンター: 'Information Center', ウエストン碑: 'Weston Relief', ウェストン碑: 'Weston Relief',
  避難小屋: 'Emergency Hut', 山岳スポーツセンター: 'Mountain Sports Center', 高尾ビジターセンター: 'Takao Visitor Center', 相模湖交流センター: 'Lake Sagami Community Center', 公民館: 'Community Hall', 日産車体工場: 'Auto Body Plant', 日興電機工場: 'Electric Plant', 不二家工場: 'Confectionery Plant', 神奈川病院: 'Kanagawa Hospital',
  相模湖: 'Lake Sagami', 城山湖: 'Lake Shiroyama', 首都圏自然歩道: 'Metropolitan Nature Trail', 東海自然歩道: 'Tokai Nature Trail', 中央自動車道: 'Chuo Expressway', 圏央道: 'Ken-O Expressway', 富士山: 'Mt. Fuji', 剣ヶ峯: 'Kengamine', 剣ヶ峰: 'Kengamine', 大沢崩: 'Osawa Kuzure (landslide)', 金明水: 'Kinmeisui', 御胎内: 'Mitainai Cave', 馬返: 'Umagaeshi', 砂払五合: 'Sunabarai 5th Station', 獅子岩: 'Shishi-iwa Rock', 奥庭: 'Okuniwa', 御庭: 'Oniwa',
  トマの耳: 'Toma-no-mimi', トマノ耳: 'Toma-no-mimi', オキの耳: 'Oki-no-mimi', オキノ耳: 'Oki-no-mimi', 天狗ノ頭: 'Tengu-no-atama', 屏風ノ頭: 'Byobu-no-atama', 天狗のコル: 'Tengu Col', 双六南峰: 'Sugoroku South Peak', 独標: 'Doppyo', 西穂独標: 'Nishiho Doppyo', 北鎌独標: 'Kitakama Doppyo', 蝶槍: 'Choyari', 間ノ岳: 'Mt. Ainodake', 西岳: 'Mt. Nishidake', 小槍: 'Koyari',
  徳沢園: 'Tokusawa-en (hut)', 徳澤園: 'Tokusawa-en (hut)', 大天荘: 'Daitenso (hut)', 晴嵐荘: 'Seiranso (hut)', 新茅荘: 'Shinkayaso (hut)', 青山荘: 'Seizanso (hut)', ヒュッテ大槍: 'Hutte Oyari (hut)', ヒュッテ西岳: 'Hutte Nishidake (hut)', 槍ヶ岳山荘: 'Yarigatake Sanso (hut)', 燕山荘: 'Enzanso (hut)', 燕岳: 'Mt. Tsubakuro', 大天井ヒュッテ: 'Otensho Hutte (hut)', 大天井岳: 'Mt. Otensho', 北穂高小屋: 'Kitahotaka-goya (hut)', 殺生ヒュッテ: 'Sessho Hutte (hut)', 槍沢ロッヂ: 'Yarisawa Lodge (hut)', 槍沢ロッジ: 'Yarisawa Lodge (hut)', 黒部五郎小舎: 'Kurobegoro-goya (hut)', 黒部五郎岳: 'Mt. Kurobegoro',
  祖父沢: 'Jii-sawa', 雲ノ平: 'Kumonodaira', 肩ノ小屋: 'Kata-no-koya (hut)', 肩の小屋: 'Kata-no-koya (hut)', 塔ノ岳: 'Mt. Tonodake', 三ノ塔: 'San-no-to', 二ノ塔: 'Ni-no-to', 堀山の家: 'Horiyama-no-ie (hut)', 西峰: 'West Peak', 中峰: 'Middle Peak', 新大日: 'Shin-Dainichi', 富士見ベンチ: 'Fujimi Bench', 第1ベンチ: 'Bench 1', 第2ベンチ: 'Bench 2', 第3ベンチ: 'Bench 3',
  上高地バスターミナル: 'Kamikochi Bus Terminal', 大峠: 'Otoge Pass', 観音峠: 'Kannon-toge Pass', '中房温泉（燕岳登山口）': 'Nakabusa Onsen (Mt. Tsubakuro trailhead)', 中房温泉: 'Nakabusa Onsen', 新穂高温泉: 'Shinhotaka Onsen', 一ノ沢登山口: 'Ichinosawa Trailhead', 三股登山口: 'Mitsumata Trailhead', '西穂高口駅（新穂高ロープウェイ）': 'Nishihotaka-guchi Station (Shinhotaka Ropeway)', 西穂高口駅: 'Nishihotaka-guchi Station', 横尾大橋: 'Yokoo Ohashi Bridge', ババ平: 'Babadaira', 前常念岳避難小屋: 'Mae-Jonen Emergency Hut', 横尾避難小屋: 'Yokoo Emergency Hut', 穂高平小屋: 'Hotakadaira-goya (hut)', 西穂丸山: 'Nishiho Maruyama', 新穂高ロープウェイ: 'Shinhotaka Ropeway',
  涸沢: 'Karasawa', 槍の穂先: 'Yari summit spire', 穂先: 'the spire', 明神館: 'Myojinkan (hut)', 山のひだや: 'Yama-no-Hidaya (inn)', 西糸屋山荘: 'Nishi-itoya Sanso (inn)', 嘉門次小屋: 'Kamonji-goya (hut)', 太子館: 'Taishikan (hut)',
  北岳: 'Mt. Kitadake', 甲斐駒ヶ岳: 'Mt. Kaikoma', 仙丈ヶ岳: 'Mt. Senjo', '赤岳（八ヶ岳）': 'Mt. Akadake (Yatsugatake)', 浅間山: 'Mt. Asama', 木曽駒ヶ岳: 'Mt. Kisokoma', 御嶽山: 'Mt. Ontake', 乗鞍岳: 'Mt. Norikura', 白山: 'Mt. Hakusan', 立山: 'Mt. Tateyama', 剱岳: 'Mt. Tsurugi', 薬師岳: 'Mt. Yakushi', 鹿島槍ヶ岳: 'Mt. Kashimayari', 白馬岳: 'Mt. Shirouma', 笠ヶ岳: 'Mt. Kasagatake', 焼岳: 'Mt. Yakedake', 水晶岳: 'Mt. Suisho', 美ヶ原: 'Utsukushigahara', 蓼科山: 'Mt. Tateshina', 恵那山: 'Mt. Ena', 妙高山: 'Mt. Myoko', 唐松岳: 'Mt. Karamatsu', 針ノ木岳: 'Mt. Harinoki',
  常念乗越: 'Jonen-nokkoshi (pass)', 中尾峠: 'Nakao Pass', 岩苔乗越: 'Iwagoke-nokkoshi (pass)', 奥飛騨さぼう塾: 'Okuhida Sabo-juku',
  小仏城山: 'Kobotoke Shiroyama', 弓折乗越: 'Yumiori-nokkoshi (pass)', 日本アルプス: 'Japanese Alps',
};
for (const [k, v] of [['一', 'st'], ['二', 'nd'], ['三', 'rd'], ['四'], ['五'], ['六'], ['七'], ['八'], ['九']].map((q, i) => [q[0], st(i + 1, q[1])])) { FIX[`${k}合`] = v; FIX[`${k}合目`] = v; FIX[`本${k}合`] = `Old ${v}`; FIX[`本${k}合目`] = `Old ${v}`; FIX[`新${k}合`] = `New ${v}`; FIX[`新${k}合目`] = `New ${v}`; }

const out = {};
for (const r of fs.readdirSync('public/data')) {
  const f = `public/data/${r}/core.json`;
  if (!fs.existsSync(f)) continue;
  for (const p of JSON.parse(fs.readFileSync(f, 'utf8')).places) {
    if (out[p.name] || !p.kana) continue;
    const kana = p.kana.replace(/[０-９]/g, (c) => ({ '１': 'いち', '２': 'に', '４': 'し', '８': 'はち' })[c] ?? '');
    let en = null;
    for (const [kj, kn, e] of TAIL) if (kj.test(p.name) && kn.test(kana) && p.name.replace(kj, '').length) { en = cap(romaji(kana.replace(kn, ''))).replace(/no$/, (m) => (/[ノの]$/.test(p.name.replace(kj, '')) ? '-no' : m)) + e; break; }
    en ??= cap(romaji(kana));
    if (p.kind === 'peak' && /[岳山]$/.test(p.name)) en = `Mt. ${en}`;
    out[p.name] = en;
  }
}
Object.assign(out, FIX);
const keys = Object.keys(out).sort();
fs.writeFileSync('src/i18n/places.json', '{\n' + keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(out[k])}`).join(',\n') + '\n}\n');
console.log(keys.length);
