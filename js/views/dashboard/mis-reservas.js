import { reservationService } from "../../services/reservationService.js"
import { formatearFecha, escaparHTML } from "../../utils/format.js"
import { ESTADO_RESERVA, badge, abrirModal, cerrarModal, cerrarConEscape } from "./crud-comun.js"
import { tablaSimple, botonDetalle } from "./mis-comun.js"
import { notifySuccess, notifyError, notifyWarning } from "../../utils/notify.js"

const CELDAS = 6

function formatearHora(iso) {
    if (!iso) return "—"
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return "—"
    return d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false })
}

function aLocalInput(iso) {
    if (!iso) return ""
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ""
    const dos = n => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`
}

export async function misReservasController(contenedor) {
    /* ---------- tabla existente ---------- */
    const cleanupTabla = await tablaSimple({
        contenedor,
        tbody: "#mis-reservas-tbody",
        celdas: CELDAS,
        cargar: () => reservationService.listarMisReservas(),
        que: "tus reservas",
        vacio: "Todavía no tienes ninguna reserva",
        filas: (reservas, boton) => reservas.map((r, i) => {
            const obs = r.Observacion?.trim()
            return `
            <tr>
                <td>${r.ID_Reserva}</td>
                <td>${escaparHTML(formatearFecha(r.F_Reserva, { dateStyle: "medium" }))}</td>
                <td>${escaparHTML(formatearHora(r.F_Reserva))}</td>
                <td>${r.N_Comensales ?? "—"}</td>
                <td>${badge(ESTADO_RESERVA, r.Situacion)}</td>
                <td class="celda-obs">${obs ? boton(i, `Ver observación de la reserva ${r.ID_Reserva}`, 1) : "—"}</td>
            </tr>
        `
        }).join(""),
        detalle: r => r.Observacion?.trim()
            ? `<p>${escaparHTML(r.Observacion)}</p>`
            : '<p class="vacio">Esta reserva no tiene observación</p>',
    })

    /* ---------- modal crear reserva ---------- */
    const btnNuevaReserva = contenedor.querySelector("#mis-nueva-reserva")
    const modalReserva = contenedor.querySelector("#mis-modal-reserva")

    if (!btnNuevaReserva || !modalReserva) {
        console.error("[mis-reservas] faltan botón o modal de creación")
        return cleanupTabla
    }

    const inReservaFecha = modalReserva.querySelector("#mis-reserva-fecha")
    const inReservaPersonas = modalReserva.querySelector("#mis-reserva-personas")
    const inReservaObservacion = modalReserva.querySelector("#mis-reserva-observacion")
    const btnReservaCancelar = modalReserva.querySelector("#mis-reserva-cancelar")
    const btnReservaGuardar = modalReserva.querySelector("#mis-reserva-guardar")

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
        const fecha = inReservaFecha.value
        const personas = Number(inReservaPersonas.value)
        const observacion = inReservaObservacion.value

        if (!fecha) return notifyWarning("Indica la fecha y la hora")
        if (!Number.isFinite(personas) || personas < 1) {
            return notifyWarning("El número de personas debe ser al menos 1")
        }

        btnReservaGuardar.disabled = true
        try {
            const resultado = await reservationService.crearReserva({
                N_Comensales: personas,
                F_Reserva: new Date(fecha).toISOString(),
                Observacion: observacion.trim() || null,
            })
            if (!resultado.ok) {
                console.error("Error al crear reserva:", resultado.error)
                return notifyError(resultado.error?.message || "No se pudo crear la reserva")
            }
            notifySuccess("Reserva creada")
            cerrarModal(modalReserva)
            // Recargar tabla
            cleanupTabla()
            await misReservasController(contenedor)
        } finally {
            btnReservaGuardar.disabled = false
        }
    }

    /* ---------- eventos ---------- */
    // onclick, no addEventListener: el controlador se re-ejecuta tras guardar
    // y addEventListener acumularia un handler mas en cada guardado.
    btnNuevaReserva.onclick = abrirReserva
    btnReservaCancelar.onclick = () => cerrarModal(modalReserva)
    btnReservaGuardar.onclick = guardarReserva
    modalReserva.onclick = e => { if (e.target === modalReserva) cerrarModal(modalReserva) }

    const cleanupModal = cerrarConEscape(modalReserva)

    return () => {
        cleanupTabla()
        cleanupModal()
    }
}