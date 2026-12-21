import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Trash2, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MarkName } from '../components/domain'
import { Page, PageHeader } from '../components/Layout'
import { Button, Card, ConfirmSheet, Empty, ErrorBox, Field, Input, PageLoading, Section, Select, Sheet, useToast } from '../components/ui'
import { cap, MONTHS, todayKey, WEEKDAYS_ABBR } from '../lib/dates'
import { rpc } from '../lib/api'
import { errorMessage, supabase, type CalendarMark } from '../lib/supabase'

export function Marks() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const [year, setYear] = useState(Math.max(2027, Number(todayKey().slice(0, 4))))
  const [editing, setEditing] = useState<Partial<CalendarMark> | null>(null)
  const [generating, setGenerating] = useState(false)
  const [askReplace, setAskReplace] = useState(false)
  const q = useQuery({
    queryKey: ['marks-year', year],
    queryFn: async () => {
      const { data, error } = await supabase.from('calendar_marks').select('*').gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).order('date')
      if (error) throw error
      return data as CalendarMark[]
    },
  })
  const list = q.data ?? []
  const byMonth = new Map<number, CalendarMark[]>()
  for (const m of list) {
    const mm = Number(m.date.slice(5, 7))
    byMonth.set(mm, [...(byMonth.get(mm) ?? []), m])
  }

  const generate = async () => {
    setAskReplace(false)
    setGenerating(true)
    try {
      const { generateMarks } = await import('../lib/feasts')
      const rows = await generateMarks(year)
      const n = await rpc<number>('replace_year_marks', { p_year: year, p_rows: rows })
      toast(`${n} datas geradas para ${year}`)
      await qc.invalidateQueries()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <>
      <PageHeader title="Festas do Senhor e Outras datas" subtitle="Marcações informativas — não bloqueiam espaços"
        back={<button onClick={() => nav(-1)} className="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Voltar"><ArrowLeft className="size-5" /></button>} />
      <Page>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button onClick={() => setYear(year - 1)} className="flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Ano anterior"><ChevronLeft className="size-5" /></button>
            <span className="w-16 text-center font-display font-medium text-[22px]">{year}</span>
            <button onClick={() => setYear(year + 1)} className="flex size-11 items-center justify-center rounded-full hover:bg-surface-2" aria-label="Próximo ano"><ChevronRight className="size-5" /></button>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" loading={generating} onClick={() => (list.length ? setAskReplace(true) : generate())}><Wand2 className="size-4" />{list.length ? 'Regerar' : 'Gerar datas'}</Button>
            <Button size="sm" onClick={() => setEditing({ date: `${year}-01-01`, category: 'festa_senhor' })}><Plus className="size-4" />Nova</Button>
          </div>
        </div>
        {q.isLoading ? <PageLoading /> : q.error ? <ErrorBox error={q.error} /> : list.length === 0 ? (
          <Empty title={`Nenhuma data em ${year}`}>Use "Gerar datas" para preencher pelo calendário judaico padrão.</Empty>
        ) : (
          [...byMonth.entries()].map(([mm, items]) => (
            <Section key={mm} title={cap(MONTHS[mm - 1])}>
              <Card className="divide-y divide-line">
                {items.map((m) => (
                  <button key={m.id} type="button" onClick={() => setEditing(m)} className="flex w-full items-start gap-3 p-3 text-left">
                    <span className="w-9 shrink-0 text-center leading-tight">
                      <span className={`block text-base font-semibold ${m.category === 'festa_senhor' ? 'text-festa' : ''}`}>{m.date.slice(8, 10)}</span>
                      <span className="block text-xs text-muted">{WEEKDAYS_ABBR[new Date(m.date + 'T12:00:00').getDay()]}</span>
                    </span>
                    <span className="text-sm"><span className={m.category === 'festa_senhor' ? 'font-medium' : ''}><MarkName mark={m} /></span>{m.note && <span className="text-muted"> · {m.note}</span>}</span>
                  </button>
                ))}
              </Card>
            </Section>
          ))
        )}
      </Page>
      <ConfirmSheet open={askReplace} onClose={() => setAskReplace(false)} title={`Regerar as datas de ${year}?`}
          confirmLabel="Substituir datas" variant="danger" onConfirm={generate}>
          As {list.length} datas de {year} serão trocadas pelas do calendário padrão. Ajustes feitos à mão neste ano serão perdidos.
        </ConfirmSheet>
        <MarkSheet value={editing} onClose={() => setEditing(null)} />
    </>
  )
}

function MarkSheet({ value, onClose }: { value: Partial<CalendarMark> | null; onClose: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [f, setF] = useState<Partial<CalendarMark>>({})
  const [askDel, setAskDel] = useState(false)
  useEffect(() => { setF(value ?? {}); setAskDel(false) }, [value])
  if (!value) return null
  const save = async () => {
    const payload = { date: f.date!, category: f.category ?? 'festa_senhor', name_pt: f.name_pt?.trim() || null, name_he: f.name_he?.trim() || null, note: f.note?.trim() || null }
    const { error } = value.id ? await supabase.from('calendar_marks').update(payload).eq('id', value.id) : await supabase.from('calendar_marks').insert(payload)
    if (error) return toast(errorMessage(error), 'error')
    toast('Salvo')
    await qc.invalidateQueries()
    onClose()
  }
  const remove = async () => {
    const { error } = await supabase.from('calendar_marks').delete().eq('id', value.id!)
    if (error) return toast(errorMessage(error), 'error')
    toast('Excluída')
    await qc.invalidateQueries()
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={value.id ? 'Editar data' : 'Nova data'}
      footer={askDel ? (
        <div>
          <p className="mb-2 text-sm font-medium">Excluir esta data do calendário?</p>
          <div className="flex gap-2"><Button variant="secondary" block onClick={() => setAskDel(false)}>Voltar</Button><Button variant="danger" block onClick={remove}>Excluir</Button></div>
        </div>
      ) : (
        <div className="flex gap-2">{value.id && <Button variant="danger-outline" size="lg" onClick={() => setAskDel(true)} aria-label="Excluir data"><Trash2 className="size-4" /></Button>}<Button block size="lg" disabled={!f.date || !(f.name_pt?.trim() || f.name_he?.trim())} onClick={save}>Salvar</Button></div>
      )}>
      <div className="space-y-3 pb-2">
        <Field label="Data"><Input type="date" value={f.date ?? ''} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Tipo">
          <Select value={f.category ?? 'festa_senhor'} onChange={(e) => setF({ ...f, category: e.target.value })}>
            <option value="festa_senhor">Festa do Senhor (Lv 23)</option>
            <option value="outra_data">Outras datas</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Nome em português"><Input value={f.name_pt ?? ''} onChange={(e) => setF({ ...f, name_pt: e.target.value })} placeholder="Tabernáculos" /></Field>
          <Field label="Nome em hebraico"><Input value={f.name_he ?? ''} onChange={(e) => setF({ ...f, name_he: e.target.value })} placeholder="Sukkot" /></Field>
        </div>
        <Field label="Observação"><Input value={f.note ?? ''} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Início ao pôr do sol" /></Field>
      </div>
    </Sheet>
  )
}
