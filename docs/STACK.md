# Stack Técnico y Decisiones de Arquitectura — Setbox

Este documento fija el stack cerrado de **Setbox** y explica el porqué de cada decisión para evitar retrabajo o migraciones dolorosas al pasar de uso propio a despliegue público.

## Resumen del stack

| Capa | Tecnología | Rol |
| --- | --- | --- |
| Lenguaje | TypeScript (strict) | Un solo lenguaje en frontend, API, esquema DB, workers y MCP |
| Frontend PWA | React + Vite + Tailwind CSS + TanStack Query | SPA instalable, rápida, sin SSR ni magia de bundler |
| Backend | Hono sobre Node.js 22 | API REST (`/api/*`), webhooks, `/mcp` y estáticos de `apps/web` |
| Autenticación | Better Auth | Sesiones y OAuth 2.0 sobre nuestro propio PostgreSQL |
| Base de datos / ORM | PostgreSQL 16 + Drizzle ORM | Persistencia multi-tenant portable con SQL explícito y tipado |
| Colas / Recordatorios | `pg-boss` + `/api/internal/dispatch-reminders` | Trabajos asíncronos sobre el mismo Postgres, sin Redis |
| Empaquetado | 1 `Dockerfile` multi-stage | Imagen única portable a VPS propio o Google Cloud Run |
| Monorepo | npm workspaces | Cero herramientas globales extra; funciona con Node 22 + npm 10 |

## Por qué este stack y no otro

### 1. Por qué React + Vite (y NO Next.js ni SSR)

Una app de productividad moderna como **Setbox** vive detrás de login: *My Day*, listas, mercado, calendario y tableros no necesitan SEO ni renderizado por servidor por request. Usar Next.js añade complejidad que no paga retorno en este producto:

- App Router, límites server/client components, hydration mismatches y caché implícita.
- Optimizaciones acopladas a Vercel que se vuelven fricción al empaquetar en Docker / Cloud Run.
- Cambios frecuentes entre versiones mayores que drenan tiempo en mantenimiento.

Con **React + Vite**, `apps/web` compila a archivos estáticos (`dist/`) que Hono sirve desde el mismo contenedor. Si en el futuro hace falta una landing pública con SEO, se publica aparte como sitio estático independiente.

### 2. Por qué Hono (Node.js/TS)

- **Ligero y estándar Web:** API basada en `Request`/`Response` estándar, mínima huella de memoria y arranque rápido en Cloud Run.
- **Un solo backend para todo:** rutas `/api/*`, webhooks de Google Calendar / WhatsApp, montaje de Better Auth, servidor MCP (`/mcp`) y servicio de estáticos de `apps/web` con fallback SPA.
- **Ecosistema MCP maduro:** el SDK oficial de MCP está primero en TypeScript/Node.

### 3. Por qué Better Auth + PostgreSQL puro (cero vendor lock-in)

- Evitamos depender de **Clerk**, **Auth0** o **Supabase Auth**, cuyos límites por MAU, APIs propietarias y migraciones de usuarios atan el proyecto a un proveedor.
- **Better Auth** guarda usuarios, sesiones, cuentas OAuth y tokens directamente en tablas de nuestro PostgreSQL.
- **PostgreSQL 16** corre idéntico en Docker local, un VPS propio (`pg_dump` / `pg_restore`), Cloud SQL o Neon. Cambiar de proveedor es cambiar `DATABASE_URL`.
- **No usamos SQLite / PocketBase** porque choca con escalado horizontal stateless en Google Cloud Run (múltiples réplicas sin disco compartido).

### 4. Por qué multi-tenant desde el día 1

Todas las tablas de negocio llevan `workspace_id` (y `created_by_user_id` / `owner_user_id` o `user_id` según aplique). Cada usuario recibe su workspace personal al registrarse; sumar pareja, familia o equipo después no exige reescribir el esquema ni las consultas.

### 5. Por qué `pg-boss` (y NO Redis en el MVP)

En el MVP, meter Redis significa otro servicio que pagar, monitorear y respaldar. **`pg-boss`** usa PostgreSQL (SKIP LOCKED) para colas, reintentos y trabajos diferidos (recordatorios, sincronización de calendarios, futuras notificaciones de WhatsApp).

### 6. Estrategia de recordatorios: VPS vs Google Cloud Run

En **Google Cloud Run**, cuando no entran peticiones HTTP el contenedor se congela (CPU throttled) o escala a cero. **Los `setInterval` o workers en memoria mueren en ese entorno.**

Por eso el backend soporta dos modos controlados por entorno:

1. **VPS / Docker Compose siempre encendido (`ENABLE_BG_WORKER=true`):** `pg-boss` corre dentro del servicio para procesar colas y recordatorios 24/7.
2. **Google Cloud Run (`ENABLE_BG_WORKER=false`):** **Cloud Scheduler** dispara `POST /api/internal/dispatch-reminders` cada minuto usando `x-internal-secret: <INTERNAL_CRON_SECRET>`. El handler es idempotente y se apoya en locks en PostgreSQL para no duplicar envíos.

### 7. Modularidad estricta por dominio

Todo el proyecto se divide en módulos desacoplados para poder crecer, testear o reemplazar piezas sin reescribir la app:

- **Backend (`apps/api/src/modules/<dominio>/`):** rutas finas → servicios/casos de uso → repositorios Drizzle.
- **Integraciones (adapters):** Google Calendar, WhatsApp Cloud API, Web Push, proveedores IA y storage S3 viven detrás de interfaces propias; cambiar de proveedor no toca el dominio.
- **Frontend (`apps/web/src/features/<dominio>/`):** pantallas y hooks separados por dominio (`my-day`, `moment`, `grocery`, `kanban`, `calendar`), apoyados en componentes UI reutilizables.
- **DB (`packages/db/src/schema/`):** archivos divididos por dominio conforme crezca el esquema.

### 8. Modelo de producto limpio

Sin banners publicitarios ni SDKs de tracking de terceros. El núcleo permanece limpio y rápido; si el proyecto se abre al público, los costos variables reales (mensajería saliente de WhatsApp, transcripción IA de audio, workspaces grandes) se monetizan de forma transparente sin destruir la experiencia de uso.
