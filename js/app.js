import {
  MAX_NUMERO, NUMEROS_POR_SORTEO, parseSorteos, estadisticasPorNumero,
  gruposFrecuentes, combinacionesRepetidas, repetidosDelAnterior, buscarJugada, buscarJugadaConComodin,
  combinacionesPosibles, combinacionesUnicas, ritmoSorteos,
  probabilidadAciertos, probabilidadAciertosConComodin, pruebaUniformidad, densidadChi2,
} from './stats.js';
import { crearBombo, jugadaAlAzar } from './bombo.js';

const movimientoReducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Hoja "resultados-loto", pestaña "LOTO". Si la hoja está compartida como
// "Cualquier persona con el enlace puede ver", la página lee los sorteos nuevos
// directamente. Si no, usa la copia guardada en data/historial.csv.
const SHEET_ID = '1cou04qMl5XRaMZ3cD8JU7bfh77ZvWbEzJUDPx1-AjVE';
const SHEET_TAB = 'LOTO';
const URL_HOJA = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SHEET_TAB)}&headers=1`;
const URL_LOCAL = 'data/historial.csv';

const $ = sel => document.querySelector(sel);
const fmtFecha = d => d ? d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const fmtNum = (n, dec = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtUnoEn = p => p > 0 ? `1 en ${fmtNum(1 / p, 1 / p < 10 ? 1 : 0)}` : '—';

/** Anima un número desde su valor actual hasta el nuevo. */
function contar(el, valor, dec = 0, ms = 700) {
  const desde = Number(el.dataset.valor || 0);
  el.dataset.valor = valor;
  if (movimientoReducido() || desde === valor) { el.textContent = fmtNum(valor, dec); return; }
  const t0 = performance.now();
  const tick = t => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmtNum(desde + (valor - desde) * e, dec);
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Filas de una distribución (0..6 de 6) con una marca de lo esperado por la teoría.
 * valores[k] = sorteos observados; probs[k] = probabilidad teórica.
 */
function filasDistribucion(valores, probs, total, { etiqueta = k => `${k} de 6`, clase = '', ocultarVacias = false } = {}) {
  const esperados = probs.map(p => p * total);
  const max = Math.max(1, ...valores, ...esperados);
  return valores.map((v, k) => ({ v, k })).reverse().map(({ v, k }) => {
    if (ocultarVacias && k > 4 && v === 0) return '';
    const pct = total ? v / total * 100 : 0;
    const e = esperados[k];
    return `<div class="dist-fila"><span class="dist-k">${etiqueta(k)}</span>` +
      `<span class="dist-barra ${clase}"><span style="width:${v / max * 100}%"></span>` +
      `<i class="dist-esperado" style="left:${e / max * 100}%" title="Esperado por azar: ${fmtNum(e, e < 10 ? 1 : 0)}"></i></span>` +
      `<span class="dist-v">${fmtNum(v)} <small>(${fmtNum(pct, 1)}%)</small></span></div>`;
  }).join('');
}
const estado = {
  todos: [],
  periodo: 'todo',
  modo: 'numeros',      // 'numeros' | 'comodin'
  orden: { campo: 'numero', asc: true },
  stats: [],
  jugada: null,         // [n1..n6] ordenados, o null
};

async function cargarTexto(url, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(t); }
}

async function cargarSorteos() {
  let local = [];
  try { local = parseSorteos(await cargarTexto(URL_LOCAL)); } catch (e) { console.warn('Copia local no disponible', e); }
  try {
    const vivo = parseSorteos(await cargarTexto(URL_HOJA));
    if (vivo.length && vivo.length >= local.length) return { sorteos: vivo, fuente: 'hoja' };
  } catch (e) { console.info('Hoja de Google no accesible, se usa la copia guardada.', e); }
  return { sorteos: local, fuente: 'local' };
}

function sorteosDelPeriodo() {
  const p = estado.periodo;
  if (p === 'todo') return estado.todos;
  if (p.startsWith('ult-')) return estado.todos.slice(-Number(p.slice(4)));
  if (p.startsWith('anio-')) {
    const a = Number(p.slice(5));
    return estado.todos.filter(s => s.fecha && s.fecha.getFullYear() === a);
  }
  return estado.todos;
}

function bola(n, extra = '') {
  return `<span class="bola ${extra}">${n}</span>`;
}

function llenarPeriodos() {
  const sel = $('#periodo');
  const anios = [...new Set(estado.todos.filter(s => s.fecha).map(s => s.fecha.getFullYear()))].sort((a, b) => b - a);
  const ops = [['todo', 'Todo el historial'], ['ult-500', 'Últimos 500 sorteos'], ['ult-200', 'Últimos 200 sorteos'],
    ['ult-100', 'Últimos 100 sorteos'], ['ult-50', 'Últimos 50 sorteos'], ...anios.map(a => [`anio-${a}`, `Año ${a}`])];
  sel.innerHTML = ops.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  sel.value = estado.periodo;
}

function renderResumen(sorteos) {
  const ult = sorteos[sorteos.length - 1];
  const prim = sorteos[0];
  const rep = repetidosDelAnterior(sorteos);
  contar($('#kpi-sorteos'), sorteos.length);
  $('#kpi-rango').textContent = prim ? `N° ${prim.sorteo} al ${ult.sorteo}` : '—';
  $('#kpi-fechas').textContent = prim ? `${fmtFecha(prim.fecha)} – ${fmtFecha(ult.fecha)}` : '';
  $('#kpi-ultimo').innerHTML = ult
    ? ult.numeros.map(n => bola(n, 'chica')).join('') + (ult.comodin ? bola(ult.comodin, 'chica comodin') : '')
    : '—';
  $('#kpi-ultimo-sub').textContent = ult ? `Sorteo ${ult.sorteo} · ${fmtFecha(ult.fecha)}` : '';
  contar($('#kpi-repite'), rep.promedio, 2);
}

// ---------- Gráfico de barras (SVG) ----------
function renderGrafico(stats, sorteos) {
  const cont = $('#grafico');
  const W = 960, H = 320, m = { t: 16, r: 12, b: 34, l: 40 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const porSorteo = estado.modo === 'comodin' ? 1 : NUMEROS_POR_SORTEO;
  const esperado = sorteos.length * porSorteo / MAX_NUMERO;
  const maxV = Math.max(1, esperado + 1.96 * Math.sqrt(sorteos.length * porSorteo / MAX_NUMERO), ...stats.map(s => s.veces));
  const paso = maxV <= 10 ? 2 : maxV <= 25 ? 5 : maxV <= 60 ? 10 : maxV <= 120 ? 20 : maxV <= 250 ? 50 : 100;
  const tope = Math.ceil(maxV / paso) * paso;
  const y = v => m.t + ih - v / tope * ih;
  const bw = iw / MAX_NUMERO;
  const gap = 2;
  const top5 = new Set([...stats].sort((a, b) => b.veces - a.veces).slice(0, 5).map(s => s.numero));
  const sigma = Math.sqrt(sorteos.length * (porSorteo / MAX_NUMERO) * (1 - porSorteo / MAX_NUMERO));
  const bandaAlta = esperado + 1.96 * sigma, bandaBaja = Math.max(0, esperado - 1.96 * sigma);

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Veces que salió cada número del 1 al ${MAX_NUMERO}">`;
  for (let v = 0; v <= tope; v += paso) {
    svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    svg += `<text class="eje" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  stats.forEach((s, i) => {
    const x = m.l + i * bw + gap / 2;
    const h = Math.max(0, y(0) - y(s.veces));
    const w = bw - gap;
    const r = Math.min(4, w / 2, h);
    const yy = y(s.veces);
    // barra con extremo superior redondeado, anclada a la base
    const d = h > 0
      ? `M${x},${y(0)} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${y(0)} Z`
      : '';
    const elegida = estado.jugada && estado.jugada.includes(s.numero);
    svg += `<g class="barra${top5.has(s.numero) ? ' destacada' : ''}${elegida ? ' elegida' : ''}" data-i="${i}" style="--i:${i}">`;
    svg += `<rect class="hit" x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${ih}"/>`;
    if (d) svg += `<path d="${d}"/>`;
    if (elegida) svg += `<circle class="marca-elegida" cx="${x + w / 2}" cy="${H - m.b + 12}" r="10"/>`;
    svg += `<text class="eje" x="${x + w / 2}" y="${H - m.b + 16}" text-anchor="middle">${s.numero}</text>`;
    svg += `</g>`;
  });
  if (sorteos.length) {
    svg += `<rect class="banda" x="${m.l}" y="${y(bandaAlta)}" width="${iw}" height="${y(bandaBaja) - y(bandaAlta)}"/>`;
    svg += `<line class="banda-borde" x1="${m.l}" x2="${W - m.r}" y1="${y(bandaAlta)}" y2="${y(bandaAlta)}"/>`;
    svg += `<line class="banda-borde" x1="${m.l}" x2="${W - m.r}" y1="${y(bandaBaja)}" y2="${y(bandaBaja)}"/>`;
  }
  svg += `<line class="esperado" x1="${m.l}" x2="${W - m.r}" y1="${y(esperado)}" y2="${y(esperado)}"/>`;
  svg += `</svg><div class="tooltip" hidden></div>`;
  svg += `<p class="leyenda"><span><span class="muestra-linea"></span>Promedio esperado: ${fmtNum(esperado, 1)} veces por número</span>` +
    `<span><span class="muestra-banda"></span>Rango normal del azar: ${fmtNum(bandaBaja, 0)} a ${fmtNum(bandaAlta, 0)}</span>` +
    (estado.jugada ? `<span><span class="muestra-elegida"></span>Tus números</span>` : '') + `</p>`;
  cont.innerHTML = svg;
  cont.classList.toggle('comodin', estado.modo === 'comodin');
  const firma = `${estado.periodo}|${estado.modo}`;
  cont.classList.toggle('anima', cont.dataset.firma !== firma && !movimientoReducido());
  cont.dataset.firma = firma;

  const tip = cont.querySelector('.tooltip');
  cont.querySelectorAll('.barra').forEach(g => {
    const s = stats[Number(g.dataset.i)];
    const mostrar = () => {
      cont.querySelectorAll('.barra.activa').forEach(b => b.classList.remove('activa'));
      g.classList.add('activa');
      tip.innerHTML = `<strong>Número ${s.numero}</strong><br>${fmtNum(s.veces)} veces (${fmtNum(s.porcentaje, 1)}% de los sorteos)<br>` +
        `Último: ${s.ultimo ? `sorteo ${s.ultimo.sorteo}, ${fmtFecha(s.ultimo.fecha)}` : 'nunca en este período'}<br>` +
        `Sorteos sin salir: ${fmtNum(s.atraso)}<br>` +
        `<span class="z">z = ${sigma ? (s.desvio >= 0 ? '+' : '−') + fmtNum(Math.abs(s.desvio / sigma), 2) : '—'}</span> <small>desviaciones del promedio</small>`;
      tip.hidden = false;
      const rc = cont.getBoundingClientRect();
      const rb = g.querySelector('.hit').getBoundingClientRect();
      const left = cont.scrollLeft + Math.min(Math.max(rb.left - rc.left + rb.width / 2, 110), rc.width - 110);
      tip.style.left = `${left}px`;
      tip.style.top = `8px`;
    };
    g.addEventListener('mouseenter', mostrar);
    g.addEventListener('click', mostrar);
  });
  cont.addEventListener('mouseleave', () => {
    tip.hidden = true;
    cont.querySelectorAll('.barra.activa').forEach(b => b.classList.remove('activa'));
  });
}

function renderDestacados(stats) {
  const lista = (arr, fn) => arr.map(s => `<li>${bola(s.numero, estado.modo === 'comodin' ? 'comodin' : '')}<span>${fn(s)}</span></li>`).join('');
  const porVeces = [...stats].sort((a, b) => b.veces - a.veces || a.numero - b.numero);
  const porAtraso = [...stats].sort((a, b) => b.atraso - a.atraso || a.numero - b.numero);
  $('#mas-frecuentes').innerHTML = lista(porVeces.slice(0, 6), s => `${fmtNum(s.veces)} veces`);
  $('#menos-frecuentes').innerHTML = lista(porVeces.slice(-6).reverse(), s => `${fmtNum(s.veces)} veces`);
  $('#mas-atrasados').innerHTML = lista(porAtraso.slice(0, 6), s => `${fmtNum(s.atraso)} sorteos sin salir`);
}

const COLUMNAS = [
  ['numero', 'Número'], ['veces', 'Veces'], ['porcentaje', '% de sorteos'], ['desvio', 'Vs. promedio'],
  ['ultimo', 'Última vez'], ['atraso', 'Sorteos sin salir'], ['maxAusencia', 'Mayor ausencia'],
];

function renderTabla(stats) {
  const { campo, asc } = estado.orden;
  const val = s => campo === 'ultimo' ? (s.ultimo ? s.ultimo.sorteo : -1) : s[campo];
  const filas = [...stats].sort((a, b) => (val(a) - val(b)) * (asc ? 1 : -1) || a.numero - b.numero);
  $('#tabla thead').innerHTML = '<tr>' + COLUMNAS.map(([k, t]) => {
    const activo = k === campo;
    const aria = activo ? (asc ? 'ascending' : 'descending') : 'none';
    return `<th aria-sort="${aria}"><button data-campo="${k}">${t}${activo ? (asc ? ' ▲' : ' ▼') : ''}</button></th>`;
  }).join('') + '</tr>';
  $('#tabla tbody').innerHTML = filas.map(s => `<tr>
    <td>${bola(s.numero, 'chica' + (estado.modo === 'comodin' ? ' comodin' : ''))}</td>
    <td>${fmtNum(s.veces)}</td>
    <td>${fmtNum(s.porcentaje, 1)}%</td>
    <td class="${Math.abs(s.desvio) < 0.05 ? '' : s.desvio > 0 ? 'pos' : 'neg'}">${Math.abs(s.desvio) < 0.05 ? '' : s.desvio > 0 ? '+' : '−'}${fmtNum(Math.abs(s.desvio), 1)}</td>
    <td>${s.ultimo ? `${fmtFecha(s.ultimo.fecha)} <small>(N° ${s.ultimo.sorteo})</small>` : '—'}</td>
    <td>${fmtNum(s.atraso)}</td>
    <td>${fmtNum(s.maxAusencia)}</td>
  </tr>`).join('');
  $('#tabla thead').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const c = b.dataset.campo;
    estado.orden = { campo: c, asc: estado.orden.campo === c ? !estado.orden.asc : c === 'numero' };
    renderTabla(estado.stats);
  }));
}

function renderGrupos(sorteos) {
  const fila = g => `<li><span class="bolas">${g.numeros.map(n => bola(n, 'chica')).join('')}</span>` +
    `<span>${fmtNum(g.veces)} veces <small>· última: ${fmtFecha(g.ultimo.fecha)}</small></span></li>`;
  $('#pares').innerHTML = gruposFrecuentes(sorteos, 2, 10).map(fila).join('');
  $('#trios').innerHTML = gruposFrecuentes(sorteos, 3, 10).map(fila).join('');
}

function renderRepeticion(sorteos) {
  const rep = repetidosDelAnterior(sorteos);
  $('#dist-repetidos').innerHTML = filasDistribucion(rep.dist, probabilidadAciertos(), rep.comparados,
    { etiqueta: k => `${k} ${k === 1 ? 'número' : 'números'}`, ocultarVacias: true }) +
    `<p class="leyenda-dist"><i></i>Lo esperado por azar (distribución hipergeométrica)</p>`;
  const reps = combinacionesRepetidas(sorteos);
  $('#combos-repetidas').innerHTML = reps.length
    ? `Estas combinaciones completas salieron más de una vez: ` + reps.map(l =>
      `<span class="bolas">${l[0].numeros.map(n => bola(n, 'chica')).join('')}</span> (sorteos ${l.map(s => s.sorteo).join(', ')})`).join('; ')
    : `En ${fmtNum(sorteos.length)} sorteos <strong>ninguna combinación de 6 números se ha repetido</strong>.`;
}

// ---------- Combinaciones posibles (torta) ----------
function renderPosibilidades() {
  const sorteos = estado.todos;
  const total = combinacionesPosibles();
  const salieron = combinacionesUnicas(sorteos);
  const faltan = total - salieron;
  const pctSalio = salieron / total * 100;
  contar($('#pos-total'), total, 0, 1200);
  contar($('#pos-salieron'), salieron, 0, 1200);
  $('#pos-salieron-pct').textContent = `${fmtNum(pctSalio, 3)}% del total`;
  contar($('#pos-faltan'), faltan, 0, 1200);
  $('#pos-faltan-pct').textContent = `${fmtNum(100 - pctSalio, 3)}% del total`;

  // Torta (dona). La porción que salió es tan pequeña que se marca con una flecha.
  const S = 240, c = S / 2, r = 92, grosor = 44;
  const ang = pctSalio / 100 * 2 * Math.PI;
  const punto = a => [c + r * Math.sin(a), c - r * Math.cos(a)];
  const [x1, y1] = punto(0), [x2, y2] = punto(ang);
  const svg = `<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="De ${fmtNum(total)} combinaciones posibles han salido ${fmtNum(salieron)} (${fmtNum(pctSalio, 6)}%) y faltan ${fmtNum(faltan)}">
    <g class="torta-giro"><circle class="torta-falta" cx="${c}" cy="${c}" r="${r}" stroke-width="${grosor}"/></g>
    <path class="torta-salio" d="M${x1},${y1} A${r},${r} 0 ${ang > Math.PI ? 1 : 0} 1 ${x2},${y2}" stroke-width="${grosor}"/>
    <line class="torta-marca" x1="${c}" y1="${c - r - grosor / 2 - 2}" x2="${c}" y2="${c - r + grosor / 2 + 2}"/>
    <text class="torta-centro" x="${c}" y="${c - 4}" text-anchor="middle">${fmtNum(pctSalio, 6)}%</text>
    <text class="torta-centro-sub" x="${c}" y="${c + 16}" text-anchor="middle">ya salió</text>
  </svg>
  <p class="torta-nota">La porción que ya salió (marcada arriba en dorado) es tan pequeña que casi no se ve: es más o menos 1 de cada ${fmtNum(Math.round(total / salieron))} combinaciones.</p>`;
  $('#torta').innerHTML = svg;

  // Cuándo se acabarían si ningún sorteo se repitiera.
  const ritmo = ritmoSorteos(sorteos, 365);
  const cont = $('#fin-posibilidades');
  if (!ritmo.porSemana) { cont.innerHTML = ''; return; }
  const porAnio = ritmo.porSemana * 365.25 / 7;
  const anios = faltan / porAnio;
  const fin = new Date(ritmo.hasta.getTime() + faltan / ritmo.porSemana * 7 * 86400000);
  const aniosSemanal = faltan / (365.25 / 7);
  const finSemanal = ritmo.hasta.getFullYear() + aniosSemanal;
  cont.innerHTML = `
    <h3>¿Cuándo se acabarían las combinaciones?</h3>
    <p>En el último año hubo <strong>${fmtNum(ritmo.cantidad)} sorteos</strong>, unos <strong>${fmtNum(ritmo.porSemana, 1)} por semana</strong>.
      Si siguiera ese ritmo y <strong>ninguna combinación se repitiera</strong>, las ${fmtNum(faltan)} que faltan se acabarían en:</p>
    <div class="fin-cifras">
      <div class="kpi-mini"><span class="kpi-valor">${fmtNum(Math.round(anios))}</span><span class="kpi-sub">años más</span></div>
      <div class="kpi-mini"><span class="kpi-valor">año ${fmtNum(fin.getFullYear())}</span><span class="kpi-sub">fecha estimada: ${fmtFecha(fin)}</span></div>
    </div>
    <p class="nota">Con un solo sorteo por semana serían ${fmtNum(Math.round(aniosSemanal))} años (hacia el año ${fmtNum(Math.round(finSemanal))}).
      En la realidad los sorteos son al azar y una combinación puede repetirse, así que es solo una referencia del tamaño del número.</p>`;
}

// ---------- Revisa tu jugada ----------
const camposJugada = () => [...document.querySelectorAll('.campos-jugada input')];

/** Lee los campos y devuelve { jugada } o { error }. */
function leerJugada() {
  const textos = camposJugada().map(i => i.value.trim()).filter(Boolean);
  const nums = textos.flatMap(t => t.split(/[^0-9]+/).filter(Boolean)).map(Number);
  if (nums.length !== NUMEROS_POR_SORTEO) return { error: `Ingresa exactamente ${NUMEROS_POR_SORTEO} números (llevas ${nums.length}).` };
  const fuera = nums.filter(n => n < 1 || n > MAX_NUMERO);
  if (fuera.length) return { error: `Los números deben ir del 1 al ${MAX_NUMERO}. Revisa: ${fuera.join(', ')}.` };
  const rep = nums.filter((n, i) => nums.indexOf(n) !== i);
  if (rep.length) return { error: `No se pueden repetir números. Repetido: ${[...new Set(rep)].join(', ')}.` };
  return { jugada: [...nums].sort((a, b) => a - b) };
}

function escribirJugada(jugada) {
  camposJugada().forEach((inp, i) => { inp.value = jugada ? String(jugada[i]) : ''; });
}

function guardarJugadaEnUrl() {
  const url = new URL(location.href);
  if (estado.jugada) url.searchParams.set('jugada', estado.jugada.join('-'));
  else url.searchParams.delete('jugada');
  history.replaceState(null, '', url);
}

function renderJugada(sorteos) {
  const cont = $('#resultado-jugada');
  if (!estado.jugada) { cont.innerHTML = ''; return; }
  const jugada = estado.jugada;
  const elegidos = new Set(jugada);
  const stats = estadisticasPorNumero(sorteos, 'numeros');
  const ranking = [...stats].sort((a, b) => b.veces - a.veces || a.numero - b.numero).map(s => s.numero);
  const coincidencias = buscarJugada(sorteos, jugada, 1);
  const porAciertos = new Array(NUMEROS_POR_SORTEO + 1).fill(0);
  coincidencias.forEach(r => porAciertos[r.aciertos]++);
  porAciertos[0] = sorteos.length - coincidencias.length;
  const exactas = coincidencias.filter(r => r.aciertos === NUMEROS_POR_SORTEO);
  const maxAciertos = coincidencias.reduce((m, r) => Math.max(m, r.aciertos), 0);
  const mejores = coincidencias.filter(r => r.aciertos === maxAciertos)
    .sort((a, b) => b.sorteo.sorteo - a.sorteo.sorteo);
  const sumaVeces = jugada.reduce((a, n) => a + stats[n - 1].veces, 0);
  const promedioVeces = sumaVeces / NUMEROS_POR_SORTEO;
  const esperado = sorteos.length * NUMEROS_POR_SORTEO / MAX_NUMERO;

  const veredicto = exactas.length
    ? `<div class="veredicto si"><strong>¡Esta combinación ya salió!</strong> ${exactas.map(r => `Sorteo ${r.sorteo.sorteo} del ${fmtFecha(r.sorteo.fecha)}`).join('; ')}.</div>`
    : `<div class="veredicto no"><strong>Esta combinación nunca ha salido</strong> en los ${fmtNum(sorteos.length)} sorteos revisados.` +
      (maxAciertos ? ` Lo más cerca fue <strong>${maxAciertos} de 6</strong>.` : '') + `</div>`;

  const filas = jugada.map(n => {
    const s = stats[n - 1];
    const pos = ranking.indexOf(n) + 1;
    return `<tr>
      <td>${bola(n, 'chica')}</td>
      <td>${fmtNum(s.veces)}</td>
      <td>${fmtNum(s.porcentaje, 1)}%</td>
      <td class="${Math.abs(s.desvio) < 0.05 ? '' : s.desvio > 0 ? 'pos' : 'neg'}">${Math.abs(s.desvio) < 0.05 ? '' : s.desvio > 0 ? '+' : '−'}${fmtNum(Math.abs(s.desvio), 1)}</td>
      <td>${pos}° de ${MAX_NUMERO}</td>
      <td>${s.ultimo ? `${fmtFecha(s.ultimo.fecha)} <small>(N° ${s.ultimo.sorteo})</small>` : '—'}</td>
      <td>${fmtNum(s.atraso)}</td>
    </tr>`;
  }).join('');

  const dist = filasDistribucion(porAciertos, probabilidadAciertos(), sorteos.length) +
    `<p class="leyenda-dist"><i></i>Lo esperado por azar</p>`;

  const listaMejores = mejores.slice(0, 10).map(r =>
    `<li><span class="bolas">${r.sorteo.numeros.map(n => bola(n, 'chica' + (elegidos.has(n) ? '' : ' apagada'))).join('')}</span>` +
    `<span>Sorteo ${r.sorteo.sorteo} <small>· ${fmtFecha(r.sorteo.fecha)}</small></span></li>`).join('');

  cont.innerHTML = `
    ${veredicto}
    <p class="resumen-jugada">Tus números han salido en promedio <strong>${fmtNum(promedioVeces, 1)} veces</strong> cada uno
      (lo esperado si todos salieran igual es ${fmtNum(esperado, 1)}).</p>
    <div class="tabla-scroll">
      <table class="tabla-jugada">
        <thead><tr><th>Número</th><th>Veces</th><th>% de sorteos</th><th>Vs. promedio</th><th>Ranking</th><th>Última vez</th><th>Sorteos sin salir</th></tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>
    ${seccionComodin(sorteos, jugada)}
    <div class="dos">
      <div>
        <h3>¿Cuántos de tus números salieron juntos?</h3>
        <p class="nota">Cantidad de sorteos según cuántos de tus 6 números acertaron.</p>
        <div class="dist">${dist}</div>
      </div>
      <div>
        <h3>Sorteos más parecidos <small>(${maxAciertos} de 6${mejores.length > 10 ? `, ${fmtNum(mejores.length)} sorteos; se muestran los 10 más recientes` : ''})</small></h3>
        <p class="nota">En color, los números que coinciden con tu jugada.</p>
        <ol class="lista-grupos">${listaMejores || '<li>Ningún sorteo coincide.</li>'}</ol>
      </div>
    </div>`;
}

/** Tabla y revisión de la jugada contando el comodín. */
function seccionComodin(sorteos, jugada) {
  const statsC = estadisticasPorNumero(sorteos, 'comodin');
  const todos = buscarJugadaConComodin(sorteos, jugada);
  const conComodin = todos.filter(r => r.comodin);
  const exactas = conComodin.filter(r => r.total === NUMEROS_POR_SORTEO);
  const maxTotal = conComodin.reduce((m, r) => Math.max(m, r.total), 0);
  const mejores = conComodin.filter(r => r.total === maxTotal).sort((a, b) => b.sorteo.sorteo - a.sorteo.sorteo);
  const vecesComoComodin = conComodin.length;
  const elegidos = new Set(jugada);

  const filas = jugada.map(n => {
    const s = statsC[n - 1];
    return `<tr>
      <td>${bola(n, 'chica comodin')}</td>
      <td>${fmtNum(s.veces)}</td>
      <td>${fmtNum(s.porcentaje, 1)}%</td>
      <td>${s.ultimo ? `${fmtFecha(s.ultimo.fecha)} <small>(N° ${s.ultimo.sorteo})</small>` : '—'}</td>
      <td>${s.ultimo ? fmtNum(s.atraso) : '—'}</td>
    </tr>`;
  }).join('');

  const veredicto = exactas.length
    ? `<div class="veredicto si"><strong>¡Con el comodín tu jugada ya salió!</strong> ` +
      exactas.map(r => `Sorteo ${r.sorteo.sorteo} del ${fmtFecha(r.sorteo.fecha)} (5 números + comodín ${r.sorteo.comodin})`).join('; ') + `.</div>`
    : `<div class="veredicto no"><strong>Contando el comodín, tu jugada no ha salido.</strong> ` +
      (vecesComoComodin
        ? `Alguno de tus números salió como comodín en ${fmtNum(vecesComoComodin)} sorteos; lo más cerca fue <strong>${maxTotal} de 6</strong> (${maxTotal - 1} números + comodín).`
        : 'Ninguno de tus números ha salido como comodín en este período.') + `</div>`;

  const lista = mejores.slice(0, 10).map(r =>
    `<li><span class="bolas">${r.sorteo.numeros.map(n => bola(n, 'chica' + (elegidos.has(n) ? '' : ' apagada'))).join('')}` +
    `<span class="mas">+</span>${bola(r.sorteo.comodin, 'chica comodin')}</span>` +
    `<span>Sorteo ${r.sorteo.sorteo} <small>· ${fmtFecha(r.sorteo.fecha)}</small></span></li>`).join('');

  // Distribución de sorteos según cuántos de tus números acertaron sumando el comodín.
  const totales = new Array(NUMEROS_POR_SORTEO + 1).fill(0);
  todos.forEach(r => totales[Math.min(r.total, NUMEROS_POR_SORTEO)]++);
  const dist = filasDistribucion(totales, probabilidadAciertosConComodin(), sorteos.length, { clase: 'comodin' }) +
    `<p class="leyenda-dist comodin"><i></i>Lo esperado por azar</p>`;

  return `
    <div class="bloque-comodin">
      <h3>Con el comodín</h3>
      <p class="nota">Cuántas veces salió cada uno de tus números como comodín, y si tu jugada habría salido sumando el comodín (5 números + comodín).</p>
      <div class="tabla-scroll">
        <table class="tabla-jugada">
          <thead><tr><th>Número</th><th>Veces como comodín</th><th>% de sorteos</th><th>Última vez como comodín</th><th>Sorteos sin salir de comodín</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
      </div>
      ${veredicto}
      <h3>¿Cuántos de tus números salieron juntos contando el comodín?</h3>
      <p class="nota">Cantidad de sorteos según cuántos de tus 6 números acertaron, sumando el comodín cuando es uno de tus números.</p>
      <div class="dist">${dist}</div>
      ${lista ? `<h3>Sorteos más parecidos contando el comodín <small>(${maxTotal} de 6${mejores.length > 10 ? `, ${fmtNum(mejores.length)} sorteos; se muestran los 10 más recientes` : ''})</small></h3>
      <p class="nota">En color, tus números; en dorado, el comodín que coincidió.</p>
      <ol class="lista-grupos">${lista}</ol>` : ''}
    </div>`;
}

function iniciarJugada() {
  const form = $('#form-jugada');
  const error = $('#error-jugada');
  const campos = camposJugada();
  // Pegar "1,2,3,4,5,6" en un campo reparte los números en los seis.
  campos.forEach((inp, i) => {
    inp.addEventListener('paste', e => {
      const txt = (e.clipboardData || window.clipboardData).getData('text');
      const nums = txt.split(/[^0-9]+/).filter(Boolean);
      if (nums.length > 1) {
        e.preventDefault();
        nums.slice(0, campos.length - i).forEach((n, k) => { campos[i + k].value = n; });
      }
    });
    inp.addEventListener('input', () => {
      marcarCampos();
      if (/^\d{2}$/.test(inp.value) && i < campos.length - 1) campos[i + 1].focus();
    });
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const r = leerJugada();
    if (r.error) {
      error.textContent = r.error; error.hidden = false;
      return;
    }
    error.hidden = true;
    estado.jugada = r.jugada;
    escribirJugada(r.jugada);
    marcarCampos();
    guardarJugadaEnUrl();
    render();
  });
  $('#azar-jugada').addEventListener('click', () => usarJugada(jugadaAlAzar(), false));
  $('#limpiar-jugada').addEventListener('click', () => {
    estado.jugada = null; error.hidden = true;
    escribirJugada(null); marcarCampos(); guardarJugadaEnUrl(); render();
    campos[0].focus();
  });
  // Jugada guardada en el enlace (?jugada=3-9-15-22-30-41)
  const desdeUrl = new URL(location.href).searchParams.get('jugada');
  if (desdeUrl) {
    const nums = desdeUrl.split(/[^0-9]+/).filter(Boolean);
    campos.forEach((inp, i) => { inp.value = nums[i] || ''; });
    const r = leerJugada();
    if (!r.error) { estado.jugada = r.jugada; escribirJugada(r.jugada); }
    marcarCampos();
  }
}

// ---------- La matemática del LOTO ----------
function renderMatematica() {
  const total = combinacionesPosibles();
  const dias = total / 86400;
  $('#mate-total').textContent = fmtNum(total);
  $('#mate-segundos').textContent = `${fmtNum(Math.round(dias))} días`;

  const probs = probabilidadAciertos();
  const minLog = Math.log10(probs[NUMEROS_POR_SORTEO]);
  $('#hipergeometrica').innerHTML = probs.map((p, k) => ({ p, k })).reverse().map(({ p, k }, i) => {
    const ancho = (Math.log10(p) - minLog) / (0 - minLog) * 92 + 8;
    return `<div class="hiper-fila" role="group" aria-label="${k} aciertos: ${fmtUnoEn(p)}">
      <span class="hiper-k"><span class="bola">${k}</span>de 6</span>
      <span class="hiper-barra"><span style="width:${ancho}%;--i:${i}"></span></span>
      <span class="hiper-v"><strong>${fmtUnoEn(p)}</strong><small>${fmtNum(p * 100, p < 0.001 ? 5 : 2)}%</small></span>
    </div>`;
  }).join('');

  const ritmo = ritmoSorteos(estado.todos, 365);
  if (!ritmo.porSemana) return;
  const porAnio = ritmo.porSemana * 365.25 / 7;
  const aniosSeis = 1 / probs[6] / porAnio;
  const aniosCinco = 1 / probs[5] / porAnio;
  const semanasCuatro = 1 / probs[4] / ritmo.porSemana;
  $('#mate-ritmo').innerHTML = `
    <p class="nota" style="margin-top:14px">Jugando <strong>un boleto en cada sorteo</strong> (unos ${fmtNum(ritmo.porSemana, 1)} por semana, el ritmo del último año), lo esperable es:</p>
    <div class="mate-ritmo">
      <div class="kpi-mini"><span class="kpi-titulo">6 aciertos</span><span class="kpi-valor">${fmtNum(Math.round(aniosSeis))}</span><span class="kpi-sub">años, en promedio</span></div>
      <div class="kpi-mini"><span class="kpi-titulo">5 aciertos</span><span class="kpi-valor">${fmtNum(aniosCinco, 0)}</span><span class="kpi-sub">años, en promedio</span></div>
      <div class="kpi-mini"><span class="kpi-titulo">4 aciertos</span><span class="kpi-valor">${fmtNum(Math.round(semanasCuatro))}</span><span class="kpi-sub">semanas, en promedio</span></div>
    </div>`;
}

function renderChi(stats, sorteos) {
  const porSorteo = estado.modo === 'comodin' ? 1 : NUMEROS_POR_SORTEO;
  const n = estado.modo === 'comodin' ? sorteos.filter(s => s.comodin).length : sorteos.length;
  const r = pruebaUniformidad(stats.map(s => s.veces), n, porSorteo);
  if (!r) { $('#chi-resultado').innerHTML = '<p class="nota">No hay sorteos en este período.</p>'; $('#chi-grafico').innerHTML = ''; return; }
  const raro = r.p < 0.05;
  const pTxt = r.p < 0.001 ? '< 0,001' : fmtNum(r.p, 3);
  $('#chi-resultado').innerHTML = `
    <div class="chi-cifras">
      <div class="kpi-mini"><span class="kpi-titulo">χ² observado</span><span class="kpi-valor">${fmtNum(r.chi2, 1)}</span><span class="kpi-sub">${r.gl} grados de libertad</span></div>
      <div class="kpi-mini"><span class="kpi-titulo">Valor p</span><span class="kpi-valor">${pTxt}</span><span class="kpi-sub">prob. de algo así o más desparejo</span></div>
    </div>
    <p class="chi-veredicto${raro ? ' raro' : ''}">${raro
      ? `<strong>Diferencia poco común.</strong> Un reparto tan desparejo aparece por puro azar menos de 1 de cada 20 veces. Puede ser casualidad (con muchos períodos y modos, alguno saldrá así), pero vale la pena mirarlo.`
      : `<strong>Todo dentro de lo normal.</strong> Las diferencias entre números son del tamaño que produce el azar: no hay números «calientes» ni «fríos» de verdad.`}</p>`;

  // Curva de la χ² con la cola sombreada desde el valor observado.
  const W = 460, H = 200, m = { t: 14, r: 14, b: 28, l: 14 };
  const xmax = Math.max(r.gl * 2.2, r.chi2 * 1.15);
  const pts = 120;
  const xs = Array.from({ length: pts + 1 }, (_, i) => i / pts * xmax);
  const ys = xs.map(x => densidadChi2(x, r.gl));
  const ymax = Math.max(...ys) * 1.12;
  const X = x => m.l + x / xmax * (W - m.l - m.r);
  const Y = y => H - m.b - y / ymax * (H - m.t - m.b);
  const linea = xs.map((x, i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join('');
  const cola = xs.filter(x => x >= r.chi2);
  const colaPath = cola.length
    ? `M${X(r.chi2)},${Y(0)} L${X(r.chi2)},${Y(densidadChi2(r.chi2, r.gl))} ` +
      cola.map(x => `L${X(x).toFixed(1)},${Y(densidadChi2(x, r.gl)).toFixed(1)}`).join(' ') + ` L${X(xmax)},${Y(0)} Z`
    : '';
  let ticks = '';
  for (let v = 0; v <= xmax; v += 20) ticks += `<text class="eje" x="${X(v)}" y="${H - 8}" text-anchor="middle">${v}</text>`;
  const xo = Math.min(X(r.chi2), W - 60);
  $('#chi-grafico').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva chi cuadrado con ${r.gl} grados de libertad; el valor observado es ${fmtNum(r.chi2, 1)} y el valor p es ${pTxt}">
    <path class="area" d="${linea} L${X(xmax)},${Y(0)} L${X(0)},${Y(0)} Z"/>
    ${colaPath ? `<path class="cola" d="${colaPath}"/>` : ''}
    <path class="curva" d="${linea}"/>
    <line class="base" x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}"/>
    <line class="obs" x1="${X(r.chi2)}" x2="${X(r.chi2)}" y1="${m.t}" y2="${Y(0)}"/>
    <text class="obs-txt" x="${xo + 6}" y="${m.t + 12}">χ² = ${fmtNum(r.chi2, 1)}</text>
    <text class="obs-txt" x="${xo + 6}" y="${m.t + 28}" style="font-weight:400">p = ${pTxt}</text>
    ${ticks}
  </svg>`;
}

// ---------- Tema, navegación y apariciones ----------
let bombo = null;

function iniciarTema() {
  const btn = $('#tema-btn');
  const etiqueta = () => {
    const claro = document.documentElement.dataset.theme === 'light';
    btn.setAttribute('aria-label', claro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
    document.querySelector('meta[name=theme-color]').content = claro ? '#f6f1e6' : '#070b14';
  };
  etiqueta();
  btn.addEventListener('click', () => {
    const nuevo = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = nuevo;
    try { localStorage.setItem('tema', nuevo); } catch (e) { /* sin almacenamiento */ }
    etiqueta();
    if (bombo) bombo.tema();
  });
}

function iniciarNavegacion() {
  const links = [...document.querySelectorAll('.barra-links a')];
  const secciones = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  const obs = new IntersectionObserver(entradas => {
    entradas.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(a => a.classList.toggle('activo', a.getAttribute('href') === `#${e.target.id}`));
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  secciones.forEach(s => obs.observe(s));
}

function iniciarApariciones() {
  const els = document.querySelectorAll('.revelar');
  if (movimientoReducido() || !('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('visible')); return; }
  const obs = new IntersectionObserver(entradas => {
    entradas.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach(e => obs.observe(e));
}

function marcarCampos() {
  camposJugada().forEach(inp => inp.classList.toggle('lleno', /^\d{1,2}$/.test(inp.value.trim())));
}

/** Pone una jugada en el formulario, la revisa y lleva a la sección. */
function usarJugada(jugada, desplazar = true) {
  escribirJugada(jugada);
  marcarCampos();
  $('#form-jugada').requestSubmit();
  if (desplazar) $('#revisar-jugada').scrollIntoView({ behavior: movimientoReducido() ? 'auto' : 'smooth' });
}

function iniciarBombo() {
  const canvas = $('#bombo');
  if (!canvas || !canvas.getContext) return;
  bombo = crearBombo(canvas);
  const btn = $('#btn-bombo');
  const bandeja = $('#bandeja');
  const usar = $('#usar-bandeja');
  let ultima = null;
  btn.addEventListener('click', async () => {
    btn.disabled = true; usar.hidden = true;
    bandeja.innerHTML = '';
    ultima = await bombo.girar(n => bandeja.insertAdjacentHTML('beforeend', bola(n)));
    bandeja.setAttribute('aria-label', `Salieron: ${ultima.join(', ')}`);
    btn.disabled = false; usar.hidden = false;
  });
  usar.addEventListener('click', () => { if (ultima) usarJugada(ultima); });
}

function render() {
  const sorteos = sorteosDelPeriodo();
  renderJugada(sorteos);
  estado.stats = estadisticasPorNumero(sorteos, estado.modo);
  renderResumen(sorteos);
  renderGrafico(estado.stats, sorteos);
  renderDestacados(estado.stats);
  renderChi(estado.stats, sorteos);
  renderTabla(estado.stats);
  renderGrupos(sorteos);
  renderRepeticion(sorteos);
  document.querySelectorAll('[data-modo-txt]').forEach(el => {
    el.textContent = estado.modo === 'comodin' ? 'comodín' : 'números principales';
  });
}

async function iniciar() {
  const { sorteos, fuente } = await cargarSorteos();
  const aviso = $('#fuente');
  if (!sorteos.length) {
    aviso.textContent = 'No se pudieron cargar los sorteos.';
    aviso.classList.add('error');
    return;
  }
  estado.todos = sorteos;
  const ult = sorteos[sorteos.length - 1];
  aviso.classList.add(fuente === 'hoja' ? 'vivo' : 'local');
  aviso.textContent = fuente === 'hoja'
    ? `Datos en vivo desde la hoja de Google · último sorteo ${ult.sorteo} (${fmtFecha(ult.fecha)})`
    : `Datos de la copia guardada · último sorteo ${ult.sorteo} (${fmtFecha(ult.fecha)})`;
  llenarPeriodos();
  $('#periodo').addEventListener('change', e => { estado.periodo = e.target.value; render(); });
  document.querySelectorAll('[name=modo]').forEach(r => r.addEventListener('change', e => {
    estado.modo = e.target.value; render();
  }));
  iniciarJugada();
  document.body.classList.remove('cargando');
  renderPosibilidades();
  renderMatematica();
  render();
}

iniciarTema();
iniciarNavegacion();
iniciarApariciones();
iniciarBombo();
iniciar();
