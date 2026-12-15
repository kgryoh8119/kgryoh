// 共通ユーティリティ（依存パッケージなし / Node 18+）
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const ROOT = process.env.CLAUDE_PROJECT_DIR || process.cwd();
export const HDIR = path.join(ROOT, '.harness');

const DEFAULT_CONFIG = {
  checks: [],
  editable: ['CLAUDE.md', '.claude/skills/', '.claude/commands/'],
  protected: ['.claude/settings.json', '.claude/settings.local.json', '.claude/hooks/', 'harness/', '.harness/'],
  maxClaudeMdLines: 200,
  checkTimeoutSec: 600,
  reflect: { maxFailures: 40, maxCorrections: 20, maxHistory: 10, model: null },
};

export function loadConfig() {
  const p = path.join(ROOT, 'harness.config.json');
  let user = {};
  if (fs.existsSync(p)) user = JSON.parse(fs.readFileSync(p, 'utf8'));
  return { ...DEFAULT_CONFIG, ...user, reflect: { ...DEFAULT_CONFIG.reflect, ...(user.reflect || {}) } };
}

export function ensureDir(d) { fs.mkdirSync(d, { recursive: true }); return d; }

export function stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }

export function appendJsonl(file, obj) {
  ensureDir(path.dirname(file));
  fs.appendFileSync(file, JSON.stringify(obj) + '\n');
}

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}

export function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function writeJson(file, obj) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}

export function clip(s, n = 800) {
  if (s == null) return '';
  s = typeof s === 'string' ? s : JSON.stringify(s);
  return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s;
}

export function sh(cmd, opts = {}) {
  const r = spawnSync(cmd, { shell: true, cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...opts });
  return { code: r.status ?? (r.error ? 1 : 0), out: (r.stdout || '') + (r.stderr || ''), error: r.error };
}

export function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

// 評価ゲート：harness.config.json の checks を順に実行
export function runChecks(config, label = 'eval') {
  const results = [];
  for (const c of config.checks) {
    const t0 = Date.now();
    const r = sh(c.cmd, { timeout: (c.timeoutSec || config.checkTimeoutSec) * 1000 });
    results.push({ name: c.name, cmd: c.cmd, pass: r.code === 0, code: r.code, ms: Date.now() - t0, tail: clip(r.out.slice(-1500), 1500) });
  }
  const passed = results.filter((r) => r.pass).length;
  const summary = { label, at: new Date().toISOString(), passed, total: results.length, results };
  writeJson(path.join(HDIR, 'evals', `${stamp()}-${label}.json`), summary);
  writeJson(path.join(HDIR, 'evals', 'latest.json'), summary);
  return summary;
}

// 編集してよいファイルかどうか
export function checkEditablePath(config, file) {
  const norm = path.posix.normalize(file.replace(/\\/g, '/'));
  if (norm.startsWith('../') || path.isAbsolute(norm) || norm.includes('/../')) return `パスが不正: ${file}`;
  if (config.protected.some((p) => norm === p || norm.startsWith(p))) return `保護対象のため編集不可: ${file}`;
  if (!config.editable.some((p) => norm === p || (p.endsWith('/') && norm.startsWith(p)))) return `編集許可リスト外: ${file}`;
  return null;
}
