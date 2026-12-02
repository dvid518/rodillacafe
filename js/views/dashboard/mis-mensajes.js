import { messageService } from "../../services/messageService.js"
import { formatearFecha, escaparHTML } from "../../utils/format.js"
import { ESTADO_MENSAJE, badge } from "./crud-comun.js"
import { tablaSimple } from "./mis-comun.js"
import { Modal } from "../../components/Modal.js"
import { notifySuccess, notifyError, notifyWarning } from "../../utils/notify.js"
import { cerrarConEscape } from "./crud-comun.js"

const CELDAS = 5

export async function misMensajesController(contenedor) {
    /* ---------- tabla existente ---------- */
    const cleanupTabla = await tablaSimple({
        contenedor,
        tbody: "#mis-mensajes-tbody",
        celdas: CELDAS,
        cargar: () => messageService.listarMisMensajes(),
        que: "tus mensajes",
        vacio: "Todavía no has enviado ningún mensaje",
        /* El cuerpo del mensaje es largo, asi que la celda lo recorta y el
           Asunto hace de disparador del detalle. No se añade una sexta
           columna: la vista tiene cinco. */
        filas: mensajes => mensajes.map((m, i) => {
            // icono(), no icon().outerHTML: el <svg> de Reicon vive en su
            // shadow root, asi que outerHTML de un <re-icon> sale vacio
            const svg = icono("eye", { size: 16 })
            const asunto = m.Asunto?.trim() || `Mensaje ${m.ID_Mensaje}`
            return `
            <tr>
                <td>${m.ID_Mensaje}</td>
                <td>${escaparHTML(formatearFecha(m.F_Envio || m.FECCRE, { dateStyle: "short", timeStyle: "short" }))}</td>
                <td>
                    <button class="enlace-fila" type="button" data-detalle="${i}" title="Leer el mensaje completo">
                        ${escaparHTML(asunto)} ${svg}
                    </button>
                </td>
                <td class="celda-obs">${escaparHTML(m.Mensaje || "—")}</td>
                <td>${badge(ESTADO_MENSAJE, m.Situacion)}</td>
            </tr>
        `
        }).join(""),
        detalle: m => `
            <p class="detalle__asunto">${escaparHTML(m.Asunto || "Sin asunto")}</p>
            <p class="detalle__texto">${escaparHTML(m.Mensaje || "")}</p>
            <p class="detalle__meta">Enviado el ${escaparHTML(formatearFecha(m.F_Envio || m.FECCRE, { dateStyle: "long", timeStyle: "short" }))}</p>
        `,
    })

    /* ---------- modal crear mensaje ---------- */
    const btnNuevoMensaje = contenedor.querySelector("#mis-nuevo-mensaje")
    const modalMensaje = contenedor.querySelector("#mis-modal-mensaje")

    if (!btnNuevoMensaje || !modalMensaje) {
        console.error("[mis-mensajes] faltan botón o modal de creación")
        return cleanupTabla
    }

    const inMensajeAsunto = modalMensaje.querySelector("#mis-mensaje-asunto")
    const inMensajeTexto = modalMensaje.querySelector("#mis-mensaje-texto")
    const btnMensajeCancelar = modalMensaje.querySelector("#mis-mensaje-cancelar")
    const btnMensajeGuardar = modalMensaje.querySelector("#mis-mensaje-guardar")

    function abrirMensaje() {
        inMensajeAsunto.value = ""
        inMensajeTexto.value = ""

        const modal = new Modal({
            title: "Nuevo mensaje",
            body: modalMensaje.querySelector(".modal-form__contenido").innerHTML,
            actions: [
                { label: "Cancelar", className: "btn btn--ghost", onClick: () => modal.close() },
                { label: "Enviar mensaje", className: "btn btn--primary", onClick: guardarMensaje }
            ],
        })
        modal.open()

        // Re-bind eventos después de que el modal renderice
        setTimeout(() => {
            const nuevoAsunto = modal.element.querySelector("#mis-mensaje-asunto")
            const nuevoTexto = modal.element.querySelector("#mis-mensaje-texto")
            if (nuevoAsunto) nuevoAsunto.value = inMensajeAsunto.value
            if (nuevoTexto) nuevoTexto.value = inMensajeTexto.value
            if (nuevoAsunto) nuevoAsunto.focus()
        }, 0)
    }

    async function guardarMensaje() {
        const asunto = modalMensaje.querySelector("#mis-mensaje-asunto")?.value || inMensajeAsunto.value
        const texto = modalMensaje.querySelector("#mis-mensaje-texto")?.value || inMensajeTexto.value

        if (!texto.trim()) return notifyWarning("Escribe el mensaje")

        btnMensajeGuardar.disabled = true
        try {
            const resultado = await messageService.enviarMensaje({ Asunto: asunto.trim(), Mensaje: texto.trim() })
            if (!resultado.ok) {
                console.error("Error al enviar mensaje:", resultado.error)
                return notifyError(resultado.error?.message || "No se pudo enviar el mensaje")
            }
            notifySuccess("Mensaje enviado")
            // Recargar tabla
            cleanupTabla()
            await misMensajesController(contenedor)
        } finally {
            btnMensajeGuardar.disabled = false
        }
    }

    /* ---------- eventos ---------- */
    btnNuevoMensaje.addEventListener("click", abrirMensaje)
    // btnMensajeCancelar y click en overlay los maneja el componente Modal

    const cleanupModal = cerrarConEscape(modalMensaje)

    return () => {
        cleanupTabla()
        cleanupModal()
    }
}