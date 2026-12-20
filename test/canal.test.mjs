import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCanal, abrirCandado, firmar, leerSobre, paquete, partir, comparar } from '../js/canal.js';

test('solo el código correcto abre el candado, y solo su firma se acepta', async () => {
  const canal = await crearCanal('GOMITA-12345');
  assert.equal(await abrirCandado(canal, 'GOMITA-12346'), null);
  const llave = await abrirCandado(canal, ' gomita 12345 ');
  const estado = { v: 1, rev: 5, nombre: 'Ñandú' };
  const sobre = await firmar(llave, estado);
  assert.deepEqual(await leerSobre(canal, sobre), estado);
  assert.equal(await leerSobre(canal, sobre.replace('Ñandú', 'Trampa')), null);
  const ajeno = await crearCanal('OTRO-CODIGO-1');
  assert.equal(await leerSobre(canal, await firmar(await abrirCandado(ajeno, 'OTRO-CODIGO-1'), estado)), null);
  for (const basura of ['', 'null', '{}', '{"e":"1","f":"x"}']) assert.equal(await leerSobre(canal, basura), null);
});

test('un panel atrasado no pisa el torneo: distingue lo viejo, lo nuevo y el choque', () => {
  const yo = { actual: 50, visto: 50, conocidas: [40, 50] };
  assert.equal(comparar(50, yo), 'igual');
  assert.equal(comparar(40, yo), 'vieja');
  assert.equal(comparar(90, yo), 'nueva');
  // Un toque sin haber leído el canal hace una versión con hora mayor que la del otro teléfono.
  assert.equal(comparar(90, { actual: 200, visto: 50, conocidas: [50, 200] }), 'choque');
  // Varios cambios seguidos: el eco del primero no es un choque.
  assert.equal(comparar(201, { actual: 202, visto: 50, conocidas: [50, 201, 202] }), 'vieja');
});

test('los paquetes MQTT se reconstruyen aunque lleguen partidos o pegados', () => {
  const cuerpos = [0, 1, 127, 128, 16383, 16384, 40000].map((n) => new Uint8Array(n).fill(n % 251));
  const todo = cuerpos.flatMap((c) => Array.from(paquete(0x31, c)));
  for (const corte of [1, 3, 129, 5000, todo.length]) {
    let resto = new Uint8Array(0);
    const vistos = [];
    for (let i = 0; i < todo.length; i += corte) {
      let lista;
      [lista, resto] = partir(Uint8Array.from([...resto, ...todo.slice(i, i + corte)]));
      vistos.push(...lista);
      if (corte < 129 && vistos.length >= 4) break; // de a pocos bytes basta con los primeros
    }
    vistos.forEach((v, i) => { assert.equal(v.tipo, 3); assert.deepEqual(Array.from(v.cuerpo), Array.from(cuerpos[i])); });
    assert.ok(corte < 129 || vistos.length === cuerpos.length);
  }
});
