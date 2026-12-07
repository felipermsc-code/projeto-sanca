import { useMemo, useState } from 'react'
import { ESCORAMENTOS_MOS, NOMES_SOLO, recomendarEscoramento, REGRAS_GERAIS_MOS, TEXTO_CRITERIO, type CriterioBotaFora, type TipoSolo } from '../engine'
import { desenharEscavacao } from './plantas'
import { BotoesExportar, VisualizadorDesenho } from './VisualizadorDesenho'
import { fmt, usePlanoEscavacao } from './resultado'
import { useProjeto } from './store'

const SOLOS = Object.entries(NOMES_SOLO) as [TipoSolo, string][]

export default function Escavacao() {
  const projeto = useProjeto((s) => s.projeto)
  const { atualizarBanco, atualizarTrecho, setSelecao } = useProjeto()
  const plano = usePlanoEscavacao()
  const { banco } = projeto
  const [escala, setEscala] = useState(500)
  const nomeT = (id: string) => projeto.rede.trechos.find((t) => t.id === id)?.nome ?? id
  const trecho = (id: string) => projeto.rede.trechos.find((t) => t.id === id)!

  const desenho = useMemo(
    () =>
      desenharEscavacao(projeto, plano, {
        escala,
        titulo: `PLANTA DE ESCAVAÇÃO - ${projeto.nome}`,
        criterioTexto: TEXTO_CRITERIO[banco.criterioBotaFora],
        criterioVala:
          banco.criterioVala === 'corsan'
            ? 'Larguras de vala e escoramento: tabela de solos da CORSAN (Caderno de Encargos, Cap. 04), por DN, profundidade e solo.'
            : 'Larguras de vala: ABNT NBR 17015:2023, Anexo B, Tabela B.1 (esgoto), por DN, cota de corte e tipo de escoramento.',
        ruas: true,
      }),
    [projeto, plano, escala, banco.criterioBotaFora, banco.criterioVala],
  )

  if (!plano.length) return <p className="vazio pad">Sem trechos calculados: trace a rede e informe as cotas do terreno.</p>

  return (
    <div className="tabela-wrap">
      <div className="grade-campos" style={{ marginBottom: 10 }}>
        <label className="linha">
          <span>Solo predominante</span>
          <select value={banco.soloPadrao} onChange={(e) => atualizarBanco((b) => ({ ...b, soloPadrao: e.target.value as TipoSolo }))}>
            {SOLOS.map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="linha">
          <span>Material escavado</span>
          <select
            value={banco.criterioBotaFora}
            onChange={(e) => atualizarBanco((b) => ({ ...b, criterioBotaFora: e.target.value as CriterioBotaFora }))}
          >
            <option value="nbr17015">NBR 17015 / NR-18: h/2, mínimo 1,00 m</option>
            <option value="corsan">CORSAN: h, mínimo 1,00 m</option>
          </select>
        </label>
        <label className="linha">
          <span>Larguras no orçamento</span>
          <select
            value={banco.criterioVala}
            onChange={(e) => atualizarBanco((b) => ({ ...b, criterioVala: e.target.value as 'nbr17015' | 'corsan' | 'manual' }))}
          >
            <option value="nbr17015">NBR 17015 (Tabela B.1)</option>
            <option value="corsan">Tabela CORSAN</option>
            <option value="manual">Tabelas por material</option>
          </select>
        </label>
      </div>
      <div className="aviso-faixa">
        <b>Critérios.</b>{' '}
        {banco.criterioVala === 'corsan'
          ? 'Largura de vala e escoramento pela tabela de solos da CORSAN (Cap. 04), conforme DN, profundidade máxima do trecho e solo.'
          : 'Largura de vala pela ABNT NBR 17015:2023 (Anexo B, Tabela B.1 – esgoto), conforme DN, cota de corte máxima do trecho e tipo de escoramento. O escoramento de cada trecho é o recomendado pelo Manual de Obras de Saneamento (Módulo 05) pela profundidade e pelo solo, e é o mesmo do orçamento; pode ser trocado no trecho (painel ou aba Orçamento). O definitivo vem do cálculo do escoramento (NBR 17015, 4.2.7).'}{' '}
        Escavações com mais de 1,25 m devem ser escoradas ou ter taludes (NR-18, 18.7.2.8). {TEXTO_CRITERIO[banco.criterioBotaFora]}.
        {banco.criterioVala === 'manual' && (
          <div>O orçamento está usando as tabelas por material; escolha NBR 17015 ou CORSAN acima para que as quantidades sigam esta planta.</div>
        )}
      </div>
      <div className="barra-tabela">
        <label>
          Escala 1:{' '}
          <select value={escala} onChange={(e) => setEscala(Number(e.target.value))} aria-label="Escala">
            {[250, 500, 1000, 2000].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <span className="espaco" />
        <BotoesExportar desenho={desenho} nome="planta de escavação" />
      </div>
      <VisualizadorDesenho desenho={desenho} />
      <table className="tabela quant">
        <thead>
          <tr>
            <th>Trecho</th>
            <th>DN</th>
            <th>Ext. (m)</th>
            <th>Solo</th>
            <th>Prof. vala mont/jus (m)</th>
            <th>Escoramento</th>
            <th title="Manual de Obras de Saneamento, Módulo 05 (SANEPAR): tipo que melhor se aplica ao trecho e alternativas; passe o mouse para ver o porquê. O escoramento adotado é o do orçamento.">
              Recomendado (MOS 05)
            </th>
            <th>Largura vala (m)</th>
            <th>Largura pavimento (m)</th>
            <th>Material a mais de (m)</th>
            <th>Volume (m³)</th>
          </tr>
        </thead>
        <tbody>
          {plano.map((v) => (
            <tr key={v.trechoId}>
              <td className="calc link" onClick={() => setSelecao({ tipo: 'trecho', id: v.trechoId })}>
                {nomeT(v.trechoId)}
                {v.existente ? ' (exist.)' : ''}
              </td>
              <td className="calc">{v.diametro}</td>
              <td className="calc">{fmt(v.extensao)}</td>
              <td>
                <select
                  aria-label="Solo do trecho"
                  value={trecho(v.trechoId).tipoSolo ?? ''}
                  onChange={(e) => atualizarTrecho(v.trechoId, { tipoSolo: (e.target.value || null) as TipoSolo | null })}
                >
                  <option value="">Padrão ({NOMES_SOLO[banco.soloPadrao]})</option>
                  {SOLOS.map(([s, t]) => (
                    <option key={s} value={s}>
                      {t}
                    </option>
                  ))}
                </select>
              </td>
              <td className="calc">
                {fmt(v.profMontante)} / {fmt(v.profJusante)}
              </td>
              <td className="calc" style={{ textAlign: 'left' }}>{v.escoramentoNome}</td>
              {(() => {
                const r = recomendarEscoramento(v.profMax, v.solo, v.larguraVala)
                const dica = [r.justificativa, ...r.alternativas.map((a) => `Alternativa: ${a.e.nome} — ${a.quando}.`)].join('\n')
                return (
                  <td className="calc" style={{ textAlign: 'left' }} title={dica}>
                    {r.principal.id === v.escoramento ? (
                      <span className="nota">o adotado</span>
                    ) : (
                      <>
                        {r.principal.nome}
                        {r.principal.item !== '–' ? ` (${r.principal.item})` : ''}
                      </>
                    )}
                    {r.alternativas.length > 0 && <span className="nota"> · alt.: {r.alternativas.map((a) => a.e.nome).join(', ')}</span>}
                  </td>
                )
              })()}
              <td className="calc">{fmt(v.larguraVala)}</td>
              <td className="calc">{fmt(v.larguraPavimento)}</td>
              <td className="calc">{fmt(v.distanciaBotaFora)}</td>
              <td className="calc">{fmt(v.volume)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="base-escoramento">
        <summary>Tipos de escoramento – Manual de Obras de Saneamento, Módulo 05 (SANEPAR, 4ª ed., 2012)</summary>
        <ul className="nota">
          {REGRAS_GERAIS_MOS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <table className="tabela quant">
          <thead>
            <tr>
              <th>Item</th>
              <th>Tipo</th>
              <th>Peças e espaçamentos</th>
              <th>Prof. máx.</th>
              <th>Via pública</th>
              <th>Limites e cuidados</th>
              <th>Medição</th>
            </tr>
          </thead>
          <tbody>
            {ESCORAMENTOS_MOS.filter((e) => e.id !== 'sem').map((e) => (
              <tr key={e.id}>
                <td>{e.item}</td>
                <td>{e.nome}</td>
                <td className="texto">{e.pecas}</td>
                <td>{e.profMax == null ? '–' : `${fmt(e.profMax)} m`}</td>
                <td>{e.emViaPublica ? 'sim' : 'não'}</td>
                <td className="texto">{e.limites}</td>
                <td className="texto">{e.medicao}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
