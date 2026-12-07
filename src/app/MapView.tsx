import type * as GeoJSON from 'geojson'
import maplibregl, { type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BaseTopografica } from '../engine'
import { deUTM, paraUTM, type FusoUTM } from './geo'
import { georreferenciarProjeto, type AlvoGeorref, type LonLat } from './georref'
import PainelBase from './PainelBase'
import PainelGeorref, { type EstadoGeorref } from './PainelGeorref'
import { larguraTexto } from './desenho'
import { rotuloPadrao } from './plantas'
import { desenharRotulo, idRotulo, PREFIXO_ROTULO } from './rotuloPV'
import { cotasPorRelevo } from './relevo'
import { fmt, statusPorTrecho, usePlanoEscavacao, useResultado } from './resultado'
import { useProjeto } from './store'

const COR_STATUS = {
  ok: '#1d6fd8',
  aviso: '#d98b00',
  erro: '#d1342f',
  pendente: '#7a8594',
}

type Fundo = 'mapa' | 'satelite' | 'relevo' | 'nenhum'
const CHAVE_FUNDO = 'rede-esgoto:fundo'
function fundoSalvo(): Fundo {
  try {
    const f = localStorage.getItem(CHAVE_FUNDO)
    if (f === 'mapa' || f === 'satelite' || f === 'relevo' || f === 'nenhum') return f
  } catch {
    /* sem armazenamento */
  }
  return 'mapa'
}

const ESTILO: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap',
    },
    satelite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagens © Esri',
    },
    // relevo: curvas de nível e sombreamento do SRTM (OpenTopoMap, até o zoom 17; acima é ampliado)
    relevo: {
      type: 'raster',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 17,
      attribution: '© OpenStreetMap · SRTM · estilo © OpenTopoMap (CC-BY-SA)',
    },
  },
  layers: [
    // fundo neutro, visível quando o mapa está desligado
    { id: 'fundo-neutro', type: 'background', paint: { 'background-color': '#f7f8f6' } },
    // começam ocultas para não baixar imagens antes de saber a escolha do usuário
    { id: 'fundo-osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
    { id: 'fundo-satelite', type: 'raster', source: 'satelite', layout: { visibility: 'none' } },
    { id: 'fundo-relevo', type: 'raster', source: 'relevo', layout: { visibility: 'none' } },
  ],
}

const VAZIO: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

function imagemSeta(): ImageData {
  const s = 32
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.strokeStyle = '#1b2430'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(8, 7)
  g.lineTo(26, 16)
  g.lineTo(8, 25)
  g.closePath()
  g.fill()
  g.stroke()
  return g.getImageData(0, 0, s, s)
}

export default function MapView() {
  const div = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const [pronto, setPronto] = useState(false)
  const [fundo, setFundoEstado] = useState<Fundo>(fundoSalvo)
  const setFundo = (f: Fundo) => {
    setFundoEstado(f)
    try {
      localStorage.setItem(CHAVE_FUNDO, f)
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
  }
  const [busca, setBusca] = useState('')
  const [buscando, setBuscando] = useState(false)

  const rede = useProjeto((s) => s.projeto.rede)
  const selecao = useProjeto((s) => s.selecao)
  const ferramenta = useProjeto((s) => s.ferramenta)
  const tracandoDe = useProjeto((s) => s.tracandoDe)
  const resultado = useResultado()
  const plano = usePlanoEscavacao()
  const [mostrarValas, setMostrarValas] = useState(false)
  const berco = useProjeto((s) => s.projeto.parametros.alturaBerco)
  const rotulos = useProjeto((s) => s.projeto.rotulos)
  // zoom arredondado: os rótulos são redesenhados quando o zoom muda
  const [zoomR, setZoomR] = useState(0)
  const carga = useProjeto((s) => s.carga)
  const base = useProjeto((s) => s.projeto.base)
  const fuso = useProjeto((s) => s.projeto.fuso)
  const [mostrarBase, setMostrarBase] = useState(true)
  // georreferenciamento por pinos (null = fora do modo)
  const [georref, setGeorrefEstado] = useState<EstadoGeorref | null>(null)
  const georrefRef = useRef<EstadoGeorref | null>(null)
  const setGeorref = (g: EstadoGeorref | null) => {
    georrefRef.current = g
    setGeorrefEstado(g)
  }
  const baseGeoRef = useRef<ReturnType<typeof baseParaGeoJSON> | null>(null)

  // ------------------------------------------------------------ criação
  useEffect(() => {
    const nos = useProjeto.getState().projeto.rede.nos.filter((n) => n.lon != null)
    const m = new maplibregl.Map({
      container: div.current!,
      style: ESTILO,
      center: [-50, -15],
      zoom: 3.5,
      doubleClickZoom: false,
      attributionControl: { compact: true },
      locale: {
        'NavigationControl.ResetBearing': 'Voltar o norte para cima (arraste com o botão direito para girar)',
        'NavigationControl.ResetBearingAndPitch': 'Voltar o norte para cima (arraste com o botão direito para girar)',
        'NavigationControl.ZoomIn': 'Aproximar',
        'NavigationControl.ZoomOut': 'Afastar',
        'ScaleControl.Meters': 'm',
        'ScaleControl.Kilometers': 'km',
      },
    })
    mapa.current = m
    // acesso ao mapa nos testes de navegador (só em desenvolvimento)
    if (import.meta.env.DEV) (window as unknown as { __mapa?: maplibregl.Map }).__mapa = m
    // bússola: a agulha acompanha a rotação do mapa (botão direito ou Ctrl + arrastar); clicar volta o norte para cima
    m.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right')
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    if (nos.length) {
      const b = new maplibregl.LngLatBounds()
      nos.forEach((n) => b.extend([n.lon!, n.lat!]))
      m.fitBounds(b, { padding: 80, maxZoom: 18, duration: 0 })
    }

    // rótulos gráficos dos PVs, desenhados sob demanda
    m.on('styleimagemissing', (e) => {
      if (!e.id.startsWith(PREFIXO_ROTULO) || m.hasImage(e.id)) return
      const img = desenharRotulo(e.id)
      if (img) m.addImage(e.id, img, { pixelRatio: 2 })
    })

    m.on('load', () => {
      m.addImage('seta', imagemSeta(), { pixelRatio: 2 })
      m.addSource('base-curvas', { type: 'geojson', data: VAZIO })
      m.addSource('base-ruas', { type: 'geojson', data: VAZIO })
      m.addSource('base-pontos', { type: 'geojson', data: VAZIO })
      m.addLayer({ id: 'base-ruas', type: 'line', source: 'base-ruas', paint: { 'line-color': '#5b6776', 'line-width': 1.2 } })
      m.addLayer({
        id: 'base-curvas',
        type: 'line',
        source: 'base-curvas',
        paint: {
          'line-color': ['case', ['get', 'mestra'], '#b5651d', '#d9a066'],
          'line-width': ['case', ['get', 'mestra'], 1.6, 0.8],
        },
      })
      m.addLayer({
        id: 'base-curvas-rotulo',
        type: 'symbol',
        source: 'base-curvas',
        minzoom: 15,
        filter: ['==', ['get', 'mestra'], true],
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'rotulo'], 'text-font': ['Open Sans Semibold'], 'text-size': 10 },
        paint: { 'text-color': '#8a4b12', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      })
      m.addLayer({
        id: 'base-pontos',
        type: 'circle',
        source: 'base-pontos',
        paint: { 'circle-radius': 2.5, 'circle-color': '#2b8a3e' },
      })
      m.addLayer({
        id: 'base-pontos-rotulo',
        type: 'symbol',
        source: 'base-pontos',
        minzoom: 17,
        layout: { 'text-field': ['get', 'rotulo'], 'text-font': ['Open Sans Semibold'], 'text-size': 10, 'text-offset': [0, 0.9] },
        paint: { 'text-color': '#2b8a3e', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
      })
      m.addSource('valas', { type: 'geojson', data: VAZIO })
      m.addLayer({
        id: 'valas-area',
        type: 'fill',
        source: 'valas',
        filter: ['==', ['get', 'tipo'], 'vala'],
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#e8590c', 'fill-opacity': 0.25 },
      })
      m.addLayer({
        id: 'valas-limite',
        type: 'line',
        source: 'valas',
        filter: ['==', ['get', 'tipo'], 'limite'],
        layout: { visibility: 'none' },
        paint: { 'line-color': '#e8590c', 'line-width': 1.4, 'line-dasharray': [3, 2] },
      })
      m.addSource('trechos', { type: 'geojson', data: VAZIO })
      m.addSource('nos', { type: 'geojson', data: VAZIO })
      m.addSource('guia', { type: 'geojson', data: VAZIO })
      m.addSource('cotas-tubo', { type: 'geojson', data: VAZIO })

      m.addLayer({
        id: 'trechos-selecao',
        type: 'line',
        source: 'trechos',
        filter: ['==', ['get', 'selecionado'], true],
        paint: { 'line-color': '#ffd84d', 'line-width': 11, 'line-opacity': 0.9 },
        layout: { 'line-cap': 'round' },
      })
      m.addLayer({
        id: 'trechos-linha',
        type: 'line',
        source: 'trechos',
        filter: ['!=', ['get', 'existente'], true],
        paint: { 'line-color': ['get', 'cor'], 'line-width': 4 },
        layout: { 'line-cap': 'round' },
      })
      m.addLayer({
        id: 'trechos-existentes',
        type: 'line',
        source: 'trechos',
        filter: ['==', ['get', 'existente'], true],
        paint: { 'line-color': ['get', 'cor'], 'line-width': 3, 'line-dasharray': [2, 1.5] },
      })
      m.addLayer({
        id: 'trechos-toque',
        type: 'line',
        source: 'trechos',
        paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
      })
      m.addLayer({
        id: 'trechos-seta',
        type: 'symbol',
        source: 'trechos',
        layout: {
          'symbol-placement': 'line-center',
          'icon-image': 'seta',
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })
      m.addLayer({
        id: 'trechos-rotulo',
        type: 'symbol',
        source: 'trechos',
        minzoom: 15,
        layout: {
          'symbol-placement': 'line-center',
          'text-field': ['get', 'rotulo'],
          'text-font': ['Open Sans Semibold'],
          'text-size': 11,
          'text-offset': [0, -1.1],
          'text-allow-overlap': false,
        },
        paint: { 'text-color': '#13202f', 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
      })
      m.addLayer({
        id: 'guia',
        type: 'line',
        source: 'guia',
        paint: { 'line-color': '#1d6fd8', 'line-width': 2, 'line-dasharray': [2, 2] },
      })
      m.addLayer({
        id: 'nos-circulo',
        type: 'circle',
        source: 'nos',
        paint: {
          'circle-radius': ['case', ['get', 'selecionado'], 8, 6],
          'circle-color': ['case', ['get', 'tracando'], '#1d6fd8', ['get', 'existente'], '#9aa3ad', '#ffffff'],
          'circle-stroke-color': ['case', ['get', 'semCota'], '#d1342f', ['get', 'selecionado'], '#e0a800', '#13202f'],
          'circle-stroke-width': ['case', ['get', 'semCota'], 3, 2],
        },
      })
      m.addLayer({
        id: 'nos-rotulo',
        type: 'symbol',
        source: 'nos',
        minzoom: 15,
        layout: {
          'icon-image': ['get', 'rotulo'],
          'icon-anchor': 'center',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      })
      // cotas do coletor na saída e na chegada, alinhadas com o tubo, e degrau
      m.addLayer({
        id: 'cotas-tubo',
        type: 'symbol',
        source: 'cotas-tubo',
        minzoom: 17,
        layout: {
          'text-field': ['get', 'txt'],
          'text-font': ['Open Sans Semibold'],
          'text-size': 10,
          'text-rotate': ['get', 'rot'],
          'text-rotation-alignment': 'map',
          'text-anchor': ['get', 'anc'],
          'text-offset': ['get', 'off'],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': ['get', 'cor'], 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      })
      // georreferenciamento: prévia do desenho na nova posição e pinos
      m.addSource('georref-previa', { type: 'geojson', data: VAZIO })
      m.addSource('georref-pinos', { type: 'geojson', data: VAZIO })
      m.addLayer({
        id: 'georref-previa',
        type: 'line',
        source: 'georref-previa',
        paint: { 'line-color': ['get', 'cor'], 'line-width': ['get', 'largura'], 'line-opacity': 0.85, 'line-dasharray': [2, 1.5] },
      })
      m.addLayer({
        id: 'georref-ligacao',
        type: 'line',
        source: 'georref-pinos',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#c2255c', 'line-width': 1.5, 'line-dasharray': [1, 1.5] },
      })
      m.addLayer({
        id: 'georref-pinos',
        type: 'circle',
        source: 'georref-pinos',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 7,
          'circle-color': ['case', ['get', 'mapa'], '#c2255c', '#ffffff'],
          'circle-stroke-color': '#c2255c',
          'circle-stroke-width': 2.5,
        },
      })
      m.addLayer({
        id: 'georref-pinos-rotulo',
        type: 'symbol',
        source: 'georref-pinos',
        filter: ['==', ['geometry-type'], 'Point'],
        layout: {
          'text-field': ['get', 'rotulo'],
          'text-font': ['Open Sans Semibold'],
          'text-size': 12,
          'text-offset': [0, -1.4],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': '#c2255c', 'text-halo-color': '#fff', 'text-halo-width': 2 },
      })
      setPronto(true)
    })

    /**
     * Clique no modo de georreferenciamento: pinos do desenho se ajustam ao
     * PV, vértice ou ponto cotado mais próximo (até 14 px); pinos do mapa
     * ficam onde se clicou.
     */
    function proximoPinoGeorref(g: EstadoGeorref, e: MapMouseEvent, m: maplibregl.Map): EstadoGeorref {
      const clique: LonLat = { lon: e.lngLat.lng, lat: e.lngLat.lat }
      const noDesenho = (): LonLat => {
        const tol = 14
        const sw = m.unproject([e.point.x - tol, e.point.y + tol])
        const ne = m.unproject([e.point.x + tol, e.point.y - tol])
        let melhor: LonLat = clique
        let dMin = tol
        const testar = (lon: number, lat: number) => {
          if (lon < sw.lng || lon > ne.lng || lat < sw.lat || lat > ne.lat) return
          const p = m.project([lon, lat])
          const d = Math.hypot(p.x - e.point.x, p.y - e.point.y)
          if (d <= dMin) {
            dMin = d
            melhor = { lon, lat }
          }
        }
        const st = useProjeto.getState()
        if (g.alvo !== 'base') for (const n of st.projeto.rede.nos) if (n.lon != null) testar(n.lon, n.lat!)
        const bg = baseGeoRef.current
        if (bg && g.alvo !== 'rede') {
          for (const fc of [bg.ruas, bg.curvas])
            for (const f of fc.features) for (const c of (f.geometry as GeoJSON.LineString).coordinates) testar(c[0], c[1])
          for (const f of bg.pontos.features) {
            const c = (f.geometry as GeoJSON.Point).coordinates
            testar(c[0], c[1])
          }
        }
        return melhor
      }
      switch (g.etapa) {
        case 'A':
          return { ...g, etapa: 'A2', a: { de: noDesenho() } }
        case 'A2':
          return { ...g, etapa: 'pronto', a: { ...g.a!, para: clique } }
        case 'B':
          return { ...g, etapa: 'B2', b: { de: noDesenho() } }
        case 'B2':
          return { ...g, etapa: 'pronto', b: { ...g.b!, para: clique } }
        default:
          return g
      }
    }

    // ---------------------------------------------------------- eventos
    const noSob = (e: MapMouseEvent): string | undefined => {
      const p = e.point
      const f = m.queryRenderedFeatures(
        [
          [p.x - 8, p.y - 8],
          [p.x + 8, p.y + 8],
        ],
        { layers: ['nos-circulo'] },
      )
      return f[0]?.properties?.id as string | undefined
    }
    const trechoSob = (e: MapMouseEvent): string | undefined => {
      const f = m.queryRenderedFeatures(e.point, { layers: ['trechos-toque'] })
      return f[0]?.properties?.id as string | undefined
    }

    m.on('click', (e) => {
      const st = useProjeto.getState()
      if (!m.getLayer('nos-circulo')) return
      const g = georrefRef.current
      if (g) {
        setGeorref(proximoPinoGeorref(g, e, m))
        return
      }
      const no = noSob(e)
      if (st.ferramenta === 'tracar') {
        st.cliqueTracado(e.lngLat.lng, e.lngLat.lat, no)
        return
      }
      if (no) st.setSelecao({ tipo: 'no', id: no })
      else {
        const t = trechoSob(e)
        st.setSelecao(t ? { tipo: 'trecho', id: t } : null)
      }
    })
    m.on('contextmenu', () => useProjeto.getState().pararTracado())
    m.on('dblclick', () => useProjeto.getState().pararTracado())

    let arrastando: string | null = null
    m.on('zoomend', () => setZoomR(Math.round(m.getZoom() * 4) / 4))

    // rótulo de PV sob o cursor (área do bloco junto à ponta da linha de chamada)
    let arrastandoRotulo: { id: string; gx: number; gy: number; inicio: boolean } | null = null
    const rotuloSob = (e: MapMouseEvent) => {
      if (m.getZoom() < 15) return null
      const st = useProjeto.getState()
      for (const n of [...st.projeto.rede.nos].reverse()) {
        if (n.lon == null) continue
        const p = m.project([n.lon, n.lat!])
        const v = vetorRotulo(st.projeto.rotulos?.[n.id], n.lat!, m.getZoom())
        const ax = p.x + v.lx
        const ay = p.y + v.ly
        const dentroX = v.lx < 0 ? e.point.x >= ax - 110 && e.point.x <= ax + 4 : e.point.x >= ax - 4 && e.point.x <= ax + 110
        if (dentroX && e.point.y >= ay - 30 && e.point.y <= ay + 18) return { id: n.id, gx: e.point.x - ax, gy: e.point.y - ay }
      }
      return null
    }

    m.on('mousedown', (e) => {
      const st = useProjeto.getState()
      if (georrefRef.current || st.ferramenta !== 'selecionar' || !m.getLayer('nos-circulo')) return
      const no = noSob(e)
      if (!no) {
        const r = rotuloSob(e)
        if (r) {
          e.preventDefault()
          arrastandoRotulo = { ...r, inicio: true }
          m.getCanvas().style.cursor = 'move'
        }
        return
      }
      e.preventDefault()
      arrastando = no
      st.marcarHistorico()
      st.setSelecao({ tipo: 'no', id: no })
      m.getCanvas().style.cursor = 'grabbing'
    })
    m.on('mousemove', (e) => {
      const st = useProjeto.getState()
      if (arrastando) {
        st.moverNo(arrastando, e.lngLat.lng, e.lngLat.lat)
        return
      }
      if (arrastandoRotulo) {
        const r = arrastandoRotulo
        const n = st.projeto.rede.nos.find((x) => x.id === r.id)
        const f = st.projeto.fuso
        if (n && f) {
          const ll = m.unproject([e.point.x - r.gx, e.point.y - r.gy])
          const { x, y } = paraUTM(f, ll.lng, ll.lat)
          st.moverRotulo(r.id, x - n.x, y - n.y, r.inicio)
          r.inicio = false
        }
        return
      }
      if (!m.getLayer('nos-circulo')) return
      const guia = m.getSource('guia') as GeoJSONSource | undefined
      const origem = st.tracandoDe && st.projeto.rede.nos.find((n) => n.id === st.tracandoDe)
      if (guia) {
        guia.setData(
          origem && origem.lon != null
            ? {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [[origem.lon, origem.lat!], [e.lngLat.lng, e.lngLat.lat]] },
              }
            : VAZIO,
        )
      }
      if (georrefRef.current) {
        m.getCanvas().style.cursor = 'crosshair'
        return
      }
      const sobre = noSob(e) || (st.ferramenta === 'selecionar' && trechoSob(e))
      m.getCanvas().style.cursor = sobre ? 'pointer' : st.ferramenta === 'tracar' ? 'crosshair' : ''
    })
    m.on('mouseup', () => {
      if (arrastandoRotulo) {
        arrastandoRotulo = null
        m.getCanvas().style.cursor = ''
      }
      if (arrastando) {
        useProjeto.getState().finalizarArrasto(arrastando)
        arrastando = null
        m.getCanvas().style.cursor = ''
      }
    })

    return () => {
      m.remove()
      mapa.current = null
    }
  }, [])

  // ------------------------------------------------------- dados → mapa
  useEffect(() => {
    const m = mapa.current
    if (!m || !pronto) return
    const nos = new Map(rede.nos.map((n) => [n.id, n]))
    const status = statusPorTrecho(resultado)
    const resT = new Map(resultado.trechos.map((t) => [t.trechoId, t]))
    const resN = new Map(resultado.nos.map((n) => [n.noId, n]))

    const trechos: GeoJSON.Feature[] = []
    for (const t of rede.trechos) {
      const a = nos.get(t.noMontante)
      const b = nos.get(t.noJusante)
      if (a?.lon == null || b?.lon == null) continue
      const r = resT.get(t.id)
      const st = status.get(t.id) ?? 'pendente'
      trechos.push({
        type: 'Feature',
        properties: {
          id: t.id,
          cor: COR_STATUS[st],
          existente: !!t.existente,
          selecionado: selecao?.tipo === 'trecho' && selecao.id === t.id,
          rotulo: r
            ? `${t.nome}  DN${r.diametro}  ${fmt(r.extensaoReal, 1)} m  ${fmt(r.declividade, 4)}`
            : t.nome,
        },
        geometry: { type: 'LineString', coordinates: [[a.lon, a.lat!], [b.lon, b.lat!]] },
      })
    }
    const pontos: GeoJSON.Feature[] = rede.nos
      .filter((n) => n.lon != null)
      .map((n) => {
        const r = resN.get(n.id)
        return {
          type: 'Feature',
          properties: {
            id: n.id,
            selecionado: selecao?.tipo === 'no' && selecao.id === n.id,
            tracando: tracandoDe === n.id,
            semCota: n.cotaTerreno == null,
            existente: !!n.existente,
            rotulo: idRotulo({
              nome: `${r?.tipoSugerido ?? n.tipo} ${n.nome}`,
              ct: n.cotaTerreno == null ? null : fmt(n.cotaTerreno, 3),
              cf: r ? fmt(r.cotaFundo, 3) : null,
              h: r ? fmt(r.profundidade + berco, 2) : null,
              ...vetorRotulo(rotulos?.[n.id], n.lat!, m.getZoom()),
            }),
          },
          geometry: { type: 'Point', coordinates: [n.lon!, n.lat!] },
        }
      })
    ;(m.getSource('trechos') as GeoJSONSource).setData({ type: 'FeatureCollection', features: trechos })

    // cotas de saída e chegada (e degrau) junto aos PVs, alinhadas com o tubo
    const cotas: GeoJSON.Feature[] = []
    const resNos = new Map(resultado.nos.map((x) => [x.noId, x]))
    for (const t of rede.trechos) {
      const a = nos.get(t.noMontante)
      const b = nos.get(t.noJusante)
      const r = resT.get(t.id)
      if (a?.lon == null || b?.lon == null || !r) continue
      const fuso = useProjeto.getState().projeto.fuso
      if (!fuso) continue
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const ux = (b.x - a.x) / L
      const uy = (b.y - a.y) / L
      const th = Math.atan2(uy, ux)
      const virado = Math.cos(th) < 0
      const rot = -(((virado ? th + Math.PI : th) * 180) / Math.PI)
      const mpp = (40075016.686 * Math.cos((a.lat! * Math.PI) / 180)) / (512 * 2 ** m.getZoom())
      // ponto sobre o eixo do tubo, afastado do PV o suficiente para o texto caber
      const sobreEixo = (no: typeof a, sentido: 1 | -1, txt: string) => {
        const px = 11 + (larguraTexto(txt, 10) + 4) / 2
        return deUTM(fuso, no.x + sentido * ux * px * mpp, no.y + sentido * uy * px * mpp)
      }
      const ponto = (g: { lon: number; lat: number }, txt: string, anc: string, cor = '#7a1d6f'): GeoJSON.Feature => ({
        type: 'Feature',
        properties: { txt, rot, anc, off: [0, anc === 'top' ? 0.15 : -0.15], cor },
        geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
      })
      const saida = fmt(r.cotaColetorMontante, 3)
      const chegada = fmt(r.cotaColetorJusante, 3)
      cotas.push(ponto(sobreEixo(a, 1, saida), saida, 'bottom'))
      const pc = sobreEixo(b, -1, chegada)
      cotas.push(ponto(pc, chegada, 'bottom'))
      const fundo = resNos.get(t.noJusante)?.cotaFundo
      const dg = fundo != null ? r.cotaColetorJusante - fundo : 0
      if (dg > 0.005) cotas.push(ponto(pc, `DG: ${fmt(dg, 2)}`, 'top'))
    }
    ;(m.getSource('cotas-tubo') as GeoJSONSource).setData({ type: 'FeatureCollection', features: cotas })
    ;(m.getSource('nos') as GeoJSONSource).setData({ type: 'FeatureCollection', features: pontos })
    if (!tracandoDe) (m.getSource('guia') as GeoJSONSource).setData(VAZIO)
  }, [pronto, rede, resultado, selecao, tracandoDe, berco, rotulos, zoomR])

  // planta de escavação → mapa
  useEffect(() => {
    const m = mapa.current
    if (!m || !pronto) return
    const f = useProjeto.getState().projeto.fuso
    const feats: GeoJSON.Feature[] = []
    if (f && mostrarValas) {
      const ll = ([x, y]: [number, number]) => {
        const g = deUTM(f, x, y)
        return [g.lon, g.lat]
      }
      for (const v of plano) {
        feats.push({ type: 'Feature', properties: { tipo: 'vala' }, geometry: { type: 'Polygon', coordinates: [v.contorno.map(ll)] } })
        for (const l of [v.limiteEsq, v.limiteDir])
          feats.push({ type: 'Feature', properties: { tipo: 'limite' }, geometry: { type: 'LineString', coordinates: l.map(ll) } })
      }
    }
    ;(m.getSource('valas') as GeoJSONSource).setData({ type: 'FeatureCollection', features: feats })
    for (const id of ['valas-area', 'valas-limite']) m.setLayoutProperty(id, 'visibility', mostrarValas ? 'visible' : 'none')
  }, [pronto, plano, mostrarValas])

  // base topográfica → mapa (convertida de UTM para graus uma vez por base)
  const baseGeo = useMemo(() => (base && fuso ? baseParaGeoJSON(base, fuso) : null), [base, fuso])
  baseGeoRef.current = baseGeo

  // georreferenciamento: pinos e prévia
  const [previaGeorref, erroGeorref] = useMemo(() => {
    if (!georref?.a?.para) return [null, null] as const
    try {
      const st = useProjeto.getState()
      const b = georref.b?.para ? (georref.b as { de: LonLat; para: LonLat }) : null
      return [georreferenciarProjeto(st.projeto, georref.a as { de: LonLat; para: LonLat }, b, georref.alvo), null] as const
    } catch (e) {
      return [null, (e as Error).message] as const
    }
  }, [georref])
  useEffect(() => {
    const m = mapa.current
    if (!m || !pronto) return
    const pinos: GeoJSON.Feature[] = []
    const pino = (g: LonLat, rotulo: string, noMapa: boolean): GeoJSON.Feature => ({
      type: 'Feature',
      properties: { rotulo, mapa: noMapa },
      geometry: { type: 'Point', coordinates: [g.lon, g.lat] },
    })
    for (const [par, n] of [
      [georref?.a, '1'],
      [georref?.b, '2'],
    ] as const) {
      if (!par?.de) continue
      pinos.push(pino(par.de, `${n} (desenho)`, false))
      if (par.para) {
        pinos.push(pino(par.para, `${n} (mapa)`, true))
        pinos.push({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [[par.de.lon, par.de.lat], [par.para.lon, par.para.lat]] },
        })
      }
    }
    const previa: GeoJSON.Feature[] = []
    const q = previaGeorref?.projeto
    if (q?.fuso && georref) {
      const ll = ([x, y]: [number, number]) => {
        const g = deUTM(q.fuso!, x, y)
        return [g.lon, g.lat]
      }
      const linha = (coords: number[][], cor: string, largura: number): GeoJSON.Feature => ({
        type: 'Feature',
        properties: { cor, largura },
        geometry: { type: 'LineString', coordinates: coords },
      })
      if (q.base && georref.alvo !== 'rede') {
        for (const r of q.base.ruas) previa.push(linha(r.map(ll), '#5f3dc4', 1.3))
        for (const c of q.base.curvas) previa.push(linha(c.pts.map(ll), '#9c6ade', 0.8))
      }
      if (georref.alvo !== 'base') {
        const nos = new Map(q.rede.nos.map((n) => [n.id, n]))
        for (const t of q.rede.trechos) {
          const a = nos.get(t.noMontante)
          const b = nos.get(t.noJusante)
          if (a && b) previa.push(linha([ll([a.x, a.y]), ll([b.x, b.y])], '#c2255c', 3))
        }
      }
    }
    ;(m.getSource('georref-pinos') as GeoJSONSource).setData({ type: 'FeatureCollection', features: pinos })
    ;(m.getSource('georref-previa') as GeoJSONSource).setData({ type: 'FeatureCollection', features: previa })
    m.getCanvas().style.cursor = georref ? 'crosshair' : ''
  }, [pronto, georref, previaGeorref])

  function aplicarGeorref() {
    const g = georrefRef.current
    if (!g?.a?.para) return
    const st = useProjeto.getState()
    try {
      const b = g.b?.para ? (g.b as { de: LonLat; para: LonLat }) : null
      const r = st.georreferenciar(g.a as { de: LonLat; para: LonLat }, b, g.alvo)
      const t = r.transformacao
      const partes = [`Projeto georreferenciado: deslocamento de ${fmt(t.deslocamento, 2)} m`]
      if (b) partes.push(`rotação de ${fmt((t.rotacao * 180) / Math.PI, 3)}°`)
      if (t.discrepancia != null) partes.push(`diferença entre as distâncias dos pinos de ${fmt(t.discrepancia, 2)} m`)
      let msg = partes.join(', ') + '.'
      if (r.cotasSatelite) msg += ` ${r.cotasSatelite} PV(s) tinham cota por satélite: consulte o relevo de novo na nova posição.`
      st.setMensagem(msg)
      setGeorref(null)
    } catch (e) {
      st.setMensagem((e as Error).message)
    }
  }
  useEffect(() => {
    const m = mapa.current
    if (!m || !pronto) return
    ;(m.getSource('base-curvas') as GeoJSONSource).setData(baseGeo?.curvas ?? VAZIO)
    ;(m.getSource('base-ruas') as GeoJSONSource).setData(baseGeo?.ruas ?? VAZIO)
    ;(m.getSource('base-pontos') as GeoJSONSource).setData(baseGeo?.pontos ?? VAZIO)
    for (const id of ['base-curvas', 'base-curvas-rotulo', 'base-ruas', 'base-pontos', 'base-pontos-rotulo'])
      m.setLayoutProperty(id, 'visibility', mostrarBase ? 'visible' : 'none')
    // base recém-importada num projeto sem rede: enquadra a base
    if (baseGeo?.limites && !useProjeto.getState().projeto.rede.nos.length) m.fitBounds(baseGeo.limites, { padding: 40, maxZoom: 18, duration: 1000 })
  }, [pronto, baseGeo, mostrarBase])

  useEffect(() => {
    const m = mapa.current
    if (!m || !pronto) return
    m.setLayoutProperty('fundo-osm', 'visibility', fundo === 'mapa' ? 'visible' : 'none')
    m.setLayoutProperty('fundo-satelite', 'visibility', fundo === 'satelite' ? 'visible' : 'none')
    m.setLayoutProperty('fundo-relevo', 'visibility', fundo === 'relevo' ? 'visible' : 'none')
  }, [fundo, pronto])

  useEffect(() => {
    if (carga) enquadrar()
  }, [carga])

  useEffect(() => {
    const c = mapa.current?.getCanvas()
    if (c) c.style.cursor = ferramenta === 'tracar' ? 'crosshair' : ''
  }, [ferramenta])

  async function buscar(e: React.FormEvent) {
    e.preventDefault()
    if (!busca.trim()) return
    setBuscando(true)
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(busca)}`,
      )
      const [lugar] = await r.json()
      if (lugar) {
        const [s, n, o, l] = lugar.boundingbox.map(Number)
        mapa.current?.fitBounds(
          [
            [o, s],
            [l, n],
          ],
          { padding: 20, maxZoom: 17 },
        )
      } else useProjeto.getState().setMensagem('Local não encontrado.')
    } catch {
      useProjeto.getState().setMensagem('Não foi possível buscar o local (sem conexão?).')
    } finally {
      setBuscando(false)
    }
  }

  const [buscandoRelevo, setBuscandoRelevo] = useState(false)
  async function cotasSatelite() {
    const st = useProjeto.getState()
    const alvo = st.projeto.rede.nos.filter((n) => n.lon != null && (n.cotaTerreno == null || n.cotaOrigem === 'relevo'))
    if (!alvo.length) {
      st.setMensagem('Todos os PVs já têm cota. Para usar o relevo, apague a cota dos PVs desejados.')
      return
    }
    if (
      !confirm(
        `Estimar a cota de ${alvo.length} PV(s) pelo relevo de satélite (SRTM 30 m)?\n\n` +
          'A precisão é de alguns metros: serve para estudos preliminares, não substitui levantamento topográfico. ' +
          'As coordenadas dos PVs serão enviadas a um serviço público de elevação (OpenTopoData).',
      )
    )
      return
    setBuscandoRelevo(true)
    try {
      const z = await cotasPorRelevo(
        alvo.map((n) => ({ lat: n.lat!, lon: n.lon! })),
        (k) => st.setMensagem(`Consultando relevo… ${k}/${alvo.length}`),
      )
      const patches = alvo.flatMap((n, i) =>
        z[i] == null ? [] : [{ id: n.id, patch: { cotaTerreno: Math.round(z[i]! * 100) / 100, cotaOrigem: 'relevo' as const } }],
      )
      useProjeto.getState().atualizarEmLote(patches, [])
      st.setMensagem(`${patches.length} cota(s) estimada(s) pelo relevo de satélite.${patches.length < alvo.length ? ` ${alvo.length - patches.length} sem dado.` : ''}`)
    } catch (e) {
      st.setMensagem((e as Error).message)
    } finally {
      setBuscandoRelevo(false)
    }
  }

  function enquadrar() {
    const nos = useProjeto.getState().projeto.rede.nos.filter((n) => n.lon != null)
    if (!nos.length || !mapa.current) return
    const b = new maplibregl.LngLatBounds()
    nos.forEach((n) => b.extend([n.lon!, n.lat!]))
    mapa.current.fitBounds(b, { padding: 80, maxZoom: 18 })
  }

  return (
    <div className="mapa-wrap">
      <div ref={div} className="mapa" />
      <div className="mapa-controles">
        {fundo !== 'nenhum' && (
        <form onSubmit={buscar} className="busca">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Ir para cidade, bairro ou rua…"
            aria-label="Buscar local"
          />
          <button disabled={buscando}>{buscando ? '…' : 'Ir'}</button>
        </form>
        )}
        <div className="segmentado">
          <button className={fundo === 'mapa' ? 'ativo' : ''} onClick={() => setFundo('mapa')}>
            Mapa
          </button>
          <button className={fundo === 'satelite' ? 'ativo' : ''} onClick={() => setFundo('satelite')}>
            Satélite
          </button>
          <button
            className={fundo === 'relevo' ? 'ativo' : ''}
            onClick={() => setFundo('relevo')}
            title="Mapa de relevo com curvas de nível do satélite (SRTM, precisão de metros): só para orientação"
          >
            Relevo
          </button>
          <button
            className={fundo === 'nenhum' ? 'ativo' : ''}
            onClick={() => setFundo('nenhum')}
            title="Desliga o mapa: o lançamento usa só o CAD importado"
          >
            Sem mapa
          </button>
        </div>
        {fuso && (base || rede.nos.some((n) => n.lon != null)) && !georref && (
          <button
            onClick={() => {
              useProjeto.getState().pararTracado()
              setGeorref({ etapa: 'A', alvo: (base ? 'tudo' : 'rede') as AlvoGeorref })
            }}
            title="Levar o DWG importado e a rede à posição real no mapa com pinos"
          >
            Georreferenciar
          </button>
        )}
        <button className="btn-sec" onClick={enquadrar} title="Ajustar a rede à tela">
          Ver rede inteira
        </button>
        {rede.trechos.length > 0 && (
          <button
            className={mostrarValas ? 'ativo-toggle' : ''}
            onClick={() => setMostrarValas(!mostrarValas)}
            title="Mostrar a largura das valas e o limite para depósito do material escavado"
          >
            {mostrarValas ? 'Ocultar valas' : 'Mostrar valas'}
          </button>
        )}
        {fundo !== 'nenhum' && rede.nos.length > 0 && (
          <button onClick={cotasSatelite} disabled={buscandoRelevo} title="Estimativa preliminar das cotas dos PVs sem cota, por modelo digital de elevação">
            {buscandoRelevo ? 'Consultando relevo…' : 'Cotas por satélite'}
          </button>
        )}
      </div>
      {base && !georref && <PainelBase mostrar={mostrarBase} aoMostrar={setMostrarBase} />}
      {georref && (
        <PainelGeorref
          estado={georref}
          transformacao={previaGeorref?.transformacao ?? null}
          erro={erroGeorref}
          temBase={!!base}
          temRede={rede.nos.some((n) => n.lon != null)}
          aoMudar={setGeorref}
          aoAplicar={aplicarGeorref}
          aoCancelar={() => setGeorref(null)}
        />
      )}
      {ferramenta === 'tracar' && !georref && (
        <div className="dica">
          {tracandoDe
            ? 'Clique para criar o próximo PV · clique num PV existente para ligar (confluência) · botão direito ou Esc encerra o coletor'
            : 'Clique na área de desenho para iniciar um coletor (de montante para jusante) · clique no último PV de um coletor para continuá-lo'}
        </div>
      )}
    </div>
  )
}

function baseParaGeoJSON(base: BaseTopografica, fuso: FusoUTM) {
  const ll = ([x, y]: [number, number]): [number, number] => {
    const g = deUTM(fuso, x, y)
    return [g.lon, g.lat]
  }
  let o = Infinity
  let s = Infinity
  let l = -Infinity
  let n = -Infinity
  const ext = ([lon, lat]: [number, number]) => {
    o = Math.min(o, lon)
    l = Math.max(l, lon)
    s = Math.min(s, lat)
    n = Math.max(n, lat)
  }
  const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features })
  const curvas = fc(
    base.curvas.map((c) => {
      const coords = c.pts.map(ll)
      coords.forEach(ext)
      const mestra = Number.isInteger(c.z) && Math.round(c.z) % 5 === 0
      return { type: 'Feature', properties: { mestra, rotulo: String(c.z).replace('.', ',') }, geometry: { type: 'LineString', coordinates: coords } }
    }),
  )
  const ruas = fc(
    base.ruas.map((r) => {
      const coords = r.map(ll)
      coords.forEach(ext)
      return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }
    }),
  )
  const pontos = fc(
    base.pontos.map((p) => {
      const c = ll([p.x, p.y])
      ext(c)
      return { type: 'Feature', properties: { rotulo: p.z.toFixed(2).replace('.', ',') }, geometry: { type: 'Point', coordinates: c } }
    }),
  )
  const limites: [[number, number], [number, number]] | null = Number.isFinite(o) ? [[o, s], [l, n]] : null
  return { curvas, ruas, pontos, limites }
}

/**
 * Vetor (px de tela) do PV até a ponta da linha de chamada do rótulo, a
 * partir do deslocamento salvo em metros. No traçado o rótulo tem tamanho
 * fixo na tela; o comprimento é limitado para continuar legível em qualquer zoom.
 */
function vetorRotulo(off: { dx: number; dy: number } | undefined, lat: number, zoom: number) {
  const o = off ?? rotuloPadrao(1000)
  const mpp = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
  let lx = o.dx / mpp
  let ly = -o.dy / mpp
  const L = Math.hypot(lx, ly) || 1
  const alvo = Math.min(140, Math.max(28, L))
  lx = (lx / L) * alvo
  ly = (ly / L) * alvo
  return { lx: Math.round(lx / 2) * 2, ly: Math.round(ly / 2) * 2 }
}
