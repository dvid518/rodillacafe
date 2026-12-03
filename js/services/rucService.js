import { supabase } from "../lib/supabaseClient.js"
import { createDocumentLookup, lookupText } from "./documentLookup.js"

export const consultarRUC = createDocumentLookup(supabase, {
    kind: "ruc", digits: 11, table: "EMPRESA", column: "RUC",
    fields: "RUC, Razon_Social, Nombre_Comercial, Direccion, Telefono, EMAIL, Estado, Condicion, Distrito, Provincia, Departamento, Ubigeo",
    normalizeDB: row => ({
        razonSocial: lookupText(row.Razon_Social),
        direccion: lookupText(row.Direccion),
        direccionCompleta: "",
        nombreComercial: lookupText(row.Nombre_Comercial),
        estado: lookupText(row.Estado),
        condicion: lookupText(row.Condicion),
        distrito: lookupText(row.Distrito),
        provincia: lookupText(row.Provincia),
        departamento: lookupText(row.Departamento),
        telefono: lookupText(row.Telefono),
        email: lookupText(row.EMAIL),
    }),
    normalizeEdge: data => ({
        razonSocial: lookupText(data.razonSocial),
        direccion: lookupText(data.direccion),
        direccionCompleta: "",
        nombreComercial: lookupText(data.nombreComercial),
        estado: lookupText(data.estado),
        condicion: lookupText(data.condicion),
        distrito: lookupText(data.distrito),
        provincia: lookupText(data.provincia),
        departamento: lookupText(data.departamento),
        telefono: lookupText(data.telefonos),
        email: "",
    }),
})

export const rucService = { consultarRUC }
