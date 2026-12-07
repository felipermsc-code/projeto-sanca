import { useRef, useState } from 'react'
import {
  BANCO_PADRAO,
  FAIXAS_ESCAVACAO,
  LARGURAS_ESCAVACAO,
  MATERIAIS_PADRAO,
  type BancoCustos,
  type ClasseEscoramento,
  type Escoramento,
  type Material,
  type Pavimento,
  type PrecoTubo,
  type TabelaVala,
  type TipoPV,
} from '../engine'
import { baixarArquivo } from './arquivo'
import { CampoNumero, CampoTexto as CampoTextoSimples } from './campos'
import DialogoSinapi from './DialogoSinapi'
import ReaterroNbr from './ReaterroNbr'
import { normalizarBanco, useProjeto } from './store'
import TabelaEditavel from './TabelaEditavel'

const CLASSES: [ClasseEscoramento, string][] = [
  ['sem', 'Sem escoramento / pontalete'],
  ['descontinuo', 'Descontínuo / contínuo'],
  ['especial', 'Especial'],
  ['metalico', 'Metálico-madeira'],
]
const TABELAS: [TabelaVala, string][] = [
  ['pvc', 'PVC'],
  ['ceramico', 'Cerâmico'],
  ['concreto', 'Concreto'],
]

const idNovo = (prefixo: string) => `${prefixo}${Date.now().toString(36)}`

/** Linhas de preço de tubos: uma por material × diâmetro cadastrado. */
function linhasTubos(materiais: Material[], tubos: PrecoTubo[]): PrecoTubo[] {
  return materiais.flatMap((m) =>
    m.diametros.map(
      (d) => tubos.find((t) => t.materialId === m.id && t.diametro === d) ?? { materialId: m.id, diametro: d, fornecimento: 0, assentamento: 0 },
    ),
  )
}

/** Editor do banco: `materiais` (tubos para o cálculo) ou `custos` (preços, BDI, SINAPI). */
export default function BancoCustosView({ parte }: { parte: 'materiais' | 'custos' }) {
  const banco = useProjeto((s) => s.projeto.banco)
  const materiais = useProjeto((s) => s.projeto.materiais)
  const atualizarBanco = useProjeto((s) => s.atualizarBanco)
  const atualizarMateriais = useProjeto((s) => s.atualizarMateriais)
  const alterar = useProjeto((s) => s.alterar)
  const setMensagem = useProjeto((s) => s.setMensagem)
  const arquivo = useRef<HTMLInputElement>(null)
  const [sinapi, setSinapi] = useState(false)
  const set = <K extends keyof BancoCustos>(k: K, v: BancoCustos[K]) => atualizarBanco((b) => ({ ...b, [k]: v }))
  const nomeMat = (id: string) => materiais.find((m) => m.id === id)?.nome ?? id

  function exportar() {
    const dados = { tipo: 'banco-custos-rede-esgoto', versao: 1, materiais, banco }
    baixarArquivo('banco de custos.json', new Blob([JSON.stringify(dados, null, 1)], { type: 'application/json' }))
  }
  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const d = JSON.parse(await f.text())
      if (d.tipo !== 'banco-custos-rede-esgoto' || !d.banco) throw new Error()
      alterar((p) => ({ ...p, banco: normalizarBanco(d.banco), materiais: d.materiais?.length ? d.materiais : p.materiais }))
      setMensagem('Banco de custos importado.')
    } catch {
      setMensagem('Arquivo inválido: não é um banco de custos exportado por este programa.')
    }
  }

  if (parte === 'materiais')
    return (
      <div className="banco">
        <p className="nota">
          Materiais usados no cálculo hidráulico (n de Manning, rugosidade k) e diâmetros comerciais disponíveis. Os preços de cada diâmetro ficam na aba Custos.
        </p>
      <section>
          <h3>Materiais dos tubos</h3>
          <TabelaEditavel<Material>
            linhas={materiais}
            chave={(m) => m.id}
            aoMudar={(novas) => atualizarMateriais(() => novas)}
            aoRemover={
              materiais.length > 1
                ? (i) => confirm(`Remover o material ${materiais[i].nome} e seus diâmetros?`) && atualizarMateriais((ms) => ms.filter((_, j) => j !== i))
                : undefined
            }
            colunas={[
              { titulo: 'Material', tipo: 'texto', largura: 220, get: (m) => m.nome, set: (m, v) => ({ ...m, nome: v }) },
              { titulo: 'n Manning', tipo: 'numero', get: (m) => m.n, set: (m, v) => ({ ...m, n: v }) },
              { titulo: 'k (mm)', tipo: 'numero', get: (m) => m.kMm, set: (m, v) => ({ ...m, kMm: v }) },
              { titulo: 'Tabela de vala', tipo: 'select', opcoes: TABELAS, get: (m) => m.tabelaVala ?? 'pvc', set: (m, v) => ({ ...m, tabelaVala: v as TabelaVala }) },
              {
                titulo: 'Diâmetros disponíveis (mm)',
                tipo: 'texto',
                largura: 280,
                get: (m) => m.diametros.join(', '),
                set: (m, v) => {
                  const ds = [...new Set(v.split(/[;,\s]+/).map(Number).filter((d) => d > 0))].sort((a, b) => a - b)
                  return ds.length ? { ...m, diametros: ds } : m
                },
              },
            ]}
          />
          <button
            className="adicionar"
            onClick={() => atualizarMateriais((ms) => [...ms, { id: idNovo('m'), nome: 'Novo material', n: 0.013, kMm: 1, diametros: [150, 200], tabelaVala: 'pvc' }])}
          >
            + Material
          </button>
        </section>

      </div>
    )

  return (
    <div className="banco">
      <div className="aviso-faixa">
        {banco.referenciaSinapi && (
          <>
            Preços com código atualizados pelo SINAPI: <b>{banco.referenciaSinapi}</b>.{' '}
          </>
        )}
        Os preços iniciais são <b>apenas ilustrativos</b>. Substitua-os pelos da sua tabela de referência (por exemplo, SINAPI) — dá para colar
        colunas inteiras do Excel. Exporte o banco para reutilizá-lo em outros projetos.
      </div>
      <div className="barra-tabela">
        <button className="primario" onClick={() => setSinapi(true)}>
          Preços SINAPI por código…
        </button>
        <button onClick={exportar}>Exportar banco</button>
        <button onClick={() => arquivo.current?.click()}>Importar banco</button>
        <input ref={arquivo} type="file" accept=".json" hidden onChange={importar} />
        <button
          onClick={() =>
            confirm('Restaurar materiais e banco de custos aos valores iniciais?') &&
            alterar((p) => ({ ...p, banco: structuredClone(BANCO_PADRAO), materiais: structuredClone(MATERIAIS_PADRAO) }))
          }
        >
          Restaurar padrão
        </button>
      </div>

      <section>
        <h3>Gerais</h3>
        <div className="grade-campos">
          <label className="linha">
            <span>BDI (%)</span>
            <CampoNumero valor={banco.bdi} aoMudar={(v) => v != null && set('bdi', v)} />
          </label>
          <label className="linha">
            <span>Pavimento padrão</span>
            <select value={banco.pavimentoPadraoId} onChange={(e) => set('pavimentoPadraoId', e.target.value)}>
              {banco.pavimentos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="linha">
            <span>Escoramento</span>
            <select
              value={banco.escoramentoAutomatico ? '' : banco.escoramentoPadraoId}
              onChange={(e) =>
                atualizarBanco((b) => ({ ...b, escoramentoAutomatico: !e.target.value, escoramentoPadraoId: e.target.value || b.escoramentoPadraoId }))
              }
            >
              <option value="">Automático pela profundidade</option>
              {banco.escoramentos.map((e) => (
                <option key={e.id} value={e.id}>
                  Sempre {e.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section>
        <h3>Escavação mecanizada de vala (SINAPI)</h3>
        <p className="nota">
          Uma composição por trecho, escolhida pela profundidade média da vala (montante e jusante) e pela largura da vala, como nas composições
          SINAPI (solo de 1ª categoria, baixo nível de interferência). Sem código onde o SINAPI não tem a combinação.
        </p>
        <table className="tabela servicos">
          <thead>
            <tr>
              <th rowSpan={2}>Profundidade média</th>
              {LARGURAS_ESCAVACAO.map((l) => (
                <th key={l} colSpan={2}>
                  Largura {l}
                </th>
              ))}
            </tr>
            <tr>
              {LARGURAS_ESCAVACAO.map((l) => [<th key={`c${l}`}>Cód. SINAPI</th>, <th key={`p${l}`}>R$/m³</th>])}
            </tr>
          </thead>
          <tbody>
            {FAIXAS_ESCAVACAO.map((f, i) => (
              <tr key={f}>
                <td>{f}</td>
                {LARGURAS_ESCAVACAO.map((l, j) => {
                  const c = banco.escavacao[i]?.[j]
                  const mudar = (campo: 'preco' | 'codigo', v: number | string | null) =>
                    set(
                      'escavacao',
                      banco.escavacao.map((linha, a) => linha.map((x, b) => (a === i && b === j ? { ...x, [campo]: v } : x))),
                    )
                  return [
                    <td key={`c${l}`} className="codigo">
                      <CampoTextoSimples valor={c?.codigo ?? ''} aoMudar={(v) => mudar('codigo', v.trim() || null)} />
                    </td>,
                    <td key={`p${l}`}>
                      <CampoNumero valor={c?.preco ?? 0} casas={2} aoMudar={(v) => v != null && mudar('preco', v)} />
                    </td>,
                  ]
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <ReaterroNbr />

      <section>
        <h3>Tubos</h3>
        <TabelaEditavel<PrecoTubo>
          linhas={linhasTubos(materiais, banco.tubos)}
          chave={(t) => `${t.materialId}|${t.diametro}`}
          aoMudar={(novas) => set('tubos', novas)}
          colunas={[
            { titulo: 'Material', tipo: 'fixo', get: (t) => nomeMat(t.materialId) },
            { titulo: 'DN (mm)', tipo: 'fixo', get: (t) => String(t.diametro) },
            { titulo: 'Cód. SINAPI forn.', tipo: 'texto', get: (t) => t.codigoFornecimento ?? '', set: (t, v) => ({ ...t, codigoFornecimento: v.trim() || null }) },
            { titulo: 'Fornecimento (R$/m)', tipo: 'numero', casas: 2, get: (t) => t.fornecimento, set: (t, v) => ({ ...t, fornecimento: v }) },
            { titulo: 'Cód. SINAPI assent.', tipo: 'texto', get: (t) => t.codigoAssentamento ?? '', set: (t, v) => ({ ...t, codigoAssentamento: v.trim() || null }) },
            { titulo: 'Assentamento (R$/m)', tipo: 'numero', casas: 2, get: (t) => t.assentamento, set: (t, v) => ({ ...t, assentamento: v }) },
            { titulo: 'Largura mín. de vala (m)', tipo: 'numero', casas: 2, get: (t) => t.larguraMinima ?? null, set: (t, v) => ({ ...t, larguraMinima: v || null }) },
          ]}
        />
      </section>

      <section>
        <h3>Poços de visita e similares</h3>
        <TabelaEditavel<TipoPV>
          linhas={banco.pvs}
          chave={(_, i) => String(i)}
          aoMudar={(novas) => set('pvs', novas)}
          aoRemover={(i) => set('pvs', banco.pvs.filter((_, j) => j !== i))}
          colunas={[
            { titulo: 'Sigla', tipo: 'texto', get: (p) => p.sigla, set: (p, v) => ({ ...p, sigla: v.toUpperCase() }) },
            { titulo: 'Descrição', tipo: 'texto', largura: 240, get: (p) => p.descricao, set: (p, v) => ({ ...p, descricao: v }) },
            { titulo: 'Balão CASAN (mm)', tipo: 'numero', casas: 0, get: (p) => p.balao ?? null, set: (p, v) => ({ ...p, balao: v || undefined }) },
            { titulo: 'Prof. da base (m)', tipo: 'numero', casas: 2, get: (p) => p.profBase, set: (p, v) => ({ ...p, profBase: v }) },
            { titulo: 'Cód. base', tipo: 'texto', get: (x) => x.codigoBase ?? '', set: (x, v) => ({ ...x, codigoBase: v.trim() || null }) },
            { titulo: 'Base (R$/un)', tipo: 'numero', casas: 2, get: (p) => p.custoBase, set: (p, v) => ({ ...p, custoBase: v }) },
            { titulo: 'Cód. acréscimo', tipo: 'texto', get: (x) => x.codigoAcrescimo ?? '', set: (x, v) => ({ ...x, codigoAcrescimo: v.trim() || null }) },
            { titulo: 'Acréscimo (R$/m)', tipo: 'numero', casas: 2, get: (p) => p.custoAcrescimo, set: (p, v) => ({ ...p, custoAcrescimo: v }) },
            { titulo: 'Cód. tampão', tipo: 'texto', get: (x) => x.codigoTampao ?? '', set: (x, v) => ({ ...x, codigoTampao: v.trim() || null }) },
            { titulo: 'Tampão (R$/un)', tipo: 'numero', casas: 2, get: (p) => p.custoTampao, set: (p, v) => ({ ...p, custoTampao: v }) },
          ]}
        />
        <p className="nota">
          Como no SINAPI: base (até a profundidade da base, sem tampão) + acréscimo por metro de profundidade além dela + tampão. PV e TQ são
          orçados pela linha cujo <b>balão</b> é o do padrão CASAN (escolhido pela profundidade e pelo DN de saída); sem linha para o balão, vale a
          sigla. TUBO-QUEDA: base = conexões por unidade, acréscimo = metro de queda.
        </p>
        <button
          className="adicionar"
          onClick={() => set('pvs', [...banco.pvs, { sigla: 'NOVO', descricao: 'Novo tipo', profBase: 1.35, custoBase: 0, custoAcrescimo: 0, custoTampao: 0 }])}
        >
          + Tipo de PV
        </button>
      </section>

      <section>
        <h3>Pavimentos</h3>
        <TabelaEditavel<Pavimento>
          linhas={banco.pavimentos}
          chave={(p) => p.id}
          aoMudar={(novas) => set('pavimentos', novas)}
          aoRemover={banco.pavimentos.length > 1 ? (i) => set('pavimentos', banco.pavimentos.filter((_, j) => j !== i)) : undefined}
          colunas={[
            { titulo: 'Pavimento', tipo: 'texto', largura: 220, get: (p) => p.nome, set: (p, v) => ({ ...p, nome: v }) },
            { titulo: 'Cód. SINAPI retirada', tipo: 'texto', get: (p) => p.codigoRetirada ?? '', set: (p, v) => ({ ...p, codigoRetirada: v.trim() || null }) },
            { titulo: 'Retirada (R$/m²)', tipo: 'numero', casas: 2, get: (p) => p.retirada, set: (p, v) => ({ ...p, retirada: v }) },
            { titulo: 'Cód. SINAPI recomp.', tipo: 'texto', get: (p) => p.codigoRecomposicao ?? '', set: (p, v) => ({ ...p, codigoRecomposicao: v.trim() || null }) },
            {
              titulo: 'Un. recomp.',
              tipo: 'select',
              opcoes: [
                ['m2', 'm²'],
                ['m3', 'm³ (× espessura)'],
              ],
              get: (p) => p.unidadeRecomposicao ?? 'm2',
              set: (p, v) => ({ ...p, unidadeRecomposicao: v as 'm2' | 'm3' }),
            },
            { titulo: 'Recomposição (R$/un.)', tipo: 'numero', casas: 2, get: (p) => p.recomposicao, set: (p, v) => ({ ...p, recomposicao: v }) },
            {
              titulo: 'Recomp. inclui retirada',
              tipo: 'select',
              opcoes: [
                ['nao', 'Não'],
                ['sim', 'Sim'],
              ],
              get: (p) => (p.recomposicaoIncluiRetirada ? 'sim' : 'nao'),
              set: (p, v) => ({ ...p, recomposicaoIncluiRetirada: v === 'sim' }),
            },
          ]}
        />
        <button className="adicionar" onClick={() => set('pavimentos', [...banco.pavimentos, { id: idNovo('p'), nome: 'Novo pavimento', retirada: 0, recomposicao: 0 }])}>
          + Pavimento
        </button>
      </section>

      <section>
        <h3>Escoramentos</h3>
        <p className="nota">
          No modo automático, com larguras pela NBR 17015, cada trecho recebe o tipo recomendado pelo Manual de Obras de Saneamento (Módulo 05),
          o mesmo da planta de escavação; pela CORSAN, o da tabela de solos; com tabela própria, o primeiro da lista cuja faixa contém a
          profundidade máxima da vala. Tipos com família SINAPI (pontaleteamento, descontínuo, contínuo, blindagem) saem no orçamento com uma
          composição por faixa de profundidade média e largura; o código de cada faixa pode ser editado na planilha orçamentária.
        </p>
        <TabelaEditavel<Escoramento>
          linhas={banco.escoramentos}
          chave={(e) => e.id}
          aoMudar={(novas) => set('escoramentos', novas)}
          aoRemover={banco.escoramentos.length > 1 ? (i) => set('escoramentos', banco.escoramentos.filter((_, j) => j !== i)) : undefined}
          colunas={[
            { titulo: 'Escoramento', tipo: 'texto', largura: 200, get: (e) => e.nome, set: (e, v) => ({ ...e, nome: v }) },
            { titulo: 'Coluna da tabela de vala', tipo: 'select', opcoes: CLASSES, get: (e) => e.classe, set: (e, v) => ({ ...e, classe: v as ClasseEscoramento }) },
            { titulo: 'Prof. mínima (m)', tipo: 'numero', get: (e) => e.profMin, set: (e, v) => ({ ...e, profMin: v }) },
            { titulo: 'Prof. máxima (m)', tipo: 'numero', get: (e) => e.profMax, set: (e, v) => ({ ...e, profMax: v }) },
            { titulo: 'Cód. SINAPI', tipo: 'texto', get: (x) => x.codigo ?? '', set: (x, v) => ({ ...x, codigo: v.trim() || null }) },
            { titulo: 'Custo (R$/m² de parede)', tipo: 'numero', casas: 2, get: (e) => e.custo, set: (e, v) => ({ ...e, custo: v }) },
          ]}
        />
        <button
          className="adicionar"
          onClick={() => set('escoramentos', [...banco.escoramentos, { id: idNovo('e'), nome: 'Novo escoramento', classe: 'descontinuo', profMin: 0, profMax: 0, custo: 0 }])}
        >
          + Escoramento
        </button>
      </section>
      {sinapi && <DialogoSinapi aoFechar={() => setSinapi(false)} />}
    </div>
  )
}
