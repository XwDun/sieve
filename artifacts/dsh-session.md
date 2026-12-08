# DSH 中的一次真实运行记录

放这里的是**实际跑过的一次模型会话**的原始输出，不是为演示编造的脚本执行。工作区在 `artifacts/dsh-run/review`，会话产生的判定、定案、合并提交都在里面，可复跑核对。

## 环境

| 项 | 值 |
| --- | --- |
| DSH | 0.2.2-rc.5（`dsh --version`） |
| Node | v24.19.0 |
| 系统 | Windows 11（10.0.26300） |
| 模型通道 | deepseek-official（`dsh --profile headless`，密钥由使用者在环境中提供，未写入包内） |
| 插件加载方式 | `--patch` 覆盖层（`profiles/web/sieve.patch.yml`，由 `plugin/install.ps1` 生成） |

加载成功的日志：

```
[field-atlas] plugin loaded: field_atlas_build / label / inspect / verify
[sieve] plugin loaded: sieve_init / next / decide / merge / resolve / verify
```

（同一 profile 里还装着上一件作品 field-atlas，两件插件并存，日志各打一行。）

## 命令

```powershell
dsh --patch "<DSH_HOME>\profiles\web\sieve.patch.yml" --profile headless - < prompt.txt
```

`prompt.txt` 全文见同目录；要点是：模型扮演筛选人 B（`sb`），先 `sieve_status` 看状态，再 `sieve_next` 取 6 条，逐条 `sieve_decide`，然后 `sieve_merge`、对分歧 `sieve_resolve`、再 `sieve_merge`，最后 `sieve_diff` 与 `sieve_verify`。提示词要求合并前不看 A 的判定。

## 模型的最终回答（stdout 原文）

```
全部 6 条已按流程处理完毕，结果如下。

## 1. 工作区初始状态
分支 sa 2ee3db8 6/6 判定（A 已完成）· 分支 sb genesis 0/6 判定 · 尚无合并 · 未决分歧 0、未判定 6。

## 2. 筛选人 B 的 6 条判定
| 记录 | 结论 | 编码 | 依据要点 |
| R003 | exclude | X-O | COVID 绿地评论文章，唯一量化材料是 Google Trends 检索量，作者自承只代表"意向"，无实际使用/访问数据 |
| R004 | include | I-O | Google 社区移动报告 + 牛津严格指数，全球/区域/国家公园访问量面板分析 |
| R005 | include | I-O | 法兰克福 Mainkai 滨水路段封路实验，行人计数与行为观察（骑行 +45%、步行 +20%，含 2019 基线） |
| R010 | include | I-O | 希腊 925 人线上问卷，疫情前后绿地/蓝地访问频率、时长、动机 + PHQ-4 |
| R021 | include | I-O | Attica 结构化问卷，限制期访问频率量化分布（45% 每日或每周 3–4 次）与感知 |
| R022 | exclude | X-P | LMA Gastro 内镜气道管理技术综述，与城市绿地完全无关 |

## 3. 第一次合并
- 合并提交：deb42b4（父提交 sa@2ee3db8 + sb@2bff24b）
- 共同覆盖 6/6，判定一致 4 条 = 66.7%（κ = 0.455）
- 分歧 2 条：R010（sa: maybe/M-NEED ↔ sb: include/I-O）、R021（sa: exclude/X-O ↔ sb: include/I-O）
- 另有 2 条判定相同、理由不同（不计入分歧）：R003（X-D vs X-O）、R005（I-P vs I-O）

## 4. 分歧定案（均改判 include）
- R010：摘要已交代 925 人样本、PHQ-4 工具及疫情前后访问频率/时长/动机等量化结果，四项均可判定，不存在必须查全文的关键缺口；会议摘要形式不构成排除理由。
- R021：摘要明确给出访问频率分布（45% 每日/每周 3–4 次、仅 3% 从不）及疫情前后访问增加，属使用频率结果而非仅有态度；对象为 Attica 城市公共空间（尤其绿地），问卷属实证设计。

## 5. 第二次合并与审计
- 合并提交：551b9c6（未决分歧 0）
- sieve_diff（deb42b4 → HEAD）：新增定案 2 条，R010→include、R021→include，无其他变化
- sieve_verify：PASS，13/13 项全部通过

## 总结
最终纳入 4 条（R004、R005、R010、R021），排除 2 条（R003 仅有检索意向、R022 与绿地无关）。两条分歧经核对摘要证据后都定为纳入。
```

完整 stdout 与模型推理轨迹分别在 `dsh-run/stdout.txt`、`dsh-run/stderr.txt`。

## 这次运行能说明什么、不能说明什么

**能说明：**

- 插件在 DSH 0.2.2-rc.5 的模型调用链上可用：九个工具的参数 schema 被 provider 接受，模型能按提示词依次调用。
- 合并、定案、再合并、diff、verify 是一条走通的路：两次合并提交、两条分歧定案、13 项核对全过。
- 模型给出的判定不是照抄 A：6 条里有 2 条不同，且理由引用了摘要里的具体数字（925 人、45%、+45%/+20%）。
- 模型在合并前没有跑 `sieve_merge`（提示词要求），`status` 的第一次输出是"尚未合并"，与要求一致。

**不能说明：**

- 这不是"合作者使用"的证据：`sa` 的判定由作者预先写入，模型是第二次判断的执行者。真实双人试用见 `collaboration/`。
- 6 条不是 40 条的缩小结论；它演示的是流程与核对，统计量（κ=0.455）只对这一小批成立。

## 复跑

```powershell
cd plugin
node scripts/sieve-cli.ts status --dir ..\artifacts\dsh-run\review
node scripts/sieve-cli.ts log    --dir ..\artifacts\dsh-run\review
node scripts/sieve-cli.ts verify --dir ..\artifacts\dsh-run\review
```

`verify` 应输出 `PASS · 13/13`。若想在 DSH 里重跑，工作区需要先清空 `decisions/sb.jsonl`、`resolutions.jsonl`、`history.jsonl`、`refs.json` 与 `merge/`（即回到 A 已判定、B 空白的状态）。
