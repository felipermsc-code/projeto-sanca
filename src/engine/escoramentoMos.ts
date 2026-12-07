/**
 * Tipos de escoramento do Manual de Obras de Saneamento (MOS, 4ª ed.,
 * Módulo 05 – Escoramento, jun/2012, SANEPAR), enviado pelo usuário como
 * base de características. Cada tipo traz peças, espaçamentos, limites de
 * uso e critério de medição; `recomendarEscoramento` escolhe o que melhor se
 * aplica a um trecho (profundidade, solo e largura da vala).
 *
 * A escolha é indicativa: o próprio manual deixa a definição final à
 * contratada e à fiscalização, conforme o terreno, a profundidade e as
 * condições locais (nível d'água, edificações e interferências próximas).
 */
import type { TipoSolo } from './escavacao'

export type IdEscoramentoMos =
  | 'sem'
  | 'pontalete-madeira'
  | 'descontinuo-madeira'
  | 'continuo-madeira'
  | 'pontalete-metalico'
  | 'chapa-metalica'
  | 'chapa-perfis'
  | 'hamburgues'
  | 'caixa'

export interface EscoramentoMos {
  id: IdEscoramentoMos
  /** item do MOS (ex.: 050101) */
  item: string
  nome: string
  grupo: 'Madeira' | 'Metálico' | 'Misto' | 'Metálico tipo caixa' | '–'
  /** peças e espaçamentos, como no manual */
  pecas: string
  /** profundidade máxima admitida pelo manual (m); null = sem limite explícito */
  profMax: number | null
  /** cobre toda a parede da vala */
  continuo: boolean
  /** pode ser usado na pista de rolamento de vias públicas */
  emViaPublica: boolean
  /** limites e cuidados do manual */
  limites: string
  /** critério de medição (regulamentação de preços) */
  medicao: string
}

const MEDICAO_PRANCHA = 'm² de prancha em contato com o solo (sem a parte enterrada e a que excede a altura da vala)'
const MEDICAO_PAREDE = 'm² de parede de vala recoberta com escoramento'

export const ESCORAMENTOS_MOS: EscoramentoMos[] = [
  {
    id: 'sem',
    item: '–',
    nome: 'Sem escoramento',
    grupo: '–',
    pecas: '–',
    profMax: 1.25,
    continuo: false,
    emViaPublica: true,
    limites:
      'Só até 1,25 m (NR-18) e em solo estável; mesmo abaixo de 1,25 m escorar se a parede puder desmoronar ou a escavação afetar o que está próximo.',
    medicao: '–',
  },
  {
    id: 'pontalete-madeira',
    item: '050101',
    nome: 'Pontalete de madeira',
    grupo: 'Madeira',
    pecas: 'Pranchas 4×20 ou 4×30 cm verticais a cada 1,35 m (eixo a eixo); estroncas ≥ 5×10 cm (ou roliça Ø ≥ 10 cm, ou metálicas) a cada 1,00 m na vertical.',
    profMax: null,
    continuo: false,
    emViaPublica: true,
    limites: 'Escoramento leve, de parede aberta: só para solo coesivo e firme, em valas pouco profundas.',
    medicao: MEDICAO_PRANCHA,
  },
  {
    id: 'descontinuo-madeira',
    item: '050102',
    nome: 'Descontínuo de madeira',
    grupo: 'Madeira',
    pecas: 'Pranchas 4×20 ou 4×30 cm a cada 0,60 m (eixo a eixo); longarinas 7,5×10 cm em toda a vala, a cada 1,50 m na vertical; estroncas ≥ 5×10 cm a cada 1,35 m; 1ª estronca a 0,40 m da ponta da longarina.',
    profMax: null,
    continuo: false,
    emViaPublica: true,
    limites: 'Deixa faixas de solo expostas entre pranchas: solo com alguma coesão.',
    medicao: MEDICAO_PAREDE,
  },
  {
    id: 'continuo-madeira',
    item: '050103',
    nome: 'Contínuo de madeira',
    grupo: 'Madeira',
    pecas: 'Pranchas 4×20 ou 4×30 cm justapostas cobrindo toda a parede, colocadas à medida que a vala aprofunda; longarinas 7,5×10 cm a cada 1,50 m; estroncas ≥ 5×10 cm a cada 1,35 m; 1ª estronca a 0,40 m da ponta.',
    profMax: null,
    continuo: true,
    emViaPublica: true,
    limites: 'Parede inteiramente coberta: solo sem coesão (areia, silte) ou instável.',
    medicao: MEDICAO_PAREDE,
  },
  {
    id: 'pontalete-metalico',
    item: '050201',
    nome: 'Pontalete metálico',
    grupo: 'Metálico',
    pecas: 'Perfis de aço 4,75 mm, 40 cm de largura desenvolvida, a cada 1,35 m; estroncas ≥ 5×10 cm (ou roliça Ø ≥ 10 cm, ou metálicas) a cada 1,00 m na vertical.',
    profMax: null,
    continuo: false,
    emViaPublica: true,
    limites: 'Mesmo uso do pontalete de madeira (solo coesivo e firme), com peças reaproveitáveis.',
    medicao: MEDICAO_PRANCHA,
  },
  {
    id: 'chapa-metalica',
    item: '050202',
    nome: 'Contínuo com chapa metálica',
    grupo: 'Metálico',
    pecas: 'Chapas 3,00×2,00 ou 2,50×2,00 m, 10 mm, cobrindo toda a parede, transpasse de 0,30 m; estroncas de madeira ≥ 5×10 cm (ou roliça Ø ≥ 10 cm) a cada 1,35 m; 1ª a 0,40 m da ponta da chapa.',
    profMax: 2.0,
    continuo: true,
    emViaPublica: true,
    limites: 'Limitado a valas de até 2,00 m de profundidade.',
    medicao: MEDICAO_PAREDE,
  },
  {
    id: 'chapa-perfis',
    item: '050203',
    nome: 'Contínuo com chapa e perfis metálicos',
    grupo: 'Metálico',
    pecas: 'Chapas 3,00×2,50 ou 2,50×2,00 m, ≥ 20 mm, cravadas pela escavadeira, sobreposição ≥ 50 cm; perfil H ≥ 10" cravado na sobreposição dos dois lados, ficha ≥ 50 cm; estroncas perfil ≥ 6" ou eucalipto Ø ≥ 15 cm.',
    profMax: null,
    continuo: true,
    emViaPublica: true,
    limites: 'Acima de 3,00 m, complementar com chapa encaixada sobre a já instalada; em solo de baixa consistência aumentar a ficha.',
    medicao: MEDICAO_PAREDE,
  },
  {
    id: 'hamburgues',
    item: '050301',
    nome: 'Misto tipo hamburguês',
    grupo: 'Misto',
    pecas: 'Perfis H 10" cravados a cada 1,50–2,50 m (prof. da vala + ficha); pranchões de madeira 4×20 cm entre perfis, à medida que escava; longarinas e estroncas H 6" (estroncas a cada 3,00–5,00 m).',
    profMax: null,
    continuo: true,
    emViaPublica: true,
    limites: 'Trincheira de sondagem 0,50×0,50×1,00 m antes de cravar (interferências); para valas profundas, solos sem coesão ou junto a edificações.',
    medicao: MEDICAO_PAREDE,
  },
  {
    id: 'caixa',
    item: '0504',
    nome: 'Metálico tipo caixa (blindagem)',
    grupo: 'Metálico tipo caixa',
    pecas: 'Caixa de chapas e perfis metálicos montada fora da vala; comprimento ≥ tubo + 1,50 m; chapas nas extremidades; altura máxima 3,50 m. Itens por largura: 050401 ≤ 1,50 m; 050402 1,50–2,00 m; 050403 2,00–2,50 m.',
    profMax: 4.5,
    continuo: true,
    emViaPublica: false,
    limites:
      'Só fora de vias públicas (fundos de vale, margens de rios, áreas abertas). Prof. máx. 4,50 m, com talude 1:1 acima dos 3,50 m da caixa. Deslocar subindo ≥ 30 cm acima da geratriz do tubo antes de mover na horizontal; travar a tubulação já assentada.',
    medicao: `${MEDICAO_PAREDE} (chapa das extremidades incluída no preço)`,
  },
]

const porId = new Map(ESCORAMENTOS_MOS.map((e) => [e.id, e]))
export const escoramentoMos = (id: IdEscoramentoMos) => porId.get(id)!

/** Regras gerais do manual (texto para a tela e o memorial). */
export const REGRAS_GERAIS_MOS = [
  'Escoramento obrigatório em valas com mais de 1,25 m (NR-18); abaixo disso, sempre que a parede puder desmoronar.',
  'Escavação manual limitada a 2,00 m, com o escoramento executado junto com a escavação.',
  'Escavação mecânica: no máximo 2,00 m entre o último ponto escorado e a frente de escavação.',
  'Retirar o escoramento com cuidado, à medida que avança o reaterro.',
  'Escoramento deixado na vala: cortar a cortina cerca de 0,90 m abaixo do pavimento ou da superfície.',
  'Peças sem trincas, falhas ou nós; bitola diferente só com módulo de resistência equivalente.',
]

export interface RecomendacaoEscoramento {
  principal: EscoramentoMos
  /** alternativas admissíveis, com a condição de uso */
  alternativas: { e: EscoramentoMos; quando: string }[]
  justificativa: string
}

/** Item do escoramento metálico tipo caixa pela largura da vala. */
export function itemCaixa(largura: number): string {
  return largura <= 1.5 ? '050401 (largura ≤ 1,50 m)' : largura <= 2.0 ? '050402 (1,50 < largura ≤ 2,00 m)' : '050403 (2,00 < largura ≤ 2,50 m)'
}

const f = (v: number) => v.toFixed(2).replace('.', ',')

/**
 * Escoramento que melhor se aplica ao trecho, entre os tipos do MOS.
 * Critério: o manual dá as peças e os limites; a escolha segue a prática
 * de saneamento — solos coesivos (argila) admitem escoramentos abertos até
 * profundidades menores; solos sem coesão (areia, silte) pedem parede
 * contínua; valas profundas pedem sistemas cravados (chapa e perfis ou
 * hamburguês). A caixa entra só como alternativa fora de via pública.
 */
export function recomendarEscoramento(prof: number, solo: TipoSolo, largura: number): RecomendacaoEscoramento {
  const E = escoramentoMos
  const alt: RecomendacaoEscoramento['alternativas'] = []
  const caixa = (quando = 'fora de via pública (fundo de vale, margem de córrego, área aberta)') =>
    alt.push({ e: E('caixa'), quando: `${quando}; item ${itemCaixa(largura)}${prof > 3.5 ? ', com talude 1:1 acima de 3,50 m' : ''}` })
  const h = `${f(prof)} m`

  if (prof <= 1.25) {
    if (solo === 'areia') {
      alt.push({ e: E('sem'), quando: 'se a areia se mantiver estável durante a escavação' })
      return {
        principal: E('pontalete-madeira'),
        alternativas: alt,
        justificativa: `Vala de ${h} (≤ 1,25 m): a NR-18 não obriga, mas o manual pede escoramento quando a parede pode desmoronar, o que é comum em areia.`,
      }
    }
    return {
      principal: E('sem'),
      alternativas: [{ e: E('pontalete-madeira'), quando: 'se a parede se mostrar instável ou houver carga próxima' }],
      justificativa: `Vala de ${h}, até 1,25 m (NR-18) e solo com coesão: escoramento dispensado, salvo instabilidade observada.`,
    }
  }

  if (prof <= 2.0) {
    if (solo === 'argila') {
      alt.push({ e: E('pontalete-metalico'), quando: 'mesmo uso, com peças metálicas reaproveitáveis' })
      alt.push({ e: E('descontinuo-madeira'), quando: 'se a argila for mole ou fissurada' })
      return {
        principal: E('pontalete-madeira'),
        alternativas: alt,
        justificativa: `Vala de ${h} em argila: a coesão segura a parede entre as pranchas; o pontalete (pranchas a cada 1,35 m e estroncas a cada 1,00 m) atende à NR-18 com o menor consumo de material.`,
      }
    }
    if (solo === 'silte') {
      alt.push({ e: E('continuo-madeira'), quando: 'se o silte estiver saturado ou desagregar' })
      alt.push({ e: E('chapa-metalica'), quando: 'alternativa metálica contínua (limite de 2,00 m atendido)' })
      return {
        principal: E('descontinuo-madeira'),
        alternativas: alt,
        justificativa: `Vala de ${h} em silte: coesão baixa; pranchas a cada 0,60 m com longarinas contínuas evitam o desprendimento entre peças.`,
      }
    }
    alt.push({ e: E('continuo-madeira'), quando: 'quando não houver chapas metálicas disponíveis' })
    caixa()
    return {
      principal: E('chapa-metalica'),
      alternativas: alt,
      justificativa: `Vala de ${h} em areia: sem coesão, a parede precisa ser coberta por inteiro; a chapa metálica contínua (até 2,00 m, transpasse de 0,30 m) é rápida de instalar e reaproveitável.`,
    }
  }

  if (prof <= 3.0) {
    if (solo === 'argila') {
      alt.push({ e: E('continuo-madeira'), quando: 'se houver nível d’água, argila mole ou edificação próxima' })
      return {
        principal: E('descontinuo-madeira'),
        alternativas: alt,
        justificativa: `Vala de ${h} em argila: acima de 2,00 m o pontalete deixa vãos grandes demais; o descontínuo (pranchas a cada 0,60 m, longarinas a cada 1,50 m) é o adequado para solo coesivo.`,
      }
    }
    alt.push({ e: E('chapa-perfis'), quando: 'com escavação mecânica contínua e equipamento para cravar' })
    caixa()
    return {
      principal: E('continuo-madeira'),
      alternativas: alt,
      justificativa: `Vala de ${h} em ${solo === 'areia' ? 'areia' : 'silte'}: solo sem coesão acima de 2,00 m exige parede contínua; a chapa metálica simples está limitada a 2,00 m.`,
    }
  }

  if (prof <= 4.5) {
    alt.push({ e: E('hamburgues'), quando: 'junto a edificações, em solo muito instável ou com interferências a sondar' })
    caixa()
    return {
      principal: E('chapa-perfis'),
      alternativas: alt,
      justificativa: `Vala de ${h}: acima de 3,00 m o escoramento de madeira estroncado fica pesado e lento; chapas ≥ 20 mm com perfis H 10" cravados (com chapa complementar acima de 3,00 m) dão parede contínua e rígida em via pública.`,
    }
  }

  alt.push({ e: E('chapa-perfis'), quando: 'com chapas complementares encaixadas, se o dimensionamento permitir' })
  return {
    principal: E('hamburgues'),
    alternativas: alt,
    justificativa: `Vala de ${h} (> 4,50 m, além do limite da caixa): perfis H 10" cravados com ficha, pranchões e estroncas metálicas a cada 3–5 m formam a contenção mais rígida do manual; exige dimensionamento específico.`,
  }
}
