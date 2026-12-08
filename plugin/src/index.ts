/**
 * Sieve — a DSH plugin for two-person literature screening.
 *
 * Six tools over a plain directory: initialise a batch, hand each member their
 * own queue, record verdicts in append-only hash-chained logs, merge the logs
 * into a list of disagreements only, record the agreed outcome, and verify that
 * every derived file still matches the logs it claims to summarise.
 *
 * `parameters` is raw JSON Schema for the argument object: DSH 0.2.2 forwards it
 * to the provider unchanged and validates model arguments against it, so the
 * per-property `required: true` shorthand is not used here.
 */
import type { Context } from '@deepseek-ai/cordis'
import { initWorkspace, loadWorkspace } from './workspace.ts'
import { decide, nextRecords, progress, type DecisionInput } from './screen.ts'
import { buildMergeView, writeMerge } from './merge.ts'
import { resolveDispute } from './resolve.ts'
import { verifyWorkspace } from './verify.ts'
import { commitLogText, diffText, recordLogText, statusText } from './report.ts'

export const name = 'sieve'
export const inject = ['tools']

interface ToolExec {
  signal?: AbortSignal
}

interface TextBlock {
  type: 'text'
  text: string
}

const textOutput = (value: string): TextBlock[] => [{ type: 'text', text: value }]

function str(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function requireStr(args: Record<string, unknown>, key: string): string {
  const value = str(args, key)
  if (value === undefined) throw new Error(`${key} is required`)
  return value
}

function num(args: Record<string, unknown>, key: string): number | undefined {
  const value = args[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function argField(args: unknown, key: string): unknown {
  return typeof args === 'object' && args !== null ? (args as Record<string, unknown>)[key] : undefined
}

function firstLine(result: unknown): string | undefined {
  const blocks = (result as { content?: unknown })?.content
  if (!Array.isArray(blocks)) return undefined
  for (const block of blocks) {
    if (typeof block !== 'object' || block === null) continue
    const text = (block as { text?: unknown }).text
    if (typeof text !== 'string') continue
    const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0)
    if (line !== undefined) return line.length > 90 ? `${line.slice(0, 87)}…` : line
  }
  return undefined
}

function memberNames(raw: unknown): { id: string; name: string }[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('members is required')
  return raw.map((item, index) => {
    const entry = item as Record<string, unknown>
    const id = str(entry, 'id')
    const name = str(entry, 'name') ?? id
    if (id === undefined) throw new Error(`members[${index}].id is required`)
    if (name === undefined) throw new Error(`members[${index}].name is required`)
    return { id, name }
  })
}

function decisionInputs(raw: unknown): DecisionInput[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('decisions must be a non-empty array')
  return raw.map((item, index) => {
    const entry = item as Record<string, unknown>
    const recordId = str(entry, 'recordId')
    const decision = str(entry, 'decision')
    const reason = str(entry, 'reason')
    if (recordId === undefined) throw new Error(`decisions[${index}].recordId is required`)
    if (decision === undefined) throw new Error(`decisions[${index}].decision is required`)
    if (reason === undefined) throw new Error(`decisions[${index}].reason is required (a codebook code)`)
    return {
      recordId,
      decision: decision as DecisionInput['decision'],
      reason,
      note: str(entry, 'note'),
    }
  })
}

export function apply(ctx: Context): void {
  console.log('[sieve] plugin loaded: sieve_init / next / decide / merge / resolve / verify')

  ctx.tools.register({
    name: 'sieve_init',
    description:
      'Create a screening workspace for a two-person title/abstract review. Imports a batch of records from CSV, ' +
      'TSV, JSONL or JSON (fields are matched by common column names, including Zotero exports), writes ' +
      'records.jsonl plus review.json (members, criteria, reason codebook), and creates one empty decision log per ' +
      'member. records.jsonl is frozen afterwards: its sha256 is stored so later checks can prove the batch did not ' +
      'change. Call this once per review, then hand each member their id.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Absolute directory to create the workspace in.' },
        records: { type: 'string', description: 'Absolute path to the batch: .csv, .tsv, .jsonl or .json.' },
        title: { type: 'string', description: 'Review title, e.g. "Urban green space use during COVID-19".' },
        stage: { type: 'string', description: 'Screening stage label; default "title-abstract".' },
        members: {
          type: 'array',
          description: 'Two or more screeners; ids are used in tool calls and file names, names in the sheet.',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', description: 'Short id used in tools and file names, e.g. "sa".' },
              name: { type: 'string', description: 'Display name used in the discussion sheet.' },
            },
            required: ['id', 'name'],
          },
        },
        criteria: {
          type: 'array',
          items: { type: 'string' },
          description: 'PECO-style inclusion criteria in prose, one string each.',
        },
        codebook: {
          type: 'array',
          description: 'Optional reason codes replacing the default set; include I-, exclude X-, maybe M-.',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              code: { type: 'string', description: 'Code such as I-O.' },
              definition: { type: 'string', description: 'What the code means, shown in the discussion sheet.' },
            },
            required: ['code', 'definition'],
          },
        },
      },
      required: ['dir', 'records', 'title', 'members'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 120_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => {
      const dir = argField(args, 'dir')
      return {
        card: 'generic' as const,
        kind: 'edit' as const,
        title: '建立筛选工作区',
        rawInput: typeof argField(args, 'title') === 'string' ? String(argField(args, 'title')) : undefined,
        locations: typeof dir === 'string' ? [{ path: dir }] : undefined,
      }
    },
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '工作区已建立' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const recordsPath = requireStr(record, 'records')
      const title = requireStr(record, 'title')
      const members = memberNames(record.members)
      const codebookRaw = record.codebook
      let codebook: Record<string, string> | undefined
      if (Array.isArray(codebookRaw)) {
        codebook = {}
        for (const item of codebookRaw) {
          const entry = item as Record<string, unknown>
          const code = str(entry, 'code')
          const definition = str(entry, 'definition')
          if (code === undefined || definition === undefined) throw new Error('each codebook entry needs code and definition')
          codebook[code] = definition
        }
      }
      const criteriaRaw = record.criteria
      const criteria = Array.isArray(criteriaRaw)
        ? criteriaRaw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        : []
      const ws = initWorkspace({
        dir,
        recordsPath,
        title,
        stage: str(record, 'stage'),
        members: members.map((m) => ({ ...m, role: 'screener' })),
        criteria,
        codebook,
      })
      return [
        `工作区已建立：${ws.review.title}`,
        `记录 ${ws.records.length} 条 · 成员 ${members.map((m) => `${m.id}(${m.name})`).join(' / ')} · 阶段 ${ws.review.stage}`,
        `理由编码 ${Object.keys(ws.review.codebook).length} 条；records.jsonl sha256 ${ws.recordsHash.slice(0, 12)}…`,
        '下一步：每位成员在自己一侧调用 sieve_next(dir, member) 取待筛记录。',
      ].join('\n')
    },
  })

  ctx.tools.register({
    name: 'sieve_next',
    description:
      'Return the next records this member has not screened yet, with title, abstract and identifiers. ' +
      "Reads only the caller's own decision log, so the peer's verdicts are never exposed before the merge. " +
      'Use it to work through a batch in chunks; `remaining` says how many are left.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        member: { type: 'string', description: 'Member id from review.json.' },
        limit: { type: 'integer', description: 'How many records to return, 1-50; default 10.' },
      },
      required: ['dir', 'member'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 60_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => {
      const dir = argField(args, 'dir')
      const member = argField(args, 'member')
      return {
        card: 'generic' as const,
        kind: 'read' as const,
        title: `取待筛记录：${typeof member === 'string' ? member : '未指定成员'}`,
        locations: typeof dir === 'string' ? [{ path: dir }] : undefined,
      }
    },
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '待筛记录' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const member = requireStr(record, 'member')
      const result = nextRecords(dir, member, num(record, 'limit') ?? 10)
      const lines: string[] = [`${result.member}：待筛 ${result.remaining} 条，本次返回 ${result.returned} 条`]
      for (const r of result.records) {
        lines.push('')
        lines.push(`### ${r.id} · ${r.year ?? '年份未知'} · ${r.journal ?? '来源未知'}`)
        lines.push(r.title)
        if (r.abstract.trim().length === 0) lines.push('_（无摘要）_')
        else lines.push(r.abstract.replace(/\s+/g, ' '))
      }
      return lines.join('\n')
    },
  })

  ctx.tools.register({
    name: 'sieve_decide',
    description:
      "Record this member's verdicts for one or more records. Each decision needs a reason code from the workspace " +
      'codebook whose prefix matches the verdict (I- include, X- exclude, M- maybe); the tool rejects mismatches so ' +
      "the two members stay comparable. Entries are appended to the member's own hash-chained log; changing one's " +
      'mind appends a new line and keeps the old one. A record already resolved by both members cannot be ' +
      're-decided unless reopen=true.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        member: { type: 'string', description: 'Member id.' },
        decisions: {
          type: 'array',
          description: 'One entry per record.',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              recordId: { type: 'string', description: 'Record id, e.g. R014.' },
              decision: { type: 'string', enum: ['include', 'exclude', 'maybe'], description: 'Verdict.' },
              reason: { type: 'string', description: 'Codebook code, e.g. X-O.' },
              note: { type: 'string', description: 'Free-text note; goes into the discussion sheet.' },
            },
            required: ['recordId', 'decision', 'reason'],
          },
        },
        reopen: { type: 'boolean', description: 'Allow re-screening a record both members already resolved.' },
      },
      required: ['dir', 'member', 'decisions'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 120_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => {
      const list = argField(args, 'decisions')
      const count = Array.isArray(list) ? list.length : 0
      const member = argField(args, 'member')
      return {
        card: 'generic' as const,
        kind: 'edit' as const,
        title: `记录判定：${count} 条`,
        rawInput: typeof member === 'string' ? `成员 ${member}` : undefined,
        locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
      }
    },
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '判定已记录' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const member = requireStr(record, 'member')
      const inputs = decisionInputs(record.decisions)
      const result = decide(dir, member, inputs, { reopen: record.reopen === true })
      const p = result.progress
      const lines = [
        `${member}：写入 ${result.written} 条，进度 ${p.decided}/${p.total}`,
        `纳入 ${p.byDecision.include} · 排除 ${p.byDecision.exclude} · 待定 ${p.byDecision.maybe}`,
      ]
      if (result.errors.length > 0) {
        lines.push('')
        lines.push(`被拒 ${result.errors.length} 条：`)
        for (const error of result.errors.slice(0, 10)) lines.push(`- ${error.recordId}: ${error.message}`)
      }
      return lines.join('\n')
    },
  })

  ctx.tools.register({
    name: 'sieve_merge',
    description:
      "Merge every member's log: compute coverage, percent agreement, Cohen's kappa for each pair (Fleiss' kappa " +
      'with three or more members), and write the discussion artifacts under merge/ — agreement.json, disputes.json, ' +
      'matrix.csv and disagreements.md, which lists only the records the members judged differently, with both ' +
      'verdicts, both reason codes and the abstract. Refuses to publish a final sheet while any record is unscreened ' +
      'unless allowPartial=true, which marks the output provisional.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        allowPartial: { type: 'boolean', description: 'Write a provisional sheet even if some records are unscreened.' },
      },
      required: ['dir'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 120_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'edit' as const,
      title: '合并两份筛选结果',
      locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '合并完成' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const ws = loadWorkspace(dir)
      const view = buildMergeView(ws)
      if (!view.complete && record.allowPartial !== true) {
        const pending = view.pending.map((p) => p.record.id)
        const progressText = ws.review.members
          .map((m) => `${m.id} ${progress(dir, m.id, ws.records.length).decided}/${ws.records.length}`)
          .join(' · ')
        throw new Error(
          `screening is incomplete (${progressText}); ${pending.length} records not judged by everyone. ` +
            'Pass allowPartial=true for a provisional sheet.',
        )
      }
      const result = writeMerge(dir, view, ws.review.codebook)
      const agreement = `${(view.percentAgreement * 100).toFixed(1)}%`
      const kappa = view.pairwise.map((p) => `${p.a}-${p.b} κ=${p.kappa.toFixed(3)}`).join('，')
      const openCount = view.disputes.filter((d) => d.resolved === undefined).length
      return [
        `合并完成：共同覆盖 ${view.overlap} 条，一致率 ${agreement}（${kappa}）`,
        `分歧 ${view.disputes.length} 条（未决 ${openCount}），判定相同但理由不同 ${view.reasonMismatch.length} 条` +
          (view.complete ? '' : `；临时结果，未判定 ${view.pending.length} 条`),
        `合并提交 ${result.commit}，父提交 ${ws.review.members.map((m) => `${m.id}@${(result.view.members.find((x) => x.id === m.id)?.logHash ?? '').slice(0, 7)}`).join(' + ')}`,
        `讨论单：${dir}\\merge\\disagreements.md（digest ${result.digest.slice(0, 12)}…）`,
      ].join('\n')
    },
  })

  ctx.tools.register({
    name: 'sieve_resolve',
    description:
      'Write the decision the two members agreed on for one disputed record. The tool checks that the record is ' +
      'currently an open disagreement, that both members sign the resolution (agreedBy defaults to all members), ' +
      'and appends a hash-chained line to resolutions.jsonl that keeps the original verdicts intact. A "maybe" ' +
      'outcome requires a note saying what is missing.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        recordId: { type: 'string', description: 'Disputed record id from merge/disputes.json.' },
        final: { type: 'string', enum: ['include', 'exclude', 'maybe'], description: 'Agreed outcome.' },
        note: { type: 'string', description: 'What was discussed and why the outcome follows; quoted in the sheet.' },
        agreedBy: {
          type: 'array',
          items: { type: 'string' },
          description: 'Member ids who agreed; defaults to all members of the review.',
        },
        unilateral: { type: 'boolean', description: 'Record an explicitly one-sided decision (flagged as such).' },
      },
      required: ['dir', 'recordId', 'final'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 60_000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'edit' as const,
      title: `定案：${String(argField(args, 'recordId') ?? '')}`,
      rawInput: typeof argField(args, 'final') === 'string' ? `最终 ${String(argField(args, 'final'))}` : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '已定案' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const recordId = requireStr(record, 'recordId')
      const final = requireStr(record, 'final') as 'include' | 'exclude' | 'maybe'
      const agreedByRaw = record.agreedBy
      const agreedBy = Array.isArray(agreedByRaw)
        ? agreedByRaw.filter((v): v is string => typeof v === 'string')
        : undefined
      const result = resolveDispute(dir, {
        recordId,
        final,
        agreedBy,
        note: str(record, 'note'),
        unilateral: record.unilateral === true,
      })
      return [
        `已定案：${result.recordId} → ${result.final}（署名 ${result.agreedBy.join('+')}）`,
        `未决分歧 ${result.openBefore} → ${result.openAfter}；重新 sieve_merge 后讨论单会更新。`,
      ].join('\n')
    },
  })

  ctx.tools.register({
    name: 'sieve_verify',
    description:
      'Audit the workspace before the results leave the group: recompute the batch hash, re-walk every hash chain, ' +
      'check that each verdict is legal under the codebook, confirm the merge files still match the logs (so no ' +
      'decision was added after the sheet was generated), that every open dispute appears in the sheet, that each ' +
      'resolution is signed by both members and newer than the verdicts it settles, and that the counts add up to ' +
      'the record count. Prints PASS/FAIL per check.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        allowIncomplete: { type: 'boolean', description: 'Treat an unscreened remainder as expected (interim audit).' },
      },
      required: ['dir'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 120_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'search' as const,
      title: '核对筛选工作区',
      locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '核对完成' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const report = verifyWorkspace(dir, { allowIncomplete: record.allowIncomplete === true })
      return report.text
    },
  })

  ctx.tools.register({
    name: 'sieve_status',
    description:
      'Git-style status of the review: each member branch with its head hash and how many decisions were added ' +
      'since the last merge, the last merge commit with its parents (the two branch heads it summarised), whether ' +
      'the merge artifacts are stale, and the count of open disputes and unscreened records. Read-only.',
    parameters: {
      type: 'object',
      properties: { dir: { type: 'string', description: 'Workspace root.' } },
      required: ['dir'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 60_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'read' as const,
      title: '工作区状态',
      locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '状态' }),
    async execute(args) {
      return statusText(requireStr(args as Record<string, unknown>, 'dir'))
    },
  })

  ctx.tools.register({
    name: 'sieve_diff',
    description:
      'Show what changed since a reference point — the handoff question "what did my collaborator do since I last ' +
      'merged?". from can be a merge id (as printed by sieve_merge/sieve_status/sieve_log), a branch id, HEAD ' +
      '(default: the last merge) or empty (the start). Lists added and changed verdicts per record and member, plus ' +
      'resolutions recorded after that point. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        from: { type: 'string', description: 'Merge id, branch id, HEAD (default) or empty.' },
      },
      required: ['dir'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 60_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'read' as const,
      title: `对比 ${String(argField(args, 'from') ?? 'HEAD')}`,
      locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '差异' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      return diffText(dir, typeof record.from === 'string' ? record.from : undefined)
    },
  })

  ctx.tools.register({
    name: 'sieve_log',
    description:
      'History. Without recordId: the merge commits (newest first) with parents and statistics, then every branch ' +
      'head. With recordId: every verdict that member ever recorded on that record, in order, followed by the ' +
      'resolutions — the full "who decided what, when, and why" trail for one paper. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Workspace root.' },
        recordId: { type: 'string', description: 'Optional record id for a single-record history.' },
        limit: { type: 'integer', description: 'How many merge commits to list; default 20.' },
      },
      required: ['dir'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => textOutput(String(value)) },
    timeoutMs: 60_000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({
      card: 'generic' as const,
      kind: 'read' as const,
      title: typeof argField(args, 'recordId') === 'string' ? `记录历史 ${String(argField(args, 'recordId'))}` : '合并历史',
      locations: typeof argField(args, 'dir') === 'string' ? [{ path: String(argField(args, 'dir')) }] : undefined,
    }),
    presentResult: (_args, result) => ({ card: 'generic' as const, title: firstLine(result) ?? '历史' }),
    async execute(args) {
      const record = args as Record<string, unknown>
      const dir = requireStr(record, 'dir')
      const recordId = typeof record.recordId === 'string' ? record.recordId : undefined
      if (recordId !== undefined) return recordLogText(dir, recordId)
      return commitLogText(dir, num(record, 'limit') ?? 20)
    },
  })
}
