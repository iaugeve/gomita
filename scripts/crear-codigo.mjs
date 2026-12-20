// Crea el código del organizador y el canal en vivo.
//   node scripts/crear-codigo.mjs              genera un código al azar
//   node scripts/crear-codigo.mjs "Mi código"  usa el tuyo (mínimo 10 letras o números)
// Escribe js/config.js (público) y CODIGO-ADMIN.txt (privado, fuera de git).
// Correrlo de nuevo cambia el canal: el torneo publicado con el código anterior deja de verse.
import { existsSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { crearCanal, normalizarCodigo } from '../js/canal.js';

const raiz = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const forzar = args.includes('--forzar');
const propio = args.find((a) => a !== '--forzar');

if (existsSync(new URL('js/config.js', raiz)) && !forzar) {
  console.error('Ya existe js/config.js. Para reemplazar el código y el canal, agrega --forzar.');
  process.exit(1);
}
if (propio && normalizarCodigo(propio).length < 10) {
  // El candado viaja en un archivo público: un código corto se puede adivinar sin conexión.
  console.error('El código debe tener al menos 10 letras o números.');
  process.exit(1);
}

const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin I, L, O, 0 ni 1, que se confunden
const tanda = () => Array.from({ length: 5 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
const codigo = propio || `${tanda()}-${tanda()}`;
const canal = await crearCanal(codigo);

writeFileSync(new URL('js/config.js', raiz), `// Generado por scripts/crear-codigo.mjs. Es público: la llave para firmar va cifrada con el código del organizador.
export const CANAL = ${JSON.stringify(canal, null, 2)};

// Servidores MQTT públicos, en orden de preferencia. El panel publica en todos; el público usa los dos primeros
// y deja el resto de reserva.
// EMQX va de último: entrega en vivo, pero a veces no guarda el último mensaje.
// Si cambias esta lista, cambia también connect-src en index.html y admin.html.
export const SERVIDORES = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
`);
writeFileSync(new URL('CODIGO-ADMIN.txt', raiz), `Código del organizador: ${codigo}\r\n\r\nSe escribe en admin.html. No lo subas a internet ni lo compartas con el público.\r\n`);
console.log('Listo: js/config.js y CODIGO-ADMIN.txt');
