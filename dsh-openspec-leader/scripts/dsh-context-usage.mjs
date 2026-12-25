#!/usr/bin/env node
// Read-only context estimate for the current DSH session (DSH adapter).
// Uses the latest assistant usage record and the latest request/context window.
// This is DSH-specific; other harnesses should use their own usage display.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

const home = process.env.DSH_HOME;
const sessionId = process.env.DSH_SESSION_ID;
if (!home || !sessionId) {
  fail('需要 DSH_HOME 和 DSH_SESSION_ID。请从 DSH 会话里运行；其他宿主用宿主的上下文用量指标。');
}

const sessionsRoot = join(home, 'sessions');
let logFile = '';
try {
  for (const workspace of readdirSync(sessionsRoot, { withFileTypes: true })) {
    if (!workspace.isDirectory()) continue;
    const sessionDir = join(sessionsRoot, workspace.name, sessionId);
    if (!existsSync(sessionDir)) continue;
    const candidates = readdirSync(sessionDir)
      .filter((name) => /^session\.v\d+\.jsonl(?:\.zstd)?$/.test(name))
      .sort((a, b) => {
        const va = Number(a.match(/^session\.v(\d+)/)?.[1] ?? 0);
        const vb = Number(b.match(/^session\.v(\d+)/)?.[1] ?? 0);
        if (va !== vb) return vb - va;
        return a.endsWith('.zstd') ? -1 : 1;
      });
    if (candidates.length > 0) {
      logFile = join(sessionDir, candidates[0]);
      break;
    }
  }
} catch (error) {
  fail(`无法读取 DSH 会话目录：${error.message}`);
}
if (!logFile) fail(`找不到当前会话日志：${sessionId}`);

let text;
try {
  const raw = readFileSync(logFile);
  text = logFile.endsWith('.zstd')
    ? zstdDecompressSync(raw).toString('utf8')
    : raw.toString('utf8');
} catch (error) {
  fail(`无法解开当前 DSH 会话日志：${error.message}`);
}

const rows = [];
for (const line of text.split('\n')) {
  if (!line.trim()) continue;
  try {
    rows.push(JSON.parse(line));
  } catch {
    // A log may be mid-append; skip only the malformed line.
  }
}

let sample = null;
let contextWindow = null;
for (const row of rows) {
  const usage = row?.data?.usage;
  if (
    row?.type === 'assistant/message' &&
    usage &&
    [usage.inputTokens, usage.outputTokens, usage.totalTokens, usage.cacheReadTokens].some(Number.isFinite)
  ) {
    sample = { row, usage };
  }
  if (
    row?.type === 'request/context' &&
    Number.isFinite(row?.data?.contextWindow) &&
    row.data.contextWindow > 0
  ) {
    contextWindow = row.data.contextWindow;
  }
}

if (!sample) fail('当前会话里还没有可用的 assistant usage 记录。请用宿主显示的用量，不要猜。');
if (!contextWindow) fail('当前会话里没有 contextWindow。请用宿主显示的用量，不要猜。');

const { row, usage } = sample;
const outputTokens = usage.outputTokens ?? 0;
const usedTokens =
  usage.totalTokens ??
  (usage.inputTokens ?? 0) +
    outputTokens +
    (usage.cacheReadTokens ?? 0) +
    (usage.cacheWriteTokens ?? 0);
const promptTokens = Math.max(0, usedTokens - outputTokens);

let trailingContentChars = 0;
for (const r of rows) {
  if (!Number.isFinite(r?.seq) || !Number.isFinite(row.seq) || r.seq <= row.seq) continue;
  const content = r?.data?.message?.content ?? r?.data?.content;
  if (content === undefined) continue;
  trailingContentChars += typeof content === 'string' ? content.length : JSON.stringify(content).length;
}

const result = {
  sessionId,
  logFile,
  sampleSeq: row.seq,
  sampleTime: Number.isFinite(row.time) ? new Date(row.time).toISOString() : null,
  promptTokens,
  outputTokens,
  usedTokens,
  contextWindow,
  usedPercent: Math.round((usedTokens / contextWindow) * 1000) / 10,
  trailingContentChars,
  note:
    'usedPercent 来自最后一条已记录 usage（含该次响应输出）；sampleSeq 之后的新内容未计入，' +
    'trailingContentChars 是它们的字符数。它只是下限，不要用它代替宿主显示或猜测窗口。',
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
