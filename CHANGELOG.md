# Changelog

## 1.0.1 - 2026-12-26

### Fixes
- Fix Leader polling: after dispatching a subagent, end the current turn and wait for the automatic completion notification; `list_agents` is not a completion check, and `wait_agent` is only a single bounded fallback.
- Clarify that a `wait_agent` timeout or completion-notification wait is not a worker timeout.
- Add behavioral eval scenario S15 for silent waiting.

## 1.0.0 - 2026-12-25

### Features
- Add the five-skill OpenSpec delivery suite: `dsh-openspec-leader`, `dsh-openspec-planner`, `dsh-openspec-propose`, `dsh-openspec-apply`, and `dsh-openspec-verify`.
- Support direct completion of long task documents and iterative verification against existing code, with Leader-owned decisions and no user confirmation gate.
- Add machine-readable JSON Verify presets, a shared contract, generic Harness fallback rules, and a DSH 0.3.0-rc.5 adapter.
- Add Propose-to-Leader fallback when nested subagents are unavailable, plus continuation Propose and single-writer ledger rules.
- Add OpenSpec 2.2.0 baseline commands, strict archive gates, newer-version probing, and `--store` handling.

### Fixes
- Fix `openspec instructions apply` / `status` invocations to always pass `--change`.
- Prevent user-visible confirmation gates from blocking document-driven delivery; document gaps are decided by Leader and recorded.
- Close lock handoff, writer lease, timeout, duplicate-report, and false-preset coverage gaps found during independent review.

### Documentation
- Add README, CHANGELOG.md, CHANGELOG.zh.md, host adapter, OpenSpec compatibility notes, and shared templates.

### Tests
- Add `verify-preset.mjs` with 19 passing unit tests and 14 documented behavioral evaluation scenarios.
