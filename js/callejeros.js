// El torneo del 20 de diciembre de 2026, tal como viene en la carpeta del coordinador: equipos, calendario, normas y créditos.
// No lleva horas: cada juego empieza cuando el organizador pulsa Empezar.
import { crearTorneo, agregarEquipo, ajustarTorneo, armarCalendario } from './torneo.js';

const EQUIPOS = ['UD-104', 'Luis Hurtado', 'Sabana de Piedra', 'Galáctico', 'Pozo Verde', 'Puente Hierro', 'Chirica Vieja', 'Upata'];

// Cronograma oficial, juegos 1 a 8. El 9 y el 10 son las semifinales y el 11 la final.
const CALENDARIO = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7]];

const NORMAS = [
  'A mano limpia: prohibidos los guantes y cualquier implemento para atrapar o golpear la pelota.',
  'Se batea con la palma o con el puño cerrado. El golpe es limpio y hacia adelante: no valen los toques de bola ni los engaños.',
  'Se respeta la zona de strike marcada en la pared o en el cajón de bateo.',
  'Un foul es out automático. No hay cuenta de fouls ni segundo intento.',
  'Todo batazo elevado que atrapen de aire es out, en zona buena o de foul.',
  'El corredor es out si lo tocan con la pelota fuera de la almohadilla, o por out forzado en la base.',
  'Prohibido el robo de bases: el corredor se despega solo cuando el bateador hace contacto con la pelota.',
  'La pelota que no pase la línea de distancia mínima se canta según la regla del cuadro.',
  'En el 3.er inning el nocaut es con 7 carreras de ventaja.',
  'Forfait: el equipo que no esté completo en el terreno 5 minutos después del llamado pierde 7 a 0.',
  'Solo se juega con la pelotica de goma maciza que entregue o apruebe la mesa técnica.',
  'Cada equipo registra su nómina de jugadores ante la mesa técnica antes de su primer juego.',
  'El árbitro principal y la mesa técnica tienen la máxima autoridad y sus decisiones son inapelables. Solo el capitán o el delegado puede reclamar, con respeto.',
  'La agresión verbal o física se castiga con expulsión inmediata o descalificación, sin reembolso.',
];

const CREDITOS = [
  'La Figura Méndez La #10. Alineado con Jehová, el de verdad.',
  'Organiza: Liga Profesional Callejeros, Pelotica de Goma.',
  'Patrocinan: Fundación Rectificación Reimpulso y Fundación 3RRR.',
  'En homenaje a la familia de la Fundación 3R y en memoria de nuestro querido vecino.',
];

export const RESUMEN = `${EQUIPOS.length} equipos, ${CALENDARIO.length} juegos de clasificatoria, semifinales y final.`;
export const NOMBRE = 'Torneo Callejero de Pelotica de Goma a la Antigua';

export function armarCallejeros() {
  let e = crearTorneo({ nombre: NOMBRE, lugar: 'Calle Senda Salamanca (UD-104)', fecha: '2026-12-20' });
  for (const nombre of EQUIPOS) e = agregarEquipo(e, { nombre });
  return armarCalendario(ajustarTorneo(e, { normas: NORMAS, creditos: CREDITOS }), CALENDARIO);
}
