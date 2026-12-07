/** Quadro de PVs pelo padrão CASAN: uma linha por PV/TQ, usada na tela, no CSV e no memorial. */
import { NOME_MATERIAL_BALAO, type DetalhePV, type ResultadoCalculo } from '../engine'
import { fmt } from './resultado'
import type { Projeto } from './store'

export interface LinhaQuadroPV {
  noId: string
  nome: string
  sigla: string
  cotaTerreno: number
  cotaFundo: number
  profundidade: number
  queda: number
  limiteQueda: number
  tuboQueda: boolean
  d: DetalhePV
}

export function linhasQuadroPV(p: Projeto, r: ResultadoCalculo): LinhaQuadroPV[] {
  const nomes = new Map(p.rede.nos.map((n) => [n.id, n.nome]))
  return r.nos
    .filter((n) => n.detalhe && !n.existente)
    .map((n) => ({
      noId: n.noId,
      nome: nomes.get(n.noId) ?? n.noId,
      sigla: n.tipoSugerido,
      cotaTerreno: n.cotaTerreno,
      cotaFundo: n.cotaFundo,
      profundidade: n.profundidade,
      queda: n.quedaMaxima,
      limiteQueda: n.limiteQueda,
      tuboQueda: n.tipoSugerido === 'TQ',
      d: n.detalhe!,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }))
}

const mm = (v: number | null) => (v == null ? '–' : String(v))

/** Colunas do quadro: título e valor formatado. */
export const COLUNAS_QUADRO_PV: [string, (l: LinhaQuadroPV) => string][] = [
  ['PV', (l) => `${l.sigla} ${l.nome}`],
  ['Tipo CASAN', (l) => (l.d.especifico ? 'Projeto específico' : `Tipo ${String(l.d.tipo).padStart(2, '0')}`)],
  ['CT (m)', (l) => fmt(l.cotaTerreno, 3)],
  ['CF (m)', (l) => fmt(l.cotaFundo, 3)],
  ['Prof. (m)', (l) => fmt(l.profundidade)],
  ['DN saída (mm)', (l) => mm(l.d.dnSaida)],
  ['Balão Ø (mm)', (l) => mm(l.d.balao)],
  ['Definido por', (l) => (l.d.criterio === 'diametro' ? 'DN de saída' : 'profundidade')],
  ['Chaminé Ø (mm)', (l) => mm(l.d.chamine)],
  ['Laje de redução', (l) => l.d.reducao ?? '–'],
  ['Alt. chaminé (m)', (l) => (l.d.chamine ? fmt(l.d.alturaChamine) : '–')],
  ['Alt. câmara (m)', (l) => fmt(l.d.alturaBalao)],
  ['Tampão', (l) => `FºFº D400 Ø${l.d.tampao}`],
  ['Base concreto Ø (mm)', (l) => mm(l.d.baseConcreto)],
  ['Base brita Ø (mm)', (l) => mm(l.d.baseBrita)],
  ['Material do balão', (l) => NOME_MATERIAL_BALAO[l.d.material]],
  ['Queda (m)', (l) => (l.queda > 0.0005 ? fmt(l.queda) : '–')],
  ['Tubo de queda', (l) => (l.tuboQueda ? `Sim (≥ ${fmt(l.limiteQueda)} m)` : 'Não')],
]
