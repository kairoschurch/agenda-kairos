import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronDown, History as HistoryIcon, Search } from 'lucide-react'
import { useState } from 'react'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Chip, Empty, ErrorBox, Input, PageLoading } from '../components/ui'
import { fmt } from '../lib/dates'
import { supabase, type AuditEntry } from '../lib/supabase'

const ENTITIES: [string, string][] = [
  ['', 'Tudo'], ['evento', 'Eventos'], ['alteração', 'Alterações'], ['apoio', 'Apoios'], ['usuário', 'Usuários'],
  ['escala', 'Escala'], ['pregador/convidado', 'Pregadores'], ['data do calendário', 'Datas'],
]

const FIELD: Record<string, string> = {
  status: 'Status', starts_at: 'Início', ends_at: 'Término', title: 'Nome', description: 'Descrição', responsible: 'Responsável',
  expected_attendance: 'Público', location_text: 'Local', ministry_id: 'Ministério', time_tbd: 'Horário a definir',
  decision_reason: 'Motivo', cancel_reason: 'Motivo', role: 'Papel', title_: 'Função', full_name: 'Nome', phone: 'Telefone',
  confirmed: 'Confirmado', note: 'Observação', name: 'Nome', color: 'Cor', active: 'Ativo', min_lead_days: 'Antecedência (dias)',
  max_horizon_months: 'Horizonte (meses)', espaços: 'Espaços', apoios: 'Apoios', 'ministérios': 'Ministérios', category: 'Tipo',
  conflict_override: 'Conflito liberado', lead_override: 'Antecedência liberada', email: 'E-mail', date: 'Data', name_pt: 'Nome', name_he: 'Nome (hebraico)',
}
const HIDDEN = new Set(['id', 'decided_by', 'decided_at', 'cancelled_by', 'cancelled_at', 'responded_by', 'responded_at', 'created_by', 'created_at', 'updated_at', 'series_id', 'requested_ministry_ids', 'avatar_url', 'onboarded', 'status_reason', 'event_id', 'person_id', 'support_type_id', 'ministry_id'])

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (Array.isArray(v)) return v.join(', ') || '—'
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmt(v, 'dd/MM/yyyy HH:mm')
  return String(v)
}

function Details({ d }: { d: AuditEntry['details'] }) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null
  const entries = Object.entries(d as Record<string, unknown>).filter(([k]) => !HIDDEN.has(k))
  if (!entries.length) return null
  return (
    <ul className="mt-2 space-y-1 rounded-xl bg-surface-2 p-3 text-xs">
      {entries.map(([k, v]) => {
        const isDiff = v && typeof v === 'object' && !Array.isArray(v) && 'para' in (v as object)
        return (
          <li key={k}>
            <span className="text-muted">{FIELD[k] ?? k}: </span>
            {isDiff ? <><span className="line-through opacity-60">{show((v as { de: unknown }).de)}</span> → <span className="font-medium">{show((v as { para: unknown }).para)}</span></> : show(v)}
          </li>
        )
      })}
    </ul>
  )
}

export function History() {
  const [entity, setEntity] = useState('')
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const PAGE = 40

  const q = useInfiniteQuery({
    queryKey: ['audit', entity, term],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let query = supabase.from('audit_log').select('*').order('at', { ascending: false }).range(pageParam, pageParam + PAGE - 1)
      if (entity) query = query.eq('entity', entity)
      if (term) query = query.or(`summary.ilike.%${term}%,actor_name.ilike.%${term}%,action.ilike.%${term}%`)
      const { data, error } = await query
      if (error) throw error
      return data as AuditEntry[]
    },
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  })
  const rows = q.data?.pages.flat() ?? []

  return (
    <>
      <PageHeader title="Histórico" subtitle="Tudo o que foi feito, por quem e quando" />
      <Page>
        <form className="relative mb-3" onSubmit={(e) => { e.preventDefault(); setTerm(search.trim().replace(/[%,()]/g, '')) }}>
          <Search className="absolute top-3 left-3 size-5 text-muted" />
          <Input className="pl-10" placeholder="Buscar por evento, pessoa ou ação" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => setTerm(search.trim().replace(/[%,()]/g, ''))} />
        </form>
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {ENTITIES.map(([v, l]) => <Chip key={v} active={entity === v} onClick={() => setEntity(v)} className="shrink-0">{l}</Chip>)}
        </div>
        {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : rows.length === 0 ? (
          <Empty icon={<HistoryIcon className="size-10" />} title="Nada registrado ainda" />
        ) : (
          <Card className="divide-y divide-line">
            {rows.map((r) => (
              <button key={r.id} type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="block w-full p-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm"><b>{r.actor_name ?? 'Sistema'}</b> {r.action} <span className="text-muted">({r.entity})</span></p>
                  <ChevronDown className={`size-4 shrink-0 text-muted transition ${open === r.id ? 'rotate-180' : ''}`} />
                </div>
                {r.summary && <p className="mt-0.5 text-[13px]">{r.summary}</p>}
                {r.reason && <p className="mt-0.5 text-[13px] text-danger">Motivo: {r.reason}</p>}
                <p className="mt-0.5 text-xs text-muted">{fmt(r.at, "dd/MM/yyyy 'às' HH:mm:ss")}</p>
                {open === r.id && <Details d={r.details} />}
              </button>
            ))}
          </Card>
        )}
        {q.hasNextPage && <Button variant="secondary" block className="mt-3" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Carregar mais</Button>}
      </Page>
    </>
  )
}
