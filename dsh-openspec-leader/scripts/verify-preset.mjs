#!/usr/bin/env node
// Validate / extract / hash / compare the machine-readable Verify preset block.
// Pure Node 18+, no dependencies. Exit codes: 0 ok, 1 invalid/not equal, 2 usage/IO.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_TOP = new Set([
  'schema',
  'verify_required',
  'presets',
  'skip_kind',
  'skip_reason',
  'alternative_checks',
]);
const ALLOWED_PRESET = new Set(['id', 'mandatory', 'covers', 'criterion', 'evidence']);
const ID_RE = /^V[1-9][0-9]*$/;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlaceholder(value) {
  if (typeof value !== 'string') return true;
  const s = value.trim();
  if (!s) return true;
  if (/^(\.{3}|…|TBD|TODO)$/i.test(s)) return true;
  if (/^<.*>$/.test(s)) return true;
  if (/(\.{3}|…)/.test(s)) return true;
  if (/\b(TBD|TODO)\b/i.test(s)) return true;
  return false;
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractPresetBlock(text, changeName = '') {
  let scope = text;
  // A plan is expected to use `### C<i> <name>`. If any heading resembles a
  // change section (even malformed `## C1` / `#### C1`), never silently fall
  // back to the first Verify preset block.
  const suspectChange = /^#{2,6}[ \t]+[Cc]\d+(?:[ \t:：.、_-]|[(\[（【]|$)/gm;
  const suspectMatches = [...text.matchAll(suspectChange)];
  const hasTemplateChange = /^###[ \t]+C\d+(?:[ \t].*)?$/m.test(text);
  // One ordinary heading such as `## C4 模型` in a single-change artifact is
  // not a plan. Treat as plan only with the template-style change heading or
  // at least two suspicious change sections.
  const hasChangeSections = hasTemplateChange || suspectMatches.length >= 2;
  if (!changeName) {
    if (hasChangeSections) throw new Error('change sections found; pass --change <name>');
  } else {
    const changeHeading = new RegExp(`^###[ \\t]+C\\d+[ \\t]+${escapeRegExp(changeName)}[ \\t]*$`, 'm').exec(text);
    if (!changeHeading) {
      // A single-change artifact has no plan sections; a plan missing the
      // requested section must fail instead of silently using its first block.
      if (hasChangeSections) {
        throw new Error(`change section not found: ${changeName}; expected "### C<i> ${changeName}"`);
      }
    } else {
      const rest = text.slice(changeHeading.index + changeHeading[0].length);
      const nextChange = /^#{2,6}[ \t]+[Cc]\d+(?:[ \t:：.、_-]|[(\[（【]|$).*$/m.exec(rest);
      scope = text.slice(changeHeading.index, nextChange
        ? changeHeading.index + changeHeading[0].length + nextChange.index
        : text.length);
    }
  }
  const heading = /^##[ \t]+Verify preset[ \t]*$/m.exec(scope);
  if (!heading) throw new Error('missing "## Verify preset" heading');
  const after = scope.slice(heading.index + heading[0].length);
  const fence = /^```(json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/m.exec(after);
  if (!fence) throw new Error('missing fenced json block after "## Verify preset"');
  if (fence[1] !== 'json') throw new Error('Verify preset block must use a ```json fence');
  try {
    return JSON.parse(fence[2]);
  } catch (error) {
    throw new Error(`Verify preset JSON parse error: ${error.message}`);
  }
}

export function validatePreset(obj, requirements = []) {
  const errors = [];
  if (!isObject(obj)) return { ok: false, errors: ['preset must be a JSON object'] };

  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TOP.has(key)) errors.push(`unknown top-level key: ${key}`);
  }
  if (obj.schema !== 1) errors.push('schema must be 1');
  if (typeof obj.verify_required !== 'boolean') errors.push('verify_required must be boolean');
  if (!Array.isArray(obj.presets)) errors.push('presets must be an array');

  const presets = Array.isArray(obj.presets) ? obj.presets : [];
  const ids = new Set();
  const covered = new Set();
  let mandatoryCount = 0;

  if (obj.verify_required === true) {
    for (const key of ['skip_kind', 'skip_reason', 'alternative_checks']) {
      if (key in obj) errors.push(`${key} is only allowed when verify_required is false`);
    }
    if (presets.length === 0) errors.push('verify_required=true requires at least one preset');
    presets.forEach((preset, index) => {
      const where = `presets[${index}]`;
      if (!isObject(preset)) {
        errors.push(`${where} must be an object`);
        return;
      }
      for (const key of Object.keys(preset)) {
        if (!ALLOWED_PRESET.has(key)) errors.push(`${where} unknown key: ${key}`);
      }
      if (typeof preset.id !== 'string' || !ID_RE.test(preset.id)) {
        errors.push(`${where}.id must match ^V[1-9][0-9]*$`);
      } else if (ids.has(preset.id)) {
        errors.push(`${where}.id duplicate: ${preset.id}`);
      } else {
        ids.add(preset.id);
      }
      if (typeof preset.mandatory !== 'boolean') errors.push(`${where}.mandatory must be boolean`);
      if (preset.mandatory === true) mandatoryCount += 1;
      if (!Array.isArray(preset.covers) || preset.covers.length === 0) {
        errors.push(`${where}.covers must be a non-empty array`);
      } else {
        for (const cover of preset.covers) {
          if (!nonEmptyString(cover)) errors.push(`${where}.covers contains an empty/non-string item`);
          else if (preset.mandatory === true) covered.add(cover.trim());
        }
      }
      if (!nonEmptyString(preset.criterion) || isPlaceholder(preset.criterion)) {
        errors.push(`${where}.criterion must be a non-empty, non-placeholder string`);
      }
      if (!Array.isArray(preset.evidence) || preset.evidence.length === 0) {
        errors.push(`${where}.evidence must be a non-empty array`);
      } else {
        for (const item of preset.evidence) {
          if (!nonEmptyString(item) || isPlaceholder(item)) {
            errors.push(`${where}.evidence contains an empty/placeholder item`);
          }
        }
      }
    });
    if (mandatoryCount === 0) errors.push('verify_required=true requires at least one mandatory preset');
  } else if (obj.verify_required === false) {
    if (presets.length !== 0) errors.push('verify_required=false requires presets: []');
    if (!['docs_only', 'metadata_only'].includes(obj.skip_kind)) {
      if (typeof obj.skip_kind === 'string' && obj.skip_kind.startsWith('deferred_to:')) {
        const target = obj.skip_kind.slice('deferred_to:'.length).trim();
        if (!target || isPlaceholder(target) || /^[\s.\-_/\\]+$/.test(target)) {
          errors.push('deferred_to target must be a non-empty, non-placeholder change name');
        }
      } else {
        errors.push('skip_kind must be docs_only, metadata_only, or deferred_to:<change>');
      }
    }
    if (!nonEmptyString(obj.skip_reason) || isPlaceholder(obj.skip_reason)) {
      errors.push('skip_reason must be a non-empty, non-placeholder string');
    }
    if (!Array.isArray(obj.alternative_checks) || obj.alternative_checks.length === 0) {
      errors.push('alternative_checks must be a non-empty array');
    } else {
      for (const item of obj.alternative_checks) {
        if (!nonEmptyString(item) || isPlaceholder(item)) {
          errors.push('alternative_checks contains an empty/placeholder item');
        }
      }
    }
  }

  // Coverage is only a requirement for verify_required=true. A false change
  // has no presets by design; its skip fields are validated above.
  const required = obj.verify_required === true
    ? [...new Set(requirements.map((r) => r.trim()).filter(Boolean))]
    : [];
  const missing = required.filter((r) => !covered.has(r));
  if (missing.length > 0) errors.push(`uncovered requirements: ${missing.join(', ')}`);

  return {
    ok: errors.length === 0,
    errors,
    verify_required: obj.verify_required,
    preset_count: presets.length,
    mandatory_count: mandatoryCount,
    coverage: { required, covered: [...covered].sort(), missing },
  };
}

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalize(value[key]);
    return out;
  }
  return value;
}

export function hashPreset(obj) {
  return createHash('sha256').update(JSON.stringify(canonicalize(obj))).digest('hex');
}

function readPreset(file, changeName = '') {
  const text = readFileSync(file, 'utf8');
  return extractPresetBlock(text, changeName);
}

function parseRequirements(argv) {
  const i = argv.indexOf('--requirements');
  if (i === -1) return [];
  const raw = argv[i + 1];
  if (!raw) throw new Error('--requirements needs a comma-separated value');
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function parseChange(argv) {
  const i = argv.indexOf('--change');
  if (i === -1) return '';
  const raw = argv[i + 1];
  if (!raw) throw new Error('--change needs a change name');
  return raw;
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function usage() {
  process.stderr.write([
    'Usage:',
    '  verify-preset.mjs validate <markdown-file> [--change <name>] [--requirements R1,R2]',
    '  verify-preset.mjs extract <markdown-file> [--change <name>] [--out <json-file>]',
    '  verify-preset.mjs hash <markdown-file> [--change <name>]',
    '  verify-preset.mjs compare <fileA> <fileB> [--change <name>]',
    '',
  ].join('\n'));
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    usage();
    process.exit(command ? 0 : 2);
  }
  try {
    if (command === 'validate') {
      const file = args[0];
      if (!file) throw new Error('validate needs a markdown file');
      const requirements = parseRequirements(args.slice(1));
      const changeName = parseChange(args.slice(1));
      const result = validatePreset(readPreset(file, changeName), requirements);
      print(result);
      process.exit(result.ok ? 0 : 1);
    }
    if (command === 'extract') {
      const file = args[0];
      if (!file) throw new Error('extract needs a markdown file');
      const changeName = parseChange(args.slice(1));
      const obj = readPreset(file, changeName);
      const outIndex = args.indexOf('--out');
      if (outIndex !== -1) {
        const out = args[outIndex + 1];
        if (!out) throw new Error('--out needs a file path');
        writeFileSync(out, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
        print({ ok: true, out, verify_required: obj.verify_required });
      } else {
        print(obj);
      }
      process.exit(0);
    }
    if (command === 'hash') {
      const file = args[0];
      if (!file) throw new Error('hash needs a markdown file');
      const changeName = parseChange(args.slice(1));
      const obj = readPreset(file, changeName);
      print({ ok: true, sha256: hashPreset(obj), verify_required: obj.verify_required });
      process.exit(0);
    }
    if (command === 'compare') {
      const [a, b] = args;
      if (!a || !b) throw new Error('compare needs two markdown files');
      const changeName = parseChange(args.slice(2));
      const oa = readPreset(a, changeName);
      const ob = readPreset(b, changeName);
      const ha = hashPreset(oa);
      const hb = hashPreset(ob);
      const equal = ha === hb;
      print({ ok: true, equal, sha256_a: ha, sha256_b: hb });
      process.exit(equal ? 0 : 1);
    }
    throw new Error(`unknown command: ${command}`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(2);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
