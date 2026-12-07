import { indiceDe } from '../engine'
import { CampoNumero, CampoTexto, TIPOS_NO } from './campos'
import { fmt, moeda, useOrcamento, useResultado } from './resultado'
import { useProjeto } from './store'

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="linha">
      <span>{rotulo}</span>
      {children}
    </label>
  )
}

function Valor({ rotulo, v, un }: { rotulo: string; v: string; un?: string }) {
  return (
    <div className="valor">
      <span>{rotulo}</span>
      <b>
        {v}
        {un && v !== '–' ? ` ${un}` : ''}
      </b>
    </div>
  )
}

export default function PainelPropriedades() {
  const selecao = useProjeto((s) => s.selecao)
  const projeto = useProjeto((s) => s.projeto)
  const { atualizarNo, atualizarTrecho, removerSelecao, dividirTrecho, inverterTrecho, setSelecao, setAba, setMensagem } = useProjeto()
  function calcularCotaNo(id: string) {
    const p = useProjeto.getState().projeto
    const n = p.rede.nos.find((x) => x.id === id)
    if (!p.base || !n) return
    const c = indiceDe(p.base).cota(n.x, n.y)
    if (c) atualizarNo(id, { cotaTerreno: Math.round(c.z * 1000) / 1000, cotaOrigem: c.origem })
    else setMensagem('Este PV está fora do alcance da topografia (aumente o raio de busca na base topográfica).')
  }
  const resultado = useResultado()
  const orcamento = useOrcamento()

  if (!selecao) {
    const n = projeto.rede.trechos.length
    return (
      <aside className="painel">
        <h2>Propriedades</h2>
        <p className="vazio">
          {n
            ? 'Selecione um PV ou trecho no mapa (ferramenta Selecionar) para ver e editar os dados.'
            : 'Comece traçando a rede: com a ferramenta Traçar, clique no mapa no ponto mais alto de cada coletor e siga para jusante.'}
        </p>
        <div className="resumo">
          <Valor rotulo="PVs" v={String(projeto.rede.nos.length)} />
          <Valor rotulo="Trechos" v={String(n)} />
          <Valor rotulo="Extensão total" v={fmt(resultado.extensaoTotal, 1)} un="m" />
        </div>
      </aside>
    )
  }

  if (selecao.tipo === 'no') {
    const no = projeto.rede.nos.find((n) => n.id === selecao.id)
    if (!no) return null
    const r = resultado.nos.find((x) => x.noId === no.id)
    const obs = resultado.observacoes.filter((o) => o.noId === no.id)
    return (
      <aside className="painel">
        <h2>
          PV {no.nome}
          <button className="fechar" onClick={() => setSelecao(null)} aria-label="Fechar">
            ×
          </button>
        </h2>
        <Linha rotulo="Nome">
          <CampoTexto valor={no.nome} aoMudar={(v) => atualizarNo(no.id, { nome: v })} />
        </Linha>
        <Linha rotulo="Tipo">
          <select value={no.tipo} onChange={(e) => atualizarNo(no.id, { tipo: e.target.value })}>
            {TIPOS_NO.map((t) => (
              <option key={t.sigla} value={t.sigla}>
                {t.sigla} – {t.nome}
              </option>
            ))}
          </select>
        </Linha>
        <Linha rotulo="Cota do terreno (m)">
          <CampoNumero
            valor={no.cotaTerreno}
            anulavel
            casas={3}
            placeholder="obrigatória"
            className={no.cotaTerreno == null ? 'pendente' : ''}
            aoMudar={(v) => atualizarNo(no.id, { cotaTerreno: v })}
          />
        </Linha>
        {(no.cotaOrigem || projeto.base) && (
          <p className="origem-cota">
            {no.cotaOrigem === 'curvas'
              ? 'Cota interpolada nas curvas de nível.'
              : no.cotaOrigem === 'pontos'
                ? 'Cota do ponto cotado mais próximo.'
                : no.cotaOrigem === 'relevo'
                  ? 'Cota estimada pelo relevo de satélite (precisão de metros).'
                  : no.cotaOrigem === 'manual'
                    ? 'Cota digitada.'
                    : ''}{' '}
            {projeto.base && (
              <button className="link-btn" onClick={() => calcularCotaNo(no.id)}>
                Calcular pela topografia
              </button>
            )}
          </p>
        )}
        <label className="radio">
          <input type="checkbox" checked={!!no.existente} onChange={(e) => atualizarNo(no.id, { existente: e.target.checked })} /> PV existente
          (fora do orçamento e do quadro de PVs; informe a cota de fundo medida)
        </label>
        <Linha rotulo="Cota de fundo (m)">
          <CampoNumero
            valor={no.cotaFundoFixa}
            anulavel
            casas={3}
            placeholder={r ? `${fmt(r.cotaFundo, 3)} calc.` : 'calcular'}
            className={no.cotaFundoFixa != null ? 'fixado' : ''}
            aoMudar={(v) => atualizarNo(no.id, { cotaFundoFixa: v })}
            rotulo="Cota de fundo fixa"
          />
        </Linha>
        <p className="origem-cota">
          {no.cotaFundoFixa != null ? (
            <>
              Cota de fundo <b>fixada</b>: a saída do PV fica nessa cota.{' '}
              <button className="link-btn" onClick={() => atualizarNo(no.id, { cotaFundoFixa: null })}>
                Voltar a calcular
              </button>
            </>
          ) : (
            <>
              Cota de fundo calculada. Digite um valor para fixá-la
              {r && (
                <>
                  {' '}
                  ou{' '}
                  <button className="link-btn" onClick={() => atualizarNo(no.id, { cotaFundoFixa: Math.round(r.cotaFundo * 1000) / 1000 })}>
                    fixar {fmt(r.cotaFundo, 3)}
                  </button>
                </>
              )}
              .
            </>
          )}
        </p>
        <Linha rotulo="Vazão pontual início (l/s)">
          <CampoNumero valor={no.vazaoPontualInicio} aoMudar={(v) => atualizarNo(no.id, { vazaoPontualInicio: v ?? 0 })} />
        </Linha>
        <Linha rotulo="Vazão pontual fim (l/s)">
          <CampoNumero valor={no.vazaoPontualFim} aoMudar={(v) => atualizarNo(no.id, { vazaoPontualFim: v ?? 0 })} />
        </Linha>
        <Linha rotulo="E – UTM (m)">
          <CampoNumero valor={no.x} casas={3} aoMudar={(v) => v != null && atualizarNo(no.id, { x: v })} />
        </Linha>
        <Linha rotulo="N – UTM (m)">
          <CampoNumero valor={no.y} casas={3} aoMudar={(v) => v != null && atualizarNo(no.id, { y: v })} />
        </Linha>

        {r && (
          <>
            <h3>Resultado</h3>
            <div className="resumo">
              <Valor rotulo={no.cotaFundoFixa != null ? 'Cota de fundo (fixada)' : 'Cota de fundo'} v={fmt(r.cotaFundo, 3)} un="m" />
              <Valor rotulo="Profundidade" v={fmt(r.profundidade, 2)} un="m" />
              <Valor rotulo="Maior queda" v={fmt(r.quedaMaxima, 2)} un="m" />
              <Valor rotulo="Tipo sugerido" v={r.tipoSugerido} />
            </div>
          </>
        )}
        <Observacoes itens={obs.map((o) => o.mensagem)} />
        <div className="acoes">
          <button className="perigo" onClick={removerSelecao}>
            Apagar PV e trechos ligados
          </button>
        </div>
      </aside>
    )
  }

  const t = projeto.rede.trechos.find((x) => x.id === selecao.id)
  if (!t) return null
  const r = resultado.trechos.find((x) => x.trechoId === t.id)
  const obs = resultado.observacoes.filter((o) => o.trechoId === t.id)
  const nomeNo = (id: string) => projeto.rede.nos.find((n) => n.id === id)?.nome ?? id
  const mat = projeto.materiais.find((m) => m.id === (t.materialId ?? projeto.parametros.materialPadraoId))

  return (
    <aside className="painel">
      <h2>
        Trecho {t.nome}
        <button className="fechar" onClick={() => setSelecao(null)} aria-label="Fechar">
          ×
        </button>
      </h2>
      <p className="sub">
        PV {nomeNo(t.noMontante)} → PV {nomeNo(t.noJusante)}
      </p>
      <Linha rotulo="Nome">
        <CampoTexto valor={t.nome} aoMudar={(v) => atualizarTrecho(t.id, { nome: v })} />
      </Linha>
      <Linha rotulo="Material">
        <select
          value={t.materialId ?? ''}
          onChange={(e) => atualizarTrecho(t.id, { materialId: e.target.value || undefined })}
        >
          <option value="">Padrão do projeto</option>
          {projeto.materiais.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
      </Linha>
      <Linha rotulo="Extensão (m)">
        <CampoNumero
          valor={t.extensao ?? null}
          anulavel
          placeholder={r ? `${fmt(r.extensao, 2)} (do traçado)` : 'do traçado'}
          aoMudar={(v) => atualizarTrecho(t.id, { extensao: v })}
        />
      </Linha>

      <label className="radio">
        <input type="checkbox" checked={!!t.existente} onChange={(e) => atualizarTrecho(t.id, { existente: e.target.checked })} /> Rede existente
        (só verificada, fora do orçamento)
      </label>
      {projeto.rede.trechos.filter((x) => x.noMontante === t.noMontante).length > 1 && (
        <Linha rotulo="Fração da vazão na derivação (%)">
          <CampoNumero
            valor={t.fracaoDerivacao != null ? t.fracaoDerivacao * 100 : null}
            anulavel
            placeholder={r ? `${fmt(r.fracaoDerivacao * 100, 1)} (automática)` : 'dividir igualmente'}
            aoMudar={(v) => atualizarTrecho(t.id, { fracaoDerivacao: v == null ? null : Math.max(0, Math.min(100, v)) / 100 })}
          />
        </Linha>
      )}

      <h3>Verificação (opcional)</h3>
      <Linha rotulo="Diâmetro fixo (mm)">
        <select
          value={t.diametroFixo ?? ''}
          onChange={(e) => atualizarTrecho(t.id, { diametroFixo: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Dimensionar</option>
          {mat?.diametros.map((d) => (
            <option key={d} value={d}>
              DN {d}
            </option>
          ))}
        </select>
      </Linha>
      <Linha rotulo="Cota coletor montante fixa">
        <CampoNumero valor={t.cotaMontanteFixa} anulavel casas={3} placeholder="calcular" aoMudar={(v) => atualizarTrecho(t.id, { cotaMontanteFixa: v })} />
      </Linha>
      <Linha rotulo="Cota coletor jusante fixa">
        <CampoNumero valor={t.cotaJusanteFixa} anulavel casas={3} placeholder="calcular" aoMudar={(v) => atualizarTrecho(t.id, { cotaJusanteFixa: v })} />
      </Linha>
      <Linha rotulo="Recobrimento mínimo (m)">
        <CampoNumero valor={t.recobrimentoMinimo} anulavel placeholder={`global: ${fmt(projeto.parametros.recobrimentoMinimo)}`} aoMudar={(v) => atualizarTrecho(t.id, { recobrimentoMinimo: v })} />
      </Linha>
      <Linha rotulo="Profundidade máxima (m)">
        <CampoNumero valor={t.profundidadeMaxima} anulavel placeholder={`global: ${fmt(projeto.parametros.profundidadeMaxima)}`} aoMudar={(v) => atualizarTrecho(t.id, { profundidadeMaxima: v })} />
      </Linha>

      {r && (
        <>
          <h3>Resultado · coletor {r.coletor}</h3>
          <div className="resumo">
            <Valor rotulo="Diâmetro" v={`DN ${r.diametro}`} />
            <Valor rotulo="Extensão real (inclinada)" v={fmt(r.extensaoReal, 2)} un="m" />
            <Valor rotulo="Declividade" v={fmt(r.declividade, 5)} un="m/m" />
            <Valor rotulo="Decl. terreno" v={fmt(r.declividadeTerreno, 5)} un="m/m" />
            <Valor rotulo="Decl. mínima" v={fmt(r.declividadeMinima, 5)} un="m/m" />
            <Valor rotulo="Cota coletor mont." v={fmt(r.cotaColetorMontante, 3)} un="m" />
            <Valor rotulo="Cota coletor jus." v={fmt(r.cotaColetorJusante, 3)} un="m" />
            <Valor rotulo="Profundidade mont." v={fmt(r.profundidadeMontante)} un="m" />
            <Valor rotulo="Profundidade jus." v={fmt(r.profundidadeJusante)} un="m" />
            <Valor rotulo="Vazão jus. início" v={fmt(r.vazaoJusanteInicio, 3)} un="l/s" />
            <Valor rotulo="Vazão jus. fim" v={fmt(r.vazaoJusanteFim, 3)} un="l/s" />
            <Valor rotulo="y/D fim" v={fmt(r.laminaFim)} />
            <Valor rotulo="Velocidade fim" v={fmt(r.velocidadeFim)} un="m/s" />
            <Valor rotulo="Vel. crítica" v={fmt(r.velocidadeCritica)} un="m/s" />
            <Valor rotulo="Tensão trativa" v={fmt(r.tensaoTrativaInicio)} un="Pa" />
            {r.degrauMontante > 0.001 && <Valor rotulo="Degrau no PV mont." v={fmt(r.degrauMontante)} un="m" />}
          </div>
        </>
      )}
      {r && (() => {
        const q = orcamento.trechos.find((x) => x.trechoId === t.id)
        const { banco } = projeto
        const nomeEsc = (id: string) => banco.escoramentos.find((e) => e.id === id)?.nome ?? id
        return (
          <>
            <h3>Quantitativos</h3>
            <Linha rotulo="Pavimento">
              <select value={t.pavimentoId ?? ''} onChange={(e) => atualizarTrecho(t.id, { pavimentoId: e.target.value || null })}>
                <option value="">Padrão do projeto</option>
                {banco.pavimentos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
            </Linha>
            <Linha rotulo="Escoramento">
              <select value={t.escoramentoId ?? ''} onChange={(e) => atualizarTrecho(t.id, { escoramentoId: e.target.value || null })}>
                <option value="">{banco.escoramentoAutomatico ? 'Automático' : 'Padrão'}{q ? `: ${nomeEsc(q.escoramentoId)}` : ''}</option>
                {banco.escoramentos.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </Linha>
            {q && (
              <div className="resumo">
                <Valor rotulo="Largura da vala" v={fmt(q.larguraVala)} un="m" />
                <Valor rotulo="Escavação" v={fmt(q.escavacao)} un="m³" />
                <Valor rotulo="Reaterro" v={fmt(q.reaterro)} un="m³" />
                <Valor rotulo="Custo (sem PVs)" v={moeda(q.custoDireto)} />
              </div>
            )}
          </>
        )
      })()}
      <Observacoes itens={obs.map((o) => o.mensagem)} />
      <div className="acoes">
        {r && (
          <button className="primario" onClick={() => setAba('perfil')}>
            Ver perfil do coletor
          </button>
        )}
        <button onClick={() => dividirTrecho(t.id)}>Dividir ao meio</button>
        <button onClick={() => inverterTrecho(t.id)}>Inverter sentido</button>
        <button className="perigo" onClick={removerSelecao}>
          Apagar trecho
        </button>
      </div>
    </aside>
  )
}

function Observacoes({ itens }: { itens: string[] }) {
  if (!itens.length) return null
  return (
    <ul className="obs">
      {itens.map((m, i) => (
        <li key={i}>{m}</li>
      ))}
    </ul>
  )
}
