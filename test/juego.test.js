import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as conectar } from 'socket.io-client';
const historialDePrueba = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'historial-')), 'historial.json');
process.env.GRACIOSO_HISTORIAL = historialDePrueba(); // las pruebas no gastan las frases de verdad

import gracioso, { Juego, RONDAS } from '../server/juego.js';
import { cargarFrases, Historial } from '../server/frases.js';
import { RoomManager } from '../server/salas.js';

function partida(n = 3) {
  const reloj = { t: 0 };
  const ids = Array.from({ length: n }, (_, i) => `j${i}`);
  const juego = new Juego({
    players: ids.map((id) => ({ id, name: id, avatar: '🤖', connected: true })),
    api: { now: () => reloj.t, emit() {} },
    frases: Array.from({ length: RONDAS }, (_, i) => `frase ${i} ____`),
  });
  juego.tick(0);
  const pasar = (s) => { for (let i = 0; i < s * 4; i++) { reloj.t += 250; juego.tick(reloj.t); } };
  const responder = (id, texto = `de ${id}`) => juego.onAction(id, { type: 'responder', texto, ronda: juego.ronda });
  const votar = (id, autor) => juego.onAction(id, { type: 'votar', opcion: juego.opciones.find((o) => o.autor === autor)?.id });
  const puntos = () => Object.fromEntries(juego.clasificacion().map((j) => [j.id, j.puntos]));
  return { juego, ids, pasar, responder, votar, puntos };
}

test('ronda normal: se avanza al responder todos, no hay autovoto y cada voto son 100', () => {
  const { juego, ids, responder, votar, puntos } = partida();
  ids.forEach((id) => assert.ok(responder(id).ok));
  assert.equal(juego.fase, 'votacion');
  assert.equal(votar('j0', 'j0').ok, false);
  assert.ok(votar('j0', 'j1').ok);
  assert.equal(votar('j0', 'j2').ok, false, 'solo un voto');
  votar('j1', 'j2');
  votar('j2', 'j1');
  assert.equal(juego.fase, 'revelacion');
  assert.deepEqual(puntos(), { j0: 0, j1: 200, j2: 100 });
  assert.equal(juego.opciones.at(-1).autor, 'j1', 'la más votada va la última');
});

test('los autores no salen de ninguna vista hasta la revelación', () => {
  const { juego, ids, responder, votar } = partida();
  ids.forEach((id) => responder(id));
  for (const v of [juego.getHostView(), juego.getPlayerView('j0')]) {
    v.opciones.forEach((o) => assert.deepEqual(Object.keys(o), ['id', 'texto']));
  }
  votar('j0', 'j1'); votar('j1', 'j0'); votar('j2', 'j0');
  assert.ok(juego.getHostView().opciones.every((o) => o.nombre));
});

test('si alguien no responde, a los 60 s se sigue y vale lo que tuviera escrito', () => {
  const { juego, pasar, responder } = partida();
  responder('j0');
  juego.onAction('j1', { type: 'borrador', texto: 'a medias', ronda: 1 });
  pasar(59);
  assert.equal(juego.fase, 'respuesta');
  pasar(1.5);
  assert.equal(juego.fase, 'votacion');
  assert.deepEqual(juego.opciones.map((o) => o.texto).sort(), ['a medias', 'de j0']);
});

test('con menos de dos respuestas no se vota', () => {
  const { juego, pasar, responder } = partida();
  responder('j0');
  pasar(60.5);
  assert.equal(juego.fase, 'revelacion');
});

test('la última ronda vale doble y sin nadie jugando se llega al final', () => {
  const { juego, ids, pasar, responder, votar, puntos } = partida();
  while (juego.ronda < RONDAS) pasar(1);
  assert.deepEqual(puntos(), { j0: 0, j1: 0, j2: 0 });
  ids.forEach((id) => responder(id));
  votar('j0', 'j1'); votar('j1', 'j0'); votar('j2', 'j0');
  assert.deepEqual(puntos(), { j0: 400, j1: 200, j2: 0 });
  pasar(20);
  assert.equal(juego.fase, 'final');
});

test('un desconectado no bloquea, y sin nadie conectado el reloj se para', () => {
  const { juego, ids, pasar, responder } = partida();
  responder('j0'); responder('j1');
  juego.onPlayerConnection('j2', false);
  assert.equal(juego.fase, 'votacion');
  ids.forEach((id) => juego.onPlayerConnection(id, false));
  const antes = juego.getHostView().restanteMs;
  pasar(300);
  assert.equal(juego.fase, 'votacion');
  assert.equal(juego.getHostView().restanteMs, antes);
});

test('quien se va durante la votación no rompe la revelación', () => {
  const { juego, ids, responder, votar } = partida(4);
  ids.forEach((id) => responder(id));
  votar('j0', 'j3');
  juego.onPlayerLeft('j3');
  votar('j1', 'j0'); votar('j2', 'j0');
  assert.equal(juego.fase, 'revelacion');
  assert.equal(juego.getHostView().opciones.length, 4);
});

test('un doble clic en Siguiente no se salta dos pantallas', () => {
  const { juego, ids, responder, votar } = partida();
  ids.forEach((id) => responder(id));
  votar('j0', 'j1'); votar('j1', 'j0'); votar('j2', 'j0');
  assert.ok(juego.onAction('host', { type: 'siguiente', fase: 'revelacion' }).ok);
  assert.equal(juego.onAction('host', { type: 'siguiente', fase: 'revelacion' }).ok, false);
  assert.equal(juego.fase, 'clasificacion');
});

test('frases.json: cada frase tiene su hueco o es una pregunta', () => {
  const frases = cargarFrases(RONDAS);
  assert.ok(frases.length >= RONDAS);
  frases.forEach((f) => assert.match(f, /____|\?/));
});

test('un frases.json roto da un mensaje claro', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'frases-')), 'f.json');
  fs.writeFileSync(f, '["una" "dos"]');
  assert.throws(() => cargarFrases(8, f), (e) => /frases\.json/.test(e.publicMessage));
  fs.writeFileSync(f, '["una"]');
  assert.throws(() => cargarFrases(8, f), /al menos 8/);
});

test('las frases no se repiten aunque se cierre el juego, y al acabarse vuelven a salir todas', () => {
  const todas = Array.from({ length: 50 }, (_, i) => `f${i}`);
  const archivo = historialDePrueba();
  const salidas = [];
  for (let p = 0; p < 13; p++) {
    const h = new Historial(archivo); // como si se abriera el juego de nuevo
    const partida = h.elegir(todas, 8);
    assert.equal(new Set(partida).size, 8, 'en una misma partida nunca se repite');
    for (const f of partida) { h.marcar(f, todas); salidas.push(f); }
  }
  assert.equal(new Set(salidas.slice(0, 50)).size, 50, 'primero salen las 50');
  assert.equal(new Set(salidas.slice(50, 100)).size, 50, 'y luego otra vuelta completa');
  assert.notDeepEqual(salidas.slice(0, 50), salidas.slice(50, 100), 'con otro orden');
});

test('una partida a medias solo gasta las frases que han salido, y un historial roto no impide jugar', () => {
  const archivo = historialDePrueba();
  const todas = Array.from({ length: 20 }, (_, i) => `f${i}`);
  const h = new Historial(archivo);
  const partida = h.elegir(todas, 8);
  h.marcar(partida[0], todas);
  assert.deepEqual([...new Historial(archivo).usadas], [partida[0]]);
  fs.writeFileSync(archivo, '["f1');
  assert.equal(new Historial(archivo).elegir(todas, 8).length, 8);
});

test('salas: mínimo 3, entrar a mitad, máximo 8 y reconexión con los puntos', async () => {
  const http = createServer();
  const io = new Server(http);
  const salas = new RoomManager(io, { gracioso });
  await new Promise((r) => http.listen(0, r));
  const abiertos = [];
  const cliente = () => {
    const s = conectar(`http://localhost:${http.address().port}`, { transports: ['websocket'], forceNew: true });
    abiertos.push(s);
    s.on('game:view', (v) => { s.vista = v; });
    s.pedir = (ev, p = {}) => new Promise((r) => s.emit(ev, p, r));
    return s;
  };
  try {
    const host = cliente();
    const { code } = await host.pedir('host:create');
    const entrar = (name) => { const s = cliente(); return s.pedir('player:join', { code, name }).then((r) => ({ s, ...r })); };
    await entrar('A');
    const b = await entrar('B');
    assert.equal((await host.pedir('host:start')).ok, false);
    await entrar('C');
    assert.ok((await host.pedir('host:start')).ok);
    const tarde = await entrar('Tarde');
    assert.ok(tarde.ok, 'se puede entrar a mitad');
    assert.equal((await tarde.s.pedir('game:action', { type: 'responder', texto: 'ya estoy', ronda: 1 })).ok, true);
    for (const n of ['E', 'F', 'G', 'H']) assert.ok((await entrar(n)).ok);
    assert.equal((await entrar('I')).ok, false, 'máximo 8');

    salas.rooms.get(code).game.jugadores.get(b.playerId).puntos = 300;
    b.s.close();
    const b2 = cliente();
    assert.equal((await b2.pedir('player:resume', { code, playerId: b.playerId, token: 'mal' })).ok, false);
    assert.ok((await b2.pedir('player:resume', { code, playerId: b.playerId, token: b.token })).ok);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(b2.vista.clasificacion.find((j) => j.id === b.playerId).puntos, 300);
  } finally {
    abiertos.forEach((s) => s.close());
    clearInterval(salas.gc);
    salas.rooms.forEach((r) => r.stopGame());
    io.close();
  }
});
