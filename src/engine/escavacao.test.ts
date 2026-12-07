import { describe, expect, it } from 'vitest'
import { dimensionar } from './dimensionamento'
import { distanciaBotaFora, escoramentoCorsan, escoramentoNbr, larguraCorsan, larguraNbr, larguraPavimentoNbr, planoEscavacao, valaPorCriterio } from './escavacao'
import { BANCO_PADRAO, MATERIAIS_PADRAO, PARAMETROS_PADRAO } from './padroes'
import { orcar } from './quantitativos'
import type { No, Rede } from './tipos'

describe('tabela de solos da CORSAN', () => {
  it('escoramento por profundidade e solo', () => {
    expect(escoramentoCorsan(1.2, 'areia')).toBe('sem')
    expect(escoramentoCorsan(1.5, 'argila')).toBe('sem')
    expect(escoramentoCorsan(1.5, 'areia')).toBe('blindagem-leve')
    expect(escoramentoCorsan(1.8, 'silte')).toBe('pontalete')
    expect(escoramentoCorsan(2.5, 'argila')).toBe('descontinuo')
    expect(escoramentoCorsan(2.5, 'areia')).toBe('continuo')
    expect(escoramentoCorsan(4.2, 'argila')).toBe('blindagem-pesada')
    expect(escoramentoCorsan(6.5, 'argila')).toBe('estaca-prancha')
  })
  it('larguras de vala e de pavimento (valores da tabela)', () => {
    expect(larguraCorsan(150, 1.0, 'sem')).toEqual({ vala: 0.55, pavimento: 0.95 })
    expect(larguraCorsan(100, 1.9, 'pontalete')).toEqual({ vala: 0.65, pavimento: 1.05 })
    expect(larguraCorsan(200, 2.5, 'continuo')).toEqual({ vala: 0.9, pavimento: 1.3 })
    expect(larguraCorsan(300, 3.5, 'blindagem-pesada')).toEqual({ vala: 1.2, pavimento: 1.8 })
    expect(larguraCorsan(300, 4.5, 'blindagem-pesada')).toEqual({ vala: 1.5, pavimento: 2.1 })
    expect(larguraCorsan(600, 1.0, 'sem')).toEqual({ vala: 1.05, pavimento: 1.65 })
    expect(larguraCorsan(1500, 7, 'estaca-prancha')).toEqual({ vala: 3.3, pavimento: 3.9 })
  })
  it('distância do material escavado: NBR 17015 max(h/2; 1 m) e CORSAN max(h; 1 m)', () => {
    expect(distanciaBotaFora(3.0, 'nbr17015')).toBeCloseTo(1.5, 9)
    expect(distanciaBotaFora(1.05, 'nbr17015')).toBe(1.0)
    expect(distanciaBotaFora(2.4, 'corsan')).toBeCloseTo(2.4, 9)
    expect(distanciaBotaFora(0.8, 'corsan')).toBe(1.0)
  })
})

describe('NBR 17015 – Tabela B.1 (esgoto)', () => {
  it('larguras por DN, cota de corte e escoramento', () => {
    expect(larguraNbr(150, 1.05, 'sem')).toBe(0.65)
    expect(larguraNbr(100, 3.0, 'continuo')).toBe(0.85)
    expect(larguraNbr(150, 5.0, 'especial')).toBe(1.35)
    expect(larguraNbr(200, 3.0, 'metalico')).toBe(1.75)
    expect(larguraNbr(300, 7.0, 'pontalete')).toBe(1.1)
    expect(larguraNbr(400, 2.5, 'descontinuo')).toBe(1.3)
    expect(larguraNbr(800, 4.5, 'metalico')).toBe(2.8)
    expect(larguraNbr(1000, 3.0, 'especial')).toBe(2.2)
  })
  it('metálico-madeira não tabelado usa o especial', () => {
    expect(larguraNbr(150, 7, 'metalico')).toBe(1.65)
    expect(larguraNbr(500, 1.5, 'metalico')).toBe(1.4)
  })
  it('escoramento exigido acima de 1,25 m', () => {
    expect(escoramentoNbr(1.25, 'areia')).toBe('sem')
    expect(escoramentoNbr(1.6, 'argila')).toBe('pontalete')
    expect(escoramentoNbr(1.6, 'areia')).toBe('continuo')
    expect(escoramentoNbr(2.5, 'argila')).toBe('descontinuo')
    expect(escoramentoNbr(4, 'silte')).toBe('especial')
    expect(escoramentoNbr(6.5, 'argila')).toBe('metalico')
  })
  it('remoção de pavimento: +0,15 m por lado na rua, +0,10 m no passeio', () => {
    expect(larguraPavimentoNbr(0.65, false)).toBe(0.95)
    expect(larguraPavimentoNbr(0.65, true)).toBe(0.85)
  })
})

describe('planta de escavação e orçamento com critério CORSAN', () => {
  const no = (id: string, x: number, cota: number): No => ({ id, nome: id, x, y: 0, cotaTerreno: cota, vazaoPontualInicio: 0, vazaoPontualFim: 0, tipo: 'PV' })
  const rede: Rede = {
    nos: [no('1', 0, 100), no('2', 80, 100), no('3', 160, 100)],
    trechos: [
      { id: '1', nome: 'T1', noMontante: '1', noJusante: '2' },
      { id: '2', nome: 'T2', noMontante: '2', noJusante: '3', tipoSolo: 'areia' },
    ],
  }
  const res = dimensionar(rede, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
  const plano = planoEscavacao(rede, res, { soloPadrao: 'argila', criterio: 'nbr17015', criterioVala: 'nbr17015' })
  const planoCorsan = planoEscavacao(rede, res, { soloPadrao: 'argila', criterio: 'corsan', criterioVala: 'corsan' })

  it('gera vala, escoramento e faixa livre por trecho', () => {
    expect(plano).toHaveLength(2)
    for (const v of plano) {
      expect(v.contorno).toHaveLength(5)
      // limite do material a (B/2 + d) do eixo, de cada lado
      expect(Math.abs(v.limiteEsq[0][1])).toBeCloseTo(v.larguraVala / 2 + v.distanciaBotaFora, 9)
      expect(Math.abs(v.limiteDir[0][1])).toBeCloseTo(v.larguraVala / 2 + v.distanciaBotaFora, 9)
      expect(v.distanciaBotaFora).toBeCloseTo(Math.max(v.profMax / 2, 1), 9)
    }
    expect(plano[1].solo).toBe('areia')
  })

  it('orçamento usa a mesma vala da planta (NBR 17015 e CORSAN)', () => {
    for (const [crit, pl] of [['nbr17015', plano], ['corsan', planoCorsan]] as const) {
      const o = orcar(rede, res, MATERIAIS_PADRAO, { ...BANCO_PADRAO, criterioVala: crit })
      o.trechos.forEach((q, i) => {
        expect(q.larguraVala).toBe(pl[i].larguraVala)
        expect(q.areaPavimento).toBeCloseTo(pl[i].larguraPavimento * q.extensao, 9)
        expect(q.escoramentoId).toBe(pl[i].escoramento)
      })
    }
  })
})

describe('escoramento pelo Manual de Obras de Saneamento (critério NBR 17015)', () => {
  it('tipo do MOS 05 e largura pela coluna equivalente da NBR 17015', () => {
    expect(valaPorCriterio('nbr17015', 150, 1.6, 'argila', false).escoramento).toBe('pontalete-madeira')
    expect(valaPorCriterio('nbr17015', 150, 1.6, 'areia', false).escoramento).toBe('chapa-metalica')
    expect(valaPorCriterio('nbr17015', 150, 2.5, 'argila', false).escoramento).toBe('descontinuo-madeira')
    expect(valaPorCriterio('nbr17015', 150, 4, 'silte', false).escoramento).toBe('chapa-perfis')
    expect(valaPorCriterio('nbr17015', 150, 5, 'argila', false).escoramento).toBe('hamburgues')
    expect(valaPorCriterio('nbr17015', 150, 2.5, 'areia', false).vala).toBe(larguraNbr(150, 2.5, 'continuo'))
    expect(valaPorCriterio('nbr17015', 150, 4, 'argila', false).vala).toBe(larguraNbr(150, 4, 'especial'))
  })
})
