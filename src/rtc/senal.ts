// La señalización de WebRTC (TS-03) solo reenvía. El audio y el video no pasan por aquí:
// viajan de navegador a navegador. Este archivo valida lo que se reenvía y arma la lista
// de servidores ICE a partir de variables de entorno.

export interface ServidorIce {
  urls: string
  username?: string
  credential?: string
}

export interface Descripcion {
  type: 'offer' | 'answer'
  sdp: string
}

export interface Candidato {
  candidate: string
  sdpMid?: string | null
  sdpMLineIndex?: number | null
}

const LARGO_SDP = 100_000
const LARGO_CANDIDATO = 4_000

function objeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

export function uidValido(valor: unknown): valor is string {
  return typeof valor === 'string' && /^[A-Za-z0-9]{1,128}$/.test(valor)
}

export function leerDestino(entrada: unknown): string | null {
  if (!objeto(entrada) || !uidValido(entrada.para)) return null
  return entrada.para
}

export function leerDescripcion(entrada: unknown, tipo: 'offer' | 'answer'): Descripcion | null {
  if (!objeto(entrada) || !objeto(entrada.descripcion)) return null
  const { type, sdp } = entrada.descripcion
  if (type !== 'offer' && type !== 'answer') return null
  if (type !== tipo || typeof sdp !== 'string') return null
  // El SDP se reenvía tal cual: cada línea, incluida la última, termina en \r\n
  // y el navegador rechaza la descripción si falta. trim() solo sirve para validar.
  if (!sdp.trim() || sdp.length > LARGO_SDP) return null
  return { type, sdp }
}

export function leerCandidato(entrada: unknown): Candidato | null {
  if (!objeto(entrada) || !objeto(entrada.candidato)) return null
  const { candidate, sdpMid, sdpMLineIndex } = entrada.candidato
  if (typeof candidate !== 'string') return null
  const texto = candidate.trim()
  if (!texto || texto.length > LARGO_CANDIDATO) return null
  const candidato: Candidato = { candidate: texto }
  if (typeof sdpMid === 'string') candidato.sdpMid = sdpMid
  else if (sdpMid === null) candidato.sdpMid = null
  if (typeof sdpMLineIndex === 'number' && Number.isInteger(sdpMLineIndex)) candidato.sdpMLineIndex = sdpMLineIndex
  else if (sdpMLineIndex === null) candidato.sdpMLineIndex = null
  return candidato
}

export function leerMedios(entrada: unknown): { camara: boolean; microfono: boolean; presentando: boolean } | null {
  if (!objeto(entrada)) return null
  if (typeof entrada.camara !== 'boolean' || typeof entrada.microfono !== 'boolean') return null
  if ('presentando' in entrada && typeof entrada.presentando !== 'boolean') return null
  return { camara: entrada.camara, microfono: entrada.microfono, presentando: entrada.presentando === true }
}

export function leerServidoresIce(origen: {
  stun?: string
  turn?: string
  turnUsuario?: string
  turnClave?: string
}): ServidorIce[] {
  const stun = (origen.stun?.trim() || 'stun:stun.l.google.com:19302')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  const servidores: ServidorIce[] = stun.map((urls) => ({ urls }))
  const turn = origen.turn?.trim()
  if (!turn) return servidores
  const servidor: ServidorIce = { urls: turn }
  const usuario = origen.turnUsuario?.trim()
  const clave = origen.turnClave?.trim()
  if (usuario) servidor.username = usuario
  if (clave) servidor.credential = clave
  servidores.push(servidor)
  return servidores
}

export interface Destino {
  uid: string
  emitir: (evento: string, datos: unknown) => void
}

// Reenvía la señal solo a las conexiones de esa persona que están en la sala.
// Devuelve cuántas la recibieron. Cero significa que ya salió.
export function reenviarAUid(destinos: Destino[], uid: string, evento: string, datos: unknown): number {
  let enviados = 0
  for (const destino of destinos) {
    if (destino.uid !== uid) continue
    destino.emitir(evento, datos)
    enviados += 1
  }
  return enviados
}
