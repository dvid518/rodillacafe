import { Router } from "../lib/router.js"
import { iniciarAnalytics } from "../lib/analytics.js"
import { Sidebar, instalarPWA } from "../components/Sidebar.js"
import { Topbar } from "../components/Topbar.js"
import { guardSesion } from "../session/guard.js"
import { authService } from "../services/authService.js"
import { panelController } from "../views/dashboard/panel.js"
import { cartaController } from "../views/dashboard/carta.js"
import { categoriasController } from "../views/dashboard/categorias.js"
import { pedidosController } from "../views/dashboard/pedidos.js"
import { ventasController } from "../views/dashboard/ventas.js"
import { cajaController } from "../views/dashboard/caja.js"
import { inventarioController } from "../views/dashboard/inventario.js"
import { reportesController } from "../views/dashboard/reportes.js"
import { mesasController } from "../views/dashboard/mesas.js"
import { reservasController } from "../views/dashboard/reservas.js"
import { clientesController } from "../views/dashboard/clientes.js"
import { empresasController } from "../views/dashboard/empresas.js"
import { mensajesController } from "../views/dashboard/mensajes.js"
import { usuariosController } from "../views/dashboard/usuarios.js"
import { misPedidosController } from "../views/dashboard/mis-pedidos.js"
import { misReservasController } from "../views/dashboard/mis-reservas.js"
import { misMensajesController } from "../views/dashboard/mis-mensajes.js"
import { clienteController } from "../views/dashboard/cliente.js"

/* ==========================================================================
   DASHBOARD — dashboard.html
   --------------------------------------------------------------------------
   Sidebar + topbar + router interno. Las vistas van en el prompt siguiente.

   Sobre el guard: guardSesion() devuelve la sesion o null. Con null ya ha
   hecho su trabajo — redirigir a /auth.html o, si el backend de Supabase no
   responde, pintar el aviso de conexion — asi que aqui no se sigue: si se
   siguiera, esta pagina volveria a redirigir y se comeria ese aviso.

   Tampoco se importa userService: no se usa en este prompt.
   ========================================================================== */

const RUTAS = {
    "/dashboard":                { vista: "dashboard/panel",        controlador: panelController },
    "/dashboard/carta":          { vista: "dashboard/carta",        controlador: cartaController },
    "/dashboard/categorias":     { vista: "dashboard/categorias",   controlador: categoriasController },
    "/dashboard/pedidos":        { vista: "dashboard/pedidos",      controlador: pedidosController },
    "/dashboard/clientes":       { vista: "dashboard/clientes",     controlador: clientesController },
    "/dashboard/empresas":       { vista: "dashboard/empresas",     controlador: empresasController },
    "/dashboard/ventas":         { vista: "dashboard/ventas",       controlador: ventasController },
    "/dashboard/caja":           { vista: "dashboard/caja",         controlador: cajaController },
    "/dashboard/inventario":     { vista: "dashboard/inventario",   controlador: inventarioController },
    "/dashboard/reportes":       { vista: "dashboard/reportes",     controlador: reportesController },
    "/dashboard/mesas":          { vista: "dashboard/mesas",        controlador: mesasController },
    "/dashboard/reservas":       { vista: "dashboard/reservas",     controlador: reservasController },
    "/dashboard/mensajes":       { vista: "dashboard/mensajes",     controlador: mensajesController },
    "/dashboard/usuarios":       { vista: "dashboard/usuarios",     controlador: usuariosController },
    "/dashboard/mis-pedidos":    { vista: "dashboard/mis-pedidos",  controlador: misPedidosController },
    "/dashboard/mis-reservas":   { vista: "dashboard/mis-reservas", controlador: misReservasController },
    "/dashboard/mis-mensajes":   { vista: "dashboard/mis-mensajes", controlador: misMensajesController },
    "/dashboard/cliente":        { vista: "dashboard/cliente",       controlador: clienteController },
}

/** Titulo del topbar por ruta. El router pasa ruta.path, sin la barra. */
const TITULOS = {
    "/dashboard":                "Panel",
    "/dashboard/carta":          "Carta",
    "/dashboard/categorias":     "Categorías",
    "/dashboard/pedidos":        "Pedidos",
    "/dashboard/ventas":         "Ventas",
    "/dashboard/caja":           "Caja",
    "/dashboard/inventario":     "Inventario",
    "/dashboard/reportes":       "Reportes",
    "/dashboard/clientes":       "Clientes",
    "/dashboard/empresas":       "Empresas",
    "/dashboard/mesas":          "Salón",
    "/dashboard/reservas":       "Reservas",
    "/dashboard/mensajes":       "Mensajes",
    "/dashboard/usuarios":       "Usuarios",
    "/dashboard/mis-pedidos":    "Mis pedidos",
    "/dashboard/mis-reservas":   "Mis reservas",
    "/dashboard/mis-mensajes":   "Mis mensajes",
    "/dashboard/cliente":        "Mi panel",
}

const CLAVE_TEMA = "rodilla:theme"

function aplicarTemaGuardado() {
    const guardado = localStorage.getItem(CLAVE_TEMA)
    if (guardado === "dark" || guardado === "light") {
        document.documentElement.dataset.theme = guardado
    }
}

async function iniciar() {
    // Analytics antes del guard: el pageview sale aunque el visitante acabe
    // redirigido a auth.html (esa redireccion es informacion tambien).
    iniciarAnalytics()

    console.log("[dashboard] iniciando...")
    const sesion = await guardSesion()
    console.log("[dashboard] guardSesion retornó:", sesion)
    if (!sesion) return

    const [perfil, roles] = await Promise.all([
        authService.obtenerPerfil(),
        authService.obtenerRoles(),
    ])

    const listaRoles = roles.ok && Array.isArray(roles.data) ? roles.data : []
    const rolPrincipal = listaRoles[0] || "CLIENTE"
    const user = perfil.ok && perfil.data ? perfil.data : sesion.user
    console.log("[dashboard] user:", user, "rol:", rolPrincipal)

    const raizTopbar = document.getElementById("topbar-root")
    let sidebar = null
    let topbar = null
    let tituloActual = TITULOS["/dashboard"]

    const cerrarSesion = async () => {
        await authService.logout()
        window.location.href = "/auth.html#/login"
    }

    let sidebarBackdrop = null
    let sidebarEscapeListener = null

    const alternarSidebar = () => {
        const sidebar = document.querySelector(".sidebar")
        if (!sidebar) return
        const abierto = sidebar.classList.toggle("sidebar--abierto")

        if (abierto) {
            // Crear backdrop para clic exterior
            sidebarBackdrop = document.createElement("div")
            sidebarBackdrop.className = "sidebar-backdrop"
            sidebarBackdrop.addEventListener("click", () => {
                sidebar.classList.remove("sidebar--abierto")
                cerrarSidebarConBackdrop()
            })
            // Forzar reflow para transición de opacidad
            requestAnimationFrame(() => sidebarBackdrop.classList.add("visible"))
            document.body.appendChild(sidebarBackdrop)

            // Cerrar con Escape
            sidebarEscapeListener = (e) => {
                if (e.key === "Escape") {
                    sidebar.classList.remove("sidebar--abierto")
                    cerrarSidebarConBackdrop()
                }
            }
            document.addEventListener("keydown", sidebarEscapeListener)

            // Limpiar backdrop/Escape si el sidebar se cierra desde otro lado (X, enlace)
            const onSidebarClose = () => {
                if (sidebar.classList.contains("sidebar--abierto")) {
                    sidebar.classList.remove("sidebar--abierto")
                    cerrarSidebarConBackdrop()
                }
            }
            sidebar.addEventListener("rodilla:sidebar:close", onSidebarClose, { once: true })
        } else {
            cerrarSidebarConBackdrop()
        }
    }

    function cerrarSidebarConBackdrop() {
        if (sidebarBackdrop) {
            sidebarBackdrop.classList.remove("visible")
            sidebarBackdrop.addEventListener(
                "transitionend",
                () => {
                    sidebarBackdrop?.remove()
                    sidebarBackdrop = null
                },
                { once: true }
            )
        } else {
            sidebarBackdrop = null
        }
        if (sidebarEscapeListener) {
            document.removeEventListener("keydown", sidebarEscapeListener)
            sidebarEscapeListener = null
        }
    }

    const alternarTema = () => {
        const html = document.documentElement
        html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark"
        localStorage.setItem(CLAVE_TEMA, html.dataset.theme)
        // el icono del boton cambia sol <-> luna, hay que rehacer ese boton.
        // Se repinta con tituloActual: si no, el toggle de tema dejaria
        // el titulo en "Panel" cada vez que se pulsara.
        pintarTopbar()
    }

    function pintarTopbar() {
        topbar = new Topbar({
            user,
            titulo: tituloActual,
            onLogout: cerrarSesion,
            onToggleSidebar: alternarSidebar,
            onToggleTheme: alternarTema,
            onInstallPWA: instalarPWA,
        })
        raizTopbar.replaceChildren(topbar.render())
    }

    sidebar = new Sidebar({
        seccion: null,
        rol: rolPrincipal,
        nombre: perfil.ok && perfil.data ? perfil.data.nombre : "",
        onLogout: cerrarSesion,
    })
    document.getElementById("sidebar-root").replaceChildren(sidebar.render())
    pintarTopbar()

    const router = new Router({ rutas: RUTAS, contenedor: "#app", porDefecto: "/dashboard" })

    // al navegar se resaltan el item del sidebar y el titulo del topbar
    const marcar = () => {
        // Cerrar sidebar en móvil ANTES de navegar para evitar overlay marrón
        sidebar.cerrarInmediato()

        const ruta = router.obtenerRutaActual()
        sidebar.setSeccion(ruta)
        const titulo = TITULOS[ruta]
        if (titulo && titulo !== tituloActual) {
            tituloActual = titulo
            topbar.setTitulo(titulo)
        }
    }
    window.addEventListener("hashchange", marcar)
    router.start()
    marcar()

    aplicarTemaGuardado()
    window.__router = router
}

iniciar()
