// La moneda que decide quién batea primero. Va en archivo propio: así la copia sin señal de una versión anterior
// no puede mezclarse con esta.
import { $, $$, quieto } from './ui.js';

const CARAS = {
  a: ['Cara', 61, 30, '<path d="M33 10Q47 50 33 90M67 10Q53 50 67 90" opacity=".3"/>'],
  b: ['Sello', 59, 25, '<path d="M50 14L86 50L50 86L14 50Z" opacity=".3"/><path d="M50 8l6 6-6 6-6-6zM92 50l-6 6-6-6 6-6zM50 92l-6-6 6-6 6 6zM8 50l6-6 6 6-6 6z" fill="currentColor" stroke="none"/>'],
};
export const CARA = { a: CARAS.a[0], b: CARAS.b[0] };

const faz = ([lado, [nombre, y, letra, dibujo]]) => `<span class="faz ${lado}"><svg viewBox="0 0 100 100"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><circle cx="50" cy="50" r="45" stroke-width="2" opacity=".45"/>${dibujo}</g><text x="50" y="${y}" text-anchor="middle" font-size="${letra}" fill="currentColor">${nombre.toUpperCase()}</text></svg><i class="luz"></i></span>`;

/** Moneda con grosor. Mide 1em: el tamaño lo pone el font-size de quien la contiene. */
export const moneda = () => `<span class="ficha" data-lado="a" aria-hidden="true"><i class="piso"></i><span class="vuelo"><span class="disco">${[-3, -2, -1, 0, 1, 2, 3].map((z) => `<i class="canto" style="--z:${z}"></i>`).join('')}${Object.entries(CARAS).map(faz).join('')}</span></span></span>`;

// Tiempos en segundos. Cada rebote sube en proporción al cuadrado de lo que dura: así cae cualquier cosa con peso.
const AGACHE = 0.18, VUELO = 1.15, REBOTES = [0.32, 0.17], VUELTAS = 5;
const CAIDA = AGACHE + VUELO, TOTAL = CAIDA + REBOTES[0] + REBOTES[1];
const arco = (k) => 4 * k * (1 - k);

/** Dónde va la moneda en el segundo `t`: altura de 0 a 1 (negativa al tomar impulso) y ángulo en grados. */
function pose(t, desde, hasta) {
  if (t <= AGACHE) return { h: -0.05 * Math.sin((t / AGACHE) * (Math.PI / 2)), ang: desde };
  if (t <= CAIDA) { const k = (t - AGACHE) / VUELO; return { h: arco(k) - 0.05 * (1 - k), ang: desde + (hasta - desde) * k }; }
  const s = Math.min(t, TOTAL) - CAIDA;
  const [uno, dos] = REBOTES;
  const h = s < uno ? arco(s / uno) * (uno / VUELO) ** 2 : arco((s - uno) / dos) * (dos / VUELO) ** 2;
  return { h, ang: hasta + 20 * Math.sin(s * 21) * Math.exp(-5 * s) * (1 - s / (uno + dos)) }; // cabecea hasta asentarse
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Lanza la moneda para que caiga en `lado`. Termina cuando se queda quieta. */
export async function lanzar(el, lado) {
  const desde = el.dataset.lado === 'b' ? 180 : 0, final = lado === 'b' ? 180 : 0;
  el.dataset.lado = lado;
  if (quieto()) { el.animate([{ opacity: 0 }, { opacity: 1 }], 200); await pausa(200); return; }
  const hasta = final + 360 * VUELTAS;
  const alto = Math.max(0, el.parentElement.clientHeight - el.offsetHeight * 1.3);
  const n = Math.ceil(TOTAL * 60);
  const pasos = Array.from({ length: n + 1 }, (_, i) => pose((i / n) * TOTAL, desde, hasta));
  // La curva ya viene en los pasos: entre uno y otro no hace falta otra.
  const mover = (parte, cuadro) => parte.animate(pasos.map(cuadro), { duration: TOTAL * 1000, easing: 'linear' });
  const vuelo = mover($('.vuelo', el), ({ h }) => ({ transform: `translateY(${-h * alto}px) scale(${1 + h * 0.22})` }));
  mover($('.disco', el), ({ ang }) => ({ transform: `rotateX(${ang}deg)` }));
  mover($('.piso', el), ({ h }) => ({ transform: `scale(${1 - h * 0.55})`, opacity: 1 - h * 0.7 }));
  for (const luz of $$('.luz', el)) mover(luz, ({ ang }) => ({ opacity: 0.6 * (1 - Math.abs(Math.cos((ang * Math.PI) / 180))) }));
  // Con la pantalla oculta la animación se detiene; el resultado no puede quedarse esperando.
  await Promise.race([vuelo.finished.catch(() => {}), pausa(TOTAL * 1000 + 700)]);
}

export const alAzar = () => (crypto.getRandomValues(new Uint8Array(1))[0] & 1 ? 'a' : 'b');
