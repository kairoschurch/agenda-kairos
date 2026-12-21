import { Check, EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { INSTALL_KEY, isMobileDevice, isStandalone, platform, promptInstall } from '../lib/install'
import { Button, Sheet, useToast } from './ui'

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-tint-strong text-sm font-semibold text-accent">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  )
}

/** Janela "Adicionar à tela inicial": pergunta e, se o navegador não instala sozinho, ensina o caminho */
export function InstallSheet({ open, onClose, onAnswer }: { open: boolean; onClose: () => void; onAnswer?: (a: 'sim' | 'nao') => void }) {
  const toast = useToast()
  const [step, setStep] = useState<'perguntar' | 'passos'>('perguntar')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) setStep('perguntar') }, [open])
  const ios = platform() === 'ios'

  const yes = async () => {
    onAnswer?.('sim')
    setBusy(true)
    try {
      const r = await promptInstall()
      if (r === 'aceito') { toast('Pronto! O app está na sua tela inicial.'); onClose() }
      else if (r === 'recusado') onClose()
      else setStep('passos')
    } finally {
      setBusy(false)
    }
  }

  if (step === 'passos') {
    return (
      <Sheet open={open} onClose={onClose} title="Só mais 3 toques"
        footer={<Button block size="lg" onClick={onClose}><Check className="size-4" />Entendi</Button>}>
        <ol className="space-y-3 pb-2 text-[15px]">
          {ios ? (
            <>
              <Step n={1}>Toque em <b className="inline-flex items-center gap-1 align-middle"><Share className="size-4 text-accent" aria-hidden />Compartilhar</b>, na barra do navegador.</Step>
              <Step n={2}>Role a lista e escolha <b className="inline-flex items-center gap-1 align-middle"><SquarePlus className="size-4 text-accent" aria-hidden />Adicionar à Tela de Início</b>.</Step>
              <Step n={3}>Toque em <b>Adicionar</b>, no canto de cima.</Step>
            </>
          ) : (
            <>
              <Step n={1}>Toque no menu <b className="inline-flex items-center gap-1 align-middle"><EllipsisVertical className="size-4 text-accent" aria-hidden />do navegador</b>, no canto de cima.</Step>
              <Step n={2}>Escolha <b>Adicionar à tela inicial</b> ou <b>Instalar app</b>.</Step>
              <Step n={3}>Confirme em <b>Adicionar</b>.</Step>
            </>
          )}
        </ol>
        <p className="pb-2 text-sm text-muted">Depois é só abrir pelo ícone da Kairós, como qualquer app.</p>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="Adicionar à tela inicial?"
      footer={
        <div>
          <div className="flex gap-2">
            <Button variant="secondary" block size="lg" onClick={() => { onAnswer?.('nao'); onClose() }}>Não</Button>
            <Button block size="lg" loading={busy} onClick={yes}>Sim, adicionar</Button>
          </div>
          <p className="mt-2 text-center text-xs text-muted">Dá para fazer isso depois, em Mais.</p>
        </div>
      }>
      <div className="flex items-center gap-4 pb-2">
        <img src="/brand/icon-192.png" alt="" className="size-16 shrink-0 rounded-2xl shadow-sm" />
        <p className="text-[15px] text-muted">A agenda abre como um app, direto do ícone da Kairós, em tela cheia e sem a barra do navegador.</p>
      </div>
    </Sheet>
  )
}

/** Convite automático: uma vez, no celular, se ainda não estiver instalado */
export function AutoInstallPrompt() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (localStorage.getItem(INSTALL_KEY) || isStandalone() || !isMobileDevice()) return
    const t = setTimeout(() => setOpen(true), 1200)
    return () => clearTimeout(t)
  }, [])
  return (
    <InstallSheet open={open}
      onClose={() => { localStorage.setItem(INSTALL_KEY, localStorage.getItem(INSTALL_KEY) ?? 'nao'); setOpen(false) }}
      onAnswer={(a) => localStorage.setItem(INSTALL_KEY, a)} />
  )
}
