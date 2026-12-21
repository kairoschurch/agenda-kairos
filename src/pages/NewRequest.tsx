import clsx from 'clsx'
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, CircleCheck, Info, MessageCircle } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { WhatsAppSheet } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { MiniCalendar } from '../components/MiniCalendar'
import { Button, Card, Chip, ErrorBox, Field, Input, Select, Textarea, useToast } from '../components/ui'
import { rpc, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import { addDays, addMonthsExact, fmtDay, fmtShort, makeIso, todayKey, WEEKDAYS, WEEKDAYS_SHORT, type DateKey } from '../lib/dates'
import {
  defaultRecurrence, describeDates, describeRule, generateDates, NTH_LABELS, RECURRENCE_LABELS, toRRule,
  type EndMode, type Recurrence, type RecurrenceType,
} from '../lib/recurrence'
import { conflictsFromError, errorMessage, type ConflictInfo } from '../lib/supabase'
import { buildMessage } from '../lib/whatsapp'
import { useQueryClient } from '@tanstack/react-query'

function Block({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="mb-4 p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {hint && <p className="-mt-2 mb-3 text-xs text-muted">{hint}</p>}
      {children}
    </Card>
  )
}

const TIME_PRESETS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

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
  const initialDate = params.get('data') && params.get('data')! >= firstAllowed ? params.get('data')! : firstAllowed

  const [ministryId, setMinistryId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [responsible, setResponsible] = useState('')
  const [attendance, setAttendance] = useState('')
  const [rec, setRec] = useState<Recurrence>(() => defaultRecurrence(initialDate))
  const [startTime, setStartTime] = useState('19:00')
  const [endTime, setEndTime] = useState('21:00')
  const [extraDays, setExtraDays] = useState(0)
  const [spaceIds, setSpaceIds] = useState<string[]>([])
  const [location, setLocation] = useState('')
  const [supportIds, setSupportIds] = useState<string[]>([])
  const [excluded, setExcluded] = useState<string[]>([])
  const [override, setOverride] = useState(false)
  const [category, setCategory] = useState('evento')
  const [timeTbd, setTimeTbd] = useState(false)
  const [conflicts, setConflicts] = useState<ConflictInfo[]>([])
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [done, setDone] = useState<{ firstId: string; text: string; count: number } | null>(null)
  const [waText, setWaText] = useState<string | null>(null)

  useEffect(() => {
    if (!ministryId && myMinistries.length) {
      setMinistryId((myMinistries.find((m) => !m.is_general) ?? myMinistries[0]).id)
    }
  }, [myMinistries, ministryId])

  const spaces = (refs.data?.spaces ?? []).filter((s) => s.active)
  const external = spaceIds.some((id) => refs.space.get(id)?.is_external)
  const internalIds = spaceIds.filter((id) => !refs.space.get(id)?.is_external)

  const dates = useMemo(() => generateDates(rec, horizon), [rec, horizon])
  const occurrences = useMemo(
    () => dates.map((k) => ({ date: k, starts_at: makeIso(k, startTime), ends_at: makeIso(addDays(k, extraDays), endTime) })),
    [dates, startTime, endTime, extraDays],
  )
  const timeError = occurrences.length > 0 && occurrences[0].ends_at <= occurrences[0].starts_at
    ? 'O término precisa ser depois do início' : null

  // Verifica conflitos no servidor (com atraso para não chamar a cada tecla)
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
  const canSubmit = !!ministryId && title.trim() && spaceIds.length > 0 && (!external || location.trim()) && chosen.length > 0 && !timeError && !checking

  const submit = async () => {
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
          support_type_ids: supportIds,
          override: isAdmin && override,
          category: isAdmin ? category : 'evento',
          time_tbd: isAdmin && timeTbd,
          occurrences: chosen.map((r) => ({ starts_at: r.starts_at, ends_at: r.ends_at })),
          recurrence: rec.type === 'none' ? null : rec,
          rrule: toRRule(rec),
          summary,
        },
      })
      await qc.invalidateQueries()
      const ds = chosen.map((r) => r.date)
      const text = buildMessage({
        kind: res.status === 'aprovado' ? 'criada' : 'nova',
        ministry: ministry?.name ?? '',
        title: title.trim(),
        when: ds.length === 1 ? `${fmtDay(ds[0]).replace(/^./, (c) => c.toUpperCase())} (${fmtShort(ds[0])})` : `${summary ? summary + ' · ' : ''}${describeDates(ds)}`,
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

  if (done) {
    return (
      <>
        <PageHeader title={isAdmin ? 'Evento criado' : 'Solicitação enviada'} />
        <Page>
          <div className="flex flex-col items-center py-8 text-center">
            <CheckCircle2 className="mb-3 size-14 text-ok" />
            <h2 className="text-xl font-semibold">{isAdmin ? 'Pronto, já está na agenda!' : 'Solicitação enviada!'}</h2>
            <p className="mt-1 text-sm text-muted">
              {done.count} data{done.count > 1 ? 's' : ''} · {isAdmin ? 'aprovado direto (registrado no histórico)' : 'aguardando aprovação de um admin'}
            </p>
          </div>
          <div className="space-y-2">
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

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Novo evento' : 'Solicitar data'}
        back={<button onClick={() => nav(-1)} className="-ml-2 rounded-full p-2 hover:bg-surface-2" aria-label="Voltar"><ArrowLeft className="size-5" /></button>}
      />
      <Page className="pb-28">
        {myMinistries.length === 0 && !refs.isLoading && (
          <ErrorBox error={new Error('Você ainda não está vinculado a nenhum ministério. Fale com um admin.')} />
        )}

        <Block title="Evento">
          <div className="space-y-3">
            <Field label="Ministério">
              <Select value={ministryId} onChange={(e) => setMinistryId(e.target.value)}>
                {myMinistries.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Nome do evento"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Sábado Sacerdotal" /></Field>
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

        <Block title="Quando" hint={!isAdmin ? `Antecedência mínima de ${minLead} dias.` : undefined}>
          <p className="mb-2 text-sm font-medium">Repetição</p>
          <div className="mb-4 flex flex-wrap gap-2">
            {(Object.keys(RECURRENCE_LABELS) as RecurrenceType[]).map((t) => (
              <Chip key={t} active={rec.type === t} onClick={() => setType(t)}>{RECURRENCE_LABELS[t]}</Chip>
            ))}
          </div>

          {rec.type === 'dates' ? (
            <div className="mb-4">
              <MiniCalendar value={rec.dates} min={firstAllowed} max={horizon} onChange={(dates) => setRec({ ...rec, dates })} />
              <p className="mt-2 text-xs text-muted">Toque nas datas para marcar ou desmarcar.</p>
            </div>
          ) : (
            <Field label={rec.type === 'none' ? 'Data' : 'A partir de'} className="mb-4">
              <Input type="date" value={rec.start} min={firstAllowed} max={horizon} onChange={(e) => setStart(e.target.value)} />
            </Field>
          )}

          {(rec.type === 'weekly' || rec.type === 'biweekly') && (
            <div className="mb-4">
              <p className="mb-2 text-sm font-medium">Dias da semana</p>
              <div className="flex gap-1.5">
                {WEEKDAYS_SHORT.map((d, i) => (
                  <button key={i} type="button" onClick={() => setRec({ ...rec, weekdays: rec.weekdays.includes(i) ? rec.weekdays.filter((x) => x !== i) : [...rec.weekdays, i] })}
                    className={clsx('size-10 rounded-full border text-sm font-medium', rec.weekdays.includes(i) ? 'border-accent bg-accent text-accent-ink' : 'border-line')}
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
            <div className="mb-4 grid grid-cols-2 gap-2">
              <Field label="Semana">
                <Select value={rec.nth} onChange={(e) => setRec({ ...rec, nth: Number(e.target.value) })}>
                  {[1, 2, 3, 4, -1].map((n) => <option key={n} value={n}>{NTH_LABELS[n]}</option>)}
                </Select>
              </Field>
              <Field label="Dia">
                <Select value={rec.nthWeekday} onChange={(e) => setRec({ ...rec, nthWeekday: Number(e.target.value) })}>
                  {WEEKDAYS.map((w, i) => <option key={i} value={i}>{w}</option>)}
                </Select>
              </Field>
            </div>
          )}

          {rec.type !== 'none' && rec.type !== 'dates' && (
            <div className="mb-4">
              <p className="mb-2 text-sm font-medium">Até quando</p>
              <div className="mb-2 flex flex-wrap gap-2">
                {([['year_end', 'Fim do ano'], ['until', 'Até uma data'], ['count', 'Nº de vezes']] as [EndMode, string][]).map(([m, l]) => (
                  <Chip key={m} active={rec.endMode === m} onClick={() => setRec({ ...rec, endMode: m, until: rec.until ?? addMonthsExact(rec.start, 3) })}>{l}</Chip>
                ))}
              </div>
              {rec.endMode === 'until' && <Input type="date" value={rec.until ?? ''} min={rec.start} max={horizon} onChange={(e) => setRec({ ...rec, until: e.target.value })} />}
              {rec.endMode === 'count' && <Input type="number" min={1} max={100} value={rec.count ?? 4} onChange={(e) => setRec({ ...rec, count: Math.max(1, Number(e.target.value) || 1) })} />}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label="Início">
              <Select value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                {TIME_PRESETS.map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Término">
              <Select value={endTime} onChange={(e) => setEndTime(e.target.value)}>
                {TIME_PRESETS.map((t) => <option key={t}>{t}</option>)}
                <option value="23:59">23:59</option>
              </Select>
            </Field>
          </div>
          <Field className="mt-2" label="Termina">
            <Select value={extraDays} onChange={(e) => setExtraDays(Number(e.target.value))}>
              <option value={0}>No mesmo dia</option>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} dia{n > 1 ? 's' : ''} depois (ex.: retiro)</option>)}
            </Select>
          </Field>
          {isAdmin && <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={timeTbd} onChange={(e) => setTimeTbd(e.target.checked)} className="size-4" /> Horário a definir (reserva o período escolhido)</label>}
          {timeError && <p className="mt-2 text-sm text-danger">{timeError}</p>}
        </Block>

        <Block title="Onde" hint="Pode escolher mais de um espaço.">
          <div className="flex flex-wrap gap-2">
            {spaces.map((s) => <Chip key={s.id} active={spaceIds.includes(s.id)} onClick={() => toggleSpace(s.id)}>{s.name}</Chip>)}
          </div>
          {external && (
            <Field label="Local" className="mt-3"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Endereço ou nome do lugar" /></Field>
          )}
        </Block>

        <Block title="Apoio de outros ministérios" hint="O ministério responsável confirma depois que o evento for aprovado.">
          <div className="flex flex-wrap gap-2">
            {(refs.data?.supportTypes ?? []).filter((s) => s.active).map((s) => (
              <Chip key={s.id} active={supportIds.includes(s.id)} onClick={() => setSupportIds((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))}>
                {s.name} <span className="text-xs opacity-60">· {refs.ministry.get(s.ministry_id)?.name}</span>
              </Chip>
            ))}
          </div>
        </Block>

        <Block title="Detalhes (opcional)">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Responsável no dia"><Input value={responsible} onChange={(e) => setResponsible(e.target.value)} /></Field>
            <Field label="Público estimado"><Input type="number" inputMode="numeric" min={0} value={attendance} onChange={(e) => setAttendance(e.target.value)} /></Field>
          </div>
        </Block>

        <Block title={`Datas (${chosen.length} de ${rows.length})`}>
          {summary && <p className="mb-2 text-sm">{summary}</p>}
          {rows.length === 0 && <p className="text-sm text-muted">Escolha as datas acima.</p>}
          {checking && <p className="mb-2 text-xs text-muted">Verificando conflitos…</p>}
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.date} className="flex items-start gap-3 py-2.5">
                <span className="mt-0.5">
                  {r.blocked ? <Ban className="size-5 text-danger" />
                    : r.conf.length || r.early ? <AlertTriangle className="size-5 text-warn" />
                    : r.skip ? <Ban className="size-5 text-muted" />
                    : <CircleCheck className="size-5 text-ok" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={clsx('block text-sm font-medium', (r.blocked || r.skip) && 'text-muted line-through')}>
                    {fmtDay(r.date)} · {fmtShort(r.date)}
                  </span>
                  {r.early && <span className="block text-xs text-warn">{isAdmin ? `Menos de ${minLead} dias (liberado para admin)` : `Menos de ${minLead} dias de antecedência`}</span>}
                  {r.conf.map((c, i) => (
                    <span key={i} className={clsx('block text-xs', isAdmin && override ? 'text-warn' : 'text-danger')}>
                      Conflito: {c.title} ({c.ministry}){c.status === 'pendente' ? ' · pendente' : ''}
                    </span>
                  ))}
                </span>
                {!r.blocked && rows.length > 1 && (
                  <button type="button" onClick={() => setExcluded((x) => (x.includes(r.date) ? x.filter((d) => d !== r.date) : [...x, r.date]))} className="text-xs text-muted underline">
                    {r.skip ? 'Incluir' : 'Tirar'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {rows.some((r) => r.conf.length) && (
            <div className="mt-3 flex gap-2 rounded-xl bg-surface-2 p-3 text-xs text-muted">
              <Info className="size-4 shrink-0" />
              {isAdmin
                ? <label className="flex items-center gap-2"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="size-4 accent-current" /> Criar mesmo com conflito (fica registrado no histórico)</label>
                : 'Datas com conflito ficam de fora. As demais podem ser enviadas.'}
            </div>
          )}
        </Block>

        <ErrorBox error={error} />
      </Page>

      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:left-64">
        <div className="mx-auto max-w-3xl">
          <Button block size="lg" disabled={!canSubmit} loading={busy} onClick={submit}>
            {isAdmin ? 'Criar evento' : 'Enviar solicitação'}{chosen.length > 0 && ` · ${chosen.length} data${chosen.length > 1 ? 's' : ''}`}
          </Button>
        </div>
      </div>
    </>
  )
}
