import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  AlertTriangle, ArrowLeft, Ban, CircleCheck, Info, MessageCircle, RotateCcw, X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { WhatsAppSheet } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { MiniCalendar } from '../components/MiniCalendar'
import { Button, Card, Chip, ConfirmSheet, ErrorBox, Field, Input, Select, Textarea, useToast } from '../components/ui'
import { rpc, useEvent, useRefs, useSeries } from '../lib/api'
import { useAuth } from '../lib/auth'
import {
  addDays, addMonthsExact, cap, dateKeyOf, diffDays, fmtDay, fmtKey, fmtRange, fmtShort, makeIso, timeOf, todayKey,
  WEEKDAYS, WEEKDAYS_SHORT, type DateKey,
} from '../lib/dates'
import {
  defaultRecurrence, describeDates, describeRule, generateDates, RECURRENCE_LABELS, toRRule,
  type EndMode, type Recurrence, type RecurrenceType,
} from '../lib/recurrence'
import { conflictsFromError, errorMessage, type ConflictInfo } from '../lib/supabase'
import { buildMessage } from '../lib/whatsapp'

export function Block({ id, title, children, hint, error }: { id?: string; title: string; children: ReactNode; hint?: ReactNode; error?: ReactNode }) {
  return (
    <Card className={clsx('mb-4 scroll-mt-20 p-4', error && 'border-danger/50')}>
      <h2 id={id} className="mb-3 scroll-mt-24 font-display font-medium text-lg leading-snug">{title}</h2>
      {hint && <p className="-mt-2 mb-3 text-sm text-muted">{hint}</p>}
      {children}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Card>
  )
}

const TIME_PRESETS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

// ---------------------------------------------------------------------------
// Rascunho: o formulário é salvo neste aparelho e volta se a pessoa sair ou a página recarregar
// ---------------------------------------------------------------------------
const DRAFT_KEY = 'rascunho-solicitacao'
const DRAFT_DAYS = 7
interface Draft {
  v: 1
  savedAt: number
  ministryId: string
  title: string
  description: string
  responsible: string
  attendance: string
  rec: Recurrence
  startTime: string
  endTime: string
  extraDays: number
  spaceIds: string[]
  location: string
  supportIds: string[]
  excluded: string[]
  category: string
  timeTbd: boolean
}
function loadDraft(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') as Draft | null
    if (!d || d.v !== 1 || Date.now() - d.savedAt > DRAFT_DAYS * 86400000) return null
    return d
  } catch {
    return null
  }
}
const clearDraft = () => localStorage.removeItem(DRAFT_KEY)

/** Ordinais concordando com o dia da semana: "2º sábado", "2ª terça" */
function nthOptions(weekday: number) {
  const fem = weekday >= 1 && weekday <= 5
  return [1, 2, 3, 4, -1].map((n) => ({ n, label: n === -1 ? (fem ? 'última' : 'último') : `${n}${fem ? 'ª' : 'º'}` }))
}

export function NewRequest() {
  const refs = useRefs()
  const { isAdmin, ministryIds, profile } = useAuth()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const [params] = useSearchParams()
  const today = todayKey()
  const settings = refs.data?.settings
  const minLead = settings?.min_lead_days ?? 7
  const firstAllowed = isAdmin ? today : addDays(today, minLead)
  const horizon = isAdmin ? addMonthsExact(today, 36) : addMonthsExact(today, settings?.max_horizon_months ?? 12)

  const myMinistries = (refs.data?.ministries ?? []).filter((m) => m.active && (isAdmin || ministryIds.includes(m.id)))
  const requested = params.get('data')
  const requestedTooSoon = !!requested && requested >= today && requested < firstAllowed
  const initialDate = requested && requested >= firstAllowed ? requested : firstAllowed

  // "Pedir de novo": copia os dados de um evento existente
  const copyId = params.get('copiar') ?? undefined
  const copySrc = useEvent(copyId)
  const copySeries = useSeries(copySrc.data?.series_id)
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null)

  // Rascunho: restaura sozinho quando a pessoa não veio de uma data específica nem de "Pedir de novo"
  const [savedDraft] = useState(loadDraft)
  const [restored, setRestored] = useState(() => !!savedDraft && !requested && !copyId)
  const d0 = restored ? savedDraft : null

  const [ministryId, setMinistryId] = useState(d0?.ministryId ?? '')
  const [title, setTitle] = useState(d0?.title ?? '')
  const [description, setDescription] = useState(d0?.description ?? '')
  const [responsible, setResponsible] = useState(d0?.responsible ?? '')
  const [attendance, setAttendance] = useState(d0?.attendance ?? '')
  const [rec, setRec] = useState<Recurrence>(() => d0?.rec ?? defaultRecurrence(initialDate))
  const [startTime, setStartTime] = useState(d0?.startTime ?? '19:00')
  const [endTime, setEndTime] = useState(d0?.endTime ?? '21:00')
  const [extraDays, setExtraDays] = useState(d0?.extraDays ?? 0)
  const [spaceIds, setSpaceIds] = useState<string[]>(d0?.spaceIds ?? [])
  const [location, setLocation] = useState(d0?.location ?? '')
  const [supportIds, setSupportIds] = useState<string[]>(d0?.supportIds ?? [])
  const [excluded, setExcluded] = useState<string[]>(d0?.excluded ?? [])
  const [category, setCategory] = useState(d0?.category ?? 'evento')
  const [timeTbd, setTimeTbd] = useState(d0?.timeTbd ?? false)
  const [override, setOverride] = useState(false)
  const [conflicts, setConflicts] = useState<ConflictInfo[]>([])
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [done, setDone] = useState<{ firstId: string; text: string; count: number } | null>(null)
  const [waText, setWaText] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [confirmPartial, setConfirmPartial] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [showAllDates, setShowAllDates] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!ministryId && myMinistries.length) {
      setMinistryId((myMinistries.find((m) => !m.is_general) ?? myMinistries[0]).id)
    }
  }, [myMinistries, ministryId])

  useEffect(() => {
    const ev = copySrc.data
    if (!ev || copiedFrom || (ev.series_id && copySeries.isLoading)) return
    if (myMinistries.some((m) => m.id === ev.ministry_id)) setMinistryId(ev.ministry_id)
    setTitle(ev.title)
    setDescription(ev.description ?? '')
    setResponsible(ev.responsible ?? '')
    setAttendance(ev.expected_attendance?.toString() ?? '')
    setStartTime(timeOf(ev.starts_at))
    setEndTime(timeOf(ev.ends_at))
    setExtraDays(Math.max(0, diffDays(dateKeyOf(new Date(new Date(ev.ends_at).getTime() - 1).toISOString()), dateKeyOf(ev.starts_at))))
    setSpaceIds(ev.event_spaces.map((s) => s.space_id))
    setLocation(ev.location_text ?? '')
    setSupportIds(ev.event_supports.map((s) => s.support_type_id))
    const r = copySeries.data?.series?.recurrence as Partial<Recurrence> | null | undefined
    const base = defaultRecurrence(firstAllowed)
    setRec(r && typeof r === 'object' && r.type
      ? { ...base, ...r, start: firstAllowed, dates: [], endMode: r.endMode === 'count' ? 'count' : 'year_end', until: undefined }
      : base)
    setCopiedFrom(ev.title)
  }, [copySrc.data, copySeries.data, copySeries.isLoading, copiedFrom, myMinistries, firstAllowed])

  const dirty = !!(title.trim() || description.trim() || responsible.trim() || attendance || spaceIds.length || supportIds.length
    || location.trim() || excluded.length || rec.type !== 'none')

  // Salva o rascunho (com pequeno atraso) enquanto a pessoa preenche
  useEffect(() => {
    if (done || !dirty) return
    const t = setTimeout(() => {
      const d: Draft = {
        v: 1, savedAt: Date.now(), ministryId, title, description, responsible, attendance, rec, startTime, endTime,
        extraDays, spaceIds, location, supportIds, excluded, category, timeTbd,
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    }, 400)
    return () => clearTimeout(t)
  }, [done, dirty, ministryId, title, description, responsible, attendance, rec, startTime, endTime, extraDays, spaceIds, location, supportIds, excluded, category, timeTbd])

  const restoreDraft = () => {
    if (!savedDraft) return
    setMinistryId(savedDraft.ministryId); setTitle(savedDraft.title); setDescription(savedDraft.description)
    setResponsible(savedDraft.responsible); setAttendance(savedDraft.attendance); setRec(savedDraft.rec)
    setStartTime(savedDraft.startTime); setEndTime(savedDraft.endTime); setExtraDays(savedDraft.extraDays)
    setSpaceIds(savedDraft.spaceIds); setLocation(savedDraft.location); setSupportIds(savedDraft.supportIds)
    setExcluded(savedDraft.excluded); setCategory(savedDraft.category); setTimeTbd(savedDraft.timeTbd)
    setRestored(true)
  }
  const discardDraft = () => {
    clearDraft()
    setTitle(''); setDescription(''); setResponsible(''); setAttendance(''); setRec(defaultRecurrence(initialDate))
    setStartTime('19:00'); setEndTime('21:00'); setExtraDays(0); setSpaceIds([]); setLocation(''); setSupportIds([])
    setExcluded([]); setCategory('evento'); setTimeTbd(false)
    setRestored(false)
    toast('Rascunho descartado')
  }

  const spaces = (refs.data?.spaces ?? []).filter((s) => s.active)
  const external = spaceIds.some((id) => refs.space.get(id)?.is_external)
  const internalIds = spaceIds.filter((id) => !refs.space.get(id)?.is_external)

  const dates = useMemo(() => generateDates(rec, horizon), [rec, horizon])
  const occurrences = useMemo(
    () => dates.map((k) => ({ date: k, starts_at: makeIso(k, startTime), ends_at: makeIso(addDays(k, extraDays), endTime) })),
    [dates, startTime, endTime, extraDays],
  )
  const timeError = occurrences.length > 0 && occurrences[0].ends_at <= occurrences[0].starts_at
    ? 'O horário de término precisa ser depois do início' : null

  // Verifica conflitos no servidor (com atraso para não chamar a cada toque)
  useEffect(() => {
    if (!internalIds.length || !occurrences.length || timeError) {
      setConflicts([])
      return
    }
    const t = setTimeout(async () => {
      setChecking(true)
      try {
        const res = await rpc<ConflictInfo[]>('find_conflicts', {
          p_space_ids: internalIds,
          p_starts: occurrences.map((o) => o.starts_at),
          p_ends: occurrences.map((o) => o.ends_at),
        })
        setConflicts(res ?? [])
      } catch {
        setConflicts([])
      } finally {
        setChecking(false)
      }
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(internalIds), JSON.stringify(occurrences), timeError])

  const rows = occurrences.map((o, i) => {
    const conf = conflicts.filter((c) => c.idx === i + 1)
    const early = o.date < addDays(today, minLead)
    const blocked = (conf.length > 0 && !(isAdmin && override)) || (early && !isAdmin)
    const skip = excluded.includes(o.date)
    return { ...o, conf, early, blocked, skip, ok: !blocked && !skip }
  })
  const chosen = rows.filter((r) => r.ok)
  const blockedCount = rows.filter((r) => r.blocked).length

  const setType = (type: RecurrenceType) => {
    const base = defaultRecurrence(rec.start || initialDate)
    setRec({ ...base, type, endMode: rec.endMode, until: rec.until, count: rec.count, dates: type === 'dates' ? (rec.start ? [rec.start] : []) : [] })
    setExcluded([])
  }
  const setStart = (k: DateKey) => {
    if (!k) return
    const base = defaultRecurrence(k)
    setRec({ ...rec, start: k, monthDay: base.monthDay, nth: base.nth, nthWeekday: base.nthWeekday, weekdays: rec.type === 'weekly' || rec.type === 'biweekly' ? rec.weekdays : base.weekdays })
  }
  const toggleSpace = (id: string) => {
    const sp = refs.space.get(id)
    if (sp?.is_external) setSpaceIds(spaceIds.includes(id) ? [] : [id])
    else setSpaceIds((cur) => {
      const noExt = cur.filter((x) => !refs.space.get(x)?.is_external)
      return noExt.includes(id) ? noExt.filter((x) => x !== id) : [...noExt, id]
    })
  }

  const summary = rec.type === 'none' ? null : describeRule(rec)
  const ministry = refs.ministry.get(ministryId)

  // O que ainda falta (o botão continua ativo e leva até o primeiro item)
  const missing: { target: string; label: string }[] = []
  if (!ministryId) missing.push({ target: 'f-evento', label: 'ministério' })
  if (!title.trim()) missing.push({ target: 'f-evento', label: 'nome do evento' })
  if (rows.length === 0) missing.push({ target: 'f-quando', label: 'data' })
  if (timeError) missing.push({ target: 'f-quando', label: 'horário de término' })
  if (!spaceIds.length) missing.push({ target: 'f-onde', label: 'espaço' })
  if (external && !location.trim()) missing.push({ target: 'f-onde', label: 'local do evento externo' })
  if (rows.length > 0 && chosen.length === 0 && !missing.length) missing.push({ target: 'f-datas', label: 'uma data disponível' })

  const trySubmit = () => {
    if (missing.length) {
      setShowErrors(true)
      const first = missing[0]
      document.getElementById(first.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      if (first.label === 'nome do evento') setTimeout(() => titleRef.current?.focus(), 350)
      return
    }
    if (blockedCount > 0) {
      setConfirmPartial(true)
      return
    }
    submit()
  }

  const submit = async () => {
    setConfirmPartial(false)
    setBusy(true)
    setError(null)
    try {
      const res = await rpc<{ event_ids: string[]; status: string }>('create_events', {
        p: {
          ministry_id: ministryId,
          title: title.trim(),
          description,
          responsible,
          expected_attendance: attendance,
          space_ids: spaceIds,
          location_text: location,
          support_type_ids: supportIds.filter((id) => refs.supportType.get(id)?.ministry_id !== ministryId),
          override: isAdmin && override,
          category: isAdmin ? category : 'evento',
          time_tbd: isAdmin && timeTbd,
          occurrences: chosen.map((r) => ({ starts_at: r.starts_at, ends_at: r.ends_at })),
          recurrence: rec.type === 'none' ? null : rec,
          rrule: toRRule(rec),
          summary,
        },
      })
      clearDraft()
      await qc.invalidateQueries()
      const ds = chosen.map((r) => r.date)
      const text = buildMessage({
        kind: res.status === 'aprovado' ? 'criada' : 'nova',
        ministry: ministry?.name ?? '',
        title: title.trim(),
        when: ds.length === 1 ? `${fmtDay(ds[0])} (${fmtShort(ds[0])})` : `${summary ? summary + ' · ' : ''}${describeDates(ds)}`,
        time: `${startTime}–${endTime}${extraDays ? ` (+${extraDays} dia${extraDays > 1 ? 's' : ''})` : ''}`,
        where: external ? `Externo · ${location}` : internalIds.map((id) => refs.space.get(id)?.name).join(' + '),
        supports: supportIds.map((id) => refs.supportType.get(id)?.name ?? ''),
        by: profile?.full_name,
        url: `${window.location.origin}/evento/${res.event_ids[0]}`,
      })
      setDone({ firstId: res.event_ids[0], text, count: res.event_ids.length })
      toast(res.status === 'aprovado' ? 'Evento criado' : 'Solicitação enviada')
    } catch (e) {
      const c = conflictsFromError(e)
      if (c) {
        setConflicts(c)
        setError(new Error('Alguém reservou um desses horários agora há pouco. Confira as datas abaixo.'))
      } else setError(new Error(errorMessage(e)))
    } finally {
      setBusy(false)
    }
  }

  const goBack = () => (window.history.length > 1 ? nav(-1) : nav('/'))

  if (done) {
    return (
      <>
        <PageHeader title={isAdmin ? 'Evento criado' : 'Solicitação enviada'} />
        <Page>
          <div className="flex flex-col items-center py-8 text-center">
            <svg viewBox="0 0 56 56" className="mb-3 size-16 text-ok" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="28" cy="28" r="25" className="draw" style={{ ['--len' as string]: '158' }} transform="rotate(-90 28 28)" />
              <path d="M17 29l7.5 7.5L39.5 21" className="draw" style={{ ['--len' as string]: '34', animationDelay: '320ms', animationDuration: '300ms' }} />
            </svg>
            <h2 className="rise-in font-display font-medium text-[26px] leading-tight" style={{ animationDelay: '380ms' }}>{isAdmin ? 'Pronto, já está na agenda!' : 'Solicitação enviada!'}</h2>
            <p className="rise-in mt-1 text-sm text-muted" style={{ animationDelay: '440ms' }}>
              {done.count} data{done.count > 1 ? 's' : ''} · {isAdmin ? 'aprovado direto (registrado no histórico)' : 'aguardando aprovação de um admin'}
            </p>
          </div>
          <div className="rise-in space-y-2" style={{ animationDelay: '520ms' }}>
            <button onClick={() => setWaText(done.text)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-medium text-black">
              <MessageCircle className="size-5" /> Avisar no grupo do WhatsApp
            </button>
            <Button block variant="secondary" onClick={() => nav(`/evento/${done.firstId}`)}>Ver evento</Button>
            <Button block variant="ghost" onClick={() => nav('/')}>Voltar para a agenda</Button>
          </div>
        </Page>
        <WhatsAppSheet text={waText} onClose={() => setWaText(null)} />
      </>
    )
  }

  // Resumo ao vivo, logo abaixo dos controles
  const preview = dates.slice(0, 3).map((k) => fmtKey(k, 'dd/MM')).join(', ')
  const summaryTitle = rec.type === 'none'
    ? (dates[0] ? cap(fmtKey(dates[0], "EEEE, d 'de' MMMM 'de' yyyy")) : 'Escolha a data')
    : rec.type === 'dates' ? (dates.length ? 'Datas escolhidas' : 'Toque nas datas no calendário') : summary
  const nth = nthOptions(rec.nthWeekday)
  const fem = rec.nthWeekday >= 1 && rec.nthWeekday <= 5
  const visibleRows = showAllDates ? rows : rows.filter((r, i) => i < 6 || r.blocked || r.conf.length > 0)

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Novo evento' : 'Solicitar data'}
        back={<button onClick={() => (dirty ? setLeaveOpen(true) : goBack())} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Voltar"><ArrowLeft className="size-5" /></button>}
      />
      <Page className="pb-36">
        {myMinistries.length === 0 && !refs.isLoading && (
          <ErrorBox error={new Error('Você ainda não está vinculado a nenhum ministério. Fale com um admin.')} />
        )}

        {copiedFrom && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl bg-tint px-4 py-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-accent" />
            <span>Copiado de <b>"{copiedFrom}"</b>, com horário, espaços e apoios. Confira as datas antes de enviar.</span>
          </div>
        )}
        {restored && savedDraft && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-tint px-4 py-3 text-sm">
            <Info className="size-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">Continuando o rascunho{savedDraft.title ? ` "${savedDraft.title}"` : ''} salvo em {fmtKey(new Date(savedDraft.savedAt).toISOString().slice(0, 10), 'dd/MM')}.</span>
            <button type="button" onClick={discardDraft} className="h-9 font-medium text-danger underline underline-offset-2">Descartar</button>
          </div>
        )}
        {!restored && savedDraft && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-tint px-4 py-3 text-sm">
            <Info className="size-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">Você tem um rascunho salvo{savedDraft.title ? `: "${savedDraft.title}"` : ''}.</span>
            <button type="button" onClick={restoreDraft} className="h-9 font-medium underline underline-offset-2">Continuar o rascunho</button>
          </div>
        )}

        <Block id="f-evento" title="Evento">
          <div className="space-y-3">
            <Field label="Ministério">
              <Select value={ministryId} onChange={(e) => setMinistryId(e.target.value)}>
                {myMinistries.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Nome do evento" error={showErrors && !title.trim() ? 'Dê um nome ao evento' : undefined}>
              <Input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Sábado Sacerdotal" aria-invalid={showErrors && !title.trim()} />
            </Field>
            <Field label="Descrição (opcional)"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></Field>
            {isAdmin && (
              <Field label="Tipo">
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="evento">Evento</option>
                  <option value="culto">Culto</option>
                  <option value="ceia">Culto + Ceia</option>
                  <option value="conferencia">Conferência</option>
                </Select>
              </Field>
            )}
          </div>
        </Block>

        <Block id="f-quando" title="Quando" hint={!isAdmin ? `Pedidos precisam de ${minLead} dias de antecedência.` : undefined}
          error={showErrors && (rows.length === 0 ? 'Escolha a data' : timeError) || undefined}>
          {requestedTooSoon && rec.start === initialDate && rec.type !== 'dates' && (
            <div className="mb-4 flex gap-2 rounded-xl bg-warn-bg px-3 py-2.5 text-sm text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {fmtShort(requested!)} está a menos de {minLead} dias, então começamos em <b>{fmtShort(initialDate)}</b>, a primeira data possível.
                Para {fmtShort(requested!)}, fale com um admin.
              </span>
            </div>
          )}

          <p className="mb-2 text-sm font-medium">Repetição</p>
          <div className="mb-4 flex flex-wrap gap-2">
            {(Object.keys(RECURRENCE_LABELS) as RecurrenceType[]).map((t) => (
              <Chip key={t} active={rec.type === t} onClick={() => setType(t)}>{RECURRENCE_LABELS[t]}</Chip>
            ))}
          </div>

          {rec.type === 'dates' ? (
            <div className="mb-4">
              <MiniCalendar value={rec.dates} min={firstAllowed} max={horizon} onChange={(ds) => setRec({ ...rec, dates: ds })} />
              <p className="mt-2 text-sm text-muted">Toque nas datas para marcar ou desmarcar.</p>
            </div>
          ) : (
            <Field label={rec.type === 'none' ? 'Data' : 'A partir de'} className="mb-4" hint={rec.start ? cap(fmtKey(rec.start, "EEEE, d 'de' MMMM")) : undefined}>
              <Input type="date" value={rec.start} min={firstAllowed} max={horizon} onChange={(e) => setStart(e.target.value)} />
            </Field>
          )}

          {(rec.type === 'weekly' || rec.type === 'biweekly') && (
            <div className="mb-4">
              <p className="mb-2 text-sm font-medium">Dias da semana</p>
              <div className="flex gap-1.5">
                {WEEKDAYS_SHORT.map((d, i) => (
                  <button key={i} type="button" onClick={() => setRec({ ...rec, weekdays: rec.weekdays.includes(i) ? rec.weekdays.filter((x) => x !== i) : [...rec.weekdays, i] })}
                    className={clsx('size-11 rounded-full border text-sm font-medium', rec.weekdays.includes(i) ? 'border-accent bg-accent text-accent-ink' : 'border-line')}
                    aria-label={WEEKDAYS[i]} aria-pressed={rec.weekdays.includes(i)}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}

          {rec.type === 'monthly_day' && (
            <Field label="Dia do mês" className="mb-4" hint="Meses sem esse dia (ex.: 31) são pulados.">
              <Input type="number" min={1} max={31} value={rec.monthDay} onChange={(e) => setRec({ ...rec, monthDay: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} />
            </Field>
          )}

          {rec.type === 'monthly_nth' && (
            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-medium">Qual dia do mês</legend>
              <div className="flex flex-wrap items-center gap-2 text-[15px]">
                <span>{fem ? 'Toda' : 'Todo'}</span>
                <div className="w-28">
                  <Select aria-label="Qual semana" value={rec.nth} onChange={(e) => setRec({ ...rec, nth: Number(e.target.value) })}>
                    {nth.map((o) => <option key={o.n} value={o.n}>{o.label}</option>)}
                  </Select>
                </div>
                <div className="w-44">
                  <Select aria-label="Dia da semana" value={rec.nthWeekday} onChange={(e) => setRec({ ...rec, nthWeekday: Number(e.target.value) })}>
                    {WEEKDAYS.map((w, i) => <option key={i} value={i}>{w}</option>)}
                  </Select>
                </div>
                <span>do mês</span>
              </div>
            </fieldset>
          )}

          {rec.type !== 'none' && rec.type !== 'dates' && (
            <div className="mb-4">
              <p className="mb-2 text-sm font-medium">Até quando</p>
              <div className="mb-2 flex flex-wrap gap-2">
                {([['year_end', 'Fim do ano'], ['until', 'Até uma data'], ['count', 'Nº de vezes']] as [EndMode, string][]).map(([m, l]) => (
                  <Chip key={m} active={rec.endMode === m} onClick={() => setRec({ ...rec, endMode: m, until: rec.until ?? addMonthsExact(rec.start, 3) })}>{l}</Chip>
                ))}
              </div>
              {rec.endMode === 'until' && <Input type="date" aria-label="Última data" value={rec.until ?? ''} min={rec.start} max={horizon} onChange={(e) => setRec({ ...rec, until: e.target.value })} />}
              {rec.endMode === 'count' && <Input type="number" aria-label="Quantas vezes" min={1} max={100} value={rec.count ?? 4} onChange={(e) => setRec({ ...rec, count: Math.max(1, Number(e.target.value) || 1) })} />}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label="Começa às">
              <Select value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                {[...new Set([startTime, ...TIME_PRESETS])].sort().map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Termina às">
              <Select value={endTime} onChange={(e) => setEndTime(e.target.value)}>
                {[...new Set([endTime, ...TIME_PRESETS, '23:59'])].sort().map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
          </div>
          <Field className="mt-2" label="Dia do término">
            <Select value={extraDays} onChange={(e) => setExtraDays(Number(e.target.value))}>
              <option value={0}>No mesmo dia</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} dia{n > 1 ? 's' : ''} depois (ex.: retiro)</option>)}
            </Select>
          </Field>
          {isAdmin && <label className="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={timeTbd} onChange={(e) => setTimeTbd(e.target.checked)} className="size-5" /> Horário a definir (reserva o período escolhido)</label>}

          {/* Resumo ao vivo: confirma a regra sem precisar rolar até o fim */}
          <div className="mt-4 rounded-xl bg-surface-2 px-3 py-3 text-sm" aria-live="polite">
            <p className="font-semibold">{summaryTitle}</p>
            {dates.length > 0 && (
              <p className="mt-0.5 text-muted">
                {dates.length > 1 ? `${dates.length} datas: ${preview}${dates.length > 3 ? ` e mais ${dates.length - 3}` : ''}` : fmtShort(dates[0])}
                {!timeError && ` · ${startTime}–${endTime}`}
              </p>
            )}
            {blockedCount > 0 && (
              <button type="button" onClick={() => document.getElementById('f-datas')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="mt-1 text-left font-medium text-danger underline underline-offset-2">
                {blockedCount} {blockedCount > 1 ? 'datas não podem ser pedidas' : 'data não pode ser pedida'} (conflito ou prazo) · ver datas
              </button>
            )}
          </div>
        </Block>

        <Block id="f-onde" title="Onde" hint="Pode escolher mais de um espaço."
          error={showErrors && (!spaceIds.length ? 'Escolha pelo menos um espaço' : external && !location.trim() ? 'Informe o local do evento externo' : null) || undefined}>
          <div className="flex flex-wrap gap-2">
            {spaces.map((s) => <Chip key={s.id} active={spaceIds.includes(s.id)} onClick={() => toggleSpace(s.id)}>{s.name}</Chip>)}
          </div>
          {external && (
            <Field label="Local" className="mt-3"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Endereço ou nome do lugar" /></Field>
          )}
        </Block>

        <Block title="Apoio de outros ministérios" hint="O ministério responsável confirma depois que o evento for aprovado.">
          <div className="flex flex-wrap gap-2">
            {(refs.data?.supportTypes ?? []).filter((s) => s.active && s.ministry_id !== ministryId).map((s) => {
              const owner = refs.ministry.get(s.ministry_id)?.name
              return (
                <Chip key={s.id} active={supportIds.includes(s.id)} onClick={() => setSupportIds((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))}>
                  {s.name}{owner && owner !== s.name && <span className="text-xs opacity-70">· {owner}</span>}
                </Chip>
              )
            })}
          </div>
        </Block>

        <Block title="Detalhes (opcional)">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Responsável no dia"><Input value={responsible} onChange={(e) => setResponsible(e.target.value)} /></Field>
            <Field label="Público estimado"><Input type="number" inputMode="numeric" min={0} value={attendance} onChange={(e) => setAttendance(e.target.value)} /></Field>
          </div>
        </Block>

        <Block id="f-datas" title={`Datas (${chosen.length} de ${rows.length})`}>
          {summary && <p className="mb-2 text-sm">{summary}</p>}
          {rows.length === 0 && <p className="text-sm text-muted">Escolha as datas acima.</p>}
          {checking && <p className="mb-2 text-sm text-muted">Verificando conflitos…</p>}
          <ul className="divide-y divide-line">
            {visibleRows.map((r) => (
              <li key={r.date} className="flex items-center gap-3 py-1.5">
                <span>
                  {r.blocked ? <Ban className="size-5 text-danger" aria-label="Não pode ser pedida" />
                    : r.conf.length || r.early ? <AlertTriangle className="size-5 text-warn" aria-label="Atenção" />
                    : r.skip ? <Ban className="size-5 text-muted" aria-label="Retirada" />
                    : <CircleCheck className="size-5 text-ok" aria-label="Disponível" />}
                </span>
                <span className="min-w-0 flex-1 py-1">
                  <span className={clsx('block text-sm font-medium', (r.blocked || r.skip) && 'text-muted line-through')}>
                    {fmtDay(r.date)} · {fmtShort(r.date)}
                  </span>
                  {r.early && <span className="block text-sm text-warn">{isAdmin ? `Menos de ${minLead} dias (liberado para admin)` : `Menos de ${minLead} dias de antecedência`}</span>}
                  {r.conf.map((c, i) => (
                    <span key={i} className={clsx('block text-sm', isAdmin && override ? 'text-warn' : 'text-danger')}>
                      Conflito: {c.title} ({c.ministry}) · {fmtRange(c.starts_at, c.ends_at)}{c.space_names?.length ? ` · ${c.space_names.join(' + ')}` : ''}{c.status === 'pendente' ? ' · pendente' : ''}
                    </span>
                  ))}
                </span>
                {!r.blocked && rows.length > 1 && (
                  <button type="button" onClick={() => setExcluded((x) => (x.includes(r.date) ? x.filter((d) => d !== r.date) : [...x, r.date]))}
                    className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl px-2.5 text-sm font-medium text-muted hover:bg-surface-2"
                    aria-label={`${r.skip ? 'Incluir' : 'Tirar'} ${fmtShort(r.date)}`}>
                    {r.skip ? <><RotateCcw className="size-4" />Incluir</> : <><X className="size-4" />Tirar</>}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {visibleRows.length < rows.length && (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowAllDates(true)}>Ver todas as {rows.length} datas</Button>
          )}
          {rows.some((r) => r.conf.length) && (
            <div className="mt-3 flex gap-2 rounded-xl bg-tint p-3 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-accent" />
              {isAdmin
                ? <label className="flex items-center gap-2"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="size-5" /> Criar mesmo com conflito (fica registrado no histórico)</label>
                : 'Datas com conflito ficam de fora. As demais podem ser enviadas.'}
            </div>
          )}
        </Block>

        <ErrorBox error={error} />
      </Page>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:left-64">
        <div className="mx-auto max-w-3xl">
          {missing.length > 0 ? (
            <p className={clsx('mb-2 text-sm', showErrors ? 'text-danger' : 'text-muted')}>Falta: {missing.map((m) => m.label).join(' · ')}</p>
          ) : blockedCount > 0 ? (
            <p className="mb-2 text-sm text-warn">{blockedCount} de {rows.length} datas ficarão de fora (conflito ou prazo)</p>
          ) : null}
          <Button block size="lg" disabled={checking} loading={busy} onClick={trySubmit}>
            {isAdmin ? 'Criar evento' : 'Enviar solicitação'}{chosen.length > 0 && !missing.length && ` · ${chosen.length} data${chosen.length > 1 ? 's' : ''}`}
          </Button>
        </div>
      </div>

      <ConfirmSheet open={confirmPartial} onClose={() => setConfirmPartial(false)}
        title={`${blockedCount} de ${rows.length} datas não serão enviadas`}
        confirmLabel={`Enviar ${chosen.length} data${chosen.length > 1 ? 's' : ''}`} cancelLabel="Ajustar datas" onConfirm={submit}>
        Elas têm conflito de horário ou estão a menos de {minLead} dias. Só {chosen.length === 1 ? 'a data disponível será enviada' : `as ${chosen.length} datas disponíveis serão enviadas`}.
      </ConfirmSheet>
      <ConfirmSheet open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Sair da solicitação?"
        confirmLabel="Sair" cancelLabel="Continuar editando" onConfirm={() => { setLeaveOpen(false); goBack() }}>
        O que você preencheu fica salvo como rascunho neste aparelho por {DRAFT_DAYS} dias e volta quando você abrir Solicitar de novo.
      </ConfirmSheet>
    </>
  )
}
