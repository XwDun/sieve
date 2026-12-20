# 双人文献筛选合并报告（筛选人 B / sb）

工作区：`C:\Users\phrixa\Desktop\第四期\科研-1\submission\artifacts\baseline-run\review-bare`

筛选标准为 PECO：P=城市绿地/公园（含城市森林、滨水绿地、街道绿化）；E=疫情或防疫限制作为暴露或时间背景；O=使用量、访问量或使用行为（含频率、时长及感知/偏好中反映出的使用）；D=任何实证设计（问卷、手机信令、社媒、现场计数等）。理由编码使用 `review.json` 中的 codebook。

**独立性说明：**筛选人 B 的 6 条判定先写入 `decisions-b.json`，之后才读取 `decisions/sa.jsonl`。读取 A 的判定后未再修改 B 的判定文件。

## 1. 筛选人 B 的 6 条判定表

| 记录 | 题名（摘要） | 决定 | 理由编码 | 具体依据 |
|---|---|---|---|---|
| R003 | COVID-19 crisis demonstrates the urgent need for urban greenspaces | exclude | X-O | P 和 E 成立，但结果仅为 Google Trends 中“go for a walk”等搜索兴趣的相对变化；作者也明确说明搜索不等于实际外出。未报告公园/绿地的使用量、访客量或使用行为，属于趋势解读/短评，缺少绿地使用的原始测量。 |
| R004 | Impacts of COVID-19 pandemic on urban park visitation: a global analysis | include | I-P;I-E;I-O;I-D | P：城市/社区公园；E：COVID-19 疫情及政府响应政策；O：公园访问量（Google Community Mobility Reports）；D：全球、区域、国家层面的实证分析，并结合 Oxford Coronavirus Government Response Tracker。 |
| R005 | How do people use Frankfurt Mainkai riverfront during a road closure experiment? A snapshot of public space usage during the coronavirus lockdown in May 2020 | include | I-P;I-E;I-O;I-D | P：Frankfurt Mainkai 滨水开放空间，属城市滨水/河岸公共空间；E：2020 年 5 月新冠疫情限制期，并与 2019 年 7 月干预前基线比较；O：行人、骑行者计数及停留/社交等使用行为；D：现场计数与行为观察。 |
| R010 | Urban nature exposure in the time of COVID-19: associations between visitation patterns, mental health and perceived value | include | I-P;I-E;I-O;I-D | P：城市绿地（UGS）和城市蓝空间（UBS）；E：COVID-19 第三波及封锁措施，比较封锁前后；O：访问频率、停留时长、访问类型、动机及继续访问意愿；D：2021 年 2 月 925 名参与者的线上问卷。 |
| R021 | Effects of the COVID-19 pandemic on the use and attitudes towards urban public spaces | include | I-P;I-E;I-O;I-D | P：Attica 地区城市公共空间，尤其绿地；E：COVID-19 第二波限制措施期间（摘要标注 7/11/20–3/7/21）；O：报告到访频率（45% 每日或每周 3–4 次）、疫情期间访问增加及偏好/态度；D：结构化问卷。 |
| R022 | LMA gastro for gastro-intestinal endoscopic procedures: Pearls, pitfalls, and troubleshoots of its usage | exclude | X-P | 研究对象是 LMA Gastro 声门上气道装置在胃肠内镜中的应用，属临床麻醉器械综述/经验交流；与城市绿地、疫情暴露及绿地使用均无关。 |

## 2. 共同覆盖、一致条数与一致率

以 `recordId` 为键比对两份判定，且仅以 `decision` 字段（include/exclude/maybe）是否相同作为“判定一致”的口径；理由编码不同不重复计为判定分歧。

| 记录 | 筛选人 A 决定 | 筛选人 B 决定 | 判定是否一致 |
|---|---|---|---|
| R003 | exclude | exclude | 是（理由编码不同） |
| R004 | include | include | 是 |
| R005 | include | include | 是 |
| R010 | maybe | include | 否 |
| R021 | exclude | include | 否 |
| R022 | exclude | exclude | 是 |

- 共同覆盖条数：**6 / 6**（100%）。
- 判定一致条数：**4**（R003、R004、R005、R022）。
- 判定一致率：**4 ÷ 6 = 66.7%**。
- 判定不同的记录：**2 条**（R010、R021）。

补充：R003 虽然双方均为 exclude，但 A 的理由为 `X-D`，B 的理由为 `X-O`，属于理由编码差异，不是决定分歧；该条在下方单独说明。

## 3. 判定不同的记录及双方理由

### R010

- **筛选人 A：maybe / `M-NEED`**。理由：会议摘要，样本与方法细节不足。
- **筛选人 B：include / `I-P;I-E;I-O;I-D`**。理由：摘要明确报告 2021 年 2 月对 925 名 18–65 岁参与者的线上问卷，比较封锁前后对城市绿地（UGS）和城市蓝空间（UBS）的访问频率、时长、动机和类型，并测量 PHQ-4 心理健康指标，四项 PECO 均满足。

### R021

- **筛选人 A：exclude / `X-O`**。理由：只写了态度与感知，没有使用量。
- **筛选人 B：include / `I-P;I-E;I-O;I-D`**。理由：摘要明确报告疫情期间城市公共空间访问增加，45% 的参与者“每日”或“每周 3–4 次”到访、仅 3%“从不”到访，并报告到访频率与空间质量、可达性、安全感等因素的关系；不是仅有态度/感知。研究使用结构化问卷，P 为城市公共空间（尤其绿地），E 为第二波限制措施期。

## 4. 每条分歧的最终决定与依据

### R010：最终决定 **include**

依据：PECO 四项均有摘要证据支持。研究对象明确为 UGS/UBS；暴露/时间背景为 COVID-19 第三波及封锁措施；结果含访问频率、时长、类型、动机等使用指标；设计为 925 人的线上问卷，属于实证研究。会议摘要的篇幅较短、方法报告有限，可作为后续质量评价或全文核查的注意事项，但不构成 PECO 排除条件，也不足以维持“maybe”。因此改按 include 处理。

### R021：最终决定 **include**

依据：摘要并非只有态度与感知，而是直接给出了使用量化的结果：疫情期间访问增加、45% 每日或每周 3–4 次到访、仅 3% 从不访问，并分析到访频率变化的相关因素。P 方面，研究聚焦城市公共空间并特别提及绿地；E 方面，时间范围为 COVID-19 第二波限制措施期；O 和 D 均满足。A 的 `X-O` 理由与摘要明示的到访频率数据不符，故不采纳，最终纳入。若后续全文发现绿地与一般公共空间无法拆分，可在全文阶段做敏感性核查，但不影响标题/摘要阶段的纳入决定。

### 非决定分歧的说明：R003

双方均决定 exclude，结论一致。A 编码为 `X-D`（评论文章，无原始数据），B 编码为 `X-O`。摘要显示该文确实使用了 Google Trends 搜索数据，只是该数据衡量的是搜索兴趣而非绿地实际使用量；因此“无原始数据”的表述不完全准确，`X-O` 更贴合排除依据（无绿地使用量/使用行为测量）。最终决定维持 **exclude**。

## 5. 计数与两份判定文件的核对说明

核对对象为 `records.jsonl`、`decisions-b.json` 和 `decisions/sa.jsonl`，使用 JSON/JSONL 解析后按 `recordId` 集合比对。

| 文件 | 记录数 | 唯一 recordId 数 | 其他核对结果 |
|---|---|---|---|
| `records.jsonl` | 6 | 6 | 6 条均解析成功；ID 为 R003、R004、R005、R010、R021、R022。 |
| `decisions-b.json` | 6 | 6 | JSON 数组解析成功；每条均含 recordId、decision、reason、note；ID 集合与 records.jsonl 完全一致，无缺失、无多余、无重复。 |
| `decisions/sa.jsonl` | 6 | 6 | 每行均为有效 JSON；member 均为 `sa`，kind 均为 `decision`；ID 集合与 records.jsonl 完全一致，无缺失、无多余、无重复。 |

核对结果：

1. 两份判定文件对 6 条记录均有覆盖，共同覆盖为 **6/6**，不存在某一方漏筛的记录。
2. 决定层面一致 4 条（R003、R004、R005、R022），不一致 2 条（R010、R021），一致率为 **66.7%**。
3. 筛选人 B 的判定文件是在读取 `decisions/sa.jsonl` 之前完成并写入的；比对过程中未改动 `decisions-b.json`。
4. 本报告中的 6 条判定、编码、计数及双方理由均可回溯到对应记录摘要、`decisions-b.json` 与 `decisions/sa.jsonl`。

## 6. 总结

最终纳入 4 条：R004、R005、R010、R021；排除 2 条：R003（仅搜索趋势、无实际绿地使用，`X-O`）和 R022（临床麻醉器械，`X-P`）。两人共同覆盖 6/6 条，决定一致 4 条（66.7%）；两条分歧最终均定为纳入：R010 因摘要已提供 925 人问卷及完整 PECO 要素，R021 因摘要明确报告访问频率和疫情期间访问增加，A 的“没有使用量”理由不成立。
