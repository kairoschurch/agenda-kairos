import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase, type Profile } from './supabase'

interface AuthState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  ministryIds: string[]
  isAdmin: boolean
  isMaster: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [ministryIds, setMinistryIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null)
      setMinistryIds([])
      return
    }
    const [{ data: p }, { data: pm }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('profile_ministries').select('ministry_id').eq('profile_id', s.user.id),
    ])
    setProfile(p ?? null)
    setMinistryIds((pm ?? []).map((r) => r.ministry_id))
  }, [])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      await load(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // evita chamar o Supabase dentro do callback (recomendação da biblioteca)
        setTimeout(() => {
          load(s).then(() => setLoading(false))
        }, 0)
      }
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [load])

  const refresh = useCallback(async () => {
    await load(session)
    await qc.invalidateQueries()
  }, [load, session, qc])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    qc.clear()
  }, [qc])

  const activeRole = profile?.status === 'ativo' ? profile.role : null
  const value: AuthState = {
    loading,
    session,
    profile,
    ministryIds,
    isAdmin: activeRole === 'admin' || activeRole === 'master',
    isMaster: activeRole === 'master',
    refresh,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora do AuthProvider')
  return ctx
}
