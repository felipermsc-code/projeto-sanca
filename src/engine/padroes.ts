import { codigosEscoramento, PREMISSAS_PADRAO, type BancoCustos, type Escoramento, type CustoCodigo, type Pavimento, type PrecoTubo, type TipoPV } from './quantitativos'
import type { Material, ParametrosCalculo } from './tipos'

/**
 * Materiais iniciais. n = 0,013 é o valor recomendado pela NBR 9649 para
 * qualquer material; os valores de k são equivalentes aproximados.
 * Todos são editáveis pelo usuário.
 */
export const MATERIAIS_PADRAO: Material[] = [
  {
    id: 'pvc',
    nome: 'PVC (NBR 7362)',
    n: 0.013,
    kMm: 0.6,
    diametros: [100, 150, 200, 250, 300, 350, 400],
    tabelaVala: 'pvc',
  },
  {
    id: 'ceramico',
    nome: 'Cerâmico (NBR 5645)',
    n: 0.013,
    kMm: 1.0,
    diametros: [100, 150, 200, 250, 300, 350, 375, 400, 450],
    tabelaVala: 'ceramico',
  },
  {
    id: 'concreto',
    nome: 'Concreto (NBR 8890)',
    n: 0.013,
    kMm: 1.0,
    diametros: [300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1500],
    tabelaVala: 'concreto',
  },
]

/** Parâmetros iniciais, seguindo NBR 9649 / NBR 14486. */
export const PARAMETROS_PADRAO: ParametrosCalculo = {
  inicio: { populacao: 1500, consumoPerCapita: 200, coeficienteRetorno: 0.8, k1: 1.2, k2: 1.5 },
  fim: { populacao: 2500, consumoPerCapita: 200, coeficienteRetorno: 0.8, k1: 1.2, k2: 1.5 },
  vazaoMinima: 1.5,
  diametroMinimo: 150,
  taxaInfiltracao: 0.0,
  recobrimentoMinimo: 0.9,
  profundidadeMaxima: 4.5,
  tensaoTrativaMinima: 1.0,
  velocidadeMaxima: 5.0,
  degrauMinimo: 0.05,
  degrauMaximo: 0.65,
  tuboQuedaCasan: true,
  declividadeMinimaConstrutiva: 0.0005,
  laminaMaxima: 0.75,
  laminaMaximaAerada: 0.5,
  distanciaMaximaPV: 100,
  alturaBerco: 0,
  metodo: 'manning',
  ajusteRugosidade: 'material',
  materialPadraoId: 'pvc',
}

/**
 * Preços ILUSTRATIVOS, apenas para o programa funcionar de imediato.
 * Devem ser substituídos pelos da tabela de referência do usuário (ex.: SINAPI).
 */
/**
 * Códigos SINAPI padrão (conferidos em buscadorsinapi.com.br, referência
 * out/2026), só onde a unidade do SINAPI coincide com a do programa.
 * Tubo PVC: insumo "TUBO COLETOR DE ESGOTO, PVC, JEI, DN … (NBR 7362)" (m)
 * e composição "ASSENTAMENTO DE TUBO DE PVC PARA REDE COLETORA DE ESGOTO DE
 * PAREDE MACIÇA, DN …, JUNTA ELÁSTICA (NÃO INCLUI FORNECIMENTO)" (m).
 */
const SINAPI_TUBO_PVC: Record<number, [string, string]> = {
  100: ['36365', '90733'],
  150: ['41936', '90734'],
  200: ['41930', '90735'],
  250: ['41931', '90736'],
  300: ['41932', '90737'],
  350: ['41933', '90738'],
  400: ['41934', '90739'],
}

function precosTubos(materiais: Material[]): PrecoTubo[] {
  const fator: Record<string, [number, number]> = { pvc: [0.9, 0.25], ceramico: [0.8, 0.3], concreto: [0.55, 0.3] }
  return materiais.flatMap((m) =>
    m.diametros.map((d) => {
      const [f, a] = fator[m.id] ?? [0.8, 0.3]
      const forn = Math.round(f * Math.pow(d / 10, 1.6))
      // larguras mínimas de vala observadas no programa de referência (PVC)
      const larg: Record<number, number> = m.id === 'pvc' ? { 100: 0.65, 150: 0.8, 200: 0.85 } : {}
      const cod = m.id === 'pvc' ? SINAPI_TUBO_PVC[d] : undefined
      return {
        materialId: m.id,
        diametro: d,
        fornecimento: forn,
        assentamento: Math.round(Math.max(10, a * forn)),
        larguraMinima: larg[d] ?? null,
        codigoFornecimento: cod?.[0] ?? null,
        codigoAssentamento: cod?.[1] ?? null,
      }
    }),
  )
}

/**
 * Escavação mecanizada de vala em solo de 1ª categoria, locais com baixo
 * nível de interferência (SINAPI, uma composição por trecho pela
 * profundidade média): linhas = FAIXAS_ESCAVACAO, colunas = LARGURAS_ESCAVACAO.
 * Sem código onde o SINAPI não tem a combinação de profundidade e largura.
 */
const esc = (precos: number[], codigos: (string | null)[]): CustoCodigo[] => precos.map((preco, j) => ({ preco, codigo: codigos[j] }))
const ESCAVACAO_PADRAO: CustoCodigo[][] = [
  esc([40, 38, 36], ['90105', '90106', '90091']), // até 1,5 m: retro < 0,8 / retro 0,8–1,5 / escavadeira 1,5–2,5
  esc([48, 46, 44], ['90107', '90108', null]), // 1,5 a 3,0 m
  esc([60, 58, 55], ['90094', '90094', '90095']), // 3,0 a 4,5 m: 90094 = largura menor que 1,5 m
  esc([75, 72, 70], [null, null, '90098']), // 4,5 a 6,0 m
  esc([90, 88, 85], [null, null, null]), // acima de 6,0 m
]

/**
 * Escoramentos do banco de custos. Os SINAPI 03/2023 de escoramento de vala
 * (m² de parede) têm uma composição por profundidade (0–1,5 / 1,5–3 /
 * 3–4,5 m) × largura (< 1,5 / 1,5–2,5 m): `codigos` guarda a família e o
 * orçamento escolhe a do trecho. Famílias: pontaleteamento 101570–101575,
 * descontínuo 101576–101581, contínuo 101582–101587, blindagem 101600–101605
 * (execução, não inclui material). Os tipos metálicos e o hamburguês do
 * Manual de Obras de Saneamento não têm composição equivalente no SINAPI
 * (ficam sem código, como composição própria).
 */
export const ESCORAMENTOS_PADRAO: Escoramento[] = [
  { id: 'sem', nome: 'Sem escoramento', classe: 'sem', profMin: 0, profMax: 1.25, custo: 0 },
  { id: 'pontalete', nome: 'Pontaleteamento', classe: 'sem', profMin: 1.25, profMax: 2, custo: 18, codigo: '101572', codigos: codigosEscoramento(101570) },
  { id: 'descontinuo', nome: 'Descontínuo', classe: 'descontinuo', profMin: 2, profMax: 3, custo: 30, codigo: '101578', codigos: codigosEscoramento(101576) },
  { id: 'continuo', nome: 'Contínuo', classe: 'descontinuo', profMin: 3, profMax: 4, custo: 45, codigo: '101586', codigos: codigosEscoramento(101582) },
  { id: 'especial', nome: 'Especial', classe: 'especial', profMin: 4, profMax: 6, custo: 70 },
  { id: 'metalico', nome: 'Metálico-madeira', classe: 'metalico', profMin: 6, profMax: 99, custo: 120 },
  // tipos da tabela da CORSAN (usados quando o critério de vala é CORSAN)
  { id: 'blindagem-leve', nome: 'Blindagem leve', classe: 'descontinuo', profMin: 1.26, profMax: 1.99, custo: 35, codigo: '101602', codigos: codigosEscoramento(101600) },
  { id: 'blindagem-pesada', nome: 'Blindagem pesada', classe: 'especial', profMin: 3, profMax: 5.99, custo: 80, codigo: '101604', codigos: codigosEscoramento(101600) },
  { id: 'estaca-prancha', nome: 'Estaca-prancha', classe: 'metalico', profMin: 6, profMax: 99, custo: 150 },
  // tipos do Manual de Obras de Saneamento, Módulo 05 (usados pelo critério NBR 17015; ids = IdEscoramentoMos)
  { id: 'pontalete-madeira', nome: 'Pontalete de madeira (MOS 050101)', classe: 'sem', profMin: 1.25, profMax: 2, custo: 18, codigo: '101572', codigos: codigosEscoramento(101570) },
  { id: 'descontinuo-madeira', nome: 'Descontínuo de madeira (MOS 050102)', classe: 'descontinuo', profMin: 1.25, profMax: 3, custo: 30, codigo: '101578', codigos: codigosEscoramento(101576) },
  { id: 'continuo-madeira', nome: 'Contínuo de madeira (MOS 050103)', classe: 'descontinuo', profMin: 1.25, profMax: 3, custo: 45, codigo: '101584', codigos: codigosEscoramento(101582) },
  { id: 'pontalete-metalico', nome: 'Pontalete metálico (MOS 050201)', classe: 'sem', profMin: 1.25, profMax: 2, custo: 25 },
  { id: 'chapa-metalica', nome: 'Contínuo com chapa metálica (MOS 050202)', classe: 'descontinuo', profMin: 1.25, profMax: 2, custo: 60 },
  { id: 'chapa-perfis', nome: 'Contínuo com chapa e perfis metálicos (MOS 050203)', classe: 'especial', profMin: 3, profMax: 4.5, custo: 90 },
  { id: 'hamburgues', nome: 'Misto tipo hamburguês (MOS 050301)', classe: 'metalico', profMin: 4.5, profMax: 99, custo: 120 },
  { id: 'caixa', nome: 'Metálico tipo caixa (MOS 0504)', classe: 'especial', profMin: 1.25, profMax: 4.5, custo: 35, codigo: '101602', codigos: codigosEscoramento(101600) },
]

export const BANCO_PADRAO: BancoCustos = {
  tubos: precosTubos(MATERIAIS_PADRAO),
  pvs: [
    // 98410: BASE PARA POÇO DE VISITA CIRCULAR PARA ESGOTO, CONCRETO PRÉ-MOLDADO, DI = 1,0 M, PROF. = 1,35 M, EXCLUINDO TAMPÃO (UN)
    // 97983: ACRÉSCIMO PARA POÇO DE VISITA CIRCULAR PARA ESGOTO, CONCRETO PRÉ-MOLDADO, DI = 1 M (M)
    // 6240 (insumo): TAMPÃO FOFO SIMPLES COM BASE, CLASSE D400, REDONDO, TAMPA 600 MM, REDE PLUVIAL/ESGOTO (UN)
    { sigla: 'PV', descricao: 'Poço de visita', profBase: 1.35, custoBase: 2500, custoAcrescimo: 1100, custoTampao: 900, codigoBase: '98410', codigoAcrescimo: '97983', codigoTampao: '6240' },
    { sigla: 'PI', descricao: 'Poço de inspeção', profBase: 1.35, custoBase: 1500, custoAcrescimo: 700, custoTampao: 600 },
    { sigla: 'TL', descricao: 'Terminal de limpeza', profBase: 1.5, custoBase: 450, custoAcrescimo: 150, custoTampao: 150 },
    { sigla: 'CP', descricao: 'Caixa de passagem', profBase: 1, custoBase: 700, custoAcrescimo: 500, custoTampao: 300 },
    // PV com tubo de queda: base sem código (a do SINAPI não inclui o tubo de queda)
    { sigla: 'TQ', descricao: 'PV com tubo de queda', profBase: 1.35, custoBase: 3300, custoAcrescimo: 1100, custoTampao: 900, codigoAcrescimo: '97983', codigoTampao: '6240' },
    // Padrão CASAN: PV e TQ orçados pelo diâmetro do balão (concreto pré-moldado, esgoto):
    // 97978/98409 Ø0,80 (base 1,35 m); 98410/97983 Ø1,0 (1,35 m); 102139/97987 Ø1,2 (1,60 m);
    // 102141/97991 Ø1,5 (1,35 m); alvenaria de tijolos maciços Ø1,5: 97992/97993 (1,40 m).
    // Tampão 600 mm D400: insumo 6240; tampão 800 mm (Tipos 04 e 05) não tem insumo no SINAPI 03/2023.
    // Tipo 01 (ponta seca até 1,20 m): tubo DN 600 com fundo pré-moldado — sem composição no SINAPI 03/2023
    { sigla: 'PV-600', descricao: 'Poço de visita Ø 0,60 m (Tipo 01)', balao: 600, profBase: 1.2, custoBase: 1200, custoAcrescimo: 600, custoTampao: 900, codigoTampao: '6240' },
    { sigla: 'PV-800', descricao: 'Poço de visita Ø 0,80 m', balao: 800, profBase: 1.35, custoBase: 2000, custoAcrescimo: 900, custoTampao: 900, codigoBase: '97978', codigoAcrescimo: '98409', codigoTampao: '6240' },
    { sigla: 'PV-1000', descricao: 'Poço de visita Ø 1,00 m', balao: 1000, profBase: 1.35, custoBase: 2500, custoAcrescimo: 1100, custoTampao: 900, codigoBase: '98410', codigoAcrescimo: '97983', codigoTampao: '6240' },
    { sigla: 'PV-1200', descricao: 'Poço de visita Ø 1,20 m', balao: 1200, profBase: 1.6, custoBase: 3600, custoAcrescimo: 1500, custoTampao: 1600, codigoBase: '102139', codigoAcrescimo: '97987' },
    { sigla: 'PV-1500', descricao: 'Poço de visita Ø 1,50 m', balao: 1500, profBase: 1.35, custoBase: 5200, custoAcrescimo: 2200, custoTampao: 1600, codigoBase: '102141', codigoAcrescimo: '97991' },
    { sigla: 'PV-1500-ALV', descricao: 'Poço de visita Ø 1,50 m em alvenaria', balao: 1500, materialBalao: 'alvenaria', profBase: 1.4, custoBase: 5500, custoAcrescimo: 2400, custoTampao: 1600, codigoBase: '97992', codigoAcrescimo: '97993' },
    // tubo de queda: base = conexões e fixação (un); acréscimo = tubulação vertical por metro de queda
    { sigla: 'TUBO-QUEDA', descricao: 'Tubo de queda', profBase: 0, custoBase: 400, custoAcrescimo: 300, custoTampao: 0 },
    { sigla: 'TIL', descricao: 'Tubo de inspeção e limpeza', profBase: 1.5, custoBase: 550, custoAcrescimo: 150, custoTampao: 150 },
  ],
  pavimentos: [
    // 97636: DEMOLIÇÃO PARCIAL DE PAVIMENTO ASFÁLTICO, DE FORMA MECANIZADA, SEM REAPROVEITAMENTO (m²)
    // 102098: RECOMPOSIÇÃO DE REVESTIMENTO EM CONCRETO ASFÁLTICO (AQUISIÇÃO EM USINA), PARA O FECHAMENTO DE VALAS
    // - INCLUSO DEMOLIÇÃO DO PAVIMENTO (m³): por isso sem item de retirada à parte
    {
      id: 'asfalto',
      nome: 'Asfáltico',
      retirada: 25,
      recomposicao: 2200,
      unidadeRecomposicao: 'm3',
      recomposicaoIncluiRetirada: true,
      codigoRetirada: '97636',
      codigoRecomposicao: '102098',
    },
    // 101817: RECOMPOSIÇÃO DE PAVIMENTO EM PARALELEPÍPEDOS, REJUNTAMENTO COM PÓ DE PEDRA, COM REAPROVEITAMENTO,
    // PARA O FECHAMENTO DE VALAS - INCLUSO RETIRADA E COLOCAÇÃO DO MATERIAL (m²)
    { id: 'paralelepipedo', nome: 'Paralelepípedo', retirada: 15, recomposicao: 60, recomposicaoIncluiRetirada: true, codigoRecomposicao: '101817' },
    // 102988: RECOMPOSIÇÃO DE PAVIMENTO EM PISO INTERTRAVADO, COM REAPROVEITAMENTO DOS BLOCOS, PARA FECHAMENTO DE VALAS
    // - INCLUSO RETIRADA E COLOCAÇÃO DO MATERIAL (m²)
    { id: 'bloquete', nome: 'Bloco intertravado', retirada: 12, recomposicao: 55, recomposicaoIncluiRetirada: true, codigoRecomposicao: '102988' },
    { id: 'concreto', nome: 'Concreto', retirada: 35, recomposicao: 140 },
    { id: 'cimentado', nome: 'Calçada cimentada', retirada: 20, recomposicao: 70, passeio: true },
    { id: 'gramado', nome: 'Gramado', retirada: 0, recomposicao: 15, passeio: true },
    { id: 'sem', nome: 'Sem revestimento', retirada: 0, recomposicao: 0 },
  ],
  escoramentos: ESCORAMENTOS_PADRAO,
  escavacao: ESCAVACAO_PADRAO,
  reaterro: 35,
  // 93378: REATERRO MECANIZADO DE VALA COM RETROESCAVADEIRA, LARGURA ATÉ 0,8 M, PROFUNDIDADE ATÉ 1,5 M,
  // COM SOLO (SEM SUBSTITUIÇÃO) DE 1ª CATEGORIA, COM COMPACTADOR DE SOLOS DE PERCUSSÃO (m³)
  codigoReaterro: '93378',
  premissas: { ...PREMISSAS_PADRAO },
  servicos: {
    // 93382: REATERRO MANUAL DE VALAS, COM COMPACTADOR DE SOLOS DE PERCUSSÃO (m³)
    leito: { preco: 60, codigo: '93382' },
    envoltoria: { preco: 55, codigo: '93382' },
    // 368 (insumo): AREIA PARA ATERRO - POSTO JAZIDA/FORNECEDOR (RETIRADO NA JAZIDA, SEM TRANSPORTE) (m³)
    materialSelecionado: { preco: 80, codigo: '368' },
    materialReaterro: { preco: 45 },
    subBase: { preco: 120 },
    // 101849: RECOMPOSIÇÃO DE BASE E OU SUB-BASE PARA FECHAMENTO DE VALAS DE BRITA GRADUADA SIMPLES (m³)
    base: { preco: 180, codigo: '101849' },
    // 100977: CARGA, MANOBRA E DESCARGA DE SOLOS E MATERIAIS GRANULARES EM CAMINHÃO BASCULANTE 6 M³ (m³)
    botaFora: { preco: 8, codigo: '100977' },
    // 97914: TRANSPORTE COM CAMINHÃO BASCULANTE DE 6 M³, EM VIA URBANA PAVIMENTADA, DMT ATÉ 30 KM (m³×km)
    transporte: { preco: 2.2, codigo: '97914' },
  },
  bdi: 25,
  pavimentoPadraoId: 'asfalto',
  escoramentoAutomatico: true,
  escoramentoPadraoId: 'sem',
  criterioVala: 'nbr17015',
  soloPadrao: 'argila',
  criterioBotaFora: 'nbr17015',
}

/**
 * Preenche os códigos SINAPI vazios de um banco salvo com os códigos padrão
 * (mesmo tubo, PV, pavimento, escoramento ou serviço). Códigos já
 * informados pelo usuário não são alterados.
 */
// Códigos padrão de versões anteriores que não existem na tabela SINAPI de
// referência do usuário: trocados pelo padrão atual ao abrir o projeto.
const CODIGOS_SUBSTITUIDOS = new Set(['101596'])

export function completarCodigos(banco: BancoCustos): BancoCustos {
  const P = BANCO_PADRAO
  const b = migrarBanco(banco)
  const vazio = (c: string | null | undefined) => !c?.trim()
  return {
    ...b,
    tubos: b.tubos.map((t) => {
      const d = P.tubos.find((x) => x.materialId === t.materialId && x.diametro === t.diametro)
      return d
        ? {
            ...t,
            codigoFornecimento: vazio(t.codigoFornecimento) ? (d.codigoFornecimento ?? null) : t.codigoFornecimento,
            codigoAssentamento: vazio(t.codigoAssentamento) ? (d.codigoAssentamento ?? null) : t.codigoAssentamento,
          }
        : t
    }),
    pvs: b.pvs.map((p) => {
      const d = P.pvs.find((x) => x.sigla === p.sigla)
      return {
        ...p,
        codigoBase: vazio(p.codigoBase) ? (d?.codigoBase ?? null) : p.codigoBase,
        codigoAcrescimo: vazio(p.codigoAcrescimo) ? (d?.codigoAcrescimo ?? null) : p.codigoAcrescimo,
        codigoTampao: vazio(p.codigoTampao) ? (d?.codigoTampao ?? null) : p.codigoTampao,
      }
    }),
    pavimentos: b.pavimentos.map((p) => {
      const d = P.pavimentos.find((x) => x.id === p.id)
      return {
        ...p,
        codigoRetirada: vazio(p.codigoRetirada) ? (d?.codigoRetirada ?? null) : p.codigoRetirada,
        codigoRecomposicao: vazio(p.codigoRecomposicao) ? (d?.codigoRecomposicao ?? null) : p.codigoRecomposicao,
      }
    }),
    escoramentos: b.escoramentos.map((e) => ({ ...e, codigo: vazio(e.codigo) || CODIGOS_SUBSTITUIDOS.has(e.codigo!) ? (P.escoramentos.find((x) => x.id === e.id)?.codigo ?? null) : e.codigo })),
    escavacao: b.escavacao.map((linha, i) => linha.map((x, j) => ({ ...x, codigo: vazio(x.codigo) ? (P.escavacao[i]?.[j]?.codigo ?? null) : x.codigo }))),
    codigoReaterro: vazio(b.codigoReaterro) ? (P.codigoReaterro ?? null) : b.codigoReaterro,
    servicos: Object.fromEntries(
      Object.entries({ ...P.servicos, ...b.servicos }).map(([k, v]) => [
        k,
        { ...v, codigo: vazio(v.codigo) ? (P.servicos[k as keyof typeof P.servicos]?.codigo ?? null) : v.codigo },
      ]),
    ) as BancoCustos['servicos'],
  }
}

/** Preços padrão de versões anteriores (para reconhecer o que o usuário não alterou). */
const PV_CUSTO_ANTIGO: Record<string, number> = { PV: 1500, PI: 900, TL: 400, CP: 600, TQ: 1900, TIL: 500 }
const RECOMPOSICAO_ANTIGA: Record<string, number> = { asfalto: 110, paralelepipedo: 60, bloquete: 55 }

/**
 * Converte bancos salvos em versões anteriores para o modelo SINAPI:
 * escavação por faixa de profundidade média × largura, PV como base +
 * acréscimo + tampão e recomposição asfáltica em m³. Valores que o usuário
 * não tinha alterado passam aos novos padrões; os alterados são mantidos.
 */
export function migrarBanco(b: BancoCustos): BancoCustos {
  const P = BANCO_PADRAO
  let escavacao = b.escavacao as unknown
  if (!Array.isArray(escavacao) || !Array.isArray(escavacao[0])) {
    const antigo = Array.isArray(escavacao) && escavacao.every((v) => typeof v === 'number') ? (escavacao as number[]) : null
    const igualPadrao = antigo && [45, 55, 70, 90].every((v, i) => antigo[i] === v)
    // faixas antigas 0–2 / 2–4 / 4–6 / >6 m → até 1,5 / 1,5–3 / 3–4,5 / 4,5–6 / >6 m
    const mapa = [0, 0, 1, 2, 3]
    escavacao = P.escavacao.map((linha, i) =>
      linha.map((x) => ({ ...x, preco: antigo && !igualPadrao ? (antigo[mapa[i]] ?? x.preco) : x.preco })),
    )
  }
  const pvs: TipoPV[] = b.pvs.map((p) => {
    if (p.custoBase != null) return p
    const d = P.pvs.find((x) => x.sigla === p.sigla)
    if (d && (p.custoPorMetro == null || p.custoPorMetro === PV_CUSTO_ANTIGO[p.sigla])) return { ...d, descricao: p.descricao || d.descricao }
    return { ...p, profBase: 0, custoBase: 0, custoAcrescimo: p.custoPorMetro ?? 0, custoTampao: 0, codigoAcrescimo: p.codigo ?? null }
  })
  const pavimentos: Pavimento[] = b.pavimentos.map((p) => {
    if (p.unidadeRecomposicao != null || p.recomposicaoIncluiRetirada != null) return p
    const d = P.pavimentos.find((x) => x.id === p.id)
    if (!d || p.recomposicao !== RECOMPOSICAO_ANTIGA[p.id]) return p
    return {
      ...p,
      recomposicao: d.recomposicao,
      unidadeRecomposicao: d.unidadeRecomposicao,
      recomposicaoIncluiRetirada: d.recomposicaoIncluiRetirada,
    }
  })
  // tipos do padrão CASAN (por balão) e tubo de queda, ausentes em bancos antigos
  for (const d of P.pvs) if ((d.balao || d.sigla === 'TUBO-QUEDA') && !pvs.some((p) => p.sigla === d.sigla)) pvs.push(structuredClone(d))
  // códigos SINAPI por faixa (só onde o código não foi alterado) e tipos do MOS 05, ausentes em bancos antigos
  const escoramentos = b.escoramentos.map((e) => {
    const d = P.escoramentos.find((x) => x.id === e.id)
    return e.codigos === undefined && d?.codigos && (e.codigo ?? null) === (d.codigo ?? null) ? { ...e, codigos: structuredClone(d.codigos) } : e
  })
  for (const d of P.escoramentos) if (!escoramentos.some((e) => e.id === d.id)) escoramentos.push(structuredClone(d))
  return { ...b, escavacao: escavacao as CustoCodigo[][], pvs, pavimentos, escoramentos }
}
