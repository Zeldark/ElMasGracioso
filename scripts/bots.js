// Juega partidas con bots contra un servidor que ya está en marcha y comprueba las reglas.
// Uso: npm run bots -- [url] [jugadores] [código de sala]
//   Sin código, crea la sala y la empieza. Con código, los bots entran en tu sala y empiezas tú.
//   Para ir rápido, arranca el servidor con GRACIOSO_ESCALA=0.1
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';

const [url = 'http://localhost:3300', nArg = '5', sala] = process.argv.slice(2);
const N = Number(nArg);
const NOMBRES = ['Lola', 'Paco', 'Chus', 'Manolo', 'Encarni', 'Rober', 'Yoli', 'Toni'];
const AVATARES = ['🥳', '🎩', '🦄', '🐸', '🍾', '🦊', '🐼', '🤖'];
const RESPUESTAS = ['una croqueta sospechosa', 'mi cuñado en tanga', 'el justificante de Hacienda', 'dos hielos y mucha fe', '¡Abuela, cierra la puerta!', 'el manual de la Thermomix', 'un señor de Cuenca', 'la factura de la luz', 'medio kilo de gambas', 'esto en el curso no venía'];
const azar = (a) => a[Math.floor(Math.random() * a.length)];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const conectar = () => io(url, { transports: ['websocket'], forceNew: true });
const pedir = (s, ev, p = {}) => new Promise((ok) => s.timeout(5000).emit(ev, p, (e, r) => ok(e ? { ok: false, error: 'sin respuesta' } : r)));

let codigo = sala?.toUpperCase();
let host, vistaHost;
const rondas = new Map(); // ronda -> vista del host en la revelación
if (!codigo) {
  host = conectar();
  host.on('game:view', (v) => {
    vistaHost = v;
    if (v.fase === 'votacion' || v.fase === 'respuesta') sinAutores(v);
    if (v.fase === 'revelacion') rondas.set(v.ronda, v);
  });
  codigo = (await pedir(host, 'host:create')).code;
}

function sinAutores(v) {
  for (const o of v.opciones) assert.deepEqual(Object.keys(o).sort(), ['id', 'texto'], 'la votación no debe revelar autores');
}

const cuentas = { respuestas: 0, votos: 0, autovotosRechazados: 0, reconexiones: 0 };
class Bot {
  constructor(i, { callado = false } = {}) {
    Object.assign(this, { i, callado, nombre: NOMBRES[i], hecho: new Set() });
  }
  escuchar() {
    this.s = conectar();
    this.s.on('game:view', (v) => this.jugar(v));
  }
  async entrar() {
    this.escuchar();
    const r = await pedir(this.s, 'player:join', { code: codigo, name: this.nombre, avatar: AVATARES[this.i] });
    assert.ok(r.ok, `${this.nombre}: ${r.error}`);
    Object.assign(this, { playerId: r.playerId, token: r.token });
    return this;
  }
  async reconectar(ms) {
    this.s.close();
    await espera(ms);
    this.escuchar();
    const r = await pedir(this.s, 'player:resume', { code: codigo, playerId: this.playerId, token: this.token });
    assert.ok(r.ok, 'la reconexión debe funcionar');
    cuentas.reconexiones++;
  }
  async jugar(v) {
    this.vista = v;
    if (v.fase === 'votacion') sinAutores(v);
    const paso = `${v.ronda}-${v.fase}`;
    if (this.callado || this.hecho.has(paso)) return;
    this.hecho.add(paso);
    await espera(Math.random() * (sala ? 6000 : 300));
    if (v.fase === 'respuesta' && !v.miRespuesta) {
      if ((await pedir(this.s, 'game:action', { type: 'responder', texto: azar(RESPUESTAS), ronda: v.ronda })).ok) cuentas.respuestas++;
    } else if (v.fase === 'votacion' && !v.miVoto) {
      if (v.miOpcion) {
        const r = await pedir(this.s, 'game:action', { type: 'votar', opcion: v.miOpcion });
        assert.equal(r.ok, false, 'nadie puede votarse');
        cuentas.autovotosRechazados++;
      }
      const otra = azar(v.opciones.filter((o) => o.id !== v.miOpcion));
      if (otra && (await pedir(this.s, 'game:action', { type: 'votar', opcion: otra.id })).ok) cuentas.votos++;
    }
  }
}

const bots = [];
const iniciales = sala ? N : Math.max(3, N - 1);
for (let i = 0; i < iniciales; i++) bots.push(await new Bot(i, { callado: !sala && N > 3 && i === 1 }).entrar());
console.log(`Sala ${codigo}: ${bots.map((b) => b.nombre).join(', ')}`);

if (sala) {
  console.log('Los bots esperan a que empieces la partida. Ctrl+C para sacarlos.');
} else {
  assert.ok((await pedir(host, 'host:start')).ok);
  const hasta = async (cond) => { for (let i = 0; !cond(); i++) { assert.ok(i < 6000, 'la partida se ha quedado parada'); await espera(100); } };
  await hasta(() => vistaHost?.ronda === 2);
  await bots[0].reconectar(700);
  await hasta(() => vistaHost.ronda === 3);
  if (N > iniciales) {
    bots.push(await new Bot(N - 1).entrar());
    console.log(`${bots.at(-1).nombre} entra a mitad, en la ronda ${vistaHost.ronda}`);
  }
  await hasta(() => vistaHost.ronda === 5);
  await bots.at(-1).reconectar(1500);
  await hasta(() => vistaHost.fase === 'final');

  // Los puntos tienen que cuadrar con los votos de las 8 rondas.
  assert.equal(rondas.size, 8);
  assert.equal(new Set([...rondas.values()].map((v) => v.frase)).size, 8, 'no se repiten frases');
  const suma = {};
  for (const [r, v] of rondas) for (const o of v.opciones) {
    assert.equal(o.puntos, o.votos * (r === 8 ? 200 : 100));
    suma[o.autor] = (suma[o.autor] ?? 0) + o.puntos;
  }
  for (const j of vistaHost.clasificacion) assert.equal(j.puntos, suma[j.id] ?? 0, `puntos de ${j.name}`);
  console.log(vistaHost.clasificacion.map((j) => `  ${j.puesto}. ${j.name}: ${j.puntos}`).join('\n'));
  console.log('Todo cuadra.', cuentas);
  await pedir(host, 'host:close');
  process.exit(0);
}
