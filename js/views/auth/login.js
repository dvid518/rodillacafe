import { authService } from "../../services/authService.js"
import { comprobarBackend } from "../../lib/supabaseClient.js"
import { registrarActividad, LIMITE_INACTIVIDAD_MIN } from "../../session/guard.js"
import { Loading } from "../../components/Loading.js"

const ROLES_EMPLEADO = ["ADMINISTRADOR", "CAJERO", "MOZO"]

/**
 * Solo se admite un destino interno. La comprobacion `startsWith("/")` del
 * enunciado deja pasar "//evil.com", que el navegador resuelve como URL
 * protocol-relativa y saca al usuario del sitio: es un redirect abierto.
 * El segundo "/" es justo lo que distingue una ruta de un host.
 */
function destinoSeguro(valor) {
    if (!valor) return null
    if (!valor.startsWith("/")) return null
    if (valor.startsWith("//")) return null
    if (valor.includes("\\")) return null
    return valor
}

/**
 * El redirect se busca en los dos sitios posibles: session/guard.js lo pone
 * en el query (/?redirect=...) porque escribe la URL antes de que exista el
 * hash, y alguien puede escribirlo a mano como #/login?redirect=...
 */
function leerRedirect() {
    const delQuery = new URLSearchParams(window.location.search).get("redirect")
    if (delQuery) return destinoSeguro(delQuery)

    const delHash = window.location.hash.split("?")[1] || ""
    return destinoSeguro(new URLSearchParams(delHash).get("redirect"))
}

export async function loginController(contenedor) {
    const form = contenedor.querySelector("#login-form")
    const inputEmail = contenedor.querySelector("#login-email")
    const inputPassword = contenedor.querySelector("#login-password")
    const errorEl = contenedor.querySelector("#login-error")
    const boton = contenedor.querySelector("#login-enviar")
    const btnVolver = contenedor.querySelector("#btn-volver-inicio")
    const loading = new Loading({ mensaje: "Iniciando sesión..." })

    const textoBoton = boton.textContent

    function mostrarError(mensaje) {
        errorEl.textContent = mensaje
        errorEl.classList.add("auth-form__error--visible")
    }

    function limpiarError() {
        errorEl.textContent = ""
        errorEl.classList.remove("auth-form__error--visible")
    }

    function ocupado(mensaje) {
        boton.disabled = true
        boton.textContent = mensaje
    }

    function libre() {
        boton.disabled = false
        boton.textContent = textoBoton
    }

    /* al entrar se vacian los campos: si la sesion no se crea, el formulario
       queda listo para reintentarlo sin tener que borralo a mano */
    const alEntrar = () => {
        inputEmail.value = ""
        inputPassword.value = ""
        limpiarError()
        inputEmail.focus()
    }

    /* Si la sesion se cerro por inactividad, se avisa al visitante antes de
       que intente entrar de nuevo. */
    const paramsEntrada = new URLSearchParams(window.location.search)
    if (paramsEntrada.get("expirada") === "1") {
        mostrarError(`Tu sesión se cerró por ${LIMITE_INACTIVIDAD_MIN} minutos sin actividad. Inicia sesión de nuevo.`)
    }

    const onSubmit = async e => {
        e.preventDefault()
        limpiarError()

        const email = inputEmail.value.trim()
        const password = inputPassword.value

        if (!email || !password) {
            return mostrarError("Ingresa tus credenciales")
        }
        if (!email.includes("@")) {
            return mostrarError("El correo no parece válido")
        }

        console.log("[login] Iniciando login para:", email)
        ocupado("Iniciando sesión...")
        loading.show()
        const resultado = await authService.login(email, password)
        loading.hide()
        console.log("[login] resultado:", resultado)

        if (!resultado.ok) {
            libre()
            /* Un fallo aqui puede ser "no existe ese usuario" o "no hay
               servidor": sin distinguirlo, el mismo ERR_NAME_NOT_RESOLVED
               se muestra cinco veces como "credenciales incorrectas". La
               sonda dice cual de las dos es antes de culpar al usuario. */
            const backend = await comprobarBackend()
            if (!backend.ok) {
                return mostrarError(backend.detalle)
            }
            return mostrarError(resultado.error?.message || "Credenciales incorrectas")
        }

        /* la sesion ya existe: si algo falla ahora, el boton se queda
           deshabilitado para no mandar al usuario a un bucle de recargas */
        const roles = await authService.obtenerRoles()
        console.log("[login] roles:", roles)
        const lista = roles.ok && Array.isArray(roles.data) ? roles.data : []
        const esEmpleado = lista.some(r => ROLES_EMPLEADO.includes(r))
        console.log("[login] esEmpleado:", esEmpleado, "lista:", lista)

        /* Se inicio sesion correctamente: se marca la ultima actividad para
           contar los 10 minutos de inactividad (no configurables) desde aqui. */
        registrarActividad()

        const redirect = leerRedirect()
        console.log("[login] redirect:", redirect)
        const destino = redirect || (esEmpleado ? "/dashboard.html#/dashboard" : "/index.html")
        console.log("[login] navegando a:", destino)
        window.location.href = destino
    }

    function irAInicio() {
        window.location.href = "/index.html"
    }

    btnVolver.addEventListener("click", irAInicio)

    form.addEventListener("submit", onSubmit)
    alEntrar()

    return () => {
        form.removeEventListener("submit", onSubmit)
        btnVolver.removeEventListener("click", irAInicio)
    }
}
