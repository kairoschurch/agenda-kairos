import clsx from 'clsx'
import { CalendarPlus, ChevronLeft, ChevronRight, Info, SlidersHorizontal, WifiOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { EventCard, MarkChip, markLabel } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Chip, Sheet, Spinner } from '../components/ui'
import { useEvents, useMarks, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import {
  addDays, addMonthsKey, dateKeyOf, firstOfMonth, fmtDay, lastOfMonth, monthLabel, parseKey,
  todayKey, weekday, WEEKDAYS_SHORT, type DateKey,
} from '../lib/dates'
import type { AgendaEvent, CalendarMark } from '../lib/supabase'

interface Filters {
  ministries: string[] // vazio = todos
  spaces: string[] // vazio = todos
  pending: boolean
  festas: boolean
  outras: boolean
}
const DEFAULT_FILTERS: Filters = { ministries: [], spaces: [], pending: true, festas: true, outras: true }

function loadFilters(): Filters {
  try {
    return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem('filtros-agenda') || '{}') }
  } catch {
    return DEFAULT_FILTERS
  }
}

/** Dias que um evento ocupa (para eventos que atravessam a meia-noite) */
function eventDays(ev: AgendaEvent): DateKey[] {
  const a = dateKeyOf(ev.starts_at)
  const b = dateKeyOf(new Date(new Date(ev.ends_at).getTime() - 1).toISOString())
  const out: DateKey[] = []
  for (let k = a; k <= b && out.length < 8; k = addDays(k, 1)) out.push(k)
  return out
}

export function Agenda() {
  const refs = useRefs()
  const { isAdmin } = useAuth()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = todayKey()
  const selected = params.get('dia') ?? today
  const month = firstOfMonth(params.get('mes') ? `${params.get('mes')}-01` : selected)
  const [filters, setFilters] = useState<Filters>(loadFilters)
  const [filterOpen, setFilterOpen] = useState(false)
  useEffect(() => localStorage.setItem('filtros-agenda', JSON.stringify(filters)), [filters])

  const gridStart = addDays(month, -weekday(month))
  const gridEnd = addDays(gridStart, 41)
  const events = useEvents(gridStart, gridEnd)
  const marks = useMarks(gridStart, gridEnd)

  const visible = useMemo(() => (events.data ?? []).filter((ev) => {
    if (ev.status !== 'aprovado' && ev.status !== 'pendente') return false
    if (ev.status === 'pendente' && !filters.pending) return false
    if (filters.ministries.length && !filters.ministries.includes(ev.ministry_id)) return false
    if (filters.spaces.length && !ev.event_spaces.some((s) => filters.spaces.includes(s.space_id))) return false
    return true
  }), [events.data, filters])

  const byDay = useMemo(() => {
    const m = new Map<DateKey, AgendaEvent[]>()
    for (const ev of visible) for (const d of eventDays(ev)) m.set(d, [...(m.get(d) ?? []), ev])
    return m
  }, [visible])

  const marksByDay = useMemo(() => {
    const m = new Map<DateKey, CalendarMark[]>()
    for (const mk of marks.data ?? []) {
      if (mk.category === 'festa_senhor' && !filters.festas) continue
      if (mk.category === 'outra_data' && !filters.outras) continue
      m.set(mk.date, [...(m.get(mk.date) ?? []), mk])
    }
    return m
  }, [marks.data, filters])

  const go = (mes: DateKey, dia?: DateKey) => {
    const next = new URLSearchParams(params)
    next.set('mes', mes.slice(0, 7))
    if (dia) next.set('dia', dia)
    else next.delete('dia')
    setParams(next, { replace: true })
  }
  const moveMonth = (n: number) => {
    const m = addMonthsKey(month, n)
    go(m, today.startsWith(m.slice(0, 7)) ? today : m)
  }
  const select = (k: DateKey) => {
    if (k.slice(0, 7) !== month.slice(0, 7)) go(firstOfMonth(k), k)
    else go(month, k)
  }

  const listStart = selected.slice(0, 7) === month.slice(0, 7) ? selected : month
  const listDays: DateKey[] = []
  for (let k = listStart; k <= lastOfMonth(month); k = addDays(k, 1)) {
    if (k === listStart || byDay.has(k) || marksByDay.has(k)) listDays.push(k)
  }

  const activeFilters = filters.ministries.length + filters.spaces.length + (filters.pending ? 0 : 1) + (filters.festas ? 0 : 1) + (filters.outras ? 0 : 1)
  const loading = events.isLoading || marks.isLoading
  // Se a agenda não carregou, não podemos dizer "Nada marcado" (o líder acharia que a data está livre)
  const loadError = events.error || marks.error
  const minLead = refs.data?.settings.min_lead_days ?? 7
  const firstRequestable = isAdmin ? today : addDays(today, minLead)
  const headerBtn = 'flex size-11 items-center justify-center rounded-full hover:bg-surface-2'

  return (
    <>
      <PageHeader
        wide
        title={monthLabel(month)}
        actions={
          <div className="flex items-center gap-1">
            {loading && <Spinner className="size-4" />}
            <Button variant="ghost" size="md" className="px-3" onClick={() => go(firstOfMonth(today), today)}>Hoje</Button>
            <button onClick={() => moveMonth(-1)} className={headerBtn} aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
            <button onClick={() => moveMonth(1)} className={headerBtn} aria-label="Próximo mês"><ChevronRight className="size-5" /></button>
            <button onClick={() => setFilterOpen(true)} className={clsx(headerBtn, 'relative')} aria-label={activeFilters ? `Filtros (${activeFilters} ativos)` : 'Filtros'}>
              <SlidersHorizontal className="size-5" />
              {activeFilters > 0 && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-accent" />}
            </button>
          </div>
        }
      />
      <Page wide className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-6">
        {loadError && (
          <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger lg:col-span-2">
            <WifiOff className="size-5 shrink-0" />
            <span className="min-w-0 flex-1">Não foi possível carregar a agenda. Confira a internet e tente de novo.</span>
            <Button size="sm" variant="secondary" onClick={() => { events.refetch(); marks.refetch() }}>Tentar de novo</Button>
          </div>
        )}
        {/* Grade do mês */}
        <div className="mb-5">
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted">
            {WEEKDAYS_SHORT.map((d, i) => <div key={i}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border border-line bg-line">
            {Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).map((k) => {
              const inMonth = k.slice(0, 7) === month.slice(0, 7)
              const evs = byDay.get(k) ?? []
              const mks = marksByDay.get(k) ?? []
              const festa = mks.some((m) => m.category === 'festa_senhor')
              const outra = !festa && mks.length > 0
              const isSel = k === selected
              return (
                <button
                  key={k}
                  onClick={() => select(k)}
                  className={clsx(
                    'relative flex min-h-14 flex-col items-center gap-1 bg-surface px-0.5 pt-1.5 pb-1 text-left transition sm:min-h-16 lg:min-h-24 lg:items-stretch lg:px-1.5',
                    !inMonth && 'bg-surface-2/60 text-muted',
                    isSel && 'ring-2 ring-inset ring-accent',
                  )}
                  aria-label={`${fmtDay(k)}${evs.length ? `, ${evs.length} evento${evs.length > 1 ? 's' : ''}` : ''}${festa ? ', Festa do Senhor' : ''}`}
                  aria-current={k === today ? 'date' : undefined}
                  aria-pressed={isSel}
                >
                  {festa && <span className="absolute inset-x-1 top-0 h-[3px] rounded-b-full bg-festa" />}
                  {outra && <span className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-muted/40" />}
                  <span className={clsx(
                    'flex size-7 items-center justify-center rounded-full text-[13px] lg:self-start',
                    k === today && 'bg-accent font-semibold text-accent-ink',
                  )}>
                    {parseKey(k).d}
                  </span>
                  {/* Celular: pontinhos */}
                  <span className="flex flex-wrap justify-center gap-[3px] lg:hidden">
                    {evs.slice(0, 4).map((ev) => {
                      const color = refs.ministry.get(ev.ministry_id)?.color
                      return ev.status === 'pendente'
                        ? <span key={ev.id} className="size-[7px] rounded-full border-[1.5px]" style={{ borderColor: color }} />
                        : <span key={ev.id} className="size-[7px] rounded-full" style={{ background: color }} />
                    })}
                    {evs.length > 4 && <span className="text-[10px] leading-[8px] font-semibold text-muted">+</span>}
                  </span>
                  {/* Computador: títulos */}
                  <span className="hidden w-full flex-col gap-0.5 lg:flex">
                    {mks.slice(0, 1).map((m) => (
                      <span key={m.id} className={clsx('truncate text-xs', m.category === 'festa_senhor' ? 'text-festa' : 'text-muted')}>{markLabel(m)}</span>
                    ))}
                    {evs.slice(0, 3).map((ev) => {
                      const color = refs.ministry.get(ev.ministry_id)?.color
                      return (
                        <span key={ev.id} className={clsx('truncate rounded px-1 text-xs leading-5', ev.status === 'pendente' && 'border border-dashed')}
                          style={ev.status === 'pendente' ? { borderColor: color } : { background: `${color}22` }}>
                          <span className="font-medium">{ev.time_tbd ? '' : new Date(ev.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</span> {ev.title}
                        </span>
                      )
                    })}
                    {evs.length > 3 && <span className="text-xs text-muted">+{evs.length - 3}</span>}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-[3px] w-4 rounded bg-festa" />Festa do Senhor</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-[2px] w-4 rounded bg-muted/40" />Outras datas</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-[7px] rounded-full border-[1.5px] border-muted" />Pendente</span>
          </div>
        </div>

        {/* Lista a partir do dia escolhido */}
        <div aria-busy={loading}>
          {loading && !loadError && (
            <div className="space-y-2" aria-label="Carregando a agenda">
              <div className="h-4 w-32 animate-pulse rounded bg-surface-2" />
              {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-surface-2" />)}
            </div>
          )}
          {!loadError && !loading && listDays.map((k) => {
            const evs = byDay.get(k) ?? []
            const mks = marksByDay.get(k) ?? []
            return (
              <section key={k} className="mb-5">
                <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold">
                  {fmtDay(k)}
                  {k === today && <span className="rounded-full bg-accent px-2 text-xs leading-5 text-accent-ink">Hoje</span>}
                </h2>
                <div className="space-y-2">
                  {mks.map((m) => <MarkChip key={m.id} mark={m} />)}
                  {evs.map((ev) => <EventCard key={ev.id} ev={ev} refs={refs} />)}
                  {evs.length === 0 && mks.length === 0 && (
                    <p className="px-1 text-sm text-muted">Nada marcado.</p>
                  )}
                  {k === listStart && k >= firstRequestable && (
                    <button onClick={() => nav(`/solicitar?data=${k}`)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-2.5 text-sm text-muted hover:bg-surface">
                      <CalendarPlus className="size-4" /> {isAdmin ? 'Criar evento nesta data' : 'Solicitar esta data'}
                    </button>
                  )}
                  {k === listStart && k >= today && k < firstRequestable && (
                    <p className="flex items-start gap-2 rounded-2xl bg-surface-2 px-3 py-2.5 text-sm text-muted">
                      <Info className="mt-0.5 size-4 shrink-0" />
                      Pedidos precisam de {minLead} dias de antecedência. Para esta data, fale com um admin.
                    </p>
                  )}
                </div>
              </section>
            )
          })}
          {!loadError && !loading && listDays.length <= 1 && (byDay.has(listStart) || marksByDay.has(listStart)) && (
            <p className="px-1 text-sm text-muted">Sem mais eventos neste mês.</p>
          )}
        </div>
      </Page>

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} filters={filters} setFilters={setFilters} refs={refs} />
    </>
  )
}

function FilterSheet({ open, onClose, filters, setFilters, refs }: {
  open: boolean; onClose: () => void; filters: Filters; setFilters: (f: Filters) => void; refs: ReturnType<typeof useRefs>
}) {
  const toggle = (key: 'ministries' | 'spaces', id: string) => {
    const cur = filters[key]
    setFilters({ ...filters, [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] })
  }
  return (
    <Sheet open={open} onClose={onClose} title="Filtros"
      footer={<div className="flex gap-2"><Button variant="secondary" block onClick={() => setFilters(DEFAULT_FILTERS)}>Limpar</Button><Button block onClick={onClose}>Ver agenda</Button></div>}>
      <p className="mb-2 text-sm font-medium">Mostrar</p>
      <div className="mb-5 flex flex-wrap gap-2">
        <Chip active={filters.pending} onClick={() => setFilters({ ...filters, pending: !filters.pending })}>Pendentes</Chip>
        <Chip active={filters.festas} onClick={() => setFilters({ ...filters, festas: !filters.festas })}>Festas do Senhor</Chip>
        <Chip active={filters.outras} onClick={() => setFilters({ ...filters, outras: !filters.outras })}>Outras datas</Chip>
      </div>
      <p className="mb-2 text-sm font-medium">Ministérios <span className="font-normal text-muted">{filters.ministries.length ? '' : '(todos)'}</span></p>
      <div className="mb-5 flex flex-wrap gap-2">
        {(refs.data?.ministries ?? []).filter((m) => m.active).map((m) => (
          <Chip key={m.id} active={filters.ministries.includes(m.id)} color={m.color} onClick={() => toggle('ministries', m.id)}>{m.name}</Chip>
        ))}
      </div>
      <p className="mb-2 text-sm font-medium">Espaços <span className="font-normal text-muted">{filters.spaces.length ? '' : '(todos)'}</span></p>
      <div className="mb-2 flex flex-wrap gap-2">
        {(refs.data?.spaces ?? []).filter((s) => s.active).map((s) => (
          <Chip key={s.id} active={filters.spaces.includes(s.id)} onClick={() => toggle('spaces', s.id)}>{s.name}</Chip>
        ))}
      </div>
    </Sheet>
  )
}
