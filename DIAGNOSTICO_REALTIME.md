# Diagnóstico y Plan de Implementación — Supabase Realtime para Rodilla

## 1. Estado Actual (Auditoría)

### 1.1 Arquitectura Existente
- **SPA** con router basado en hash (`js/lib/router.js`) que carga vistas HTML y ejecuta controladores.
- **Controladores** devuelven función de limpieza (`cleanup`) que el router ejecuta al navegar.
- **Cliente Supabase** centralizado en `js/lib/supabaseClient.js` con persistencia de sesión y auto-refresh.
- **Servicios** (`js/services/*.js`) encapsulan lógica de negocio; **Adapters** (`js/adapters/*.js`) hablan con Supabase.
- **Vistas principales** para el flujo de pedidos:
  - `pedidos.js` — Panel de pedidos (CAJERO, MOZO, ADMIN). **Ya usa realtime** básico para tabla `PEDIDO`.
  - `ventas.js` — Facturación (CAJERO). Carga pedidos pendientes en un `<select>`; **no tiene realtime**.
  - `mesas.js` — Salón (MOZO, CAJERO, ADMIN). Cambia estado de mesas; **no tiene realtime**.
  - `mis-pedidos.js` — Historial del cliente. **No tiene realtime**.

### 1.2 Servicio Realtime Existente (`js/services/realtimeService.js`)
```javascript
// Funciones exportadas:
suscribirse(tabla, callback, filtro?)     // Devuelve { ok, unsubscribe }
desuscribirTodos(tabla, filtro?)          // Cierra un canal
cerrarTodo()                              // Cierra todos los canales
```
- **Manejo de canales**: `Map<clave, canal>` donde `clave = "tabla:filtro"`.
- **Deduplicación**: Reutiliza canal si ya existe la misma clave; apila callbacks.
- **Eventos**: Escucha `postgres_changes` con `event: "*"` (INSERT, UPDATE, DELETE).
- **Limpieza**: `pedidos.js` llama a `unsubscribeRealtime()` en su cleanup.

**Limitaciones actuales**:
- Sin gestión de estado de conexión (conectado/desconectado/reconectando).
- Sin reconexión automática con backoff.
- Sin eventos de ciclo de vida del canal (para UI de estado).
- Sin prevención de duplicados en la UI cuando llegan eventos rápidos.
- `pedidos.js` recarga la tabla completa (`pintarTabla()`) en cada evento — puede parpadear.

### 1.3 Tablas y RLS Relevantes
| Tabla | RLS SELECT para Operativo (CAJERO/MOZO) | RLS INSERT/UPDATE para Operativo |
|-------|------------------------------------------|-----------------------------------|
| `PEDIDO` | `is_operativo()` ✅ | `is_operativo()` ✅ |
| `DETALLE_PEDIDO` | `is_operativo()` ✅ | `is_operativo()` ✅ |
| `VENTA` | `is_admin() OR is_rol('CAJERO')` ✅ | Solo admin (RPC `facturar_venta`) |
| `DETALLE_VENTA` | `is_admin() OR is_rol('CAJERO')` ✅ | Solo admin |
| `MESA` | `true` (pública) ✅ | `is_operativo()` (solo UPDATE estado) ✅ |

> **Nota**: Las políticas permiten a operativo leer/escribir `PEDIDO` y `DETALLE_PEDIDO`. Los eventos realtime respetan RLS: cada cliente solo recibe cambios que **puede leer**.

### 1.4 Flujo Principal (Caso de Uso)
1. **Mozo** abre `pedidos.js` (o `mesas.js` + modal) → crea pedido → `OrderAdapter.crearPedidoManual()` → `INSERT` en `PEDIDO` + `DETALLE_PEDIDO`.
2. **Cajero** tiene abierto `pedidos.js` y/o `ventas.js`.
3. **Supabase Realtime** emite `INSERT` en `PEDIDO` → `pedidos.js` recibe payload → `pedidos.unshift(nuevo)` → `pintarTabla()`.
4. **Cajero** abre `ventas.js` → `cargarPedidosPendientes()` consulta `PEDIDO` con `Situacion IN ('P','A')` → llena `<select id="ventas-input-pedido">`.
5. **Cajero** factura → RPC `facturar_venta` → crea `VENTA` + `DETALLE_VENTA` → actualiza `PEDIDO.Situacion = 'F'`.
6. **Realtime** emite `UPDATE` en `PEDIDO` → `pedidos.js` actualiza fila → `ventas.js` **no se entera** (no tiene suscripción).

### 1.5 Publicación `supabase_realtime`
- **No verificada** en el proyecto. Por defecto, Supabase **no** publica ninguna tabla.
- Se debe ejecutar SQL para agregar tablas a la publicación:
  ```sql
  ALTER PUBLICATION supabase_realtime ADD TABLE "PEDIDO", "DETALLE_PEDIDO", "VENTA", "DETALLE_VENTA", "MESA";
  ```

---

## 2. Diseño de la Solución

### 2.1 Principios
- **Centralizado**: Un solo `RealtimeManager` gestiona suscripciones, estado de conexión y reconexión.
- **Declarativo**: Las vistas declaran qué tablas/filtrros necesitan; el manager deduplica.
- **Resiliente**: Reconexión exponencial, recuperación de estado tras desconexión prolongada.
- **Seguro**: Respeta RLS; no expone credenciales; no desactiva políticas.
- **No intrusivo**: Las vistas actuales cambian lo mínimo; `pedidos.js` ya funciona, se mejora.

### 2.2 Arquitectura de Suscripciones

```
┌─────────────────────────────────────────────────────────────┐
│                    RealtimeManager (singleton)              │
├─────────────────────────────────────────────────────────────┤
│  - Map<clave, CanalInterno>                                 │
│  - Estado de conexión: "connected" | "disconnected" |       │
│    "reconnecting" | "error"                                 │
│  - EventTarget para emitir "connectionchange"               │
│  - Lógica de reconexión con backoff exponencial             │
│  - Deduplicación por (tabla, filtro, evento)                │
└─────────────────────────────────────────────────────────────┘
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │  PEDIDO     │     │ DETALLE_    │     │    MESA     │
   │  (all)      │     │  PEDIDO     │     │  (all)      │
   │             │     │  (by pedido)│     │             │
   └─────────────┘     └─────────────┘     └─────────────┘
          │                   │                   │
          ▼                   ▼                   ▼
   ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
   │ pedidos.js  │     │ pedidos.js  │     │  mesas.js   │
   │ ventas.js   │     │ (detalle)   │     │             │
   └─────────────┘     └─────────────┘     └─────────────┘
```

**Canales necesarios**:
| Clave | Tabla | Filtro | Vistas suscritas | Eventos |
|-------|-------|--------|------------------|---------|
| `PEDIDO:all` | `PEDIDO` | — | `pedidos.js`, `ventas.js` | INSERT, UPDATE, DELETE |
| `DETALLE_PEDIDO:all` | `DETALLE_PEDIDO` | — | `pedidos.js` (ver detalle) | INSERT, UPDATE, DELETE |
| `MESA:all` | `MESA` | — | `mesas.js` | UPDATE (estado) |

> **Filtro por pedido**: No necesario a nivel de canal; `pedidos.js` ya tiene todos los pedidos en memoria y filtra por `ID_Pedido` al recibir `DETALLE_PEDIDO`.

### 2.3 API del `RealtimeManager`

```javascript
// js/services/realtimeManager.js

// Estado de conexión global
realtimeManager.onConnectionChange((estado) => { ... }) // "connected" | "disconnected" | "reconnecting" | "error"

// Suscripción declarativa (devuelve función de limpieza)
const unsubscribe = realtimeManager.subscribe({
  table: "PEDIDO",
  filter: null,                    // o { column: "ID_Cliente", value: 123 }
  events: ["INSERT", "UPDATE", "DELETE"], // default: todos
  onInsert: (newRow) => { ... },
  onUpdate: (newRow, oldRow) => { ... },
  onDelete: (oldRow) => { ... },
  // O callback único:
  onChange: ({ eventType, new: newRow, old: oldRow }) => { ... }
})

// Limpieza global (logout, cierre app)
realtimeManager.disconnectAll()
```

### 2.4 Prevención de Duplicados en UI
- **Clave primaria**: Cada fila tiene `ID_Pedido` / `ID_Mesa` / `ID_Venta`.
- **Estrategia**: Al recibir evento, buscar por PK en array local.
  - `INSERT`: Si ya existe (mismo PK), **ignorar** (puede ser reentrega).
  - `UPDATE`: Reemplazar índice encontrado.
  - `DELETE`: Filtrar por PK.
- **Idempotencia**: Los eventos de Supabase son *at-least-once*; el código debe ser idempotente.

### 2.5 Reconexión y Recuperación
- **Backoff**: 1s, 2s, 4s, 8s, 16s, 30s (máx), jitter ±20%.
- **Tras reconexión**: Supabase reenvía eventos perdidos si el cliente se reconecta rápido (< 10s típicamente).
- **Desconexión prolongada** (> 30s): La vista debe poder hacer `recargar()` manual o automático.
- **Indicador UI**: Pequeño badge "⟳ Reconnecting..." en toolbar cuando `estado !== "connected"`.

### 2.6 Limpieza en Navegación
- El router ya llama a `cleanup()` devuelto por el controlador.
- Cada vista llama `unsubscribe()` en su cleanup.
- `RealtimeManager` libera canal cuando **no quedan callbacks** para esa clave.

---

## 3. Plan de Cambios

### 3.1 Archivos a Modificar

| Archivo | Cambio |
|---------|--------|
| `js/services/realtimeManager.js` | **NUEVO** - Manager centralizado con reconexión, estado, API declarativa |
| `js/services/realtimeService.js` | **DEPRECAR** - Mantener como alias fino para compatibilidad; delegar al manager |
| `js/views/dashboard/pedidos.js` | Migrar a `realtimeManager.subscribe()`; mejorar `pintarTabla` para diff incremental |
| `js/views/dashboard/ventas.js` | Agregar suscripción a `PEDIDO` para actualizar `<select>` de pedidos pendientes en tiempo real |
| `js/views/dashboard/mesas.js` | Agregar suscripción a `MESA` para sincronizar estado de mesas entre dispositivos |
| `js/views/dashboard/mis-pedidos.js` | (Opcional) Suscripción a `PEDIDO` filtrada por `ID_Cliente` del usuario actual |
| `supabase/config.toml` | Documentar tablas en publicación (no cambia código) |

### 3.2 SQL Requerido (Ejecutar manualmente en Supabase Dashboard → SQL Editor)

```sql
-- 1. Habilitar tablas en la publicación de realtime
ALTER PUBLICATION supabase_realtime ADD TABLE "PEDIDO", "DETALLE_PEDIDO", "VENTA", "DETALLE_VENTA", "MESA";

-- 2. Verificar (opcional)
SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
```

> **No tocar RLS**. Las políticas actuales ya permiten a operativo leer los cambios que les corresponden.

### 3.3 Configuración Manual en Supabase Dashboard
1. Ir a **Database → Replication**.
2. Verificar que `supabase_realtime` incluye: `PEDIDO`, `DETALLE_PEDIDO`, `VENTA`, `DETALLE_VENTA`, `MESA`.
3. Si no, ejecutar el SQL anterior.
4. Confirmar que **Realtime está habilitado** en el proyecto (Settings → Realtime → Enable).

---

## 4. Pruebas a Ejecutar

| Escenario | Qué Verificar |
|-----------|---------------|
| Mozo crea pedido → Cajero en `pedidos.js` | Fila aparece al instante sin recargar |
| Mozo crea 3 pedidos seguidos → Cajero | 3 filas, sin duplicados, orden correcto |
| Cajero cambia `Situacion` a 'A' → Mozo en `pedidos.js` | Badge cambia a "Aprobado" |
| Dos cajeros en `ventas.js` → Mozo crea pedido | Ambos ven el nuevo pedido en el `<select>` |
| Cajero factura pedido → `ventas.js` | Pedido desaparece del `<select>` (Situacion='F') |
| Mozo cambia estado de mesa → Otro mozo en `mesas.js` | Color/etiqueta de mesa se actualiza |
| Desconectar red 10s → Reconectar | Badge "Reconnecting" → "Connected"; datos sincronizados |
| Navegar `pedidos.js` → `ventas.js` → volver | Sin suscripciones duplicadas; sin memory leaks |
| Cliente (no operativo) en `mis-pedidos.js` | Solo ve sus pedidos; no recibe ajenos (RLS) |

### Pruebas Automatizadas Existentes
- `tests/document-flow.test.mjs` — Tests de servicios DNI/RUC (no tocan realtime).
- **Nuevo**: Añadir test de integración para `realtimeManager` (mock de `supabase.channel`).

---

## 5. Riesgos y Limitaciones

| Riesgo | Mitigación |
|--------|------------|
| Eventos duplicados por reentrega | Idempotencia por PK en cada vista |
| Pedidos "fantasma" si INSERT llega antes de que la vista cargue | `pedidos.js` carga inicial + eventos; `ventas.js` recarga select al abrir modal |
| RLS filtra eventos: mozo no ve pedidos de otro cliente | Correcto por diseño; no es bug |
| Desconexión larga (> 1 min) pierde eventos | Vista detecta `estado === "disconnected"` y ofrece botón "Recargar" |
| `ventas.js` usa RPC `facturar_venta` que no emite realtime en `VENTA` | La RPC hace `INSERT` en `VENTA` + `UPDATE` en `PEDIDO`; ambos emiten eventos |

---

## 6. Entregables

1. **`js/services/realtimeManager.js`** — Manager centralizado.
2. **`js/services/realtimeService.js`** — Wrapper de compatibilidad (delegando al manager).
3. **Vistas actualizadas** — `pedidos.js`, `ventas.js`, `mesas.js`, `mis-pedidos.js`.
4. **`SQL_REALTIME_SETUP.sql`** — Script para ejecutar en Supabase.
5. **Informe final** — Archivos modificados, tablas sincronizadas, arquitectura, SQL, config manual, pruebas, limitaciones.