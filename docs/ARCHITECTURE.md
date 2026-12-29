# Arquitectura Modular y Contratos — Setbox

Este documento define las fronteras modulares, las reglas de dependencia entre capas, el manejo centralizado de errores, la convención multi-tenant y los contratos de adapters externos de **Setbox**.


> **Convención de idioma (Regla #12):** La documentación interna en `docs/` va en español. **Todo identificador TypeScript, nombre de archivo, tipo, interfaz, propiedad, firma y mensaje de error/código va estrictamente en inglés (`en`).**

---

## 1. Alcance y regla anti-sobreingeniería

- **NO partir `packages/db/src/schema/app.ts` todavía.** Se mantiene como archivo único mientras el esquema siga siendo pequeño y manejable; se dividirá por dominio en `packages/db/src/schema/<domain>.ts` únicamente cuando crezca en Fase 2.
- **NO crear carpetas vacías de módulos futuros.** Un módulo en `apps/api/src/modules/<domain>/` o `apps/web/src/features/<domain>/` se crea solo cuando se implementa la tarjeta correspondiente del roadmap.
- **Cero DI containers, cero clases innecesarias, cero abstracciones especulativas.** Los adapters son interfaces TypeScript simples que reciben y devuelven objetos planos; las implementaciones concretas se conectan por composición directa en el arranque o factory de `adapters/`.

---

## 2. Estructura objetivo de carpetas

### 2.1 Backend — `apps/api/src/`

```text
apps/api/src/
├── adapters/                  # Interfaces agnósticas al proveedor (+ implementaciones futuras)
│   ├── ai.adapter.ts          # Contract: AiProvider
│   ├── calendar.adapter.ts    # Contract: CalendarProvider
│   ├── notification.adapter.ts# Contract: NotificationAdapter
│   └── storage.adapter.ts     # Contract: StorageAdapter
├── lib/                       # Utilidades transversales puras (sin lógica de dominio)
│   └── errors.ts              # AppError hierarchy + HTTP status mapping
├── middleware/                # Middlewares Hono compartidos (auth, workspace membership, etc.)
├── modules/
│   └── <domain>/              # Solo se crean al implementar su tarjeta (ej. tasks, lists, grocery, moment, calendar, reminders)
│       ├── schema.ts          # Esquemas Zod de entrada/salida del dominio
│       ├── repo.ts            # Consultas Drizzle acotadas por workspaceId obligatorio
│       ├── service.ts         # Lógica de negocio pura (sin Hono ni SDKs externos)
│       └── routes.ts          # Rutas HTTP Hono finas (validación + llamada a service)
├── auth.ts                    # (existente) Better Auth sobre PostgreSQL 16
├── db.ts                      # (existente) Instancia Drizzle + pg Pool
├── env.ts                     # (existente) Validación Zod de variables de entorno
├── index.ts                   # (existente) App Hono, CORS, health, internal cron, /mcp, estáticos
├── mcp.ts                     # (existente) Servidor MCP Streamable HTTP
└── worker.ts                  # (existente) pg-boss + dispatchDueReminders() idempotente
```

### 2.2 Frontend — `apps/web/src/`

```text
apps/web/src/
├── components/
│   ├── ui/                    # Primitivas UI reutilizables sin lógica de negocio
│   └── layout/                # Shell de navegación, header, sidebar, tema light/dark
├── features/
│   └── <domain>/              # Solo se crean al implementar su tarjeta (ej. my-day, tasks, lists, grocery, moment, calendar)
│       ├── api.ts             # Funciones tipadas de acceso a /api/* (único punto con fetch)
│       ├── hooks.ts           # Hooks de TanStack Query / estado local del dominio
│       ├── components/        # Componentes específicos de la feature
│       └── <Domain>View.tsx   # Pantalla principal de la feature
└── lib/                       # Cliente HTTP base, helpers de fecha, utilidades compartidas
```

---

## 3. Reglas estrictas de dependencia entre capas

### 3.1 Backend (`apps/api/src/`)

```text
routes.ts  ->  service.ts  ->  repo.ts  ->  @setbox/db
                   |
                   +->  adapters/<name>.adapter.ts  (interface only)
```

- **`routes.ts`:**
  - Solo parsea/valida requests con `schema.ts` (Zod), resuelve `workspaceId` autorizado desde el middleware, llama a `service.ts` y retorna JSON.
  - No contiene queries Drizzle ni reglas de negocio.
- **`service.ts`:**
  - Contiene casos de uso y reglas de negocio puras.
  - **NUNCA** importa `hono` (ni `Context`, ni `HTTPException`).
  - **NUNCA** importa SDKs de terceros (Google APIs, Meta/WhatsApp, OpenAI/Gemini, S3, web-push). Solo depende de tipos/interfaces de `adapters/`.
  - Lanza subclases de `AppError` (`apps/api/src/lib/errors.ts`) para errores de dominio.
- **`repo.ts`:**
  - Único lugar del módulo que importa tablas/operadores de `@setbox/db` y `drizzle-orm`.
  - No decide autorización HTTP ni formatea respuestas.
- **`mcp.ts` y `worker.ts`:**
  - Reutilizan funciones de `service.ts` (o `dispatchDueReminders()` en `worker.ts`). No duplican lógica CRUD ni saltan el filtro de `workspaceId`.

### 3.2 Frontend (`apps/web/src/`)

```text
features/<domain>/<Domain>View.tsx  ->  features/<domain>/hooks.ts  ->  features/<domain>/api.ts  ->  lib/
features/<domain>/components/*      ->  components/ui/ + lib/
```

- **`features/`** importa únicamente de `components/ui/`, `components/layout/` (cuando aplique) y `lib/`.
- **Prohibido usar `fetch` crudo dentro de componentes visuales** (`<Domain>View.tsx` o `components/`). Toda llamada HTTP pasa por `features/<domain>/api.ts` apoyada en `lib/`.
- Los componentes en `components/ui/` nunca importan desde `features/`.
- Mantener soporte nativo de modo claro/oscuro (`color-scheme: light dark`, tokens semánticos) para los temas de MVP.

---

## 4. Convención obligatoria de multi-tenant (`workspaceId`)

1. **Parámetro explícito y obligatorio:** Toda función exportada en `repo.ts` (lectura, inserción, actualización o borrado) debe recibir `workspaceId: string` como parámetro requerido (no opcional, sin valor por defecto).
2. **Filtro en toda query/mutación:** Toda cláusula `where` sobre tablas de negocio debe incluir `eq(table.workspaceId, workspaceId)`. En `UPDATE` y `DELETE`, el filtro por `id` **siempre** se combina con `workspaceId` (`and(eq(table.id, id), eq(table.workspaceId, workspaceId))`).
3. **Verificación previa de membresía:** El `workspaceId` llega a `service.ts` únicamente después de validar en middleware (o en `/mcp` / webhook) que el usuario autenticado pertenece al workspace en `workspace_members`.
4. **Cero fugas por ID:** Si un recurso existe en otro workspace, `repo.ts` no debe retornarlo y `service.ts` lanza `NotFoundError` (evita enumerar IDs entre tenants).

Ejemplo mínimo de firma en `repo.ts`:

```ts
export async function findTaskById(
  db: Database,
  workspaceId: string,
  taskId: string,
) {
  // Always scopes by both workspaceId and taskId
}
```

---

## 5. Diseño de errores tipados (`apps/api/src/lib/errors.ts`)

Todos los errores de negocio heredan de `AppError`, exponen un `code` estable (máquina), un `statusCode` HTTP y un `message` legible en inglés (`en`) por defecto.

### 5.1 Jerarquía de clases

| Clase | HTTP Status | `code` | Uso |
| --- | --- | --- | --- |
| `AppError` | `500` (base) | configurable | Clase base tipada para errores controlados |
| `ValidationError` | `400` | `"validation_error"` | Input inválido de negocio o payload mal formado |
| `UnauthorizedError` | `401` | `"unauthorized"` | Sesión/token/secret ausente o inválido |
| `ForbiddenError` | `403` | `"forbidden"` | Usuario autenticado sin permiso o membresía |
| `NotFoundError` | `404` | `"not_found"` | Recurso inexistente dentro del `workspaceId` |
| `ConflictError` | `409` | `"conflict"` | Duplicado, estado incompatible o conflicto de versión |

La implementación fuente vive en [errors.ts](../apps/api/src/lib/errors.ts) (no se duplica aquí para evitar desincronización).

### 5.2 Mapeo centralizado en Hono (`apps/api/src/index.ts`)

`routes.ts` no envuelve cada handler en `try/catch` repetitivos. El handler único `app.onError(...)` en [index.ts](../apps/api/src/index.ts) transforma `AppError` y `ZodError` en respuestas JSON consistentes (`{ ok: false, error, message, details? }`).

---

## 6. Contratos de adapters externos (`apps/api/src/adapters/`)

Interfaces puras, mínimas y agnósticas al proveedor. Ningún archivo en `adapters/*.adapter.ts` importa SDKs de terceros. La fuente de verdad de cada contrato está directamente en su archivo `.ts`:

- **Calendar:** [calendar.adapter.ts](../apps/api/src/adapters/calendar.adapter.ts) — interfaz `CalendarProvider`, alineada con `calendarProviderEnum` en `packages/db/src/schema/app.ts` (`"google" | "outlook"`; Apple/CalDAV se amplía en Fase 3).
- **Notifications:** [notification.adapter.ts](../apps/api/src/adapters/notification.adapter.ts) — interfaz `NotificationAdapter`, alineada con `reminderChannelEnum` (`"push" | "whatsapp" | "email"`).
- **AI:** [ai.adapter.ts](../apps/api/src/adapters/ai.adapter.ts) — interfaz `AiProvider` (`generateSubtasks`, `classifyGroceryItem`, `generateList`).
- **Storage:** [storage.adapter.ts](../apps/api/src/adapters/storage.adapter.ts) — interfaz `StorageAdapter` (`upload`, `getSignedUrl`, `delete`).

> **Invariante multi-tenant de `StorageAdapter`:** Todas las implementaciones deben prefijar/validar la ruta del objeto con `workspaceId` (ej. `workspaces/<workspaceId>/<key>`) para impedir lecturas o borrados cruzados entre tenants.

---

## 7. Reparto de ejecución por agente

Cuando se implemente cada tarjeta del roadmap:

| Artefacto | Agente responsable |
| --- | --- |
| `apps/api/src/lib/errors.ts`, `middleware/`, `modules/<domain>/` y `app.onError` en `index.ts` | `setbox-backend` |
| `apps/api/src/adapters/*.adapter.ts` e implementaciones concretas (Calendar, Push, WhatsApp, IA, S3) | `setbox-integrations` |
| `apps/web/src/components/`, `features/<domain>/` y `lib/` | `setbox-frontend` |
| Cambios futuros en `packages/db/src/schema/` (solo cuando Fase 2 justifique dividir `app.ts`) | `setbox-db` |

---

## 8. Riesgos técnicos y de costo (VPS vs Google Cloud Run)

- **Cold starts y statelessness en Cloud Run:** Los adapters deben ser livianos y no mantener conexiones persistentes ni estado en memoria por instancia. En `StorageAdapter`, usar `getSignedUrl` evita proxiar binarios pesados por la API.
- **Recordatorios duplicados:** `NotificationAdapter.send()` debe tolerar `idempotencyKey` y ejecutarse solo tras el lock optimista de `dispatchDueReminders()` en `worker.ts` (compatible con `pg-boss` en VPS y Cloud Scheduler en Cloud Run).
- **Costo variable de proveedores externos:** WhatsApp saliente y llamadas de `AiProvider` generan costo por uso; mantenerlos detrás de `adapters/` permite aplicar límites por `workspaceId`, cambiar de modelo/proveedor o apagar canales por entorno sin tocar `service.ts`.
