import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { makeIso, type DateKey } from './dates'
import {
  EVENT_SELECT, supabase, type AgendaEvent, type CalendarMark, type Ministry, type Profile,
  type ServiceRule, type Settings, type Space, type SupportType,
} from './supabase'

function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  return res.data as T
}

/** Cadastros básicos (ministérios, espaços, apoios, configurações) */
export function useRefs() {
  const q = useQuery({
    queryKey: ['refs'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [ministries, spaces, supportTypes, settings] = await Promise.all([
        supabase.from('ministries').select('*').order('sort').order('name').then(unwrap<Ministry[]>),
        supabase.from('spaces').select('*').order('sort').order('name').then(unwrap<Space[]>),
        supabase.from('support_types').select('*').order('sort').order('name').then(unwrap<SupportType[]>),
        supabase.from('settings').select('*').eq('id', 1).single().then(unwrap<Settings>),
      ])
      return { ministries, spaces, supportTypes, settings }
    },
  })
  const maps = useMemo(() => {
    const d = q.data
    return {
      // A igreja (cultos e eventos gerais) usa o azul Kairós, que se ajusta ao tema claro/escuro
      ministry: new Map((d?.ministries ?? []).map((m) => [m.id, m.is_general ? { ...m, color: 'var(--accent)' } : m])),
      space: new Map((d?.spaces ?? []).map((s) => [s.id, s])),
      supportType: new Map((d?.supportTypes ?? []).map((s) => [s.id, s])),
    }
  }, [q.data])
  return { ...q, ...maps }
}

/** Perfis visíveis (para mostrar nomes) */
export function useProfiles() {
  const q = useQuery({
    queryKey: ['profiles'],
    staleTime: 60_000,
    queryFn: async () => unwrap<Profile[]>(await supabase.from('profiles').select('*').order('full_name')),
  })
  const byId = useMemo(() => new Map((q.data ?? []).map((p) => [p.id, p])), [q.data])
  const name = (id: string | null | undefined) => {
    if (!id) return null
    const p = byId.get(id)
    return p ? p.full_name || p.email : null
  }
  return { ...q, byId, name }
}

/** Eventos que tocam o intervalo [from, to] (datas locais, inclusive) */
export function useEvents(from: DateKey, to: DateKey) {
  return useQuery({
    queryKey: ['events', from, to],
    queryFn: async () => {
      const res = await supabase
        .from('events')
        .select(EVENT_SELECT)
        .lt('starts_at', makeIso(to, '23:59'))
        .gt('ends_at', makeIso(from, '00:00'))
        .order('starts_at')
      return unwrap(res) as unknown as AgendaEvent[]
    },
  })
}

export function useMarks(from: DateKey, to: DateKey) {
  return useQuery({
    queryKey: ['marks', from, to],
    queryFn: async () =>
      unwrap<CalendarMark[]>(
        await supabase.from('calendar_marks').select('*').gte('date', from).lte('date', to).order('date'),
      ),
  })
}

export function useEvent(id: string | undefined) {
  return useQuery({
    queryKey: ['event', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await supabase.from('events').select(EVENT_SELECT).eq('id', id!).maybeSingle()
      return unwrap(res) as unknown as AgendaEvent | null
    },
  })
}

export function useSeries(seriesId: string | null | undefined) {
  return useQuery({
    queryKey: ['series', seriesId],
    enabled: !!seriesId,
    queryFn: async () => {
      const [series, events] = await Promise.all([
        supabase.from('event_series').select('*').eq('id', seriesId!).maybeSingle().then(unwrap),
        supabase.from('events').select(EVENT_SELECT).eq('series_id', seriesId!).order('starts_at').then(unwrap),
      ])
      return { series, events: events as unknown as AgendaEvent[] }
    },
  })
}

export function useServiceRules() {
  return useQuery({
    queryKey: ['service_rules'],
    queryFn: async () => unwrap<ServiceRule[]>(await supabase.from('service_rules').select('*').order('sort')),
  })
}

/** Contadores para os selos do menu (pendências do admin) */
export function usePendingCounts(enabled: boolean) {
  return useQuery({
    queryKey: ['pending-counts'],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [ev, ch, us] = await Promise.all([
        supabase.from('events').select('id, series_id').eq('status', 'pendente').limit(1000),
        supabase.from('event_changes').select('id', { count: 'exact', head: true }).eq('status', 'pendente'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pendente').eq('onboarded', true),
      ])
      const groups = new Set((ev.data ?? []).map((e) => e.series_id ?? e.id))
      return { events: groups.size, changes: ch.count ?? 0, users: us.count ?? 0 }
    },
  })
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  // Tipagem das funções é feita aqui de forma genérica para manter as telas simples
  const call = supabase.rpc.bind(supabase) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<{ data: T; error: unknown }>
  const { data, error } = await call(fn, args)
  if (error) throw error
  return data
}

/** Pedidos de apoio aguardando resposta para os ministérios de apoio do usuário (selo da aba Apoios) */
export function useSupportCount(typeIds: string[]) {
  return useQuery({
    queryKey: ['support-count', typeIds],
    enabled: typeIds.length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('event_supports')
        .select('id, event:events!inner(id)', { count: 'exact', head: true })
        .in('support_type_id', typeIds)
        .eq('status', 'aguardando')
        .eq('event.status', 'aprovado')
        .gte('event.ends_at', new Date().toISOString())
      if (error) throw error
      return count ?? 0
    },
  })
}
