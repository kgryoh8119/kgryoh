#!/usr/bin/env node
// 適用：提案を別ブランチに当て、評価ゲートで後退がないか確かめてからコミットする。
// main には何もしない。マージするかどうかは人が diff を見て決める。
//
// 使い方: node harness/apply.mjs .harness/proposals/<ts>.json [--only p1,p2] [--allow-removal] [--skip-eval]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, HDIR, loadConfig, readJson, appendJsonl, runChecks, checkEditablePath, git, stamp } from './lib.mjs';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const onlyArg = argv.find((a) => a.startsWith('--only'));
const only = onlyArg ? (onlyArg.includes('=') ? onlyArg.split('=')[1] : argv[argv.indexOf(onlyArg) + 1]).split(',') : null;
const allowRemoval = argv.includes('--allow-removal');
const skipEval = argv.includes('--skip-eval');

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }
const record = (p, result, reason) => appendJsonl(path.join(HDIR, 'history.jsonl'), { at: new Date().toISOString(), id: p.id, title: p.title, result, reason });

if (!file) fail('提案ファイルを指定してください');
const config = loadConfig();
const doc = readJson(path.resolve(file));
if (!doc?.proposals?.length) fail('提案がありません');
const proposals = doc.proposals.filter((p) => !only || only.includes(p.id));
if (!proposals.length) fail('--only に一致する提案がありません');

// --- ガード1: 編集範囲
for (const p of proposals) for (const e of p.edits || []) {
  const why = checkEditablePath(config, e.file);
  if (why) { record(p, 'rejected', why); fail(`${p.id}: ${why}`); }
}

// --- ガード2: git の状態
if (git(['rev-parse', '--is-inside-work-tree']).out !== 'true') fail('git リポジトリの中で実行してください');
const dirty = git(['status', '--porcelain']).out.split('\n').filter((l) => l && !l.includes('.harness/'));
if (dirty.length) fail('作業ツリーに未コミットの変更があります。コミットかstashしてから実行してください');
const original = git(['rev-parse', '--abbrev-ref', 'HEAD']).out;

// --- 基準となる評価
const baseline = skipEval || !config.checks.length ? null : runChecks(config, 'baseline');
if (baseline) console.log(`基準: ${baseline.passed}/${baseline.total} 通過`);

const branch = `harness/${stamp().slice(0, 19)}`;
if (git(['switch', '-c', branch]).code !== 0) fail(`ブランチ ${branch} を作れませんでした`);

const created = [];
const rollback = (why) => {
  git(['checkout', '--', '.']);
  git(['clean', '-fd', '--', ...new Set(proposals.flatMap((p) => (p.edits || []).map((e) => e.file)))]);
  git(['switch', original]);
  git(['branch', '-D', branch]);
  for (const f of created) { try { fs.rmSync(path.join(ROOT, f), { force: true }); } catch {} }
  for (const p of proposals) record(p, 'rejected', why);
  fail(why + '（変更は元に戻しました）');
};

// --- 編集の適用（完全一致の置換か追記のみ）
const SAFETY = /(しない|禁止|必ず|絶対|never|must|don't|do not|always)/i;
for (const p of proposals) for (const e of p.edits || []) {
  const abs = path.join(ROOT, e.file);
  const cur = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  let next;
  if (!e.old) {
    next = cur + (cur && !cur.endsWith('\n') ? '\n' : '') + e.new + (e.new.endsWith('\n') ? '' : '\n');
  } else {
    const count = cur.split(e.old).length - 1;
    if (count !== 1) rollback(`${p.id}: ${e.file} で置換元が ${count} 回見つかりました（1回である必要があります）`);
    const removed = e.old.split('\n').filter((l) => SAFETY.test(l) && !e.new.includes(l.trim()));
    if (removed.length && !allowRemoval) rollback(`${p.id}: 既存のルールを消す変更です（${removed[0].trim()}）。意図的なら --allow-removal`);
    next = cur.replace(e.old, () => e.new);
  }
  if (!cur) created.push(e.file);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, next);
}

// --- ガード3: CLAUDE.md の肥大化
const cm = path.join(ROOT, 'CLAUDE.md');
if (fs.existsSync(cm)) {
  const lines = fs.readFileSync(cm, 'utf8').split('\n').length;
  if (lines > config.maxClaudeMdLines) rollback(`CLAUDE.md が ${lines} 行になります（上限 ${config.maxClaudeMdLines}）。スキルに分けてください`);
}

// --- ガード4: 評価ゲート（基準で通っていたものが落ちたら却下）
if (baseline) {
  const after = runChecks(config, 'after');
  const regressed = after.results.filter((r) => !r.pass && baseline.results.find((b) => b.name === r.name)?.pass);
  if (regressed.length) rollback(`評価が後退しました: ${regressed.map((r) => r.name).join(', ')}`);
  console.log(`適用後: ${after.passed}/${after.total} 通過`);
}

git(['add', '-A', '--', ...new Set(proposals.flatMap((p) => (p.edits || []).map((e) => e.file)))]);
const msg = `harness: ${proposals.map((p) => p.title).join(' / ')}\n\n${proposals.map((p) => `- ${p.id}: ${p.pattern || ''}`).join('\n')}`;
if (git(['commit', '-m', msg]).code !== 0) rollback('コミットに失敗しました');
git(['switch', original]);
for (const p of proposals) record(p, 'applied_on_branch', branch);

console.log(`\n✓ ${proposals.length} 件をブランチ ${branch} にコミットしました（${original} は変更していません）`);
console.log(`  差分: git diff ${original}...${branch}`);
console.log(`  採用: git merge ${branch}    見送り: git branch -D ${branch}`);
