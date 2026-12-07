/**
 * Folha de detalhes dos PVs: corte esquemático de cada tipo do padrão CASAN
 * usado no projeto (um corte por tipo/balão), cotado com as medidas do
 * quadro de PVs. Desenhado em metros, na escala de impressão escolhida.
 */
import { CHAMINE_MAX, FUNDACAO_PV, LAJE_REDUCAO, NOME_MATERIAL_BALAO, TUBO_QUEDA_CASAN, type DetalhePV } from '../engine'
import { Desenho, larguraTexto, type ModeloDesenho, type Pt } from './desenho'
import modeloTipo01 from './detalhes/pvTipo01.json'
import type { LinhaQuadroPV } from './quadroPV'

const br = (v: number, c = 2) => v.toFixed(c).replace('.', ',')

/**
 * Detalhes típicos desenhados pelo projetista no AutoCAD (convertidos por
 * `scripts/detalhe-dwg-para-json.mjs`, em metros, eixo do PV em x = 0 e
 * pavimento em y = 0). Substituem o corte esquemático do tipo.
 */
const tipo01 = modeloTipo01 as unknown as ModeloDesenho

/** Mesmo desenho com outros textos (troca exata do texto inteiro). */
function variante(m: ModeloDesenho, trocas: Record<string, string>): ModeloDesenho {
  return { ...m, entidades: m.entidades.map((e) => (e.t === 'texto' && trocas[e.s] != null ? { ...e, s: trocas[e.s] } : e)) }
}

type Ent = ModeloDesenho['entidades'][number]
const ysDe = (e: Ent): number[] =>
  e.t === 'linha' ? [e.y1, e.y2] : e.t === 'polilinha' ? e.pts.map((p) => p[1]) : e.t === 'hachura' ? e.aneis.flat().map((p) => p[1]) : e.t === 'solido' ? [e.a[1], e.b[1], e.d[1]] : [e.y]
const xsDe = (e: Ent): number[] =>
  e.t === 'linha' ? [e.x1, e.x2] : e.t === 'polilinha' ? e.pts.map((p) => p[0]) : e.t === 'hachura' ? e.aneis.flat().map((p) => p[0]) : e.t === 'solido' ? [e.a[0], e.b[0], e.d[0]] : [e.x]
/** aplica f(y) a todos os pontos da entidade */
function moverY(e: Ent, f: (y: number) => number): Ent {
  const P = ([x, y]: Pt): Pt => [x, f(y)]
  switch (e.t) {
    case 'linha':
      return { ...e, y1: f(e.y1), y2: f(e.y2) }
    case 'polilinha':
      return { ...e, pts: e.pts.map(P) }
    case 'hachura':
      return { ...e, aneis: e.aneis.map((a) => a.map(P)) }
    case 'solido':
      return { ...e, a: P(e.a), b: P(e.b), d: P(e.d) }
    default:
      return { ...e, y: f(e.y) }
  }
}

/**
 * Acrescenta ao corte mais um tubo igual ao da chaminé (topo da bolsa em
 * `topo`, ponta em `ponta`, passo `passo` entre bolsas), como no AutoCAD:
 * o que está todo abaixo da junta desce um passo; o que atravessa a junta
 * (linhas de cota) é esticado; o tubo e a chamada dele são copiados um passo abaixo.
 * A cota do tubo copiado recebe o texto `nomeCota`.
 */
function comMaisUmTubo(m: ModeloDesenho, op: { topo: number; ponta: number; passo: number; nomeCota: string; cotaTubo: string }): ModeloDesenho {
  const { topo, ponta, passo } = op
  const junta = topo - passo // topo da bolsa do tubo de baixo
  const eps = 0.005
  const desce = (y: number) => y - passo
  const out: Ent[] = []
  for (const e of m.entidades) {
    const ys = ysDe(e)
    const xs = xsDe(e)
    const y0 = Math.min(...ys)
    const y1 = Math.max(...ys)
    const tubo = (e.c === 'CONTORNO' || e.c.startsWith('HACH')) && Math.abs(y0 - ponta) < eps && Math.abs(y1 - topo) < eps
    // chamada do tubo (texto e linhas à esquerda do PV, na altura do tubo)
    const chamada = Math.max(...xs) < -0.36 && y0 > ponta + 0.1 && y1 < topo - 0.25 && e.c !== 'COTAS'
    if (tubo || chamada) {
      out.push(e, moverY(e, desce))
    } else if (y1 <= junta + eps) {
      out.push(moverY(e, desce))
      // traço de cota na junta da ponta do tubo de cima: fica também no lugar (cotas encadeadas)
      if (e.c === 'COTAS' && Math.abs(y1 - ponta) < 0.015 && Math.min(...xs) > 0.5) out.push(e)
    } else if (y0 < junta - eps) {
      out.push(moverY(e, (y) => (y < junta - eps ? y - passo : y)))
    } else out.push(e)
  }
  // texto da cota do tubo novo: cópia do texto da cota do tubo de cima
  const t = m.entidades.find((e) => e.t === 'texto' && e.s === op.cotaTubo)
  if (t && t.t === 'texto') out.push({ ...t, s: op.nomeCota, y: t.y - passo + (passo - (topo - ponta)) / 2 })
  return { ...m, entidades: out }
}

/**
 * Tipo 02 (Ø800): mesmo desenho do Tipo 01 (pedido do usuário), com os textos
 * do Tipo 02 da folha da CASAN (Anexo 8): diâmetro interno 80, laje do tampão
 * 120×120 (tampão continua DN 600), anéis de ajuste DN800, bica corrida,
 * C = 0,80 m em solo mole, pré-furo Ø300 mm e corpo em dois tubos (chaminé e
 * câmara do balão), como no corte da CASAN.
 */
const MODELOS: Record<number, ModeloDesenho> = {
  1: tipo01,
  2: variante(comMaisUmTubo(tipo01, { topo: -0.4, ponta: -0.98, passo: 0.52, nomeCota: 'CÂMARA BALÃO', cotaTubo: 'CHAMINÉ' }), {
    '60': '80',
    'PA-2 DN600 PONTA E BOLSA': 'PA-2 DN800 PONTA E BOLSA',
    'LAJE DO TAMPÃO 100X100': 'LAJE DO TAMPÃO 120X120',
    'ANEL DE AJUSTE PARA TAMPÃO': 'ANEL DE AJUSTE PARA TAMPÃO DN800',
    'ANEL DE AJUSTE PARA BOLSA': 'ANEL DE AJUSTE PARA BOLSA DN800',
    'LASTRO DE BRITA': 'BICA CORRIDA',
    'Ø EXT. PV +0,40m': '0,80m',
    '25': '30',
    'Ø250mm': 'Ø300mm',
    'POÇO DE VISITA - TIPO 1': 'POÇO DE VISITA - TIPO 2',
    'TUBO DE CONCRETO DN600 COM FUNDO PRÉ-MOLDADO': 'TUBO DE CONCRETO PS DN800 COM FUNDO PRÉ-MOLDADO',
  }),
}

function extremos(m: ModeloDesenho) {
  const w = new Desenho()
  w.inserir(m, 0, 0)
  return w.limites()!
}

/** espessura indicativa da parede do tubo de concreto (m) */
const parede = (dn: number) => (dn <= 800 ? 0.08 : dn <= 1200 ? 0.1 : 0.12)

interface GrupoPV {
  d: DetalhePV
  prof: number
  nomes: string[]
  tuboQueda: { altura: number; limite: number } | null
}

/** Agrupa os PVs por tipo/balão/material; o corte usa a maior profundidade do grupo. */
export function gruposPV(linhas: LinhaQuadroPV[]): GrupoPV[] {
  const g = new Map<string, GrupoPV>()
  for (const l of linhas) {
    const k = `${l.d.tipo}|${l.d.balao}|${l.d.material}`
    const x = g.get(k)
    if (!x) {
      g.set(k, {
        d: l.d,
        prof: l.profundidade,
        nomes: [`${l.sigla} ${l.nome}`],
        tuboQueda: l.tuboQueda ? { altura: l.queda, limite: l.limiteQueda } : null,
      })
    } else {
      x.nomes.push(`${l.sigla} ${l.nome}`)
      if (l.profundidade > x.prof) {
        x.prof = l.profundidade
        x.d = l.d
      }
      if (l.tuboQueda && (!x.tuboQueda || l.queda > x.tuboQueda.altura)) x.tuboQueda = { altura: l.queda, limite: l.limiteQueda }
    }
  }
  return [...g.values()].sort((a, b) => a.d.tipo - b.d.tipo || a.d.balao - b.d.balao)
}

export function desenharDetalhesPV(linhas: LinhaQuadroPV[], op: { escala: number; titulo: string }): Desenho {
  const w = new Desenho()
  w.camada('PV-ESTRUTURA', 7, 0.35).camada('PV-HACHURA', 8, 0.09).camada('PV-TUBO', 5, 0.35).camada('PV-FUNDACAO', 32, 0.25)
  w.camada('PV-COTA', 3, 0.18).camada('PV-TEXTO', 7, 0.18).camada('PV-PAVIMENTO', 8, 0.25).camada('PV-TITULO', 7, 0.35)
  const h = 0.0025 * op.escala // 2,5 mm no papel
  const grupos = gruposPV(linhas)
  if (!grupos.length) return w

  const ret = (c: string, x0: number, y0: number, x1: number, y1: number) =>
    w.polilinha(c, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 0, true)
  const cheio = (x0: number, y0: number, x1: number, y1: number) => {
    w.solido('PV-HACHURA', [x0, y0], [x1, y0], [x0, y1])
    w.solido('PV-HACHURA', [x1, y0], [x1, y1], [x0, y1])
    ret('PV-ESTRUTURA', x0, y0, x1, y1)
  }
  /** cota horizontal acima/abaixo de y */
  const cotaH = (x0: number, x1: number, y: number, txt: string) => {
    w.linha('PV-COTA', x0, y, x1, y)
    w.linha('PV-COTA', x0, y - h * 0.4, x0, y + h * 0.4)
    w.linha('PV-COTA', x1, y - h * 0.4, x1, y + h * 0.4)
    w.texto('PV-COTA', (x0 + x1) / 2, y + h * 0.35, h * 0.8, txt, 0, 1, 0)
  }
  /** cota vertical à direita, com texto girado */
  const cotaV = (x: number, y0: number, y1: number, txt: string) => {
    w.linha('PV-COTA', x, y0, x, y1)
    w.linha('PV-COTA', x - h * 0.4, y0, x + h * 0.4, y0)
    w.linha('PV-COTA', x - h * 0.4, y1, x + h * 0.4, y1)
    w.texto('PV-COTA', x + h * 0.35, (y0 + y1) / 2, h * 0.8, txt, 90, 1, 3)
  }
  /** chamada: linha do ponto até o texto à esquerda */
  const chamada = (px: number, py: number, xt: number, yt: number, txt: string) => {
    w.polilinha('PV-TEXTO', [[px, py], [xt + h * 0.3, yt], [xt - h * 0.2, yt]])
    w.texto('PV-TEXTO', xt - h * 0.4, yt, h * 0.8, txt, 0, 2, 2)
  }

  w.texto('PV-TITULO', 0, h * 9, h * 2, op.titulo)
  w.texto('PV-TEXTO', 0, h * 6.5, h, `Padrão CASAN – Anexo 8 (poço de visita em concreto e tampão FºFº) · desenho esquemático · escala 1:${op.escala}`)

  let x0 = 0
  for (const g of grupos) {
    const d = g.d
    const modelo = MODELOS[d.tipo]
    if (modelo && !d.especifico) {
      const lm = extremos(modelo)
      const cx = x0 - lm.x0
      const dy = h * 4 - lm.y1 // topo do modelo abaixo do título da folha
      w.inserir(modelo, cx, dy)
      const yt = lm.y0 + dy - h * 1.5
      w.texto('PV-TEXTO', cx, yt, h * 0.8, `${NOME_MATERIAL_BALAO[d.material]} · ${g.nomes.length} un · detalhe padrão do projetista (sem escala)`, 0, 1, 0)
      const lista = g.nomes.join(', ')
      for (let i = 0, k = 0; i < lista.length; i += 60, k++) w.texto('PV-TEXTO', cx, yt - h * (1.4 + 1.2 * k), h * 0.8, lista.slice(i, i + 60), 0, 1, 0)
      x0 = cx + lm.x1 + h * 8
      continue
    }
    const B = d.balao / 1000
    const eB = parede(d.balao)
    const C = d.chamine != null ? d.chamine / 1000 : null
    const eC = C != null ? parede(d.chamine!) : 0
    const prof = Math.max(g.prof, 1)
    const larguraLaje = d.tampao === 600 && d.balao <= 600 ? 1.0 : 1.2
    const baseC = d.baseConcreto / 1000
    const baseB = d.baseBrita / 1000
    const eFundo = d.balao >= 1500 ? 0.15 : 0.12
    const margemTexto = h * 34 // espaço das chamadas à esquerda
    const cx = x0 + margemTexto + Math.max(baseB, larguraLaje) / 2
    const L = (x: number) => cx + x

    // pavimento
    w.linha('PV-PAVIMENTO', L(-larguraLaje / 2 - 0.6), 0, L(-larguraLaje / 2), 0)
    w.linha('PV-PAVIMENTO', L(larguraLaje / 2), 0, L(larguraLaje / 2 + 0.6), 0)
    w.linha('PV-PAVIMENTO', L(-larguraLaje / 2 - 0.6), -0.1, L(-larguraLaje / 2), -0.1)
    w.linha('PV-PAVIMENTO', L(larguraLaje / 2), -0.1, L(larguraLaje / 2 + 0.6), -0.1)

    // laje do tampão (0,15 m) com a abertura do tampão
    const T = d.tampao / 1000
    const eLT = 0.15
    cheio(L(-larguraLaje / 2), -eLT, L(-T / 2), 0)
    cheio(L(T / 2), -eLT, L(larguraLaje / 2), 0)
    // tampão (tampa fechada)
    w.linha('PV-TUBO', L(-T / 2), -0.02, L(T / 2), -0.02)
    w.linha('PV-TUBO', L(-T / 2), -0.06, L(T / 2), -0.06)

    // corpo: chaminé + laje de redução + balão, ou tubo único (Tipos 01 e 02)
    const yFundo = -prof
    let yTopoBalao = -eLT
    if (C != null) {
      const yRed = -eLT - Math.max(0.1, d.alturaChamine - eLT)
      cheio(L(-C / 2 - eC), yRed, L(-C / 2), -eLT)
      cheio(L(C / 2), yRed, L(C / 2 + eC), -eLT)
      const lr = B / 2 + eB + 0.1
      cheio(L(-lr), yRed - LAJE_REDUCAO, L(-C / 2), yRed)
      cheio(L(C / 2), yRed - LAJE_REDUCAO, L(lr), yRed)
      yTopoBalao = yRed - LAJE_REDUCAO
      chamada(L(-C / 2 - eC), (yRed - eLT) / 2, x0 + margemTexto - h, (yRed - eLT) / 2, `CHAMINÉ – TUBO CONCRETO ARMADO PA-2 DN${d.chamine}`)
      chamada(L(-lr), yRed - LAJE_REDUCAO / 2, x0 + margemTexto - h, yRed - LAJE_REDUCAO / 2 - h * 1.2, `LAJE DE REDUÇÃO ${d.reducao}`)
      cotaV(L(lr + h * 2.2), yRed, 0, `CHAMINÉ ≤ ${br(CHAMINE_MAX)}`)
      cotaV(L(lr + h * 2.2), yRed - LAJE_REDUCAO, yRed, br(LAJE_REDUCAO))
      cotaH(L(-C / 2), L(C / 2), -eLT - (yRed + eLT) * -0.5 + h * 0.2, `Ø${d.chamine}`)
    }
    cheio(L(-B / 2 - eB), yFundo, L(-B / 2), yTopoBalao)
    cheio(L(B / 2), yFundo, L(B / 2 + eB), yTopoBalao)

    // laje de fundo e fundação
    cheio(L(-baseC / 2), yFundo - eFundo, L(baseC / 2), yFundo)
    const { lastro, rachao } = FUNDACAO_PV.mole
    ret('PV-FUNDACAO', L(-baseB / 2), yFundo - eFundo - lastro, L(baseB / 2), yFundo - eFundo)
    w.polilinha('PV-FUNDACAO', [[L(-baseB / 2), yFundo - eFundo - lastro], [L(-baseB / 2), yFundo - eFundo - lastro - rachao], [L(baseB / 2), yFundo - eFundo - lastro - rachao], [L(baseB / 2), yFundo - eFundo - lastro]])
    for (let x = -baseB / 2 + 0.1; x < baseB / 2; x += 0.15) w.circulo('PV-FUNDACAO', L(x), yFundo - eFundo - lastro - rachao / 2, 0.035)

    // canaleta (meia seção do tubo de saída) e almofada a 10 %
    const D = Math.min(d.dnSaida / 1000, B * 0.8)
    const yc = yFundo + D / 2
    const arco: Pt[] = []
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI + (Math.PI * i) / 24
      arco.push([L((D / 2) * Math.cos(a)), yc + (D / 2) * Math.sin(a)])
    }
    w.polilinha('PV-TUBO', arco)
    const circ: Pt[] = []
    for (let i = 0; i <= 36; i++) circ.push([L((D / 2) * Math.cos((2 * Math.PI * i) / 36)), yc + (D / 2) * Math.sin((2 * Math.PI * i) / 36)])
    w.polilinha('PV-COTA', circ.slice(0, 19))
    const ya = yc + 0.1 * (B / 2 - D / 2)
    w.linha('PV-ESTRUTURA', L(-B / 2), ya, L(-D / 2), yc)
    w.linha('PV-ESTRUTURA', L(D / 2), yc, L(B / 2), ya)
    w.solido('PV-HACHURA', [L(-B / 2), yFundo], [L(-D / 2), yFundo], [L(-B / 2), ya])
    w.solido('PV-HACHURA', [L(B / 2), yFundo], [L(D / 2), yFundo], [L(B / 2), ya])

    // tubo de queda externo
    const textoTQ = g.tuboQueda ? `TUBO DE QUEDA (h ≥ ${br(g.tuboQueda.limite)} m)` : ''
    const folgaTQ = g.tuboQueda ? 0.12 + 0.15 + 0.55 + larguraTexto(textoTQ, h * 0.8) + h : 0
    if (g.tuboQueda) {
      const xt = B / 2 + eB + 0.12
      const dq = 0.15
      const yTopo = yFundo + Math.max(g.tuboQueda.altura, g.tuboQueda.limite) + D
      w.linha('PV-TUBO', L(xt), yTopo, L(xt), yc + 0.15)
      w.linha('PV-TUBO', L(xt + dq), yTopo, L(xt + dq), yc + 0.15 - dq)
      w.linha('PV-TUBO', L(xt), yc + 0.15, L(B / 2 + eB), yc + 0.05)
      w.linha('PV-TUBO', L(xt + dq), yc + 0.15 - dq, L(B / 2 + eB), yc - 0.1)
      w.linha('PV-TUBO', L(xt + dq), yTopo, L(xt + dq + 0.5), yTopo)
      w.linha('PV-TUBO', L(xt + dq), yTopo - dq, L(xt + dq + 0.5), yTopo - dq)
      w.texto('PV-TEXTO', L(xt + dq + 0.55), yTopo - dq / 2, h * 0.8, textoTQ, 0, 0, 2)
    }

    // cotas gerais
    const xd = L(B / 2 + eB + folgaTQ + h * 5)
    cotaV(xd, yFundo, 0, `PROF. VARIÁVEL (desenhado ${br(prof)} m)`)
    cotaV(L(B / 2 + eB + folgaTQ + h * 2.2), yFundo, yTopoBalao, C != null ? 'CÂMARA (VAR.)' : 'VAR.')
    cotaH(L(-B / 2), L(B / 2), yTopoBalao - h * 1.6, `Ø${d.balao} (balão)`)
    cotaH(L(-baseC / 2), L(baseC / 2), yFundo - eFundo - lastro - rachao - h * 1.4, `base concreto Ø${d.baseConcreto} · brita Ø${d.baseBrita}`)
    cotaH(L(-larguraLaje / 2), L(larguraLaje / 2), h * 1.2, `laje do tampão ${br(larguraLaje)}×${br(larguraLaje)}`)

    // chamadas à esquerda
    const xt = x0 + margemTexto - h
    chamada(L(-T / 4), -0.04, xt, h * 3.2, `TAMPÃO ARTICULADO FºFº DÚCTIL CLASSE D400 Ø${d.tampao}`)
    chamada(L(-larguraLaje / 2), -eLT / 2, xt, -eLT / 2 + h * 0.6, 'LAJE DO TAMPÃO E ANEL DE AJUSTE')
    chamada(L(-B / 2 - eB), (yTopoBalao + yFundo) / 2 + 0.3, xt, (yTopoBalao + yFundo) / 2 + 0.3,
      `${d.material === 'alvenaria' ? 'BALÃO EM ALVENARIA (TIJOLO MACIÇO/BLOCO)' : `BALÃO – TUBO CONCRETO ARMADO PA-2 DN${d.balao}`}`)
    chamada(L(-B / 2 - eB), (yTopoBalao + yFundo) / 2, xt, (yTopoBalao + yFundo) / 2 - h * 0.6, 'JUNTAS: ARGAMASSA COM ADITIVO IMPERMEABILIZANTE')
    chamada(L(-B / 2 + 0.05), ya - 0.03, xt, yFundo + h * 2.2, 'ALMOFADA: CONCRETO ALISADO IMPERMEABILIZADO, i = 10 %')
    chamada(L(-D / 4), yFundo + 0.02, xt, yFundo + h * 0.6, 'CANALETA (MEIA SEÇÃO, φ/2)')
    chamada(L(-baseC / 2), yFundo - eFundo / 2, xt, yFundo - eFundo / 2 - h * 0.6, `LAJE DE FUNDO (e ≈ ${br(eFundo)} m)`)
    chamada(L(-baseB / 2), yFundo - eFundo - lastro / 2, xt, yFundo - eFundo - lastro / 2 - h * 1.6, `LASTRO DE BRITA (BICA CORRIDA) e = ${br(lastro)}`)
    chamada(L(-baseB / 2), yFundo - eFundo - lastro - rachao / 2, xt, yFundo - eFundo - lastro - rachao / 2 - h * 2.6, `RACHÃO e = ${br(rachao)} (SÓ EM SOLO MOLE)`)

    // título do corte
    const yt = yFundo - eFundo - lastro - rachao - h * 5
    w.texto('PV-TITULO', cx, yt, h * 1.4, d.especifico ? 'PV – PROJETO ESPECÍFICO' : `PV – TIPO ${String(d.tipo).padStart(2, '0')} (BALÃO Ø${d.balao})`, 0, 1, 0)
    w.texto('PV-TEXTO', cx, yt - h * 1.8, h * 0.8, `${NOME_MATERIAL_BALAO[d.material]} · ${g.nomes.length} un`, 0, 1, 0)
    const lista = g.nomes.join(', ')
    const porLinha = 60
    for (let i = 0, k = 0; i < lista.length; i += porLinha, k++)
      w.texto('PV-TEXTO', cx, yt - h * (3.2 + 1.2 * k), h * 0.8, lista.slice(i, i + porLinha), 0, 1, 0)

    x0 = cx + Math.max(baseB / 2, B / 2 + eB + folgaTQ + h * 7) + h * 8
  }

  // notas
  const prof = Math.max(...grupos.map((g) => (MODELOS[g.d.tipo] ? h * 6 - extremos(MODELOS[g.d.tipo]).y0 + extremos(MODELOS[g.d.tipo]).y1 : g.prof)))
  const yN = -prof - 0.6 - h * 16
  const notas = [
    'NOTAS',
    '1. Balão escolhido pela tabela da CASAN: a linha mais exigente entre a profundidade do PV e o maior DN de saída (ver quadro de PVs).',
    '2. PVs impermeabilizados interna e externamente com tinta asfáltica, conforme especificação do fabricante; juntas com argamassa com aditivo impermeabilizante.',
    '3. Tampão articulado de ferro fundido dúctil, classe D400 (NBR 10160), assentado em laje de tampão e anel de ajuste.',
    `4. Tubo de queda a partir da altura mínima da CASAN: ${TUBO_QUEDA_CASAN.map(([dn, a]) => `DN${dn} ${br(a)} m`).join(' · ')}.`,
    `5. Chaminé com até ${br(CHAMINE_MAX)} m do topo à laje de redução; alturas de chaminé e câmara se ajustam à modulação dos anéis.`,
    `6. ${grupos.some((g) => MODELOS[g.d.tipo]) ? `Tipos ${grupos.filter((g) => MODELOS[g.d.tipo]).map((g) => String(g.d.tipo).padStart(2, '0')).filter((v, i, a) => a.indexOf(v) === i).join(' e ')}: detalhe padrão do projetista. Demais tipos: desenho` : 'Desenho'} esquemático, com espessuras de parede e de lajes indicativas; formas e armaduras conforme as folhas do padrão CASAN.`,
    '7. PVs com balão maior que Ø1500 mm: projeto específico.',
  ]
  notas.forEach((t, i) => w.texto(i ? 'PV-TEXTO' : 'PV-TITULO', 0, yN - i * h * 1.6, i ? h * 0.85 : h * 1.1, t))
  return w
}
