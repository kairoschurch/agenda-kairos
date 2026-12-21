import { describe, expect, it } from 'vitest'
import { generateMarks } from './feasts'

describe('Festas do Senhor e Outras datas', () => {
  it('2027 bate com a planilha (49 datas, 26 Festas do Senhor)', async () => {
    const m = await generateMarks(2027)
    expect(m.length).toBe(49)
    expect(m.filter((x) => x.category === 'festa_senhor').length).toBe(26)
    expect(m.find((x) => x.date === '2027-04-23')?.name_pt).toBe('Primícias · Pães Ázimos')
    expect(m.find((x) => x.date === '2027-10-22')?.note).toBe('7º dia (Hoshaná Rabá)')
    expect(m.find((x) => x.date === '2027-10-23')?.name_pt).toBe('Oitavo Dia')
    expect(m.find((x) => x.date === '2027-12-24')?.note).toBe('Início ao pôr do sol')
  })
  it('2028 gera as festas principais', async () => {
    const m = await generateMarks(2028)
    const names = new Set(m.filter((x) => x.category === 'festa_senhor').map((x) => x.name_pt))
    for (const n of ['Páscoa', 'Primícias · Pães Ázimos', 'Pentecostes', 'Trombetas', 'Dia da Expiação', 'Tabernáculos', 'Oitavo Dia']) expect(names.has(n)).toBe(true)
  })
})
