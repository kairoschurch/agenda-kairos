import type { ReactNode } from 'react'
import { Logo } from '../components/domain'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="pt-safe border-b border-line px-5 py-4">
        <a href="/" className="inline-block"><Logo className="h-8" /></a>
      </header>
      <main className="mx-auto max-w-xl px-5 py-8 text-base leading-relaxed [&_h2]:mt-7 [&_h2]:mb-2 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-medium [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-3">
        <h1 className="mb-1 font-display font-medium text-[28px] leading-tight">{title}</h1>
        <p className="text-sm text-muted">Agenda Kairós · Kairós Church — Casa Apostólica · Atualizado em dezembro de 2026</p>
        {children}
        <p className="mt-8"><a href="/" className="underline">Voltar para a Agenda</a></p>
      </main>
    </div>
  )
}

export function Privacy() {
  return (
    <Shell title="Política de Privacidade">
      <p>A Agenda Kairós é um sistema interno da Kairós Church, usado apenas pela liderança para organizar a agenda da igreja e as reservas de espaços.</p>
      <h2>Dados que usamos</h2>
      <ul>
        <li>Da sua conta Google: nome, e-mail e foto, apenas para identificar você no login.</li>
        <li>Informados por você: nome, WhatsApp, função e ministério(s).</li>
        <li>O que você faz no sistema (solicitações, aprovações, edições), registrado no histórico para controle da liderança.</li>
      </ul>
      <h2>Para que usamos</h2>
      <p>Somente para o funcionamento da agenda: liberar seu acesso, mostrar quem solicitou ou aprovou cada evento e permitir contato entre a liderança. Não vendemos nem compartilhamos seus dados com terceiros e não usamos os dados para publicidade.</p>
      <h2>Onde ficam</h2>
      <p>Os dados ficam armazenados no Supabase (banco de dados) e o site é hospedado na Cloudflare. O acesso é restrito à liderança autorizada.</p>
      <h2>Seus direitos</h2>
      <p>Você pode pedir a correção ou a exclusão dos seus dados a qualquer momento, falando com a liderança da Kairós Church.</p>
    </Shell>
  )
}

export function Terms() {
  return (
    <Shell title="Termos de Uso">
      <p>A Agenda Kairós é de uso exclusivo da liderança da Kairós Church, mediante liberação de um administrador.</p>
      <h2>Uso</h2>
      <ul>
        <li>Use o sistema apenas para assuntos da igreja: consultar a agenda, solicitar datas e espaços, responder pedidos de apoio.</li>
        <li>Mantenha suas informações corretas e não compartilhe seu acesso nem o seu link pessoal da agenda.</li>
        <li>As solicitações dependem da aprovação dos administradores, conforme as regras da igreja.</li>
      </ul>
      <h2>Acesso</h2>
      <p>Os administradores podem liberar, ajustar ou desativar acessos a qualquer momento. Todas as ações ficam registradas no histórico.</p>
      <h2>Dados</h2>
      <p>O tratamento dos dados segue a nossa <a href="/privacidade" className="underline">Política de Privacidade</a>.</p>
    </Shell>
  )
}
