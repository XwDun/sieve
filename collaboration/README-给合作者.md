# 给合作者的操作说明（约 10 分钟）

这次要试的是我们综述筛选里的这一步：**两个人各自看同一批 20 条文献的标题与摘要，判断留还是排除，然后只讨论两人不一致的那几条。**

你不需要报名、不需要注册平台，只需要在自己电脑上装 DSH（DeepSeek Harness）并跑一次。整个过程约 10 分钟，其中 8 分钟是读摘要。

## 一、安装插件（约 3 分钟）

1. 确认 Node 版本 ≥ 22.6：`node -v`。
2. 安装 DSH：`npm install -g @deepseek-ai/dsh`（本文实测 0.2.2-rc.5）。
3. 解压我发你的 `sieve-plugin.zip`，得到 `plugin/` 目录，在其上执行：

```powershell
cd <解压路径>\plugin
.\install.ps1
```

它会写出一份 `sieve.patch.yml` 并打印启动命令。**把打印出来的 `--patch` 路径记下来。**

4. 启动并确认插件加载：

```powershell
dsh --patch "<上一步打印的 patch 路径>" --profile web
```

启动日志里应出现 `[sieve] plugin loaded: sieve_init / next / decide / merge / resolve / verify`。

> 如果 `install.ps1` 提示找不到 profile，先运行一次 `dsh --profile web` 再回来执行。
> 若你的 DSH 已支持 bundle 安装（`dsh plugin --profile web add <plugin 路径>`），用那种方式也可以，效果一样。

## 二、接手工作区（约 1 分钟）

我发你的 `handoff/` 里是一份工作区 `review/`，其中：

- `records.jsonl`：20 条待筛文献（标题、摘要、DOI）。
- `decisions/sa.jsonl`：**我的判定，已封存**。你在合并前不要打开它，也不要打开 `merge/`，否则就不算独立筛选了。
- `decisions/sb.jsonl`：空文件，你的判定写在这里。

把 `handoff/review` 放到你电脑上任意路径，例如 `C:\work\review`。

## 三、筛选（约 8 分钟）

在 DSH 会话里把下面这段一次粘进去（把路径换成你的）：

```text
你是这轮双人文献筛选的筛选人 B（成员 id：sb）。工作区在 C:\work\review。
PECO：P 城市绿地/公园（含城市森林、滨水绿地）；E 以疫情或防疫限制为暴露或时间背景；
O 使用量、访问量或使用行为（含频率、时长，以及感知/偏好中反映出的使用）；D 任何实证设计。

1. 调用 sieve_next(dir="C:\work\review", member="sb", limit=10) 取待筛记录。
2. 逐条判断，用 sieve_decide 写入：decision 取 include/exclude/maybe；
   reason 用 codebook 编码，前缀与判定一致（I- 纳入、X- 排除、M- 待定）；
   note 写具体依据（例如"摘要只报告了地表温度，没有使用量"）。
3. 全部写完后调用 sieve_status，确认 sb 分支 20/20。
```

写完后再跑一次 `sieve_next`，确认返回 `待筛 0 条`。

判断标准不必和我一致——**不一致才是这个插件要处理的东西**。拿不准就用 `maybe` + `M-NEED`，不要硬判。

## 四、交回（约 1 分钟）

把整个 `review` 目录打包（含 `decisions/sb.jsonl`、`review.json`、`records.jsonl`）发回给我即可。不要手工编辑任何 `.jsonl` 文件——插件用哈希链记录每条判定的顺序与内容，手改会让核对失败。

## 五、你会看到什么

我收到后会在同一目录上运行 `sieve_merge`，它会：

- 只列出我们判定不同的那几条，两边理由和摘要并排列出；
- 给出共同覆盖条数、一致率与 κ；
- 我们把每条讨论完，用 `sieve_resolve` 写入最终决定（双方署名），存进 `resolutions.jsonl`；
- `sieve_verify` 复查两份日志的哈希链、覆盖、计数与定案署名是否自洽。

如果你愿意，也可以在自己机器上先跑 `sieve_merge --allowPartial` 看个大概，但那样会提前看到我的判定，最好等交回后由我合并。

## 六、如果遇到问题

- **插件没加载**：检查启动日志有没有 `[sieve] plugin loaded`；没有的话确认 `--patch` 指向的是 `install.ps1` 打印的那个文件。
- **工具报 unknown member**：`member` 必须是 `sb`（工作区里定义的 id），不是你的名字。
- **工具报 reason 不在 codebook**：只能用 `review.json` 里列出的编码；`include` 配 `I-`、`exclude` 配 `X-`、`maybe` 配 `M-`。
- 任何一步卡住，把报错原文发我。
