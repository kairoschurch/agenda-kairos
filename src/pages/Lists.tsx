import { useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { CalendarClock, Check, ChevronRight, Handshake, Inbox, Repeat, RotateCcw, Users, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MinistryTag, spaceNames, spacesLabel, StatusBadge, SupportBadge, useWhatsApp, waForEvents } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Empty, ErrorBox, PageLoading, ReasonSheet, Section, Tabs, useToast } from '../components/ui'
import { rpc, usePendingCounts, useProfiles, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, dateKeyOf, fmt, fmtRange, fmtShort, makeIso, todayKey } from '../lib/dates'
import { describeDates } from '../lib/recurrence'
import { errorMessage, EVENT_SELECT, supabase, type AgendaEvent, type EventStatus, type SupportStatus } from '../lib/supabase'

interface Group { key: string; events: AgendaEvent[]; summary: string | null }

function groupBySeries(events: AgendaEvent[], summaries: Map<string, string | null>): Group[] {
  const map = new Map<string, AgendaEvent[]>()
  for (const e of events) {
    const k = e.series_id ?? e.id
    map.set(k, [...(map.get(k) ?? []), e])
  }
  return [...map.entries()]
    .map(([key, evs]) => ({ key, events: evs.sort((a, b) => a.starts_at.localeCompare(b.starts_at)), summary: evs[0].series_id ? summaries.get(evs[0].series_id) ?? null : null }))
    .sort((a, b) => a.events[0].starts_at.localeCompare(b.events[0].starts_at))
}

async function fetchSummaries(events: AgendaEvent[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(events.map((e) => e.series_id).filter(Boolean))] as string[]
  if (!ids.length) return new Map()
  const { data } = await supabase.from('event_series').select('id, summary').in('id', ids)
  return new Map((data ?? []).map((s) => [s.id, s.summary]))
}

function GroupCard({ g, refs, right, children }: { g: Group; refs: ReturnType<typeof useRefs>; right?: React.ReactNode; children?: React.ReactNode }) {
  const nav = useNavigate()
  const first = g.events[0]
  const ministry = refs.ministry.get(first.ministry_id)
  const dates = g.events.map((e) => dateKeyOf(e.starts_at))
  return (
    <Card className="p-4">
      <button type="button" className="block w-full text-left" onClick={() => nav(`/evento/${first.id}`)}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium">{first.title}</p>
            <div className="mt-1"><MinistryTag name={ministry?.name ?? ''} color={ministry?.color} /></div>
          </div>
          {right ?? <ChevronRight className="size-5 shrink-0 text-muted" />}
        </div>
        <div className="mt-2 space-y-0.5 text-[13px] text-muted">
          <p className="flex items-center gap-1.5">
            {g.events.length > 1 ? <Repeat className="size-3.5" /> : <CalendarClock className="size-3.5" />}
            {g.events.length > 1 ? `${g.summary ? g.summary + ' · ' : ''}${describeDates(dates)}` : <span className="capitalize">{fmt(first.starts_at, "EEE, dd/MM/yyyy")}</span>}
          </p>
          <p>{fmtRange(first.starts_at, first.ends_at, first.time_tbd)} · {spacesLabel(first, refs)}</p>
        </div>
      </button>
      {children}
    </Card>
  )
}

/** Linha de situação de um pedido: desde quando, com quem está, apoios */
function RequestStatus({ g, refs }: { g: Group; refs: ReturnType<typeof useRefs> }) {
  const first = g.events[0]
  const change = g.events.some((e) => e.event_changes.some((c) => c.status === 'pendente'))
  const supports = first.event_supports
  return (
    <div className="mt-2 space-y-1 text-[13px]">
      {first.status === 'pendente' && <p className="text-warn">Enviado em {fmt(first.created_at, "dd/MM 'às' HH:mm")} · aguardando um admin</p>}
      {first.status === 'aprovado' && first.decided_at && <p className="text-ok">Aprovado em {fmt(first.decided_at, 'dd/MM')}</p>}
      {first.status === 'recusado' && <p className="text-danger">Recusado{first.decision_reason ? `: ${first.decision_reason}` : ''}</p>}
      {first.status === 'cancelado' && first.cancel_reason && <p className="text-muted">Motivo do cancelamento: {first.cancel_reason}</p>}
      {change && <p className="text-warn">Alteração aguardando aprovação</p>}
      {first.status === 'aprovado' && supports.length > 0 && (
        <p className="text-muted">
          Apoio:{' '}
          {supports.map((s, i) => {
            const st = refs.supportType.get(s.support_type_id)
            const label = s.status === 'confirmado' ? 'confirmado' : s.status === 'indisponivel' ? 'indisponível' : 'aguardando'
            return (
              <span key={s.id} className={s.status === 'confirmado' ? 'text-ok' : s.status === 'indisponivel' ? 'text-danger' : ''}>
                {i > 0 && ' · '}{st?.name} {label}
              </span>
            )
          })}
        </p>
      )}
    </div>
  )
}

// ===========================================================================
// Minhas solicitações
// ===========================================================================
export function MyRequests() {
  const refs = useRefs()
  const { ministryIds, session, isAdmin } = useAuth()
  const [tab, setTab] = useState<EventStatus>('pendente')
  const uid = session?.user.id
  const q = useQuery({
    queryKey: ['mine', ministryIds, uid],
    queryFn: async () => {
      let query = supabase.from('events').select(EVENT_SELECT).eq('is_fixed', false).gte('ends_at', makeIso(addDays(todayKey(), -60), '00:00')).order('starts_at')
      query = ministryIds.length ? query.or(`ministry_id.in.(${ministryIds.join(',')}),created_by.eq.${uid}`) : query.eq('created_by', uid!)
      const { data, error } = await query
      if (error) throw error
      const events = data as unknown as AgendaEvent[]
      return { events, summaries: await fetchSummaries(events) }
    },
  })
  const groups = useMemo(() => {
    const evs = (q.data?.events ?? []).filter((e) => e.status === tab && (tab !== 'aprovado' || e.ends_at >= new Date().toISOString()))
    return groupBySeries(evs, q.data?.summaries ?? new Map())
  }, [q.data, tab])
  const count = (s: EventStatus) => groupBySeries((q.data?.events ?? []).filter((e) => e.status === s), new Map()).length

  return (
    <>
      <PageHeader title={isAdmin && !ministryIds.length ? 'Criados por mim' : 'Meus pedidos'} subtitle={ministryIds.map((id) => refs.ministry.get(id)?.name).filter(Boolean).join(', ')} />
      <Page>
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'pendente', label: 'Pendentes', count: count('pendente') },
          { value: 'aprovado', label: 'Aprovados' },
          { value: 'recusado', label: 'Recusados' },
          { value: 'cancelado', label: 'Cancelados' },
        ]} />
        {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : groups.length === 0 ? (
          <Empty icon={<Inbox className="size-10" />} title="Nada por aqui">
            <Link to="/solicitar" className="underline">Solicitar uma data</Link>
          </Empty>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <GroupCard key={g.key} g={g} refs={refs} right={<StatusBadge status={g.events[0].status} />}>
                <RequestStatus g={g} refs={refs} />
                {(tab === 'recusado' || tab === 'cancelado') && (
                  <Link to={`/solicitar?copiar=${g.events[0].id}`} className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm font-medium hover:bg-surface-2">
                    <RotateCcw className="size-4" />Pedir de novo
                  </Link>
                )}
              </GroupCard>
            ))}
          </div>
        )}
      </Page>
    </>
  )
}

// ===========================================================================
// Aprovações (admins)
// ===========================================================================
export function Approvals() {
  const refs = useRefs()
  const profiles = useProfiles()
  const qc = useQueryClient()
  const toast = useToast()
  const counts = usePendingCounts(true)
  const wa = useWhatsApp()
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [rejecting, setRejecting] = useState<{ kind: 'events'; ids: string[]; group: Group } | { kind: 'change'; id: string; ev: AgendaEvent } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const q = useQuery({
    queryKey: ['approvals'],
    queryFn: async () => {
      const [pend, changes] = await Promise.all([
        supabase.from('events').select(EVENT_SELECT).eq('status', 'pendente').order('starts_at'),
        supabase.from('event_changes').select('*, event:events(' + EVENT_SELECT + ')').eq('status', 'pendente').order('requested_at'),
      ])
      if (pend.error) throw pend.error
      if (changes.error) throw changes.error
      const events = pend.data as unknown as AgendaEvent[]
      return { events, changes: changes.data as unknown as (AgendaEvent['event_changes'][number] & { event: AgendaEvent })[], summaries: await fetchSummaries(events) }
    },
  })
  const groups = useMemo(() => groupBySeries(q.data?.events ?? [], q.data?.summaries ?? new Map()), [q.data])
  const sel = (g: Group) => selected[g.key] ?? g.events.map((e) => e.id)
  const toggle = (g: Group, id: string) => {
    const cur = sel(g)
    setSelected({ ...selected, [g.key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] })
  }
  const done = async () => {
    await qc.invalidateQueries()
  }

  const rangeOf = (evs: AgendaEvent[]) => {
    const ds = evs.map((e) => dateKeyOf(e.starts_at)).sort()
    if (ds.length <= 1) return ds[0] ? fmtShort(ds[0]) : ''
    return `${ds.length} datas (${fmtShort(ds[0]).slice(0, 5)} a ${fmtShort(ds[ds.length - 1]).slice(0, 5)})`
  }
  const undo = async (ids: string[]) => {
    try {
      await rpc('reopen_events', { p_event_ids: ids })
      wa.open(null)
      await done()
      toast('Decisão desfeita: o pedido voltou para pendente')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const decide = async (g: Group, approve: boolean, reason: string | null, ids = sel(g)) => {
    setBusy(g.key)
    try {
      await rpc('decide_events', { p_event_ids: ids, p_approve: approve, p_reason: reason })
      const evs = g.events.filter((e) => ids.includes(e.id))
      toast(`${approve ? 'Aprovado' : 'Recusado'}: ${g.events[0].title} · ${rangeOf(evs)}`, 'ok', { action: { label: 'Desfazer', onClick: () => undo(ids) } })
      wa.open(waForEvents(evs, approve ? 'aprovada' : 'recusada', refs, { reason, summary: evs.length > 1 ? g.summary : null }))
      await done()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
      setRejecting(null)
    }
  }
  const decideChange = async (c: { id: string; event: AgendaEvent; starts_at: string; ends_at: string; space_ids: string[]; location_text: string | null }, approve: boolean, reason: string | null) => {
    setBusy(c.id)
    try {
      await rpc('decide_change', { p_change_id: c.id, p_approve: approve, p_reason: reason })
      toast(approve ? 'Alteração aprovada' : 'Alteração recusada')
      const ev = approve ? { ...c.event, starts_at: c.starts_at, ends_at: c.ends_at, event_spaces: c.space_ids.map((s) => ({ space_id: s })), location_text: c.location_text } : c.event
      wa.open(waForEvents([ev], approve ? 'alteracao_aprovada' : 'alteracao_recusada', refs, { reason }))
      await done()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
      setRejecting(null)
    }
  }

  return (
    <>
      <PageHeader title="Aprovações" />
      <Page>
        {!!counts.data?.users && (
          <Link to="/usuarios" className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
            <Users className="size-5" />
            <span className="flex-1 text-sm"><b>{counts.data.users}</b> cadastro{counts.data.users > 1 ? 's' : ''} aguardando liberação</span>
            <ChevronRight className="size-5 text-muted" />
          </Link>
        )}
        {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : (
          <>
            <Section title={`Solicitações (${groups.length})`}>
              {groups.length === 0 ? <Empty icon={<Check className="size-10" />} title="Nenhuma solicitação pendente" /> : (
                <div className="space-y-3">
                  {groups.map((g) => {
                    const ids = sel(g)
                    const first = g.events[0]
                    return (
                      <GroupCard key={g.key} g={g} refs={refs}>
                        <p className="mt-1 text-[13px] text-muted">Pedido por {profiles.name(first.created_by) ?? '—'} em {fmt(first.created_at, "dd/MM 'às' HH:mm")}</p>
                        {first.event_supports.length > 0 && <p className="mt-1 text-[13px] text-muted">Apoio: {first.event_supports.map((s) => refs.supportType.get(s.support_type_id)?.name).join(', ')}</p>}
                        {first.description && <p className="mt-2 line-clamp-3 text-sm">{first.description}</p>}
                        {g.events.length > 1 && (
                          <fieldset className="mt-3">
                            <legend className="mb-2 text-sm text-muted">Toque numa data para tirá-la desta decisão</legend>
                            <div className="flex flex-wrap gap-2">
                              {g.events.map((e) => {
                                const on = ids.includes(e.id)
                                return (
                                  <button key={e.id} type="button" onClick={() => toggle(g, e.id)} aria-pressed={on}
                                    className={clsx('inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-sm tabular-nums', on ? 'border-accent bg-accent/10 font-medium text-ink' : 'border-line text-muted')}>
                                    <span className={clsx('flex size-4 items-center justify-center rounded border', on ? 'border-accent bg-accent text-accent-ink' : 'border-muted')}>
                                      {on && <Check className="size-3" strokeWidth={3} />}
                                    </span>
                                    {fmtShort(dateKeyOf(e.starts_at)).slice(0, 5)}
                                  </button>
                                )
                              })}
                            </div>
                          </fieldset>
                        )}
                        <div className="mt-3 flex gap-2">
                          <Button variant="ok" size="md" className="flex-1" disabled={!ids.length} loading={busy === g.key} onClick={() => decide(g, true, null)}>
                            <Check className="size-4" />Aprovar{g.events.length > 1 ? ` (${ids.length})` : ''}
                          </Button>
                          <Button variant="danger-outline" size="md" className="flex-1" disabled={!ids.length} onClick={() => setRejecting({ kind: 'events', ids, group: g })}>
                            <X className="size-4" />Recusar{g.events.length > 1 ? ` (${ids.length})` : ''}
                          </Button>
                        </div>
                      </GroupCard>
                    )
                  })}
                </div>
              )}
            </Section>

            <Section title={`Alterações (${q.data?.changes.length ?? 0})`}>
              {(q.data?.changes ?? []).length === 0 ? <p className="px-1 text-sm text-muted">Nenhum pedido de alteração.</p> : (
                <div className="space-y-3">
                  {q.data!.changes.map((c) => (
                    <Card key={c.id} className="p-4">
                      <Link to={`/evento/${c.event.id}`} className="block">
                        <p className="font-medium">{c.event.title}</p>
                        <MinistryTag name={refs.ministry.get(c.event.ministry_id)?.name ?? ''} color={refs.ministry.get(c.event.ministry_id)?.color} />
                        <div className="mt-2 grid gap-1 text-[13px]">
                          <p className="text-muted line-through"><span className="capitalize">{fmt(c.event.starts_at, 'EEE, dd/MM')}</span> · {fmtRange(c.event.starts_at, c.event.ends_at)} · {spacesLabel(c.event, refs)}</p>
                          <p><span className="capitalize">{fmt(c.starts_at, 'EEE, dd/MM')}</span> · {fmtRange(c.starts_at, c.ends_at)} · {c.location_text ? `Externo · ${c.location_text}` : spaceNames(c.space_ids, refs)}</p>
                        </div>
                        <p className="mt-1 text-[13px] text-muted">Por {profiles.name(c.requested_by) ?? '—'}</p>
                      </Link>
                      <div className="mt-3 flex gap-2">
                        <Button variant="ok" size="md" className="flex-1" loading={busy === c.id} onClick={() => decideChange(c, true, null)}><Check className="size-4" />Aprovar</Button>
                        <Button variant="danger-outline" size="md" className="flex-1" onClick={() => setRejecting({ kind: 'change', id: c.id, ev: c.event })}><X className="size-4" />Recusar</Button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </Section>
          </>
        )}
      </Page>
      <ReasonSheet open={!!rejecting} onClose={() => setRejecting(null)}
        title={rejecting?.kind === 'change' ? 'Recusar a alteração?' : `Recusar ${rejecting ? rangeOf(rejecting.group.events.filter((e) => rejecting.ids.includes(e.id))) : ''}?`}
        confirmLabel={rejecting?.kind === 'events' && rejecting.ids.length > 1 ? `Recusar ${rejecting.ids.length} datas` : 'Recusar'}
        onConfirm={async (r) => {
          if (!rejecting) return
          if (rejecting.kind === 'events') await decide(rejecting.group, false, r, rejecting.ids)
          else {
            const c = q.data?.changes.find((x) => x.id === rejecting.id)
            if (c) await decideChange(c, false, r)
          }
        }}>
        {rejecting && (
          <p className="mb-3 text-sm text-muted">
            <b className="text-ink">{rejecting.kind === 'events' ? rejecting.group.events[0].title : rejecting.ev.title}</b>
            {' · '}{refs.ministry.get(rejecting.kind === 'events' ? rejecting.group.events[0].ministry_id : rejecting.ev.ministry_id)?.name}.
            {' '}Quem pediu verá o motivo.
          </p>
        )}
      </ReasonSheet>
      {wa.sheet}
    </>
  )
}

// ===========================================================================
// Apoios (Sonoplastia, Mídia, Louvor, Obreiros…)
// ===========================================================================
interface SupportRow { id: string; status: SupportStatus; note: string | null; support_type_id: string; responded_by: string | null; event: AgendaEvent }

export function Supports() {
  const refs = useRefs()
  const profiles = useProfiles()
  const { ministryIds, isAdmin } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const wa = useWhatsApp()
  const [tab, setTab] = useState<SupportStatus | 'todos'>('aguardando')
  const [reasonFor, setReasonFor] = useState<SupportRow | null>(null)
  const types = (refs.data?.supportTypes ?? []).filter((s) => isAdmin || ministryIds.includes(s.ministry_id))
  const typeIds = types.map((t) => t.id)

  const q = useQuery({
    queryKey: ['supports', typeIds],
    enabled: typeIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('event_supports')
        .select('id, status, note, support_type_id, responded_by, event:events!inner(' + EVENT_SELECT + ')')
        .in('support_type_id', typeIds)
        .eq('event.status', 'aprovado')
        .gte('event.ends_at', new Date().toISOString())
      if (error) throw error
      return (data as unknown as SupportRow[]).sort((a, b) => a.event.starts_at.localeCompare(b.event.starts_at))
    },
  })
  const rows = (q.data ?? []).filter((r) => tab === 'todos' || r.status === tab)
  // Séries com várias datas aguardando: permite confirmar todas de uma vez
  const bulk = useMemo(() => {
    const m = new Map<string, SupportRow[]>()
    for (const r of q.data ?? []) {
      if (r.status !== 'aguardando' || !r.event.series_id) continue
      const k = `${r.event.series_id}|${r.support_type_id}`
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.values()].filter((g) => g.length > 1)
  }, [q.data])
  const [bulkBusy, setBulkBusy] = useState<string | null>(null)
  const confirmAll = async (g: SupportRow[]) => {
    setBulkBusy(g[0].id)
    try {
      for (const r of g) await rpc('respond_support', { p_support_id: r.id, p_status: 'confirmado', p_note: null })
      await qc.invalidateQueries()
      toast(`${g.length} datas confirmadas`)
      const st = refs.supportType.get(g[0].support_type_id)
      wa.open(waForEvents(g.map((r) => r.event), 'apoio_confirmado', refs, { extra: [`Apoio: ${st?.name} (${refs.ministry.get(st?.ministry_id ?? '')?.name})`] }))
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBulkBusy(null)
    }
  }

  const respond = async (r: SupportRow, status: SupportStatus, note?: string) => {
    try {
      await rpc('respond_support', { p_support_id: r.id, p_status: status, p_note: note ?? null })
      await qc.invalidateQueries()
      toast('Resposta registrada')
      const st = refs.supportType.get(r.support_type_id)
      if (status !== 'aguardando') {
        wa.open(waForEvents([r.event], status === 'confirmado' ? 'apoio_confirmado' : 'apoio_indisponivel', refs, {
          reason: note, extra: [`Apoio: ${st?.name} (${refs.ministry.get(st?.ministry_id ?? '')?.name})`],
        }))
      }
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <>
      <PageHeader title="Pedidos de apoio" subtitle={types.map((t) => t.name).join(' · ')} />
      <Page>
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'aguardando', label: 'Aguardando', count: (q.data ?? []).filter((r) => r.status === 'aguardando').length },
          { value: 'confirmado', label: 'Confirmados' },
          { value: 'indisponivel', label: 'Indisponíveis' },
          { value: 'todos', label: 'Todos' },
        ]} />
        {typeIds.length === 0 ? <Empty icon={<Handshake className="size-10" />} title="Seu ministério não atende pedidos de apoio" /> :
          q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : rows.length === 0 ? (
            <Empty icon={<Handshake className="size-10" />} title="Nenhum pedido aqui">Pedidos aparecem depois que o evento é aprovado.</Empty>
          ) : (
            <div className="space-y-3">
              {tab === 'aguardando' && bulk.map((g) => (
                <div key={g[0].id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
                  <p className="flex-1 text-sm"><b>{g[0].event.title}</b> · {refs.supportType.get(g[0].support_type_id)?.name} · {g.length} datas aguardando</p>
                  <Button size="sm" variant="ok" loading={bulkBusy === g[0].id} onClick={() => confirmAll(g)}><Check className="size-4" />Confirmar todas</Button>
                </div>
              ))}
              {rows.map((r) => {
                const st = refs.supportType.get(r.support_type_id)
                const ministry = refs.ministry.get(r.event.ministry_id)
                return (
                  <Card key={r.id} className="p-4">
                    <Link to={`/evento/${r.event.id}`} className="block">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium">{r.event.title}</p>
                        <SupportBadge name={st?.name ?? ''} status={r.status} />
                      </div>
                      <MinistryTag name={ministry?.name ?? ''} color={ministry?.color} />
                      <p className="mt-2 text-[13px] text-muted"><span className="capitalize">{fmt(r.event.starts_at, "EEE, dd/MM/yyyy")}</span> · {fmtRange(r.event.starts_at, r.event.ends_at, r.event.time_tbd)}</p>
                      <p className="text-[13px] text-muted">{spacesLabel(r.event, refs)}</p>
                      {r.note && <p className="mt-1 text-[13px]">Obs.: {r.note}</p>}
                      {r.responded_by && <p className="text-xs text-muted">Respondido por {profiles.name(r.responded_by)}</p>}
                    </Link>
                    <div className="mt-3 flex gap-2">
                      {r.status !== 'confirmado' && <Button size="sm" variant="ok" className="flex-1" onClick={() => respond(r, 'confirmado')}><Check className="size-4" />Confirmar</Button>}
                      {r.status !== 'indisponivel' && <Button size="sm" variant="secondary" className="flex-1" onClick={() => setReasonFor(r)}>Indisponível</Button>}
                      {r.status !== 'aguardando' && <Button size="sm" variant="ghost" onClick={() => respond(r, 'aguardando')}>Desfazer</Button>}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
      </Page>
      <ReasonSheet open={!!reasonFor} onClose={() => setReasonFor(null)} title="Apoio indisponível" confirmLabel="Confirmar"
        onConfirm={async (note) => { if (reasonFor) await respond(reasonFor, 'indisponivel', note); setReasonFor(null) }} />
      {wa.sheet}
    </>
  )
}
