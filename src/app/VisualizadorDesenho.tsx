import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { baixarArquivo } from './arquivo'
import { FONTE_DESENHO, paraDwg, type Desenho, type LinhaPadrao, type Pt } from './desenho'
import { useProjeto } from './store'

/** Cores ACI usadas nas camadas, ajustadas para fundo branco. */
const COR: Record<number, string> = {
  1: '#d1342f',
  2: '#b58900',
  3: '#2b8a3e',
  4: '#0b8fa8',
  5: '#1d6fd8',
  6: '#7a1d6f',
  7: '#18212c',
  8: '#6b7280',
  9: '#d9a066',
  30: '#b5651d',
  32: '#8a5a2b',
}

/**
 * Segmentos de um padrão de hachura (coordenadas do desenho) que cobrem a
 * caixa dos contornos; a tela recorta pelo contorno (clipPath).
 */
export function segmentosPadrao(aneis: Pt[][], linhas: LinhaPadrao[], limite = 20000): number[][] {
  const pts = aneis.flat()
  if (!pts.length) return []
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const caixa: Pt[] = [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
    [Math.min(...xs), Math.max(...ys)],
  ]
  const segs: number[][] = []
  for (const l of linhas) {
    const u: Pt = [Math.cos(l.ang), Math.sin(l.ang)]
    const n: Pt = [-u[1], u[0]]
    const passo = l.desl[0] * n[0] + l.desl[1] * n[1]
    if (Math.abs(passo) < 1e-9) continue
    const proj = caixa.map(([x, y]) => (x - l.base[0]) * n[0] + (y - l.base[1]) * n[1])
    const k0 = Math.floor(Math.min(...proj) / passo)
    const k1 = Math.ceil(Math.max(...proj) / passo)
    const [ka, kb] = [Math.min(k0, k1), Math.max(k0, k1)]
    const periodo = l.tracos.reduce((a, b) => a + Math.abs(b), 0)
    for (let k = ka; k <= kb; k++) {
      const o: Pt = [l.base[0] + k * l.desl[0], l.base[1] + k * l.desl[1]]
      const t = caixa.map(([x, y]) => (x - o[0]) * u[0] + (y - o[1]) * u[1])
      const t0 = Math.min(...t)
      const t1 = Math.max(...t)
      const P = (a: number): Pt => [o[0] + u[0] * a, o[1] + u[1] * a]
      if (!l.tracos.length || periodo <= 0) {
        segs.push([...P(t0), ...P(t1)])
      } else {
        for (let a = Math.floor(t0 / periodo) * periodo; a < t1; ) {
          for (const d of l.tracos) {
            if (d >= 0 && a + d > t0 && a < t1) segs.push([...P(a), ...P(a + Math.max(d, periodo * 0.002))])
            a += Math.abs(d)
          }
          if (segs.length > limite) return segs
        }
      }
      if (segs.length > limite) return segs
    }
  }
  return segs
}

/** Transformação desenho (m) → tela (px): X = x·s + tx, Y = −y·s + ty */
type Vista = { s: number; tx: number; ty: number }

/**
 * Pré-visualização do desenho técnico com a mesma leitura da tela de
 * traçado: escala uniforme, espessura de linha por camada, textos com
 * contorno branco (ocultos quando pequenos demais para ler). Roda do mouse
 * aproxima; arrastar move.
 */
export function VisualizadorDesenho({
  desenho,
  aoMoverRotulo,
}: {
  desenho: Desenho
  /** arraste de rótulo de PV: novo deslocamento (m) em relação ao PV; `inicio` no primeiro movimento */
  aoMoverRotulo?: (noId: string, dx: number, dy: number, inicio: boolean) => void
}) {
  const lim = useMemo(() => desenho.limites(), [desenho])
  const padroes = useMemo(
    () => new Map(desenho.entidades.map((e, i) => [i, e.t === 'hachura' && e.padrao ? segmentosPadrao(e.aneis, e.padrao.linhas) : []] as const)),
    [desenho],
  )
  const caixa = useRef<HTMLDivElement>(null)
  const [tam, setTam] = useState({ w: 800, h: 500 })
  const [vista, setVista] = useState<Vista | null>(null)
  const arraste = useRef<{ x: number; y: number; v: Vista } | null>(null)
  const arrasteRotulo = useRef<{ noId: string; nx: number; ny: number; gx: number; gy: number; iniciado: boolean } | null>(null)
  const [sobreRotulo, setSobreRotulo] = useState(false)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setTam({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const ajustar = useCallback((): Vista | null => {
    if (!lim) return null
    const w = Math.max(lim.x1 - lim.x0, 1)
    const h = Math.max(lim.y1 - lim.y0, 1)
    const s = Math.min((tam.w - 40) / w, (tam.h - 40) / h)
    return { s, tx: tam.w / 2 - ((lim.x0 + lim.x1) / 2) * s, ty: tam.h / 2 + ((lim.y0 + lim.y1) / 2) * s }
  }, [lim, tam])
  // enquadra automaticamente até o usuário mexer na vista (zoom, arraste ou rótulo)
  const interagiu = useRef(false)
  useEffect(() => {
    if (!interagiu.current) setVista(ajustar())
  }, [ajustar])

  if (!lim) return <p className="vazio pad">Nada para desenhar ainda.</p>
  const v = vista ?? ajustar()!
  /** ponto da tela → coordenadas do desenho (m) */
  const paraDesenho = (ev: { clientX: number; clientY: number }) => {
    const r = caixa.current!.getBoundingClientRect()
    return { x: (ev.clientX - r.left - v.tx) / v.s, y: -(ev.clientY - r.top - v.ty) / v.s }
  }
  const folga = 4 / v.s
  const alcaEm = (x: number, y: number) =>
    [...desenho.alcas].reverse().find((a) => x >= a.x0 - folga && x <= a.x1 + folga && y >= a.y0 - folga && y <= a.y1 + folga)
  const X = (x: number) => x * v.s + v.tx
  const Y = (y: number) => -y * v.s + v.ty
  const cor = (c: string, k?: number) => COR[k ?? desenho.camadas.get(c) ?? 7] ?? '#18212c'
  const peso = (c: string) => Math.max(0.8, (desenho.pesos.get(c) ?? 0.18) * 6)
  const tracejado = `${Math.max(6, 1.25 * desenho.escalaTracejado * v.s)} ${Math.max(4, 0.75 * desenho.escalaTracejado * v.s)}`
  const visivel = (x: number, y: number, r = 0) => {
    const px = X(x)
    const py = Y(y)
    return px > -r - 200 && px < tam.w + r + 200 && py > -r - 200 && py < tam.h + r + 200
  }

  const hachuras: React.ReactNode[] = []
  const linhas: React.ReactNode[] = []
  const textos: React.ReactNode[] = []
  desenho.entidades.forEach((e, i) => {
    switch (e.t) {
      case 'hachura': {
        const d = e.aneis.map((a) => 'M' + a.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join('L') + 'Z').join('')
        if (e.solida) {
          hachuras.push(<path key={i} d={d} fill={cor(e.c, e.k)} fillRule="evenodd" opacity={0.55} />)
        } else {
          const segs = padroes.get(i) ?? []
          // padrão só quando o traçado fica legível
          const l0 = e.padrao!.linhas[0]
          const passo = l0 ? Math.abs(-Math.sin(l0.ang) * l0.desl[0] + Math.cos(l0.ang) * l0.desl[1]) : 0
          if (!segs.length || passo * v.s < 2) break
          const ds = segs.map(([a, b, c2, d2]) => `M${X(a).toFixed(1)},${Y(b).toFixed(1)}L${X(c2).toFixed(1)},${Y(d2).toFixed(1)}`).join('')
          hachuras.push(
            <g key={i}>
              <clipPath id={`hc${i}`}>
                <path d={d} clipRule="evenodd" />
              </clipPath>
              <path d={ds} clipPath={`url(#hc${i})`} stroke={cor(e.c, e.k)} strokeWidth={0.7} fill="none" strokeLinecap="round" />
            </g>,
          )
        }
        break
      }
      case 'linha':
        linhas.push(
          <line key={i} x1={X(e.x1)} y1={Y(e.y1)} x2={X(e.x2)} y2={Y(e.y2)} stroke={cor(e.c, e.k)} strokeWidth={peso(e.c)} strokeDasharray={e.tracejada ? tracejado : undefined} strokeLinecap="round" />,
        )
        break
      case 'polilinha': {
        const pts = e.pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')
        linhas.push(
          e.fechada ? (
            <polygon key={i} points={pts} fill="none" stroke={cor(e.c, e.k)} strokeWidth={peso(e.c)} strokeDasharray={e.tracejada ? tracejado : undefined} />
          ) : (
            <polyline key={i} points={pts} fill="none" stroke={cor(e.c, e.k)} strokeWidth={peso(e.c)} strokeDasharray={e.tracejada ? tracejado : undefined} strokeLinejoin="round" />
          ),
        )
        break
      }
      case 'circulo':
        textos.push(<circle key={i} cx={X(e.x)} cy={Y(e.y)} r={Math.max(3, e.r * v.s)} fill="#fff" stroke={cor(e.c, e.k)} strokeWidth={Math.max(1.5, peso(e.c))} />)
        break
      case 'ponto':
        linhas.push(<circle key={i} cx={X(e.x)} cy={Y(e.y)} r={2} fill={cor(e.c, e.k)} />)
        break
      case 'solido':
        linhas.push(<polygon key={i} points={[e.a, e.b, e.d].map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')} fill={cor(e.c, e.k)} />)
        break
      case 'texto': {
        const px = e.h * v.s
        if (px < 4 || !visivel(e.x, e.y, px * e.s.length)) break // ilegível ou fora da tela
        textos.push(
          <text
            key={i}
            x={X(e.x)}
            y={Y(e.y)}
            fontSize={px}
            fill={cor(e.c, e.k)}
            stroke="#fff"
            strokeWidth={Math.max(2, px * 0.22)}
            strokeLinejoin="round"
            paintOrder="stroke"
            textAnchor={e.ha === 1 ? 'middle' : e.ha === 2 ? 'end' : 'start'}
            dominantBaseline={e.va === 2 ? 'central' : e.va === 3 ? 'hanging' : 'alphabetic'}
            transform={e.rot ? `rotate(${-e.rot} ${X(e.x)} ${Y(e.y)})` : undefined}
          >
            {e.s}
          </text>,
        )
        break
      }
    }
  })

  return (
    <div className="visualizador" ref={caixa}>
      <svg
        width={tam.w}
        height={tam.h}
        fontFamily={`${FONTE_DESENHO}, Helvetica, sans-serif`}
        onWheel={(ev) => {
          const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect()
          const mx = ev.clientX - r.left
          const my = ev.clientY - r.top
          interagiu.current = true
          const f = ev.deltaY > 0 ? 1 / 1.25 : 1.25
          setVista({ s: v.s * f, tx: mx - (mx - v.tx) * f, ty: my - (my - v.ty) * f })
        }}
        style={{ cursor: sobreRotulo ? 'move' : undefined }}
        onPointerDown={(ev) => {
          ;(ev.currentTarget as Element).setPointerCapture?.(ev.pointerId)
          interagiu.current = true
          const p = paraDesenho(ev)
          const a = aoMoverRotulo && alcaEm(p.x, p.y)
          if (a) {
            arrasteRotulo.current = { noId: a.noId, nx: a.nx, ny: a.ny, gx: p.x - a.ax, gy: p.y - a.ay, iniciado: false }
            return
          }
          arraste.current = { x: ev.clientX, y: ev.clientY, v }
        }}
        onPointerMove={(ev) => {
          const r = arrasteRotulo.current
          if (r && aoMoverRotulo) {
            const p = paraDesenho(ev)
            aoMoverRotulo(r.noId, p.x - r.gx - r.nx, p.y - r.gy - r.ny, !r.iniciado)
            r.iniciado = true
            return
          }
          const a = arraste.current
          if (a) setVista({ ...a.v, tx: a.v.tx + ev.clientX - a.x, ty: a.v.ty + ev.clientY - a.y })
          else if (aoMoverRotulo) {
            const p = paraDesenho(ev)
            setSobreRotulo(!!alcaEm(p.x, p.y))
          }
        }}
        onPointerUp={() => {
          arraste.current = null
          arrasteRotulo.current = null
        }}
      >
        <rect width={tam.w} height={tam.h} fill="#f7f8f6" />
        <g>{hachuras}</g>
        <g>{linhas}</g>
        <g>{textos}</g>
      </svg>
      <button
        className="ajustar"
        onClick={() => {
          interagiu.current = false
          setVista(ajustar())
        }}
      >
        Ajustar à tela
      </button>
    </div>
  )
}

/** Botão de exportação DWG de um desenho. */
export function BotoesExportar({ desenho, nome }: { desenho: Desenho; nome: string }) {
  const [gerando, setGerando] = useState(false)
  const setMensagem = useProjeto((s) => s.setMensagem)
  const projeto = useProjeto((s) => s.projeto.nome) || 'projeto'
  async function dwg() {
    setGerando(true)
    try {
      baixarArquivo(`${projeto} - ${nome}.dwg`, await paraDwg(desenho))
    } catch (e) {
      setMensagem(`Não foi possível gerar o DWG: ${(e as Error).message}`)
    } finally {
      setGerando(false)
    }
  }
  return (
    <>
      <button className="primario" onClick={dwg} disabled={gerando} title="AutoCAD 2000 ou mais recente">
        {gerando ? 'Gerando DWG…' : 'Exportar DWG'}
      </button>
    </>
  )
}
