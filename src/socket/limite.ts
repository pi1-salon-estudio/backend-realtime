// Límite de eventos por conexión, en una ventana fija. Cada socket tiene sus contadores
// en socket.data, así que se borran solos al desconectarse.

export interface Limite {
  ventanaMs: number
  maximo: number
}

export interface Contador {
  inicio: number
  usados: number
}

// Devuelve true si el evento puede pasar y cuenta el uso.
export function permitir(contador: Contador, limite: Limite, ahora: number): boolean {
  if (ahora - contador.inicio >= limite.ventanaMs) {
    contador.inicio = ahora
    contador.usados = 0
  }
  contador.usados += 1
  return contador.usados <= limite.maximo
}

// Chat: 5 mensajes cada 5 segundos. Escribir rápido entra; pegar 50 mensajes seguidos no.
export const LIMITE_CHAT: Limite = { ventanaMs: 5_000, maximo: 5 }
// Entrar, salir o eliminar sala: 10 cada 10 segundos (cubre reconexiones).
export const LIMITE_SALA: Limite = { ventanaMs: 10_000, maximo: 10 }
// Señal de video: al conectar se mandan muchos candidatos ICE de golpe, por eso es amplio.
export const LIMITE_SENAL: Limite = { ventanaMs: 10_000, maximo: 300 }

export const DEMASIADOS = {
  ok: false,
  codigo: 'DEMASIADOS_EVENTOS',
  mensaje: 'Vas muy rápido. Espera un momento y vuelve a intentar.',
} as const

export const DEMASIADOS_MENSAJES = {
  ok: false,
  codigo: 'DEMASIADOS_MENSAJES',
  mensaje: 'Estás enviando mensajes muy seguidos. Espera unos segundos.',
} as const

export const NO_DISPONIBLE = {
  ok: false,
  codigo: 'SERVICIO_NO_DISPONIBLE',
  mensaje: 'No pudimos completar la acción. Intenta de nuevo en unos segundos.',
} as const
