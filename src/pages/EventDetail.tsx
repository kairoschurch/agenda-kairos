import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  AlertTriangle, ArrowLeft, CalendarClock, Check, Clock, MapPin, MessageCircle, Pencil, Plus, Repeat, Trash2, Users, X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  MinistryTag, spaceNames, spacesLabel, StatusBadge, SupportBadge, useWhatsApp, waForEvents, pendingChange,
} from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Chip, ErrorBox, Field, Input, PageLoading, ReasonSheet, Section, Select, Sheet, useToast } from '../components/ui'
import { rpc, useEvent, useProfiles, useRefs, useSeries } from '../lib/api'
import { useAuth } from '../lib/auth'
import { cap, dateKeyOf, fmt, fmtRange, fmtShort } from '../lib/dates'
import { errorMessage, supabase, type AgendaEvent, type Person } from '../lib/supabase'
import { useQuery } from '@tanstack/react-query'

type Scope = 'one' | 'following' | 'series'

export function EventDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const refs = useRefs()
  const profiles = useProfiles()
  const { isAdmin, ministryIds } = useAuth()
  const { data: ev, isLoading, error } = useEvent(id)
  const series = useSeries(ev?.series_id)
  const wa = useWhatsApp()
  const [rejectOpen, setRejectOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [changeRejectOpen, setChangeRejectOpen] = useState(false)
  const [scopeFor, setScopeFor] = useState<null | 'approve' | 'reject' | 'cancel'>(null)
  const [scope, setScope] = useState<Scope>('one')
  const [busy, setBusy] = useState(false)
  const [showDates, setShowDates] = useState(false)
  const [supportReason, setSupportReason] = useState<string | null>(null)
  const [personOpen, setPersonOpen] = useState(false)

  if (isLoading) return <PageLoading />
  if (error || !ev) {
    return (
      <>
        <PageHeader title="Evento" back={<BackBtn />} />
        <Page><ErrorBox error={error ?? new Error('Evento não encontrado ou sem permissão para ver.')} /></Page>
      </>
    )
  }

  const ministry = refs.ministry.get(ev.ministry_id)
  const own = ministryIds.includes(ev.ministry_id)
  const live = ev.status === 'pendente' || ev.status === 'aprovado'
  const canEdit = live && (isAdmin || (own && !ev.is_fixed))
  const change = pendingChange(ev)
  const seriesEvents = series.data?.events ?? []
  const following = seriesEvents.filter((e) => e.starts_at >= ev.starts_at && (e.status === 'pendente' || e.status === 'aprovado'))
  const seriesPending = seriesEvents.filter((e) => e.status === 'pendente')
  const seriesLive = seriesEvents.filter((e) => e.status === 'pendente' || e.status === 'aprovado')
  const summary = series.data?.series?.summary ?? null

  const refresh = () => qc.invalidateQueries()

  /** "10 datas (13/02 a 11/12)" ou "13/02/2027" */
  const countLabel = (list: AgendaEvent[]) => {
    const ds = list.map((e) => dateKeyOf(e.starts_at)).sort()
    if (ds.length <= 1) return fmtShort(ds[0] ?? date)
    return `${ds.length} datas (${fmtShort(ds[0]).slice(0, 5)} a ${fmtShort(ds[ds.length - 1]).slice(0, 5)})`
  }

  const targets = (kind: 'approve' | 'reject' | 'cancel', s: Scope): AgendaEvent[] => {
    if (s === 'one') return [ev]
    if (kind === 'cancel') return s === 'following' ? following : seriesLive
    return seriesPending
  }

  const undoDecision = async (ids: string[]) => {
    try {
      await rpc('reopen_events', { p_event_ids: ids })
      wa.open(null)
      await refresh()
      toast('Decisão desfeita: o pedido voltou para pendente')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const runDecision = async (approve: boolean, reason: string | null, s: Scope) => {
    const list = targets(approve ? 'approve' : 'reject', s)
    setBusy(true)
    try {
      await rpc('decide_events', { p_event_ids: list.map((e) => e.id), p_approve: approve, p_reason: reason })
      await refresh()
      const ids = list.map((e) => e.id)
      toast(`${approve ? 'Aprovado' : 'Recusado'}: ${countLabel(list)}`, 'ok', { action: { label: 'Desfazer', onClick: () => undoDecision(ids) } })
      wa.open(waForEvents(list, approve ? 'aprovada' : 'recusada', refs, { reason, summary: list.length > 1 ? summary : null }))
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
      setRejectOpen(false)
      setScopeFor(null)
    }
  }

  const runCancel = async (reason: string, s: Scope) => {
    const list = targets('cancel', s)
    try {
      await rpc('cancel_events', { p_event_ids: list.map((e) => e.id), p_reason: reason || null })
      await refresh()
      toast('Cancelado')
      setCancelOpen(false)
      wa.open(waForEvents(list, 'cancelada', refs, { reason, summary: list.length > 1 ? summary : null }))
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const decideChange = async (approve: boolean, reason: string | null) => {
    if (!change) return
    setBusy(true)
    try {
      await rpc('decide_change', { p_change_id: change.id, p_approve: approve, p_reason: reason })
      await refresh()
      toast(approve ? 'Alteração aprovada' : 'Alteração recusada')
      setChangeRejectOpen(false)
      wa.open(waForEvents([{ ...ev, starts_at: approve ? change.starts_at : ev.starts_at, ends_at: approve ? change.ends_at : ev.ends_at, event_spaces: approve ? change.space_ids.map((s) => ({ space_id: s })) : ev.event_spaces, location_text: approve ? change.location_text : ev.location_text }],
        approve ? 'alteracao_aprovada' : 'alteracao_recusada', refs, { reason }))
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const respond = async (supportId: string, status: string, note?: string) => {
    try {
      await rpc('respond_support', { p_support_id: supportId, p_status: status, p_note: note ?? null })
      await refresh()
      toast('Resposta registrada')
      const st = refs.supportType.get(ev.event_supports.find((s) => s.id === supportId)?.support_type_id ?? '')
      if (status !== 'aguardando') {
        wa.open(waForEvents([ev], status === 'confirmado' ? 'apoio_confirmado' : 'apoio_indisponivel', refs, {
          reason: note, extra: [`Apoio: ${st?.name} (${refs.ministry.get(st?.ministry_id ?? '')?.name})`],
        }))
      }
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  const askScope = (kind: 'approve' | 'reject' | 'cancel') => {
    const multi = kind === 'cancel' ? seriesLive.length > 1 && !ev.is_fixed : seriesPending.length > 1
    if (!multi) {
      if (kind === 'approve') runDecision(true, null, 'one')
      if (kind === 'reject') setRejectOpen(true)
      if (kind === 'cancel') setCancelOpen(true)
      return
    }
    setScope('one')
    setScopeFor(kind)
  }

  const shareCurrent = () => {
    const kind = ev.status === 'pendente' ? (change ? 'alteracao' : 'nova') : ev.status === 'cancelado' ? 'cancelada' : ev.status === 'recusado' ? 'recusada' : 'criada'
    wa.open(waForEvents([ev], kind, refs, { reason: ev.decision_reason ?? ev.cancel_reason, by: profiles.name(ev.created_by) }))
  }

  const date = dateKeyOf(ev.starts_at)
  return (
    <>
      <PageHeader title={ev.title} subtitle={ministry?.name} back={<BackBtn />}
        actions={<button onClick={shareCurrent} className="flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-surface-2" aria-label="Avisar no grupo do WhatsApp"><MessageCircle className="size-5" /><span className="hidden min-[380px]:inline">Avisar</span></button>} />
      <Page>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <StatusBadge status={ev.status} />
          <MinistryTag name={ministry?.name ?? ''} color={ministry?.color} />
          {ev.is_fixed && <span className="text-xs text-muted">· Agenda fixa</span>}
        </div>

        <Card className="mb-4 divide-y divide-line">
          <Row icon={<CalendarClock className="size-5" />}>
            <span className="font-medium">{cap(fmt(ev.starts_at, "EEEE, d 'de' MMMM 'de' yyyy"))}</span>
            <span className="block text-sm text-muted">{fmtRange(ev.starts_at, ev.ends_at, ev.time_tbd)}</span>
          </Row>
          <Row icon={<MapPin className="size-5" />}>{spacesLabel(ev, refs) || '—'}</Row>
          {ev.series_id && summary && (
            <Row icon={<Repeat className="size-5" />}>
              <button onClick={() => setShowDates(!showDates)} className="text-left">
                <span>{summary}</span>
                <span className="block text-sm text-muted underline">{seriesEvents.length} datas · {showDates ? 'esconder' : 'ver todas'}</span>
              </button>
            </Row>
          )}
          {showDates && (
            <ul className="max-h-72 overflow-y-auto px-4 py-2">
              {seriesEvents.map((e) => (
                <li key={e.id}>
                  <Link to={`/evento/${e.id}`} replace className={clsx('flex items-center justify-between py-1.5 text-sm', e.id === ev.id && 'font-semibold')}>
                    <span className="capitalize">{fmt(e.starts_at, "EEE, dd/MM/yyyy")} · {fmtRange(e.starts_at, e.ends_at, e.time_tbd)}</span>
                    <StatusBadge status={e.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(ev.responsible || ev.expected_attendance != null) && (
            <Row icon={<Users className="size-5" />}>
              {ev.responsible && <span className="block">Responsável: {ev.responsible}</span>}
              {ev.expected_attendance != null && <span className="block text-sm text-muted">Público estimado: {ev.expected_attendance}</span>}
            </Row>
          )}
        </Card>

        {ev.description && <p className="mb-4 whitespace-pre-wrap px-1 text-[15px]">{ev.description}</p>}

        {change && (
          <Card className="mb-4 border-warn/50 bg-warn-bg/40 p-4">
            <p className="mb-1 flex items-center gap-2 font-medium text-warn"><Clock className="size-4" /> Alteração aguardando aprovação</p>
            <p className="text-sm">
              Novo: <span className="capitalize">{fmt(change.starts_at, "EEE, dd/MM/yyyy")}</span> · {fmtRange(change.starts_at, change.ends_at)} · {change.location_text ? `Externo · ${change.location_text}` : spaceNames(change.space_ids, refs)}
            </p>
            <p className="mt-1 text-xs text-muted">O horário atual continua reservado até a decisão. Pedido por {profiles.name(change.requested_by) ?? '—'}.</p>
            {isAdmin && (
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="ok" loading={busy} onClick={() => decideChange(true, null)}><Check className="size-4" />Aprovar alteração</Button>
                <Button size="sm" variant="secondary" onClick={() => setChangeRejectOpen(true)}><X className="size-4" />Recusar</Button>
              </div>
            )}
          </Card>
        )}

        {(ev.conflict_override || ev.lead_override) && (
          <div className="mb-4 flex gap-2 rounded-xl bg-warn-bg px-3 py-2.5 text-sm text-warn">
            <AlertTriangle className="size-4 shrink-0" />
            {ev.conflict_override ? 'Criado por um admin por cima de um conflito de horário.' : 'Criado por um admin com menos antecedência que o mínimo.'}
          </div>
        )}

        {ev.event_supports.length > 0 && (
          <Section title="Apoio de outros ministérios">
            <Card className="divide-y divide-line">
              {ev.event_supports.map((s) => {
                const st = refs.supportType.get(s.support_type_id)
                const mine = isAdmin || ministryIds.includes(st?.ministry_id ?? '')
                return (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <SupportBadge name={st?.name ?? ''} status={s.status} />
                      <span className="ml-2 text-xs text-muted">{refs.ministry.get(st?.ministry_id ?? '')?.name}</span>
                      {s.note && <p className="mt-1 text-xs text-muted">{s.note}</p>}
                      {s.responded_by && <p className="mt-0.5 text-xs text-muted">por {profiles.name(s.responded_by)}</p>}
                    </div>
                    {mine && ev.status === 'aprovado' && (
                      <div className="flex gap-1.5">
                        {s.status !== 'confirmado' && <Button size="sm" variant="secondary" onClick={() => respond(s.id, 'confirmado')}><Check className="size-4" />Confirmar</Button>}
                        {s.status !== 'indisponivel' && <Button size="sm" variant="ghost" onClick={() => setSupportReason(s.id)}>Indisponível</Button>}
                        {s.status !== 'aguardando' && <Button size="sm" variant="ghost" onClick={() => respond(s.id, 'aguardando')}>Desfazer</Button>}
                      </div>
                    )}
                  </div>
                )
              })}
            </Card>
            {ev.status === 'pendente' && <p className="mt-1.5 px-1 text-xs text-muted">Os ministérios de apoio respondem depois da aprovação.</p>}
          </Section>
        )}

        {(ev.event_people.length > 0 || isAdmin) && (
          <Section title="Pregadores e convidados" action={isAdmin && live ? <Button size="sm" variant="ghost" onClick={() => setPersonOpen(true)}><Plus className="size-4" />Adicionar</Button> : null}>
            {ev.event_people.length === 0 ? (
              <p className="px-1 text-sm text-muted">Ninguém escalado.</p>
            ) : (
              <Card className="divide-y divide-line">
                {ev.event_people.map((p) => <PersonRow key={p.id} ep={p} canEdit={isAdmin} onChange={refresh} />)}
              </Card>
            )}
          </Section>
        )}

        <Section title="Registro">
          <div className="space-y-1 px-1 text-sm text-muted">
            {ev.created_by && <p>{ev.is_fixed ? 'Criado' : ev.status === 'pendente' || !ev.decided_by || ev.decided_by !== ev.created_by ? 'Solicitado' : 'Criado'} por {profiles.name(ev.created_by) ?? '—'} em {fmt(ev.created_at, "dd/MM/yyyy 'às' HH:mm")}</p>}
            {ev.decided_at && ev.decided_by && ev.decided_by !== ev.created_by && (
              <p>{ev.status === 'recusado' ? 'Recusado' : 'Aprovado'} por {profiles.name(ev.decided_by) ?? '—'} em {fmt(ev.decided_at, "dd/MM/yyyy 'às' HH:mm")}</p>
            )}
            {ev.decision_reason && <p className="text-danger">Motivo: {ev.decision_reason}</p>}
            {ev.cancelled_at && <p>Cancelado por {profiles.name(ev.cancelled_by) ?? '—'} em {fmt(ev.cancelled_at, "dd/MM/yyyy 'às' HH:mm")}{ev.cancel_reason ? ` · ${ev.cancel_reason}` : ''}</p>}
          </div>
        </Section>

        {/* Ações */}
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {isAdmin && ev.status === 'pendente' ? (
            <>
              <Button variant="ok" size="lg" loading={busy} onClick={() => askScope('approve')}><Check className="size-5" />Aprovar</Button>
              <Button variant="danger-outline" size="lg" onClick={() => askScope('reject')}><X className="size-5" />Recusar</Button>
            </>
          ) : (
            <>
              {canEdit && <Button variant="secondary" size="lg" onClick={() => nav(`/evento/${ev.id}/editar`)}><Pencil className="size-4" />Editar</Button>}
              {canEdit && <Button variant="danger-outline" size="lg" onClick={() => askScope('cancel')}><Trash2 className="size-4" />Cancelar evento</Button>}
            </>
          )}
        </div>
        {isAdmin && ev.status === 'pendente' && canEdit && (
          <div className="mt-2 flex justify-center">
            <Button variant="ghost" size="md" onClick={() => nav(`/evento/${ev.id}/editar`)}><Pencil className="size-4" />Editar antes de decidir</Button>
          </div>
        )}
        {!isAdmin && own && ev.status === 'aprovado' && !ev.is_fixed && (
          <p className="mt-3 px-1 text-xs text-muted">Mudar data, horário ou espaço envia um pedido de alteração para os admins.</p>
        )}
      </Page>

      {/* Escolha: só esta data ou a série */}
      <Sheet open={!!scopeFor} onClose={() => setScopeFor(null)} title={`${scopeFor === 'approve' ? 'Aprovar' : scopeFor === 'reject' ? 'Recusar' : 'Cancelar'} quais datas?`}
        footer={<Button block size="lg" variant={scopeFor === 'approve' ? 'ok' : 'danger'} loading={busy} onClick={() => {
          if (scopeFor === 'approve') runDecision(true, null, scope)
          else if (scopeFor === 'reject') { setScopeFor(null); setRejectOpen(true) }
          else { setScopeFor(null); setCancelOpen(true) }
        }}>{scopeFor === 'approve' ? `Aprovar ${countLabel(targets('approve', scope))}` : 'Continuar'}</Button>}>
        <p className="mb-3 text-sm text-muted">Este evento faz parte de uma série ({summary ?? 'repetição'}).</p>
        <div className="flex flex-col gap-2 pb-2">
          <Chip active={scope === 'one'} onClick={() => setScope('one')} className="h-11 justify-start">Só esta data ({fmtShort(date)})</Chip>
          {scopeFor === 'cancel' ? (
            <>
              {following.length > 1 && following.length < seriesLive.length && (
                <Chip active={scope === 'following'} onClick={() => setScope('following')} className="h-11 justify-start">Esta e as seguintes ({following.length})</Chip>
              )}
              <Chip active={scope === 'series'} onClick={() => setScope('series')} className="h-11 justify-start">Todas as datas da série ({seriesLive.length})</Chip>
            </>
          ) : (
            <Chip active={scope === 'series'} onClick={() => setScope('series')} className="h-11 justify-start">Todas as pendentes da série ({seriesPending.length})</Chip>
          )}
        </div>
      </Sheet>

      <ReasonSheet open={rejectOpen} onClose={() => setRejectOpen(false)} title={`Recusar ${countLabel(targets('reject', scope))}?`}
        confirmLabel={targets('reject', scope).length > 1 ? `Recusar ${targets('reject', scope).length} datas` : 'Recusar'}
        onConfirm={(r) => runDecision(false, r, scope)}>
        <p className="mb-3 text-sm text-muted"><b className="text-ink">{ev.title}</b> · {ministry?.name}. Quem pediu verá o motivo.</p>
      </ReasonSheet>
      <ReasonSheet open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancelar ${countLabel(targets('cancel', scope))}?`} required={false}
        confirmLabel={targets('cancel', scope).length > 1 ? `Cancelar ${targets('cancel', scope).length} datas` : 'Cancelar evento'}
        onConfirm={(r) => runCancel(r, scope)}>
        <p className="mb-3 text-sm text-muted"><b className="text-ink">{ev.title}</b>{summary && targets('cancel', scope).length > 1 ? ` · ${summary}` : ''}. O horário fica livre para outras solicitações e o cancelamento fica no histórico.</p>
      </ReasonSheet>
      <ReasonSheet open={changeRejectOpen} onClose={() => setChangeRejectOpen(false)} title="Recusar alteração" confirmLabel="Recusar"
        onConfirm={(r) => decideChange(false, r)} />
      <ReasonSheet open={!!supportReason} onClose={() => setSupportReason(null)} title="Apoio indisponível" confirmLabel="Confirmar"
        onConfirm={async (r) => { await respond(supportReason!, 'indisponivel', r); setSupportReason(null) }} />
      <AddPersonSheet open={personOpen} onClose={() => setPersonOpen(false)} eventId={ev.id} onDone={refresh} />
      {wa.sheet}
    </>
  )
}

function BackBtn() {
  const nav = useNavigate()
  return (
    <button onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Voltar">
      <ArrowLeft className="size-5" />
    </button>
  )
}

function Row({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 p-4">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function PersonRow({ ep, canEdit, onChange }: { ep: AgendaEvent['event_people'][number]; canEdit: boolean; onChange: () => void }) {
  const toast = useToast()
  const toggle = async () => {
    const { error } = await supabase.from('event_people').update({ confirmed: !ep.confirmed }).eq('id', ep.id)
    if (error) toast(errorMessage(error), 'error')
    else onChange()
  }
  const remove = async () => {
    const { error } = await supabase.from('event_people').delete().eq('id', ep.id)
    if (error) toast(errorMessage(error), 'error')
    else onChange()
  }
  return (
    <div className="flex items-center justify-between gap-2 p-3">
      <div>
        <p className="font-medium">{ep.person?.name}</p>
        <p className="text-xs text-muted">{ep.role}{ep.person?.church ? ` · ${ep.person.church}` : ''}{ep.notes ? ` · ${ep.notes}` : ''}</p>
      </div>
      <div className="flex items-center gap-1">
        <button disabled={!canEdit} onClick={toggle}
          className={clsx('h-7 rounded-full px-2.5 text-xs font-medium', ep.confirmed ? 'bg-ok-bg text-ok' : 'bg-surface-2 text-muted')}>
          {ep.confirmed ? 'Confirmado' : 'Pendente'}
        </button>
        {canEdit && <button onClick={remove} className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-2" aria-label="Remover da escala"><Trash2 className="size-4" /></button>}
      </div>
    </div>
  )
}

function AddPersonSheet({ open, onClose, eventId, onDone }: { open: boolean; onClose: () => void; eventId: string; onDone: () => void }) {
  const toast = useToast()
  const people = useQuery({
    queryKey: ['people'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from('people').select('*').eq('active', true).order('name')
      if (error) throw error
      return data as Person[]
    },
  })
  const [personId, setPersonId] = useState('')
  const [newName, setNewName] = useState('')
  const [newChurch, setNewChurch] = useState('')
  const [role, setRole] = useState<'Pregador' | 'Ministração' | 'Convidado'>('Pregador')
  const [confirmed, setConfirmed] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      let pid = personId
      if (pid === 'novo') {
        const { data, error } = await supabase.from('people')
          .insert({ name: newName.trim(), church: newChurch.trim() || null, kind: role === 'Pregador' ? 'pregador' : 'convidado' })
          .select('id').single()
        if (error) throw error
        pid = data.id
      }
      const { error } = await supabase.from('event_people').insert({ event_id: eventId, person_id: pid, role, confirmed, notes: notes.trim() || null })
      if (error) throw error
      toast('Adicionado à escala')
      setPersonId(''); setNewName(''); setNewChurch(''); setNotes(''); setConfirmed(false)
      onDone()
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Adicionar à escala"
      footer={<Button block size="lg" loading={busy} disabled={!personId || (personId === 'novo' && !newName.trim())} onClick={save}>Adicionar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Pessoa">
          <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Escolha…</option>
            <option value="novo">+ Cadastrar nova pessoa</option>
            {(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.church ? ` (${p.church})` : ''}</option>)}
          </Select>
        </Field>
        {personId === 'novo' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome"><Input value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
            <Field label="Igreja / ministério"><Input value={newChurch} onChange={(e) => setNewChurch(e.target.value)} /></Field>
          </div>
        )}
        <Field label="Função">
          <Select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option>Pregador</option><option>Ministração</option><option>Convidado</option>
          </Select>
        </Field>
        <Field label="Observação (opcional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: tema da ministração" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="size-4" /> Já confirmado</label>
      </div>
    </Sheet>
  )
}
