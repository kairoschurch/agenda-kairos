import {
  addDays, daysInMonth, diffDays, fmtShort, keyFromParts, parseKey, weekday,
  WEEKDAYS, WEEKDAYS_PLURAL, type DateKey,
} from './dates'

export type RecurrenceType = 'none' | 'weekly' | 'biweekly' | 'monthly_day' | 'monthly_nth' | 'dates'
export type EndMode = 'until' | 'count' | 'year_end'

export interface Recurrence {
  type: RecurrenceType
  /** Primeira data (para 'none', a própria data) */
  start: DateKey
  /** Dias da semana (0 = domingo) para semanal / quinzenal */
  weekdays: number[]
  /** Dia do mês para 'monthly_day' */
  monthDay: number
  /** 1..4 ou -1 (última) para 'monthly_nth' */
  nth: number
  /** Dia da semana para 'monthly_nth' */
  nthWeekday: number
  /** Datas escolhidas para 'dates' */
  dates: DateKey[]
  endMode: EndMode
  until?: DateKey
  count?: number
}

export const RECURRENCE_LABELS: Record<RecurrenceType, string> = {
  none: 'Data única',
  weekly: 'Toda semana',
  biweekly: 'A cada 2 semanas',
  monthly_day: 'Todo mês, mesmo dia',
  monthly_nth: 'Todo mês, ex.: 2º sábado',
  dates: 'Datas avulsas',
}

export const NTH_LABELS: Record<number, string> = { 1: '1º', 2: '2º', 3: '3º', 4: '4º', [-1]: 'Último' }
const NTH_LABELS_F: Record<number, string> = { 1: '1ª', 2: '2ª', 3: '3ª', 4: '4ª', [-1]: 'Última' }

export const MAX_OCCURRENCES = 400

export function defaultRecurrence(start: DateKey): Recurrence {
  const { d } = parseKey(start)
  const wd = weekday(start)
  return {
    type: 'none',
    start,
    weekdays: [wd],
    monthDay: d,
    nth: Math.min(Math.ceil(d / 7), 4),
    nthWeekday: wd,
    dates: [],
    endMode: 'year_end',
    count: 4,
  }
}

/** Dia (yyyy-MM-dd) da n-ésima ocorrência de um dia da semana no mês; n = -1 → última. null se não existir. */
export function nthWeekdayOfMonth(y: number, m: number, wd: number, n: number): DateKey | null {
  const total = daysInMonth(y, m)
  if (n === -1) {
    const last = keyFromParts(y, m, total)
    const back = (weekday(last) - wd + 7) % 7
    return addDays(last, -back)
  }
  const first = keyFromParts(y, m, 1)
  const fwd = (wd - weekday(first) + 7) % 7
  const day = 1 + fwd + (n - 1) * 7
  return day <= total ? keyFromParts(y, m, day) : null
}

/** Último dia permitido pela regra de término */
function endLimit(r: Recurrence, horizon: DateKey): DateKey {
  let end = horizon
  if (r.endMode === 'until' && r.until && r.until < end) end = r.until
  if (r.endMode === 'year_end') {
    const ye = `${r.start.slice(0, 4)}-12-31`
    if (ye < end) end = ye
  }
  return end
}

/**
 * Gera as datas de uma recorrência, da data inicial até o fim escolhido,
 * limitadas por `horizon` (inclusive) e por MAX_OCCURRENCES.
 */
export function generateDates(r: Recurrence, horizon: DateKey): DateKey[] {
  if (r.type === 'none') return r.start ? [r.start] : []
  if (r.type === 'dates') {
    return [...new Set(r.dates)].sort().filter((k) => k <= horizon).slice(0, MAX_OCCURRENCES)
  }
  if (!r.start) return []
  const end = endLimit(r, horizon)
  const maxCount = r.endMode === 'count' ? Math.max(1, Math.min(r.count ?? 1, MAX_OCCURRENCES)) : MAX_OCCURRENCES
  const out: DateKey[] = []

  if (r.type === 'weekly' || r.type === 'biweekly') {
    const days = new Set(r.weekdays)
    if (days.size === 0) return []
    const weekStart = addDays(r.start, -weekday(r.start))
    for (let k = r.start; k <= end && out.length < maxCount; k = addDays(k, 1)) {
      if (!days.has(weekday(k))) continue
      if (r.type === 'biweekly' && Math.floor(diffDays(k, weekStart) / 7) % 2 !== 0) continue
      out.push(k)
    }
    return out
  }

  // Mensais
  let { y, m } = parseKey(r.start)
  for (let guard = 0; guard < 600 && out.length < maxCount; guard++) {
    let k: DateKey | null = null
    if (r.type === 'monthly_day') {
      k = r.monthDay <= daysInMonth(y, m) ? keyFromParts(y, m, r.monthDay) : null
    } else if (r.type === 'monthly_nth') {
      k = nthWeekdayOfMonth(y, m, r.nthWeekday, r.nth)
    }
    if (k && k > end) break
    if (k && k >= r.start) out.push(k)
    m += 1
    if (m > 12) { m = 1; y += 1 }
    if (keyFromParts(y, m, 1) > end) break
  }
  return out
}

function listWeekdays(days: number[]): string {
  const names = [...days].sort().map((d) => WEEKDAYS_PLURAL[d])
  if (names.length <= 1) return names.join('')
  return names.slice(0, -1).join(', ') + ' e ' + names[names.length - 1]
}

/** Texto amigável: "Todo 2º sábado do mês" */
export function describeRule(r: Recurrence): string {
  switch (r.type) {
    case 'none': return 'Data única'
    case 'dates': return 'Datas avulsas'
    case 'weekly': return `Toda semana: ${listWeekdays(r.weekdays)}`
    case 'biweekly': return `A cada 2 semanas: ${listWeekdays(r.weekdays)}`
    case 'monthly_day': return `Todo dia ${r.monthDay} do mês`
    case 'monthly_nth': {
      const fem = r.nthWeekday >= 1 && r.nthWeekday <= 5
      const nth = (fem ? NTH_LABELS_F : NTH_LABELS)[r.nth]
      const art = fem ? 'Toda' : 'Todo'
      return r.nth === -1
        ? `${art} ${fem ? 'última' : 'último'} ${WEEKDAYS[r.nthWeekday]} do mês`
        : `${art} ${nth} ${WEEKDAYS[r.nthWeekday]} do mês`
    }
  }
}

export function describeDates(dates: DateKey[]): string {
  if (dates.length === 0) return 'nenhuma data'
  if (dates.length === 1) return fmtShort(dates[0])
  return `${dates.length} datas (${fmtShort(dates[0])} a ${fmtShort(dates[dates.length - 1])})`
}

const RR_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** Regra no padrão RRULE (RFC 5545), guardada só como referência */
export function toRRule(r: Recurrence): string | null {
  const until = r.endMode === 'until' && r.until ? `;UNTIL=${r.until.replaceAll('-', '')}`
    : r.endMode === 'year_end' ? `;UNTIL=${r.start.slice(0, 4)}1231`
    : r.endMode === 'count' ? `;COUNT=${r.count ?? 1}` : ''
  switch (r.type) {
    case 'weekly': return `FREQ=WEEKLY;BYDAY=${[...r.weekdays].sort().map((d) => RR_DAYS[d]).join(',')}${until}`
    case 'biweekly': return `FREQ=WEEKLY;INTERVAL=2;BYDAY=${[...r.weekdays].sort().map((d) => RR_DAYS[d]).join(',')}${until}`
    case 'monthly_day': return `FREQ=MONTHLY;BYMONTHDAY=${r.monthDay}${until}`
    case 'monthly_nth': return `FREQ=MONTHLY;BYDAY=${r.nth}${RR_DAYS[r.nthWeekday]}${until}`
    default: return null
  }
}
