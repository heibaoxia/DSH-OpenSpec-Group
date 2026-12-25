# DSH OpenSpec Group

五个面向 OpenSpec 阶段化交付的 Agent Skills：Leader、Planner、Propose、Apply、Verify。

它们用于把长任务文档直接推进到实现与验收，或在已有代码上按任务文档对照并迭代到完成。默认由 Leader 统一裁决文档歧义，不设用户确认门；每个 change 独立验收、严格归档，全部轮次后做任务级终验。

## 包含的 Skills

| Skill | 角色 | 职责 |
|---|---|---|
| [dsh-openspec-leader](dsh-openspec-leader/SKILL.md) | Leader | 计划采用、派工、裁决、失败回炉、50% 上下文交接与最终汇总 |
| [dsh-openspec-planner](dsh-openspec-planner/SKILL.md) | Planner | 阶段 / 轮次计划、来源覆盖、机器可读的 Verify 预置 |
| [dsh-openspec-propose](dsh-openspec-propose/SKILL.md) | Propose | 写本轮 change 产物与固定 Verify 预置块；宿主允许时调度队列 |
| [dsh-openspec-apply](dsh-openspec-apply/SKILL.md) | Apply | 只实现并测试一个 change，不归档、不改标准 |
| [dsh-openspec-verify](dsh-openspec-verify/SKILL.md) | Verify | 独立验收一个 change 或做只读终验；change 模式通过后严格归档 |

## 用法

1. 将五个 `dsh-openspec-*` 目录放入目标 Harness 的 Skill 目录；DSH 的 Skill 目录通常是 `~/.claude/skills` 或对应的 `~/.agents/skills`。
2. 向顶层 Agent 提出以下任一请求：
   - “直接完成这份长任务文档：……”（设计、迁移、审查报告等）
   - “按这份任务文档对照现有代码，逐项验收并迭代到全部通过。”
3. Leader 会加载共享合同并完成规划、派工、验收与归档。文档中的漏洞或不闭环由 Leader 按全局目标裁决并记录；宿主级权限或不可逆外部动作仍按宿主规则处理。

## 运行要求

- **推荐宿主能力**：能新开独立上下文子代理并收回结果；能读写文件并运行 shell / git。没有嵌套子代理时，Propose 会回退给 Leader 接管调度；没有消息工具、无新顶层会话或没有上下文读数时按 [宿主适配层](dsh-openspec-leader/references/host-adapters.md) 回退。
- **OpenSpec**：以 `2.2.0` 为已验证基线；更新版本按 [openspec-compat.md](dsh-openspec-leader/references/openspec-compat.md) 做 `--help` 与 JSON 字段探测。所有 change 读写命令必须带 `--change <name>`；注册 store 模式追加 `--store <id>`。
- **Node**：校验器与上下文脚本需要 Node；`verify-preset.mjs` 为纯 Node 18+。

## 核心文件

- 共享合同：[contracts.md](dsh-openspec-leader/references/contracts.md)（授权、写权、Verify 预置 schema、状态路由、重试与交接）
- 宿主适配：[host-adapters.md](dsh-openspec-leader/references/host-adapters.md)（通用 Harness、DSH 0.3.0-rc.5 实测、并发锁与回退）
- OpenSpec 兼容：[openspec-compat.md](dsh-openspec-leader/references/openspec-compat.md)（2.2.0 命令 / 归档门 / 新版本探测）
- 计划与派单模板：[templates.md](dsh-openspec-leader/references/templates.md)
- 交接：[handoff.md](dsh-openspec-leader/references/handoff.md)
- 预置校验器：[verify-preset.mjs](dsh-openspec-leader/scripts/verify-preset.mjs)
- Eval 场景集：[evals.md](dsh-openspec-leader/tests/evals.md)

## 验证

```powershell
node --test .\dsh-openspec-leader\tests\verify-preset.test.mjs
```

`v1.0.0` 中 19 个校验器测试全部通过。`evals.md` 另列 14 个行为评估场景（尚未在 CI 中自动运行真实多代理轨迹）。

## 版本

当前版本见 [VERSION](VERSION)；变更记录见 [CHANGELOG.md](CHANGELOG.md) / [CHANGELOG.zh.md](CHANGELOG.zh.md)。
