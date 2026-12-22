import { Clock, LogOut, RefreshCw, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Logo } from '../components/domain'
import { Button, Chip, ErrorBox, Field, Input, Select } from '../components/ui'
import { rpc, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'

function Shell({ children }: { children: React.ReactNode }) {
  const { signOut } = useAuth()
  return (
    <div className="min-h-dvh bg-bg">
      <header className="pt-safe flex items-center justify-between border-b border-line px-4 py-3">
        <Logo className="h-7" />
        <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="size-4" />Sair</Button>
      </header>
      <div className="mx-auto max-w-md px-5 py-8">{children}</div>
    </div>
  )
}

export function Onboarding() {
  const { profile, refresh } = useAuth()
  const refs = useRefs()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [title, setTitle] = useState(profile?.title ?? 'Líder')
  // secretária e pastor(a) podem não liderar ministério: escolher é opcional
  const ministerioOpcional = title === 'Secretária' || title === 'Pastor(a)'
  const [ministries, setMinistries] = useState<string[]>(profile?.requested_ministry_ids ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const options = (refs.data?.ministries ?? []).filter((m) => m.active && !m.is_general)
  const toggle = (id: string) => setMinistries((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]))

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await rpc('complete_signup', { p_full_name: name, p_phone: phone, p_title: title, p_ministry_ids: ministries })
      await refresh()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell>
      <h1 className="font-display font-medium text-[28px] leading-tight">Bem-vindo(a)!</h1>
      <p className="mt-1 mb-6 text-sm text-muted">Preencha seus dados. Um admin vai conferir e liberar seu acesso.</p>
      <div className="space-y-4">
        <Field label="Nome completo"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
        <Field label="WhatsApp"><Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="(00) 00000-0000" autoComplete="tel" /></Field>
        <Field label="Função">
          <Select value={title} onChange={(e) => setTitle(e.target.value)}>
            <option>Líder</option>
            <option>Coordenador</option>
            <option>Secretária</option>
            <option>Pastor(a)</option>
          </Select>
        </Field>
        <div>
          <span className="mb-1.5 block text-sm font-medium">{ministerioOpcional ? 'Ministérios com que você trabalha (opcional)' : 'Ministério(s) que você lidera'}</span>
          <div className="flex flex-wrap gap-2">
            {options.map((m) => (
              <Chip key={m.id} active={ministries.includes(m.id)} color={m.color} onClick={() => toggle(m.id)}>{m.name}</Chip>
            ))}
          </div>
        </div>
        <ErrorBox error={error} />
        <Button block size="lg" loading={busy} disabled={!name.trim() || (!ministerioOpcional && ministries.length === 0)} onClick={submit}>
          Enviar cadastro
        </Button>
      </div>
    </Shell>
  )
}

export function Waiting() {
  const { profile, refresh } = useAuth()
  const [busy, setBusy] = useState(false)
  const rejected = profile?.status === 'recusado' || profile?.status === 'inativo'
  return (
    <Shell>
      <div className="flex flex-col items-center text-center">
        {rejected ? <XCircle className="mb-4 size-12 text-danger" /> : <Clock className="mb-4 size-12 text-muted" />}
        <h1 className="font-display font-medium text-[26px] leading-tight">
          {profile?.status === 'recusado' ? 'Cadastro não aprovado' : profile?.status === 'inativo' ? 'Acesso desativado' : 'Cadastro enviado'}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {rejected
            ? profile?.status_reason || 'Fale com um dos admins da igreja.'
            : 'Aguarde a liberação de um admin. Se preferir, avise no grupo de WhatsApp da liderança.'}
        </p>
        {!rejected && (
          <Button className="mt-6" variant="secondary" loading={busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false) }}>
            <RefreshCw className="size-4" /> Verificar novamente
          </Button>
        )}
      </div>
    </Shell>
  )
}
