/**
 * Gera as Festas do Senhor (Lv 23) e Outras datas de um ano a partir do calendário judaico padrão (diáspora),
 * no mesmo formato usado na agenda de 2027. Usa a biblioteca @hebcal/core (carregada só quando necessário).
 */
import { addDays, type DateKey } from './dates'

export interface MarkInput {
  date: DateKey
  category: 'festa_senhor' | 'outra_data'
  name_pt: string | null
  name_he: string | null
  note: string | null
}

const EVE = 'Início ao pôr do sol'
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 }

function map(desc: string): Omit<MarkInput, 'date'> | null {
  const F = (pt: string, he: string, note: string | null = null) => ({ category: 'festa_senhor' as const, name_pt: pt, name_he: he, note })
  const O = (pt: string | null, he: string, note: string | null = null) => ({ category: 'outra_data' as const, name_pt: pt, name_he: he, note })
  let m: RegExpMatchArray | null
  switch (desc) {
    case 'Erev Pesach': return F('Páscoa', 'Pessach', EVE)
    case 'Pesach I': return F('Páscoa · Pães Ázimos', 'Pessach · Chag HaMatzot', '1º dia')
    case 'Pesach II': return F('Primícias · Pães Ázimos', 'Bikkurim · Chag HaMatzot', '2º dia')
    case 'Pesach VII': return F('Pães Ázimos', 'Chag HaMatzot', '7º dia')
    case 'Pesach VIII': return F('Pães Ázimos', 'Chag HaMatzot', '8º dia (diáspora) — término ao anoitecer')
    case 'Erev Shavuot': return F('Pentecostes', 'Shavuot', EVE)
    case 'Shavuot I': return F('Pentecostes', 'Shavuot')
    case 'Shavuot II': return F('Pentecostes', 'Shavuot', '2º dia (diáspora) — término ao anoitecer')
    case 'Erev Rosh Hashana': return F('Trombetas', 'Yom Teruá', EVE)
    case 'Rosh Hashana II': return F('Trombetas', 'Yom Teruá', '2º dia — término ao anoitecer')
    case 'Erev Yom Kippur': return F('Dia da Expiação', 'Yom Kippur', EVE)
    case 'Yom Kippur': return F('Dia da Expiação', 'Yom Kippur')
    case 'Erev Sukkot': return F('Tabernáculos', 'Sukkot', EVE)
    case 'Sukkot VII (Hoshana Raba)': return F('Tabernáculos', 'Sukkot', '7º dia (Hoshaná Rabá)')
    case 'Shmini Atzeret': return F('Oitavo Dia', 'Shemini Atzeret')
    case 'Tu BiShvat': return O(null, 'Tu BiShvat')
    case 'Erev Purim': return O(null, 'Purim', EVE)
    case 'Purim': return O(null, 'Purim')
    case 'Pesach Sheni': return O('Segunda Páscoa', 'Pessach Sheni')
    case 'Lag BaOmer': return O(null, 'Lag BaÔmer')
    case 'Tzom Tammuz': return O('Jejum de Tamuz', 'Tzom Tammuz')
    case "Erev Tish'a B'Av": return O('Jejum de 9 de Av', "Tish'a B'Av", EVE)
    case "Tish'a B'Av": return O('Jejum de 9 de Av', "Tish'a B'Av")
    case "Tu B'Av": return O(null, "Tu B'Av")
    case 'Tzom Gedaliah': return O('Jejum de Gedalias', 'Tzom Gedaliah')
    case 'Simchat Torah': return O('Alegria da Torá', 'Simchat Torah')
  }
  if (/^Rosh Hashana \d+$/.test(desc)) return F('Trombetas', 'Yom Teruá', '1º dia')
  if ((m = desc.match(/^Pesach (III|IV|V|VI) \(CH''M\)$/))) return F('Pães Ázimos', 'Chag HaMatzot', `${ROMAN[m[1]]}º dia`)
  if ((m = desc.match(/^Sukkot (I|II|III|IV|V|VI)( \(CH''M\))?$/))) return F('Tabernáculos', 'Sukkot', `${ROMAN[m[1]]}º dia`)
  if (desc.startsWith('Chanukah')) return O('Festa da Dedicação', 'Chanukah', desc === 'Chanukah: 1 Candle' ? EVE : null)
  return null
}

/** Datas menores que, na planilha original, também marcam a véspera */
const EVE_BEFORE = new Set(['Tu BiShvat', 'Pesach Sheni', 'Lag BaOmer', "Tu B'Av"])

export async function generateMarks(year: number): Promise<MarkInput[]> {
  const { HebrewCalendar } = await import('@hebcal/core')
  const events = HebrewCalendar.calendar({
    year, isHebrewYear: false, il: false, noModern: true, noRoshChodesh: true, noSpecialShabbat: true, noMinorFast: false,
  })
  const out: MarkInput[] = []
  for (const e of events) {
    const desc = e.getDesc()
    const mapped = map(desc)
    if (!mapped) continue
    const g = e.getDate().greg()
    const date = `${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}-${String(g.getDate()).padStart(2, '0')}`
    if (EVE_BEFORE.has(desc)) {
      const eve = addDays(date, -1)
      if (eve.startsWith(String(year))) out.push({ ...mapped, date: eve, note: EVE })
    }
    out.push({ ...mapped, date })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
