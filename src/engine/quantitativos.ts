/**
 * Quantitativos e orçamento da rede dimensionada.
 *
 * Vala prismática de largura constante por trecho e profundidade variando
 * linearmente entre os PVs (profundidade do coletor + berço).
 */
import { valaPorCriterio, type CriterioBotaFora, type TipoSolo } from './escavacao'
import type { Material, Rede, ResultadoCalculo } from './tipos'

export type TabelaVala = 'pvc' | 'concreto' | 'ceramico'
/** Colunas das tabelas de largura de vala. */
export type ClasseEscoramento = 'sem' | 'descontinuo' | 'especial' | 'metalico'

export interface PrecoTubo {
  materialId: string
  diametro: number
  /** R$/m */
  fornecimento: number
  /** R$/m */
  assentamento: number
  /** largura mínima de vala (m): usada quando maior que a da tabela */
  larguraMinima?: number | null
  codigoFornecimento?: string | null
  codigoAssentamento?: string | null
}

/**
 * Tipo de PV orçado como no SINAPI: base (un, até a profundidade da base),
 * acréscimo por metro além dela e tampão (un).
 */
export interface TipoPV {
  sigla: string
  descricao: string
  /** profundidade coberta pela base (m); o que passar dela é acréscimo */
  profBase: number
  /** R$/un */
  custoBase: number
  /** R$ por metro além da profundidade da base */
  custoAcrescimo: number
  /** R$/un */
  custoTampao: number
  codigoBase?: string | null
  codigoAcrescimo?: string | null
  codigoTampao?: string | null
  /** diâmetro do balão (mm) do padrão CASAN a que o preço se aplica (PV e TQ são orçados pelo balão) */
  balao?: number
  /** material do balão: anéis de concreto (padrão) ou alvenaria */
  materialBalao?: 'aneis' | 'alvenaria'
  /** versões anteriores: custo por metro de profundidade */
  custoPorMetro?: number
  codigo?: string | null
}

/** Preço com código SINAPI. */
export interface CustoCodigo {
  preco: number
  codigo?: string | null
}

export interface Pavimento {
  id: string
  nome: string
  /** R$/m² */
  retirada: number
  /** R$/m² ou R$/m³ (conforme `unidadeRecomposicao`) */
  recomposicao: number
  /** unidade da recomposição: m² (padrão) ou m³ (área × espessura do pavimento, como no SINAPI do asfalto) */
  unidadeRecomposicao?: 'm2' | 'm3'
  /** a composição de recomposição já inclui a demolição/retirada: não gera item de retirada */
  recomposicaoIncluiRetirada?: boolean
  /** pavimento de passeio (NBR 17015: remoção com 0,10 m por lado em vez de 0,15 m) */
  passeio?: boolean
  codigoRetirada?: string | null
  codigoRecomposicao?: string | null
}

export interface Escoramento {
  id: string
  nome: string
  classe: ClasseEscoramento
  /** faixa de profundidade de vala em que é empregado (m) */
  profMin: number
  profMax: number
  /** R$/m² de parede de vala */
  custo: number
  codigo?: string | null
  /**
   * Códigos SINAPI por faixa de profundidade média do trecho [FAIXAS_ESCORAMENTO]
   * × largura da vala [LARGURAS_ESCORAMENTO] (o SINAPI tem uma composição por
   * faixa). Sem eles, vale `codigo` para todos os trechos.
   */
  codigos?: (string | null)[][] | null
}

/** Faixas das composições SINAPI de escoramento de vala (m²). */
export const FAIXAS_ESCORAMENTO = ['0 a 1,5 m', '1,5 a 3,0 m', '3,0 a 4,5 m'] as const
export const LARGURAS_ESCORAMENTO = ['menor que 1,5 m', '1,5 a 2,5 m'] as const
/** Códigos SINAPI 03/2023 de uma família de escoramento: base + 2·faixa + largura. */
export function codigosEscoramento(base: number): string[][] {
  return [0, 1, 2].map((i) => [0, 1].map((j) => String(base + 2 * i + j)))
}

/**
 * Premissas do reaterro e da recomposição (detalhe de vala da NBR 17015,
 * tubos flexíveis). Frações em 0–1. A espessura do leito de assentamento é
 * a altura do berço dos parâmetros de cálculo, que também aprofunda a vala.
 */
export interface PremissasReaterro {
  /** sobrelargura do corte do pavimento por lado (m); null = NBR 17015 (0,15 m na rua, 0,10 m no passeio) */
  sobrelarguraPavimento: number | null
  /** espessura do pavimento removido e reposto (m) */
  espessuraPavimento: number
  /** 1ª e 2ª camadas da envoltória superior, acima da geratriz superior (m) */
  camada1: number
  camada2: number
  /** diâmetro externo / DN */
  fatorDiametroExterno: number
  /** empolamento do material transportado para bota-fora */
  empolamento: number
  /** fração do reaterro final feita com o solo escavado */
  reaproveitamentoReaterro: number
  /** fração do leito e da envoltória feita com o solo escavado (apto) */
  soloAptoEnvoltoria: number
  /** fração da extensão em área pavimentada */
  fracaoPavimentada: number
  /** espessuras de sub-base e de base (BGS) a recompor (m) */
  espessuraSubBase: number
  espessuraBase: number
  /** distância média de transporte até o bota-fora (km) */
  dmt: number
}

export type ServicoReaterro = 'leito' | 'envoltoria' | 'materialSelecionado' | 'materialReaterro' | 'base' | 'subBase' | 'botaFora' | 'transporte'

/** Serviços de reaterro, recomposição e bota-fora: [chave, descrição, unidade]. */
export const SERVICOS_REATERRO: [ServicoReaterro, string, 'm³' | 'm³×km'][] = [
  ['leito', 'Leito de assentamento (lançamento e compactação controlada)', 'm³'],
  ['envoltoria', 'Envoltória lateral e superior (compactação cuidadosa)', 'm³'],
  ['materialSelecionado', 'Fornecimento de material selecionado (leito e envoltória)', 'm³'],
  ['materialReaterro', 'Fornecimento de material para o reaterro final', 'm³'],
  ['subBase', 'Sub-base recomposta e compactada', 'm³'],
  ['base', 'Base de brita graduada simples (BGS) recomposta e compactada', 'm³'],
  ['botaFora', 'Carga, manobra e descarga do material excedente', 'm³'],
  ['transporte', 'Transporte do material excedente até o bota-fora', 'm³×km'],
]

export interface BancoCustos {
  tubos: PrecoTubo[]
  pvs: TipoPV[]
  pavimentos: Pavimento[]
  escoramentos: Escoramento[]
  /**
   * Escavação (R$/m³ e código SINAPI) por faixa de profundidade média do
   * trecho [FAIXAS_ESCAVACAO] × faixa de largura da vala [LARGURAS_ESCAVACAO].
   */
  escavacao: CustoCodigo[][]
  /** reaterro final compactado (R$/m³) */
  reaterro: number
  premissas: PremissasReaterro
  /** preços e códigos SINAPI dos serviços de reaterro, recomposição e bota-fora */
  servicos: Record<ServicoReaterro, CustoCodigo>
  /** % sobre o custo direto */
  bdi: number
  pavimentoPadraoId: string
  escoramentoAutomatico: boolean
  /** escoramento usado quando o automático está desligado */
  escoramentoPadraoId: string
  /** larguras de vala: NBR 17015 (Tabela B.1), tabela de solos da CORSAN ou tabelas por material */
  criterioVala: 'nbr17015' | 'corsan' | 'manual'
  soloPadrao: TipoSolo
  criterioBotaFora: CriterioBotaFora
  /** versões anteriores: códigos da escavação por faixa 0–2/2–4/4–6/>6 m */
  codigosEscavacao?: (string | null)[]
  /** código SINAPI do reaterro final */
  codigoReaterro?: string | null
  /** referência da última importação SINAPI (arquivo, UF, data) */
  referenciaSinapi?: string
}

/** Faixas de profundidade das composições SINAPI de escavação de vala (média montante/jusante). */
export const FAIXAS_ESCAVACAO = ['até 1,5 m', '1,5 a 3,0 m', '3,0 a 4,5 m', '4,5 a 6,0 m', 'acima de 6,0 m'] as const
/** Faixas de largura de vala das composições SINAPI. */
export const LARGURAS_ESCAVACAO = ['menor que 0,8 m', '0,8 a 1,5 m', '1,5 a 2,5 m'] as const
const LIMITES_FAIXA = [1.5, 3, 4.5, 6]

/** Faixa SINAPI de profundidade (índice em FAIXAS_ESCAVACAO) pela profundidade média da vala. */
export function faixaEscavacao(profMedia: number): number {
  let i = 0
  while (i < LIMITES_FAIXA.length && profMedia > LIMITES_FAIXA[i] + 1e-9) i++
  return i
}

/** Faixa SINAPI de largura (índice em LARGURAS_ESCAVACAO); acima de 2,5 m fica na última. */
export function faixaLargura(largura: number): number {
  return largura < 0.8 - 1e-9 ? 0 : largura <= 1.5 + 1e-9 ? 1 : 2
}

/* ------------------------------------------------------------------ */
/* Larguras de vala                                                    */
/* ------------------------------------------------------------------ */

type Linha4 = [number | null, number | null, number | null, number | null]
/** [diâmetro máximo da linha, [prof. 0–2], [prof. 2–4]]; colunas: sem/pontalete, descontínuo/contínuo, especial, metálico-madeira */
type TabelaLarguras = [number, Linha4, Linha4][]

const _ = null
export const LARGURAS_VALA: Record<TabelaVala, TabelaLarguras> = {
  pvc: [
    [150, [0.5, 0.6, 0.65, 0.85], [0.6, 0.7, 0.75, 0.85]],
    [200, [0.55, 0.65, 0.7, 0.9], [0.65, 0.75, 0.8, 0.9]],
    [250, [0.6, 0.7, 0.75, 0.95], [0.7, 0.8, 0.85, 0.95]],
    [300, [0.65, 0.75, 0.8, 1.0], [0.75, 0.85, 0.9, 1.0]],
    [350, [0.7, 0.8, 0.85, 1.05], [0.8, 0.9, 0.95, 1.05]],
    [400, [0.75, 0.85, 0.9, 1.1], [0.85, 0.9, 1.0, 1.1]],
  ],
  concreto: [
    [300, [0.9, 1.0, 1.05, 1.35], [_, 1.1, 1.15, 1.25]],
    [400, [1.0, 1.1, 1.15, 1.35], [_, 1.2, 1.25, 1.35]],
    [500, [1.1, 1.2, 1.25, 1.45], [_, 1.3, 1.35, 1.45]],
    [600, [1.4, 1.5, 1.55, 1.75], [_, 1.6, 1.65, 1.75]],
    [700, [1.5, 1.6, 1.65, 1.85], [_, 1.7, 1.75, 1.85]],
    [800, [1.6, 1.7, 1.75, 1.95], [_, 1.8, 1.85, 1.95]],
    [900, [_, 2.0, 2.05, 2.25], [_, _, _, 2.25]],
    [1000, [_, _, _, _], [_, _, _, 2.4]],
    [1100, [_, _, _, _], [_, _, _, 2.5]],
    [1200, [_, _, _, _], [_, _, _, 2.6]],
    [1500, [_, _, _, _], [_, _, _, 2.9]],
  ],
  ceramico: [
    [100, [0.5, 0.6, 0.65, _], [0.6, 0.7, 0.75, _]],
    [150, [0.7, 0.8, 0.85, 1.05], [0.8, 0.9, 0.95, 1.05]],
    [200, [0.75, 0.85, 0.9, 1.1], [0.85, 0.95, 1.0, 1.1]],
    [250, [0.8, 0.9, 0.95, 1.15], [0.9, 1.0, 1.05, 1.15]],
    [300, [0.85, 0.95, 1.0, 1.2], [0.95, 1.05, 1.1, 1.2]],
    [350, [0.9, 1.0, 1.05, 1.25], [1.0, 1.1, 1.15, 1.25]],
    [400, [0.95, 1.05, 1.1, 1.3], [1.05, 1.15, 1.2, 1.3]],
    [450, [1.0, 1.1, 1.15, 1.35], [1.1, 1.2, 1.25, 1.35]],
  ],
}
const COLUNA: Record<ClasseEscoramento, number> = { sem: 0, descontinuo: 1, especial: 2, metalico: 3 }

/**
 * Largura de vala (m) pela tabela do material, diâmetro (mm), profundidade
 * média da vala (m) e classe do escoramento. Quando a célula da tabela não
 * existe, usa a classe de escoramento seguinte (mais robusta) disponível.
 * Acima de 4 m, acrescenta 0,20 m ao escoramento especial.
 */
export function larguraVala(tabela: TabelaVala, diametro: number, prof: number, classe: ClasseEscoramento): number {
  const t = LARGURAS_VALA[tabela]
  const linha = t.find((l) => diametro <= l[0]) ?? t[t.length - 1]
  const faixas = prof <= 2 ? [linha[1], linha[2]] : [linha[2], linha[1]]
  // primeiro a faixa de profundidade correta (classe pedida ou mais robusta);
  // só então a outra faixa
  for (const f of faixas) {
    for (let c = COLUNA[classe]; c < 4; c++) {
      const v = f[c]
      if (v != null) return v + (prof > 4 && c === COLUNA.especial ? 0.2 : 0)
    }
  }
  // tabela não cobre o diâmetro: regra geral D + 0,60 m
  return diametro / 1000 + 0.6
}

export function tabelaDoMaterial(m: Material | undefined): TabelaVala {
  if (m?.tabelaVala) return m.tabelaVala
  const n = (m?.nome ?? '').toLowerCase()
  if (n.includes('concreto')) return 'concreto'
  if (n.includes('cer')) return 'ceramico'
  return 'pvc'
}

/* ------------------------------------------------------------------ */
/* Cálculo                                                             */
/* ------------------------------------------------------------------ */

export interface QuantTrecho {
  trechoId: string
  extensao: number
  diametro: number
  materialId: string
  profValaMontante: number
  profValaJusante: number
  profValaMedia: number
  larguraVala: number
  /** faixas SINAPI do trecho: profundidade média e largura (uma composição por trecho) */
  faixaEscavacao: number
  faixaLargura: number
  escavacao: number
  /** comprimento real (inclinado) do tubo (m) */
  extensaoReal: number
  volumeTubo: number
  /** camadas da vala (m³): leito, envoltória lateral (sem o tubo) e superior */
  leito: number
  envoltoriaLateral: number
  envoltoriaSuperior: number
  /** reaterro final compactado (m³) */
  reaterro: number
  /** sub-base e base recompostas (m³) */
  subBase: number
  base: number
  /** materiais trazidos de fora (m³, compactado) */
  materialSelecionado: number
  materialReaterro: number
  /** volume transportado para bota-fora, já empolado (m³) */
  botaFora: number
  escoramentoId: string
  areaEscoramento: number
  /** faixa SINAPI do escoramento: [profundidade média, largura] */
  faixaEscoramento: [number, number]
  pavimentoId: string
  areaPavimento: number
  custoDireto: number
}

export interface ItemOrcamento {
  grupo: string
  /** identificador estável do item (para as observações editadas pelo usuário) */
  chave: string
  /** código SINAPI do serviço no banco de custos ('' se não informado) */
  codigo: string
  descricao: string
  /** observação automática (critérios e premissas) */
  observacao: string
  quantidade: number
  unidade: string
  custoUnitario: number
  total: number
}

export interface Orcamento {
  trechos: QuantTrecho[]
  itens: ItemOrcamento[]
  custoDireto: number
  bdi: number
  total: number
  avisos: string[]
}

export const PREMISSAS_PADRAO: PremissasReaterro = {
  sobrelarguraPavimento: null,
  espessuraPavimento: 0.05,
  camada1: 0.15,
  camada2: 0.15,
  fatorDiametroExterno: 1,
  empolamento: 1.2,
  reaproveitamentoReaterro: 1,
  soloAptoEnvoltoria: 0,
  fracaoPavimentada: 1,
  espessuraSubBase: 0,
  espessuraBase: 0.05,
  dmt: 10,
}

/** Pavimento com estrutura (base/sub-base) a recompor: leito de rua com custo de recomposição. */
export function pavimentado(p: Pavimento | undefined): boolean {
  return !!p && !p.passeio && p.recomposicao > 0
}

/**
 * Camadas da vala conforme o detalhe de reaterro da NBR 17015 (tubo
 * flexível), de baixo para cima: leito de assentamento, envoltória lateral
 * (até a geratriz superior), envoltória superior em duas camadas, reaterro
 * final e, na parte pavimentada, sub-base, base e pavimento. Onde a vala é
 * rasa demais, as camadas de cima são cortadas. A escavação usa a extensão
 * horizontal; tubo, leito e envoltória, o comprimento real inclinado.
 */
export function camadasVala(
  L: number,
  desnivel: number,
  B: number,
  h0: number,
  h1: number,
  diametro: number,
  leito: number,
  pr: PremissasReaterro,
  comPavimento: boolean,
) {
  const Lr = Math.hypot(L, desnivel)
  const k = L > 0 ? Lr / L : 1
  const De = (diametro / 1000) * pr.fatorDiametroExterno
  const areaTubo = (Math.PI * De * De) / 4
  const envSup = pr.camada1 + pr.camada2
  const fp = comPavimento ? pr.fracaoPavimentada : 0
  const estrutura = pr.espessuraPavimento + pr.espessuraBase + pr.espessuraSubBase
  let vLeito = 0
  let vLat = 0
  let vTubo = 0
  let vSup = 0
  let vSub = 0
  let vBase = 0
  let vReat = 0
  const N = 100
  const dx = L / N
  for (let i = 0; i < N; i++) {
    const h = h0 + ((h1 - h0) * (i + 0.5)) / N
    let resto = h
    const eL = Math.min(leito, resto)
    resto -= eL
    const eLat = Math.min(De, resto)
    resto -= eLat
    // estrutura do pavimento tem prioridade sobre a envoltória superior e o reaterro
    const est = Math.min(estrutura, resto)
    const eSub = Math.max(0, Math.min(pr.espessuraSubBase, est - pr.espessuraPavimento - pr.espessuraBase))
    const eBase = Math.max(0, Math.min(pr.espessuraBase, est - pr.espessuraPavimento))
    const livre = resto - est * fp
    const eSup = Math.min(envSup, livre)
    const tubo = De > 0 ? areaTubo * (eLat / De) : 0
    vLeito += B * eL * dx * k
    vTubo += tubo * dx * k
    vLat += (B * eLat - tubo) * dx * k
    vSup += B * eSup * dx * k
    vSub += B * eSub * fp * dx
    vBase += B * eBase * fp * dx
    vReat += B * Math.max(0, livre - eSup) * dx
  }
  const selecionado = vLeito + vLat + vSup
  const reaproveitado = vReat * pr.reaproveitamentoReaterro + selecionado * pr.soloAptoEnvoltoria
  // volume escavado = soma das camadas, do tubo e do pavimento removido
  const escavado = B * ((h0 + h1) / 2) * L
  return {
    extensaoReal: Lr,
    volumeTubo: vTubo,
    leito: vLeito,
    envoltoriaLateral: vLat,
    envoltoriaSuperior: vSup,
    reaterro: vReat,
    subBase: vSub,
    base: vBase,
    materialSelecionado: selecionado * (1 - pr.soloAptoEnvoltoria),
    materialReaterro: vReat * (1 - pr.reaproveitamentoReaterro),
    botaFora: Math.max(0, escavado - reaproveitado) * pr.empolamento,
  }
}

export function escoramentoAutomatico(banco: BancoCustos, profMax: number): Escoramento | undefined {
  const lista = banco.escoramentos
  return (
    lista.find((e) => profMax >= e.profMin - 1e-9 && profMax <= e.profMax + 1e-9) ??
    [...lista].sort((a, b) => b.profMax - a.profMax)[0]
  )
}

export function orcar(
  rede: Rede,
  res: ResultadoCalculo,
  materiais: Material[],
  banco: BancoCustos,
  /** espessura do leito de assentamento = altura do berço dos parâmetros (m) */
  alturaBerco = 0,
): Orcamento {
  const pr = { ...PREMISSAS_PADRAO, ...banco.premissas }
  const avisos: string[] = []
  const mats = new Map(materiais.map((m) => [m.id, m]))
  const trechos = new Map(rede.trechos.map((t) => [t.id, t]))
  const pav = new Map(banco.pavimentos.map((p) => [p.id, p]))
  const esc = new Map(banco.escoramentos.map((e) => [e.id, e]))
  const precoTubo = (mid: string, d: number) => banco.tubos.find((p) => p.materialId === mid && p.diametro === d)

  const qt: QuantTrecho[] = []
  for (const r of res.trechos) {
    const t = trechos.get(r.trechoId)
    if (!t || r.existente) continue // rede existente não entra no orçamento
    const L = r.extensao
    const h0 = r.profundidadeValaMontante
    const h1 = r.profundidadeValaJusante
    const hMed = (h0 + h1) / 2
    const hMax = Math.max(h0, h1)
    const p = (t.pavimentoId && pav.get(t.pavimentoId)) || pav.get(banco.pavimentoPadraoId) || banco.pavimentos[0]
    const larg =
      banco.criterioVala === 'manual'
        ? null
        : valaPorCriterio(banco.criterioVala, r.diametro, hMax, t.tipoSolo ?? banco.soloPadrao, !!p?.passeio)
    const e =
      (t.escoramentoId && esc.get(t.escoramentoId)) ||
      (banco.escoramentoAutomatico
        ? larg
          ? esc.get(larg.escoramento)
          : escoramentoAutomatico(banco, hMax)
        : esc.get(banco.escoramentoPadraoId)) ||
      banco.escoramentos[0]
    if (larg && banco.escoramentoAutomatico && !t.escoramentoId && !esc.get(larg.escoramento))
      avisos.push(`Escoramento "${larg.escoramento}" não está no banco de custos (sem custo)`)
    const pt = precoTubo(r.materialId, r.diametro)
    const B = larg
      ? larg.vala
      : Math.max(larguraVala(tabelaDoMaterial(mats.get(r.materialId)), r.diametro, hMed, e?.classe ?? 'sem'), pt?.larguraMinima ?? 0)
    const fe = faixaEscavacao(hMed)
    const fl = faixaLargura(B)
    const escavacao = B * hMed * L
    const c = camadasVala(L, r.cotaColetorMontante - r.cotaColetorJusante, B, h0, h1, r.diametro, alturaBerco, pr, pavimentado(p))
    const areaEscoramento = 2 * L * hMed
    const sobrelargura = pr.sobrelarguraPavimento
    const largPav = sobrelargura != null ? B + 2 * sobrelargura : larg ? larg.pavimento : B
    const areaPavimento = largPav * L * pr.fracaoPavimentada
    if (!pt) avisos.push(`Sem preço para tubo ${mats.get(r.materialId)?.nome ?? r.materialId} DN ${r.diametro}`)
    const sv = (k: ServicoReaterro) => banco.servicos[k]?.preco ?? 0
    const custoDireto =
      escavacao * (banco.escavacao[fe]?.[fl]?.preco ?? 0) +
      c.leito * sv('leito') +
      (c.envoltoriaLateral + c.envoltoriaSuperior) * sv('envoltoria') +
      c.reaterro * banco.reaterro +
      c.materialSelecionado * sv('materialSelecionado') +
      c.materialReaterro * sv('materialReaterro') +
      c.subBase * sv('subBase') +
      c.base * sv('base') +
      c.botaFora * (sv('botaFora') + sv('transporte') * pr.dmt) +
      areaEscoramento * (e?.custo ?? 0) +
      areaPavimento * (p?.recomposicaoIncluiRetirada ? 0 : (p?.retirada ?? 0)) +
      areaPavimento * (p?.unidadeRecomposicao === 'm3' ? pr.espessuraPavimento : 1) * (p?.recomposicao ?? 0) +
      c.extensaoReal * ((pt?.fornecimento ?? 0) + (pt?.assentamento ?? 0))
    qt.push({
      trechoId: r.trechoId,
      extensao: L,
      diametro: r.diametro,
      materialId: r.materialId,
      profValaMontante: h0,
      profValaJusante: h1,
      profValaMedia: hMed,
      larguraVala: B,
      faixaEscavacao: fe,
      faixaLargura: fl,
      escavacao,
      ...c,
      escoramentoId: e?.id ?? '',
      areaEscoramento,
      faixaEscoramento: [Math.min(fe, 2), B < 1.5 - 1e-9 ? 0 : 1],
      pavimentoId: p?.id ?? '',
      areaPavimento,
      custoDireto,
    })
  }

  // ---------- planilha orçamentária ----------
  const itens: ItemOrcamento[] = []
  const item = (grupo: string, chave: string, descricao: string, quantidade: number, unidade: string, custoUnitario: number, observacao = '', codigo?: string | null) => {
    if (quantidade <= 1e-9) return
    itens.push({ grupo, chave, codigo: codigo?.trim() || '', descricao, quantidade, unidade, custoUnitario, total: quantidade * custoUnitario, observacao })
  }
  const cm = (m: number) => `${Math.round(m * 100)} cm`
  const pct = (f: number) => `${Math.round(f * 100)}%`
  const br2 = (v: number) => v.toFixed(2).replace('.', ',')

  const tubos = new Map<string, { mid: string; d: number; L: number }>()
  for (const q of qt) {
    const k = `${q.materialId}|${q.diametro}`
    const x = tubos.get(k) ?? { mid: q.materialId, d: q.diametro, L: 0 }
    x.L += q.extensaoReal
    tubos.set(k, x)
  }
  for (const { mid, d, L } of [...tubos.values()].sort((a, b) => a.mid.localeCompare(b.mid) || a.d - b.d)) {
    const pt = precoTubo(mid, d)
    const nome = `${mats.get(mid)?.nome ?? mid} DN ${d}`
    const obs = 'Extensão real (inclinada) dos trechos'
    item('Tubulação', `tubo-forn|${mid}|${d}`, `Fornecimento de tubo ${nome}`, L, 'm', pt?.fornecimento ?? 0, obs, pt?.codigoFornecimento)
    item('Tubulação', `tubo-assent|${mid}|${d}`, `Assentamento de tubo ${nome}`, L, 'm', pt?.assentamento ?? 0, obs, pt?.codigoAssentamento)
  }

  // PV e TQ: pelo diâmetro do balão do padrão CASAN (preço por balão no banco); demais tipos pela sigla
  const pvs = new Map<string, number[]>()
  const nomeNo = new Map(rede.nos.map((n) => [n.id, n.nome]))
  const nosPorItem = new Map<string, string[]>()
  const quedas: { no: string; h: number }[] = []
  for (const n of res.nos) {
    if (n.existente) continue
    const d = n.detalhe
    const porBalao = d ? banco.pvs.find((p) => p.balao === d.balao && (p.materialBalao ?? 'aneis') === d.material) : undefined
    const sigla = porBalao?.sigla ?? n.tipoSugerido
    pvs.set(sigla, [...(pvs.get(sigla) ?? []), n.profundidade])
    nosPorItem.set(sigla, [...(nosPorItem.get(sigla) ?? []), nomeNo.get(n.noId) ?? n.noId])
    if (n.tipoSugerido === 'TQ') quedas.push({ no: nomeNo.get(n.noId) ?? n.noId, h: n.quedaMaxima })
  }
  const GP = 'Poços de visita e similares'
  for (const [sigla, profs] of [...pvs].sort()) {
    const tipo = banco.pvs.find((p) => p.sigla === sigla)
    if (!tipo) avisos.push(`Tipo de PV ${sigla} sem custo no banco`)
    const nome = `${tipo?.descricao ?? sigla} (${sigla})`
    const lista = `PVs: ${(nosPorItem.get(sigla) ?? []).join(', ')}`
    const n = profs.length
    const pb = tipo?.profBase ?? 0
    const acrescimo = profs.reduce((s, h) => s + Math.max(0, h - pb), 0)
    const comAcrescimo = profs.filter((h) => h > pb + 1e-9).length
    const media = profs.reduce((s, h) => s + h, 0) / n
    const criterioBalao = tipo?.balao ? `balão Ø ${br2(tipo.balao / 1000)} m pelo padrão CASAN (profundidade e DN de saída); ` : ''
    item(GP, `pv-base|${sigla}`, `Base de ${nome}`, n, 'un', tipo?.custoBase ?? 0,
      `${criterioBalao}${n} un; base até ${br2(pb)} m de profundidade, sem tampão (como na composição SINAPI); profundidade média ${br2(media)} m. ${lista}`, tipo?.codigoBase)
    item(GP, `pv-acresc|${sigla}`, `Acréscimo de profundidade de ${nome}`, acrescimo, 'm', tipo?.custoAcrescimo ?? 0,
      `Soma das profundidades (terreno ao fundo) além de ${br2(pb)} m, em ${comAcrescimo} de ${n} un`, tipo?.codigoAcrescimo)
    item(GP, `pv-tampao|${sigla}`, `Tampão de ${nome}`, n, 'un', tipo?.custoTampao ?? 0, '1 tampão por unidade (orçado à parte da base, como no SINAPI)', tipo?.codigoTampao)
  }
  if (quedas.length) {
    const tq = banco.pvs.find((p) => p.sigla === 'TUBO-QUEDA')
    const soma = quedas.reduce((s, q) => s + q.h, 0)
    const lista = quedas.map((q) => `${q.no} (${br2(q.h)} m)`).join(', ')
    item(GP, 'pv-base|TUBO-QUEDA', 'Tubo de queda (conexões e fixação)', quedas.length, 'un', tq?.custoBase ?? 0, `Um por PV com queda acima da altura mínima${res.nos.some((n) => n.limiteQueda) ? '' : ''}: ${lista}`, tq?.codigoBase)
    item(GP, 'pv-acresc|TUBO-QUEDA', 'Tubo de queda (tubulação vertical)', soma, 'm', tq?.custoAcrescimo ?? 0, `Soma das alturas de queda: ${lista}`, tq?.codigoAcrescimo)
  }

  const MT = 'Movimento de terra'
  const nomeTrecho = new Map(rede.trechos.map((t) => [t.id, t.nome]))
  FAIXAS_ESCAVACAO.forEach((f, i) =>
    LARGURAS_ESCAVACAO.forEach((lg, j) => {
      const ts = qt.filter((q) => q.faixaEscavacao === i && q.faixaLargura === j)
      const cc = banco.escavacao[i]?.[j]
      item(
        MT,
        `escavacao|${i}|${j}`,
        `Escavação mecanizada de vala, profundidade ${f}, largura ${lg}`,
        ts.reduce((s, q) => s + q.escavacao, 0),
        'm³',
        cc?.preco ?? 0,
        `Uma composição por trecho, pela profundidade média montante/jusante (critério SINAPI); volume pela extensão horizontal; larguras da ${
          banco.criterioVala === 'nbr17015' ? 'NBR 17015 (Tabela B.1)' : banco.criterioVala === 'corsan' ? 'tabela da CORSAN' : 'tabela do material'
        }. Trechos: ${ts.map((q) => nomeTrecho.get(q.trechoId) ?? q.trechoId).join(', ')}`,
        cc?.codigo,
      )
    }),
  )
  const soma = (f: (q: QuantTrecho) => number) => qt.reduce((s, q) => s + f(q), 0)
  const sv = (k: ServicoReaterro) => banco.servicos[k]?.preco ?? 0
  item(MT, 'leito', 'Leito de assentamento', soma((q) => q.leito), 'm³', sv('leito'), `Material selecionado (Anexo E da NBR 17015), e = ${cm(alturaBerco)}, compactação controlada`, banco.servicos.leito?.codigo)
  item(MT, 'envoltoria-lateral', 'Envoltória lateral do tubo', soma((q) => q.envoltoriaLateral), 'm³', sv('envoltoria'), 'Material selecionado, compactação cuidadosa, sem deformar ou deslocar o tubo; descontado o volume do tubo', banco.servicos.envoltoria?.codigo)
  item(
    MT,
    'envoltoria-superior',
    'Envoltória superior',
    soma((q) => q.envoltoriaSuperior),
    'm³',
    sv('envoltoria'),
    `${cm(pr.camada1 + pr.camada2)} acima da geratriz superior, em camadas de ${cm(pr.camada1)} e ${cm(pr.camada2)}; compactação cuidadosa (manual ou adensamento hidráulico)`,
    banco.servicos.envoltoria?.codigo,
  )
  item(MT, 'reaterro', 'Reaterro final compactado', soma((q) => q.reaterro), 'm³', banco.reaterro, 'Camadas ≤ 20 cm, GC ≥ 95% do Proctor Normal (quando não especificado em projeto)', banco.codigoReaterro)
  item(MT, 'material-selecionado', 'Fornecimento de material selecionado para leito e envoltória', soma((q) => q.materialSelecionado), 'm³', sv('materialSelecionado'), `Solo escavado apto ao leito/envoltória: ${pct(pr.soloAptoEnvoltoria)}`, banco.servicos.materialSelecionado?.codigo)
  item(MT, 'material-reaterro', 'Fornecimento de material para o reaterro final', soma((q) => q.materialReaterro), 'm³', sv('materialReaterro'), `Reaproveitamento do solo escavado: ${pct(pr.reaproveitamentoReaterro)}`, banco.servicos.materialReaterro?.codigo)
  const bf = soma((q) => q.botaFora)
  item(MT, 'bota-fora', 'Carga, manobra e descarga do material excedente', bf, 'm³', sv('botaFora'), `Escavação menos o solo reaproveitado, com empolamento de ${pct(pr.empolamento - 1)} (volume solto)`, banco.servicos.botaFora?.codigo)
  item(MT, 'transporte', 'Transporte do material excedente até o bota-fora', bf * pr.dmt, 'm³×km', sv('transporte'), `${br2(bf)} m³ (empolado) × DMT de ${br2(pr.dmt)} km`, banco.servicos.transporte?.codigo)

  const obsEsc = (ts: QuantTrecho[]) =>
    `Área das duas paredes da vala (2 × extensão × profundidade média); obrigatório acima de 1,25 m (NR-18). ${
      banco.criterioVala === 'nbr17015' && banco.escoramentoAutomatico ? 'Tipo recomendado pelo Manual de Obras de Saneamento, Módulo 05, como na planta de escavação. ' : ''
    }Trechos: ${ts.map((q) => nomeTrecho.get(q.trechoId) ?? q.trechoId).join(', ')}`
  for (const e of banco.escoramentos) {
    if (!(e.custo > 0)) continue
    const ts = qt.filter((q) => q.escoramentoId === e.id && q.areaEscoramento > 0)
    if (!e.codigos) {
      item('Escoramento', `escoramento|${e.id}`, `Escoramento ${e.nome}`, ts.reduce((s, q) => s + q.areaEscoramento, 0), 'm²', e.custo, obsEsc(ts), e.codigo)
      continue
    }
    FAIXAS_ESCORAMENTO.forEach((f, i) =>
      LARGURAS_ESCORAMENTO.forEach((lg, j) => {
        const tf = ts.filter((q) => q.faixaEscoramento[0] === i && q.faixaEscoramento[1] === j)
        if (!tf.length) return
        const acima = i === 2 && tf.some((q) => q.profValaMedia > 4.5 + 1e-9) ? ' Profundidade acima de 4,5 m: sem faixa no SINAPI, adotada a de 3,0 a 4,5 m.' : ''
        item(
          'Escoramento',
          `escoramento|${e.id}|${i}|${j}`,
          `Escoramento ${e.nome}, profundidade ${f}, largura ${lg}`,
          tf.reduce((s, q) => s + q.areaEscoramento, 0),
          'm²',
          e.custo,
          `Uma composição por trecho, pela profundidade média e largura da vala (critério SINAPI). ${obsEsc(tf)}.${acima}`,
          e.codigos?.[i]?.[j] ?? e.codigo,
        )
      }),
    )
  }
  const sobre = pr.sobrelarguraPavimento
  const obsCorte = `Largura da vala + ${sobre != null ? `${br2(sobre)} m` : '0,15 m (rua) / 0,10 m (passeio)'} por lado; ${pct(pr.fracaoPavimentada)} da extensão pavimentada`
  for (const p of banco.pavimentos) {
    const a = qt.filter((q) => q.pavimentoId === p.id).reduce((s, q) => s + q.areaPavimento, 0)
    if (!p.recomposicaoIncluiRetirada) item('Pavimentação', `pav-retirada|${p.id}`, `Retirada de pavimento – ${p.nome}`, p.retirada > 0 ? a : 0, 'm²', p.retirada, obsCorte, p.codigoRetirada)
    const m3 = p.unidadeRecomposicao === 'm3'
    const obsRecomp = [
      obsCorte,
      m3 ? `volume = área × espessura de ${cm(pr.espessuraPavimento)}` : `espessura ${cm(pr.espessuraPavimento)}`,
      p.recomposicaoIncluiRetirada ? 'a composição inclui a demolição/retirada (sem item de retirada à parte)' : '',
    ].filter(Boolean).join('; ')
    item('Pavimentação', `pav-recomp|${p.id}`, `Recomposição de pavimento – ${p.nome}`, p.recomposicao > 0 ? (m3 ? a * pr.espessuraPavimento : a) : 0, m3 ? 'm³' : 'm²', p.recomposicao, obsRecomp, p.codigoRecomposicao)
  }
  item('Pavimentação', 'sub-base', 'Sub-base recomposta e compactada', soma((q) => q.subBase), 'm³', sv('subBase'), `e = ${cm(pr.espessuraSubBase)}, conforme a estrutura da via`, banco.servicos.subBase?.codigo)
  item('Pavimentação', 'base', 'Base de brita graduada simples (BGS) recomposta e compactada', soma((q) => q.base), 'm³', sv('base'), `e = ${cm(pr.espessuraBase)}, ≥ 100% da densidade aparente máxima de laboratório`, banco.servicos.base?.codigo)

  const custoDireto = itens.reduce((s, i) => s + i.total, 0)
  const bdi = (custoDireto * banco.bdi) / 100
  return { trechos: qt, itens, custoDireto, bdi, total: custoDireto + bdi, avisos: [...new Set(avisos)] }
}

/**
 * Grava o código SINAPI de um item da planilha no lugar de origem do banco
 * de custos (pela `chave` do item). Itens sem lugar no banco ficam como estão.
 */
export function definirCodigoItem(banco: BancoCustos, chave: string, codigo: string): BancoCustos {
  const c = codigo.trim() || null
  const [tipo, a, b, col] = chave.split('|')
  const servico = (k: ServicoReaterro): BancoCustos => ({ ...banco, servicos: { ...banco.servicos, [k]: { ...banco.servicos[k], codigo: c } } })
  const tubo = (campo: 'codigoFornecimento' | 'codigoAssentamento'): BancoCustos => {
    const d = Number(b)
    const existe = banco.tubos.some((t) => t.materialId === a && t.diametro === d)
    const tubos = existe
      ? banco.tubos.map((t) => (t.materialId === a && t.diametro === d ? { ...t, [campo]: c } : t))
      : [...banco.tubos, { materialId: a, diametro: d, fornecimento: 0, assentamento: 0, [campo]: c }]
    return { ...banco, tubos }
  }
  switch (tipo) {
    case 'tubo-forn':
      return tubo('codigoFornecimento')
    case 'tubo-assent':
      return tubo('codigoAssentamento')
    case 'pv-base':
      return { ...banco, pvs: banco.pvs.map((p) => (p.sigla === a ? { ...p, codigoBase: c } : p)) }
    case 'pv-acresc':
      return { ...banco, pvs: banco.pvs.map((p) => (p.sigla === a ? { ...p, codigoAcrescimo: c } : p)) }
    case 'pv-tampao':
      return { ...banco, pvs: banco.pvs.map((p) => (p.sigla === a ? { ...p, codigoTampao: c } : p)) }
    case 'escavacao':
      return {
        ...banco,
        escavacao: banco.escavacao.map((linha, i) => linha.map((x, j) => (i === Number(a) && j === Number(b) ? { ...x, codigo: c } : x))),
      }
    case 'escoramento':
      return {
        ...banco,
        escoramentos: banco.escoramentos.map((e) =>
          e.id !== a
            ? e
            : b != null && e.codigos
              ? { ...e, codigos: e.codigos.map((l, i) => l.map((x, j) => (i === Number(b) && j === Number(col) ? c : x))) }
              : { ...e, codigo: c },
        ),
      }
    case 'pav-retirada':
      return { ...banco, pavimentos: banco.pavimentos.map((p) => (p.id === a ? { ...p, codigoRetirada: c } : p)) }
    case 'pav-recomp':
      return { ...banco, pavimentos: banco.pavimentos.map((p) => (p.id === a ? { ...p, codigoRecomposicao: c } : p)) }
    case 'reaterro':
      return { ...banco, codigoReaterro: c }
    case 'leito':
      return servico('leito')
    case 'envoltoria-lateral':
    case 'envoltoria-superior':
      return servico('envoltoria')
    case 'material-selecionado':
      return servico('materialSelecionado')
    case 'material-reaterro':
      return servico('materialReaterro')
    case 'bota-fora':
      return servico('botaFora')
    case 'transporte':
      return servico('transporte')
    case 'sub-base':
      return servico('subBase')
    case 'base':
      return servico('base')
  }
  return banco
}
