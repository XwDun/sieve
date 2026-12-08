/**
 * Contract smoke test without launching DSH.
 *
 * Registers the plugin against a fake `ctx`, then drives the six tools through
 * their declared `execute` entry points on a throwaway workspace. Checks the
 * registration surface, one full screening round trip, and that a tampered log
 * is caught by sieve_verify.
 *
 *   node scripts/smoke.ts
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../src/index.ts'

interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: { schema: unknown; render: (args: unknown, value: unknown) => unknown }
  timeoutMs?: number
  isConcurrencySafe?: () => boolean
  presentCall?: (args: unknown) => unknown
  presentResult?: (args: unknown, result: unknown) => unknown
  execute: (args: unknown, exec: { signal?: AbortSignal }) => Promise<unknown>
}

const tools = new Map<string, ToolDef>()
const fakeCtx = {
  tools: {
    register(def: ToolDef) {
      tools.set(def.name, def)
    },
  },
}

apply(fakeCtx as never)

const failures: string[] = []
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail.length > 0 ? ` — ${detail}` : ''}`)
  if (!ok) failures.push(name)
}

const expected = [
  'sieve_init',
  'sieve_next',
  'sieve_decide',
  'sieve_merge',
  'sieve_resolve',
  'sieve_verify',
  'sieve_status',
  'sieve_diff',
  'sieve_log',
]
check('nine tools registered', expected.every((n) => tools.has(n)), [...tools.keys()].join(', '))

for (const name of expected) {
  const def = tools.get(name)
  if (def === undefined) continue
  check(`${name}: schema + render`, typeof def.output.schema === 'object' && typeof def.output.render === 'function')
  check(`${name}: timeout declared`, typeof def.timeoutMs === 'number')
  check(`${name}: description long enough`, def.description.length > 80)
  const params = def.parameters as { type?: unknown; properties?: unknown; required?: unknown }
  const properties = (params.properties ?? {}) as Record<string, unknown>
  const required = Array.isArray(params.required) ? (params.required as string[]) : []
  const nestedBadRequired = Object.values(properties).some(
    (value) => typeof value === 'object' && value !== null && 'required' in (value as object) && typeof (value as { required?: unknown }).required !== 'object',
  )
  check(
    `${name}: parameters are JSON Schema for an object`,
    params.type === 'object' && Object.keys(properties).length > 0 && required.every((k) => k in properties) && !nestedBadRequired,
    `properties ${Object.keys(properties).join(', ')}`,
  )
  let presenterSafe = true
  try {
    def.presentCall?.({})
    def.presentResult?.({}, { content: [{ type: 'text', text: 'x' }] })
  } catch {
    presenterSafe = false
  }
  check(`${name}: presenters tolerate partial args`, presenterSafe)
}

const dir = mkdtempSync(join(tmpdir(), 'sieve-smoke-'))
const csv = [
  'id,title,abstract,year,doi',
  '"R001","Park visitation during the first lockdown","We use mobile phone data to measure park visits in 20 cities during lockdown.",2021,"10.1000/a"',
  '"R002","Green space and mental health in the pandemic","A survey of residents reports anxiety, not park use.",2021,"10.1000/b"',
  '"R003","Urban green space cooling during COVID-19","Land surface temperature analysis of parks.",2022,"10.1000/c"',
  '"R004","Visitors to urban parks before and after restrictions","Counter data from 12 parks, two years.",2022,"10.1000/d"',
].join('\n')
const csvPath = join(dir, 'batch.csv')
writeFileSync(csvPath, csv, 'utf8')

async function run(name: string, args: Record<string, unknown>): Promise<string> {
  const def = tools.get(name)
  if (def === undefined) throw new Error(`missing tool ${name}`)
  const rendered = (await def.execute(args, {})) as string
  const blocks = def.output.render(args, rendered) as { text: string }[]
  return blocks.map((b) => b.text).join('\n')
}

const ws = join(dir, 'review')
console.log('')
console.log((await run('sieve_init', {
  dir: ws,
  records: csvPath,
  title: 'Smoke: park use during COVID-19',
  members: [{ id: 'kx', name: 'K' }, { id: 'zz', name: 'Z' }],
})).split('\n')[0])

const queue = await run('sieve_next', { dir: ws, member: 'kx', limit: 4 })
check('next returns unscreened records', queue.includes('R001') && queue.includes('待筛 4 条'))

await run('sieve_decide', {
  dir: ws,
  member: 'kx',
  decisions: [
    { recordId: 'R001', decision: 'include', reason: 'I-P', note: '手机信令，直接测访客量' },
    { recordId: 'R002', decision: 'exclude', reason: 'X-O', note: '只报告心理健康' },
    { recordId: 'R003', decision: 'exclude', reason: 'X-O' },
    { recordId: 'R004', decision: 'include', reason: 'I-O' },
  ],
})
await run('sieve_decide', {
  dir: ws,
  member: 'zz',
  decisions: [
    { recordId: 'R001', decision: 'include', reason: 'I-P' },
    { recordId: 'R002', decision: 'exclude', reason: 'X-P' },
    { recordId: 'R003', decision: 'include', reason: 'I-E', note: '疫情期间的降温效应，可能与使用相关' },
    { recordId: 'R004', decision: 'include', reason: 'I-O' },
  ],
})

const rejectedText = await run('sieve_decide', {
  dir: ws,
  member: 'kx',
  decisions: [{ recordId: 'R002', decision: 'exclude', reason: 'I-O' }],
})
check('codebook prefix mismatch is rejected', rejectedText.includes('被拒 1 条'), rejectedText.split('\n')[0])

const mergeText = await run('sieve_merge', { dir: ws })
check('merge reports disagreement count', mergeText.includes('分歧 1 条'), mergeText.split('\n')[0])
check('merge prints a content-addressed commit', /合并提交 [0-9a-f]{7}/.test(mergeText), mergeText.split('\n').find((l) => l.startsWith('合并提交')) ?? '')

const statusBefore = await run('sieve_status', { dir: ws })
check('status shows branches and last merge', statusBefore.includes('分支 kx') && statusBefore.includes('最近合并'), statusBefore.split('\n')[1] ?? '')
check('status reports clean merge artifacts', statusBefore.includes('与当前日志一致'))

const diffBefore = await run('sieve_diff', { dir: ws })
check('diff is empty right after a merge', diffBefore.includes('无变化'), diffBefore.split('\n')[0])

const sheet = readFileSync(join(ws, 'merge', 'disagreements.md'), 'utf8')
check('sheet lists only the disputed record', sheet.includes('## R003 ') && !sheet.includes('## R001 '))

const resolveText = await run('sieve_resolve', {
  dir: ws,
  recordId: 'R003',
  final: 'exclude',
  note: '核对摘要：只有地表温度，没有使用量，按 X-O 排除',
})
check('resolve records the agreed outcome', resolveText.includes('R003 → exclude'))

// A new verdict after the merge must show up in diff and make the merge stale.
await run('sieve_decide', {
  dir: ws,
  member: 'zz',
  decisions: [{ recordId: 'R004', decision: 'include', reason: 'I-P', note: '按人群口径记理由' }],
})
const diffAfter = await run('sieve_diff', { dir: ws })
check('diff lists the new verdict against the last merge', diffAfter.includes('R004') && diffAfter.includes('zz'), diffAfter.split('\n')[0])
check('diff also reports the new resolution', diffAfter.includes('新定案') && diffAfter.includes('R003'), diffAfter.split('\n')[0])

const statusAfter = await run('sieve_status', { dir: ws })
check('status flags stale merge artifacts', statusAfter.includes('已过期'), statusAfter.split('\n')[statusAfter.split('\n').length - 2] ?? '')

const staleVerify = await run('sieve_verify', { dir: ws })
check('verify fails while the merge is stale', staleVerify.startsWith('FAIL') && staleVerify.includes('merge'), staleVerify.split('\n')[0])

await run('sieve_merge', { dir: ws })
const logText = await run('sieve_log', { dir: ws })
check('log lists merge commits newest first', (logText.match(/merge/g) ?? []).length >= 2, logText.split('\n')[2] ?? '')

const recordLog = await run('sieve_log', { dir: ws, recordId: 'R003' })
check('record log shows both members and the resolution', recordLog.includes('kx') && recordLog.includes('zz') && recordLog.includes('定案'), recordLog.split('\n')[2] ?? '')

const verifyText = await run('sieve_verify', { dir: ws })
const failedChecks = verifyText
  .split('\n')
  .filter((line) => line.startsWith('✗'))
  .join(' | ')
check('verify passes on a clean workspace', verifyText.startsWith('PASS'), failedChecks.length > 0 ? failedChecks : verifyText.split('\n')[0])
check('verify checks history and refs', verifyText.includes('history') && verifyText.includes('refs'), verifyText.split('\n')[0])

// Tamper: rewrite one decision line's verdict, leaving the hash in place.
const logPath = join(ws, 'decisions', 'zz.jsonl')
const lines = readFileSync(logPath, 'utf8').trim().split('\n')
const target = JSON.parse(lines[0] as string) as { decision: string }
target.decision = 'exclude'
lines[0] = JSON.stringify(target)
writeFileSync(logPath, `${lines.join('\n')}\n`, 'utf8')
const verifyAfter = await run('sieve_verify', { dir: ws })
check('verify catches a tampered log line', verifyAfter.startsWith('FAIL') && verifyAfter.includes('chains'), verifyAfter.split('\n')[0])

console.log('')
if (failures.length > 0) {
  console.log(`FAILED: ${failures.join('; ')}`)
  process.exitCode = 1
} else {
  console.log('all checks passed')
  console.log(`workspace used: ${ws}`)
}
