/**
 * Padrão de poço de visita da CASAN (Anexo 8 – Padrão Poço de Visita em
 * Concreto e Tampão FºFº, "Poços de visita padrão – cortes – detalhes",
 * Grupo 8 – Folha 22).
 *
 * - Tabela "Dimensões dos poços de visita com coletores": o diâmetro do
 *   balão (câmara) sai da profundidade do PV e do maior diâmetro de saída;
 *   vale a linha mais exigente das duas.
 * - Tabela "Altura mínima – tubo de queda": por diâmetro da tubulação que
 *   chega; quedas a partir dessa altura são feitas por tubo de queda.
 * - Tipos 01 a 06 (cortes da folha): 01 = tubo DN 600 com fundo
 *   pré-moldado (ponta seca); 02 = tubo DN 800 em toda a altura; 03 a 05 =
 *   balão DN 1000/1200/1500 com laje de redução e chaminé; 06 = base em
 *   alvenaria de tijolos maciços ou blocos de concreto (coletores DN 700/800).
 */

export type MaterialBalao = 'aneis' | 'alvenaria'

interface LinhaPadraoPV {
  /** profundidade máxima da linha (m); null = sem limite (acima de 4,00 m ou linha só por diâmetro) */
  profMax: number | null
  /** maior diâmetro do coletor de saída (mm) */
  dnMax: number
  /** diâmetro interno do balão (mm) */
  balao: number
  /** diâmetro da base de concreto e da base de brita (mm) */
  baseConcreto: number
  baseBrita: number
  material: MaterialBalao
}

export const PADRAO_PV_CASAN: LinhaPadraoPV[] = [
  { profMax: 1.2, dnMax: 150, balao: 600, baseConcreto: 1300, baseBrita: 1300, material: 'aneis' },
  { profMax: 2.5, dnMax: 300, balao: 800, baseConcreto: 1500, baseBrita: 1500, material: 'aneis' },
  { profMax: 4.0, dnMax: 400, balao: 1000, baseConcreto: 1700, baseBrita: 1700, material: 'aneis' },
  { profMax: null, dnMax: 500, balao: 1200, baseConcreto: 1900, baseBrita: 1900, material: 'aneis' },
  { profMax: null, dnMax: 600, balao: 1500, baseConcreto: 2300, baseBrita: 2300, material: 'aneis' },
  { profMax: null, dnMax: 700, balao: 1500, baseConcreto: 2300, baseBrita: 2300, material: 'alvenaria' },
  { profMax: null, dnMax: 800, balao: 1500, baseConcreto: 2300, baseBrita: 2300, material: 'alvenaria' },
]

/** Altura mínima do tubo de queda (m) por diâmetro da tubulação (mm). */
export const TUBO_QUEDA_CASAN: [number, number][] = [
  [150, 0.7],
  [200, 0.85],
  [250, 1.1],
  [300, 1.25],
  [350, 1.55],
  [400, 1.65],
]

/** Altura a partir da qual a queda é feita por tubo de queda (tabela CASAN; acima de DN 400 usa o último valor). */
export function alturaTuboQueda(dn: number): number {
  for (const [d, h] of TUBO_QUEDA_CASAN) if (dn <= d) return h
  return TUBO_QUEDA_CASAN[TUBO_QUEDA_CASAN.length - 1][1]
}

/** Fundação do PV (cortes da CASAN): lastro de brita (bica corrida) e rachão em solo mole. */
export const FUNDACAO_PV = {
  mole: { lastro: 0.1, rachao: 0.15 },
  bom: { lastro: 0.1, rachao: 0 },
}
/** altura máxima da chaminé, do topo à laje de redução (m), conforme o corte do Tipo 06 */
export const CHAMINE_MAX = 0.9
/** espessura da laje de redução (m) */
export const LAJE_REDUCAO = 0.2

export interface DetalhePV {
  /** tipo do padrão CASAN (1 a 6) */
  tipo: number
  balao: number
  baseConcreto: number
  baseBrita: number
  material: MaterialBalao
  /** diâmetro da chaminé (mm); null quando o tubo do balão vai até o topo (Tipos 01 e 02) */
  chamine: number | null
  /** diâmetro do tampão articulado de ferro dúctil, classe D400 (mm) */
  tampao: number
  /** laje de redução (ex.: "DN1000×DN600") */
  reducao: string | null
  /** alturas indicativas (m): chaminé (até a laje de redução) e câmara do balão */
  alturaChamine: number
  alturaBalao: number
  /** diâmetro que definiu a linha da tabela */
  dnSaida: number
  /** o que levou à linha: profundidade ou diâmetro */
  criterio: 'profundidade' | 'diametro'
  /** fora da tabela (DN > 800): projeto específico */
  especifico: boolean
}

const TIPOS: Record<number, { chamine: number | null; tampao: number }> = {
  600: { chamine: null, tampao: 600 },
  800: { chamine: null, tampao: 600 },
  1000: { chamine: 600, tampao: 600 },
  1200: { chamine: 800, tampao: 800 },
  1500: { chamine: 800, tampao: 800 },
}

/**
 * Detalhe do PV pelo padrão CASAN.
 * @param prof profundidade do PV (terreno ao fundo, m)
 * @param dnSaida maior diâmetro de saída (ou de chegada, no PV final) (mm)
 * @param pontaSeca PV sem tubo chegando (início de coletor): só ele pode ser o Tipo 01 (DN 600)
 */
export function detalharPV(prof: number, dnSaida: number, pontaSeca: boolean): DetalhePV {
  const L = PADRAO_PV_CASAN
  let iProf = prof <= 1.2 + 1e-9 ? 0 : prof <= 2.5 + 1e-9 ? 1 : prof <= 4 + 1e-9 ? 2 : 3
  if (iProf === 0 && !pontaSeca) iProf = 1
  let iDn = L.findIndex((l) => dnSaida <= l.dnMax)
  const especifico = iDn < 0
  if (iDn < 0) iDn = L.length - 1
  if (iDn === 0 && !pontaSeca) iDn = 1
  const i = Math.max(iProf, iDn)
  const l = L[i]
  const tipo = l.balao === 600 ? 1 : l.balao === 800 ? 2 : l.balao === 1000 ? 3 : l.balao === 1200 ? 4 : l.material === 'aneis' ? 5 : 6
  const t = TIPOS[l.balao]
  const comReducao = t.chamine != null
  const alturaChamine = comReducao ? Math.min(CHAMINE_MAX, Math.max(0, prof - LAJE_REDUCAO - 1.2)) : 0
  return {
    tipo,
    balao: l.balao,
    baseConcreto: l.baseConcreto,
    baseBrita: l.baseBrita,
    material: l.material,
    chamine: t.chamine,
    tampao: t.tampao,
    reducao: comReducao ? `DN${l.balao}×DN${t.chamine}` : null,
    alturaChamine,
    alturaBalao: comReducao ? Math.max(0, prof - alturaChamine - LAJE_REDUCAO) : prof,
    dnSaida,
    criterio: iDn > iProf ? 'diametro' : 'profundidade',
    especifico,
  }
}

export const NOME_MATERIAL_BALAO: Record<MaterialBalao, string> = {
  aneis: 'Anéis de concreto',
  alvenaria: 'Alvenaria de tijolos maciços ou blocos de concreto',
}
