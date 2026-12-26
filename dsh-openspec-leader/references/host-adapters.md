# 宿主适配层（通用 Harness + DSH 适配）

核心 Skill 不绑定某个 Harness。编排核心只依赖宿主能**新开独立上下文的子代理**并收回结果；实际执行还要求宿主提供文件读写 / shell / git（OpenSpec、代码、测试，见下表）。不同宿主用不同工具名；按本文件探测能力，不要假设工具名。

## 1. 最小宿主能力

| 能力 | 必须？ | 用途 | 缺失时 |
|---|---|---|---|
| 新开独立上下文子代理，收回结果 | 必须 | Planner / Propose / Apply / Verify 每次新实例 | 不要启动本流程；报告宿主不支持 |
| 子代理可再开子代理 | 仅 Propose 调度需要 | Propose 调度 Apply / Verify | Propose 回退 Leader；Leader 调度 |
| 给已有代理发消息 / 恢复其回合 | 可选 | Propose 等 Leader 归档后继续、Leader 唤醒 Propose | 用“返回报告 + Leader 接管”协议，不等待 |
| 新开顶层会话 | 可选（按宿主规则） | 50% 交接给新 Leader | 写 handoff + 可粘贴接手提示词给用户 |
| 上下文用量读数 | 可选 | 50% 交接触发 | 不编百分比；在阶段/轮次边界交接 |
| 文件读写 / shell / git | 必须 | OpenSpec、代码、测试 | 报告宿主不支持 |

**独立上下文**：子代理从空对话开始，只收到派单；不要用继承父对话的 fork 型子代理（DSH 的 `subagent_fork` 就是这种）。每次 Apply / Verify 都新开，不复用旧实例。

## 2. 能力探测（Leader 开始前）

1. 看宿主当前可用工具列表：有没有“新开子代理”的工具；它是否返回可等待的结果/完成通知。
2. 看子代理是否能再开子代理：读宿主文档/工具说明；或让 Propose 做一次无副作用的能力检查。不能确认时默认 `dispatch_mode: Leader`。
3. 看有没有“给已有代理发消息”的工具；没有就按第 4 节回退。
4. 看有没有“新开顶层会话/定时任务”的工具；没有就写 handoff + 提示词。
5. 看有没有上下文用量显示或脚本；没有就写“用量：未测得”，在阶段/轮次边界交接。
6. 把探测结果写进计划头部：`host`、`dispatch_mode`、`can_nest_subagents`、`can_message_agent`、`can_start_top_level_session`、`context_usage_source`。

## 3. DSH 适配（已验证：DSH 0.3.0-rc.5）

- **独立子代理**：用内置 `subagent`，不要用 `subagent_fork`。`subagent` 立即返回 `started subagent <name>`，完成通知在子代理结束时送到父代理；不要等工具返回值。
- **等待子代理（DSH）**：`subagent` 只启动后台工作。子代理结束时完成通知会自动送到仍在线的父级；空闲父级会被唤醒并开启新 turn。派单后如果只剩等待，**结束当前 turn 等通知**，这是默认做法；结束 turn 不是结束任务。不要用 `wait_agent` 轮询，也不要用 `list_agents`、反复读文件或 pwsh 查进度 / 探完成。`list_agents` 只在派单前查容量 / 找名字，或收到完成通知后需要核对树时调用一次；`running` / `inactive` 不代表完成。
- **`wait_agent` 只作兜底**：确需留在当前 turn 阻塞时，同一等待阶段只允许发**一次**有界 `wait_agent`（`timeout_ms` 最大 `3600000`）；`timedOut:true` 只表示这段时间没有新输入，不是 worker 失败；超时后结束 turn 或回报，不得连续重试。不要按 60–300 秒切片反复 wait，也不要用 `wait_agent` 的超时当心跳或进度节拍。
- **嵌套深度**：内置 `subagent.maxDepth` 默认 1；depth 0=顶层，子=父+1；Leader→Propose→Apply/Verify 需要 maxDepth ≥2。本机 profile 的 `subagent-director.maxDepth: 2` 是第三方 `subagent_role` 的配置，不是内置 `subagent` 的；不要看错。当前 profile 没有覆盖内置 `subagent`，所以默认只能 Leader 调度。要启用 Propose 调度，让用户在 Host 的 `subagent` 设置/条目把 maxDepth 调到 ≥2；不要擅自改用户 profile。
- **消息**：`send_message({agent:"lead", ...})` 合法；`lead` 是树根；工作中的目标下一步收到 Steer，空闲目标会启动/恢复一轮；成功只表示 inbox 接收，不是回复。`send_message` 只在同一 subagent tree 内有效；新顶层 Leader 不能直接唤醒旧 Propose。
- **新顶层会话**：`schedule_create` 的 `target: "new_once"` 存在；首次投递用调用会话的 cwd 和 composed preset 创建并复用。模型工具没有 cwd/preset 参数。被委派子代理调用会被拒（`subagent_session`）。只有挂载 `tool-schedule` 的预设可见；`master-control` 没有该工具。首次 occurrence 只要求严格晚于创建时刻；建议留 ≥60 秒余量，避免与旧 Leader 收尾竞争；60 秒是 occurrence 间隔/`new` 目标投递间隔，不是首次投递硬限制。投递是 at-least-once，崩溃后可能重复；旧 Leader 停是行为规则，平台不强制。
- **上下文用量**：`DSH_HOME` / `DSH_SESSION_ID` 由 DSH shell 注入；脚本 `scripts/dsh-context-usage.mjs` 读取当前会话日志，输出 `usedTokens`、`contextWindow`、`usedPercent`、`trailingContentChars`。`usedTokens=totalTokens` 含 output；DSH 自己的 `contextPressure` 是 prompt-only；脚本值可能 >100，对下一次请求是下限。脚本硬编码 `session.v4`，DSH 升级后可能失效；失败就按“未测得”处理。没有环境变量时脚本退出 2。
- **Skill 加载**：DSH 的 `skill` 工具可加载任何 model-invocable Skill；没有“调用者必须是 Leader”的平台门禁。角色 Skill 的“仅当派单”是行为约定。不要设 `disable-model-invocation: true`，否则子代理无法用 `skill` 加载角色 Skill；在 Leader 派单里明确只加载 `dsh-openspec-*`，不要加载官方 `openspec-*` 作为流程指令。
- **`agents/openai.yaml`**：DSH 不读它；对 DSH 无影响。若面向 Codex 统一体验，可给 4 个角色补同结构 yaml。

## 4. 通用回退协议

### 4.1 没有嵌套子代理

Propose 写完本轮全部 change 后，不尝试调度；返回 Leader：

```text
dispatch_mode: Leader（Propose 无法调度：<原因>）
已写完: C1..Cn
未写: 无
下一步: Leader 接管调度
```

Leader 把计划头改为 `Leader（接管自 Propose；原因；游标）`，自己逐个新开 Apply / Verify。已写完的 change 不重写。

### 4.2 没有“给已有代理发消息”

- Propose 遇到 `verify_required: false`：不等待回传；返回 Leader `pending_leader_archive: <change>` 和游标，结束当前回合。Leader 归档后，若宿主能恢复同一 Propose 则让它继续；否则 Leader 接管剩余队列。
- Leader 需要唤醒 Propose：如果宿主不能发消息，就新开一个 continuation Propose（只做指定修复/续写），或 Leader 接管调度。
- 任何“等回传”都必须有明确等待方式 / 超时回退；不能永久盲等，也不能靠轮询。DSH 有完成通知，按 §3 等通知；没有完成通知才用超时 / 回退。

### 4.3 没有新顶层会话

Leader 写最终 handoff 和可粘贴接手提示词，报告后停；不要声称已经自动交接。用户手动开新会话后，新 Leader 读 handoff 继续。只有宿主支持且宿主规则允许时，才自动拉起新顶层 Leader。

### 4.4 没有上下文用量

不编百分比。在阶段/轮次入口、加载大段新输入前、每轮完成时、收到 worker 回报后，按“预计下一步会超窗”判断；到稳定边界就写 handoff。写“用量：未测得，原因”。

### 4.5 没有 shell / git / 文件工具

不要启动本流程；报告宿主缺少必需能力。

## 5. 通用调度协议

- Leader 派单给角色时，第一段写明：角色、先加载哪个角色 Skill、不要加载 Leader Skill、只按派单工作、只在完成/阻塞时回报、所有问题回调度者/Leader、不找用户。
- 派单自含事实：仓库根/worktree、分支/HEAD、OpenSpec 根/store/版本、要读的文件/change、范围/不做、写入边界、输出格式、完成标准、预置 JSON。
- 长日志留文件，回传路径/摘要；不把父对话全文塞给子代理。
- 每次 Apply / Verify 新开独立子代理；不复用旧实例；不用继承上下文的 fork。
- 调度者派单后记录 `in_flight`；收到报告后更新台账；再派下一棒。等待期间不轮询；DSH 按 §3 的等待协议。同一工作树/分支一次只有一个写者。

## 6. 并发锁、超时与取消

- 在 repo/worktree 根放一个锁 / 租约文件（例如 `.openspec-leader.lock`，JSON 字段：`holder` 顶层 Leader session/agent、`writer` 当前被授权写计划/台账/handoff 的 agent（默认 holder；Propose 调度时为 Propose session）、`epoch`、`heartbeat`、`expiry`、`lock_transfer`（`from` / `to` / `next_epoch`）、`round`）。启动和每轮入口检查；已有活跃锁就避开或新建 worktree，无法避开就记阻塞并报告，不向用户提问。一个 repo/worktree 同时只有一个活跃 Leader。
- 获取锁用独占创建（`mkdir` 或 `O_EXCL`），写入字段后回读确认；每次写计划 / 台账 / handoff 前校验调用者等于 `writer`、`epoch` 未变、租约未过期；续租由 `holder` 做。**写出权委派**：Propose 调度时 Leader 把 `writer` 改为该 Propose session（`epoch+1` 或子 lease）并暂停自己的写入，派单带 `lease_id/epoch`；Propose 只写本轮 change 行，交回 / 返回后 Leader 恢复 `writer=holder`，或新 Leader 按交接协议接管。
- **正常交接要转交锁**：旧 Leader 停派、等当前写者结束、更新台账，写最终 handoff（`交接状态: ready`）并在 handoff / 锁里写 `lock_transfer: {from: 旧 session, to: "next-Leader", next_epoch: epoch+1}`；之后不再写。拉起新 Leader（或给用户接手提示词）是最后一步。新 Leader 到达后核对 ready handoff + `lock_transfer`，用独占更新把锁改为 `holder=新 session, writer=新 session, epoch=next_epoch`；旧 epoch 失效，旧 Leader 不再写。
- 锁过期 / 心跳丢失时，**不要求无法验证的“旧 Leader 已停”证明**：有 ready handoff + `lock_transfer` 指向的 `next_epoch` 就按上一款原子接管；没有 transfer 时先核对 handoff、台账、git 状态和最后心跳，确认无活跃 writer 且租约过期才尝试接管；无法判断就记阻塞，不双写。
- `schedule_create` 等新顶层会话投递是 at-least-once；新 Leader 到达先读 handoff / 锁 / 台账，按上一款防重复接管。旧 Leader 停止后不再写。
- 给 worker 设超时 / 取消策略（按宿主能力）。超时必须有独立判据；`wait_agent` 的一次超时或完成通知等待时长不是 worker 超时（见 §3）。**Leader 调度时**确认 worker 超时后记录、取消 / 重派一次，仍失败记阻塞；**Propose 调度时** worker 超时 / 失联 / 空报告按 §4 与 `dsh-openspec-propose` 立即停止派新棒、把游标交回 Leader，不自行重派。不要无限等待。
- 同一时刻只有一个调度者写计划/台账/handoff；Verify 不写台账；Apply 不写台账/验收/归档。
