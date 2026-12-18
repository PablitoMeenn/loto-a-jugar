# loto-a-jugar

Estadísticas del LOTO para próximos números para jugar

[![Sitio](https://img.shields.io/badge/sitio-GitHub%20Pages-2370cd?logo=github)](https://pablitomeenn.github.io/loto-a-jugar/)
[![Versión](https://img.shields.io/badge/versi%C3%B3n-0.6.0-34d399)](#historial-de-cambios)
[![Sorteos](https://img.shields.io/badge/sorteos-1.714-2370cd)](data/historial.csv)
[![Historial](https://img.shields.io/badge/historial-3803%20%E2%86%92%205516-2370cd)](data/historial.csv)
[![Combinaciones](https://img.shields.io/badge/combinaciones-4.496.388-2370cd)](#qué-muestra-la-página)
[![Nuevo](https://img.shields.io/badge/nuevo-dise%C3%B1o%20casino%20%C3%97%20matem%C3%A1tica-f5c04a)](#diseño)
[![Bombo](https://img.shields.io/badge/bombo-animado-34d399)](#qué-muestra-la-página)
[![Prueba χ²](https://img.shields.io/badge/prueba-%CF%87%C2%B2%20uniformidad-7c9cff)](#qué-muestra-la-página)
[![Temas](https://img.shields.io/badge/temas-oscuro%20%7C%20claro-0c1322)](#diseño)
[![Datos](https://img.shields.io/badge/datos-Google%20Sheets-34A853?logo=googlesheets&logoColor=white)](#de-dónde-salen-los-datos)
[![Fuentes](https://img.shields.io/badge/fuentes-Fraunces%20%C2%B7%20Inter%20%C2%B7%20JetBrains%20Mono-4285F4?logo=googlefonts&logoColor=white)](#diseño)
[![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)](index.html)
[![CSS](https://img.shields.io/badge/CSS-663399?logo=css&logoColor=white)](css/styles.css)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)](js/)
[![Licencia](https://img.shields.io/badge/licencia-BSD--3--Clause-555)](LICENSE)

## Qué muestra la página

- **Bombo animado** al inicio: 41 bolas que rebotan; al girarlo saca 6 al azar (con `crypto.getRandomValues`, sin sesgo) y se pueden revisar con un clic. También hay un botón **Al azar** en «Revisa tu jugada».
- **Revisa tu jugada**: escribe tus 6 números y la página dice si esa combinación ya salió, cuántas veces salió cada número, su ranking, cuántos de tus números acertaron juntos en cada sorteo y cuáles fueron los sorteos más parecidos. Debajo, una tabla con el **comodín**: cuántas veces salió cada uno de tus números como comodín y si tu jugada habría salido contando el comodín (5 números + comodín), y un gráfico de **cuántos de tus números salieron juntos contando el comodín**, en un gráfico propio de color dorado. La jugada queda en el enlace (`?jugada=3-9-15-22-30-41`) para guardarla o compartirla.
- **Veces que salió cada número** del 1 al 41, en un gráfico de barras con el promedio esperado y la **franja del rango normal del azar** (±1,96 σ). Al pasar por una barra se ve su puntaje **z**.
- **La matemática del LOTO**: C(41,6) = 4.496.388, probabilidad de acertar 0 a 6 números (distribución **hipergeométrica**, en escala logarítmica), cuánto se tardaría en promedio en acertar 4, 5 o 6 jugando cada sorteo, y una **prueba χ²** que dice si el reparto de los números ha sido parejo, con su curva y su valor p.
- En todas las distribuciones (aciertos de tu jugada, con comodín y repetidos del sorteo anterior) una **marca dorada** muestra lo que predice la teoría.
- **Combinaciones que han salido y que faltan**: gráfico de torta con las 4.496.388 combinaciones posibles, las que ya salieron y las que faltan, y cuándo se acabarían si ninguna se repitiera, según el ritmo real de sorteos del último año.
- **Más frecuentes, menos frecuentes y más atrasados** (sorteos seguidos sin salir).
- **Tabla completa** ordenable: veces, % de sorteos, diferencia con el promedio, última vez, sorteos sin salir y mayor ausencia.
- **Pares y tríos** que más veces han salido juntos.
- **Repeticiones**: si alguna combinación de 6 se ha repetido y cuántos números repite cada sorteo respecto del anterior.
- Filtro por **período** (todo, últimos N sorteos o por año) y cambio entre **números principales** y **comodín**.

## De dónde salen los datos

1. La página intenta leer la hoja de Google **resultados-loto** (pestaña `LOTO`) en vivo, así los sorteos nuevos que se agreguen al final aparecen solos.
   Para que funcione, la hoja debe estar compartida como *Cualquier persona con el enlace · Lector*.
2. Si la hoja no se puede leer, usa la copia guardada en [`data/historial.csv`](data/historial.csv).

Formato de las columnas: `SORTEO | FECHA (dd-mm-aaaa) | LOTO ("n1,n2,n3,n4,n5,n6") | COMODIN`.

## Ver la página en tu computador

La página usa módulos de JavaScript, así que hay que abrirla con un servidor local:

```bash
python3 -m http.server 8000
# luego abrir http://localhost:8000
```

## Diseño

Estilo «casino de noche × cuaderno de matemática»:

| | Oscuro (por defecto) | Claro |
|---|---|---|
| Fondo | tinta `#070b14` con puntos | papel cuadriculado `#f6f1e6` |
| Acento | verde paño `#34d399` | verde `#0c7f5c` |
| Comodín | oro `#f5b031` | ámbar `#c77800` |
| Bolas | marfil brillante | azul tinta |

- Títulos en **Fraunces**, texto en **Inter** y números en **JetBrains Mono** (Google Fonts).
- Botón de sol/luna para cambiar el tema; queda guardado en el navegador.
- Barra de navegación fija, filtros pegados arriba al bajar y secciones que aparecen suavemente.
- Respeta «reducir movimiento» del sistema: sin animaciones, el bombo queda quieto y la jugada al azar sale de inmediato.

## Estructura

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Página principal |
| `css/styles.css` | Estilos (modo claro y oscuro) |
| `js/stats.js` | Lectura del CSV y cálculos (funciones reutilizables, incluidas `buscarJugada`, `probabilidadAciertos` y `pruebaUniformidad`) |
| `js/app.js` | Carga de datos y dibujo de la página |
| `js/bombo.js` | Bombo animado y jugada al azar |
| `data/historial.csv` | Copia del historial de sorteos |

## Historial de cambios

| Versión | Fecha | Cambios |
|---|---|---|
| ![0.6.0](https://img.shields.io/badge/0.6.0-34d399) | 18-12-2026 | Nuevo diseño «casino × matemática» con tema oscuro y claro, bombo animado con jugada al azar, sección «La matemática del LOTO» (hipergeométrica y prueba χ²), franja del azar en el gráfico y marcas de lo esperado en las distribuciones. |
| ![0.5.1](https://img.shields.io/badge/0.5.1-2370cd) | 16-12-2026 | El gráfico de aciertos con comodín pasa a ser un gráfico independiente, de un solo color, sin mezclar barras. |
| ![0.5.0](https://img.shields.io/badge/0.5.0-2370cd) | 16-12-2026 | Nuevo gráfico «¿Cuántos de tus números salieron juntos contando el comodín?» en «Revisa tu jugada». |
| ![0.4.0](https://img.shields.io/badge/0.4.0-2370cd) | 16-12-2026 | «Revisa tu jugada» ahora incluye la tabla del comodín y revisa si la jugada salió contando el comodín. |
| ![0.3.1](https://img.shields.io/badge/0.3.1-2370cd) | 16-12-2026 | El porcentaje dentro de la torta se muestra con seis decimales. |
| ![0.3.0](https://img.shields.io/badge/0.3.0-2370cd) | 16-12-2026 | Gráfico de torta de combinaciones posibles, salidas y faltantes, con la fecha estimada en que se acabarían. |
| ![0.2.0](https://img.shields.io/badge/0.2.0-2370cd) | 15-12-2026 | Nueva sección «Revisa tu jugada». Copia de datos ampliada a los sorteos 3803–5516 (1.714 sorteos). |
| ![0.1.0](https://img.shields.io/badge/0.1.0-2370cd) | 15-12-2026 | Primera versión de la página de estadísticas. |

> El LOTO es un juego de azar: cada sorteo es independiente. Estas estadísticas son solo informativas.