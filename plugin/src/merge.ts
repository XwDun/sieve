/**
 * Merge: turn two (or more) independent decision logs into
 *   - agreement statistics over the overlapping records,
 *   - the list of records whose verdicts differ (the only ones to discuss),
 *   - a discussion sheet with both verdicts, both reasons and the abstract,
 *   - per-record provenance so a reader can tell who decided what and when.
 */
import { join } from 'node:path'
import { GENESIS, logHead, readLog, canonical, sha256, writeJson, writeText } from './log.ts'
import { decisionsPath, type Decision, type Record, type Workspace } from './workspace.ts'
import { latestForMember, type DecisionEntry } from './screen.ts'
import { appendMergeCommit, lastMerge } from './history.ts'

export interface Cell {
  decision: Decision
  reason: string
  note: string
  ts: string
}

export interface MemberColumn {
  id: string
  name: string
  decided: number
  byDecision: Record<Decision, number>
  logHash: string
  logLines: number
}

export interface PairAgreement {
  a: string
  b: string
  n: number
  agree: number
  percent: number
  kappa: number
}

export interface MergeView {
  members: MemberColumn[]
  records: Record[]
  cells: Map<string, Map<string, Cell>>
  pairwise: PairAgreement[]
  fleissKappa?: number
  overlap: number
  agree: number
  percentAgreement: number
  disputes: { record: Record; cells: Map<string, Cell>; resolved?: { final: Decision; note: string; agreedBy: string[]; ts: string } }[]
  reasonMismatch: { record: Record; cells: Map<string, Cell> }[]
  pending: { record: Record; missing: string[] }[]
  complete: boolean
}

function tally(entries: Map<string, DecisionEntry>): Record<Decision, number> {
  const out: Record<Decision, number> = { include: 0, exclude: 0, maybe: 0 }
  for (const entry of entries.values()) out[entry.decision] += 1
  return out
}

function kappaFromCounts(pairs: [string, string][]): { po: number; pe: number; kappa: number } {
  const n = pairs.length
  if (n === 0) return { po: 0, pe: 0, kappa: 0 }
  let agree = 0
  const left = new Map<string, number>()
  const right = new Map<string, number>()
  for (const [a, b] of pairs) {
    if (a === b) agree += 1
    left.set(a, (left.get(a) ?? 0) + 1)
    right.set(b, (right.get(b) ?? 0) + 1)
  }
  const po = agree / n
  const categories = new Set([...left.keys(), ...right.keys()])
  let pe = 0
  for (const c of categories) pe += ((left.get(c) ?? 0) / n) * ((right.get(c) ?? 0) / n)
  const kappa = pe >= 1 ? (po >= 1 ? 1 : 0) : (po - pe) / (1 - pe)
  return { po, pe, kappa }
}

function fleissKappa(rows: { recordId: string; values: string[] }[]): number | undefined {
  const usable = rows.filter((r) => r.values.length >= 3)
  if (usable.length === 0) return undefined
  const m = usable[0]?.values.length ?? 0
  if (!usable.every((r) => r.values.length === m)) return undefined
  const categories = new Set<string>()
  for (const row of usable) for (const v of row.values) categories.add(v)
  let pBar = 0
  const totals = new Map<string, number>()
  for (const row of usable) {
    const counts = new Map<string, number>()
    for (const v of row.values) counts.set(v, (counts.get(v) ?? 0) + 1)
    let sum = 0
    for (const count of counts.values()) sum += count * (count - 1)
    pBar += sum / (m * (m - 1))
    for (const [c, count] of counts) totals.set(c, (totals.get(c) ?? 0) + count)
  }
  pBar /= usable.length
  const total = usable.length * m
  let pe = 0
  for (const count of totals.values()) pe += (count / total) ** 2
  return pe >= 1 ? (pBar >= 1 ? 1 : 0) : (pBar - pe) / (1 - pe)
}

export function buildMergeView(ws: Workspace): MergeView {
  const logs = new Map<string, DecisionEntry[]>()
  const latest = new Map<string, Map<string, DecisionEntry>>()
  for (const member of ws.review.members) {
    const lines = readLog(decisionsPath(ws.dir, member.id)) as unknown as DecisionEntry[]
    logs.set(member.id, lines)
    latest.set(member.id, latestForMember(ws.dir, member.id))
  }

  const resolutions = readLog(join(ws.dir, 'resolutions.jsonl')) as unknown as {
    kind?: string
    recordId?: string
    final?: Decision
    note?: string
    agreedBy?: string[]
    ts?: string
  }[]
  const resolved = new Map<string, { final: Decision; note: string; agreedBy: string[]; ts: string }>()
  for (const entry of resolutions) {
    if (entry.kind === 'resolution' && typeof entry.recordId === 'string' && entry.final !== undefined) {
      resolved.set(entry.recordId, {
        final: entry.final,
        note: entry.note ?? '',
        agreedBy: entry.agreedBy ?? [],
        ts: entry.ts ?? '',
      })
    }
  }
  const members: MemberColumn[] = ws.review.members.map((m) => {
    const lines = logs.get(m.id) ?? []
    const entries = latest.get(m.id) ?? new Map<string, DecisionEntry>()
    return {
      id: m.id,
      name: m.name,
      decided: entries.size,
      byDecision: tally(entries),
      logHash: logHead(lines),
      logLines: lines.length,
    }
  })

  const cells = new Map<string, Map<string, Cell>>()
  const disputes: MergeView['disputes'] = []
  const reasonMismatch: MergeView['reasonMismatch'] = []
  const pending: MergeView['pending'] = []
  let overlap = 0
  let agree = 0

  for (const record of ws.records) {
    const row = new Map<string, Cell>()
    for (const member of ws.review.members) {
      const entry = latest.get(member.id)?.get(record.id)
      if (entry !== undefined) {
        row.set(member.id, { decision: entry.decision, reason: entry.reason, note: entry.note ?? '', ts: entry.ts })
      }
    }
    cells.set(record.id, row)
    const missing = ws.review.members.filter((m) => !row.has(m.id)).map((m) => m.id)
    if (missing.length > 0) {
      pending.push({ record: record, missing })
      continue
    }
    overlap += 1
    const decisions = [...row.values()].map((c) => c.decision)
    const reasons = [...row.values()].map((c) => c.reason)
    const same = decisions.every((d) => d === decisions[0])
    const sameReason = same && reasons.every((r) => r === reasons[0])
    if (same && sameReason && decisions[0] !== 'maybe') {
      agree += 1
      continue
    }
    if (same && sameReason) {
      // Everyone said "maybe": still a record to settle, but not a disagreement.
      disputes.push({ record, cells: row, resolved: resolved.get(record.id) })
      continue
    }
    if (same && !sameReason) {
      reasonMismatch.push({ record, cells: row })
      agree += 1
      continue
    }
    disputes.push({ record, cells: row, resolved: resolved.get(record.id) })
  }

  const pairwise: PairAgreement[] = []
  const memberIds = ws.review.members.map((m) => m.id)
  for (let i = 0; i < memberIds.length; i += 1) {
    for (let j = i + 1; j < memberIds.length; j += 1) {
      const a = memberIds[i] as string
      const b = memberIds[j] as string
      const pairs: [string, string][] = []
      for (const record of ws.records) {
        const ca = cells.get(record.id)?.get(a)
        const cb = cells.get(record.id)?.get(b)
        if (ca !== undefined && cb !== undefined) pairs.push([ca.decision, cb.decision])
      }
      const stats = kappaFromCounts(pairs)
      pairwise.push({
        a,
        b,
        n: pairs.length,
        agree: pairs.filter(([x, y]) => x === y).length,
        percent: stats.po,
        kappa: stats.kappa,
      })
    }
  }

  const fleiss = fleissKappa(
    ws.records.map((r) => ({
      recordId: r.id,
      values: [...(cells.get(r.id)?.values() ?? [])].map((c) => c.decision),
    })),
  )

  const complete = pending.length === 0
  return {
    members,
    records: ws.records,
    cells,
    pairwise,
    fleissKappa: fleiss,
    overlap,
    agree,
    percentAgreement: overlap === 0 ? 0 : agree / overlap,
    disputes,
    reasonMismatch,
    pending,
    complete,
  }
}

/** Deterministic digest of a merge view: same logs give the same text. */
export function mergeDigest(view: MergeView): string {
  const payload = {
    members: view.members.map((m) => ({ id: m.id, decided: m.decided, logHash: m.logHash })),
    overlap: view.overlap,
    agree: view.agree,
    disputes: view.disputes.map((d) => ({
      id: d.record.id,
      cells: Object.fromEntries([...d.cells.entries()].map(([k, v]) => [k, [v.decision, v.reason]])),
      resolved: d.resolved?.final ?? null,
    })),
    pending: view.pending.map((p) => p.record.id),
  }
  return sha256(JSON.stringify(payload))
}

export interface WriteMergeResult {
  digest: string
  commit: string
  view: MergeView
  files: string[]
}

export function writeMerge(dir: string, view: MergeView, codebook: Record<string, string>): WriteMergeResult {
  const generatedAt = new Date().toISOString()
  const digest = mergeDigest(view)
  const heads: Record<string, string> = {}
  for (const member of view.members) heads[member.id] = logHead(readLog(decisionsPath(dir, member.id)))
  // Resolutions are a third branch when any exist: a merge commit's parents are
  // the two screening branches plus the resolution branch as it stood then.
  const resHead = logHead(readLog(join(dir, 'resolutions.jsonl')))
  if (resHead !== GENESIS) heads.res = resHead
  const openCount = view.disputes.filter((d) => d.resolved === undefined).length
  const previous = lastMerge(dir)
  const unchanged =
    previous !== undefined &&
    canonical(previous.parents) === canonical(heads) &&
    previous.digest === digest
  const commit = unchanged
    ? { short: previous.short, id: previous.id }
    : appendMergeCommit(dir, {
        heads,
        digest,
        records: view.records.length,
        agreement: view.percentAgreement,
        disputes: view.disputes.length,
        open: openCount,
      })
  const agreement = {
    schema: 'sieve/agreement@1',
    generatedAt,
    digest,
    commit: commit.short,
    parents: heads,
    members: view.members,
    overlap: view.overlap,
    agree: view.agree,
    percentAgreement: view.percentAgreement,
    fleissKappa: view.fleissKappa ?? null,
    pairwise: view.pairwise,
    disagreements: view.disputes.filter((d) => d.resolved === undefined).length,
    resolvedDisagreements: view.disputes.filter((d) => d.resolved !== undefined).length,
    reasonMismatch: view.reasonMismatch.length,
    pending: view.pending.length,
    complete: view.complete,
  }
  writeJson(join(dir, 'merge', 'agreement.json'), agreement)

  const disputesJson = {
    schema: 'sieve/disputes@1',
    generatedAt,
    digest,
    open: view.disputes
      .filter((d) => d.resolved === undefined)
      .map((d) => ({
        recordId: d.record.id,
        cells: Object.fromEntries([...d.cells.entries()].map(([k, v]) => [k, v])),
        resolved: null,
      })),
    resolved: view.disputes
      .filter((d) => d.resolved !== undefined)
      .map((d) => ({
        recordId: d.record.id,
        cells: Object.fromEntries([...d.cells.entries()].map(([k, v]) => [k, v])),
        resolved: d.resolved ?? null,
      })),
    reasonMismatch: view.reasonMismatch.map((d) => ({
      recordId: d.record.id,
      cells: Object.fromEntries([...d.cells.entries()].map(([k, v]) => [k, v])),
    })),
    pending: view.pending.map((p) => ({ recordId: p.record.id, missing: p.missing })),
  }
  writeJson(join(dir, 'merge', 'disputes.json'), disputesJson)

  const matrix = [
    ['record_id', ...view.members.map((m) => `${m.id}_decision`), ...view.members.map((m) => `${m.id}_reason`), 'status'].join(','),
    ...view.records.map((record) => {
      const row = view.cells.get(record.id)
      const cellsFor = view.members.map((m) => row?.get(m.id))
      const status =
        row === undefined || cellsFor.some((c) => c === undefined)
          ? 'pending'
          : view.disputes.find((d) => d.record.id === record.id) !== undefined
            ? view.disputes.find((d) => d.record.id === record.id)?.resolved === undefined
              ? 'dispute'
              : 'resolved'
            : 'agree'
      return [
        record.id,
        ...cellsFor.map((c) => c?.decision ?? ''),
        ...cellsFor.map((c) => c?.reason ?? ''),
        status,
      ].join(',')
    }),
  ].join('\n')
  writeText(join(dir, 'merge', 'matrix.csv'), matrix)

  writeText(join(dir, 'merge', 'disagreements.md'), renderDisagreements(view, agreement, codebook))
  return {
    digest,
    commit: commit.short,
    view,
    files: [
      join(dir, 'merge', 'agreement.json'),
      join(dir, 'merge', 'disputes.json'),
      join(dir, 'merge', 'matrix.csv'),
      join(dir, 'merge', 'disagreements.md'),
    ],
  }
}

function fmtPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function renderCells(cells: Map<string, Cell>, view: MergeView): string[] {
  const lines: string[] = []
  for (const member of view.members) {
    const cell = cells.get(member.id)
    if (cell === undefined) {
      lines.push(`- **${member.name}**（${member.id}）：未判定`)
      continue
    }
    const note = cell.note.length > 0 ? `；备注：${cell.note}` : ''
    lines.push(`- **${member.name}**（${member.id}）：\`${cell.decision}\` · \`${cell.reason}\`${note}`)
  }
  return lines
}

function renderDisagreements(
  view: MergeView,
  agreement: { percentAgreement: number; pairwise: PairAgreement[]; commit?: string; parents?: Record<string, string> },
  codebook: Record<string, string>,
): string {
  const open = view.disputes.filter((d) => d.resolved === undefined)
  const done = view.disputes.filter((d) => d.resolved !== undefined)
  const out: string[] = []
  out.push(
    open.length === 0
      ? `# 分歧讨论单 · ${view.disputes.length} 条分歧已全部定案`
      : `# 分歧讨论单 · ${view.disputes.length} 条分歧，${open.length} 条未决`,
  )
  if (agreement.commit !== undefined) {
    out.push('')
    const parents = agreement.parents ?? {}
    const parentText = Object.entries(parents)
      .map(([id, hash]) => `${id}@${hash.slice(0, 7)}`)
      .join(' + ')
    out.push(`合并提交 \`${agreement.commit}\`${parentText.length > 0 ? `，父提交 ${parentText}` : ''}`)
  }
  out.push('')
  out.push(`- 已判定：${view.members.map((m) => `${m.name} ${m.decided}/${view.records.length}`).join(' · ')}`)
  out.push(
    `- 共同覆盖 ${view.overlap} 条，判定一致 ${view.agree} 条（${fmtPct(agreement.percentAgreement)}）` +
      (view.pairwise.length > 0 ? `，κ = ${agreement.pairwise.map((p) => p.kappa.toFixed(3)).join(' / ')}` : ''),
  )
  out.push(`- 分歧 ${view.disputes.length} 条，其中已讨论并定案 ${done.length} 条；判定相同但理由不同 ${view.reasonMismatch.length} 条`)
  if (!view.complete) out.push(`- **注意**：还有 ${view.pending.length} 条未由全部成员判定，本单为临时结果`)
  out.push('')
  out.push('每条只出现在一方判定不同的记录。摘要与双方理由并列，讨论后的最终决定用 `sieve_resolve` 写入，')
  out.push('会追加到 `resolutions.jsonl`（双方署名），重新 `sieve_merge` 后移入下方「已定案」。')
  out.push('')

  if (open.length === 0) {
    out.push('## 待议')
    out.push('')
    out.push('（无）')
    out.push('')
  }
  for (const dispute of open) {
    out.push(`## ${dispute.record.id} · ${dispute.record.year ?? '年份未知'} · ${dispute.record.journal ?? '来源未知'}`)
    out.push('')
    out.push(`**${dispute.record.title}**`)
    out.push('')
    for (const line of renderCells(dispute.cells, view)) out.push(line)
    out.push('')
    const abstract = dispute.record.abstract.trim()
    out.push(abstract.length === 0 ? '_（无摘要：需查全文或原文页面）_' : `> ${abstract.replace(/\n+/g, ' ')}`)
    out.push('')
    const reasons = [...new Set([...dispute.cells.values()].map((c) => c.reason))]
    const defs = reasons
      .map((code) => {
        const text = codebook[code]
        return text === undefined ? `\`${code}\`` : `\`${code}\` ${text}`
      })
      .join('；')
    if (defs.length > 0) {
      out.push(`理由定义：${defs}`)
      out.push('')
    }
    if (dispute.record.url !== undefined) {
      out.push(`原文：${dispute.record.url}`)
      out.push('')
    }
  }

  if (done.length > 0) {
    out.push('## 已定案')
    out.push('')
    out.push('| 记录 | 双方原判 | 最终 | 依据 | 备注 |')
    out.push('| --- | --- | --- | --- | --- |')
    for (const dispute of done) {
      const origin = [...dispute.cells.entries()].map(([id, c]) => `${id}:${c.decision}`).join(' / ')
      out.push(
        `| ${dispute.record.id} | ${origin} | ${dispute.resolved?.final ?? ''} | ${(dispute.resolved?.agreedBy ?? []).join('+')} | ${(dispute.resolved?.note ?? '').replace(/\|/g, '/')} |`,
      )
    }
    out.push('')
  }

  if (view.reasonMismatch.length > 0) {
    out.push('## 判定相同、理由不同（不计入分歧，但影响 PRISMA 理由计数）')
    out.push('')
    out.push('| 记录 | 判定 | 各人理由 |')
    out.push('| --- | --- | --- |')
    for (const item of view.reasonMismatch) {
      const reasons = [...item.cells.entries()].map(([id, c]) => `${id}:${c.reason}`).join(' / ')
      const decision = [...item.cells.values()][0]?.decision ?? ''
      out.push(`| ${item.record.id} | ${decision} | ${reasons} |`)
    }
    out.push('')
  }

  if (view.pending.length > 0) {
    out.push('## 尚未由全部成员判定')
    out.push('')
    for (const item of view.pending) out.push(`- ${item.record.id} — 缺 ${item.missing.join('、')}`)
    out.push('')
  }
  return out.join('\n')
}
