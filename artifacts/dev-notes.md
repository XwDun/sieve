# 开发记录：两处踩坑

留档是为了别人装的时候少走弯路，也是这个插件的参数 schema 长成现在这样的原因。

## 1. DSH 0.2.2 的工具参数必须是 JSON Schema，不是 defineTool 的简写

最初按教程的简写写：

```ts
parameters: {
  dir: { type: 'string', required: true, description: '...' },
}
```

直接用 `ctx.tools.register`（不走 `defineTool`）注册时，这份对象被原样转发给 provider，provider 拒收：

```
INVALID_REQUEST: Invalid schema for function 'sieve_init': at '/title':
{"type":"string","required":true,...} is not of type "string"
```

原因：`ParameterSchemaSpec` 的 `required: true` 是 DSL，`defineTool` 会把它编译成 `{type:'object', properties, required:[...]}`；未经 `defineTool` 的裸注册没有这一步。`@deepseek-ai/dsh-llm` 的 `ToolSchema.parameters` 注释写的是 "JSON Schema object for the arguments"。

改成完整的对象 schema 后通过：

```ts
parameters: {
  type: 'object',
  properties: { dir: { type: 'string', description: '...' }, ... },
  required: ['dir', 'title'],
  additionalProperties: false,
}
```

`scripts/smoke.ts` 里加了一条检查，防止以后又写回简写：`parameters.type === 'object'`、`required` 是数组且每个名字都在 `properties` 里、属性里不再出现 `required: true`。

## 2. 用 pnpm 装 bundle 时 store 锁被拒绝

```
ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK
Failed to open the store operation lock at ...\pnpm-store-operation-locks\all-stores.lock: 拒绝访问 (os error 5)
```

发生在 `dsh plugin --profile headless add <path>`。原因是 pnpm store 在用户目录下、当前进程没有写权限（沙箱或并发占用）。绕开方式：用 `--patch` 覆盖层（`plugin/install.ps1` 默认路径），它不需要 pnpm，也不需要把包链进 profile 的 node_modules。

覆盖层的坑只有一个：DSH 以 ESM specifier 加载插件，Windows 上 `name` 必须是 `file:///C:/...`，直接写 `C:\...` 会报 `ERR_UNSUPPORTED_ESM_URL_SCHEME`。`install.ps1` 用 `[Uri]::AbsoluteUri` 自动转换。

## 3. 合并提交的父提交

第一版合并提交只记两条筛选分支作父提交。加入定案后发现问题：定案改变了合并产物（digest 变了），但两条分支的头没有动，于是两次合并提交的父提交完全相同、内容不同——历史读起来像"改了内容却没改父提交"。

改法：把 `resolutions.jsonl` 当成第三条分支 `res`，有定案时它的头也进父提交；没有定案就不写这个父提交（`genesis` 不入列）。这样"同一对日志 + 同一批定案"必然对应同一个合并提交，`verify` 的 `refs` 检查也能对上。
