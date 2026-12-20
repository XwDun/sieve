# Sieve｜作品提交

### 作品介绍

作品名称：Sieve（双人文献筛选的分歧合并与版本化核对）  
一句话介绍：两位研究者各自独立筛选同一批文献，合并时只列出判定不同的记录，并把双方理由、讨论定案、修改历史和核对证据留在同一个工作区里。  
所属领域：科研协作 / 系统综述文献筛选  
作者：慧慧  
作品版本：0.1.0（提交记录 151139，2026-12-08）  
作品链接：https://github.com/XwDun/sieve （参评版本：Tag `v0.1.0`）  
Attempt ID：151139

## 第一部分｜Must Have（必须提供）

### 一、好任务

#### 1.1 解决什么问题？

系统综述的标题—摘要筛选通常由两位研究者独立完成。题目引用的综述在工作时，两位研究者仅看标题与摘要就有 3% 的判断不一致：大部分判断相同，真正需要讨论的只是少数条目。实际对表时却要把两份表格逐行看完：

- 300 条记录对应 600 条判定，绝大多数一致，分歧混在其中；
- 分歧条目要回到文献库重新翻摘要，才能说清是哪条标准不合；
- 两份表里通常只有「留 / 排」，讨论时双方理由不在同一处；
- 讨论结论停留在聊天或批注里，半年后写方法学部分难以按文献编号回答「为什么排除这一条」；
- 交接时只能靠文件名区分版本，难以直接说出「对方在上次合并后改了哪几条」。

Sieve 处理的是这一环节：让两位成员各自判断，合并只输出分歧，讨论结论带署名写回，修改和合并留下可核对的提交记录。

#### 1.2 具体任务是什么？

以 `artifacts/dsh-run` 中的 6 条文献任务为代表 Task；这是实际在 DSH headless 中运行过的任务。

- **任务目标**：作为筛选人 B，按 PECO 独立完成 6 条文献的标题—摘要筛选，再与筛选人 A 的判定合并、对分歧定案并核对结果。
- **输入材料**：
  - `artifacts/dsh-run/review/records.jsonl`：6 条真实文献的标题与摘要，来自 OpenAlex；批处理文件为 `artifacts/dsh-run/batch-6.csv`。
  - `artifacts/dsh-run/review/review.json`：筛选阶段、成员与理由编码 codebook。
  - `artifacts/dsh-run/review/decisions/sa.jsonl`：筛选人 A 的 6 条判定。
- **任务要求**：完整 Prompt 原文见 `artifacts/dsh-run/prompt.txt`；下面的工作区路径以 `<repo>` 代替本机路径。

```text
你是这轮双人文献筛选的筛选人 B（成员 id：sb），同时负责合并。工作区在 <repo>\artifacts\dsh-run\review。

重要：筛选人 A 的判定已经写在同一工作区，但你在合并之前不要打开 merge/ 目录，也不要读取 decisions/sa.jsonl；这样才能保证两人独立。

筛选标准（PECO）：
- P：城市绿地/公园（含城市森林、滨水绿地、街道绿化）
- E：以疫情或防疫限制作为暴露或时间背景
- O：使用量、访问量或使用行为（含频率、时长，以及感知/偏好中反映出的使用）
- D：任何实证设计（问卷、手机信令、社媒、现场计数）

请按顺序完成：
1. 调用 sieve_status 看工作区状态（分支头、上次合并、待判定条数）。
2. 调用 sieve_next（member="sb"，limit=10）取待筛记录。
3. 逐条判断，用 sieve_decide 写入：decision 取 include/exclude/maybe；reason 用 codebook 编码且前缀一致（I-/X-/M-）；note 写具体依据。
4. 写出全部 6 条后调用 sieve_merge 合并，报告合并提交号、一致率、分歧条数与记录编号。
5. 对每条分歧调用 sieve_resolve 写入最终决定（final 取 include 或 exclude），note 写依据。
6. 再调用 sieve_merge，然后用 sieve_diff 查看最近一次合并之后的变化，再用 sieve_verify 核对，报告通过项数与是否 PASS。

最后用两三句话总结：纳入了哪些、排除了哪些、分歧最终怎么定。
```

  调用方式：

```powershell
dsh --patch "<DSH_HOME>\profiles\web\sieve.patch.yml" --profile headless - < prompt.txt
```

- **预期结果**：
  - 6 条判定写入 `decisions/sb.jsonl`，每条带单个 codebook 理由编码和具体依据；
  - 合并报告给出共同覆盖、一致条数、一致率与分歧记录编号；
  - 每条分歧写入最终决定、讨论依据和双方署名；
  - 再次合并后的讨论单、合并提交号、`sieve_diff` 输出与 `sieve_verify` 的 13/13 通过记录可以逐项核对。

### 二、好作品

#### 2.1 实际做出了什么？

Sieve 以 DSH 插件与 Skill 的形式交付，运行所需文件都在仓库内：

| 路径 | 内容 |
| --- | --- |
| `plugin/` | 插件本体：9 个工具的注册、哈希链与工作区逻辑、13 项核对、CLI 与安装脚本 |
| `skill/sieve/SKILL.md` | 使用 Skill：角色分工、完整调用顺序、交接流程与常见错误 |
| `samples/` | 40 条真实文献样例（`batch-40.csv`、两份判定、已完成工作区与讨论前快照）与 120 条合成检验数据 |
| `artifacts/` | DSH 真实会话、基础 Agent 裸跑对照、核对 / 篡改 / 交接差异 / 合成检验 / 规模测试记录 |
| `collaboration/` | 20 条记录的交接工作区、合作者使用说明与回传处理步骤 |

**九个工具**（`plugin/src/index.ts`）：

| 工具 | 作用 |
| --- | --- |
| `sieve_init` | 导入批次（CSV/TSV/JSONL/JSON，兼容 Zotero 列名），建工作区与两条空分支，冻结批次哈希 |
| `sieve_next` | 取当前成员待判定的记录（只读自己的分支，不返回对方判定） |
| `sieve_decide` | 写入判定；理由须在 codebook 内且前缀与判定一致；改判追加新条目，保留旧条目 |
| `sieve_merge` | 合并两条分支：共同覆盖、一致率、Cohen's κ、只含分歧的讨论单、合并提交 |
| `sieve_resolve` | 为一条分歧写入最终决定、讨论依据与双方署名 |
| `sieve_verify` | 13 项核对，交稿前需要全部通过 |
| `sieve_status` | 分支头、自上次合并的提交数、合并产物与当前状态的关系 |
| `sieve_diff` | 相对某次合并的差异：新增判定、改判、新增定案 |
| `sieve_log` | 合并历史；指定记录时给出该文献的完整判定轨迹 |

**版本化数据**：

| 概念 | 在 Sieve 里 |
| --- | --- |
| 分支 | 每位成员一个 `decisions/<id>.jsonl`；定案文件 `resolutions.jsonl` 作为第三条分支 `res` |
| 提交 | 每条判定一行，含 `ts`、成员、记录编号、判定、理由、`prev`、`hash` |
| 合并提交 | `history.jsonl` 的一行，父提交为当时各分支的头（有定案时含 `res`），附带树摘要与统计 |
| refs | `refs.json` 记录分支头与合并历史索引 |
| diff / log | 按合并点比较变化，或回放单篇文献的判定轨迹 |

**环境与安装**：

| 项 | 要求与本机实测 |
| --- | --- |
| DSH | 0.2.2-rc.5 完成真实会话；同一 `--patch` 在 0.3.0-rc.4 下加载正常 |
| Node | ≥ 22.6（原生 TypeScript 类型擦除）；实测 v24.19.0 |
| 依赖 | 插件无 npm 依赖、无构建步骤 |
| 系统 | Windows 11（10.0.26300） |

方式一：profile bundle

```powershell
dsh plugin --profile web add "<repo>\plugin"
dsh --profile web
```

方式二：`--patch` 覆盖层（无需 pnpm）

```powershell
cd plugin
.\install.ps1
dsh --patch "<install.ps1 打印的 patch 路径>" --profile web
```

加载成功后启动日志出现：

```
[sieve] plugin loaded: sieve_init / next / decide / merge / resolve / verify
```

不启动 DSH 时，可直接用 CLI 复核：

```powershell
node plugin/scripts/smoke.ts
node plugin/scripts/sieve-cli.ts verify --dir samples/demo-review
node plugin/scripts/sieve-cli.ts status --dir samples/demo-review
```

#### 2.2 有什么好方法？

**模型负责语言判断，插件负责确定性记录。** 读摘要、按 PECO 归类、写具体依据交给模型；编号校验、理由编码、时间、顺序、哈希链、一致率与 κ、文件写入由插件完成。模型提供参数，插件决定什么算合法记录。

**借用 Git 的分支、提交与合并提交。** 每条判定只能追加；`prev` / `hash` 形成链；成员修改判定会产生新条目，旧条目保留；合并是带父提交的提交，父提交是当时两条筛选分支与定案分支的头；`status` / `diff` / `log` 直接在研究记录上回答「对方改了什么」和「这一条是怎么定的」。

**讨论单以分歧为唯一入口。** `merge/disagreements.md` 只列判定不同的记录，旁边放双方判定、理由编码、codebook 定义、摘要与原文链接；讨论后用 `sieve_resolve` 写回最终决定与双方署名，再合并一次，讨论单呈现「待议」与「已定案」两段。真实样例中 6 条分歧全部定案，其余 34 条由合并直接确认。

**13 项核对把「是否自洽」变成可计算的判断。** 检查批次哈希、编号唯一、哈希链、序号连续、判定与理由编码合法、合并产物树摘要、讨论单、定案署名、合并历史、refs、覆盖、计数与统计。手工改一行日志会使合并产物过期并触发 `chains` 与 `counts` 失败，核对报告会给出第几行、存储哈希与重算哈希。

**用真值已知的合成数据检验「合得对不对」。** 120 条合成记录每条带四个属性，是否纳入由属性唯一决定；两名模拟筛选人按设定错误率独立判定。合并输出的分歧集合与「两人判定不同」集合、与「恰一人错判」集合逐条一致；双方同错的 2 条构成定案后与真值相差的全部记录。这把双人筛选能识别的误差与识别不了的误差分开量化。

**把用法固定成 Skill。** `skill/sieve/SKILL.md` 规定角色、调用顺序、交接步骤与核对要求；换一批文献、换一个筛选阶段，工具不变，调用方式不变。

### 三、好效果

#### 3.1 效果怎么样？

以 `artifacts/dsh-run` 的 6 条任务为准，让加载 Sieve 的 Agent 与不加载 Sieve 的基础 Agent 分别完成同一任务。两次运行使用同一模型、同一输入、同一 PECO、同一 headless 权限。

| 对比项目 | 加载 Sieve（插件 + Skill） | 基础 Agent 裸跑 |
| --- | --- | --- |
| 模型及档位 | deepseek-flash（deepseek-official），DSH headless，workspace-write | deepseek-flash（deepseek-official），DSH headless，workspace-write |
| 任务完成情况 | 调用 `sieve_status`、`sieve_next`、1 次 `sieve_decide`（写入 6 条）、`sieve_merge`、2 次 `sieve_resolve`、再次 `sieve_merge`、`sieve_diff`、`sieve_verify`；14 次工具调用、11 步；13/13 通过 | 读取 6 条记录与 codebook，写入 `decisions-b.json`（6 条），读取 A 的判定并比对，写出 `baseline-report.md`；17 次工具调用、16 步；报告覆盖 6/6、一致 4 条（66.7%）、分歧 R010 / R021 |
| 实际效果 | B 判定 R004、R005、R010、R021 为 include，R003、R022 为 exclude；R010、R021 两条分歧定 include；理由逐条用单个 codebook 编码；有哈希链、两次合并提交 `deb42b4` / `551b9c6`、refs、讨论单与 diff | B 判定与 Sieve 相同；一致率 66.7% 与 Sieve 相同；报告给出分歧与定案；理由编码写成组合码（如 `I-P;I-E;I-O;I-D`）；计数由 Markdown 报告陈述 |
| 原始产物或链接 | `artifacts/dsh-run/review/`、`artifacts/dsh-session.md` | `artifacts/baseline-run/review-bare/decisions-b.json`、`baseline-report.md`、`prompt-baseline.txt`、`session.jsonl` |
| 耗时、Token 消耗 | 36.4 s；总 216,801 tokens（输入 14,470，输出 5,851，缓存读 196,480） | 64.6 s；总 400,265 tokens（输入 23,302，输出 16,003，缓存读 360,960） |

测试条件说明：Sieve 运行记录来自 2026-12-03 的 DSH 0.2.2-rc.5；基础 Agent 裸跑于 2026-12-20 在 DSH 0.3.0-rc.4 上完成。两者使用同一模型 deepseek-flash、同一 6 条输入、同一 PECO 与同一 workspace-write 权限；headless profile 的基础插件相同（含一个与本任务无关的 field-atlas），差异只在是否加载 Sieve。基础 Agent 的 Prompt 为去掉 `sieve_*` 工具后的等价文件任务，原文见 `artifacts/baseline-run/prompt-baseline.txt`，因为 `sieve_*` 工具只在加载插件后存在。

**补充验证**：

| 检验 | 规模 | 结果 |
| --- | --- | --- |
| 真实文献样例 `samples/demo-review` | 40 条，80 条判定 | 共同覆盖 40/40；一致 34 条（85.0%）；Cohen's κ = 0.657；分歧 6 条（R005、R010、R021、R029、R032、R037）全部定案；判定一致但理由不同 1 条（R014）；`verify` 13/13 |
| DSH 会话 `artifacts/dsh-run` | 6 条，12 条判定 | 一致 4 条（66.7%），κ = 0.455；2 条分歧定案；`verify` 13/13 |
| 合成检验 `samples/synthetic-120` | 120 条，240 条判定 | 真值应纳入 13 条；A / B 准确率 92.5% / 83.3%；判定不同 25 条 = 合并分歧 25 条 = 恰一人错判 25 条；双方同错 2 条，定案后与真值的全部差异正是这 2 条；`verify` 13/13 |
| 规模测试 600 条 | 600 条，1200 条判定 | decide 29 ms、merge 13 ms、再次 merge 11 ms、verify 185 ms；113 条逐条定案 1259 ms |
| 篡改检查 | 40 条样例副本 | 手改 `decisions/sb.jsonl` 第 37 行，`verify` 定位第 37 行并给出存储哈希 `8d37d15b2d78…` 与重算哈希 `8878c0797b2c…`，10/13 通过 |
| 交接差异 | 40 条样例 | `status` 显示 `sb 自上次合并 +2`、合并产物过期；`diff` 列出 R016 的 `include I-O → exclude X-O` 与 R024 的 `include I-O → maybe M-NEED` |

真实样例的两份判定由作者按同一 PECO 分两轮判读（第一轮宽松、第二轮严格），用于复跑合并、定案与核对流程，不代表两位合作者的判定。

#### 3.2 亮点是什么？

**第一，分歧清单是精确集合，不是近似。** 120 条真值检验中，合并输出的 25 条分歧与「两人判定不同」集合、与「恰一人错判」集合逐条一致。筛选人只需处理这 25 条，其余 95 条由合并直接确认；这使双人筛选的工作量与误差来源同时可计算。

**第二，把协作过程变成可核对的数据。** 在 6 条对照任务中，基础 Agent 裸跑与加载 Sieve 得出了相同的 6 条判定与相同的 66.7% 一致率；差别在于 Sieve 的每条判定有哈希链，定案有署名与时间，合并有父提交与树摘要，`diff` / `log` / `verify` 可以直接复查。相同判定下，Sieve 产出的记录能回答「谁在什么时候改了什么、为什么改」，裸跑产物回答这些问题只能依靠报告文字。

**第三，交接只呈现实际变化。** 合作者回传后，`status` 指出分支相对上次合并的新增提交数，`diff` 给出新增、改判与新定案；一次合并产物对应唯一的父提交组合与树摘要，讨论单上印着合并提交号。

**第四，修改可以被定位到日志行。** 篡改检查中手改一行，核对报告给出断裂行号、存储哈希与重算哈希；`verify` 13 项同时暴露 `chains`、`merge`、`counts` 三处失败。这个能力直接来自逐条哈希链与树摘要的设计。

**第五，真实 DSH 会话证明工具链可用。** 模型在 DSH 0.2.2-rc.5 中调用 `sieve_status`、`sieve_next`、`sieve_decide`、`sieve_merge`、`sieve_resolve`、`sieve_diff`、`sieve_verify` 七类工具，自动完成筛选、两次合并、两条分歧定案、差异比较与核对；参数 schema 经过 provider 校验，工具调用链完整。

#### 3.3 遗憾是什么？

1. **任务范围集中在双成员标题—摘要阶段。** 全文筛选可以沿用同一工作区结构，并加入 PDF 依据页码与全文排除理由；把这一阶段纳入同一流程，是下一步最直接的扩展。
2. **对照是单次运行。** 本次在同一模型上完成一组 6 条任务对照；多模型、多次重复的方差仍需继续测量。两次运行的 DSH 版本不同（0.2.2-rc.5 与 0.3.0-rc.4），后续可在同一版本上重测。
3. **统计量需要与列联表一起看。** 偏斜语料下 κ 对边际分布敏感：真实样例一致 85.0%、κ = 0.657；合成检验一致 79.2%、κ = 0.347。输出里同时保留一致率、覆盖与逐条积分歧清单，便于判断。
4. **身份保证以工作区文件归属与署名为准。** 哈希链能定位内容变化与顺序；更强的身份保证可以引入成员密钥签名。
5. **并发与多人协作适合由一位协调者合并。** 成员各写各的分支，`merge` 与 `resolve` 由一个协调者执行；目录锁与自动同步适合作为下一项工程改进。
6. **批量定案仍有优化空间。** 600 条测试中，113 条逐条定案耗时 1259 ms；批量定案可以沿用批处理写入的思路优化。
7. **真实用户反馈暂无。** 证据来自作者运行、DSH 模型会话与合成检验；在真实课题组中的长期使用是下一步。

## 第二部分｜Nice to Have（鼓励提供）

### 五、开发心得与失败尝试

**第一，工具参数的契约要以 provider 实际接收的 schema 为准。** 初版把 `required: true` 写进属性简写，裸注册后 provider 返回 `INVALID_REQUEST`，指出 `/title` 的 schema 类型错误；原因是该简写依赖 `defineTool` 编译，裸注册会原样转发。改成完整对象 schema 后 9 个工具全部通过，并在 `smoke.ts` 中加入结构断言，把错误挡在启动 DSH 之前。

**第二，安装方式需要适配真实运行环境。** bundle 安装触发 pnpm store 锁的权限错误；随后提供 `--patch` 覆盖层安装，并把 Windows 路径转换成 `file:///C:/...` 的 ESM specifier。`install.ps1` 负责生成路径与启动命令，合作者只需运行并复制输出。

**第三，合并提交的父提交要覆盖所有影响结果的状态。** 初版合并提交只引用两条筛选分支；加入定案后，相同父提交可能对应不同讨论单。把 `resolutions.jsonl` 作为 `res` 分支，并在有定案时加入第三父提交后，树摘要、refs 与历史可以共同说明每次合并的内容来源。

**第四，先测量再优化。** 600 条测试曾记录到 1200 条判定写入约 10 s；定位到每条追加都重新读取完整日志后，改为在内存中连续计算哈希并一次性追加，最新同法测试为 29 ms，原有 smoke、哈希链核对与 13 项 verify 继续通过。

**第五，两类数据承担不同检验目标。** 真实 OpenAlex 样例保留实际摘要与实质性分歧，用来检查讨论单是否有研究价值；合成样例提供真值，用来检查合并集合与误差归因。把案例可读性与逻辑检验分开，证据链更清楚。

**第六，基础 Agent 对照给出了一个直接认识。** 同一模型裸跑也能得到相同的 6 条判定与 66.7% 一致率，说明难点不在单次判断，而在让独立判断、分歧讨论与修改历史可核对。Sieve 的设计重心因此放在记录结构与核对，而不是追求另一个分类器。

### 六、真实用户反馈

暂无。

### 附：复测入口

| 目的 | 文件或命令 |
| --- | --- |
| 查看真实分歧与定案 | `samples/demo-review/merge/disagreements.md` |
| 查看 DSH 会话 | `artifacts/dsh-session.md`、`artifacts/dsh-run/` |
| 查看基础 Agent 对照 | `artifacts/baseline-run/README.md`、`baseline-report.md` |
| 复核 40 条样例 | `node plugin/scripts/sieve-cli.ts verify --dir samples/demo-review` |
| 复核 DSH 会话工作区 | `node plugin/scripts/sieve-cli.ts verify --dir artifacts/dsh-run/review` |
| 复核合成检验工作区 | `node plugin/scripts/sieve-cli.ts verify --dir samples/synthetic-120/review` |
| 查看篡改检测 | `artifacts/tamper-check.txt` |
| 查看交接差异 | `artifacts/diff-handoff.txt` |
| 查看单篇轨迹 | `artifacts/log-record-R010.txt` |
| 查看合成检验与性能 | `artifacts/synthetic-120.txt`、`artifacts/synthetic-600.txt` |
| 重跑合成数据 | `node samples/synthetic-120/generate.mjs 120 samples/synthetic-120` |
