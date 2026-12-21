import { useQueryClient } from '@tanstack/react-query'
import { CalendarRange, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Chip, Field, Input, Section, Select, Sheet, useToast } from '../components/ui'
import { rpc, useRefs, useServiceRules } from '../lib/api'
import { useAuth } from '../lib/auth'
import { todayKey, WEEKDAYS } from '../lib/dates'
import { errorMessage, supabase, type Ministry, type ServiceRule, type Space, type SupportType } from '../lib/supabase'

function ListRow({ onClick, children, muted }: { onClick: () => void; children: ReactNode; muted?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-full items-center justify-between gap-2 p-3 text-left ${muted ? 'opacity-50' : ''}`}>
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight className="size-4 shrink-0 text-muted" />
    </button>
  )
}

function useSaver() {
  const toast = useToast()
  const qc = useQueryClient()
  return async (fn: () => PromiseLike<{ error: unknown }>, ok = 'Salvo') => {
    const { error } = await fn()
    if (error) {
      toast(errorMessage(error), 'error')
      return false
    }
    toast(ok)
    await qc.invalidateQueries()
    return true
  }
}

export function SettingsPage() {
  const refs = useRefs()
  const rules = useServiceRules()
  const { isMaster } = useAuth()
  const [ministry, setMinistry] = useState<Partial<Ministry> | null>(null)
  const [space, setSpace] = useState<Partial<Space> | null>(null)
  const [support, setSupport] = useState<Partial<SupportType> | null>(null)
  const [rule, setRule] = useState<Partial<ServiceRule> | null>(null)

  return (
    <>
      <PageHeader title="Configurações" />
      <Page>
        <Section title="Agenda">
          <Card className="divide-y divide-line">
            <Link to="/config/datas" className="flex items-center gap-3 p-3">
              <CalendarRange className="size-5 text-muted" />
              <span className="flex-1"><span className="block font-medium">Festas do Senhor e Outras datas</span><span className="text-xs text-muted">Ver, ajustar e gerar por ano</span></span>
              <ChevronRight className="size-4 text-muted" />
            </Link>
          </Card>
        </Section>

        {isMaster && refs.data && <GeneralRules />}

        <Section title="Cultos fixos" action={<Button size="sm" variant="ghost" onClick={() => setRule({ weekday: 0, start_time: '10:00', end_time: '12:00', active: true, space_ids: [] })}><Plus className="size-4" />Novo</Button>}>
          <Card className="divide-y divide-line">
            {(rules.data ?? []).map((r) => (
              <ListRow key={r.id} onClick={() => setRule(r)} muted={!r.active}>
                <span className="block font-medium">{r.title}</span>
                <span className="text-xs text-muted">{WEEKDAYS[r.weekday]} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}{r.ceia_first_week ? ' · Ceia no 1º do mês' : ''} · {r.space_ids.map((id) => refs.space.get(id)?.name).join(' + ')}</span>
              </ListRow>
            ))}
          </Card>
          <GenerateYear />
        </Section>

        <Section title="Ministérios" action={<Button size="sm" variant="ghost" onClick={() => setMinistry({ color: '#64748b', active: true })}><Plus className="size-4" />Novo</Button>}>
          <Card className="divide-y divide-line">
            {(refs.data?.ministries ?? []).map((m) => (
              <ListRow key={m.id} onClick={() => setMinistry(m)} muted={!m.active}>
                <span className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: m.is_general ? 'var(--accent)' : m.color }} />{m.name}{m.is_general && <span className="text-xs text-muted">(cultos e eventos gerais)</span>}</span>
              </ListRow>
            ))}
          </Card>
        </Section>

        <Section title="Espaços" action={<Button size="sm" variant="ghost" onClick={() => setSpace({ is_external: false, active: true })}><Plus className="size-4" />Novo</Button>}>
          <Card className="divide-y divide-line">
            {(refs.data?.spaces ?? []).map((s) => (
              <ListRow key={s.id} onClick={() => setSpace(s)} muted={!s.active}>
                {s.name} {s.is_external && <span className="text-xs text-muted">(fora da igreja, sem checar conflito)</span>}
              </ListRow>
            ))}
          </Card>
        </Section>

        <Section title="Tipos de apoio" action={<Button size="sm" variant="ghost" onClick={() => setSupport({ active: true })}><Plus className="size-4" />Novo</Button>}>
          <Card className="divide-y divide-line">
            {(refs.data?.supportTypes ?? []).map((s) => (
              <ListRow key={s.id} onClick={() => setSupport(s)} muted={!s.active}>
                {s.name} <span className="text-xs text-muted">→ {refs.ministry.get(s.ministry_id)?.name}</span>
              </ListRow>
            ))}
          </Card>
        </Section>
      </Page>

      <MinistrySheet value={ministry} onClose={() => setMinistry(null)} />
      <SpaceSheet value={space} onClose={() => setSpace(null)} />
      <SupportSheet value={support} onClose={() => setSupport(null)} />
      <RuleSheet value={rule} onClose={() => setRule(null)} />
    </>
  )
}

function GeneralRules() {
  const refs = useRefs()
  const save = useSaver()
  const [lead, setLead] = useState(String(refs.data!.settings.min_lead_days))
  const [horizon, setHorizon] = useState(String(refs.data!.settings.max_horizon_months))
  const dirty = lead !== String(refs.data!.settings.min_lead_days) || horizon !== String(refs.data!.settings.max_horizon_months)
  return (
    <Section title="Regras de solicitação (master)">
      <Card className="p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Antecedência mínima" hint="dias"><Input type="number" min={0} value={lead} onChange={(e) => setLead(e.target.value)} /></Field>
          <Field label="Solicitar até" hint="meses à frente"><Input type="number" min={1} max={36} value={horizon} onChange={(e) => setHorizon(e.target.value)} /></Field>
        </div>
        {dirty && <Button className="mt-3" size="sm" onClick={() => save(() => supabase.from('settings').update({ min_lead_days: Number(lead), max_horizon_months: Number(horizon), updated_at: new Date().toISOString() }).eq('id', 1))}>Salvar regras</Button>}
      </Card>
    </Section>
  )
}

function GenerateYear() {
  const toast = useToast()
  const qc = useQueryClient()
  const thisYear = Number(todayKey().slice(0, 4))
  const [year, setYear] = useState(thisYear + 1)
  const [busy, setBusy] = useState(false)
  return (
    <Card className="mt-2 p-4">
      <p className="text-sm font-medium">Gerar cultos de um ano</p>
      <p className="mb-3 text-xs text-muted">Cria os cultos fixos do ano escolhido conforme as regras acima. Datas que já têm evento fixo (ex.: Conferência) são puladas.</p>
      <div className="flex gap-2">
        <div className="w-32 shrink-0">
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Ano">
            {[thisYear, thisYear + 1, thisYear + 2, thisYear + 3].map((y) => <option key={y}>{y}</option>)}
          </Select>
        </div>
        <Button variant="secondary" className="whitespace-nowrap" loading={busy} onClick={async () => {
          setBusy(true)
          try {
            const n = await rpc<number>('generate_fixed_year', { p_year: year })
            toast(n ? `${n} cultos criados em ${year}` : `Nada a criar: ${year} já tem os cultos`)
            await qc.invalidateQueries()
          } catch (e) {
            toast(errorMessage(e), 'error')
          } finally {
            setBusy(false)
          }
        }}>Gerar {year}</Button>
      </div>
    </Card>
  )
}

function MinistrySheet({ value, onClose }: { value: Partial<Ministry> | null; onClose: () => void }) {
  const save = useSaver()
  const [f, setF] = useState<Partial<Ministry>>({})
  useEffect(() => setF(value ?? {}), [value])
  if (!value) return null
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar ministério' : 'Novo ministério'}
      footer={<Button block size="lg" disabled={!f.name?.trim()} onClick={async () => {
        const payload = { name: f.name!.trim(), color: f.color ?? '#64748b', active: f.active ?? true }
        if (await save(() => (value.id ? supabase.from('ministries').update(payload).eq('id', value.id) : supabase.from('ministries').insert(payload)))) onClose()
      }}>Salvar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Nome"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        {f.is_general
          ? <p className="text-sm text-muted">Cultos e eventos gerais usam o azul da igreja na agenda.</p>
          : <Field label="Cor na agenda"><input type="color" value={f.color ?? '#64748b'} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-11 w-24 rounded-xl border border-line bg-surface" /></Field>}
        {value.id && !value.is_general && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} className="size-4" /> Ativo</label>}
      </div>
    </Sheet>
  )
}

function SpaceSheet({ value, onClose }: { value: Partial<Space> | null; onClose: () => void }) {
  const save = useSaver()
  const [f, setF] = useState<Partial<Space>>({})
  useEffect(() => setF(value ?? {}), [value])
  if (!value) return null
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar espaço' : 'Novo espaço'}
      footer={<Button block size="lg" disabled={!f.name?.trim()} onClick={async () => {
        const payload = { name: f.name!.trim(), is_external: f.is_external ?? false, active: f.active ?? true }
        if (await save(() => (value.id ? supabase.from('spaces').update(payload).eq('id', value.id) : supabase.from('spaces').insert({ ...payload, sort: 50 })))) onClose()
      }}>Salvar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Nome"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        {!value.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_external ?? false} onChange={(e) => setF({ ...f, is_external: e.target.checked })} className="size-4" /> Fora da igreja (não checa conflito)</label>}
        {value.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} className="size-4" /> Ativo</label>}
      </div>
    </Sheet>
  )
}

function SupportSheet({ value, onClose }: { value: Partial<SupportType> | null; onClose: () => void }) {
  const refs = useRefs()
  const save = useSaver()
  const [f, setF] = useState<Partial<SupportType>>({})
  useEffect(() => setF(value ?? {}), [value])
  if (!value) return null
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar tipo de apoio' : 'Novo tipo de apoio'}
      footer={<Button block size="lg" disabled={!f.name?.trim() || !f.ministry_id} onClick={async () => {
        const payload = { name: f.name!.trim(), ministry_id: f.ministry_id!, active: f.active ?? true }
        if (await save(() => (value.id ? supabase.from('support_types').update(payload).eq('id', value.id) : supabase.from('support_types').insert({ ...payload, sort: 50 })))) onClose()
      }}>Salvar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Nome"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex.: Recepção" /></Field>
        <Field label="Ministério que atende">
          <Select value={f.ministry_id ?? ''} onChange={(e) => setF({ ...f, ministry_id: e.target.value })}>
            <option value="">Escolha…</option>
            {(refs.data?.ministries ?? []).filter((m) => m.active && !m.is_general).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        {value.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} className="size-4" /> Ativo</label>}
      </div>
    </Sheet>
  )
}

function RuleSheet({ value, onClose }: { value: Partial<ServiceRule> | null; onClose: () => void }) {
  const refs = useRefs()
  const save = useSaver()
  const [f, setF] = useState<Partial<ServiceRule>>({})
  useEffect(() => setF(value ?? {}), [value])
  if (!value) return null
  const spaces = f.space_ids ?? []
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar culto fixo' : 'Novo culto fixo'}
      footer={<Button block size="lg" disabled={!f.title?.trim() || !spaces.length || (f.end_time ?? '') <= (f.start_time ?? '')} onClick={async () => {
        const payload = { title: f.title!.trim(), weekday: f.weekday ?? 0, start_time: f.start_time!, end_time: f.end_time!, ceia_first_week: f.ceia_first_week ?? false, space_ids: spaces, active: f.active ?? true }
        if (await save(() => (value.id ? supabase.from('service_rules').update(payload).eq('id', value.id) : supabase.from('service_rules').insert(payload)))) onClose()
      }}>Salvar</Button>}>
      <p className="mb-3 text-xs text-muted">Mudanças aqui valem para os próximos anos gerados. Para mudar cultos já na agenda, edite o culto e use "esta e as seguintes".</p>
      <div className="space-y-3 pb-2">
        <Field label="Nome"><Input value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Dia da semana">
          <Select value={f.weekday ?? 0} onChange={(e) => setF({ ...f, weekday: Number(e.target.value) })}>
            {WEEKDAYS.map((w, i) => <option key={i} value={i}>{w}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Início"><Input type="time" value={f.start_time?.slice(0, 5) ?? ''} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></Field>
          <Field label="Término"><Input type="time" value={f.end_time?.slice(0, 5) ?? ''} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></Field>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Espaços ocupados</p>
          <div className="flex flex-wrap gap-2">
            {(refs.data?.spaces ?? []).filter((s) => s.active && !s.is_external).map((s) => (
              <Chip key={s.id} active={spaces.includes(s.id)} onClick={() => setF({ ...f, space_ids: spaces.includes(s.id) ? spaces.filter((x) => x !== s.id) : [...spaces, s.id] })}>{s.name}</Chip>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.ceia_first_week ?? false} onChange={(e) => setF({ ...f, ceia_first_week: e.target.checked })} className="size-4" /> Ceia do Senhor no primeiro deste dia no mês</label>
        {value.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} className="size-4" /> Ativo</label>}
      </div>
    </Sheet>
  )
}
