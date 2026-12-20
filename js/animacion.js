// La gomita que se golpea con la mano y las jugadas a pantalla completa.
import { $, esc, quieto } from './ui.js';
import { moneda, lanzar, CARA } from './moneda.js';

const CUADRO = 'M100 178L178 100L100 22L22 100Z'; // home, primera, segunda, tercera: contra las agujas del reloj
const BASES = [[100, 178], [178, 100], [100, 22], [22, 100]];

export const MANO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 58c-6-7-10-14-13-21-2-4 3-7 6-3l7 8V14c0-5 7-5 7 0v15-21c0-5 7-5 7 0v21-17c0-5 7-5 7 0v19-11c0-5 7-5 7 0v20c0 9-3 14-6 18" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CORREDOR = `<g class="corredor" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="4" cy="-25" r="5" fill="currentColor"/><path d="M2-17L-2-4"/><path d="M1-14L11-9L16-15M1-14L-8-11L-12-3"/><path class="pie1" d="M-2-4L8 2L5 12"/><path class="pie2" d="M-2-4L-9 4L-18 3"/></g>`;

/** Cuadro pequeño del juego de la portada. */
export const cuadrito = () => `<svg viewBox="0 0 200 200" aria-hidden="true"><path d="${CUADRO}" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>${BASES.map(([x, y]) => `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" rx="4" transform="rotate(45 ${x} ${y})"/>`).join('')}<circle class="corre" cx="100" cy="178" r="15"/></svg>`;

/**
 * Física de la gomita: gravedad, rebote contra el piso y las paredes, y aplastamiento en cada golpe.
 * El bucle se apaga cuando la pelota se queda quieta.
 */
export function gomita(cancha) {
  const pelota = $('.gomita', cancha), marca = $('.golpes', cancha), cuadro = $('.cuadrito', cancha);
  const G = 2600, REBOTE = 0.74;
  let x, y, vx = 0, vy = 0, giro = 0, aplaste = 0, eje = 0, cuadroId = 0, antes = 0, base = 0, carreras = 0, tocada = false, visible = true;
  const medida = () => ({ an: cancha.clientWidth, al: cancha.clientHeight, r: pelota.offsetWidth / 2 });

  const pintar = () => {
    const { r } = medida();
    pelota.style.transform = `translate3d(${x - r}px,${y - r}px,0) rotate(${eje}rad) scale(${1 - aplaste},${1 + aplaste * 0.8}) rotate(${giro - eje}rad)`;
  };
  const paso = (t) => {
    const dt = Math.min(0.032, (t - antes) / 1000 || 0.016);
    antes = t;
    const { an, al, r } = medida();
    if (!r) { cuadroId = 0; return; } // la portada está oculta: al volver, el ResizeObserver la coloca
    vy += G * dt; x += vx * dt; y += vy * dt; giro += (vx / r) * dt;
    const golpe = (v, angulo) => { if (Math.abs(v) > 160) { aplaste = Math.min(0.34, Math.abs(v) / 4200); eje = angulo; } };
    if (x < r) { x = r; golpe(vx, 0); vx = Math.abs(vx) * REBOTE; }
    if (x > an - r) { x = an - r; golpe(vx, 0); vx = -Math.abs(vx) * REBOTE; }
    if (y < r) { y = r; golpe(vy, Math.PI / 2); vy = Math.abs(vy) * REBOTE; }
    if (y > al - r) { y = al - r; golpe(vy, Math.PI / 2); vy = Math.abs(vy) < 90 ? 0 : -Math.abs(vy) * REBOTE; vx *= 0.94; }
    aplaste *= Math.exp(-dt * 13);
    pintar();
    const dormida = y >= al - r - 0.5 && vy === 0 && Math.abs(vx) < 8 && aplaste < 0.005;
    cuadroId = dormida || !visible ? 0 : requestAnimationFrame(paso);
  };
  const mover = () => { if (!cuadroId && !quieto()) { antes = performance.now(); cuadroId = requestAnimationFrame(paso); } };

  const correr = () => {
    const [x0, y0] = BASES[base];
    base = (base + 1) % 4;
    const [x1, y1] = BASES[base];
    const punto = $('.corre', cuadro);
    punto.setAttribute('cx', x1); punto.setAttribute('cy', y1);
    if (!quieto()) punto.animate([{ transform: `translate(${x0 - x1}px,${y0 - y1}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.65,0,.35,1)' });
    if (base === 0) {
      carreras++;
      if (!quieto()) cuadro.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    }
    marca.textContent = carreras ? `${carreras} ${carreras === 1 ? 'carrera tuya' : 'carreras tuyas'}` : ['', 'En primera', 'En segunda', 'En tercera'][base];
  };

  const pegar = (px, py) => {
    tocada = true;
    const { an, r } = medida();
    const lado = Math.max(-1, Math.min(1, (x - px) / r || (Math.random() - 0.5)));
    vx = lado * 620 + (x < an / 2 ? 260 : -260) * Math.random();
    vy = -(1150 + Math.random() * 350);
    aplaste = 0.3; eje = Math.PI / 2;
    correr();
    if (quieto()) return;
    const mano = document.createElement('span');
    mano.className = 'mano';
    mano.innerHTML = MANO;
    mano.style.left = `${px}px`; mano.style.top = `${py}px`;
    cancha.append(mano);
    mano.animate([
      { transform: 'translate(-20%,60%) rotate(38deg)', opacity: 0 },
      { transform: 'translate(-50%,-30%) rotate(-12deg)', opacity: 1, offset: 0.35, easing: 'cubic-bezier(.25,1,.5,1)' },
      { transform: 'translate(-70%,-10%) rotate(-30deg)', opacity: 0 },
    ], { duration: 360, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => mano.remove();
    mover();
  };

  pelota.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    const c = cancha.getBoundingClientRect();
    pegar(ev.clientX - c.left, ev.clientY - c.top);
  });
  pelota.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    if (!ev.repeat) pegar(x + (Math.random() - 0.5) * 20, y + 10);
  });

  const colocar = () => { const { an, al, r } = medida(); if (!r) return; vx = vy = 0; x = Math.min(Math.max(x ?? an * 0.72, r), an - r); y = al - r; pintar(); };
  colocar();
  if (!quieto()) { y = -60; vx = -140; pintar(); mover(); }
  new ResizeObserver(() => { if (!cuadroId) colocar(); }).observe(cancha);
  new IntersectionObserver(([v]) => { visible = v.isIntersecting; if (visible && y < medida().al - medida().r - 1) mover(); }).observe(cancha);
  // Un saltito cada tanto invita a golpearla, hasta la primera vez. Con un partido en la portada se queda quieta.
  const invita = setInterval(() => {
    if (tocada) clearInterval(invita);
    else if (visible && !cuadroId && !document.hidden && !cancha.classList.contains('en-juego')) { vy = -620; vx = (Math.random() - 0.5) * 160; mover(); }
  }, 5000);
}

/* ---------- Jugadas a pantalla completa ---------- */

const cola = [];
let ocupada = false;

// El corredor y su huella comparten ritmo: frena un poco en cada base.
const RITMO = 'dur="1.15s" begin="0.12s" fill="freeze" calcMode="spline" keyTimes="0;.22;.46;.7;1" keySplines=".5 0 .6 1;.4 .1 .6 .9;.4 .1 .6 .9;.3 0 .2 1"';
const ESCENAS = {
  carrera: { dura: 1700, html: (d) => `<svg class="campo" viewBox="0 0 200 200" aria-hidden="true"><path class="base" d="${CUADRO}"/><path class="huella" pathLength="1" d="${CUADRO}"><animate attributeName="stroke-dashoffset" values="1;.75;.5;.25;0" ${RITMO}/></path>${BASES.map(([x, y]) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" transform="rotate(45 ${x} ${y})"/>`).join('')}<g>${CORREDOR}<animateMotion path="${CUADRO}" keyPoints="0;.25;.5;.75;1" ${RITMO}/></g></svg><strong>${d.n > 1 ? `+${d.n}` : ''} ${d.n > 1 ? 'Carreras' : 'Carrera'}</strong><span>${esc(d.equipo)}</span>` },
  out: { dura: 900, html: (d) => `<strong>Out</strong><span>${d.n} de ${d.de}</span>` },
  cambio: { dura: 1400, html: (d) => `<strong>Cambio</strong><span>Batea ${esc(d.equipo)}</span>` },
  moneda: { dura: 4000, html: (d) => `<div class="volado">${moneda()}</div><div class="cayo ${d.lado}"><strong>${CARA[d.lado]}</strong><span>Batea primero ${esc(d.equipo)}</span></div>`,
    async alEntrar(el, d) { await lanzar($('.ficha', el), d.lado); el.classList.add('revelada'); } },
  inicio: { dura: 1500, html: (d) => `<strong>A jugar</strong><span>${esc(d.equipo)}</span>` },
  fin: { dura: 2400, html: (d) => `<strong>Ganó</strong><span>${esc(d.equipo)}</span>` },
};

/** Muestra una jugada. Si llegan varias juntas pasan en fila, y si se acumulan se descartan las viejas. */
export function jugada(tipo, datos) {
  cola.push([tipo, datos]);
  if (cola.length > 3) cola.splice(0, cola.length - 3);
  if (!ocupada) siguiente();
}

function siguiente() {
  const turno = cola.shift();
  ocupada = Boolean(turno);
  if (!turno) return;
  const [tipo, datos] = turno;
  const { dura, html, alEntrar } = ESCENAS[tipo];
  const el = document.createElement('div');
  el.className = `jugada ${tipo}`;
  el.setAttribute('aria-hidden', 'true'); // el lector de pantalla recibe el aviso por la región aria-live
  el.innerHTML = `<i class="onda"></i><div class="escena">${html(datos)}</div>`;
  document.body.append(el);
  alEntrar?.(el, datos);
  setTimeout(() => {
    el.classList.add('sale');
    setTimeout(() => { el.remove(); siguiente(); }, 280);
  }, dura);
}
