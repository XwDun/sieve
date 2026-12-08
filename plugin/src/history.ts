/**
 * Version-control semantics over the logs — the parts of git that matter for a
 * two-person review, without a .git directory:
 *
 *   branch      one append-only log per member; its head is a content hash
 *   merge       a commit whose two parents are the branch heads it summarised
 *   refs        refs.json: branch heads and the merge history
 *   status      heads, how far each branch moved since the last merge, staleness
 *   diff        what changed between a ref and now — the handoff question
 *   log         the commit list, or one record's full verdict history
 *
 * Every line still carries `prev`/`hash`, so history.jsonl is tamper-evident
 * like the branch logs.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appendLog, canonical, logHead, readLog, sha256, type LogLine, GENESIS } from './log.ts'
import { decisionsPath, type Decision, type Review, type Record, type Workspace } from './workspace.ts'
import { latestForMember, type DecisionEntry } from './screen.ts'

export interface MergeRef {
  id: string
  short: string
  ts: string
  seq: number
  parents: Record<string, string>
  digest: string
  records: number
  agreement: number
  disputes: number
  open: number
}

export interface Refs {
  schema: string
  branches: Record<string, string>
  merges: MergeRef[]
  updatedAt: string
}

const REFS = 'refs.json'
const HISTORY = 'history.jsonl'

export function shortHash(hash: string): string {
  return hash.slice(0, 7)
}

export function historyPath(dir: string): string {
  return join(dir, HISTORY)
}

export function refsPath(dir: string): string {
  return join(dir, REFS)
}

export function readRefs(dir: string): Refs {
  const path = refsPath(dir)
  if (!existsSync(path)) {
    return { schema: 'sieve/refs@1', branches: {}, merges: [], updatedAt: '' }
  }
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as Refs
  return {
    schema: parsed.schema ?? 'sieve/refs@1',
    branches: parsed.branches ?? {},
    merges: parsed.merges ?? [],
    updatedAt: parsed.updatedAt ?? '',
  }
}

export function writeRefs(dir: string, refs: Refs): void {
  refs.updatedAt = new Date().toISOString()
  writeFileSync(refsPath(dir), `${JSON.stringify(refs, null, 2)}\n`, 'utf8')
}

export function currentHeads(dir: string, review: Review): Record<string, string> {
  const heads: Record<string, string> = {}
  for (const member of review.members) {
    heads[member.id] = logHead(readLog(decisionsPath(dir, member.id)))
  }
  return heads
}

export interface MergeCommitInput {
  heads: Record<string, string>
  digest: string
  records: number
  agreement: number
  disputes: number
  open: number
}

/** Append a merge commit whose parents are the branch heads it summarised. */
export function appendMergeCommit(dir: string, input: MergeCommitInput): MergeRef {
  const entry = appendLog(historyPath(dir), {
    kind: 'merge',
    parents: input.heads,
    digest: input.digest,
    records: input.records,
    agreement: input.agreement,
    disputes: input.disputes,
    open: input.open,
  })
  const ref: MergeRef = {
    id: String(entry.hash),
    short: shortHash(String(entry.hash)),
    ts: String(entry.ts),
    seq: Number(entry.seq),
    parents: input.heads,
    digest: input.digest,
    records: input.records,
    agreement: input.agreement,
    disputes: input.disputes,
    open: input.open,
  }
  const refs = readRefs(dir)
  refs.branches = input.heads
  refs.merges.push(ref)
  writeRefs(dir, refs)
  return ref
}

export function mergeHistory(dir: string): MergeRef[] {
  return readRefs(dir).merges
}

export function lastMerge(dir: string): MergeRef | undefined {
  const merges = mergeHistory(dir)
  return merges[merges.length - 1]
}

/** Resolve a ref name: merge short id / full id, branch id, "HEAD", or "empty". */
export function resolveRef(
  dir: string,
  review: Review,
  name: string | undefined,
): { label: string; heads: Record<string, string | undefined>; since?: string } {
  const refs = readRefs(dir)
  if (name === undefined || name === 'HEAD') {
    const last = refs.merges[refs.merges.length - 1]
    if (last === undefined) return { label: 'empty (no merge yet)', heads: emptyHeads(review) }
    return { label: `${last.short} (merge @ ${last.ts})`, heads: last.parents, since: last.ts }
  }
  if (name === 'empty') return { label: 'empty (start)', heads: emptyHeads(review) }
  const merge = refs.merges.find((m) => m.id === name || m.short === name)
  if (merge !== undefined) return { label: `${merge.short} (merge @ ${merge.ts})`, heads: merge.parents, since: merge.ts }
  if (review.members.some((m) => m.id === name)) {
    const heads = emptyHeads(review)
    heads[name] = currentHeads(dir, review)[name]
    return { label: `branch ${name}`, heads }
  }
  throw new Error(`unknown ref "${name}"; use a merge id, a branch id, HEAD or empty`)
}

function emptyHeads(review: Review): Record<string, string | undefined> {
  const heads: Record<string, string | undefined> = {}
  for (const member of review.members) heads[member.id] = undefined
  return heads
}

/** Latest decision per record for one member, truncated at a commit hash. */
export function latestAt(dir: string, memberId: string, refHash: string | undefined): Map<string, DecisionEntry> {
  const out = new Map<string, DecisionEntry>()
  if (refHash === undefined || refHash === GENESIS) return out
  const lines = readLog(decisionsPath(dir, memberId)) as unknown as DecisionEntry[]
  let found = false
  for (const line of lines) {
    if (line.kind === 'decision') out.set(line.recordId, line)
    if (line.hash === refHash) {
      found = true
      break
    }
  }
  if (!found) throw new Error(`ref ${shortHash(refHash)} not found in ${memberId}'s log`)
  return out
}

export interface BranchState {
  member: string
  head: string
  decided: number
  aheadOfMerge: number
  lastTs?: string
}

export function branchStates(dir: string, review: Review, total: number): BranchState[] {
  const refs = readRefs(dir)
  const last = refs.merges[refs.merges.length - 1]
  return review.members.map((member) => {
    const lines = readLog(decisionsPath(dir, member.id)) as unknown as DecisionEntry[]
    const latest = latestForMember(dir, member.id)
    let lastTs: string | undefined
    for (const entry of latest.values()) if (lastTs === undefined || entry.ts > lastTs) lastTs = entry.ts
    const parent = last?.parents?.[member.id]
    let ahead = 0
    if (parent === undefined) {
      ahead = lines.length
    } else {
      const index = lines.findIndex((line) => line.hash === parent)
      ahead = index < 0 ? lines.length : lines.length - index - 1
    }
    return {
      member: member.id,
      head: shortHash(logHead(lines)),
      decided: Math.min(latest.size, total),
      aheadOfMerge: ahead,
      lastTs,
    }
  })
}

export interface Change {
  recordId: string
  member: string
  before?: { decision: Decision; reason: string; ts: string }
  after?: { decision: Decision; reason: string; ts: string }
  kind: 'added' | 'changed'
}

export interface DiffResult {
  from: string
  to: string
  changes: Change[]
  newResolutions: { recordId: string; final: Decision; note: string; ts: string }[]
  headMoved: { member: string; from?: string; to: string }[]
}

export function diffSince(
  dir: string,
  review: Review,
  fromName: string | undefined,
  records: Record[],
): DiffResult {
  const from = resolveRef(dir, review, fromName)
  const toHeads = currentHeads(dir, review)
  const toLabel = Object.entries(toHeads)
    .map(([id, hash]) => `${id}@${shortHash(hash)}`)
    .join(' ')

  const before = new Map<string, Map<string, DecisionEntry>>()
  const after = new Map<string, Map<string, DecisionEntry>>()
  for (const member of review.members) {
    before.set(member.id, latestAt(dir, member.id, from.heads[member.id]))
    after.set(member.id, latestAt(dir, member.id, toHeads[member.id]))
  }
  const changes: Change[] = []
  for (const record of records) {
    for (const member of review.members) {
      const b = before.get(member.id)?.get(record.id)
      const a = after.get(member.id)?.get(record.id)
      if (b === undefined && a === undefined) continue
      if (b !== undefined && a !== undefined && b.decision === a.decision && b.reason === a.reason) continue
      changes.push({
        recordId: record.id,
        member: member.id,
        before: b === undefined ? undefined : { decision: b.decision, reason: b.reason, ts: b.ts },
        after: a === undefined ? undefined : { decision: a.decision, reason: a.reason, ts: a.ts },
        kind: b === undefined ? 'added' : 'changed',
      })
    }
  }

  const resolutions = readLog(join(dir, 'resolutions.jsonl')) as unknown as {
    kind?: string
    recordId?: string
    final?: Decision
    note?: string
    ts?: string
  }[]
  const since = from.since
  const newResolutions = resolutions
    .filter((r) => r.kind === 'resolution' && (since === undefined || String(r.ts) > since))
    .map((r) => ({ recordId: String(r.recordId), final: r.final as Decision, note: r.note ?? '', ts: String(r.ts) }))

  const headMoved = review.members
    .map((m) => ({ member: m.id, from: from.heads[m.id], to: toHeads[m.id] }))
    .filter((h) => h.from !== h.to)
    .map((h) => ({ member: h.member, from: h.from === undefined ? undefined : shortHash(h.from), to: shortHash(h.to) }))

  return { from: from.label, to: toLabel, changes, newResolutions, headMoved }
}

/** Relative path of a member's branch log, for status output. */
export function branchFile(memberId: string): string {
  return `decisions/${memberId}.jsonl`
}

/** Recompute the tree digest the same way writeMerge does, for staleness checks. */
export function treeDigestOf(digest: string): string {
  return digest
}

export function historyLines(dir: string): LogLine[] {
  return readLog(historyPath(dir))
}

export function refsFingerprint(refs: Refs): string {
  return sha256(canonical({ branches: refs.branches, merges: refs.merges.map((m) => m.id) }))
}
