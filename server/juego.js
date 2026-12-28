// Reglas de "El más gracioso". No sabe nada de sockets: recibe acciones y devuelve
// lo que puede ver cada pantalla. Fases: respuesta -> votacion -> revelacion -> clasificacion -> (otra ronda | final)
import { randomUUID } from 'node:crypto';
import { barajar, cargarFrases, Historial } from './frases.js';

export const RONDAS = 8;
export const PUNTOS_VOTO = 100;
export const MAX_RESPUESTA = 100;
const SEGUNDOS = { respuesta: 60, votacion: 30, clasificacion: 7 };
// La revelación enseña las respuestas de una en una: dura más cuantas más haya.
const segundosRevelacion = (respuestas) => 6 + respuestas * 2;

const limpiar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_RESPUESTA);

export class Juego {
  /** escala acorta los relojes en las pruebas (0.1 = diez veces más rápido). */
  constructor({ players, api, frases, escala = 1, alSalir = () => {} }) {
    this.api = api;
    this.escala = escala;
    this.frases = frases;
    this.alSalir = alSalir; // avisa de cada frase que sale en pantalla
    this.jugadores = new Map();
    players.forEach((p) => this.onPlayerJoined(p));
    this.ronda = 0;
    this.empezarRonda();
  }

  // ---------- Fases ----------

  empezarRonda() {
    this.ronda++;
    this.respuestas = new Map(); // idJugador -> texto enviado
    this.borradores = new Map(); // idJugador -> lo que lleva escrito
    this.opciones = []; // respuestas mezcladas para votar
    this.votos = new Map(); // idJugador -> idOpcion
    this.alSalir(this.frases[this.ronda - 1]);
    this.#fase('respuesta', SEGUNDOS.respuesta);
  }

  #fase(fase, segundos) {
    this.fase = fase;
    this.duracion = segundos ? segundos * 1000 * this.escala : null;
    this.fin = segundos ? this.api.now() + this.duracion : null;
    this.api.emit('fase', { fase });
  }

  #cerrarRespuestas() {
    // Si se acaba el tiempo, vale lo que cada uno tuviera escrito.
    for (const [id, texto] of this.borradores) {
      if (!this.respuestas.has(id) && this.jugadores.has(id) && texto) this.respuestas.set(id, texto);
    }
    this.opciones = barajar([...this.respuestas]).map(([autor, texto]) => {
      const { name, avatar } = this.jugadores.get(autor);
      return { id: randomUUID(), texto, autor, nombre: name, avatar };
    });
    if (this.opciones.length >= 2) this.#fase('votacion', SEGUNDOS.votacion);
    else this.#revelar();
  }

  #revelar() {
    for (const o of this.opciones) {
      o.votos = [...this.votos.values()].filter((v) => v === o.id).length;
      o.puntos = o.votos * this.puntosPorVoto;
      const j = this.jugadores.get(o.autor);
      if (j) {
        j.puntos += o.puntos;
        j.votos += o.votos;
      }
    }
    // De menos a más votos, para dejar la ganadora para el final.
    this.opciones.sort((a, b) => a.votos - b.votos);
    this.#fase('revelacion', segundosRevelacion(this.opciones.length));
  }

  #siguiente() {
    if (this.fase === 'respuesta') this.#cerrarRespuestas();
    else if (this.fase === 'votacion') this.#revelar();
    else if (this.fase === 'revelacion') this.ronda >= RONDAS ? this.#fase('final') : this.#fase('clasificacion', SEGUNDOS.clasificacion);
    else if (this.fase === 'clasificacion') this.empezarRonda();
  }

  /** Si todos los conectados ya han hecho su parte, no se espera al reloj. */
  #avanzarSiEstanTodos() {
    const hechos = { respuesta: this.respuestas, votacion: this.votos }[this.fase];
    if (!hechos) return;
    const activos = [...this.jugadores.values()].filter((j) => j.conectado);
    if (activos.length && activos.every((j) => hechos.has(j.id))) this.#siguiente();
  }

  tick(ahora) {
    if (!this.fin) return false;
    // Sin nadie conectado (p. ej. se ha caído la wifi) el reloj se para para no gastar rondas.
    const dt = ahora - (this.ultimoTick ?? ahora);
    this.ultimoTick = ahora;
    if (![...this.jugadores.values()].some((j) => j.conectado)) {
      this.fin += dt;
      return false;
    }
    if (ahora < this.fin) return false;
    this.#siguiente();
    return true;
  }

  // ---------- Jugadores ----------

  onPlayerJoined({ id, name, avatar, connected = true }) {
    this.jugadores.set(id, { id, name, avatar, puntos: 0, votos: 0, conectado: connected });
  }

  onPlayerUpdated({ id, name, avatar }) {
    Object.assign(this.jugadores.get(id) ?? {}, { name, avatar });
  }

  onPlayerConnection(id, conectado) {
    const j = this.jugadores.get(id);
    if (!j) return;
    j.conectado = conectado;
    if (!conectado) this.#avanzarSiEstanTodos();
  }

  onPlayerLeft(id) {
    this.jugadores.delete(id);
    if (this.fase === 'respuesta') this.respuestas.delete(id);
    this.#avanzarSiEstanTodos();
  }

  // ---------- Acciones ----------

  onAction(quien, { type, texto, opcion, ronda, fase }) {
    const no = (error) => ({ ok: false, error, sinCambios: true });
    if (quien === 'host') {
      // La fase va en la acción: dos clics seguidos no se saltan dos pantallas.
      if (type !== 'siguiente' || fase !== this.fase || !['revelacion', 'clasificacion'].includes(fase)) return no('Ahora no');
      this.#siguiente();
      return { ok: true };
    }
    const j = this.jugadores.get(quien);
    if (!j) return no('No estás en la partida');

    if (type === 'borrador' || type === 'responder') {
      if (this.fase !== 'respuesta' || ronda !== this.ronda) return no('Se ha acabado el tiempo');
      if (this.respuestas.has(quien)) return no('Ya has respondido');
      const limpio = limpiar(texto);
      if (type === 'borrador') {
        this.borradores.set(quien, limpio);
        return { ok: true, sinCambios: true };
      }
      if (!limpio) return no('Escribe algo');
      this.respuestas.set(quien, limpio);
      this.api.emit('hecho', {}, 'host');
      this.#avanzarSiEstanTodos();
      return { ok: true };
    }

    if (type === 'votar') {
      if (this.fase !== 'votacion') return no('Ahora no se vota');
      if (this.votos.has(quien)) return no('Ya has votado');
      const o = this.opciones.find((x) => x.id === opcion);
      if (!o) return no('Esa respuesta no existe');
      if (o.autor === quien) return no('No puedes votarte');
      this.votos.set(quien, o.id);
      this.api.emit('hecho', {}, 'host');
      this.#avanzarSiEstanTodos();
      return { ok: true };
    }
    return no('Acción desconocida');
  }

  // ---------- Lo que ve cada pantalla ----------

  get puntosPorVoto() {
    return PUNTOS_VOTO * (this.ronda === RONDAS ? 2 : 1);
  }

  clasificacion() {
    const lista = [...this.jugadores.values()].sort((a, b) => b.puntos - a.puntos);
    return lista.map(({ id, name, avatar, puntos, votos, conectado }) => ({
      id, name, avatar, puntos, votos, conectado,
      puesto: 1 + lista.filter((x) => x.puntos > puntos).length, // los empatados comparten puesto
    }));
  }

  /** Lo común a todas las pantallas. Los autores solo salen en la revelación. */
  #comun() {
    const revelada = this.fase === 'revelacion';
    return {
      fase: this.fase,
      ronda: this.ronda,
      rondas: RONDAS,
      doble: this.ronda === RONDAS,
      puntosPorVoto: this.puntosPorVoto,
      frase: this.frases[this.ronda - 1],
      duracionMs: this.duracion,
      restanteMs: this.fin && Math.max(0, this.fin - this.api.now()),
      maxRespuesta: MAX_RESPUESTA,
      opciones: revelada ? this.opciones : this.fase === 'votacion' ? this.opciones.map(({ id, texto }) => ({ id, texto })) : [],
      clasificacion: this.clasificacion(),
    };
  }

  getHostView() {
    const hechos = { respuesta: this.respuestas, votacion: this.votos }[this.fase];
    return { ...this.#comun(), hechos: hechos ? [...hechos.keys()] : [] };
  }

  getPlayerView(id) {
    return {
      ...this.#comun(),
      miRespuesta: this.respuestas.get(id) ?? null,
      miBorrador: this.borradores.get(id) ?? '',
      miOpcion: this.opciones.find((o) => o.autor === id)?.id ?? null,
      miVoto: this.votos.get(id) ?? null,
    };
  }
}

let historial;

export default {
  id: 'gracioso',
  name: 'El más gracioso',
  minPlayers: 3,
  maxPlayers: 8,
  createGame: ({ players, api }) => {
    const todas = cargarFrases(RONDAS);
    historial ??= new Historial();
    return new Juego({
      players,
      api,
      frases: historial.elegir(todas, RONDAS),
      escala: Number(process.env.GRACIOSO_ESCALA) || 1,
      alSalir: (frase) => historial.marcar(frase, todas),
    });
  },
};
