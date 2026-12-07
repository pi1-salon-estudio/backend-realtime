import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { guardarMedios, mediosDeSala, olvidarMedios, olvidarSala, vaciarMedios } from './estado-medios.js'

describe('estado de medios', () => {
  it('recuerda el estado de cada persona y lo olvida al salir', () => {
    vaciarMedios()
    guardarMedios('sala', 'ana', { camara: false, microfono: true, presentando: false })
    guardarMedios('sala', 'luis', { camara: true, microfono: true, presentando: true })
    assert.deepEqual(mediosDeSala('sala'), [
      { uid: 'ana', camara: false, microfono: true, presentando: false },
      { uid: 'luis', camara: true, microfono: true, presentando: true },
    ])
    olvidarMedios('sala', 'ana')
    assert.deepEqual(mediosDeSala('sala'), [{ uid: 'luis', camara: true, microfono: true, presentando: true }])
    olvidarSala('sala')
    assert.deepEqual(mediosDeSala('sala'), [])
  })

  it('un cambio posterior reemplaza el estado anterior de la misma persona', () => {
    vaciarMedios()
    guardarMedios('sala', 'ana', { camara: true, microfono: true, presentando: false })
    guardarMedios('sala', 'ana', { camara: true, microfono: false, presentando: true })
    assert.deepEqual(mediosDeSala('sala'), [{ uid: 'ana', camara: true, microfono: false, presentando: true }])
  })
})
