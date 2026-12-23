# 星と星座のデータの出どころ

- 使ったもの：npm の `d3-celestial` 0.7.35（BSD-3-Clause、Copyright (c) 2015, Olaf Frohn）の `data/stars.8.json`・`constellations.json`・`constellations.lines.json`
- もとのカタログ：XHIP: An Extended Hipparcos Compilation（Anderson E., Francis C. 2012、VizieR V/137D）
- 加工：`scripts/build-stars.mjs`。6.5 等までの 8,874 個の赤経・赤緯・等級・色指数と、88 星座の名前・中心・線だけを `src/sim/stardata.ts` に入れた
- 指示書は Yale Bright Star Catalogue 第 5 版を挙げている。BSC5 は再配布の条件をはっきり確かめられなかったので、
  条件が明記されていて、同じ 6.5 等までをほぼ同じ数だけ含むこちらを使った
- 赤経・赤緯は J2000。歳差（年に約 50 秒角）と大気差は入れていない（目で見て分からない大きさ）

## 惑星

- 位置：NASA JPL が公開している、1800〜2050 年用の惑星の軌道要素の近似の表（平均の軌道の数字と 100 年あたりの変化）。事実の数値だけを使う
- 確かめ：天文計算のプログラム ephem 4.2.1（開発の確かめだけに使い、ゲームには入れていない）と、2026〜2045 年の 100 日時で比べた。位置のずれは最大 0.13°、明るさは火星・木星・土星で 0.2 等まで、金星は細く欠けたときに 0.65 等まで

## d3-celestial のライセンス（BSD-3-Clause）

> Copyright (c) 2015, Olaf Frohn
> All rights reserved.
> 
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
> 
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
> 
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
> 
> 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
> 
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.