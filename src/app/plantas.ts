import { NOMES_ESCORAMENTO, type ResultadoCalculo, type ValaTrecho } from '../engine'
import { Desenho, larguraTexto } from './desenho'
import type { Perfil } from './perfil'
import { degrauNoPV, passoEscala } from './perfil'
import type { Projeto } from './store'

const br = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')

/** Posição padrão do rótulo do PV (acima e à esquerda), proporcional à escala. */
export function rotuloPadrao(escala: number) {
  const h = 0.002 * escala
  return { dx: -3 * h, dy: 3 * h }
}

export interface OpcoesPlanta {
  /** denominador da escala de impressão (1:escala) */
  escala: number
  curvas: boolean
  ruas: boolean
  pontos: boolean
}

/** Planta da rede em coordenadas UTM, com textos dimensionados para a escala. */
export function desenharPlanta(p: Projeto, res: ResultadoCalculo, op: OpcoesPlanta): Desenho {
  const w = new Desenho()
  const h = 0.002 * op.escala // altura de texto: 2 mm no papel
  w.escalaTracejado = op.escala / 500
  const rPV = 0.0012 * op.escala
  w.camada('ESG-REDE', 5, 0.5).camada('ESG-REDE-EXISTENTE', 8, 0.35).camada('ESG-PV', 7, 0.35).camada('ESG-PV-EXISTENTE', 8, 0.25).camada('ESG-SETA', 1, 0.18)
  w.camada('ESG-TXT-TRECHO', 7, 0.18).camada('ESG-TXT-PV', 6, 0.18).camada('ESG-TXT-COTA', 6, 0.18)
  const mat = (id: string) => p.materiais.find((m) => m.id === id)?.nome.replace(/\s*\(.*\)\s*/, '') ?? id

  const base = p.base
  if (base && op.curvas && base.curvas.length) {
    w.camada('BASE-CURVAS', 9, 0.13).camada('BASE-CURVAS-MESTRAS', 30, 0.25)
    for (const c of base.curvas) w.polilinha(Math.round(c.z) % 5 === 0 && Number.isInteger(c.z) ? 'BASE-CURVAS-MESTRAS' : 'BASE-CURVAS', c.pts, c.z)
  }
  if (base && op.ruas && base.ruas.length) {
    w.camada('BASE-RUAS', 8, 0.18)
    for (const r of base.ruas) w.polilinha('BASE-RUAS', r)
  }
  if (base && op.pontos && base.pontos.length) {
    w.camada('BASE-PONTOS', 3, 0.13)
    for (const pt of base.pontos) {
      w.ponto('BASE-PONTOS', pt.x, pt.y, pt.z)
      w.texto('BASE-PONTOS', pt.x + h * 0.3, pt.y + h * 0.3, h * 0.7, br(pt.z, 2))
    }
  }

  const nos = new Map(p.rede.nos.map((n) => [n.id, n]))
  const resT = new Map(res.trechos.map((t) => [t.trechoId, t]))
  const resN = new Map(res.nos.map((n) => [n.noId, n]))

  for (const t of p.rede.trechos) {
    const a = nos.get(t.noMontante)
    const b = nos.get(t.noJusante)
    if (!a || !b) continue
    const L = Math.hypot(b.x - a.x, b.y - a.y)
    if (L < 1e-6) continue
    const ux = (b.x - a.x) / L
    const uy = (b.y - a.y) / L
    // linha do coletor entre as bordas dos PVs
    w.linha(t.existente ? 'ESG-REDE-EXISTENTE' : 'ESG-REDE', a.x + ux * rPV, a.y + uy * rPV, b.x - ux * rPV, b.y - uy * rPV, !!t.existente)
    // seta de sentido do escoamento
    const mx = a.x + (b.x - a.x) * 0.5
    const my = a.y + (b.y - a.y) * 0.5
    const s = h * 1.2
    w.solido('ESG-SETA', [mx + ux * s, my + uy * s], [mx - ux * s * 0.6 - uy * s * 0.5, my - uy * s * 0.6 + ux * s * 0.5], [mx - ux * s * 0.6 + uy * s * 0.5, my - uy * s * 0.6 - ux * s * 0.5])
    // texto ao longo do trecho, sempre legível
    let ang = (Math.atan2(uy, ux) * 180) / Math.PI
    let nx = -uy
    let ny = ux
    if (ang > 90 || ang < -90) {
      ang += 180
      nx = uy
      ny = -ux
    }
    const r = resT.get(t.id)
    // acima do trecho: identificação e tubo; abaixo: extensão, declividade e vazão
    const l1 = r ? `${t.nome} - ${mat(r.materialId)} DN${r.diametro}${t.existente ? ' (existente)' : ''}` : t.nome
    w.texto('ESG-TXT-TRECHO', mx + nx * h * 0.9, my + ny * h * 0.9, h, l1, ang, 1, 0)
    if (r)
      w.texto(
        'ESG-TXT-TRECHO',
        mx - nx * h * 1.9,
        my - ny * h * 1.9,
        h * 0.85,
        `L=${br(r.extensaoReal)}m  i=${br(r.declividade, 4)}m/m`,
        ang,
        1,
        0,
      )
    // cotas do coletor na saída (junto ao PV de montante) e na chegada (junto
    // ao de jusante), alinhadas com o tubo; degrau "DG" abaixo da chegada
    if (r) {
      const virado = ux < 0 // texto girado 180° para ficar legível: lido de b para a
      const hc = h * 0.8
      const dS = rPV + h * 0.5
      const sx = a.x + ux * dS
      const sy = a.y + uy * dS
      const cx = b.x - ux * dS
      const cy = b.y - uy * dS
      const acima = h * 0.35
      w.texto('ESG-TXT-COTA', sx + nx * acima, sy + ny * acima, hc, br(r.cotaColetorMontante, 3), ang, virado ? 2 : 0, 0)
      w.texto('ESG-TXT-COTA', cx + nx * acima, cy + ny * acima, hc, br(r.cotaColetorJusante, 3), ang, virado ? 0 : 2, 0)
      const fundo = resN.get(t.noJusante)?.cotaFundo
      const dg = fundo != null ? r.cotaColetorJusante - fundo : 0
      if (dg > 0.005) {
        const abaixo = h * 0.35 + hc
        w.texto('ESG-TXT-COTA', cx - nx * abaixo, cy - ny * abaixo, hc, `DG: ${br(dg, 2)}`, ang, virado ? 0 : 2, 0)
      }
    }
  }

  // PV: rótulo ligado ao PV por linha de chamada. A linha chega à ponta do
  // traço da fração (cota do terreno em cima, cota de fundo embaixo); o nome
  // fica acima e a altura de escavação do lado oposto à linha de chamada.
  for (const n of p.rede.nos) {
    w.circulo(n.existente ? 'ESG-PV-EXISTENTE' : 'ESG-PV', n.x, n.y, rPV)
    const r = resN.get(n.id)
    const off = p.rotulos?.[n.id] ?? rotuloPadrao(op.escala)
    const ax = n.x + off.dx
    const ay = n.y + off.dy
    const esq = off.dx < 0 // bloco à esquerda da ponta da linha de chamada
    const hc = h * 0.85
    const ct = n.cotaTerreno != null ? br(n.cotaTerreno, 3) : 'sem cota'
    const cf = r ? br(r.cotaFundo, 3) : ''
    const nome = `${r?.tipoSugerido ?? n.tipo} ${n.nome}`
    const gap = h * 0.2
    const wFr = Math.max(larguraTexto(ct, hc), larguraTexto(cf, hc)) + 2 * gap
    const fx0 = esq ? ax - wFr : ax
    const fx1 = esq ? ax : ax + wFr
    // linha de chamada: da borda do PV até a ponta do traço
    const L = Math.hypot(off.dx, off.dy) || 1
    if (L > rPV) w.linha('ESG-TXT-PV', n.x + (off.dx / L) * rPV, n.y + (off.dy / L) * rPV, ax, ay)
    w.linha('ESG-TXT-PV', fx0, ay, fx1, ay)
    w.texto('ESG-TXT-PV', fx0 + gap, ay + h * 1.45, hc, nome)
    w.texto('ESG-TXT-PV', fx0 + gap, ay + h * 0.25, hc, ct)
    if (cf) w.texto('ESG-TXT-PV', fx0 + gap, ay - h * 1.0, hc, cf)
    let bx0 = fx0
    let bx1 = Math.max(fx1, fx0 + gap + larguraTexto(nome, hc))
    if (r) {
      // altura de escavação: mesma fonte, cor e altura das cotas, centrada no traço
      const alt = br(r.profundidade + p.parametros.alturaBerco, 2)
      const wa = larguraTexto(alt, hc)
      if (esq) {
        w.texto('ESG-TXT-PV', fx0 - gap * 2, ay, hc, alt, 0, 2, 2)
        bx0 = fx0 - gap * 2 - wa
      } else {
        w.texto('ESG-TXT-PV', fx1 + gap * 2, ay, hc, alt, 0, 0, 2)
        bx1 = Math.max(bx1, fx1 + gap * 2 + wa)
      }
    }
    w.alcas.push({ noId: n.id, nx: n.x, ny: n.y, ax, ay, x0: bx0, y0: ay - h * 1.4, x1: bx1, y1: ay + h * 2.7 })
  }
  return w
}

export interface OpcoesPerfil {
  escalaH: number
  escalaV: number
  titulo: string
}

/**
 * Perfil longitudinal: X em metros reais (escala horizontal), Y exagerado
 * pela razão escalaH/escalaV, com a tabela de dados (guitarra) embaixo.
 */
export function desenharPerfil(perf: Perfil, op: OpcoesPerfil): Desenho {
  const w = new Desenho()
  w.camada('PERFIL-GRADE', 9, 0.13).camada('PERFIL-TERRENO', 32, 0.35).camada('PERFIL-TUBO', 5, 0.35).camada('PERFIL-LAMINA', 4, 0.25)
  w.camada('PERFIL-PV', 7, 0.35).camada('PERFIL-TEXTO', 7, 0.18).camada('PERFIL-GUITARRA', 8, 0.18).camada('PERFIL-DEGRAU', 6, 0.18)
  const k = op.escalaH / op.escalaV
  const h = 0.0025 * op.escalaH
  const { pontos, segmentos, extensao } = perf

  const cotas = pontos.flatMap((p) => [p.cotaTerreno, p.cotaFundo])
  const passo = passoEscala(Math.max(...cotas) - Math.min(...cotas) + 2, 8)
  const yMin = Math.floor((Math.min(...cotas) - 0.5) / passo) * passo
  const yMax = Math.ceil((Math.max(...cotas) + 0.5) / passo) * passo
  const Y = (c: number) => (c - yMin) * k

  // grade de cotas
  for (let c = yMin; c <= yMax + 1e-9; c += passo) {
    w.linha('PERFIL-GRADE', 0, Y(c), extensao, Y(c))
    w.texto('PERFIL-TEXTO', -h * 0.6, Y(c), h * 0.8, br(c, passo < 1 ? 1 : 0), 0, 2, 2)
  }
  w.linha('PERFIL-GRADE', 0, 0, 0, Y(yMax))
  w.texto('PERFIL-TEXTO', 0, Y(yMax) + h * 2.5, h * 1.4, op.titulo)
  w.texto('PERFIL-TEXTO', 0, Y(yMax) + h, h * 0.8, `Escalas: H 1:${op.escalaH}  V 1:${op.escalaV}`)

  w.polilinha('PERFIL-TERRENO', pontos.map((p) => [p.x, Y(p.cotaTerreno)]))
  for (const s of segmentos) {
    const D = s.r.diametro / 1000
    const cm = s.r.cotaColetorMontante
    const cj = s.r.cotaColetorJusante
    w.linha('PERFIL-TUBO', s.x0, Y(cm), s.x1, Y(cj))
    w.linha('PERFIL-TUBO', s.x0, Y(cm + D), s.x1, Y(cj + D))
    if (s.r.laminaFim != null) w.linha('PERFIL-LAMINA', s.x0, Y(cm + s.r.laminaFim * D), s.x1, Y(cj + s.r.laminaFim * D))
  }
  const lPV = 0.003 * op.escalaH
  for (const p of pontos) {
    w.polilinha('PERFIL-PV', [[p.x - lPV / 2, Y(p.cotaFundo)], [p.x + lPV / 2, Y(p.cotaFundo)], [p.x + lPV / 2, Y(p.cotaTerreno)], [p.x - lPV / 2, Y(p.cotaTerreno)]], 0, true)
    w.texto('PERFIL-TEXTO', p.x, Y(p.cotaTerreno) + h * 0.8, h, p.nome, 0, 1, 0)
    // degrau: cota vertical da chegada do tubo até o fundo da caixa
    const dg = degrauNoPV(p)
    if (dg > 0) {
      const xd = p.x - lPV / 2 - h * 0.6
      const t = h * 0.3
      w.linha('PERFIL-DEGRAU', xd, Y(p.cotaChegada!), xd, Y(p.cotaFundo))
      w.linha('PERFIL-DEGRAU', xd - t, Y(p.cotaChegada!), xd + t, Y(p.cotaChegada!))
      w.linha('PERFIL-DEGRAU', xd - t, Y(p.cotaFundo), xd + t, Y(p.cotaFundo))
      w.texto('PERFIL-DEGRAU', xd - h * 0.5, (Y(p.cotaChegada!) + Y(p.cotaFundo)) / 2, h * 0.85, `DG= ${br(dg, 2)}`, 0, 2, 2)
    }
  }

  // guitarra
  const rotulos = ['PV', 'Cota do terreno', 'Cota do coletor', 'Profundidade', 'Extensão (m)', 'Declividade (m/m)', 'DN (mm)']
  const alt = h * 7
  const topo = -h * 2
  const xRot = -h * 16
  rotulos.forEach((r, i) => {
    const y0 = topo - i * alt
    w.linha('PERFIL-GUITARRA', xRot, y0, extensao, y0)
    w.texto('PERFIL-TEXTO', xRot + h * 0.5, y0 - alt / 2, h * 0.9, r, 0, 0, 2)
  })
  const yFim = topo - rotulos.length * alt
  w.linha('PERFIL-GUITARRA', xRot, yFim, extensao, yFim)
  w.linha('PERFIL-GUITARRA', xRot, topo, xRot, yFim)
  w.linha('PERFIL-GUITARRA', 0, topo, 0, yFim)
  for (const p of pontos) {
    w.linha('PERFIL-GUITARRA', p.x, topo, p.x, topo - 4 * alt)
    const vert = (linha: number, t: string) => w.texto('PERFIL-TEXTO', p.x - h * 0.3, topo - (linha + 1) * alt + h * 0.4, h * 0.85, t, 90)
    const cot =
      p.cotaChegada != null && p.cotaSaida != null && Math.abs(p.cotaChegada - p.cotaSaida) > 0.0005
        ? `${br(p.cotaChegada, 3)}/${br(p.cotaSaida, 3)}`
        : br(p.cotaSaida ?? p.cotaChegada ?? p.cotaFundo, 3)
    vert(0, `${p.nome} ${p.tipo}`)
    vert(1, br(p.cotaTerreno, 3))
    vert(2, cot)
    vert(3, br(p.cotaTerreno - p.cotaFundo))
  }
  for (const s of segmentos) {
    w.linha('PERFIL-GUITARRA', s.x1, topo - 4 * alt, s.x1, yFim)
    const cx = (s.x0 + s.x1) / 2
    ;[br(s.r.extensao), br(s.r.declividade, 5), String(s.r.diametro)].forEach((t, i) =>
      w.texto('PERFIL-TEXTO', cx, topo - (4 + i) * alt - alt / 2, h * 0.85, t, 0, 1, 2),
    )
  }
  return w
}

export interface OpcoesEscavacaoDxf {
  escala: number
  /** texto do critério de largura de vala adotado */
  criterioVala: string
  titulo: string
  criterioTexto: string
  ruas: boolean
}

/**
 * Planta de escavação: eixo, contorno da vala, limites para depósito do
 * material escavado (tracejados), textos por trecho e quadro-resumo.
 */
export function desenharEscavacao(p: Projeto, plano: ValaTrecho[], op: OpcoesEscavacaoDxf): Desenho {
  const w = new Desenho()
  w.escalaTracejado = op.escala / 500
  const h = 0.002 * op.escala
  w.camada('ESC-EIXO', 5, 0.35).camada('ESC-VALA', 1, 0.35).camada('ESC-LIMITE-MATERIAL', 30, 0.25).camada('ESC-PV', 7, 0.25)
  w.camada('ESC-TEXTO', 7, 0.18).camada('ESC-QUADRO', 8, 0.18)
  if (op.ruas && p.base?.ruas.length) {
    w.camada('BASE-RUAS', 8, 0.18)
    for (const r of p.base.ruas) w.polilinha('BASE-RUAS', r)
  }
  const nos = new Map(p.rede.nos.map((n) => [n.id, n]))
  const trechos = new Map(p.rede.trechos.map((t) => [t.id, t]))
  const NOMES = (e: string) => (NOMES_ESCORAMENTO[e as keyof typeof NOMES_ESCORAMENTO] ?? e).toLowerCase()
  for (const v of plano) {
    const t = trechos.get(v.trechoId)!
    const a = nos.get(t.noMontante)!
    const b = nos.get(t.noJusante)!
    w.linha('ESC-EIXO', a.x, a.y, b.x, b.y)
    w.polilinha('ESC-VALA', v.contorno, 0, true)
    w.linha('ESC-LIMITE-MATERIAL', v.limiteEsq[0][0], v.limiteEsq[0][1], v.limiteEsq[1][0], v.limiteEsq[1][1], true)
    w.linha('ESC-LIMITE-MATERIAL', v.limiteDir[0][0], v.limiteDir[0][1], v.limiteDir[1][0], v.limiteDir[1][1], true)
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1
    let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    let s = 1
    if (ang > 90 || ang < -90) {
      ang += 180
      s = -1
    }
    const nx = (-(b.y - a.y) / L) * s
    const ny = ((b.x - a.x) / L) * s
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const k = v.larguraVala / 2 + h * 0.5
    w.texto('ESC-TEXTO', mx + nx * k, my + ny * k, h * 0.9, `${t.nome}: vala ${br(v.larguraVala)} m · prof. ${br(v.profMontante)}–${br(v.profJusante)} m · ${NOMES(v.escoramento)}`, ang, 1, 0)
    const kd = v.larguraVala / 2 + v.distanciaBotaFora + h * 0.4
    w.texto('ESC-TEXTO', mx + nx * kd, my + ny * kd, h * 0.75, `material escavado a mais de ${br(v.distanciaBotaFora)} m da borda`, ang, 1, 0)
  }
  for (const n of p.rede.nos) {
    w.circulo('ESC-PV', n.x, n.y, 0.6)
    w.texto('ESC-TEXTO', n.x + 0.9, n.y + 0.9, h * 0.8, n.nome)
  }

  // quadro-resumo à direita do desenho
  const xs = p.rede.nos.map((n) => n.x)
  const ys = p.rede.nos.map((n) => n.y)
  const x0 = Math.max(...xs) + 15 * h
  let y = Math.max(...ys)
  const cols = ['Trecho', 'Ext. (m)', 'DN', 'Solo', 'Prof. mont/jus (m)', 'Largura (m)', 'Escoramento', 'Dist. material (m)', 'Volume (m³)']
  const larg = [10, 9, 6, 8, 16, 10, 22, 15, 11].map((c) => c * h * 0.9)
  const linha = (vals: string[], neg = false) => {
    let x = x0
    vals.forEach((v, i) => {
      w.texto('ESC-QUADRO', x + h * 0.3, y - h * 1.2, h * (neg ? 0.85 : 0.8), v)
      x += larg[i]
    })
    w.linha('ESC-QUADRO', x0, y - h * 1.8, x, y - h * 1.8)
    y -= h * 1.8
  }
  w.texto('ESC-QUADRO', x0, y + h * 2.6, h * 1.4, op.titulo)
  w.texto('ESC-QUADRO', x0, y + h * 0.8, h * 0.8, op.criterioTexto)
  w.linha('ESC-QUADRO', x0, y, x0 + larg.reduce((a, b) => a + b, 0), y)
  linha(cols, true)
  for (const v of plano)
    linha([
      trechos.get(v.trechoId)!.nome + (v.existente ? ' (exist.)' : ''),
      br(v.extensao),
      String(v.diametro),
      v.solo,
      `${br(v.profMontante)}/${br(v.profJusante)}`,
      br(v.larguraVala),
      NOMES(v.escoramento),
      br(v.distanciaBotaFora),
      br(v.volume),
    ])
  const notas = [
    op.criterioVala,
    'NR-18 (18.7.2.8) e NBR 17015 (4.2.7): escavações com mais de 1,25 m devem ser escoradas ou ter taludes, com escadas ou rampas de saída.',
    'NR-18 (18.7.2.7): faixa de no mínimo 1 m livre de cargas nas bordas da escavação.',
    'Linha tracejada: limite mínimo para depósito do material escavado.',
  ]
  notas.forEach((t, i) => w.texto('ESC-QUADRO', x0, y - h * (1.6 + i * 1.3), h * 0.75, t))
  return w
}
