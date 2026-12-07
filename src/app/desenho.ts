/**
 * Desenho técnico: as plantas e perfis registram aqui suas entidades (em
 * metros, coordenadas UTM ou locais), que depois são convertidas para DWG
 * ou para a pré-visualização na tela — com a mesma fonte (Arial).
 */

export type Pt = [number, number]

/** linha de um padrão de hachura (já na escala do desenho): ângulo (rad), origem, deslocamento entre linhas e traços (+ cheio, − vazio) */
export type LinhaPadrao = { ang: number; base: Pt; desl: Pt; tracos: number[] }

/** `k`: cor ACI própria da entidade (sem ela, a da camada) */
export type Entidade = { k?: number } & (
  | { t: 'linha'; c: string; x1: number; y1: number; x2: number; y2: number; tracejada: boolean }
  | { t: 'polilinha'; c: string; pts: Pt[]; z: number; fechada: boolean; tracejada?: boolean }
  | { t: 'circulo'; c: string; x: number; y: number; r: number }
  | { t: 'ponto'; c: string; x: number; y: number; z: number }
  /** ha: 0 esquerda, 1 centro, 2 direita; va: 0 base, 2 meio, 3 topo; rot em graus */
  | { t: 'texto'; c: string; x: number; y: number; h: number; s: string; rot: number; ha: number; va: number }
  | { t: 'solido'; c: string; a: Pt; b: Pt; d: Pt }
  /** hachura: contornos fechados (regra par-ímpar), cheia ou com padrão */
  | { t: 'hachura'; c: string; aneis: Pt[][]; solida: boolean; padrao?: { nome: string; escala: number; linhas: LinhaPadrao[] } }
)

/** Conjunto de entidades e camadas pronto para inserir num desenho (ex.: detalhe típico vindo de um DWG). */
export interface ModeloDesenho {
  camadas: Record<string, [number, number]>
  entidades: Entidade[]
}

export class Desenho {
  readonly camadas = new Map<string, number>()
  /** espessura de linha por camada (mm) */
  readonly pesos = new Map<string, number>()
  readonly entidades: Entidade[] = []
  /** rótulos arrastáveis: PV, posição do PV e caixa do rótulo (m) */
  readonly alcas: { noId: string; nx: number; ny: number; ax: number; ay: number; x0: number; y0: number; x1: number; y1: number }[] = []
  /** escala do tracejado (LTSCALE) */
  escalaTracejado = 1

  camada(nome: string, cor: number, pesoMm = 0.18) {
    this.camadas.set(nome, cor)
    this.pesos.set(nome, pesoMm)
    return this
  }
  linha(c: string, x1: number, y1: number, x2: number, y2: number, tracejada = false) {
    this.entidades.push({ t: 'linha', c, x1, y1, x2, y2, tracejada })
  }
  polilinha(c: string, pts: Pt[], z = 0, fechada = false) {
    if (pts.length >= 2) this.entidades.push({ t: 'polilinha', c, pts, z, fechada })
  }
  circulo(c: string, x: number, y: number, r: number) {
    this.entidades.push({ t: 'circulo', c, x, y, r })
  }
  ponto(c: string, x: number, y: number, z = 0) {
    this.entidades.push({ t: 'ponto', c, x, y, z })
  }
  /**
   * Texto com alinhamento (ha: 0 esquerda, 1 centro, 2 direita; va: 0 base,
   * 2 meio, 3 topo). O ponto de inserção é calculado aqui pela largura da
   * Arial e o texto é gravado sempre alinhado à esquerda na linha de base:
   * o AutoCAD só aplica outros alinhamentos ao regenerar o texto, e antes
   * disso o desenharia fora do lugar.
   */
  texto(c: string, x: number, y: number, h: number, s: string, rot = 0, ha = 0, va = 0) {
    const w = larguraTexto(s, h)
    const dx = ha === 1 ? -w / 2 : ha === 2 ? -w : 0
    const dy = va === 2 ? -0.36 * h : va === 3 ? -0.72 * h : 0
    const r = (rot * Math.PI) / 180
    const ix = x + dx * Math.cos(r) - dy * Math.sin(r)
    const iy = y + dx * Math.sin(r) + dy * Math.cos(r)
    this.entidades.push({ t: 'texto', c, x: ix, y: iy, h, s, rot, ha: 0, va: 0 })
  }
  solido(c: string, a: Pt, b: Pt, d: Pt) {
    this.entidades.push({ t: 'solido', c, a, b, d })
  }

  /** Insere um modelo deslocado de (dx, dy), com as camadas dele. Textos já vêm no ponto de inserção. */
  inserir(m: ModeloDesenho, dx: number, dy: number) {
    for (const [nome, [cor, peso]] of Object.entries(m.camadas)) if (!this.camadas.has(nome)) this.camada(nome, cor, peso)
    const P = ([x, y]: Pt): Pt => [x + dx, y + dy]
    for (const e of m.entidades) {
      switch (e.t) {
        case 'linha':
          this.entidades.push({ ...e, x1: e.x1 + dx, y1: e.y1 + dy, x2: e.x2 + dx, y2: e.y2 + dy })
          break
        case 'polilinha':
          this.entidades.push({ ...e, pts: e.pts.map(P) })
          break
        case 'solido':
          this.entidades.push({ ...e, a: P(e.a), b: P(e.b), d: P(e.d) })
          break
        case 'hachura':
          this.entidades.push({ ...e, aneis: e.aneis.map((a) => a.map(P)) })
          break
        case 'texto': {
          // o modelo guarda o alinhamento original; converte para esquerda/base como os demais textos
          const { k, c, x, y, h, s, rot, ha, va } = e
          const n = this.entidades.length
          this.texto(c, x + dx, y + dy, h, s, rot, ha, va)
          if (k != null) this.entidades[n].k = k
          break
        }
        default:
          this.entidades.push({ ...e, x: e.x + dx, y: e.y + dy })
      }
    }
  }

  /** Extremos do desenho (para enquadrar). */
  limites(): { x0: number; y0: number; x1: number; y1: number } | null {
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    const e = (x: number, y: number) => {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
    for (const en of this.entidades) {
      if (en.t === 'linha') {
        e(en.x1, en.y1)
        e(en.x2, en.y2)
      } else if (en.t === 'polilinha') en.pts.forEach(([x, y]) => e(x, y))
      else if (en.t === 'circulo') {
        e(en.x - en.r, en.y - en.r)
        e(en.x + en.r, en.y + en.r)
      } else if (en.t === 'solido') [en.a, en.b, en.d].forEach(([x, y]) => e(x, y))
      else if (en.t === 'hachura') en.aneis.forEach((a) => a.forEach(([x, y]) => e(x, y)))
      else e(en.x, en.y)
    }
    return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null
  }
}

/** Fonte usada nos textos: a mesma na tela do programa e no DWG. */
export const FONTE_DESENHO = 'Arial'

/**
 * DWG no formato AutoCAD 2000 (AC1015), que abre em qualquer versão do
 * AutoCAD a partir de 2000 e nos principais programas de CAD. A biblioteca
 * é carregada só quando necessária.
 */
export async function paraDwg(d: Desenho): Promise<Blob> {
  const A = await import('@node-projects/acad-ts')
  const doc = new A.CadDocument()
  const cab = doc.header!
  cab.version = A.ACadVersion.AC1015
  cab.codePage = 'ANSI_1252'
  cab.lineTypeScale = d.escalaTracejado
  // estilo de texto padrão com a mesma fonte da tela
  const estilo = doc.textStyles!.get('Standard')
  estilo.filename = 'arial.ttf'
  const camadas = new Map<string, InstanceType<typeof A.Layer>>()
  d.camadas.forEach((cor, nome) => {
    const l = new A.Layer(nome)
    l.color = new A.Color(cor)
    l.lineWeight = pesoDwg(d.pesos.get(nome) ?? 0.18) as never
    doc.layers!.add(l)
    camadas.set(nome, l)
  })
  const tracejado = new A.LineType('DASHED')
  tracejado.description = '__ __ __'
  for (const len of [1.25, -0.75]) {
    const s = new A.LineTypeSegment()
    s.length = len
    tracejado.addSegment(s)
  }
  doc.lineTypes!.add(tracejado)
  const camada = (nome: string) => {
    let l = camadas.get(nome)
    if (!l) {
      l = new A.Layer(nome)
      doc.layers!.add(l)
      camadas.set(nome, l)
    }
    return l
  }
  const ms = doc.modelSpace!.entities
  const xyz = (x: number, y: number, z = 0) => new A.XYZ(x, y, z)
  for (const e of d.entidades) {
    let ent
    if (e.t === 'linha') {
      const l = new A.Line()
      l.startPoint = xyz(e.x1, e.y1)
      l.endPoint = xyz(e.x2, e.y2)
      if (e.tracejada) l.lineType = tracejado
      ent = l
    } else if (e.t === 'polilinha') {
      const p = new A.LwPolyline(e.pts.map(([x, y]) => new A.XY(x, y)))
      p.elevation = e.z
      p.isClosed = e.fechada
      if (e.tracejada) p.lineType = tracejado
      ent = p
    } else if (e.t === 'circulo') {
      const c = new A.Circle()
      c.center = xyz(e.x, e.y)
      c.radius = e.r
      ent = c
    } else if (e.t === 'ponto') {
      const p = new A.Point()
      p.location = xyz(e.x, e.y, e.z)
      ent = p
    } else if (e.t === 'texto') {
      const t = new A.TextEntity()
      t.value = e.s
      // no AutoCAD a altura do texto é a das maiúsculas; na tela é o corpo da
      // fonte. Converte para o texto sair do mesmo tamanho do programa.
      t.height = e.h * ALTURA_MAIUSCULA_ARIAL
      t.rotation = (e.rot * Math.PI) / 180
      t.insertPoint = xyz(e.x, e.y)
      t.alignmentPoint = xyz(e.x, e.y)
      t.horizontalAlignment = e.ha as never
      t.verticalAlignment = e.va as never
      ent = t
    } else if (e.t === 'hachura') {
      const hc = new A.Hatch()
      hc.isSolid = e.solida
      if (e.padrao) {
        const pd = new A.HatchPattern(e.padrao.nome)
        for (const l of e.padrao.linhas) {
          const pl = new A.HatchPatternLine()
          pl.angle = l.ang
          pl.basePoint = new A.XY(...l.base)
          pl.offset = new A.XY(...l.desl)
          pl.dashLengths = [...l.tracos]
          pd.lines.push(pl)
        }
        hc.pattern = pd
        hc.patternScale = e.padrao.escala
      } else hc.pattern = A.HatchPattern.solid
      for (const anel of e.aneis) {
        const bp = new A.HatchBoundaryPath()
        const pl = new A.HatchBoundaryPathPolyline()
        pl.isClosed = true
        pl.vertices = anel.map(([x, y]) => xyz(x, y)) as never
        bp.edges.push(pl)
        hc.paths.push(bp)
      }
      ent = hc
    } else {
      const s = new A.Solid()
      s.firstCorner = xyz(...e.a)
      s.secondCorner = xyz(...e.b)
      s.thirdCorner = xyz(...e.d)
      s.fourthCorner = xyz(...e.d)
      ent = s
    }
    ent.layer = camada(e.c)
    if (e.k != null) ent.color = new A.Color(e.k)
    ms.add(ent)
  }
  const bytes = A.DwgWriter.writeToBuffer(doc)
  return new Blob([new Uint8Array(bytes)], { type: 'application/acad' })
}

/** Espessuras padronizadas do AutoCAD (centésimos de mm). */
const PESOS_DWG = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211]
function pesoDwg(mm: number): number {
  const v = mm * 100
  return PESOS_DWG.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))
}

/** Altura das maiúsculas da Arial em relação ao corpo da fonte. */
export const ALTURA_MAIUSCULA_ARIAL = 0.716

/** Larguras de caractere da Arial (fração da altura do texto). */
const LARGURA_ARIAL: Record<string, number> = (() => {
  const t: Record<string, number> = {}
  const def = (chars: string, w: number) => [...chars].forEach((c) => (t[c] = w))
  def('0123456789', 0.556)
  def('.,:;!|ijl', 0.278)
  def(' /\\·', 0.278)
  def("'", 0.191)
  def('-()[]r', 0.333)
  def('ft', 0.278)
  def('=+<>~', 0.584)
  def('%', 0.889)
  def('abdeghnopqu', 0.556)
  def('cksvxyz', 0.5)
  def('w', 0.722)
  def('m', 0.833)
  def('ABEKPSVXY', 0.667)
  def('CDHNRU', 0.722)
  def('GOQ', 0.778)
  def('FTZ', 0.611)
  def('L', 0.556)
  def('J', 0.5)
  def('I', 0.278)
  def('M', 0.833)
  def('W', 0.944)
  def('–', 0.556)
  def('—', 1)
  def('²³', 0.333)
  return t
})()

/** Largura estimada de um texto em Arial com altura h (mesmas unidades). */
export function larguraTexto(s: string, h: number): number {
  let w = 0
  for (const ch of s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) w += LARGURA_ARIAL[ch] ?? 0.556
  return w * h
}
