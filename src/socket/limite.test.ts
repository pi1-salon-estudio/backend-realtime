import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LIMITE_CHAT, permitir, type Contador } from './limite.js'

describe('permitir', () => {
  it('deja pasar 5 mensajes en 5 segundos y frena el sexto', () => {
    const contador: Contador = { inicio: 0, usados: 0 }
    for (let i = 0; i < 5; i++) assert.equal(permitir(contador, LIMITE_CHAT, 1_000), true)
    assert.equal(permitir(contador, LIMITE_CHAT, 4_999), false)
  })

  it('vuelve a dejar pasar cuando termina la ventana', () => {
    const contador: Contador = { inicio: 0, usados: 0 }
    for (let i = 0; i < 6; i++) permitir(contador, LIMITE_CHAT, 0)
    assert.equal(permitir(contador, LIMITE_CHAT, 5_000), true)
    assert.equal(contador.usados, 1)
  })
})
