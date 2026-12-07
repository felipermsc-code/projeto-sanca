import { describe, expect, it } from 'vitest'
import { dimensionar, taxasLineares, vazaoMedia } from './dimensionamento'
import { MATERIAIS_PADRAO, PARAMETROS_PADRAO } from './padroes'
import type { No, ParametrosCalculo, Rede, Trecho } from './tipos'

const no = (id: string, x: number, y: number, cota: number | null, extra: Partial<No> = {}): No => ({
  id,
  nome: id,
  x,
  y,
  cotaTerreno: cota,
  vazaoPontualInicio: 0,
  vazaoPontualFim: 0,
  tipo: 'PV',
  ...extra,
})
const tr = (id: string, a: string, b: string, extra: Partial<Trecho> = {}): Trecho => ({
  id,
  nome: id,
  noMontante: a,
  noJusante: b,
  ...extra,
})

const p: ParametrosCalculo = { ...PARAMETROS_PADRAO }

/** Rede em árvore: dois ramos (A e B) que se juntam e seguem até o exutório. */
function redeRamificada(): Rede {
  return {
    nos: [
      no('A1', 0, 300, 105),
      no('A2', 0, 220, 104.2),
      no('B1', 50, 220, 104.6),
      no('J', 0, 140, 103.5),
      no('C1', 0, 60, 103.0),
      no('C2', 0, 0, 102.8),
    ],
    trechos: [
      tr('T1', 'A1', 'A2'),
      tr('T2', 'A2', 'J'),
      tr('T3', 'B1', 'A2'),
      tr('T4', 'J', 'C1'),
      tr('T5', 'C1', 'C2'),
    ],
  }
}

describe('vazões', () => {
  it('vazão média e taxas lineares', () => {
    expect(vazaoMedia(p.fim)).toBeCloseTo((0.8 * 2500 * 200) / 86400, 10)
    const tx = taxasLineares(p, 2000)
    expect(tx.inicio).toBeCloseTo((1.5 * vazaoMedia(p.inicio)) / 2, 10)
    expect(tx.fim).toBeCloseTo((1.2 * 1.5 * vazaoMedia(p.fim)) / 2, 10)
  })

  it('balanço de massa: vazão no exutório = soma das contribuições', () => {
    const r = dimensionar(redeRamificada(), p, MATERIAIS_PADRAO)
    const ex = r.trechos.find((t) => t.trechoId === 'T5')!
    const somaFim = r.trechos.reduce((s, t) => s + t.vazaoTrechoFim, 0)
    expect(ex.vazaoJusanteFim).toBeCloseTo(somaFim, 8)
    expect(somaFim).toBeCloseTo(1.2 * 1.5 * vazaoMedia(p.fim), 8)
  })
})

describe('dimensionamento', () => {
  const r = dimensionar(redeRamificada(), p, MATERIAIS_PADRAO)
  const porId = new Map(r.trechos.map((t) => [t.trechoId, t]))

  it('calcula todos os trechos sem erros', () => {
    expect(r.trechos).toHaveLength(5)
    expect(r.observacoes.filter((o) => o.nivel === 'erro')).toEqual([])
  })

  it('atende aos critérios da NBR 9649 em todos os trechos', () => {
    for (const t of r.trechos) {
      expect(t.diametro).toBeGreaterThanOrEqual(p.diametroMinimo)
      expect(t.recobrimentoMontante).toBeGreaterThanOrEqual(p.recobrimentoMinimo - 1e-6)
      expect(t.recobrimentoJusante).toBeGreaterThanOrEqual(p.recobrimentoMinimo - 1e-6)
      expect(t.declividade).toBeGreaterThanOrEqual(t.declividadeMinima - 1e-9)
      expect(t.tensaoTrativaInicio!).toBeGreaterThanOrEqual(p.tensaoTrativaMinima - 1e-3)
      expect(t.laminaFim!).toBeLessThanOrEqual(p.laminaMaxima)
      expect(t.velocidadeFim!).toBeLessThanOrEqual(p.velocidadeMaxima + 1e-6)
    }
  })

  it('o tubo de saída nunca fica acima dos que chegam', () => {
    const t2 = porId.get('T2')!
    for (const id of ['T1', 'T3']) {
      const c = porId.get(id)!
      expect(t2.cotaColetorMontante).toBeLessThanOrEqual(c.cotaColetorJusante + 1e-9)
      // concordância pela geratriz superior
      expect(t2.cotaColetorMontante + t2.diametro / 1000).toBeLessThanOrEqual(
        c.cotaColetorJusante + c.diametro / 1000 + 1e-9,
      )
    }
  })

  it('diâmetros não diminuem para jusante', () => {
    expect(porId.get('T4')!.diametro).toBeGreaterThanOrEqual(porId.get('T2')!.diametro)
    expect(porId.get('T5')!.diametro).toBeGreaterThanOrEqual(porId.get('T4')!.diametro)
  })

  it('numera o caminho mais longo como coletor 1', () => {
    expect(porId.get('T1')!.coletor).toBe(1)
    expect(porId.get('T5')!.coletor).toBe(1)
    expect(porId.get('T3')!.coletor).toBe(2)
  })

  it('pontas secas são PV pelo padrão CASAN (Tipo 01 até 1,20 m)', () => {
    const a1 = r.nos.find((n) => n.noId === 'A1')!
    expect(a1.tipoSugerido).toBe('PV')
    expect(a1.detalhe!.tipo).toBe(a1.profundidade <= 1.2 ? 1 : 2)
    expect(r.nos.find((n) => n.noId === 'J')!.tipoSugerido).toBe('PV')
  })
})

describe('casos especiais', () => {
  it('terreno plano aprofunda a rede pela declividade mínima', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 90, 0, 100), no('3', 180, 0, 100)],
      trechos: [tr('T1', '1', '2'), tr('T2', '2', '3')],
    }
    const r = dimensionar(rede, p, MATERIAIS_PADRAO)
    const [t1, t2] = r.trechos
    expect(t1.declividade).toBeCloseTo(t1.declividadeMinima, 9)
    expect(t2.profundidadeJusante).toBeGreaterThan(t1.profundidadeJusante)
  })

  it('terreno íngreme limita a velocidade com degrau no PV', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 150), no('2', 80, 0, 140), no('3', 160, 0, 100)],
      trechos: [tr('T1', '1', '2'), tr('T2', '2', '3')],
    }
    const pv = { ...p, velocidadeMaxima: 3.0 }
    const r = dimensionar(rede, pv, MATERIAIS_PADRAO)
    const t2 = r.trechos.find((t) => t.trechoId === 'T2')!
    expect(t2.velocidadeFim!).toBeLessThanOrEqual(3.0 + 1e-3)
    expect(t2.degrauMontante).toBeGreaterThan(pv.degrauMaximo)
    expect(r.nos.find((n) => n.noId === '2')!.tipoSugerido).toBe('TQ')
  })

  it('aumenta o diâmetro quando a lâmina passa de 0,75', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100, { vazaoPontualInicio: 20, vazaoPontualFim: 40 }), no('2', 80, 0, 99.6)],
      trechos: [tr('T1', '1', '2')],
    }
    const r = dimensionar(rede, p, MATERIAIS_PADRAO)
    const t = r.trechos[0]
    expect(t.diametro).toBeGreaterThan(150)
    expect(t.laminaFim!).toBeLessThanOrEqual(0.75)
  })

  it('verificação: respeita diâmetro e cotas fixados e avisa se não atendem', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 80, 0, 100)],
      trechos: [tr('T1', '1', '2', { diametroFixo: 150, cotaMontanteFixa: 98.5, cotaJusanteFixa: 98.26 })],
    }
    const r = dimensionar(rede, p, MATERIAIS_PADRAO)
    const t = r.trechos[0]
    expect(t.diametro).toBe(150)
    expect(t.cotaColetorJusante).toBe(98.26)
    expect(r.observacoes.some((o) => o.mensagem.includes('lâmina final'))).toBe(true)
    expect(r.observacoes.some((o) => o.mensagem.includes('não atende'))).toBe(true)
  })

  it('avisa trecho maior que a distância máxima entre PVs', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 130, 0, 99)],
      trechos: [tr('T1', '1', '2')],
    }
    const r = dimensionar(rede, p, MATERIAIS_PADRAO)
    expect(r.observacoes.some((o) => o.mensagem.includes('distância máxima'))).toBe(true)
  })

  it('detecta erros de topologia', () => {
    const ciclo: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 50, 0, 99), no('3', 50, 50, 98)],
      trechos: [tr('T1', '1', '2'), tr('T2', '2', '3'), tr('T3', '3', '1')],
    }
    expect(dimensionar(ciclo, p, MATERIAIS_PADRAO).status).toBe('erro')
  })

  it('derivação: divide a vazão igualmente ou pelas frações informadas', () => {
    const base = (f2?: number): Rede => ({
      nos: [no('0', -80, 0, 101, { vazaoPontualInicio: 10, vazaoPontualFim: 20 }), no('1', 0, 0, 100), no('2', 80, 0, 99), no('3', 0, 80, 99)],
      trechos: [tr('T0', '0', '1'), tr('T1', '1', '2'), tr('T2', '1', '3', { fracaoDerivacao: f2 ?? null })],
    })
    const igual = dimensionar(base(), p, MATERIAIS_PADRAO)
    const r = (res: typeof igual, id: string) => res.trechos.find((t) => t.trechoId === id)!
    const chegaFim = r(igual, 'T0').vazaoJusanteFim
    expect(r(igual, 'T1').vazaoMontanteFim).toBeCloseTo(chegaFim / 2, 9)
    expect(r(igual, 'T2').vazaoMontanteFim).toBeCloseTo(chegaFim / 2, 9)
    const setenta = dimensionar(base(0.7), p, MATERIAIS_PADRAO)
    expect(r(setenta, 'T2').vazaoMontanteFim).toBeCloseTo(chegaFim * 0.7, 9)
    expect(r(setenta, 'T1').vazaoMontanteFim).toBeCloseTo(chegaFim * 0.3, 9)
    expect(setenta.observacoes.filter((o) => o.nivel === 'erro')).toEqual([])
  })

  it('cota de fundo fixa do nó: saída nessa cota; chegada calculada com degrau', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 80, 0, 99.5, { cotaFundoFixa: 97.9 }), no('3', 160, 0, 99, { cotaFundoFixa: 97.2 })],
      trechos: [tr('T1', '1', '2'), tr('T2', '2', '3')],
    }
    const res = dimensionar(rede, p, MATERIAIS_PADRAO)
    const t1 = res.trechos.find((t) => t.trechoId === 'T1')!
    const t2 = res.trechos.find((t) => t.trechoId === 'T2')!
    expect(t2.cotaColetorMontante).toBeCloseTo(97.9, 9)
    expect(t1.cotaColetorJusante).toBeGreaterThanOrEqual(97.9 - 1e-9)
    // a chegada no PV final NÃO acompanha o fundo: fica pela declividade mínima
    expect(t2.declividade).toBeCloseTo(t2.declividadeMinima, 9)
    expect(t2.cotaColetorJusante).toBeGreaterThan(97.2)
    const n3 = res.nos.find((n) => n.noId === '3')!
    expect(n3.cotaFundo).toBeCloseTo(97.2, 9)
    expect(n3.quedaMaxima).toBeCloseTo(t2.cotaColetorJusante - 97.2, 9)
    expect(res.nos.find((n) => n.noId === '2')!.cotaFundo).toBeCloseTo(97.9, 9)
  })

  it('fundo fixado acima do tubo calculado: a chegada sobe até o fundo', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 80, 0, 99, { cotaFundoFixa: 98.4 })],
      trechos: [tr('T1', '1', '2')],
    }
    const res = dimensionar(rede, p, MATERIAIS_PADRAO)
    const t1 = res.trechos[0]
    expect(t1.cotaColetorJusante).toBeCloseTo(98.4, 9)
    expect(res.nos.find((n) => n.noId === '2')!.quedaMaxima).toBe(0)
  })

  it('trecho existente é marcado e avisa quando falta o diâmetro', () => {
    const rede: Rede = {
      nos: [no('1', 0, 0, 100), no('2', 60, 0, 99.4), no('3', 120, 0, 99)],
      trechos: [tr('T1', '1', '2'), tr('T2', '2', '3', { existente: true })],
    }
    const res = dimensionar(rede, p, MATERIAIS_PADRAO)
    expect(res.trechos.find((t) => t.trechoId === 'T2')!.existente).toBe(true)
    expect(res.nos.find((n) => n.noId === '3')!.existente).toBe(true)
    expect(res.nos.find((n) => n.noId === '2')!.existente).toBe(false)
    expect(res.observacoes.some((o) => o.mensagem.includes('existente sem diâmetro'))).toBe(true)
  })

  it('erro quando falta cota do terreno', () => {
    const rede: Rede = { nos: [no('1', 0, 0, null), no('2', 50, 0, 99)], trechos: [tr('T1', '1', '2')] }
    const r = dimensionar(rede, p, MATERIAIS_PADRAO)
    expect(r.status).toBe('erro')
    expect(r.observacoes[0].mensagem).toContain('cota do terreno')
  })
})
