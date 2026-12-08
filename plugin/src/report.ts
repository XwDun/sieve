/**
 * Human-readable git-style reports: status, diff, log.
 *
 * These read the same logs and merge commits as the tools; nothing here writes
 * state, so they are safe to call at any point (and marked concurrency-safe).
 */
import { join } from 'node:path'
import { readLog } from './log.ts'
import { buildMergeView, mergeDigest } from './merge.ts'
import { latestForMember, type DecisionEntry } from './screen.ts'
import { loadWorkspace } from './workspace.ts'
import { branchStates, diffSince, lastMerge, readRefs, type Change } from './history.ts'

function fmtPct(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export function statusText(dir: string): string {
  const ws = loadWorkspace(dir)
  const view = buildMergeView(ws)
  const states = branchStates(dir, ws.review, ws.records.length)
  const last = lastMerge(dir)
  const open = view.disputes.filter((d) => d.resolved === undefined).length
  const stale = last === undefined ? true : last.digest !== mergeDigest(view)
  const lines: string[] = []
  lines.push(`# ${ws.review.title}`)
  lines.push('')
  for (const state of states) {
    const member = ws.review.members.find((m) => m.id === state.member)
    lines.push(
      `分支 ${state.member.padEnd(4)} ${state.head}  ${String(state.decided).padStart(2)}/${ws.records.length} 判定` +
        `  自上次合并 +${state.aheadOfMerge}` +
        (member === undefined ? '' : `  (${member.name})`),
    )
  }
  const resLines = readLog(join(dir, 'resolutions.jsonl'))
  const resHead = resLines.length === 0 ? 'empty' : String(resLines[resLines.length - 1]?.hash ?? 'empty').slice(0, 7)
  lines.push(`分支 res  ${resHead}  ${resLines.length} 条定案`)
  lines.push('')
  if (last === undefined) {
    lines.push('最近合并：（尚未合并）')
  } else {
    lines.push(
      `最近合并 ${last.short}  ${last.ts}  ` +
        `父 ${Object.entries(last.parents)
          .map(([id, hash]) => `${id}@${hash.slice(0, 7)}`)
          .join(' + ')}`,
    )
    lines.push(
      `  当时：${last.records} 条 · 一致率 ${fmtPct(last.agreement)} · 分歧 ${last.disputes}（未决 ${last.open}）` +
        ` · 树 ${last.digest.slice(0, 7)}`,
    )
  }
  lines.push('')
  lines.push(
    last === undefined
      ? '合并产物：（尚未合并，运行 sieve_merge 生成讨论单）'
      : stale
        ? '合并产物：已过期（合并后有新提交或定案），需重新 sieve_merge'
        : '合并产物：与当前日志一致',
  )
  lines.push(`未决分歧 ${open} · 未判定 ${view.pending.length} · 已定案 ${view.disputes.length - open}`)
  const ahead = states.reduce((sum, s) => sum + s.aheadOfMerge, 0)
  if (ahead > 0) {
    lines.push(
      last === undefined
        ? `提示：两条分支已有 ${ahead} 条提交，尚未合并；用 sieve_diff 可查看相对起点改了什么`
        : `提示：两条分支共 ${ahead} 条提交发生在最近合并之后，用 sieve_diff 查看对方改了什么`,
    )
  }
  return lines.join('\n')
}

function renderChange(change: Change): string {
  if (change.kind === 'added') {
    const after = change.after
    return `+ ${change.recordId}  ${change.member}  ${after?.decision} ${after?.reason}`
  }
  const before = change.before
  const after = change.after
  if (before === undefined || after === undefined) return `~ ${change.recordId}  ${change.member}`
  const same = before.decision === after.decision
  return `~ ${change.recordId}  ${change.member}  ${before.decision} ${before.reason} → ${after.decision} ${after.reason}` +
    (same ? '（仅理由变化）' : '（改判）')
}

export function diffText(dir: string, from?: string): string {
  const ws = loadWorkspace(dir)
  const result = diffSince(dir, ws.review, from, ws.records)
  const lines: string[] = []
  lines.push(`# diff ${result.from} .. HEAD (${result.to})`)
  lines.push('')
  if (result.headMoved.length === 0 && result.changes.length === 0 && result.newResolutions.length === 0) {
    lines.push('无变化：自该合并点起没有新判定或新定案。')
    return lines.join('\n')
  }
  for (const moved of result.headMoved) {
    lines.push(`分支 ${moved.member}：${moved.from ?? 'empty'} → ${moved.to}`)
  }
  if (result.changes.length > 0) {
    lines.push('')
    lines.push(`## 判定变化 ${result.changes.length} 条`)
    for (const change of result.changes) lines.push(renderChange(change))
  }
  if (result.newResolutions.length > 0) {
    lines.push('')
    lines.push(`## 新定案 ${result.newResolutions.length} 条`)
    for (const r of result.newResolutions) lines.push(`+ ${r.recordId} → ${r.final}  ${r.note}`)
  }
  return lines.join('\n')
}

export function commitLogText(dir: string, limit = 20): string {
  const ws = loadWorkspace(dir)
  const refs = readRefs(dir)
  const lines: string[] = []
  lines.push('# 合并历史（新→旧）')
  lines.push('')
  const merges = [...refs.merges].reverse().slice(0, limit)
  if (merges.length === 0) lines.push('（尚未合并）')
  for (const merge of merges) {
    lines.push(
      `${merge.short}  ${merge.ts}  merge  ${Object.entries(merge.parents)
        .map(([id, hash]) => `${id}@${hash.slice(0, 7)}`)
        .join(' + ')}  ${merge.records} 条 ${fmtPct(merge.agreement)} 分歧 ${merge.disputes}（未决 ${merge.open}）`,
    )
  }
  lines.push('')
  lines.push('# 分支头')
  for (const member of ws.review.members) {
    const entries = readLog(join(dir, 'decisions', `${member.id}.jsonl`)) as unknown as DecisionEntry[]
    const head = entries[entries.length - 1]?.hash ?? 'empty'
    lines.push(`${member.id}  ${String(head).slice(0, 7)}  ${entries.length} 条提交`)
  }
  return lines.join('\n')
}

export function recordLogText(dir: string, recordId: string): string {
  const ws = loadWorkspace(dir)
  const record = ws.records.find((r) => r.id === recordId)
  if (record === undefined) throw new Error(`unknown record id "${recordId}"`)
  const events: { ts: string; who: string; text: string }[] = []
  for (const member of ws.review.members) {
    const entries = readLog(join(dir, 'decisions', `${member.id}.jsonl`)) as unknown as DecisionEntry[]
    for (const entry of entries) {
      if (entry.kind !== 'decision' || entry.recordId !== recordId) continue
      events.push({
        ts: entry.ts,
        who: member.id,
        text: `${entry.decision} ${entry.reason}${entry.note !== undefined && entry.note.length > 0 ? ` — ${entry.note}` : ''}`,
      })
    }
  }
  const resolutions = readLog(join(dir, 'resolutions.jsonl')) as unknown as {
    kind?: string
    recordId?: string
    final?: string
    note?: string
    ts?: string
    agreedBy?: string[]
  }[]
  for (const r of resolutions) {
    if (r.kind !== 'resolution' || r.recordId !== recordId) continue
    events.push({
      ts: String(r.ts),
      who: (r.agreedBy ?? []).join('+') || 'merge',
      text: `定案 ${r.final}${r.note !== undefined && r.note.length > 0 ? ` — ${r.note}` : ''}`,
    })
  }
  events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0))
  const lines = [`# ${recordId} · ${record.title}`, '']
  if (events.length === 0) lines.push('（尚无判定）')
  for (const event of events) lines.push(`${event.ts}  ${event.who}  ${event.text}`)
  return lines.join('\n')
}
