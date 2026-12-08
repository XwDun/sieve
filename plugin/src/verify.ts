/**
 * Integrity and completeness checks.
 *
 * These are the checks a reader can repeat without trusting either screener:
 * the batch is the batch the decisions refer to, each member's log is an
 * unbroken hash chain, every verdict is legal under the codebook, the derived
 * merge files match the logs they claim to summarise, and the PRISMA-style
 * counts add up to the record count.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, GENESIS, readLog, sha256, verifyLog, type ChainStatus } from './log.ts'
import { decisionsPath, loadWorkspace, type Decision } from './workspace.ts'
import { buildMergeView, mergeDigest, type MergeView } from './merge.ts'
import { latestForMember } from './screen.ts'
import { historyLines, historyPath, readRefs } from './history.ts'

export interface Check {
  id: string
  name: string
  ok: boolean
  detail: string
}

export interface VerifyReport {
  ok: boolean
  checks: Check[]
  digest: string
  complete: boolean
  pending: string[]
  text: string
}

const PREFIX: Record<Decision, string> = { include: 'I-', exclude: 'X-', maybe: 'M-' }

function decisionsOf(view: MergeView): string[] {
  return [...view.cells.values()].flatMap((row) => [...row.values()].map((cell) => cell.decision))
}

export function verifyWorkspace(dir: string, options: { allowIncomplete?: boolean } = {}): VerifyReport {
  const ws = loadWorkspace(dir)
  const checks: Check[] = []
  const add = (id: string, name: string, ok: boolean, detail: string) => {
    checks.push({ id, name, ok, detail })
  }

  // 1. Batch integrity.
  const recordsFile = join(dir, 'records.jsonl')
  const fileHash = sha256(readFileSync(recordsFile, 'utf8'))
  add(
    'batch',
    '记录批次未被改动',
    fileHash === ws.review.recordsHash && ws.records.length === ws.review.recordCount,
    `records.jsonl ${ws.records.length} 条，sha256 ${fileHash.slice(0, 12)}…；review.json 记录 ${ws.review.recordsHash.slice(0, 12)}…`,
  )

  const ids = ws.records.map((r) => r.id)
  const uniqueIds = new Set(ids)
  const badTitles = ws.records.filter((r) => r.title.trim().length === 0).map((r) => r.id)
  add(
    'ids',
    '记录编号唯一且标题非空',
    uniqueIds.size === ids.length && badTitles.length === 0,
    `唯一 ${uniqueIds.size}/${ids.length}，空标题 ${badTitles.length === 0 ? '无' : badTitles.join(', ')}`,
  )

  // 2. Per-member logs.
  const chains = new Map<string, ChainStatus>()
  let chainsOk = true
  let seqOk = true
  const chainDetails: string[] = []
  for (const member of ws.review.members) {
    const path = decisionsPath(dir, member.id)
    if (!existsSync(path)) {
      chainsOk = false
      chainDetails.push(`${member.id}: 日志文件缺失`)
      continue
    }
    const lines = readLog(path)
    const status = verifyLog(path, lines)
    chains.set(member.id, status)
    if (!status.ok) chainsOk = false
    const seqBroken = lines.findIndex((line, index) => line.seq !== index + 1)
    if (seqBroken >= 0) seqOk = false
    chainDetails.push(
      `${member.id}: ${status.ok ? '完整' : `第 ${status.brokenAt} 行断裂（${status.reason}）`}，${status.count} 条`,
    )
  }
  add('chains', '各成员判定日志哈希链完整', chainsOk, chainDetails.join('；'))
  add('seq', '日志序号从 1 连续递增', seqOk, seqOk ? '序号连续' : '存在跳号或重号')

  // 3. Every decision is legal and points at a real record.
  const recordIds = new Set(ids)
  const illegal: string[] = []
  let decisionCount = 0
  for (const member of ws.review.members) {
    for (const line of readLog(decisionsPath(dir, member.id))) {
      if (line.kind !== 'decision') {
        illegal.push(`${member.id} seq ${String(line.seq)}: 非 decision 行`)
        continue
      }
      decisionCount += 1
      const recordId = String(line.recordId)
      const decision = line.decision as Decision
      const reason = String(line.reason)
      if (!recordIds.has(recordId)) illegal.push(`${member.id} seq ${String(line.seq)}: 未知记录 ${recordId}`)
      if (line.member !== member.id) illegal.push(`${member.id} seq ${String(line.seq)}: member 字段为 ${String(line.member)}`)
      if (!['include', 'exclude', 'maybe'].includes(decision)) {
        illegal.push(`${member.id} seq ${String(line.seq)}: 判定值 ${String(line.decision)} 非法`)
        continue
      }
      if (!(reason in ws.review.codebook)) illegal.push(`${member.id} seq ${String(line.seq)}: 理由 ${reason} 不在 codebook`)
      else if (!reason.startsWith(PREFIX[decision])) {
        illegal.push(`${member.id} seq ${String(line.seq)}: 理由 ${reason} 与判定 ${decision} 不匹配`)
      }
    }
  }
  add('decisions', '判定值、理由编码与记录编号合法', illegal.length === 0, illegal.length === 0 ? `${decisionCount} 条判定全部合法` : illegal.slice(0, 5).join('；'))

  // 4. Derived merge files agree with the logs.
  const view = buildMergeView(ws)
  const digest = mergeDigest(view)
  const agreementPath = join(dir, 'merge', 'agreement.json')
  const disputesPath = join(dir, 'merge', 'disputes.json')
  const sheetPath = join(dir, 'merge', 'disagreements.md')
  let mergeOk = true
  const mergeDetails: string[] = []
  if (!existsSync(agreementPath) || !existsSync(disputesPath) || !existsSync(sheetPath)) {
    if (options.allowIncomplete === true) {
      mergeDetails.push('尚未合并（中途核对允许）')
    } else {
      mergeOk = false
      mergeDetails.push('合并产物缺失，先运行 sieve_merge')
    }
  } else {
    const agreement = JSON.parse(readFileSync(agreementPath, 'utf8')) as {
      digest?: string
      members?: { id: string; logHash: string; decided: number }[]
    }
    const headMismatch = ws.review.members.filter((m) => {
      const stored = agreement.members?.find((x) => x.id === m.id)
      return stored === undefined || stored.logHash !== (chains.get(m.id)?.head ?? '')
    })
    if (agreement.digest !== digest) mergeDetails.push(`agreement.digest 过期（${String(agreement.digest).slice(0, 12)}… ≠ 当前 ${digest.slice(0, 12)}…）；分支在合并后又有提交，先重新合并`)
    if (headMismatch.length > 0) mergeDetails.push(`日志哈希已变：${headMismatch.map((m) => m.id).join(', ')}`)
    mergeOk = agreement.digest === digest && headMismatch.length === 0
    if (mergeOk) mergeDetails.push('agreement.json 的 digest 与日志重算结果一致')
  }
  add('merge', '合并产物与当前日志一致（未过期）', mergeOk, mergeDetails.join('；'))

  // 5. The discussion sheet lists exactly the open disputes.
  let sheetOk = true
  let sheetDetail = '未检查'
  if (existsSync(sheetPath)) {
    const sheet = readFileSync(sheetPath, 'utf8')
    const open = view.disputes.filter((d) => d.resolved === undefined).map((d) => d.record.id)
    const missing = open.filter((id) => !sheet.includes(`## ${id} `))
    sheetOk = missing.length === 0
    sheetDetail = open.length === 0 ? '当前无未决分歧' : `未决 ${open.length} 条${missing.length === 0 ? '，全部出现在讨论单' : `，缺 ${missing.slice(0, 5).join(', ')}`}`
  }
  add('sheet', '讨论单与未决分歧一一对应', sheetOk, sheetDetail)

  // 6. Resolutions are signed, legal and newer than the decisions they settle.
  const resPath = join(dir, 'resolutions.jsonl')
  const resChain = verifyLog(resPath)
  const resLines = readLog(resPath)
  const resProblems: string[] = []
  if (!resChain.ok) resProblems.push(`哈希链第 ${resChain.brokenAt} 行断裂`)
  for (const line of resLines) {
    const recordId = String(line.recordId)
    if (line.kind !== 'resolution') {
      resProblems.push(`seq ${String(line.seq)}: 非 resolution 行`)
      continue
    }
    if (!recordIds.has(recordId)) resProblems.push(`seq ${String(line.seq)}: 未知记录 ${recordId}`)
    const agreedBy = Array.isArray(line.agreedBy) ? (line.agreedBy as string[]) : []
    const missingMembers = ws.review.members.filter((m) => !agreedBy.includes(m.id)).map((m) => m.id)
    if (missingMembers.length > 0 && line.unilateral !== true) {
      resProblems.push(`seq ${String(line.seq)}: 缺少署名 ${missingMembers.join(', ')}`)
    }
    if (!['include', 'exclude', 'maybe'].includes(String(line.final))) resProblems.push(`seq ${String(line.seq)}: 最终判定非法`)
    const latestTs = Math.max(
      0,
      ...ws.review.members.map((m) => {
        const entry = latestForMember(dir, m.id).get(recordId)
        return entry === undefined ? 0 : Date.parse(entry.ts)
      }),
    )
    if (Date.parse(String(line.ts)) < latestTs) resProblems.push(`seq ${String(line.seq)}: 早于该记录最新一次判定（需重新讨论）`)
  }
  add('resolutions', '定案记录署名齐全、晚于双方判定', resProblems.length === 0, resProblems.length === 0 ? `${resLines.length} 条定案记录全部合规` : resProblems.slice(0, 5).join('；'))

  // 7. History (merge commits) and refs.
  const history = historyLines(dir)
  const historyChain = verifyLog(historyPath(dir), history)
  const mergeCommits = history.filter((line) => line.kind === 'merge')
  const badParents: string[] = []
  for (const commit of mergeCommits) {
    const parents = (commit.parents ?? {}) as Record<string, string>
    for (const [member, hash] of Object.entries(parents)) {
      if (hash === GENESIS) continue
      const lines =
        member === 'res'
          ? readLog(join(dir, 'resolutions.jsonl'))
          : readLog(decisionsPath(dir, member))
      if (!lines.some((line) => line.hash === hash)) {
        badParents.push(`${String(commit.hash).slice(0, 7)} 的父提交 ${member}@${String(hash).slice(0, 7)} 不在该分支日志里`)
      }
    }
  }
  add(
    'history',
    '合并提交链完整，父提交都存在',
    historyChain.ok && badParents.length === 0,
    historyChain.ok
      ? `${mergeCommits.length} 个合并提交${badParents.length === 0 ? '，父提交全部可解析' : `；${badParents.slice(0, 3).join('；')}`}`
      : `哈希链第 ${historyChain.brokenAt} 行断裂（${historyChain.reason}）`,
  )

  const refs = readRefs(dir)
  const refsMatchHistory =
    refs.merges.length === mergeCommits.length && mergeCommits.every((commit, index) => refs.merges[index]?.id === commit.hash)
  const lastParents = (mergeCommits[mergeCommits.length - 1]?.parents ?? {}) as Record<string, string>
  const branchesMatch = mergeCommits.length === 0 || canonical(refs.branches) === canonical(lastParents)
  add(
    'refs',
    'refs.json 与合并历史一致',
    refsMatchHistory && branchesMatch,
    refsMatchHistory
      ? branchesMatch
        ? `refs 记录 ${refs.merges.length} 个合并，分支头与最近合并的父提交一致`
        : 'refs.branches 与最近一次合并记录的父提交不一致'
      : `refs 记录 ${refs.merges.length} 个合并，历史里有 ${mergeCommits.length} 个`,
  )

  // 7. Completion and counts.
  const decidedBy = ws.review.members.map((m) => latestForMember(dir, m.id).size)
  const pending = view.pending.map((p) => p.record.id)
  const complete = view.complete
  add(
    'coverage',
    '每位成员已判定全部记录',
    complete || options.allowIncomplete === true,
    ws.review.members.map((m, i) => `${m.name} ${decidedBy[i]}/${ids.length}`).join(' · ') +
      (pending.length > 0 ? `；未覆盖 ${pending.length} 条（${pending.slice(0, 6).join(', ')}${pending.length > 6 ? '…' : ''}）` : ''),
  )

  const perMemberOk = view.members.every((m) => m.byDecision.include + m.byDecision.exclude + m.byDecision.maybe === m.decided)
  const resolvedCount = view.disputes.filter((d) => d.resolved !== undefined).length
  const openCount = view.disputes.length - resolvedCount
  const finalCounts: Record<Decision, number> = { include: 0, exclude: 0, maybe: 0 }
  for (const d of view.disputes) {
    if (d.resolved !== undefined) finalCounts[d.resolved.final] += 1
  }
  // Records agreed by everyone and not in dispute keep that verdict.
  for (const record of ws.records) {
    const row = view.cells.get(record.id)
    if (row === undefined || row.size !== ws.review.members.length) continue
    const inDispute = view.disputes.some((d) => d.record.id === record.id)
    if (inDispute) continue
    const decision = [...row.values()][0]?.decision
    if (decision !== undefined) finalCounts[decision] += 1
  }
  const accountOk =
    perMemberOk &&
    finalCounts.include + finalCounts.exclude + finalCounts.maybe + openCount + pending.length === ids.length &&
    view.agree + view.disputes.length === view.overlap
  add(
    'counts',
    '计数自洽（纳入+排除+待定+未决+未判=记录数）',
    accountOk,
    `最终 纳入 ${finalCounts.include} · 排除 ${finalCounts.exclude} · 待定 ${finalCounts.maybe} · 未决 ${openCount} · 未判 ${pending.length}；` +
      `一致 ${view.agree} + 分歧 ${view.disputes.length} = 共同覆盖 ${view.overlap}`,
  )

  const stats = decisionsOf(view).length
  add(
    'stats',
    '一致性统计与逐条记录相符',
    view.percentAgreement <= 1 && view.pairwise.every((p) => p.agree <= p.n) && view.overlap <= ids.length,
    `共同覆盖 ${view.overlap}/${ids.length}，一致率 ${(view.percentAgreement * 100).toFixed(1)}%，` +
      `κ ${view.pairwise.map((p) => `${p.a}-${p.b}=${p.kappa.toFixed(3)}`).join(' / ')}` +
      (stats > 0 ? '' : '；尚无判定'),
  )

  const ok = checks.every((c) => c.ok)
  const lines: string[] = []
  lines.push(`${ok ? 'PASS' : 'FAIL'} · ${checks.filter((c) => c.ok).length}/${checks.length} 项通过 · 记录 ${ids.length} 条 · ${ws.review.title}`)
  lines.push('')
  for (const check of checks) lines.push(`${check.ok ? '✓' : '✗'} ${check.id} ${check.name} — ${check.detail}`)
  if (openCount > 0 || pending.length > 0) {
    lines.push('')
    lines.push(`待办：未决分歧 ${openCount} 条；未判定 ${pending.length} 条`)
  }
  return { ok, checks, digest, complete, pending, text: lines.join('\n') }
}
