# 阶段计划、执行台账与派单模板

需要写阶段 / 轮次计划、执行台账或派单时读本文件。规则以 [contracts](contracts.md) 为单一规则源；角色行为在自己的 Skill 中：Planner → `dsh-openspec-planner`，Propose → `dsh-openspec-propose`，Apply → `dsh-openspec-apply`，Verify → `dsh-openspec-verify`。`dsh-openspec-leader` 只给 Leader 用；不要把 Leader Skill 派给任何 worker。交接见 [handoff](handoff.md)，宿主适配见 [host-adapters](host-adapters.md)，OpenSpec 命令与归档门见 [openspec-compat](openspec-compat.md)。

## 阶段计划模板

````markdown
# <主题> 交付计划（阶段 → 轮次 → change）

- 日期 / 入口（A 任务交付 / B 已有实现验收）：...
- 调度模式：Leader / Propose；接管时写 `Leader（接管自 Propose；原因；游标）`
- host / can_nest_subagents / can_message_agent / can_start_top_level_session / context_usage_source：...
- 上下文用量 / 读数来源 / 交接状态：...
- OpenSpec 版本 / 探测到的命令与字段 / 降级项：...
- 仓库根 / worktree / 分支 / 实际 HEAD：
- OpenSpec 根 / store：
- 工作树起始状态 / 提交策略 / 已有未提交改动：
- 源文档 / 任务说明（绝对路径）：
- 入口 B 的起始 Verify 报告或上一轮失败报告（路径 + 摘要）：

## 范围与口径

- 只做：
- 明确不做：
- 不改的源文档 / 旧归档：
- 任务边界和规则优先级：
- 任务级验收基线：用户原始任务 / 设计文档要求 + Leader 对歧义的决策
- 必验项 / 明确排除项：

## Leader 决策记录

| 日期 | 问题 | 决定与依据 | 影响的阶段 / 轮次 / change / brief / 预置 |
|---|---|---|---|

产品口径、依赖、schema、Verify 预置冲突由 Leader 自决并记录，不把流程歧义推给用户；宿主级权限 / 不可逆外部动作按宿主规则，不绕过。

## 发现 / 缺口清单

| ID | 严重度 | 触发 / 来源 | 依据（file:line / 文档） | 复现 / 证据 | 目标阶段 / 轮次 / change | 处理 |
|---|---|---|---|---|---|---|
| F1 |  |  |  |  |  | 修复 / 排除（依据） |

## 阶段、轮次与 change 队列

| 阶段 | 轮次 | 顺序 | change（计划名） | 覆盖项 | verify_required | preset_ids | preset_hash | 依赖 / 理由 |
|---|---|---|---|---|---|---|---|---|

- 一轮由一个 Propose 会话写本轮 1..n 个 change；下一轮必须新开 Propose。
- 同一轮 change 按顺序串行执行；每个 change 单独新开 Apply，单独归档。
- 每轮写一个可判定的完成条件，不写「完成本阶段」。

## 每轮 brief

### R<n>：<阶段 / 轮次标题>

- 本轮目标 / 来源要求或 finding：
- change 队列 `C1..Cn` 与执行顺序：
- 不做 / 不碰的旧归档：
- 受影响规格、代码、测试（落到每个 change）：
- 每个 change 的 Verify 预置 ID / `verify_required` / 标准 / 证据要求：
- 完成证据：行为变化需旧代码上的失败复现与通过结果；非行为项用可重复检查：
- Leader 决策 / 风险 / 退路：

## 每个 change 的 requirements 与 Verify 预置（计划是权威源）

每个 change 一个 `### C<i> <change-name>` 段，段内列 requirements 清单和固定 JSON 块：

### C1 <change-name>

- requirements：
  - R1 → <要求文本>（来源 F1）
  - R2 → <要求文本>（来源 F2）
- 固定块路径（change 内）：proposal.md 末尾（无 proposal.md 时依次 design.md / tasks.md）
- preset_hash：<verify-preset.mjs hash 的 sha256>

## Verify preset

```json
{
  "schema": 1,
  "verify_required": true,
  "presets": [
    { "id": "V1", "mandatory": true, "covers": ["R1", "R2"],
      "criterion": "可观察、可复现的通过标准",
      "evidence": ["必需命令、测试、路径或反例"] }
  ]
}
```

`verify_required: false` 的 change 也写同一结构，`presets: []`：

```json
{
  "schema": 1,
  "verify_required": false,
  "skip_kind": "docs_only",
  "skip_reason": "为什么没有可独立验收的运行时行为",
  "alternative_checks": ["替代的可重复检查"],
  "presets": []
}
```

- `true`：`presets` 非空；`id` 匹配 `^V[1-9][0-9]*$` 且在本 change 内唯一；`mandatory` 是布尔值；`covers` 是非空字符串数组；`criterion` 非空；`evidence` 是非空字符串数组；至少一个 `mandatory: true`。
- `false`：`presets` 必须为空；`skip_kind` 只能是 `docs_only`、`metadata_only` 或 `deferred_to:<change>`；`skip_reason` 非空；`alternative_checks` 非空。涉及运行时行为且未明确 `deferred_to` 的 change 一律 true；不能因为难测 / 返工多标 false。
- `deferred_to:<change>`：目标要在计划中、`verify_required: true`，且目标的 mandatory 预置 `covers` 包含被延后的每条 requirement；Leader 在决策记录写明映射；目标缺失 / 非 true / 未覆盖则 false 不合法。
- `verify_required: true` 的 change：每条 requirement 至少被一个 `mandatory: true` 的预置 `covers` 覆盖；未覆盖即未验证，总体不通过。`verify_required: false` 不要求预置覆盖；task 级用 `F1..Fn` / `T1..Tn` 编号覆盖。
- 禁止 `...`、`TBD`、`TODO`、`<...>` 占位进入正式块；顶层 / preset 字段封闭，`true` 时不得带 skip 字段（校验器拒绝未知字段）。
- **计划是权威源**：计划、派单、change 块必须逐项相等。Propose 写前 `compare`；Verify 读块时再与计划 / 台账中的 `preset_hash` 比对。任何不一致、缺失、改写、漏项都是材料失败，不得归档。
- 校验：`node <leader-skill>/scripts/verify-preset.mjs validate <markdown-file> --requirements R1,R2`；另有 `extract` / `hash` / `compare`。`openspec validate --strict` 不校验这个自定义块。
- 计划（含单个 change）用 `--change <change-name>` 精确选中对应 `### C<i> <name>` 段；`compare <计划> <change文件> --change <name>` 直接比对，`hash <计划> --change <name>` 计算该 change 的 `preset_hash`。计划不带 `--change`（或疑似 change 标题中有多个）会报错；计划里找不到该 change 也会报错，不会静默读第一个块。只有不含 `### C<i>` 段的单 change 产物才默认读第一个块。

## 逐 change 执行台账（唯一阶段指针）

| 阶段 / 轮次 | change | 状态 | 归档路径 | verify_required / preset_ids / preset_hash | Apply 尝试 | Verify 尝试与总体结果 | failure_signature | 起止 HEAD | 实际验证 | 未验证 / 阻塞 | 归档者 |
|---|---|---|---|---|---|---|---|---|---|---|---|

状态用：待 Propose / 待 Apply / Apply 中 / 待 change Verify / Verify 中 / Verify 不通过返工 / 待 Leader 归档 / 归档中 / 已归档 / 阻塞 / 部分完成待续 / 已归档但后置校验失败。每个 change 一行；每次 Apply / Verify 尝试记新实例，不合并成「试过」。台账唯一写者 = 当前调度者：Leader 调度时 Leader 写；Propose 调度时 Propose 只写本轮 change 行（状态、尝试、证据、游标）；Verify 不写台账，只把归档路径 / 证据回传调度者。Leader 在 Propose 调度期间不写台账，除非接管。

每次尝试另记一行：`attempt_no`、`code_rev`、`evidence_digest`、`failure_signature`、`verdict`、`report_path`。

## task Verify 记录

| 触发（入口 B 起始 / 全部轮次后的最终） | 独立 Verify 会话 | 总体结果 | 覆盖 / 缺口 / 未验证子项 | 证据 | Leader 下一步 |
|---|---|---|---|---|---|

入口 B 通过即结束；不通过经 Leader → Planner 进入轮次循环。最终验收不通过也由 Leader 交 Planner，下一轮后再新开 task Verify。

## 重试与停止

- change Verify 普通不通过：新开 Apply 修同一 change → 新开 Verify，无 Leader 审批门；标准 / 方案冲突才交 Leader。
- 同一 `failure_signature` 无代码或新证据时连续 2 次，或单个 change 累计 3 次 Apply：暂停返工，交 Planner 重查目标 / 标准，或记阻塞报告。
- task Verify 连续 3 次不通过，或同一 `failure_signature` 且无新证据连续出现 2 次（收到第 2 次报告即停）：停止返工，汇总缺口和所需决定后报告。入口 B 起始的 task Verify 计入计数。
- 空报告 / 截断 / 超时失联：Leader 调度时带结构要求最多重派一次（仍新开实例），仍失败换代理做小步或记阻塞；Propose 调度时立即停止派新棒，把游标和错误交回 Leader，不自行重派。
- 环境 / 权限无法验证：记阻塞，不派 Apply 空转，不用盲目的返工轮次替代。
````

Planner 只写计划正文 / 计划文件；Leader 采用后写决策记录与台账；修订已有计划时只改计划部分，不覆盖 Leader 的决策记录与执行台账。

## 派单通用规则

- 每份派单第一段写明：角色、先加载的角色 Skill、不要加载 `dsh-openspec-leader`、最新派单决定本次范围 / 边界 / 协作信息、只在完成 / 阻塞时回报、所有问题交调度者 / Leader，不找用户。**计划是 Verify 预置的权威源**；派单与计划不一致时立即停下回报，不按派单改弱标准。
- 派单自含事实：仓库根 / worktree、分支 / 当前 HEAD、OpenSpec 根 / store / 版本、要读的文件或 change、范围与不做、规则优先级、写入边界、输出格式、完成标准、完整 Verify 预置 JSON 与 `preset_hash`。
- 长日志留文件，回传路径和定位；不把父对话全文塞给子代理。
- 调度者派新 Apply / Verify 时用宿主“新开独立上下文子代理”的能力（见 host-adapters.md），不复用旧实例，不用继承上下文的 fork。启动失败（如深度不足）就回 Leader 接管，不假装成功。
- 宿主没有嵌套子代理时，Propose 写完本轮全部 change 后返回 Leader，由 Leader 接管调度；没有消息工具时用“返回报告 + Leader 接管”，不等待回传。

## Planner 派单

```text
你是本次交付的 Planner。先加载 dsh-openspec-planner；不要加载 dsh-openspec-leader。

仓库：<路径>，worktree：<路径>，分支：<分支>，当前 HEAD：<sha>。
OpenSpec 根 / store / 版本：<...>。
源文档 / 任务边界 / 既有阶段表 / Leader 决策：<路径与摘要>。
入口 B 起始 Verify 报告或 task Verify 失败报告：<路径与摘要>。
计划写入路径：<...>。

把来源全部映射成可执行的「阶段 → 轮次 → change 队列」和 JSON Verify 预置。遵守
dsh-openspec-planner 的输出、预置 schema 和自检要求；不写生产代码、不创建正式
change、不改旧归档。遇到范围、依赖、标准问题，回报 Leader，由 Leader
裁决；权限 / 环境问题按宿主规则记阻塞并报告；不找用户。只在完成或阻塞时回报：计划路径、入口、cover 结果、轮次 / change
数、Verify 预置摘要、假设、风险和需要 Leader 决定的事项。
```

## Propose 派单

```text
你是本轮（R<n>）新开的 Propose。先加载 dsh-openspec-propose；不要加载
dsh-openspec-leader。你负责写本轮 OpenSpec change 产物，不写生产代码；在下方
调度模式为 Propose 且宿主允许嵌套时，还按队列调度 Apply / Verify。

仓库 / worktree / 分支 / HEAD：<...>
OpenSpec 根 / store / schema / 版本：<...>
锁 / 写租约：holder=Leader session；writer=<Propose session>；epoch/lease_id=<...>（仅 Propose 调度时）
本轮 brief / 计划 / 台账：<路径与摘要>
本轮 change 队列与顺序：C1..Cn
每个 change 的 requirements 与 Verify 预置（JSON 与 preset_hash）：<...>
调度模式：Leader（写完回报后停） / Propose（你继续调度本轮）
写入边界：<...>；保护已有未提交改动
明确不做：<...>

先按 CLI 的 context / status / instructions 获取实际产物和规则，不套固定产物清单。
先把本轮全部 change 写完，验好，再把 Verify 预置原样写进每个 change 的固定
`## Verify preset` 块（fenced json，schema 1）。不要等待用户确认，不加载或照搬
openspec-* 的“等新用户请求 / 问用户”交互门；遇到不能写、标准冲突或范围不一致，
回报 Leader。

调度模式为 Leader：回报 change 名、归档前路径、Verify 块路径、覆盖、校验命令与
结果、未决问题后停止。
调度模式为 Propose：只有宿主深度和预设允许时才调度；按 dsh-openspec-propose 的
队列规则逐个新开 Apply / Verify。Propose 调度时写本轮台账行（状态、尝试、证据、
游标），不写总指针 / 决策。无 Verify 的 change 不自行归档、不等待回传：把待归档
change 和游标交回 Leader。不能调度（宿主深度 / 预设 / 工具拒绝）、子代理启动
失败、报告缺失、超时失联或上下文不足：立即停止派新棒，把精确游标和错误回报 Leader 接管；
已写完的 change 不重写。写完前失败：回报 Leader 开 continuation Propose 只写缺失
change，然后 Leader 接管。
```

## Apply 派单

```text
你是 change <名称> 的 Apply，这次是新开的独立实例。先加载 dsh-openspec-apply；
不要加载 dsh-openspec-leader。

仓库 / worktree / 分支 / HEAD：<...>
OpenSpec 根 / store / 版本：<...>
change 名 / 产物路径：<...>
本轮 / 该 change brief：<路径或摘要>
不做项：<...>
写入边界：<...>；不覆盖用户未提交改动，不做破坏性 git 操作；不写台账 / 验收 /
归档，不改标准
verify_required / 预置 JSON / preset_hash：<...>
上一轮 Verify 失败意见：<路径或摘要；首次写「无」>
上一轮 failure_kind / root_cause_id / failure_signature：<...；首次写「无」>
完成标准：<...>

按 dsh-openspec-apply 读取 change 的 proposal / design / specs / tasks 和当前代码，
只实现并测试这个 change，不改标准、不扩范围、不归档、不写台账。遇到方案冲突、
缺信息或范围问题，停下回报派单者和 Leader；权限 / 环境问题按宿主规则记阻塞并报告；
不找用户，不发进度。完成时回报：
完成 / 部分完成 / 阻塞；修改文件与每条 requirement / task 对应；实际命令 / 退出码 /
通过失败数；未做或未验证项、残余风险、与 Verify 预置的对照注意项。只能部分完成
就写部分完成。
```

## change Verify 派单

```text
你是 change <名称> 的 change Verify，这次是新开的独立实例。先加载
dsh-openspec-verify（模式 change）；不要加载 dsh-openspec-leader。

仓库 / worktree / 分支 / HEAD：<...>
OpenSpec 根 / store / 版本：<...>
change 名 / 产物路径 / 固定 Verify 块路径：<...>
Verify 预置 JSON / preset_hash：<...>
前次失败意见：<路径或摘要；首次验收写「无」>
Leader 决策：<路径与摘要>
执行台账：<路径>（只读；你不写台账）
验证边界：代码 / 需求 / proposal / 标准只读；你唯一可做的写操作是“通过后严格
归档”，不修改实现、requirement、proposal 或标准。

按 dsh-openspec-verify 重新读当前代码和产物，实际运行关键验证，逐项给通过 /
不通过 / 未验证；总体只给通过 / 不通过，任一必验项未验证即不通过。通过才按固定
流程（status / 任务数检查 → validate --strict → verify-preset 校验与哈希比对 →
HEAD / git status 重查 → 非交互 archive → 解析 specsUpdated / 主规格 diff /
validate --specs --strict）归档；失败就给问题、证据、最小复现、修改建议，以及
failure_kind / root_cause_id / failure_signature。归档后失败用状态
`已归档但后置校验失败` 回报调度者。归档路径 / 证据回传调度者，不写台账。环境 /
权限阻塞回报 Leader。不找用户，不发进度。
```

## task Verify 派单

```text
你是这次任务的 task Verify，是新开的独立 Verify，不是任何 change Verify 的续聊。
先加载 dsh-openspec-verify（模式 task）；不要加载 dsh-openspec-leader。

用途：<入口 B 起始验收 / 全部轮次后的最终验收>
仓库 / worktree / 分支 / HEAD：<...>
用户任务 / 设计文档：<路径>
Leader 已记录决策 / 验收基线 / 必验项 / 排除项：<路径与摘要>
现行规格 / OpenSpec 根与 store：<...>
实现范围 / 测试 / 证据 / 计划 / 台账：<路径与摘要>
（入口 B）目标代码范围 / 现有实现：<...>
（最终验收）已归档 change 与计划：<路径与摘要>

按 dsh-openspec-verify 只读核对原任务 + Leader 决策 + 现行 specs / 实现 / 证据。
逐项给通过 / 不通过 / 未验证，列出覆盖、缺口、证据、严重度和建议；总体只有
通过 / 不通过，任一必验项未验证即不通过。不修代码、不归档、不改规格、不裁决，
不把旧报告或单 change 绿当结论。只回传报告，不找用户，不发进度。
```

## 台账维护

- 台账是唯一阶段指针，放在阶段计划文件里，按阶段 / 轮次 / change 记录；不要只写「阶段状态」。
- 台账唯一写者 = 当前调度者：Leader 调度时 Leader 写；Propose 调度时 Propose 只写本轮 change 行（状态、尝试、证据、游标），不写总指针 / 决策；Verify 不写台账，只把归档路径 / 证据回传调度者。Leader 在 Propose 调度期间不写台账，除非接管。
- 每次 Apply / Verify 尝试都是新实例；每次尝试一行，记 `attempt_no`、`code_rev`、`evidence_digest`、`failure_signature`、`verdict`、`report_path`。
- task Verify 单独记录，不混入 change Verify 行。
- 进入下一轮 / 下一 change 前重查 HEAD、工作树和 `openspec/specs/`；50% 时先更新台账，再按 [handoff](handoff.md) 交接。
