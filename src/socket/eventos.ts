import type { Server, Socket } from 'socket.io'
import { anfitrionDe, borrarSala, guardarMensaje, leerEnvio, leerSala } from '../chat/mensajes.js'
import { avisarParticipantes, cargarPerfil } from '../chat/presencia.js'
import { env } from '../config/env.js'
import { olvidarMedios, olvidarSala, guardarMedios, mediosDeSala } from '../rtc/estado-medios.js'
import { leerCandidato, leerDescripcion, leerDestino, leerMedios, reenviarAUid, type Candidato, type Descripcion } from '../rtc/senal.js'
import {
  DEMASIADOS,
  DEMASIADOS_MENSAJES,
  LIMITE_CHAT,
  LIMITE_SALA,
  LIMITE_SENAL,
  NO_DISPONIBLE,
  permitir,
  type Contador,
  type Limite,
} from './limite.js'

export interface RespuestaPing {
  estado: 'ok'
  recibidoEn: string
}

type Ack = (respuesta: unknown) => void

function salasDe(socket: Socket): Set<string> {
  if (!(socket.data.salas instanceof Set)) socket.data.salas = new Set<string>()
  return socket.data.salas as Set<string>
}

// Anfitrión de cada sala en la que está la conexión. Se guarda al entrar para poder
// avisar la salida al desconectarse sin volver a leer Firestore.
function anfitrionesDe(socket: Socket): Map<string, string> {
  if (!(socket.data.anfitriones instanceof Map)) socket.data.anfitriones = new Map<string, string>()
  return socket.data.anfitriones as Map<string, string>
}

function responder(ack: unknown, respuesta: unknown): void {
  if (typeof ack === 'function') (ack as Ack)(respuesta)
}

function contadorDe(socket: Socket, grupo: string): Contador {
  if (!(socket.data.limites instanceof Map)) socket.data.limites = new Map<string, Contador>()
  const limites = socket.data.limites as Map<string, Contador>
  let contador = limites.get(grupo)
  if (!contador) {
    contador = { inicio: Date.now(), usados: 0 }
    limites.set(grupo, contador)
  }
  return contador
}

// Si la conexión pasó su límite responde el error y devuelve true: el evento no sigue.
function frenado(socket: Socket, grupo: string, limite: Limite, ack: unknown, respuesta: unknown): boolean {
  if (permitir(contadorDe(socket, grupo), limite, Date.now())) return false
  console.log(`Límite de ${grupo} alcanzado por ${String(socket.data.uid)}`)
  responder(ack, respuesta)
  return true
}

// Un manejador async que falla (por ejemplo, Firestore no responde) no puede quedar
// como promesa rechazada sin manejar: en Node 24 eso cierra el proceso y tumba todas
// las salas. Aquí se escribe en el log y el cliente recibe un error claro.
function protegido(evento: string, ack: unknown, tarea: () => Promise<void>): void {
  tarea().catch((error: unknown) => {
    console.error(`Error en ${evento}`, error)
    responder(ack, NO_DISPONIBLE)
  })
}

// Un archivo por grupo de eventos. base:ping comprueba la conexión.
// sala:entrar, sala:salir y chat:enviar son el chat del sprint 3.
// rtc:* reenvía la señal de WebRTC (TS-03). El audio y el video no pasan por el servidor.
// Para llegar aquí el socket ya pasó por exigirSesion: socket.data.uid existe.
export function registrarEventos(io: Server): void {
  io.on('connection', (socket) => {
    console.log(`Conexión ${socket.id} de ${socket.data.uid}. Conectados: ${io.of('/').sockets.size}`)

    socket.on('base:ping', (ack: unknown) => {
      if (typeof ack !== 'function') return
      const respuesta: RespuestaPing = { estado: 'ok', recibidoEn: new Date().toISOString() }
      ack(respuesta)
    })

    socket.on('sala:entrar', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'sala', LIMITE_SALA, ack, DEMASIADOS)) return
      protegido('sala:entrar', ack, async () => {
        const salaId = leerSala(entrada)
        if (!salaId) {
          responder(ack, { ok: false, codigo: 'SALA_NO_ENCONTRADA', mensaje: 'No encontramos una sala con ese ID.' })
          return
        }
        const anfitrion = await anfitrionDe(salaId)
        if (anfitrion === null) {
          responder(ack, { ok: false, codigo: 'SALA_NO_ENCONTRADA', mensaje: 'No encontramos una sala con ese ID.' })
          return
        }
        await cargarPerfil(socket)
        await socket.join(nombreSala(salaId))
        salasDe(socket).add(salaId)
        anfitrionesDe(socket).set(salaId, anfitrion)
        // Entrar dos veces (por ejemplo, al reconectar) no duplica: la lista sale de las conexiones.
        const participantes = await avisarParticipantes(io, salaId, anfitrion)
        responder(ack, { ok: true, salaId, participantes, ice: env.iceServers, medios: mediosDeSala(salaId) })
      })
    })

    // Salir no tiene límite: nunca se debe impedir que alguien deje la sala.
    socket.on('sala:salir', (entrada: unknown, ack: unknown) => {
      protegido('sala:salir', ack, async () => {
        const salaId = leerSala(entrada)
        if (!salaId) {
          responder(ack, { ok: false, codigo: 'SALA_NO_ENCONTRADA', mensaje: 'No encontramos una sala con ese ID.' })
          return
        }
        await socket.leave(nombreSala(salaId))
        salasDe(socket).delete(salaId)
        const anfitrion = anfitrionesDe(socket).get(salaId)
        anfitrionesDe(socket).delete(salaId)
        responder(ack, { ok: true, salaId })
        await avisarSalidaDeVideo(io, salaId, String(socket.data.uid))
        if (anfitrion !== undefined) await avisarParticipantes(io, salaId, anfitrion)
      })
    })

    socket.on('sala:eliminar', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'sala', LIMITE_SALA, ack, DEMASIADOS)) return
      protegido('sala:eliminar', ack, async () => {
        const salaId = leerSala(entrada)
        if (!salaId) {
          responder(ack, { ok: false, codigo: 'SALA_NO_ENCONTRADA', mensaje: 'No encontramos una sala con ese ID.' })
          return
        }
        const anfitrion = await anfitrionDe(salaId)
        if (anfitrion === null) {
          responder(ack, { ok: false, codigo: 'SALA_NO_ENCONTRADA', mensaje: 'No encontramos una sala con ese ID.' })
          return
        }
        if (anfitrion !== socket.data.uid) {
          responder(ack, { ok: false, codigo: 'SIN_PERMISO', mensaje: 'Solo quien creó la sala puede cambiarla.' })
          return
        }
        io.to(nombreSala(salaId)).emit('sala:eliminada', { salaId })
        olvidarSala(salaId)
        await borrarSala(salaId)
        salasDe(socket).delete(salaId)
        anfitrionesDe(socket).delete(salaId)
        responder(ack, { ok: true, salaId })
      })
    })

    socket.on('chat:enviar', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'chat', LIMITE_CHAT, ack, DEMASIADOS_MENSAJES)) return
      protegido('chat:enviar', ack, async () => {
        const datos = leerEnvio(entrada)
        if ('error' in datos) {
          const codigo = datos.error.startsWith('Escribe') || datos.error.startsWith('El mensaje puede') ? 'MENSAJE_INVALIDO' : 'SALA_NO_ENCONTRADA'
          responder(ack, { ok: false, codigo, mensaje: datos.error })
          return
        }
        if (!salasDe(socket).has(datos.salaId)) {
          responder(ack, { ok: false, codigo: 'NO_ESTAS_EN_LA_SALA', mensaje: 'Entra a la sala antes de escribir.' })
          return
        }
        const guardado = await guardarMensaje(datos.salaId, datos.texto, String(socket.data.uid))
        if (!guardado.ok) {
          responder(ack, guardado)
          return
        }
        // socket.to no incluye a quien envió. Quien envió usa la respuesta; los demás, el evento.
        socket.to(nombreSala(datos.salaId)).emit('chat:mensaje', guardado.mensaje)
        responder(ack, guardado)
      })
    })

    socket.on('rtc:oferta', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'senal', LIMITE_SENAL, ack, DEMASIADOS)) return
      protegido('rtc:oferta', ack, () => reenviarSenal(io, socket, 'rtc:oferta', 'offer', entrada, ack))
    })
    socket.on('rtc:respuesta', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'senal', LIMITE_SENAL, ack, DEMASIADOS)) return
      protegido('rtc:respuesta', ack, () => reenviarSenal(io, socket, 'rtc:respuesta', 'answer', entrada, ack))
    })
    socket.on('rtc:candidato', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'senal', LIMITE_SENAL, ack, DEMASIADOS)) return
      protegido('rtc:candidato', ack, () => reenviarCandidato(io, socket, entrada, ack))
    })
    socket.on('rtc:medios', (entrada: unknown, ack: unknown) => {
      if (frenado(socket, 'senal', LIMITE_SENAL, ack, DEMASIADOS)) return
      const salaId = leerSala(entrada)
      const medios = leerMedios(entrada)
      if (!salaId || !medios || !salasDe(socket).has(salaId)) {
        responder(ack, { ok: false, codigo: 'NO_ESTAS_EN_LA_SALA', mensaje: 'Entra a la sala antes de conectar el video.' })
        return
      }
      const uid = String(socket.data.uid)
      guardarMedios(salaId, uid, medios)
      socket.to(nombreSala(salaId)).emit('rtc:medios', { salaId, uid, ...medios })
      responder(ack, { ok: true })
    })

    socket.on('disconnect', (motivo) => {
      console.log(`Desconexión ${socket.id} (${motivo}). Conectados: ${io.of('/').sockets.size}`)
      // En «disconnect» la conexión ya salió de sus rooms: la lista que se emite ya no la incluye.
      for (const [salaId, anfitrion] of anfitrionesDe(socket)) {
        avisarSalidaDeVideo(io, salaId, String(socket.data.uid)).catch((error: unknown) => {
          console.error(`No se pudo cerrar el video en ${salaId}`, error)
        })
        avisarParticipantes(io, salaId, anfitrion).catch((error: unknown) => {
          console.error(`No se pudo avisar la salida en ${salaId}`, error)
        })
      }
    })
  })
}

function nombreSala(salaId: string): string {
  return `sala:${salaId}`
}

// Si a esa persona le queda otra pestaña en la sala, el video sigue. Si no queda ninguna,
// los demás cierran la conexión con ella.
async function avisarSalidaDeVideo(io: Server, salaId: string, uid: string): Promise<void> {
  const conexiones = await io.in(nombreSala(salaId)).fetchSockets()
  if (conexiones.some((conexion) => String(conexion.data.uid) === uid)) return
  olvidarMedios(salaId, uid)
  io.to(nombreSala(salaId)).emit('rtc:salio', { salaId, uid })
}

async function reenviarSenal(
  io: Server,
  socket: Socket,
  evento: 'rtc:oferta' | 'rtc:respuesta',
  tipo: 'offer' | 'answer',
  entrada: unknown,
  ack: unknown,
): Promise<void> {
  const salaId = salaDondeEsta(socket, entrada, ack)
  if (!salaId) return
  const para = leerDestino(entrada)
  const descripcion = leerDescripcion(entrada, tipo)
  if (!para || !descripcion) {
    responder(ack, { ok: false, codigo: 'SENAL_INVALIDA', mensaje: 'No pudimos conectar el video. Vuelve a entrar a la sala.' })
    return
  }
  if (para === String(socket.data.uid)) {
    responder(ack, { ok: false, codigo: 'SENAL_INVALIDA', mensaje: 'No pudimos conectar el video. Vuelve a entrar a la sala.' })
    return
  }
  const enviados = await emitirAUid(io, salaId, para, evento, { salaId, de: String(socket.data.uid), descripcion })
  responder(ack, enviados > 0 ? { ok: true } : { ok: false, codigo: 'PAR_NO_ENCONTRADO', mensaje: 'Esa persona ya no está en la sala.' })
}

async function reenviarCandidato(io: Server, socket: Socket, entrada: unknown, ack: unknown): Promise<void> {
  const salaId = salaDondeEsta(socket, entrada, ack)
  if (!salaId) return
  const para = leerDestino(entrada)
  const candidato = leerCandidato(entrada)
  if (!para || !candidato) {
    responder(ack, { ok: false, codigo: 'SENAL_INVALIDA', mensaje: 'No pudimos conectar el video. Vuelve a entrar a la sala.' })
    return
  }
  const enviados = await emitirAUid(io, salaId, para, 'rtc:candidato', {
    salaId,
    de: String(socket.data.uid),
    candidato,
  })
  responder(ack, enviados > 0 ? { ok: true } : { ok: false, codigo: 'PAR_NO_ENCONTRADO', mensaje: 'Esa persona ya no está en la sala.' })
}

function salaDondeEsta(socket: Socket, entrada: unknown, ack: unknown): string | null {
  const salaId = leerSala(entrada)
  if (!salaId || !salasDe(socket).has(salaId)) {
    responder(ack, { ok: false, codigo: 'NO_ESTAS_EN_LA_SALA', mensaje: 'Entra a la sala antes de conectar el video.' })
    return null
  }
  if (!leerDestino(entrada)) {
    responder(ack, { ok: false, codigo: 'SENAL_INVALIDA', mensaje: 'No pudimos conectar el video. Vuelve a entrar a la sala.' })
    return null
  }
  return salaId
}

async function emitirAUid(
  io: Server,
  salaId: string,
  uid: string,
  evento: string,
  datos: { salaId: string; de: string; descripcion?: Descripcion; candidato?: Candidato },
): Promise<number> {
  const conexiones = await io.in(nombreSala(salaId)).fetchSockets()
  return reenviarAUid(
    conexiones.map((conexion) => ({
      uid: String(conexion.data.uid),
      emitir: (nombre, carga) => conexion.emit(nombre, carga),
    })),
    uid,
    evento,
    datos,
  )
}
