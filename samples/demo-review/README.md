# 城市绿地在 COVID-19 期间的使用变化：标题-摘要筛选（样例）

筛选阶段：title-abstract · 记录数：40

## 成员

- `sa` — 筛选人A
- `sb` — 筛选人B

## 目录

| 路径 | 内容 |
| --- | --- |
| `records.jsonl` | 待筛记录（初始化后不再改动，哈希记在 `review.json`） |
| `decisions/<成员>.jsonl` | 每位成员自己的判定日志，只追加，逐条哈希链接 |
| `resolutions.jsonl` | 分歧记录经讨论后的最终决定 |
| `merge/disagreements.md` | 只列分歧的讨论单（合并后生成） |
| `merge/agreement.json` | 一致性统计与两份日志的哈希 |

## 约定

1. 各自只看 `records.jsonl`，用 `sieve_next` 取自己尚未判定的记录；插件不返回对方的判定。
2. 判定写进各自的日志，一条记录一条；改主意就再写一条，旧条目保留。
3. 两边都完成后跑 `sieve_merge`：只输出判定不同的记录，并留下一个合并提交。
4. 讨论后用 `sieve_resolve` 写入最终决定，双方署名；再跑一次 `sieve_merge`。
5. 交稿前跑 `sieve_verify`（13 项）：日志链、覆盖、计数、合并产物是否与日志一致。
6. 任何时候用 `sieve_status` 看分支头与是否过期，用 `sieve_diff` 看对方自上次合并改了什么，用 `sieve_log` 看某条文献的判定轨迹。

理由编码见 `review.json` 的 `codebook`；纳入用 `I-`，排除用 `X-`，待定用 `M-`。
