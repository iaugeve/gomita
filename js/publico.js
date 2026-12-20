// Vista del público: solo lee. Escucha el canal en vivo, dibuja y anima lo que cambió.
import * as T from './torneo.js';
import { CANAL, SERVIDORES } from './config.js';
import { conectar, leerSobre } from './canal.js';
import { $, $$, esc, nombreDe, bola, momento, outs, pizarra, llave, pestanasLlave, irARonda, ajustar, mirarInning, plural, enLista, quieto, quien, hora, tabla, DESEMPATE } from './ui.js';
import { gomita, cuadrito, jugada } from './animacion.js';
import { moneda, lanzar, alAzar, CARA } from './moneda.js';

const GUARDADO = `gomita:publico:${CANAL.topico}`;
const MIO = `gomita:mio:${CANAL.topico}`;
let e = T.vacio();
let conexiones = [];
let mio = leer(MIO);
let ubicada = false; // la llave se centra sola una vez en la ronda que se juega

function leer(clave) { try { return localStorage.getItem(clave); } catch { return null; } }
function guardar(clave, valor) { try { if (valor) localStorage.setItem(clave, valor); else localStorage.removeItem(clave); } catch { /* modo privado: no es grave */ } }

/* ---------- Portada ---------- */

const linea = (texto, max, clase = '') => `<span class="linea ${clase}" data-ajustar data-max="${max}"><span>${esc(texto)}</span></span>`;
const alto = (f) => Math.round(innerHeight * f);

function portada() {
  const lista = T.listaPartidos(e);
  const vivos = lista.filter((x) => x.p.est === 'vivo').sort((x, y) => x.p.ini - y.p.ini);
  const campeon = T.equipoEn(e, e.raiz && e.partidos[e.raiz].gan ? { de: e.raiz } : null);
  const sobre = [e.nombre, e.lugar].filter(Boolean).map(esc).join(' · ');
  if (vivos.length) return vivos.slice(0, 2).map((x) => enVivo(x, sobre, vivos.length)).join('');
  if (campeon) return `<p class="sobre">${sobre}</p><h1><span class="conector">El campeón es</span>${linea(nombreDe(e, campeon), alto(0.42), 'grito')}</h1>
    <p class="acciones"><a class="boton" href="#equipo-${campeon}">Ver su camino</a></p>`;
  const sigue = T.cola(e)[0];
  if (sigue) return `<p class="sobre">${sobre}</p><h1><span class="conector">Sigue ${sigue.ronda === 'Final' ? 'la final' : `el juego ${sigue.p.n}`}</span>${linea(nombreDe(e, sigue.eq.a), alto(0.24), 'grito')}<span class="conector">contra</span>${linea(nombreDe(e, sigue.eq.b), alto(0.24), 'frente')}</h1>
    <p class="acciones"><a class="boton" href="#partido-${sigue.id}">Ver el juego</a></p>`;
  const texto = e.fase === 'inscripcion'
    ? `${plural(e.equipos.length, 'equipo anotado', 'equipos anotados')}. La llave aparece aquí apenas se sortee.`
    : e.fase === 'juego' ? 'Se está definiendo quiénes pasan a las semifinales. Deja esta página abierta: se actualiza sola.'
    : 'El torneo todavía no empieza. Deja esta página abierta: se actualiza sola.';
  return `<p class="sobre">${sobre || 'Torneo en vivo'}</p><h1>${linea('Pelotica', alto(0.36), 'grito')}${linea('de goma', alto(0.36))}</h1><p class="texto">${texto}</p>`;
}

function enVivo(x, sobre, cuantos) {
  const { p, eq } = x;
  const t = T.totales(p);
  const batea = p.outs < e.reglas.outs ? T.alBate(p) : null;
  const prim = p.prim;
  const max = Math.min(alto(cuantos > 1 ? 0.15 : 0.23), Math.round(innerWidth * 0.28));
  const fila = (l) => `<span class="lado ${l === batea ? 'batea' : ''}">${linea(nombreDe(e, eq[l]), max)}<span class="puntos" data-p="${x.id}-${l}" style="font-size:${max}px">${t[l]}</span></span>`;
  return `<p class="sobre">${sobre}</p><a class="vivo-cartel" href="#partido-${x.id}"><h1 class="tablero">${fila(prim)}${fila(T.otro(prim))}</h1></a>
    <p class="estado"><span class="etiqueta viva">En juego</span><b>${esc(x.ronda)}</b><b>${esc(momento(p, e.reglas))}</b>${outs(p, e.reglas)}${batea ? `<span>Batea ${esc(nombreDe(e, eq[batea]))}</span>` : ''}</p>
    <p class="acciones"><a class="boton" href="#partido-${x.id}">Ver la pizarra</a></p>`;
}

/* ---------- Secciones ---------- */

function seccionLlave() {
  if (!e.raiz) {
    return `<p class="texto">${e.fase === 'inscripcion' ? 'Todavía se están anotando los equipos. Cuando se sortee, la llave sale aquí.' : 'La llave sale aquí cuando el torneo empiece.'}</p>`;
  }
  if (T.conTabla(e)) {
    const { pases, empate } = T.posiciones(e);
    const cada = Object.values(e.partidos).filter((p) => p.grupo).length * 2 / e.equipos.length;
    return `<p class="texto">${Number.isInteger(cada) ? `Todos los equipos juegan ${plural(cada, 'partido', 'partidos')}. ` : ''}Los ${pases} primeros pasan a las semifinales. ${DESEMPATE}</p>${empate ? `<p class="texto"><b>Empate total por el ${empate.pos}.º puesto</b> entre ${esc(enLista(empate.ids.map((id) => nombreDe(e, id))))}. Lo decide la mesa técnica.</p>` : ''}${tabla(e, { mio })}<h3>Semifinales y final</h3>${pestanasLlave(e)}${llave(e, { mio })}`;
  }
  const ins = T.inscripcion(e);
  const nota = ins.tipo === 'cupo' ? `Inscripciones abiertas. ${ins.motivo}` : ins.tipo === 'previa' ? 'La llave está llena. Un equipo nuevo solo entra por una ronda previa.' : `Inscripciones cerradas. ${ins.motivo}`;
  return `<p class="texto">${esc(nota)}</p>${pestanasLlave(e)}${llave(e, { mio })}`;
}

function filaJuego(x, etiqueta = '') {
  const { p, eq } = x;
  const t = T.totales(p);
  const lado = (l) => `<span class="${p.gan ? (p.gan === l ? 'gano' : 'perdio') : ''} ${eq[l] && eq[l] === mio ? 'mio' : ''}">${bola(e, eq[l])}<b>${esc(nombreDe(e, eq[l]))}</b></span>`;
  return `<li><a class="renglon ${p.est}" href="#partido-${x.id}">
    <small>${etiqueta ? `<span class="etiqueta ${p.est === 'vivo' ? 'viva' : ''}">${etiqueta}</span>` : ''}Juego ${p.n} · ${esc(x.ronda)}${p.est === 'vivo' ? ` · ${esc(momento(p, e.reglas))}` : ''}${p.est === 'fin' && p.como !== 'final' ? ` · ${esc(T.COMO[p.como])}` : ''}</small>
    <span class="duelo">${lado('a')}${T.hayMarcador(p) ? `<em>${t.a}<i>-</i>${t.b}</em>` : '<em class="contra">contra</em>'}${lado('b')}</span></a></li>`;
}

function seccionJuegos() {
  if (!e.raiz) return '<p class="texto">Sin juegos por ahora.</p>';
  const lista = T.listaPartidos(e);
  const cola = T.cola(e);
  const grupo = (titulo, filas) => (filas.length ? `<h3>${titulo}</h3><ul class="renglones">${filas.join('')}</ul>` : '');
  const vivos = lista.filter((x) => x.p.est === 'vivo').sort((x, y) => x.p.ini - y.p.ini);
  const fin = lista.filter((x) => x.p.est === 'fin').sort((x, y) => y.p.fin - x.p.fin);
  return grupo('En juego', vivos.map((x) => filaJuego(x)))
    + grupo('Por jugar', cola.map((x, i) => filaJuego(x, i === 0 ? 'Sigue' : '')))
    + grupo('Resultados', fin.map((x) => filaJuego(x)));
}

function seccionEquipos() {
  if (!e.equipos.length) return '<p class="texto">Cuando se anoten los equipos, los ves aquí con sus jugadores.</p>';
  return `<ul class="equipos">${T.tabla(e).map((f) => `<li><a href="#equipo-${f.id}" class="${f.estado} ${f.id === mio ? 'mio' : ''}">${bola(e, f.id)}<b>${esc(nombreDe(e, f.id))}</b><small>${e.raiz ? esc(estadoDe(f)) : 'Anotado'}${f.id === mio ? ' · Tu equipo' : ''}</small></a></li>`).join('')}</ul>`;
}

const estadoDe = (f) => (f.estado === 'eliminado' ? `Eliminado en ${f.ronda.toLowerCase() === 'cuartos' || f.ronda === 'Octavos' || f.ronda === 'Dieciseisavos' ? f.ronda.toLowerCase() : `la ${f.ronda.toLowerCase()}`}` : T.ESTADO_EQUIPO[f.estado]);

function seccionReglas() {
  const r = { ...T.REGLAS, ...e.reglas }; // un torneo de una versión anterior no trae todos los campos
  const normas = e.normas || [];
  const extra = [
    `Si hay empate después del ${r.innings}, es muerte súbita: se juega otro inning con un corredor en segunda base, hasta que haya un ganador.`,
    r.nocaut ? `Con ${r.nocaut} carreras de ventaja ${r.desde > 1 ? `al completarse el ${r.desde}.º inning ` : ''}hay nocaut.` : '',
    r.minutos ? `Cada juego tiene un límite de ${r.minutos} minutos.` : '',
    r.oro ? 'El último inning es de oro: cada carrera vale doble.' : '',
  ].filter(Boolean);
  return `<ul class="cifras">
    <li><b>0</b><span>bates y guantes. Se batea con la mano y se fildea a mano limpia.</span></li>
    <li class="azul"><b>${r.jugadores}</b><span>${r.jugadores === 1 ? 'jugador' : 'jugadores'} por equipo en la cancha.</span></li>
    <li><b>${r.innings}</b><span>${r.innings === 1 ? 'inning' : 'innings'} por juego. Quién batea primero lo decide la moneda.</span></li>
    <li class="azul"><b>${r.outs}</b><span>${r.outs === 1 ? 'out' : 'outs'} y cambian.</span></li>
  </ul>${extra.map((t) => `<p class="texto">${t}</p>`).join('')}
  ${normas.length ? `<h3>Normas del torneo</h3><ul class="normas">${normas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  <div class="suerte"><button class="volado" type="button" data-moneda aria-label="Lanzar la moneda">${moneda()}</button>
    <div><h3>Cara o sello</h3><p class="texto">Antes de cada juego se lanza la moneda. El equipo que salga batea primero.</p><p class="cae" role="status">Tócala para probar tu suerte</p></div></div>`;
}

/** La moneda de la sección de reglas es de juguete: la que vale la lanza el organizador. */
async function probarSuerte(b) {
  if (b.classList.contains('vuela')) return;
  const dice = $('.cae', b.parentElement);
  const lado = alAzar();
  b.classList.add('vuela');
  dice.textContent = 'En el aire';
  await lanzar($('.ficha', b), lado);
  dice.className = `cae ${lado}`;
  dice.textContent = `Salió ${CARA[lado].toLowerCase()}`;
  b.classList.remove('vuela');
}

/* ---------- Detalle de un partido o un equipo ---------- */

function detallePartido(x) {
  const { p, eq } = x;
  const t = T.totales(p);
  const batea = p.est === 'vivo' && p.outs < e.reglas.outs ? T.alBate(p) : null;
  const prim = p.prim || 'a';
  const max = Math.min(alto(0.2), Math.round(innerWidth * 0.28));
  const lado = (l) => `<span class="lado ${l === batea ? 'batea' : ''} ${p.gan && p.gan !== l ? 'perdio' : ''}">${linea(quien(e, x, l), max)}${T.hayMarcador(p) ? `<span class="puntos" data-p="${x.id}-${l}" style="font-size:${max}px">${t[l]}</span>` : ''}</span>`;
  const plantilla = (l) => {
    const q = T.equipo(e, eq[l]);
    if (!q) return '';
    return `<div><h3><a href="#equipo-${q.id}">${bola(e, q.id)}${esc(q.nombre)}</a></h3>${q.jugadores.length ? `<ol class="jugadores">${q.jugadores.map((j) => `<li>${esc(j)}</li>`).join('')}</ol>` : '<p class="texto">Sin jugadores anotados.</p>'}</div>`;
  };
  return `<section class="tapa baja"><div class="cartel"><p class="sobre"><a class="volver" href="#juegos">Todos los juegos</a></p>
      <h1 class="tablero">${lado(prim)}${lado(T.otro(prim))}</h1>
      <p class="estado">${p.est === 'vivo' ? '<span class="etiqueta viva">En juego</span>' : ''}<b>${esc(x.ronda)} · Juego ${p.n}</b><b>${esc(momento(p, e.reglas))}</b>${p.est === 'vivo' ? outs(p, e.reglas) : ''}${batea ? `<span>Batea ${esc(nombreDe(e, eq[batea]))}</span>` : ''}${p.ini ? `<span>Empezó: ${hora(p.ini)}</span>` : ''}</p></div></section>
    <section class="claro"><div class="ancho"><h2>Pizarra</h2>${pizarra(e, x)}
      ${p.est === 'pend' ? '<p class="texto">Cuando empiece el juego, la pizarra se llena sola, inning por inning.</p>' : ''}
      ${p.est === 'vivo' && p.inn > e.reglas.innings ? '<p class="texto">Muerte súbita: cada equipo empieza con un corredor en segunda base.</p>' : ''}
      <div class="plantillas">${plantilla(prim)}${plantilla(T.otro(prim))}</div></div></section>`;
}

function detalleEquipo(q) {
  const f = T.tabla(e).find((x) => x.id === q.id);
  const juegos = T.listaPartidos(e).filter((x) => x.eq.a === q.id || x.eq.b === q.id).sort((x, y) => y.nivel - x.nivel || x.p.n - y.p.n);
  const es = q.id === mio;
  return `<section class="tapa baja"><div class="cartel"><p class="sobre"><a class="volver" href="#equipos">Todos los equipos</a></p>
      <h1>${linea(q.nombre, alto(0.34), 'grito')}</h1>
      <p class="estado">${bola(e, q.id)}<b>${e.raiz ? esc(estadoDe(f)) : 'Anotado'}</b>${f.pos && f.jj ? `<span>${f.pos}.º en la tabla</span>` : ''}${f.jj ? `<span>${plural(f.jg, 'ganado', 'ganados')}, ${plural(f.jp, 'perdido', 'perdidos')}</span><span>${f.cf} carreras a favor, ${f.cc} en contra</span>` : ''}</p>
      <p class="acciones"><button class="boton ${es ? 'hueco' : ''}" type="button" data-seguir="${q.id}" aria-pressed="${es}">${es ? 'Dejar de seguir' : 'Seguir a este equipo'}</button></p></div></section>
    <section class="claro"><div class="ancho"><h2>Jugadores</h2>${q.jugadores.length ? `<ol class="jugadores grande">${q.jugadores.map((j) => `<li>${esc(j)}</li>`).join('')}</ol>` : '<p class="texto">Este equipo todavía no anotó a sus jugadores.</p>'}</div></section>
    <section class="noche"><div class="ancho"><h2>Su camino</h2>${juegos.length ? `<ul class="renglones">${juegos.map((x) => filaJuego(x, x.p.est === 'vivo' ? 'En juego' : '')).join('')}</ul>` : '<p class="texto">Sale cuando se sortee la llave.</p>'}</div></section>`;
}

/* ---------- Dibujo y rutas ---------- */

const ruta = () => location.hash.slice(1).match(/^(partido|equipo)-([pe]\d+)$/);

function contenidoDetalle() {
  const r = ruta();
  if (!r) return null;
  if (r[1] === 'partido') { const x = T.listaPartidos(e).find((y) => y.id === r[2]); if (x) return detallePartido(x); } else { const q = T.equipo(e, r[2]); if (q) return detalleEquipo(q); }
  return `<section class="tapa baja"><div class="cartel"><h1>${linea('No está', alto(0.3), 'grito')}</h1><p class="texto">${e.rev ? 'Esa página ya no existe en este torneo.' : 'Buscando el torneo.'}</p><p class="acciones"><a class="boton" href="#">Ir al inicio</a></p></div></section>`;
}

function dibujar() {
  const detalle = contenidoDetalle();
  $('#inicio').hidden = detalle !== null;
  $('#detalle').hidden = detalle === null;
  document.title = e.nombre ? `${e.nombre} en vivo` : 'Pelotica de goma en vivo';
  if (detalle !== null) { if (conservarFoco($('#detalle'), detalle)) mirarInning($('#detalle')); ajustar($('#detalle')); } else {
    const marco = $('#v-llave .llave-marco');
    const corrido = marco?.scrollLeft;
    conservarFoco($('#cartel'), portada());
    $('#cancha').classList.toggle('en-juego', Boolean($('#cartel .tablero')));
    const nombreLlave = T.conTabla(e) ? 'Tabla' : 'Llave';
    $('#t-llave').textContent = `La ${nombreLlave.toLowerCase()}`;
    $('.nav a[href="#llave"]').textContent = nombreLlave;
    conservarFoco($('#v-llave'), seccionLlave());
    conservarFoco($('#v-juegos'), seccionJuegos());
    conservarFoco($('#v-equipos'), seccionEquipos());
    conservarFoco($('#v-reglas'), seccionReglas());
    const nuevo = $('#v-llave .llave-marco');
    if (nuevo && corrido !== undefined && ubicada) nuevo.scrollLeft = corrido;
    else if (nuevo) { ubicada = true; centrarLlave(nuevo); }
    ajustar($('#inicio'));
  }
  pie();
}

/** Cambia el HTML solo si es distinto, y devuelve el foco al mismo elemento si lo tenía. Dice si cambió. */
function conservarFoco(el, html) {
  if (el.ultimo === html) return false;
  const foco = el.contains(document.activeElement) ? document.activeElement : null;
  const sel = foco?.getAttribute('href') ? `[href="${foco.getAttribute('href')}"]` : foco?.dataset.seguir ? '[data-seguir]'
    : foco?.dataset.ronda ? `[data-ronda="${foco.dataset.ronda}"]` : foco?.tabIndex === 0 && foco.className ? `.${foco.classList[0]}` : null;
  el.ultimo = html;
  el.innerHTML = html;
  if (sel) $(sel, el)?.focus({ preventScroll: true });
  return true;
}

function centrarLlave(marco) {
  const x = $('.juego.vivo', marco) || $(`[data-id="${T.cola(e)[0]?.id}"]`, marco);
  if (x) marco.scrollLeft = Math.max(0, x.offsetLeft - 24);
}

let lugarInicio = 0;
function navegar(antes) {
  const veniaDeDetalle = /^#(partido|equipo)-/.test(antes);
  const cambiar = () => {
    dibujar();
    if (ruta()) { scrollTo(0, 0); $('#detalle').focus({ preventScroll: true }); return; }
    const ancla = document.getElementById(location.hash.slice(1));
    if (veniaDeDetalle && lugarInicio) scrollTo(0, lugarInicio); else if (ancla) ancla.scrollIntoView();
  };
  if (document.startViewTransition && !quieto() && (ruta() || veniaDeDetalle)) document.startViewTransition(cambiar).ready.catch(() => {}); else cambiar(); // si se corta la transición, el cambio igual ocurre
}

let hashPrevio = location.hash;
addEventListener('hashchange', () => { const antes = hashPrevio; hashPrevio = location.hash; navegar(antes); });
addEventListener('scroll', () => { if (!$('#inicio').hidden) lugarInicio = scrollY; }, { passive: true });
// En el teléfono, la barra del navegador cambia el alto al bajar: solo importa un cambio de ancho.
let anchoPrevio = innerWidth;
addEventListener('resize', () => { if (innerWidth === anchoPrevio) return; anchoPrevio = innerWidth; $$('.cartel').forEach((c) => { c.ultimo = null; }); $('#detalle').ultimo = null; dibujar(); });
document.addEventListener('click', (ev) => {
  // Al tocar el menú desde un detalle se va a esa sección; solo el botón atrás vuelve al lugar de antes.
  if (ev.target.closest('a[href^="#"]') && ruta()) lugarInicio = 0;
  const seguir = ev.target.closest('[data-seguir]');
  if (seguir) { mio = mio === seguir.dataset.seguir ? null : seguir.dataset.seguir; guardar(MIO, mio); dibujar(); }
  const suerte = ev.target.closest('[data-moneda]');
  if (suerte) probarSuerte(suerte);
  const ronda = ev.target.closest('[data-ronda]');
  if (ronda) irARonda($('#v-llave'), Number(ronda.dataset.ronda));
});

/* ---------- En vivo ---------- */

function pie() {
  const lista = conexiones.some((c) => c.lista);
  const s = $('#senal');
  s.className = `senal ${lista ? 'bien' : 'mal'}`;
  $('span', s).textContent = lista ? 'En vivo' : navigator.onLine === false ? 'Sin señal' : 'Conectando';
  const inicio = Math.min(...Object.values(e.partidos).map((p) => p.ini || Infinity));
  $('#actualizado').textContent = (Number.isFinite(inicio) ? `El torneo empezó: ${hora(inicio)} · ` : '') + (e.rev ? `${!lista ? 'Sin señal. Esto es lo último que llegó' : Number.isFinite(inicio) ? 'Última jugada' : 'Actualizado'}: ${hora(e.rev)}` : '');
  const creditos = (e.creditos || []).map((c) => `<p>${esc(c)}</p>`).join('');
  const pie = $('#creditos'); // falta si el teléfono guardó un index.html anterior
  if (pie && pie.ultimo !== creditos) { pie.ultimo = creditos; pie.innerHTML = creditos; }
}

/** Compara dos estados y anuncia lo que pasó en los partidos en juego. */
function narrar(antes, ahora) {
  const r = ruta();
  if (r?.[1] === 'equipo') return;
  const textos = [];
  const anunciar = (tipo, datos, texto) => { jugada(tipo, datos); textos.push(texto); };
  for (const x of T.listaPartidos(ahora)) {
    if (r && r[2] !== x.id) continue;
    const a = antes.partidos[x.id], p = x.p;
    if (!a) continue;
    const quien = (l) => nombreDe(ahora, x.eq[l]);
    if (a.est === 'pend' && p.est === 'vivo' && p.moneda) { anunciar('moneda', { lado: p.prim, equipo: quien(p.prim) }, `Empezó el juego: ${quien('a')} contra ${quien('b')}. Salió ${CARA[p.prim].toLowerCase()}: batea primero ${quien(p.prim)}`); continue; }
    if (a.est === 'pend' && p.est === 'vivo') { anunciar('inicio', { equipo: `${quien('a')} contra ${quien('b')}` }, `Empezó el juego: ${quien('a')} contra ${quien('b')}`); continue; }
    if (a.est !== 'fin' && p.est === 'fin') { anunciar('fin', { equipo: quien(p.gan) }, `Terminó el juego. Ganó ${quien(p.gan)}`); continue; }
    if (a.est !== 'vivo' || p.est !== 'vivo') continue;
    const t0 = T.totales(a), t1 = T.totales(p);
    for (const l of ['a', 'b']) {
      const n = t1[l] - t0[l];
      if (n > 0 && n <= 8) { anunciar('carrera', { n, equipo: quien(l) }, `${plural(n, 'carrera', 'carreras')} de ${quien(l)}. Va ${t1.a} a ${t1.b}`); saltarPuntos(`${x.id}-${l}`); }
    }
    if (a.inn !== p.inn || a.mitad !== p.mitad) { if (p.inn * 2 + p.mitad > a.inn * 2 + a.mitad) anunciar('cambio', { equipo: quien(T.alBate(p)) }, `Cambio. Batea ${quien(T.alBate(p))}`); } else if (p.outs > a.outs && p.outs < ahora.reglas.outs) anunciar('out', { n: p.outs, de: ahora.reglas.outs }, plural(p.outs, 'out', 'outs'));
  }
  if (textos.length) $('#aviso').textContent = textos.join('. ');
}

function saltarPuntos(clave) {
  if (quieto()) return;
  for (const el of $$(`[data-p="${clave}"]`)) el.animate([{ transform: 'translateY(45%) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.34,1.56,.64,1)', delay: 900, fill: 'backwards' });
}

function recibir(nuevo, { narra = true } = {}) {
  if (nuevo.rev <= e.rev) { pie(); return; }
  const antes = e;
  e = nuevo;
  guardar(GUARDADO, JSON.stringify(e));
  dibujar();
  // Solo se anima lo que se vio pasar: ni la primera carga ni lo que cambió con la página oculta.
  if (narra && antes.rev && antes.raiz === e.raiz && document.visibilityState === 'visible') narrar(antes, e);
}

const eventos = { alEstado: (s) => recibir(s), alCambio: () => pie() };
function arrancarCanal() {
  if (!globalThis.crypto?.subtle) { $('span', $('#senal')).textContent = 'Abre la página con https'; return; }
  conexiones = conectar(CANAL, SERVIDORES.slice(0, 2), eventos);
  const reserva = setInterval(() => {
    if (conexiones.some((c) => c.lista && c.rev)) return; // conectado y con el torneo en la mano
    clearInterval(reserva);
    conexiones = [...conexiones, ...conectar(CANAL, SERVIDORES.slice(2), eventos)];
  }, 9000);
}

try { const g = JSON.parse(leer(GUARDADO)); if (g?.v === 1) e = g; } catch { /* copia dañada: se espera el canal */ }
$('#cuadrito').innerHTML = cuadrito();
dibujar();
if (!ruta()) document.getElementById(location.hash.slice(1))?.scrollIntoView();
document.fonts?.ready.then(() => ajustar());
gomita($('#cancha'));
arrancarCanal();
// Resultados fijos: si el organizador subió estado.json al sitio, se ven aunque el canal ya no exista.
fetch('estado.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : 'null')).then((t) => leerSobre(CANAL, t)).then((s) => { if (s) recibir(s, { narra: false }); }).catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
