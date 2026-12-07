/**
 * Converte um detalhe desenhado no AutoCAD (DWG em centímetros) para o
 * modelo vetorial usado pela folha de detalhes dos PVs (src/app/detalhes/).
 * Explode cotas e blocos, converte arcos e círculos em polilinhas e guarda
 * as hachuras com o padrão original. Coordenadas de saída em metros.
 *
 *   node scripts/detalhe-dwg-para-json.mjs referencias/PV_Tipo01_redesenhado.dwg src/app/detalhes/pvTipo01.json
 */
import fs from 'fs'
import { DwgReader } from '@node-projects/acad-ts'

const [entrada, saida, escalaArg] = process.argv.slice(2)
const ESC = Number(escalaArg ?? 0.01) // cm → m
const ALTURA_MAIUSCULA_ARIAL = 0.716
const b = fs.readFileSync(entrada)
const doc = DwgReader.readFromStream(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {})

const r = (v) => Math.round(v * 1e5) / 1e5
const camadas = {}
for (const l of doc.layers) {
  if (l.name === '0' || l.name === 'Defpoints') continue
  const peso = l.lineWeight > 0 ? l.lineWeight / 100 : l.name.startsWith('HACH') ? 0.09 : 0.18
  camadas[l.name] = [l.color?.index ?? 7, peso]
}
const tracejadas = new Set([...doc.layers].filter((l) => /DASH|HIDDEN|OCULT/i.test(l.lineType?.name ?? '')).map((l) => l.name))
const out = []

/** transformação afim 2D: [a, b, c, d, e, f] → x' = a x + c y + e; y' = b x + d y + f */
const ID = [1, 0, 0, 1, 0, 0]
const compor = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
const ap = (m, p) => [r((m[0] * p.x + m[2] * p.y + m[4]) * ESC), r((m[1] * p.x + m[3] * p.y + m[5]) * ESC)]
const escalaDe = (m) => Math.hypot(m[0], m[1])
const anguloDe = (m) => Math.atan2(m[1], m[0])

function corDe(e, layer) {
  const i = e.color?.index
  if (i == null || i === 256 || i === 0) return undefined // ByLayer / ByBlock
  if (i < 0 || i > 255) return 33 // cor verdadeira: tom de areia
  return i === camadas[layer]?.[0] ? undefined : i
}
const limpar = (s) =>
  String(s ?? '')
    .replace(/\\[ACFHQTWfhpqtw][^;]*;/g, '')
    .replace(/\\P/g, ' ')
    .replace(/[{}]/g, '')

function arco(c, raio, a0, a1, m) {
  let da = a1 - a0
  if (da <= 0) da += 2 * Math.PI
  const n = Math.max(8, Math.ceil((da / (2 * Math.PI)) * 64))
  const pts = []
  for (let i = 0; i <= n; i++) {
    const a = a0 + (da * i) / n
    pts.push(ap(m, { x: c.x + raio * Math.cos(a), y: c.y + raio * Math.sin(a) }))
  }
  return pts
}

function converter(e, m, layerPai) {
  let layer = e.layer?.name ?? '0'
  if ((layer === '0' || !camadas[layer]) && layerPai) layer = layerPai
  if (layer === 'Defpoints' || e.isInvisible) return
  const k = corDe(e, layer)
  const base = { c: layer, ...(k != null ? { k } : {}) }
  const tr = tracejadas.has(layer)
  switch (e.objectName) {
    case 'LINE': {
      const [x1, y1] = ap(m, e.startPoint)
      const [x2, y2] = ap(m, e.endPoint)
      out.push({ t: 'linha', ...base, x1, y1, x2, y2, tracejada: tr })
      break
    }
    case 'LWPOLYLINE':
      out.push({ t: 'polilinha', ...base, pts: [...e.vertices].map((v) => ap(m, v.location)), z: 0, fechada: !!e.isClosed, ...(tr ? { tracejada: true } : {}) })
      break
    case 'CIRCLE':
      out.push({ t: 'polilinha', ...base, pts: arco(e.center, e.radius, 0, 2 * Math.PI, m), z: 0, fechada: true, ...(tr ? { tracejada: true } : {}) })
      break
    case 'ARC':
      out.push({ t: 'polilinha', ...base, pts: arco(e.center, e.radius, e.startAngle, e.endAngle, m), z: 0, fechada: false, ...(tr ? { tracejada: true } : {}) })
      break
    case 'SOLID': {
      const [p1, p2, p3, p4] = [e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner].map((p) => ap(m, p))
      out.push({ t: 'solido', ...base, a: p1, b: p2, d: p3 })
      if (p4[0] !== p3[0] || p4[1] !== p3[1]) out.push({ t: 'solido', ...base, a: p2, b: p4, d: p3 })
      break
    }
    case 'TEXT': {
      const alinhado = (e.horizontalAlignment ?? 0) !== 0 || (e.verticalAlignment ?? 0) !== 0
      const [x, y] = ap(m, alinhado ? e.alignmentPoint : e.insertPoint)
      const va = { 0: 0, 1: 0, 2: 2, 3: 3 }[e.verticalAlignment ?? 0] ?? 0
      const ha = Math.min(2, e.horizontalAlignment ?? 0)
      out.push({ t: 'texto', ...base, x, y, h: r((e.height * escalaDe(m) * ESC) / ALTURA_MAIUSCULA_ARIAL), s: limpar(e.value), rot: r((((e.rotation ?? 0) + anguloDe(m)) * 180) / Math.PI), ha, va })
      break
    }
    case 'MTEXT': {
      const [x, y] = ap(m, e.insertPoint)
      const at = (e.attachmentPoint ?? 1) - 1
      const dir = e.alignmentPoint ?? { x: 1, y: 0 }
      out.push({ t: 'texto', ...base, x, y, h: r((e.height * escalaDe(m) * ESC) / ALTURA_MAIUSCULA_ARIAL), s: limpar(e.value), rot: r(((Math.atan2(dir.y, dir.x) + anguloDe(m)) * 180) / Math.PI), ha: at % 3, va: [3, 2, 0][Math.floor(at / 3)] })
      break
    }
    case 'HATCH': {
      const aneis = e.paths.flatMap((p) => p.edges.filter((ed) => ed.vertices).map((ed) => ed.vertices.map((v) => ap(m, v))))
      const s = escalaDe(m) * ESC
      const h = { t: 'hachura', ...base, aneis, solida: !!e.isSolid }
      if (!e.isSolid)
        h.padrao = {
          nome: e.pattern.name,
          escala: r(e.patternScale * s),
          linhas: e.pattern.lines.map((l) => ({ ang: l.angle, base: [r(l.basePoint.x * s), r(l.basePoint.y * s)], desl: [r(l.offset.x * s), r(l.offset.y * s)], tracos: l.dashLengths.map((d) => r(d * s)) })),
        }
      out.push(h)
      break
    }
    case 'INSERT': {
      const ang = e.rotation ?? 0
      const sx = e.xScale ?? 1
      const sy = e.yScale ?? sx
      const t = [Math.cos(ang) * sx, Math.sin(ang) * sx, -Math.sin(ang) * sy, Math.cos(ang) * sy, e.insertPoint.x, e.insertPoint.y]
      for (const f of e.block.entities) converter(f, compor(m, t), layer)
      break
    }
    case 'DIMENSION':
      for (const f of e.block?.entities ?? []) converter(f, m, layer)
      break
    case 'POINT':
      break
    default:
      console.warn('ignorada:', e.objectName)
  }
}
for (const e of doc.entities) converter(e, ID, null)
fs.writeFileSync(saida, JSON.stringify({ fonte: entrada.split('/').pop(), unidade: 'm', camadas, entidades: out }))
console.log(out.length, 'entidades;', Object.keys(camadas).length, 'camadas')
