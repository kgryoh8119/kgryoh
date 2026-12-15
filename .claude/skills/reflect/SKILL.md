---
name: reflect
description: セッションの振り返り。ユーザーが「振り返って」「/reflect」「同じミスをしないようにして」と言ったとき、このセッションでの失敗や訂正からハーネス（CLAUDE.md・スキル）の改善案を作る。CLAUDE.md を直接書き換えない。
---

# 振り返り（自己改善ループの手動版）

このセッションで起きたことから、次のセッションで同じ失敗をしないための改善案を作る。
**CLAUDE.md やスキルを直接編集してはいけない。** 提案ファイルを書くだけにして、適用は人が `harness/apply.mjs` で行う。

## 手順

1. このセッションを見返し、次のものを挙げる
   - 失敗したコマンドや編集、やり直しになった作業
   - ユーザーに訂正・差し戻しされたこと（「違う」「戻して」など）
   - 遠回りした調べもの（最初から知っていれば早かったこと）
2. `.harness/log/events.jsonl` があれば、このセッションの session_id の行も読む
3. `CLAUDE.md` と `.harness/history.jsonl`（過去に却下された提案）を読む
4. 次の基準で改善案を絞る
   - 2回以上起きた、またはユーザーがはっきり訂正したものだけ
   - 1つの提案は1つのパターンに対応し、根拠を書く
   - 既存のルールは消さず、足すか具体的にする
   - 編集してよいのは `CLAUDE.md`、`.claude/skills/`、`.claude/commands/` だけ。設定・フック・`harness/` は対象外
   - 手順が長くなるものは CLAUDE.md ではなく新しいスキルにする
5. 提案を `.harness/proposals/<日時>-session.json` に書く。形式は reflect.mjs と同じ：

```json
{"summary":"...","proposals":[{"id":"p1","title":"...","pattern":"...","evidence":["..."],"edits":[{"file":"CLAUDE.md","old":"","new":"..."}]}]}
```

   `old` はファイル内で1回だけ現れる既存の文字列。追記なら空文字。

6. ユーザーに提案の一覧を短く見せ、適用コマンドを伝える：
   `node harness/apply.mjs .harness/proposals/<日時>-session.json`
