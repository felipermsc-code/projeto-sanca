import { describe, expect, it } from 'vitest'
import { alturaTuboQueda, detalharPV } from './pv'

describe('padrão de PV da CASAN', () => {
  it('balão pela profundidade', () => {
    expect(detalharPV(1.1, 150, true).balao).toBe(600) // ponta seca rasa: Tipo 01
    expect(detalharPV(1.1, 150, true).tipo).toBe(1)
    expect(detalharPV(1.1, 150, false).balao).toBe(800) // Tipo 01 só na ponta seca
    expect(detalharPV(2.5, 150, false)).toMatchObject({ balao: 800, tipo: 2, chamine: null, baseConcreto: 1500 })
    expect(detalharPV(3.2, 150, false)).toMatchObject({ balao: 1000, tipo: 3, chamine: 600, reducao: 'DN1000×DN600' })
    expect(detalharPV(4.3, 150, false)).toMatchObject({ balao: 1200, tipo: 4, tampao: 800, baseBrita: 1900 })
  })

  it('balão pelo diâmetro de saída quando ele exige mais', () => {
    expect(detalharPV(1.5, 400, false)).toMatchObject({ balao: 1000, criterio: 'diametro' })
    expect(detalharPV(1.5, 600, false)).toMatchObject({ balao: 1500, tipo: 5, material: 'aneis' })
    expect(detalharPV(1.5, 800, false)).toMatchObject({ balao: 1500, tipo: 6, material: 'alvenaria' })
    expect(detalharPV(1.5, 1000, false).especifico).toBe(true)
  })

  it('chaminé até 0,90 m e câmara com o restante', () => {
    const d = detalharPV(3.5, 150, false)
    expect(d.alturaChamine).toBeCloseTo(0.9, 9)
    expect(d.alturaBalao).toBeCloseTo(3.5 - 0.9 - 0.2, 9)
  })

  it('altura mínima do tubo de queda por DN', () => {
    expect(alturaTuboQueda(150)).toBe(0.7)
    expect(alturaTuboQueda(200)).toBe(0.85)
    expect(alturaTuboQueda(300)).toBe(1.25)
    expect(alturaTuboQueda(400)).toBe(1.65)
    expect(alturaTuboQueda(600)).toBe(1.65)
  })
})
