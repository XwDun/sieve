# 基础 Agent 裸跑记录（同一 6 条任务，不加载 Sieve）

## 条件

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-20 |
| DSH | 0.3.0-rc.4（`dsh --version`） |
| 模型 | deepseek-flash（deepseek-official，`--profile headless`） |
| 权限 | headless 默认 workspace-write |
| 任务 | 与 `artifacts/dsh-run/prompt.txt` 相同的 6 条记录、PECO、成员 B 与合并要求；因无 Sieve 工具，改写为等价的文件读写任务，原文见 `prompt-baseline.txt` |
| 输入 | `review-bare/records.jsonl`（6 条）、`review-bare/review.json`、`review-bare/decisions/sa.jsonl` |
| 输出 | `review-bare/decisions-b.json`、`review-bare/baseline-report.md` |

运行命令（密钥由环境提供）：

```powershell
dsh --profile headless - < prompt-baseline.txt
```

## 实际结果

- 筛选人 B 判定与加载 Sieve 的 DSH 会话一致：R004、R005、R010、R021 为 include，R003、R022 为 exclude。
- 报告给出共同覆盖 6/6、判定一致 4 条（66.7%）、分歧 2 条（R010、R021），两条分歧最终定为 include。
- 会话汇总：16 步、17 次工具调用、64.6 s、总 400,265 tokens（输入 23,302，输出 16,003，缓存读 360,960）。
- 产物是 JSON 判定数组与 Markdown 报告；理由编码写作组合码（如 `I-P;I-E;I-O;I-D`），读数与解释写在报告文字中。

## 文件

| 文件 | 说明 |
| --- | --- |
| `prompt-baseline.txt` | 裸跑 Prompt 原文 |
| `stdout.txt`、`stderr.txt` | 进程输出与推理日志 |
| `session.jsonl` | 导出的会话事件（由 `session.v4.jsonl.zstd` 解压） |
| `review-bare/decisions-b.json` | 筛选人 B 的 6 条判定 |
| `review-bare/baseline-report.md` | 合并、分歧与核对说明 |
