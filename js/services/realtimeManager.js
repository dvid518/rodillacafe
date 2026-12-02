import { supabase } from "../lib/supabaseClient.js"

/**
 * RealtimeManager — Gestor centralizado de suscripciones Supabase Realtime.
 *
 * Características:
 * - Deduplicación de canales por (tabla, filtro, eventos)
 * - Estado de conexión global con reconexión exponencial
 * - API declarativa: subscribe({ table, filter, events, onChange })
 * - Limpieza automática cuando no quedan suscriptores en un canal
 * - Eventos de ciclo de vida: connectionchange, channelerror
 */

const canales = new Map() // clave -> { channel, callbacks: Set, refCount, filterKey }
let estadoConexion = "disconnected" // "connected" | "disconnected" | "reconnecting" | "error"
const listenersConexion = new Set()
let reconexionIntentos = 0
const MAX_REINTENTOS = 10
const BACKOFF_BASE_MS = 1000
const BACKOFF_MAX_MS = 30000
let reconexionTimeout = null
let canalSistema = null // Canal para monitorear estado de conexión general

/**
 * Emite cambio de estado de conexión a todos los listeners.
 */
function emitirCambioEstado(nuevoEstado) {
    if (estadoConexion === nuevoEstado) return
    estadoConexion = nuevoEstado
    for (const fn of listenersConexion) {
        try { fn(nuevoEstado) } catch (e) { console.error("[realtimeManager] Error en listener conexión:", e) }
    }
}

/**
 * Calcula delay de backoff con jitter.
 */
function calcularBackoff(intento) {
    const base = Math.min(BACKOFF_BASE_MS * Math.pow(2, intento), BACKOFF_MAX_MS)
    const jitter = base * 0.2 * (Math.random() * 2 - 1) // ±20%
    return Math.max(100, Math.round(base + jitter))
}

/**
 * Inicia/Reinicia el monitoreo de conexión global.
 */
function asegurarCanalSistema() {
    if (canalSistema) return
    canalSistema = supabase.channel("realtime:system")
        .on("system", { event: "*" }, (payload) => {
            // payload.type: "phoenix", "reconnect", "heartbeat", etc.
            if (payload.type === "phoenix" && payload.event === "phx_reply") {
                // Respuesta a join/leave/heartbeat
            }
        })
        .subscribe((status) => {
            if (status === "SUBSCRIBED") {
                emitirCambioEstado("connected")
                reconexionIntentos = 0
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
                if (estadoConexion !== "disconnected") {
                    emitirCambioEstado("reconnecting")
                    programarReconexion()
                }
            }
        })
}

/**
 * Programa reconexión del canal de sistema.
 */
function programarReconexion() {
    if (reconexionTimeout) clearTimeout(reconexionTimeout)
    if (reconexionIntentos >= MAX_REINTENTOS) {
        emitirCambioEstado("error")
        return
    }
    const delay = calcularBackoff(reconexionIntentos)
    reconexionIntentos++
    reconexionTimeout = setTimeout(() => {
        if (canalSistema) {
            supabase.removeChannel(canalSistema)
            canalSistema = null
        }
        asegurarCanalSistema()
    }, delay)
}

/**
 * Genera clave única para un canal.
 */
function crearClave(tabla, filtro, eventos) {
    const f = filtro ? `${filtro.column}=${filtro.value}` : "all"
    const e = eventos ? eventos.sort().join(",") : "*"
    return `${tabla}:${f}:${e}`
}

/**
 * Obtiene o crea un canal interno.
 */
function obtenerCanal(tabla, filtro, eventos) {
    const clave = crearClave(tabla, filtro, eventos)
    let entrada = canales.get(clave)
    if (entrada) {
        entrada.refCount++
        return entrada
    }

    const channel = supabase.channel(`realtime:${clave}`)
    const config = {
        event: eventos?.length ? eventos.join(",") : "*",
        schema: "public",
        table: tabla,
    }
    if (filtro) {
        config.filter = `${filtro.column}=eq.${filtro.value}`
    }

    const callbacks = new Set()
    channel.on("postgres_changes", config, (payload) => {
        const evento = {
            eventType: payload.eventType, // "INSERT" | "UPDATE" | "DELETE"
            new: payload.new,
            old: payload.old,
        }
        for (const cb of callbacks) {
            try { cb(evento) } catch (e) { console.error("[realtimeManager] Error en callback:", e) }
        }
    })

    entrada = { channel, callbacks, refCount: 1, filterKey: clave }
    canales.set(clave, entrada)

    channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
            // Canal listo
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn(`[realtimeManager] Error en canal ${clave}: ${status}`)
            // El canal se limpiará cuando refCount llegue a 0
        }
    })

    return entrada
}

/**
 * Libera un canal cuando ya no tiene suscriptores.
 */
function liberarCanal(clave) {
    const entrada = canales.get(clave)
    if (!entrada) return
    entrada.refCount--
    if (entrada.refCount <= 0) {
        supabase.removeChannel(entrada.channel)
        canales.delete(clave)
    }
}

/**
 * API pública
 */

export const realtimeManager = {
    /**
     * Suscribe a cambios en una tabla.
     * @param {Object} opts
     *   - table: string (ej: "PEDIDO")
     *   - filter: { column, value } | null
     *   - events: string[] | null (ej: ["INSERT", "UPDATE"]; default: todos)
     *   - onChange: (payload) => void  payload = { eventType, new, old }
     * @returns {Function} unsubscribe()
     */
    subscribe({ table, filter = null, events = null, onChange }) {
        if (!table || typeof onChange !== "function") {
            throw new Error("subscribe requiere { table, onChange }")
        }
        const entrada = obtenerCanal(table, filter, events)
        entrada.callbacks.add(onChange)

        // Asegurar canal de sistema para detectar desconexiones globales
        asegurarCanalSistema()

        return () => {
            entrada.callbacks.delete(onChange)
            liberarCanal(entrada.filterKey)
        }
    },

    /**
     * Suscribe solo a INSERT.
     */
    onInsert(table, filter, callback) {
        return this.subscribe({ table, filter, events: ["INSERT"], onChange: (p) => p.eventType === "INSERT" && callback(p.new, p.old) })
    },

    /**
     * Suscribe solo a UPDATE.
     */
    onUpdate(table, filter, callback) {
        return this.subscribe({ table, filter, events: ["UPDATE"], onChange: (p) => p.eventType === "UPDATE" && callback(p.new, p.old) })
    },

    /**
     * Suscribe solo a DELETE.
     */
    onDelete(table, filter, callback) {
        return this.subscribe({ table, filter, events: ["DELETE"], onChange: (p) => p.eventType === "DELETE" && callback(p.old, p.new) })
    },

    /**
     * Estado actual de conexión.
     * @returns {"connected" | "disconnected" | "reconnecting" | "error"}
     */
    getConnectionState() {
        return estadoConexion
    },

    /**
     * Registra listener de cambios de estado de conexión.
     * @param {(state) => void} listener
     * @returns {Function} unsubscribe
     */
    onConnectionChange(listener) {
        if (typeof listener !== "function") throw new Error("listener debe ser función")
        listenersConexion.add(listener)
        // Notificar estado actual inmediatamente
        try { listener(estadoConexion) } catch (e) { console.error("[realtimeManager] Error en listener inicial:", e) }
        return () => listenersConexion.delete(listener)
    },

    /**
     * Cierra todas las suscripciones y el canal de sistema.
     */
    disconnectAll() {
        for (const [clave, entrada] of canales) {
            supabase.removeChannel(entrada.channel)
        }
        canales.clear()
        if (canalSistema) {
            supabase.removeChannel(canalSistema)
            canalSistema = null
        }
        if (reconexionTimeout) {
            clearTimeout(reconexionTimeout)
            reconexionTimeout = null
        }
        reconexionIntentos = 0
        emitirCambioEstado("disconnected")
    },

    /**
     * Fuerza reconexión inmediata (útil tras recuperar red).
     */
    reconnect() {
        if (estadoConexion === "connected") return
        reconexionIntentos = 0
        if (canalSistema) {
            supabase.removeChannel(canalSistema)
            canalSistema = null
        }
        asegurarCanalSistema()
        // Re-suscribir canales existentes
        for (const [clave, entrada] of canales) {
            if (entrada.refCount > 0) {
                supabase.removeChannel(entrada.channel)
                // Recrear canal
                const [tabla, filtroStr, eventosStr] = clave.split(":")
                const filtro = filtroStr !== "all" ? (() => { const [col, val] = filtroStr.split("="); return { column: col, value: val } })() : null
                const eventos = eventosStr !== "*" ? eventosStr.split(",") : null
                const nuevaEntrada = obtenerCanal(tabla, filtro, eventos)
                // Transferir callbacks
                nuevaEntrada.callbacks = entrada.callbacks
                nuevaEntrada.refCount = entrada.refCount
                canales.set(clave, nuevaEntrada)
            }
        }
    }
}

// Exportar también como default para compatibilidad
export default realtimeManager