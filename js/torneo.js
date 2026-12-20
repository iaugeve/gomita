// Motor del torneo: funciones puras, sin DOM ni red.
// Cada acción recibe un estado y devuelve uno nuevo, o lanza un Error con un mensaje para mostrar.
//
// La llave es un árbol. Cada partido tiene dos puestos (a y b) y cada puesto es:
//   { eq: 'e1' }  un equipo que todavía no ha jugado
//   { de: 'p3' }  el ganador de otro partido
//   { pd: 'a' }   el perdedor de la semifinal a o b (solo el juego por el tercer lugar)
//   { pos: 1 }    el 1.º de la tabla, en un torneo con ronda clasificatoria
// Nivel 0 es la final, 1 las semifinales, 2 los cuartos, y así.
// Los juegos de la clasificatoria llevan `grupo: true`: no son parte del árbol, llenan la tabla de posiciones().

export const REGLAS = { jugadores: 4, innings: 3, outs: 3, nocaut: 10, desde: 2, minutos: 50, oro: false, tercero: false };
export const FORFAIT = 7; // marcador oficial: 7 a 0
export const MAX_EQUIPOS = 32;
export const COLORES = ['#e4572e', '#17a398', '#f2b705', '#3d6fd9', '#a23bd1', '#58a618', '#e63976', '#0f8b8d',
  '#ff8c1a', '#6a4c93', '#8c5a2b', '#2fb5e0', '#c1121f', '#4d7c0f', '#d977c8', '#64748b'];

export const vacio = () => ({
  v: 1, rev: 0, nombre: '', lugar: '', fecha: '', fase: 'sin', reglas: { ...REGLAS }, normas: [], creditos: [],
  cerrado: false, equipos: [], partidos: {}, raiz: null, tercero: null, desempate: [], seq: 0,
});

export const otro = (lado) => (lado === 'a' ? 'b' : 'a');
const falla = (msj) => { throw new Error(msj); };
const copia = (e) => structuredClone(e);
const entero = (v, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0));
const limpio = (t, max) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/* ---------- Consultas ---------- */

export const equipo = (e, id) => e.equipos.find((x) => x.id === id) || null;

/** Id del equipo que ocupa un puesto, o null si todavía no se sabe. */
export function equipoEn(e, puesto) {
  if (!puesto) return null;
  if (puesto.eq) return puesto.eq;
  if (puesto.pos) { const f = posiciones(e).filas[puesto.pos - 1]; return f?.firme ? f.id : null; }
  const id = puesto.de || e.partidos[e.raiz]?.[puesto.pd]?.de;
  const p = e.partidos[id];
  if (!p?.gan) return null;
  return equipoEn(e, p[puesto.pd ? otro(p.gan) : p.gan]);
}

export const equiposDe = (e, p) => ({ a: equipoEn(e, p.a), b: equipoEn(e, p.b) });
export const empezado = (p) => p.est !== 'pend';

/** ¿El torneo tiene ronda clasificatoria con tabla? */
export const conTabla = (e) => Object.values(e.partidos).some((p) => p.grupo);
/** Un forfait tiene marcador aunque no se haya jugado. */
export const hayMarcador = (p) => Boolean(p.ent || p.como === 'wo');

/** El tercer lugar solo existe si las dos semifinales son partidos de verdad. */
export const hayTercero = (e) => Boolean(e.tercero && e.partidos[e.raiz]?.a.de && e.partidos[e.raiz]?.b.de);

/** { idPartido: nivel } de toda la llave. El tercer lugar va entre la semifinal y la final. */
export function niveles(e) {
  const n = {};
  const baja = (id, nivel) => {
    n[id] = nivel;
    for (const lado of ['a', 'b']) if (e.partidos[id][lado].de) baja(e.partidos[id][lado].de, nivel + 1);
  };
  if (e.raiz) baja(e.raiz, 0);
  if (hayTercero(e)) n[e.tercero] = 0.5;
  return n;
}

const RONDAS = ['Final', 'Semifinal', 'Cuartos', 'Octavos', 'Dieciseisavos'];
export function nombreRonda(e, nivel, n = niveles(e)) {
  if (nivel === 0.5) return 'Tercer lugar';
  const max = Math.max(...Object.values(n));
  const juegos = Object.values(n).filter((x) => x === nivel).length;
  // Una primera ronda con menos de la mitad de los juegos es una previa, no unos "cuartos".
  if (nivel === max && nivel > 1 && juegos < 2 ** nivel / 2) return 'Previa';
  return RONDAS[nivel] || `Ronda de ${2 ** (nivel + 1)}`;
}

export function totales(p) {
  if (p.como === 'wo') return { a: p.gan === 'a' ? FORFAIT : 0, b: p.gan === 'b' ? FORFAIT : 0 };
  const suma = (l) => (p.ent?.[l] || []).reduce((s, c) => s + (c || 0), 0);
  return { a: suma('a'), b: suma('b') };
}

export const alBate = (p) => (p.mitad === 0 ? p.prim : otro(p.prim));
export const valorCarrera = (p, r) => (r.oro && p.inn === r.innings ? 2 : 1);

/** ¿El partido en vivo ya se puede terminar? Devuelve { gan, como } o null. */
export function veredicto(p, r) {
  if (p.est !== 'vivo') return null;
  const t = totales(p);
  if (t.a === t.b) return null;
  const gan = t.a > t.b ? 'a' : 'b';
  const seg = otro(p.prim);
  if (p.outs >= r.outs) return { gan, como: 'final' };
  if (p.mitad === 1 && p.inn >= r.innings && gan === seg) return { gan, como: 'terreno' };
  if (r.nocaut > 0) {
    // Solo cuentan innings completos, para los dos equipos: las carreras de más también pesan en la tabla.
    const hasta = p.inn - 1;
    const aFavor = p.ent[gan].slice(0, hasta).reduce((s, c) => s + c, 0);
    if (hasta >= Math.max(1, r.desde || 1) && aFavor - t[otro(gan)] >= r.nocaut) return { gan, como: 'nocaut' };
  }
  return null;
}

export const COMO = {
  final: 'Juego completo', terreno: 'Lo dejó en el terreno', nocaut: 'Por nocaut',
  wo: 'Por forfait', tiempo: 'Por límite de tiempo', acordado: 'Terminado antes de tiempo',
};

/** Partidos que reciben al ganador (o al perdedor) de otro. De la clasificatoria dependen los que salen de la tabla. */
function dependientes(e, id) {
  const lista = Object.values(e.partidos).filter((p) => (e.partidos[id].grupo ? p.a.pos || p.b.pos : p.a.de === id || p.b.de === id));
  if (hayTercero(e) && (e.partidos[e.raiz].a.de === id || e.partidos[e.raiz].b.de === id)) lista.push(e.partidos[e.tercero]);
  return lista;
}

/** Partidos visibles, cada uno con su nivel, ronda y equipos resueltos. */
export function listaPartidos(e) {
  const n = niveles(e);
  const primera = Math.max(...Object.values(n)) + 1;
  return [...Object.keys(e.partidos).filter((id) => e.partidos[id].grupo), ...Object.keys(n)].map((id) => {
    const p = e.partidos[id];
    return { p, id, nivel: p.grupo ? primera : n[id], ronda: p.grupo ? 'Clasificatoria' : nombreRonda(e, n[id], n), eq: equiposDe(e, p) };
  });
}

/** Partidos listos para jugarse, en orden: primera ronda antes, y luego quien más ha descansado. Con tabla manda el calendario. */
export function cola(e) {
  const ultimo = {};
  const lista = listaPartidos(e);
  for (const { p, eq } of lista) if (p.fin) for (const id of [eq.a, eq.b]) ultimo[id] = Math.max(ultimo[id] || 0, p.fin);
  const descanso = conTabla(e) ? () => 0 : (x) => Math.max(ultimo[x.eq.a] || 0, ultimo[x.eq.b] || 0);
  return lista.filter((x) => x.p.est === 'pend' && x.eq.a && x.eq.b)
    .sort((x, y) => y.nivel - x.nivel || descanso(x) - descanso(y) || x.p.n - y.p.n);
}

/**
 * Tabla de la clasificatoria. Ordena por juegos ganados, diferencia de carreras y carreras anotadas.
 * Si dos equipos quedan iguales en las tres cosas decide la mesa técnica, y su decisión queda en `desempate`.
 * `firme`: ya se sabe quién ocupa ese puesto. `fuera`: ya no puede clasificar. `empate`: el primer empate total que falta resolver para armar las semifinales.
 */
export function posiciones(e) {
  const filas = Object.fromEntries(e.equipos.map((x) => [x.id, { id: x.id, jj: 0, jg: 0, jp: 0, ca: 0, cp: 0, dif: 0 }]));
  let faltan = 0, pases = 0;
  for (const p of Object.values(e.partidos)) {
    if (!p.grupo) { pases = Math.max(pases, p.a.pos || 0, p.b.pos || 0); continue; }
    if (p.est !== 'fin') { faltan++; continue; }
    const t = totales(p);
    for (const l of ['a', 'b']) {
      const f = filas[p[l].eq];
      f.jj++; f[p.gan === l ? 'jg' : 'jp']++;
      f.ca += t[l]; f.cp += t[otro(l)]; f.dif = f.ca - f.cp;
    }
  }
  const sinDecidir = MAX_EQUIPOS;
  const mesa = (f) => { const i = (e.desempate || []).indexOf(f.id); return i < 0 ? sinDecidir : i; };
  const lista = Object.values(filas).sort((x, y) => y.jg - x.jg || y.dif - x.dif || y.ca - x.ca || mesa(x) - mesa(y));
  const iguales = (f) => lista.filter((x) => x.jg === f.jg && x.dif === f.dif && x.ca === f.ca && mesa(x) === sinDecidir);
  lista.forEach((f, i) => {
    f.pos = i + 1;
    const grupo = iguales(f); // en orden: el primero es el mejor puesto al que todavía puede aspirar
    f.firme = !faltan && (mesa(f) < sinDecidir || grupo.length === 1);
    f.fuera = !faltan && (f.firme ? f.pos : grupo[0].pos) > pases;
  });
  const duda = !faltan && lista.find((f) => f.pos <= pases && !f.firme);
  return { filas: lista, faltan, pases, empate: duda ? { pos: duda.pos, ids: iguales(duda).map((f) => f.id) } : null };
}

/** La mesa técnica decide un empate total: `id` se queda con el puesto en disputa. */
export function desempatar(e0, id) {
  if (!posiciones(e0).empate?.ids.includes(id)) falla('Ese equipo no está en el empate.');
  return { ...copia(e0), desempate: [...(e0.desempate || []), id] };
}

/** Récord de cada equipo y hasta dónde llegó. */
export function tabla(e) {
  const filas = Object.fromEntries(e.equipos.map((x) => [x.id, { id: x.id, jj: 0, jg: 0, jp: 0, cf: 0, cc: 0, estado: 'activo', ronda: '', nivel: 0 }]));
  for (const { id, p, nivel, ronda, eq } of listaPartidos(e)) {
    if (p.est !== 'fin') continue;
    const t = totales(p);
    for (const l of ['a', 'b']) {
      const f = filas[eq[l]];
      f.jj++; f.cf += t[l]; f.cc += t[otro(l)];
      if (p.gan === l) f.jg++; else f.jp++;
      if (id === e.raiz) f.estado = p.gan === l ? 'campeon' : 'subcampeon';
      else if (id === e.tercero) f.estado = p.gan === l ? 'tercero' : 'cuarto';
      else if (p.gan !== l && !p.grupo && !(nivel === 1 && hayTercero(e))) { f.estado = 'eliminado'; f.ronda = ronda; f.nivel = nivel; }
    }
  }
  if (conTabla(e)) {
    for (const { id, pos, fuera } of posiciones(e).filas) {
      filas[id].pos = pos;
      if (fuera) Object.assign(filas[id], { estado: 'eliminado', ronda: 'Clasificatoria', nivel: 2 });
    }
  }
  const peso = { campeon: 0, subcampeon: 1, tercero: 2, cuarto: 3, activo: 4, eliminado: 5 };
  return Object.values(filas).sort((x, y) => peso[x.estado] - peso[y.estado] || x.nivel - y.nivel || (x.pos - y.pos) || y.jg - x.jg || (y.cf - y.cc) - (x.cf - x.cc));
}

/* ---------- Inscripción tardía ---------- */

/**
 * ¿Puede entrar otro equipo ahora? El criterio:
 *  1. Nadie entra saltándose rondas: el equipo nuevo siempre empieza en la primera ronda.
 *  2. Solo puede medirse con un equipo que todavía no ha jugado. Nada de lo jugado se repite ni se toca.
 *  3. Si hay pases libres sin usar, ocupa uno ("cupo"): juega la misma cantidad de rondas que los demás.
 *  4. Con la llave llena se puede abrir una previa, que le suma un juego a un equipo elegido por sorteo.
 *     Eso solo es justo mientras nadie haya jugado la ronda siguiente.
 *  5. Cuando empieza una semifinal se cierra, salvo que el puesto libre sea de la propia semifinal.
 */
export function inscripcion(e) {
  const no = (motivo) => ({ abierta: false, tipo: null, motivo, cupos: 0, puestos: [] });
  if (e.fase === 'sin') return no('Todavía no hay un torneo abierto.');
  if (e.fase === 'fin' || e.partidos[e.raiz]?.gan) return no('El torneo ya terminó.');
  if (conTabla(e)) return no(`Cupo completo: el calendario ya está armado con ${e.equipos.length} equipos.`);
  if (e.cerrado) return no('El organizador cerró las inscripciones.');
  if (e.equipos.length >= MAX_EQUIPOS) return no(`La llave admite hasta ${MAX_EQUIPOS} equipos.`);
  if (e.fase === 'inscripcion') return { abierta: true, tipo: 'sorteo', motivo: 'Aún no se sortea la llave: todos entran igual.', cupos: MAX_EQUIPOS - e.equipos.length, puestos: [] };

  const n = niveles(e);
  const max = Math.max(...Object.values(n));
  const jugados = Object.keys(n).filter((id) => empezado(e.partidos[id]) && id !== e.tercero).map((id) => n[id]);
  if (jugados.includes(0)) return no('La final ya empezó.');
  const enSemis = jugados.includes(1);

  const libres = [];
  for (const id of Object.keys(n)) {
    const p = e.partidos[id];
    if (empezado(p) || id === e.tercero) continue;
    for (const lado of ['a', 'b']) {
      if (p[lado].eq) libres.push({ id, lado, eq: p[lado].eq, nivel: n[id] + 1, pareja: Boolean(p[otro(lado)].de) });
    }
  }
  const posibles = libres.filter((x) => !(enSemis && x.nivel > 1));
  if (!posibles.length) {
    return no(enSemis
      ? 'Ya empezaron las semifinales: un equipo nuevo se saltaría las rondas anteriores.'
      : 'Todos los equipos ya jugaron: no queda un rival en la primera ronda.');
  }
  const cupos = posibles.filter((x) => x.nivel <= max);
  if (cupos.length) {
    return {
      abierta: true, tipo: 'cupo', cupos: cupos.length, puestos: cupos,
      motivo: `${cupos.length === 1 ? 'Queda 1 pase libre' : `Quedan ${cupos.length} pases libres`} sin jugar. El equipo nuevo empieza en la primera ronda, igual que los demás.`,
    };
  }
  if (jugados.some((x) => x < max)) return no('La llave está llena y ya se juega la ronda siguiente: abrir una previa sería injusto.');
  return {
    abierta: true, tipo: 'previa', cupos: posibles.length, puestos: posibles,
    motivo: 'La llave está llena. Se puede abrir una ronda previa: el equipo nuevo y un rival sorteado juegan un partido más que el resto.',
  };
}

/** Inscribe a un equipo con la llave ya sorteada. Devuelve [estado, { partido, rival, nuevo, tipo }]. */
export function inscribirTarde(e0, datos, azar = Math.random) {
  const ins = inscripcion(e0);
  if (!ins.abierta) falla(ins.motivo);
  if (ins.tipo === 'sorteo') falla('La llave todavía no se sortea: agrega el equipo a la lista.');
  const e = copia(e0);
  const nuevo = sumarEquipo(e, datos);
  nuevo.tarde = true;
  // Se prefiere el puesto cuyo contrario ya viene de otro juego: así los dos llegan con los mismos partidos.
  const parejos = ins.puestos.filter((x) => x.pareja);
  const bolsa = parejos.length ? parejos : ins.puestos;
  const { id, lado, eq } = bolsa[Math.floor(azar() * bolsa.length)];
  const pid = crearPartido(e, { eq }, { eq: nuevo.id });
  e.partidos[id][lado] = { de: pid };
  return [e, { partido: pid, rival: eq, nuevo: nuevo.id, tipo: ins.tipo }];
}

/* ---------- Preparación ---------- */

const leerReglas = (r = {}) => ({
  jugadores: entero(r.jugadores ?? REGLAS.jugadores, 1, 10),
  innings: entero(r.innings ?? REGLAS.innings, 1, 9),
  outs: entero(r.outs ?? REGLAS.outs, 1, 4),
  nocaut: entero(r.nocaut ?? REGLAS.nocaut, 0, 50),
  desde: entero(r.desde ?? REGLAS.desde, 1, 9),
  minutos: entero(r.minutos ?? REGLAS.minutos, 0, 240),
  oro: Boolean(r.oro),
  tercero: Boolean(r.tercero),
});

/** Textos propios del torneo, uno por línea: las normas y los créditos. */
const MAX_NORMAS = 30, MAX_NORMA = 400;
const partirNormas = (t) => (Array.isArray(t) ? t : String(t ?? '').split('\n')).map((n) => limpio(n, 5000)).filter(Boolean);
function leerNormas(t, que = 'norma') {
  const n = partirNormas(t);
  if (n.length > MAX_NORMAS) falla(`Son ${n.length} ${que}s y caben ${MAX_NORMAS}. Junta algunas.`);
  const larga = n.findIndex((x) => x.length > MAX_NORMA);
  if (larga >= 0) falla(`La ${que} ${larga + 1} es muy larga: pasa de ${MAX_NORMA} letras. Divídela en dos.`);
  return n;
}

export function crearTorneo({ nombre, lugar, fecha, reglas }) {
  const e = vacio();
  e.nombre = limpio(nombre, 60) || falla('Ponle un nombre al torneo.');
  e.lugar = limpio(lugar, 60);
  e.fecha = limpio(fecha, 10);
  e.reglas = leerReglas(reglas);
  e.fase = 'inscripcion';
  return e;
}

export function ajustarTorneo(e0, { nombre, lugar, fecha, reglas, cerrado, normas, creditos }) {
  const e = copia(e0);
  if (nombre !== undefined) e.nombre = limpio(nombre, 60) || falla('Ponle un nombre al torneo.');
  if (lugar !== undefined) e.lugar = limpio(lugar, 60);
  if (fecha !== undefined) e.fecha = limpio(fecha, 10);
  if (normas !== undefined) e.normas = leerNormas(normas);
  if (creditos !== undefined) e.creditos = leerNormas(creditos, 'línea');
  if (cerrado !== undefined) e.cerrado = Boolean(cerrado);
  if (reglas) {
    const r = leerReglas({ ...e.reglas, ...reglas });
    if (Object.values(e.partidos).some((p) => p.est === 'vivo') && (r.innings !== e.reglas.innings || r.outs !== e.reglas.outs)) {
      falla('Hay un partido en juego. Cambia los innings o los outs cuando termine.');
    }
    if (e.raiz && r.tercero !== e.reglas.tercero) {
      if (e.tercero && empezado(e.partidos[e.tercero])) falla('El juego por el tercer lugar ya empezó.');
      if (r.tercero) e.tercero = crearPartido(e, { pd: 'a' }, { pd: 'b' });
      else { delete e.partidos[e.tercero]; e.tercero = null; }
    }
    e.reglas = r;
    marcarFase(e);
  }
  return e;
}

function datosEquipo(e, { nombre, jugadores }, propio) {
  const n = limpio(nombre, 28) || falla('Escribe el nombre del equipo.');
  const igual = (t) => t.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
  if (e.equipos.some((x) => x.id !== propio && igual(x.nombre) === igual(n))) falla(`Ya hay un equipo llamado ${n}.`);
  const lista = Array.isArray(jugadores) ? jugadores : String(jugadores ?? '').split(/[\n,;]/);
  return { nombre: n, jugadores: lista.map((j) => limpio(j, 40)).filter(Boolean).slice(0, 25) };
}

function sumarEquipo(e, datos) {
  if (e.equipos.length >= MAX_EQUIPOS) falla(`La llave admite hasta ${MAX_EQUIPOS} equipos.`);
  const d = datosEquipo(e, datos);
  const usados = new Set(e.equipos.map((x) => x.color));
  const nuevo = { id: `e${++e.seq}`, ...d, color: COLORES.find((c) => !usados.has(c)) || COLORES[e.equipos.length % COLORES.length] };
  e.equipos.push(nuevo);
  return nuevo;
}

export function agregarEquipo(e0, datos) {
  if (e0.fase !== 'inscripcion') falla('La llave ya está sorteada.');
  const e = copia(e0);
  sumarEquipo(e, datos);
  return e;
}

export function editarEquipo(e0, id, datos) {
  const e = copia(e0);
  Object.assign(equipo(e, id) || falla('Ese equipo no existe.'), datosEquipo(e, datos, id));
  return e;
}

export function quitarEquipo(e0, id) {
  if (e0.fase !== 'inscripcion') falla('Con la llave sorteada no se borra un equipo. Si no se presenta, dale el juego al rival por forfait.');
  const e = copia(e0);
  e.equipos = e.equipos.filter((x) => x.id !== id);
  return e;
}

function crearPartido(e, a, b) {
  const id = `p${++e.seq}`;
  const n = Math.max(0, ...Object.values(e.partidos).map((p) => p.n)) + 1;
  e.partidos[id] = { n, a, b, est: 'pend' };
  return id;
}

/**
 * Arma un torneo con tabla: una clasificatoria de calendario fijo y los 4 primeros a semifinales, 1.º contra 4.º y 2.º contra 3.º.
 * `calendario` son parejas de equipos por su lugar en la lista, en el orden en que se juegan: [[0, 1], [2, 3]].
 */
export function armarCalendario(e0, calendario) {
  if (e0.fase !== 'inscripcion') falla('Los juegos ya están armados.');
  const e = copia(e0);
  const eq = (i) => ({ eq: e.equipos[i].id });
  for (const [a, b] of calendario) e.partidos[crearPartido(e, eq(a), eq(b))].grupo = true;
  const semis = [[1, 4], [2, 3]].map(([a, b]) => crearPartido(e, { pos: a }, { pos: b }));
  e.raiz = crearPartido(e, { de: semis[0] }, { de: semis[1] });
  e.tercero = e.reglas.tercero ? crearPartido(e, { pd: 'a' }, { pd: 'b' }) : null;
  e.fase = 'juego';
  return e;
}

/** Sortea la llave completa. Los pases libres quedan todos en la primera ronda y repartidos. */
export function sortear(e0, azar = Math.random) {
  if (conTabla(e0)) falla('Este torneo tiene un calendario fijo: no lleva sorteo.');
  if (e0.equipos.length < 2) falla('Hacen falta al menos 2 equipos para sortear.');
  if (Object.values(e0.partidos).some(empezado)) falla('Ya hay partidos jugados: la llave no se puede volver a sortear.');
  const e = copia(e0);
  e.partidos = {};
  for (const q of e.equipos) delete q.tarde; // en un sorteo nuevo todos entran igual
  const ids = e.equipos.map((x) => x.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  // Partir siempre a la mitad deja a todos a una ronda de distancia como máximo.
  const armar = (lista, nivel) => {
    if (lista.length === 1) return { eq: lista[0] };
    const mitad = Math.ceil(lista.length / 2);
    return { nivel, a: armar(lista.slice(0, mitad), nivel + 1), b: armar(lista.slice(mitad), nivel + 1) };
  };
  const arbol = armar(ids, 0);
  const nodos = [];
  const recorrer = (x) => { if (x.eq) return; recorrer(x.a); recorrer(x.b); nodos.push(x); };
  recorrer(arbol);
  nodos.sort((x, y) => y.nivel - x.nivel); // El Juego 1 es de la primera ronda; dentro de cada ronda se respeta el orden de la llave.
  const puesto = (x) => (x.eq ? { eq: x.eq } : { de: x.id });
  for (const x of nodos) x.id = crearPartido(e, puesto(x.a), puesto(x.b));
  e.raiz = arbol.id;
  e.tercero = e.reglas.tercero ? crearPartido(e, { pd: 'a' }, { pd: 'b' }) : null;
  e.fase = 'juego';
  return e;
}

export function anularSorteo(e0) {
  if (conTabla(e0)) falla('Este torneo tiene un calendario fijo: no lleva sorteo.');
  if (Object.values(e0.partidos).some(empezado)) falla('Ya hay partidos jugados: el sorteo no se puede anular.');
  return { ...copia(e0), partidos: {}, raiz: null, tercero: null, fase: 'inscripcion' };
}

/* ---------- Partido ---------- */

const ESPERADO = { pend: 'Ese partido ya empezó.', vivo: 'Ese partido no está en juego.', fin: 'Ese partido no ha terminado.' };
function abrirPartido(e, id, est) {
  const p = e.partidos[id] || falla('Ese partido no existe.');
  if (est && p.est !== est) falla(ESPERADO[est]);
  return p;
}

/** `primero` es el lado que batea primero; `moneda` dice si lo decidió la moneda (cara es a, sello es b). */
export function iniciar(e0, id, primero = 'a', { moneda = false, ahora = Date.now() } = {}) {
  const e = copia(e0);
  const p = abrirPartido(e, id, 'pend');
  const eq = equiposDe(e, p);
  if (!eq.a || !eq.b) falla('Todavía falta saber quién juega este partido.');
  for (const otroJuego of Object.values(e.partidos)) {
    if (otroJuego.est !== 'vivo') continue;
    const ocupado = Object.values(equiposDe(e, otroJuego)).find((x) => x === eq.a || x === eq.b);
    if (ocupado) falla(`${equipo(e, ocupado).nombre} todavía está en el juego ${otroJuego.n}. Termínalo primero.`);
  }
  Object.assign(p, { est: 'vivo', prim: primero === 'b' ? 'b' : 'a', inn: 1, mitad: 0, outs: 0, ini: ahora, moneda, ent: { a: [], b: [] } });
  p.ent[p.prim][0] = 0;
  return e;
}

/** Cierra medio inning: pasa al otro equipo, al inning siguiente o deja el juego listo para terminar. */
function cerrarMitad(p, r) {
  const t = totales(p);
  const seg = otro(p.prim);
  const ultimo = p.inn >= r.innings;
  if (ultimo && (p.mitad === 0 ? t[seg] > t[p.prim] : t.a !== t.b)) { p.outs = r.outs; return; }
  if (p.mitad === 0) p.mitad = 1; else { p.mitad = 0; p.inn++; }
  p.outs = 0;
  p.ent[alBate(p)][p.inn - 1] ??= 0;
}

export function carrera(e0, id, signo = 1) {
  const e = copia(e0);
  const p = abrirPartido(e, id, 'vivo');
  if (p.outs >= e.reglas.outs) falla('Este juego ya cumplió sus innings. Termínalo o corrígelo.');
  const ent = p.ent[alBate(p)];
  if (signo < 0 && !ent[p.inn - 1]) falla('El equipo al bate no tiene carreras en este inning. Usa Corregir pizarra.');
  ent[p.inn - 1] = entero(ent[p.inn - 1] + signo * valorCarrera(p, e.reglas), 0, 99);
  return e;
}

export function out(e0, id) {
  const e = copia(e0);
  const p = abrirPartido(e, id, 'vivo');
  if (p.outs >= e.reglas.outs) falla('Este juego ya cumplió sus innings. Termínalo o corrígelo.');
  if (++p.outs >= e.reglas.outs) cerrarMitad(p, e.reglas);
  return e;
}

/** Corrige la pizarra a mano: carreras por inning y momento del juego. */
export function corregir(e0, id, { ent, inn, mitad, outs }) {
  const e = copia(e0);
  const p = abrirPartido(e, id);
  if (!p.ent) falla('Este partido no tiene pizarra.');
  const seg = otro(p.prim);
  if (p.est === 'vivo') {
    p.inn = entero(inn ?? p.inn, 1, 30);
    p.mitad = entero(mitad ?? p.mitad, 0, 1);
    p.outs = entero(outs ?? p.outs, 0, e.reglas.outs);
  }
  // En un juego terminado se respeta el medio inning que no se jugó.
  const largo = p.est === 'fin' ? { a: p.ent.a.length, b: p.ent.b.length } : { [p.prim]: p.inn, [seg]: p.mitad ? p.inn : p.inn - 1 };
  const antes = JSON.stringify(p.ent);
  const firmes = p.grupo ? dependientes(e, id).filter(empezado) : [];
  const cruces = () => JSON.stringify(firmes.map((x) => equiposDe(e, x)));
  const armados = cruces();
  for (const l of ['a', 'b']) p.ent[l] = Array.from({ length: largo[l] }, (_, i) => entero(ent[l]?.[i], 0, 99));
  if (p.est === 'vivo') {
    if (p.outs >= e.reglas.outs) cerrarMitad(p, e.reglas);
    return e;
  }
  const t = totales(p);
  if (p.como === 'wo') return e;
  if (t.a === t.b) falla('Un juego terminado no puede quedar empatado. Reábrelo para seguir jugando.');
  const gan = t.a > t.b ? 'a' : 'b';
  if (gan !== p.gan) {
    if (dependientes(e, id).some(empezado)) falla('Ese cambio pone a otro ganador y el juego siguiente ya empezó.');
    if (gan === p.prim && p.ent[seg].length < p.ent[gan].length) falla('Con ese cambio al otro equipo le falta su turno al bate. Reábrelo para seguir jugando.');
    p.gan = gan;
  }
  if (JSON.stringify(p.ent) !== antes) {
    p.como = veredicto({ ...p, est: 'vivo' }, e.reglas)?.como || (p.como === 'tiempo' ? 'tiempo' : 'acordado');
    if (p.grupo) { // la mesa vuelve a decidir los empates, menos los que ya pusieron a alguien en una semifinal empezada
      const decidido = e.desempate;
      e.desempate = [];
      if (cruces() !== armados) e.desempate = decidido;
    }
  }
  if (cruces() !== armados) falla('Ese cambio mueve la tabla y ya empezó una semifinal.');
  return e;
}

function marcarFase(e) {
  if (!e.raiz) return;
  const falta = e.partidos[e.raiz].est !== 'fin' || (hayTercero(e) && e.partidos[e.tercero].est !== 'fin');
  e.fase = falta ? 'juego' : 'fin';
}

/** Termina un partido. Sin opciones gana quien tenga más carreras; con { gan, como: 'wo' } es un forfait. */
export function terminar(e0, id, { gan, como } = {}, ahora = Date.now()) {
  const e = copia(e0);
  const p = abrirPartido(e, id);
  const eq = equiposDe(e, p);
  if (p.est === 'fin') falla('Ese partido ya terminó.');
  if (!eq.a || !eq.b) falla('Todavía falta saber quién juega este partido.');
  const t = totales(p);
  if (como === 'wo') {
    if (!['a', 'b'].includes(gan)) falla('Elige quién gana por forfait.');
  } else {
    if (p.est !== 'vivo') falla('Ese partido no está en juego.');
    if (t.a === t.b) falla('Va empatado: se sigue jugando hasta que haya un ganador.');
    gan = t.a > t.b ? 'a' : 'b';
    como = veredicto(p, e.reglas)?.como || (e.reglas.minutos && ahora - p.ini >= e.reglas.minutos * 60000 ? 'tiempo' : 'acordado');
  }
  Object.assign(p, { est: 'fin', gan, como, fin: ahora });
  if (p.grupo) e.desempate = []; // lo que decidió la mesa valía para la tabla de antes
  marcarFase(e);
  return e;
}

export function reabrir(e0, id) {
  const e = copia(e0);
  const p = abrirPartido(e, id, 'fin');
  if (dependientes(e, id).some(empezado)) falla('El juego siguiente ya empezó: este resultado queda firme.');
  p.est = p.ent ? 'vivo' : 'pend';
  delete p.gan; delete p.como; delete p.fin;
  if (p.grupo) e.desempate = [];
  marcarFase(e);
  return e;
}

/* ---------- Dibujo de la llave ---------- */

/**
 * Posiciones de la llave: columna (0 = primera ronda) y fila de cada partido, más los pases libres.
 * La fila de un partido es el promedio de los dos que lo alimentan.
 */
export function trazado(e) {
  if (!e.raiz) return { columnas: 0, filas: 0, juegos: [], pases: [], lineas: [], rondas: [] };
  const n = niveles(e);
  const max = Math.max(...Object.values(n));
  const juegos = [], pases = [], lineas = [];
  let filas = 0;
  const visitar = (id) => {
    const p = e.partidos[id];
    const col = max - n[id];
    const hijos = ['a', 'b'].map((l) => {
      if (p[l].de) { const y = visitar(p[l].de); lineas.push({ de: p[l].de, a: id, lado: l, col: col - 1, y }); return y; }
      if (col === 0) return null;
      const y = filas++;
      pases.push({ eq: p[l].eq, partido: id, lado: l, col: col - 1, y });
      lineas.push({ pase: p[l].eq, a: id, lado: l, col: col - 1, y });
      return y;
    });
    const y = hijos[0] === null ? filas++ : (hijos[0] + hijos[1]) / 2;
    juegos.push({ id, col, y });
    return y;
  };
  visitar(e.raiz);
  for (const l of lineas) l.hasta = juegos.find((j) => j.id === l.a).y;
  return { columnas: max + 1, filas, juegos, pases, lineas, rondas: Array.from({ length: max + 1 }, (_, c) => nombreRonda(e, max - c, n)) };
}

/* ---------- Reportes ---------- */

const celda = (v) => {
  let t = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`; // Excel ejecutaría como fórmula un nombre que empiece así.
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const csv = (filas) => `\uFEFF${filas.map((f) => f.map(celda).join(';')).join('\r\n')}\r\n`;
const hora = (ms) => (ms ? new Date(ms).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }) : '');
const ESTADO = { pend: 'Por jugar', vivo: 'En juego', fin: 'Terminado' };
export const ESTADO_EQUIPO = { campeon: 'Campeón', subcampeon: 'Subcampeón', tercero: 'Tercer lugar', cuarto: 'Cuarto lugar', activo: 'En competencia', eliminado: 'Eliminado' };

/** Pizarra en CSV: de todo el torneo, o de un solo partido si se pasa su id. */
export function csvPartidos(e, solo) {
  const lista = listaPartidos(e).filter((x) => !solo || x.id === solo).sort((x, y) => x.p.n - y.p.n);
  const max = Math.max(e.reglas.innings, ...lista.map((x) => x.p.inn || 0));
  const nombre = (id) => equipo(e, id)?.nombre || 'Por definir';
  const filas = [['Juego', 'Ronda', 'Estado', 'Equipo', ...Array.from({ length: max }, (_, i) => `Inning ${i + 1}`), 'Carreras', 'Resultado', 'Cómo terminó', 'Inicio', 'Fin']];
  for (const { p, ronda, eq } of lista) {
    const t = totales(p);
    for (const l of ['a', 'b']) {
      filas.push([p.n, ronda, ESTADO[p.est], nombre(eq[l]), ...Array.from({ length: max }, (_, i) => p.ent?.[l][i] ?? ''),
        hayMarcador(p) ? t[l] : '', p.gan ? (p.gan === l ? 'Ganó' : 'Perdió') : '', p.como ? COMO[p.como] : '', hora(p.ini), hora(p.fin)]);
    }
  }
  return csv(filas);
}

export function csvEquipos(e) {
  return csv([['Equipo', 'Estado', 'Ronda', 'Juegos', 'Ganados', 'Perdidos', 'Carreras a favor', 'Carreras en contra', 'Entró tarde', 'Jugadores'],
    ...tabla(e).map((f) => {
      const x = equipo(e, f.id);
      return [x.nombre, ESTADO_EQUIPO[f.estado], f.ronda, f.jj, f.jg, f.jp, f.cf, f.cc, x.tarde ? 'Sí' : 'No', x.jugadores.join(', ')];
    })]);
}

export function csvTabla(e) {
  return csv([['Posición', 'Equipo', 'JJ', 'JG', 'JP', 'CA', 'CP', 'DIF'],
    ...posiciones(e).filas.map((f) => [f.pos, equipo(e, f.id).nombre, f.jj, f.jg, f.jp, f.ca, f.cp, f.dif])]);
}

/** Revisa un respaldo antes de cargarlo. No confía en el archivo. */
export function validar(x) {
  const mal = () => falla('Ese archivo no es un respaldo válido de este torneo.');
  const hasta = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!x || x.v !== 1 || !Array.isArray(x.equipos) || typeof x.partidos !== 'object' || !x.partidos) mal();
  if (!['sin', 'inscripcion', 'juego', 'fin'].includes(x.fase) || x.equipos.length > MAX_EQUIPOS) mal();
  for (const q of x.equipos) if (!/^e\d+$/.test(q?.id) || typeof q.nombre !== 'string' || !Array.isArray(q.jugadores) || !/^#[0-9a-f]{6}$/i.test(q.color)) mal();
  if (new Set(x.equipos.map((q) => q.id)).size !== x.equipos.length) mal();
  const ids = Object.keys(x.partidos);
  for (const id of ids) {
    const p = x.partidos[id];
    if (!/^p\d+$/.test(id) || !p?.a || !p.b || !['pend', 'vivo', 'fin'].includes(p.est) || !Number.isInteger(p.n)) mal();
    if (p.est === 'vivo' && !p.ent) mal();
    if (p.est === 'fin' && !(['a', 'b'].includes(p.gan) && Object.hasOwn(COMO, p.como))) mal();
    if (p.est !== 'fin' && p.gan) mal();
    if (p.ent && !(['a', 'b'].every((l) => Array.isArray(p.ent[l]) && p.ent[l].length <= 30 && [...p.ent[l]].every((c) => hasta(c, 99)))
      && ['a', 'b'].includes(p.prim) && p.inn >= 1 && hasta(p.inn, 30) && hasta(p.mitad, 1) && hasta(p.outs, 4))) mal();
  }
  const conLlave = ['juego', 'fin'].includes(x.fase);
  if (conLlave) {
    // La llave debe ser un árbol: cada partido y cada equipo aparecen una sola vez. Un ciclo colgaría el panel.
    const vistos = new Set();
    const grupos = ids.filter((id) => x.partidos[id].grupo);
    for (const id of grupos) {
      const { a, b } = x.partidos[id];
      if (!equipo(x, a.eq) || !equipo(x, b.eq) || a.eq === b.eq) mal();
      vistos.add(id);
    }
    const bajar = (id) => {
      if (vistos.has(id) || !Object.hasOwn(x.partidos, id)) mal();
      vistos.add(id);
      for (const l of ['a', 'b']) {
        const { de, eq, pos } = x.partidos[id][l];
        if (de) bajar(de); else if (grupos.length) { if (!pos || !hasta(pos, x.equipos.length) || vistos.has(pos)) mal(); vistos.add(pos); } else if (!equipo(x, eq) || vistos.has(eq)) mal(); else vistos.add(eq);
      }
    };
    bajar(x.raiz);
    if (x.tercero) { if (!Object.hasOwn(x.partidos, x.tercero) || vistos.has(x.tercero) || x.partidos[x.tercero].a.pd !== 'a' || x.partidos[x.tercero].b.pd !== 'b') mal(); vistos.add(x.tercero); }
    if (grupos.length ? ids.some((id) => !vistos.has(id)) : vistos.size !== ids.length + x.equipos.length) mal();
  }
  const lineas = (t) => partirNormas(t).slice(0, MAX_NORMAS).map((n) => n.slice(0, MAX_NORMA));
  const e = { ...vacio(), ...x, reglas: leerReglas(x.reglas), normas: lineas(x.normas), creditos: lineas(x.creditos) };
  e.desempate = Array.isArray(x.desempate) ? x.desempate.filter((id) => equipo(x, id)) : [];
  if (!conLlave) Object.assign(e, { partidos: {}, raiz: null, tercero: null });
  e.tercero ||= null;
  e.seq = Math.max(0, ...[...x.equipos.map((q) => q.id), ...ids].map((id) => Number(id.slice(1))), Number.isSafeInteger(x.seq) ? x.seq : 0);
  e.nombre = limpio(e.nombre, 60); e.lugar = limpio(e.lugar, 60); e.fecha = limpio(e.fecha, 10);
  try { tabla(e); trazado(e); cola(e); inscripcion(e); } catch { mal(); }
  return e;
}
