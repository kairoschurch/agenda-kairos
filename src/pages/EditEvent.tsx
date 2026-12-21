import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Info } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ConflictList, useWhatsApp, waForEvents } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Chip, ConfirmSheet, ErrorBox, Field, Input, PageLoading, Select, Textarea, useToast } from '../components/ui'
import { rpc, useEvent, useRefs, useSeries } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, cap, dateKeyOf, diffDays, fmtKey, makeIso, timeOf, todayKey } from '../lib/dates'
import { Block } from './NewRequest'
import { conflictsFromError, errorMessage, type ConflictInfo } from '../lib/supabase'

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

export function EditEvent() {
  const { id } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const refs = useRefs()
  const { isAdmin } = useAuth()
  const { data: ev, isLoading } = useEvent(id)
  const series = useSeries(ev?.series_id)
  const wa = useWhatsApp(() => nav(`/evento/${id}`, { replace: true }))

  const [loaded, setLoaded] = useState(false)
  const [scope, setScope] = useState<'one' | 'following'>('one')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [responsible, setResponsible] = useState('')
  const [attendance, setAttendance] = useState('')
  const [date, setDate] = useState('')
  const [startTime, setStartTime] = useState('19:00')
  const [endTime, setEndTime] = useState('21:00')
  const [extraDays, setExtraDays] = useState(0)
  const [spaceIds, setSpaceIds] = useState<string[]>([])
  const [location, setLocation] = useState('')
  const [supportIds, setSupportIds] = useState<string[]>([])
  const [ministryId, setMinistryId] = useState('')
  const [timeTbd, setTimeTbd] = useState(false)
  const [override, setOverride] = useState(false)
  const [conflicts, setConflicts] = useState<ConflictInfo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)

  useEffect(() => {
    if (!ev || loaded) return
    setTitle(ev.title)
    setDescription(ev.description ?? '')
    setResponsible(ev.responsible ?? '')
    setAttendance(ev.expected_attendance?.toString() ?? '')
    setDate(dateKeyOf(ev.starts_at))
    setStartTime(timeOf(ev.starts_at))
    setEndTime(timeOf(ev.ends_at))
    setExtraDays(Math.max(0, diffDays(dateKeyOf(new Date(new Date(ev.ends_at).getTime() - 1).toISOString()), dateKeyOf(ev.starts_at))))
    setSpaceIds(ev.event_spaces.map((s) => s.space_id))
    setLocation(ev.location_text ?? '')
    setSupportIds(ev.event_supports.map((s) => s.support_type_id))
    setMinistryId(ev.ministry_id)
    setTimeTbd(ev.time_tbd)
    setLoaded(true)
  }, [ev, loaded])

  const external = spaceIds.some((sid) => refs.space.get(sid)?.is_external)
  const internalIds = spaceIds.filter((sid) => !refs.space.get(sid)?.is_external)
  const startsAt = date ? makeIso(date, startTime) : ''
  const endsAt = date ? makeIso(addDays(date, extraDays), endTime === '00:00' && extraDays === 0 ? '23:59' : endTime) : ''
  const following = (series.data?.events ?? []).filter((e) => ev && e.starts_at >= ev.starts_at && (e.status === 'pendente' || e.status === 'aprovado'))

  const slotChanged = useMemo(() => {
    if (!ev) return false
    return startsAt !== new Date(ev.starts_at).toISOString() || endsAt !== new Date(ev.ends_at).toISOString()
      || [...spaceIds].sort().join() !== ev.event_spaces.map((s) => s.space_id).sort().join()
      || (external && location.trim() !== (ev.location_text ?? ''))
  }, [ev, startsAt, endsAt, spaceIds, external, location])

  // conflitos para edição de data única
  useEffect(() => {
    if (!ev || !slotChanged || !internalIds.length || scope !== 'one' || endsAt <= startsAt) {
      setConflicts([])
      return
    }
    const t = setTimeout(async () => {
      try {
        const res = await rpc<ConflictInfo[]>('find_conflicts', { p_space_ids: internalIds, p_starts: [startsAt], p_ends: [endsAt], p_exclude_event: ev.id })
        setConflicts(res ?? [])
      } catch {
        setConflicts([])
      }
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev?.id, slotChanged, startsAt, endsAt, JSON.stringify(internalIds), scope])

  if (isLoading || !ev || !loaded) return <PageLoading />

  const minDate = isAdmin ? undefined : addDays(todayKey(), refs.data?.settings.min_lead_days ?? 7)
  const needsApproval = !isAdmin && ev.status === 'aprovado' && slotChanged
  const dirty = slotChanged || title !== ev.title || description !== (ev.description ?? '') || responsible !== (ev.responsible ?? '')
    || attendance !== (ev.expected_attendance?.toString() ?? '') || ministryId !== ev.ministry_id || timeTbd !== ev.time_tbd
    || [...supportIds].sort().join() !== ev.event_supports.map((s) => s.support_type_id).sort().join()
  const missing = [
    !title.trim() && 'nome do evento',
    !spaceIds.length && 'espaço',
    external && !location.trim() && 'local do evento externo',
    endsAt <= startsAt && 'horário de término depois do início',
    conflicts.length > 0 && !(isAdmin && override) && 'resolver o conflito de horário',
  ].filter(Boolean) as string[]
  const goBack = () => (window.history.length > 1 ? nav(-1) : nav(`/evento/${ev.id}`))

  const toggleSpace = (sid: string) => {
    const sp = refs.space.get(sid)
    if (sp?.is_external) setSpaceIds(spaceIds.includes(sid) ? [] : [sid])
    else setSpaceIds((cur) => {
      const noExt = cur.filter((x) => !refs.space.get(x)?.is_external)
      return noExt.includes(sid) ? noExt.filter((x) => x !== sid) : [...noExt, sid]
    })
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const p: Record<string, unknown> = {
        title: title.trim(), description, responsible, expected_attendance: attendance,
        space_ids: spaceIds, location_text: location, support_type_ids: supportIds,
        starts_at: startsAt, ends_at: endsAt, override: isAdmin && override,
      }
      if (isAdmin) Object.assign(p, { ministry_id: ministryId, time_tbd: timeTbd })
      const res = await rpc<{ applied: number; pending_changes: number }>('update_event', { p_event_id: ev.id, p, p_scope: scope })
      await qc.invalidateQueries()
      if (res.pending_changes > 0) {
        toast('Pedido de alteração enviado')
        const changed = { ...ev, title: title.trim(), starts_at: startsAt, ends_at: endsAt, event_spaces: spaceIds.map((s) => ({ space_id: s })), location_text: external ? location : null }
        wa.open(waForEvents([changed], 'alteracao', refs, { extra: res.pending_changes > 1 ? [`${res.pending_changes} datas da série`] : [] }))
      } else {
        toast('Alterações salvas')
        nav(`/evento/${ev.id}`, { replace: true })
      }
    } catch (e) {
      const c = conflictsFromError(e)
      if (c) setConflicts(c)
      setError(new Error(c ? 'Há conflito de horário com outro evento.' : errorMessage(e)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Editar evento" subtitle={ev.title}
        back={<button onClick={() => (dirty ? setLeaveOpen(true) : goBack())} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Voltar"><ArrowLeft className="size-5" /></button>} />
      <Page className="pb-28">
        {ev.series_id && following.length > 1 && (
          <Card className="mb-4 p-4">
            <p className="mb-2 text-sm font-medium">Aplicar em</p>
            <div className="flex flex-wrap gap-2">
              <Chip active={scope === 'one'} onClick={() => setScope('one')}>Só esta data</Chip>
              <Chip active={scope === 'following'} onClick={() => { setScope('following'); setDate(dateKeyOf(ev.starts_at)) }}>Esta e as seguintes ({following.length})</Chip>
            </div>
            {scope === 'following' && <p className="mt-2 text-xs text-muted">Cada data é mantida; muda horário, espaço e demais campos.</p>}
          </Card>
        )}

        <Block title="Evento">
          <div className="space-y-3">
          {isAdmin && (
            <Field label="Ministério">
              <Select value={ministryId} onChange={(e) => setMinistryId(e.target.value)}>
                {(refs.data?.ministries ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Nome do evento"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Descrição"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></Field>
          </div>
        </Block>

        <Block title="Quando">
          <div className="space-y-3">
          <Field label="Data" hint={date ? cap(fmtKey(date, "EEEE, d 'de' MMMM 'de' yyyy")) : undefined}><Input type="date" value={date} min={minDate} disabled={scope === 'following'} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Começa às"><Select value={startTime} onChange={(e) => setStartTime(e.target.value)}>{[...new Set([startTime, ...TIMES])].sort().map((t) => <option key={t}>{t}</option>)}</Select></Field>
            <Field label="Termina às"><Select value={endTime} onChange={(e) => setEndTime(e.target.value)}>{[...new Set([endTime, ...TIMES, '23:59'])].sort().map((t) => <option key={t}>{t}</option>)}</Select></Field>
          </div>
          <Field label="Dia do término">
            <Select value={extraDays} onChange={(e) => setExtraDays(Number(e.target.value))}>
              <option value={0}>No mesmo dia</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} dia{n > 1 ? 's' : ''} depois</option>)}
            </Select>
          </Field>
          {isAdmin && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={timeTbd} onChange={(e) => setTimeTbd(e.target.checked)} className="size-5" /> Horário a definir</label>}
          </div>
        </Block>

        <Block title="Onde">
          <div className="flex flex-wrap gap-2">
            {(refs.data?.spaces ?? []).filter((s) => s.active).map((s) => <Chip key={s.id} active={spaceIds.includes(s.id)} onClick={() => toggleSpace(s.id)}>{s.name}</Chip>)}
          </div>
          {external && <Field label="Local" className="mt-3"><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>}
        </Block>

        <Block title="Apoio de outros ministérios">
          <div className="flex flex-wrap gap-2">
            {(refs.data?.supportTypes ?? []).filter((s) => s.active && (s.ministry_id !== ministryId || supportIds.includes(s.id))).map((s) => (
              <Chip key={s.id} active={supportIds.includes(s.id)} onClick={() => setSupportIds((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))}>{s.name}</Chip>
            ))}
          </div>
        </Block>

        <Block title="Detalhes">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Responsável no dia"><Input value={responsible} onChange={(e) => setResponsible(e.target.value)} /></Field>
            <Field label="Público estimado"><Input type="number" inputMode="numeric" min={0} value={attendance} onChange={(e) => setAttendance(e.target.value)} /></Field>
          </div>
        </Block>

        {needsApproval && (
          <div className="mb-4 flex gap-2 rounded-xl bg-tint px-3 py-2.5 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-accent" />
            Mudança de data, horário ou espaço vai para aprovação. O horário atual continua reservado até lá.
          </div>
        )}
        {conflicts.length > 0 && (
          <div className="mb-4 rounded-xl bg-danger-bg px-3 py-2.5 text-sm text-danger">
            Conflito de horário:
            <ConflictList items={conflicts} />
            {isAdmin && <label className="mt-2 flex items-center gap-2 text-ink"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="size-4" /> Salvar mesmo assim (fica no histórico)</label>}
          </div>
        )}
        <ErrorBox error={error} />
      </Page>
      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:left-64">
        <div className="mx-auto max-w-3xl">
          {missing.length > 0 ? (
            <p className="mb-2 text-sm text-danger">Falta: {missing.join(' · ')}</p>
          ) : !dirty ? (
            <p className="mb-2 text-sm text-muted">Nada alterado ainda.</p>
          ) : null}
          <Button block size="lg" loading={busy} disabled={missing.length > 0 || !dirty} onClick={save}>
            {needsApproval ? 'Enviar pedido de alteração' : 'Salvar alterações'}
          </Button>
        </div>
      </div>
      {wa.sheet}
      <ConfirmSheet open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Descartar as alterações?"
        confirmLabel="Descartar" variant="danger" cancelLabel="Continuar editando" onConfirm={() => { setLeaveOpen(false); goBack() }}>
        O evento continua como estava. O que você mudou aqui não será salvo.
      </ConfirmSheet>
    </>
  )
}
