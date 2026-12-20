// Piezas que comparten la vista del público y el panel. Todo texto del torneo pasa por esc().
import * as T from './torneo.js';

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
export const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ENT[c]);

export const nombreDe = (e, id, sinDefinir = 'Por definir') => T.equipo(e, id)?.nombre || sinDefinir;
export const bola = (e, id) => `<i class="bola" style="--c:${esc(T.equipo(e, id)?.color || 'transparent')}" aria-hidden="true"></i>`;
export const hora = (ms) => new Date(ms).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
export const enLista = (nombres) => new Intl.ListFormat('es').format(nombres); // «A, B y C»
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** "Alta del 3", "Baja del 5" o lo que corresponda según el estado. */
export function momento(p, r) {
  if (p.est === 'pend') return 'Por jugar';
  if (p.est === 'fin') return T.COMO[p.como];
  if (p.outs >= r.outs) return 'Se cumplieron los innings';
  return `${p.mitad ? 'Baja' : 'Alta'} del ${p.inn}`;
}

export function outs(p, r) {
  const n = Math.min(p.outs || 0, r.outs);
  return `<span class="outs" role="img" aria-label="${plural(n, 'out', 'outs')}">${Array.from({ length: r.outs }, (_, i) => `<i class="${i < n ? 'si' : ''}"></i>`).join('')}</span>`;
}

/** De dónde sale un puesto que aún no tiene equipo: "Ganador del juego 3". */
export function origen(e, puesto) {
  if (puesto.pos) return `${puesto.pos}.º de la tabla`;
  if (puesto.pd) return `Pierde la semifinal ${puesto.pd === 'a' ? 1 : 2}`;
  return `Gana el juego ${e.partidos[puesto.de]?.n}`;
}

/** Nombre del equipo de un lado del partido o, si aún no se sabe, de dónde va a salir. */
export const quien = (e, x, l) => (x.eq[l] ? nombreDe(e, x.eq[l]) : origen(e, x.p[l]));

/** Pizarra por innings. El que batea primero va arriba, como en cualquier pizarra de béisbol. */
export function pizarra(e, x) {
  const { p, eq } = x;
  const r = e.reglas;
  const cols = Math.max(r.innings, p.inn || 0);
  const t = T.totales(p);
  const prim = p.prim || 'a';
  const enJuego = p.est === 'vivo' && p.outs < r.outs;
  const batea = enJuego ? T.alBate(p) : null;
  const celda = (l, i) => {
    const v = p.ent?.[l][i];
    const ahora = enJuego && i === p.inn - 1;
    const clase = [ahora && 'ahora', ahora && l === batea && 'turno'].filter(Boolean).join(' ');
    const txt = v ?? (p.est === 'fin' && p.ent && l !== prim && i === p.inn - 1 ? 'X' : '');
    return `<td class="${clase}">${txt}</td>`;
  };
  const fila = (l) => `<tr class="${l === batea ? 'batea' : ''} ${p.gan === l ? 'gano' : ''}">
    <th scope="row"><span>${bola(e, eq[l])}<b>${esc(quien(e, x, l))}</b></span></th>
    ${Array.from({ length: cols }, (_, i) => celda(l, i)).join('')}<td class="total">${T.hayMarcador(p) ? t[l] : ''}</td></tr>`;
  return `<div class="pizarra" tabindex="0" role="region" aria-label="Carreras por inning"><table>
    <thead><tr><th scope="col"><span class="oculto">Equipo</span></th>${Array.from({ length: cols }, (_, i) => `<th scope="col" class="${enJuego && i === p.inn - 1 ? 'ahora' : ''}"${enJuego && i === p.inn - 1 ? ' aria-current="true"' : ''}>${i + 1}</th>`).join('')}<th scope="col" class="total"><abbr title="Carreras">C</abbr></th></tr></thead>
    <tbody>${fila(prim)}${fila(T.otro(prim))}</tbody></table></div>`;
}

/** Desliza la pizarra para que se vean el inning actual y el que sigue (o el total). */
export function mirarInning(raiz) {
  const z = $('.pizarra', raiz), c = z && $('td.ahora', z);
  if (!c) return;
  const m = z.getBoundingClientRect(), d = c.getBoundingClientRect();
  z.scrollLeft += Math.max(0, d.right + (c.nextElementSibling?.offsetWidth || 0) - m.right);
}

/** Tabla de posiciones de la clasificatoria, con las columnas de la hoja oficial. La raya separa a los que clasifican. */
export function tabla(e, { mio = null } = {}) {
  const { filas, pases, faltan } = T.posiciones(e);
  const hay = filas.some((f) => f.jj); // antes del primer juego nadie va clasificando
  const dif = (n) => (n > 0 ? `+${n}` : String(n).replace('-', '\u2212'));
  const cab = [['JJ', 'Juegos jugados'], ['JG', 'Juegos ganados'], ['JP', 'Juegos perdidos'], ['CA', 'Carreras anotadas'], ['CP', 'Carreras permitidas'], ['DIF', 'Diferencia de carreras']];
  return `<div class="pizarra posiciones" tabindex="0" role="region" aria-label="Tabla de posiciones"><table>
    <thead><tr><td><span class="oculto">Posición</span></td><th scope="col"><span class="oculto">Equipo</span></th>${cab.map(([c, t]) => `<th scope="col"><abbr title="${t}">${c}</abbr></th>`).join('')}</tr></thead>
    <tbody>${filas.map((f) => `<tr class="${hay && f.pos <= pases && (faltan || f.firme) ? 'pasa' : ''} ${f.pos === pases ? 'corte' : ''} ${f.id === mio ? 'mio' : ''}"><td class="pos">${f.pos}</td><th scope="row"><span>${bola(e, f.id)}<b>${esc(nombreDe(e, f.id))}</b></span></th>
      <td>${f.jj}</td><td class="jg">${f.jg}</td><td>${f.jp}</td><td>${f.ca}</td><td>${f.cp}</td><td>${dif(f.dif)}</td></tr>`).join('')}</tbody></table></div>`;
}
export const DESEMPATE = 'Si hay empate en juegos ganados, decide la diferencia de carreras y después las carreras anotadas.';

/* ---------- Llave ---------- */

const ANCHO = 224, ALTO = 92, PASO_X = 280, PASO_Y = 108, TOPE = 44;

/** Dibuja la llave completa. `enlace(id)` arma el destino de cada juego y `mio` resalta a un equipo. */
export function llave(e, { enlace = (id) => `#partido-${id}`, mio = null } = {}) {
  const d = T.trazado(e);
  if (!d.columnas) return '';
  const puntos = T.inscripcion(e);
  const abiertos = new Set(puntos.tipo === 'cupo' ? puntos.puestos.map((x) => x.eq) : []);
  const lista = Object.fromEntries(T.listaPartidos(e).map((x) => [x.id, x]));
  const px = (col) => col * PASO_X;
  const py = (y) => TOPE + y * PASO_Y;

  const fila = (x, l) => {
    const id = x.eq[l];
    const { p } = x;
    const clase = [p.gan === l && 'gano', p.gan && p.gan !== l && 'perdio', id && id === mio && 'mio'].filter(Boolean).join(' ');
    return `<span class="fila ${clase}">${bola(e, id)}<b class="${id ? '' : 'nadie'}">${esc(quien(e, x, l))}</b>${T.hayMarcador(p) ? `<em>${T.totales(p)[l]}</em>` : ''}</span>`;
  };
  const juego = (x, col, y) => `<a class="juego ${x.p.est}" href="${enlace(x.id)}" data-id="${x.id}" style="left:${px(col)}px;top:${py(y)}px">
      <span class="cabeza"><span>Juego ${x.p.n}</span><span>${x.p.est === 'vivo' ? esc(momento(x.p, e.reglas)) : x.p.est === 'fin' ? 'Terminado' : ''}</span></span>
      ${fila(x, 'a')}${fila(x, 'b')}</a>`;

  const juegos = d.juegos.map((j) => juego(lista[j.id], j.col, j.y)).join('');
  const pases = d.pases.map((s) => `<div class="pase ${abiertos.has(s.eq) ? 'abierto' : ''}" style="left:${px(s.col)}px;top:${py(s.y)}px">
      <span class="fila ${s.eq === mio ? 'mio' : ''}">${bola(e, s.eq)}<b>${esc(nombreDe(e, s.eq))}</b></span>
      <small>${abiertos.has(s.eq) ? 'Pase libre. Aquí cabe un equipo más' : 'Pase libre'}</small></div>`).join('');

  const lineas = d.lineas.map((l) => {
    const x1 = px(l.col) + ANCHO, y1 = py(l.y) + ALTO / 2;
    const x2 = px(l.col + 1), y2 = py(l.hasta) + (l.lado === 'a' ? 44 : 74);
    const medio = (x1 + x2) / 2;
    const listo = l.pase || e.partidos[l.de]?.gan;
    return `<path class="${listo ? 'listo' : ''}" d="M${x1} ${y1}H${medio}V${y2}H${x2}"/>`;
  }).join('');

  let alto = TOPE + d.filas * PASO_Y;
  let tercero = '';
  if (T.hayTercero(e)) {
    const y = d.juegos.find((j) => j.id === e.raiz).y + 1.45;
    alto = Math.max(alto, py(y) + ALTO + 16);
    tercero = `<span class="ronda" style="left:${px(d.columnas - 1)}px;top:${py(y) - 34}px">Tercer lugar</span>${juego(lista[e.tercero], d.columnas - 1, y)}`;
  }
  const ancho = px(d.columnas - 1) + ANCHO;
  return `<div class="llave-marco" tabindex="0" role="region" aria-label="Llave del torneo"><div class="llave" style="width:${ancho}px;height:${alto}px">
    <svg width="${ancho}" height="${alto}" aria-hidden="true">${lineas}</svg>
    ${d.rondas.map((r, i) => `<span class="ronda" data-col="${i}" style="left:${px(i)}px;top:0">${esc(r)}</span>`).join('')}
    ${pases}${juegos}${tercero}</div></div>`;
}

/** Pestañas para saltar de ronda en pantallas angostas. */
export const pestanasLlave = (e) => `<div class="pestanas">${T.trazado(e).rondas.map((r, i) => `<button type="button" data-ronda="${i}">${esc(r)}</button>`).join('')}</div>`;
export function irARonda(raiz, i) {
  $('.llave-marco', raiz)?.scrollTo({ left: Math.max(0, i * PASO_X - 16), behavior: quieto() ? 'auto' : 'smooth' });
}

/** Ajusta el tamaño de la letra para que cada línea llene su ancho, como un cartel. data-max va en píxeles. */
export function ajustar(raiz = document) {
  for (const el of $$('[data-ajustar]', raiz)) {
    const ancho = el.clientWidth;
    if (!ancho) continue;
    const max = Number(el.dataset.max) || 400;
    el.style.fontSize = '100px';
    const letra = Math.max(15, Math.min(max, (100 * ancho) / (el.firstElementChild?.offsetWidth || 1) * 0.995));
    el.style.fontSize = `${letra}px`;
  }
}
