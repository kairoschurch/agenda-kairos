import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

/** Fuso da igreja. O Brasil não tem horário de verão desde 2019, mas usamos o fuso nomeado por segurança. */
export const TZ = 'America/Sao_Paulo'

/** Datas "puras" (sem hora) circulam como texto 'yyyy-MM-dd' para evitar problemas de fuso. */
export type DateKey = string

export const WEEKDAYS_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
export const WEEKDAYS_ABBR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
export const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
export const WEEKDAYS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados']
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const pad = (n: number) => String(n).padStart(2, '0')

export function keyFromParts(y: number, m: number, d: number): DateKey {
  return `${y}-${pad(m)}-${pad(d)}`
}
export function parseKey(k: DateKey): { y: number; m: number; d: number } {
  const [y, m, d] = k.split('-').map(Number)
  return { y, m, d }
}
function keyToUtc(k: DateKey): number {
  const { y, m, d } = parseKey(k)
  return Date.UTC(y, m - 1, d)
}
function utcToKey(ms: number): DateKey {
  const dt = new Date(ms)
  return keyFromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}
export function addDays(k: DateKey, n: number): DateKey {
  return utcToKey(keyToUtc(k) + n * 86400000)
}
export function addMonthsKey(k: DateKey, n: number): DateKey {
  const { y, m } = parseKey(k)
  const total = y * 12 + (m - 1) + n
  return keyFromParts(Math.floor(total / 12), (total % 12) + 1, 1)
}
export function diffDays(a: DateKey, b: DateKey): number {
  return Math.round((keyToUtc(a) - keyToUtc(b)) / 86400000)
}
/** 0 = domingo */
export function weekday(k: DateKey): number {
  return new Date(keyToUtc(k)).getUTCDay()
}
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
export function monthKey(k: DateKey): string {
  return k.slice(0, 7)
}
export function firstOfMonth(k: DateKey): DateKey {
  return k.slice(0, 8) + '01'
}
export function lastOfMonth(k: DateKey): DateKey {
  const { y, m } = parseKey(k)
  return keyFromParts(y, m, daysInMonth(y, m))
}

/** Hoje no fuso da igreja */
export function todayKey(): DateKey {
  return format(new TZDate(Date.now(), TZ), 'yyyy-MM-dd')
}

/** Data (yyyy-MM-dd) de um instante no fuso da igreja */
export function dateKeyOf(iso: string): DateKey {
  return format(new TZDate(iso, TZ), 'yyyy-MM-dd')
}
/** Hora (HH:mm) de um instante no fuso da igreja */
export function timeOf(iso: string): string {
  return format(new TZDate(iso, TZ), 'HH:mm')
}

/** Monta um instante (ISO com fuso) a partir de data + hora locais da igreja */
export function makeIso(k: DateKey, time: string): string {
  const { y, m, d } = parseKey(k)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, TZ).getTime()).toISOString()
}

export function fmt(iso: string, pattern: string): string {
  return format(new TZDate(iso, TZ), pattern, { locale: ptBR })
}
export function fmtKey(k: DateKey, pattern: string): string {
  const { y, m, d } = parseKey(k)
  return format(new Date(y, m - 1, d, 12), pattern, { locale: ptBR })
}
/** "13/02/2027" */
export const fmtShort = (k: DateKey) => fmtKey(k, 'dd/MM/yyyy')
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "Sáb, 13 de fev" */
export const fmtDay = (k: DateKey) => cap(fmtKey(k, "EEE, d 'de' MMM"))

/** Faixa de horário de um evento ("19:00–22:00", "13/02 19:00 → 15/02 12:00") */
export function fmtRange(starts: string, ends: string, tbd = false): string {
  if (tbd) return 'Horário a definir'
  const sameDay = dateKeyOf(starts) === dateKeyOf(new Date(new Date(ends).getTime() - 1).toISOString())
  if (sameDay) return `${timeOf(starts)}–${timeOf(ends)}`
  return `${fmt(starts, 'dd/MM HH:mm')} → ${fmt(ends, 'dd/MM HH:mm')}`
}

export function monthLabel(k: DateKey): string {
  const { y, m } = parseKey(k)
  return `${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)} ${y}`
}

/** Soma meses mantendo o dia (limitado ao último dia do mês), como o Postgres faz */
export function addMonthsExact(k: DateKey, n: number): DateKey {
  const { y, m, d } = parseKey(k)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return keyFromParts(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}
