#!/usr/bin/env node
// 評価：harness.config.json の checks（型チェック・lint・テスト・ビルドなど）を実行して記録する
import { loadConfig, runChecks } from './lib.mjs';

const config = loadConfig();
if (!config.checks.length) {
  console.log('harness.config.json に checks がありません。例: {"checks":[{"name":"test","cmd":"npm test"}]}');
  process.exit(0);
}
const s = runChecks(config, 'eval');
for (const r of s.results) console.log(`${r.pass ? '✓' : '✗'} ${r.name} (${(r.ms / 1000).toFixed(1)}s)`);
console.log(`\n${s.passed}/${s.total} 通過 → .harness/evals/latest.json`);
process.exit(process.argv.includes('--strict') && s.passed < s.total ? 1 : 0);
