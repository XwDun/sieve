# dsh-sieve

Sieve 是一个 DSH 插件：两位研究者独立筛选同一批文献，插件合并两份判定，**只列出意见不同的记录**，讨论后把最终决定连署写入，并给出可复核的哈希链与合并历史。

九个工具：`sieve_init` / `next` / `decide` / `merge` / `resolve` / `verify` / `status` / `diff` / `log`。

无 npm 依赖、无构建步骤，源码为 TypeScript，由 Node ≥ 22.6 直接类型擦除运行。

## 安装

```powershell
# 方式一：profile bundle（DSH 0.2.x，需要 pnpm）
dsh plugin --profile web add "<本目录绝对路径>"

# 方式二：覆盖层（无需 pnpm，兼容 0.1.x）
.\install.ps1
dsh --patch "<打印出的 sieve.patch.yml 路径>" --profile web
```

加载成功的标志：启动日志出现 `[sieve] plugin loaded: sieve_init / next / decide / merge / resolve / verify`。

## 不启动 DSH 也能跑

```powershell
node scripts/smoke.ts                 # 注册面 + 一次完整往返 + 篡改检测
node scripts/sieve-cli.ts status --dir <工作区>
```

`scripts/sieve-cli.ts` 与工具调用同一条代码路径，用于复测与 CI。

## 工作区

```
review.json            评审定义、成员、理由编码；记录批次的 sha256
records.jsonl          待筛记录（初始化后冻结）
decisions/<id>.jsonl   每人的判定分支，逐条哈希链接
resolutions.jsonl      分歧的最终决定（双方署名）
history.jsonl          合并提交（父提交 = 两条分支头）
refs.json              分支头与合并历史索引
merge/                 agreement.json、disputes.json、matrix.csv、disagreements.md
```

## 许可

MIT。
