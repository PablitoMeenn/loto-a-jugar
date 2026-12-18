// Bombo animado del inicio: 41 bolas que rebotan dentro de un círculo.
// Al girarlo, sale una jugada al azar (crypto.getRandomValues, sin sesgo).
// Se pausa cuando no se ve y respeta "reducir movimiento".

import { MAX_NUMERO, NUMEROS_POR_SORTEO } from './stats.js';

const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Entero al azar en [0, n) sin sesgo de módulo. */
function azar(n) {
  const buf = new Uint32Array(1);
  const lim = Math.floor(0x100000000 / n) * n;
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= lim);
  return x % n;
}

/** 6 números distintos del 1 al 41, ordenados. */
export function jugadaAlAzar(ordenar = true, n = MAX_NUMERO, k = NUMEROS_POR_SORTEO) {
  const bolsa = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = 0; i < k; i++) {
    const j = i + azar(n - i);
    [bolsa[i], bolsa[j]] = [bolsa[j], bolsa[i]];
  }
  const sale = bolsa.slice(0, k);
  return ordenar ? sale.sort((a, b) => a - b) : sale;
}

function colores() {
  const cs = getComputedStyle(document.documentElement);
  const claro = document.documentElement.dataset.theme === 'light';
  return {
    claro,
    normal: claro ? ['#9fb4ff', '#4a66e0', '#23379c', '#121c5c'] : ['#ffffff', '#f3f5fc', '#cfd6ea', '#8f9ab8'],
    textoNormal: claro ? '#ffffff' : '#0c1222',
    oro: ['#fffbe8', '#ffe08a', '#e9a524', '#9b5c06'],
    textoOro: '#2a1700',
    mono: cs.getPropertyValue('--f-mono').trim() || 'monospace',
  };
}

function sprite(n, r, dpr, pal, oro) {
  const s = Math.ceil(r * 2 * dpr) + 2;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const cx = s / 2, R = r * dpr;
  const stops = oro ? pal.oro : pal.normal;
  const grad = g.createRadialGradient(cx - R * .36, cx - R * .44, R * .05, cx, cx, R);
  grad.addColorStop(0, stops[0]); grad.addColorStop(.22, stops[1]);
  grad.addColorStop(.66, stops[2]); grad.addColorStop(1, stops[3]);
  g.fillStyle = grad;
  g.beginPath(); g.arc(cx, cx, R, 0, Math.PI * 2); g.fill();
  g.fillStyle = oro ? pal.textoOro : pal.textoNormal;
  g.font = `700 ${Math.round(R * .95)}px ${pal.mono}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), cx, cx + R * .06);
  return c;
}

export function crearBombo(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, R = 0, r = 0, dpr = 1;
  let bolas = [];
  let sprites = new Map();
  let girando = false, visible = true, raf = 0;
  let ultimo = 0;

  function medir() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = rect.width;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(W * dpr);
    R = W / 2 - 6;
    r = Math.max(9, W * 0.042);
    regenerarSprites();
  }

  function regenerarSprites() {
    const pal = colores();
    sprites = new Map();
    for (let n = 1; n <= MAX_NUMERO; n++) {
      sprites.set(n, sprite(n, r, dpr, pal, false));
      sprites.set(-n, sprite(n, r, dpr, pal, true));
    }
  }

  function iniciarBolas() {
    bolas = [];
    for (let n = 1; n <= MAX_NUMERO; n++) {
      // Reparte las bolas en la mitad inferior, como si estuvieran en reposo.
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * (R - r) * .85;
      bolas.push({ n, x: Math.cos(a) * d, y: Math.abs(Math.sin(a)) * d * .9 + R * .1,
        vx: 0, vy: 0, fuera: false, oro: false });
    }
  }

  function paso(dt) {
    const esc = W / 380;
    const g = 900 * esc;
    for (const b of bolas) {
      if (b.fuera) continue;
      b.vy += g * dt;
      if (girando) {
        // Chorro de aire desde abajo, un poco de remolino y turbulencia.
        const d = Math.hypot(b.x, b.y) || 1;
        if (b.y > -R * .2) b.vy -= 1650 * esc * dt * (0.4 + b.y / R);
        b.vx += (-b.y / d) * 260 * esc * dt;
        b.vy += (b.x / d) * 260 * esc * dt;
        b.vx += (Math.random() - .5) * 5200 * esc * dt;
        b.vy += (Math.random() - .5) * 5200 * esc * dt;
      } else if (b.y > R * .35 && Math.random() < .02) {
        // En reposo: pequeñas burbujas de aire que mueven las bolas del fondo.
        b.vy -= (60 + Math.random() * 140) * esc;
        b.vx += (Math.random() - .5) * 90 * esc;
      }
      b.vx *= 0.996; b.vy *= 0.996;
      b.x += b.vx * dt; b.y += b.vy * dt;
      // Pared circular
      const dist = Math.hypot(b.x, b.y);
      const lim = R - r;
      if (dist > lim) {
        const nx = b.x / dist, ny = b.y / dist;
        b.x = nx * lim; b.y = ny * lim;
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) { b.vx -= 1.75 * vn * nx; b.vy -= 1.75 * vn * ny; }
      }
    }
    // Choques entre bolas
    const min = r * 2;
    for (let i = 0; i < bolas.length; i++) {
      const a = bolas[i]; if (a.fuera) continue;
      for (let j = i + 1; j < bolas.length; j++) {
        const b = bolas[j]; if (b.fuera) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.0001) {
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, solape = (min - d) / 2;
          a.x -= nx * solape; a.y -= ny * solape; b.x += nx * solape; b.y += ny * solape;
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rv < 0) {
            const imp = -0.9 * rv;
            a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
          }
        }
      }
    }
  }

  function dibujar() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const c = W / 2 * dpr;
    for (const b of bolas) {
      if (b.fuera) continue;
      const sp = sprites.get(b.oro ? -b.n : b.n);
      ctx.drawImage(sp, c + b.x * dpr - sp.width / 2, c + b.y * dpr - sp.height / 2);
    }
  }

  function bucle(t) {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.033, (t - (ultimo || t)) / 1000);
    ultimo = t;
    const sub = 3;
    for (let i = 0; i < sub; i++) paso(dt / sub);
    dibujar();
    raf = requestAnimationFrame(bucle);
  }

  function arrancar() {
    if (reducido()) { dibujar(); return; }
    if (!raf) { ultimo = 0; raf = requestAnimationFrame(bucle); }
  }

  medir();
  iniciarBolas();
  if (reducido()) {
    // Sin animación: deja las bolas asentadas y dibuja una vez.
    for (let i = 0; i < 400; i++) paso(1 / 120);
    dibujar();
  } else arrancar();

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) arrancar(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) arrancar(); });
  let tm;
  window.addEventListener('resize', () => {
    clearTimeout(tm);
    tm = setTimeout(() => { const viejo = R; medir(); const k = R / (viejo || R); bolas.forEach(b => { b.x *= k; b.y *= k; }); dibujar(); }, 150);
  });

  const esperar = ms => new Promise(res => setTimeout(res, reducido() ? 0 : ms));

  return {
    /** Gira el bombo y va sacando las bolas; onBola(n) se llama por cada una. */
    async girar(onBola) {
      const jugada = jugadaAlAzar(false);  // en el orden en que salen
      bolas.forEach(b => { b.fuera = false; b.oro = false; });
      girando = true;
      canvas.parentElement.classList.add('girando');
      arrancar();
      await esperar(1100);
      for (const n of jugada) {
        const b = bolas.find(x => x.n === n);
        b.oro = true; dibujar();
        await esperar(260);
        b.fuera = true; dibujar();
        onBola(n);
        await esperar(260);
      }
      girando = false;
      canvas.parentElement.classList.remove('girando');
      return [...jugada].sort((a, b) => a - b);
    },
    /** Vuelve a pintar las bolas con los colores del tema actual. */
    tema() { regenerarSprites(); dibujar(); },
  };
}
