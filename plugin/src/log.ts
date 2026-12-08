/**
 * Append-only, hash-chained logs.
 *
 * Every decision and every resolution is one line of JSON. Each line carries
 * `prev` (the hash of the previous line) and `hash` (sha256 over the canonical
 * form of the line without `hash`). Editing any earlier line breaks that line's
 * own hash and the `prev` of its successor, so `verifyLog` reports the first
 * broken position instead of silently accepting the edit.
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const GENESIS = 'genesis'

export type LogLine = Record<string, unknown>

/** Stable JSON: object keys sorted, no insignificant whitespace. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v)).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function hashLine(body: LogLine): string {
  return sha256(canonical(body))
}

export function readLog(path: string): LogLine[] {
  if (!existsSync(path)) return []
  const raw = readFileSync(path, 'utf8')
  const lines: LogLine[] = []
  raw.split(/\r?\n/).forEach((line, index) => {
    const text = line.trim()
    if (text.length === 0) return
    try {
      lines.push(JSON.parse(text) as LogLine)
    } catch {
      throw new Error(`${path}: line ${index + 1} is not valid JSON`)
    }
  })
  return lines
}

export function logHead(lines: LogLine[]): string {
  if (lines.length === 0) return GENESIS
  const head = lines[lines.length - 1]?.hash
  return typeof head === 'string' ? head : GENESIS
}

export interface ChainStatus {
  ok: boolean
  count: number
  head: string
  brokenAt?: number
  reason?: string
}

/** Recompute the chain; report the first line that does not match. */
export function verifyLog(path: string, lines?: LogLine[]): ChainStatus {
  const entries = lines ?? readLog(path)
  let prev = GENESIS
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i] as LogLine
    const stored = entry.hash
    const body: LogLine = { ...entry }
    delete body.hash
    if (typeof stored !== 'string') {
      return { ok: false, count: entries.length, head: prev, brokenAt: i + 1, reason: 'missing hash field' }
    }
    if (entry.prev !== prev) {
      return {
        ok: false,
        count: entries.length,
        head: prev,
        brokenAt: i + 1,
        reason: `prev does not match line ${i} hash (expected ${prev.slice(0, 12)}…, found ${String(entry.prev).slice(0, 12)}…)`,
      }
    }
    const actual = hashLine(body)
    if (actual !== stored) {
      return {
        ok: false,
        count: entries.length,
        head: prev,
        brokenAt: i + 1,
        reason: `content hash mismatch on line ${i + 1} (stored ${stored.slice(0, 12)}…, recomputed ${actual.slice(0, 12)}…)`,
      }
    }
    prev = stored
  }
  return { ok: true, count: entries.length, head: prev }
}

export function appendLog(path: string, body: LogLine): LogLine {
  mkdirSync(dirname(path), { recursive: true })
  const existing = readLog(path)
  const seq = existing.length + 1
  const prev = logHead(existing)
  const entry: LogLine = { seq, ts: new Date().toISOString(), ...body, prev }
  entry.hash = hashLine(entry)
  appendFileSync(path, `${JSON.stringify(entry)}\n`, 'utf8')
  return entry
}

/**
 * Append many entries in one pass: the log is read once, hashes are chained in
 * memory, and the whole batch is written with a single append. `decide` uses
 * this so screening 600 records does not re-read the log 1200 times.
 */
export function appendMany(path: string, bodies: LogLine[]): LogLine[] {
  if (bodies.length === 0) return []
  mkdirSync(dirname(path), { recursive: true })
  const existing = readLog(path)
  let seq = existing.length
  let prev = logHead(existing)
  const written: LogLine[] = []
  const ts = new Date().toISOString()
  for (const body of bodies) {
    seq += 1
    const entry: LogLine = { seq, ts, ...body, prev }
    entry.hash = hashLine(entry)
    prev = String(entry.hash)
    written.push(entry)
  }
  appendFileSync(path, `${written.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8')
  return written
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text.endsWith('\n') ? text : `${text}\n`, 'utf8')
}
