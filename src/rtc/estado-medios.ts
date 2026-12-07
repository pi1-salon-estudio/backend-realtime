// El audio y el video no se guardan. Solo se recuerda si la cámara, el micrófono
// y la pantalla compartida están encendidos, para quien entra después (US-13, US-14).

export type EstadoMedios = {
  camara: boolean
  microfono: boolean
  presentando: boolean
}

export type MediosGuardados = EstadoMedios & { uid: string }

const porSala = new Map<string, Map<string, EstadoMedios>>()

export function guardarMedios(salaId: string, uid: string, estado: EstadoMedios): void {
  let sala = porSala.get(salaId)
  if (!sala) {
    sala = new Map()
    porSala.set(salaId, sala)
  }
  sala.set(uid, { ...estado })
}

export function mediosDeSala(salaId: string): MediosGuardados[] {
  const sala = porSala.get(salaId)
  if (!sala) return []
  return [...sala.entries()].map(([uid, estado]) => ({ uid, ...estado }))
}

export function olvidarMedios(salaId: string, uid: string): void {
  const sala = porSala.get(salaId)
  if (!sala) return
  sala.delete(uid)
  if (sala.size === 0) porSala.delete(salaId)
}

export function olvidarSala(salaId: string): void {
  porSala.delete(salaId)
}

export function vaciarMedios(): void {
  porSala.clear()
}
