import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage, supabase, type Person } from '../lib/supabase'
import { Button, Field, Input, Select, Sheet, useToast } from './ui'

/** Escalar pregador/convidado num evento (usado no detalhe do evento e na escala) */
export function AddPersonSheet({ open, onClose, eventId, onDone }: { open: boolean; onClose: () => void; eventId: string; onDone: () => void }) {
  const toast = useToast()
  const people = useQuery({
    queryKey: ['people'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from('people').select('*').eq('active', true).order('name')
      if (error) throw error
      return data as Person[]
    },
  })
  const [personId, setPersonId] = useState('')
  const [newName, setNewName] = useState('')
  const [newChurch, setNewChurch] = useState('')
  const [role, setRole] = useState<'Pregador' | 'Ministração' | 'Convidado'>('Pregador')
  const [confirmed, setConfirmed] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      let pid = personId
      if (pid === 'novo') {
        const { data, error } = await supabase.from('people')
          .insert({ name: newName.trim(), church: newChurch.trim() || null, kind: role === 'Pregador' ? 'pregador' : 'convidado' })
          .select('id').single()
        if (error) throw error
        pid = data.id
      }
      const { error } = await supabase.from('event_people').insert({ event_id: eventId, person_id: pid, role, confirmed, notes: notes.trim() || null })
      if (error) throw error
      toast('Adicionado à escala')
      setPersonId(''); setNewName(''); setNewChurch(''); setNotes(''); setConfirmed(false)
      onDone()
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Adicionar à escala"
      footer={<Button block size="lg" loading={busy} disabled={!personId || (personId === 'novo' && !newName.trim())} onClick={save}>Adicionar</Button>}>
      <div className="space-y-3 pb-2">
        <Field label="Pessoa">
          <Select value={personId} onChange={(e) => setPersonId(e.target.value)}>
            <option value="">Escolha…</option>
            <option value="novo">+ Cadastrar nova pessoa</option>
            {(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.church ? ` (${p.church})` : ''}</option>)}
          </Select>
        </Field>
        {personId === 'novo' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome"><Input value={newName} onChange={(e) => setNewName(e.target.value)} /></Field>
            <Field label="Igreja / ministério"><Input value={newChurch} onChange={(e) => setNewChurch(e.target.value)} /></Field>
          </div>
        )}
        <Field label="Função">
          <Select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option>Pregador</option><option>Ministração</option><option>Convidado</option>
          </Select>
        </Field>
        <Field label="Observação (opcional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: tema da ministração" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="size-4" /> Já confirmado</label>
      </div>
    </Sheet>
  )
}
