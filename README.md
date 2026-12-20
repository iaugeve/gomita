# Gomita

App para llevar un torneo de pelotica de goma. Tiene dos caras:

- **Público** (`index.html`): entra con un QR, sin registrarse. Ve la tabla o la llave, el juego en curso, la pizarra por innings con los outs y las carreras, y los equipos.
- **Organizador** (`admin.html`): entra con un código. Anota equipos, sortea, lleva los partidos y saca reportes.

Es un sitio estático: HTML, CSS y JavaScript, sin compilar y sin base de datos. Se aloja gratis en GitHub Pages o en cualquier hosting.

## Arranque local

```bash
npm run dev     # http://localhost:3700
npm test        # motor del torneo, firma y canal en vivo
```

Hace falta Node 24. No hay nada que instalar.

## El día del torneo

1. Abre `admin.html` y escribe el código (está en `CODIGO-ADMIN.txt`, en tu computadora).
2. Pulsa **Armar este torneo**: carga los equipos, el calendario y las normas de `js/callejeros.js`. Los jugadores son opcionales y se pueden anotar después.
3. En **Ajustes**, imprime el afiche con el QR. Hazlo desde el sitio publicado, no desde localhost.
4. Para un torneo distinto, llena el formulario de abajo, anota los equipos y pulsa **Sortear la llave**.
5. En **Juegos**, pulsa **Empezar** en el primero de la lista: está en el orden recomendado. Lanza la moneda para saber quién batea primero (o elígelo a mano) y lleva el juego con **Out** y **+1**.
6. Al terminar, descarga los CSV y el respaldo en **Reportes**.

Usa un solo teléfono para el panel. Si hace falta cambiar de teléfono, entra con el código en el otro: el torneo se carga solo. No lleves el marcador desde dos a la vez. Si pasa, o si abres un teléfono con datos viejos y anotas algo, el panel avisa que hay dos versiones y te pregunta cuál sigue; la otra se recupera con **Deshacer**.

Sin señal, el panel sigue funcionando y guarda todo en el teléfono. Cuando vuelve la conexión, publica lo pendiente.

## Torneo por tabla

Es el formato del Torneo Callejero de Pelotica de Goma a la Antigua: 8 equipos, 8 juegos de clasificatoria con calendario fijo (2 por equipo), semifinales y final.

- **Tabla:** ordena por juegos ganados, después por diferencia de carreras y después por carreras anotadas. Pasan los 4 primeros: 1.º contra 4.º y 2.º contra 3.º.
- **Empate total:** si dos equipos quedan iguales en todo y eso decide un cruce, el panel se lo pregunta a la mesa técnica. Cambiar un resultado de la clasificatoria borra esa decisión.
- **Forfait:** vale 7 a 0 en la tabla.
- **Correcciones:** se puede corregir la clasificatoria mientras no mueva a un equipo de una semifinal que ya empezó.
- **Inicio:** no hay horas fijas. El torneo empieza cuando se pulsa **Empezar** en el primer juego.

Con este formato el cupo está completo desde el principio: no hay sorteo ni inscripción tardía.

## Equipos que llegan tarde

Esto vale para los torneos por eliminación directa.

La regla: **nadie entra saltándose rondas y nada de lo jugado se repite.** El panel lo calcula solo y dice el motivo.

| Situación | ¿Entra? | Cómo |
| --- | --- | --- |
| Aún no se sortea | Sí | Se anota como los demás |
| Quedan pases libres sin jugar | Sí | Juega en la primera ronda contra un equipo que tenía pase libre, elegido por sorteo |
| Llave llena y nadie ha jugado la ronda siguiente | Solo si el organizador lo confirma | Se abre una previa: el equipo nuevo y un rival sorteado, que aún no ha jugado, juegan un partido más |
| Llave llena y ya se juega la ronda siguiente | No | Sería injusto con el rival |
| Empezó una semifinal | No | Se saltaría las rondas anteriores |

Ejemplo: con 6 equipos en cuartos hay 2 pases libres, así que caben 2 equipos más. Con 3 equipos, la excepción es que puede entrar un cuarto a la otra semifinal, porque ahí nadie jugó una ronda antes.

Se puede cerrar antes a mano en **Ajustes**.

## Reglas del juego

Vienen de la carpeta del coordinador: 3 innings y 3 outs. Si hay empate, muerte súbita con un corredor en segunda hasta que haya un ganador. El nocaut es por 10 carreras al completarse el 2.º inning. Cada juego tiene un límite de 50 minutos: el panel avisa, pero lo termina el árbitro. Todo se ajusta en el panel. El inning de oro (carreras dobles en el último) viene apagado. Cada equipo juega con 4 en la cancha y quién batea primero lo decide la moneda: cara es el primer equipo del juego y sello el segundo.

Las normas que decidan los árbitros se escriben en **Ajustes**, una por línea, y el público las ve enseguida en «Así se juega». No hace falta volver a publicar el sitio.

## Cómo llega en vivo sin base de datos

El panel publica el estado completo del torneo en tres servidores MQTT públicos y gratuitos (HiveMQ, Mosquitto y EMQX). El servidor guarda el último mensaje y se lo entrega a quien abra la página. EMQX entrega en vivo, pero el 20 de diciembre de 2026 no guardaba el mensaje; por eso queda de reserva. Mientras el panel está abierto, revisa cada minuto qué guarda cada servidor y lo repone si falta o si alguien lo cambió. La demora normal es de uno o dos segundos.

- **Seguridad:** cualquiera puede escribir en un canal público, así que cada mensaje va firmado. Los teléfonos del público descartan lo que no tenga la firma del organizador. La llave para firmar viaja cifrada en `js/config.js` y solo se abre con el código.
- **Privacidad:** los nombres de los equipos y de los jugadores son públicos. No anotes cédulas ni teléfonos.
- **Límite:** esos servidores son de uso libre y no garantizan el servicio. Por eso se usan tres. Si fallan todos, el panel sigue funcionando y el público ve lo último que recibió.
- **Después del torneo:** el canal es temporal. Para dejar los resultados fijos, descarga `estado.json` en **Reportes**, reemplaza el del repositorio y publica.

## Código del organizador

```bash
npm run codigo                           # la primera vez: código al azar
npm run codigo -- --forzar               # otro código y otro canal
npm run codigo -- "MiCodigoLargo" --forzar
```

Cambiar el código crea un canal nuevo. Hazlo antes del torneo, no durante, y vuelve a publicar el sitio.

## Publicar en GitHub Pages

1. Crea un repositorio público en GitHub. Con una cuenta gratuita, Pages solo publica repositorios públicos.
2. Sube esta carpeta a `main`. `CODIGO-ADMIN.txt` queda fuera por el `.gitignore`.
3. En Settings, Pages, elige **Deploy from a branch**, rama `main`, carpeta `/ (root)`.
4. Abre la dirección que te da GitHub y prueba el panel y el QR.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `js/torneo.js` | Motor: tabla, llave, partidos, inscripción tardía y reportes |
| `js/callejeros.js` | Equipos, calendario, normas y créditos del torneo del 20 de diciembre de 2026 |
| `js/canal.js` | Firma y conexión en vivo |
| `js/publico.js`, `js/admin.js` | Las dos vistas |
| `js/ui.js`, `js/animacion.js`, `js/moneda.js` | Pizarra, llave, la pelota, las jugadas y la moneda |
| `sw.js` | Guarda una copia para abrir sin señal |

Fuentes Anton y DM Sans (licencia SIL OFL) y `js/vendor/qrcode.mjs` de Kazuhiko Arase (licencia MIT), incluidas en el repositorio.
