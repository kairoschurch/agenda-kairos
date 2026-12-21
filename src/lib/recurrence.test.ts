import { describe, expect, it } from 'vitest'
import { makeIso, timeOf, dateKeyOf } from './dates'
import { defaultRecurrence, describeRule, generateDates, nthWeekdayOfMonth, toRRule, type Recurrence } from './recurrence'

const base = (over: Partial<Recurrence>): Recurrence => ({ ...defaultRecurrence('2027-02-13'), ...over })

describe('recorrência', () => {
  it('Sábado Sacerdotal: todo 2º sábado do mês até o fim do ano', () => {
    const r = base({ type: 'monthly_nth', nth: 2, nthWeekday: 6, endMode: 'year_end' })
    const d = generateDates(r, '2027-12-31')
    expect(d).toEqual([
      '2027-02-13', '2027-03-13', '2027-04-10', '2027-05-08', '2027-06-12', '2027-07-10',
      '2027-08-14', '2027-09-11', '2027-10-09', '2027-11-13', '2027-12-11',
    ])
    expect(describeRule(r)).toBe('Todo 2º sábado do mês')
    expect(toRRule(r)).toBe('FREQ=MONTHLY;BYDAY=2SA;UNTIL=20271231')
  })

  it('último domingo do mês', () => {
    expect(nthWeekdayOfMonth(2027, 1, 0, -1)).toBe('2027-01-31')
    expect(nthWeekdayOfMonth(2027, 2, 0, -1)).toBe('2027-02-28')
    const r = base({ start: '2027-01-01', type: 'monthly_nth', nth: -1, nthWeekday: 0, endMode: 'count', count: 3 })
    expect(generateDates(r, '2027-12-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-28'])
    expect(describeRule(r)).toBe('Todo último domingo do mês')
  })

  it('toda terça e quinta, 6 vezes', () => {
    const r = base({ start: '2027-03-01', type: 'weekly', weekdays: [2, 4], endMode: 'count', count: 6 })
    expect(generateDates(r, '2027-12-31')).toEqual(['2027-03-02', '2027-03-04', '2027-03-09', '2027-03-11', '2027-03-16', '2027-03-18'])
    expect(describeRule(r)).toBe('Toda semana: terças e quintas')
  })

  it('a cada 2 semanas (terça sim, terça não) até uma data', () => {
    const r = base({ start: '2027-03-02', type: 'biweekly', weekdays: [2], endMode: 'until', until: '2027-04-30' })
    expect(generateDates(r, '2027-12-31')).toEqual(['2027-03-02', '2027-03-16', '2027-03-30', '2027-04-13', '2027-04-27'])
  })

  it('todo dia 31 pula meses sem dia 31', () => {
    const r = base({ start: '2027-01-31', type: 'monthly_day', monthDay: 31, endMode: 'until', until: '2027-05-31' })
    expect(generateDates(r, '2027-12-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31'])
  })

  it('datas avulsas: ordena, tira repetidas e respeita o horizonte', () => {
    const r = base({ type: 'dates', dates: ['2027-11-20', '2027-03-06', '2027-03-06', '2028-05-01'] })
    expect(generateDates(r, '2027-12-31')).toEqual(['2027-03-06', '2027-11-20'])
  })

  it('respeita o horizonte máximo', () => {
    const r = base({ start: '2027-01-01', type: 'weekly', weekdays: [1], endMode: 'year_end' })
    expect(generateDates(r, '2027-01-31')).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'])
  })
})

describe('datas no fuso da igreja', () => {
  it('monta e lê horários em America/Sao_Paulo', () => {
    const iso = makeIso('2027-02-13', '19:00')
    expect(iso).toBe('2027-02-13T22:00:00.000Z')
    expect(timeOf(iso)).toBe('19:00')
    expect(dateKeyOf(makeIso('2027-02-13', '23:30'))).toBe('2027-02-13')
  })
})
