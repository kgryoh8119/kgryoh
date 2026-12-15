#!/usr/bin/env node
// Claude Code フック：失敗したツール呼び出し・ユーザーの訂正・セッション終了を記録するだけ。
// 何があっても exit 0 で終わり、Claude の動作を止めたり文脈に何かを足したりはしない。
import path from 'node:path';
import { HDIR, appendJsonl, clip } from './lib.mjs';

const CORRECTION = /(違う|ちがう|そうじゃな|そうではな|やり直|戻して|元に戻|勝手に|しないで|やめて|間違|ダメ|だめ|じゃなくて|wrong|don't|do not|revert|undo|not what i)/i;
const ERRORISH = /(error|failed|failure|exception|not found|cannot|can't|ERR!|FAIL\b|Traceback|panic|denied|timed out)/i;

function isFailure(input) {
  const r = input.tool_response;
  if (r == null) return false;
  if (typeof r === 'object') {
    if (r.is_error || r.error || r.success === false || r.interrupted) return true;
    if (input.tool_name === 'Bash') {
      const err = String(r.stderr || '');
      const out = String(r.stdout || '');
      return (err.trim() && ERRORISH.test(err)) || /(^|\n)\s*(Error|FAIL|npm ERR!)/.test(out);
    }
    return false;
  }
  return ERRORISH.test(String(r).slice(0, 2000));
}

async function main() {
  if (process.env.HARNESS_DISABLE) return; // reflect.mjs 自身の実行は記録しない
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw || '{}');
  const ev = input.hook_event_name;
  const file = path.join(HDIR, 'log', 'events.jsonl');
  const base = { at: new Date().toISOString(), session: input.session_id };

  if (ev === 'PostToolUse' || ev === 'PostToolUseFailure') {
    if (ev === 'PostToolUseFailure' || isFailure(input)) {
      appendJsonl(file, {
        ...base, kind: 'tool_failure', tool: input.tool_name,
        input: clip(input.tool_input?.command ?? input.tool_input, 400),
        output: clip(input.error ?? input.tool_response, 800),
      });
    }
  } else if (ev === 'UserPromptSubmit') {
    const p = String(input.prompt || '');
    if (CORRECTION.test(p)) appendJsonl(file, { ...base, kind: 'correction', prompt: clip(p, 600) });
  } else if (ev === 'Stop' || ev === 'SessionEnd') {
    appendJsonl(file, { ...base, kind: 'session_end', transcript: input.transcript_path });
  }
}

main().catch(() => {}).finally(() => process.exit(0));
