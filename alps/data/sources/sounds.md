# 録音素材の出どころとライセンス

ゲームで使っている録音は、下の表のものだけです。**商用で使えるもの（CC0・CC BY）だけ**を選びました。
非商用だけのもの（NC）、同じライセンスでの配布を求めるもの（SA）、出どころの分からないものは使っていません。

- 手に入れた所：Ubuntu の公式パッケージ（`blanket` 0.8.0-2、`minetest-data` 5.6.1+dfsg+~1.9.0mt8+dfsg-4build3、`cdogs-sdl-data` 2.0.0+dfsg-1）。
  素材サイト（Freesound・OpenGameArt）は自動の取得を断っているので、自動では取っていない。雷とウグイスの 2 件だけは、持ち主が Freesound に入って手で落とした（2026-12-23）。
- 作り方：`python3 -I scripts/build-sounds.py <blanket の音> <minetest の音> <cdogs の足音>`。切り出し・低い音の削り・大きさ合わせ・モノラル化・MP3 への変換をした（CC BY の「変更した」の表示にあたる）。
  雷とウグイスは `python3 -I scripts/build-calls.py <505113 の wav> <524526 の wav>`。雷は終わりの鳥の声の手前で消し、大きい所を抑えた。ウグイスは鳴き声 3 回を切り出し、1 kHz より下（車・街の音）を削り、残りの雑音を弱めた。
- 出力：`public/audio/` の 6 ファイル（合わせて約 0.6 MB）と `src/ui/stepslots.ts`。

| 使う所 | 題名など | 作者 | ライセンス | 元のページ | ライセンスの根拠 |
|---|---|---|---|---|---|
| 風 | wind | felix.blume | CC0 1.0 | https://freesound.org/people/felix.blume/sounds/217506/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 雨 | rain ambience | alex36917 | CC BY 4.0 | https://freesound.org/people/alex36917/sounds/524605/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 沢 | stream2.wav | gluckose | CC0 1.0 | https://freesound.org/people/gluckose/sounds/333987/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 足音：砂利 | Gravel Footsteps | Ali_6868 | CC0 1.0 | https://freesound.org/people/Ali_6868/packs/21608/ | パッケージの記録。使った音の番号は分からない。同じシリーズの 384890 が CC0 なのは、保存された写しで確認（別の会話） |
| 足音：ガレ | Gravel Impacts and Falls.wav | lolamadeus | CC0 1.0 | https://freesound.org/people/lolamadeus/sounds/179341/ | 元のページの保存された写し（別の会話で確認、写しの日付は不明） |
| 足音：砂（富士山） | sand footstep | worthahep88 | CC0 1.0 | https://freesound.org/people/worthahep88/sounds/319224/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 足音：岩 | steps-on-stone01.ogg | Erdie | CC BY 4.0（パッケージの記録は 3.0） | https://freesound.org/people/Erdie/sounds/41579/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 足音：雪 | snow footstep | Ryding | CC0 1.0 | https://freesound.org/people/Ryding/sounds/94337/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 足音：土・草 | footstep-grass.wav | swuing | CC BY 4.0（パッケージの記録は 3.0） | https://freesound.org/people/swuing/sounds/38874/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し） |
| 足音：木道・橋・小屋の床 | footstep-wood.wav | swuing | CC BY 4.0（パッケージの記録は 3.0） | https://freesound.org/people/swuing/sounds/38876/ | 元のページの保存された写し（別の会話で確認、2026年10〜12月の写し）。説明が「footstep on wood」で、木がこの番号なのも確かめた |
| 雷 | Thunder Close | Fission9 | CC0 1.0 | https://freesound.org/people/Fission9/sounds/505113/ | 2026年12月23日に本人が元ページでCC0を確認。同じ日に、入れた音を本人が耳で確かめた |
| ウグイス | Japanese bush warbler (Uguisu) in a city ambiance | warukunai | CC0 1.0 | https://freesound.org/people/warukunai/sounds/524526/ | 2026年12月23日に本人が元ページでCC0を確認。横浜での録音。同じ日に、入れた音を本人が耳で確かめた |

- CC0：https://creativecommons.org/publicdomain/zero/1.0/
- CC BY 4.0：https://creativecommons.org/licenses/by/4.0/
- 「パッケージの記録」は、各パッケージの `copyright` ファイルか、`minetest_game/mods/default/README.txt` の記載。

## 売り出す前に確かめること

- 「保存された写し」で確かめた 9 件は、写しの日付のころの表示。売り出す直前に、元のページを人が開いて、いまのライセンスを見ておく（自動では開けない）。
- 砂利（Ali_6868）は、使った音の番号が分からない。番号まではっきりさせたいときは、番号の分かる CC0 の音に替える。
- CC BY の 4 件は、作者名・ライセンス・変更したことの表示がいる。ゲームの中では、タイトル画面と登山手帳の「この作品について」に出している。
- CC BY は、受け取った人の権利を技術で縛ることを禁じている。コピー防止のかかるアプリストアで配るときは、4 件を CC0 の録音に替えるほうが安全。

## 使わなかったもの

- 雷（digifishmusic「Infinite Storm.wav」41739、CC BY 4.0）：ほかの人の音を加工したもので、元の音のライセンスを確かめられない。
- 鳥の声（kvgarlic 156826、CC0）：日本の山の鳥かどうか分からない。
- 食堂のざわめき（SoundBible 1664）：何を話しているか確かめられない。
- テントのはためき・アイゼン・ライチョウ：条件に合う録音が見つからなかった。
- これらと、熊鈴・ヘリ・動物・道具・ボタンの音は、これまでどおり合成。
