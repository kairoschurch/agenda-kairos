/** Mensagens prontas para o grupo de WhatsApp da liderança (sem API: abre o WhatsApp com o texto). */

export type WaKind =
  | 'nova' | 'aprovada' | 'recusada' | 'cancelada' | 'editada'
  | 'alteracao' | 'alteracao_aprovada' | 'alteracao_recusada'
  | 'apoio_confirmado' | 'apoio_indisponivel' | 'criada' | 'lembrete'

const HEADERS: Record<WaKind, string> = {
  nova: '📅 *Nova solicitação*',
  criada: '📅 *Novo evento na agenda*',
  lembrete: '📌 *Evento na agenda*',
  aprovada: '✅ *Solicitação aprovada*',
  recusada: '❌ *Solicitação recusada*',
  cancelada: '🚫 *Evento cancelado*',
  editada: '✏️ *Evento editado*',
  alteracao: '🔁 *Pedido de alteração*',
  alteracao_aprovada: '✅ *Alteração aprovada*',
  alteracao_recusada: '❌ *Alteração recusada*',
  apoio_confirmado: '🤝 *Apoio confirmado*',
  apoio_indisponivel: '⚠️ *Apoio indisponível*',
}

export interface WaMessage {
  kind: WaKind
  ministry: string
  title: string
  when: string
  time?: string
  where?: string
  supports?: string[]
  extra?: string[]
  reason?: string | null
  by?: string | null
  url: string
  linkLabel?: string
}

export function buildMessage(m: WaMessage): string {
  const lines = [
    `${HEADERS[m.kind]} — ${m.ministry}`,
    `*${m.title}*`,
    m.when,
    [m.time, m.where].filter(Boolean).join(' · '),
  ]
  if (m.supports?.length) lines.push(`Apoio: ${m.supports.join(', ')}`)
  if (m.extra) lines.push(...m.extra)
  if (m.reason) lines.push(`Motivo: ${m.reason}`)
  if (m.by) lines.push(`Por: ${m.by}`)
  lines.push(`${m.linkLabel ?? (m.kind === 'nova' || m.kind === 'alteracao' ? 'Ver e aprovar' : 'Ver na agenda')}: ${m.url}`)
  return lines.filter((l) => l && l.trim()).join('\n')
}

export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function appUrl(path: string): string {
  return `${window.location.origin}${path}`
}
