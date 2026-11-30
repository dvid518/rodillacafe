export function formatearPrecio(precio) {
    return Number(precio || 0).toFixed(2)
}

export function escaparHTML(texto = "") {
    // el & va primero: si fuera despues, escaparia los ";" de los demas.
    // las cinco entidades necesitan punto y coma.
    return String(texto)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;")
}

export function formatearFecha(iso, opciones) {
    if (!iso) return "-"
    return new Date(iso).toLocaleString("es-PE", opciones)
}

/**
 * Calcula el desglose de IGV (18%) a partir de un importe final.
 *
 * Convención del proyecto: los precios de producto y los Sub_Total de
 * DETALLE_PEDIDO son importes finales con IGV incluido. El procedimiento
 * SQL usp_FacturarPedido desglosa el IGV de ese importe final:
 *   base = round(total / 1.18, 2)
 *   igv  = total - base
 *
 * @param {number} importeFinal - Suma de líneas (importe final con IGV)
 * @returns {{ subTotal: number, igv: number, total: number }}
 *   subTotal: importe final (misma referencia que total para el resumen)
 *   igv: impuesto desglosado
 *   total: importe final a cobrar
 */
export function calcularIGVyTotal(importeFinal) {
    const total = Number(importeFinal || 0)
    const base = Number((total / 1.18).toFixed(2))
    const igv = Number((total - base).toFixed(2))
    return { subTotal: total, igv, total }
}