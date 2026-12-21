import { useState } from 'react'
import { Logo } from '../components/domain'
import { Button, ErrorBox, Field, Input } from '../components/ui'
import { supabase } from '../lib/supabase'

const DEV_LOGIN = import.meta.env.VITE_DEV_LOGIN === 'true'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

export function Login() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const google = async () => {
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
    })
    if (error) {
      setError(error)
      setBusy(false)
    }
  }

  const devLogin = async (signup: boolean) => {
    setBusy(true)
    setError(null)
    const { error } = signup
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error)
    setBusy(false)
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#020b6b] px-6 text-white">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex justify-center">
          <Logo className="h-20 text-white" />
        </div>
        <h1 className="mb-1.5 text-center font-display font-medium text-[30px] leading-tight">Agenda da Igreja</h1>
        <p className="mb-8 text-center text-sm text-white/75">Acesso exclusivo para a liderança</p>

        <button
          onClick={google}
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-white font-medium text-[#0c0f2e] transition hover:bg-white/90 disabled:opacity-60"
        >
          <GoogleIcon /> Entrar com Google
        </button>
        <p className="mt-4 text-center text-sm text-white/70">
          No primeiro acesso, você preenche um cadastro rápido e aguarda a liberação de um admin.
        </p>

        {DEV_LOGIN && (
          <div className="mt-8 rounded-2xl border border-white/20 p-4">
            <p className="mb-3 text-xs uppercase tracking-wider text-white/70">Desenvolvimento</p>
            <div className="space-y-3 text-black">
              <Field><Input placeholder="e-mail" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field><Input placeholder="senha" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            </div>
            <div className="mt-3 flex gap-2">
              <Button block variant="secondary" loading={busy} onClick={() => devLogin(false)}>Entrar</Button>
              <Button block variant="secondary" loading={busy} onClick={() => devLogin(true)}>Criar conta</Button>
            </div>
          </div>
        )}
        <div className="mt-4"><ErrorBox error={error} /></div>
        <p className="mt-10 text-center text-sm text-white/75">
          <a href="/privacidade" className="underline">Privacidade</a> · <a href="/termos" className="underline">Termos de uso</a>
        </p>
      </div>
    </div>
  )
}
