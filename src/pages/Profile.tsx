import { CalendarPlus, ChevronRight, Copy, LogOut, Monitor, Moon, RefreshCw, Smartphone, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/domain'
import { InstallSheet } from '../components/InstallPrompt'
import { isMobileDevice, isStandalone } from '../lib/install'
import { Page, PageHeader, useNavItems } from '../components/Layout'
import { Button, Card, Chip, ConfirmSheet, Field, Input, Section, useToast } from '../components/ui'
import { rpc, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import { errorMessage } from '../lib/supabase'

type Theme = 'claro' | 'escuro' | 'sistema'

export function applyTheme(t: Theme) {
  const dark = t === 'escuro' || (t === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  if (t === 'sistema') localStorage.removeItem('tema')
  else localStorage.setItem('tema', t)
}

export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('tema') as Theme) || 'sistema')
  useEffect(() => applyTheme(theme), [theme])
  return (
    <div className="flex gap-2">
      <Chip active={theme === 'claro'} onClick={() => setTheme('claro')}><Sun className="size-4" />Claro</Chip>
      <Chip active={theme === 'escuro'} onClick={() => setTheme('escuro')}><Moon className="size-4" />Escuro</Chip>
      <Chip active={theme === 'sistema'} onClick={() => setTheme('sistema')}><Monitor className="size-4" />Sistema</Chip>
    </div>
  )
}

const ROLE: Record<string, string> = { master: 'Master (acesso total)', admin: 'Admin (aprova solicitações)', lider: 'Líder' }

export function Profile() {
  const { profile, ministryIds, refresh, signOut } = useAuth()
  const refs = useRefs()
  const toast = useToast()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [busy, setBusy] = useState(false)
  const dirty = name !== (profile?.full_name ?? '') || phone !== (profile?.phone ?? '')
  useEffect(() => {
    if (window.location.hash === '#calendario') setTimeout(() => document.getElementById('calendario')?.scrollIntoView({ behavior: 'smooth' }), 100)
  }, [])
  return (
    <>
      <PageHeader title="Meu perfil" />
      <Page>
        <Card className="mb-6 p-4">
          <p className="text-sm text-muted">{profile?.email}</p>
          <p className="mt-1 text-sm">{profile?.role === 'lider' ? profile?.title : `${ROLE[profile?.role ?? 'lider']} · ${profile?.title}`}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ministryIds.map((id) => {
              const m = refs.ministry.get(id)
              return <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-xs"><span className="size-2 rounded-full" style={{ background: m?.color }} />{m?.name}</span>
            })}
          </div>
          <div className="mt-4 space-y-3">
            <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="WhatsApp"><Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
            {dirty && <Button loading={busy} onClick={async () => {
              setBusy(true)
              try {
                await rpc('update_my_profile', { p_full_name: name, p_phone: phone })
                await refresh()
                toast('Perfil atualizado')
              } catch (e) {
                toast(errorMessage(e), 'error')
              } finally {
                setBusy(false)
              }
            }}>Salvar</Button>}
          </div>
        </Card>
        <CalendarFeed />
        {/* No celular, Aparência e Sair ficam em "Mais" */}
        <div className="hidden md:block">
          <Section title="Aparência"><ThemePicker /></Section>
          <Button variant="secondary" onClick={signOut}><LogOut className="size-4" />Sair</Button>
        </div>
      </Page>
    </>
  )
}

/** Link pessoal para assinar a agenda no calendário do celular */
function CalendarFeed() {
  const { profile, refresh } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  if (!profile) return null
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/agenda-ics?token=${profile.ics_token}`
  const webcal = url.replace(/^https?:/, 'webcal:')
  return (
    <div id="calendario" className="scroll-mt-20"><Section title="Agenda no calendário do celular">
      <Card className="p-4">
        <p className="mb-3 text-sm text-muted">Veja a agenda da igreja no app de calendário do seu celular (iPhone, Google Agenda, Outlook). Atualiza sozinha. O link é pessoal: não compartilhe.</p>
        <div className="flex flex-col gap-2">
          <a href={webcal} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent font-medium text-accent-ink"><CalendarPlus className="size-4" />Adicionar ao calendário</a>
          <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(url); toast('Link copiado') }}><Copy className="size-4" />Copiar link</Button>
        </div>
        <p className="mt-3 text-sm text-muted">Google Agenda: no computador, abra calendar.google.com → Outras agendas → + → Do URL, e cole o link.</p>
        <button className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted underline underline-offset-2 disabled:opacity-50" disabled={busy} onClick={() => setConfirmReset(true)}>
          <RefreshCw className="size-4" />Gerar novo link
        </button>
      </Card>
      <ConfirmSheet open={confirmReset} onClose={() => setConfirmReset(false)} title="Gerar um novo link?" confirmLabel="Gerar novo link" variant="danger"
        onConfirm={async () => {
          setBusy(true)
          try { await rpc('reset_ics_token', {}); await refresh(); toast('Novo link gerado. Adicione de novo no seu calendário.') } catch (e) { toast(errorMessage(e), 'error') } finally { setBusy(false); setConfirmReset(false) }
        }}>
        O link antigo para de funcionar. Use isso se alguém recebeu seu link por engano.
      </ConfirmSheet>
    </Section></div>
  )
}

/** Menu "Mais" do celular */
export function More() {
  const { more } = useNavItems()
  const { profile, signOut } = useAuth()
  const extra = more
  const [installOpen, setInstallOpen] = useState(false)
  const showInstall = !isStandalone() && isMobileDevice()
  return (
    <>
      <PageHeader title="Mais" />
      <Page>
        <div className="mb-6 flex items-center gap-3 px-1">
          <Logo className="h-8" />
        </div>
        <p className="mb-3 px-1 text-sm text-muted">Olá, {profile?.full_name?.split(' ')[0] || 'líder'}!</p>
        <Card className="mb-6 divide-y divide-line">
          {showInstall && (
            <button type="button" onClick={() => setInstallOpen(true)} className="flex w-full items-center gap-3 p-4 text-left">
              <span className="text-muted"><Smartphone className="size-5" /></span>
              <span className="flex-1">Adicionar à tela inicial</span>
              <ChevronRight className="size-4 text-muted" />
            </button>
          )}
          <Link to="/perfil#calendario" className="flex items-center gap-3 p-4">
            <span className="text-muted"><CalendarPlus className="size-5" /></span>
            <span className="flex-1">Agenda no calendário do celular</span>
            <ChevronRight className="size-4 text-muted" />
          </Link>
          {extra.map((i) => (
            <Link key={i.to} to={i.to} className="flex items-center gap-3 p-4">
              <span className="text-muted">{i.icon}</span>
              <span className="flex-1">{i.label}</span>
              {!!i.badge && <span className="rounded-full bg-danger px-2 text-xs font-semibold leading-5 text-white dark:text-black">{i.badge}</span>}
              <ChevronRight className="size-4 text-muted" />
            </Link>
          ))}
        </Card>
        <HowItWorks />
        <Section title="Aparência"><ThemePicker /></Section>
        <Button variant="secondary" block onClick={signOut}><LogOut className="size-4" />Sair</Button>
        <p className="mt-6 text-center text-xs text-muted">Agenda Kairós · Kairós Church — Casa Apostólica</p>
        <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
      </Page>
    </>
  )
}

/** Explica o fluxo e os termos do sistema */
function HowItWorks() {
  return (
    <Section title="Como funciona">
      <Card className="p-4 text-[15px]">
        <ol className="list-decimal space-y-2 pl-5">
          <li><b>Solicite a data</b> com pelo menos 7 dias de antecedência: espaço, horário e, se precisar, apoio de Som, Mídia, Louvor ou Limpeza.</li>
          <li><b>Um admin aprova ou recusa.</b> Enquanto o pedido está pendente, o horário já fica reservado.</li>
          <li><b>Depois de aprovado</b>, os ministérios de apoio confirmam se vão atender.</li>
          <li><b>A cada passo, avise no grupo</b> com a mensagem pronta do WhatsApp.</li>
        </ol>
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer font-medium">O que significa…</summary>
          <dl className="mt-2 space-y-2 text-sm">
            <div><dt className="font-medium">Série</dt><dd className="text-muted">Um pedido com várias datas (ex.: todo 2º sábado). Pode ser aprovado ou cancelado de uma vez ou data a data.</dd></div>
            <div><dt className="font-medium">Festas do Senhor</dt><dd className="text-muted">Datas de Levítico 23, marcadas com um círculo ocre. São informativas: não bloqueiam espaços.</dd></div>
            <div><dt className="font-medium">Outras datas</dt><dd className="text-muted">Demais datas do calendário bíblico/judaico, marcadas com um ponto cinza. Também só informativas.</dd></div>
            <div><dt className="font-medium">Conflito</dt><dd className="text-muted">Quando o espaço já está reservado no mesmo horário por outro evento aprovado ou pendente.</dd></div>
          </dl>
        </details>
      </Card>
    </Section>
  )
}
