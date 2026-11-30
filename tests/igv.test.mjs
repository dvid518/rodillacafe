import assert from 'node:assert/strict'
import test from 'node:test'
import { calcularIGVyTotal } from '../js/utils/format.js'

test('calcularIGVyTotal: importe final 100.00 desglosa base e IGV', () => {
  const r = calcularIGVyTotal(100.00)
  assert.equal(r.subTotal, 100.00)
  assert.equal(r.igv, 15.25)
  assert.equal(r.total, 100.00)
})

test('calcularIGVyTotal: importe final 118.00 desglosa base e IGV', () => {
  const r = calcularIGVyTotal(118.00)
  assert.equal(r.subTotal, 118.00)
  assert.equal(r.igv, 18.00)
  assert.equal(r.total, 118.00)
})

test('calcularIGVyTotal: importe final 10.55 desglosa base e IGV', () => {
  const r = calcularIGVyTotal(10.55)
  assert.equal(r.subTotal, 10.55)
  assert.equal(r.igv, 1.61)
  assert.equal(r.total, 10.55)
})

test('calcularIGVyTotal: importe cero devuelve ceros', () => {
  const r = calcularIGVyTotal(0.00)
  assert.equal(r.subTotal, 0)
  assert.equal(r.igv, 0)
  assert.equal(r.total, 0)
})

test('calcularIGVyTotal: null devuelve ceros', () => {
  const r = calcularIGVyTotal(null)
  assert.equal(r.subTotal, 0)
  assert.equal(r.igv, 0)
  assert.equal(r.total, 0)
})

test('calcularIGVyTotal: undefined devuelve ceros', () => {
  const r = calcularIGVyTotal(undefined)
  assert.equal(r.subTotal, 0)
  assert.equal(r.igv, 0)
  assert.equal(r.total, 0)
})

test('calcularIGVyTotal: total siempre igual al importe final (sin duplicar IGV)', () => {
  for (const importe of [1, 50, 99.99, 333.33, 1000]) {
    const r = calcularIGVyTotal(importe)
    assert.equal(r.total, importe, `total debe ser ${importe}`)
    assert.equal(r.subTotal, importe, `subTotal debe ser ${importe}`)
    assert.ok(r.igv >= 0, 'igv no puede ser negativo')
    assert.ok(r.igv <= importe, 'igv no puede exceder el importe')
  }
})
