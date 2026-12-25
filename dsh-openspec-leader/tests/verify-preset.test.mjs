import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  extractPresetBlock,
  validatePreset,
  canonicalize,
  hashPreset,
} from '../scripts/verify-preset.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'scripts', 'verify-preset.mjs');

function md(obj) {
  return `# Proposal\n\n## Verify preset\n\n\`\`\`json\n${JSON.stringify(obj, null, 2)}\n\`\`\`\n`;
}

const validTrue = {
  schema: 1,
  verify_required: true,
  presets: [
    {
      id: 'V1',
      mandatory: true,
      covers: ['R1', 'R2'],
      criterion: 'The command prints ok and exits 0.',
      evidence: ['Run the probe and record stdout plus exit code.'],
    },
  ],
};

const validFalse = {
  schema: 1,
  verify_required: false,
  skip_kind: 'docs_only',
  skip_reason: 'Only documentation wording changes; no runtime behavior.',
  alternative_checks: ['Run the docs link checker.'],
  presets: [],
};

test('extractPresetBlock reads a fenced json block', () => {
  assert.deepEqual(extractPresetBlock(md(validTrue)), validTrue);
});

test('extractPresetBlock can select a change section in a multi-change plan', () => {
  const plan = [
    '# Plan',
    '',
    '### R1: 完成 alpha-change',
    '',
    '### C1 alpha-change',
    '',
    '## Verify preset',
    '',
    '```json',
    JSON.stringify(validTrue, null, 2),
    '```',
    '',
    '### C2 beta-change',
    '',
    '## Verify preset',
    '',
    '```json',
    JSON.stringify(validFalse, null, 2),
    '```',
    '',
  ].join('\n');
  assert.deepEqual(extractPresetBlock(plan, 'alpha-change'), validTrue);
  assert.deepEqual(extractPresetBlock(plan, 'beta-change'), validFalse);
  assert.throws(() => extractPresetBlock(plan, 'missing-change'), /change section not found/);
  assert.throws(() => extractPresetBlock(plan), /pass --change/);
});

test('malformed change headings never silently fall back to the first block', () => {
  for (const heading of ['## C1 alpha-add', '#### C1 alpha-add', '### C1: alpha-add']) {
    const plan = [
      '# Plan',
      '',
      heading,
      '',
      '## Verify preset',
      '',
      '```json',
      JSON.stringify(validTrue, null, 2),
      '```',
      '',
      '## C2 beta-add',
      '',
      '## Verify preset',
      '',
      '```json',
      JSON.stringify(validFalse, null, 2),
      '```',
      '',
    ].join('\n');
    assert.throws(() => extractPresetBlock(plan, 'beta-add'), /change section not found/);
    assert.throws(() => extractPresetBlock(plan), /pass --change/);
  }
});

test('a single non-plan heading such as C4 does not block a change artifact', () => {
  const text = `# Proposal\n\n## C4 模型\n\n说明。\n\n${md(validTrue)}`;
  assert.deepEqual(extractPresetBlock(text, 'alpha-change'), validTrue);
});

test('full-width parenthesis change headings are detected as a plan', () => {
  const plan = [
    '# Plan',
    '',
    '### C1（alpha）',
    '',
    '## Verify preset',
    '',
    '```json',
    JSON.stringify(validTrue, null, 2),
    '```',
    '',
    '### C2（beta）',
    '',
    '## Verify preset',
    '',
    '```json',
    JSON.stringify(validFalse, null, 2),
    '```',
    '',
  ].join('\n');
  assert.throws(() => extractPresetBlock(plan), /pass --change/);
  assert.throws(() => extractPresetBlock(plan, 'beta'), /change section not found/);
});

test('valid true preset passes and covers requirements', () => {
  const result = validatePreset(validTrue, ['R1', 'R2']);
  assert.equal(result.ok, true);
  assert.deepEqual(result.coverage.missing, []);
  assert.equal(result.mandatory_count, 1);
});

test('missing evidence is rejected', () => {
  const bad = structuredClone(validTrue);
  bad.presets[0].evidence = [];
  const result = validatePreset(bad);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /evidence/);
});

test('duplicate id is rejected', () => {
  const bad = structuredClone(validTrue);
  bad.presets.push(structuredClone(bad.presets[0]));
  const result = validatePreset(bad);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /duplicate/);
});

test('placeholder criterion is rejected', () => {
  const bad = structuredClone(validTrue);
  bad.presets[0].criterion = 'TBD';
  const result = validatePreset(bad);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /placeholder/);
});

test('valid false preset passes', () => {
  const result = validatePreset(validFalse);
  assert.equal(result.ok, true);
  assert.equal(result.verify_required, false);
});

test('valid false preset passes even when requirements are supplied', () => {
  const result = validatePreset(validFalse, ['R1', 'R2']);
  assert.equal(result.ok, true);
  assert.deepEqual(result.coverage.missing, []);
});

test('false preset with presets is rejected', () => {
  const bad = structuredClone(validFalse);
  bad.presets = [structuredClone(validTrue.presets[0])];
  const result = validatePreset(bad);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /presets: \[\]/);
});

test('deferred_to target must be a real change name, not a placeholder', () => {
  for (const target of ['   ', 'TBD', '...', '---']) {
    const bad = structuredClone(validFalse);
    bad.skip_kind = `deferred_to:${target}`;
    const result = validatePreset(bad);
    assert.equal(result.ok, false, target);
    assert.match(result.errors.join('\n'), /deferred_to target/);
  }
  const good = structuredClone(validFalse);
  good.skip_kind = 'deferred_to:C3-final';
  assert.equal(validatePreset(good).ok, true);
});

test('true preset with skip fields is rejected', () => {
  const bad = structuredClone(validTrue);
  bad.skip_reason = 'not allowed';
  const result = validatePreset(bad);
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /only allowed/);
});

test('coverage check reports missing requirements', () => {
  const result = validatePreset(validTrue, ['R1', 'R2', 'R3']);
  assert.equal(result.ok, false);
  assert.deepEqual(result.coverage.missing, ['R3']);
});

test('canonical hash ignores key order and whitespace', () => {
  const reordered = {
    presets: validTrue.presets,
    verify_required: true,
    schema: 1,
  };
  assert.equal(hashPreset(validTrue), hashPreset(reordered));
  assert.deepEqual(canonicalize({ b: 1, a: 2 }), { a: 2, b: 1 });
});

test('CLI validate exits 0 for valid and 1 for invalid', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'verify-preset-'));
  try {
    const good = path.join(dir, 'good.md');
    const bad = path.join(dir, 'bad.md');
    writeFileSync(good, md(validTrue), 'utf8');
    const badObj = structuredClone(validTrue);
    badObj.presets[0].evidence = [];
    writeFileSync(bad, md(badObj), 'utf8');
    const ok = spawnSync(process.execPath, [script, 'validate', good, '--requirements', 'R1,R2'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(ok.stdout).ok, true);
    const fail = spawnSync(process.execPath, [script, 'validate', bad], { encoding: 'utf8' });
    assert.equal(fail.status, 1, fail.stderr);
    assert.equal(JSON.parse(fail.stdout).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI compare detects a changed preset', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'verify-preset-'));
  try {
    const a = path.join(dir, 'a.md');
    const b = path.join(dir, 'b.md');
    writeFileSync(a, md(validTrue), 'utf8');
    const changed = structuredClone(validTrue);
    changed.presets[0].criterion = 'A weaker criterion.';
    writeFileSync(b, md(changed), 'utf8');
    const same = spawnSync(process.execPath, [script, 'compare', a, a], { encoding: 'utf8' });
    assert.equal(same.status, 0, same.stderr);
    assert.equal(JSON.parse(same.stdout).equal, true);
    const diff = spawnSync(process.execPath, [script, 'compare', a, b], { encoding: 'utf8' });
    assert.equal(diff.status, 1, diff.stderr);
    assert.equal(JSON.parse(diff.stdout).equal, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI validate/compare can select a change section in a plan', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'verify-preset-'));
  try {
    const plan = path.join(dir, 'plan.md');
    const change = path.join(dir, 'change.md');
    const planText = [
      '# Plan',
      '',
      '### R1: 完成 alpha-change',
      '',
      '### C1 alpha-change',
      '',
      '## Verify preset',
      '',
      '```json',
      JSON.stringify(validTrue, null, 2),
      '```',
      '',
      '### C2 beta-change',
      '',
      '## Verify preset',
      '',
      '```json',
      JSON.stringify(validFalse, null, 2),
      '```',
      '',
    ].join('\n');
    writeFileSync(plan, planText, 'utf8');
    writeFileSync(change, md(validFalse), 'utf8');
    const validate = spawnSync(process.execPath, [script, 'validate', plan, '--change', 'beta-change'], { encoding: 'utf8' });
    assert.equal(validate.status, 0, validate.stderr);
    assert.equal(JSON.parse(validate.stdout).verify_required, false);
    const noSelector = spawnSync(process.execPath, [script, 'validate', plan], { encoding: 'utf8' });
    assert.equal(noSelector.status, 2, noSelector.stderr);
    assert.match(noSelector.stderr, /pass --change/);
    const compare = spawnSync(process.execPath, [script, 'compare', plan, change, '--change', 'beta-change'], { encoding: 'utf8' });
    assert.equal(compare.status, 0, compare.stderr);
    assert.equal(JSON.parse(compare.stdout).equal, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
