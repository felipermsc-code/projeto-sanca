import { alturaTuboQueda, detalharPV } from './pv'
import {
  declividadeMaximaVelocidade,
  declividadeMinimaTrativa,
  escoamento,
  type EspecRugosidade,
  type Lamina,
  type Rugosidade,
} from './hidraulica'
import { analisarTopologia } from './topologia'
import type {
  DadosEtapa,
  Material,
  Observacao,
  ParametrosCalculo,
  Rede,
  ResultadoCalculo,
  ResultadoNo,
  ResultadoTrecho,
  Trecho,
} from './tipos'

const EPS = 1e-6

/** Vazão doméstica média (l/s) de uma etapa. */
export function vazaoMedia(e: DadosEtapa): number {
  return (e.coeficienteRetorno * e.populacao * e.consumoPerCapita) / 86400
}

/**
 * Taxas de contribuição linear (l/s·km), NBR 9649:
 *   início: K2·Qd,i / L + Ti
 *   fim:    K1·K2·Qd,f / L + Ti
 */
export function taxasLineares(p: ParametrosCalculo, extensaoTotalM: number) {
  const km = extensaoTotalM / 1000
  if (km <= 0) return { inicio: 0, fim: 0 }
  return {
    inicio: (p.inicio.k2 * vazaoMedia(p.inicio)) / km + p.taxaInfiltracao,
    fim: (p.fim.k1 * p.fim.k2 * vazaoMedia(p.fim)) / km + p.taxaInfiltracao,
  }
}

function valorRugosidade(r: Rugosidade): number {
  return r.metodo === 'manning' ? r.n : r.k * 1000
}

interface Tentativa {
  D: number // mm
  I: number
  cm: number
  cj: number
  degrau: number
  iMin: number
  iMax: number
  lamIni: Lamina | null
  lamFim: Lamina | null
  rugFim: Rugosidade
  ok: boolean
}

export function dimensionar(
  rede: Rede,
  p: ParametrosCalculo,
  materiais: Material[],
): ResultadoCalculo {
  const topo = analisarTopologia(rede)
  const obs: Observacao[] = [...topo.erros]
  const nos = new Map(rede.nos.map((n) => [n.id, n]))
  const mats = new Map(materiais.map((m) => [m.id, m]))
  const nomeT = (t: Trecho) => t.nome || t.id

  const extensaoTotal = [...topo.extensao.values()].reduce((a, b) => a + b, 0)
  const tx = taxasLineares(p, extensaoTotal)

  const res = new Map<string, ResultadoTrecho>()
  const resultados: ResultadoTrecho[] = []

  for (const t of topo.ordem) {
    const nm = nos.get(t.noMontante)!
    const nj = nos.get(t.noJusante)!
    const L = topo.extensao.get(t.id)!
    const chegadas = (topo.chegadas.get(t.noMontante) ?? []).map((c) => res.get(c.id)).filter(Boolean) as ResultadoTrecho[]

    if (nm.cotaTerreno == null || nj.cotaTerreno == null) {
      obs.push({ nivel: 'erro', trechoId: t.id, mensagem: `${nomeT(t)}: cota do terreno não definida em um dos nós` })
      continue
    }
    if (chegadas.length < (topo.chegadas.get(t.noMontante) ?? []).length) {
      obs.push({ nivel: 'erro', trechoId: t.id, mensagem: `${nomeT(t)}: trecho a montante não pôde ser calculado` })
      continue
    }
    const mat = mats.get(t.materialId ?? p.materialPadraoId) ?? mats.get(p.materialPadraoId)
    if (!mat) {
      obs.push({ nivel: 'erro', trechoId: t.id, mensagem: `${nomeT(t)}: material não cadastrado` })
      continue
    }
    const esp: EspecRugosidade = { metodo: p.metodo, ajuste: p.ajusteRugosidade, n: mat.n, k: mat.kMm / 1000 }

    // ---------------- vazões (l/s) ----------------
    // numa derivação, cada trecho de saída leva sua fração da vazão do nó
    const fr = topo.fracao.get(t.id) ?? 1
    const qMontIni = (chegadas.reduce((s, c) => s + c.vazaoJusanteInicio, 0) + nm.vazaoPontualInicio) * fr
    const qMontFim = (chegadas.reduce((s, c) => s + c.vazaoJusanteFim, 0) + nm.vazaoPontualFim) * fr
    const qTrIni = (tx.inicio * L) / 1000
    const qTrFim = (tx.fim * L) / 1000
    const qJusIni = qMontIni + qTrIni
    const qJusFim = qMontFim + qTrFim
    const qProjIni = Math.max(qJusIni, p.vazaoMinima)
    const qProjFim = Math.max(qJusFim, p.vazaoMinima)

    // ---------------- geometria ----------------
    const gm = nm.cotaTerreno
    const gj = nj.cotaTerreno
    const rec = t.recobrimentoMinimo ?? p.recobrimentoMinimo
    const profMax = t.profundidadeMaxima ?? p.profundidadeMaxima
    const iTerreno = (gm - gj) / L

    const dMinRede = Math.max(p.diametroMinimo, ...chegadas.map((c) => c.diametro))
    let candidatos = [...mat.diametros].sort((a, b) => a - b).filter((d) => d >= dMinRede - EPS)
    if (t.diametroFixo) candidatos = [t.diametroFixo]
    if (!candidatos.length) {
      obs.push({ nivel: 'erro', trechoId: t.id, mensagem: `${nomeT(t)}: nenhum diâmetro de ${mat.nome} atende ao diâmetro mínimo de ${dMinRede} mm` })
      continue
    }

    const tentar = (Dmm: number): Tentativa => {
      const D = Dmm / 1000
      // Montante: recobrimento mínimo e concordância pela geratriz superior
      // com os tubos que chegam (o tubo de saída nunca acima deles).
      let cm = gm - rec - D
      for (const c of chegadas) cm = Math.min(cm, c.cotaColetorJusante + c.diametro / 1000 - D)
      const montanteFixa = t.cotaMontanteFixa ?? nm.cotaFundoFixa ?? null
      if (montanteFixa != null) cm = montanteFixa

      const iMin = Math.max(p.declividadeMinimaConstrutiva, declividadeMinimaTrativa(D, qProjIni / 1000, p.tensaoTrativaMinima, esp))
      const iMax = declividadeMaximaVelocidade(D, qProjFim / 1000, p.velocidadeMaxima, esp)
      const cjCobertura = gj - rec - D

      let I: number
      let cj: number
      let degrau = 0
      if (t.cotaJusanteFixa != null) {
        cj = t.cotaJusanteFixa
        I = (cm - cj) / L
      } else {
        const iNat = (cm - cjCobertura) / L
        if (iNat >= iMin) {
          I = iNat
          cj = cjCobertura
          // Terreno íngreme: limita a declividade pela velocidade máxima
          // e absorve o desnível com degrau no PV de montante.
          if (I > iMax && iMax >= iMin && montanteFixa == null) {
            const cmNovo = cjCobertura + iMax * L
            const d = cm - cmNovo
            if (d >= p.degrauMinimo) {
              cm = cmNovo
              I = iMax
            }
          }
        } else {
          I = iMin
          cj = cm - I * L
        }
        // fundo do PV de jusante imposto: o tubo é calculado normalmente
        // (declividade mínima e recobrimento) e chega na cota que resultar;
        // se ficar acima do fundo, há degrau no PV. Só se ficar abaixo do
        // fundo a chegada sobe até ele (com aviso se a declividade cair).
        if (nj.cotaFundoFixa != null && cj < nj.cotaFundoFixa) {
          cj = nj.cotaFundoFixa
          I = (cm - cj) / L
        }
      }
      for (const c of chegadas) degrau = Math.max(degrau, c.cotaColetorJusante - cm)

      const ini = escoamento(D, I, qProjIni / 1000, esp)
      const fim = escoamento(D, I, qProjFim / 1000, esp)
      const lf = fim.lamina
      const ok =
        lf !== null &&
        lf.yD <= p.laminaMaxima + EPS &&
        (lf.velocidade <= lf.velocidadeCritica || lf.yD <= p.laminaMaximaAerada + EPS)
      return { D: Dmm, I, cm, cj, degrau, iMin, iMax, lamIni: ini.lamina, lamFim: lf, rugFim: fim.rugosidade, ok }
    }

    let sol = tentar(candidatos[0])
    for (let i = 1; !sol.ok && i < candidatos.length; i++) sol = tentar(candidatos[i])

    const D = sol.D / 1000
    const r: ResultadoTrecho = {
      trechoId: t.id,
      existente: !!t.existente,
      fracaoDerivacao: fr,
      coletor: topo.coletor.get(t.id) ?? 0,
      extensao: L,
      extensaoReal: Math.hypot(L, sol.cm - sol.cj),
      materialId: mat.id,
      diametro: sol.D,
      declividade: sol.I,
      declividadeTerreno: iTerreno,
      cotaTerrenoMontante: gm,
      cotaTerrenoJusante: gj,
      cotaColetorMontante: sol.cm,
      cotaColetorJusante: sol.cj,
      profundidadeMontante: gm - sol.cm,
      profundidadeJusante: gj - sol.cj,
      recobrimentoMontante: gm - sol.cm - D,
      recobrimentoJusante: gj - sol.cj - D,
      profundidadeValaMontante: gm - sol.cm + p.alturaBerco,
      profundidadeValaJusante: gj - sol.cj + p.alturaBerco,
      degrauMontante: sol.degrau,
      taxaLinearInicio: tx.inicio,
      taxaLinearFim: tx.fim,
      vazaoTrechoInicio: qTrIni,
      vazaoTrechoFim: qTrFim,
      vazaoPontualInicio: nm.vazaoPontualInicio,
      vazaoPontualFim: nm.vazaoPontualFim,
      vazaoMontanteInicio: qMontIni,
      vazaoMontanteFim: qMontFim,
      vazaoJusanteInicio: qJusIni,
      vazaoJusanteFim: qJusFim,
      vazaoProjetoInicio: qProjIni,
      vazaoProjetoFim: qProjFim,
      declividadeMinima: sol.iMin,
      declividadeMaxima: sol.iMax,
      laminaInicio: sol.lamIni?.yD ?? null,
      laminaFim: sol.lamFim?.yD ?? null,
      velocidadeInicio: sol.lamIni?.velocidade ?? null,
      velocidadeFim: sol.lamFim?.velocidade ?? null,
      tensaoTrativaInicio: sol.lamIni?.tensaoTrativa ?? null,
      velocidadeCritica: sol.lamFim?.velocidadeCritica ?? null,
      rugosidadeUsada: valorRugosidade(sol.rugFim),
    }
    res.set(t.id, r)
    resultados.push(r)
    verificar(t, r, sol, p, rec, profMax, obs)
    if (t.existente && !t.diametroFixo)
      obs.push({ nivel: 'aviso', trechoId: t.id, mensagem: `${nomeT(t)}: trecho existente sem diâmetro informado (foi dimensionado)` })
    if (montanteFixaUsada(t, nm) && chegadas.some((c) => c.cotaColetorJusante < sol.cm - EPS))
      obs.push({ nivel: 'erro', trechoId: t.id, mensagem: `${nomeT(t)}: a saída do PV ${nm.nome} ficou acima de um tubo que chega (verifique a cota de fundo)` })
  }

  const resNos = resultadosNos(rede, topo.saida, topo.chegadas, res, p, obs)
  const temErro = obs.some((o) => o.nivel === 'erro')
  return {
    status: temErro ? 'erro' : obs.length ? 'avisos' : 'ok',
    trechos: resultados,
    nos: resNos,
    observacoes: obs,
    extensaoTotal,
  }
}

function montanteFixaUsada(t: Trecho, nm: { cotaFundoFixa?: number | null }) {
  return t.cotaMontanteFixa != null || nm.cotaFundoFixa != null
}

function verificar(
  t: Trecho,
  r: ResultadoTrecho,
  sol: Tentativa,
  p: ParametrosCalculo,
  rec: number,
  profMax: number,
  obs: Observacao[],
) {
  const add = (nivel: 'erro' | 'aviso', m: string) => obs.push({ nivel, trechoId: t.id, mensagem: `${t.nome || t.id}: ${m}` })
  const f2 = (x: number) => x.toFixed(2).replace('.', ',')
  const f4 = (x: number) => x.toFixed(4).replace('.', ',')

  if (r.extensao > p.distanciaMaximaPV + EPS)
    add('aviso', `extensão ${f2(r.extensao)} m maior que a distância máxima entre PVs (${p.distanciaMaximaPV} m)`)
  if (!sol.lamFim) {
    add('erro', `vazão final excede a capacidade do tubo DN ${r.diametro} (conduto forçado)`)
    return
  }
  if (sol.lamFim.yD > p.laminaMaxima + EPS)
    add('erro', `lâmina final y/D = ${f2(sol.lamFim.yD)} acima do máximo ${p.laminaMaxima}`)
  if (sol.lamFim.velocidade > sol.lamFim.velocidadeCritica && sol.lamFim.yD > p.laminaMaximaAerada + EPS)
    add('erro', `velocidade final ${f2(sol.lamFim.velocidade)} m/s acima da crítica ${f2(sol.lamFim.velocidadeCritica)} m/s com y/D > ${p.laminaMaximaAerada}`)
  if (sol.lamFim.velocidade > p.velocidadeMaxima + EPS)
    add('aviso', `velocidade final ${f2(sol.lamFim.velocidade)} m/s acima da máxima (${p.velocidadeMaxima} m/s)`)
  if (sol.lamIni && sol.lamIni.tensaoTrativa < p.tensaoTrativaMinima - 1e-3)
    add('aviso', `tensão trativa ${f2(sol.lamIni.tensaoTrativa)} Pa abaixo da mínima (${p.tensaoTrativaMinima} Pa)`)
  if (r.declividade < p.declividadeMinimaConstrutiva - EPS)
    add('aviso', `declividade ${f4(r.declividade)} m/m abaixo da mínima construtiva`)
  if (r.declividade <= 0) add('erro', 'declividade nula ou negativa')
  if (Math.min(r.recobrimentoMontante, r.recobrimentoJusante) < rec - 1e-3)
    add('aviso', `recobrimento ${f2(Math.min(r.recobrimentoMontante, r.recobrimentoJusante))} m menor que o mínimo (${rec} m)`)
  const prof = Math.max(r.profundidadeMontante, r.profundidadeJusante)
  if (prof > profMax + EPS) add('aviso', `profundidade ${f2(prof)} m maior que a máxima (${profMax} m)`)
  if (t.diametroFixo && !sol.ok) add('aviso', `diâmetro fixado DN ${t.diametroFixo} não atende aos critérios`)
}

function resultadosNos(
  rede: Rede,
  saida: Map<string, Trecho[]>,
  chegadas: Map<string, Trecho[]>,
  res: Map<string, ResultadoTrecho>,
  p: ParametrosCalculo,
  obs: Observacao[],
): ResultadoNo[] {
  const out: ResultadoNo[] = []
  for (const n of rede.nos) {
    if (n.cotaTerreno == null) continue
    const rs = (saida.get(n.id) ?? []).map((t) => res.get(t.id)).filter(Boolean) as ResultadoTrecho[]
    const rc = (chegadas.get(n.id) ?? []).map((c) => res.get(c.id)).filter(Boolean) as ResultadoTrecho[]
    const cotas = [...rs.map((r) => r.cotaColetorMontante), ...rc.map((c) => c.cotaColetorJusante)]
    if (!cotas.length) continue
    // fundo fixado pelo usuário é o fundo da caixa, mesmo abaixo dos tubos
    if (n.cotaFundoFixa != null) cotas.push(n.cotaFundoFixa)
    const fundo = Math.min(...cotas)
    // degrau: diferença entre o tubo que chega e a saída (ou o fundo fixado, no PV final)
    const saidaMaisBaixa = rs.length ? Math.min(...rs.map((r) => r.cotaColetorMontante)) : (n.cotaFundoFixa ?? null)
    // limite do tubo de queda: tabela da CASAN pelo DN do tubo que chega, ou o degrau máximo único
    const limite = (dn: number) => (p.tuboQuedaCasan ? alturaTuboQueda(dn) : p.degrauMaximo)
    let queda = 0
    let limiteQueda = p.tuboQuedaCasan ? alturaTuboQueda(rc[0]?.diametro ?? rs[0]?.diametro ?? 150) : p.degrauMaximo
    let exigeTQ = false
    if (saidaMaisBaixa != null)
      for (const c of rc) {
        const q = c.cotaColetorJusante - saidaMaisBaixa
        const lim = limite(c.diametro)
        if (q > queda) {
          queda = q
          limiteQueda = lim
        }
        if (q >= lim - EPS) exigeTQ = true
      }
    let tipo = n.tipo || 'PV'
    if (exigeTQ) {
      tipo = 'TQ'
      const f = (v: number) => v.toFixed(2).replace('.', ',')
      obs.push({
        nivel: 'aviso',
        noId: n.id,
        mensagem: `Nó ${n.nome}: queda de ${f(queda)} m exige tubo de queda (${p.tuboQuedaCasan ? `altura mínima CASAN ${f(limiteQueda)} m` : `degrau máximo ${f(p.degrauMaximo)} m`})`,
      })
    } else if (!rc.length && tipo === 'PV' && p.pontaSecaTL) {
      tipo = 'TL' // ponta seca como terminal de limpeza (opção; no padrão CASAN é PV Tipo 01)
    }
    const todos = [...rs, ...rc]
    if (n.existente && n.cotaFundoFixa == null)
      obs.push({ nivel: 'aviso', noId: n.id, mensagem: `PV ${n.nome} existente sem cota de fundo informada: a cota foi calculada; informe a cota medida` })
    const prof = n.cotaTerreno - fundo
    const dnSaida = Math.max(0, ...(rs.length ? rs : rc).map((r) => r.diametro))
    out.push({
      noId: n.id,
      cotaTerreno: n.cotaTerreno,
      cotaFundo: fundo,
      profundidade: n.cotaTerreno - fundo,
      quedaMaxima: queda,
      tipoSugerido: tipo,
      existente: !!n.existente || (todos.length > 0 && todos.every((r) => r.existente)),
      limiteQueda,
      detalhe: tipo === 'PV' || tipo === 'TQ' ? detalharPV(prof, dnSaida, !rc.length) : undefined,
    })
  }
  return out
}
