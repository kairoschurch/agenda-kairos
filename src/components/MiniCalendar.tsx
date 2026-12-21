import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { addDays, addMonthsKey, firstOfMonth, monthLabel, parseKey, todayKey, weekday, WEEKDAYS_SHORT, type DateKey } from '../lib/dates'

/** Calendário pequeno para escolher várias datas avulsas */
export function MiniCalendar({ value, onChange, min, max }: { value: DateKey[]; onChange: (v: DateKey[]) => void; min?: DateKey; max?: DateKey }) {
  const [month, setMonth] = useState(firstOfMonth(value[0] ?? min ?? todayKey()))
  const start = addDays(month, -weekday(month))
  const sel = new Set(value)
  const toggle = (k: DateKey) => onChange(sel.has(k) ? value.filter((x) => x !== k) : [...value, k].sort())
  return (
    <div className="rounded-2xl border border-line p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth(addMonthsKey(month, -1))} className="flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
        <span className="text-sm font-medium">{monthLabel(month)}</span>
        <button type="button" onClick={() => setMonth(addMonthsKey(month, 1))} className="flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Próximo mês"><ChevronRight className="size-5" /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-muted">
        {WEEKDAYS_SHORT.map((d, i) => <div key={i} className="py-1">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 42 }, (_, i) => addDays(start, i)).map((k) => {
          const inMonth = k.slice(0, 7) === month.slice(0, 7)
          const disabled = (min && k < min) || (max && k > max)
          return (
            <button
              key={k}
              type="button"
              disabled={!!disabled}
              onClick={() => toggle(k)}
              className={clsx(
                'h-10 rounded-lg text-sm tabular-nums transition disabled:opacity-25',
                !inMonth && 'text-muted/50',
                sel.has(k) ? 'bg-accent font-semibold text-accent-ink' : 'hover:bg-surface-2',
              )}
            >
              {parseKey(k).d}
            </button>
          )
        })}
      </div>
    </div>
  )
}
