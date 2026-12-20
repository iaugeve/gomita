# Gomita

Torneo de pelotica de goma: panel del organizador y vista del público en vivo. Sitio estático, sin compilar y sin dependencias de npm. Lee `README.md` primero.

- `js/torneo.js` es el motor: funciones puras que reciben un estado y devuelven otro. Toda regla del juego o de la llave va ahí, con su prueba en `test/torneo.test.mjs`.
- Hay dos formatos: eliminación directa (`sortear`) y por tabla (`armarCalendario`, partidos con `grupo: true` y puestos `{ pos: n }`). Un cambio en el motor se prueba en los dos.
- `js/callejeros.js` copia la carpeta del coordinador. No cambies equipos, cruces ni normas sin que el coordinador lo diga.
- El criterio para equipos que llegan tarde está en `inscripcion()`. Si cambia, cambia también su comentario y la sección del README.
- Todo texto que venga del torneo pasa por `esc()` antes de entrar a un `innerHTML`.
- `js/config.js` lo genera `scripts/crear-codigo.mjs`. No se edita a mano, salvo la lista `SERVIDORES`, que también vive en la CSP de `index.html` y `admin.html`.
- `CODIGO-ADMIN.txt` nunca entra a git.
- Diseño: vinotinto de fondo y dos colores con oficio. El amarillo batea y anota; el azul Caribe defiende (outs) y marca lo que está en vivo o abierto. Las secciones claras van en vinotinto sobre blanco, con `--caribe-hondo` para texto azul. Encima de amarillo o Caribe, la letra va en `--noche`. Titulares en Anton, texto en DM Sans. Movimiento con las curvas de `:root`, y siempre con `prefers-reduced-motion`.
- Pruebas: `npm test`. Local: `npm run dev`, puerto 3700.
