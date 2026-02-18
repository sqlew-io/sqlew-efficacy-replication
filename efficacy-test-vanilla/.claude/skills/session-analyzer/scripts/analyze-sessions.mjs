#!/usr/bin/env node
/**
 * analyze-sessions.mjs - Claude Code session log analyzer using DuckDB CLI
 *
 * Usage:
 *   node analyze-sessions.mjs --date 2026-02-07 --dir "/path/to/sessions"
 *
 * Reads main session logs + subagent logs, groups by model.
 */

import { execSync } from 'child_process';

// Parse arguments
const args = process.argv.slice(2);
function getArg(name) {
  const idx = args.indexOf(name);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}

const date = getArg('--date');
const dir = getArg('--dir')?.replace(/\\/g, '/');

if (!date || !dir) {
  console.error('Usage: node analyze-sessions.mjs --date YYYY-MM-DD --dir <sessions-dir>');
  process.exit(1);
}

function duckdb(sql) {
  try {
    const result = execSync('duckdb -json', {
      input: sql,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
    });
    return JSON.parse(result || '[]');
  } catch (e) {
    if (e.stdout) {
      try { return JSON.parse(e.stdout); } catch {}
    }
    console.error('DuckDB error:', e.stderr?.substring(0, 500) || e.message);
    return [];
  }
}

// 本体 + サブエージェント両方読むソース
const READ_ALL = `read_json_auto(
  ['${dir}/*.jsonl', '${dir}/*/subagents/*.jsonl'],
  format = 'newline_delimited', ignore_errors = true, union_by_name = true
)`;
// 本体のみ（EnterPlanMode判定・タスク名抽出用）
const READ_MAIN = `read_json_auto('${dir}/*.jsonl', format = 'newline_delimited', ignore_errors = true, union_by_name = true)`;

const MODEL_SHORT = {
  'claude-opus-4-6': 'Opus',
  'claude-sonnet-4-5-20250929': 'Sonnet',
  'claude-haiku-4-5-20251001': 'Haiku',
};
function shortModel(m) {
  return MODEL_SHORT[m] || m || '?';
}

// Idle threshold: gaps longer than this are excluded from active time
const IDLE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

// Step 1: EnterPlanMode or ExitPlanMode を含むセッションを特定（本体のみ）
// /plan 手動切替時は EnterPlanMode が記録されないため ExitPlanMode も対象にする
const planSessions = duckdb(`
  SELECT DISTINCT sessionId
  FROM ${READ_MAIN}
  WHERE CAST(timestamp AS DATE) = '${date}'
    AND type = 'assistant'
    AND (CAST(message.content AS VARCHAR) LIKE '%EnterPlanMode%'
      OR CAST(message.content AS VARCHAR) LIKE '%ExitPlanMode%');
`);
const planSessionIds = new Set(planSessions.map(r => r.sessionId));

// Step 2: 全セッションのトークン集計（本体のみ、時刻・メッセージ数）
const sessions = duckdb(`
  WITH raw AS (
    SELECT * FROM ${READ_MAIN}
    WHERE CAST(timestamp AS DATE) = '${date}'
  )
  SELECT
    sessionId,
    MIN(timestamp) as session_start,
    MAX(timestamp) as session_end,
    COUNT(*) FILTER (WHERE type = 'assistant') as assistant_msgs,
    COUNT(*) FILTER (WHERE type = 'user') as user_msgs
  FROM raw
  GROUP BY sessionId
  ORDER BY session_start;
`);

if (sessions.length === 0) {
  console.log(`${date} のセッションが見つかりませんでした`);
  process.exit(0);
}

// Step 2b: モデル別トークン集計（本体+サブエージェント）
const modelTokens = duckdb(`
  WITH raw AS (
    SELECT * FROM ${READ_ALL}
    WHERE CAST(timestamp AS DATE) = '${date}'
      AND type = 'assistant'
      AND message.model IS NOT NULL
  )
  SELECT
    sessionId,
    message.model as model,
    SUM(COALESCE(message.usage.input_tokens, 0)) as input_tokens,
    SUM(COALESCE(message.usage.output_tokens, 0)) as output_tokens,
    SUM(COALESCE(message.usage.cache_creation_input_tokens, 0)) as cache_creation,
    SUM(COALESCE(message.usage.cache_read_input_tokens, 0)) as cache_read,
    SUM(
      COALESCE(message.usage.input_tokens, 0) +
      COALESCE(message.usage.output_tokens, 0) +
      COALESCE(message.usage.cache_creation_input_tokens, 0) +
      COALESCE(message.usage.cache_read_input_tokens, 0)
    ) as total_tokens
  FROM raw
  GROUP BY sessionId, message.model
  ORDER BY sessionId, model;
`);

// Step 2c: Active time calculation (exclude idle gaps > threshold)
const timestamps = duckdb(`
  SELECT sessionId, timestamp
  FROM ${READ_MAIN}
  WHERE CAST(timestamp AS DATE) = '${date}'
  ORDER BY sessionId, timestamp;
`);

const sessionActiveTime = new Map();
{
  const bySession = new Map();
  for (const r of timestamps) {
    if (!bySession.has(r.sessionId)) bySession.set(r.sessionId, []);
    bySession.get(r.sessionId).push(new Date(r.timestamp).getTime());
  }
  for (const [sid, times] of bySession) {
    let active = 0;
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1];
      if (gap <= IDLE_THRESHOLD_MS) active += gap;
    }
    sessionActiveTime.set(sid, active);
  }
}

// セッションID→モデル別トークンのマップ
const sessionModelMap = new Map();
for (const r of modelTokens) {
  const sid = r.sessionId;
  if (!sessionModelMap.has(sid)) sessionModelMap.set(sid, []);
  sessionModelMap.get(sid).push(r);
}

// セッションの合計トークンを計算
function sessionTotal(sid) {
  const models = sessionModelMap.get(sid) || [];
  let total = 0;
  for (const m of models) total += Number(m.total_tokens);
  return total;
}

// Step 3: 各セッションのタスク名を抽出
function extractTaskName(sid) {
  const READ_SID = `read_json_auto('${dir}/${sid}.jsonl', format = 'newline_delimited', ignore_errors = true, union_by_name = true)`;

  const directMsgs = duckdb(`
    SELECT LEFT(CAST(message.content AS VARCHAR), 300) as txt
    FROM ${READ_SID}
    WHERE type = 'user' AND message.role = 'user'
      AND CAST(message.content AS VARCHAR) NOT LIKE '%<command-name>%'
      AND CAST(message.content AS VARCHAR) NOT LIKE '%<local-command-%'
      AND CAST(message.content AS VARCHAR) NOT LIKE '%tool_result%'
      AND CAST(message.content AS VARCHAR) NOT LIKE '%tool_use_id%'
      AND CAST(message.content AS VARCHAR) NOT LIKE '%Request interrupted%'
      AND LENGTH(CAST(message.content AS VARCHAR)) > 10
    ORDER BY timestamp
    LIMIT 5;
  `);

  for (const m of directMsgs) {
    let txt = m.txt.replace(/^"/, '').replace(/"$/, '');
    if (txt.match(/^[A-Z]:\\/) || txt.match(/^\/[a-z]/)) continue;
    if (txt.length < 30) continue;
    const firstLine = txt.split('\\n').find(l => l.trim().length > 0) || txt;
    return firstLine.replace(/^#+\s*/, '').trim().substring(0, 80);
  }

  const toolResults = duckdb(`
    SELECT LEFT(CAST(message.content AS VARCHAR), 500) as txt
    FROM ${READ_SID}
    WHERE type = 'user'
      AND CAST(message.content AS VARCHAR) LIKE '%tool_result%'
      AND CAST(message.content AS VARCHAR) LIKE '%1→%'
    ORDER BY timestamp
    LIMIT 1;
  `);

  if (toolResults.length > 0) {
    const match = toolResults[0].txt.match(/1→\s*(.{10,200})/);
    if (match) {
      const line = match[1].split('\\n')[0].trim();
      return line.substring(0, 80);
    }
  }

  return '(不明)';
}

// Step 4: ペア構成 + タスク名
const pairs = [];
let i = 0;
while (i < sessions.length) {
  const s = sessions[i];
  if (planSessionIds.has(s.sessionId)) {
    const impl = (i + 1 < sessions.length && !planSessionIds.has(sessions[i + 1].sessionId))
      ? sessions[i + 1]
      : null;
    const taskName = extractTaskName(s.sessionId);
    pairs.push({ taskName, plan: s, impl });
    i += impl ? 2 : 1;
  } else {
    if (sessionTotal(s.sessionId) > 0) {
      const taskName = extractTaskName(s.sessionId);
      pairs.push({ taskName, plan: null, impl: s });
    }
    i++;
  }
}

// Step 5: 出力
const fmt = (n) => Number(n).toLocaleString().padStart(12);
const fmtR = (n) => Number(n).toLocaleString();
function fmtDuration(ms) {
  const min = Math.floor(ms / 60000);
  const sec = Math.round((ms % 60000) / 1000);
  return `${min}m${sec.toString().padStart(2, '0')}s`;
}

function printModelBreakdown(sid, indent = '    ') {
  const models = sessionModelMap.get(sid) || [];
  for (const m of models) {
    const name = shortModel(m.model).padEnd(7);
    console.log(`${indent}${name} input:${fmt(m.input_tokens)}  output:${fmt(m.output_tokens)}  cc:${fmt(m.cache_creation)}  cr:${fmt(m.cache_read)}  = ${fmtR(m.total_tokens)}`);
  }
}

console.log(`# ${date} タスク別トークン使用量\n`);

// グランドトータル：モデル別
const grandByModel = new Map();
function addToGrand(category, sid) {
  const models = sessionModelMap.get(sid) || [];
  for (const m of models) {
    const key = `${category}|${m.model}`;
    const cur = grandByModel.get(key) || { category, model: m.model, input: 0, output: 0, cc: 0, cr: 0, total: 0 };
    cur.input += Number(m.input_tokens);
    cur.output += Number(m.output_tokens);
    cur.cc += Number(m.cache_creation);
    cur.cr += Number(m.cache_read);
    cur.total += Number(m.total_tokens);
    grandByModel.set(key, cur);
  }
}

for (let idx = 0; idx < pairs.length; idx++) {
  const { taskName, plan, impl } = pairs[idx];
  console.log(`## Task ${idx + 1}: ${taskName}`);

  if (plan) {
    const start = plan.session_start?.substring(11, 19) || '?';
    const end = plan.session_end?.substring(11, 19) || '?';
    const activeMs = sessionActiveTime.get(plan.sessionId) || 0;
    const wallMs = new Date(plan.session_end) - new Date(plan.session_start);
    const total = sessionTotal(plan.sessionId);
    const idleNote = wallMs - activeMs > IDLE_THRESHOLD_MS ? ` (wall ${fmtDuration(wallMs)})` : '';
    console.log(`  [プラン] ${start}~${end} (${fmtDuration(activeMs)}${idleNote})  user=${plan.user_msgs} asst=${plan.assistant_msgs}`);
    printModelBreakdown(plan.sessionId);
    console.log(`    小計: ${fmtR(total)}`);
    addToGrand('プラン', plan.sessionId);
  }

  if (impl) {
    const start = impl.session_start?.substring(11, 19) || '?';
    const end = impl.session_end?.substring(11, 19) || '?';
    const activeMs = sessionActiveTime.get(impl.sessionId) || 0;
    const wallMs = new Date(impl.session_end) - new Date(impl.session_start);
    const total = sessionTotal(impl.sessionId);
    const idleNote = wallMs - activeMs > IDLE_THRESHOLD_MS ? ` (wall ${fmtDuration(wallMs)})` : '';
    console.log(`  [実装]   ${start}~${end} (${fmtDuration(activeMs)}${idleNote})  user=${impl.user_msgs} asst=${impl.assistant_msgs}`);
    printModelBreakdown(impl.sessionId);
    console.log(`    小計: ${fmtR(total)}`);
    addToGrand('実装', impl.sessionId);
  }

  const pairTotal = (plan ? sessionTotal(plan.sessionId) : 0) + (impl ? sessionTotal(impl.sessionId) : 0);
  console.log(`  >>> タスク合計: ${fmtR(pairTotal)}`);
  console.log('');
}

// 全体サマリー
console.log('========================================');
console.log('## 全体サマリー\n');

let grandTotal = 0;
for (const category of ['プラン', '実装']) {
  const entries = [...grandByModel.values()].filter(e => e.category === category);
  const catTotal = entries.reduce((s, e) => s + e.total, 0);
  grandTotal += catTotal;
  console.log(`  ${category}合計: ${fmtR(catTotal)}`);
  for (const e of entries) {
    const name = shortModel(e.model).padEnd(7);
    console.log(`    ${name} input:${fmt(e.input)}  output:${fmt(e.output)}  cc:${fmt(e.cc)}  cr:${fmt(e.cr)}  = ${fmtR(e.total)}`);
  }
}

console.log(`\n  総合計: ${fmtR(grandTotal)}`);
const planTotal = [...grandByModel.values()].filter(e => e.category === 'プラン').reduce((s, e) => s + e.total, 0);
const implTotal = [...grandByModel.values()].filter(e => e.category === '実装').reduce((s, e) => s + e.total, 0);
if (grandTotal > 0) {
  console.log(`  プラン/実装比: ${((planTotal / grandTotal) * 100).toFixed(1)}% / ${((implTotal / grandTotal) * 100).toFixed(1)}%`);
}
