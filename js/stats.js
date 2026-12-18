// Lectura del historial y cálculo de estadísticas del LOTO.
// Funciones puras: no tocan el DOM, así se pueden reutilizar (por ejemplo,
// para comprobar si una jugada ya salió).

export const MAX_NUMERO = 41;
export const NUMEROS_POR_SORTEO = 6;

/** Separa un CSV simple (con comillas) en filas de celdas. */
export function parseCsv(texto) {
  const filas = [];
  let fila = [];
  let celda = '';
  let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') enComillas = false;
      else celda += c;
    } else if (c === '"') enComillas = true;
    else if (c === ',') { fila.push(celda); celda = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda); filas.push(fila); fila = []; celda = '';
    } else celda += c;
  }
  if (celda !== '' || fila.length) { fila.push(celda); filas.push(fila); }
  return filas.filter(f => f.some(v => v.trim() !== ''));
}

/** Acepta dd-mm-yyyy, dd/mm/yyyy o yyyy-mm-dd. Devuelve Date (local) o null. */
export function parseFecha(txt) {
  const s = String(txt || '').trim();
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  return null;
}

/**
 * Convierte el CSV de la hoja (SORTEO | FECHA | LOTO | COMODIN) en sorteos.
 * Ignora filas incompletas o con números fuera de rango.
 */
export function parseSorteos(texto) {
  const filas = parseCsv(texto);
  if (!filas.length) return [];
  const cab = filas[0].map(h => h.trim().toUpperCase());
  const iS = cab.indexOf('SORTEO'), iF = cab.indexOf('FECHA');
  const iL = cab.indexOf('LOTO'), iC = cab.indexOf('COMODIN');
  if ([iS, iF, iL].some(i => i < 0)) throw new Error('Encabezados no reconocidos');
  const valido = n => Number.isInteger(n) && n >= 1 && n <= MAX_NUMERO;
  const sorteos = [];
  for (const f of filas.slice(1)) {
    const sorteo = parseInt(f[iS], 10);
    const numeros = String(f[iL] || '').split(/[,;\s]+/).filter(Boolean).map(Number).sort((a, b) => a - b);
    const comodin = iC >= 0 ? parseInt(f[iC], 10) : NaN;
    if (!Number.isInteger(sorteo) || numeros.length !== NUMEROS_POR_SORTEO || !numeros.every(valido)) continue;
    if (new Set(numeros).size !== NUMEROS_POR_SORTEO) continue;
    sorteos.push({ sorteo, fecha: parseFecha(f[iF]), numeros, comodin: valido(comodin) ? comodin : null });
  }
  sorteos.sort((a, b) => a.sorteo - b.sorteo);
  return sorteos;
}

/** Estadísticas por número (1..41) para una lista ordenada de sorteos. */
export function estadisticasPorNumero(sorteos, campo = 'numeros') {
  const total = sorteos.length;
  const res = [];
  for (let n = 1; n <= MAX_NUMERO; n++) {
    res.push({ numero: n, veces: 0, ultimoIdx: -1, maxAusencia: 0, _prev: -1 });
  }
  sorteos.forEach((s, idx) => {
    const lista = campo === 'comodin' ? (s.comodin ? [s.comodin] : []) : s.numeros;
    for (const n of lista) {
      const r = res[n - 1];
      r.veces++;
      r.maxAusencia = Math.max(r.maxAusencia, idx - r._prev - 1);
      r._prev = idx;
      r.ultimoIdx = idx;
    }
  });
  const porSorteo = campo === 'comodin' ? 1 : NUMEROS_POR_SORTEO;
  const esperado = total * porSorteo / MAX_NUMERO;
  return res.map(r => {
    const atraso = r.ultimoIdx < 0 ? total : total - 1 - r.ultimoIdx;
    return {
      numero: r.numero,
      veces: r.veces,
      porcentaje: total ? r.veces / total * 100 : 0,
      desvio: r.veces - esperado,
      ultimo: r.ultimoIdx >= 0 ? sorteos[r.ultimoIdx] : null,
      atraso,
      maxAusencia: Math.max(r.maxAusencia, atraso),
    };
  });
}

function combinaciones(arr, k, inicio = 0, actual = [], salida = []) {
  if (actual.length === k) { salida.push(actual.slice()); return salida; }
  for (let i = inicio; i < arr.length; i++) {
    actual.push(arr[i]);
    combinaciones(arr, k, i + 1, actual, salida);
    actual.pop();
  }
  return salida;
}

/** Grupos de k números que más veces han salido juntos. */
export function gruposFrecuentes(sorteos, k, top = 10) {
  const cuenta = new Map();
  for (const s of sorteos) {
    for (const c of combinaciones(s.numeros, k)) {
      const clave = c.join('-');
      const e = cuenta.get(clave);
      if (e) { e.veces++; e.ultimo = s; } else cuenta.set(clave, { numeros: c, veces: 1, ultimo: s });
    }
  }
  return [...cuenta.values()]
    .sort((a, b) => b.veces - a.veces || b.ultimo.sorteo - a.ultimo.sorteo)
    .slice(0, top);
}

/** Combinaciones completas de 6 que salieron más de una vez. */
export function combinacionesRepetidas(sorteos) {
  const mapa = new Map();
  for (const s of sorteos) {
    const clave = s.numeros.join('-');
    if (!mapa.has(clave)) mapa.set(clave, []);
    mapa.get(clave).push(s);
  }
  return [...mapa.values()].filter(l => l.length > 1);
}

/** Cuántos números de cada sorteo ya habían salido en el sorteo anterior. */
export function repetidosDelAnterior(sorteos) {
  const dist = new Array(NUMEROS_POR_SORTEO + 1).fill(0);
  for (let i = 1; i < sorteos.length; i++) {
    const prev = new Set(sorteos[i - 1].numeros);
    dist[sorteos[i].numeros.filter(n => prev.has(n)).length]++;
  }
  const comparados = Math.max(sorteos.length - 1, 0);
  const promedio = comparados ? dist.reduce((a, v, k) => a + v * k, 0) / comparados : 0;
  return { dist, comparados, promedio };
}

/**
 * Busca una jugada en el historial: devuelve cada sorteo con cuántos aciertos tuvo.
 * Base para la futura función "¿ya salió mi jugada?".
 */
export function buscarJugada(sorteos, jugada, minimoAciertos = NUMEROS_POR_SORTEO) {
  const set = new Set(jugada);
  return sorteos
    .map(s => ({ sorteo: s, aciertos: s.numeros.filter(n => set.has(n)).length }))
    .filter(r => r.aciertos >= minimoAciertos);
}

/** Combinaciones posibles de k números entre 1..n (C(n, k)). */
export function combinacionesPosibles(n = MAX_NUMERO, k = NUMEROS_POR_SORTEO) {
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}

/** Combinaciones distintas que ya han salido. */
export function combinacionesUnicas(sorteos) {
  return new Set(sorteos.map(s => s.numeros.join('-'))).size;
}

/**
 * Sorteos por semana según las fechas del último período (por defecto, el último año).
 */
export function ritmoSorteos(sorteos, dias = 365) {
  const conFecha = sorteos.filter(s => s.fecha);
  if (conFecha.length < 2) return { porSemana: 0, desde: null, hasta: null, cantidad: 0 };
  const hasta = conFecha[conFecha.length - 1].fecha;
  const limite = new Date(hasta.getTime() - dias * 86400000);
  const recientes = conFecha.filter(s => s.fecha > limite);
  return { porSemana: recientes.length / dias * 7, desde: limite, hasta, cantidad: recientes.length };
}

/**
 * Igual que buscarJugada, pero el comodín también cuenta como acierto.
 * Devuelve cada sorteo con los aciertos en los 6 números, si acertó el comodín y el total.
 */
export function buscarJugadaConComodin(sorteos, jugada) {
  const set = new Set(jugada);
  return sorteos.map(s => {
    const aciertos = s.numeros.filter(n => set.has(n)).length;
    const comodin = s.comodin != null && set.has(s.comodin) && !s.numeros.includes(s.comodin);
    return { sorteo: s, aciertos, comodin, total: aciertos + (comodin ? 1 : 0) };
  });
}

// ---------- Matemática: probabilidades teóricas ----------

/** Coeficiente binomial C(n, k). */
export function binomial(n, k) {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}

/**
 * Probabilidad (hipergeométrica) de acertar exactamente k de los 6 números
 * con una jugada: C(6,k)·C(35,6−k) / C(41,6). Devuelve un arreglo [P(0)..P(6)].
 * Sirve también para "cuántos números repite un sorteo del anterior".
 */
export function probabilidadAciertos(n = MAX_NUMERO, k = NUMEROS_POR_SORTEO) {
  const total = binomial(n, k);
  return Array.from({ length: k + 1 }, (_, a) => binomial(k, a) * binomial(n - k, k - a) / total);
}

/**
 * Igual que probabilidadAciertos, pero sumando el comodín como acierto
 * (el comodín sale de las 35 bolas que quedan, así que si acertaste a números,
 * la probabilidad de que el comodín sea uno de los tuyos es (6−a)/35).
 */
export function probabilidadAciertosConComodin(n = MAX_NUMERO, k = NUMEROS_POR_SORTEO) {
  const p = probabilidadAciertos(n, k);
  const quedan = n - k;
  const res = new Array(k + 1).fill(0);
  p.forEach((pa, a) => {
    const pc = (k - a) / quedan;
    res[a] += pa * (1 - pc);
    if (a + 1 <= k) res[a + 1] += pa * pc;
  });
  return res;
}

/** Logaritmo de la función gamma (aproximación de Lanczos). */
export function lnGamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const c of g) s += c / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}

/** Gamma incompleta regularizada superior Q(a, x). */
export function gammaQ(a, x) {
  if (x <= 0) return 1;
  const lg = lnGamma(a);
  if (x < a + 1) {
    let sum = 1 / a, del = sum, ap = a;
    for (let i = 0; i < 500; i++) {
      del *= x / ++ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lg);
  }
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lg) * h;
}

/** Densidad de la distribución χ² con gl grados de libertad. */
export function densidadChi2(x, gl) {
  if (x <= 0) return 0;
  const k = gl / 2;
  return Math.exp((k - 1) * Math.log(x) - x / 2 - k * Math.log(2) - lnGamma(k));
}

/**
 * Prueba χ² de que todos los números salen con la misma probabilidad.
 * porSorteo = 6 (números principales) o 1 (comodín). Como en cada sorteo
 * salen 6 números distintos, el χ² clásico se corrige por (n−1)/(n−porSorteo)
 * para que siga una χ² con n−1 grados de libertad.
 */
export function pruebaUniformidad(veces, sorteos, porSorteo = NUMEROS_POR_SORTEO, n = MAX_NUMERO) {
  const esperado = sorteos * porSorteo / n;
  if (!esperado) return null;
  const clasico = veces.reduce((a, v) => a + (v - esperado) ** 2 / esperado, 0);
  const gl = n - 1;
  const chi2 = clasico * gl / (n - porSorteo);
  return { chi2, gl, p: gammaQ(gl / 2, chi2 / 2), esperado,
    sigma: Math.sqrt(sorteos * (porSorteo / n) * (1 - porSorteo / n)) };
}
