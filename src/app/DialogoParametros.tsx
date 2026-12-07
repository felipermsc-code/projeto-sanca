import { useState } from 'react'
import { PARAMETROS_PADRAO, vazaoMedia, type DadosEtapa, type ParametrosCalculo } from '../engine'
import BancoCustosView from './BancoCustos'
import { CampoNumero } from './campos'
import { fmt } from './resultado'
import { useProjeto } from './store'

type Aba = 'consumo' | 'gerais' | 'criterios' | 'materiais' | 'custos'

function Campo({
  rotulo,
  ajuda,
  valor,
  aoMudar,
}: {
  rotulo: string
  ajuda?: string
  valor: number
  aoMudar: (v: number) => void
}) {
  return (
    <label className="linha" title={ajuda}>
      <span>{rotulo}</span>
      <CampoNumero valor={valor} aoMudar={(v) => v != null && aoMudar(v)} rotulo={rotulo} />
    </label>
  )
}

export default function DialogoParametros({ aoFechar }: { aoFechar: () => void }) {
  const p = useProjeto((s) => s.projeto.parametros)
  const materiais = useProjeto((s) => s.projeto.materiais)
  const atualizar = useProjeto((s) => s.atualizarParametros)
  const [aba, setAba] = useState<Aba>('consumo')

  const set = <K extends keyof ParametrosCalculo>(k: K) => (v: ParametrosCalculo[K]) => atualizar({ [k]: v } as Partial<ParametrosCalculo>)
  const etapa = (e: 'inicio' | 'fim', k: keyof DadosEtapa) => (v: number) => atualizar({ [e]: { ...p[e], [k]: v } })

  return (
    <div className="modal-fundo" onClick={aoFechar}>
      <div className={`modal${aba === 'materiais' || aba === 'custos' ? ' largo' : ''}`} role="dialog" aria-label="Parâmetros" onClick={(e) => e.stopPropagation()}>
        <h2>
          Parâmetros
          <button className="fechar" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </h2>
        <div className="abas-modal">
          {(
            [
              ['consumo', 'Dados de consumo'],
              ['gerais', 'Dados gerais'],
              ['criterios', 'Critérios de cálculo'],
              ['materiais', 'Materiais'],
              ['custos', 'Custos'],
            ] as [Aba, string][]
          ).map(([k, t]) => (
            <button key={k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>
              {t}
            </button>
          ))}
        </div>

        {aba === 'consumo' && (
          <div className="colunas">
            {(['inicio', 'fim'] as const).map((e) => (
              <fieldset key={e}>
                <legend>{e === 'inicio' ? 'Início de plano' : 'Fim de plano'}</legend>
                <Campo rotulo="População (hab)" valor={p[e].populacao} aoMudar={etapa(e, 'populacao')} />
                <Campo rotulo="Consumo per capita (l/hab·dia)" ajuda="Consumo efetivo, descontadas as perdas" valor={p[e].consumoPerCapita} aoMudar={etapa(e, 'consumoPerCapita')} />
                <Campo rotulo="Coeficiente de retorno" valor={p[e].coeficienteRetorno} aoMudar={etapa(e, 'coeficienteRetorno')} />
                {e === 'fim' && <Campo rotulo="K1 (dia de maior consumo)" valor={p.fim.k1} aoMudar={etapa('fim', 'k1')} />}
                <Campo rotulo="K2 (hora de maior consumo)" valor={p[e].k2} aoMudar={etapa(e, 'k2')} />
                <p className="nota">
                  Vazão média doméstica: <b>{fmt(vazaoMedia(p[e]), 3)} l/s</b> · máxima:{' '}
                  <b>{fmt(vazaoMedia(p[e]) * p[e].k2 * (e === 'fim' ? p.fim.k1 : 1), 3)} l/s</b>
                </p>
              </fieldset>
            ))}
          </div>
        )}

        {aba === 'gerais' && (
          <div className="colunas">
            <fieldset>
              <legend>Condições de cálculo</legend>
              <Campo rotulo="Vazão mínima (l/s)" valor={p.vazaoMinima} aoMudar={set('vazaoMinima')} />
              <Campo rotulo="Diâmetro mínimo (mm)" valor={p.diametroMinimo} aoMudar={set('diametroMinimo')} />
              <Campo rotulo="Taxa de infiltração (l/s·km)" valor={p.taxaInfiltracao} aoMudar={set('taxaInfiltracao')} />
              <Campo rotulo="Recobrimento mínimo (m)" ajuda="Sobre a geratriz superior do tubo. NBR 9649: 0,90 m no leito da rua, 0,65 m no passeio" valor={p.recobrimentoMinimo} aoMudar={set('recobrimentoMinimo')} />
              <Campo rotulo="Profundidade máxima (m)" valor={p.profundidadeMaxima} aoMudar={set('profundidadeMaxima')} />
              <Campo rotulo="Distância máxima entre PVs (m)" valor={p.distanciaMaximaPV} aoMudar={set('distanciaMaximaPV')} />
              <Campo rotulo="Altura do berço (m)" ajuda="Somada à profundidade do coletor para obter a profundidade da vala" valor={p.alturaBerco} aoMudar={set('alturaBerco')} />
            </fieldset>
            <fieldset>
              <legend>Limites hidráulicos</legend>
              <Campo rotulo="Tensão trativa mínima (Pa)" valor={p.tensaoTrativaMinima} aoMudar={set('tensaoTrativaMinima')} />
              <Campo rotulo="Velocidade máxima (m/s)" valor={p.velocidadeMaxima} aoMudar={set('velocidadeMaxima')} />
              <Campo rotulo="Lâmina máxima y/D" valor={p.laminaMaxima} aoMudar={set('laminaMaxima')} />
              <Campo rotulo="Lâmina máx. acima de Vc" valor={p.laminaMaximaAerada} aoMudar={set('laminaMaximaAerada')} />
              <Campo rotulo="Degrau mínimo (m)" valor={p.degrauMinimo} aoMudar={set('degrauMinimo')} />
              <label className="radio" title="CASAN: DN150 0,70 m · 200 0,85 · 250 1,10 · 300 1,25 · 350 1,55 · 400 1,65 (acima de 400, 1,65)">
                <input type="checkbox" checked={!!p.tuboQuedaCasan} onChange={(e) => set('tuboQuedaCasan')(e.target.checked)} /> Tubo de queda pela tabela da CASAN (altura mínima por DN)
              </label>
              <label className="radio" title="Padrão CASAN: a ponta seca é PV (Tipo 01, tubo DN 600 com fundo pré-moldado, até 1,20 m). Marcado, volta ao terminal de limpeza.">
                <input type="checkbox" checked={!!p.pontaSecaTL} onChange={(e) => set('pontaSecaTL')(e.target.checked)} /> Ponta seca como terminal de limpeza (TL)
              </label>
              {!p.tuboQuedaCasan && (
                <Campo rotulo="Degrau máximo (m)" ajuda="Acima disso o PV recebe tubo de queda" valor={p.degrauMaximo} aoMudar={set('degrauMaximo')} />
              )}
              <Campo rotulo="Declividade mín. construtiva (m/m)" valor={p.declividadeMinimaConstrutiva} aoMudar={set('declividadeMinimaConstrutiva')} />
            </fieldset>
          </div>
        )}

        {aba === 'criterios' && (
          <div className="colunas">
            <fieldset>
              <legend>Método de cálculo</legend>
              <label className="radio">
                <input type="radio" checked={p.metodo === 'manning'} onChange={() => set('metodo')('manning')} /> Manning
              </label>
              <label className="radio">
                <input type="radio" checked={p.metodo === 'universal'} onChange={() => set('metodo')('universal')} /> Fórmula universal
                (Colebrook-White)
              </label>
              <label className="linha">
                <span>Material padrão</span>
                <select value={p.materialPadraoId} onChange={(e) => set('materialPadraoId')(e.target.value)}>
                  {materiais.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} (n = {m.n}, k = {m.kMm} mm)
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
            <fieldset>
              <legend>Rugosidade</legend>
              <label className="radio">
                <input type="radio" checked={p.ajusteRugosidade === 'material'} onChange={() => set('ajusteRugosidade')('material')} /> Valor do material
              </label>
              <label className="radio">
                <input type="radio" checked={p.ajusteRugosidade === 'inferior'} onChange={() => set('ajusteRugosidade')('inferior')} /> Ajuste pela
                velocidade – inferior (otimista)
              </label>
              <label className="radio">
                <input type="radio" checked={p.ajusteRugosidade === 'superior'} onChange={() => set('ajusteRugosidade')('superior')} /> Ajuste pela
                velocidade – superior (pessimista)
              </label>
            </fieldset>
          </div>
        )}

        {(aba === 'materiais' || aba === 'custos') && <BancoCustosView parte={aba} />}

        <div className="acoes rodape">
          {aba !== 'materiais' && aba !== 'custos' && <button
            onClick={() => {
              if (confirm('Restaurar todos os parâmetros para os valores padrão?')) atualizar(structuredClone(PARAMETROS_PADRAO))
            }}
          >
            Restaurar padrões
          </button>}
          <span className="nota">O cálculo é refeito automaticamente a cada alteração.</span>
          <button className="primario" onClick={aoFechar}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  )
}
