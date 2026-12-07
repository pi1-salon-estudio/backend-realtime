import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { leerCandidato, leerDescripcion, leerMedios, leerServidoresIce, reenviarAUid, uidValido } from './senal.js'

describe('leerDescripcion', () => {
  it('acepta una oferta con sdp', () => {
    const leida = leerDescripcion({ descripcion: { type: 'offer', sdp: 'v=0' } }, 'offer')
    assert.deepEqual(leida, { type: 'offer', sdp: 'v=0' })
  })

  it('conserva el salto de línea final del sdp', () => {
  const sdp = 'v=0\r\na=mid:0\r\n'
  assert.equal(leerDescripcion({ descripcion: { type: 'offer', sdp } }, 'offer')?.sdp, sdp)
})

  it('rechaza una respuesta cuando el evento es una oferta', () => {
    assert.equal(leerDescripcion({ descripcion: { type: 'answer', sdp: 'v=0' } }, 'offer'), null)
  })

  it('rechaza un sdp vacío', () => {
    assert.equal(leerDescripcion({ descripcion: { type: 'offer', sdp: '   ' } }, 'offer'), null)
  })
})

describe('leerCandidato', () => {
  it('acepta el candidato que entrega el navegador', () => {
    const leido = leerCandidato({ candidato: { candidate: 'candidate:1 1 UDP 1 1.2.3.4 9 typ host', sdpMid: '0', sdpMLineIndex: 0 } })
    assert.equal(leido?.candidate.startsWith('candidate:'), true)
    assert.equal(leido?.sdpMid, '0')
  })

  it('rechaza un candidato sin texto', () => {
    assert.equal(leerCandidato({ candidato: { candidate: '' } }), null)
  })
})

describe('leerMedios', () => {
  it('exige cámara y micrófono, y trata la pantalla como apagada si no viene', () => {
    assert.deepEqual(leerMedios({ camara: false, microfono: true }), { camara: false, microfono: true, presentando: false })
    assert.deepEqual(leerMedios({ camara: true, microfono: true, presentando: true }), {
      camara: true,
      microfono: true,
      presentando: true,
    })
    assert.equal(leerMedios({ camara: false }), null)
    assert.equal(leerMedios({ camara: true, microfono: true, presentando: 'si' }), null)
  })
})

describe('leerServidoresIce', () => {
  it('usa un STUN público si no hay variable', () => {
    assert.deepEqual(leerServidoresIce({}), [{ urls: 'stun:stun.l.google.com:19302' }])
  })

  it('agrega TURN solo cuando hay dirección, y no publica la clave si no vino', () => {
    const servidores = leerServidoresIce({ stun: 'stun:a.example, stun:b.example', turn: 'turn:turn.example:3478', turnUsuario: 'salon' })
    assert.equal(servidores.length, 3)
    assert.equal(servidores[2].username, 'salon')
    assert.equal('credential' in servidores[2], false)
  })
})

describe('reenviarAUid', () => {
  it('entrega la señal a las conexiones de esa persona y a nadie más', () => {
    const recibio: string[] = []
    const enviados = reenviarAUid(
      [
        { uid: 'ana', emitir: () => recibio.push('ana') },
        { uid: 'luis', emitir: () => recibio.push('luis') },
        { uid: 'ana', emitir: () => recibio.push('ana-2') },
      ],
      'ana',
      'rtc:oferta',
      { salaId: 'sala' },
    )
    assert.equal(enviados, 2)
    assert.deepEqual(recibio, ['ana', 'ana-2'])
  })

  it('devuelve cero si esa persona ya no está', () => {
    assert.equal(reenviarAUid([], 'ana', 'rtc:oferta', {}), 0)
  })
})

describe('uidValido', () => {
  it('rechaza un destino vacío o con signos', () => {
    assert.equal(uidValido(''), false)
    assert.equal(uidValido('ana rios'), false)
    assert.equal(uidValido('Ana123'), true)
  })
})

