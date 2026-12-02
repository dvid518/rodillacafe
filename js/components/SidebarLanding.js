import { icon } from "./Icon.js"

const LINKS_LANDING = [
    { seccion: "/",             titulo: "Inicio",       icono: "home" },
    { seccion: "/menu",         titulo: "Menú",         icono: "coffee" },
    { seccion: "/reservas",     titulo: "Reservas",     icono: "calendar-days" },
    { seccion: "/nosotros",     titulo: "Nosotros",     icono: "users" },
    { seccion: "/contacto",     titulo: "Contacto",     icono: "mail" },
]

export class SidebarLanding {
    constructor({ seccion = "/", haySesion = false, nombre = "", onLogout = null } = {}) {
        this.seccion = seccion
        this.haySesion = haySesion
        this.nombre = nombre
        this.onLogout = onLogout
        this.cuentaEl = null
    }

    _crearEnlace(item) {
        const a = document.createElement("a")
        a.className = "sidebar__link"
        a.href = `#${item.seccion}`

        const activo = item.seccion === this.seccion
        if (activo) {
            a.classList.add("sidebar__link--active")
            a.setAttribute("aria-current", "page")
        }

        const ic = icon(item.icono, { size: 18 })
        if (ic) a.appendChild(ic)

        const txt = document.createElement("span")
        txt.textContent = item.titulo
        a.appendChild(txt)

        return a
    }

    render() {
        const aside = document.createElement("aside")
        aside.className = "sidebar"
        aside.setAttribute("aria-label", "Navegación principal")

        const marca = document.createElement("div")
        marca.className = "sidebar__brand"
        const enlaceMarca = document.createElement("a")
        enlaceMarca.href = "#/"
        enlaceMarca.className = "sidebar__logo"
        enlaceMarca.textContent = "Rodilla"
        const sub = document.createElement("span")
        sub.className = "sidebar__sub"
        sub.textContent = "Cafetería de especialidad"
        marca.append(enlaceMarca, sub)

        const nav = document.createElement("nav")
        nav.className = "sidebar__nav"

        const lista = document.createElement("ul")
        lista.className = "sidebar__grupo"

        for (const item of LINKS_LANDING) {
            const li = document.createElement("li")
            li.appendChild(this._crearEnlace(item))
            lista.appendChild(li)
        }

        nav.appendChild(lista)
        aside.append(marca, nav)

        this.cuentaEl = this.renderCuenta()
        aside.append(this.cuentaEl)

        return aside
    }

    renderCuenta() {
        const cuenta = document.createElement("ul")
        cuenta.className = "sidebar__grupo"

        if (this.haySesion && this.onLogout) {
            /* Mi cuenta: lleva al panel. El dashboard ya filtra por rol al entrar. */
            const liCuenta = document.createElement("li")
            const aCuenta = document.createElement("a")
            aCuenta.href = "/dashboard"
            aCuenta.className = "sidebar__link"
            aCuenta.textContent = "Mi cuenta"
            const icCuenta = icon("circle-user", { size: 18 })
            if (icCuenta) aCuenta.insertBefore(icCuenta, aCuenta.firstChild)
            liCuenta.appendChild(aCuenta)
            cuenta.appendChild(liCuenta)

            /* Cerrar sesión: botón aparte, para no confundirlo con entrar al panel. */
            const liSalir = document.createElement("li")
            const btnSalir = document.createElement("button")
            btnSalir.type = "button"
            btnSalir.className = "sidebar__link"
            btnSalir.addEventListener("click", this.onLogout)
            const icSalir = icon("log-out", { size: 18 })
            if (icSalir) btnSalir.appendChild(icSalir)
            const txtSalir = document.createElement("span")
            txtSalir.textContent = "Cerrar sesión"
            btnSalir.appendChild(txtSalir)
            liSalir.appendChild(btnSalir)
            cuenta.appendChild(liSalir)
        } else {
            const btnLogin = document.createElement("button")
            btnLogin.type = "button"
            btnLogin.className = "sidebar__link"
            btnLogin.addEventListener("click", () => {
                window.location.href = "/auth.html#/login"
            })
            const icLogin = icon("arrow-right", { size: 18 })
            if (icLogin) btnLogin.appendChild(icLogin)
            const txtLogin = document.createElement("span")
            txtLogin.textContent = "Iniciar sesión"
            btnLogin.appendChild(txtLogin)
            const liLogin = document.createElement("li")
            liLogin.appendChild(btnLogin)
            cuenta.appendChild(liLogin)

            const btnRegistro = document.createElement("button")
            btnRegistro.type = "button"
            btnRegistro.className = "sidebar__link"
            btnRegistro.addEventListener("click", () => {
                window.location.href = "/auth.html#/register"
            })
            const icRegistro = icon("plus", { size: 18 })
            if (icRegistro) btnRegistro.appendChild(icRegistro)
            const txtRegistro = document.createElement("span")
            txtRegistro.textContent = "Crear cuenta"
            btnRegistro.appendChild(txtRegistro)
            const liRegistro = document.createElement("li")
            liRegistro.appendChild(btnRegistro)
            cuenta.appendChild(liRegistro)
        }

        return cuenta
    }

    /** Reemplaza el bloque de cuenta cuando se resuelve la sesión (login/logout). */
    setSesion({ haySesion = false, nombre = "", onLogout = null } = {}) {
        this.haySesion = haySesion
        this.nombre = nombre
        this.onLogout = onLogout
        if (this.cuentaEl && this.cuentaEl.parentNode) {
            const nuevo = this.renderCuenta()
            this.cuentaEl.parentNode.replaceChild(nuevo, this.cuentaEl)
            this.cuentaEl = nuevo
        }
    }

    setSeccion(seccion) {
        this.seccion = seccion
        const aside = document.querySelector(".sidebar")
        if (!aside) return
        aside.querySelectorAll(".sidebar__link").forEach(a => {
            const esActiva = a.getAttribute("href") === `#${seccion}`
            a.classList.toggle("sidebar__link--active", esActiva)
            if (esActiva) a.setAttribute("aria-current", "page")
            else a.removeAttribute("aria-current")
        })
    }
}

export default SidebarLanding