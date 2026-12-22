import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle, Phone, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, Chip, Empty, ErrorBox, Field, PageLoading, ReasonSheet, Select, Sheet, Tabs, useToast } from '../components/ui'
import { rpc, useRefs } from '../lib/api'
import { useAuth } from '../lib/auth'
import { fmt } from '../lib/dates'
import { errorMessage, supabase, type Profile } from '../lib/supabase'

const ROLE_LABEL: Record<string, string> = { master: 'Master', admin: 'Admin', lider: 'Líder' }

export function Users() {
  const refs = useRefs()
  const toast = useToast()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'pendente' | 'ativo' | 'outros'>('pendente')
  const [editing, setEditing] = useState<Profile | null>(null)
  const [rejecting, setRejecting] = useState<Profile | null>(null)

  const q = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const [p, pm] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('profile_ministries').select('*'),
      ])
      if (p.error) throw p.error
      const map = new Map<string, string[]>()
      for (const r of pm.data ?? []) map.set(r.profile_id, [...(map.get(r.profile_id) ?? []), r.ministry_id])
      return { profiles: p.data as Profile[], ministries: map }
    },
  })
  const list = (q.data?.profiles ?? []).filter((p) => (tab === 'outros' ? p.status === 'recusado' || p.status === 'inativo' : p.status === tab))
  const pendingCount = (q.data?.profiles ?? []).filter((p) => p.status === 'pendente').length

  const reject = async (p: Profile, reason: string) => {
    try {
      await rpc('admin_update_profile', { p_profile_id: p.id, p_status: 'recusado', p_role: p.role, p_title: p.title, p_ministry_ids: [], p_reason: reason })
      toast('Cadastro recusado')
      await qc.invalidateQueries()
      setRejecting(null)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  return (
    <>
      <PageHeader title="Usuários" />
      <Page>
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'pendente', label: 'Aguardando', count: pendingCount },
          { value: 'ativo', label: 'Ativos' },
          { value: 'outros', label: 'Inativos' },
        ]} />
        {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : list.length === 0 ? (
          <Empty icon={<UserRound className="size-10" />} title="Ninguém aqui" />
        ) : (
          <div className="space-y-3">
            {list.map((p) => {
              const mins = p.status === 'pendente' ? p.requested_ministry_ids : q.data!.ministries.get(p.id) ?? []
              const digits = (p.phone ?? '').replace(/\D/g, '')
              return (
                <Card key={p.id} className="p-4">
                  <div className="flex items-start gap-3">
                    {p.avatar_url ? <img src={p.avatar_url} alt="" className="size-10 rounded-full" referrerPolicy="no-referrer" /> : <div className="flex size-10 items-center justify-center rounded-full bg-surface-2 font-semibold">{(p.full_name || p.email)[0]?.toUpperCase()}</div>}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{p.full_name || '(sem nome)'} <span className="text-xs font-normal text-muted">· {p.title}{p.role !== 'lider' ? ` · ${ROLE_LABEL[p.role]}` : ''}</span></p>
                      <p className="truncate text-meta text-muted">{p.email}</p>
                      {p.phone && (
                        <p className="mt-0.5 flex items-center gap-3 text-meta">
                          <a href={`tel:${digits}`} className="inline-flex items-center gap-1 text-muted"><Phone className="size-3.5" />{p.phone}</a>
                          <a href={`https://wa.me/55${digits.replace(/^55/, '')}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted"><MessageCircle className="size-3.5" />WhatsApp</a>
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {mins.map((id) => {
                          const m = refs.ministry.get(id)
                          return <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2 py-0.5 text-xs"><span className="size-2 rounded-full" style={{ background: m?.color }} />{m?.name}</span>
                        })}
                        {p.status === 'pendente' && !p.onboarded && <span className="text-xs text-warn">Ainda não preencheu o cadastro</span>}
                      </div>
                      {p.status_reason && <p className="mt-1 text-xs text-danger">Motivo: {p.status_reason}</p>}
                      <p className="mt-1 text-xs text-muted">Cadastro em {fmt(p.created_at, 'dd/MM/yyyy')}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    {p.status === 'pendente' ? (
                      <>
                        <Button size="sm" variant="ok" className="flex-1" onClick={() => setEditing(p)}>Liberar acesso</Button>
                        <Button size="sm" variant="secondary" className="flex-1" onClick={() => setRejecting(p)}>Recusar</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>Editar</Button>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </Page>
      <UserSheet profile={editing} currentMinistries={editing ? (editing.status === 'pendente' ? editing.requested_ministry_ids : q.data?.ministries.get(editing.id) ?? []) : []} onClose={() => setEditing(null)} />
      <ReasonSheet open={!!rejecting} onClose={() => setRejecting(null)} title="Recusar cadastro" confirmLabel="Recusar" onConfirm={(r) => reject(rejecting!, r)} />
    </>
  )
}

function UserSheet({ profile, currentMinistries, onClose }: { profile: Profile | null; currentMinistries: string[]; onClose: () => void }) {
  const refs = useRefs()
  const { isMaster, session } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()
  const [role, setRole] = useState('lider')
  const [title, setTitle] = useState('Líder')
  const [status, setStatus] = useState('ativo')
  const [mins, setMins] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!profile) return
    setRole(profile.role)
    setTitle(profile.title)
    setStatus(profile.status === 'pendente' ? 'ativo' : profile.status)
    setMins(currentMinistries)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id])

  if (!profile) return null
  const save = async () => {
    setBusy(true)
    try {
      await rpc('admin_update_profile', { p_profile_id: profile.id, p_status: status, p_role: role, p_title: title, p_ministry_ids: mins, p_reason: status === 'inativo' ? 'Desativado por um admin' : null })
      toast(profile.status === 'pendente' ? 'Acesso liberado' : 'Usuário atualizado')
      await qc.invalidateQueries()
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={!!profile} onClose={onClose} title={profile.full_name || profile.email}
      footer={<Button block size="lg" loading={busy} onClick={save}>{profile.status === 'pendente' ? 'Liberar acesso' : 'Salvar'}</Button>}>
      <div className="space-y-4 pb-2">
        <div>
          <p className="mb-2 text-sm font-medium">Ministérios</p>
          <div className="flex flex-wrap gap-2">
            {(refs.data?.ministries ?? []).filter((m) => m.active).map((m) => (
              <Chip key={m.id} color={m.color} active={mins.includes(m.id)} onClick={() => setMins((x) => (x.includes(m.id) ? x.filter((i) => i !== m.id) : [...x, m.id]))}>{m.name}</Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Função">
            <Select value={title} onChange={(e) => setTitle(e.target.value)}><option>Líder</option><option>Coordenador</option><option>Secretária</option><option>Pastor(a)</option></Select>
          </Field>
          <Field label="Papel" hint={!isMaster ? 'Só o master altera papéis' : undefined}>
            <Select value={role} disabled={!isMaster} onChange={(e) => setRole(e.target.value)}>
              <option value="lider">Líder</option><option value="admin">Admin (aprova)</option><option value="master">Master</option>
            </Select>
          </Field>
        </div>
        {profile.status !== 'pendente' && profile.id !== session?.user.id && (
          <Field label="Acesso">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ativo">Ativo</option><option value="inativo">Desativado</option>
            </Select>
          </Field>
        )}
      </div>
    </Sheet>
  )
}
