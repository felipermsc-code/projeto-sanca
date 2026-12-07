import { describe, expect, it } from 'vitest'
import { dimensionar } from './dimensionamento'
import { BANCO_PADRAO, completarCodigos, MATERIAIS_PADRAO, migrarBanco, PARAMETROS_PADRAO } from './padroes'
import { camadasVala, definirCodigoItem, escoramentoAutomatico, PREMISSAS_PADRAO, faixaEscavacao, faixaLargura, larguraVala, orcar, type BancoCustos } from './quantitativos'
import { recomendarEscoramento } from './escoramentoMos'
import type { No, Rede } from './tipos'

const no = (id: string, x: number, cota: number): No => ({
  id,
  nome: id,
  x,
  y: 0,
  cotaTerreno: cota,
  vazaoPontualInicio: 0,
  vazaoPontualFim: 0,
  tipo: 'PV',
})

describe('largura de vala (tabelas do manual)', () => {
  it('PVC DN150 sem escoramento até 2 m: 0,50 m; 2–4 m: 0,60 m', () => {
    expect(larguraVala('pvc', 150, 1.5, 'sem')).toBe(0.5)
    expect(larguraVala('pvc', 150, 3, 'sem')).toBe(0.6)
  })
  it('PVC DN100 usa a linha "50 a 150"', () => {
    expect(larguraVala('pvc', 100, 1, 'metalico')).toBe(0.85)
  })
  it('escoramento especial acima de 4 m recebe +0,20 m', () => {
    expect(larguraVala('pvc', 300, 5, 'especial')).toBeCloseTo(0.9 + 0.2, 9)
  })
  it('célula vazia usa a classe seguinte (concreto 2–4 m sem escoramento → descontínuo)', () => {
    expect(larguraVala('concreto', 400, 3, 'sem')).toBe(1.2)
  })
  it('cerâmico DN375 usa a linha "375 e 400"', () => {
    expect(larguraVala('ceramico', 375, 1, 'descontinuo')).toBe(1.05)
  })
})

describe('faixas SINAPI da escavação', () => {
  it('profundidade média: até 1,5 / 1,5–3 / 3–4,5 / 4,5–6 / acima de 6 m', () => {
    expect([1, 1.5, 1.51, 3, 3.2, 4.5, 5, 6, 7].map(faixaEscavacao)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4])
  })
  it('largura: menor que 0,8 / 0,8–1,5 / 1,5–2,5 m', () => {
    expect([0.65, 0.8, 1.2, 1.5, 1.8, 3].map(faixaLargura)).toEqual([0, 1, 1, 1, 2, 2])
  })
})

describe('escoramento automático', () => {
  it('escolhe pela profundidade máxima da vala', () => {
    expect(escoramentoAutomatico(BANCO_PADRAO, 1.0)!.id).toBe('sem')
    expect(escoramentoAutomatico(BANCO_PADRAO, 2.5)!.id).toBe('descontinuo')
    expect(escoramentoAutomatico(BANCO_PADRAO, 5)!.id).toBe('especial')
  })
})

describe('orçamento', () => {
  const rede: Rede = {
    nos: [no('1', 0, 100), no('2', 80, 99.2), no('3', 160, 98.5)],
    trechos: [
      { id: '1', nome: 'T1', noMontante: '1', noJusante: '2' },
      { id: '2', nome: 'T2', noMontante: '2', noJusante: '3', pavimentoId: 'paralelepipedo' },
    ],
  }
  const res = dimensionar(rede, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
  const o = orcar(rede, res, MATERIAIS_PADRAO, { ...BANCO_PADRAO, criterioVala: 'manual' })

  it('quantifica cada trecho', () => {
    expect(o.trechos).toHaveLength(2)
    for (const q of o.trechos) {
      expect(q.escavacao).toBeCloseTo(q.larguraVala * q.extensao * q.profValaMedia, 2)
      // a vala escavada é preenchida por camadas, tubo e estrutura do pavimento
      const k = q.extensaoReal / q.extensao
      const pr = PREMISSAS_PADRAO
      const pav = q.larguraVala * q.extensao * pr.espessuraPavimento
      const enchido = (q.leito + q.envoltoriaLateral + q.volumeTubo + q.envoltoriaSuperior) / k + q.reaterro + q.base + q.subBase + pav
      expect(enchido).toBeCloseTo(q.escavacao, 6)
      // critério manual sem sobrelargura informada: corte na largura da vala
      expect(q.areaPavimento).toBeCloseTo(q.larguraVala * q.extensao, 9)
    }
    expect(o.trechos[1].pavimentoId).toBe('paralelepipedo')
    expect(o.trechos[0].pavimentoId).toBe(BANCO_PADRAO.pavimentoPadraoId)
  })

  it('itens somam o custo direto e o BDI é aplicado', () => {
    const soma = o.itens.reduce((s, i) => s + i.total, 0)
    expect(o.custoDireto).toBeCloseTo(soma, 6)
    expect(o.total).toBeCloseTo(soma * (1 + BANCO_PADRAO.bdi / 100), 6)
  })

  it('tubulação totaliza a extensão real (inclinada) da rede', () => {
    const forn = o.itens.filter((i) => i.descricao.startsWith('Fornecimento de tubo'))
    expect(forn.reduce((s, i) => s + i.quantidade, 0)).toBeCloseTo(
      o.trechos.reduce((s, q) => s + q.extensaoReal, 0),
      9,
    )
    expect(forn.reduce((s, i) => s + i.quantidade, 0)).toBeCloseTo(160, 1)
  })

  it('PVs como no SINAPI: base + acréscimo além de 1,35 m + tampão', () => {
    const q = (pre: string) => o.itens.filter((i) => i.chave.startsWith(pre)).reduce((s, i) => s + i.quantidade, 0)
    const acresc = res.nos.reduce((s, n) => s + Math.max(0, n.profundidade - 1.35), 0)
    expect(q('pv-base|')).toBe(res.nos.length)
    expect(q('pv-tampao|')).toBe(res.nos.length)
    expect(q('pv-acresc|')).toBeCloseTo(acresc, 6)
    // PV e TQ pelo balão do padrão CASAN
    for (const n of res.nos.filter((x) => x.detalhe)) {
      const sigla = `PV-${n.detalhe!.balao}`
      const base = o.itens.find((i) => i.chave === `pv-base|${sigla}`)!
      expect(base.unidade).toBe('un')
      expect(base.codigo ?? '').toBe(BANCO_PADRAO.pvs.find((p) => p.sigla === sigla)!.codigoBase ?? '')
    }
  })

  it('extensão real do trecho inclui a inclinação do tubo', () => {
    for (const r of res.trechos) expect(r.extensaoReal).toBeCloseTo(Math.hypot(r.extensao, r.cotaColetorMontante - r.cotaColetorJusante), 9)
    expect(res.trechos.some((r) => r.extensaoReal > r.extensao)).toBe(true)
  })

  it('escavação: uma composição SINAPI por trecho pela profundidade média e largura', () => {
    const esc = o.itens.filter((i) => i.chave.startsWith('escavacao|'))
    expect(esc.reduce((s, i) => s + i.quantidade, 0)).toBeCloseTo(o.trechos.reduce((s, q) => s + q.escavacao, 0), 6)
    for (const q of o.trechos) {
      const it = esc.find((i) => i.chave === `escavacao|${q.faixaEscavacao}|${q.faixaLargura}`)!
      expect(it.observacao).toContain('profundidade média')
      expect(it.codigo).toBe(BANCO_PADRAO.escavacao[q.faixaEscavacao][q.faixaLargura].codigo ?? '')
    }
  })

  it('bota-fora em carga (m³) + transporte (m³×km) pela DMT', () => {
    const carga = o.itens.find((i) => i.chave === 'bota-fora')!
    const tr = o.itens.find((i) => i.chave === 'transporte')!
    expect(tr.quantidade).toBeCloseTo(carga.quantidade * 10, 6)
    expect(tr.unidade).toBe('m³×km')
    expect([carga.codigo, tr.codigo]).toEqual(['100977', '97914'])
    expect(tr.observacao).toContain('DMT de 10,00 km')
  })

  it('recomposição asfáltica em m³ e sem retirada à parte (102098 inclui a demolição)', () => {
    const rec = o.itens.find((i) => i.chave === 'pav-recomp|asfalto')!
    const area = o.trechos.filter((q) => q.pavimentoId === 'asfalto').reduce((s, q) => s + q.areaPavimento, 0)
    expect(area).toBeGreaterThan(0)
    expect(rec.unidade).toBe('m³')
    expect(rec.quantidade).toBeCloseTo(area * 0.05, 6)
    expect(rec.codigo).toBe('102098')
    expect(o.itens.some((i) => i.chave === 'pav-retirada|asfalto')).toBe(false)
    expect(rec.observacao).toContain('inclui a demolição')
  })

  it('custo por trecho soma ao custo direto dos itens (sem PVs)', () => {
    const semPv = o.itens.filter((i) => !i.grupo.startsWith('Poços')).reduce((s, i) => s + i.total, 0)
    expect(o.trechos.reduce((s, q) => s + q.custoDireto, 0)).toBeCloseTo(semPv, 4)
  })

  it('rede existente fica fora do orçamento', () => {
    const r2: Rede = { ...rede, trechos: rede.trechos.map((t) => (t.id === '2' ? { ...t, existente: true, diametroFixo: 150 } : t)) }
    const res2 = dimensionar(r2, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
    const o2 = orcar(r2, res2, MATERIAIS_PADRAO, BANCO_PADRAO)
    expect(o2.trechos.map((q) => q.trechoId)).toEqual(['1'])
    const forn = o2.itens.filter((i) => i.descricao.startsWith('Fornecimento de tubo'))
    expect(forn.reduce((s, i) => s + i.quantidade, 0)).toBeCloseTo(80, 1)
  })

  it('avisa tubo sem preço no banco', () => {
    const o3 = orcar(rede, res, MATERIAIS_PADRAO, { ...BANCO_PADRAO, tubos: [] })
    expect(o3.avisos[0]).toContain('Sem preço')
  })

  it('código SINAPI de cada item vem do banco e pode ser gravado pela planilha', () => {
    let b = BANCO_PADRAO
    for (const i of o.itens) b = definirCodigoItem(b, i.chave, `C-${i.chave}`)
    const o5 = orcar(rede, res, MATERIAIS_PADRAO, { ...b, criterioVala: 'manual' })
    for (const i of o5.itens) {
      // envoltória lateral e superior compartilham o mesmo serviço do banco
      const esperado = i.chave === 'envoltoria-lateral' ? 'C-envoltoria-superior' : `C-${i.chave}`
      expect(i.codigo).toBe(esperado)
    }
    // códigos padrão do banco
    const cod = (chave: string) => o.itens.find((i) => i.chave === chave)?.codigo
    expect(cod('tubo-forn|pvc|150')).toBe('41936')
    expect(cod('tubo-assent|pvc|150')).toBe('90734')
    expect(cod('reaterro')).toBe('93378')
  })

  it('completa só os códigos vazios de um banco salvo', () => {
    const salvo = {
      ...BANCO_PADRAO,
      codigoReaterro: '11111',
      tubos: BANCO_PADRAO.tubos.map((t) => ({ ...t, codigoFornecimento: null, codigoAssentamento: null })),
      servicos: { ...BANCO_PADRAO.servicos, base: { preco: 1 } },
    }
    const b = completarCodigos(salvo)
    expect(b.codigoReaterro).toBe('11111')
    expect(b.tubos.find((t) => t.materialId === 'pvc' && t.diametro === 200)?.codigoAssentamento).toBe('90735')
    expect(b.servicos.base).toEqual({ preco: 1, codigo: '101849' })
  })

  it('converte banco de versão anterior para o modelo SINAPI', () => {
    const antigo = {
      ...BANCO_PADRAO,
      escavacao: [50, 60, 70, 90],
      pvs: [
        { sigla: 'PV', descricao: 'Poço de visita', custoPorMetro: 1500 },
        { sigla: 'XX', descricao: 'Especial', custoPorMetro: 777, codigo: '123' },
      ],
      pavimentos: [
        { id: 'asfalto', nome: 'Asfáltico', retirada: 25, recomposicao: 110 },
        { id: 'concreto', nome: 'Concreto', retirada: 35, recomposicao: 150 },
      ],
    } as unknown as BancoCustos
    const b = migrarBanco(antigo)
    expect(b.escavacao).toHaveLength(5)
    expect(b.escavacao.map((l) => l[0].preco)).toEqual([50, 50, 60, 70, 90])
    expect(b.pvs[0]).toMatchObject({ profBase: 1.35, codigoBase: '98410', codigoTampao: '6240' })
    expect(b.pvs[1]).toMatchObject({ profBase: 0, custoBase: 0, custoAcrescimo: 777, codigoAcrescimo: '123' })
    expect(b.pavimentos[0]).toMatchObject({ unidadeRecomposicao: 'm3', recomposicaoIncluiRetirada: true, recomposicao: 2200 })
    expect(b.pavimentos[1].unidadeRecomposicao).toBeUndefined()
    expect(completarCodigos(antigo).pavimentos[0].codigoRecomposicao).toBe('102098')
  })

  it('troca o código antigo da blindagem pelo da tabela SINAPI de referência', () => {
    const salvo = { ...BANCO_PADRAO, escoramentos: BANCO_PADRAO.escoramentos.map((e) => (e.id === 'blindagem-leve' ? { ...e, codigo: '101596' } : e)) }
    expect(completarCodigos(salvo).escoramentos.find((e) => e.id === 'blindagem-leve')?.codigo).toBe('101602')
  })

  it('sobrelargura informada nas premissas define o corte do pavimento', () => {
    const b = { ...BANCO_PADRAO, premissas: { ...PREMISSAS_PADRAO, sobrelarguraPavimento: 0.2, fracaoPavimentada: 0.5 } }
    const o4 = orcar(rede, res, MATERIAIS_PADRAO, b, 0.05)
    for (const q of o4.trechos) expect(q.areaPavimento).toBeCloseTo((q.larguraVala + 0.4) * q.extensao * 0.5, 9)
    expect(o4.itens.some((i) => i.descricao.startsWith('Leito de assentamento') && i.observacao.includes('e = 5 cm'))).toBe(true)
  })
})

describe('camadas do reaterro (NBR 17015)', () => {
  const pr = PREMISSAS_PADRAO
  // vala de 10 m, 0,60 m de largura e 1,50 m de profundidade, PVC DN 150, leito de 5 cm
  const c = camadasVala(10, 0, 0.6, 1.5, 1.5, 150, 0.05, pr, true)
  const tubo = (Math.PI * 0.15 ** 2 * 10) / 4

  it('leito, envoltórias, base e reaterro final', () => {
    expect(c.leito).toBeCloseTo(0.6 * 0.05 * 10, 9)
    expect(c.volumeTubo).toBeCloseTo(tubo, 9)
    expect(c.envoltoriaLateral).toBeCloseTo(0.6 * 0.15 * 10 - tubo, 9)
    expect(c.envoltoriaSuperior).toBeCloseTo(0.6 * 0.3 * 10, 9)
    expect(c.base).toBeCloseTo(0.6 * 0.05 * 10, 9)
    expect(c.subBase).toBe(0)
    // 1,50 − leito 0,05 − tubo 0,15 − envoltória 0,30 − base 0,05 − pavimento 0,05
    expect(c.reaterro).toBeCloseTo(0.6 * 0.9 * 10, 9)
  })

  it('materiais importados e bota-fora empolado', () => {
    expect(c.materialSelecionado).toBeCloseTo(c.leito + c.envoltoriaLateral + c.envoltoriaSuperior, 9)
    expect(c.materialReaterro).toBe(0)
    expect(c.botaFora).toBeCloseTo((9 - c.reaterro) * 1.2, 9)
    const sem = camadasVala(10, 0, 0.6, 1.5, 1.5, 150, 0.05, { ...pr, reaproveitamentoReaterro: 0 }, true)
    expect(sem.materialReaterro).toBeCloseTo(sem.reaterro, 9)
    expect(sem.botaFora).toBeCloseTo(9 * 1.2, 9)
  })

  it('vala rasa: a estrutura do pavimento corta a envoltória superior', () => {
    const r = camadasVala(10, 0, 0.6, 0.4, 0.4, 150, 0.05, pr, true)
    expect(r.envoltoriaSuperior).toBeCloseTo(0.6 * 0.1 * 10, 9)
    expect(r.reaterro).toBe(0)
  })

  it('sem pavimento não há base e o espaço vira reaterro', () => {
    const r = camadasVala(10, 0, 0.6, 1.5, 1.5, 150, 0.05, pr, false)
    expect(r.base).toBe(0)
    expect(r.reaterro).toBeCloseTo(0.6 * 1.0 * 10, 9)
  })

  it('tubo, leito e envoltória usam o comprimento inclinado', () => {
    const r = camadasVala(10, 1, 0.6, 1.5, 1.5, 150, 0.05, pr, true)
    expect(r.extensaoReal).toBeCloseTo(Math.hypot(10, 1), 9)
    expect(r.leito).toBeCloseTo(0.6 * 0.05 * Math.hypot(10, 1), 9)
  })
})

describe('PV existente', () => {
  const nos = [no('1', 0, 100), no('2', 60, 99), { ...no('3', 120, 98), existente: true, cotaFundoFixa: 96.5 }]
  const rede: Rede = {
    nos,
    trechos: [
      { id: 'a', nome: 'a', noMontante: '1', noJusante: '2' },
      { id: 'b', nome: 'b', noMontante: '2', noJusante: '3' },
    ],
  }
  const res = dimensionar(rede, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
  it('entra no cálculo pela cota de fundo informada e sai do orçamento', () => {
    const n3 = res.nos.find((n) => n.noId === '3')!
    expect(n3.existente).toBe(true)
    expect(n3.cotaFundo).toBeLessThanOrEqual(96.5 + 1e-9)
    const o = orcar(rede, res, MATERIAIS_PADRAO, BANCO_PADRAO)
    const pvs = o.itens.filter((i) => i.chave.startsWith('pv-base|')).reduce((s, i) => s + i.quantidade, 0)
    expect(pvs).toBe(2)
    // os trechos que chegam ao PV existente continuam orçados
    expect(o.itens.some((i) => i.chave.startsWith('tubo'))).toBe(true)
  })
  it('avisa quando falta a cota de fundo medida', () => {
    const r2 = dimensionar({ ...rede, nos: [nos[0], nos[1], { ...nos[2], cotaFundoFixa: null }] }, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
    expect(r2.observacoes.some((o) => /existente sem cota de fundo/.test(o.mensagem))).toBe(true)
  })
})

describe('escoramento do orçamento = o da planta de escavação (MOS 05)', () => {
  // terreno subindo: o 2º trecho fica fundo (vala > 3 m)
  const rede: Rede = {
    nos: [no('1', 0, 100), no('2', 80, 100.5), no('3', 160, 103)],
    trechos: [
      { id: '1', nome: 'T1', noMontante: '1', noJusante: '2' },
      { id: '2', nome: 'T2', noMontante: '2', noJusante: '3', tipoSolo: 'areia' },
    ],
  }
  const res = dimensionar(rede, PARAMETROS_PADRAO, MATERIAIS_PADRAO)
  const banco = { ...BANCO_PADRAO, criterioVala: 'nbr17015' as const, soloPadrao: 'argila' as const }
  const o = orcar(rede, res, MATERIAIS_PADRAO, banco)

  it('cada trecho recebe o tipo recomendado pelo manual', () => {
    o.trechos.forEach((q) => {
      const r = res.trechos.find((x) => x.trechoId === q.trechoId)!
      const hMax = Math.max(r.profundidadeValaMontante, r.profundidadeValaJusante)
      const solo = rede.trechos.find((t) => t.id === q.trechoId)!.tipoSolo ?? 'argila'
      expect(q.escoramentoId).toBe(recomendarEscoramento(hMax, solo, 0).principal.id)
    })
    expect(o.trechos.map((q) => q.escoramentoId)).not.toContain('pontalete')
  })

  it('uma composição SINAPI por faixa de profundidade média e largura', () => {
    const itens = o.itens.filter((i) => i.chave.startsWith('escoramento|') && i.quantidade > 0)
    expect(itens.length).toBeGreaterThan(0)
    for (const it of itens) {
      const [, id, fi, fj] = it.chave.split('|')
      const e = banco.escoramentos.find((x) => x.id === id)!
      if (e.codigos) expect(it.codigo).toBe(e.codigos[Number(fi)][Number(fj)])
      const ts = o.trechos.filter((q) => q.escoramentoId === id && (!e.codigos || (q.faixaEscoramento[0] === Number(fi) && q.faixaEscoramento[1] === Number(fj))))
      expect(it.quantidade).toBeCloseTo(ts.reduce((s, q) => s + q.areaEscoramento, 0), 9)
    }
  })

  it('família de códigos: base + 2·faixa + largura', () => {
    const e = BANCO_PADRAO.escoramentos.find((x) => x.id === 'continuo-madeira')!
    expect(e.codigos).toEqual([['101582', '101583'], ['101584', '101585'], ['101586', '101587']])
    const b = definirCodigoItem(BANCO_PADRAO, 'escoramento|continuo-madeira|1|0', '999')
    expect(b.escoramentos.find((x) => x.id === 'continuo-madeira')!.codigos![1]).toEqual(['999', '101585'])
  })

  it('banco antigo recebe os tipos do manual e os códigos por faixa', () => {
    const antigo = { ...BANCO_PADRAO, escoramentos: BANCO_PADRAO.escoramentos.slice(0, 9).map(({ codigos: _, ...e }) => e) } as BancoCustos
    const b = migrarBanco(antigo)
    expect(b.escoramentos.map((e) => e.id)).toEqual(BANCO_PADRAO.escoramentos.map((e) => e.id))
    expect(b.escoramentos.find((e) => e.id === 'pontalete')!.codigos![0][0]).toBe('101570')
  })
})
