import { supabase } from "../lib/supabaseClient.js"

const PERFIL_SELECT = `
    ID_Cliente,
    Tipo_Cliente,
    Puntos,
    F_Registro,
    Observacion,
    ESTADO,
    PERSONA ( ID_Persona, Nombre, Ap_Paterno, Ap_Materno, EMAIL, Celular, N_Documento ),
    EMPRESA ( ID_Empresa, RUC, Razon_Social, Nombre_Comercial )
`

async function listar() {
    const { data, error } = await supabase
        .from("CLIENTE")
        .select(PERFIL_SELECT)
        .eq("ESTADO", "1")
        .order("ID_Cliente", { ascending: false })
    if (error) return { ok: false, error }
    return { ok: true, data }
}

async function crear(datos) {
    const payload = {
        ID_Persona: datos.Tipo_Cliente === "N" ? Number(datos.ID_Persona) : null,
        ID_Empresa: datos.Tipo_Cliente === "J" ? Number(datos.ID_Empresa) : null,
        Tipo_Cliente: datos.Tipo_Cliente,
        Puntos: Number(datos.Puntos) || 0,
        Observacion: datos.Observacion || null,
        USUCRE: datos.USUCRE || "WEB",
        ESTADO: "1"
    }
    const { data, error } = await supabase
        .from("CLIENTE")
        .insert(payload)
        .select("ID_Cliente")
        .maybeSingle()
    if (error) return { ok: false, error }
    return { ok: true, data }
}

async function actualizar(id, datos) {
    const payload = {
        Puntos: datos.Puntos !== undefined ? Number(datos.Puntos) : undefined,
        Observacion: datos.Observacion !== undefined ? datos.Observacion : undefined,
        USUMOD: datos.USUMOD || "WEB",
        FECMOD: new Date().toISOString()
    }
    Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k])

    const { data, error } = await supabase
        .from("CLIENTE")
        .update(payload)
        .eq("ID_Cliente", id)
        .select()
        .maybeSingle()
    if (error) return { ok: false, error }
    return { ok: true, data }
}

async function eliminar(id) {
    const { error } = await supabase
        .from("CLIENTE")
        .update({ ESTADO: "0", USUMOD: "WEB", FECMOD: new Date().toISOString() })
        .eq("ID_Cliente", id)
    if (error) return { ok: false, error }
    return { ok: true, data: null }
}

/* ---------------------------------------------------------------
   CLIENTE NATURAL RÁPIDO (desde el módulo de ventas)
   Crea PERSONA + CLIENTE vinculada en un solo paso.
   --------------------------------------------------------------- */
const texto = (valor, max) => String(valor ?? "").trim().slice(0, max) || null
const digitos = (valor, max) => String(valor ?? "").replace(/\D/g, "").slice(0, max) || null

async function crearClienteNatural(datos) {
    const {
        nombre = "",
        apPaterno = "",
        apMaterno = null,
        nDocumento = null,
        email = null,
        celular = null,
        usucre = "WEB"
    } = datos

    const documento = digitos(nDocumento, 15)
    if (!documento) return { ok: false, error: { message: "Ingresa el número de documento" } }
    if (!String(nombre).trim()) return { ok: false, error: { message: "Ingresa el nombre del cliente" } }

    // 1) Tipo de identidad DNI (no el primero alfabético: sería CARNET EXTRANJERIA)
    const { data: tipoDoc } = await supabase
        .from("TIPO_IDENTIDAD")
        .select("ID_TipoIdentidad")
        .eq("ESTADO", "1")
        .eq("Abreviatura", "DNI")
        .limit(1)
        .maybeSingle()
    if (!tipoDoc?.ID_TipoIdentidad) {
        return { ok: false, error: { message: "No hay tipo de identidad DNI configurado" } }
    }

    // 2) Reutilizar la PERSONA si ya existe (evita duplicados y huérfanos)
    const { data: existente } = await supabase
        .from("PERSONA")
        .select("ID_Persona")
        .eq("N_Documento", documento)
        .limit(1)
        .maybeSingle()

    let persona = existente
    if (!persona) {
        const { data, error } = await supabase
            .from("PERSONA")
            .insert({
                ID_TipoIdentidad: Number(tipoDoc.ID_TipoIdentidad),
                N_Documento: documento,
                Nombre: texto(nombre, 80),
                Ap_Paterno: texto(apPaterno, 80),
                Ap_Materno: texto(apMaterno, 80),
                EMAIL: texto(email, 50),
                Celular: digitos(celular, 9),
                USUCRE: String(usucre).substring(0, 30),
                ESTADO: "1",
            })
            .select()
            .maybeSingle()
        if (error) return { ok: false, error }
        persona = data
    }

    // 3) Insertar CLIENTE (Tipo_Cliente = 'N' persona natural)
    const { data: cliente, error: errCliente } = await supabase
        .from("CLIENTE")
        .insert({
            ID_Persona: persona.ID_Persona,
            Tipo_Cliente: "N",
            USUCRE: String(usucre).substring(0, 30),
            ESTADO: "1",
        })
        .select()
        .maybeSingle()
    if (errCliente) return { ok: false, error: errCliente }

    return { ok: true, data: { ...cliente, persona } }
}

/* Cliente jurídico rápido (RUC desde ventas): EMPRESA + CLIENTE. */
async function crearClienteJuridico(datos) {
    const {
        ruc = null,
        razonSocial = "",
        direccion = null,
        telefono = null,
        email = null,
        usucre = "WEB"
    } = datos

    const numero = digitos(ruc, 11)
    if (!numero || numero.length !== 11) return { ok: false, error: { message: "El RUC debe tener 11 dígitos" } }
    if (!String(razonSocial).trim()) return { ok: false, error: { message: "Ingresa la razón social" } }

    const { data: existente } = await supabase
        .from("EMPRESA")
        .select("ID_Empresa")
        .eq("RUC", numero)
        .limit(1)
        .maybeSingle()

    let empresa = existente
    if (!empresa) {
        const { data, error } = await supabase
            .from("EMPRESA")
            .insert({
                RUC: numero,
                Razon_Social: texto(razonSocial, 140),
                Direccion: texto(direccion, 150),
                Telefono: texto(telefono, 15),
                EMAIL: texto(email, 50),
                USUCRE: String(usucre).substring(0, 30),
                ESTADO: "1",
            })
            .select()
            .maybeSingle()
        if (error) return { ok: false, error }
        empresa = data
    }

    const { data: cliente, error: errCliente } = await supabase
        .from("CLIENTE")
        .insert({
            ID_Empresa: empresa.ID_Empresa,
            Tipo_Cliente: "J",
            USUCRE: String(usucre).substring(0, 30),
            ESTADO: "1",
        })
        .select()
        .maybeSingle()
    if (errCliente) return { ok: false, error: errCliente }

    return { ok: true, data: { ...cliente, empresa } }
}

export const ClientAdapter = { listar, crear, actualizar, eliminar, listarPersonas, listarEmpresas, crearClienteNatural, crearClienteJuridico }

async function listarPersonas() {
    const { data, error } = await supabase
        .from("PERSONA")
        .select("ID_Persona, Nombre, Ap_Paterno, EMAIL, N_Documento")
        .eq("ESTADO", "1")
        .order("Nombre")
    if (error) return { ok: false, error }
    return { ok: true, data }
}

async function listarEmpresas() {
    const { data, error } = await supabase
        .from("EMPRESA")
        .select("ID_Empresa, RUC, Razon_Social")
        .eq("ESTADO", "1")
        .order("Razon_Social")
    if (error) return { ok: false, error }
    return { ok: true, data }
}


