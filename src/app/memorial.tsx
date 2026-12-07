import { renderToStaticMarkup } from 'react-dom/server'
import {
  CHAMINE_MAX,
  FUNDACAO_PV,
  LAJE_REDUCAO,
  NOME_MATERIAL_BALAO,
  PADRAO_PV_CASAN,
  TUBO_QUEDA_CASAN,
  NOMES_SOLO,
  ESCORAMENTOS_MOS,
  REGRAS_GERAIS_MOS,
  recomendarEscoramento,
  TEXTO_CRITERIO,
  taxasLineares,
  vazaoMedia,
  type Orcamento,
  type ResultadoCalculo,
  type ValaTrecho,
} from '../engine'
import { nomeFuso } from './geo'
import { Desenho } from './Perfil'
import { coletores, montarPerfil } from './perfil'
import { COLUNAS_QUADRO_PV, linhasQuadroPV } from './quadroPV'
import { fmt, moeda, statusPorTrecho } from './resultado'
import { seloSvg, SIMBOLO_SVG } from './simbolos'
import type { Projeto } from './store'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Memorial descritivo e de cálculo em HTML, para imprimir ou salvar em PDF. */
export function gerarMemorial(p: Projeto, r: ResultadoCalculo, o: Orcamento, plano: ValaTrecho[] = []): string {
  const pr = p.parametros
  const nomeT = new Map(p.rede.trechos.map((t) => [t.id, t]))
  const nomeN = new Map(p.rede.nos.map((n) => [n.id, n.nome]))
  const mat = (id: string) => p.materiais.find((m) => m.id === id)?.nome ?? id
  const tx = taxasLineares(pr, r.extensaoTotal)
  const hoje = new Date().toLocaleDateString('pt-BR')
  const erros = r.observacoes.filter((x) => x.nivel === 'erro').length
  const status = statusPorTrecho(r)

  // resumo por material e diâmetro
  const porDN = new Map<string, number>()
  r.trechos.forEach((t) => porDN.set(`${mat(t.materialId)} DN ${t.diametro}`, (porDN.get(`${mat(t.materialId)} DN ${t.diametro}`) ?? 0) + t.extensaoReal))
  const tipos = new Map<string, number>()
  r.nos.forEach((n) => tipos.set(n.tipoSugerido, (tipos.get(n.tipoSugerido) ?? 0) + 1))
  const profs = r.nos.map((n) => n.profundidade)

  const perfis = coletores(r)
    .map((c) => {
      const perf = montarPerfil(p.rede, r, c, false, mat)
      if (!perf) return ''
      const svg = renderToStaticMarkup(
        <Desenho ref={null} perfil={perf} largura={1000} laminaInicio={false} status={status} selecionado={null} aoClicar={() => {}} titulo={`Coletor ${c}`} />,
      )
      return `<div class="perfil">${svg}</div>`
    })
    .join('')

  // escavação e reaterro
  const b = p.banco
  const pm = b.premissas
  const cm = (m: number) => `${fmt(m * 100, 0)} cm`
  const criterioVala = b.criterioVala === 'corsan' ? 'tabela de solos da CORSAN (Caderno de Encargos, Cap. 04)' : b.criterioVala === 'manual' ? 'tabela de larguras definida no projeto, por material' : 'ABNT NBR 17015:2023, Anexo B, Tabela B.1 (esgoto sanitário)'
  const novas = o.trechos
  const soma = (f: (q: (typeof novas)[number]) => number) => novas.reduce((a, q) => a + f(q), 0)
  const valas = plano.filter((v) => !v.existente)
  const hValas = valas.map((v) => v.profMax)
  const comEscoramento = valas.filter((v) => v.escoramento !== 'sem')
  const extEscorada = comEscoramento.reduce((a, v) => a + v.extensao, 0)
  const extValas = valas.reduce((a, v) => a + v.extensao, 0)
  const porEscoramento = new Map<string, number>()
  valas.forEach((v) => porEscoramento.set(v.escoramentoNome, (porEscoramento.get(v.escoramentoNome) ?? 0) + v.extensao))
  const hMaxRede = hValas.length ? Math.max(...hValas) : 0
  const afastMax = valas.length ? Math.max(...valas.map((v) => v.distanciaBotaFora)) : 0
  const largs = valas.map((v) => v.larguraVala)
  const faixaLargura = !largs.length ? '' : Math.min(...largs) === Math.max(...largs) ? `largura de ${fmt(largs[0])} m` : `largura entre ${fmt(Math.min(...largs))} m e ${fmt(Math.max(...largs))} m`
  const quadro = linhasQuadroPV(p, r)
  const porBalao = new Map<string, number>()
  quadro.forEach((l) => {
    const k = `Tipo ${String(l.d.tipo).padStart(2, '0')} (balão Ø ${l.d.balao} mm)`
    porBalao.set(k, (porBalao.get(k) ?? 0) + 1)
  })
  const obsItem = (chave: string, auto: string) => p.obsOrcamento?.[chave] ?? auto

  const linha = (cels: (string | number)[]) => `<tr>${cels.map((c) => `<td>${typeof c === 'number' ? c : esc(c)}</td>`).join('')}</tr>`
  const linhaJ = (a: string, v: string, j: string) => `<tr><td>${esc(a)}</td><td class="centro">${esc(v)}</td><td class="just">${j}</td></tr>`
  const ordenados = [...r.trechos].sort((a, b) => a.coletor - b.coletor)

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Memorial – ${esc(p.nome)}</title>
<style>
  @page { size: A4; margin: 15mm 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #111; margin: 0 auto; max-width: 1000px; padding: 16px; }
  h1 { font-size: 18pt; margin: 0 0 4px; } h2 { font-size: 13pt; margin: 22px 0 8px; border-bottom: 1.5px solid #333; padding-bottom: 3px; }
  h3 { font-size: 11pt; margin: 14px 0 6px; }
  p { margin: 6px 0; line-height: 1.45; text-align: justify; }
  table { border-collapse: collapse; width: 100%; margin: 6px 0 10px; font-size: 9pt; }
  th, td { border: 1px solid #999; padding: 3px 5px; } th { background: #eee; } td { text-align: right; } td:first-child { text-align: left; }
  table.dados td:last-child { text-align: right; } table.dados td { width: 50%; }
  table.dados.larga2 td { width: auto; } td.centro { text-align: center; white-space: nowrap; } td.just, table.dados td.just { text-align: justify; width: 60%; }
  ul, ol { margin: 6px 0 6px 22px; padding: 0; } li { margin: 3px 0; line-height: 1.4; text-align: justify; }
  .larga { font-size: 7.5pt; } .larga td, .larga th { padding: 2px 3px; }
  .formula { font-family: 'Cambria Math', 'Times New Roman', serif; font-size: 11pt; margin: 4px 0 4px 20px; }
  .perfil { page-break-inside: avoid; margin: 10px 0; } .perfil svg { width: 100%; height: auto; }
  .selo { display: flex; align-items: center; gap: 14px; margin-top: 28px; page-break-inside: avoid; }
  .capa .simbolo { width: 34px; height: 34px; float: right; }
  .capa { border-bottom: 3px solid #1d6fd8; padding-bottom: 10px; margin-bottom: 10px; }
  .nota { color: #555; font-size: 9pt; } .erro { color: #b00; } .barra { position: sticky; top: 0; background: #fff; padding: 8px 0; text-align: right; }
  @media print { .barra { display: none; } body { padding: 0; } }
</style></head><body>
<div class="barra"><button onclick="window.print()">Imprimir / salvar em PDF</button></div>
<div class="capa">${SIMBOLO_SVG.replace('<svg ', '<svg class="simbolo" ')}<h1>Memorial descritivo e de cálculo</h1>
<div><b>Rede coletora de esgoto sanitário – ${esc(p.nome)}</b></div>
<div class="nota">Emitido em ${hoje} pelo SANCa${p.fuso ? ` · Coordenadas ${nomeFuso(p.fuso)}` : ''}</div></div>

<h2>1. Objeto e escopo</h2>
<p>Este memorial apresenta os critérios, a metodologia, as justificativas técnicas e os resultados do projeto da rede coletora de esgoto
sanitário <b>${esc(p.nome)}</b>, composta por ${r.trechos.length} trechos, ${r.nos.length} poços de visita e singularidades, com extensão total de
${fmt(r.extensaoTotal)} m. Abrange o dimensionamento hidráulico, a definição do traçado vertical (cotas e profundidades), as condições de
escavação, escoramento e reaterro das valas, a disposição do material escavado, a recomposição de pavimentos, os quantitativos e a estimativa de custo.</p>
<p>Cada critério adotado é acompanhado do motivo técnico ou normativo que o fundamenta, de modo que o projeto possa ser verificado, executado e
fiscalizado com base nas mesmas premissas.</p>

<h2>2. Normas e documentos de referência</h2>
<ul>
<li><b>ABNT NBR 9649</b> – Projeto de redes coletoras de esgoto sanitário: vazões, diâmetro mínimo, autolimpeza (tensão trativa), lâmina
d'água, velocidades, recobrimento e singularidades.</li>
<li><b>ABNT NBR 14486</b> – Sistemas enterrados para condução de esgoto sanitário – Projeto de redes coletoras com tubos de PVC.</li>
<li><b>ABNT NBR 17015:2023</b> – Execução de obras lineares para transporte de água e esgoto: larguras de vala (Anexo B), tipos de
escoramento (Anexo C), disposição do material escavado (4.2.6 e 4.2.7), remoção de pavimento e detalhe de assentamento e reaterro.</li>
<li><b>NR-18</b> – Segurança e saúde no trabalho na indústria da construção: escavações (18.7), faixa livre de cargas nas bordas
(18.7.2.7) e proteção obrigatória de escavações com mais de 1,25 m (18.7.2.8).</li>
<li><b>CORSAN</b> – Caderno de Encargos, Cap. 04 (tabela de solos), usado como referência complementar.</li>
<li><b>CASAN</b> – Anexo 8: Padrão poço de visita em concreto e tampão de ferro fundido (Tipos 01 a 06, dimensões dos poços e altura mínima do tubo de queda); <b>ABNT NBR 10160</b> – Tampões e grelhas de ferro fundido dúctil.</li>
<li><b>SINAPI</b> – Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil, para composições e insumos do orçamento.</li>
</ul>
<p>Quando há divergência, prevalece a seguinte ordem: normas da ABNT, NR-18 (que é obrigatória e prevalece em tudo o que se refere à
segurança do trabalho) e, por fim, as especificações da concessionária.</p>

<h2>3. Dados de projeto</h2>
<table class="dados"><tr><th></th><th>Início de plano</th><th>Fim de plano</th></tr>
${linha(['População (hab)', fmt(pr.inicio.populacao, 0), fmt(pr.fim.populacao, 0)])}
${linha(['Consumo per capita (l/hab·dia)', fmt(pr.inicio.consumoPerCapita, 1), fmt(pr.fim.consumoPerCapita, 1)])}
${linha(['Coeficiente de retorno C', fmt(pr.inicio.coeficienteRetorno), fmt(pr.fim.coeficienteRetorno)])}
${linha(['Coeficiente K1', '–', fmt(pr.fim.k1)])}
${linha(['Coeficiente K2', fmt(pr.inicio.k2), fmt(pr.fim.k2)])}
${linha(['Vazão doméstica média (l/s)', fmt(vazaoMedia(pr.inicio), 3), fmt(vazaoMedia(pr.fim), 3)])}
${linha(['Taxa de infiltração (l/s·km)', fmt(pr.taxaInfiltracao, 3), fmt(pr.taxaInfiltracao, 3)])}
${linha(['Taxa de contribuição linear (l/s·km)', fmt(tx.inicio, 4), fmt(tx.fim, 4)])}
</table>
<p><b>Justificativas.</b> O <b>coeficiente de retorno</b> representa a fração da água consumida que chega à rede como esgoto (a diferença
é perdida em rega, lavagem e evaporação); a NBR 9649 recomenda 0,80 na falta de dados locais. O <b>K1</b> (dia de maior consumo) e o
<b>K2</b> (hora de maior consumo) reproduzem a variação da contribuição ao longo do ano e do dia; a vazão de início de plano usa só o K2
(verificação da autolimpeza com a menor vazão de pico) e a de fim de plano usa K1·K2 (verificação da capacidade com a maior vazão).
A <b>infiltração</b> considera a água do lençol que entra por juntas e poços e depende do material, da qualidade das juntas e do nível
d'água. A contribuição é distribuída de forma linear pela extensão da rede, hipótese adequada a ocupação contínua ao longo das ruas.</p>

<h2>4. Critérios de dimensionamento</h2>
<table class="dados larga2"><tr><th>Critério</th><th>Valor adotado</th><th>Justificativa</th></tr>
${linhaJ('Vazão mínima de dimensionamento', `${fmt(pr.vazaoMinima)} l/s`, 'NBR 9649: corresponde ao pico instantâneo de uma descarga de bacia sanitária; nos trechos iniciais, com vazão calculada muito pequena, garante que a verificação hidráulica represente o escoamento real.')}
${linhaJ('Diâmetro mínimo', `DN ${pr.diametroMinimo}`, 'Reduz o risco de obstrução por objetos lançados indevidamente e permite a desobstrução com os equipamentos usuais.')}
${linhaJ('Lâmina máxima y/D', fmt(pr.laminaMaxima), 'NBR 9649: mantém espaço livre acima do líquido para ventilação da rede e escoamento em conduto livre, com folga para picos e contribuições não previstas.')}
${linhaJ('Lâmina máxima quando V > Vc', fmt(pr.laminaMaximaAerada), 'NBR 9649: acima da velocidade crítica há incorporação de ar à massa líquida, que aumenta a altura efetiva do escoamento; a lâmina menor evita o afogamento do conduto.')}
${linhaJ('Tensão trativa mínima', `${fmt(pr.tensaoTrativaMinima)} Pa`, 'Autolimpeza: tensão de arraste capaz de remover partículas sedimentadas (areia e matéria orgânica) pelo menos uma vez ao dia, com a vazão de início de plano.')}
${linhaJ('Velocidade máxima', `${fmt(pr.velocidadeMaxima)} m/s`, 'NBR 9649: limita a abrasão das paredes do tubo e dos poços pelo material sólido transportado.')}
${linhaJ('Recobrimento mínimo (sobre a geratriz superior)', `${fmt(pr.recobrimentoMinimo)} m`, 'Protege o tubo das cargas de tráfego e de impacto e permite a passagem das ligações prediais por cima de outras interferências. É medido a partir da geratriz superior (topo do tubo), que é onde a carga atua.')}
${linhaJ('Profundidade máxima', `${fmt(pr.profundidadeMaxima)} m`, 'Acima dela crescem o custo e o risco das escavações e as ligações prediais deixam de ser viáveis; trechos mais profundos devem ser avaliados (coletor auxiliar, estação elevatória).')}
${linhaJ('Declividade mínima construtiva', `${fmt(pr.declividadeMinimaConstrutiva, 4)} m/m`, 'Piso adotado sobre a declividade mínima hidráulica: declividades muito pequenas são difíceis de executar com precisão e qualquer erro de assentamento cria trechos em contrapendente, onde se acumulam sólidos.')}
${linhaJ('Degrau mínimo / tubo de queda', pr.tuboQuedaCasan ? `${fmt(pr.degrauMinimo)} m / tabela CASAN por DN` : `${fmt(pr.degrauMinimo)} / ${fmt(pr.degrauMaximo)} m`, 'Quedas pequenas são absorvidas na calha do poço; acima do máximo, a queda livre causaria respingos, desprendimento de gases e erosão da base do poço, e por isso é feita por tubo de queda.')}
${linhaJ('Distância máxima entre singularidades', `${fmt(pr.distanciaMaximaPV, 0)} m`, 'Limitada pelo alcance dos equipamentos de inspeção e desobstrução.')}
${linhaJ('Fórmula de resistência', pr.metodo === 'manning' ? 'Manning' : 'Universal (Colebrook-White)', pr.metodo === 'manning' ? 'Fórmula empírica consagrada para condutos livres.' : 'Fórmula de base física, válida para todos os regimes de escoamento turbulento; o termo de rugosidade é escrito para condutos livres (k/12R<sub>h</sub>).')}
${linhaJ('Rugosidade', pr.ajusteRugosidade === 'material' ? 'valor do material' : `ajustada pela velocidade (curva ${pr.ajusteRugosidade})`, 'Considera o envelhecimento do tubo e a película biológica que se forma nas paredes ao longo da operação.')}
</table>
<h3>Materiais</h3>
<table><tr><th>Material</th><th>n (Manning)</th><th>k (mm)</th><th>Diâmetros (mm)</th></tr>
${p.materiais.map((m) => linha([m.nome, fmt(m.n, 3), fmt(m.kMm, 2), m.diametros.join(', ')])).join('')}</table>

<h2>5. Metodologia de cálculo</h2>
<p><b>Vazões.</b> A vazão de cada trecho é a soma das vazões de montante, das contribuições pontuais e da contribuição do próprio trecho, obtida pela taxa linear:</p>
<div class="formula">Q<sub>d</sub> = C · P · q / 86 400 &nbsp; (l/s)</div>
<div class="formula">T<sub>x,i</sub> = K2 · Q<sub>d,i</sub> / L + T<sub>i</sub> &nbsp;&nbsp;&nbsp; T<sub>x,f</sub> = K1 · K2 · Q<sub>d,f</sub> / L + T<sub>i</sub></div>
<p>sendo L a extensão total da rede e T<sub>i</sub> a taxa de infiltração. Em cada trecho adota-se como vazão de projeto o maior valor
entre a vazão calculada e a vazão mínima. Nos nós com mais de uma saída (derivações), a vazão é dividida pelas frações informadas no
projeto ou, na falta delas, igualmente.</p>
<p><b>Hidráulica.</b> Escoamento livre em regime uniforme em seção circular parcialmente cheia, com ${
    pr.metodo === 'manning'
      ? 'a fórmula de Manning: <div class="formula">V = (1/n) · R<sub>h</sub><sup>2/3</sup> · I<sup>1/2</sup></div>'
      : 'a fórmula universal com Colebrook-White: <div class="formula">V = −2 √(2 g D<sub>h</sub> I) · log<sub>10</sub>[ k/(12 R<sub>h</sub>) + 2,51 ν / (D<sub>h</sub> √(2 g D<sub>h</sub> I)) ], &nbsp; D<sub>h</sub> = 4 R<sub>h</sub></div>'
  }</p>
<p><b>Autolimpeza.</b> A declividade mínima de cada trecho é a que produz a tensão trativa mínima com a vazão de início de plano:</p>
<div class="formula">σ = γ · R<sub>h</sub> · I ≥ σ<sub>mín</sub>, &nbsp; γ = 10<sup>4</sup> N/m³</div>
<p>(para σ<sub>mín</sub> = 1,0 Pa e n = 0,013, equivale à expressão da NBR 9649: I<sub>mín</sub> = 0,0055 · Q<sub>i</sub><sup>−0,47</sup>).
A verificação é feita no início de plano porque é a condição mais desfavorável para a autolimpeza (menor vazão). A declividade máxima é a
que leva à velocidade máxima com a vazão de fim de plano.</p>
<p><b>Lâmina e velocidade crítica.</b> A lâmina final não excede ${fmt(pr.laminaMaxima)} D; quando a velocidade final supera a velocidade crítica
<span class="formula">V<sub>c</sub> = 6 √(g R<sub>h</sub>)</span>, a lâmina é limitada a ${fmt(pr.laminaMaximaAerada)} D.</p>

<h2>6. Traçado vertical</h2>
<p><b>Assentamento.</b> O coletor é assentado com o recobrimento mínimo, acompanhando o terreno quando a declividade deste é suficiente, ou
com a declividade mínima nos demais casos. Essa regra minimiza a profundidade das valas, que é o principal fator de custo e de risco da obra.</p>
<p><b>Concordância nos poços.</b> O tubo de saída tem a geratriz superior concordante com a do tubo de chegada mais baixo. Assim, quando o
diâmetro aumenta, o nível d'água do tubo de chegada não fica abaixo do nível do tubo de saída, o que evitaria remanso para montante.</p>
<p><b>Degraus e tubos de queda.</b> Em terrenos íngremes a declividade é limitada pela velocidade máxima e a diferença é vencida com degrau
no poço; ${pr.tuboQuedaCasan ? 'quedas a partir da altura mínima da CASAN para o diâmetro do tubo que chega (item 7.3)' : `quedas acima de ${fmt(pr.degrauMaximo)} m`} recebem tubo de queda. Quando a cota de fundo de um poço é fixada (por exemplo, para
ligar a uma rede existente), a saída parte dessa cota; o tubo que chega é calculado normalmente e a diferença até o fundo é tratada como
degrau. O tubo que chega só é elevado ao fundo fixado se o cálculo o colocasse abaixo dele.</p>
<p><b>Diâmetros.</b> Adota-se o menor diâmetro comercial que atende a todos os critérios, sem redução de diâmetro para jusante, para que
um objeto que passe por um trecho não fique retido no seguinte.</p>
<p><b>Profundidade da vala.</b> ${
    pr.alturaBerco > 0
      ? `A profundidade de escavação é a profundidade da geratriz inferior do coletor somada à altura do leito de assentamento (${cm(pr.alturaBerco)}), pois a vala precisa alcançar a base do leito.`
      : 'A profundidade de escavação foi tomada igual à profundidade da geratriz inferior do coletor (altura do leito igual a zero nos parâmetros); se for executado leito sob o tubo, a escavação aumenta na espessura do leito.'
  }</p>

<h2>7. Poços de visita (padrão CASAN)</h2>
<p>Os poços de visita seguem o padrão da CASAN (Anexo 8 – Padrão poço de visita em concreto e tampão de ferro fundido, Tipos 01 a 06).
O poço é o ponto de acesso à rede para inspeção e desobstrução e o local onde o escoamento muda de direção, de diâmetro ou de declividade
e onde os coletores se encontram; por isso suas dimensões dependem da profundidade (espaço para o operador descer e trabalhar) e do diâmetro
dos tubos (espaço para a canaleta e para as concordâncias).</p>
<h3>7.1 Escolha do tipo e do diâmetro do balão</h3>
<table><tr><th>Profundidade do PV</th><th>DN máx. de saída (mm)</th><th>Balão Ø (mm)</th><th>Base de concreto Ø (mm)</th><th>Base de brita Ø (mm)</th><th>Material do balão</th><th>Tipo</th></tr>
${PADRAO_PV_CASAN.map((l, i) => linha([l.profMax == null ? (i === 3 ? 'acima de 4,00 m' : '–') : `até ${fmt(l.profMax)} m`, String(l.dnMax), l.balao === 600 ? '600 (ponta seca)' : String(l.balao), String(l.baseConcreto), String(l.baseBrita), NOME_MATERIAL_BALAO[l.material], ['01', '02', '03', '04', '05', '06', '06'][i]])).join('')}</table>
<p>Para cada poço, o balão é o da linha mais exigente entre a profundidade e o maior diâmetro de saída. Poços mais profundos precisam de
câmara maior para que o operador desça com segurança, se movimente e opere os equipamentos de desobstrução; diâmetros maiores precisam
de câmara maior para acomodar a canaleta e as concordâncias das chegadas. O Tipo 01 (tubo DN 600 com fundo pré-moldado) só se aplica a
pontas secas rasas${pr.pontaSecaTL ? '; neste projeto, por opção, as pontas secas recebem terminal de limpeza (TL) em vez de PV' : ' (até 1,20 m de profundidade e saída até DN 150), que neste projeto são PVs desse tipo'}. Acima de DN 1500 o poço é objeto de projeto específico.</p>
<h3>7.2 Constituição</h3>
<ul>
<li><b>Balão e chaminé:</b> tubos de concreto armado PA-2 ponta e bolsa; nos Tipos 03 a 05 a câmara (balão) é reduzida para a chaminé por
uma laje de redução (${fmt(LAJE_REDUCAO * 100, 0)} cm). A chaminé, com até ${fmt(CHAMINE_MAX)} m do topo à laje de redução, apenas dá passagem ao operador; a parte
de trabalho é a câmara, que deve ficar com a maior altura possível.</li>
<li><b>Fundo:</b> laje de fundo concretada no tubo (ou fundo pré-moldado no Tipo 01), com <b>almofada</b> de concreto alisado com aditivo
impermeabilizante, inclinada a 10 % em direção à <b>canaleta</b>, que tem a altura da meia seção do tubo (φ/2). A canaleta conduz o
esgoto de forma contínua de cada chegada até a saída, sem turbulência e sem zonas mortas onde os sólidos se depositariam; a almofada
inclinada devolve à canaleta o que transborda e dá apoio aos pés do operador.</li>
<li><b>Juntas e impermeabilização:</b> juntas com argamassa com aditivo impermeabilizante; o poço é impermeabilizado interna e
externamente com tinta asfáltica. Isso impede a entrada de água do lençol (que aumentaria a vazão da rede e carrearia solo, abrindo
vazios no entorno) e a saída de esgoto para o solo e o lençol.</li>
<li><b>Fundação:</b> lastro de brita (bica corrida) de ${fmt(FUNDACAO_PV.mole.lastro * 100, 0)} cm e, em solo mole, camada de rachão de ${fmt(FUNDACAO_PV.mole.rachao * 100, 0)} cm,
com o diâmetro da base indicado na tabela; distribui o peso do poço e das cargas do tráfego e evita recalques que desalinhariam os tubos.</li>
<li><b>Tampão:</b> articulado, de ferro fundido dúctil, classe D400 (carga de ensaio de 400 kN), Ø 600 mm nos Tipos 01 a 03 e Ø 800 mm
nos Tipos 04 e 05, assentado em laje de tampão e anel de ajuste. A classe D400 é a indicada para vias com tráfego de veículos pesados;
a articulação impede que a tampa seja retirada e perdida e reduz o risco de queda no poço aberto.</li>
<li><b>Bases em alvenaria</b> de tijolos maciços ou blocos de concreto (Tipo 06) só para coletores DN 700 e 800, como prevê o padrão.</li>
</ul>
<h3>7.3 Tubo de queda</h3>
<p>${
    pr.tuboQuedaCasan
      ? `Quando a diferença entre a chegada de um tubo e o fundo do poço atinge a altura mínima da tabela da CASAN, a queda é feita por
<b>tubo de queda</b>. A altura cresce com o diâmetro porque tubos maiores têm vazão e energia maiores e a queda livre de pouca altura
ainda é absorvida pela canaleta; acima do limite, o jato livre causaria respingos sobre o operador, desprendimento de gases (sulfeto de
hidrogênio), erosão do fundo e da almofada e dificuldade de acesso.`
      : `Quedas acima de ${fmt(pr.degrauMaximo)} m são feitas por tubo de queda (degrau máximo único definido no projeto).`
  }</p>
<table><tr><th>DN da tubulação (mm)</th>${TUBO_QUEDA_CASAN.map(([d]) => `<th>${d}</th>`).join('')}</tr>
<tr><td>Altura mínima (m)</td>${TUBO_QUEDA_CASAN.map(([, h]) => `<td>${fmt(h)}</td>`).join('')}</tr></table>
<h3>7.4 Quadro dos poços de visita</h3>
${
  quadro.length
    ? `<table class="larga"><tr>${COLUNAS_QUADRO_PV.map(([t]) => `<th>${esc(t)}</th>`).join('')}</tr>
${quadro.map((l) => `<tr>${COLUNAS_QUADRO_PV.map(([, f]) => `<td>${esc(f(l))}</td>`).join('')}</tr>`).join('')}</table>
<p>Resumo: ${[...porBalao].map(([k, v]) => `${v} PV(s) ${k}`).join('; ')}${quadro.some((l) => l.tuboQueda) ? `; ${quadro.filter((l) => l.tuboQueda).length} com tubo de queda` : ''}.
As alturas de chaminé e câmara são indicativas e se ajustam à modulação dos anéis na montagem. Os desenhos típicos de cada tipo usado
estão na folha de detalhes dos PVs.</p>`
    : '<p>Não há poços de visita novos no projeto.</p>'
}

<h2>8. Escavação das valas</h2>
<h3>8.1 Largura da vala</h3>
<p>As larguras foram definidas pela <b>${criterioVala}</b>, em função do diâmetro do tubo, da profundidade da vala e do tipo de escoramento.
A largura não é apenas a do tubo: ela precisa deixar espaço livre de cada lado para que o operário alinhe e nivele o tubo, execute as juntas e,
principalmente, <b>compacte a envoltória lateral</b>. Em tubos flexíveis como os de PVC, a resistência às cargas do solo e do tráfego vem do
conjunto tubo-solo: o tubo se deforma levemente e transfere a carga ao solo lateral compactado. Uma vala estreita demais impede essa
compactação e o tubo se ovaliza além do admissível. As larguras crescem com a profundidade e com o escoramento porque as peças de
escoramento ocupam espaço dentro da vala e porque valas profundas exigem mais espaço de trabalho e de circulação.</p>
${valas.length ? `<p>Na rede projetada, as valas têm profundidade máxima de ${fmt(hMaxRede)} m e ${faixaLargura}.</p>` : ''}

<h3>8.2 Escoramento</h3>
<p>Pela NR-18 (18.7.2.8), <b>toda escavação com mais de 1,25 m de profundidade deve ter as paredes protegidas</b> por escoramento ou
taludes estáveis. O desmoronamento de paredes de vala é uma das principais causas de acidentes fatais na construção: o solo pode parecer
estável no momento da escavação e romper depois, por alívio de tensões, secagem, chuva, vibração do tráfego ou sobrecarga na borda, e o
soterramento ocorre sem aviso. Em vias urbanas a escavação em talude geralmente não é viável por falta de espaço, por isso o projeto prevê
escoramento.</p>
<p>A NBR 17015 apresenta os tipos de escoramento (Anexo C) e deixa a escolha ao projeto. ${
  b.criterioVala === 'corsan'
    ? 'O tipo de cada trecho segue a tabela de solos da CORSAN'
    : 'O tipo de cada trecho é o recomendado pelo Manual de Obras de Saneamento, Módulo 05 (ver adiante)'
}, salvo escolha própria no trecho, e é <b>o mesmo considerado no orçamento</b> (uma composição SINAPI por faixa de profundidade e
largura da vala). É definido pela profundidade da vala e pelo tipo de solo (solo padrão do projeto: ${NOMES_SOLO[b.soloPadrao].toLowerCase()}): solos arenosos,
sem coesão, exigem escoramento contínuo já em profundidades menores; argilas, que têm coesão, admitem escoramento descontínuo até
profundidades maiores. O tipo definitivo deve ser confirmado pelo executor com base em sondagens, na presença de água e nas condições locais.</p>
${
  valas.length
    ? `<p>${comEscoramento.length ? `${comEscoramento.length} de ${valas.length} trechos (${fmt(extEscorada)} m de ${fmt(extValas)} m) precisam de escoramento.` : 'Nenhum trecho ultrapassa 1,25 m de profundidade; o escoramento não é obrigatório, mas deve ser usado sempre que o solo se mostrar instável.'}</p>
<table><tr><th>Escoramento</th><th>Extensão (m)</th></tr>${[...porEscoramento].map(([k, v]) => linha([k, fmt(v)])).join('')}</table>`
    : ''
}

<h4>Tipo de escoramento recomendado (Manual de Obras de Saneamento, Módulo 05)</h4>
<p>Como referência das características de cada sistema adotou-se o <b>Manual de Obras de Saneamento – Módulo 05, Escoramento</b>
(SANEPAR, 4ª ed., 2012), que especifica peças, espaçamentos, limites de uso e critério de medição. Regras gerais do manual:</p>
<ul>${REGRAS_GERAIS_MOS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
<table class="larga"><tr><th>Item</th><th>Tipo</th><th>Peças e espaçamentos</th><th>Prof. máx.</th><th>Via pública</th><th>Limites</th></tr>
${ESCORAMENTOS_MOS.filter((e) => e.id !== 'sem')
  .map((e) => linha([e.item, e.nome, e.pecas, e.profMax == null ? '–' : `${fmt(e.profMax)} m`, e.emViaPublica ? 'sim' : 'não', e.limites]))
  .join('')}</table>
<p>A recomendação de cada trecho segue a profundidade máxima da vala, o solo e a largura: solos coesivos (argila) admitem sistemas
abertos (pontalete, descontínuo); solos sem coesão (areia, silte) pedem parede contínua; acima de 3,00 m, sistemas cravados (chapa e
perfis metálicos) e, acima de 4,50 m, o misto tipo hamburguês. O metálico tipo caixa só é admitido fora de vias públicas. O tipo
recomendado é o adotado na planta de escavação e no orçamento; ainda assim, o manual atribui a definição final ao executor e à fiscalização, conforme o terreno, o nível d’água e as condições locais.</p>
${
  valas.length
    ? `<table class="larga"><tr><th>Trecho</th><th>Prof. máx. (m)</th><th>Solo</th><th>Recomendado</th><th>Justificativa</th><th>Alternativas</th></tr>${valas
        .map((v) => {
          const r = recomendarEscoramento(v.profMax, v.solo, v.larguraVala)
          return linha([
            nomeT.get(v.trechoId)?.nome ?? '',
            fmt(v.profMax),
            NOMES_SOLO[v.solo],
            `${r.principal.nome}${r.principal.item !== '–' ? ` (${r.principal.item})` : ''}`,
            r.justificativa,
            r.alternativas.map((a) => `${a.e.nome}: ${a.quando}`).join('; ') || '–',
          ])
        })
        .join('')}</table>`
    : ''
}

<h3>8.3 Afastamento do material escavado</h3>
<p>Critério adotado: <b>${esc(TEXTO_CRITERIO[b.criterioBotaFora])}</b>.</p>
<div class="formula">d<sub>mín</sub> = ${b.criterioBotaFora === 'corsan' ? 'máx(h; 1,00 m)' : 'máx(h/2; 1,00 m)'}, &nbsp; medida da borda da vala</div>
<p>O afastamento tem os seguintes motivos:</p>
<ol>
<li><b>Estabilidade das paredes.</b> Quando uma parede de vala rompe, desliza uma cunha de solo junto à borda. Pela teoria de Rankine,
essa cunha ocupa na superfície uma faixa de largura aproximada h · tg(45° − φ/2), em que φ é o ângulo de atrito do solo: para φ = 30°,
cerca de 0,58 h; para solos mais resistentes, um pouco menos. A metade da profundidade é uma aproximação prática dessa faixa, onde uma carga
na superfície empurra diretamente a cunha que tende a romper. Material depositado dentro dessa faixa soma seu peso ao do solo, aumenta o
empuxo sobre a parede e sobre o escoramento e pode provocar o desmoronamento. Depositado além dela, a carga é transmitida a solo que não
participa da ruptura.</li>
<li><b>Queda de material na vala.</b> Torrões e pedras do monte rolam e caem sobre quem trabalha no fundo da vala. A faixa livre evita isso.</li>
<li><b>Mínimo de 1,00 m.</b> Em valas rasas, h/2 resulta num afastamento pequeno (0,50 m para uma vala de 1,00 m), insuficiente para circulação. A NR-18 (18.7.2.7) exige faixa de no mínimo 1,00 m livre
de cargas junto às bordas, que também serve de passagem para os trabalhadores, para o manuseio dos tubos e para a instalação do escoramento.</li>
<li><b>Água de chuva.</b> O monte afastado não direciona a enxurrada nem a lama para dentro da vala.</li>
</ol>
<p>${b.criterioBotaFora === 'corsan' ? 'O critério da CORSAN (afastamento igual à profundidade) é mais conservador que a NBR 17015 e foi o escolhido para este projeto.' : 'A alternativa da CORSAN (afastamento igual à profundidade) é mais conservadora e pode ser exigida pela concessionária.'}
${valas.length ? ` Nesta rede, o maior afastamento exigido é de ${fmt(afastMax)} m. Onde a via não comportar o depósito lateral, o material deve ser carregado e removido à medida que é escavado.` : ''} A planta de escavação mostra, para cada
trecho, a largura da vala e as linhas-limite do material de cada lado.</p>

<h3>8.4 Quadro das valas por trecho</h3>
${
  valas.length
    ? `<table class="larga"><tr><th>Trecho</th><th>DN</th><th>Ext. (m)</th><th>Prof. mont. (m)</th><th>Prof. jus. (m)</th><th>Prof. máx. (m)</th><th>Solo</th><th>Escoramento</th><th>Largura vala (m)</th><th>Largura pavimento (m)</th><th>Afastamento do material (m)</th><th>Volume (m³)</th></tr>
${valas
  .map((v) =>
    linha([
      nomeT.get(v.trechoId)?.nome ?? '',
      String(v.diametro),
      fmt(v.extensao),
      fmt(v.profMontante),
      fmt(v.profJusante),
      fmt(v.profMax),
      NOMES_SOLO[v.solo],
      v.escoramentoNome,
      fmt(v.larguraVala),
      fmt(v.larguraPavimento),
      fmt(v.distanciaBotaFora),
      fmt(v.volume),
    ]),
  )
  .join('')}</table>
<p class="nota">Escoramento e larguras definidos pela profundidade máxima do trecho (situação mais desfavorável).</p>`
    : '<p>Não há trechos novos a escavar.</p>'
}

<h3>8.5 Recomendações de execução</h3>
<ul>
<li>Antes da escavação, localizar as interferências (redes de água, drenagem, gás, energia e telecomunicações) por cadastro e sondagem manual.</li>
<li>Escavar de jusante para montante, para que a água de chuva ou de infiltração escoe pela vala já aberta e não se acumule na frente de trabalho.</li>
<li>Havendo água no fundo da vala, fazer o esgotamento ou o rebaixamento do lençol antes do assentamento; o leito não deve ser executado sobre solo encharcado.</li>
<li>Instalar o escoramento à medida que a escavação avança, sem deixar trechos abertos sem proteção, e retirá-lo também progressivamente, durante o reaterro.</li>
<li>Manter a sinalização e o isolamento da vala, com acesso ao fundo por escadas, conforme a NR-18.</li>
</ul>

<h2>9. Assentamento, reaterro e recomposição</h2>
<h3>9.1 Camadas da vala</h3>
<p>O preenchimento segue o detalhe de vala da NBR 17015 para tubos flexíveis, de baixo para cima:</p>
<table><tr><th>Camada</th><th>Espessura</th><th>Execução e justificativa</th></tr>
${linhaJ('Leito de assentamento', pr.alturaBerco > 0 ? cm(pr.alturaBerco) : 'não previsto (0 cm)', 'Apoio uniforme do tubo em todo o comprimento, sem pontos de contato com pedras ou com o fundo irregular da escavação, que concentrariam cargas e romperiam ou deformariam o tubo.')}
${linhaJ('Envoltória lateral', 'até a geratriz superior', 'Compactada em camadas finas, dos dois lados ao mesmo tempo. É a camada que dá ao tubo flexível o apoio lateral que limita sua ovalização; compactar só de um lado deslocaria o tubo.')}
${linhaJ('Envoltória superior', `${cm(pm.camada1 + pm.camada2)} (${cm(pm.camada1)} + ${cm(pm.camada2)})`, 'Compactação cuidadosa (manual ou leve). Protege o tubo do impacto dos equipamentos de compactação usados nas camadas de cima.')}
${linhaJ('Reaterro final', 'até a base do pavimento', 'Compactado em camadas com grau de compactação ≥ 95 % do Proctor normal, para evitar recalques que afundariam o pavimento sobre a vala.')}
${linhaJ('Sub-base e base', `${cm(pm.espessuraSubBase)} + ${cm(pm.espessuraBase)}`, 'Recompõem a estrutura do pavimento existente, nos trechos em via pavimentada.')}
${linhaJ('Pavimento', cm(pm.espessuraPavimento), 'Recomposição com o mesmo tipo de revestimento removido.')}
</table>
<p>Premissas de materiais: ${fmt(pm.soloAptoEnvoltoria * 100, 0)} % do leito e da envoltória feitos com solo escavado apto (o restante com material
selecionado trazido de fora); ${fmt(pm.reaproveitamentoReaterro * 100, 0)} % do reaterro final com o solo escavado; diâmetro externo igual a
${fmt(pm.fatorDiametroExterno, 2)} × DN. O solo escavado só deve ser usado na envoltória se estiver livre de pedras, torrões e matéria orgânica.</p>

<h3>9.2 Remoção e recomposição do pavimento</h3>
<p>O pavimento é cortado numa largura maior que a da vala: ${pm.sobrelarguraPavimento != null ? `${cm(pm.sobrelarguraPavimento)} além da vala de cada lado` : '0,15 m de cada lado nas vias e 0,10 m nos passeios (NBR 17015)'}.
As bordas da vala são perturbadas pela escavação e pelo escoramento; com a sobrelargura, a junta entre o pavimento novo e o antigo fica
apoiada em solo não perturbado, o que evita trincas e afundamentos ao longo da junta. A área pavimentada considerada é de
${fmt(pm.fracaoPavimentada * 100, 0)} % da extensão dos trechos.</p>

<h3>9.3 Material excedente (bota-fora)</h3>
<p>O volume de solo que não volta para a vala (o volume ocupado pelo tubo, pelos materiais trazidos de fora e pela parte do solo não
reaproveitada) é levado ao bota-fora. O volume transportado é multiplicado pelo empolamento (${fmt(pm.empolamento, 2)}), porque o solo
escavado ocupa mais volume solto do que no corte. A distância média de transporte adotada é de ${fmt(pm.dmt, 1)} km; o local de
bota-fora deve ser licenciado.</p>

<h3>9.4 Quantitativos de escavação e reaterro</h3>
<table class="dados">
${linha(['Escavação (m³)', fmt(soma((q) => q.escavacao))])}
${linha(['Leito de assentamento (m³)', fmt(soma((q) => q.leito))])}
${linha(['Envoltória lateral e superior (m³)', fmt(soma((q) => q.envoltoriaLateral + q.envoltoriaSuperior))])}
${linha(['Reaterro final compactado (m³)', fmt(soma((q) => q.reaterro))])}
${linha(['Material selecionado trazido de fora (m³)', fmt(soma((q) => q.materialSelecionado))])}
${linha(['Material de reaterro trazido de fora (m³)', fmt(soma((q) => q.materialReaterro))])}
${linha(['Base e sub-base (m³)', fmt(soma((q) => q.base + q.subBase))])}
${linha(['Bota-fora, empolado (m³)', fmt(soma((q) => q.botaFora))])}
${linha(['Escoramento (m² de parede)', fmt(soma((q) => q.areaEscoramento))])}
${linha(['Pavimento removido e recomposto (m²)', fmt(soma((q) => q.areaPavimento))])}
</table>
<p class="nota">Escavação calculada pela extensão horizontal; tubo, leito e envoltória pelo comprimento inclinado do tubo.</p>

<h2>10. Resumo da rede</h2>
<table><tr><th>Tubulação</th><th>Extensão (m)</th></tr>
${[...porDN].map(([k, v]) => linha([k, fmt(v)])).join('')}
${linha(['Total', fmt(r.extensaoTotal)])}</table>
<table><tr><th>Singularidades</th><th>Quantidade</th></tr>${[...tipos].map(([k, v]) => linha([k, v])).join('')}</table>
<p>Profundidade dos poços: mínima ${fmt(Math.min(...profs))} m, média ${fmt(profs.reduce((a, b) => a + b, 0) / Math.max(1, profs.length))} m, máxima ${fmt(Math.max(...profs))} m.</p>

<h2>11. Planilha de dimensionamento</h2>
<table class="larga"><tr><th>Col.</th><th>Trecho</th><th>PV mont.</th><th>PV jus.</th><th>Ext. (m)</th><th>Q ini (l/s)</th><th>Q fim (l/s)</th><th>DN</th><th>I (m/m)</th>
<th>CT mont.</th><th>CT jus.</th><th>CC mont.</th><th>CC jus.</th><th>Prof. mont.</th><th>Prof. jus.</th><th>y/D fim</th><th>V fim (m/s)</th><th>Vc (m/s)</th><th>σ (Pa)</th></tr>
${ordenados
  .map((t) => {
    const tr = nomeT.get(t.trechoId)!
    return linha([
      String(t.coletor),
      tr.nome,
      nomeN.get(tr.noMontante) ?? '',
      nomeN.get(tr.noJusante) ?? '',
      fmt(t.extensao),
      fmt(t.vazaoProjetoInicio, 3),
      fmt(t.vazaoProjetoFim, 3),
      String(t.diametro),
      fmt(t.declividade, 5),
      fmt(t.cotaTerrenoMontante, 3),
      fmt(t.cotaTerrenoJusante, 3),
      fmt(t.cotaColetorMontante, 3),
      fmt(t.cotaColetorJusante, 3),
      fmt(t.profundidadeMontante),
      fmt(t.profundidadeJusante),
      fmt(t.laminaFim),
      fmt(t.velocidadeFim),
      fmt(t.velocidadeCritica),
      fmt(t.tensaoTrativaInicio),
    ])
  })
  .join('')}</table>
<p class="nota">CT: cota do terreno · CC: cota do coletor (geratriz inferior) · Q: vazões de projeto · σ: tensão trativa no início de plano.</p>

<h2>12. Verificações</h2>
${
  r.observacoes.length
    ? `<p${erros ? ' class="erro"' : ''}>${erros ? `Há ${erros} erro(s) a corrigir antes da emissão final.` : 'Avisos registrados no dimensionamento:'}</p>
<ul>${r.observacoes.map((x) => `<li${x.nivel === 'erro' ? ' class="erro"' : ''}>${esc(x.mensagem)}</li>`).join('')}</ul>`
    : '<p>Todos os trechos atendem aos critérios de dimensionamento adotados.</p>'
}

<h2>13. Perfis longitudinais</h2>
${perfis}

<h2>14. Estimativa de custo</h2>
<p><b>Critérios do orçamento.</b> As quantidades saem diretamente do traçado e das valas descritas acima; os preços vêm do banco de custos
do projeto${b.referenciaSinapi ? ` (referência: ${esc(b.referenciaSinapi)})` : ''}, organizado segundo as composições do SINAPI:</p>
<ul>
<li><b>Escavação:</b> uma composição por trecho, escolhida pela profundidade média da vala (média de montante e jusante, nas faixas até 1,5 m,
1,5–3,0 m, 3,0–4,5 m, 4,5–6,0 m e acima de 6,0 m) e pela largura da vala (menor que 0,8 m, 0,8–1,5 m e 1,5–2,5 m), como o SINAPI as organiza.
A produtividade e, por isso, o custo por m³ variam com a profundidade e com o espaço de trabalho.</li>
<li><b>Poços de visita:</b> preço da base até a profundidade de referência da composição, acréscimo por metro além dela e tampão.</li>
<li><b>Escoramento:</b> por m² de parede de vala (duas faces × extensão × profundidade média).</li>
<li><b>Bota-fora:</b> carga por m³ empolado e transporte por m³ × km, com a distância média de transporte.</li>
<li><b>Pavimento:</b> retirada e recomposição pela área da faixa cortada (ou pelo volume, quando a composição é em m³).</li>
<li><b>Tubos:</b> fornecimento e assentamento pelo comprimento real do tubo, com a inclinação.</li>
</ul>
<table class="larga"><tr><th>Cód. SINAPI</th><th>Descrição</th><th>Quant.</th><th>Un.</th><th>Custo unit.</th><th>Total</th><th>Observações</th></tr>
${o.itens.map((i) => `<tr><td>${esc(i.codigo || '–')}</td><td style="text-align:left;min-width:150px">${esc(i.descricao)}</td><td>${fmt(i.quantidade)}</td><td>${esc(i.unidade)}</td><td>${moeda(i.custoUnitario)}</td><td>${moeda(i.total)}</td><td class="just">${esc(obsItem(i.chave, i.observacao))}</td></tr>`).join('')}
<tr><td></td><td style="text-align:left"><b>Custo direto</b></td><td></td><td></td><td></td><td><b>${moeda(o.custoDireto)}</b></td><td></td></tr>
<tr><td></td><td style="text-align:left">BDI (${fmt(b.bdi, 1)}%)</td><td></td><td></td><td></td><td>${moeda(o.bdi)}</td><td></td></tr>
<tr><td></td><td style="text-align:left"><b>Total</b></td><td></td><td></td><td></td><td><b>${moeda(o.total)}</b></td><td></td></tr></table>
<p class="nota">Trechos marcados como rede existente são apenas verificados hidraulicamente e não entram no orçamento; PVs marcados como existentes entram no cálculo com a cota de fundo informada, mas não são orçados nem detalhados.</p>

<h2>15. Considerações finais</h2>
<p>Os critérios deste memorial devem ser seguidos na execução. Qualquer alteração de traçado, profundidade, tipo de solo ou interferência
encontrada em campo deve ser comunicada ao projetista para a verificação das cotas e das condições de escavação. Os tipos de escoramento
são indicativos e devem ser confirmados com sondagens e com as condições do local; a segurança das escavações é responsabilidade do executor,
conforme a NR-18.</p>

<div class="selo">${seloSvg(hoje)}<div class="nota">Documento gerado pelo SANCa em ${hoje}.<br>Os cálculos devem ser conferidos pelo responsável técnico.</div></div>
</body></html>`
}
