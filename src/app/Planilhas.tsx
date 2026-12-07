import type { No, Trecho } from '../engine'
import { useMemo, useState } from 'react'
import { baixarArquivo } from './arquivo'
import { desenharDetalhesPV } from './detalhePV'
import { BotoesExportar, VisualizadorDesenho } from './VisualizadorDesenho'
import { CampoNumero, CampoTexto, TIPOS_NO, lerNumero } from './campos'
import { COLUNAS_QUADRO_PV, linhasQuadroPV } from './quadroPV'
import { fmt, statusPorTrecho, useResultado } from './resultado'
import { useProjeto } from './store'

const porId = (a: { id: string }, b: { id: string }) =>
  (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0) || a.id.localeCompare(b.id)

/** Lê uma coluna colada do Excel (uma linha por valor). */
function linhasColadas(e: React.ClipboardEvent): string[] | null {
  const txt = e.clipboardData.getData('text')
  const linhas = txt.replace(/\r/g, '').split('\n')
  if (linhas[linhas.length - 1] === '') linhas.pop()
  if (linhas.length < 2) return null
  e.preventDefault()
  return linhas.map((l) => l.split('\t')[0])
}

type CampoNoNum = 'cotaTerreno' | 'vazaoPontualInicio' | 'vazaoPontualFim' | 'cotaFundoFixa'

export function PlanilhaNos() {
  const nos = [...useProjeto((s) => s.projeto.rede.nos)].sort(porId)
  const { atualizarNo, atualizarEmLote, setSelecao } = useProjeto()
  const resultado = useResultado()
  const resN = new Map(resultado.nos.map((n) => [n.noId, n]))

  function colar(e: React.ClipboardEvent, inicio: number, campo: CampoNoNum) {
    const linhas = linhasColadas(e)
    if (!linhas) return
    const patches: { id: string; patch: Partial<No> }[] = []
    linhas.forEach((l, i) => {
      const no = nos[inicio + i]
      const v = lerNumero(l)
      if (!no || Number.isNaN(v)) return
      patches.push({ id: no.id, patch: { [campo]: campo === 'cotaTerreno' || campo === 'cotaFundoFixa' ? v : (v ?? 0) } })
    })
    atualizarEmLote(patches, [])
  }

  if (!nos.length) return <p className="vazio pad">Nenhum PV ainda. Trace a rede no mapa.</p>
  return (
    <div className="tabela-wrap">
      <p className="dica-tabela">Dica: copie uma coluna do Excel e cole na primeira célula — os valores descem pelas linhas.</p>
      <table className="tabela">
        <thead>
          <tr>
            <th>Nº</th>
            <th>Nome</th>
            <th>Tipo</th>
            <th>Cota terreno (m)</th>
            <th>Q pontual início (l/s)</th>
            <th>Q pontual fim (l/s)</th>
            <th>Cota fundo fixa (m)</th>
            <th>Existente</th>
            <th className="calc">E – UTM</th>
            <th className="calc">N – UTM</th>
            <th className="calc">Cota fundo (m)</th>
            <th className="calc">Prof. (m)</th>
            <th className="calc">Tipo sugerido</th>
          </tr>
        </thead>
        <tbody>
          {nos.map((n, i) => {
            const r = resN.get(n.id)
            return (
              <tr key={n.id}>
                <td className="calc link" onClick={() => setSelecao({ tipo: 'no', id: n.id })}>
                  {n.id}
                </td>
                <td>
                  <CampoTexto valor={n.nome} aoMudar={(v) => atualizarNo(n.id, { nome: v })} rotulo="Nome" />
                </td>
                <td>
                  <select value={n.tipo} onChange={(e) => atualizarNo(n.id, { tipo: e.target.value })} aria-label="Tipo">
                    {TIPOS_NO.map((t) => (
                      <option key={t.sigla} value={t.sigla}>
                        {t.sigla}
                      </option>
                    ))}
                  </select>
                </td>
                <td onPaste={(e) => colar(e, i, 'cotaTerreno')}>
                  <CampoNumero
                    valor={n.cotaTerreno}
                    anulavel
                    casas={3}
                    className={n.cotaTerreno == null ? 'pendente' : ''}
                    aoMudar={(v) => atualizarNo(n.id, { cotaTerreno: v })}
                    rotulo="Cota do terreno"
                  />
                </td>
                <td onPaste={(e) => colar(e, i, 'vazaoPontualInicio')}>
                  <CampoNumero valor={n.vazaoPontualInicio} aoMudar={(v) => atualizarNo(n.id, { vazaoPontualInicio: v ?? 0 })} rotulo="Vazão pontual início" />
                </td>
                <td onPaste={(e) => colar(e, i, 'vazaoPontualFim')}>
                  <CampoNumero valor={n.vazaoPontualFim} aoMudar={(v) => atualizarNo(n.id, { vazaoPontualFim: v ?? 0 })} rotulo="Vazão pontual fim" />
                </td>
                <td onPaste={(e) => colar(e, i, 'cotaFundoFixa')}>
                  <CampoNumero valor={n.cotaFundoFixa} anulavel casas={3} aoMudar={(v) => atualizarNo(n.id, { cotaFundoFixa: v })} rotulo="Cota de fundo fixa" />
                </td>
                <td>
                  <input type="checkbox" checked={!!n.existente} onChange={(e) => atualizarNo(n.id, { existente: e.target.checked })} aria-label="PV existente" />
                </td>
                <td className="calc">{fmt(n.x, 2)}</td>
                <td className="calc">{fmt(n.y, 2)}</td>
                <td className="calc">{fmt(r?.cotaFundo, 3)}</td>
                <td className="calc">{fmt(r?.profundidade)}</td>
                <td className="calc">{r?.tipoSugerido ?? '–'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function PlanilhaTrechos() {
  const projeto = useProjeto((s) => s.projeto)
  const { atualizarTrecho, atualizarEmLote, setSelecao } = useProjeto()
  const resultado = useResultado()
  const resT = new Map(resultado.trechos.map((t) => [t.trechoId, t]))
  const trechos = [...projeto.rede.trechos].sort(porId)
  const nome = (id: string) => projeto.rede.nos.find((n) => n.id === id)?.nome ?? id

  function colar(e: React.ClipboardEvent, inicio: number, campo: keyof Trecho) {
    const linhas = linhasColadas(e)
    if (!linhas) return
    const patches: { id: string; patch: Partial<Trecho> }[] = []
    linhas.forEach((l, i) => {
      const t = trechos[inicio + i]
      const v = lerNumero(l)
      if (t && !Number.isNaN(v)) patches.push({ id: t.id, patch: { [campo]: v } })
    })
    atualizarEmLote([], patches)
  }

  if (!trechos.length) return <p className="vazio pad">Nenhum trecho ainda. Trace a rede no mapa.</p>
  return (
    <div className="tabela-wrap">
      <table className="tabela">
        <thead>
          <tr>
            <th>Nº</th>
            <th>Nome</th>
            <th className="calc">PV mont.</th>
            <th className="calc">PV jus.</th>
            <th>Existente</th>
            <th>Fração deriv. (%)</th>
            <th>Material</th>
            <th>Extensão (m)</th>
            <th>DN fixo</th>
            <th>Cota col. mont. fixa</th>
            <th>Cota col. jus. fixa</th>
            <th>Recobr. mín. (m)</th>
            <th>Prof. máx. (m)</th>
          </tr>
        </thead>
        <tbody>
          {trechos.map((t, i) => {
            const r = resT.get(t.id)
            const mat = projeto.materiais.find((m) => m.id === (t.materialId ?? projeto.parametros.materialPadraoId))
            return (
              <tr key={t.id}>
                <td className="calc link" onClick={() => setSelecao({ tipo: 'trecho', id: t.id })}>
                  {t.id}
                </td>
                <td>
                  <CampoTexto valor={t.nome} aoMudar={(v) => atualizarTrecho(t.id, { nome: v })} rotulo="Nome" />
                </td>
                <td className="calc">{nome(t.noMontante)}</td>
                <td className="calc">{nome(t.noJusante)}</td>
                <td className="centro">
                  <input type="checkbox" checked={!!t.existente} onChange={(e) => atualizarTrecho(t.id, { existente: e.target.checked })} aria-label="Rede existente" />
                </td>
                <td>
                  {trechos.filter((x) => x.noMontante === t.noMontante).length > 1 ? (
                    <CampoNumero
                      valor={t.fracaoDerivacao != null ? t.fracaoDerivacao * 100 : null}
                      anulavel
                      placeholder={r ? fmt(r.fracaoDerivacao * 100, 1) : ''}
                      aoMudar={(v) => atualizarTrecho(t.id, { fracaoDerivacao: v == null ? null : Math.max(0, Math.min(100, v)) / 100 })}
                      rotulo="Fração da derivação"
                    />
                  ) : (
                    <span className="nota pad-cel">–</span>
                  )}
                </td>
                <td>
                  <select
                    value={t.materialId ?? ''}
                    onChange={(e) => atualizarTrecho(t.id, { materialId: e.target.value || undefined })}
                    aria-label="Material"
                  >
                    <option value="">Padrão</option>
                    {projeto.materiais.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </td>
                <td onPaste={(e) => colar(e, i, 'extensao')}>
                  <CampoNumero valor={t.extensao ?? null} anulavel placeholder={r ? fmt(r.extensao) : ''} aoMudar={(v) => atualizarTrecho(t.id, { extensao: v })} rotulo="Extensão" />
                </td>
                <td>
                  <select
                    value={t.diametroFixo ?? ''}
                    onChange={(e) => atualizarTrecho(t.id, { diametroFixo: e.target.value ? Number(e.target.value) : null })}
                    aria-label="Diâmetro fixo"
                  >
                    <option value="">–</option>
                    {mat?.diametros.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </td>
                <td onPaste={(e) => colar(e, i, 'cotaMontanteFixa')}>
                  <CampoNumero valor={t.cotaMontanteFixa} anulavel casas={3} aoMudar={(v) => atualizarTrecho(t.id, { cotaMontanteFixa: v })} rotulo="Cota montante fixa" />
                </td>
                <td onPaste={(e) => colar(e, i, 'cotaJusanteFixa')}>
                  <CampoNumero valor={t.cotaJusanteFixa} anulavel casas={3} aoMudar={(v) => atualizarTrecho(t.id, { cotaJusanteFixa: v })} rotulo="Cota jusante fixa" />
                </td>
                <td onPaste={(e) => colar(e, i, 'recobrimentoMinimo')}>
                  <CampoNumero valor={t.recobrimentoMinimo} anulavel aoMudar={(v) => atualizarTrecho(t.id, { recobrimentoMinimo: v })} rotulo="Recobrimento mínimo" />
                </td>
                <td onPaste={(e) => colar(e, i, 'profundidadeMaxima')}>
                  <CampoNumero valor={t.profundidadeMaxima} anulavel aoMudar={(v) => atualizarTrecho(t.id, { profundidadeMaxima: v })} rotulo="Profundidade máxima" />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Colunas da planilha de resultados. Cada coluna mostra um ou dois valores
 * (início / fim, montante / jusante); na exportação viram colunas separadas.
 */
type ResT = ReturnType<typeof useResultado>['trechos'][number]
interface Coluna {
  t: string
  csv: string[]
  v: (r: ResT) => string[]
}
function colunasResultado(nomeNo: (id: string) => string, trecho: (id: string) => Trecho | undefined): Coluna[] {
  const par = (t: string, un: string, a: string, b: string, f: (r: ResT) => [number | null, number | null], casas = 2): Coluna => ({
    t: `${t} ${a}/${b} ${un}`.trim(),
    csv: [`${t} ${a} ${un}`.trim(), `${t} ${b} ${un}`.trim()],
    v: (r) => f(r).map((x) => fmt(x, casas)),
  })
  const um = (t: string, f: (r: ResT) => string): Coluna => ({ t, csv: [t], v: (r) => [f(r)] })
  return [
    um('Col.', (r) => String(r.coletor)),
    um('Trecho', (r) => trecho(r.trechoId)?.nome ?? r.trechoId),
    um('PV mont.', (r) => nomeNo(trecho(r.trechoId)?.noMontante ?? '')),
    um('PV jus.', (r) => nomeNo(trecho(r.trechoId)?.noJusante ?? '')),
    um('Ext. horiz. (m)', (r) => fmt(r.extensao)),
    um('Ext. real (m)', (r) => fmt(r.extensaoReal)),
    par('Tx lin.', '(l/s·km)', 'ini', 'fim', (r) => [r.taxaLinearInicio, r.taxaLinearFim], 3),
    par('Q trecho', '(l/s)', 'ini', 'fim', (r) => [r.vazaoTrechoInicio, r.vazaoTrechoFim], 3),
    par('Q pontual', '(l/s)', 'ini', 'fim', (r) => [r.vazaoPontualInicio, r.vazaoPontualFim], 3),
    par('Q mont.', '(l/s)', 'ini', 'fim', (r) => [r.vazaoMontanteInicio, r.vazaoMontanteFim], 3),
    par('Q jus.', '(l/s)', 'ini', 'fim', (r) => [r.vazaoJusanteInicio, r.vazaoJusanteFim], 3),
    um('DN (mm)', (r) => String(r.diametro)),
    um('Decliv. (m/m)', (r) => fmt(r.declividade, 5)),
    par('Cota terreno', '(m)', 'mont', 'jus', (r) => [r.cotaTerrenoMontante, r.cotaTerrenoJusante], 3),
    par('Cota coletor', '(m)', 'mont', 'jus', (r) => [r.cotaColetorMontante, r.cotaColetorJusante], 3),
    par('Prof.', '(m)', 'mont', 'jus', (r) => [r.profundidadeMontante, r.profundidadeJusante]),
    par('Recobr.', '(m)', 'mont', 'jus', (r) => [r.recobrimentoMontante, r.recobrimentoJusante]),
    par('y/D', '', 'ini', 'fim', (r) => [r.laminaInicio, r.laminaFim]),
    par('V', '(m/s)', 'ini', 'fim', (r) => [r.velocidadeInicio, r.velocidadeFim]),
    um('Vc (m/s)', (r) => fmt(r.velocidadeCritica)),
    um('σ (Pa)', (r) => fmt(r.tensaoTrativaInicio)),
    um('Degrau (m)', (r) => (r.degrauMontante > 0.001 ? fmt(r.degrauMontante) : '')),
  ]
}

export function PlanilhaResultados() {
  const projeto = useProjeto((s) => s.projeto)
  const setSelecao = useProjeto((s) => s.setSelecao)
  const resultado = useResultado()
  const status = statusPorTrecho(resultado)
  const trechos = new Map(projeto.rede.trechos.map((t) => [t.id, t]))
  const nomeNo = (id: string) => projeto.rede.nos.find((n) => n.id === id)?.nome ?? id
  const cols = colunasResultado(nomeNo, (id) => trechos.get(id))
  const linhas = [...resultado.trechos].sort((a, b) => a.coletor - b.coletor)

  function exportarCSV() {
    const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
    const cab = cols.flatMap((c) => c.csv)
    const corpo = linhas.map((r) => cols.flatMap((c) => c.v(r)))
    const csv = [cab, ...corpo].map((l) => l.map(esc).join(';')).join('\r\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    baixarArquivo(`${projeto.nome || 'projeto'} - resultados.csv`, blob)
  }

  if (!linhas.length) return <p className="vazio pad">Sem resultados: trace a rede e informe as cotas do terreno.</p>
  return (
    <div className="tabela-wrap">
      <div className="barra-tabela">
        <button onClick={exportarCSV}>Exportar para Excel (CSV)</button>
      </div>
      <table className="tabela resultados">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.t}>{c.t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((r) => (
            <tr key={r.trechoId} className={`st-${status.get(r.trechoId)}`} onClick={() => setSelecao({ tipo: 'trecho', id: r.trechoId })}>
              {cols.map((c) => (
                <td key={c.t}>{c.v(r).join(' / ')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PlanilhaObservacoes() {
  const projeto = useProjeto((s) => s.projeto)
  const { setSelecao, setAba } = useProjeto()
  const resultado = useResultado()
  if (!resultado.observacoes.length)
    return <p className="vazio pad">{resultado.trechos.length ? 'Nenhuma pendência: o dimensionamento atende a todos os critérios.' : 'Sem cálculo ainda.'}</p>
  const nomeT = (id?: string) => (id ? projeto.rede.trechos.find((t) => t.id === id)?.nome ?? id : '')
  const nomeN = (id?: string) => (id ? projeto.rede.nos.find((n) => n.id === id)?.nome ?? id : '')
  return (
    <div className="tabela-wrap">
      <table className="tabela obs-tabela">
        <thead>
          <tr>
            <th>Nível</th>
            <th>Elemento</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          {resultado.observacoes.map((o, i) => (
            <tr
              key={i}
              className={`st-${o.nivel}`}
              onClick={() => {
                if (o.trechoId) setSelecao({ tipo: 'trecho', id: o.trechoId })
                else if (o.noId) setSelecao({ tipo: 'no', id: o.noId })
                setAba('mapa')
              }}
            >
              <td>{o.nivel === 'erro' ? 'Erro' : 'Aviso'}</td>
              <td>{o.trechoId ? `Trecho ${nomeT(o.trechoId)}` : o.noId ? `PV ${nomeN(o.noId)}` : ''}</td>
              <td>{o.mensagem}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Quadro de PVs pelo padrão CASAN (tipo, balão, chaminé, bases, tampão, tubo de queda). */
export function PlanilhaPVs() {
  const projeto = useProjeto((s) => s.projeto)
  const setSelecao = useProjeto((s) => s.setSelecao)
  const resultado = useResultado()
  const linhas = useMemo(() => linhasQuadroPV(projeto, resultado), [projeto, resultado])
  const [escala, setEscala] = useState(25)
  const desenho = useMemo(() => desenharDetalhesPV(linhas, { escala, titulo: `DETALHES DOS POÇOS DE VISITA - ${projeto.nome}` }), [linhas, escala, projeto.nome])

  function exportarCSV() {
    const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
    const csv = [COLUNAS_QUADRO_PV.map(([t]) => t), ...linhas.map((l) => COLUNAS_QUADRO_PV.map(([, f]) => f(l)))]
      .map((l) => l.map(esc).join(';'))
      .join('\r\n')
    baixarArquivo(`${projeto.nome || 'projeto'} - quadro de PVs.csv`, new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  }

  if (!linhas.length) return <p className="vazio pad">Sem PVs calculados: trace a rede e informe as cotas do terreno.</p>
  return (
    <div className="tabela-wrap">
      <div className="barra-tabela">
        <button onClick={exportarCSV}>Exportar para Excel (CSV)</button>
        <span className="nota">
          Padrão CASAN (Anexo 8 – Poço de visita em concreto e tampão FºFº): balão pela profundidade e pelo DN de saída, valendo o mais
          exigente; tubo de queda a partir da altura mínima por DN. Alturas de chaminé e câmara são indicativas.
        </span>
      </div>
      <table className="tabela resultados">
        <thead>
          <tr>
            {COLUNAS_QUADRO_PV.map(([t]) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.noId} className={l.d.especifico ? 'st-erro' : l.tuboQueda ? 'st-aviso' : ''} onClick={() => setSelecao({ tipo: 'no', id: l.noId })}>
              {COLUNAS_QUADRO_PV.map(([t, f]) => (
                <td key={t}>{f(l)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ margin: '16px 0 6px' }}>Detalhes típicos dos PVs</h3>
      <div className="barra-tabela">
        <label>
          Escala 1:{' '}
          <select value={escala} onChange={(e) => setEscala(Number(e.target.value))} aria-label="Escala dos detalhes">
            {[20, 25, 50].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <span className="espaco" />
        <BotoesExportar desenho={desenho} nome="detalhes dos PVs" />
      </div>
      <VisualizadorDesenho desenho={desenho} />
    </div>
  )
}
