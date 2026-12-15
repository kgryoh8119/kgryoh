#!/usr/bin/env node
// 振り返り：前回以降の失敗・訂正・評価結果を集め、Claude に「ハーネスの改善案」を JSON で出させる。
// ここではファイルを一切書き換えない。提案は .harness/proposals/ に保存し、適用は apply.mjs で人が行う。
//
// 使い方: node harness/reflect.mjs [--dry-run] [--all]
//   --dry-run  Claude を呼ばず、プロンプトだけ書き出す（Claude Code に貼って使える）
//   --all      前回の振り返り以降だけでなく全ログを対象にする
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, HDIR, loadConfig, readJsonl, readJson, writeJson, stamp, ensureDir } from './lib.mjs';

const args = new Set(process.argv.slice(2));
const config = loadConfig();
const statePath = path.join(HDIR, 'state.json');
const state = readJson(statePath, {});
const since = args.has('--all') ? '' : state.lastReflectAt || '';

const events = readJsonl(path.join(HDIR, 'log', 'events.jsonl')).filter((e) => e.at > since);
const failures = events.filter((e) => e.kind === 'tool_failure').slice(-config.reflect.maxFailures);
const corrections = events.filter((e) => e.kind === 'correction').slice(-config.reflect.maxCorrections);
const sessions = new Set(events.map((e) => e.session).filter(Boolean)).size;
const latestEval = readJson(path.join(HDIR, 'evals', 'latest.json'));
const history = readJsonl(path.join(HDIR, 'history.jsonl')).slice(-config.reflect.maxHistory);

if (!failures.length && !corrections.length && !(latestEval && latestEval.passed < latestEval.total)) {
  console.log('前回の振り返り以降、失敗・訂正・評価の落ちはありません。提案は作りません。');
  process.exit(0);
}

const claudeMdPath = path.join(ROOT, 'CLAUDE.md');
const claudeMd = fs.existsSync(claudeMdPath) ? fs.readFileSync(claudeMdPath, 'utf8') : '(まだありません)';
const skillsDir = path.join(ROOT, '.claude', 'skills');
const skills = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir) : [];

const prompt = `あなたはこのリポジトリで Claude Code が使う「ハーネス」（CLAUDE.md とスキル）を改善する担当です。
以下は直近 ${sessions} セッション分の観測データです。同じ失敗を繰り返さないための、最小で具体的な改善案を出してください。

## ルール
- 編集してよいのは次のパスだけ: ${config.editable.join(', ')}
- ${config.protected.join(', ')} は絶対に提案しない（権限・フック・このハーネス自体は変えない）
- 1つの提案は1つの失敗パターンに対応させ、根拠（下のログのどれか）を必ず示す
- 一度きりの偶発的な失敗にはルールを作らない。2回以上、または明確なユーザーの訂正があるものだけ
- 既存のルールを消す・弱める提案はしない。足すか、より具体的に書き直す
- CLAUDE.md は ${config.maxClaudeMdLines} 行以内に収める。長くなるなら手順はスキル（.claude/skills/<name>/SKILL.md）に分ける
- 過去に却下された提案（下の履歴）と同じものは出さない
- 提案が無ければ proposals を空配列にする

## 出力形式（JSONのみ。前後に文章を書かない）
{"summary":"観測の要約(日本語2-3文)","proposals":[{"id":"p1","title":"短い題","pattern":"どんな失敗パターンか","evidence":["根拠となるログの要約"],"edits":[{"file":"CLAUDE.md","old":"置き換える既存の文字列（ファイル内で1回だけ現れること。追記なら空文字）","new":"新しい文字列"}]}]}

## ツール呼び出しの失敗 (${failures.length}件)
${failures.map((f) => `- [${f.tool}] ${f.input}\n  → ${f.output}`).join('\n') || '(なし)'}

## ユーザーの訂正・差し戻し (${corrections.length}件)
${corrections.map((c) => `- ${c.prompt}`).join('\n') || '(なし)'}

## 最新の評価結果
${latestEval ? latestEval.results.map((r) => `- ${r.pass ? '通過' : '失敗'} ${r.name}: ${r.pass ? '' : r.tail.slice(-500)}`).join('\n') : '(未実行)'}

## 過去の提案の結果
${history.map((h) => `- ${h.at.slice(0, 10)} ${h.result}: ${h.title}${h.reason ? `（${h.reason}）` : ''}`).join('\n') || '(なし)'}

## 現在のスキル
${skills.join(', ') || '(なし)'}

## 現在の CLAUDE.md
\`\`\`markdown
${claudeMd}
\`\`\`
`;

const ts = stamp();
const outDir = ensureDir(path.join(HDIR, 'proposals'));
fs.writeFileSync(path.join(outDir, `${ts}.prompt.md`), prompt);

if (args.has('--dry-run')) {
  console.log(`プロンプトを書き出しました: .harness/proposals/${ts}.prompt.md`);
  process.exit(0);
}

const cliArgs = ['-p', '--output-format', 'json', '--max-turns', '1'];
if (config.reflect.model) cliArgs.push('--model', config.reflect.model);
const r = spawnSync('claude', cliArgs, { input: prompt, encoding: 'utf8', cwd: ROOT, env: { ...process.env, HARNESS_DISABLE: '1' }, maxBuffer: 16 * 1024 * 1024, timeout: 300_000 });
if (r.status !== 0 || r.error) {
  console.error('claude の呼び出しに失敗しました。プロンプトは保存済みなので、Claude Code に貼って実行できます。');
  console.error((r.stderr || String(r.error || '')).slice(0, 800));
  process.exit(1);
}

let text = r.stdout;
try { text = JSON.parse(r.stdout).result ?? text; } catch {}
const body = text.replace(/```(?:json)?/g, '');
const m = body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1);
let proposal;
try { proposal = JSON.parse(m); if (!Array.isArray(proposal.proposals)) throw 0; } catch {
  fs.writeFileSync(path.join(outDir, `${ts}.raw.txt`), text);
  console.error(`JSONとして読めない出力でした: .harness/proposals/${ts}.raw.txt`);
  process.exit(1);
}

proposal.createdAt = new Date().toISOString();
proposal.basis = { failures: failures.length, corrections: corrections.length, sessions };
writeJson(path.join(outDir, `${ts}.json`), proposal);

const md = [`# ハーネス改善案 ${ts}`, '', proposal.summary || '', '',
  ...(proposal.proposals || []).flatMap((p) => [
    `## ${p.id}: ${p.title}`, `パターン: ${p.pattern || ''}`, '', '根拠:', ...(p.evidence || []).map((e) => `- ${e}`), '',
    ...(p.edits || []).flatMap((e) => [`**${e.file}**`, e.old ? '```diff\n' + e.old.split('\n').map((l) => '- ' + l).join('\n') + '\n' + e.new.split('\n').map((l) => '+ ' + l).join('\n') + '\n```' : '```diff\n' + e.new.split('\n').map((l) => '+ ' + l).join('\n') + '\n```', '']),
  ]),
  `適用: node harness/apply.mjs .harness/proposals/${ts}.json [--only p1,p2]`].join('\n');
fs.writeFileSync(path.join(outDir, `${ts}.md`), md);

writeJson(statePath, { ...state, lastReflectAt: proposal.createdAt });
console.log(`${(proposal.proposals || []).length} 件の提案 → .harness/proposals/${ts}.md`);
