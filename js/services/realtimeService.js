import { realtimeManager } from "./realtimeManager.js"

/**
 * Wrapper de compatibilidad para el API legacy.
 * Delega al nuevo realtimeManager.
 */

const canalesLegacy = new Map()

/**
 * Suscribe a cambios en una tabla (API legacy).
 * @param {string} tabla - Nombre de la tabla (ej: "PEDIDO")
 * @param {Function} callback - Función que recibe { eventType, new, old }
 * @param {Object} [filtro] - Filtro opcional { column, value }
 * @returns {Promise<{ ok: boolean, unsubscribe: Function, error?: any }>}
 */
export async function suscribirse(tabla, callback, filtro = null) {
    const clave = `${tabla}:${filtro ? `${filtro.column}=${filtro.value}` : "all"}`

    // Si ya existe un wrapper para esta clave, reutilizar
    if (canalesLegacy.has(clave)) {
        const wrapper = canalesLegacy.get(clave)
        wrapper.callbacks.push(callback)
        return {
            ok: true,
            unsubscribe: () => desuscribirLegacy(clave, callback)
        }
    }

    // Crear suscripción via manager
    const unsubscribeManager = realtimeManager.subscribe({
        table: tabla,
        filter: filtro,
        events: null, // "*" = todos
        onChange: (payload) => {
            try {
                callback({
                    eventType: payload.eventType,
                    new: payload.new,
                    old: payload.old,
                })
            } catch (e) {
                console.error("[realtimeService] Error en callback:", e)
            }
        }
    })

    const wrapper = {
        unsubscribeManager,
        callbacks: [callback]
    }
    canalesLegacy.set(clave, wrapper)

    return {
        ok: true,
        unsubscribe: () => desuscribirLegacy(clave, callback)
    }
}

/**
 * Desuscribe un callback específico de un canal legacy.
 */
function desuscribirLegacy(clave, callback) {
    const wrapper = canalesLegacy.get(clave)
    if (!wrapper) return

    wrapper.callbacks = wrapper.callbacks.filter((cb) => cb !== callback)

    if (wrapper.callbacks.length === 0) {
        wrapper.unsubscribeManager()
        canalesLegacy.delete(clave)
    }
}

/**
 * Desuscribe todos los callbacks de un canal y cierra la conexión.
 */
export function desuscribirTodos(tabla, filtro = null) {
    const clave = `${tabla}:${filtro ? `${filtro.column}=${filtro.value}` : "all"}`
    const wrapper = canalesLegacy.get(clave)
    if (wrapper) {
        wrapper.unsubscribeManager()
        canalesLegacy.delete(clave)
    }
}

/**
 * Cierra todas las suscripciones activas (legacy + manager).
 */
export function cerrarTodo() {
    for (const [clave, wrapper] of canalesLegacy) {
        wrapper.unsubscribeManager()
    }
    canalesLegacy.clear()
    // Nota: NO llamamos a realtimeManager.disconnectAll() aquí porque
    // otras vistas pueden estar usando el manager directamente.
    // Usar realtimeManager.disconnectAll() solo al hacer logout completo.
}

// Re-exportar API del manager para migración gradual
export const { subscribe, onInsert, onUpdate, onDelete, getConnectionState, onConnectionChange, disconnectAll: disconnectAllManager, reconnect } = realtimeManager