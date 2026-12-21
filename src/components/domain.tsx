import clsx from 'clsx'
import { AlertTriangle, CalendarClock, Check, Clock, Copy, MapPin, MessageCircle, Repeat, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import logoSvg from '../assets/logo.svg?raw'
import markSvg from '../assets/mark.svg?raw'
import type { useRefs } from '../lib/api'
import { dateKeyOf, fmtDay, fmtRange, fmtShort } from '../lib/dates'
import type { AgendaEvent, CalendarMark, EventStatus, SupportStatus } from '../lib/supabase'
import { buildMessage, whatsappLink, type WaMessage } from '../lib/whatsapp'
import { Button, Sheet, useToast } from './ui'

type Refs = ReturnType<typeof useRefs>

export function Logo({ className }: { className?: string }) {
  return <span role="img" aria-label="Kairós Church — Casa Apostólica" className={clsx('logo-img [&>svg]:h-full [&>svg]:w-auto', className)} dangerouslySetInnerHTML={{ __html: logoSvg }} />
}
export function Mark({ className }: { className?: string }) {
  return <span role="img" aria-label="Kairós" className={clsx('logo-img [&>svg]:h-full [&>svg]:w-auto', className)} dangerouslySetInnerHTML={{ __html: markSvg }} />
}

// ---------------------------------------------------------------------------
// Selos
// ---------------------------------------------------------------------------
const STATUS: Record<EventStatus, { label: string; cls: string }> = {
  pendente: { label: 'Pendente', cls: 'bg-warn-bg text-warn' },
  aprovado: { label: 'Aprovado', cls: 'bg-ok-bg text-ok' },
  recusado: { label: 'Recusado', cls: 'bg-danger-bg text-danger' },
  cancelado: { label: 'Cancelado', cls: 'bg-surface-2 text-muted' },
}
export function StatusBadge({ status, className }: { status: EventStatus; className?: string }) {
  const s = STATUS[status]
  return <span className={clsx('inline-flex h-6 items-center rounded-full px-2 text-xs font-medium', s.cls, className)}>{s.label}</span>
}

const SUPPORT: Record<SupportStatus, { label: string; cls: string; icon: ReactNode }> = {
  aguardando: { label: 'Aguardando', cls: 'bg-surface-2 text-muted', icon: <Clock className="size-3.5" /> },
  confirmado: { label: 'Confirmado', cls: 'bg-ok-bg text-ok', icon: <Check className="size-3.5" /> },
  indisponivel: { label: 'Indisponível', cls: 'bg-danger-bg text-danger', icon: <X className="size-3.5" /> },
}
export function SupportBadge({ name, status }: { name: string; status: SupportStatus }) {
  const s = SUPPORT[status]
  return (
    <span className={clsx('inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium', s.cls)} title={s.label}>
      {s.icon}
      {name}
    </span>
  )
}

export function MinistryTag({ name, color }: { name: string; color?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className="size-2 rounded-full" style={{ background: color ?? '#999' }} />
      {name}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Auxiliares de evento
// ---------------------------------------------------------------------------
export function spacesLabel(ev: Pick<AgendaEvent, 'event_spaces' | 'location_text'>, refs: Refs): string {
  const sp = ev.event_spaces.map((s) => refs.space.get(s.space_id)).filter(Boolean)
  if (sp.some((s) => s!.is_external)) return `Externo · ${ev.location_text ?? ''}`.trim()
  return sp.sort((a, b) => a!.sort - b!.sort).map((s) => s!.name).join(' + ')
}
export function spaceNames(ids: string[], refs: Refs): string {
  return ids.map((id) => refs.space.get(id)).filter(Boolean).sort((a, b) => a!.sort - b!.sort).map((s) => s!.name).join(' + ')
}
export function pendingChange(ev: AgendaEvent) {
  return ev.event_changes?.find((c) => c.status === 'pendente') ?? null
}
export function supportNames(ev: AgendaEvent, refs: Refs): string[] {
  return ev.event_supports.map((s) => refs.supportType.get(s.support_type_id)?.name).filter(Boolean) as string[]
}
export function markLabel(m: Pick<CalendarMark, 'name_pt' | 'name_he'>): string {
  if (m.name_pt && m.name_he) return `${m.name_pt} (${m.name_he})`
  return (m.name_pt || m.name_he) ?? ''
}

/** Monta a mensagem de WhatsApp de um ou vários eventos (mesma série) */
export function waForEvents(
  events: AgendaEvent[], kind: WaMessage['kind'], refs: Refs,
  opts: { reason?: string | null; by?: string | null; summary?: string | null; extra?: string[]; path?: string } = {},
): string {
  const ev = events[0]
  const dates = [...new Set(events.map((e) => dateKeyOf(e.starts_at)))].sort()
  const when = dates.length === 1
    ? fmtDay(dates[0]).replace(/^./, (c) => c.toUpperCase()) + ` (${fmtShort(dates[0])})`
    : `${opts.summary ? opts.summary + ' · ' : ''}${dates.length} datas (${fmtShort(dates[0])} a ${fmtShort(dates[dates.length - 1])})`
  return buildMessage({
    kind,
    ministry: refs.ministry.get(ev.ministry_id)?.name ?? '',
    title: ev.title,
    when,
    time: fmtRange(ev.starts_at, ev.ends_at, ev.time_tbd),
    where: spacesLabel(ev, refs),
    supports: kind === 'nova' || kind === 'criada' ? supportNames(ev, refs) : undefined,
    reason: opts.reason,
    by: opts.by,
    extra: opts.extra,
    url: `${window.location.origin}${opts.path ?? `/evento/${ev.id}`}`,
  })
}

// ---------------------------------------------------------------------------
// Cartão de evento (lista da agenda)
// ---------------------------------------------------------------------------
export function EventCard({ ev, refs, showDate, compact }: { ev: AgendaEvent; refs: Refs; showDate?: boolean; compact?: boolean }) {
  const nav = useNavigate()
  const ministry = refs.ministry.get(ev.ministry_id)
  const change = pendingChange(ev)
  const pending = ev.status === 'pendente'
  return (
    <button
      type="button"
      onClick={() => nav(`/evento/${ev.id}`)}
      className={clsx(
        'group flex w-full items-stretch gap-3 rounded-2xl border bg-surface p-3 text-left transition active:scale-[0.995]',
        pending ? 'border-dashed border-warn/60' : 'border-line',
        (ev.status === 'cancelado' || ev.status === 'recusado') && 'opacity-60',
      )}
    >
      <span className={clsx('w-1 shrink-0 rounded-full', pending && 'opacity-50')} style={{ background: ministry?.color }} />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className={clsx('font-medium leading-snug', ev.status === 'cancelado' && 'line-through')}>{ev.title}</span>
          {ev.status !== 'aprovado' && <StatusBadge status={ev.status} className="shrink-0" />}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" />
            {showDate && `${fmtShort(dateKeyOf(ev.starts_at))} · `}
            {fmtRange(ev.starts_at, ev.ends_at, ev.time_tbd)}
          </span>
          {!compact && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" />
              {spacesLabel(ev, refs)}
            </span>
          )}
        </span>
        {!compact && (
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <MinistryTag name={ministry?.name ?? ''} color={ministry?.color} />
            {ev.series_id && !ev.is_fixed && <span className="inline-flex items-center gap-1 text-xs text-muted"><Repeat className="size-3" />Série</span>}
            {ev.event_people.filter((p) => p.role === 'Pregador').map((p) => (
              <span key={p.id} className="text-xs text-muted">Pregador: {p.person?.name}</span>
            ))}
            {change && <span className="inline-flex items-center gap-1 text-xs text-warn"><CalendarClock className="size-3.5" />Alteração pendente</span>}
            {ev.conflict_override && <span className="inline-flex items-center gap-1 text-xs text-warn"><AlertTriangle className="size-3.5" />Conflito liberado</span>}
          </span>
        )}
      </span>
    </button>
  )
}

export function MarkChip({ mark }: { mark: CalendarMark }) {
  const festa = mark.category === 'festa_senhor'
  return (
    <div className={clsx('flex items-start gap-2 rounded-xl px-3 py-2 text-sm', festa ? 'bg-festa/10' : 'bg-surface-2')}>
      <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', festa ? 'bg-festa' : 'bg-muted/50')} />
      <span>
        <span className={clsx(festa && 'font-medium')}>{markLabel(mark)}</span>
        {mark.note && <span className="text-muted"> · {mark.note}</span>}
        <span className="block text-xs text-muted">{festa ? 'Festa do Senhor' : 'Outras datas'}</span>
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Compartilhar no WhatsApp
// ---------------------------------------------------------------------------
export function WhatsAppSheet({ text, onClose, title = 'Avisar no grupo' }: { text: string | null; onClose: () => void; title?: string }) {
  const toast = useToast()
  return (
    <Sheet open={!!text} onClose={onClose} title={title}>
      <p className="mb-3 text-sm text-muted">Envie esta mensagem no grupo de WhatsApp da liderança.</p>
      <pre className="mb-4 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 font-sans text-sm">{text}</pre>
      <div className="flex flex-col gap-2 pb-2">
        <a href={text ? whatsappLink(text) : '#'} target="_blank" rel="noreferrer" onClick={onClose}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] font-medium text-black">
          <MessageCircle className="size-5" /> Abrir WhatsApp
        </a>
        <Button
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(text ?? '')
            toast('Mensagem copiada')
          }}
        >
          <Copy className="size-4" /> Copiar mensagem
        </Button>
        <Button variant="ghost" onClick={onClose}>Agora não</Button>
      </div>
    </Sheet>
  )
}

export function useWhatsApp(onClosed?: () => void) {
  const [text, setText] = useState<string | null>(null)
  const sheet = <WhatsAppSheet text={text} onClose={() => { setText(null); onClosed?.() }} />
  return { open: setText, sheet }
}

export function ConflictList({ items }: { items: { title: string; ministry: string; starts_at: string; ends_at: string; status: string; space_names: string[] | null }[] }) {
  return (
    <ul className="mt-1 space-y-1">
      {items.map((c, i) => (
        <li key={i} className="text-xs">
          <span className="font-medium">{c.title}</span> ({c.ministry}) · {fmtRange(c.starts_at, c.ends_at)}
          {c.space_names?.length ? ` · ${c.space_names.join(' + ')}` : ''}
          {c.status === 'pendente' ? ' · pendente' : ''}
        </li>
      ))}
    </ul>
  )
}
