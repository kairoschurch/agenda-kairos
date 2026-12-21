import clsx from 'clsx'
import { CalendarPlus, ChevronLeft, ChevronRight, Info, SlidersHorizontal, WifiOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { EventCard, MarkChip, markLabel } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Chip, Sheet, Spinner } from '../components/ui'
import { useEvents, useMarks, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import {
  addDays, addMonthsKey, cap, dateKeyOf, daysInMonth, firstOfMonth, fmtDay, lastOfMonth, monthLabel, MONTHS, parseKey,
  timeOf, todayKey, weekday, WEEKDAYS_ABBR, type DateKey,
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
  // Celular: tocar num dia abre uma gaveta com o que há nele (no computador a lista ao lado já mostra)
  const [daySheet, setDaySheet] = useState<DateKey | null>(null)
  useEffect(() => localStorage.setItem('filtros-agenda', JSON.stringify(filters)), [filters])

  const gridStart = addDays(month, -weekday(month))
  // Só as semanas que o mês ocupa (4 a 6 linhas), para a lista aparecer mais cedo no celular
  const weeks = Math.ceil((weekday(month) + daysInMonth(parseKey(month).y, parseKey(month).m)) / 7)
  const cellCount = weeks * 7
  const gridEnd = addDays(gridStart, cellCount - 1)
  const touch = useRef<{ x: number; y: number } | null>(null)
  // Direção da última troca de mês, para a grade chegar pelo lado certo
  // (guardada até a próxima troca, para que novas renderizações não cortem a animação)
  const prevMonth = useRef(month)
  const dirRef = useRef('')
  if (month !== prevMonth.current) { dirRef.current = month > prevMonth.current ? 'month-next' : 'month-prev'; prevMonth.current = month }
  const dir = dirRef.current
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

  /** Conteúdo de um dia: datas do calendário, eventos e, se pedido, o atalho para solicitar */
  const dayBody = (k: DateKey, withRequest: boolean) => {
    const evs = byDay.get(k) ?? []
    const mks = marksByDay.get(k) ?? []
    return (
      <div className="space-y-2">
        {mks.map((m) => <MarkChip key={m.id} mark={m} />)}
        {evs.map((ev) => <EventCard key={ev.id} ev={ev} refs={refs} />)}
        {evs.length === 0 && mks.length === 0 && (
          <p className="px-1 text-sm text-muted">Nada marcado.</p>
        )}
        {withRequest && k >= firstRequestable && (
          <button onClick={() => nav(`/solicitar?data=${k}`)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-accent/35 py-2.5 text-sm font-medium text-accent hover:bg-tint">
            <CalendarPlus className="size-4" /> {isAdmin ? 'Criar evento nesta data' : 'Solicitar esta data'}
          </button>
        )}
        {withRequest && k >= today && k < firstRequestable && (
          <p className="flex items-start gap-2 rounded-2xl bg-tint px-3 py-2.5 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-accent" />
            Pedidos precisam de {minLead} dias de antecedência. Para esta data, fale com um admin.
          </p>
        )}
      </div>
    )
  }
  const minLead = refs.data?.settings.min_lead_days ?? 7
  const firstRequestable = isAdmin ? today : addDays(today, minLead)
  const headerBtn = 'flex size-11 items-center justify-center rounded-full hover:bg-surface-2'
  const filterSummary = [
    ...filters.ministries.map((id) => refs.ministry.get(id)?.name).filter(Boolean),
    ...filters.spaces.map((id) => refs.space.get(id)?.name).filter(Boolean),
    !filters.pending && 'sem pendentes',
    !filters.festas && 'sem Festas do Senhor',
    !filters.outras && 'sem Outras datas',
  ].filter(Boolean).join(', ')

  return (
    <>
      <PageHeader
        wide
        // Celular: mês em destaque e o ano embaixo (nomes longos como "Novembro 2027" não cabem ao lado dos botões)
        title={<><span className="md:hidden">{cap(MONTHS[parseKey(month).m - 1])}</span><span className="hidden md:inline">{monthLabel(month)}</span></>}
        subtitle={<span className="md:hidden">{parseKey(month).y}</span>}
        actions={
          <div className="flex items-center gap-1">
            {loading && <Spinner className="size-4" />}
            <Button variant="ghost" size="md" className="px-2.5" onClick={() => go(firstOfMonth(today), today)}>Hoje</Button>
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
        {filterSummary && (
          <div className="mb-3 flex items-center gap-2 rounded-2xl bg-surface-2 py-1.5 pr-1.5 pl-3 text-sm lg:col-span-2">
            <SlidersHorizontal className="size-4 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate"><span className="text-muted">Filtrando: </span>{filterSummary}</span>
            <Button size="sm" variant="ghost" onClick={() => setFilters(DEFAULT_FILTERS)}>Limpar</Button>
          </div>
        )}
        {/* Grade do mês (deslize para trocar de mês) */}
        <div className="mb-5">
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-muted" aria-hidden>
            {WEEKDAYS_ABBR.map((d, i) => <div key={i}>{d}</div>)}
          </div>
          <div
            key={month}
            className={clsx('grid touch-pan-y grid-cols-7 gap-px overflow-hidden rounded-2xl border border-line bg-line', dir)}
            onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
            onTouchEnd={(e) => {
              const t = touch.current
              touch.current = null
              if (!t) return
              const dx = e.changedTouches[0].clientX - t.x
              const dy = e.changedTouches[0].clientY - t.y
              if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) moveMonth(dx < 0 ? 1 : -1)
            }}
          >
            {Array.from({ length: cellCount }, (_, i) => addDays(gridStart, i)).map((k) => {
              const inMonth = k.slice(0, 7) === month.slice(0, 7)
              const evs = byDay.get(k) ?? []
              const mks = marksByDay.get(k) ?? []
              const festa = mks.some((m) => m.category === 'festa_senhor')
              const outra = !festa && mks.length > 0
              const isSel = k === selected
              return (
                <div
                  key={k}
                  className={clsx(
                    'relative flex min-h-14 flex-col items-center gap-1 px-0.5 pt-1.5 pb-1 transition-shadow duration-200 sm:min-h-16 lg:min-h-24 lg:items-stretch lg:px-1.5',
                    inMonth ? 'bg-surface' : 'bg-surface-2/60',
                    !inMonth && 'text-muted',
                    isSel && 'ring-2 ring-inset ring-accent',
                  )}
                >
                  {/* O dia inteiro é o alvo de toque; os eventos (no computador) ficam por cima */}
                  <button
                    type="button"
                    onClick={() => {
                      select(k)
                      if (!window.matchMedia('(min-width: 1024px)').matches) setDaySheet(k)
                    }}
                    className="absolute inset-0 focus-visible:outline-dashed focus-visible:-outline-offset-4"
                    aria-label={`${fmtDay(k)}${evs.length ? `, ${evs.length} evento${evs.length > 1 ? 's' : ''}` : ''}${festa ? ', Festa do Senhor' : outra ? ', outras datas' : ''}`}
                    aria-current={k === today ? 'date' : undefined}
                    aria-pressed={isSel}
                  />
                  <span className={clsx(
                    'pointer-events-none relative flex size-7 items-center justify-center rounded-full text-meta lg:self-start',
                    k === today && 'bg-accent font-semibold text-accent-ink',
                    festa && (k === today ? 'ring-2 ring-festa ring-offset-1 ring-offset-surface' : 'font-semibold text-festa ring-2 ring-inset ring-festa/70'),
                    // Marcações (anel) x eventos (pontinhos): Outras datas = anel tracejado discreto
                    outra && (k === today ? 'outline-1 outline-offset-2 outline-dashed outline-muted' : 'outline-1 -outline-offset-1 outline-dashed outline-muted'),
                  )}>
                    {parseKey(k).d}
                  </span>
                  {/* Celular: pontinhos */}
                  <span className="pointer-events-none relative flex flex-wrap justify-center gap-[3px] lg:hidden">
                    {evs.slice(0, 4).map((ev) => {
                      const color = refs.ministry.get(ev.ministry_id)?.color
                      if (ev.is_fixed && ev.status === 'aprovado') return <span key={ev.id} className={clsx('size-[7px] rounded-full', ev.category === 'ceia' ? 'bg-ceia' : 'bg-accent')} />
                      return ev.status === 'pendente'
                        ? <span key={ev.id} className="size-[7px] rounded-full border-[1.5px]" style={{ borderColor: color }} />
                        : <span key={ev.id} className="size-[7px] rounded-full" style={{ background: color }} />
                    })}
                    {evs.length > 4 && <span className="text-[10px] leading-[8px] font-semibold text-muted">+</span>}
                  </span>
                  {/* Computador: títulos clicáveis */}
                  <span className="pointer-events-none relative hidden w-full flex-col gap-0.5 lg:flex">
                    {mks.slice(0, 1).map((m) => (
                      <span key={m.id} className={clsx('truncate text-xs', m.category === 'festa_senhor' ? 'font-medium text-festa' : 'text-muted')}>{markLabel(m)}</span>
                    ))}
                    {evs.slice(0, 3).map((ev) => {
                      const color = refs.ministry.get(ev.ministry_id)?.color
                      const church = ev.is_fixed && ev.status === 'aprovado'
                      return (
                        <button key={ev.id} type="button" onClick={() => nav(`/evento/${ev.id}`)} title={`${ev.time_tbd ? '' : timeOf(ev.starts_at) + ' '}${ev.title}`}
                          className={clsx('pointer-events-auto truncate rounded px-1 text-left text-xs leading-5 hover:brightness-95', ev.status === 'pendente' && 'border border-dashed', church && (ev.category === 'ceia' ? 'bg-ceia/15' : 'bg-tint-strong'))}
                          style={church ? undefined : ev.status === 'pendente' ? { borderColor: color } : { background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
                          {!ev.time_tbd && <span className="font-medium tabular-nums">{timeOf(ev.starts_at)} </span>}{ev.title}
                        </button>
                      )
                    })}
                    {evs.length > 3 && <span className="text-xs text-muted">+{evs.length - 3}</span>}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="size-3.5 rounded-full ring-2 ring-inset ring-festa/70" />Festa do Senhor</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3.5 rounded-full outline-1 -outline-offset-1 outline-dashed outline-muted" />Outras datas</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-[7px] rounded-full bg-accent" />Cultos</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-[7px] rounded-full bg-ceia" />Ceia</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-[7px] rounded-full border-[1.5px] border-muted" />Pendente</span>
            <button type="button" onClick={() => setFilterOpen(true)} className="inline-flex min-h-8 items-center gap-1.5 underline underline-offset-2">
              <span className="flex -space-x-0.5"><span className="size-[7px] rounded-full bg-[#8b5cf6]" /><span className="size-[7px] rounded-full bg-[#0ea5e9]" /><span className="size-[7px] rounded-full bg-[#f97316]" /></span>
              Cor = ministério
            </button>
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
          {!loadError && !loading && listDays.map((k) => (
            <section key={k} className="mb-5">
              <h2 className="mb-2 flex items-center gap-2 px-1 font-display font-medium text-[17px] leading-snug">
                {fmtDay(k)}
                {k === today && <span className="rounded-full bg-accent px-2 font-sans text-xs leading-5 text-accent-ink">Hoje</span>}
              </h2>
              {dayBody(k, k === listStart)}
            </section>
          ))}
          {!loadError && !loading && listDays.length <= 1 && (byDay.has(listStart) || marksByDay.has(listStart)) && (
            <p className="px-1 text-sm text-muted">Sem mais eventos neste mês.</p>
          )}
        </div>
      </Page>

      <Sheet open={!!daySheet} onClose={() => setDaySheet(null)}
        title={daySheet && <span className="flex items-center gap-2">{fmtDay(daySheet)}{daySheet === today && <span className="rounded-full bg-accent px-2 font-sans text-xs leading-5 text-accent-ink">Hoje</span>}</span>}>
        <div className="pb-2">
          {daySheet && (loadError ? <p className="text-sm text-danger">Não foi possível carregar a agenda deste dia.</p> : dayBody(daySheet, true))}
        </div>
      </Sheet>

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
          <Chip key={m.id} active={filters.ministries.includes(m.id)} color={m.is_general ? 'var(--accent)' : m.color} onClick={() => toggle('ministries', m.id)}>{m.name}</Chip>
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
