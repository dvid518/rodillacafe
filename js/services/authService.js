import { AuthAdapter } from "../adapters/AuthAdapter.js"
import { UserAdapter } from "../adapters/UserAdapter.js"
import { limpiarActividad } from "../session/guard.js"
import { marcarSesionPestana, limpiarSesionPestana, resetearCliente } from "../lib/supabaseClient.js"

const ROLES_OPERATIVOS = ["CAJERO", "MOZO"]

async function login(email, password) {
    const resultado = await AuthAdapter.signIn(email, password)
    if (!resultado.ok) return { ok: false, error: { message: "Correo o contraseña incorrectos" } }

    // Marcar pestaña para CAJERO/MOZO: la sesión se pierde al cerrar la pestaña
    const rolesResultado = await UserAdapter.getRoles()
    if (rolesResultado.ok && Array.isArray(rolesResultado.data)) {
        if (rolesResultado.data.some(r => ROLES_OPERATIVOS.includes(r))) {
            marcarSesionPestana()
        }
    }

    return { ok: true, data: resultado.data }
}

async function registro(nombre, email, password) {
    const resultado = await AuthAdapter.signUp(email, password, nombre)
    if (!resultado.ok) return { ok: false, error: { message: resultado.error.message || "No se pudo crear la cuenta" } }
    return { ok: true, data: resultado.data }
}

async function logout() {
    const resultado = await AuthAdapter.signOut()
    limpiarActividad()
    limpiarSesionPestana()
    resetearCliente()
    return resultado
}

async function obtenerSesion() {
    const resultado = await AuthAdapter.getSession()
    if (!resultado.ok) return { ok: false, error: resultado.error }
    return { ok: true, data: resultado.data }
}

async function obtenerPerfil() {
    const sesion = await obtenerSesion()
    if (!sesion.ok) return sesion
    if (!sesion.data) return { ok: false, error: { message: "Sin sesión activa" } }
    const resultado = await UserAdapter.getPerfilByAuthId(sesion.data.user.id)
    if (!resultado.ok) return { ok: false, error: resultado.error }
    return { ok: true, data: resultado.data }
}

async function obtenerRoles() {
    const resultado = await UserAdapter.getRoles()
    if (!resultado.ok) return { ok: false, error: resultado.error }
    return { ok: true, data: resultado.data }
}

export const authService = { login, registro, logout, obtenerSesion, obtenerPerfil, obtenerRoles }