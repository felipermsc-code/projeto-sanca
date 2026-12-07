import { create } from 'zustand'
import {
  BANCO_PADRAO,
  completarCodigos,
  BASE_VAZIA,
  indiceDe,
  MATERIAIS_PADRAO,
  type BaseTopografica,
  type BancoCustos,
  PARAMETROS_PADRAO,
  type Material,
  type No,
  type ParametrosCalculo,
  type Rede,
  type Trecho,
} from '../engine'
import { deUTM, fusoPara, paraUTM, type FusoUTM } from './geo'
import { georreferenciarProjeto, type AlvoGeorref, type ParGeo, type ResultadoGeorref } from './georref'
import { carregarLocal, salvarLocal } from './persistencia'

export interface Projeto {
  versao: 1
  nome: string
  fuso: FusoUTM | null
  rede: Rede
  parametros: ParametrosCalculo
  materiais: Material[]
  banco: BancoCustos
  /** curvas de nível, ruas e pontos cotados importados (UTM) */
  base?: BaseTopografica
  /** posição dos rótulos dos PVs em relação ao PV (m); fora da rede para não refazer o cálculo */
  rotulos?: Record<string, { dx: number; dy: number }>
  /** observações da planilha orçamentária editadas pelo usuário, por chave do item */
  obsOrcamento?: Record<string, string>
}

export type Ferramenta = 'selecionar' | 'tracar'
export type Aba = 'mapa' | 'nos' | 'trechos' | 'resultados' | 'pvs' | 'perfil' | 'planta' | 'escavacao' | 'orcamento' | 'observacoes'
export type Selecao = { tipo: 'no' | 'trecho'; id: string } | null

const LIMITE_HISTORICO = 100

export function projetoNovo(): Projeto {
  return {
    versao: 1,
    nome: 'Novo projeto',
    fuso: null,
    rede: { nos: [], trechos: [] },
    parametros: structuredClone(PARAMETROS_PADRAO),
    materiais: structuredClone(MATERIAIS_PADRAO),
    banco: structuredClone(BANCO_PADRAO),
  }
}

/**
 * Cota do terreno automática pela base topográfica (se houver), exceto
 * quando o usuário digitou a cota.
 */
function comCotaAutomatica(p: Projeto, n: No): No {
  if (!p.base || n.cotaOrigem === 'manual') return n
  const c = indiceDe(p.base).cota(n.x, n.y)
  if (!c) return n
  return { ...n, cotaTerreno: Math.round(c.z * 1000) / 1000, cotaOrigem: c.origem }
}

/** Completa campos ausentes de projetos salvos em versões anteriores. */
export function normalizar(p: Partial<Projeto>): Projeto {
  const base = projetoNovo()
  return {
    ...base,
    ...p,
    versao: 1,
    rede: p.rede ?? base.rede,
    parametros: { ...base.parametros, ...(p.parametros ?? {}) },
    materiais: p.materiais?.length ? p.materiais : base.materiais,
    banco: normalizarBanco(p.banco),
  }
}

/**
 * Completa um banco de custos salvo em versão anterior (ou importado):
 * campos novos, conversão para o modelo SINAPI e códigos padrão vazios.
 */
export function normalizarBanco(b?: Partial<BancoCustos>): BancoCustos {
  const base = BANCO_PADRAO
  // códigos SINAPI padrão preenchem os que estiverem vazios
  return completarCodigos({
    ...structuredClone(base),
    ...(b ?? {}),
    premissas: { ...base.premissas, ...(b?.premissas ?? {}) },
    servicos: { ...base.servicos, ...(b?.servicos ?? {}) },
    // critério antigo "nr18" (h/2) passa a ser NBR 17015 (h/2, mínimo 1 m)
    ...((b?.criterioBotaFora as string) === 'nr18' ? { criterioBotaFora: 'nbr17015' as const } : {}),
    // acrescenta escoramentos padrão que não existiam em versões anteriores
    escoramentos: [
      ...(b?.escoramentos ?? base.escoramentos),
      ...base.escoramentos.filter((e) => b?.escoramentos && !b.escoramentos.some((x) => x.id === e.id)),
    ],
  })
}

function proximoId(itens: { id: string }[]): string {
  let max = 0
  for (const i of itens) {
    const n = parseInt(i.id, 10)
    if (Number.isFinite(n) && n > max) max = n
  }
  return String(max + 1)
}

interface Estado {
  projeto: Projeto
  passado: Projeto[]
  futuro: Projeto[]
  ferramenta: Ferramenta
  aba: Aba
  selecao: Selecao
  /** nó a partir do qual o traçado continua */
  tracandoDe: string | null
  mensagem: string | null
  /** muda quando um projeto é aberto (para o mapa se reenquadrar) */
  carga: number

  alterar: (fn: (p: Projeto) => Projeto) => void
  /** registra um ponto do histórico sem alterar (ex.: início de arrasto) */
  marcarHistorico: () => void
  alterarSemHistorico: (fn: (p: Projeto) => Projeto) => void
  desfazer: () => void
  refazer: () => void
  novo: () => void
  carregar: (p: Projeto) => void

  setFerramenta: (f: Ferramenta) => void
  setAba: (a: Aba) => void
  setSelecao: (s: Selecao) => void
  setMensagem: (m: string | null) => void
  pararTracado: () => void

  cliqueTracado: (lon: number, lat: number, noExistente?: string) => void
  moverNo: (id: string, lon: number, lat: number) => void
  atualizarNo: (id: string, patch: Partial<No>) => void
  atualizarTrecho: (id: string, patch: Partial<Trecho>) => void
  /** várias alterações de uma vez (colar coluna do Excel), um só passo de desfazer */
  atualizarEmLote: (nos: { id: string; patch: Partial<No> }[], trechos: { id: string; patch: Partial<Trecho> }[]) => void
  atualizarParametros: (patch: Partial<ParametrosCalculo>) => void
  atualizarBanco: (fn: (b: BancoCustos) => BancoCustos) => void
  atualizarMateriais: (fn: (m: Material[]) => Material[]) => void
  /** desloca o rótulo do PV (m); `historico` registra um passo de desfazer */
  moverRotulo: (id: string, dx: number, dy: number, historico: boolean) => void
  /** fim do arraste de um nó: recalcula a cota pela topografia */
  finalizarArrasto: (id: string) => void
  importarBase: (dados: Pick<BaseTopografica, 'curvas' | 'ruas' | 'pontos'>, fuso: FusoUTM, substituir: boolean) => void
  removerBase: () => void
  /** leva DWG e/ou rede à posição real no mapa por um ou dois pares de pinos */
  georreferenciar: (a: ParGeo, b: ParGeo | null, alvo: AlvoGeorref) => ResultadoGeorref
  /** calcula cotas pela base: 'pendentes' = só nós sem cota; 'automaticas' = todas exceto as digitadas; 'todas' */
  calcularCotas: (quais: 'pendentes' | 'automaticas' | 'todas') => { calculadas: number; falhas: number }
  removerSelecao: () => void
  dividirTrecho: (id: string) => void
  inverterTrecho: (id: string) => void
}

export const useProjeto = create<Estado>((set, get) => ({
  projeto: projetoNovo(),
  passado: [],
  futuro: [],
  ferramenta: 'tracar',
  aba: 'mapa',
  selecao: null,
  tracandoDe: null,
  mensagem: null,
  carga: 0,

  alterar: (fn) =>
    set((s) => ({
      passado: [...s.passado, s.projeto].slice(-LIMITE_HISTORICO),
      futuro: [],
      projeto: fn(s.projeto),
    })),
  marcarHistorico: () =>
    set((s) => ({ passado: [...s.passado, s.projeto].slice(-LIMITE_HISTORICO), futuro: [] })),
  alterarSemHistorico: (fn) => set((s) => ({ projeto: fn(s.projeto) })),
  desfazer: () =>
    set((s) => {
      if (!s.passado.length) return s
      return {
        projeto: s.passado[s.passado.length - 1],
        passado: s.passado.slice(0, -1),
        futuro: [s.projeto, ...s.futuro],
        tracandoDe: null,
        selecao: null,
      }
    }),
  refazer: () =>
    set((s) => {
      if (!s.futuro.length) return s
      return {
        projeto: s.futuro[0],
        futuro: s.futuro.slice(1),
        passado: [...s.passado, s.projeto],
        tracandoDe: null,
        selecao: null,
      }
    }),
  novo: () => set((s) => ({ carga: s.carga + 1, projeto: projetoNovo(), passado: [], futuro: [], selecao: null, tracandoDe: null })),
  carregar: (p) =>
    set((s) => ({ carga: s.carga + 1, projeto: normalizar(p), passado: [], futuro: [], selecao: null, tracandoDe: null })),

  setFerramenta: (f) => set({ ferramenta: f, tracandoDe: null }),
  setAba: (a) => set({ aba: a }),
  setSelecao: (selecao) => set({ selecao }),
  setMensagem: (mensagem) => set({ mensagem }),
  pararTracado: () => set({ tracandoDe: null }),

  cliqueTracado: (lon, lat, noExistente) => {
    const { projeto, tracandoDe, alterar } = get()
    const temSaida = (id: string) => projeto.rede.trechos.some((t) => t.noMontante === id)

    if (noExistente) {
      if (!tracandoDe) {
        set({
          tracandoDe: noExistente,
          selecao: { tipo: 'no', id: noExistente },
          mensagem: temSaida(noExistente)
            ? 'Derivação: este PV já tem saída. A vazão será dividida entre as saídas (ajuste as frações no painel do trecho).'
            : null,
        })
        return
      }
      if (noExistente === tracandoDe) {
        set({ tracandoDe: null })
        return
      }
      // chegar a um nó existente cria uma confluência e encerra o coletor
      alterar((p) => {
        const id = proximoId(p.rede.trechos)
        const t: Trecho = { id, nome: `T${id}`, noMontante: tracandoDe, noJusante: noExistente }
        return { ...p, rede: { ...p.rede, trechos: [...p.rede.trechos, t] } }
      })
      set({ tracandoDe: null, mensagem: null })
      return
    }

    let novoNo = ''
    alterar((p) => {
      const fuso = p.fuso ?? fusoPara(lon, lat)
      const { x, y } = paraUTM(fuso, lon, lat)
      const id = proximoId(p.rede.nos)
      novoNo = id
      const no: No = {
        id,
        nome: id,
        x,
        y,
        lon,
        lat,
        cotaTerreno: null,
        vazaoPontualInicio: 0,
        vazaoPontualFim: 0,
        tipo: 'PV',
      }
      const noFinal = comCotaAutomatica({ ...p, fuso }, no)
      const trechos = [...p.rede.trechos]
      if (tracandoDe) {
        const tid = proximoId(trechos)
        trechos.push({ id: tid, nome: `T${tid}`, noMontante: tracandoDe, noJusante: id })
      }
      return { ...p, fuso, rede: { nos: [...p.rede.nos, noFinal], trechos } }
    })
    set({ tracandoDe: novoNo, selecao: { tipo: 'no', id: novoNo }, mensagem: null })
  },

  moverNo: (id, lon, lat) =>
    get().alterarSemHistorico((p) => {
      if (!p.fuso) return p
      const { x, y } = paraUTM(p.fuso, lon, lat)
      return {
        ...p,
        rede: { ...p.rede, nos: p.rede.nos.map((n) => (n.id === id ? { ...n, lon, lat, x, y } : n)) },
      }
    }),

  atualizarNo: (id, patch) =>
    get().alterar((p) => {
      const fuso = p.fuso
      return {
        ...p,
        rede: {
          ...p.rede,
          nos: p.rede.nos.map((n) => {
            if (n.id !== id) return n
            const m: No = { ...n, ...patch }
            if ('cotaTerreno' in patch && !('cotaOrigem' in patch)) m.cotaOrigem = patch.cotaTerreno == null ? undefined : 'manual'
            // coordenadas UTM editadas à mão: reposiciona no mapa e recalcula a cota
            if (fuso && (patch.x !== undefined || patch.y !== undefined)) {
              return comCotaAutomatica(p, { ...m, ...deUTM(fuso, m.x, m.y) })
            }
            return m
          }),
        },
      }
    }),

  atualizarTrecho: (id, patch) =>
    get().alterar((p) => ({
      ...p,
      rede: { ...p.rede, trechos: p.rede.trechos.map((t) => (t.id === id ? { ...t, ...patch } : t)) },
    })),

  atualizarEmLote: (nos, trechos) =>
    get().alterar((p) => {
      const pn = new Map<string, Partial<No>>()
      nos.forEach(({ id, patch }) =>
        pn.set(id, { ...pn.get(id), ...patch, ...('cotaTerreno' in patch && !('cotaOrigem' in patch) ? { cotaOrigem: 'manual' as const } : {}) }),
      )
      const pt = new Map<string, Partial<Trecho>>()
      trechos.forEach(({ id, patch }) => pt.set(id, { ...pt.get(id), ...patch }))
      return {
        ...p,
        rede: {
          nos: p.rede.nos.map((n) => (pn.has(n.id) ? { ...n, ...pn.get(n.id) } : n)),
          trechos: p.rede.trechos.map((t) => (pt.has(t.id) ? { ...t, ...pt.get(t.id) } : t)),
        },
      }
    }),

  moverRotulo: (id, dx, dy, historico) => {
    if (historico) get().marcarHistorico()
    get().alterarSemHistorico((p) => ({ ...p, rotulos: { ...p.rotulos, [id]: { dx, dy } } }))
  },

  finalizarArrasto: (id) =>
    get().alterarSemHistorico((p) =>
      p.base ? { ...p, rede: { ...p.rede, nos: p.rede.nos.map((n) => (n.id === id ? comCotaAutomatica(p, n) : n)) } } : p,
    ),

  importarBase: (dados, fuso, substituir) =>
    get().alterar((p) => {
      const atual = p.base ?? BASE_VAZIA
      const base: BaseTopografica = substituir
        ? { ...atual, ...dados }
        : { ...atual, curvas: [...atual.curvas, ...dados.curvas], ruas: [...atual.ruas, ...dados.ruas], pontos: [...atual.pontos, ...dados.pontos] }
      const q: Projeto = { ...p, fuso: p.fuso ?? fuso, base }
      return { ...q, rede: { ...q.rede, nos: q.rede.nos.map((n) => comCotaAutomatica(q, n)) } }
    }),

  removerBase: () => get().alterar((p) => ({ ...p, base: undefined })),

  georreferenciar: (a, b, alvo) => {
    const r = georreferenciarProjeto(get().projeto, a, b, alvo)
    const q = r.projeto
    // cotas automáticas (curvas/pontos) refeitas na nova posição relativa
    const projeto = q.base ? { ...q, rede: { ...q.rede, nos: q.rede.nos.map((n) => comCotaAutomatica(q, n)) } } : q
    get().alterar(() => projeto)
    set((s) => ({ carga: s.carga + 1 }))
    return { ...r, projeto }
  },

  calcularCotas: (quais) => {
    let calculadas = 0
    let falhas = 0
    get().alterar((p) => {
      if (!p.base) return p
      const idx = indiceDe(p.base)
      const nos = p.rede.nos.map((n) => {
        const alvo = quais === 'todas' || n.cotaTerreno == null || (quais === 'automaticas' && n.cotaOrigem !== 'manual')
        if (!alvo) return n
        const c = idx.cota(n.x, n.y)
        if (!c) {
          falhas++
          return n
        }
        calculadas++
        return { ...n, cotaTerreno: Math.round(c.z * 1000) / 1000, cotaOrigem: c.origem }
      })
      return { ...p, rede: { ...p.rede, nos } }
    })
    return { calculadas, falhas }
  },

  atualizarBanco: (fn) => get().alterar((p) => ({ ...p, banco: fn(p.banco) })),
  atualizarMateriais: (fn) => get().alterar((p) => ({ ...p, materiais: fn(p.materiais) })),

  atualizarParametros: (patch) => get().alterar((p) => ({ ...p, parametros: { ...p.parametros, ...patch } })),

  removerSelecao: () => {
    const { selecao, alterar } = get()
    if (!selecao) return
    alterar((p) => {
      let trechos = p.rede.trechos
      if (selecao.tipo === 'trecho') trechos = trechos.filter((t) => t.id !== selecao.id)
      else trechos = trechos.filter((t) => t.noMontante !== selecao.id && t.noJusante !== selecao.id)
      const usados = new Set(trechos.flatMap((t) => [t.noMontante, t.noJusante]))
      const nos = p.rede.nos.filter((n) => usados.has(n.id) && !(selecao.tipo === 'no' && n.id === selecao.id))
      return { ...p, rede: { nos, trechos } }
    })
    set({ selecao: null, tracandoDe: null })
  },

  dividirTrecho: (id) => {
    let novo = ''
    get().alterar((p) => {
      const t = p.rede.trechos.find((x) => x.id === id)
      if (!t) return p
      const a = p.rede.nos.find((n) => n.id === t.noMontante)!
      const b = p.rede.nos.find((n) => n.id === t.noJusante)!
      const nid = proximoId(p.rede.nos)
      novo = nid
      const cota =
        a.cotaTerreno != null && b.cotaTerreno != null ? (a.cotaTerreno + b.cotaTerreno) / 2 : null
      const m: No = {
        id: nid,
        nome: nid,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        lon: a.lon != null && b.lon != null ? (a.lon + b.lon) / 2 : undefined,
        lat: a.lat != null && b.lat != null ? (a.lat + b.lat) / 2 : undefined,
        cotaTerreno: cota,
        vazaoPontualInicio: 0,
        vazaoPontualFim: 0,
        tipo: 'PV',
      }
      const tid = proximoId(p.rede.trechos)
      const metadeExt = t.extensao ? t.extensao / 2 : t.extensao
      const t1: Trecho = { ...t, noJusante: nid, extensao: metadeExt, cotaJusanteFixa: null }
      const t2: Trecho = {
        ...t,
        id: tid,
        nome: `T${tid}`,
        noMontante: nid,
        extensao: metadeExt,
        cotaMontanteFixa: null,
      }
      return {
        ...p,
        rede: {
          nos: [...p.rede.nos, comCotaAutomatica(p, m)],
          trechos: p.rede.trechos.flatMap((x) => (x.id === id ? [t1, t2] : [x])),
        },
      }
    })
    if (novo) set({ selecao: { tipo: 'no', id: novo } })
  },

  inverterTrecho: (id) =>
    get().alterar((p) => ({
      ...p,
      rede: {
        ...p.rede,
        trechos: p.rede.trechos.map((t) =>
          t.id === id
            ? {
                ...t,
                noMontante: t.noJusante,
                noJusante: t.noMontante,
                cotaMontanteFixa: t.cotaJusanteFixa,
                cotaJusanteFixa: t.cotaMontanteFixa,
              }
            : t,
        ),
      },
    })),
}))

// salvamento automático no navegador (IndexedDB)
let timer: ReturnType<typeof setTimeout> | undefined
let carregado = false
useProjeto.subscribe((s, anterior) => {
  if (s.projeto === anterior.projeto || !carregado) return
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (!(await salvarLocal(s.projeto)))
      useProjeto.getState().setMensagem('Não foi possível salvar automaticamente no navegador. Use "Salvar" para guardar em arquivo.')
  }, 500)
})

// recupera o último projeto aberto
carregarLocal<Partial<Projeto>>().then((p) => {
  carregado = true
  const st = useProjeto.getState()
  // só substitui se o usuário ainda não começou a trabalhar
  if (p && !st.passado.length) st.carregar(p as Projeto)
})
