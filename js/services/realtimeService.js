import { supabase } from "../lib/supabaseClient.js"

/**
 * Servicio de tiempo real usando Supabase Realtime.
 * Permite suscribirse a cambios en tablas y recibir eventos INSERT/UPDATE/DELETE.
 */

const canales = new Map()

/**
 * Suscribe a cambios en una tabla.
 * @param {string} tabla - Nombre de la tabla (ej: "PEDIDO")
 * @param {Function} callback - Función que recibe { eventType: "INSERT"|"UPDATE"|"DELETE", new: any, old: any }
 * @param {Object} [filtro] - Filtro opcional { column, value }
 * @returns {Promise<{ ok: boolean, unsubscribe: Function, error?: any }>}
 */
export async function suscribirse(tabla, callback, filtro = null) {
    const clave = `${tabla}:${filtro ? `${filtro.column}=${filtro.value}` : "all"}`

    // Si ya existe un canal para esta suscripción, reutilizarlo
    if (canales.has(clave)) {
        const canal = canales.get(clave)
        canal.callbacks.push(callback)
        return {
            ok: true,
            unsubscribe: () => desuscribirse(clave, callback)
        }
    }

    return new Promise((resolve) => {
        const canal = supabase
            .channel(`realtime:${clave}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: tabla,
                    filter: filtro ? `${filtro.column}=eq.${filtro.value}` : undefined,
                },
                (payload) => {
                    // Notificar a todos los callbacks registrados
                    canal.callbacks.forEach((cb) => {
                        try {
                            cb({
                                eventType: payload.eventType, // "INSERT" | "UPDATE" | "DELETE"
                                new: payload.new,
                                old: payload.old,
                            })
                        } catch (e) {
                            console.error("[realtime] Error en callback:", e)
                        }
                    })
                }
            )
            .subscribe((status) => {
                if (status === "SUBSCRIBED") {
                    canal.callbacks = [callback]
                    canales.set(clave, canal)
                    resolve({
                        ok: true,
                        unsubscribe: () => desuscribirse(clave, callback)
                    })
                } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                    resolve({ ok: false, error: { message: `Error suscribiéndose a ${tabla}: ${status}` } })
                }
            })
    })
}

/**
 * Desuscribe un callback específico de un canal.
 */
function desuscribirse(clave, callback) {
    const canal = canales.get(clave)
    if (!canal) return

    canal.callbacks = canal.callbacks.filter((cb) => cb !== callback)

    if (canal.callbacks.length === 0) {
        supabase.removeChannel(canal)
        canales.delete(clave)
    }
}

/**
 * Desuscribe todos los callbacks de un canal y cierra la conexión.
 */
export function desuscribirTodos(tabla, filtro = null) {
    const clave = `${tabla}:${filtro ? `${filtro.column}=${filtro.value}` : "all"}`
    const canal = canales.get(clave)
    if (canal) {
        supabase.removeChannel(canal)
        canales.delete(clave)
    }
}

/**
 * Cierra todas las suscripciones activas.
 */
export function cerrarTodo() {
    for (const [clave, canal] of canales) {
        supabase.removeChannel(canal)
    }
    canales.clear()
}