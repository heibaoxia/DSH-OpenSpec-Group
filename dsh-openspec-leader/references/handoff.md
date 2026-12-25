# Leader 交接（handoff）

本文件是 `dsh-openspec-leader` 的交接说明。只有 Leader 读它；worker 不加载 Leader Skill，也不负责交接。规则以 [contracts](contracts.md) 为准；宿主能力、DSH 适配与回退协议见 [host-adapters](host-adapters.md)。

## 1. 什么时候交接

- 用量是「已占用 / 可用窗口」。**50% 是硬触发**，不是「还剩 50%」。
- 在阶段 / 轮次入口、加载大段新输入前、每轮完成时检查。`Leader` 调度时，在每次 worker（Apply / Verify）回报后也检查：此时 Leader 才会被完成通知唤醒。
- `Propose` 调度时，Apply / Verify 只唤醒 Propose；Leader 在轮末、或 Propose 交回（无法调度 / 待归档 / 写完前失败 / 阻塞 / 上下文不足）时被唤醒。**不要假装能中途暂停 Propose**：Leader 只在轮末或该交回之后的稳定边界交接；Propose 负责在自身上下文不足前停止派新棒并回传精确游标。
- 达到 50%、已经压缩或收到压缩警告：在下一个稳定边界交接，不等溢出。预计下一步会越过 50% 时先交接。
- 拿不到可信数值时不猜百分比；在下一阶段 / 轮次边界交接，写「用量：未测得，原因」。用户明确告知的数值可以记，写清来源。
- 上下文读数的宿主适配（DSH 脚本、显示值、失败处理）见 host-adapters.md；核心不依赖某个工具名或脚本。

## 2. 停稳并写交接

1. 不再开新阶段、新轮次、新 change、新 worker。若当前 `Leader` 调度的 worker 还在运行，等它正常结束并收下报告，不再派下一棒。若 `Propose` 仍在调度队列：不在中途打断；等它本轮收口或交回（无法调度 / 待归档 / 写完前失败 / 阻塞 / 上下文不足）。
2. 收下结果后更新阶段计划和执行台账：当前阶段 / 轮次 / change、已完成与已归档、下一次该做什么、`verify_required` 与标准 / 证据位置、起止 HEAD、失败和验证结果。台账是唯一状态源；handoff 只引用它。
3. 确认没有另一个写者，**先写锁转交信息**（`lock_transfer: {from: 旧 session, to: "next-Leader", next_epoch: epoch+1}`，见 host-adapters.md §6），再写最终 handoff 文件，`交接状态: ready`。写完后**不再修改台账、锁或 handoff**。handoff 不再复制整张进度表，也不放长日志或规格正文。
4. **最后一步才是拉起新 Leader。** 宿主支持新顶层会话且宿主规则允许时，按 host-adapters.md 的适配拉起（DSH 细节只在那里）；调用成功后旧 Leader **立刻停止**：不再回填、不再改 handoff / 台账 / 锁、不再派工。宿主不支持、被拒绝或没有该能力时，把 handoff 路径和可粘贴的接手提示词给用户，报告后停；不要声称已经自动交接。
5. 新 Leader 的启动不依赖旧会话继续运行；它到达后读 `ready` 的 handoff，并按 host-adapters.md §6 的 `lock_transfer` 原子接管锁（`epoch: next_epoch`）。旧 Leader 停止由交接顺序保证，不另做无法验证的二次确认。

## 3. handoff 文件

放在阶段计划旁边的固定文件，例如：

```text
docs/plans/2026-12-24-foo-delivery-plan.md
docs/plans/2026-12-24-foo-delivery-plan.handoff.md
```

仓库已有固定记录位置时用它。每次交接整份重写，序号加一。它是一个**短指针**：

```markdown
# <主题> 交付交接 #<n>

- 生成时间：
- 交接状态：ready
- 旧 Leader：<session id 或可识别名称>
- 交接原因：用量 X / Y = Z%；或已压缩 / 收到压缩警告；或“用量未测得，原因：...”
- 入口：A 任务交付 / B 已有实现验收
- dispatch_mode：Leader / Propose / Leader（接管自 Propose；原因；游标）
- host / can_nest_subagents / can_message_agent / can_start_top_level_session /
  context_usage_source：<...>
- 工作区 / worktree / 分支 / HEAD：
- OpenSpec 根 / store / 版本 / 探测结果：
- 源文档 / 任务说明：<绝对路径>
- 阶段计划与执行台账：<绝对路径>（最后更新：<时间>）
- 锁 / lease：<holder / writer / epoch / heartbeat / expiry>；lock_transfer：<from / to / next_epoch>
- 当前阶段 / 轮次：<R...>

## 精确游标

- stage：written | apply_in_flight | apply_reported | verify_in_flight |
  verify_reported | awaiting_leader_archive | awaiting_propose_repair |
  ready_next_change | round_done
- current_change：<C...>
- last_report_path：<报告路径或摘要>
- next_allowed_action：<新开 Apply / 新开 Verify / Leader 归档 / 交 Planner 修订并
  采用计划 / 下一轮 Propose / task Verify / 汇总>
- in_flight：<角色、agent/session 标识、是否写、派单时间；无则写「无」>
- round_propose_state：<未开 / 已收口 / 已交回 Leader / 已停止>
- active_writer：<只有确认无在途写者才写「无」；否则写角色 / 会话与「新 Leader 不得
  重派」>
- 本轮已写好的 change 队列：<C_i..C_n 或路径；Propose 调度时说明队列归属>
- 阻塞 / 未决 / 风险：<只列会影响下一步的，细节链接到台账>

## 接手边界

- 已归档 change 不重做；本轮已写完的 change 不重写。
- 需要新 Apply / Verify 时一律新开，不复用已完成或失败的会话。
- 先加载 `dsh-openspec-leader`；细节读阶段计划、执行台账和源文档。
```

`verify_required`、标准、证据、归档路径、决定和未验证项以台账为准，不在 handoff 重复抄。新 Leader 按 handoff 的精确游标和台账继续。

## 4. 拉起新 Leader

需要一个新的、干净的顶层对话，有完整工具和上下文预算，能加载 `dsh-openspec-leader` 并派发所有角色 Skill。不要用继承父上下文的 fork 型子代理，也不要把普通子代理当顶层 Leader。宿主适配（DSH 的新顶层会话能力、投递语义与失败处理）见 host-adapters.md。

第一条消息用这个模板（把路径填成绝对路径）：

```text
请先加载 dsh-openspec-leader skill，再读取 <handoff 的绝对路径>。
你现在是这个阶段交付唯一的 Leader。

先核对 handoff、阶段计划、执行台账和当前仓库 / OpenSpec 事实；handoff 的
交接状态应为 ready，并写明没有活跃写者。发现矛盾、记录缺失或文件读不到就停下
报告，不要猜。可机械补齐的台账记录先补回再继续。
从 handoff 写明的精确游标继续：
- 已归档的 change 不重做；本轮已经写完的 change 不重写，不再为同一轮重写全部 change；continuation Propose 只写缺失 change 除外。
- 旧 Apply / Verify 会话不复用；需要新 Apply 或 Verify 时新开。
- 调度模式以计划头部和 handoff 为准；不满足 Propose 嵌套条件时由你机械派发。
- 不加用户确认门，不改已验证的标准；你到达上下文 50% 时按 skill 再交接。
```

## 5. 新 Leader 接手

1. 加载 `dsh-openspec-leader`，读 handoff、阶段计划、执行台账、源文档 / 设计文档和现行规格。
2. 核对工作目录、分支、HEAD、`git status`、OpenSpec 状态和已归档 change。以 handoff 的 `ready` 状态和无活跃写者记录为准；核对 `lock_transfer` 并用 `next_epoch` 原子接管锁；handoff 缺失、矛盾、锁无法接管或有范围冲突时报告并停。旧 Leader 已停不再做无法验证的二次确认，以写入顺序和锁转交保证。可机械补齐的台账缺口，先写回再继续。
3. 从 handoff 的精确游标继续：

   - 当前轮次未完成：已归档的不重做；剩余 change 按台账队列继续。
   - 尚未开始下一轮：新开下一轮 Propose；不重用上一轮。
   - 已到轮末：按计划通过上下文检查后，开下一轮或做 task Verify。
   - 下一步是待 Planner（task Verify 失败、重试封顶或计划失效）：先交 Planner 制定 / 修订计划与 Verify 预置并采用；完成前不开下一轮 Propose、不派 Apply。原计划仍有效且只是重试封顶时才可按 Leader 裁决记阻塞并报告。
   - 已归档但旧结果不全：当前代码能复现的证据才复用；需要新的 Apply / Verify 就新开实例。
   - 入口 B 尚未起始：按入口 B 做 task Verify；最终验收未做：按计划完成。

4. 记下自己的开始。上下文到 50% 时按本文件再交接：同一个 handoff 文件，序号加一。旧 Leader 不再回来。

Leader 的决策记录和阶段计划是交接依据；handoff 不能凭空扩大范围。新 Leader 遇到新的产品口径、依赖、schema，按 skill 的规则自己按全局目标裁决并记录；宿主级权限 / 不可逆外部动作按宿主规则，缺权限或宿主能力时记阻塞并报告，不找用户要确认。
