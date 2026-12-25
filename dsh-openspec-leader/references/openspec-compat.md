# OpenSpec 兼容层（2.2.0 基线 + 新版本探测）

## 1. 基线：OpenSpec 2.2.0（已验证）

开始前运行 `openspec --version`。2.2.0 是已验证基线；低于 2.2.0 不支持。高于 2.2.0 按第 4 节探测，不要假设命令/字段不变。

### 1.1 命令（2.2.0）

所有读写 change/spec 的命令在注册 store 模式下追加 `--store <id>`；先读 `openspec context --json` 的 `root.path` 确认根。无 store 时用最近的 `openspec/` 根。

```bash
openspec --version
openspec context --json
openspec status --change <name> --json
openspec list --json
openspec instructions <artifact> --change <name> --json
openspec instructions apply --change <name> --json
openspec validate <name> --strict --no-interactive --json
openspec archive <name> --yes --json
openspec validate --specs --strict --json
```

- `openspec instructions apply --json` **缺 `--change` 会失败**；`openspec status --json` 不带 `--change` 也会失败。必须带 change 名。
- `openspec validate <name> --strict` 只校验 `specs/` 下的 delta specs；不校验 proposal/design/tasks 内容，也不校验 `## Verify preset`。不要拿它当预置校验。
- `openspec archive --yes --json` 在任务未完成时仍会继续（CLI 不拦）；任务完成检查必须由 Skill 自己的 `list --json` / `instructions apply` 预检兜底。
- `openspec archive` 成功输出含 `archive.specsUpdated`、`archive.totals`、`archive.archivedAs`、`archive.path`。必须解析 `specsUpdated`；`false` 可能是合法 `skip_specs`，也可能是失败，要按第 3 节分流。
- 2.2.0 的 `archive --help` 没有 `--force`；禁止任何绕过校验的参数（若当前版本存在 `--force`/`--skip-specs`/`--no-validate` 也禁用）。
- `openspec validate --specs --strict --json` 在 2.2.0 可用；校验全部 specs。若仓库有无关的既有 spec 失败，归档前先记录基线，归档后只对本次新增失败负责。
- `openspec list --json` 返回 `changes[].{name, completedTasks, totalTasks, lastModified, status}`；`totalTasks=0` 时 `status=no-tasks`，0/0 也满足“完成数=总数”，所以实现类 change 必须要求 `totalTasks>0`，零任务要 Leader 记录“无行为变化”的理由。
- `openspec status --change <name> --json` 的 `artifacts[].status` 有 `done`/`skipped`/`ready`/`blocked`；只把 `done`/`skipped` 当完成。`isComplete: true` 只表示 artifact 完成，不代表 tasks 完成。
- `openspec instructions apply --change <name> --json` 返回 `contextFiles`、`progress{total,complete,remaining}`、`tasks[]`、`state`（`ready`/`blocked`/`all_done`）、`taskTrackingConfigured`。`all_done` 在 Verify 返工时只说明旧复选框都勾了，仍要按失败意见修。
- `.openspec.yaml` 支持 `skip_specs`、`retire_capabilities`。归档前读它：`skip_specs: true` 只允许无行为变化且记录理由；`retire_capabilities: true` 必须列出被删除的 capability 并要 Leader 确认。`specsUpdated: false` 时按 `skip_specs` 合法或失败分流。
- `openspec new change <name>` 会创建 `.openspec.yaml`（schema/created）。Propose 创建新 change 时优先用它；手写创建在默认 schema 下可识别，但非默认 schema 可能按默认解析。不要猜 schema。

### 1.2 2.2.0 的已知坑

| 坑 | 处理 |
|---|---|
| `instructions apply --json` 缺 `--change` | 必须写 `--change <name>` |
| `status --json` 缺 `--change` | 必须写 `--change <name>` |
| `validate --strict` 只验 delta specs | 预置用 `verify-preset.mjs`；proposal/design/tasks 结构另查 |
| `archive --yes` 不拦未完成任务 | 归档前自己查 `list`/`instructions apply` 的 progress |
| `--force` 在 2.2.0 不存在 | 不要写死；用“禁止绕过校验的参数（若存在）” |
| `skip_specs`/`retire_capabilities` 可改变主规格 | 读 `.openspec.yaml`，按第 3 节分流 |
| `validate --specs` 校验全部 specs | 归档前记录基线；归档后只对本次新增失败负责；优先 `--strict` |
| 归档后校验失败不回滚 | 状态 `已归档但后置校验失败`；不得回退为未归档；交 Leader |

## 2. Verify 预置校验器

`scripts/verify-preset.mjs` 是纯 Node 脚本（Node 18+，无依赖）。用法：

```bash
node <leader-skill>/scripts/verify-preset.mjs validate <markdown-file> [--change <name>]
node <leader-skill>/scripts/verify-preset.mjs validate <markdown-file> --requirements R1,R2,R3
node <leader-skill>/scripts/verify-preset.mjs extract <markdown-file> [--change <name>] --out <json-file>
node <leader-skill>/scripts/verify-preset.mjs hash <markdown-file> [--change <name>]
node <leader-skill>/scripts/verify-preset.mjs compare <fileA> <fileB> [--change <name>]
```

- `validate` 找 `## Verify preset` 段里的 fenced `json` 块，校验 schema 1、true/false 规则、ID 唯一、mandatory、covers、criterion、evidence、占位符；`--requirements` 时只对 `verify_required: true` 检查每条 requirement 至少被一个 mandatory 预置覆盖；`false` 不要求覆盖。
- 计划（含单个 change）用 `--change <name>` 精确选中 `### C<i> <name>` 段里的预置块；只有不含 `### C<i>` 段的单 change 产物才默认读第一个块。计划不带 `--change` 会报错；疑似 change 段为 `## C1` / `#### C1` / 中文括号等变体也按计划处理并拒绝静默回退；计划里找不到指定 change 也会报错。
- `extract` 把 JSON 块写到文件；`hash` 输出规范化 JSON 的 SHA-256；`compare` 比较两个文件里的预置块是否逐项相等（忽略空白/键顺序）。
- 退出码：0=通过/相等；1=校验失败/不相等；2=用法/IO 错误。输出 JSON 到 stdout，诊断到 stderr。
- 计划/派单/change 块必须逐项相等；计划是权威源。Propose 写前 `compare`；Verify 读块时再与计划/台账中的哈希比对。`openspec validate --strict` 不能代替它。

## 3. 归档门（2.2.0 与通用）

归档前必须全部满足：

1. 当前 change 存在；`openspec status --change <name> --json` 的必需 artifact 都是 `done`/`skipped`。
2. `openspec list --json` 恰好一条 name 匹配；`totalTasks`/`completedTasks` 是非负整数且 `completedTasks == totalTasks`；实现类 change 要求 `totalTasks > 0`（零任务要有 Leader 记录“无行为变化”）。
3. `openspec validate <name> --strict --no-interactive --json` 成功；`verify-preset.mjs validate` 成功；预置与计划/台账哈希一致。
4. 读 `.openspec.yaml`：`skip_specs`/`retire_capabilities` 已按规则处理；`retire_capabilities` 有 Leader 确认。
5. 归档前记录并重查 `HEAD`、`git status --porcelain`、`git diff` 摘要/树哈希；与 Verify 开始验收时不一致就停止。
6. 运行 `openspec archive <name> --yes --json`；解析 `specsUpdated`/`totals`/`archivedAs`/`path`。
7. 归档后确认 change 已移动、主规格确实更新（`specsUpdated` + `openspec show <capability> --type spec --json` 或 `git diff -- openspec/specs/<capability>/spec.md`）、`openspec validate --specs --strict --json` 成功（或按第 4 节降级并记录）。
8. 任何一步失败：不得声称通过；按根因分流；归档后失败用 `已归档但后置校验失败` 状态，交 Leader。

## 4. 新版本（>2.2.0）通用适配

不要按版本号猜命令。开始前做能力探测，把结果写进计划头：

```bash
openspec --version
openspec --help
openspec archive --help
openspec validate --help
openspec instructions --help
openspec context --json
```

探测表：

| 能力 | 2.2.0 基线 | 新版本处理 |
|---|---|---|
| JSON 输出 | `--json` | 读 `--help`；没有 JSON 就停止，不要解析人类文本 |
| 非交互归档 | `archive --yes --json` | 读 `archive --help`；没有非交互路径就停止/记阻塞，不猜参数、不手改目录 |
| 严格校验 | `validate --strict --no-interactive --json` | 没有 `--strict` 就用默认校验并记录限制；没有 `--no-interactive` 就用 `--json` 或宿主非交互方式；都没有就停止 |
| specs 校验 | `validate --specs --strict --json` | 没有 `--strict` 就用 `--specs --json` 并记录；没有 `--specs` 就按 `validate --all` 或逐个 spec 校验 |
| 任务计数 | `list --json` 的 `totalTasks`/`completedTasks` | 字段缺失时用 `instructions apply --change <name> --json` 的 `progress{total,complete,remaining}` 与 `tasks[]`；两者都缺就停止 |
| artifact 状态 | `status --change <name> --json` 的 `done`/`skipped` | 读实际状态；只把明确的完成/跳过当完成；未知状态停止 |
| store | `--store <id>` | 读 `--help`；有 store 就所有读写命令带 `--store`，并核对 `root.path` |
| 归档输出 | `archive.specsUpdated`/`totals` | 字段缺失时用主规格 diff 确认；不能确认就停止 |
| `skip_specs`/`retire_capabilities` | `.openspec.yaml` 已知键 | 读实际 schema/instructions；未知元数据按材料问题停止，不猜 |

原则：

- 2.2.0 的已验证命令可以直接用；新版本先 `--help` + 小步探测，再执行写操作。
- 任何必需能力缺失：停止并记阻塞，不猜参数、不手改归档/主规格、不绕过校验。
- 新版本若字段/语义变化，优先读 `openspec instructions`/`status`/`list` 的 JSON 和 `--help`；不要从旧文档抄字段。
- 把实际版本、探测到的命令/字段、降级项写进计划头/台账；最终报告说明未验证的兼容性。
