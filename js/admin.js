// Panel del organizador. Cada acción cambia el estado, lo guarda en este teléfono y lo publica firmado.
import * as T from './torneo.js';
import { CANAL, SERVIDORES } from './config.js';
import { abrirCandado, comparar, conectar, firmar } from './canal.js';
import { $, $$, esc, nombreDe, bola, momento, outs, pizarra, llave, pestanasLlave, irARonda, ajustar, mirarInning, plural, enLista, tabla, DESEMPATE } from './ui.js';
import { moneda, lanzar, alAzar, CARA } from './moneda.js';
import { armarCallejeros, NOMBRE, RESUMEN } from './callejeros.js';
import qrcode from './vendor/qrcode.mjs';

const CLAVE = { codigo: `gomita:codigo:${CANAL.topico}`, estado: `gomita:panel:${CANAL.topico}`, historial: `gomita:historial:${CANAL.topico}`, canal: `gomita:canal:${CANAL.topico}` };
const PASOS = 30;
let e = T.vacio();
let historial = [];
let llaveFirma = null;
let conexiones = [];
let listo = false;       // ya se sabe si hay un torneo en el canal
let visto = 0;           // última versión que pasó por el canal
let conocidas = [];      // versiones que este panel hizo o recibió
let choque = null;       // versión de otro teléfono que espera la decisión del organizador
let borrador = {};       // lo que se va escribiendo al inscribir un equipo
let despierto = null;

const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const urlPublica = () => new URL('./', location.href).href;

/* ---------- Estado y publicación ---------- */

function guardarLocal() {
  try {
    localStorage.setItem(CLAVE.estado, JSON.stringify(e));
    localStorage.setItem(CLAVE.historial, JSON.stringify(historial));
    localStorage.setItem(CLAVE.canal, JSON.stringify({ visto, conocidas }));
  } catch { avisar('Este teléfono no deja guardar. Descarga un respaldo en Reportes.'); }
}

/** Aplica un cambio. `accion` recibe el estado y devuelve el nuevo; si lanza un error, se muestra y nada cambia. */
function aplicar(accion, mensaje) {
  let nuevo;
  try { nuevo = accion(e); } catch (err) { avisar(err.message); return false; }
  historial.push(e);
  historial = historial.slice(-PASOS);
  fijar(nuevo);
  if (mensaje) avisar(mensaje);
  return true;
}

const conocer = (rev) => { if (!conocidas.includes(rev)) conocidas = [...conocidas, rev].slice(-200); };

function fijar(nuevo) {
  e = { ...nuevo, rev: Math.max(e.rev + 1, visto + 1, Date.now()) };
  conocer(e.rev);
  guardarLocal();
  dibujar();
  publicar();
}

/** Con un id, solo deshace si el último cambio fue en ese partido: puede haber dos juegos a la vez. */
function deshacer(id) {
  const anterior = historial.at(-1);
  if (!anterior) { avisar('No hay nada que deshacer.'); return; }
  if (id && JSON.stringify(anterior.partidos[id]) === JSON.stringify(e.partidos[id])) { avisar('Lo último no fue en este juego. Para deshacerlo, ve a Juegos.'); return; }
  historial.pop();
  fijar(anterior);
  avisar('Se deshizo el último cambio.');
}

let espera = 0;
function publicar() {
  clearTimeout(espera);
  espera = setTimeout(async () => {
    if (!e.rev || choque) return;
    const rev = e.rev;
    const texto = await firmar(llaveFirma, e);
    if (rev !== e.rev || choque) return; // ya viene otro cambio detrás
    // Nunca se escribe en un servidor sin haber leído antes lo que guarda.
    for (const c of conexiones) if (c.leida && c.rev !== rev) c.publicar(texto);
    senal();
  }, 250);
}

function recibir(estado) {
  const que = comparar(estado.rev, { actual: e.rev, visto, conocidas });
  if (que === 'igual') visto = Math.max(visto, estado.rev);
  else if (que === 'vieja') reponer();
  else if (que === 'choque') { resolverChoque(estado); return; } else {
    visto = estado.rev;
    conocer(estado.rev);
    if (listo && e.rev) { historial = [...historial, e].slice(-PASOS); avisar('El torneo se actualizó desde otro teléfono.'); }
    e = estado;
    guardarLocal();
    if (listo) dibujar();
  }
  senal();
}

/** Dos teléfonos cambiaron el torneo por separado. Se elige una versión; la otra queda a un Deshacer de distancia. */
async function resolverChoque(estado) {
  if (choque) { if (estado.rev > choque.rev) choque = estado; return; }
  choque = estado;
  const resumen = (x) => `${plural(x.equipos.length, 'equipo', 'equipos')}, ${plural(Object.values(x.partidos).filter((p) => p.est === 'fin').length, 'juego terminado', 'juegos terminados')}`;
  const hora = (x) => new Date(x.rev).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
  let cual = null;
  while (!cual) {
    cual = await preguntar({
      titulo: 'Hay dos versiones',
      html: `<p class="texto">El torneo cambió en otro teléfono y también en este. Elige cuál sigue.</p>
        <p class="texto"><b>La del otro teléfono:</b> ${resumen(choque)}. Último cambio: ${hora(choque)}</p><p class="texto"><b>La de este teléfono:</b> ${resumen(e)}. Último cambio: ${hora(e)}</p>`,
      botones: [['otro', 'Seguir con la del otro'], ['este', 'Seguir con la de este', 'hueco']],
    });
  }
  const suya = choque;
  choque = null;
  visto = Math.max(visto, suya.rev);
  conocer(suya.rev);
  historial = [...historial, cual === 'otro' ? e : suya].slice(-PASOS);
  fijar(cual === 'otro' ? suya : e);
  avisar('Listo. La otra versión se recupera con Deshacer.');
}

/** Si algún servidor guarda otra cosa (o nada), se le repone lo actual. */
function ponerAlDia() {
  senal();
  if (listo && conexiones.some((c) => c.leida && c.rev !== e.rev)) publicar();
}
let reposicion = 0;
function reponer() { reposicion ||= setTimeout(() => { reposicion = 0; ponerAlDia(); }, 3000); }
// Los servidores son públicos: cada minuto se comprueba que sigan guardando el torneo.
setInterval(() => { if (listo && e.rev) conexiones.forEach((c) => c.revisar()); }, 60000);

function senal() {
  const s = $('#senal');
  if (!llaveFirma) { s.className = 'senal'; $('span', s).textContent = ''; return; }
  const al = conexiones.some((c) => c.lista && c.rev === e.rev);
  const hay = conexiones.some((c) => c.lista);
  s.className = `senal ${al || (hay && !e.rev) ? 'bien' : ''}`;
  $('span', s).textContent = !hay ? 'Sin señal: se guarda aquí' : al || !e.rev ? 'Publicado en vivo' : 'Publicando';
}

/* ---------- Avisos y diálogos ---------- */

let reloj = 0;
function avisar(texto) {
  $('.tostada')?.remove();
  clearTimeout(reloj);
  const t = document.createElement('div');
  t.className = 'tostada';
  t.textContent = texto;
  ($('#dialogo').open ? $('#dialogo') : document.body).append(t);
  $('#aviso').textContent = texto;
  reloj = setTimeout(() => t.remove(), 3800);
}

/** Abre un diálogo. Devuelve el valor del botón elegido, o null si se cierra. */
function preguntar({ titulo, html = '', botones, alAbrir }) {
  const d = $('#dialogo');
  if (d.open) d.oncancel?.(new Event('cancel'));
  const nacio = Date.now();
  d.innerHTML = `<h2>${titulo}</h2>${html}<p class="error" role="alert"></p><div class="botones">${botones.map(([v, t, c = '']) => `<button type="button" class="boton ${c}" data-v="${v}">${esc(t)}</button>`).join('')}</div>`;
  d.setAttribute('aria-label', d.querySelector('h2').textContent);
  return new Promise((resolver) => {
    const fin = (v) => { d.onclick = d.oncancel = d.onclose = null; d.close(); resolver(v); };
    d.onclick = async (ev) => {
      const b = ev.target.closest('[data-v]');
      if (!b || Date.now() - nacio < 400) return; // el segundo toque de un doble toque no elige nada
      if (b.dataset.v === '') { fin(null); return; }
      if (alAbrir?.validar && b.dataset.v === 'ok') {
        // Si validar no devuelve nada, el diálogo sigue abierto.
        try { const v = await alAbrir.validar(d, b); if (v !== undefined) fin(v); } catch (err) { $('.error', d).textContent = err.message; }
        return;
      }
      fin(b.dataset.v);
    };
    d.oncancel = (ev) => { ev.preventDefault(); fin(null); };
    d.onclose = () => { if (!d.open) fin(null); }; // el navegador puede cerrarlo a la fuerza con Esc
    d.showModal();
  });
}
const confirmar = async (titulo, texto, si = 'Sí, continuar', no = 'Cancelar') => (await preguntar({ titulo, html: `<p class="texto">${texto}</p>`, botones: [['si', si], ['', no, 'hueco']] })) === 'si';

/* ---------- Vistas ---------- */

const boton = (ac, texto, { id = '', clase = '', extra = '' } = {}) => `<button type="button" class="boton ${clase}" data-ac="${ac}" data-id="${id}" ${extra}>${esc(texto)}</button>`;

function vistaEntrada() {
  return `<form class="entrada" data-form="entrar"><h1>Panel del torneo</h1>
    <label class="campo-f"><span>Código del organizador</span><input name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>
    <p class="error" role="alert"></p><button class="boton" type="submit">Entrar</button>
    <p class="texto" style="margin-top:28px"><a href="index.html">Solo quiero ver los juegos</a></p></form>`;
}

const camposReglas = (r) => `<div class="trio">
    <label class="campo-f"><span>Jugadores en la cancha</span><select name="jugadores">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === r.jugadores ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="campo-f"><span>Innings</span><select name="innings">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<option ${n === r.innings ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="campo-f"><span>Outs por turno</span><select name="outs">${[1, 2, 3, 4].map((n) => `<option ${n === r.outs ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="campo-f"><span>Nocaut</span><input name="nocaut" type="number" inputmode="numeric" min="0" max="50" value="${r.nocaut}"><small>Carreras de ventaja${r.desde > 1 ? ` al completarse el ${r.desde}.º inning` : ''}. 0 lo apaga.</small></label>
    <label class="campo-f"><span>Límite de tiempo</span><input name="minutos" type="number" inputmode="numeric" min="0" max="240" value="${r.minutos}"><small>Minutos por juego. 0 lo apaga.</small></label></div>
    <label class="casilla"><input type="checkbox" name="oro" ${r.oro ? 'checked' : ''}><span>Inning de oro<small>En el último inning cada carrera vale doble.</small></span></label>
    <label class="casilla"><input type="checkbox" name="tercero" ${r.tercero ? 'checked' : ''}><span>Juego por el tercer lugar<small>Lo juegan los que pierden las semifinales.</small></span></label>`;
const camposTorneo = (x) => `<label class="campo-f"><span>Nombre del torneo</span><input name="nombre" maxlength="60" value="${esc(x.nombre)}" required></label>
    <div class="trio"><label class="campo-f"><span>Lugar</span><input name="lugar" maxlength="60" value="${esc(x.lugar)}"></label>
    <label class="campo-f"><span>Fecha</span><input name="fecha" type="date" value="${esc(x.fecha)}"></label></div>`;

function vistaNuevo() {
  const hoy = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `<h1>Nuevo torneo</h1><div class="semaforo cupo"><b>${esc(NOMBRE)}</b><span>${esc(RESUMEN)} Con el calendario y las normas de la carpeta del coordinador.</span><div class="botones">${boton('callejeros', 'Armar este torneo')}</div></div>
    <h2>O arma uno distinto</h2><form class="formulario" data-form="crear">${camposTorneo({ nombre: '', lugar: '', fecha: hoy })}${camposReglas(T.REGLAS)}
    <p class="error" role="alert"></p><div class="botones"><button class="boton" type="submit">Abrir inscripciones</button></div></form>
    <h2>¿Ya tenías uno?</h2><p class="texto">Carga el respaldo que descargaste en Reportes.</p><div class="botones">${boton('cargar', 'Cargar respaldo', { clase: 'hueco' })}</div>`;
}

/** Con tabla no hay inscripciones que anunciar: lo que importa es si un empate total frena las semifinales. */
function avisoTabla() {
  const { empate } = T.posiciones(e);
  if (!empate) return '';
  return `<div class="semaforo previa"><b>Empate total por el ${empate.pos}.º puesto</b><span>${esc(enLista(empate.ids.map((id) => nombreDe(e, id))))} quedaron iguales en juegos ganados, diferencia y carreras anotadas. Decide la mesa técnica: toca al que queda ${empate.pos}.º.</span>
    <div class="botones">${empate.ids.map((id) => boton('desempatar', nombreDe(e, id), { id })).join('')}</div></div>`;
}

const TITULO_INS = { sorteo: 'Inscripciones abiertas', cupo: 'Todavía cabe un equipo', previa: 'Llave llena, con opción de previa' };
const semaforo = () => { if (T.conTabla(e)) return avisoTabla(); const i = T.inscripcion(e); return `<div class="semaforo ${i.tipo || 'cerrada'}"><b>${i.abierta ? TITULO_INS[i.tipo] : 'Inscripciones cerradas'}</b><span>${esc(i.motivo)}</span></div>`; };

function vistaEquipos() {
  const i = T.inscripcion(e);
  const previo = e.fase === 'inscripcion';
  const form = i.abierta ? `<form class="formulario" data-form="equipo"><label class="campo-f"><span>Nombre del equipo</span><input name="nombre" maxlength="28" autocomplete="off" required></label>
      <label class="campo-f"><span>Jugadores</span><textarea name="jugadores" placeholder="Uno por línea"></textarea><small>Puedes dejarlo vacío y anotarlos después. El público ve estos nombres.</small></label>
      <p class="error" role="alert"></p><button class="boton" type="submit">${previo ? 'Anotar equipo' : 'Inscribir y sortear rival'}</button></form>` : '';
  const filas = e.equipos.map((q) => `<li><span class="quien"><b>${bola(e, q.id)}${esc(q.nombre)}</b><small>${q.jugadores.length ? esc(q.jugadores.join(', ')) : 'Sin jugadores anotados'}${q.tarde ? '. Entró con la llave sorteada' : ''}</small></span>
      <span class="botones">${boton('editar', 'Editar', { id: q.id, clase: 'hueco' })}${previo ? boton('quitar', 'Quitar', { id: q.id, clase: 'hueco' }) : ''}</span></li>`).join('');
  return `<h1>Equipos</h1>${semaforo()}<div class="dos"><div>${form}</div><div><h2 style="margin-top:0">${plural(e.equipos.length, 'equipo', 'equipos')}</h2><ul class="lista">${filas}</ul>
    ${previo ? `<div class="botones">${boton('sortear', 'Sortear la llave', { clase: 'sol', extra: e.equipos.length < 2 ? 'disabled' : '' })}</div>` : ''}</div></div>`;
}

function filaJuego(x, acciones) {
  const { p, eq } = x;
  const t = T.totales(p);
  return `<li><span class="quien"><small>Juego ${p.n} · ${esc(x.ronda)} · ${esc(momento(p, e.reglas))}${p.gan ? ` · Ganó ${esc(nombreDe(e, eq[p.gan]))}` : ''}</small><b>${bola(e, eq.a)}${esc(nombreDe(e, eq.a))}</b> ${T.hayMarcador(p) ? `${t.a} a ${t.b}` : 'contra'} <b>${bola(e, eq.b)}${esc(nombreDe(e, eq.b))}</b></span><span class="botones">${acciones}</span></li>`;
}

function vistaJuegos() {
  if (e.fase === 'inscripcion') {
    return `<h1>${esc(e.nombre)}</h1>${semaforo()}<p class="texto">Anota los equipos y después sortea la llave. Van ${e.equipos.length}.</p>
      <div class="botones"><a class="boton" href="#equipos">Anotar equipos</a>${e.equipos.length > 1 ? boton('sortear', 'Sortear la llave', { clase: 'sol' }) : ''}</div>`;
  }
  const lista = T.listaPartidos(e);
  const cola = T.cola(e);
  const vivos = lista.filter((x) => x.p.est === 'vivo');
  const fin = lista.filter((x) => x.p.est === 'fin').sort((x, y) => y.p.fin - x.p.fin);
  const falta = lista.filter((x) => x.p.est === 'pend' && !(x.eq.a && x.eq.b));
  const campeon = e.partidos[e.raiz].gan ? T.equipoEn(e, { de: e.raiz }) : null;
  const grupo = (titulo, filas) => (filas.length ? `<h2>${titulo}</h2><ul class="lista">${filas.join('')}</ul>` : '');
  return `<h1>${campeon ? `Campeón: ${esc(nombreDe(e, campeon))}` : esc(e.nombre)}</h1>${semaforo()}
    ${grupo('En juego', vivos.map((x) => filaJuego(x, `<a class="boton sol" href="#control-${x.id}">Controlar</a>`)))}
    ${grupo('Por jugar, en orden', cola.map((x, i) => filaJuego(x, boton('iniciar', 'Empezar', { id: x.id, clase: i ? 'hueco' : '' }) + boton('forfait', 'Forfait', { id: x.id, clase: 'hueco' }))))}
    ${falta.length ? `<p class="texto">${T.conTabla(e) ? 'Las semifinales y la final se arman solas con los resultados.' : `${plural(falta.length, 'juego espera', 'juegos esperan')} a los ganadores.`}</p>` : ''}
    ${grupo('Terminados', fin.map((x) => filaJuego(x, (x.p.ent ? boton('corregir', 'Corregir', { id: x.id, clase: 'hueco' }) : '') + boton('reabrir', 'Reabrir', { id: x.id, clase: 'hueco' }))))}
    ${historial.length ? `<div class="botones">${boton('deshacer', 'Deshacer lo último', { clase: 'hueco' })}</div>` : ''}`;
}

function vistaControl(id) {
  const x = T.listaPartidos(e).find((y) => y.id === id);
  if (!x || x.p.est !== 'vivo') return `<h1>Ese juego no está en curso</h1><div class="botones"><a class="boton" href="#juegos">Ver los juegos</a></div>`;
  const { p, eq } = x;
  const r = e.reglas;
  const t = T.totales(p);
  const v = T.veredicto(p, r);
  const cumplido = p.outs >= r.outs;
  const batea = cumplido ? null : T.alBate(p);
  const valor = T.valorCarrera(p, r);
  const lado = (l) => `<div class="lado ${l === batea ? 'batea' : ''}"><span class="linea" data-ajustar data-max="52"><span>${esc(nombreDe(e, eq[l]))}</span></span><span class="puntos">${t[l]}</span></div>`;
  return `<div class="control"><p><a class="volver" style="color:inherit" href="#juegos">Todos los juegos</a></p>
    <div class="mesa"><small>${esc(x.ronda)} · Juego ${p.n}</small>${lado(p.prim)}${lado(T.otro(p.prim))}
      <p class="estado"><b>${esc(momento(p, r))}</b>${outs(p, r)}</p><p class="reloj" data-ini="${Number(p.ini) || 0}"></p></div>
    ${v ? `<div class="veredicto"><span><b>Gana ${esc(nombreDe(e, eq[v.gan]))}</b>${esc(T.COMO[v.como])}</span>${boton('terminar', 'Terminar juego', { id })}</div>` : ''}
    <div class="teclas"><button type="button" class="tecla out" data-ac="out" data-id="${id}" ${cumplido ? 'disabled' : ''}>Out<small>${cumplido ? 'Juego cumplido' : `Van ${p.outs} de ${r.outs}`}</small></button>
      <button type="button" class="tecla carrera" data-ac="carrera" data-id="${id}" ${cumplido ? 'disabled' : ''}>+${valor}<small>${cumplido ? 'Juego cumplido' : `Carrera de ${esc(nombreDe(e, eq[batea]))}`}</small></button></div>
    <div class="botones">${boton('deshacer', 'Deshacer', { id, clase: 'hueco', extra: historial.length ? '' : 'disabled' })}${boton('menos', 'Quitar carrera', { id, clase: 'hueco', extra: cumplido ? 'disabled' : '' })}${boton('corregir', 'Corregir pizarra', { id, clase: 'hueco' })}${v ? '' : boton('terminar', 'Terminar antes', { id, clase: 'hueco' })}${boton('forfait', 'Forfait', { id, clase: 'hueco' })}</div>
    ${p.inn > r.innings ? '<p class="texto" style="margin-top:14px">Muerte súbita: pon un corredor en segunda base.</p>' : ''}
    ${pizarra(e, x)}</div>`;
}

function vistaLlave() {
  if (!e.raiz) return `<h1>Llave</h1>${semaforo()}<p class="texto">La llave aparece cuando la sortees.</p>`;
  const dibujo = llave(e, { enlace: (id) => (e.partidos[id].est === 'vivo' ? `#control-${id}` : '#juegos') });
  if (T.conTabla(e)) return `<h1>Tabla</h1>${semaforo()}<p class="texto">${DESEMPATE}</p>${tabla(e)}<h2>Semifinales y final</h2>${pestanasLlave(e)}${dibujo}`;
  const libre = !Object.values(e.partidos).some(T.empezado);
  return `<h1>Llave</h1>${semaforo()}${pestanasLlave(e)}${dibujo}
    ${libre ? `<p class="texto">Mientras no empiece ningún juego, puedes repetir el sorteo.</p><div class="botones">${boton('sortear', 'Volver a sortear', { clase: 'hueco' })}${boton('anular', 'Anular el sorteo', { clase: 'hueco' })}</div>` : ''}`;
}

function vistaReportes() {
  const lista = e.raiz ? T.listaPartidos(e).filter((x) => x.p.est !== 'pend').sort((x, y) => x.p.n - y.p.n) : [];
  return `<h1>Reportes</h1><div class="dos"><div><h2 style="margin-top:0">Del torneo</h2><p class="texto">Los CSV se abren en Excel o en Google Sheets.</p>
      <div class="botones">${e.raiz ? boton('csv', 'Juegos por inning (CSV)') : ''}${T.conTabla(e) ? boton('csv-tabla', 'Tabla de posiciones (CSV)', { clase: 'hueco' }) : ''}${boton('csv-equipos', 'Equipos y récord (CSV)', { clase: 'hueco' })}${boton('imprimir', 'Imprimir o guardar PDF', { clase: 'hueco' })}</div>
      <h2>Respaldo</h2><p class="texto">Guarda el torneo completo en un archivo. Sirve para seguir desde otro teléfono o para revisarlo después.</p>
      <div class="botones">${boton('respaldo', 'Descargar respaldo', { clase: 'hueco' })}${boton('cargar', 'Cargar respaldo', { clase: 'hueco' })}</div>
      <h2>Resultados para siempre</h2><p class="texto">El canal en vivo es temporal. Para que el sitio siga mostrando los resultados, descarga este archivo y reemplaza <b>estado.json</b> en el repositorio.</p>
      <div class="botones">${boton('fijar', 'Descargar estado.json', { clase: 'hueco' })}</div></div>
    <div><h2 style="margin-top:0">De un partido</h2>${lista.length ? `<ul class="lista">${lista.map((x) => filaJuego(x, boton('csv', 'CSV', { id: x.id, clase: 'hueco' }) + boton('imprimir', 'Imprimir', { id: x.id, clase: 'hueco' }))).join('')}</ul>` : '<p class="texto">Aquí salen los partidos cuando empiecen.</p>'}</div></div>`;
}

function dibujoQr(texto) {
  const q = qrcode(0, 'M');
  q.addData(texto); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (q.isDark(f, c)) d += `M${c + 4} ${f + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Código QR de ${esc(texto)}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`;
}

function vistaAjustes() {
  const local = /^(localhost|127\.)/.test(location.hostname);
  return `<h1>Ajustes</h1><div class="dos"><div><h2 style="margin-top:0">QR para el público</h2><div class="qr">${dibujoQr(urlPublica())}</div>
      <p class="texto" style="margin-top:12px;overflow-wrap:anywhere">${esc(urlPublica())}</p>${local ? '<p class="error">Este QR apunta a tu computadora. Ábrelo desde el sitio publicado antes de imprimirlo.</p>' : ''}
      <div class="botones">${boton('afiche', 'Imprimir afiche con QR')}${boton('copiar', 'Copiar enlace', { clase: 'hueco' })}</div></div>
    <div><h2 style="margin-top:0">Torneo</h2><form data-form="ajustes">${camposTorneo(e)}${camposReglas({ ...T.REGLAS, ...e.reglas })}
      <label class="campo-f"><span>Normas del torneo</span><textarea name="normas" placeholder="Una por línea">${esc((e.normas || []).join('\n'))}</textarea><small>Lo que decidan los árbitros. El público las ve en «Así se juega» apenas guardes.</small></label>
      <label class="campo-f"><span>Organizan, patrocinan y dedicatoria</span><textarea name="creditos" placeholder="Una línea para cada uno">${esc((e.creditos || []).join('\n'))}</textarea><small>Sale al pie de la página del público.</small></label>
      ${T.conTabla(e) ? '' : `<label class="casilla"><input type="checkbox" name="cerrado" ${e.cerrado ? 'checked' : ''}><span>Cerrar inscripciones<small>Con la llave sorteada, nadie más entra aunque queden pases libres.</small></span></label>`}
      <p class="error" role="alert"></p><button class="boton" type="submit">Guardar ajustes</button></form></div></div>
    <h2>Terminar aquí</h2><div class="botones">${boton('nuevo', 'Empezar otro torneo', { clase: 'hueco' })}${boton('salir', 'Salir del panel', { clase: 'hueco' })}</div>`;
}

const VISTAS = { juegos: vistaJuegos, equipos: vistaEquipos, llave: vistaLlave, reportes: vistaReportes, ajustes: vistaAjustes };

function dibujar() {
  const v = $('#vista');
  const control = location.hash.match(/^#control-(p\d+)$/)?.[1];
  const cual = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'juegos';
  $('#abajo').hidden = !llaveFirma || !listo || e.fase === 'sin';
  $('#abajo a[href="#llave"]').textContent = T.conTabla(e) ? 'Tabla' : 'Llave';
  for (const a of $$('#abajo a')) { if (!control && a.hash === `#${cual}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (!llaveFirma) v.innerHTML = vistaEntrada();
  else if (!listo) v.innerHTML = '<div class="entrada"><h1>Un momento</h1><p class="texto" id="buscando">Buscando si ya hay un torneo en vivo.</p></div>';
  else if (e.fase === 'sin') v.innerHTML = vistaNuevo();
  else {
    const marco = $('.llave-marco', v)?.scrollLeft;
    const foco = document.activeElement?.dataset?.ac && [document.activeElement.dataset.ac, document.activeElement.dataset.id];
    // Lo que se esté escribiendo no se pierde si el estado cambia por otro lado.
    for (const c of $$('form[data-form="equipo"] [name]', v)) borrador[c.name] = c.value;
    const sinGuardar = $$('form[data-form="ajustes"] textarea', v).filter((c) => c.value !== c.defaultValue).map((c) => [c.name, c.value]);
    v.innerHTML = control ? vistaControl(control) : VISTAS[cual]();
    for (const [n, valor] of Object.entries(borrador)) { const c = $(`form[data-form="equipo"] [name="${n}"]`, v); if (c) c.value = valor; }
    for (const [n, valor] of sinGuardar) { const c = $(`form[data-form="ajustes"] [name="${n}"]`, v); if (c) c.value = valor; }
    if (marco) $('.llave-marco', v)?.scrollTo(marco, 0);
    mirarInning(v);
    if (foco) $(`[data-ac="${foco[0]}"][data-id="${foco[1]}"]`, v)?.focus({ preventScroll: true });
  }
  ajustar(v);
  relojes();
  vigilia(Boolean(control && e.partidos[control]?.est === 'vivo'));
  senal();
}

/** Cuánto lleva el juego. El límite solo avisa: terminarlo lo decide el árbitro. */
function relojes() {
  for (const r of $$('[data-ini]')) {
    const van = Math.max(0, Math.floor((Date.now() - r.dataset.ini) / 60000)), tope = e.reglas.minutos;
    const pasado = Boolean(tope) && van >= tope;
    const texto = pasado ? `Se cumplieron los ${tope} minutos: van ${van}. Decide el árbitro.` : `Van ${van}${tope ? ` de ${tope}` : ''} minutos`;
    if (r.textContent !== texto) r.textContent = texto;
    r.classList.toggle('pasado', pasado);
  }
}
setInterval(relojes, 5000);

/** Mientras se controla un partido, la pantalla no se apaga. */
async function vigilia(quiero) {
  try {
    if (quiero && !despierto && document.visibilityState === 'visible') {
      despierto = await navigator.wakeLock?.request('screen');
      despierto?.addEventListener('release', () => { despierto = null; });
    } else if (!quiero && despierto) await despierto.release();
  } catch { /* sin permiso o sin soporte: solo se pierde la comodidad */ }
}

/* ---------- Acciones ---------- */

function descargar(nombre, contenido, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const archivo = (que, ext) => `${e.nombre || 'torneo'}-${que}`.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + `.${ext}`;
const respaldar = () => descargar(archivo(`respaldo-${new Date().toISOString().slice(0, 16)}`, 'json'), JSON.stringify(e), 'application/json');

function imprimir(html) {
  $('#impresion').innerHTML = html;
  document.fonts.ready.then(() => print());
}

function reporteImpreso(solo) {
  const lista = e.raiz ? T.listaPartidos(e).filter((x) => (solo ? x.id === solo : true)).sort((x, y) => x.p.n - y.p.n) : [];
  const tablas = lista.map(({ p, eq, ronda }) => {
    const cols = Math.max(e.reglas.innings, p.inn || 0);
    const t = T.totales(p);
    const prim = p.prim || 'a';
    const fila = (l) => `<tr><td>${esc(nombreDe(e, eq[l]))}${p.gan === l ? ' (ganó)' : ''}</td>${Array.from({ length: cols }, (_, i) => `<td>${p.ent?.[l][i] ?? ''}</td>`).join('')}<td><b>${T.hayMarcador(p) ? t[l] : ''}</b></td></tr>`;
    return `<h2>Juego ${p.n} · ${esc(ronda)}</h2><p>${esc(momento(p, e.reglas))}${p.ini ? ` · ${new Date(p.ini).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</p>
      <table><tr><th>Equipo</th>${Array.from({ length: cols }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>C</th></tr>${fila(prim)}${fila(T.otro(prim))}</table>`;
  }).join('');
  const clasificatoria = solo || !T.conTabla(e) ? '' : `<h2>Tabla de posiciones</h2><table><tr><th>Equipo</th><th>Pos.</th><th>JJ</th><th>JG</th><th>JP</th><th>CA</th><th>CP</th><th>DIF</th></tr>${T.posiciones(e).filas.map((f) => `<tr><td>${esc(nombreDe(e, f.id))}</td><td>${f.pos}</td><td>${f.jj}</td><td>${f.jg}</td><td>${f.jp}</td><td>${f.ca}</td><td>${f.cp}</td><td>${f.dif}</td></tr>`).join('')}</table>`;
  const posiciones = solo ? '' : `<h2>${clasificatoria ? 'Todo el torneo' : 'Posiciones'}</h2><table><tr><th>Equipo</th><th>Estado</th><th>JJ</th><th>JG</th><th>JP</th><th>CF</th><th>CC</th></tr>${T.tabla(e).map((f) => `<tr><td>${esc(nombreDe(e, f.id))}</td><td>${T.ESTADO_EQUIPO[f.estado]}${f.ronda ? ` (${esc(f.ronda)})` : ''}</td><td>${f.jj}</td><td>${f.jg}</td><td>${f.jp}</td><td>${f.cf}</td><td>${f.cc}</td></tr>`).join('')}</table>`;
  return `<h1>${esc(e.nombre)}</h1><p>${[e.lugar, e.fecha && e.fecha.split('-').reverse().join('/')].filter(Boolean).map(esc).join(' · ')}</p>${clasificatoria}${posiciones}${tablas}`;
}

const elegirLado = (id, titulo, html, si) => {
  const { eq } = T.listaPartidos(e).find((x) => x.id === id);
  return preguntar({ titulo, html, botones: [['a', si(nombreDe(e, eq.a))], ['b', si(nombreDe(e, eq.b))], ['', 'Cancelar', 'hueco']] });
};

const ACCIONES = {
  deshacer,
  callejeros() { if (aplicar(armarCallejeros, 'Torneo armado.')) location.hash = 'juegos'; },
  async desempatar(id) {
    const { pos } = T.posiciones(e).empate;
    if (await confirmar(`¿Queda ${pos}.º ${esc(nombreDe(e, id))}?`, 'Es lo que decidió la mesa técnica. Con eso se arma la semifinal.', 'Sí, queda ahí')) aplicar((x) => T.desempatar(x, id));
  },
  async sortear() {
    if (e.raiz && !await confirmar('¿Sortear otra vez?', 'La llave actual se borra y sale una nueva al azar.', 'Sí, sortear')) return;
    if (aplicar((x) => T.sortear(x), 'Llave sorteada.')) location.hash = 'llave';
  },
  async anular() {
    if (await confirmar('¿Anular el sorteo?', 'Vuelves a las inscripciones con los mismos equipos.', 'Sí, anular')) aplicar(T.anularSorteo);
  },
  async quitar(id) {
    if (await confirmar(`¿Quitar a ${esc(nombreDe(e, id))}?`, 'Se borra de la lista con sus jugadores.', 'Sí, quitar')) aplicar((x) => T.quitarEquipo(x, id));
  },
  async editar(id) {
    const q = T.equipo(e, id);
    const datos = await preguntar({
      titulo: 'Editar equipo',
      html: `<label class="campo-f"><span>Nombre</span><input name="nombre" maxlength="28" value="${esc(q.nombre)}"></label><label class="campo-f"><span>Jugadores</span><textarea name="jugadores">${esc(q.jugadores.join('\n'))}</textarea><small>Uno por línea.</small></label>`,
      botones: [['ok', 'Guardar'], ['', 'Cancelar', 'hueco']],
      alAbrir: { validar: (d) => { const v = { nombre: $('[name=nombre]', d).value, jugadores: $('[name=jugadores]', d).value }; T.editarEquipo(e, id, v); return v; } },
    });
    if (datos) aplicar((x) => T.editarEquipo(x, id, datos), 'Equipo guardado.');
  },
  async iniciar(id) {
    try { T.iniciar(e, id); } catch (err) { avisar(err.message); return; } // antes de lanzar la moneda, no después
    const x = T.listaPartidos(e).find((y) => y.id === id);
    const avisos = [];
    const pendientes = T.listaPartidos(e).filter((y) => y.p.est === 'pend' && y.nivel > x.nivel && Number.isInteger(y.nivel));
    if (pendientes.length) avisos.push(`Todavía ${pendientes.length === 1 ? 'falta un juego' : `faltan ${pendientes.length} juegos`} de la ronda anterior.`);
    if (T.inscripcion(e).abierta && !T.inscripcion(T.iniciar(e, id)).abierta) avisos.push('<b>Al empezar este juego se cierran las inscripciones:</b> después no puede entrar otro equipo.');
    const lado = alAzar();
    let cayo = 0;
    const que = await preguntar({
      titulo: '¿Quién batea primero?',
      html: `<div class="volado">${moneda()}</div><ul class="caras">${['a', 'b'].map((l) => `<li class="${l}"><small>${CARA[l]}</small><b>${esc(nombreDe(e, x.eq[l]))}</b></li>`).join('')}</ul>
        <p class="cae" role="status">El equipo que salga batea primero.</p>${avisos.map((a) => `<p class="texto">${a}</p>`).join('')}`,
      botones: [['ok', 'Lanzar la moneda'], ['mano', 'Elegir sin moneda', 'hueco'], ['', 'Cancelar', 'hueco']],
      alAbrir: { async validar(d, b) {
        if (cayo) return Date.now() - cayo < 600 ? undefined : 'moneda'; // un toque de más no se salta el resultado
        const caras = $('.caras', d), dice = $('.cae', d);
        b.disabled = true; $('[data-v=mano]', d).disabled = true; dice.textContent = 'En el aire';
        $('.volado', d).scrollIntoView({ block: 'nearest' });
        await lanzar($('.ficha', d), lado);
        cayo = Date.now();
        caras.dataset.gano = lado;
        dice.textContent = `Salió ${CARA[lado].toLowerCase()}. Batea primero ${nombreDe(e, x.eq[lado])}.`;
        b.textContent = 'Empezar el juego'; b.disabled = false; b.focus();
        return undefined;
      } },
    });
    const prim = que === 'moneda' ? lado : que === 'mano' && await elegirLado(id, '¿Quién batea primero?', '<p class="texto">El otro equipo empieza a la defensa.</p>', (n) => n);
    if (prim && aplicar((y) => T.iniciar(y, id, prim, { moneda: que === 'moneda' }))) location.hash = `control-${id}`;
  },
  carrera: (id) => aplicar((x) => T.carrera(x, id)),
  menos: (id) => aplicar((x) => T.carrera(x, id, -1)),
  out(id) {
    const antes = e.partidos[id];
    if (!aplicar((x) => T.out(x, id))) return;
    const p = e.partidos[id];
    if (p.outs < e.reglas.outs && (p.inn !== antes.inn || p.mitad !== antes.mitad)) avisar(`Cambio. Batea ${nombreDe(e, T.equiposDe(e, p)[T.alBate(p)])}.`);
  },
  async terminar(id) {
    const { p, eq } = T.listaPartidos(e).find((y) => y.id === id);
    const t = T.totales(p);
    if (t.a === t.b) { avisar('Va empatado: se sigue jugando hasta que haya un ganador.'); return; }
    const gan = t.a > t.b ? 'a' : 'b';
    const antes = T.veredicto(p, e.reglas) ? '' : ' Todavía no se cumplen los innings.';
    if (!await confirmar(`¿Gana ${esc(nombreDe(e, eq[gan]))}?`, `Queda ${Math.max(t.a, t.b)} a ${Math.min(t.a, t.b)}.${antes} ${p.grupo ? 'La tabla se actualiza' : 'La llave avanza'} sola.`, 'Sí, terminar')) return;
    if (aplicar((x) => T.terminar(x, id), `Ganó ${nombreDe(e, eq[gan])}.`)) location.hash = 'juegos';
  },
  async forfait(id) {
    const cierra = T.inscripcion(e).abierta && !T.inscripcion(T.terminar(e, id, { gan: 'a', como: 'wo' })).abierta;
    const gan = await elegirLado(id, '¿Quién gana por forfait?', `<p class="texto">Úsalo si un equipo no se presenta o se retira. El otro gana ${T.FORFAIT} a 0.</p>${cierra ? '<p class="texto"><b>Con este resultado se cierran las inscripciones:</b> después no puede entrar otro equipo.</p>' : ''}`, (n) => `Gana ${n}`);
    if (gan && aplicar((x) => T.terminar(x, id, { gan, como: 'wo' }), `Gana ${nombreDe(e, T.equiposDe(e, e.partidos[id])[gan])} por forfait.`)) location.hash = 'juegos';
  },
  async reabrir(id) {
    if (await confirmar('¿Reabrir este juego?', e.partidos[id].ent ? 'El resultado se borra y el juego vuelve a quedar en curso, con su pizarra.' : 'El resultado se borra y el juego vuelve a la lista por jugar.', 'Sí, reabrir')) aplicar((x) => T.reabrir(x, id));
  },
  async corregir(id) {
    const { p, eq } = T.listaPartidos(e).find((y) => y.id === id);
    const cols = Math.max(e.reglas.innings, p.inn);
    const vivo = p.est === 'vivo';
    const fila = (l) => `<tr><th scope="row">${esc(nombreDe(e, eq[l]))}</th>${Array.from({ length: cols }, (_, i) => `<td><input data-l="${l}" data-i="${i}" inputmode="numeric" maxlength="2" aria-label="${esc(nombreDe(e, eq[l]))}, inning ${i + 1}" value="${p.ent[l][i] ?? ''}" ${!vivo && p.ent[l][i] === undefined ? 'disabled' : ''}></td>`).join('')}</tr>`;
    const opciones = (lista, sel) => lista.map(([v, t]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${t}</option>`).join('');
    const rango = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, a + i]);
    const datos = await preguntar({
      titulo: 'Corregir pizarra',
      html: `<div class="tabla-corregir"><table><thead><tr><td></td>${Array.from({ length: cols }, (_, i) => `<th scope="col">${i + 1}</th>`).join('')}</tr></thead>${fila(p.prim)}${fila(T.otro(p.prim))}</table></div>
        ${vivo ? `<div class="trio"><label class="campo-f"><span>Inning</span><select name="inn">${opciones(rango(1, cols + 1), p.inn)}</select></label>
        <label class="campo-f"><span>Batea</span><select name="mitad">${opciones([[0, esc(nombreDe(e, eq[p.prim]))], [1, esc(nombreDe(e, eq[T.otro(p.prim)]))]], p.mitad)}</select></label>
        <label class="campo-f"><span>Outs</span><select name="outs">${opciones(rango(0, e.reglas.outs), p.outs)}</select></label></div><p class="texto">Solo cuentan las carreras hasta el turno que elijas.</p>` : ''}`,
      botones: [['ok', 'Guardar'], ['', 'Cancelar', 'hueco']],
      alAbrir: { validar: (d) => {
        const v = { ent: { a: [], b: [] } };
        for (const c of $$('[data-l]', d)) v.ent[c.dataset.l][c.dataset.i] = c.value;
        if (vivo) for (const n of ['inn', 'mitad', 'outs']) v[n] = $(`[name=${n}]`, d).value;
        T.corregir(e, id, v);
        return v;
      } },
    });
    if (datos) aplicar((x) => T.corregir(x, id, datos), 'Pizarra corregida.');
  },
  csv: (id) => descargar(archivo(id ? `juego-${e.partidos[id].n}` : 'juegos', 'csv'), T.csvPartidos(e, id || undefined), 'text/csv;charset=utf-8'),
  'csv-equipos': () => descargar(archivo('equipos', 'csv'), T.csvEquipos(e), 'text/csv;charset=utf-8'),
  'csv-tabla': () => descargar(archivo('tabla', 'csv'), T.csvTabla(e), 'text/csv;charset=utf-8'),
  imprimir: (id) => imprimir(reporteImpreso(id || null)),
  respaldo: respaldar,
  async fijar() { descargar('estado.json', await firmar(llaveFirma, e), 'application/json'); },
  cargar() {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let nuevo;
      try { nuevo = T.validar(JSON.parse(await i.files[0].text())); } catch (err) { avisar(err instanceof SyntaxError ? 'Ese archivo no es un respaldo.' : err.message); return; }
      if (e.fase !== 'sin' && !await confirmar('¿Cargar este respaldo?', `Reemplaza lo que hay ahora por «${esc(nuevo.nombre)}», con ${plural(nuevo.equipos.length, 'equipo', 'equipos')}. El público lo ve enseguida.`, 'Sí, cargar')) return;
      aplicar(() => nuevo, 'Respaldo cargado.');
    };
    i.click();
  },
  afiche: () => imprimir(`<div class="afiche"><h1>${esc(e.nombre || 'Pelotica de goma')}</h1>${dibujoQr(urlPublica())}<p><b>Escanea y sigue el torneo en vivo</b></p><p>${esc(urlPublica().replace(/^https?:\/\//, ''))}</p></div>`),
  async copiar() { try { await navigator.clipboard.writeText(urlPublica()); avisar('Enlace copiado.'); } catch { avisar('No se pudo copiar. Mantén presionado el enlace.'); } },
  async nuevo() {
    if (!await confirmar('¿Empezar otro torneo?', 'El torneo actual deja de verse. Antes se descarga un respaldo en este teléfono.', 'Sí, descargar y empezar')) return;
    respaldar();
    if (aplicar(() => T.vacio())) location.hash = '';
  },
  async salir() {
    if (!await confirmar('¿Salir del panel?', 'Para volver a entrar necesitas el código.', 'Sí, salir')) return;
    localStorage.removeItem(CLAVE.codigo);
    location.reload();
  },
};

const FORMULARIOS = {
  async entrar(f) {
    const b = $('button', f);
    b.disabled = true; b.textContent = 'Revisando';
    const ok = await entrar(f.codigo.value);
    if (!ok) { b.disabled = false; b.textContent = 'Entrar'; throw new Error('Ese código no es. Revísalo y prueba otra vez.'); }
  },
  crear(f) { const x = T.crearTorneo(datosDe(f)); aplicar(() => x); location.hash = 'equipos'; },
  ajustes(f) { const d = datosDe(f); if (f.cerrado) d.cerrado = f.cerrado.checked; d.normas = f.normas.value; d.creditos = f.creditos.value; T.ajustarTorneo(e, d); for (const c of [f.normas, f.creditos]) c.defaultValue = c.value; aplicar((x) => T.ajustarTorneo(x, d), 'Ajustes guardados.'); },
  async equipo(f) {
    const d = { nombre: f.nombre.value, jugadores: f.jugadores.value };
    const limpiarForm = () => { borrador = {}; const n = $('form[data-form="equipo"]'); if (n) { n.reset(); n.nombre.focus(); } };
    if (e.fase === 'inscripcion') { const x = T.agregarEquipo(e, d); aplicar(() => x, `${x.equipos.at(-1).nombre} quedó anotado.`); limpiarForm(); return; }
    const tipo = T.inscripcion(e).tipo;
    T.inscribirTarde(e, d); // valida el nombre antes de preguntar
    if (tipo === 'previa' && !await confirmar('¿Abrir una ronda previa?', 'La llave está llena. El equipo nuevo y un rival sorteado entre los que no han jugado jugarán un partido más que el resto. Hazlo solo si los equipos están de acuerdo.', 'Sí, abrir la previa')) return;
    let info;
    if (!aplicar((x) => { let n; [n, info] = T.inscribirTarde(x, d); return n; })) return;
    limpiarForm();
    await preguntar({
      titulo: `${esc(nombreDe(e, info.nuevo))} juega contra`,
      html: `<p class="revela">${esc(nombreDe(e, info.rival))}</p><p class="texto">Es el juego ${e.partidos[info.partido].n}, de la primera ronda. ${info.tipo === 'cupo' ? `${esc(nombreDe(e, info.rival))} tenía el pase libre y ahora tiene que ganárselo, como los demás.` : 'El que gane sigue en la llave.'}</p>`,
      botones: [['ok', 'Entendido']],
    });
  },
};

const datosDe = (f) => ({
  nombre: f.nombre.value, lugar: f.lugar.value, fecha: f.fecha.value,
  reglas: { jugadores: f.jugadores.value, innings: f.innings.value, outs: f.outs.value, nocaut: f.nocaut.value, minutos: f.minutos.value, oro: f.oro.checked, tercero: f.tercero.checked },
});

let ultimoToque = ['', 0];
document.addEventListener('click', (ev) => {
  const ronda = ev.target.closest('[data-ronda]');
  if (ronda) { irARonda($('#vista'), Number(ronda.dataset.ronda)); return; }
  const b = ev.target.closest('[data-ac]');
  if (!b || b.disabled) return;
  // Un doble toque sin querer no debe anotar dos outs. Las carreras sí entran seguidas: se ven y se quitan con un toque.
  const ahora = Date.now();
  if (!['carrera', 'menos', 'deshacer'].includes(b.dataset.ac) && ultimoToque[0] === b.dataset.ac && ahora - ultimoToque[1] < 350) return;
  ultimoToque = [b.dataset.ac, ahora];
  ACCIONES[b.dataset.ac]?.(b.dataset.id);
});
document.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const error = $('.error', f);
  error.textContent = '';
  try { await FORMULARIOS[f.dataset.form](f); } catch (err) { error.textContent = err.message; }
});
addEventListener('hashchange', () => { dibujar(); scrollTo(0, 0); $('#vista').focus({ preventScroll: true }); });
document.addEventListener('visibilitychange', () => { if (listo && document.visibilityState === 'visible') dibujarVigilia(); });
const dibujarVigilia = () => { const id = location.hash.match(/^#control-(p\d+)$/)?.[1]; vigilia(Boolean(id && e.partidos[id]?.est === 'vivo')); };

/* ---------- Entrada ---------- */

async function entrar(codigo) {
  if (!globalThis.crypto?.subtle) throw new Error('Abre el panel con https para poder entrar.');
  const firma = await abrirCandado(CANAL, codigo);
  if (!firma) return false;
  llaveFirma = firma;
  try { localStorage.setItem(CLAVE.codigo, JSON.stringify(codigo)); } catch { /* habrá que escribirlo otra vez */ }
  const g = leer(CLAVE.estado);
  if (g?.v === 1 && g.rev) { e = g; historial = leer(CLAVE.historial) || []; ({ visto, conocidas } = leer(CLAVE.canal) || { visto: 0, conocidas: [] }); conocer(e.rev); listo = true; }
  dibujar();
  conexiones = conectar(CANAL, SERVIDORES, { alEstado: recibir, alCambio: ponerAlDia, alBasura: reponer });
  if (!listo) await buscarTorneo();
  return true;
}

/** En un teléfono nuevo primero se busca el torneo en vivo, para no pisarlo con uno vacío. */
async function buscarTorneo() {
  const inicio = Date.now();
  let tranquilo = 0;
  while (Date.now() - inicio < 14000) {
    await new Promise((r) => setTimeout(r, 250));
    const n = conexiones.filter((c) => c.lista).length;
    if (e.rev || n >= 2) tranquilo += 250;
    if (tranquilo >= (e.rev ? 1200 : 3000)) break;
  }
  if (!e.rev && !conexiones.some((c) => c.lista)) {
    const seguir = await preguntar({ titulo: 'No hay señal', html: '<p class="texto">No se pudo revisar si ya hay un torneo en vivo. Puedes crear uno sin conexión: si al volver la señal aparece otro, el panel te pregunta cuál sigue.</p>', botones: [['otra', 'Buscar otra vez'], ['ok', 'Seguir sin conexión', 'hueco']] });
    if (seguir !== 'ok') return buscarTorneo();
  }
  listo = true;
  dibujar();
  ponerAlDia();
}

const recordado = leer(CLAVE.codigo);
dibujar();
if (recordado) {
  $('#vista').innerHTML = '<div class="entrada"><h1>Un momento</h1><p class="texto">Abriendo el panel.</p></div>';
  entrar(recordado).then((ok) => { if (!ok) { localStorage.removeItem(CLAVE.codigo); dibujar(); } }).catch((err) => { dibujar(); avisar(err.message); });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
