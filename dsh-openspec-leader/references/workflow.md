# OpenSpec 阶段化交付：Leader 与执行角色接力

本页只是概览。规则以 [contracts](contracts.md) 为单一规则源；Leader 执行以 [SKILL.md](../SKILL.md) 为准；宿主适配见 [host-adapters](host-adapters.md)；OpenSpec 命令、归档门与预置校验见 [openspec-compat](openspec-compat.md)。`dsh-openspec-leader` **只给 Leader 用**；四个执行角色由 Leader 按需派发，各自加载对应的角色 Skill。

## 角色

| 角色 | 加载的 Skill | 负责 | 不做 |
|---|---|---|---|
| Leader | `dsh-openspec-leader` | 基线 / 决策 / 计划采用、派工、归档无 Verify change、回炉、交接、汇总 | 不逐 change 审批、不替 worker 写代码 |
| Planner | `dsh-openspec-planner` | 阶段 / 轮次计划、来源覆盖、Verify 预置 | 不写代码、不建 change |
| Propose | `dsh-openspec-propose` | 写本轮 change、写固定 Verify 块；派单模式为 Propose 时调度队列并写本轮台账行 | 不写代码、不改旧归档、不归档无 Verify change |
| Apply | `dsh-openspec-apply` | 只实现并测试一个 change | 不归档、不扩范围、不改标准、不写台账 |
| Verify | `dsh-openspec-verify` | change 模式独立验收 / 通过后归档；task 模式只读终验 | 不修代码、不做需求裁决、不写台账、task 模式不归档 |

## 两个入口

- **入口 A｜任务交付**：源文档 / 方案 → Planner 出计划和 JSON Verify 预置 → Leader 采用 → 每轮新开 Propose 写本轮 change → 逐 change 新开 Apply → 有 Verify 预置时新开 Verify → 全部归档 →（有下一轮则新开 Propose）→ 全部轮次后 task Verify → 汇总。
- **入口 B｜已有实现验收**：已有设计文档 / 任务说明和代码 → Leader 登记基线 → 新开 task Verify 只读审计；通过就汇总。不通过则读报告 → Planner 制定修复计划 → 进入入口 A 的轮次循环 → 最后再新开 task Verify。

## 主循环

```text
读仓库/基线/OpenSpec/宿主能力 -> Planner 计划和 JSON Verify 预置 -> Leader 采用
  -> 每轮新开 Propose：写本轮全部 change 和固定 JSON 块
       -> dispatch_mode: Leader：Leader 逐个新开 Apply；有 Verify 预置则新开 Verify；无则 Leader 归档
       -> dispatch_mode: Propose：同一个 Propose 按队列新开 Apply / Verify；无预置的归档交 Leader
       -> Propose 不能调度 / 启动失败 / 上下文不足：返回 Leader 接管
       -> Propose 写完前失败：Leader 开 continuation Propose 只写缺失 change，然后接管
  -> 全部 change 归档 -> 下一轮，或 task Verify
  -> task Verify 通过 -> Leader 最终汇总并停
  -> task Verify 不通过 -> Leader -> Planner 修订 -> 下一轮 -> 再 task Verify
```

## 几条硬规则（详见 contracts）

- **授权**：用户要求直接完成长任务文档，或按任务文档对照代码并迭代到完成，即授权自动推进；不设用户确认门、不做用户验收、不向用户提问；文档缺口由 Leader 统一裁决并记录；只有宿主级权限 / 不可逆外部动作按宿主规则。
- **预置**：每个 change 一个 schema 1 的 JSON 块（`mandatory` / `covers` / `criterion` / `evidence`；false 用 `skip_kind` / `skip_reason` / `alternative_checks`）；计划是权威源，Propose 原样写，Verify 比对哈希；要求 requirement 覆盖；校验器 `scripts/verify-preset.mjs`。
- **台账**：唯一写者 = 当前调度者；Verify 不写台账；Leader 在 Propose 调度期间不写台账（除非接管）；状态、尝试、`failure_signature`、`preset_hash`、归档者都记在台账。
- **归档**：2.2.0 的 `status` / `instructions apply` 带 `--change`；归档前重查 HEAD / `git status`；解析 `specsUpdated`；处理 `skip_specs` / `retire_capabilities`；归档后 `validate --specs --strict` + 主规格 diff；归档后失败用 `已归档但后置校验失败`。
- **交接**：50% 是已用窗口的 50%；先停派、更新台账、写最终 handoff，最后才拉起新 Leader；自动交接 / 定时新会话按宿主规则；结构化游标含 `stage` / `in_flight` / `active_writer` / `round_propose_state`；DSH 细节只在 host-adapters。
