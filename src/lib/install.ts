// Instalação do site como app (tela inicial do celular)
// O Chrome/Android dispara "beforeinstallprompt" uma vez, muitas vezes antes do React montar:
// por isso o evento é guardado aqui, assim que o módulo é carregado (importado em main.tsx).

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((fn) => fn())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // o convite é nosso, no momento certo
    deferred = e as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    localStorage.setItem(INSTALL_KEY, 'instalado')
    notify()
  })
}

export const INSTALL_KEY = 'convite-app'

export function onInstallChange(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Já está aberto como app (ícone da tela inicial)? */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function platform(): 'ios' | 'android' | 'outro' {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'outro'
}

/** Celular ou tablet (tela de toque) */
export function isMobileDevice(): boolean {
  return platform() !== 'outro' || (window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 1024)
}

export function canPromptNatively(): boolean {
  return !!deferred
}

/** Abre a janela nativa de instalação, quando o navegador oferece */
export async function promptInstall(): Promise<'aceito' | 'recusado' | 'indisponivel'> {
  if (!deferred) return 'indisponivel'
  const ev = deferred
  deferred = null
  await ev.prompt()
  const { outcome } = await ev.userChoice
  notify()
  return outcome === 'accepted' ? 'aceito' : 'recusado'
}
