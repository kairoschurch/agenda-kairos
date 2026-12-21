import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mic2, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AddPersonSheet } from '../components/AddPersonSheet'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Empty, ErrorBox, Field, Input, PageLoading, Select, Sheet, Tabs, Textarea, useToast } from '../components/ui'
import { addDays, cap, dateKeyOf, fmt, fmtRange, makeIso, todayKey } from '../lib/dates'
import { errorMessage, EVENT_SELECT, supabase, type AgendaEvent, type Person } from '../lib/supabase'

export function People() {
  const [tab, setTab] = useState<'escala' | 'cadastro'>('escala')
  return (
    <>
      <PageHeader title="Escala de pregação" subtitle="Pregadores e convidados dos cultos" />
      <Page>
        <Tabs value={tab} onChange={setTab} items={[{ value: 'escala', label: 'Escala' }, { value: 'cadastro', label: 'Cadastro' }]} />
        {tab === 'escala' ? <Schedule /> : <Registry />}
      </Page>
    </>
  )
}

/** Próximos cultos/conferência com quem está escalado */
function Schedule() {
  const qc = useQueryClient()
  const [weeks, setWeeks] = useState(8)
  const [adding, setAdding] = useState<string | null>(null)
  const soon = addDays(todayKey(), 14)
  const q = useQuery({
    queryKey: ['schedule', weeks],
    queryFn: async () => {
      const from = todayKey()
      const { data, error } = await supabase.from('events').select(EVENT_SELECT)
        .in('category', ['culto', 'ceia', 'conferencia']).eq('status', 'aprovado')
        .gte('starts_at', makeIso(from, '00:00')).lt('starts_at', makeIso(addDays(from, weeks * 7), '00:00'))
        .order('starts_at')
      if (error) throw error
      return data as unknown as AgendaEvent[]
    },
  })
  if (q.isLoading) return <PageLoading />
  if (q.error) return <ErrorBox error={q.error} />
  const list = q.data ?? []
  return (
    <>
      {list.length === 0 && <Empty icon={<Mic2 className="size-10" />} title="Nenhum culto nas próximas semanas" />}
      <Card className="divide-y divide-line">
        {list.map((ev) => {
          const urgent = !ev.event_people.length && dateKeyOf(ev.starts_at) <= soon
          return (
            <div key={ev.id} className="flex items-center gap-3 p-3">
              <Link to={`/evento/${ev.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <div className="w-14 shrink-0 text-center">
                  <p className="text-xs text-muted">{cap(fmt(ev.starts_at, 'EEE'))}</p>
                  <p className="text-lg font-semibold leading-tight tabular-nums">{fmt(ev.starts_at, 'dd/MM')}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{ev.title}</p>
                  <p className="text-[13px] text-muted tabular-nums">{fmtRange(ev.starts_at, ev.ends_at, ev.time_tbd)}</p>
                  {ev.event_people.length ? (
                    <p className="mt-0.5 text-[13px]">
                      {ev.event_people.map((p) => `${p.person?.name} (${p.role}${p.confirmed ? ', confirmado' : ''})`).join(' · ')}
                    </p>
                  ) : (
                    <p className={urgent ? 'mt-0.5 text-[13px] font-medium text-warn' : 'mt-0.5 text-[13px] text-muted'}>
                      {urgent ? 'Sem pregador · faltam menos de 14 dias' : 'Pregador a definir'}
                    </p>
                  )}
                </div>
              </Link>
              <Button size="sm" variant="secondary" className="shrink-0" onClick={() => setAdding(ev.id)} aria-label={`Escalar em ${ev.title} ${fmt(ev.starts_at, 'dd/MM')}`}>
                <Plus className="size-4" />Escalar
              </Button>
            </div>
          )
        })}
      </Card>
      <AddPersonSheet open={!!adding} onClose={() => setAdding(null)} eventId={adding ?? ''} onDone={() => qc.invalidateQueries()} />
      <Button variant="secondary" block className="mt-3" onClick={() => setWeeks(weeks + 8)}>Ver mais semanas</Button>
    </>
  )
}

function Registry() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Partial<Person> | null>(null)
  const q = useQuery({
    queryKey: ['people-all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('people').select('*').order('name')
      if (error) throw error
      return data as Person[]
    },
  })
  const list = (q.data ?? []).filter((p) => !search || `${p.name} ${p.church ?? ''}`.toLowerCase().includes(search.toLowerCase()))
  return (
    <>
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute top-3 left-3 size-5 text-muted" />
          <Input className="pl-10" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={() => setEditing({ kind: 'pregador', active: true })}><Plus className="size-4" />Novo</Button>
      </div>
      {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : list.length === 0 ? (
        <Empty icon={<Mic2 className="size-10" />} title="Ninguém cadastrado">Cadastre aqui ou direto na escala de um evento.</Empty>
      ) : (
        <Card className="divide-y divide-line">
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => setEditing(p)} className="flex w-full items-center justify-between p-3 text-left">
              <span>
                <span className={p.active ? 'font-medium' : 'font-medium text-muted line-through'}>{p.name}</span>
                <span className="block text-xs text-muted">{p.kind === 'pregador' ? 'Pregador' : 'Convidado'}{p.church ? ` · ${p.church}` : ''}</span>
              </span>
            </button>
          ))}
        </Card>
      )}
      <PersonSheet person={editing} onClose={() => setEditing(null)} onSaved={() => qc.invalidateQueries()} />
    </>
  )
}

function PersonSheet({ person, onClose, onSaved }: { person: Partial<Person> | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [form, setForm] = useState<Partial<Person>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => setForm(person ?? {}), [person])
  if (!person) return null
  const save = async () => {
    setBusy(true)
    const payload = { name: (form.name ?? '').trim(), church: form.church?.trim() || null, kind: form.kind ?? 'pregador', notes: form.notes?.trim() || null, active: form.active ?? true }
    const { error } = person.id
      ? await supabase.from('people').update(payload).eq('id', person.id)
      : await supabase.from('people').insert(payload)
    setBusy(false)
    if (error) return toast(errorMessage(error), 'error')
    toast('Salvo')
    onSaved()
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={person.id ? 'Editar pessoa' : 'Nova pessoa'}
      footer={<Button block size="lg" loading={busy} disabled={!form.name?.trim()} onClick={save}>Salvar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Nome"><Input value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Igreja / ministério"><Input value={form.church ?? ''} onChange={(e) => setForm({ ...form, church: e.target.value })} /></Field>
        <Field label="Tipo">
          <Select value={form.kind ?? 'pregador'} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="pregador">Pregador</option><option value="convidado">Convidado</option>
          </Select>
        </Field>
        <Field label="Observações"><Textarea value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} /></Field>
        {person.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active ?? true} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="size-4" /> Ativo</label>}
      </div>
    </Sheet>
  )
}
