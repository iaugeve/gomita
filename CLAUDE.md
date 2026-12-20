# Gomita

Torneo de pelotica de goma: panel del organizador y vista del público en vivo. Sitio estático, sin compilar y sin dependencias de npm. Lee `README.md` primero.

- `js/torneo.js` es el motor: funciones puras que reciben un estado y devuelven otro. Toda regla del juego o de la llave va ahí, con su prueba en `test/torneo.test.mjs`.
- El criterio para equipos que llegan tarde está en `inscripcion()`. Si cambia, cambia también su comentario y la sección del README.
- Todo texto que venga del torneo pasa por `esc()` antes de entrar a un `innerHTML`.
- `js/config.js` lo genera `scripts/crear-codigo.mjs`. No se edita a mano, salvo la lista `SERVIDORES`, que también vive en la CSP de `index.html` y `admin.html`.
- `CODIGO-ADMIN.txt` nunca entra a git.
- Diseño: en las secciones oscuras el único color es el amarillo; las claras van en vinotinto sobre blanco. Titulares en Anton, texto en DM Sans. Movimiento con las curvas de `:root`, y siempre con `prefers-reduced-motion`.
- Pruebas: `npm test`. Local: `npm run dev`, puerto 3700.
