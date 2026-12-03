import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Synthetic Supabase: records each table/operation, no network.
const calls = []
const state = { persona: null, empresa: null }
const db = {
    from(table) {
        const call = { table, op: 'select', payload: null }
        calls.push(call)
        const query = {
            select() { return query },
            insert(payload) { call.op = 'insert'; call.payload = payload; return query },
            eq() { return query },
            order() { return query },
            limit() { return query },
            async maybeSingle() {
                if (table === 'TIPO_IDENTIDAD') return { data: { ID_TipoIdentidad: 1 }, error: null }
                if (table === 'PERSONA' && call.op === 'select') return { data: state.persona ? { ID_Persona: 9 } : null, error: null }
                if (table === 'EMPRESA' && call.op === 'select') return { data: state.empresa ? { ID_Empresa: 7 } : null, error: null }
                if (table === 'PERSONA') return { data: { ID_Persona: 10 }, error: null }
                if (table === 'EMPRESA') return { data: { ID_Empresa: 8 }, error: null }
                return { data: { ID_Cliente: 55 }, error: null }
            },
        }
        return query
    },
}

const hooks = registerHooks({
    load(url, context, nextLoad) {
        if (url.endsWith('/js/lib/supabaseClient.js')) return {
            format: 'module', shortCircuit: true, source: 'export const supabase = globalThis.__supabaseMock',
        }
        return nextLoad(url, context)
    },
})
globalThis.__supabaseMock = db
const { ClientAdapter } = await import('../js/adapters/ClientAdapter.js')
hooks.deregister()

test('natural: uses DNI type, sanitizes contact fields and reuses an existing PERSONA', async () => {
    calls.length = 0
    state.persona = null
    const first = await ClientAdapter.crearClienteNatural({
        nombre: 'Ana', apPaterno: 'Pérez', nDocumento: ' 1234 5678 ', celular: '999 888 777', usucre: 'cajero@test',
    })
    assert.equal(first.ok, true)
    const persona = calls.find(c => c.table === 'PERSONA' && c.op === 'insert')
    assert.equal(persona.payload.ID_TipoIdentidad, 1)
    assert.equal(persona.payload.N_Documento, '12345678')
    assert.equal(persona.payload.Celular, '999888777')
    assert.equal(calls.find(c => c.table === 'CLIENTE' && c.op === 'insert').payload.Tipo_Cliente, 'N')

    state.persona = true
    calls.length = 0
    assert.equal((await ClientAdapter.crearClienteNatural({ nombre: 'Ana', nDocumento: '12345678' })).ok, true)
    assert.equal(calls.some(c => c.table === 'PERSONA' && c.op === 'insert'), false)
})

test('juridical: reuses an existing EMPRESA without CLIENTE and links it as Tipo_Cliente J', async () => {
    state.empresa = true
    calls.length = 0
    const result = await ClientAdapter.crearClienteJuridico({ ruc: '20123456789', razonSocial: 'Empresa SAC' })
    assert.equal(result.ok, true)
    assert.equal(calls.some(c => c.table === 'EMPRESA' && c.op === 'insert'), false)
    const cliente = calls.find(c => c.table === 'CLIENTE' && c.op === 'insert')
    assert.equal(cliente.payload.ID_Empresa, 7)
    assert.equal(cliente.payload.Tipo_Cliente, 'J')
})

test('rejects a RUC that is not exactly 11 digits before touching the database', async () => {
    calls.length = 0
    const result = await ClientAdapter.crearClienteJuridico({ ruc: '123', razonSocial: 'X' })
    assert.equal(result.ok, false)
    assert.equal(calls.length, 0)
})
