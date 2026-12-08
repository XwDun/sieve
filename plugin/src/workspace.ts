/**
 * Workspace layout, record import, and review metadata.
 *
 *   <dir>/review.json              review definition, members, reason codebook
 *   <dir>/records.jsonl            the screening batch (one record per line)
 *   <dir>/decisions/<member>.jsonl append-only decision log per member
 *   <dir>/resolutions.jsonl        append-only log of resolved disagreements
 *   <dir>/merge/                   derived artifacts (agreement, disputes, sheet)
 *
 * records.jsonl is never rewritten after init; review.json stores its sha256 so
 * `verify` can prove the batch a decision refers to is the batch on disk.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, sha256, GENESIS } from './log.ts'

export type Decision = 'include' | 'exclude' | 'maybe'

export interface Member {
  id: string
  name: string
  role?: string
}

export interface Review {
  schema: 'sieve/review@1'
  title: string
  stage: string
  createdAt: string
  members: Member[]
  criteria: string[]
  codebook: Record<string, string>
  recordCount: number
  recordsHash: string
}

export interface Record {
  id: string
  title: string
  abstract: string
  year?: number
  doi?: string
  journal?: string
  authors?: string
  url?: string
  source?: string
}

export interface Workspace {
  dir: string
  review: Review
  records: Record[]
  recordsHash: string
}

const ID_ALIASES = ['id', 'recordid', 'record_id', 'key', 'zotero_key', 'citekey', 'label']
const TITLE_ALIASES = ['title', 'document title', 'article title']
const ABSTRACT_ALIASES = ['abstract', 'abstract note', 'summary', 'abstract_text']
const YEAR_ALIASES = ['year', 'publication year', 'publication_year', 'date']
const DOI_ALIASES = ['doi']
const JOURNAL_ALIASES = ['journal', 'publication title', 'journal_title', 'container title', 'source']
const AUTHOR_ALIASES = ['authors', 'author', 'author names', 'creator']
const URL_ALIASES = ['url', 'link', 'landing page url']

function normalizeKey(key: string): string {
  return key.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function pick(row: Record<string, unknown>, aliases: string[]): string | undefined {
  const lower = new Map<string, unknown>()
  for (const [k, v] of Object.entries(row)) lower.set(normalizeKey(k), v)
  for (const alias of aliases) {
    const value = lower.get(alias)
    if (typeof value === 'string' && value.trim().length > 0) return value.trim()
    if (typeof value === 'number') return String(value)
  }
  return undefined
}

/** RFC4180-ish CSV/TSV parser: quotes, escaped quotes, embedded newlines. */
export function parseDelimited(text: string, delimiter = ','): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i] as string
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"' && field.length === 0) {
      quoted = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1
      row.push(field)
      if (row.some((cell) => cell.trim().length > 0)) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  row.push(field)
  if (row.some((cell) => cell.trim().length > 0)) rows.push(row)
  if (rows.length === 0) return []
  const header = rows[0] as string[]
  return rows.slice(1).map((cells) => {
    const out: Record<string, string> = {}
    header.forEach((name, index) => {
      out[name] = cells[index] ?? ''
    })
    return out
  })
}

function inferDelimiter(text: string): string {
  const head = text.split(/\r?\n/, 1)[0] ?? ''
  const tabs = (head.match(/\t/g) ?? []).length
  const commas = (head.match(/,/g) ?? []).length
  return tabs > commas ? '\t' : ','
}

function toYear(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const match = value.match(/(19|20)\d{2}/)
  return match === null ? undefined : Number(match[0])
}

export function importRecords(path: string): Record[] {
  const text = readFileSync(path, 'utf8')
  const ext = path.toLowerCase().slice(path.lastIndexOf('.'))
  let rows: Record<string, unknown>[]
  if (ext === '.jsonl' || ext === '.ndjson') {
    rows = text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line, i) => {
        try {
          return JSON.parse(line) as Record<string, unknown>
        } catch {
          throw new Error(`${path}: line ${i + 1} is not valid JSON`)
        }
      })
  } else if (ext === '.json') {
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) throw new Error(`${path}: expected a JSON array of records`)
    rows = parsed as Record<string, unknown>[]
  } else {
    rows = parseDelimited(text, inferDelimiter(text))
  }

  const seen = new Set<string>()
  const records: Record[] = rows.map((row, index) => {
    const title = pick(row, TITLE_ALIASES)
    if (title === undefined) throw new Error(`${path}: row ${index + 2} has no title column`)
    let id = pick(row, ID_ALIASES)
    if (id === undefined) id = `R${String(index + 1).padStart(3, '0')}`
    if (seen.has(id)) throw new Error(`${path}: duplicate record id "${id}"`)
    seen.add(id)
    const doi = pick(row, DOI_ALIASES)
    return {
      id,
      title,
      abstract: pick(row, ABSTRACT_ALIASES) ?? '',
      year: toYear(pick(row, YEAR_ALIASES)),
      doi,
      journal: pick(row, JOURNAL_ALIASES),
      authors: pick(row, AUTHOR_ALIASES),
      url: pick(row, URL_ALIASES) ?? (doi === undefined ? undefined : `https://doi.org/${doi}`),
      source: pick(row, ['source', 'database', 'provider']),
    }
  })
  return records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

export function recordsJsonl(records: Record[]): string {
  return `${records.map((r) => JSON.stringify(r)).join('\n')}\n`
}

export function recordsHash(records: Record[]): string {
  return sha256(recordsJsonl(records))
}

export function decisionsPath(dir: string, memberId: string): string {
  return join(dir, 'decisions', `${memberId}.jsonl`)
}

export function loadWorkspace(dir: string): Workspace {
  const reviewPath = join(dir, 'review.json')
  const recordsPath = join(dir, 'records.jsonl')
  if (!existsSync(reviewPath)) throw new Error(`not a sieve workspace (no review.json): ${dir}`)
  if (!existsSync(recordsPath)) throw new Error(`not a sieve workspace (no records.jsonl): ${dir}`)
  const review = JSON.parse(readFileSync(reviewPath, 'utf8')) as Review
  const raw = readFileSync(recordsPath, 'utf8')
  const records = raw
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record)
  return { dir, review, records, recordsHash: sha256(raw) }
}

export interface InitOptions {
  dir: string
  recordsPath: string
  title: string
  stage?: string
  members: Member[]
  criteria?: string[]
  codebook?: Record<string, string>
}

export const DEFAULT_CODEBOOK: Record<string, string> = {
  'I-P': '纳入：研究对象是城市绿地/公园（含街道绿化、滨水绿地）',
  'I-E': '纳入：以疫情或防疫政策作为暴露或时间背景',
  'I-O': '纳入：报告使用量、访客量或使用行为的量化结果',
  'I-D': '纳入：实证研究（观测、调查、传感器、手机信令等）',
  'X-P': '排除：研究对象不是城市绿地（如室内、农田、森林保护区）',
  'X-E': '排除：与疫情/政策无关，且不属于可比基线',
  'X-O': '排除：不报告使用量或使用行为（如仅讨论心理健康、仅设计导则）',
  'X-D': '排除：综述、评论、社论、建模框架，无原始数据',
  'X-DUP': '排除：重复记录（与另一编号为同一研究）',
  'X-LANG': '排除：非中英文，且无可用摘要',
  'M-NEED': '待定：缺少摘要或关键信息，需查全文后再定',
}

export function initWorkspace(options: InitOptions): Workspace {
  const dir = options.dir
  const reviewPath = join(dir, 'review.json')
  if (existsSync(reviewPath)) {
    throw new Error(`workspace already initialised: ${reviewPath} (choose a new directory)`)
  }
  const records = importRecords(options.recordsPath)
  if (records.length === 0) throw new Error('no records imported')
  if (options.members.length < 2) throw new Error('at least two members are required for a mergeable review')
  const ids = new Set(options.members.map((m) => m.id))
  if (ids.size !== options.members.length) throw new Error('member ids must be unique')

  mkdirSync(join(dir, 'decisions'), { recursive: true })
  const jsonl = recordsJsonl(records)
  writeFileSync(join(dir, 'records.jsonl'), jsonl, 'utf8')
  const review: Review = {
    schema: 'sieve/review@1',
    title: options.title,
    stage: options.stage ?? 'title-abstract',
    createdAt: new Date().toISOString(),
    members: options.members,
    criteria: options.criteria ?? [],
    codebook: options.codebook ?? DEFAULT_CODEBOOK,
    recordCount: records.length,
    recordsHash: sha256(jsonl),
  }
  writeFileSync(reviewPath, `${JSON.stringify(review, null, 2)}\n`, 'utf8')
  for (const member of options.members) {
    const path = decisionsPath(dir, member.id)
    if (!existsSync(path)) writeFileSync(path, '', 'utf8')
  }
  writeFileSync(join(dir, 'resolutions.jsonl'), '', 'utf8')
  writeFileSync(join(dir, 'README.md'), workspaceReadme(review), 'utf8')
  return { dir, review, records, recordsHash: review.recordsHash }
}

export function workspaceReadme(review: Review): string {
  const memberList = review.members.map((m) => `- \`${m.id}\` — ${m.name}`).join('\n')
  return `# ${review.title}

筛选阶段：${review.stage} · 记录数：${review.recordCount}

## 成员

${memberList}

## 目录

| 路径 | 内容 |
| --- | --- |
| \`records.jsonl\` | 待筛记录（初始化后不再改动，哈希记在 \`review.json\`） |
| \`decisions/<成员>.jsonl\` | 每位成员自己的判定日志，只追加，逐条哈希链接 |
| \`resolutions.jsonl\` | 分歧记录经讨论后的最终决定 |
| \`merge/disagreements.md\` | 只列分歧的讨论单（合并后生成） |
| \`merge/agreement.json\` | 一致性统计与两份日志的哈希 |

## 约定

1. 各自只看 \`records.jsonl\`，用 \`sieve_next\` 取自己尚未判定的记录；插件不返回对方的判定。
2. 判定写进各自的日志，一条记录一条；改主意就再写一条，旧条目保留。
3. 两边都完成后跑 \`sieve_merge\`：只输出判定不同的记录，并留下一个合并提交。
4. 讨论后用 \`sieve_resolve\` 写入最终决定，双方署名；再跑一次 \`sieve_merge\`。
5. 交稿前跑 \`sieve_verify\`（13 项）：日志链、覆盖、计数、合并产物是否与日志一致。
6. 任何时候用 \`sieve_status\` 看分支头与是否过期，用 \`sieve_diff\` 看对方自上次合并改了什么，用 \`sieve_log\` 看某条文献的判定轨迹。

理由编码见 \`review.json\` 的 \`codebook\`；纳入用 \`I-\`，排除用 \`X-\`，待定用 \`M-\`。
`
}

export function reviewDigest(review: Review): string {
  return sha256(canonical(review))
}
