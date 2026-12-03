import { ventaService } from "../../services/ventaService.js"
import { clientService } from "../../services/clientService.js"
import { dniService } from "../../services/dniService.js"
import { rucService } from "../../services/rucService.js"
import { exactDocument, lookupFailure, readLookupRow, withLookupDeadline } from "../../services/documentLookup.js"
import { createLookupGuard } from "./documentLookupUI.js"
import { cajaService } from "../../services/cajaService.js"
import { supabase } from "../../lib/supabaseClient.js"
import { VentaAdapter } from "../../adapters/VentaAdapter.js"
import { realtimeManager } from "../../services/realtimeManager.js"

import { userService } from "../../services/userService.js"
import { authService } from "../../services/authService.js"
import { icono } from "../../components/Icon.js"
import { notifySuccess, notifyError, notifyWarning } from "../../utils/notify.js"
import { escaparHTML, formatearPrecio, formatearFecha, calcularIGVyTotal } from "../../utils/format.js"
import { generarTicketTermico } from "../../utils/ticket.js"
import { poblarClientes, nombreUsuario } from "./crud-comun.js"
import { solicitarAperturaCaja } from "./aperturaCaja.js"
import { unwrapEmbed } from "../../utils/supabaseHelpers.js"

const ESTADO_VENTA = { E: "Emitida", X: "Anulada", A: "Anulada", P: "Pendiente", C: "Completada" }

/* TipoDocumento de VENTA: 01 = Factura, 03 = Boleta */
const TIPO_DOCUMENTO = { "01": "Factura", "03": "Boleta" }

/* Cliente genérico para boletas simples (sin DNI). ID_Cliente es NOT NULL en VENTA. */
const ID_CLIENTE_CONSUMIDOR_FINAL = 67

export async function ventasController(contenedor) {

    let ventasR = { ok: false }
    let ventas = ventasR.ok ? ventasR.data : []
    let cargandoVentas = true

    const tbodyEl = contenedor.querySelector("#ventas-tbody")
    try {
        pintarTabla()
    } catch (error) {
        console.error("Error pintando la tabla de ventas:", error)
    }

    let clientesR = { ok: false }
    let usuariosR = { ok: false }
    let sesion = { ok: false }
    let usucre = "WEB"
    let clientes = []
    let usuarios = []
    const usuariosPorId = new Map((usuarios || []).map(u => [u.ID_Usuario, u]))
    const usuarioPorLogeo = new Map((usuarios || []).map(u => [u.Logeo, u]))
    let metodosPago = []
    /* ID del metodo de pago que es efectivo, para habilitar el campo de
       efectivo recibido solo cuando corresponda. */
    let idMetodoEfectivo = null
    let editandoId = null

    /* Apertura abierta en memoria (para mostrarla en el modal) */
    let aperturaAbierta = null

    const modalEl = contenedor.querySelector("#ventas-modal")
    const selCliente = modalEl.querySelector("#ventas-input-cliente")
    const selPedido = modalEl.querySelector("#ventas-input-pedido")
    const inBuscarPedido = modalEl.querySelector("#ventas-buscar-pedido")
    const avisoPedido = modalEl.querySelector("#venta-aviso-pedido")
    const selPago = modalEl.querySelector("#ventas-input-pago")
    const inBuscarCliente = modalEl.querySelector("#ventas-buscar-cliente")
    const listaPedido = modalEl.querySelector("#venta-lista-pedido")
    const avisoSinPedido = modalEl.querySelector("#venta-aviso-sin-pedido")
    const elTotal = modalEl.querySelector("#ventas-total")
    const elSubtotal = modalEl.querySelector("#ventas-subtotal")
    const elIgv = modalEl.querySelector("#ventas-igv")
    const elContador = modalEl.querySelector("#venta-contador-productos")
    const resumenEl = modalEl.querySelector("#venta-resumen")
    const inPagado = modalEl.querySelector("#ventas-input-pagado")
    const divEfectivoEstado = modalEl.querySelector("#venta-efectivo-estado")
    const divEfectivoVuelto = modalEl.querySelector("#venta-efectivo-vuelto")
    const btnGuardar = modalEl.querySelector("#ventas-modal-guardar")
    const btnCancelar = modalEl.querySelector("#ventas-modal-cancelar")
    const btnNuevo = contenedor.querySelector("#ventas-nuevo")

    // Los controles de cierre/guardado quedan conectados antes de cargar datos.
    btnCancelar?.addEventListener("click", cerrarModal)
    btnGuardar?.addEventListener("click", guardar)
    modalEl.addEventListener("click", e => { if (e.target === modalEl) cerrarModal() })
    const onEscape = e => {
        if (e.key !== "Escape") return
        if (!modalEl.hidden) cerrarModal()
        if (!detModalEl?.hidden) {
            detModalEl.hidden = true
            document.body.classList.remove("sin-scroll")
        }
    }
    window.addEventListener("keydown", onEscape)

    btnNuevo?.addEventListener("click", async (e) => {

        await abrirNuevo()
    })
    const btnNuevoCliente = modalEl.querySelector("#ventas-nuevo-cliente")
    btnNuevoCliente?.addEventListener("click", crearClienteRapido)
    const cajaEstado = modalEl.querySelector("#ventas-caja-estado")
    const titulo = modalEl.querySelector("#ventas-modal-titulo")

    /* Documento / cliente por DNI o RUC */
    const radiosTipoDoc = modalEl.querySelectorAll('input[name="ventas-tipo-doc"]')
    const campoDocumento = modalEl.querySelector("#venta-documento-campo")
    const inDocumento = modalEl.querySelector("#ventas-input-documento")
    const btnBuscarDocumento = modalEl.querySelector("#ventas-buscar-documento")
    const avisoDocumento = modalEl.querySelector("#venta-aviso-documento")
    const campoClienteEncontrado = modalEl.querySelector("#venta-cliente-encontrado")
    const clienteNombreEl = modalEl.querySelector("#venta-cliente-nombre")
    const clienteDocEl = modalEl.querySelector("#venta-cliente-doc")
    const clienteIdInput = modalEl.querySelector("#venta-cliente-id")

    /* Aviso HTML debajo del campo de documento para cliente no registrado */
    const avisoAgregarCliente = modalEl.querySelector("#venta-aviso-agregar-cliente")
    const avisoAgregarTitulo = modalEl.querySelector("#venta-aviso-agregar-titulo")
    const avisoAgregarMensaje = modalEl.querySelector("#venta-aviso-agregar-mensaje")
    const btnAgregarCliente = modalEl.querySelector("#venta-btn-agregar-cliente")

    /* Datos del cliente externo (DNI/RUC) pendiente de agregarse a BD */
    let clienteExternoPendiente = null

    /* Pedido seleccionado (con DETALLE_PEDIDO embebido) */
    let pedidoSeleccionado = null

    /* Items del detalle de venta abierto (para el ticket) */
    let itemsDetalleActual = []
    /* Venta del detalle abierto: de aquí salen T_Pagado y Vuelto del ticket */
    let ventaDetalleActual = null

    /* Cliente resuelto por DNI/RUC (se rellena al buscar) */
    let clientePorDocumento = null
    let documentoResuelto = null
    let clienteDePedido = false
    let versionDocumento = 0
    let versionPedido = 0
    let lookupVigente = true
    let creandoCliente = false
    const textoBuscarDocumento = btnBuscarDocumento?.textContent
    const textoAgregarCliente = btnAgregarCliente?.textContent
    const lookupDocumento = createLookupGuard(busy => {
        btnBuscarDocumento.disabled = busy
        btnBuscarDocumento.textContent = busy ? "Buscando..." : textoBuscarDocumento
    })
    const tipoDocumentoActivo = () => [...radiosTipoDoc].find(r => r.checked)?.value

    function limpiarClienteDocumento() {
        versionDocumento++
        lookupDocumento.invalidate()
        clientePorDocumento = null
        documentoResuelto = null
        clienteDePedido = false
        clienteExternoPendiente = null
        clienteIdInput.value = ""
        clienteNombreEl.textContent = ""
        clienteDocEl.textContent = ""
        if (campoClienteEncontrado) campoClienteEncontrado.hidden = true
        if (avisoDocumento) { avisoDocumento.textContent = ""; avisoDocumento.hidden = true }
        if (avisoAgregarCliente) avisoAgregarCliente.hidden = true
    }

    /* Modal de detalle */
    const detModalEl = contenedor.querySelector("#ventas-detalle-modal")
    const detId = detModalEl.querySelector("#det-venta-id")
    const detFecha = detModalEl.querySelector("#det-venta-fecha")
    const detCliente = detModalEl.querySelector("#det-venta-cliente")
    const detCajero = detModalEl.querySelector("#det-venta-cajero")
    const detDocumento = detModalEl.querySelector("#det-venta-documento")
    const detMetodo = detModalEl.querySelector("#det-venta-metodo")
    const detTotal = detModalEl.querySelector("#det-venta-total")
    const detItems = detModalEl.querySelector("#det-venta-items")
    const detSubtotal = detModalEl.querySelector("#det-subtotal")
    const detIgv = detModalEl.querySelector("#det-igv")
    const detTotalLabel = detModalEl.querySelector("#det-total")
    const btnDetCerrar = detModalEl.querySelector("#ventas-detalle-cerrar")

    /* Cajero actual en el modal de nueva venta */
    const elCajeroNombre = modalEl.querySelector("#venta-cajero-nombre")

    /* ---------- catálogos de caja ---------- */

    async function cargarCaja() {
        const [rApertura, rPagos] = await Promise.all([
            cajaService.obtenerAperturaAbierta(),
            cajaService.listarMetodosPago(),
        ])
        if (rApertura.ok && rApertura.data) {
            aperturaAbierta = rApertura.data
            const a = aperturaAbierta
            const caja = unwrapEmbed(a.CAJA)?.N_Caja || "Caja"
            cajaEstado.innerHTML = `
                <span class="venta-caja__estado--activo">${icono("circle-check", { size: 14 })} Turno ${a.Numero_Turno} — ${escaparHTML(caja)}</span>
            `
        } else {
            aperturaAbierta = null
            cajaEstado.innerHTML = `
                <button class="btn btn--primary btn-abrir-caja" type="button" id="ventas-abrir-caja">
                    ${icono("plus", { size: 14 })} Abrir caja
                </button>
                <span class="venta-caja__estado--cerrado">No hay turno aperturado</span>
            `
            const btnAbrir = cajaEstado.querySelector("#ventas-abrir-caja")
            if (btnAbrir) {
                btnAbrir.addEventListener("click", async () => {
                    if (!(await solicitarAperturaCaja())) return
                    await cargarCaja()
                    selPedido.focus()
                })
            }
        }
        if (rPagos.ok) {
            metodosPago = rPagos.data || []
            idMetodoEfectivo = null
            selPago.replaceChildren(
                ...metodosPago.map(m => {
                    const o = document.createElement("option")
                    o.value = m.ID_MetodoPago
                    o.textContent = escaparHTML(m.N_MetodoPago || "Pago")
                    if (String(m.Es_Efectivo) === "1") idMetodoEfectivo = m.ID_MetodoPago
                    return o
                })
            )
            actualizarCampoEfectivo(selPago.value)
        }
    }

    function fechaLegible(iso) {
        return formatearFecha(iso, { dateStyle: "short", timeStyle: "short" }).replace(/, /g, " ")
    }

    /* ---------- efectivo recibido y vuelto ---------- */

    /** Habilita el campo de efectivo recibido solo si el metodo de pago es efectivo. */
    function actualizarCampoEfectivo(idMetodoPago) {
        const esEfectivo = Number(idMetodoPago) === Number(idMetodoEfectivo)
        const campo = modalEl.querySelector("#venta-efectivo-campo")
        if (campo) campo.hidden = !esEfectivo
        if (inPagado) {
            inPagado.disabled = !esEfectivo
            if (!esEfectivo) {
                inPagado.value = ""
                if (divEfectivoEstado) divEfectivoEstado.textContent = ""
                if (divEfectivoVuelto) divEfectivoVuelto.textContent = ""
            }
        }
        if (divEfectivoEstado) divEfectivoEstado.hidden = !esEfectivo
        if (divEfectivoVuelto) divEfectivoVuelto.hidden = !esEfectivo
    }

    /** Calcula y muestra si el efectivo recibido cubre el total y el vuelto. */
    function calcularVuelto() {
        if (!inPagado || !divEfectivoEstado || !divEfectivoVuelto) return
        const esEfectivo = Number(selPago.value) === Number(idMetodoEfectivo)
        if (!esEfectivo || !inPagado.value) {
            divEfectivoEstado.textContent = ""
            divEfectivoVuelto.textContent = ""
            return
        }
        const pagado = Number(inPagado.value) || 0
        const total = Number(elTotal?.textContent?.replace(/[S\/,\s]/g, "") || 0) || 0
        const suficiente = pagado >= total
        const vuelto = suficiente ? pagado - total : 0

        if (suficiente) {
            divEfectivoEstado.textContent = `Efectivo recibido cubre el total`
            divEfectivoEstado.style.color = "var(--state-success)"
            divEfectivoVuelto.textContent = `Vuelto: S/ ${formatearPrecio(vuelto)}`
            divEfectivoVuelto.style.color = "var(--state-success)"
        } else {
            const faltante = total - pagado
            divEfectivoEstado.textContent = `Insuficiente: faltan S/ ${formatearPrecio(faltante)}`
            divEfectivoEstado.style.color = "var(--state-danger)"
            divEfectivoVuelto.textContent = `Vuelto: S/ 0.00`
            divEfectivoVuelto.style.color = "var(--state-danger)"
        }
    }

    /* ---------- tabla de ventas ---------- */

    function nombreClienteDe(venta) {
        const cliente = unwrapEmbed(venta.CLIENTE)
        const idCliente = venta.ID_Cliente ?? cliente?.ID_Cliente

        if (Number(idCliente) === ID_CLIENTE_CONSUMIDOR_FINAL) return "Consumidor Final"

        const persona = unwrapEmbed(cliente?.PERSONA)
        let nombre = [persona?.Nombre, persona?.Ap_Paterno].filter(Boolean).join(" ").trim()
        if (nombre) return nombre

        const empresa = unwrapEmbed(cliente?.EMPRESA)
        if (empresa?.Razon_Social) return empresa.Razon_Social

        // RLS: cajero/mozo pueden no ver CLIENTE embebido. Resolver desde la
        // lista local de clientes y mostrar "ID - Nombre Apellido".
        if (idCliente != null) {
            const c = clientes.find(cl => Number(cl.ID_Cliente) === Number(idCliente))
            if (c) {
                const p = unwrapEmbed(c.PERSONA)
                const nom = p ? [p.Nombre, p.Ap_Paterno].filter(Boolean).join(" ").trim() : ""
                if (nom) return `${idCliente} - ${nom}`
                const e = unwrapEmbed(c.EMPRESA)
                if (e?.Razon_Social) return `${idCliente} - ${e.Razon_Social}`
            }
            return `Cliente #${idCliente}`
        }
        return "Consumidor Final"
    }

    function metodoPagoDe(venta) {
        const pago = unwrapEmbed(venta.PAGO_VENTA)
        return unwrapEmbed(pago?.METODO_PAGO)?.N_MetodoPago || "-"
    }

    function tipoDocumentoDe(venta) {
        const tipo = String(venta.TipoDocumento || "").trim()
        if (!tipo) return "-"
        return TIPO_DOCUMENTO[tipo.padStart(2, "0")] || tipo
    }

    function pintarTabla() {
        if (cargandoVentas) {
            tbodyEl.innerHTML = Array(3).fill(`<tr>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--texto skeleton--corto"></span></td>
                <td><span class="skeleton skeleton--icono"></span></td>
                <td><span class="skeleton skeleton--icono"></span></td>
            </tr>`).join("")
            return
        }
        if (!ventasR.ok) {
            tbodyEl.innerHTML = `<tr class="fila-vacia"><td colspan="8">Error al cargar ventas: ${escaparHTML(ventasR.error?.message || ventasR.error?.details || "error desconocido")}</td></tr>`
            return
        }
        if (!ventas.length) {
            tbodyEl.innerHTML = '<tr class="fila-vacia"><td colspan="8">No hay ventas. Registra la primera.</td></tr>'
            return
        }

        tbodyEl.innerHTML = ventas.map(v => {
            const apertura = unwrapEmbed(v.APERTURA_CAJA)
            const cajaNombre = unwrapEmbed(apertura?.CAJA)?.N_Caja || ""
            const cajaTexto = apertura
                ? `Turno ${escaparHTML(String(apertura.Numero_Turno ?? "—"))}${cajaNombre ? ` / ${escaparHTML(cajaNombre)}` : ""}`
                : "—"
            return `
                <tr data-id="${v.ID_Venta}">
                    <td>#${v.ID_Venta}</td>
                    <td>${escaparHTML(fechaLegible(v.F_Venta))}</td>
                    <td>${escaparHTML(nombreClienteDe(v))}</td>
                    <td>${cajaTexto}</td>
                    <td>S/ ${formatearPrecio(v.Total || 0)}</td>
                    <td>${escaparHTML(ESTADO_VENTA[v.Situacion] || v.Situacion || "-")}</td>
                    <td>
                        <button class="btn-icono" type="button" data-accion="ver" data-id="${v.ID_Venta}" title="Ver detalle" aria-label="Ver venta ${v.ID_Venta}">${icono("eye", { size: 16 })}</button>
                    </td>
                    <td>
                        <button class="btn-icono btn-icono--peligro" type="button" data-accion="anular" data-id="${v.ID_Venta}" title="Anular" aria-label="Anular venta ${v.ID_Venta}">${icono("trash-2", { size: 16 })}</button>
                    </td>
                </tr>
            `
        }).join("")
    }

    /* ---------- detalle del pedido a facturar (solo lectura) ---------- */

    function actualizarResumen(subTotal = 0, igv = 0, total = 0) {
        if (elSubtotal) elSubtotal.textContent = `S/ ${formatearPrecio(subTotal)}`
        if (elIgv) elIgv.textContent = `S/ ${formatearPrecio(igv)}`
        if (elTotal) elTotal.textContent = `S/ ${formatearPrecio(total)}`
    }

    function renderizarDetallePedido(pedido) {
        listaPedido.replaceChildren()
        const lineas = Array.isArray(pedido?.DETALLE_PEDIDO) ? pedido.DETALLE_PEDIDO : []
        const totalUnidades = lineas.reduce((sum, d) => sum + Number(d.Cantidad || 0), 0)

        if (elContador) {
            elContador.textContent = String(totalUnidades)
            elContador.title = `${totalUnidades} ${totalUnidades === 1 ? "producto" : "productos"}`
        }
        if (resumenEl) resumenEl.hidden = !lineas.length

        if (!lineas.length) {
            avisoSinPedido.hidden = false
            avisoSinPedido.textContent = "El pedido seleccionado no tiene productos."
            actualizarResumen()
            return { subTotal: 0, igv: 0, total: 0 }
        }

        avisoSinPedido.hidden = true

        let subTotal = 0
        for (const d of lineas) {
            const cantidad = Number(d.Cantidad || 0)
            const precio = Number(d.Precio || 0)
            const subtotal = d.Sub_Total != null ? Number(d.Sub_Total) : cantidad * precio
            subTotal += subtotal
            const producto = unwrapEmbed(d.PRODUCTO) || {}
            const nombre = escaparHTML(producto.N_Producto || `Producto ${d.ID_Producto}`)

            const fila = document.createElement("div")
            fila.className = "venta-lista-pedido__fila"
            fila.innerHTML = `
                <span class="venta-lista-pedido__cantidad">×${cantidad}</span>
                <span class="venta-lista-pedido__nombre">${nombre}</span>
                <span class="venta-lista-pedido__precio">S/ ${formatearPrecio(precio)}</span>
                <span class="venta-lista-pedido__subtotal">S/ ${formatearPrecio(subtotal)}</span>
            `
            listaPedido.appendChild(fila)
        }

        const totales = calcularIGVyTotal(subTotal)
        actualizarResumen(totales.subTotal, totales.igv, totales.total)
        return totales
    }

    async function seleccionarPedido(idPedido) {
        const version = ++versionPedido
        if (clienteDePedido && inDocumento.value === documentoResuelto) {
            limpiarClienteDocumento()
            inDocumento.value = ""
        }
        const docVersion = versionDocumento
        if (!idPedido) {
            pedidoSeleccionado = null
            listaPedido.replaceChildren()
            avisoSinPedido.hidden = false
            avisoSinPedido.textContent = "Selecciona un pedido para ver sus productos."
            if (elContador) {
                elContador.textContent = "0"
                elContador.title = "0 productos"
            }
            if (resumenEl) resumenEl.hidden = true
            actualizarResumen()
            return
        }

        listaPedido.replaceChildren()
        avisoSinPedido.hidden = false
        avisoSinPedido.textContent = "Cargando productos del pedido…"
        /* Pedido y detalle se consultan directamente, sin depender de mapas en memoria. */
        const { data: pedido, error } = await supabase
            .from("PEDIDO")
            .select(`
                ID_Pedido,
                ID_Cliente,
                Total,
                Situacion,
                CLIENTE ( ID_Cliente, PERSONA ( Nombre, Ap_Paterno ) ),
                DETALLE_PEDIDO (
                    ID_DetallePedido,
                    ID_Producto,
                    Cantidad,
                    Precio,
                    Sub_Total,
                    PRODUCTO ( N_Producto )
                )
            `)
            .eq("ID_Pedido", Number(idPedido))
            .single()

        if (!lookupVigente || version !== versionPedido) return
        if (error || !pedido) {
            console.error("Error cargando detalle del pedido:", error)
            notifyError("No se pudo cargar el detalle del pedido: " + (error?.message || "error desconocido"))
            listaPedido.replaceChildren()
            avisoSinPedido.hidden = false
            avisoSinPedido.textContent = "No se pudo cargar el detalle del pedido."
            if (elContador) {
                elContador.textContent = "0"
                elContador.title = "0 productos"
            }
            if (resumenEl) resumenEl.hidden = true
            actualizarResumen()
            return
        }

        pedidoSeleccionado = pedido

        /* Si el embed DETALLE_PEDIDO no trajo datos (posible RLS sobre la tabla
           intermedia), hacer una consulta separada a DETALLE_PEDIDO por ID_Pedido. */
        const { data: detallesRaw, error: errDetalles } = await supabase
            .from("DETALLE_PEDIDO")
            .select(`
                    ID_DetallePedido,
                    ID_Producto,
                    Cantidad,
                    Precio,
                    Sub_Total,
                    PRODUCTO ( N_Producto )
            `)
            .eq("ID_Pedido", Number(idPedido))
            .eq("ESTADO", "1")
            .neq("Situacion", "X")
        if (!lookupVigente || version !== versionPedido) return
        if (errDetalles) {
            pedidoSeleccionado = null
            avisoSinPedido.hidden = false
            avisoSinPedido.textContent = `No se pudieron cargar los productos: ${errDetalles.message || "error de permisos/RLS"}`
            notifyError(avisoSinPedido.textContent)
            return
        }
        /* DETALLE_PEDIDO es uno-a-muchos: NO usar unwrapEmbed (que solo devuelve
           el primer elemento). Asignar el array completo de detalles. */
        const detalles = Array.isArray(detallesRaw) ? detallesRaw : (detallesRaw ? [detallesRaw] : [])
        pedido.DETALLE_PEDIDO = detalles

        renderizarDetallePedido(pedido)

        /* Selecciona por defecto el cliente que ya trae el pedido.
           Se puede cambiar libremente después desde el select de clientes. */
        if (pedido.ID_Cliente && selCliente) {
            const idClienteStr = String(pedido.ID_Cliente);
            const opcionExiste = [...selCliente.options].some(o => String(o.value) === idClienteStr);
            if (opcionExiste) {
                selCliente.value = idClienteStr;
                selCliente.dispatchEvent(new Event('change'));
            } else {
                console.warn("Cliente del pedido no está en la lista:", pedido.ID_Cliente);
            }
        }

        // Si es boleta con DNI o factura y hay un pedido seleccionado, buscar el cliente automáticamente
        if (docVersion === versionDocumento && inDocumento.value === "") buscarYMostrarClientePorPedido(pedido)
    }

    /* Mapa ID_Pedido -> objeto pedido (con DETALLE_PEDIDO embebido).
       Se mantiene solo para pintar el select de pedidos; seleccionarPedido ya
       no depende de él. */
    const pedidosPorId = new Map()
    /* Lista completa de pedidos pendientes; el select se repinta filtrado */
    let pedidosPendientes = []

    /* ---------- modal ---------- */

    async function abrirNuevo() {
        versionPedido++
        limpiarClienteDocumento()
        editandoId = null
        titulo.textContent = "Nueva venta"
        selCliente.value = ""
        inBuscarCliente.value = ""
        for (const opt of selCliente.options) opt.hidden = false
        const tipoDocBoleta = modalEl.querySelector('input[name="ventas-tipo-doc"][value="simple"]')
        if (tipoDocBoleta) tipoDocBoleta.checked = true
        selPago.value = ""
        inPagado.value = ""
        actualizarCampoEfectivo(selPago.value)
        if (inBuscarPedido) inBuscarPedido.value = ""
        selPedido.value = ""
        pedidoSeleccionado = null
        listaPedido.replaceChildren()
        avisoSinPedido.hidden = false
        avisoSinPedido.textContent = "Selecciona un pedido para ver sus productos."
        if (elContador) {
            elContador.textContent = "0"
            elContador.title = "0 productos"
        }
        if (resumenEl) resumenEl.hidden = true
        actualizarResumen()

        try {
            await cargarPedidosPendientes()
        } catch (error) {
            console.warn("No se pudieron cargar los pedidos pendientes:", error)
            if (avisoPedido) {
                avisoPedido.hidden = false
                avisoPedido.textContent = `No se pudieron cargar pedidos: ${error.message || "error de permisos/RLS"}`
            }
            selPedido.disabled = true
        }

        try {
            const { data, error } = await supabase.from("CLIENTE").select("ID_Cliente, Tipo_Cliente, PERSONA ( Nombre, Ap_Paterno, N_Documento ), EMPRESA ( Razon_Social, RUC )").order("ID_Cliente")
            if (error) throw error
            clientes = data || []
            poblarClientes(selCliente, clientes)
        } catch (error) {
            console.error("Error cargando clientes para venta:", error)
            selCliente.replaceChildren(new Option("No se pudieron cargar clientes", ""))
            notifyError(`No se pudieron cargar los clientes${error.message ? `: ${error.message}` : " (verifica permisos/RLS)"}`)
        }

        // Cargar turno de caja cada vez que se abre el modal
        try {
            await cargarCaja()
        } catch (error) {
            console.warn("No se pudo cargar la caja al abrir el modal:", error)
        }

        cambiarTipoDocumento()

        // Mostrar nombre del cajero/usuario actual en el modal
        if (elCajeroNombre) {
            const logeoActual = sesion.ok ? (sesion.data?.Logeo || sesion.data?.email) : null
            const usuarioActual = usuarios?.find(u => u.Logeo === logeoActual)
            elCajeroNombre.textContent = usuarioActual ? nombreUsuario(usuarioActual) : (logeoActual || "—")
        }

        // Si venimos de "Guardar y procesar venta" desde Pedidos, preseleccionar ese pedido
        const idPedidoPreseleccionado = sessionStorage.getItem("rodilla:pedido_para_venta")
        if (idPedidoPreseleccionado) {
            sessionStorage.removeItem("rodilla:pedido_para_venta")
            if (inBuscarPedido) inBuscarPedido.value = ""
            // pintarOpcionesPedidos (dentro de cargarPedidosPendientes) ya restaura el
            // valor si el pedido sigue en la lista filtrada; ahora aseguramos el detalle.
            selPedido.value = idPedidoPreseleccionado
            try { await seleccionarPedido(idPedidoPreseleccionado) }
            catch (error) {
                console.error("Error precargando pedido:", error)
                avisoSinPedido.hidden = false
                avisoSinPedido.textContent = `No se pudo cargar el pedido: ${error.message || "error desconocido"}`
            }
            // Asegurar que el select muestre el pedido preseleccionado visualmente
            // (después de que cargarPedidosPendientes pobló las opciones)
            selPedido.value = idPedidoPreseleccionado
        }

        modalEl.hidden = false

        document.body.classList.add("sin-scroll")
        selPedido.focus()
    }

    /* Texto de una opción del select: ID, fecha, cliente y total. */
    function textoPedido(p) {
        const clienteObj = unwrapEmbed(p.CLIENTE)
        const personaObj = unwrapEmbed(clienteObj?.PERSONA)
        const nomCliente = personaObj
            ? `${personaObj.Nombre || ""} ${personaObj.Ap_Paterno || ""}`.trim()
            : (clienteObj?.ID_Cliente
                ? `Cliente #${clienteObj.ID_Cliente}`
                : `Cliente #${p.ID_Cliente}`)
        const fecha = formatearFecha(p.F_Pedido, { dateStyle: "short", timeStyle: "short" })
        const total = `S/ ${formatearPrecio(p.Total || 0)}`
        return `#${p.ID_Pedido} · ${fecha} · ${nomCliente} · ${total}`
    }

    /* Repinta el select aplicando el filtro del buscador. Se reconstruye en
       vez de usar option.hidden: así el filtrado funciona igual en todos los
       navegadores y el texto se puede buscar por ID, fecha, cliente o total. */
    function pintarOpcionesPedidos() {
        const q = (inBuscarPedido?.value || "").trim().toLowerCase()
        const seleccionado = selPedido.value

        selPedido.replaceChildren()

        if (!pedidosPendientes.length) {
            const o = document.createElement("option")
            o.value = ""
            o.disabled = true
            o.textContent = "No hay pedidos pendientes"
            selPedido.appendChild(o)
            selPedido.disabled = true
            if (avisoPedido) avisoPedido.hidden = false
            btnGuardar.disabled = true
            return
        }

        selPedido.disabled = false
        if (avisoPedido) avisoPedido.hidden = true
        btnGuardar.disabled = false

        const filtrados = q
            ? pedidosPendientes.filter(p => textoPedido(p).toLowerCase().includes(q))
            : pedidosPendientes

        const optVacio = document.createElement("option")
        optVacio.value = ""
        optVacio.textContent = filtrados.length ? "Selecciona un pedido" : "Sin resultados"
        selPedido.appendChild(optVacio)

        for (const p of filtrados) {
            const o = document.createElement("option")
            o.value = p.ID_Pedido
            o.textContent = textoPedido(p)
            selPedido.appendChild(o)
        }

        // Si el pedido seleccionado sigue visible, se conserva; si el filtro
        // lo oculta, se limpia también el detalle para no facturar a ciegas.
        if (seleccionado && filtrados.some(p => String(p.ID_Pedido) === String(seleccionado))) {
            selPedido.value = seleccionado
        } else {
            selPedido.value = ""
            if (seleccionado) seleccionarPedido("")
        }
    }

    async function cargarPedidosPendientes() {
        const { data, error } = await supabase.from("PEDIDO").select(`ID_Pedido, ID_Cliente, Situacion, F_Pedido, Total, CLIENTE ( ID_Cliente, PERSONA ( Nombre, Ap_Paterno ) )`).eq("ESTADO", "1").in("Situacion", ["P", "A"]).order("F_Pedido", { ascending: false })
        if (error) throw error

        /* Segunda barrera contra pedidos ya facturados. Si el rol no puede leer
           VENTA (RLS), no debe tumbar el selector: Situacion 'F' ya los excluye. */
        const { data: ventasFacturadas, error: errorVentas } = await supabase.from("VENTA").select("ID_Pedido").not("ID_Pedido", "is", null)
        if (errorVentas) {
            console.warn("No se pudo leer VENTA para excluir facturados:", errorVentas)
        }
        const facturados = new Set((errorVentas ? [] : ventasFacturadas || []).map(v => Number(v.ID_Pedido)))
        pedidosPendientes = (data || []).filter(p => !facturados.has(Number(p.ID_Pedido)))
        pedidosPorId.clear()
        for (const p of pedidosPendientes) pedidosPorId.set(Number(p.ID_Pedido), p)

        pintarOpcionesPedidos()
    }

    /* ---------- tiempo real: suscribirse a cambios en PEDIDO para actualizar select ---------- */
    let unsubscribePedidosRealtime = null

    function aplicarCambioPedidoVentas({ eventType, new: nuevo, old: anterior }) {
        // Solo nos interesan pedidos en Situacion 'P' o 'A' (pendientes/aprobados)
        const esPendiente = (p) => p && (p.Situacion === "P" || p.Situacion === "A")
        let cambiado = false

        if (eventType === "INSERT" && nuevo && esPendiente(nuevo)) {
            // Evitar duplicados
            if (!pedidosPendientes.some(p => String(p.ID_Pedido) === String(nuevo.ID_Pedido))) {
                pedidosPendientes.unshift(nuevo)
                pedidosPorId.set(Number(nuevo.ID_Pedido), nuevo)
                cambiado = true
            }
        } else if (eventType === "UPDATE" && nuevo) {
            const idx = pedidosPendientes.findIndex(p => String(p.ID_Pedido) === String(nuevo.ID_Pedido))
            const eraPendiente = idx >= 0
            const ahoraPendiente = esPendiente(nuevo)

            if (eraPendiente && ahoraPendiente) {
                // Sigue siendo pendiente: actualizar
                pedidosPendientes[idx] = nuevo
                pedidosPorId.set(Number(nuevo.ID_Pedido), nuevo)
                cambiado = true
            } else if (eraPendiente && !ahoraPendiente) {
                // Cambió a facturado/anulado: quitar de pendientes
                pedidosPendientes.splice(idx, 1)
                pedidosPorId.delete(Number(nuevo.ID_Pedido))
                cambiado = true
            } else if (!eraPendiente && ahoraPendiente) {
                // Era facturado y volvió a pendiente (raro): agregar
                pedidosPendientes.unshift(nuevo)
                pedidosPorId.set(Number(nuevo.ID_Pedido), nuevo)
                cambiado = true
            }
            // Si no era ni es pendiente, ignorar
        } else if (eventType === "DELETE" && anterior) {
            const idx = pedidosPendientes.findIndex(p => String(p.ID_Pedido) === String(anterior.ID_Pedido))
            if (idx >= 0) {
                pedidosPendientes.splice(idx, 1)
                pedidosPorId.delete(Number(anterior.ID_Pedido))
                cambiado = true
            }
        }

        if (cambiado) {
            pintarOpcionesPedidos()
        }
    }

    // Suscribirse al cargar la vista (no esperar a abrir modal)
    unsubscribePedidosRealtime = realtimeManager.subscribe({
        table: "PEDIDO",
        filter: null,
        events: ["INSERT", "UPDATE", "DELETE"],
        onChange: aplicarCambioPedidoVentas
    })

    /* ---------- tipo de documento y búsqueda por DNI/RUC ---------- */

    function cambiarTipoDocumento() {
        const tipo = tipoDocumentoActivo()
        const esConDocumento = tipo === "dni" || tipo === "ruc"
        const esSimple = tipo === "simple"

        if (campoDocumento) campoDocumento.hidden = !esConDocumento
        limpiarClienteDocumento()
        inDocumento.value = ""

        // Aviso informativo de Consumidor Final (solo boleta simple)
        const avisoCF = document.getElementById("venta-aviso-consumidor-final")
        if (avisoCF) avisoCF.hidden = !esSimple

        // Si es boleta simple, limpiar cliente del select también
        if (esSimple) {
            selCliente.value = ""
        }

        // Si se selecciona boleta con DNI o factura y hay un pedido seleccionado,
        // buscar automáticamente el cliente del pedido
        if (esConDocumento && pedidoSeleccionado) {
            buscarYMostrarClientePorPedido(pedidoSeleccionado)
        }
    }

    function buscarYMostrarClientePorPedido(pedido) {
        const tipo = tipoDocumentoActivo()
        if (!pedido || (tipo !== "dni" && tipo !== "ruc")) return

        const idCliente = pedido.ID_Cliente
        const clienteObj = unwrapEmbed(pedido.CLIENTE)

        // Si el embed trae el cliente, usarlo directamente; si no, buscarlo en
        // la colección local ya cargada por ID_Cliente sin consultar a Supabase.
        let cliente = clienteObj && clienteObj.ID_Cliente == idCliente ? clienteObj : null
        if (!cliente) {
            cliente = clientes.find(c => c.ID_Cliente === idCliente)
        }

        if (!cliente) {
            notifyWarning("El cliente no existe en la base de datos")
            return
        }

        // Determinar el documento y tipo según sea persona o empresa
        const persona = unwrapEmbed(cliente.PERSONA)
        const empresa = unwrapEmbed(cliente.EMPRESA)

        let documento = ""
        let tipoDoc = ""

        if (persona) {
            documento = persona.N_Documento || ""
            tipoDoc = "dni"
        } else if (empresa) {
            documento = empresa.RUC || ""
            tipoDoc = "ruc"
        }

        documento = exactDocument(documento, tipo === "ruc" ? 11 : 8)
        if (!documento || tipoDoc !== tipo) return

        inDocumento.value = documento
        documentoResuelto = documento
        clienteDePedido = true
        clientePorDocumento = cliente
        clienteIdInput.value = idCliente
        clienteNombreEl.textContent = tipoDoc === "ruc"
            ? (unwrapEmbed(cliente.EMPRESA)?.Razon_Social || "")
            : `${unwrapEmbed(cliente.PERSONA)?.Nombre || ""} ${unwrapEmbed(cliente.PERSONA)?.Ap_Paterno || ""}`.trim()
        clienteDocEl.textContent = `${tipoDoc === "ruc" ? "RUC" : "DNI"}: ${documento}`
        if (avisoDocumento) {
            avisoDocumento.textContent = "Cliente encontrado en la base de datos"
            avisoDocumento.style.color = "var(--state-success)"
            avisoDocumento.hidden = false
        }
        if (campoClienteEncontrado) campoClienteEncontrado.hidden = false
    }

    function mostrarAgregarCliente(doc, data, esRUC, motivo) {
        const nombre = esRUC
            ? data.razonSocial || data.nombreComercial || ""
            : `${data.nombres || ""} ${data.apellidoPaterno || ""} ${data.apellidoMaterno || ""}`.trim()
        clienteExternoPendiente = { doc, data, tipo: esRUC ? "ruc" : "dni" }
        if (btnAgregarCliente) {
            btnAgregarCliente.hidden = false
            btnAgregarCliente.textContent = textoAgregarCliente
        }
        if (avisoAgregarTitulo) avisoAgregarTitulo.textContent = "Cliente no registrado en la base de datos"
        if (avisoAgregarMensaje) {
            avisoAgregarMensaje.innerHTML = `
                Se encontró: <strong>${escaparHTML(nombre)}</strong> (${esRUC ? "RUC" : "DNI"}: ${doc}).<br>
                ${motivo || "Usa «Agregar cliente» para registrarlo antes de continuar."}
            `
        }
        if (avisoAgregarCliente) avisoAgregarCliente.hidden = false
        if (avisoDocumento) avisoDocumento.hidden = true
        if (campoClienteEncontrado) campoClienteEncontrado.hidden = true
    }

    /* El proveedor no encontró el documento: permitir completarlo a mano. */
    function mostrarAgregarClienteManual(doc, esRUC) {
        clienteExternoPendiente = { doc, data: {}, tipo: esRUC ? "ruc" : "dni" }
        if (btnAgregarCliente) {
            btnAgregarCliente.hidden = false
            btnAgregarCliente.textContent = textoAgregarCliente
        }
        if (avisoAgregarTitulo) avisoAgregarTitulo.textContent = "Documento no encontrado"
        if (avisoAgregarMensaje) {
            const campo = (id, label, extra = "") => `
                <label style="display:block; margin-top:var(--space-xs);">${label}
                    <input class="input input--sm" type="text" id="${id}" ${extra}>
                </label>`
            avisoAgregarMensaje.innerHTML = `
                No se encontró información para el ${esRUC ? "RUC" : "DNI"} <strong>${escaparHTML(doc)}</strong>.
                Completa los datos y usa «Agregar cliente».
                ${esRUC
                    ? campo("venta-manual-razon", "Razón social *")
                    : campo("venta-manual-nombre", "Nombres *") + campo("venta-manual-apellido", "Apellido paterno *")}
            `
        }
        if (avisoAgregarCliente) avisoAgregarCliente.hidden = false
        if (avisoDocumento) avisoDocumento.hidden = true
        if (campoClienteEncontrado) campoClienteEncontrado.hidden = true
    }

    async function buscarDocumento() {
        if (!lookupVigente || modalEl.hidden || btnBuscarDocumento.disabled || creandoCliente) return
        const tipo = tipoDocumentoActivo()
        if (tipo !== "dni" && tipo !== "ruc") return
        const esRUC = tipo === "ruc"
        const doc = exactDocument(inDocumento.value, esRUC ? 11 : 8)
        if (!doc) return notifyWarning(esRUC ? "El RUC debe tener 11 dígitos" : "El DNI debe tener 8 dígitos")
        limpiarClienteDocumento()
        const request = lookupDocumento.start(() => !modalEl.hidden && tipoDocumentoActivo() === tipo && inDocumento.value === doc)
        if (!request) return

        try {
            let clienteEncontrado
            const resultado = await withLookupDeadline(async signal => {
                const consulta = await (esRUC ? rucService.consultarRUC : dniService.consultarDNI)(doc, signal)
                if (!consulta.ok || !consulta.data.yaExiste) return consulta
                const embed = esRUC ? "EMPRESA!inner(RUC, Razon_Social)" : "PERSONA!inner(N_Documento, Nombre, Ap_Paterno)"
                const cliente = await readLookupRow(() => supabase.from("CLIENTE").select(`ID_Cliente, Tipo_Cliente, ${embed}`)
                    .eq("ESTADO", "1").eq(esRUC ? "EMPRESA.RUC" : "PERSONA.N_Documento", doc), signal)
                if (!cliente.ok) return cliente
                clienteEncontrado = cliente.data
                if (clienteEncontrado) {
                    const identidad = esRUC ? unwrapEmbed(clienteEncontrado.EMPRESA)?.RUC : unwrapEmbed(clienteEncontrado.PERSONA)?.N_Documento
                    if (exactDocument(identidad, esRUC ? 11 : 8) !== doc) return lookupFailure("INVALID_RESPONSE")
                }
                return consulta
            })
            if (!request.current()) return

            if (!resultado.ok) {
                // Proveedor caído/sin token o documento no encontrado: el alta
                // manual sigue siendo válida para no bloquear la venta.
                const codigo = resultado.error?.code
                if (codigo !== "AUTH_REQUIRED" && codigo !== "FORBIDDEN") {
                    mostrarAgregarClienteManual(doc, esRUC)
                    notifyWarning(resultado.error?.message || "No se encontró el documento. Completa los datos para registrarlo.")
                    return
                }
                if (avisoDocumento) {
                    avisoDocumento.textContent = resultado.error?.message || "No se encontró el documento"
                    avisoDocumento.style.color = "var(--state-danger)"
                    avisoDocumento.hidden = false
                }
                notifyError(resultado.error?.message || "No se encontró el documento")
                return
            }

            const data = resultado.data

            if (data.yaExiste) {
                if (!clienteEncontrado) {
                    mostrarAgregarCliente(doc, data, esRUC, "El documento ya está registrado. Usa «Agregar cliente» para vincularlo.")
                    return
                }
                clientePorDocumento = clienteEncontrado
                documentoResuelto = doc
                clienteIdInput.value = clienteEncontrado.ID_Cliente
                const persona = unwrapEmbed(clienteEncontrado.PERSONA)
                const empresa = unwrapEmbed(clienteEncontrado.EMPRESA)
                const nombre = esRUC
                    ? (empresa?.Razon_Social || "Empresa")
                    : `${persona?.Nombre || ""} ${persona?.Ap_Paterno || ""}`.trim()
                clienteNombreEl.textContent = `${nombre} (${esRUC ? "RUC" : "DNI"}: ${doc})`
                clienteDocEl.textContent = ""
                if (avisoDocumento) {
                    avisoDocumento.textContent = "Cliente encontrado en la base de datos"
                    avisoDocumento.style.color = "var(--state-success)"
                    avisoDocumento.hidden = false
                }
                if (campoClienteEncontrado) campoClienteEncontrado.hidden = false
                notifySuccess("Cliente encontrado")
                if (avisoAgregarCliente) avisoAgregarCliente.hidden = true
            } else {
                // No existe en BD: ofrecer alta tanto para DNI como para RUC.
                mostrarAgregarCliente(doc, data, esRUC)
                return
            }
        } catch {
            if (request.current()) notifyError("Error al consultar el documento")
        } finally {
            request.finish()
        }
    }

    function cerrarModal() {
        versionPedido++
        limpiarClienteDocumento()
        modalEl.hidden = true
        editandoId = null
        modalEl.querySelector("form")?.reset()
        inBuscarPedido && (inBuscarPedido.value = "")
        inBuscarCliente && (inBuscarCliente.value = "")
        selPedido.value = ""
        selCliente.value = ""
        pedidoSeleccionado = null
        clientePorDocumento = null
        clienteExternoPendiente = null
        listaPedido.replaceChildren()
        avisoSinPedido.hidden = false
        avisoSinPedido.textContent = "Selecciona un pedido para ver sus productos."
        if (resumenEl) resumenEl.hidden = true
        actualizarResumen()
        inPagado.value = ""
        if (btnGuardar) btnGuardar.disabled = false
        document.body.classList.remove("sin-scroll")
    }

    async function guardar() {
        if (!aperturaAbierta || !aperturaAbierta.ID_AperturaCaja) {
            // Sin turno: abrir uno y dejar que el usuario vuelva a pulsar
            // Registrar. No se continúa el cobro si cancela o falla.
            if (await solicitarAperturaCaja()) await cargarCaja()
            return
        }
        const idApertura = Number(aperturaAbierta.ID_AperturaCaja)
        const idPago = Number(selPago.value)
        const idPedido = Number(selPedido.value) || null
        const tipoDocRaw = modalEl.querySelector('input[name="ventas-tipo-doc"]:checked').value
        const tipoDoc = tipoDocRaw === "ruc" ? "Factura" : "Boleta"

        if (!idPago) return notifyWarning("Selecciona un método de pago")
        if (!idPedido) return notifyWarning("Selecciona un pedido")
        if (!pedidoSeleccionado || !pedidoSeleccionado.DETALLE_PEDIDO?.length) {
            return notifyWarning("El pedido seleccionado no tiene productos para facturar")
        }

        /* Resolver ID_Cliente según tipo de documento */
        let idCliente = null
        if (tipoDocRaw === "dni" || tipoDocRaw === "ruc") {
            if (!clientePorDocumento || documentoResuelto !== inDocumento.value) {
                return notifyWarning("Busca y selecciona un cliente por DNI/RUC antes de continuar")
            }
            idCliente = clientePorDocumento.ID_Cliente
        } else if (tipoDocRaw === "simple") {
            idCliente = ID_CLIENTE_CONSUMIDOR_FINAL
        }

        /* Los productos vienen del pedido seleccionado (solo lectura).
           facturar_venta lee DETALLE_PEDIDO del pedido. */
        const productosVenta = (pedidoSeleccionado.DETALLE_PEDIDO || []).map(d => ({
            ID_Producto: Number(d.ID_Producto),
            Cantidad: Number(d.Cantidad || 0),
            Precio: Number(d.Precio || 0)
        }))

        const totals = renderizarDetallePedido(pedidoSeleccionado) || { total: 0 } // recalcula el total mostrado
        const esEfectivo = Number(idPago) === Number(idMetodoEfectivo)
        const tPagado = esEfectivo ? (Number(inPagado.value) || 0) : (totals.total || 0)

        if (esEfectivo && tPagado < totals.total) {
            return notifyWarning(`El efectivo recibido (S/ ${formatearPrecio(tPagado)}) es insuficiente para el total (S/ ${formatearPrecio(totals.total)}).`)
        }

        const datos = {
            ID_Cliente: idCliente,
            ID_AperturaCaja: idApertura,
            ID_Pedido: idPedido,
            Total: totals.total,
            TipoDocumento: tipoDoc,
            ID_MetodoPago: idPago,
            Es_Efectivo: esEfectivo ? '1' : '0',
            T_Pagado: tPagado,
            Monto_Recibido: tPagado,
            USUCRE: usucre,
            productos: productosVenta
        }

        btnGuardar.disabled = true
        btnGuardar.textContent = "Registrando…"

        /* Reservar la ventana del ticket dentro del gesto de usuario: si se abre
           despues del primer await, el navegador la bloquea. */
        const winTicket = window.open("", "_blank")

        let resultado
        try {
            resultado = await VentaAdapter.crear(datos)
        } catch (error) {
            resultado = { ok: false, error }
        } finally {
            btnGuardar.disabled = false
            btnGuardar.textContent = "Registrar venta"
        }

        if (!resultado.ok) {
            if (winTicket) winTicket.close()
            console.error("Error al crear venta:", resultado.error)
            return notifyError(resultado.error?.message || "No se pudo registrar la venta")
        }

        notifySuccess("Venta registrada")
        cerrarModal()
        await recargar()
        await cargarCaja()
        // Generar el ticket térmico en la ventana ya reservada.
        if (resultado.data?.ID_Venta) {
            try {
                await verDetalle(resultado.data.ID_Venta)
                await generarYAbrirTicketTermico(winTicket)
            } catch (error) {
                if (winTicket) winTicket.close()
                console.error("Error al generar ticket térmico:", error)
                notifyError("No se pudo generar el ticket térmico")
            }
        } else if (winTicket) {
            winTicket.close()
        }
    }

    async function anularVenta(id) {
        const venta = ventas.find(v => v.ID_Venta === id)
        if (!venta) return

        const confirmacion = new (await import("../../components/Modal.js")).Modal({
            title: "Anular venta",
            body: `<p>Se anulara la venta <strong>#${venta.ID_Venta}</strong> (Total S/ ${formatearPrecio(venta.Total || 0)}).</p>
                   <p class="modal-nota modal-nota--peligro">El anulado no se puede deshacer. El stock devuelto se gestiona aparte.</p>`,
            actions: [
                { label: "Cancelar", className: "btn btn--ghost" },
                {
                    label: "Anular",
                    className: "btn btn--danger",
                    onClick: async (modal, boton) => {
                        boton.disabled = true
                        const motivo = prompt("Motivo de la anulación:")
                        const resultado = await ventaService.anularVenta(id, motivo || null)
                        boton.disabled = false
                        modal.close()
                        if (!resultado.ok) {
                            console.error("Error al anular venta:", resultado.error)
                            return notifyError("No se pudo anular la venta")
                        }
                        notifySuccess("Venta anulada")
                        await recargar()
                    }
                }
            ]
        })
        confirmacion.open()
    }

    async function verDetalle(idVenta) {
        const resultado = await ventaService.obtenerDetalleVenta(idVenta)
        if (!resultado.ok) {
            console.error("Error al obtener detalle:", resultado.error)
            return notifyError("No se pudo cargar el detalle de la venta")
        }
        const itemsDet = resultado.data || []

        const venta = ventas.find(v => v.ID_Venta === idVenta)
        if (!venta) return

        const nombreCliente = nombreClienteDe(venta)

        const fecha = fechaLegible(venta.F_Venta)
        const total = Number(venta.Total || 0)
        const subTotal = Number(venta.Sub_Total || 0)
        const igv = Number(venta.IGV || 0)

        detId.textContent = `#${venta.ID_Venta}`
        detFecha.textContent = fecha
        detCliente.textContent = nombreCliente
        if (detCajero) {
            const usuarioVenta = venta.USUARIO?.[0]
            detCajero.textContent = usuarioVenta ? nombreUsuario(usuarioVenta) : (venta.ID_Usuario ? `Usuario #${venta.ID_Usuario}` : "—")
        }
        if (detDocumento) detDocumento.textContent = tipoDocumentoDe(venta)
        if (detMetodo) detMetodo.textContent = metodoPagoDe(venta)
        detTotal.textContent = `S/ ${total.toFixed(2)}`
        detSubtotal.textContent = `S/ ${subTotal.toFixed(2)}`
        detIgv.textContent = `S/ ${igv.toFixed(2)}`
        detTotalLabel.textContent = `S/ ${total.toFixed(2)}`

        if (!itemsDet.length) {
            detItems.innerHTML = '<tr><td colspan="4" class="vacio">Sin productos en el detalle.</td></tr>'
        } else {
            detItems.innerHTML = itemsDet.map(it => {
                const nombre = unwrapEmbed(it.PRODUCTO)?.N_Producto || `Producto ${it.ID_Producto}`
                const cantidad = Number(it.Cantidad || 0)
                const precio = Number(it.Precio || 0)
                const subtotal = Number(it.Sub_Total || cantidad * precio)
                return `
                    <tr>
                        <td>${escaparHTML(nombre)}</td>
                        <td>${cantidad}</td>
                        <td>S/ ${precio.toFixed(2)}</td>
                        <td>S/ ${subtotal.toFixed(2)}</td>
                    </tr>
                `
            }).join("")
        }

        itemsDetalleActual = itemsDet
        ventaDetalleActual = venta

        detModalEl.hidden = false
        document.body.classList.add("sin-scroll")
    }

    async function recargar() {
        const r = await ventaService.listarVentas()
        if (r.ok) {
            ventas = r.data
        } else {
            console.error("Error al recargar ventas:", r.error)
            return notifyError("No se pudieron recargar las ventas")
        }
        cargandoVentas = false
        pintarTabla()
    }

    /* ---------- crear cliente rápido desde la venta ---------- */
    async function crearClienteRapido() {
        const Modal = (await import("../../components/Modal.js")).Modal

        const formHtml = `
            <div style="display:flex; flex-direction:column; gap: var(--space-sm);">
                <div class="modal-form__campo">
                    <label style="display:block; font-size:0.85rem; color:var(--text-muted); margin-bottom:var(--space-xs);">Nombre *</label>
                    <input class="input" type="text" id="ncli-nombre" placeholder="Nombres" required>
                </div>
                <div class="modal-form__campo">
                    <label style="display:block; font-size:0.85rem; color:var(--text-muted); margin-bottom:var(--space-xs);">Apellido paterno *</label>
                    <input class="input" type="text" id="ncli-apellido" placeholder="Apellido paterno" required>
                </div>
                <div class="modal-form__campo">
                    <label style="display:block; font-size:0.85rem; color:var(--text-muted); margin-bottom:var(--space-xs);">N° Documento (DNI)</label>
                    <input class="input" type="text" id="ncli-dni" placeholder="Ej. 12345678" maxlength="8">
                </div>
                <div class="modal-form__campo">
                    <label style="display:block; font-size:0.85rem; color:var(--text-muted); margin-bottom:var(--space-xs);">Celular</label>
                    <input class="input" type="text" id="ncli-celular" placeholder="Ej. 999 888 777">
                </div>
                <p class="modal-nota" style="font-size:0.85rem; color:var(--text-muted); margin-top:var(--space-xs);">
                    Los campos marcados con * son obligatorios.
                </p>
            </div>
        `

        const modal = new Modal({
            title: "Nuevo cliente",
            body: formHtml,
            actions: [
                { label: "Cancelar", className: "btn btn--ghost" },
                {
                    label: "Crear cliente",
                    className: "btn btn--primary",
                    onClick: async (m, boton) => {
                        boton.disabled = true
                        const nombre = document.getElementById("ncli-nombre")?.value?.trim() || ""
                        const apellido = document.getElementById("ncli-apellido")?.value?.trim() || ""
                        const dni = document.getElementById("ncli-dni")?.value?.trim() || null
                        const celular = document.getElementById("ncli-celular")?.value?.trim() || null

                        if (!nombre) {
                            boton.disabled = false
                            return notifyWarning("Ingresa el nombre")
                        }
                        if (!apellido) {
                            boton.disabled = false
                            return notifyWarning("Ingresa el apellido paterno")
                        }

                        const resultado = await clientService.crearClienteNatural({
                            nombre,
                            apPaterno: apellido,
                            nDocumento: dni,
                            celular,
                            usucre
                        })

                        boton.disabled = false

                        if (!resultado.ok) {
                            console.error("Error al crear cliente:", resultado.error)
                            return notifyError(resultado.error?.message || "No se pudo crear el cliente")
                        }

                        const nuevoCliente = resultado.data
                        notifySuccess("Cliente creado")

                        // Recargar lista de clientes y seleccionar el nuevo
                        const r = await clientService.listarClientes()
                        if (r.ok) {
                            clientes = r.data
                            poblarClientes(selCliente, clientes)
                            for (const opt of selCliente.options) {
                                if (opt.value === "") continue
                                opt.textContent = `#${opt.value} - ${opt.textContent}`
                            }
                            const nuevoOpt = [...selCliente.options].find(
                                o => Number(o.value) === nuevoCliente.ID_Cliente
                            )
                            if (nuevoOpt) selCliente.value = nuevoOpt.value
                        }

                        m.close()
                    }
                }
            ]
        })
        modal.open()
    }

    /* ---------- eventos ---------- */

    try {
        const settled = await Promise.allSettled([
            clientService.listarClientes(),
            userService.listarUsuarios(),
            authService.obtenerSesion()
        ])
        clientesR = settled[0].status === "fulfilled" ? settled[0].value : { ok: false }
        usuariosR = settled[1].status === "fulfilled" ? settled[1].value : { ok: false }
        sesion = settled[2].status === "fulfilled" ? settled[2].value : { ok: false }
        usucre = sesion.ok ? (sesion.data?.Logeo || sesion.data?.email || "WEB") : "WEB"
        clientes = clientesR.ok ? clientesR.data : []
        usuarios = usuariosR.ok ? usuariosR.data : []
    } catch (error) {
        console.error("Error cargando datos auxiliares de ventas:", error)
    }
    try {
        ventasR = await ventaService.listarVentas()
        ventas = ventasR.ok ? (ventasR.data || []) : []
    } catch (error) {
        console.error("Error cargando ventas:", error)
        ventasR = { ok: false, error }
    }
    try {
        await cargarCaja()
    } catch (error) {
        console.warn("No se pudo cargar la caja/métodos de pago, pero se sigue renderizando:", error)
    }
    cargandoVentas = false
    pintarTabla()

    /* Select de clientes: poblarClientes ya formatea como "ID - Nombre" */
    const clientesCargados = poblarClientes(selCliente, clientes)
    if (!clientesCargados && clientesR.ok === false) {
        notifyWarning("No se pudieron cargar los clientes (posible error de permisos/RLS).")
    } else if (!clientesCargados) {
        notifyWarning("No hay clientes registrados en la base de datos.")
    }
    const optsCliente = [...selCliente.options]
    if (inBuscarCliente) {
        inBuscarCliente.addEventListener("input", (e) => {
            const filtro = e.target.value.toLowerCase().trim();
            for (const opt of optsCliente) {
                if (opt.value === "" || opt.value === "0") return;
                const texto = opt.textContent.toLowerCase();
                opt.hidden = !texto.includes(filtro);
                opt.style.display = opt.hidden ? 'none' : 'block';
            }
        })
    }

    /* Pedido a Facturar: contexto de mesa/turno para facturación */
    selPedido.addEventListener("change", async (e) => {
        const id = e.target.value
        if (!id) {
            seleccionarPedido("")
            return
        }
        try {
            await seleccionarPedido(id)
        } catch (error) {
            console.error("Error cargando detalle del pedido:", error)
            pedidoSeleccionado = null
            listaPedido.replaceChildren()
            avisoSinPedido.hidden = false
            avisoSinPedido.textContent = `No se pudo cargar el detalle: ${error.message || "error de permisos/RLS"}`
            if (resumenEl) resumenEl.hidden = true
            actualizarResumen()
        }
    })

    if (inBuscarPedido) {
        inBuscarPedido.addEventListener("input", pintarOpcionesPedidos)
    }

    tbodyEl.addEventListener("click", e => {
        const btn = e.target.closest("[data-accion]")
        if (!btn) return
        const venta = ventas.find(v => v.ID_Venta === Number(btn.dataset.id))
        if (!venta) return
        if (btn.dataset.accion === "ver") {
            verDetalle(venta.ID_Venta)
        } else if (btn.dataset.accion === "anular") {
            anularVenta(venta.ID_Venta)
        }
    })

    /* Tipo de documento: mostrar/ocultar campo DNI/RUC */
    radiosTipoDoc.forEach(r => r.addEventListener("change", cambiarTipoDocumento))

    /* Metodo de pago: habilitar efectivo recibido solo si es efectivo */
    selPago.addEventListener("change", e => {
        actualizarCampoEfectivo(e.target.value)
        calcularVuelto()
    })

    inPagado.addEventListener("input", calcularVuelto)

    inDocumento.addEventListener("input", limpiarClienteDocumento)
    btnBuscarDocumento.addEventListener("click", buscarDocumento)

    btnAgregarCliente?.addEventListener("click", async () => {
        const pendiente = clienteExternoPendiente
        if (!lookupVigente || !pendiente || creandoCliente) return
        let { doc, data, tipo } = pendiente
        const vigente = () => lookupVigente && !modalEl.hidden && clienteExternoPendiente === pendiente &&
            inDocumento.value === doc && tipoDocumentoActivo() === tipo
        if (!vigente()) return

        // Si el documento no se encontró, los datos se completan en el aviso.
        if (tipo === "ruc" && !data.razonSocial && !data.nombreComercial) {
            const razonSocial = modalEl.querySelector("#venta-manual-razon")?.value?.trim() || ""
            if (!razonSocial) return notifyWarning("Ingresa la razón social")
            data = { ...data, razonSocial }
        }
        if (tipo === "dni" && !data.nombres) {
            const nombres = modalEl.querySelector("#venta-manual-nombre")?.value?.trim() || ""
            const apellidoPaterno = modalEl.querySelector("#venta-manual-apellido")?.value?.trim() || ""
            if (!nombres || !apellidoPaterno) return notifyWarning("Ingresa nombres y apellido paterno")
            data = { ...data, nombres, apellidoPaterno }
        }
        creandoCliente = true
        btnAgregarCliente.disabled = true
        btnAgregarCliente.textContent = "Agregando..."

        let nuevo
        try {
            const cliente = tipo === "ruc"
                ? await clientService.crearClienteJuridico({
                    ruc: doc, razonSocial: data.razonSocial || data.nombreComercial,
                    direccion: data.direccion, telefono: data.telefono, email: data.email, usucre,
                })
                : await clientService.crearClienteNatural({
                    nDocumento: doc, nombre: data.nombres, apPaterno: data.apellidoPaterno,
                    apMaterno: data.apellidoMaterno, email: data.email, celular: data.celular, usucre,
                })
            if (cliente.ok) nuevo = cliente.data
        } catch {
            // Keep public feedback independent of database error text.
        } finally {
            creandoCliente = false
            btnAgregarCliente.disabled = false
            btnAgregarCliente.textContent = textoAgregarCliente
        }
        if (!vigente()) return
        if (nuevo?.ID_Cliente == null) {
            if (avisoAgregarMensaje) avisoAgregarMensaje.textContent = "No se pudo crear el cliente"
            notifyError("No se pudo crear el cliente")
            return
        }

        documentoResuelto = doc
        if (tipo === "ruc") {
            clientePorDocumento = {
                ID_Cliente: nuevo.ID_Cliente,
                Tipo_Cliente: "J",
                PERSONA: null,
                EMPRESA: [{ RUC: doc, Razon_Social: data.razonSocial || data.nombreComercial || "" }]
            }
            clienteNombreEl.textContent = data.razonSocial || data.nombreComercial || "Empresa"
            clienteDocEl.textContent = `RUC: ${doc}`
        } else {
            clientePorDocumento = {
                ID_Cliente: nuevo.ID_Cliente,
                Tipo_Cliente: "N",
                PERSONA: [{ Nombre: data.nombres || "", Ap_Paterno: data.apellidoPaterno || "", Ap_Materno: data.apellidoMaterno || "", N_Documento: doc }],
                EMPRESA: null
            }
            clienteNombreEl.textContent = `${data.nombres || ""} ${data.apellidoPaterno || ""}`.trim()
            clienteDocEl.textContent = `DNI: ${doc}`
        }
        clienteIdInput.value = nuevo.ID_Cliente
        if (avisoDocumento) {
            avisoDocumento.textContent = "Cliente creado y listo para facturar"
            avisoDocumento.style.color = "var(--state-success)"
            avisoDocumento.hidden = false
        }
        if (campoClienteEncontrado) campoClienteEncontrado.hidden = false
        if (avisoAgregarCliente) avisoAgregarCliente.hidden = true
        clienteExternoPendiente = null
        notifySuccess("Cliente creado correctamente")
    })

    modalEl.addEventListener("click", e => { if (e.target === modalEl) cerrarModal() })
    modalEl.addEventListener("keydown", e => {
        if (e.key === "Enter" && e.target.tagName === "INPUT") guardar()
    })

    btnDetCerrar.addEventListener("click", () => {
        detModalEl.hidden = true
        document.body.classList.remove("sin-scroll")
    })
    detModalEl.addEventListener("click", e => { if (e.target === detModalEl) { detModalEl.hidden = true; document.body.classList.remove("sin-scroll") } })

    /* Generar y abrir el PDF del detalle de venta en una nueva pestaña.
       Lee los datos del DOM del modal de detalle (poblados por verDetalle)
       y de itemsDetalleActual. No guarda en Storage, solo abre window.open(). */
    async function generarYAbrirPDF() {
        const { jsPDF } = window.jspdf || {}
        if (!jsPDF) {
            return notifyError("No se pudo cargar la librería de PDF")
        }

        const ventaId = detModalEl.querySelector("#det-venta-id").textContent.replace("#", "").trim()
        const fecha = detModalEl.querySelector("#det-venta-fecha").textContent
        const cliente = detModalEl.querySelector("#det-venta-cliente").textContent
        const documento = detModalEl.querySelector("#det-venta-documento")?.textContent || "-"
        const metodo = detModalEl.querySelector("#det-venta-metodo")?.textContent || "-"
        const total = detModalEl.querySelector("#det-venta-total").textContent
        const subTotal = detModalEl.querySelector("#det-subtotal").textContent
        const igv = detModalEl.querySelector("#det-igv").textContent

        const doc = new jsPDF()

        doc.setFontSize(16)
        doc.text("Comprobante de Venta", 20, 20)
        doc.setFontSize(11)
        doc.text(`Venta #${ventaId}`, 20, 35)
        doc.text(`Fecha: ${fecha}`, 20, 45)
        doc.text(`Cliente: ${cliente}`, 20, 55)
        doc.text(`Documento: ${documento}`, 20, 65)
        doc.text(`Método de pago: ${metodo}`, 20, 75)

        doc.text("Productos:", 20, 90)

        doc.autoTable({
            startY: 98,
            head: [["Producto", "Cantidad", "Precio", "Subtotal"]],
            body: itemsDetalleActual.map(it => [
                unwrapEmbed(it.PRODUCTO)?.N_Producto || `Producto ${it.ID_Producto}`,
                String(it.Cantidad || 0),
                `S/ ${Number(it.Precio || 0).toFixed(2)}`,
                `S/ ${Number(it.Sub_Total || 0).toFixed(2)}`,
            ]),
        })

        const finalY = (doc.lastAutoTable?.finalY || 130) + 15
        doc.text(`Subtotal: ${subTotal}`, 20, finalY)
        doc.text(`IGV (18%): ${igv}`, 20, finalY + 10)
        doc.text(`Total: ${total}`, 20, finalY + 20)

        // Abre el PDF en una pestaña nueva sin guardarlo en BD ni descargarlo
        const pdfBlob = doc.output("blob")
        const pdfUrl = URL.createObjectURL(pdfBlob)
        window.open(pdfUrl, "_blank")
    }

    /* Generar y abrir el ticket térmico de 80 mm del detalle de venta.
       Si se recibe winPreabierta (desde el flujo de aprobación de venta), se
       reutiliza esa ventana; si no (botón directo), se abre sincrónicamente
       dentro del evento de clic para evitar el bloqueo de popups. */
    async function generarYAbrirTicketTermico(winPreabierta) {
        const { jsPDF } = window.jspdf || {}
        if (!jsPDF) {
            return notifyError("No se pudo cargar la librería de PDF")
        }

        const ventaId = detModalEl.querySelector("#det-venta-id").textContent.replace("#", "").trim()
        const fecha = detModalEl.querySelector("#det-venta-fecha").textContent
        const cliente = detModalEl.querySelector("#det-venta-cliente").textContent
        const documento = detModalEl.querySelector("#det-venta-documento")?.textContent || "-"
        const metodo = detModalEl.querySelector("#det-venta-metodo")?.textContent || "-"
        const total = detModalEl.querySelector("#det-venta-total").textContent.replace("S/ ", "").trim()
        const subTotal = detModalEl.querySelector("#det-subtotal").textContent.replace("S/ ", "").trim()
        const igv = detModalEl.querySelector("#det-igv").textContent.replace("S/ ", "").trim()

        const items = itemsDetalleActual.map(it => ({
            id: it.ID_Producto,
            nombre: unwrapEmbed(it.PRODUCTO)?.N_Producto || `Producto ${it.ID_Producto}`,
            cantidad: Number(it.Cantidad || 0),
            precio: Number(it.Precio || 0),
            subtotal: Number(it.Sub_Total || 0),
        }))

        let efectivoRecibido = "-"
        let vuelto = "-"

        /* Solo se imprime efectivo/vuelto si el pago fue en efectivo. En el
           detalle abierto desde la tabla, idMetodoEfectivo puede ser null
           porque el modal de venta no se abrió: se usa el nombre del método. */
        const ventaDet = ventaDetalleActual
        const pagos = ventaDet?.PAGO_VENTA
        const pagoDet = unwrapEmbed(Array.isArray(pagos) ? pagos[0] : pagos)
        const esPagoEfectivo = Number(pagoDet?.ID_MetodoPago) === Number(idMetodoEfectivo)
            || /efectivo/i.test(metodo)
        if (ventaDet && esPagoEfectivo) {
            efectivoRecibido = Number(ventaDet.T_Pagado || 0).toFixed(2)
            vuelto = Number(ventaDet.Vuelto || 0).toFixed(2)
        }

        const datosTicket = {
            ventaId, fecha, cliente, documento, metodoPago: metodo,
            total, subTotal, igv, items, efectivoRecibido, vuelto,
        }

        /* Intento 1: ventana emergente con PDF (escritorio / navegadores que lo permiten) */
        const win = winPreabierta || window.open("", "_blank")
        if (win) {
            try {
                const blob = await generarTicketTermico(datosTicket)
                const pdfUrl = URL.createObjectURL(blob)
                win.location.href = pdfUrl
                win.focus()
                setTimeout(() => {
                    try { win.print() } catch (e) {
                        /* PDF puede no exponer print() en WebView: dejar ventana abierta para imprimir manualmente */
                        console.warn("[Ticket] win.print() no disponible:", e)
                    }
                }, 800)
                return
            } catch (error) {
                if (!winPreabierta) win.close()
                console.error("Error al generar ticket térmico (PDF):", error)
            }
        }

        /* Intento 2: fallback HTML en ventana emergente (más compatible con WebView) */
        const winHtml = winPreabierta || window.open("", "_blank")
        if (winHtml) {
            try {
                const html = generarHTMLTicket(datosTicket)
                winHtml.document.open()
                winHtml.document.write(html)
                winHtml.document.close()
                winHtml.focus()
                setTimeout(() => {
                    try { winHtml.print() } catch (e) {
                        console.warn("[Ticket] HTML print() no disponible:", e)
                    }
                }, 500)
                return
            } catch (error) {
                if (!winPreabierta) winHtml.close()
                console.error("Error al generar ticket térmico (HTML):", error)
            }
        }

        /* Si todo falló: notificar al usuario (nunca fallar silenciosamente) */
        notifyError("No se pudo generar el ticket térmico. El entorno no permite ventanas emergentes ni impresión automática.")
    }

    /* Genera una representación HTML del ticket térmico de 80 mm.
       Se usa como fallback en entornos WebView donde window.open() o
       la impresión de PDF blob no están disponibles. */
    function generarHTMLTicket(datos) {
        const lineas = datos.items.map(it => `
            <tr>
                <td style="width:60%">${escapeHtmlTicket(it.nombre)}</td>
                <td style="width:15%; text-align:center">${it.cantidad}</td>
                <td style="width:25%; text-align:right">${formatearPrecio(it.precio)}</td>
                <td style="width:25%; text-align:right">${formatearPrecio(it.subtotal)}</td>
            </tr>
        `).join("")

        const efectivoHtml = datos.efectivoRecibido && datos.efectivoRecibido !== "-"
            ? `
            <tr><td colspan="2" style="text-align:right"><strong>Efectivo:</strong></td><td colspan="2" style="text-align:right">${formatearPrecio(datos.efectivoRecibido)}</td></tr>
            <tr><td colspan="2" style="text-align:right"><strong>Vuelto:</strong></td><td colspan="2" style="text-align:right">${formatearPrecio(datos.vuelto)}</td></tr>
            `
            : ""

        return `
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>Ticket #${datos.ventaId}</title>
            <style>
                @page { size: 80mm auto; margin: 0; }
                * { box-sizing: border-box; }
                body {
                    font-family: "Miranda Sans", sans-serif;
                    font-size: 12px;
                    color: #000;
                    padding: 4px;
                }
                .ticket { max-width: 80mm; margin: 0 auto; border: 1px solid #000; padding: 4px; }
                .ticket h1 { font-size: 16px; text-align: center; margin: 4px 0; }
                .ticket h2 { font-size: 10px; text-align: center; margin: 2px 0; }
                .ticket p { margin: 2px 0; font-size: 10px; text-align: center; }
                .ticket table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: 10px; }
                .ticket th, .ticket td { padding: 2px; border-bottom: 1px solid #ccc; text-align: left; }
                .ticket .right { text-align: right; }
                .ticket .center { text-align: center; }
                .ticket .total-row { font-weight: bold; border-top: 2px solid #000; }
                .ticket .footer { margin-top: 6px; font-size: 9px; text-align: center; }
                @media print {
                    body { padding: 0; }
                    .ticket { border: none; }
                    .no-print { display: none !important; }
                }
            </style>
        </head>
        <body>
            <div class="ticket">
                <h1>Rodilla</h1>
                <p>Cafetería de especialidad</p>
                <p>Ticket de venta</p>
                <p><strong>Venta #${datos.ventaId}</strong></p>
                <p>Fecha: ${datos.fecha}</p>
                <p>Cliente: ${datos.cliente}</p>
                ${datos.documento && datos.documento !== "-" ? `<p>Documento: ${datos.documento}</p>` : ""}
                <p>Pago: ${datos.metodoPago}</p>
                <table>
                    <thead>
                        <tr><th style="width:60%">Producto</th><th style="width:15%; text-align:center">Cant</th><th style="width:25%; text-align:right">Precio</th><th style="width:25%; text-align:right">Subtotal</th></tr>
                    </thead>
                    <tbody>${lineas}</tbody>
                </table>
                <table>
                    <tr><td>Subtotal:</td><td class="right">${formatearPrecio(datos.subTotal)}</td></tr>
                    <tr><td>IGV (18%):</td><td class="right">${formatearPrecio(datos.igv)}</td></tr>
                    <tr class="total-row"><td>TOTAL:</td><td class="right">${formatearPrecio(datos.total)}</td></tr>
                </table>
                ${efectivoHtml}
                <p class="footer">Gracias por su visita<br>Vuelva pronto</p>
            </div>
            <div class="no-print" style="text-align:center; margin-top:12px;">
                <button class="btn btn--primary" onclick="window.print()">Imprimir ticket</button>
                <button class="btn btn--ghost" onclick="window.close()" style="margin-left:8px">Cerrar</button>
            </div>
        </body>
        </html>
        `
    }

    /* Función auxiliar para escapar HTML en el ticket */
    function escapeHtmlTicket(texto) {
        return String(texto || "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
    }

    const btnDetTicket = detModalEl.querySelector("#ventas-detalle-imprimir-ticket")
    if (btnDetTicket) {
        btnDetTicket.addEventListener("click", (e) => {
            e.preventDefault()
            generarYAbrirTicketTermico()
        })
    }

    /* Si venimos de "Guardar y procesar venta" desde Pedidos,
       abrir el modal de nueva venta con el pedido precargado. */
    if (sessionStorage.getItem("rodilla:pedido_para_venta")) {
        await abrirNuevo()
    }

    return () => {
        lookupVigente = false
        versionPedido++
        limpiarClienteDocumento()
        window.removeEventListener("keydown", onEscape)
        document.body.classList.remove("sin-scroll")
        if (unsubscribePedidosRealtime) unsubscribePedidosRealtime()
    }
}
