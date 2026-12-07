# SANCa — notas do projeto

**SANCa** (nome escolhido pelo usuário, homenagem ao cachorro do usuário; grafia exata "SANCa"): aplicação web (React + TypeScript + Vite) para projeto de redes coletoras de
esgoto sanitário. Nasceu como sucessora moderna de um programa descontinuado
(CEsg 7.0.1, FCTH/2002): recria suas funções a partir do manual, sem copiar
nome, marca ou banco de preços. O usuário é engenheiro e projeta redes reais
(atua no RS, concessionária de referência: CORSAN; **mas o orçamento é para
Santa Catarina** — preços SINAPI de SC, UF padrão da importação = SC). Toda a interface e as
mensagens são em **português do Brasil**, com vírgula decimal.

Publicado no GitHub Pages: https://felipermsc-code.github.io/projeto-sanca/
(repositório `felipermsc-code/projeto-sanca`, antes `projeto-claude-code`; o endereço antigo do site não redireciona)
(o workflow `.github/workflows/pages.yml` testa, compila e publica a cada push na `main`).

## Como trabalhar

```bash
npm install
npm run dev     # servidor local (porta 5173)
npm test        # testes do motor (vitest) — rodar antes de todo commit
npx tsc -b      # checagem de tipos
npm run build
```

- Testar mudanças de interface no navegador (Playwright já instalado). O
  botão "Exemplo" foi removido; para carregar o projeto de exemplo num teste:
  `await import('/src/app/exemplo.ts')` + `useProjeto.getState().carregar(...)`.
- Este ambiente não acessa tiles de mapa, OpenTopoData/Open-Elevation nem o
  site publicado: não dá para testar daqui o fundo do mapa nem as cotas por satélite.
- Em testes de download no Chromium sem locale, nomes com acento viram
  "download": lançar o navegador com `LANG=C.UTF-8`.
- Commits pequenos, mensagem em português explicando o porquê.

## Estrutura

- `src/engine/` — motor de cálculo puro (sem React), com testes:
  `hidraulica`, `dimensionamento`, `topologia`, `quantitativos`,
  `escavacao`, `topografia`, `sinapi`, `padroes`, `tipos`.
- `src/app/` — interface. Estado em `store.ts` (zustand, desfazer/refazer,
  salvamento automático em IndexedDB via `persistencia.ts`). Cálculos
  memorizados em `resultado.ts` (`useResultado`, `useOrcamento`, `usePlanoEscavacao`).
- Desenhos técnicos: `plantas.ts` registra entidades num `Desenho`
  (`desenho.ts`), convertido para DWG ou para a pré-visualização na tela
  (`VisualizadorDesenho.tsx`). Planta, perfil e planta de escavação saem
  sempre do mesmo desenho.
- Importação de topografia: `dwgLeitura.ts` lê o DWG e converte para
  entidades simples; `dxf.ts` (nome histórico) contém as regras de
  extração de curvas, ruas e pontos cotados.

## Decisões técnicas (não desfazer sem motivo)

### Hidráulica — validada contra o CEsg
- Fórmula universal na forma para **condutos livres**: termo de rugosidade
  `k/(12·Rh)` (não `k/(3,71·D)`). Com isso, 7 trechos reais do CEsg batem
  com < 1 % na velocidade (`validacao-cesg.test.ts`).
- Curva de rugosidade "superior" calibrada com os k reportados pelo CEsg.
- Declividade mínima calculada pela tensão trativa (com σ=1 Pa e n=0,013
  reproduz `0,0055·Qi^-0,47` da NBR 9649). A **declividade mínima
  construtiva** é piso; o usuário trabalha com **0,01 m/m** (configurável
  em Parâmetros → Dados gerais), confirmado comparando com o CEsg.
- Vazões: início com K2, fim com K1·K2, taxa linear sobre a extensão total,
  vazão mínima 1,5 l/s.

### Cotas e PVs
- Recobrimento mínimo medido da **geratriz superior** do tubo (padrão 0,90 m).
- Saída do PV concorda pela geratriz superior com o tubo de chegada mais baixo.
- **Cota de fundo fixa num PV**: a saída começa nesse fundo; o tubo que
  chega é calculado normalmente (declividade mínima + recobrimento) e chega
  onde resultar — a diferença até o fundo é **degrau** (tubo de queda acima
  do degrau máximo, padrão 0,65 m). A chegada só sobe ao fundo se o tubo
  calculado ficaria abaixo dele. (Houve um erro anterior que forçava a
  chegada ao fundo no PV final — não repetir.)
- Profundidade da vala = profundidade do coletor + altura do berço (padrão 0,
  como no CEsg).
- Derivações: nó com várias saídas divide a vazão pelas frações informadas
  (ou igualmente). Trecho "existente": só verificado, fora do orçamento.
- **PV existente** (`No.existente`, pedido do usuário; painel do PV e tabela de nós): entra no
  cálculo com a cota de fundo informada (aviso se faltar), fora do orçamento e do quadro/detalhes
  de PVs; os trechos novos que chegam a ele continuam orçados. Mapa: círculo cinza; planta:
  camada `ESG-PV-EXISTENTE`.

### Escavação (prioridade: ABNT → NR-18 → CORSAN)
- Larguras de vala: **NBR 17015:2023, Anexo B, Tabela B.1 (esgoto)** é o
  padrão. Na linha DN 1000 / 2–4 m / especial a norma imprime "2,0";
  adotado **2,20** (provável erro tipográfico).
- Tipo de escoramento: a NBR 17015 o deixa ao cálculo; o programa sugere um
  tipo indicativo pela profundidade e solo (lógica da CORSAN mapeada para os
  tipos do Anexo C). Escoramento obrigatório acima de 1,25 m (NR-18 18.7.2.8).
- Material escavado: **max(h/2; 1,00 m)** da borda (NBR 17015 4.2.6/4.2.7;
  NR-18 18.7.2.7 exige faixa de 1 m livre de cargas). Alternativa CORSAN: max(h; 1,00 m).
  A regra antiga "h/2 sem mínimo" era da NR-18 revogada — não usar.
- Remoção de pavimento: vala + 0,15 m por lado na rua, 0,10 m no passeio.
- **Reaterro no orçamento** (detalhe de vala da NBR 17015, tubos flexíveis;
  `camadasVala` em `quantitativos.ts`), de baixo para cima: leito (= altura
  do berço dos parâmetros), envoltória lateral até a geratriz superior,
  envoltória superior em 2 camadas (15 + 15 cm), reaterro final (GC ≥ 95% PN)
  e, na parte pavimentada, sub-base, base BGS e pavimento. Premissas
  editáveis em `banco.premissas` (Parâmetros → Custos), como na planilha do
  usuário: empolamento 1,2 para bota-fora, % de reaproveitamento do solo, %
  de solo apto à envoltória, % da extensão pavimentada, fator DE/DN.
  Escavação pela extensão horizontal; tubo, leito e envoltória pelo
  comprimento inclinado. Base/sub-base só em pavimento de rua com custo de
  recomposição. O antigo "reaterro compactado +30%" por trecho foi removido.
- Planilha orçamentária com coluna **Observações** (pedido do usuário):
  texto automático do motor (`ItemOrcamento.observacao`: espessuras,
  compactação, norma) e edição pelo usuário em `projeto.obsOrcamento`, por
  `chave` estável do item; apagar o texto volta ao automático. Vai no CSV.
- Coluna **Cód. SINAPI** ao lado de Item: vem do banco de custos e, se
  editada na planilha, grava no lugar de origem do banco
  (`definirCodigoItem`, pela `chave`). Envoltória lateral e superior
  compartilham o mesmo serviço (e código).
- **Tabela de referência de códigos**: `referencias/sinapi-2023-03.tsv`
  (insumos e composições SINAPI 03/2023, só código/unidade/descrição, sem
  preço; enviada pelo usuário como base de pesquisa). **É a única fonte de
  pesquisa de códigos** (`grep`); o buscadorsinapi.com.br não é mais usado
  e foi tirado da rede do ambiente, a pedido.
- **Códigos SINAPI padrão** (`padroes.ts`, conferidos na tabela de referência), só onde a unidade bate: tubo PVC (insumos 36365, 41936,
  41930…; assentamento 90733–90739), leito/envoltória 93382, areia 368,
  reaterro 93378, base BGS 101849, retirada de asfalto 97636, escoramentos
  101572/101578/101586, blindagem 101602/101604 (o antigo 101596 não existe
  na tabela de referência; `completarCodigos` o substitui). `completarCodigos` preenche só os vazios de
  projetos salvos.
- **Orçamento no modelo SINAPI** (pedido do usuário; `migrarBanco` em
  `padroes.ts` converte bancos antigos, mantendo preços que o usuário alterou):
  - Escavação: **uma composição por trecho** pela profundidade média
    montante/jusante (até 1,5 / 1,5–3 / 3–4,5 / 4,5–6 / >6 m) × largura da
    vala (<0,8 / 0,8–1,5 / 1,5–2,5 m); `banco.escavacao` é matriz 5×3 de
    {preço, código}; padrão: 1ª categoria, baixo nível de interferência
    (90105/90106/90091, 90107/90108, 90094/90095, 90098). O antigo rateio do
    volume por camadas de profundidade foi removido.
  - PV: base (un, até `profBase`, padrão 1,35 m, 98410) + acréscimo (m além
    da base, 97983) + tampão (un, insumo 6240 D400). PI, TL, CP e TIL ficam
    **sem código** por decisão do usuário (não preencher).
  - Bota-fora: carga 100977 (m³ empolado) + transporte 97914 (m³×km =
    volume × DMT, premissa `dmt`, padrão 10 km).
  - Pavimento: `unidadeRecomposicao` m² ou m³ (área × espessura do
    pavimento); `recomposicaoIncluiRetirada` suprime o item de retirada.
    Asfalto 102098 (m³, inclui demolição), paralelepípedo 101817 e
    intertravado 102988 (m², incluem retirada).
  - As observações automáticas de cada item explicam o critério (faixa,
    trechos, DMT, espessura, o que a composição inclui).
- Tabela de solos da CORSAN (Caderno de Encargos, Cap. 04) mantida como alternativa.
- **Base de tipos de escoramento: MOS Módulo 05 (SANEPAR, 4ª ed., 2012)**, enviado pelo usuário
  (`engine/escoramentoMos.ts`): 8 tipos (050101–050103 madeira, 050201–050203 metálico, 050301
  hamburguês, 0504 caixa) com peças, espaçamentos, limites (chapa simples ≤ 2,00 m; caixa ≤ 4,50 m,
  altura 3,50 m, **proibida em via pública**) e medição. `recomendarEscoramento(prof, solo, largura)`:
  ≤1,25 sem (areia: pontalete); ≤2 argila pontalete / silte descontínuo / areia chapa metálica;
  ≤3 argila descontínuo / demais contínuo de madeira; ≤4,5 chapa e perfis; >4,5 hamburguês;
  caixa só como alternativa fora de via (item pela largura). Coluna "Recomendado (MOS 05)" na aba
  Escavação (justificativa no mouse), tabela da base recolhível e subseção no memorial (8.2).
  **O orçamento reflete o traçado** (pedido do usuário): no critério NBR 17015 o escoramento do
  trecho é o recomendado pelo MOS (`valaPorCriterio`; largura pela coluna equivalente da Tabela B.1,
  `classeNbrMos`), o mesmo na planta de escavação, no memorial e na planilha. Troca no trecho
  (`escoramentoId`) ou escoramento padrão também aparecem na planta (`OpcoesEscavacao.escoramento`,
  `ValaTrecho.escoramentoNome`). Banco tem uma linha por tipo do MOS (ids = `IdEscoramentoMos`);
  `Escoramento.codigos` = família SINAPI por profundidade média (0–1,5/1,5–3/3–4,5) × largura
  (<1,5/1,5–2,5): pontalete 101570…, descontínuo 101576…, contínuo 101582…, blindagem 101600…
  (caixa). Chapa metálica, chapa e perfis, pontalete metálico e hamburguês: sem código (não há
  equivalente). Uma linha da planilha por tipo × faixa (`escoramento|id|i|j`); `migrarBanco`
  acrescenta os tipos e as famílias a bancos antigos.

### Poços de visita: padrão CASAN (Anexo 8, enviado pelo usuário)
- `engine/pv.ts`: tabela "Dimensões dos PVs com coletores" — balão pela
  profundidade (≤1,20 só ponta seca → Ø600 Tipo 01; ≤2,50 → 800; ≤4,00 → 1000;
  >4,00 → 1200) e pelo DN de saída (150/300/400/500/600/700/800); vale a linha
  mais exigente. Tipos: 01 Ø600, 02 Ø800 (tubo inteiro), 03 Ø1000/chaminé 600,
  04 Ø1200/chaminé 800, 05 Ø1500 anéis, 06 Ø1500 alvenaria (DN 700/800). DN > 800 =
  projeto específico. Chaminé ≤ 0,90 m, laje de redução 0,20 (alturas indicativas).
  Tampão FºFº D400 Ø600 (Tipos 01–03) / Ø800 (04–05). `ResultadoNo.detalhe` (só PV e TQ;
  pontas secas continuam TL).
- **Tubo de queda pela tabela CASAN** por DN do tubo que chega (150 0,70; 200 0,85;
  250 1,10; 300 1,25; 350 1,55; 400 1,65; acima, 1,65), queda ≥ altura → TQ.
  `parametros.tuboQuedaCasan` (padrão true); desligado volta ao `degrauMaximo` único.
- Aba **PVs**: quadro (`app/quadroPV.ts`, CSV) + detalhes típicos (`app/detalhePV.ts`,
  um corte por tipo/balão, desenhado com a maior profundidade do grupo; DWG).
- **Tipo 01 = detalhe desenhado pelo usuário** (`referencias/PV_Tipo01_redesenhado.dwg`, em cm),
  convertido por `node scripts/detalhe-dwg-para-json.mjs <dwg> src/app/detalhes/pvTipo01.json`
  (explode cotas/blocos, arcos → polilinhas, hachuras com o padrão original, camadas e cores
  do arquivo). `MODELOS` em `detalhePV.ts` substitui o corte esquemático do tipo; outros
  tipos redesenhados entram do mesmo jeito. **Tipo 02 (Ø800) usa o mesmo desenho** (pedido do
  usuário), por `variante` com troca de textos: cota 60→80, PA-2 DN800, laje 120X120, títulos,
  anéis de ajuste DN800, bica corrida, C = 0,80 m (solo mole), pré-furo Ø300 (cota 25→30),
  conferidos no Tipo 02 da folha da CASAN; tampão continua DN 600.
  Corpo em **dois tubos** (chaminé + câmara do balão) por `comMaisUmTubo`: copia o tubo da
  chaminé e a chamada dele 0,52 m abaixo, desce o que está abaixo da junta e estica as cotas
  (encadeadas BASE LAJE / CHAMINÉ / CÂMARA BALÃO / BASE LAJE). Título "TUBO DE CONCRETO PS DN800…". `Desenho` tem entidade `hachura` (DWG: HATCH;
  tela: preenchimento ou padrão recortado), cor própria `k` e polilinha tracejada.
- **Ponta seca = PV** pelo padrão CASAN (Tipo 01 até 1,20 m e DN 150; mais funda, Tipo 02+).
  `parametros.pontaSecaTL` (desmarcado por padrão) volta ao terminal de limpeza. Orçamento:
  linha PV-600 (sem composição SINAPI; tampão 6240).
- Orçamento: PV e TQ pela linha do banco com o `balao` do PV (PV-800 97978/98409,
  PV-1000 98410/97983, PV-1200 102139/97987, PV-1500 102141/97991, PV-1500-ALV
  97992/97993; tampão 6240 só no Ø600 — não há insumo de tampão 800 no SINAPI
  03/2023) + TUBO-QUEDA (un de conexões + m de queda, sem código). `migrarBanco`
  acrescenta essas linhas a bancos antigos.
- Memorial: seção 7 justificada (escolha do balão, constituição, almofada 10 %,
  canaleta φ/2, impermeabilização, fundação, tampão D400, tubo de queda, quadro).

### Formatos de CAD: somente DWG
- O usuário usa AutoCAD e pediu **só DWG** para importar e exportar (DXF foi
  removido da interface e do código).
- Leitura com `DwgReader` do acad-ts; identificar entidades por `objectName`
  (não por nome de classe, que muda no build). POLYLINE com flags 16/64 são
  malhas: ignorar. Elementos dentro de blocos (INSERT) não são lidos.
- O acad-ts **não grava vértices de polilinha 3D** (bug do gravador); por
  isso o teste de leitura de 3D usa um DWG real do AutoCAD 2018
  (`src/app/__amostras__/`, amostra MIT do ACadSharp). A leitura de DWG
  reais (R14 a 2018) foi conferida com o LibreDWG.
- Fonte: **Arial** na tela (planta, rótulos) e no estilo de texto
  "Standard" do DWG (`arial.ttf`), para o desenho exportado ficar igual ao do programa.
- **Textos sempre gravados alinhados à esquerda na linha de base**: o
  AutoCAD só aplica outros alinhamentos ao regenerar o texto e, ao abrir,
  desenha pelo ponto de inserção (isso causou sobreposições). `Desenho.texto`
  calcula o ponto de inserção pela largura da Arial (`larguraTexto`).
- No rótulo do PV, nome, cotas e altura de escavação têm a mesma fonte, cor
  e altura (pedido do usuário).
- Altura de texto: no programa é o corpo da fonte; no AutoCAD é a altura das
  maiúsculas. O DWG grava `h × 0,716` (`ALTURA_MAIUSCULA_ARIAL`) para o texto
  sair na mesma proporção da tela.
- Planta da rede: trecho com "nome - material DN" e "L=… i=…" (sem Qf, a pedido).
  **L é o comprimento real do tubo, com a inclinação** (`ResultadoTrecho.extensaoReal`,
  pedido do usuário); a declividade e o eixo do perfil usam a extensão horizontal.

### Exportação
- DWG gerado com `@node-projects/acad-ts` (MIT), carregado sob demanda, no
  formato **AutoCAD 2000 (AC1015)**: é o que o LibreDWG lê sem avisos
  (2004+ geram aviso não crítico até em desenho vazio). Validado com dois
  leitores; falta confirmação do usuário no AutoCAD.
- Espessura de linha por camada (rede 0,50 mm, PVs 0,35, textos 0,18…),
  também gravada no DWG. Textos dimensionados para a escala de impressão
  (2 mm no papel).
- Rótulo do PV (pedido do usuário; igual no traçado, na planta e no DWG):
  nome em cima, cota do terreno sobre um traço, cota de fundo embaixo e a
  altura de escavação do lado oposto à linha de chamada. O traço continua a
  **linha de chamada** até o PV; o bloco espelha conforme o lado. Arrastável
  na Planta da rede e no traçado (Selecionar); posição em metros em
  `projeto.rotulos` (fora da rede, para não refazer o cálculo). Padrão:
  acima e à esquerda (`rotuloPadrao`). No traçado o comprimento da chamada
  é limitado (28–140 px) para ficar legível em qualquer zoom.
- Cotas do coletor na saída e na chegada de cada tubo, alinhadas com ele,
  junto aos PVs; na chegada, se a cota não coincidir com o fundo do PV,
  **"DG: x,xx"** abaixo (do outro lado do tubo). Camada `ESG-TXT-COTA`.
- No perfil (tela e DWG), PV com degrau recebe cota vertical da chegada do
  tubo até o fundo da caixa com **"DG= x,xx"** (`degrauNoPV`, camada `PERFIL-DEGRAU`).

### Interface
- O usuário quer que as plantas tenham a mesma legibilidade da tela de traçado.
- Fundos do mapa: Mapa (OSM), Satélite (Esri), **Relevo** (OpenTopoMap: curvas e sombreamento do SRTM, até z17) e "Sem mapa" (só o CAD importado como base). "Cotas por satélite" aparece também com DWG importado (preenche só PVs sem cota).
- Bússola (agulha, `NavigationControl` com `showCompass`) no canto do mapa: acompanha a rotação e, ao clicar, volta o norte para cima (pedido do usuário). Dicas dos controles em português (`locale`).
- **Georreferenciar** (botão no traçado; pedido do usuário, plantas sem
  georreferência): 1º par de pinos (ponto do desenho → local no mapa)
  desloca; 2º par opcional gira. Transformação rígida, escala 1
  (`engine/georreferencia.ts`); a diferença entre as distâncias dos pares é
  mostrada. Pino do desenho se ajusta ao PV/vértice/ponto cotado a até 14 px.
  Move DWG e rede juntos (ou só um), gira os rótulos, troca o fuso pelo do
  destino (`app/georref.ts`), refaz as cotas automáticas e avisa das cotas
  por satélite. Um passo de desfazer. Em dev, `window.__mapa` expõe o mapa
  para testes com Playwright.
- Materiais e banco de custos ficam no diálogo **Parâmetros**, abas
  "Materiais" (n, k, diâmetros) e "Custos" (BDI, preços, SINAPI). A aba
  Orçamento só mostra planilha e quantitativos (o cartão "Preços e materiais"
  foi retirado a pedido). Preços padrão são ilustrativos; podem ser ligados
  ao SINAPI por código.
- **Símbolos** (escolha do usuário, `app/simbolos.ts`): ícone = PV visto de
  cima com tubos (cabeçalho, capa do memorial, `public/favicon.svg`); a
  **pegada** com a almofada em forma de tubo com lâmina d'água é o **selo**
  no fim do memorial (com a data).
- Nome **SANCa** no cabeçalho, no título da aba ("projeto – SANCa") e no
  memorial. Chaves internas (`rede-esgoto` no IndexedDB/localStorage e
  `banco-custos-rede-esgoto` nos arquivos de banco) ficam como estão, para
  não perder dados salvos.
- **Memorial** (`memorial.tsx`, pedido do usuário: "bem detalhado e justificado"): cada critério com justificativa (tabela Critério/Valor/Justificativa); seções de traçado vertical e PVs, **escavação** (largura pela NBR 17015 e por que, escoramento NR-18 >1,25 m, **afastamento do material** max(h/2;1 m) justificado pela cunha de Rankine h·tg(45°−φ/2), queda de material, faixa NR-18 de 1 m, enxurrada; quadro de valas por trecho; recomendações de execução), camadas de reaterro, pavimento, bota-fora, quantitativos, orçamento com Cód. SINAPI e Observações e considerações finais. Recebe o plano de escavação (`usePlanoEscavacao`).
- README.md foi esvaziado de propósito pelo usuário; não recriar.

## Pendências e ideias
- Confirmar os DWG no AutoCAD e a importação com uma planilha SINAPI real.
- Ainda não suportado: tabela de rochas da CORSAN, entidades dentro de
  blocos na importação, exportação .xlsx (hoje CSV).
