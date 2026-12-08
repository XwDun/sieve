/**
 * Synthetic-data stress test for Sieve.
 *
 * Generates a batch of records with known attributes (population, exposure,
 * outcome, design) and therefore a known inclusion verdict, then simulates two
 * independent screeners with a specified error rate. Because every decision is
 * include/exclude, the merge's dispute list must equal exactly the set of
 * records on which the two screeners differ — which is in turn the set where
 * exactly one of them is wrong. That equality is the property under test.
 *
 * Synthetic records are clearly marked: source = synthetic, no DOI, ids S001….
 * They are not literature and must not be read as such.
 *
 *   node samples/synthetic-120/generate.mjs [n] [outDir]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { initWorkspace, loadWorkspace } from '../../plugin/src/workspace.ts'
import { decide } from '../../plugin/src/screen.ts'
import { buildMergeView, writeMerge } from '../../plugin/src/merge.ts'
import { resolveDispute } from '../../plugin/src/resolve.ts'
import { verifyWorkspace } from '../../plugin/src/verify.ts'

const N = Number(process.argv[2] ?? 120)
const outDir = process.argv[3] ?? 'submission/samples/synthetic-120'
const seed = 20261204

function mulberry32(a) {
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rng = mulberry32(seed)
const pick = (list) => list[Math.floor(rng() * list.length)]

const POP = {
  urban_green: ['urban park', 'neighbourhood green space', 'street greenery', 'urban woodland'],
  urban_blue: ['riverfront promenade', 'urban lakeshore', 'canal-side public space'],
  forest: ['protected forest', 'montane forest reserve'],
  indoor: ['indoor shopping mall', 'air-conditioned atrium'],
  farmland: ['peri-urban farmland', 'agricultural plots'],
}
const OUT = {
  usage: ['visitor counts', 'visit frequency', 'dwell time', 'mobility traces'],
  perception: ['perceived value and visit motivation', 'stated preferences about visits'],
  health_only: ['anxiety scores', 'self-reported wellbeing'],
  ecology: ['land surface temperature', 'vegetation index'],
  design: ['design guidelines', 'circulation layout'],
}
const DES = {
  empirical: ['a two-wave survey', 'anonymised mobile-phone traces', 'on-site pedestrian counts', 'a social-media panel'],
  review: ['a narrative review', 'a commentary'],
}

const records = []
const truth = []
for (let i = 0; i < N; i += 1) {
  const pop = pick(Object.keys(POP))
  const exp = rng() < 0.72 ? 'covid' : 'noncovid'
  const out = pick(Object.keys(OUT))
  const des = rng() < 0.85 ? 'empirical' : 'review'
  const year = 2020 + Math.floor(rng() * 7)
  const popPhrase = pick(POP[pop])
  const outPhrase = pick(OUT[out])
  const desPhrase = pick(DES[des])
  const covid = exp === 'covid'
  const title =
    des === 'review'
      ? `${covid ? 'COVID-19 and' : 'Changes in'} ${popPhrase}: ${desPhrase}`
      : `${covid ? 'Changes in' : 'Determinants of'} ${outPhrase} in ${popPhrase}${covid ? ' during the COVID-19 pandemic' : ''}`
  const abstract =
    des === 'review'
      ? `This ${desPhrase.slice(2)} discusses ${popPhrase}${covid ? ' in the context of COVID-19 restrictions' : ''}, ` +
        `focusing on ${outPhrase}. No primary data are reported; the argument is illustrated with examples from the literature.`
      : `We use ${desPhrase} to study ${outPhrase} in ${popPhrase}${covid ? ' before and during COVID-19 restrictions' : ' over three years'}. ` +
        `The analysis reports ${outPhrase} for ${Math.floor(80 + rng() * 900)} units and compares ${covid ? 'pre-pandemic with restriction periods' : 'seasons'}.`
  const id = `S${String(i + 1).padStart(3, '0')}`
  records.push({
    id,
    title,
    abstract,
    year,
    journal: 'Synthetic fixture (not a real journal)',
    source: 'synthetic',
  })
  const include = ['urban_green', 'urban_blue'].includes(pop) && covid && ['usage', 'perception'].includes(out) && des === 'empirical'
  truth.push({ id, pop, exp, out, des, include })
}

mkdirSync(outDir, { recursive: true })
const csvHeader = ['id', 'title', 'abstract', 'year', 'journal', 'source']
const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
writeFileSync(
  join(outDir, 'batch.csv'),
  [csvHeader.join(','), ...records.map((r) => csvHeader.map((h) => esc(r[h])).join(','))].join('\n') + '\n',
  'utf8',
)
writeFileSync(join(outDir, 'ground-truth.jsonl'), truth.map((t) => JSON.stringify(t)).join('\n') + '\n', 'utf8')

// Two independent screeners. Clear records are judged correctly with high
// probability; borderline ones (blue space, perception-only, reviews) carry a
// higher error rate, which is where the two are most likely to differ.
const truthById = new Map(truth.map((t) => [t.id, t]))
function screen(errorRate) {
  const local = mulberry32(seed + Math.floor(errorRate * 1000))
  return records.map((r) => {
    const t = truthById.get(r.id)
    const borderline = t.pop === 'urban_blue' || t.out === 'perception' || t.des === 'review'
    const p = borderline ? errorRate * 2.4 : errorRate
    const wrong = local() < p
    const include = wrong ? !t.include : t.include
    if (include) {
      const reason = t.pop === 'urban_green' ? 'I-P' : t.pop === 'urban_blue' ? 'I-P' : 'I-O'
      return { recordId: r.id, decision: 'include', reason, note: wrong ? '据摘要判断' : '对象、暴露与结果均符合' }
    }
    const reason = !['urban_green', 'urban_blue'].includes(t.pop)
      ? 'X-P'
      : t.exp !== 'covid'
        ? 'X-E'
        : !['usage', 'perception'].includes(t.out)
          ? 'X-O'
          : 'X-D'
    return { recordId: r.id, decision: 'exclude', reason, note: wrong ? '据摘要判断' : '按标准排除' }
  })
}

const setA = screen(0.05)
const setB = screen(0.09)

const ws = initWorkspace({
  dir: join(outDir, 'review'),
  recordsPath: join(outDir, 'batch.csv'),
  title: `合成数据检验：${N} 条，已知真值（非真实文献）`,
  members: [
    { id: 'sa', name: '模拟筛选人A' },
    { id: 'sb', name: '模拟筛选人B' },
  ],
})

const t0 = Date.now()
const writeA = decide(ws.dir, 'sa', setA)
const writeB = decide(ws.dir, 'sb', setB)
const tDecide = Date.now() - t0

const t1 = Date.now()
const view = buildMergeView(loadWorkspace(ws.dir))
const mergeResult = writeMerge(ws.dir, view, ws.review.codebook)
const tMerge = Date.now() - t1

// Adjudication: every dispute is settled by the stated criteria (i.e. the truth).
const t2 = Date.now()
let resolved = 0
for (const dispute of view.disputes) {
  const t = truthById.get(dispute.record.id)
  resolveDispute(ws.dir, {
    recordId: dispute.record.id,
    final: t.include ? 'include' : 'exclude',
    note: `按 PECO 核对属性：pop=${t.pop}, exp=${t.exp}, out=${t.out}, design=${t.des}`,
  })
  resolved += 1
}
const tResolve = Date.now() - t2
const t3 = Date.now()
const view2 = buildMergeView(loadWorkspace(ws.dir))
writeMerge(ws.dir, view2, ws.review.codebook)
const tMerge2 = Date.now() - t3
const t4 = Date.now()
const report = verifyWorkspace(ws.dir)
const tVerify = Date.now() - t4

const decideById = (set) => new Map(set.map((d) => [d.recordId, d.decision]))
const aById = decideById(setA)
const bById = decideById(setB)

const truthSet = new Set(truth.filter((t) => t.include).map((t) => t.id))
const differing = records.filter((r) => aById.get(r.id) !== bById.get(r.id)).map((r) => r.id)
const disputes = view.disputes.map((d) => d.record.id).sort()
const oneError = records
  .filter((r) => {
    const t = truthById.get(r.id)
    const ea = (aById.get(r.id) === 'include') !== t.include
    const eb = (bById.get(r.id) === 'include') !== t.include
    return ea !== eb
  })
  .map((r) => r.id)
const sharedError = records
  .filter((r) => {
    const t = truthById.get(r.id)
    const ea = (aById.get(r.id) === 'include') !== t.include
    const eb = (bById.get(r.id) === 'include') !== t.include
    return ea && eb && aById.get(r.id) === bById.get(r.id)
  })
  .map((r) => r.id)
const finalDecision = new Map()
for (const [recordId, row] of view2.cells) {
  const resolvedEntry = view2.disputes.find((d) => d.record.id === recordId)?.resolved
  if (resolvedEntry !== undefined) {
    finalDecision.set(recordId, resolvedEntry.final)
    continue
  }
  const decisions = [...row.values()].map((cell) => cell.decision)
  finalDecision.set(recordId, decisions[0])
}
const finalMismatch = records
  .filter((r) => (finalDecision.get(r.id) === 'include') !== truthById.get(r.id).include)
  .map((r) => r.id)
const acc = (id, set) => {
  const t = truthById.get(id)
  return (set.get(id) === 'include') === t.include
}

const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i])
const metrics = {
  records: N,
  truthIncluded: truthSet.size,
  screenerA: { accuracy: setA.filter((d) => acc(d.recordId, aById)).length / N, errors: setA.filter((d) => !acc(d.recordId, aById)).length },
  screenerB: { accuracy: setB.filter((d) => acc(d.recordId, bById)).length / N, errors: setB.filter((d) => !acc(d.recordId, bById)).length },
  differing: differing.length,
  disputes: disputes.length,
  disputeSetEqualsDifferingSet: same([...differing].sort(), disputes),
  oneError: oneError.length,
  disputeSetEqualsOneErrorSet: same([...oneError].sort(), disputes),
  sharedErrorsUndetected: sharedError.length,
  resolved,
  verify: { ok: report.ok, passed: report.checks.filter((c) => c.ok).length, total: report.checks.length },
  finalMismatch: finalMismatch.length,
  finalMismatchEqualsSharedErrors: same([...finalMismatch].sort(), [...sharedError].sort()),
  disputedAllMatchTruth: view2.disputes.every((d) => {
    const t = truthById.get(d.record.id)
    return (d.resolved?.final === 'include') === t.include
  }),
  timingMs: { decide: tDecide, merge: tMerge, resolve: tResolve, merge2: tMerge2, verify: tVerify },
  digest: mergeResult.digest,
}

const lines = []
lines.push(`# 合成数据检验：${N} 条，已知真值`)
lines.push('')
lines.push('合成记录由本目录的 `generate.mjs` 按固定种子生成（seed 20261204），来源标记为 `synthetic`，无 DOI；')
lines.push('它们不是文献，只用于检验合并逻辑与规模。')
lines.push('')
lines.push('| 指标 | 值 |')
lines.push('| --- | --- |')
lines.push(`| 记录数 | ${metrics.records} |`)
lines.push(`| 真值应纳入 | ${metrics.truthIncluded} |`)
lines.push(`| 筛选人 A 准确率 | ${(metrics.screenerA.accuracy * 100).toFixed(1)}%（${metrics.screenerA.errors} 条错判） |`)
lines.push(`| 筛选人 B 准确率 | ${(metrics.screenerB.accuracy * 100).toFixed(1)}%（${metrics.screenerB.errors} 条错判） |`)
lines.push(`| 两人判定不同 | ${metrics.differing} 条 |`)
lines.push(`| 合并输出的分歧 | ${metrics.disputes} 条 |`)
lines.push(`| 分歧集合 = 判定不同集合 | ${metrics.disputeSetEqualsDifferingSet ? '是' : '否'} |`)
lines.push(`| 分歧集合 = 恰一人错判集合 | ${metrics.disputeSetEqualsOneErrorSet ? '是' : '否'} |`)
lines.push(`| 两人错在同一处的记录（合并抓不到） | ${metrics.sharedErrorsUndetected} 条 |`)
lines.push(`| 定案条数 | ${metrics.resolved} |`)
lines.push(`| 分歧记录定案后全部与真值一致 | ${metrics.disputedAllMatchTruth ? '是' : '否'} |`)
lines.push(`| 定案后仍与真值不一致 | ${metrics.finalMismatch} 条（${metrics.finalMismatchEqualsSharedErrors ? '恰好是两人同错的那些，合并按设计抓不到' : '与两人同错集合不一致'}） |`)
lines.push(`| verify | ${metrics.verify.ok ? 'PASS' : 'FAIL'}（${metrics.verify.passed}/${metrics.verify.total}） |`)
lines.push(`| 耗时 | decide ${metrics.timingMs.decide} ms · merge ${metrics.timingMs.merge} ms · resolve ${metrics.timingMs.resolve} ms · merge2 ${metrics.timingMs.merge2} ms · verify ${metrics.timingMs.verify} ms |`)
lines.push(`| 合并提交树摘要 | ${metrics.digest.slice(0, 12)}… |`)
lines.push('')
lines.push('结论的适用范围：这张表检验的是"合并是否恰好列出两人判定不同的记录、定案后哪些仍然偏离真值"，')
lines.push('以及在这个规模上的耗时。它不检验判断质量——两人的判定由脚本按设定错误率生成；')
lines.push('两人错在同一处时没有分歧可列，这是双人筛选本身的盲区，不是插件能补的。')

writeFileSync(join(outDir, 'report.md'), lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n'))
