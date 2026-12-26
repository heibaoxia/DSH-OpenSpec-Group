# 变更记录

## 1.0.1 - 2026-12-26

### 修复
- 修复 Leader 轮询子智能体的问题：派单后只剩等待时结束当前 turn，等完成通知自动开启新 turn；`list_agents` 不用于探完成，`wait_agent` 只作一次有界兜底。
- 明确 `wait_agent` 超时或完成通知等待时长不是 worker 超时。
- 新增 S15 行为评估场景，覆盖静默等待。

## 1.0.0 - 2026-12-25

### 新功能
- 新增五件套 OpenSpec 交付 Skills：`dsh-openspec-leader`、`dsh-openspec-planner`、`dsh-openspec-propose`、`dsh-openspec-apply`、`dsh-openspec-verify`。
- 支持直接完成长任务文档，以及按任务文档对照现有代码并迭代到完成；由 Leader 统一决策，不设用户确认门。
- 新增机器可读 JSON Verify 预置、共享合同、通用 Harness 回退规则与 DSH 0.3.0-rc.5 适配层。
- 新增 Propose 无法调度时回退 Leader、continuation Propose，以及台账单一写者 / writer lease 规则。
- 适配 OpenSpec 2.2.0 基线命令、严格归档门、新版本探测与 `--store` 规则。

### 修复
- 修复 `openspec instructions apply` / `status` 调用缺少 `--change` 的问题。
- 取消阻塞文档驱动交付的用户确认门；文档漏洞由 Leader 裁决并记录。
- 补齐独立复审发现的锁交接、writer 租约、超时失联、重复报告、false 预置覆盖等缺口。

### 文档
- 新增 README、CHANGELOG.md、CHANGELOG.zh.md、宿主适配层、OpenSpec 兼容说明与共享模板。

### 测试
- 新增 `verify-preset.mjs`，19 个单元测试通过，并记录 14 个行为评估场景。
