---
name: sieve
description: 两人独立筛选同一批文献，合并后只列出判定不同的记录，讨论后写入双方署名的定案；每次合并是一个带两个父提交的合并提交，可用 status/diff/log 核对谁改了什么。用于综述的标题-摘要或全文筛选，也用于任何"双人独立编码再合并"的环节。
---

# Sieve：双人独立筛选、分歧合并与版本化核对

## 何时使用

- 一篇综述的标题/摘要或全文筛选，两人各自判断，再集中处理分歧。
- 双人独立编码后对表的环节（风险偏倚评估、数据提取核对）。

不适用：单人筛选（没有分歧可合并）；需要两人实时同时编辑同一份表格的场合。

## 角色与文件

- **建库人**：准备批次（CSV/JSONL），`sieve_init`，把目录交给两位筛选人。
- **筛选人 A / B**：只跑 `sieve_next` 与 `sieve_decide`，合并前不看对方的分支日志。
- **合并人**：两边完成后 `sieve_merge`，把 `merge/disagreements.md` 发给两人讨论。

工作区里每个成员有一个**分支**（`decisions/<id>.jsonl`），每次判定是一条**提交**，`prev`/`hash` 构成链；`sieve_merge` 写一个**合并提交**（`history.jsonl`），父提交就是两条分支当时的头，`refs.json` 记录分支头与合并历史。

## 一次完整的调用顺序

```
1. sieve_init(dir, records, title, members=[{id:"sa",...},{id:"sb",...}])
2. sieve_status(dir)                      # 看分支头、是否已有合并
   筛选人 A：sieve_next(member="sa") → sieve_decide(member="sa", decisions=[...])
   筛选人 B：同上，member="sb"
3. sieve_merge(dir)                       # 只列出判定不同的记录，写合并提交
4. 讨论：sieve_resolve(dir, recordId, final, note)   每条分歧一次
5. sieve_merge(dir)                       # 已定案进入「已定案」表，写第二个合并提交
6. sieve_verify(dir)                      # 13 项核对，交稿前必须 PASS
```

交接场景（对方在上一轮之后又改过）：

```
sieve_status(dir)                         # 自上次合并 +N 条、合并产物已过期
sieve_diff(dir, from="<合并提交号>")       # 对方改了哪几条、改前改后是什么
sieve_merge(dir)                          # 重新合并
```

## 判定与理由

判定必须带 codebook 里的理由编码，前缀与判定一致：`include`→`I-`、`exclude`→`X-`、`maybe`→`M-`。默认 codebook 按 PECO 给出；`sieve_init` 的 `codebook` 参数可整套替换。工具会拒绝前缀不一致的条目——这是两人结果可比的前提。

## 工具体系（9 个）

| 工具 | 作用 |
| --- | --- |
| `sieve_init` | 建工作区：导入批次、写 review.json、建两条空分支 |
| `sieve_next` | 取自己未判定的记录（不返回对方判定） |
| `sieve_decide` | 写入判定，追加到自己的分支日志 |
| `sieve_merge` | 合并两条分支：一致率、κ、只列分歧、写合并提交 |
| `sieve_resolve` | 为一条分歧写最终决定（双方署名） |
| `sieve_verify` | 13 项核对：哈希链、编码、合并产物时效、定案署名、计数、历史与 refs |
| `sieve_status` | 分支头、自上次合并的提交数、合并产物是否过期 |
| `sieve_diff` | 相对某次合并的变化：新增/改判/新定案 |
| `sieve_log` | 合并历史，或单条记录的完整判定轨迹 |

## 筛选人的工作方式

1. `sieve_next` 一次取 10–15 条，按 PECO 逐条判断。
2. 一篇一条 `sieve_decide`；理由写实际依据（"只报告心理健康结果，没有使用量"），不要写"不符合标准"。
3. 拿不准用 `maybe` + `M-NEED`，不要硬判；它们会在合并时出现。
4. 改主意就再写一条，旧条目保留。**不要手工编辑 jsonl**：哈希链会断，`verify` 会指出第几行。

## 合并人的工作方式

1. 两边都完成后才 `sieve_merge`；中途可用 `allowPartial=true` 看临时结果。
2. `merge/disagreements.md` 每条含双方判定与理由、摘要、理由定义、原文链接；讨论只针对这些条目。
3. `sieve_resolve` 的 `note` 写清依据（引摘要中的哪一句、为什么改判）；署名默认全体成员。
4. 定案后重跑 `sieve_merge`，讨论单的「已定案」表就是这次筛选的审计记录。

## 核对与常见错误

`verify` 覆盖：批次哈希、编号唯一、两条分支的哈希链、序号连续、判定与编码合法、合并产物未过期、讨论单与未决分歧一致、定案署名与时间、合并提交父提交可解析、refs 与历史一致、覆盖、计数自洽、统计可重算。

- **提前看对方结果**：`sieve_next` 不返回，但 `merge/disagreements.md` 会直接给出；筛选未完成前不要合并。
- **把 maybe 当作已定**：`maybe` 仍是待议条目，必须讨论后给出 include/exclude，或明确记为"待全文"。
- **合并后改了判定却不重新合并**：`status` 会显示"已过期"，`verify` 会失败；这是设计使然，重跑 `sieve_merge` 即可。
