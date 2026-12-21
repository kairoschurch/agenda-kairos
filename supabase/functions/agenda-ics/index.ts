// Agenda Kairós — feed de calendário (.ics) para assinar no Google Agenda, iPhone, Outlook.
// URL: /functions/v1/agenda-ics?token=<token pessoal do perfil>
import { createClient } from 'jsr:@supabase/supabase-js@2'

const TZ = 'America/Sao_Paulo'

function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
}
/** Dobra linhas longas (RFC 5545: até 75 octetos) */
function fold(line: string): string {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur)
      cur = ch
    } else cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const localDate = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)).replace(/-/g, '')
const nextDay = (ymd: string) => {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + 1))
  return d.toISOString().slice(0, 10).replace(/-/g, '')
}

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('token') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response('Link inválido', { status: 400 })

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const { data: prof } = await sb.from('profiles').select('id, status').eq('ics_token', token).maybeSingle()
  if (!prof || prof.status !== 'ativo') return new Response('Link inválido ou acesso desativado', { status: 403 })

  const from = new Date(Date.now() - 60 * 86400000).toISOString()
  const to = new Date(Date.now() + 420 * 86400000).toISOString()
  const [ev, mk, mi, sp] = await Promise.all([
    sb.from('events')
      .select('id, title, description, starts_at, ends_at, time_tbd, location_text, status, ministry_id, updated_at, event_spaces(space_id)')
      .in('status', ['aprovado', 'pendente']).gte('ends_at', from).lte('starts_at', to).order('starts_at'),
    sb.from('calendar_marks').select('*').gte('date', from.slice(0, 10)).lte('date', to.slice(0, 10)),
    sb.from('ministries').select('id, name'),
    sb.from('spaces').select('id, name, is_external, sort'),
  ])
  if (ev.error) return new Response('Erro ao ler a agenda', { status: 500 })

  const ministry = new Map((mi.data ?? []).map((m) => [m.id, m.name]))
  const space = new Map((sp.data ?? []).map((s) => [s.id, s]))
  const stamp = utc(new Date().toISOString())
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kairos Church//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Agenda Kairós', `X-WR-TIMEZONE:${TZ}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ]
  for (const e of ev.data ?? []) {
    const sps = (e.event_spaces as { space_id: string }[]).map((s) => space.get(s.space_id)).filter(Boolean)
    const where = sps.some((s) => s!.is_external) ? (e.location_text ?? 'Externo') : sps.map((s) => s!.name).join(' + ')
    const prefix = e.status === 'pendente' ? '(pendente) ' : ''
    lines.push('BEGIN:VEVENT', `UID:${e.id}@agenda-kairos`, `DTSTAMP:${stamp}`, `LAST-MODIFIED:${utc(e.updated_at)}`)
    if (e.time_tbd) {
      const d = localDate(e.starts_at)
      lines.push(`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nextDay(d)}`)
    } else {
      lines.push(`DTSTART:${utc(e.starts_at)}`, `DTEND:${utc(e.ends_at)}`)
    }
    lines.push(
      `SUMMARY:${esc(prefix + e.title)}`,
      `LOCATION:${esc(where)}`,
      `DESCRIPTION:${esc([ministry.get(e.ministry_id), e.time_tbd ? 'Horário a definir' : null, e.description].filter(Boolean).join('\n'))}`,
      `STATUS:${e.status === 'pendente' ? 'TENTATIVE' : 'CONFIRMED'}`,
      'END:VEVENT',
    )
  }
  for (const m of mk.data ?? []) {
    const d = m.date.replace(/-/g, '')
    const name = m.name_pt && m.name_he ? `${m.name_pt} (${m.name_he})` : m.name_pt || m.name_he
    const kind = m.category === 'festa_senhor' ? 'Festa do Senhor' : 'Outras datas'
    lines.push('BEGIN:VEVENT', `UID:mark-${m.id}@agenda-kairos`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${nextDay(d)}`,
      `SUMMARY:${esc(name + (m.note ? ` · ${m.note}` : ''))}`, `DESCRIPTION:${esc(kind)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return new Response(lines.map(fold).join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'Content-Disposition': 'inline; filename="agenda-kairos.ics"' },
  })
})
