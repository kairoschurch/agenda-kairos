import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !key) {
  console.error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example).')
}

export const supabase = createClient<Database>(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']

export type Profile = Tables<'profiles'>
export type Ministry = Tables<'ministries'>
export type Space = Tables<'spaces'>
export type SupportType = Tables<'support_types'>
export type Settings = Tables<'settings'>
export type CalendarMark = Tables<'calendar_marks'>
export type Person = Tables<'people'>
export type ServiceRule = Tables<'service_rules'>
export type AuditEntry = Tables<'audit_log'>
export type EventSeries = Tables<'event_series'>

export type EventStatus = 'pendente' | 'aprovado' | 'recusado' | 'cancelado'
export type SupportStatus = 'aguardando' | 'confirmado' | 'indisponivel'

export interface EventSupport {
  id: string
  support_type_id: string
  status: SupportStatus
  note: string | null
  responded_at: string | null
  responded_by: string | null
}
export interface EventPerson {
  id: string
  role: 'Pregador' | 'Ministração' | 'Convidado'
  confirmed: boolean
  notes: string | null
  person: Pick<Person, 'id' | 'name' | 'church' | 'kind'> | null
}
export interface EventChange {
  id: string
  starts_at: string
  ends_at: string
  space_ids: string[]
  location_text: string | null
  status: string
  requested_at: string
  requested_by: string | null
  decision_reason: string | null
}

export interface AgendaEvent extends Omit<Tables<'events'>, 'status'> {
  status: EventStatus
  event_spaces: { space_id: string }[]
  event_supports: EventSupport[]
  event_people: EventPerson[]
  event_changes: EventChange[]
}

export const EVENT_SELECT = `*,
  event_spaces(space_id),
  event_supports(id, support_type_id, status, note, responded_at, responded_by),
  event_people(id, role, confirmed, notes, person:people(id, name, church, kind)),
  event_changes(id, starts_at, ends_at, space_ids, location_text, status, requested_at, requested_by, decision_reason)`

/** Mensagem amigável a partir de um erro do Supabase */
export function errorMessage(err: unknown): string {
  if (!err) return 'Erro desconhecido'
  if (typeof err === 'string') return err
  const e = err as { message?: string; code?: string }
  if (e.code === '42501' && !e.message) return 'Você não tem permissão para isso'
  if (e.message?.includes('Failed to fetch')) return 'Sem conexão com o servidor. Tente de novo.'
  return e.message || 'Erro desconhecido'
}

export interface ConflictInfo {
  idx: number
  kind: string
  event_id: string
  title: string
  ministry: string
  starts_at: string
  ends_at: string
  status: string
  space_names: string[] | null
}

/** Extrai a lista de conflitos de um erro devolvido por create_events / update_event */
export function conflictsFromError(err: unknown): ConflictInfo[] | null {
  const e = err as { hint?: string; details?: string }
  if (e?.hint !== 'conflict' || !e.details) return null
  try {
    return JSON.parse(e.details) as ConflictInfo[]
  } catch {
    return null
  }
}
