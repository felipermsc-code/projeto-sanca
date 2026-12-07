import { useEffect, useRef, useState } from 'react'
import { baixarArquivo } from './app/arquivo'
import DialogoImportarDwg from './app/DialogoImportarDwg'
import DialogoParametros from './app/DialogoParametros'
import { SIMBOLO_URL } from './app/simbolos'
import Escavacao from './app/Escavacao'
import MapView from './app/MapView'
import Orcamento from './app/Orcamento'
import PlantaRede from './app/PlantaRede'
import Perfil from './app/Perfil'
import PainelPropriedades from './app/PainelPropriedades'
import { PlanilhaNos, PlanilhaObservacoes, PlanilhaPVs, PlanilhaResultados, PlanilhaTrechos } from './app/Planilhas'
import { nomeFuso } from './app/geo'
import { useOrcamento, usePlanoEscavacao, useResultado } from './app/resultado'
import { gerarMemorial } from './app/memorial'
import { useProjeto, type Aba } from './app/store'

const ABAS: [Aba, string][] = [
  ['mapa', 'Traçado'],
  ['nos', 'Nós'],
  ['trechos', 'Trechos'],
  ['resultados', 'Resultados'],
  ['pvs', 'PVs'],
  ['perfil', 'Perfil'],
  ['planta', 'Planta da rede'],
  ['escavacao', 'Planta de escavação'],
  ['orcamento', 'Orçamento'],
  ['observacoes', 'Observações'],
]

function Status() {
  const r = useResultado()
  const semCota = useProjeto((s) => s.projeto.rede.nos.filter((n) => n.cotaTerreno == null).length)
  const setAba = useProjeto((s) => s.setAba)
  const erros = r.observacoes.filter((o) => o.nivel === 'erro').length
  const avisos = r.observacoes.length - erros
  const vazio = !r.trechos.length && !r.observacoes.length
  const classe = vazio ? 'neutro' : erros ? 'erro' : avisos ? 'aviso' : 'ok'
  const texto = vazio
    ? 'Sem rede'
    : erros
      ? `${erros} erro${erros > 1 ? 's' : ''}${avisos ? ` · ${avisos} aviso${avisos > 1 ? 's' : ''}` : ''}`
      : avisos
        ? `${avisos} aviso${avisos > 1 ? 's' : ''}`
        : 'Dimensionamento OK'
  return (
    <button className={`status ${classe}`} onClick={() => setAba('observacoes')} title="Ver observações">
      <span className="luz" />
      {texto}
      {semCota > 0 && <span className="pendencia">{semCota} PV sem cota</span>}
    </button>
  )
}

function BotaoMemorial() {
  const projeto = useProjeto((s) => s.projeto)
  const resultado = useResultado()
  const orcamento = useOrcamento()
  const plano = usePlanoEscavacao()
  const setMensagem = useProjeto((s) => s.setMensagem)
  function abrir() {
    const w = window.open('', '_blank')
    if (!w) {
      setMensagem('O navegador bloqueou a janela do memorial. Permita pop-ups para este site e tente de novo.')
      return
    }
    w.document.open()
    w.document.write(gerarMemorial(projeto, resultado, orcamento, plano))
    w.document.close()
  }
  return (
    <button onClick={abrir} disabled={!resultado.trechos.length} title="Memorial descritivo e de cálculo, para imprimir ou salvar em PDF">
      Memorial (PDF)
    </button>
  )
}

export default function App() {
  const projeto = useProjeto((s) => s.projeto)
  const { aba, ferramenta, mensagem, passado, futuro, selecao } = useProjeto()
  const { setAba, setFerramenta, setMensagem, desfazer, refazer, novo, carregar, alterar, removerSelecao, pararTracado } = useProjeto()
  const [parametros, setParametros] = useState(false)
  const [importarDwg, setImportarDwg] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)

  // título da aba do navegador: projeto e programa
  useEffect(() => {
    document.title = projeto.nome ? `${projeto.nome} – SANCa` : 'SANCa'
  }, [projeto.nome])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const editando = alvo.tagName === 'INPUT' || alvo.tagName === 'SELECT' || alvo.tagName === 'TEXTAREA'
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editando) {
        e.preventDefault()
        if (e.shiftKey) refazer()
        else desfazer()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !editando) {
        e.preventDefault()
        refazer()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        salvar()
      } else if (editando) return
      else if (e.key === 'Escape') pararTracado()
      else if (e.key === 'Delete' || e.key === 'Backspace') removerSelecao()
      else if (e.key.toLowerCase() === 't') setFerramenta('tracar')
      else if (e.key.toLowerCase() === 's') setFerramenta('selecionar')
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  useEffect(() => {
    if (!mensagem) return
    const t = setTimeout(() => setMensagem(null), 5000)
    return () => clearTimeout(t)
  }, [mensagem, setMensagem])

  function salvar() {
    const p = useProjeto.getState().projeto
    const blob = new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' })
    baixarArquivo(`${p.nome || 'projeto'}.esgoto.json`, blob)
  }

  async function abrir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      carregar(JSON.parse(await f.text()))
      setAba('mapa')
    } catch {
      setMensagem('Arquivo inválido: não é um projeto salvo por este programa.')
    }
  }

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">
          <img className="logo" src={SIMBOLO_URL} alt="" aria-hidden="true" />
          <span className="marca-nome" title="SANCa – projeto de redes coletoras de esgoto">SANCa</span>
          <input
            className="nome-projeto"
            value={projeto.nome}
            onChange={(e) => alterar((p) => ({ ...p, nome: e.target.value }))}
            aria-label="Nome do projeto"
          />
        </div>
        <div className="grupo">
          <button onClick={() => confirm('Começar um projeto novo? O atual será descartado se não tiver sido salvo em arquivo.') && novo()}>Novo</button>
          <button onClick={() => arquivo.current?.click()}>Abrir</button>
          <button onClick={salvar} title="Ctrl+S">
            Salvar
          </button>
          <input ref={arquivo} type="file" accept=".json" hidden onChange={abrir} />
        </div>
        <div className="grupo">
          <button onClick={() => setImportarDwg(true)} title="Curvas de nível, ruas e pontos cotados">
            Importar DWG
          </button>
          <BotaoMemorial />
        </div>
        <div className="grupo">
          <button onClick={desfazer} disabled={!passado.length} title="Desfazer (Ctrl+Z)">
            ↶ Desfazer
          </button>
          <button onClick={refazer} disabled={!futuro.length} title="Refazer (Ctrl+Y)">
            ↷ Refazer
          </button>
        </div>
        <div className="grupo segmentado">
          <button className={ferramenta === 'tracar' ? 'ativo' : ''} onClick={() => setFerramenta('tracar')} title="Traçar rede (T)">
            ✎ Traçar
          </button>
          <button className={ferramenta === 'selecionar' ? 'ativo' : ''} onClick={() => setFerramenta('selecionar')} title="Selecionar e mover (S)">
            ➚ Selecionar
          </button>
        </div>
        <button className="primario" onClick={() => setParametros(true)}>
          Parâmetros
        </button>
        <div className="espaco" />
        <Status />
      </header>

      <nav className="abas">
        {ABAS.map(([k, t]) => (
          <button key={k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>
            {t}
          </button>
        ))}
        <span className="espaco" />
        {projeto.fuso && <span className="fuso">{nomeFuso(projeto.fuso)}</span>}
      </nav>

      <main className="corpo">
        <section className="area">
          <div className={aba === 'mapa' ? 'visivel' : 'oculto'}>
            <MapView />
          </div>
          {aba === 'nos' && <PlanilhaNos />}
          {aba === 'trechos' && <PlanilhaTrechos />}
          {aba === 'resultados' && <PlanilhaResultados />}
          {aba === 'pvs' && <PlanilhaPVs />}
          {aba === 'perfil' && <Perfil />}
          {aba === 'escavacao' && <Escavacao />}
          {aba === 'orcamento' && <Orcamento />}
          {aba === 'planta' && <PlantaRede />}
          {aba === 'observacoes' && <PlanilhaObservacoes />}
        </section>
        {(aba === 'mapa' || selecao) && <PainelPropriedades />}
      </main>

      {mensagem && (
        <div className="toast" role="status" onClick={() => setMensagem(null)}>
          {mensagem}
        </div>
      )}
      {parametros && <DialogoParametros aoFechar={() => setParametros(false)} />}
      {importarDwg && <DialogoImportarDwg aoFechar={() => setImportarDwg(false)} />}
    </div>
  )
}
