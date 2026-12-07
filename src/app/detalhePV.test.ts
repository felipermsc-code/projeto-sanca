import { describe, expect, it } from 'vitest'
import { DwgReader } from '@node-projects/acad-ts'
import { detalharPV } from '../engine'
import { paraDwg } from './desenho'
import { desenharDetalhesPV } from './detalhePV'
import type { LinhaQuadroPV } from './quadroPV'

const linha = (nome: string, prof: number, dn: number, pontaSeca: boolean): LinhaQuadroPV => ({
  noId: nome,
  nome,
  sigla: 'PV',
  cotaTerreno: 100,
  cotaFundo: 100 - prof,
  profundidade: prof,
  queda: 0,
  limiteQueda: 0.7,
  tuboQueda: false,
  d: detalharPV(prof, dn, pontaSeca),
})

describe('folha de detalhes dos PVs', () => {
  it('Tipo 01 usa o detalhe do projetista e o DWG mantém hachuras e camadas', async () => {
    const w = desenharDetalhesPV([linha('1', 1.1, 150, true), linha('2', 2, 150, false)], { escala: 25, titulo: 'T' })
    const hach = w.entidades.filter((e) => e.t === 'hachura')
    expect(hach.length).toBe(24)
    expect(w.entidades.some((e) => e.t === 'texto' && e.s === 'POÇO DE VISITA - TIPO 1')).toBe(true)
    expect(w.camadas.has('HACH_CONCRETO')).toBe(true)
    // o modelo fica abaixo do título da folha
    const titulo = w.entidades.find((e) => e.t === 'texto' && e.s === 'T')!
    const topoModelo = Math.max(...hach.flatMap((e) => (e.t === 'hachura' ? e.aneis.flat().map((p) => p[1]) : [])))
    expect(topoModelo).toBeLessThan((titulo as { y: number }).y)

    const blob = await paraDwg(w)
    const doc = DwgReader.readFromStream(await blob.arrayBuffer(), () => {})
    const lidas = [...doc.entities!].filter((e) => String((e as { objectName?: string }).objectName) === 'HATCH') as unknown as { pattern: { name: string; lines: unknown[] } }[]
    expect(lidas.length).toBe(24)
    expect(lidas.some((h) => h.pattern.name === 'AR-CONC' && h.pattern.lines.length === 13)).toBe(true)
  })
})
