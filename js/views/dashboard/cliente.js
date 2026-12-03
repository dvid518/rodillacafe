import { orderService } from "../../services/orderService.js"
import { reservationService } from "../../services/reservationService.js"
import { messageService } from "../../services/messageService.js"
import { productService } from "../../services/productService.js"
import { authService } from "../../services/authService.js"
import { formatearFecha, escaparHTML, formatearPrecio } from "../../utils/format.js"
import { ESTADO_PEDIDO, ESTADO_RESERVA, ESTADO_MENSAJE, badge } from "./crud-comun.js"
import {
    abrirModal, cerrarModal, cerrarConEscape, monto,
} from "./crud-comun.js"
import { notifySuccess, notifyError, notifyWarning } from "../../utils/notify.js"

const LIMITE = 5

function reIcon(nombre) {
    return nombre ? `<re-icon icon="${nombre}" weight="filled"></re-icon>` : ""
}

function filaVacia(celdas) {
    return `<tr><td colspan="${celdas}" class="vacio">Sin registros</td></tr>`
}

export async function clienteController(contenedor) {
    const [perfil, pedidos, reservas, mensajes] = await Promise.all([
        authService.obtenerPerfil(),
        orderService.listarMisPedidos(),
        reservationService.listarMisReservas(),
        messageService.listarMisMensajes(),
    ])

    const nombre = perfil.ok ? (perfil.data.nombre || "") : ""
    const bienvenida = contenedor.querySelector("#cliente-bienvenida")
    if (bienvenida) bienvenida.textContent = nombre ? `Bienvenido, ${nombre}` : "Bienvenido"

    const kpis = [
        { titulo: "Mis pedidos", valor: pedidos.ok ? pedidos.data.length : "--", icono: "receipt" },
        { titulo: "Mis reservas", valor: reservas.ok ? reservas.data.length : "--", icono: "calendar-days" },
        { titulo: "Mis mensajes", valor: mensajes.ok ? mensajes.data.length : "--", icono: "mail" },
    ]
    const grid = contenedor.querySelector("#cliente-kpis")
    if (grid) {
        grid.replaceChildren(...kpis.map(k => {
            const card = document.createElement("article")
            card.className = "kpi-card glass"
            card.innerHTML = `
                ${reIcon(k.icono)}
                <span class="kpi-card__label">${escaparHTML(k.titulo)}</span>
                <strong class="kpi-card__valor">${k.valor}</strong>
            `
            return card
        }))
    }

    const lista = (tbodyId, datos, celdas, fila) => {
        const tbody = contenedor.querySelector(tbodyId)
        if (!tbody) return
        const rec = (datos || []).slice(0, LIMITE)
        tbody.innerHTML = rec.length ? rec.map(fila).join("") : filaVacia(celdas)
    }

    if (pedidos.ok) {
        lista("#cliente-pedidos-tbody", pedidos.data, 4, (p) => `
            <tr>
                <td>${escaparHTML(formatearFecha(p.F_Pedido, { dateStyle: "short", timeStyle: "short" }))}</td>
                <td>${escaparHTML(p.Total ? `S/ ${Number(p.Total).toFixed(2)}` : "—")}</td>
                <td>${badge(ESTADO_PEDIDO, p.Situacion)}</td>
                <td><a href="#/dashboard/mis-pedidos" class="enlace-fila">Ver mis pedidos</a></td>
            </tr>
        `)
    } else {
        lista("#cliente-pedidos-tbody", [], 4, () => "")
    }

    if (reservas.ok) {
        const proximas = reservas.data
            .filter(r => r.F_Reserva && new Date(r.F_Reserva) >= new Date())
            .sort((a, b) => new Date(a.F_Reserva) - new Date(b.F_Reserva))
        lista("#cliente-reservas-tbody", proximas, 4, (r) => {
            const hora = r.F_Reserva
                ? new Date(r.F_Reserva).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false })
                : "—"
            return `
                <tr>
                    <td>${escaparHTML(formatearFecha(r.F_Reserva, { dateStyle: "medium" }))}</td>
                    <td>${hora}</td>
                    <td>${r.N_Comensales ?? "—"}</td>
                    <td>${badge(ESTADO_RESERVA, r.Situacion)}</td>
                </tr>
            `
        })
    } else {
        lista("#cliente-reservas-tbody", [], 4, () => "")
    }

    if (mensajes.ok) {
        lista("#cliente-mensajes-tbody", mensajes.data, 3, (m) => `
            <tr>
                <td>${escaparHTML(formatearFecha(m.F_Envio || m.FECCRE, { dateStyle: "short", timeStyle: "short" }))}</td>
                <td>${escaparHTML(m.Asunto || `Mensaje ${m.ID_Mensaje}`)}</td>
                <td>${badge(ESTADO_MENSAJE, m.Situacion)}</td>
            </tr>
        `)
    } else {
        lista("#cliente-mensajes-tbody", [], 3, () => "")
    }

    /* ---------- acciones rápidas: crear desde el panel del cliente ---------- */

    const btnNuevoMensaje = contenedor.querySelector("#cli-nuevo-mensaje")
    const btnNuevaReserva = contenedor.querySelector("#cli-nueva-reserva")
    const btnNuevoPedido = contenedor.querySelector("#cli-nuevo-pedido")

    const modalMensaje = contenedor.querySelector("#cli-modal-mensaje")
    const modalReserva = contenedor.querySelector("#cli-modal-reserva")
    const modalPedido = contenedor.querySelector("#cli-modal-pedido")

    if (!modalMensaje || !modalReserva || !modalPedido) {
        console.error("[cliente] faltan modales de creacion rapida en el HTML")
        return
    }

    const inMensajeAsunto = modalMensaje.querySelector("#cli-mensaje-asunto")
    const inMensajeTexto = modalMensaje.querySelector("#cli-mensaje-texto")
    const btnMensajeGuardar = modalMensaje.querySelector("#cli-mensaje-guardar")

    const inReservaFecha = modalReserva.querySelector("#cli-reserva-fecha")
    const inReservaPersonas = modalReserva.querySelector("#cli-reserva-personas")
    const inReservaObservacion = modalReserva.querySelector("#cli-reserva-observacion")
    const btnReservaGuardar = modalReserva.querySelector("#cli-reserva-guardar")

    const inPedidoBuscar = modalPedido.querySelector("#cli-pedido-buscar")
    const elPedidoGrid = modalPedido.querySelector("#cli-pedido-grid")
    const elPedidoVacio = modalPedido.querySelector("#cli-pedido-vacio")
    const elPedidoTotal = modalPedido.querySelector("#cli-pedido-total-valor")
    const btnPedidoGuardar = modalPedido.querySelector("#cli-pedido-guardar")

    let productos = []
    /* ID_Producto -> { ID_Producto, Cantidad, Precio, nombre, Imagen } */
    const itemsPedido = new Map()

    /* Nuevo mensaje: el adapter resuelve el cliente desde la sesion, asi que
       solo enviamos asunto y texto. */
    function abrirMensaje() {
        inMensajeAsunto.value = ""
        inMensajeTexto.value = ""
        abrirModal(modalMensaje, inMensajeAsunto)
    }

    async function guardarMensaje() {
        const asunto = inMensajeAsunto.value.trim()
        const texto = inMensajeTexto.value.trim()
        if (!texto) return notifyWarning("Escribe el mensaje")

        btnMensajeGuardar.disabled = true
        try {
            const resultado = await messageService.enviarMensaje({ Asunto: asunto, Mensaje: texto })
            if (!resultado.ok) {
                console.error("Error al enviar mensaje:", resultado.error)
                return notifyError(resultado.error?.message || "No se pudo enviar el mensaje")
            }
            notifySuccess("Mensaje enviado")
        } finally {
            btnMensajeGuardar.disabled = false
        }
        cerrarModal(modalMensaje)
    }

    /* Nueva reserva: el adapter resuelve el cliente desde la sesion. */
    function aLocalInput(iso) {
        if (!iso) return ""
        const d = new Date(iso)
        if (Number.isNaN(d.getTime())) return ""
        const dos = n => String(n).padStart(2, "0")
        return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`
    }

    function abrirReserva() {
        inReservaFecha.value = ""
        inReservaPersonas.value = 2
        inReservaObservacion.value = ""
        // por defecto dentro de una hora
        const luego = new Date(Date.now() + 3600 * 1000)
        luego.setSeconds(0, 0)
        inReservaFecha.value = aLocalInput(luego.toISOString())
        abrirModal(modalReserva, inReservaFecha)
    }

    async function guardarReserva() {
        if (!inReservaFecha.value) return notifyWarning("Indica la fecha y la hora")
        const personas = Number(inReservaPersonas.value)
        if (!Number.isFinite(personas) || personas < 1) {
            return notifyWarning("El número de personas debe ser al menos 1")
        }

        btnReservaGuardar.disabled = true
        try {
            const resultado = await reservationService.crearReserva({
                N_Comensales: personas,
                F_Reserva: new Date(inReservaFecha.value).toISOString(),
                Observacion: inReservaObservacion.value.trim() || null,
            })
            if (!resultado.ok) {
                console.error("Error al crear reserva:", resultado.error)
                return notifyError(resultado.error?.message || "No se pudo crear la reserva")
            }
            notifySuccess("Reserva creada")
        } finally {
            btnReservaGuardar.disabled = false
        }
        cerrarModal(modalReserva)
    }

    /* Nuevo pedido: catalogo publico de productos, el cliente elige cantidades
       y el adapter crea la cabecera + el detalle vinculados a su sesion. */
    async function cargarProductos() {
        const r = await productService.listarProductos()
        productos = r.ok ? r.data : []
        pintarProductosPedido()
    }

    function pintarProductosPedido() {
        const q = (inPedidoBuscar.value || "").toLowerCase()
        const filtrados = productos.filter(p =>
            String(p.N_Producto || "").toLowerCase().includes(q)
        )

        if (elPedidoVacio) elPedidoVacio.hidden = filtrados.length > 0
        elPedidoGrid.replaceChildren(
            ...filtrados.map(p => {
                const item = itemsPedido.get(p.ID_Producto)
                const cantidad = item ? item.Cantidad : 0
                const precio = Number(p.Precio || 0)
                const imagen = p.Imagen
                const nombre = escaparHTML(p.N_Producto || "Producto")

                const card = document.createElement("article")
                card.className = `cli-producto-card${cantidad > 0 ? " seleccionado" : ""}`
                card.dataset.id = p.ID_Producto
                card.innerHTML = `
                    <div class="cli-producto-card__imagen">
                        ${imagen ? `<img src="${escaparHTML(imagen)}" alt="${nombre}" loading="lazy">` : `<re-icon icon="package" weight="filled" size="34" decorative style="color:var(--text-muted);"></re-icon>`}
                    </div>
                    <div class="cli-producto-card__nombre">${nombre}</div>
                    <div class="cli-producto-card__acciones">
                        <button class="btn-producto-cant" type="button" data-accion="restar" data-id="${p.ID_Producto}" ${cantidad === 0 ? "disabled" : ""}>−</button>
                        <input class="cli-producto-card__cantidad-input" type="number" id="cli-pedido-cant-${p.ID_Producto}" min="0" value="${cantidad}" data-id="${p.ID_Producto}" aria-label="Cantidad de ${nombre}">
                        <button class="btn-producto-cant btn-producto-cant--agregar" type="button" data-accion="agregar" data-id="${p.ID_Producto}">+</button>
                    </div>
                    <div class="cli-producto-card__meta">
                        <span class="cli-producto-card__precio">S/ ${formatearPrecio(precio)}</span>
                        <span class="cli-producto-card__subtotal">${cantidad > 0 ? "S/ " + formatearPrecio(cantidad * precio) : ""}</span>
                    </div>
                `
                return card
            })
        )
        if (elPedidoTotal) elPedidoTotal.textContent = monto(totalPedido())
    }

    function totalPedido() {
        let total = 0
        for (const it of itemsPedido.values()) total += it.Cantidad * it.Precio
        return total
    }

    function cambiarCantidad(idProducto, delta) {
        const p = productos.find(x => x.ID_Producto === idProducto)
        if (!p) return
        const item = itemsPedido.get(idProducto)
        const actual = item ? item.Cantidad : 0
        let nueva = actual + delta
        if (nueva < 0) nueva = 0
        if (nueva === 0) {
            itemsPedido.delete(idProducto)
        } else {
            itemsPedido.set(idProducto, {
                ID_Producto: Number(p.ID_Producto),
                Cantidad: nueva,
                Precio: Number(p.Precio || 0),
                nombre: p.N_Producto,
                Imagen: p.Imagen,
            })
        }
        pintarProductosPedido()
    }

    function abrirPedido() {
        itemsPedido.clear()
        inPedidoBuscar.value = ""
        if (elPedidoVacio) elPedidoVacio.hidden = false
        elPedidoVacio.textContent = "Selecciona productos para agregar al pedido."
        if (elPedidoTotal) elPedidoTotal.textContent = monto(0)
        pintarProductosPedido()
        abrirModal(modalPedido, inPedidoBuscar)
    }

    async function guardarPedido() {
        const productosVenta = [...itemsPedido.values()].map(it => ({
            id_producto: it.ID_Producto,
            cantidad: it.Cantidad,
            precio: it.Precio,
        }))
        if (!productosVenta.length) return notifyWarning("Añade al menos un producto")
        if (productosVenta.some(it => !it.cantidad || it.cantidad < 1)) {
            return notifyWarning("Todas las cantidades deben ser al menos 1")
        }

        btnPedidoGuardar.disabled = true
        try {
            const resultado = await orderService.crearPedido(productosVenta, totalPedido())
            if (!resultado.ok) {
                console.error("Error al crear pedido:", resultado.error)
                return notifyError(resultado.error?.message || "No se pudo crear el pedido")
            }
            notifySuccess("Pedido creado")
        } finally {
            btnPedidoGuardar.disabled = false
        }
        cerrarModal(modalPedido)
    }

    /* ---------- eventos ---------- */

    if (btnNuevoMensaje) btnNuevoMensaje.addEventListener("click", abrirMensaje)
    modalMensaje.querySelector("#cli-mensaje-cancelar").addEventListener("click", () => cerrarModal(modalMensaje))
    btnMensajeGuardar.addEventListener("click", guardarMensaje)
    modalMensaje.addEventListener("click", e => { if (e.target === modalMensaje) cerrarModal(modalMensaje) })

    if (btnNuevaReserva) btnNuevaReserva.addEventListener("click", abrirReserva)
    modalReserva.querySelector("#cli-reserva-cancelar").addEventListener("click", () => cerrarModal(modalReserva))
    btnReservaGuardar.addEventListener("click", guardarReserva)
    modalReserva.addEventListener("click", e => { if (e.target === modalReserva) cerrarModal(modalReserva) })

    if (btnNuevoPedido) btnNuevoPedido.addEventListener("click", abrirPedido)
    modalPedido.querySelector("#cli-pedido-cancelar").addEventListener("click", () => cerrarModal(modalPedido))
    btnPedidoGuardar.addEventListener("click", guardarPedido)
    modalPedido.addEventListener("click", e => { if (e.target === modalPedido) cerrarModal(modalPedido) })

    /* Productos del pedido: eventos delegados al modal. */
    modalPedido.addEventListener("click", e => {
        const btn = e.target.closest(".btn-producto-cant")
        if (!btn) return
        const id = Number(btn.dataset.id)
        if (btn.dataset.accion === "agregar") cambiarCantidad(id, 1)
        else if (btn.dataset.accion === "restar") cambiarCantidad(id, -1)
    })
    modalPedido.addEventListener("input", e => {
        const input = e.target.closest(".cli-producto-card__cantidad-input")
        if (!input) return
        const id = Number(input.dataset.id)
        const valor = Number(input.value) || 0
        const p = productos.find(x => x.ID_Producto === id)
        if (!p) return
        let nueva = valor < 0 ? 0 : valor
        if (nueva === 0) itemsPedido.delete(id)
        else itemsPedido.set(id, { ID_Producto: Number(p.ID_Producto), Cantidad: nueva, Precio: Number(p.Precio || 0), nombre: p.N_Producto, Imagen: p.Imagen })
        if (elPedidoTotal) elPedidoTotal.textContent = monto(totalPedido())
    })
    if (inPedidoBuscar) inPedidoBuscar.addEventListener("input", pintarProductosPedido)

    const cleanup = cerrarConEscape(modalMensaje, modalReserva, modalPedido)

    cargarProductos()
    return cleanup
}
