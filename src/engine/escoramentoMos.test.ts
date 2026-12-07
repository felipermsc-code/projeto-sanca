import { describe, expect, it } from 'vitest'
import { ESCORAMENTOS_MOS, escoramentoMos, recomendarEscoramento } from './escoramentoMos'

const rec = (h: number, solo: 'argila' | 'silte' | 'areia', l = 0.8) => recomendarEscoramento(h, solo, l)

describe('escoramento – MOS Módulo 05', () => {
  it('base com os 8 tipos do manual e seus limites', () => {
    expect(ESCORAMENTOS_MOS.filter((e) => e.id !== 'sem').map((e) => e.item)).toEqual(['050101', '050102', '050103', '050201', '050202', '050203', '050301', '0504'])
    expect(escoramentoMos('chapa-metalica').profMax).toBe(2)
    expect(escoramentoMos('caixa').profMax).toBe(4.5)
    expect(escoramentoMos('caixa').emViaPublica).toBe(false)
  })
  it('até 1,25 m dispensa, salvo em areia', () => {
    expect(rec(1.1, 'argila').principal.id).toBe('sem')
    expect(rec(1.1, 'areia').principal.id).toBe('pontalete-madeira')
  })
  it('1,25–2,00 m: pontalete em argila, descontínuo em silte, chapa contínua em areia', () => {
    expect(rec(1.6, 'argila').principal.id).toBe('pontalete-madeira')
    expect(rec(1.6, 'silte').principal.id).toBe('descontinuo-madeira')
    expect(rec(1.6, 'areia').principal.id).toBe('chapa-metalica')
  })
  it('2–3 m: descontínuo em argila, contínuo de madeira sem coesão (chapa simples só até 2 m)', () => {
    expect(rec(2.5, 'argila').principal.id).toBe('descontinuo-madeira')
    const r = rec(2.5, 'areia')
    expect(r.principal.id).toBe('continuo-madeira')
    expect(r.alternativas.some((a) => a.e.id === 'chapa-metalica')).toBe(false)
  })
  it('3–4,5 m: chapa e perfis; caixa só como alternativa fora de via, item pela largura', () => {
    const r = rec(4, 'argila', 1.7)
    expect(r.principal.id).toBe('chapa-perfis')
    const cx = r.alternativas.find((a) => a.e.id === 'caixa')!
    expect(cx.quando).toMatch(/fora de via pública/)
    expect(cx.quando).toMatch(/050402/)
    expect(cx.quando).toMatch(/talude 1:1/)
  })
  it('acima de 4,5 m: hamburguês, sem caixa', () => {
    const r = rec(5.2, 'areia')
    expect(r.principal.id).toBe('hamburgues')
    expect(r.alternativas.some((a) => a.e.id === 'caixa')).toBe(false)
  })
})
