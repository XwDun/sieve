/**
 * Per-member screening: the queue a member works through, and the validation
 * applied before a decision is appended to that member's log.
 *
 * Independence is structural: `next` reads only the caller's own log, so a
 * member cannot see the peer's verdicts while screening. Peer verdicts become
 * visible only in `merge`.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { appendMany, readLog } from './log.ts'
import { decisionsPath, loadWorkspace, type Decision, type Record, type Review, type Workspace } from './workspace.ts'

export interface DecisionEntry {
  seq: number
  ts: string
  kind: 'decision'
  member: string
  recordId: string
  decision: Decision
  reason: string
  note?: string
  prev: string
  hash: string
}

const DECISIONS: Decision[] = ['include', 'exclude', 'maybe']
const PREFIX: Record<Decision, string> = { include: 'I-', exclude: 'X-', maybe: 'M-' }

export function assertMember(review: Review, memberId: string): void {
  if (!review.members.some((m) => m.id === memberId)) {
    const known = review.members.map((m) => m.id).join(', ')
    throw new Error(`unknown member "${memberId}"; this review has: ${known}`)
  }
}

/** Latest decision per record for one member (a revision supersedes earlier lines). */
export function latestForMember(dir: string, memberId: string): Map<string, DecisionEntry> {
  const out = new Map<string, DecisionEntry>()
  for (const line of readLog(decisionsPath(dir, memberId))) {
    const entry = line as unknown as DecisionEntry
    if (entry.kind !== 'decision' || typeof entry.recordId !== 'string') continue
    out.set(entry.recordId, entry)
  }
  return out
}

export interface MemberProgress {
  member: string
  decided: number
  total: number
  byDecision: Record<Decision, number>
  lastTs?: string
}

export function progress(dir: string, memberId: string, total: number): MemberProgress {
  const latest = latestForMember(dir, memberId)
  const byDecision: Record<Decision, number> = { include: 0, exclude: 0, maybe: 0 }
  let lastTs: string | undefined
  for (const entry of latest.values()) {
    if (DECISIONS.includes(entry.decision)) byDecision[entry.decision] += 1
    if (lastTs === undefined || entry.ts > lastTs) lastTs = entry.ts
  }
  return { member: memberId, decided: latest.size, total, byDecision, lastTs }
}

export interface NextResult {
  member: string
  remaining: number
  returned: number
  records: Record[]
}

export function nextRecords(dir: string, memberId: string, limit: number): NextResult {
  const ws = loadWorkspace(dir)
  assertMember(ws.review, memberId)
  const latest = latestForMember(dir, memberId)
  const pending = ws.records.filter((r) => !latest.has(r.id))
  const capped = Math.max(1, Math.min(50, limit))
  return {
    member: memberId,
    remaining: pending.length,
    returned: Math.min(capped, pending.length),
    records: pending.slice(0, capped),
  }
}

export interface DecisionInput {
  recordId: string
  decision: Decision
  reason: string
  note?: string
}

export interface DecideResult {
  written: number
  errors: { recordId: string; message: string }[]
  progress: MemberProgress
}

export function decide(
  dir: string,
  memberId: string,
  inputs: DecisionInput[],
  options: { reopen?: boolean } = {},
): DecideResult {
  const ws = loadWorkspace(dir)
  assertMember(ws.review, memberId)
  const byId = new Map(ws.records.map((r) => [r.id, r]))
  const codebook = ws.review.codebook
  const latest = latestForMember(dir, memberId)
  const resolved = resolutionsByRecord(ws)
  const errors: { recordId: string; message: string }[] = []
  const accepted: Record<string, unknown>[] = []

  for (const input of inputs) {
    const record = byId.get(input.recordId)
    if (record === undefined) {
      errors.push({ recordId: input.recordId, message: 'unknown record id' })
      continue
    }
    if (!DECISIONS.includes(input.decision)) {
      errors.push({ recordId: input.recordId, message: `decision must be one of ${DECISIONS.join('/')}` })
      continue
    }
    const reason = input.reason.trim()
    if (!(reason in codebook)) {
      errors.push({ recordId: input.recordId, message: `reason "${reason}" is not in the codebook` })
      continue
    }
    if (!reason.startsWith(PREFIX[input.decision])) {
      errors.push({
        recordId: input.recordId,
        message: `reason "${reason}" contradicts decision "${input.decision}" (expected prefix ${PREFIX[input.decision]})`,
      })
      continue
    }
    const final = resolved.get(input.recordId)
    if (final !== undefined && final !== input.decision && options.reopen !== true) {
      errors.push({
        recordId: input.recordId,
        message: `record was resolved as "${final}" by both members; pass reopen=true to record a new screening decision`,
      })
      continue
    }
    const previous = latest.get(input.recordId)
    if (previous !== undefined && previous.decision === input.decision && previous.reason === reason) {
      // Same verdict and same reason: a duplicate, not an error. Skip silently.
      continue
    }
    accepted.push({
      kind: 'decision',
      member: memberId,
      recordId: input.recordId,
      decision: input.decision,
      reason,
      note: input.note?.trim() ?? '',
    })
  }

  const written = appendMany(decisionsPath(dir, memberId), accepted)
  return { written: written.length, errors, progress: progress(dir, memberId, ws.records.length) }
}

/** Final decision per record, from resolutions.jsonl. */
export function resolutionsByRecord(ws: Workspace): Map<string, Decision> {
  const out = new Map<string, Decision>()
  const path = join(ws.dir, 'resolutions.jsonl')
  if (!existsSync(path)) return out
  for (const line of readLog(path)) {
    const entry = line as { kind?: string; recordId?: string; final?: Decision }
    if (entry.kind === 'resolution' && typeof entry.recordId === 'string' && entry.final !== undefined) {
      out.set(entry.recordId, entry.final)
    }
  }
  return out
}
