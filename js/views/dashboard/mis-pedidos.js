import { orderService } from "../../services/orderService.js"
import { productService } from "../../services/productService.js"
import { formatearFecha, escaparHTML, formatearPrecio } from "../../utils/format.js"
import { ESTADO_PEDIDO, badge, monto, abrirModal, cerrarModal, cerrarConEscape } from "./crud-comun.js"
import { tablaSimple, botonDetalle } from "./mis-comun.js"
import { notifySuccess, notifyError, notifyWarning } from "../../utils/notify.js"

/* Sin Numero_Pedido: el cliente ve fecha, total, estado y el detalle, que es
   lo que le sirve para reconocer un pedido. El identificador alfanumerico se
   sigue guardando en PEDIDO, pero no sale por pantalla. */
const CELDAS = 4

export async function misPedidosController(contenedor) {
    /* ---------- tabla existente ---------- */
    const cleanupTabla = await tablaSimple({
        contenedor,
        tbody: "#mis-pedidos-tbody",
        celdas: CELDAS,
        cargar: () => orderService.listarMisPedidos(),
        que: "tus pedidos",
        vacio: "Todavía no has hecho ningún pedido",
        filas: (pedidos, boton) => pedidos.map((p, i) => `
            <tr>
                <td>${escaparHTML(formatearFecha(p.F_Pedido, { dateStyle: "short", timeStyle: "short" }))}</td>
                <td>${escaparHTML(monto(p.Total))}</td>
                <td>${badge(ESTADO_PEDIDO, p.Situacion)}</td>
                <td>${boton(i, "Ver detalle del pedido", (p.DETALLE_PEDIDO || []).length)}</td>
            </tr>
        `).join(""),
        detalle: p => (p.DETALLE_PEDIDO || []).map(d => `
            <div class="producto-item">
                <span>${escaparHTML(d.PRODUCTO?.[0]?.N_Producto || `Producto ${d.ID_Producto}`)}</span>
                <span>${d.Cantidad} × ${escaparHTML(monto(d.Precio))}</span>
                <strong>${escaparHTML(monto(Number(d.Cantidad) * Number(d.Precio)))}</strong>
            </div>
        `).join("") || '<p class="vacio">Este pedido no tiene productos</p>',
    })

    /* ---------- modal crear pedido ---------- */
    const btnNuevoPedido = contenedor.querySelector("#mis-nuevo-pedido")
    const modalPedido = contenedor.querySelector("#mis-modal-pedido")

    if (!btnNuevoPedido || !modalPedido) {
        console.error("[mis-pedidos] faltan botón o modal de creación")
        return cleanupTabla
    }

    const inPedidoBuscar = modalPedido.querySelector("#mis-pedido-buscar")
    const elPedidoGrid = modalPedido.querySelector("#mis-pedido-grid")
    const elPedidoVacio = modalPedido.querySelector("#mis-pedido-vacio")
    const elPedidoTotal = modalPedido.querySelector("#mis-pedido-total-valor")
    const btnPedidoCancelar = modalPedido.querySelector("#mis-pedido-cancelar")
    const btnPedidoGuardar = modalPedido.querySelector("#mis-pedido-guardar")

    let productos = []
    /* ID_Producto -> { ID_Producto, Cantidad, Precio, nombre, Imagen } */
    const itemsPedido = new Map()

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
                        <input class="cli-producto-card__cantidad-input" type="number" id="mis-pedido-cant-${p.ID_Producto}" min="0" value="${cantidad}" data-id="${p.ID_Producto}" aria-label="Cantidad de ${nombre}">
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
            cerrarModal(modalPedido)
            // Recargar tabla
            cleanupTabla()
            await misPedidosController(contenedor)
        } finally {
            btnPedidoGuardar.disabled = false
        }
    }

    /* ---------- eventos ---------- */
    // onclick/oninput, no addEventListener: el controlador se re-ejecuta tras
    // guardar y addEventListener acumularia un handler mas en cada guardado.
    btnNuevoPedido.onclick = abrirPedido
    btnPedidoCancelar.onclick = () => cerrarModal(modalPedido)
    btnPedidoGuardar.onclick = guardarPedido
    modalPedido.onclick = e => {
        if (e.target === modalPedido) return cerrarModal(modalPedido)
        const btn = e.target.closest(".btn-producto-cant")
        if (!btn) return
        const id = Number(btn.dataset.id)
        if (btn.dataset.accion === "agregar") cambiarCantidad(id, 1)
        else if (btn.dataset.accion === "restar") cambiarCantidad(id, -1)
    }
    modalPedido.oninput = e => {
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
    }
    // El buscador vive dentro del modal delegado: solo repinta.
    inPedidoBuscar.oninput = pintarProductosPedido

    cargarProductos()

    const cleanupModal = cerrarConEscape(modalPedido)

    return () => {
        cleanupTabla()
        cleanupModal()
    }
}