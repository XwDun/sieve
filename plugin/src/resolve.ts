/**
 * Resolution: the decision both members settle on for a record they screened
 * differently. Appended to resolutions.jsonl with the signatories, so the audit
 * trail keeps both original verdicts and the agreed outcome.
 */
import { appendLog } from './log.ts'
import { buildMergeView } from './merge.ts'
import { loadWorkspace, type Decision } from './workspace.ts'

export interface ResolveInput {
  recordId: string
  final: Decision
  agreedBy?: string[]
  note?: string
  unilateral?: boolean
}

export interface ResolveResult {
  recordId: string
  final: Decision
  agreedBy: string[]
  openBefore: number
  openAfter: number
}

export function resolveDispute(dir: string, input: ResolveInput): ResolveResult {
  const ws = loadWorkspace(dir)
  const view = buildMergeView(ws)
  const target = view.disputes.find((d) => d.record.id === input.recordId)
  if (target === undefined) {
    const record = ws.records.find((r) => r.id === input.recordId)
    if (record === undefined) throw new Error(`unknown record id "${input.recordId}"`)
    throw new Error(
      `record ${input.recordId} is not a disagreement in the current merge; ` +
        'run sieve_merge first, or resolve only records listed in merge/disputes.json',
    )
  }
  if (target.resolved !== undefined) {
    throw new Error(`record ${input.recordId} already resolved as "${target.resolved.final}"; re-screen with reopen=true to change it`)
  }
  if (!['include', 'exclude', 'maybe'].includes(input.final)) {
    throw new Error('final must be include/exclude/maybe')
  }
  const allMembers = ws.review.members.map((m) => m.id)
  const agreedBy = input.agreedBy === undefined ? allMembers : [...new Set(input.agreedBy)]
  const missing = allMembers.filter((m) => !agreedBy.includes(m))
  if (missing.length > 0 && input.unilateral !== true) {
    throw new Error(
      `agreedBy is missing ${missing.join(', ')}; both screeners must sign a resolution ` +
        '(pass unilateral=true only for an explicitly recorded one-sided decision)',
    )
  }
  const note = input.note?.trim() ?? ''
  if (input.final === 'maybe' && note.length === 0) {
    throw new Error('a "maybe" resolution needs a note saying what is missing')
  }
  appendLog(`${dir}/resolutions.jsonl`, {
    kind: 'resolution',
    recordId: input.recordId,
    final: input.final,
    agreedBy,
    note,
    unilateral: input.unilateral === true,
    by: input.agreedBy?.[0] ?? 'unspecified',
  })
  const after = buildMergeView(ws)
  return {
    recordId: input.recordId,
    final: input.final,
    agreedBy,
    openBefore: view.disputes.filter((d) => d.resolved === undefined).length,
    openAfter: after.disputes.filter((d) => d.resolved === undefined).length,
  }
}

/** Number of records with a resolution in the current merge. */
export function resolutionCount(dir: string): number {
  const ws = loadWorkspace(dir)
  return buildMergeView(ws).disputes.filter((d) => d.resolved !== undefined).length
}
