/**
 * Escavação de valas.
 *
 * - ABNT NBR 17015:2023, Anexo B, Tabela B.1: largura da vala para esgoto
 *   por DN, cota de corte e tipo de escoramento; 4.2.6/4.2.7: material
 *   escavado a metade da profundidade, mínimo 1,00 m da borda; remoção de
 *   pavimento na largura da vala + 0,15 m por lado (rua) ou 0,10 m (passeio).
 * - NR-18 (18.7.2.7 e 18.7.2.8): faixa de no mínimo 1 m livre de cargas nas
 *   bordas; escavações com mais de 1,25 m protegidas por taludes ou escoramento.
 * - Alternativa: tabela de solos da CORSAN (Caderno de Encargos, Cap. 04, 2011).
 */
import { recomendarEscoramento, type IdEscoramentoMos } from './escoramentoMos'
import type { Rede, ResultadoCalculo } from './tipos'

export type TipoSolo = 'argila' | 'silte' | 'areia'
export type EscoramentoCorsan = 'sem' | 'blindagem-leve' | 'pontalete' | 'descontinuo' | 'continuo' | 'blindagem-pesada' | 'estaca-prancha'
/** Tipos de escoramento da NBR 17015 (Anexo C). */
export type EscoramentoNbr = 'sem' | 'pontalete' | 'descontinuo' | 'continuo' | 'especial' | 'metalico'
export type TipoEscoramento = EscoramentoCorsan | EscoramentoNbr | IdEscoramentoMos
/** Distância do material escavado — NBR 17015: max(h/2; 1,00 m); CORSAN: max(h; 1,00 m). */
export type CriterioBotaFora = 'nbr17015' | 'corsan'
/** Larguras de vala e escoramento da planta de escavação. */
export type CriterioVala = 'nbr17015' | 'corsan'

export const NOMES_ESCORAMENTO: Record<TipoEscoramento, string> = {
  especial: 'Especial',
  metalico: 'Metálico-madeira',
  sem: 'Sem escoramento',
  'blindagem-leve': 'Blindagem leve',
  pontalete: 'Pontaleteamento',
  descontinuo: 'Descontínuo de madeira',
  continuo: 'Contínuo de madeira',
  'blindagem-pesada': 'Blindagem pesada',
  'estaca-prancha': 'Estaca-prancha',
  // Manual de Obras de Saneamento, Módulo 05 (critério NBR 17015)
  'pontalete-madeira': 'Pontalete de madeira (MOS 050101)',
  'descontinuo-madeira': 'Descontínuo de madeira (MOS 050102)',
  'continuo-madeira': 'Contínuo de madeira (MOS 050103)',
  'pontalete-metalico': 'Pontalete metálico (MOS 050201)',
  'chapa-metalica': 'Contínuo com chapa metálica (MOS 050202)',
  'chapa-perfis': 'Contínuo com chapa e perfis metálicos (MOS 050203)',
  hamburgues: 'Misto tipo hamburguês (MOS 050301)',
  caixa: 'Metálico tipo caixa (MOS 0504)',
}

/** Coluna da Tabela B.1 da NBR 17015 (largura da vala) de cada tipo do MOS 05. */
export function classeNbrMos(id: IdEscoramentoMos): EscoramentoNbr {
  switch (id) {
    case 'sem':
      return 'sem'
    case 'pontalete-madeira':
    case 'pontalete-metalico':
      return 'pontalete'
    case 'descontinuo-madeira':
      return 'descontinuo'
    case 'continuo-madeira':
    case 'chapa-metalica':
      return 'continuo'
    case 'chapa-perfis':
    case 'caixa':
      return 'especial'
    case 'hamburgues':
      return 'metalico'
  }
}
export const NOMES_SOLO: Record<TipoSolo, string> = { argila: 'Argila', silte: 'Silte', areia: 'Areia' }

/** Escoramento exigido pela tabela da CORSAN para a profundidade (m) e o solo. */
export function escoramentoCorsan(prof: number, solo: TipoSolo): EscoramentoCorsan {
  if (prof <= 1.25) return 'sem'
  if (prof < 1.76) return solo === 'areia' ? 'blindagem-leve' : 'sem'
  if (prof < 2.0) return solo === 'areia' ? 'blindagem-leve' : 'pontalete'
  if (prof < 3.0) return solo === 'argila' ? 'descontinuo' : 'continuo'
  if (prof < 6.0) return 'blindagem-pesada'
  return 'estaca-prancha'
}

/**
 * Larguras de vala (m) da tabela de solos da CORSAN, por diâmetro máximo da
 * faixa. Colunas: sem escoramento, blindagem leve, pontaleteamento,
 * madeira (descontínuo/contínuo, 2–3 m), blindagem pesada 3–4 m,
 * blindagem pesada 4–6 m, estaca-prancha (> 6 m); e o acréscimo para a
 * largura de pavimentação.
 */
const TABELA_CORSAN: [number, number[], number][] = [
  [150, [0.55, 0.75, 0.65, 0.85, 1.05, 1.35, 1.65], 0.4],
  [200, [0.6, 0.8, 0.7, 0.9, 1.1, 1.4, 1.7], 0.4],
  [300, [0.7, 0.9, 0.8, 1.0, 1.2, 1.5, 1.8], 0.6],
  [400, [0.8, 1.2, 0.9, 1.3, 1.5, 1.8, 2.1], 0.6],
  [500, [0.9, 1.4, 1.1, 1.5, 1.7, 2.0, 2.3], 0.6],
  [600, [1.05, 1.5, 1.2, 1.6, 1.8, 2.1, 2.4], 0.6],
  [700, [1.2, 1.6, 1.3, 1.7, 1.9, 2.2, 2.5], 0.6],
  [800, [1.3, 1.7, 1.4, 1.8, 2.0, 2.3, 2.6], 0.6],
  [900, [1.5, 1.8, 1.5, 1.9, 2.1, 2.4, 2.7], 0.6],
  [1000, [1.6, 1.9, 1.6, 2.0, 2.1, 2.5, 2.8], 0.6],
  [1200, [1.8, 2.1, 1.9, 2.3, 2.3, 2.7, 3.0], 0.6],
  [1500, [2.0, 2.4, 2.2, 2.5, 2.6, 3.0, 3.3], 0.6],
]

function coluna(esc: EscoramentoCorsan, prof: number): number {
  switch (esc) {
    case 'sem':
      return 0
    case 'blindagem-leve':
      return 1
    case 'pontalete':
      return 2
    case 'descontinuo':
    case 'continuo':
      return 3
    case 'blindagem-pesada':
      return prof < 4 ? 4 : 5
    case 'estaca-prancha':
      return 6
  }
}

/** Largura da vala e da pavimentação (m) pela tabela da CORSAN. */
export function larguraCorsan(diametro: number, prof: number, esc: EscoramentoCorsan): { vala: number; pavimento: number } {
  const linha = TABELA_CORSAN.find((l) => diametro <= l[0]) ?? TABELA_CORSAN[TABELA_CORSAN.length - 1]
  const vala = linha[1][coluna(esc, prof)]
  return { vala, pavimento: Math.round((vala + linha[2]) * 100) / 100 }
}

/* ------------------------------------------------------------------ */
/* ABNT NBR 17015:2023 – Tabela B.1 (esgoto)                            */
/* ------------------------------------------------------------------ */

type Faixas = [number | null, number | null, number | null, number | null]
/**
 * [DN máximo da linha, larguras por faixa de cota de corte (0–2, 2–4, 4–6, 6–8 m)
 * para cada coluna: pontaletes, contínuo e descontínuo, especial, metálico-madeira].
 * DN 1000 / 2–4 m / especial: a norma imprime "2,0"; adotado 2,20 m pela
 * progressão da linha (provável erro tipográfico).
 */
const TABELA_NBR: [number, Faixas, Faixas, Faixas, Faixas][] = [
  [150, [0.65, 0.75, 0.85, 0.95], [0.65, 0.85, 1.05, 1.25], [0.75, 1.05, 1.35, 1.65], [null, null, null, null]],
  [200, [0.7, 0.8, 0.9, 1.0], [0.7, 0.9, 1.1, 1.3], [0.8, 1.1, 1.4, 1.7], [null, 1.75, 1.9, 2.05]],
  [300, [0.8, 0.9, 1.0, 1.1], [0.8, 1.0, 1.2, 1.4], [0.9, 1.2, 1.5, 1.8], [null, 1.85, 2.0, 2.15]],
  [400, [0.9, 1.0, 1.1, 1.2], [1.1, 1.3, 1.5, 1.7], [1.2, 1.5, 1.8, 2.1], [null, 2.15, 2.3, 2.45]],
  [450, [1.0, 1.1, 1.2, 1.3], [1.15, 1.35, 1.55, 1.75], [1.25, 1.55, 1.85, 2.15], [null, 2.25, 2.4, 2.55]],
  [500, [1.1, 1.2, 1.3, 1.4], [1.3, 1.5, 1.7, 1.9], [1.4, 1.7, 2.0, 2.3], [null, 2.35, 2.5, 2.65]],
  [600, [1.2, 1.3, 1.4, 1.5], [1.4, 1.6, 1.8, 2.0], [1.5, 1.8, 2.1, 2.4], [null, 2.45, 2.6, 2.75]],
  [700, [1.3, 1.4, 1.5, 1.6], [1.5, 1.7, 1.9, 2.1], [1.6, 1.9, 2.2, 2.5], [null, 2.55, 2.7, 2.85]],
  [800, [1.4, 1.5, 1.6, 1.7], [1.6, 1.8, 2.0, 2.2], [1.7, 2.0, 2.3, 2.6], [null, 2.65, 2.8, 2.9]],
  [900, [1.5, 1.6, 1.7, 1.8], [1.7, 1.9, 2.1, 2.3], [1.8, 2.1, 2.4, 2.7], [null, 2.75, 2.9, 3.05]],
  [1000, [1.6, 1.7, 1.8, 1.9], [1.8, 2.0, 2.2, 2.4], [1.9, 2.2, 2.5, 2.8], [null, 2.85, 3.0, 3.15]],
]

/**
 * Tipo de escoramento indicativo (tipos da NBR 17015, Anexo C). A NBR 17015
 * exige escoramento acima de 1,25 m mas deixa o tipo ao cálculo do projeto;
 * a escolha por profundidade e solo segue o critério da CORSAN.
 */
export function escoramentoNbr(prof: number, solo: TipoSolo): EscoramentoNbr {
  if (prof <= 1.25) return 'sem'
  if (prof < 2.0) return solo === 'areia' ? 'continuo' : 'pontalete'
  if (prof < 3.0) return solo === 'argila' ? 'descontinuo' : 'continuo'
  if (prof < 6.0) return 'especial'
  return 'metalico'
}

/** Largura da vala (m) pela Tabela B.1 da NBR 17015. */
export function larguraNbr(diametro: number, prof: number, esc: EscoramentoNbr): number {
  const linha = TABELA_NBR.find((l) => diametro <= l[0]) ?? TABELA_NBR[TABELA_NBR.length - 1]
  const faixa = prof < 2 ? 0 : prof < 4 ? 1 : prof < 6 ? 2 : 3
  const col = esc === 'sem' || esc === 'pontalete' ? 1 : esc === 'descontinuo' || esc === 'continuo' ? 2 : esc === 'especial' ? 3 : 4
  // metálico-madeira não tabelado para a faixa/DN: usa o especial
  for (let c = col; c >= 1; c--) {
    const v = (linha[c] as Faixas)[faixa]
    if (v != null) return v
  }
  return diametro / 1000 + 0.6
}

/** Largura de remoção do pavimento (NBR 17015): vala + 0,15 m por lado na rua, 0,10 m no passeio. */
export function larguraPavimentoNbr(vala: number, passeio: boolean): number {
  return Math.round((vala + (passeio ? 0.2 : 0.3)) * 100) / 100
}

/** Distância mínima (m) da borda da vala para depositar o material escavado. */
export function distanciaBotaFora(prof: number, criterio: CriterioBotaFora): number {
  return Math.max(criterio === 'corsan' ? prof : prof / 2, 1.0)
}

export const TEXTO_CRITERIO: Record<CriterioBotaFora, string> = {
  nbr17015:
    'NBR 17015 (4.2.6/4.2.7) e NR-18 (18.7.2.7): material escavado a no mínimo metade da profundidade da borda da vala, nunca a menos de 1,00 m',
  corsan: 'CORSAN (Cap. 04): material escavado a no mínimo a profundidade da vala da borda; NR-18: nunca a menos de 1,00 m',
}

export interface ValaTrecho {
  trechoId: string
  extensao: number
  diametro: number
  existente: boolean
  solo: TipoSolo
  profMontante: number
  profJusante: number
  profMax: number
  /** id do escoramento (tipo sugerido pelo critério ou o do banco de custos escolhido no trecho) */
  escoramento: string
  escoramentoNome: string
  larguraVala: number
  larguraPavimento: number
  /** distância mínima da borda da vala ao material escavado (m) */
  distanciaBotaFora: number
  volume: number
  /** geometria em UTM: contorno da vala e linhas-limite do material, de cada lado */
  contorno: [number, number][]
  limiteEsq: [number, number][]
  limiteDir: [number, number][]
}

export interface OpcoesEscavacao {
  soloPadrao: TipoSolo
  criterio: CriterioBotaFora
  criterioVala?: CriterioVala
  /** o trecho está sob passeio (largura de remoção de pavimento menor na NBR 17015) */
  passeio?: (trechoId: string) => boolean
  /**
   * Escoramento escolhido para o trecho fora do critério (no trecho ou no
   * banco de custos), para a planta mostrar o mesmo do orçamento.
   */
  escoramento?: (trechoId: string, profMax: number) => { id: string; nome: string } | undefined
}

/** Escoramento e larguras de um trecho pelo critério escolhido. */
export function valaPorCriterio(criterio: CriterioVala, diametro: number, hMax: number, solo: TipoSolo, passeio: boolean) {
  if (criterio === 'corsan') {
    const esc = escoramentoCorsan(hMax, solo)
    return { escoramento: esc as TipoEscoramento, ...larguraCorsan(diametro, hMax, esc) }
  }
  // tipo do Manual de Obras de Saneamento (Módulo 05); a largura vem da coluna equivalente da NBR 17015
  const esc = recomendarEscoramento(hMax, solo, 0).principal.id
  const vala = larguraNbr(diametro, hMax, classeNbrMos(esc))
  return { escoramento: esc as TipoEscoramento, vala, pavimento: larguraPavimentoNbr(vala, passeio) }
}

/** Planta de escavação: vala, escoramento e faixa livre de cada trecho. */
export function planoEscavacao(rede: Rede, res: ResultadoCalculo, op: OpcoesEscavacao): ValaTrecho[] {
  const nos = new Map(rede.nos.map((n) => [n.id, n]))
  const trechos = new Map(rede.trechos.map((t) => [t.id, t]))
  const out: ValaTrecho[] = []
  for (const r of res.trechos) {
    const t = trechos.get(r.trechoId)
    const a = t && nos.get(t.noMontante)
    const b = t && nos.get(t.noJusante)
    if (!t || !a || !b) continue
    const solo = t.tipoSolo ?? op.soloPadrao
    const h0 = r.profundidadeValaMontante
    const h1 = r.profundidadeValaJusante
    const hMax = Math.max(h0, h1)
    const { escoramento: esc, vala, pavimento } = valaPorCriterio(op.criterioVala ?? 'nbr17015', r.diametro, hMax, solo, op.passeio?.(t.id) ?? false)
    const escolhido = op.escoramento?.(t.id, hMax)
    const d = distanciaBotaFora(hMax, op.criterio)
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const nx = -(b.y - a.y) / L
    const ny = (b.x - a.x) / L
    const off = (k: number): [[number, number], [number, number]] => [
      [a.x + nx * k, a.y + ny * k],
      [b.x + nx * k, b.y + ny * k],
    ]
    const [e1, e2] = off(vala / 2)
    const [d1, d2] = off(-vala / 2)
    out.push({
      trechoId: t.id,
      extensao: r.extensao,
      diametro: r.diametro,
      existente: r.existente,
      solo,
      profMontante: h0,
      profJusante: h1,
      profMax: hMax,
      escoramento: escolhido?.id ?? esc,
      escoramentoNome: escolhido?.nome ?? NOMES_ESCORAMENTO[esc],
      larguraVala: vala,
      larguraPavimento: pavimento,
      distanciaBotaFora: d,
      volume: (vala * r.extensao * (h0 + h1)) / 2,
      contorno: [e1, e2, d2, d1, e1],
      limiteEsq: off(vala / 2 + d),
      limiteDir: off(-(vala / 2 + d)),
    })
  }
  return out
}
