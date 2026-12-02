import { Router } from "../lib/router.js"
import { iniciarAnalytics } from "../lib/analytics.js"
import { SidebarLanding } from "../components/SidebarLanding.js"
import { TopbarLanding } from "../components/TopbarLanding.js"
import { instalarPWA, estaPWAInstalada } from "../components/Sidebar.js"
import { Footer } from "../components/Footer.js"
import { icon } from "../components/Icon.js"
import { authService } from "../services/authService.js"
import { limpiarSesion } from "../lib/supabaseClient.js"
import { sesionExpirada, sesionTieneLimiteInactividad, limpiarActividad, iniciarVigilanciaInactividad } from "../session/guard.js"
import { homeController } from "../views/landing/home.js"
import { menuController } from "../views/landing/menu.js"
import { reservasController } from "../views/landing/reservas.js"
import { contactoController } from "../views/landing/contacto.js"
import { nosotrosController } from "../views/landing/nosotros.js"

/* ==========================================================================
   LANDING — index.html
   --------------------------------------------------------------------------
   Layout tipo dashboard: sidebar lateral + topbar + main.
   En móvil el sidebar se oculta y se abre con el burger del topbar.
   ========================================================================== */

const RUTAS = {
    "/":         { vista: "landing/home",     controlador: homeController,   titulo: "Inicio" },
    "/menu":     { vista: "landing/menu",     controlador: menuController,   titulo: "Menú" },
    "/reservas": { vista: "landing/reservas", controlador: reservasController, titulo: "Reservas" },
    "/contacto": { vista: "landing/contacto", controlador: contactoController, titulo: "Contacto" },
    "/nosotros": { vista: "landing/nosotros", controlador: nosotrosController, titulo: "Nosotros" },
}

const CLAVE_TEMA = "rodilla:theme"

let sidebar = null
let topbar = null
let sidebarBackdrop = null
let sidebarEscapeListener = null

async function iniciar() {
    // Analytics antes de cualquier otra cosa: el pageview de la vista actual
    // se manda aunque la sesion tarde en resolverse.
    iniciarAnalytics()

    const raizSidebar = document.getElementById("sidebar-root")
    const raizTopbar = document.getElementById("topbar-root")

    /* Abre/cierra el sidebar en móvil con backdrop (clic fuera para cerrar) y Escape. */
    function alternarSidebar() {
        const sidebarEl = document.querySelector(".sidebar")
        if (!sidebarEl) return
        const abierto = sidebarEl.classList.toggle("sidebar--abierto")

        if (abierto) {
            sidebarBackdrop = document.createElement("div")
            sidebarBackdrop.className = "sidebar-backdrop"
            sidebarBackdrop.addEventListener("click", () => {
                sidebarEl.classList.remove("sidebar--abierto")
                cerrarSidebarConBackdrop()
            })
            requestAnimationFrame(() => sidebarBackdrop.classList.add("visible"))
            document.body.appendChild(sidebarBackdrop)

            sidebarEscapeListener = (e) => {
                if (e.key === "Escape") {
                    sidebarEl.classList.remove("sidebar--abierto")
                    cerrarSidebarConBackdrop()
                }
            }
            document.addEventListener("keydown", sidebarEscapeListener)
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

    // Sidebar y topbar se pintan YA, sin esperar a Supabase.
    function pintarShell({ seccion = "/" } = {}) {
        if (!sidebar) {
            sidebar = new SidebarLanding({ seccion })
            raizSidebar.replaceChildren(sidebar.render())
        } else {
            sidebar.setSeccion(seccion)
        }

        if (!topbar) {
            const titulo = RUTAS[seccion]?.titulo || ""
            topbar = new TopbarLanding({
                titulo,
                onToggleSidebar: alternarSidebar,
                onToggleTheme: alternarTema,
                onOpenCarrito: () => document.dispatchEvent(new Event("rodilla:abrir-carrito")),
                onInstallPWA: estaPWAInstalada() ? null : instalarPWA,
            })
            raizTopbar.replaceChildren(topbar.render())
        } else {
            const titulo = RUTAS[seccion]?.titulo || ""
            topbar.setTitulo(titulo)
        }
    }

    /* Misma clave que dashboard.js: la preferencia es de la persona, no de la
       pagina, asi que se guarda y se lee igual en landing y panel. */
    function alternarTema() {
        const html = document.documentElement
        html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark"
        localStorage.setItem(CLAVE_TEMA, html.dataset.theme)

        // Actualizar solo el botón de tema, sin re-renderizar todo el topbar
        const btnTema = document.querySelector(".topbar__accion")
        if (btnTema) {
            const oscuro = html.dataset.theme === "dark"
            btnTema.setAttribute("aria-label", oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro")
            btnTema.title = oscuro ? "Tema claro" : "Tema oscuro"
            btnTema.innerHTML = ""
            const ic = icon(oscuro ? "sun" : "moon", { size: 20 })
            if (ic) btnTema.appendChild(ic)
        }
    }

    // Pintar shell inicial (sección por defecto "/")
    pintarShell({ seccion: "/" })

    document.getElementById("footer-root")?.replaceChildren(new Footer().render())

    // La vista y la sesion van en paralelo: la una no espera a la otra.
    const router = new Router({
        rutas: RUTAS,
        contenedor: "#app",
        porDefecto: "/",
    })
    router.start()

    // Escuchar cambios de hash para actualizar sidebar y topbar
    window.addEventListener("hashchange", () => {
        const ruta = router.obtenerRutaActual()
        pintarShell({ seccion: ruta })
    })

    try {
        let sesion = await authService.obtenerSesion()

        /* Solo el administrador expira por inactividad. Cajero y mozo mantienen
           la sesion abierta: ni se cierra una sesion caducada ni se vigila. */
        const tieneLimite = await sesionTieneLimiteInactividad()
        if (tieneLimite && sesion.ok && sesion.data && sesionExpirada()) {
            await limpiarSesion()
            limpiarActividad()
            sesion = { ok: true, data: null }
        }

        const user = sesion.ok && sesion.data ? sesion.data.user : null
        if (user && tieneLimite) iniciarVigilanciaInactividad()

        if (sidebar) {
            sidebar.setSesion({
                haySesion: !!user,
                nombre: user?.email || "",
                onLogout: async () => {
                    await authService.logout()
                    window.location.href = "/auth.html#/login"
                },
            })
        }
    } catch (error) {
        console.warn("No se pudo leer la sesion:", error)
    }

    window.__router = router
}

iniciar()