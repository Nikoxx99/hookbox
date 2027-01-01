# hookbox

Bandeja de webhooks autohospedada en `hookbox.nicodelatam.com`, código abierto (MIT). Cualquiera instala la suya en su cuenta de Cloudflare con el CLI. El nombre es provisional. Uso, API y límites en `README.md`.

## Piezas

- `src/worker/`: `index` (rutas y permisos), `box` (un Durable Object con SQLite por buzón: guarda, verifica, reenvía y avisa por WebSocket), `directory` (qué buzones existen y cuántos temporales se prestaron hoy), `auth` (clave y cookie) y `site` (solo para el sitio público).
- `src/panel/`: panel en Preact. `workbench` es la lista con el detalle y lo usan el panel, `/try/` y la muestra de la landing; `source` es de dónde salen los datos.
- `src/cli/`: sin dependencias de ejecución. `deploy` publica `dist/worker.js` y `dist/public` con wrangler, que se descarga al momento.
- `src/shared/`: firmas, webhooks de muestra y tipos.
- `site/`: landing, guías y sitemap, dibujados con los mismos componentes del panel. Solo van en `dist/site`, que no entra al paquete de npm.
- `art/`: tarjetas para compartir e icono, con `pnpm build && pnpm cards`.

## Comandos

- `pnpm dev` (puerto 4520, clave `dev`), `pnpm check` y `pnpm test:e2e [dirección]`, que crea y borra su propio buzón y también corre contra producción con `HOOKBOX_KEY`.
- `pnpm run release` compila y despliega producción con `wrangler.jsonc`, después de fusionar en `main`. `hookbox deploy` es para copias ajenas; no se usa para producción.
- Una etiqueta `v*` publica en GitHub el `.tgz` del paquete. A npm se sube con `pnpm publish` desde un equipo con sesión.
- Las visitas se miden con Pulso.

## Reglas

- Un webhook se guarda y se reenvía byte por byte. Nunca se interpreta el cuerpo para volver a escribirlo.
- Solo se vuelve a firmar lo que Stripe firmó de verdad. Uno falso sale con su firma original.
- El secreto de firma no sale de la API ni de los registros, y la IP de quien envía no se guarda.
- Los buzones temporales no reenvían a direcciones de internet ni cambian su respuesta: el dominio no debe servir de proxy ni para publicar contenido.
- La clase y el nombre de los Durable Objects no cambian: las copias ajenas perderían sus datos. El esquema de `box` solo crece, con una migración que corra en los buzones que ya existen.
- `wrangler.jsonc` y `workerConfig` (`src/cli/deploy.ts`) describen el mismo worker y se cambian juntos.
- El sitio muestra `npx @nicodelatam/hookbox`. `src/worker/site.ts` lo cambia por el paquete que sirve el propio sitio mientras npm no lo tenga.
- Textos del panel en `src/panel/words.ts` y del sitio en `site/words.ts` y `site/guides.ts`, siempre en inglés y español. El CLI y la API hablan en inglés.
- Tinta `#dc1f3a` sobre `#0a0a0a`. Delatam Cartel para el titular, Delatam Sans Cond en títulos y Delatam Mono en lo demás. La pieza protagonista es el anzuelo con los webhooks que atrapó.
