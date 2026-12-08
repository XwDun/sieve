/**
 * Same code path as the tools, without DSH.
 *
 *   node scripts/sieve-cli.ts init --dir <ws> --records <file> --title "..." --members "kx:K,zz:Z"
 *   node scripts/sieve-cli.ts next --dir <ws> --member kx --limit 10
 *   node scripts/sieve-cli.ts decide --dir <ws> --member kx --json decisions.json
 *   node scripts/sieve-cli.ts decide --dir <ws> --member kx --record R014 --decision exclude --reason X-O
 *   node scripts/sieve-cli.ts merge --dir <ws> [--partial]
 *   node scripts/sieve-cli.ts resolve --dir <ws> --record R014 --final exclude --note "..." [--agreed-by kx,zz]
 *   node scripts/sieve-cli.ts verify --dir <ws> [--allow-incomplete]
 *   node scripts/sieve-cli.ts status --dir <ws>
 *   node scripts/sieve-cli.ts diff --dir <ws> [--from <merge|branch|HEAD|empty>]
 *   node scripts/sieve-cli.ts log --dir <ws> [--record R014] [--limit 20]
 *
 * Used by the sample replay and by CI; the tools call the same functions.
 */
import { readFileSync } from 'node:fs'
import { initWorkspace, loadWorkspace } from '../src/workspace.ts'
import { decide, nextRecords, progress } from '../src/screen.ts'
import { buildMergeView, writeMerge } from '../src/merge.ts'
import { resolveDispute } from '../src/resolve.ts'
import { verifyWorkspace } from '../src/verify.ts'
import { commitLogText, diffText, recordLogText, statusText } from '../src/report.ts'

interface Parsed {
  [key: string]: string | boolean | undefined
}

function parseArgs(argv: string[]): { command: string; flags: Parsed } {
  const [command = 'help', ...rest] = argv
  const flags: Parsed = {}
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i] as string
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = rest[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      i += 1
    } else {
      flags[key] = true
    }
  }
  return { command, flags }
}

function need(flags: Parsed, key: string): string {
  const value = flags[key]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`--${key} is required`)
  return value
}

function members(spec: string): { id: string; name: string }[] {
  return spec.split(',').map((pair) => {
    const [id, name] = pair.split(':')
    if (id === undefined || id.trim().length === 0) throw new Error(`bad --members entry "${pair}"`)
    return { id: id.trim(), name: (name ?? id).trim() }
  })
}

function main(argv: string[]): number {
  const { command, flags } = parseArgs(argv)
  if (command === 'help' || command === '--help') {
    console.log('sieve-cli: init | next | decide | merge | resolve | verify | status | diff | log')
    return 0
  }
  if (command === 'init') {
    const ws = initWorkspace({
      dir: need(flags, 'dir'),
      recordsPath: need(flags, 'records'),
      title: need(flags, 'title'),
      stage: typeof flags.stage === 'string' ? flags.stage : undefined,
      members: members(need(flags, 'members')),
    })
    console.log(`workspace ${ws.dir}: ${ws.records.length} records, members ${ws.review.members.map((m) => m.id).join(',')}`)
    return 0
  }
  if (command === 'next') {
    const dir = need(flags, 'dir')
    const member = need(flags, 'member')
    const limit = typeof flags.limit === 'string' ? Number(flags.limit) : 10
    const result = nextRecords(dir, member, limit)
    console.log(`${member}: ${result.remaining} left, returning ${result.returned}`)
    for (const r of result.records) console.log(`${r.id}\t${r.year ?? ''}\t${r.title}`)
    return 0
  }
  if (command === 'decide') {
    const dir = need(flags, 'dir')
    const member = need(flags, 'member')
    const jsonPath = typeof flags.json === 'string' ? flags.json : undefined
    const inputs =
      jsonPath !== undefined
        ? (JSON.parse(readFileSync(jsonPath, 'utf8')) as { recordId: string; decision: 'include' | 'exclude' | 'maybe'; reason: string; note?: string }[])
        : [
            {
              recordId: need(flags, 'record'),
              decision: need(flags, 'decision') as 'include' | 'exclude' | 'maybe',
              reason: need(flags, 'reason'),
              note: typeof flags.note === 'string' ? flags.note : undefined,
            },
          ]
    const result = decide(dir, member, inputs, { reopen: flags.reopen === true })
    const p = result.progress
    console.log(`${member}: wrote ${result.written}, ${p.decided}/${p.total} (I ${p.byDecision.include} / X ${p.byDecision.exclude} / M ${p.byDecision.maybe})`)
    for (const error of result.errors) console.log(`rejected ${error.recordId}: ${error.message}`)
    return result.errors.length === 0 ? 0 : 2
  }
  if (command === 'merge') {
    const dir = need(flags, 'dir')
    const ws = loadWorkspace(dir)
    const view = buildMergeView(ws)
    if (!view.complete && flags.partial !== true) {
      console.error('screening incomplete; pass --partial for a provisional sheet')
      return 2
    }
    const written = writeMerge(dir, view, ws.review.codebook)
    const open = view.disputes.filter((d) => d.resolved === undefined).length
    console.log(
      `merged: overlap ${view.overlap}, agreement ${(view.percentAgreement * 100).toFixed(1)}%, kappa ` +
        view.pairwise.map((p) => `${p.a}-${p.b}=${p.kappa.toFixed(3)}`).join(' '),
    )
    console.log(`disputes ${view.disputes.length} (open ${open}), reason-only mismatch ${view.reasonMismatch.length}`)
    console.log(`digest ${written.digest}`)
    return 0
  }
  if (command === 'resolve') {
    const dir = need(flags, 'dir')
    const result = resolveDispute(dir, {
      recordId: need(flags, 'record'),
      final: need(flags, 'final') as 'include' | 'exclude' | 'maybe',
      note: typeof flags.note === 'string' ? flags.note : undefined,
      agreedBy: typeof flags['agreed-by'] === 'string' ? String(flags['agreed-by']).split(',') : undefined,
      unilateral: flags.unilateral === true,
    })
    console.log(`resolved ${result.recordId} -> ${result.final}; open ${result.openBefore} -> ${result.openAfter}`)
    return 0
  }
  if (command === 'verify') {
    const dir = need(flags, 'dir')
    const report = verifyWorkspace(dir, { allowIncomplete: flags['allow-incomplete'] === true })
    console.log(report.text)
    return report.ok ? 0 : 1
  }
  if (command === 'progress') {
    const dir = need(flags, 'dir')
    const ws = loadWorkspace(dir)
    for (const m of ws.review.members) {
      const p = progress(dir, m.id, ws.records.length)
      console.log(`${p.member}\t${p.decided}/${p.total}\tI ${p.byDecision.include} X ${p.byDecision.exclude} M ${p.byDecision.maybe}\t${p.lastTs ?? '-'}`)
    }
    return 0
  }
  if (command === 'status') {
    console.log(statusText(need(flags, 'dir')))
    return 0
  }
  if (command === 'diff') {
    console.log(diffText(need(flags, 'dir'), typeof flags.from === 'string' ? flags.from : undefined))
    return 0
  }
  if (command === 'log') {
    const dir = need(flags, 'dir')
    if (typeof flags.record === 'string') {
      console.log(recordLogText(dir, flags.record))
    } else {
      console.log(commitLogText(dir, typeof flags.limit === 'string' ? Number(flags.limit) : 20))
    }
    return 0
  }
  console.error(`unknown command "${command}"`)
  return 2
}

process.exitCode = main(process.argv.slice(2))
