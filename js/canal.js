// Canal en vivo: lleva el estado del torneo del panel a los teléfonos del público.
//
// El sitio es estático y no tiene servidor. El panel publica el estado completo en servidores MQTT
// públicos, que guardan el último mensaje ("retained") y se lo dan a quien se conecte después.
// Cualquiera puede escribir en un canal público, así que cada mensaje va firmado (ECDSA P-256) y
// todo lo que no traiga una firma válida se descarta. La llave para firmar vive cifrada en config.js
// y solo se abre con el código del organizador.
//
// ponytail: servidores públicos, gratis y sin garantía de servicio. Si algún día hace falta garantía,
// se cambia la lista SERVIDORES de config.js por un servidor MQTT propio; nada más cambia.

const enc = new TextEncoder();
const dec = new TextDecoder();
const aB64 = (buf) => btoa(Array.from(new Uint8Array(buf), (b) => String.fromCharCode(b)).join(''));
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const CURVA = { name: 'ECDSA', namedCurve: 'P-256' };
const FIRMA = { name: 'ECDSA', hash: 'SHA-256' };
const VUELTAS = 600000;

/* ---------- Código del organizador y firma ---------- */

export const normalizarCodigo = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');

async function llaveDeCodigo(codigo, sal, vueltas) {
  const base = await crypto.subtle.importKey('raw', enc.encode(normalizarCodigo(codigo)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Crea un canal nuevo protegido con un código. Lo usa scripts/crear-codigo.mjs. */
export async function crearCanal(codigo) {
  const par = await crypto.subtle.generateKey(CURVA, true, ['sign', 'verify']);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const privada = await crypto.subtle.exportKey('pkcs8', par.privateKey);
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llaveDeCodigo(codigo, sal, VUELTAS), privada);
  return {
    topico: `gomita/${aB64(crypto.getRandomValues(new Uint8Array(12))).replace(/[^A-Za-z0-9]/g, 'x')}/estado`,
    publica: aB64(await crypto.subtle.exportKey('spki', par.publicKey)),
    candado: { sal: aB64(sal), iv: aB64(iv), datos: aB64(datos), vueltas: VUELTAS },
  };
}

/** Devuelve la llave para firmar, o null si el código no es. */
export async function abrirCandado(canal, codigo) {
  const { sal, iv, datos, vueltas } = canal.candado;
  try {
    const privada = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await llaveDeCodigo(codigo, deB64(sal), vueltas), deB64(datos));
    return await crypto.subtle.importKey('pkcs8', privada, CURVA, false, ['sign']);
  } catch (err) {
    if (err.name === 'OperationError') return null;
    throw err;
  }
}

export async function firmar(llave, estado) {
  const e = JSON.stringify(estado);
  return JSON.stringify({ e, f: aB64(await crypto.subtle.sign(FIRMA, llave, enc.encode(e))) });
}

/** Lee un sobre firmado. Devuelve el estado, o null si la firma no es válida. */
export async function leerSobre(canal, texto) {
  try {
    const { e, f } = JSON.parse(texto);
    canal.llave ??= crypto.subtle.importKey('spki', deB64(canal.publica), CURVA, false, ['verify']);
    if (!await crypto.subtle.verify(FIRMA, await canal.llave, deB64(f), enc.encode(e))) return null;
    const estado = JSON.parse(e);
    return estado.v === 1 && Number.isFinite(estado.rev) ? estado : null;
  } catch { return null; }
}

/**
 * Qué hacer con un estado que llega, para que un panel con datos viejos no pise el torneo:
 *   'igual'   es lo mismo que hay aquí
 *   'vieja'   ya se conocía: el servidor está atrasado y hay que reponerle lo actual
 *   'nueva'   viene de otro teléfono y aquí no hay cambios sin publicar
 *   'choque'  viene de otro teléfono y aquí también hubo cambios: decide el organizador
 * `visto` es la última versión que pasó por el canal, y `conocidas` las que este panel hizo o recibió.
 */
export function comparar(rev, { actual, visto, conocidas }) {
  if (rev === actual) return 'igual';
  if (rev <= visto || conocidas.includes(rev)) return 'vieja';
  return actual <= visto ? 'nueva' : 'choque';
}

/* ---------- MQTT 3.1.1 mínimo sobre WebSocket ---------- */

const cadena = (t) => { const b = enc.encode(t); return [b.length >> 8, b.length & 255, ...b]; };

export function paquete(cabecera, ...partes) {
  const cuerpo = partes.flatMap((p) => Array.from(p));
  const largo = [];
  let n = cuerpo.length;
  do { const d = n % 128; n = Math.floor(n / 128); largo.push(n ? d | 128 : d); } while (n);
  return new Uint8Array([cabecera, ...largo, ...cuerpo]);
}

/** Separa los paquetes completos de un búfer. Devuelve [paquetes, sobrante]. */
export function partir(buf) {
  const lista = [];
  let i = 0;
  while (i < buf.length) {
    let largo = 0, mult = 1, j = i + 1;
    while (j < buf.length && buf[j] & 128) { largo += (buf[j++] & 127) * mult; mult *= 128; }
    if (j >= buf.length) break;
    largo += buf[j++] * mult;
    if (j + largo > buf.length) break;
    lista.push({ tipo: buf[i] >> 4, marcas: buf[i] & 15, cuerpo: buf.subarray(j, j + largo) });
    i = j + largo;
  }
  return [lista, buf.slice(i)];
}

/** Una conexión que se reconecta sola. */
class Conexion {
  constructor(url, topico, { alMensaje, alCambio }) {
    Object.assign(this, { url, topico, alMensaje, alCambio, lista: false, leida: false, intentos: 0, visto: 0 });
    this.abrir();
  }

  abrir() {
    clearTimeout(this.reintento);
    const ws = new WebSocket(this.url, 'mqtt');
    let resto = new Uint8Array(0);
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    this.limite = setTimeout(() => this.caer(ws), 12000);
    ws.onopen = () => ws.send(paquete(0x10, cadena('MQTT'), [4, 2, 0, 60], cadena(`gom${Math.random().toString(36).slice(2)}`)));
    ws.onclose = ws.onerror = () => this.caer(ws);
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws) return;
      this.visto = Date.now();
      const nuevo = new Uint8Array(data);
      const junto = new Uint8Array(resto.length + nuevo.length);
      junto.set(resto); junto.set(nuevo, resto.length);
      let lista;
      [lista, resto] = partir(junto);
      for (const { tipo, cuerpo } of lista) {
        if (tipo === 2) {
          if (cuerpo[1] !== 0) { this.caer(ws); return; }
          this.suscribir();
        } else if (tipo === 9) {
          if (this.lista) continue; // respuesta a revisar()
          clearTimeout(this.limite);
          this.lista = true; this.intentos = 0;
          this.latido = setInterval(() => this.pulso(), 25000);
          this.esperarLectura();
          this.alCambio(this);
        } else if (tipo === 3) {
          this.leida = true;
          this.alMensaje(dec.decode(cuerpo.subarray(2 + (cuerpo[0] << 8 | cuerpo[1]))), this);
        }
      }
    };
  }

  suscribir() { this.ws.send(paquete(0x82, [0, 1], cadena(this.topico), [0])); }

  /** Suscribirse otra vez hace que el servidor repita lo que guarda: así se nota si lo perdió o lo cambiaron. */
  revisar() {
    if (!this.lista || this.ws.readyState !== 1) return;
    this.leida = false;
    this.suscribir();
    this.esperarLectura();
  }

  /** `leida` dice si ya se sabe qué guarda el servidor. Si no manda nada en 4 s, es que está vacío. */
  esperarLectura() {
    clearTimeout(this.lectura);
    this.lectura = setTimeout(() => {
      if (this.leida) return;
      this.leida = true; this.rev = 0;
      this.alCambio(this);
    }, 4000);
  }

  pulso() {
    // Un socket congelado (teléfono bloqueado, cambio de red) no avisa: si nadie responde, se reabre.
    if (Date.now() - this.visto > 60000) this.caer(this.ws);
    else if (this.ws.readyState === 1) this.ws.send(paquete(0xc0));
  }

  caer(ws) {
    if (ws !== this.ws) return;
    clearTimeout(this.limite); clearTimeout(this.lectura); clearInterval(this.latido);
    this.ws = null; this.lista = false; this.leida = false; this.rev = 0; // al volver, el servidor dirá qué versión guarda
    try { ws.close(); } catch { /* ya estaba cerrado */ }
    this.alCambio(this);
    const espera = Math.min(30000, 1000 * 2 ** this.intentos++) * (0.7 + Math.random() * 0.6);
    this.reintento = setTimeout(() => this.abrir(), espera);
  }

  despertar() {
    if (!this.ws) { this.intentos = 0; this.abrir(); } else if (this.lista && Date.now() - this.visto > 35000) { this.intentos = 0; this.caer(this.ws); }
  }

  publicar(texto) {
    if (!this.lista || this.ws.readyState !== 1) return false;
    this.ws.send(paquete(0x31, cadena(this.topico), enc.encode(texto)));
    return true;
  }
}

/**
 * Se conecta a los servidores y entrega cada estado válido.
 *   alEstado(estado, conexion)  mensaje con firma correcta (puede repetirse o venir viejo: compara `rev`)
 *   alCambio(conexiones)        alguna conexión se abrió o se cayó
 *   alBasura(conexion)          llegó un mensaje sin firma válida
 */
export function conectar(canal, servidores, { alEstado, alCambio = () => {}, alBasura = () => {} }) {
  const conexiones = [];
  const eventos = {
    alCambio: () => alCambio(conexiones),
    // En fila: la verificación es asíncrona y lo último que llega es lo que guarda el servidor.
    alMensaje: (texto, c) => {
      c.fila = (c.fila || Promise.resolve()).then(async () => {
        const estado = await leerSobre(canal, texto);
        c.rev = estado?.rev || 0;
        if (estado) alEstado(estado, c); else alBasura(c);
      }).catch((err) => console.error(err));
    },
  };
  for (const url of servidores) conexiones.push(new Conexion(url, canal.topico, eventos));
  const despertar = () => { if (document.visibilityState === 'visible') conexiones.forEach((c) => c.despertar()); };
  globalThis.document?.addEventListener('visibilitychange', despertar);
  globalThis.addEventListener?.('online', despertar);
  return conexiones;
}
