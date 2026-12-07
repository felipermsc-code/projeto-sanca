import { dimensionar, escoramentoAutomatico, orcar, planoEscavacao, type BancoCustos, type Orcamento, type ResultadoCalculo, type ValaTrecho } from '../engine'
import { useProjeto } from './store'

/**
 * Memoriza o último cálculo pela identidade das entradas, para que todos os
 * componentes compartilhem o mesmo resultado (o estado é imutável).
 */
function memo<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  let ultA: A | null = null
  let ultR: R
  return (...a: A) => {
    if (!ultA || a.length !== ultA.length || a.some((x, i) => x !== ultA![i])) {
      ultA = a
      ultR = fn(...a)
    }
    return ultR
  }
}
const dimensionarMemo = memo(dimensionar)
const orcarMemo = memo(orcar)

/** Resultado do dimensionamento, recalculado automaticamente a cada alteração. */
export function useResultado(): ResultadoCalculo {
  const rede = useProjeto((s) => s.projeto.rede)
  const parametros = useProjeto((s) => s.projeto.parametros)
  const materiais = useProjeto((s) => s.projeto.materiais)
  return dimensionarMemo(rede, parametros, materiais)
}

/** Quantitativos e orçamento, recalculados a cada alteração. */
export function useOrcamento(): Orcamento {
  const rede = useProjeto((s) => s.projeto.rede)
  const materiais = useProjeto((s) => s.projeto.materiais)
  const banco = useProjeto((s) => s.projeto.banco)
  const berco = useProjeto((s) => s.projeto.parametros.alturaBerco)
  const resultado = useResultado()
  return orcarMemo(rede, resultado, materiais, banco, berco)
}

const planoMemo = memo((rede: Parameters<typeof planoEscavacao>[0], res: ResultadoCalculo, banco: BancoCustos) =>
  planoEscavacao(rede, res, {
    soloPadrao: banco.soloPadrao,
    criterio: banco.criterioBotaFora,
    criterioVala: banco.criterioVala === 'corsan' ? 'corsan' : 'nbr17015',
    passeio: (id) => {
      const t = rede.trechos.find((x) => x.id === id)
      return !!banco.pavimentos.find((p) => p.id === (t?.pavimentoId ?? banco.pavimentoPadraoId))?.passeio
    },
    // o mesmo escoramento do orçamento: o escolhido no trecho, o padrão (automático desligado) ou o do banco (vala manual)
    escoramento: (id, hMax) => {
      const t = rede.trechos.find((x) => x.id === id)
      const e =
        (t?.escoramentoId && banco.escoramentos.find((x) => x.id === t.escoramentoId)) ||
        (!banco.escoramentoAutomatico
          ? banco.escoramentos.find((x) => x.id === banco.escoramentoPadraoId)
          : banco.criterioVala === 'manual'
            ? escoramentoAutomatico(banco, hMax)
            : undefined)
      return e ? { id: e.id, nome: e.nome } : undefined
    },
  }),
)
/** Planta de escavação (vala, escoramento e faixa livre por trecho). */
export function usePlanoEscavacao(): ValaTrecho[] {
  const rede = useProjeto((s) => s.projeto.rede)
  const banco = useProjeto((s) => s.projeto.banco)
  return planoMemo(rede, useResultado(), banco)
}

export const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export type StatusTrecho = 'ok' | 'aviso' | 'erro' | 'pendente'

export function statusPorTrecho(r: ResultadoCalculo): Map<string, StatusTrecho> {
  const m = new Map<string, StatusTrecho>()
  for (const t of r.trechos) m.set(t.trechoId, 'ok')
  for (const o of r.observacoes) {
    if (!o.trechoId) continue
    if (o.nivel === 'erro') m.set(o.trechoId, 'erro')
    else if (m.get(o.trechoId) !== 'erro') m.set(o.trechoId, 'aviso')
  }
  return m
}

export const fmt = (v: number | null | undefined, casas = 2) =>
  v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
