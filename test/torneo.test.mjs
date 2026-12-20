import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/torneo.js';

// Azar repetible para que una falla se pueda reproducir.
const dado = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const torneo = (n, reglas, azar = dado(7)) => {
  let e = T.crearTorneo({ nombre: 'Prueba', reglas });
  for (let i = 1; i <= n; i++) e = T.agregarEquipo(e, { nombre: `Equipo ${i}` });
  return n > 1 ? T.sortear(e, azar) : e;
};
const ganar = (e, id, gan = 'a') => { // partido completo: gana `gan` 1 a 0
  e = T.iniciar(e, id, gan);
  e = T.carrera(e, id);
  while (!T.veredicto(e.partidos[id], e.reglas)) e = T.out(e, id);
  return T.terminar(e, id);
};
// Igual que `ganar`, pero con la pizarra final de una vez: la simulación prueba la llave, no los outs.
const ganarRapido = (e, id, gan) => {
  const ent = { [gan]: [1], [T.otro(gan)]: [] };
  return T.terminar(T.corregir(T.iniciar(e, id, 'a'), id, { ent, inn: e.reglas.innings, mitad: 1, outs: 3 }), id);
};
const jugar = (e, ronda) => {
  for (const x of T.cola(e).filter((y) => y.nivel === ronda)) e = ganar(e, x.id);
  return e;
};
const outs = (e, id, n) => { while (n--) e = T.out(e, id); return e; };
const solo = (reglas) => { const e = torneo(2, reglas); return [T.iniciar(e, e.raiz, 'a'), e.raiz]; };

test('el sorteo arma N-1 partidos y nadie queda a más de una ronda de distancia', () => {
  for (let n = 2; n <= 32; n++) {
    const e = torneo(n, {}, dado(n));
    const niv = T.niveles(e);
    assert.equal(Object.keys(niv).length, n - 1);
    const hojas = Object.entries(e.partidos).flatMap(([id, p]) => ['a', 'b'].filter((l) => p[l].eq).map((l) => [p[l].eq, niv[id]]));
    assert.equal(new Set(hojas.map((h) => h[0])).size, n);
    const prof = hojas.map((h) => h[1]);
    assert.ok(Math.max(...prof) - Math.min(...prof) <= 1);
    assert.equal(Object.values(e.partidos).find((p) => p.n === 1) && niv[Object.keys(e.partidos).find((id) => e.partidos[id].n === 1)], Math.max(...prof));
  }
});

test('6 equipos en cuartos: entran dos más y ocupan los pases libres', () => {
  let e = torneo(6);
  e = ganar(e, T.cola(e)[0].id);
  assert.deepEqual([T.inscripcion(e).tipo, T.inscripcion(e).cupos], ['cupo', 2]);
  let info;
  [e, info] = T.inscribirTarde(e, { nombre: 'Tarde 1' }, dado(1));
  assert.equal(T.niveles(e)[info.partido], 2);
  [e] = T.inscribirTarde(e, { nombre: 'Tarde 2' }, dado(2));
  assert.equal(Object.values(T.niveles(e)).filter((n) => n === 2).length, 4);
  // Llave de 8 llena, sin semifinales: solo queda abrir una previa.
  assert.equal(T.inscripcion(e).tipo, 'previa');
});

test('con las semifinales empezadas no entra nadie', () => {
  let e = torneo(6);
  e = jugar(e, 2);
  assert.equal(T.inscripcion(e).tipo, 'cupo'); // cuartos jugados, los dos con pase libre siguen sin jugar
  e = T.iniciar(e, T.cola(e)[0].id);
  assert.equal(T.inscripcion(e).abierta, false);
  assert.match(T.inscripcion(e).motivo, /semifinales/);
  assert.throws(() => T.inscribirTarde(e, { nombre: 'Tarde' }), /semifinales/);
});

test('3 equipos: el cuarto entra en la otra semifinal aunque la primera ya se jugó', () => {
  let e = torneo(3);
  e = jugar(e, 1);
  assert.equal(T.inscripcion(e).tipo, 'cupo');
  [e] = T.inscribirTarde(e, { nombre: 'Cuarto' });
  assert.equal(Object.values(T.niveles(e)).filter((n) => n === 1).length, 2);
  assert.equal(T.inscripcion(e).abierta, false);
});

test('llave llena: la previa se abre solo mientras nadie juegue la ronda siguiente, y se empareja', () => {
  let e = torneo(8);
  e = ganar(e, T.cola(e)[0].id);
  assert.equal(T.inscripcion(e).tipo, 'previa');
  let a, b;
  [e, a] = T.inscribirTarde(e, { nombre: 'Nueve' }, dado(3));
  assert.equal(T.nombreRonda(e, 3), 'Previa');
  [e, b] = T.inscribirTarde(e, { nombre: 'Diez' }, dado(4));
  // El segundo equipo va contra el otro lado del mismo cuarto de final: ambos llegan con un juego encima.
  const padre = (id) => Object.entries(e.partidos).find(([, p]) => p.a.de === id || p.b.de === id)[0];
  assert.equal(padre(a.partido), padre(b.partido));

  let f = torneo(8);
  f = jugar(f, 2);
  assert.equal(T.inscripcion(f).abierta, false);

  let g = torneo(16);
  const cuartos = () => T.cola(g).filter((x) => x.nivel === 2);
  while (!cuartos().length) g = ganar(g, T.cola(g)[0].id);
  g = T.iniciar(g, cuartos()[0].id);
  assert.match(T.inscripcion(g).motivo, /injusto/);
});

test('simulación: 3000 torneos al azar con llegadas tarde terminan bien y son justos', () => {
  for (let s = 1; s <= 3000; s++) {
    const r = dado(s);
    let e = torneo(2 + Math.floor(r() * 14), { tercero: r() < 0.5 }, r);
    for (let pasos = 0; e.fase !== 'fin'; pasos++) {
      assert.ok(pasos < 200, `semilla ${s} no termina`);
      const ins = T.inscripcion(e);
      if (r() < 0.25 && ins.abierta) {
        const antes = T.niveles(e);
        const primera = Math.max(...Object.values(antes));
        const firmes = JSON.stringify(Object.entries(e.partidos).filter(([, p]) => p.est !== 'pend'));
        let info;
        [e, info] = T.inscribirTarde(e, { nombre: `Tarde ${e.seq}` }, r);
        // Entra en la primera ronda, y nada de lo jugado cambia.
        const niv = T.niveles(e)[info.partido];
        assert.equal(niv, ins.tipo === 'previa' ? primera + 1 : primera);
        assert.equal(JSON.stringify(Object.entries(e.partidos).filter(([, p]) => p.est !== 'pend')), firmes);
        continue;
      }
      const c = T.cola(e);
      assert.ok(c.length, `semilla ${s} sin juegos por jugar`);
      const x = c[r() < 0.7 ? 0 : Math.floor(r() * c.length)];
      e = r() < 0.1 ? T.terminar(e, x.id, { gan: 'b', como: 'wo' }) : ganarRapido(e, x.id, r() < 0.5 ? 'a' : 'b');
      T.trazado(e);
    }
    if (s % 10 === 0) assert.deepEqual(T.validar(JSON.parse(JSON.stringify(e))), e);
    const filas = T.tabla(e);
    assert.equal(Object.keys(T.niveles(e)).length - (T.hayTercero(e) ? 1 : 0), e.equipos.length - 1);
    assert.equal(filas.filter((f) => f.estado === 'campeon').length, 1);
    assert.ok(filas.every((f) => f.jj >= 1 && f.estado !== 'activo'));
    assert.equal(filas.find((f) => f.estado === 'campeon').jp, 0);
  }
});

test('tres outs cambian de equipo y el inning avanza', () => {
  let [e, id] = solo();
  e = outs(T.carrera(e, id), id, 2);
  assert.deepEqual([e.partidos[id].outs, T.alBate(e.partidos[id])], [2, 'a']);
  e = T.out(e, id);
  assert.deepEqual([e.partidos[id].outs, e.partidos[id].inn, T.alBate(e.partidos[id])], [0, 1, 'b']);
  e = outs(e, id, 3);
  assert.deepEqual([e.partidos[id].inn, T.alBate(e.partidos[id])], [2, 'a']);
  assert.deepEqual(e.partidos[id].ent, { a: [1, 0], b: [0] });
});

test('si el que batea segundo ya gana, no batea el último inning', () => {
  let [e, id] = solo();
  e = T.carrera(outs(e, id, 3), id);          // b anota en el primero
  e = outs(e, id, 3 + 6 * 3 + 3);             // hasta cerrar la parte alta del quinto
  assert.deepEqual(T.veredicto(e.partidos[id], e.reglas), { gan: 'b', como: 'final' });
  assert.equal(e.partidos[id].ent.b.length, 4);
  assert.throws(() => T.out(e, id), /cumplió/);
  e = T.terminar(e, id);
  assert.deepEqual([e.fase, e.partidos[id].gan], ['fin', 'b']);
});

test('dejarlo en el terreno, empate con extra inning y La Parecita', () => {
  let [e, id] = solo();
  e = outs(e, id, 3 * 9);                     // parte baja del quinto, 0 a 0
  assert.equal(T.veredicto(T.carrera(e, id).partidos[id], e.reglas).como, 'terreno');
  e = outs(e, id, 3);
  assert.equal(e.partidos[id].inn, 6);
  assert.throws(() => T.terminar(e, id), /empatado/);
  const f = T.terminar(outs(e, id, 6), id, { gan: 'b', como: 'parecita' });
  assert.deepEqual([f.partidos[id].gan, f.partidos[id].como], ['b', 'parecita']);
});

test('nocaut: espera a que el rival haya tenido su turno', () => {
  let [e, id] = solo({ nocaut: 5 });
  for (let i = 0; i < 6; i++) e = T.carrera(e, id);
  assert.equal(T.veredicto(e.partidos[id], e.reglas), null);
  e = outs(e, id, 3);
  assert.equal(T.veredicto(e.partidos[id], e.reglas), null);
  e = outs(e, id, 3);
  assert.equal(T.veredicto(e.partidos[id], e.reglas).como, 'nocaut');
  const [g, gid] = solo({ nocaut: 0 });
  let h = g; for (let i = 0; i < 40; i++) h = T.carrera(h, gid);
  assert.equal(T.veredicto(outs(h, gid, 6).partidos[gid], h.reglas), null);
});

test('inning de oro: la carrera vale doble solo en el último inning', () => {
  let [e, id] = solo({ innings: 2, oro: true });
  e = outs(T.carrera(e, id), id, 6);
  e = T.carrera(e, id);
  assert.deepEqual(e.partidos[id].ent.a, [1, 2]);
  assert.deepEqual(T.carrera(e, id, -1).partidos[id].ent.a, [1, 0]);
});

test('corregir: rehace la pizarra, cambia al ganador solo si el juego siguiente no empezó', () => {
  let [v, id] = solo();
  v = T.corregir(v, id, { ent: { a: [2, '3', 9], b: [1] }, inn: 2, mitad: 0, outs: 1 });
  assert.deepEqual(v.partidos[id].ent, { a: [2, 3], b: [1] });
  v = T.corregir(v, id, { ent: { a: [-4, 'x'], b: [1, 5] }, inn: 2, mitad: 1, outs: 0 });
  assert.deepEqual(v.partidos[id].ent, { a: [0, 0], b: [1, 5] });

  let e = torneo(4);
  const [x, y] = T.cola(e).map((j) => j.id);
  e = ganar(ganar(e, x), y);
  const alReves = { ent: { a: [0, 0, 0, 0, 0], b: [4, 0, 0, 0, 0] } };
  assert.equal(T.corregir(e, x, alReves).partidos[x].gan, 'b');
  assert.throws(() => T.corregir(e, x, { ent: { a: [], b: [] } }), /empatado/);
  const f = T.iniciar(e, e.raiz);
  assert.throws(() => T.corregir(f, x, alReves), /ya empezó/);
  assert.throws(() => T.reabrir(f, x), /ya empezó/);
  assert.equal(T.reabrir(e, x).partidos[x].est, 'vivo');
});

test('tercer lugar: lo juegan los que pierden la semifinal y el torneo espera por él', () => {
  let e = torneo(4, { tercero: true });
  e = jugar(e, 1);
  const t = T.listaPartidos(e).find((x) => x.nivel === 0.5);
  const perdedores = T.tabla(e).filter((f) => f.jp === 1).map((f) => f.id).sort();
  assert.deepEqual([t.eq.a, t.eq.b].sort(), perdedores);
  assert.equal(T.cola(e)[0].id, t.id);
  e = ganar(e, e.raiz);
  assert.equal(e.fase, 'juego');
  e = ganar(e, t.id);
  assert.equal(e.fase, 'fin');
  assert.deepEqual(T.tabla(e).map((f) => f.estado), ['campeon', 'subcampeon', 'tercero', 'cuarto']);
});

test('validaciones de equipos y sorteo', () => {
  let e = T.crearTorneo({ nombre: 'X' });
  e = T.agregarEquipo(e, { nombre: ' Los  Tiburones ', jugadores: 'Ana\nLuis, Pedro' });
  assert.deepEqual([e.equipos[0].nombre, e.equipos[0].jugadores], ['Los Tiburones', ['Ana', 'Luis', 'Pedro']]);
  assert.throws(() => T.agregarEquipo(e, { nombre: 'LOS TIBURÓNES' }), /Ya hay/);
  assert.throws(() => T.agregarEquipo(e, { nombre: '  ' }), /nombre/);
  assert.throws(() => T.sortear(e), /al menos 2/);
  assert.throws(() => T.crearTorneo({ nombre: '' }), /nombre/);
  const s = torneo(4);
  assert.equal(T.anularSorteo(s).fase, 'inscripcion');
  assert.throws(() => T.sortear(ganar(s, T.cola(s)[0].id)), /jugados/);
});

test('reportes: sin fórmulas de Excel, y el respaldo va y vuelve igual', () => {
  let e = T.crearTorneo({ nombre: 'X' });
  e = T.agregarEquipo(e, { nombre: '=1+1' });
  e = T.agregarEquipo(e, { nombre: 'Uno; "dos"' });
  e = ganar(T.sortear(e), T.sortear(e).raiz);
  const t = T.csvPartidos(e);
  assert.ok(t.includes("'=1+1") && t.includes('"Uno; ""dos"""'));
  assert.equal(T.csvPartidos(e, e.raiz).trim().split('\r\n').length, 3);
  assert.equal(T.csvEquipos(e).trim().split('\r\n').length, 3);
  assert.deepEqual(T.validar(JSON.parse(JSON.stringify(e))), e);
  for (const malo of [null, {}, { ...e, v: 2 }, { ...e, raiz: 'p99' }, { ...e, equipos: [{ id: 'e1', nombre: 'x', jugadores: [], color: 'red;}' }] }]) {
    assert.throws(() => T.validar(malo), /respaldo/);
  }
});

test('posiciones: llegar más lejos pesa más que las carreras', () => {
  for (let s = 0; s < 60; s++) {
    const azar = dado(s);
    let e = torneo(5 + (s % 8), {}, azar);
    while (e.fase !== 'fin') e = ganarRapido(e, T.cola(e)[0].id, azar() < 0.5 ? 'a' : 'b');
    const niv = T.tabla(e).filter((f) => f.estado === 'eliminado').map((f) => f.nivel);
    assert.deepEqual(niv, [...niv].sort((x, y) => x - y));
  }
});

test('corregir un juego terminado: actualiza cómo terminó y no regala la victoria sin el último turno', () => {
  let [e, id] = solo();
  e = T.corregir(e, id, { ent: { a: [0, 0, 0, 0, 0], b: [1, 0, 0, 0] }, inn: 5, mitad: 0, outs: 3 });
  e = T.terminar(e, id);
  assert.throws(() => T.corregir(e, id, { ent: { a: [0, 0, 0, 0, 2], b: [1, 0, 0, 0] } }), /falta su turno/);

  [e, id] = solo();
  e = T.terminar(T.corregir(e, id, { ent: { a: [14], b: [0] }, inn: 2, mitad: 0, outs: 0 }), id);
  assert.equal(e.partidos[id].como, 'nocaut');
  assert.equal(T.corregir(e, id, { ent: { a: [4, 0], b: [3] } }).partidos[id].como, 'acordado');
});

test('quitar una carrera que no existe avisa, y un sorteo nuevo borra la marca de tarde', () => {
  const [e, id] = solo();
  assert.throws(() => T.carrera(e, id, -1), /no tiene carreras/);
  const [t] = T.inscribirTarde(torneo(6), { nombre: 'Siete' });
  assert.ok(t.equipos.at(-1).tarde);
  assert.ok(!T.sortear(t).equipos.some((q) => q.tarde));
});

test('un respaldo dañado se rechaza en vez de colgar el panel', () => {
  const bueno = jugar(torneo(6, { tercero: true }), 2);
  T.validar(structuredClone(bueno));
  const dañar = (f) => { const x = structuredClone(bueno); f(x, x.partidos[x.raiz]); return () => T.validar(x); };
  assert.throws(dañar((x, p) => { p.a = { de: x.raiz }; }), /respaldo/);
  assert.throws(dañar((x, p) => { p.b = { ...p.a }; }), /respaldo/);
  assert.throws(dañar((x) => { x.tercero = 'p99'; }), /respaldo/);
  assert.throws(dañar((x, p) => { p.a = {}; }), /respaldo/);
  assert.throws(dañar((x, p) => { p.est = 'fin'; p.gan = 'a'; p.como = 'final'; }), /respaldo/);
  const sinSeq = structuredClone(bueno); delete sinSeq.seq;
  assert.equal(T.validar(sinSeq).seq, bueno.seq);
});

test('las normas y los jugadores se guardan limpios, y un torneo de antes sigue sirviendo', () => {
  let e = torneo(4);
  assert.equal(e.reglas.jugadores, 4);
  e = T.ajustarTorneo(e, { normas: ' Una   base \n\n Dos ', reglas: { jugadores: 5 } });
  assert.deepEqual([e.normas, e.reglas.jugadores], [['Una base', 'Dos'], 5]);
  assert.deepEqual(T.ajustarTorneo(e, { nombre: 'Otro' }).normas, e.normas);
  assert.throws(() => T.ajustarTorneo(e, { normas: 'x\n'.repeat(31) }), /caben 30/);
  assert.throws(() => T.ajustarTorneo(e, { normas: `a\n${'x'.repeat(401)}` }), /norma 2/);
  const viejo = structuredClone(e);
  delete viejo.normas; delete viejo.reglas.jugadores;
  const v = T.validar(viejo);
  assert.deepEqual([v.normas, v.reglas.jugadores], [[], 4]);
  assert.deepEqual(T.ajustarTorneo(viejo, { reglas: { nocaut: 10 } }).reglas.jugadores, 4);
});

test('el juego recuerda si la moneda decidió quién batea', () => {
  const e = torneo(2);
  assert.equal(T.iniciar(e, e.raiz, 'b', { moneda: true }).partidos[e.raiz].moneda, true);
  assert.equal(T.iniciar(e, e.raiz, 'b').partidos[e.raiz].moneda, false);
});
