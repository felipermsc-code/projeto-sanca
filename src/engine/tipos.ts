import type { DetalhePV } from './pv'
import type { AjusteRugosidade } from './hidraulica'
import type { TabelaVala } from './quantitativos'
import type { OrigemCota } from './topografia'
import type { TipoSolo } from './escavacao'

/** Nó da rede (PV, TL, TIL, CP...). Coordenadas planas em metros (UTM ou arbitrárias). */
export interface No {
  id: string
  nome: string
  x: number
  y: number
  /** posição geográfica (graus, WGS84/SIRGAS 2000), quando traçado sobre mapa */
  lon?: number
  lat?: number
  /** cota do terreno (m); null = ainda não definida */
  cotaTerreno: number | null
  /** de onde veio a cota: digitada, curvas de nível, pontos cotados ou relevo (satélite) */
  cotaOrigem?: OrigemCota
  /** vazão pontual concentrada no nó, início de plano (l/s) */
  vazaoPontualInicio: number
  /** vazão pontual concentrada no nó, fim de plano (l/s) */
  vazaoPontualFim: number
  /** sigla do tipo de nó (PV, PI, TL, CP, TQ, TIL...) */
  tipo: string
  /** cota de fundo imposta (m): saída do PV nessa cota; chegadas não abaixo dela */
  cotaFundoFixa?: number | null
  /** PV já construído: entra no cálculo (com a cota de fundo informada), fora do orçamento e do quadro de PVs */
  existente?: boolean
}

/** Trecho de coletor, sempre orientado de montante para jusante. */
export interface Trecho {
  id: string
  nome: string
  noMontante: string
  noJusante: string
  materialId?: string
  /** extensão informada (m); se ausente, calculada pelas coordenadas */
  extensao?: number | null
  /** verificação: diâmetro imposto pelo usuário (mm) */
  diametroFixo?: number | null
  /** verificação: cotas de geratriz inferior impostas (m) */
  cotaMontanteFixa?: number | null
  cotaJusanteFixa?: number | null
  /** trecho de rede existente: só verificado, fora do orçamento */
  existente?: boolean
  /** fração (0–1) da vazão do nó de montante que segue por este trecho numa derivação */
  fracaoDerivacao?: number | null
  /** sobrescreve o recobrimento mínimo global (m) */
  recobrimentoMinimo?: number | null
  /** sobrescreve a profundidade máxima global (m) */
  profundidadeMaxima?: number | null
  /** tipo de solo do trecho (ausente = padrão do projeto) */
  tipoSolo?: TipoSolo | null
  // quantitativos (null/ausente = padrão do banco de custos)
  pavimentoId?: string | null
  escoramentoId?: string | null
}

export interface Rede {
  nos: No[]
  trechos: Trecho[]
}

export interface Material {
  id: string
  nome: string
  /** coeficiente de Manning */
  n: number
  /** rugosidade equivalente (mm) para a fórmula universal */
  kMm: number
  /** diâmetros comerciais disponíveis (mm) */
  diametros: number[]
  /** tabela de larguras de vala aplicável */
  tabelaVala?: TabelaVala
}

export interface DadosEtapa {
  populacao: number
  /** consumo efetivo per capita (l/hab·dia) */
  consumoPerCapita: number
  coeficienteRetorno: number
  /** coeficiente do dia de maior consumo (usado só no fim de plano) */
  k1: number
  /** coeficiente da hora de maior consumo */
  k2: number
}

export interface ParametrosCalculo {
  inicio: DadosEtapa
  fim: DadosEtapa
  /** l/s */
  vazaoMinima: number
  /** mm */
  diametroMinimo: number
  /** l/s·km */
  taxaInfiltracao: number
  /** recobrimento mínimo sobre a geratriz superior (m) */
  recobrimentoMinimo: number
  /** m */
  profundidadeMaxima: number
  /** Pa */
  tensaoTrativaMinima: number
  /** m/s */
  velocidadeMaxima: number
  /** m — abaixo disso não se cria degrau */
  degrauMinimo: number
  /** m — acima disso o PV precisa de tubo de queda (quando não se usa a tabela da CASAN) */
  degrauMaximo: number
  /** altura mínima do tubo de queda pela tabela da CASAN, por DN do tubo que chega (em vez do degrau máximo único) */
  tuboQuedaCasan?: boolean
  /** ponta seca (início de coletor) como terminal de limpeza; sem isso (padrão CASAN) é PV, Tipo 01 até 1,20 m */
  pontaSecaTL?: boolean
  /** m/m */
  declividadeMinimaConstrutiva: number
  /** lâmina máxima admissível (NBR 9649: 0,75) */
  laminaMaxima: number
  /** lâmina máxima quando V > Vc (NBR 9649: 0,50) */
  laminaMaximaAerada: number
  /** distância máxima entre singularidades (m) */
  distanciaMaximaPV: number
  /** altura do berço sob o tubo, para a profundidade de vala (m) */
  alturaBerco: number
  metodo: 'manning' | 'universal'
  ajusteRugosidade: AjusteRugosidade
  materialPadraoId: string
}

export type NivelObservacao = 'erro' | 'aviso'

export interface Observacao {
  nivel: NivelObservacao
  trechoId?: string
  noId?: string
  mensagem: string
}

export interface ResultadoTrecho {
  trechoId: string
  existente: boolean
  /** fração da vazão do nó de montante (1 sem derivação) */
  fracaoDerivacao: number
  /** número do coletor ao qual o trecho pertence (1 = principal) */
  coletor: number
  /** extensão horizontal (em planta, base da declividade) (m) */
  extensao: number
  /** comprimento real do tubo, com a inclinação (m) */
  extensaoReal: number
  materialId: string
  diametro: number // mm
  declividade: number // m/m
  declividadeTerreno: number
  cotaTerrenoMontante: number
  cotaTerrenoJusante: number
  cotaColetorMontante: number
  cotaColetorJusante: number
  profundidadeMontante: number
  profundidadeJusante: number
  recobrimentoMontante: number
  recobrimentoJusante: number
  profundidadeValaMontante: number
  profundidadeValaJusante: number
  /** degrau no PV de montante, entre a chegada mais baixa e a saída (m) */
  degrauMontante: number
  // vazões em l/s, taxas em l/s·km
  taxaLinearInicio: number
  taxaLinearFim: number
  vazaoTrechoInicio: number
  vazaoTrechoFim: number
  vazaoPontualInicio: number
  vazaoPontualFim: number
  vazaoMontanteInicio: number
  vazaoMontanteFim: number
  vazaoJusanteInicio: number
  vazaoJusanteFim: number
  /** vazões de projeto (com vazão mínima aplicada) */
  vazaoProjetoInicio: number
  vazaoProjetoFim: number
  declividadeMinima: number
  declividadeMaxima: number
  laminaInicio: number | null
  laminaFim: number | null
  velocidadeInicio: number | null
  velocidadeFim: number | null
  tensaoTrativaInicio: number | null
  velocidadeCritica: number | null
  /** n (Manning) ou k em mm (universal) efetivamente usado no fim de plano */
  rugosidadeUsada: number
}

export interface ResultadoNo {
  noId: string
  cotaTerreno: number
  /** geratriz inferior mais baixa no PV (fundo) */
  cotaFundo: number
  profundidade: number
  /** maior queda entre um tubo de chegada e o de saída (m) */
  quedaMaxima: number
  /** tipo sugerido pelo cálculo (ex.: TQ quando a queda exige tubo de queda) */
  tipoSugerido: string
  /** PV marcado como existente, ou todos os trechos ligados a ele são de rede existente */
  existente: boolean
  /** altura a partir da qual a queda exigiria tubo de queda, para o tubo de chegada da maior queda (m) */
  limiteQueda: number
  /** detalhe pelo padrão CASAN (PV e TQ) */
  detalhe?: DetalhePV
}

export interface ResultadoCalculo {
  status: 'ok' | 'avisos' | 'erro'
  trechos: ResultadoTrecho[]
  nos: ResultadoNo[]
  observacoes: Observacao[]
  extensaoTotal: number
}
