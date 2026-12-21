import clsx from 'clsx'
import { Loader2, X } from 'lucide-react'
import { errorMessage } from '../lib/supabase'
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'

// ---------------------------------------------------------------------------
// Botões e campos
// ---------------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-outline' | 'ok'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:opacity-90',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger text-white hover:opacity-90 dark:text-black',
  'danger-outline': 'bg-surface text-danger border border-danger/40 hover:bg-danger-bg',
  ok: 'bg-ok text-white hover:opacity-90 dark:text-black',
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; block?: boolean }
>(function Button({ variant = 'primary', size = 'md', loading, block, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        'press inline-flex items-center justify-center gap-2 rounded-xl font-medium transition duration-150 select-none active:scale-[0.97]',
        'disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        size === 'sm' && 'h-9 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-[15px]',
        size === 'lg' && 'h-12 px-5 text-base',
        block && 'w-full',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  )
})

const fieldBase =
  'w-full rounded-xl border border-line bg-surface px-3 text-ink placeholder:text-muted outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:opacity-60'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest }, ref,
) {
  return <input ref={ref} className={clsx(fieldBase, 'h-11', className)} {...rest} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest }, ref,
) {
  return <textarea ref={ref} className={clsx(fieldBase, 'py-2.5 min-h-20', className)} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest }, ref,
) {
  return (
    <select ref={ref} className={clsx(fieldBase, 'h-11 appearance-none pr-8 bg-no-repeat', className)} {...rest}
      style={{ backgroundImage: 'linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%)', backgroundPosition: 'calc(100% - 18px) 50%, calc(100% - 13px) 50%', backgroundSize: '5px 5px, 5px 5px' }}>
      {children}
    </select>
  )
})

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      {label && <span className="mb-1.5 block text-sm font-medium">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  )
}

/** Botão de alternância em formato de pílula */
export function Chip({ active, onClick, children, color, disabled, className }: { active?: boolean; onClick?: () => void; children: ReactNode; color?: string; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        'press inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition duration-150 select-none active:scale-[0.96] disabled:opacity-40 md:h-9',
        active ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface text-ink hover:bg-surface-2',
        className,
      )}
    >
      {color && <span className={clsx('size-2.5 rounded-full', active && 'ring-2 ring-accent-ink/80')} style={{ background: color }} />}
      {children}
    </button>
  )
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={clsx('rounded-2xl border border-line bg-surface', onClick && 'cursor-pointer active:scale-[0.995] transition', className)}>
      {children}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-5 animate-spin text-muted', className)} />
}

export function PageLoading() {
  return (
    <div className="flex justify-center py-16">
      <Spinner />
    </div>
  )
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <p className="font-display font-medium text-lg">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  )
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  return <div role="alert" className="rounded-xl bg-danger-bg px-3 py-2.5 text-sm text-danger">{errorMessage(error)}</div>
}

export function Section({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('mb-6', className)}>
      {(title || action) && (
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          {title && <h2 className="font-display font-medium text-lg leading-snug text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 rounded-xl bg-surface-2 p-1">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={clsx(
            'flex h-10 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-meta font-medium transition sm:px-3 sm:text-sm',
            value === it.value ? 'bg-surface text-ink shadow-sm' : 'text-muted',
          )}
        >
          {it.label}
          {!!it.count && <span className="rounded-full bg-accent px-1.5 text-xs leading-5 text-accent-ink">{it.count}</span>}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Janela (bottom sheet no celular, diálogo no computador)
// ---------------------------------------------------------------------------
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  // Ao fechar, a janela sai animada (200 ms) mostrando o último conteúdo, em vez de sumir
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const last = useRef({ title, children, footer })
  if (open) last.current = { title, children, footer }
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return }
    if (!mounted) return
    setClosing(true)
    const t = setTimeout(() => { setMounted(false); setClosing(false) }, 200)
    return () => clearTimeout(t)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])
  // Foco fica dentro da janela enquanto ela está aberta e volta ao botão que a abriu
  useEffect(() => {
    if (!open) return
    const returnTo = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? [])
    const t = setTimeout(() => {
      if (panel && !panel.contains(document.activeElement)) panel.focus()
    }, 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
      if (e.key !== 'Tab') return
      const list = focusables()
      if (!list.length) return
      const first = list[0]
      const last = list[list.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      if (returnTo && document.contains(returnTo)) returnTo.focus()
    }
  }, [open])
  if (!open && !mounted) return null
  const view = open ? { title, children, footer } : last.current
  return (
    <div className={clsx('fixed inset-0 z-50 flex items-end justify-center md:items-center', closing && 'pointer-events-none')}>
      <div className={clsx('sheet-backdrop absolute inset-0 bg-black/50 backdrop-blur-[2px]', closing && 'is-closing')} onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={clsx(closing && 'is-closing', 'sheet-panel relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface shadow-2xl outline-none md:max-w-lg md:rounded-3xl')}>
        {/* Celular: arrastar a alça ou o título para baixo fecha a janela */}
        <div
          className="touch-none"
          onTouchStart={(e) => { drag.current = { y: e.touches[0].clientY, dy: 0 } }}
          onTouchMove={(e) => {
            if (!drag.current || !panelRef.current) return
            drag.current.dy = Math.max(0, e.touches[0].clientY - drag.current.y)
            panelRef.current.style.transition = 'none'
            panelRef.current.style.transform = `translateY(${drag.current.dy}px)`
          }}
          onTouchEnd={() => {
            const d = drag.current
            drag.current = null
            const el = panelRef.current
            if (!d || !el) return
            if (d.dy > 90) { closeRef.current(); return }
            el.style.transition = 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)'
            el.style.transform = ''
          }}
        >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-line md:hidden" />
        <div className="flex items-center justify-between gap-3 px-5 pt-2 pb-2 md:pt-4">
          <h3 id={titleId} className="font-display font-medium text-[21px] leading-tight">{view.title}</h3>
          <button onClick={onClose} className="-mr-2 flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-2" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </div>
        </div>
        <div className="overflow-y-auto px-5 pb-4">{view.children}</div>
        {view.footer && <div className="pb-safe border-t border-line px-5 py-3">{view.footer}</div>}
      </div>
    </div>
  )
}

/** Pede um motivo (recusa, cancelamento, indisponível) */
export function ReasonSheet({
  open, onClose, title, label = 'Motivo', required = true, confirmLabel = 'Confirmar', variant = 'danger', onConfirm, children,
}: {
  open: boolean; onClose: () => void; title: string; label?: string; required?: boolean; confirmLabel?: string
  variant?: Variant; onConfirm: (reason: string) => Promise<void> | void; children?: ReactNode
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setReason('')
  }, [open])
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose}>Voltar</Button>
          <Button
            variant={variant}
            block
            loading={busy}
            disabled={required && !reason.trim()}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm(reason.trim())
              } finally {
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {children}
      <Field label={label + (required ? '' : ' (opcional)')}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} autoFocus rows={3} />
      </Field>
    </Sheet>
  )
}

/** Confirmação com título claro (ex.: "Descartar solicitação?") */
export function ConfirmSheet({
  open, onClose, title, children, confirmLabel, cancelLabel = 'Voltar', variant = 'primary', onConfirm,
}: {
  open: boolean; onClose: () => void; title: string; children?: ReactNode; confirmLabel: string; cancelLabel?: string
  variant?: Variant; onConfirm: () => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title={title}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose}>{cancelLabel}</Button>
          <Button variant={variant} block loading={busy} onClick={async () => {
            setBusy(true)
            try { await onConfirm() } finally { setBusy(false) }
          }}>{confirmLabel}</Button>
        </div>
      }>
      <div className="pb-2 text-[15px] text-muted">{children}</div>
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// Avisos (toast)
// ---------------------------------------------------------------------------
interface ToastAction { label: string; onClick: () => void }
interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info'; action?: ToastAction }
type PushToast = (text: string, tone?: Toast['tone'], opts?: { action?: ToastAction; duration?: number }) => void
const ToastCtx = createContext<PushToast>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const dismiss = useCallback((id: number) => setItems((x) => x.filter((t) => t.id !== id)), [])
  const push = useCallback<PushToast>((text, tone = 'ok', opts) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, text, tone, action: opts?.action }])
    setTimeout(() => dismiss(id), opts?.duration ?? (tone === 'error' ? 7000 : opts?.action ? 10000 : 5000))
  }, [dismiss])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pt-safe pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div
            key={t.id}
            className={clsx(
              'toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-xl py-2 pl-4 text-sm shadow-lg shadow-black/20',
              t.action ? 'pr-2' : 'pr-4 py-3',
              t.tone === 'error' ? 'bg-danger text-white dark:text-black' : 'bg-accent text-accent-ink',
            )}
          >
            <span className="py-1">{t.text}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => { dismiss(t.id); t.action!.onClick() }}
                className="h-9 shrink-0 rounded-lg bg-white/15 px-3 font-semibold underline-offset-2 hover:bg-white/25 dark:bg-black/10"
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
