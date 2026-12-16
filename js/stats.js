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
