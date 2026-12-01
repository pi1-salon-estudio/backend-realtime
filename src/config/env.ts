import { leerServidoresIce } from '../rtc/senal.js'

export const env = {
  port: Number(process.env.PORT ?? 4000),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origen) => origen.trim())
    .filter(Boolean),
  // STUN alcanza para muchas redes. TURN se agrega solo si TURN_URL está definida,
  // porque cruzar Wi-Fi y datos móviles lo necesita y la clave no va en el código.
  iceServers: leerServidoresIce({
    stun: process.env.STUN_URLS,
    turn: process.env.TURN_URL,
    turnUsuario: process.env.TURN_USUARIO,
    turnClave: process.env.TURN_CLAVE,
  }),
}
