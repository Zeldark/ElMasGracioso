// Carga frases.json. Se lee al empezar cada partida: los cambios valen sin reiniciar.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ARCHIVO = fileURLToPath(new URL('../frases.json', import.meta.url));

export function cargarFrases(minimo, archivo = ARCHIVO) {
  const fallo = (msg) => Object.assign(new Error(msg), { publicMessage: msg });
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(archivo, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw fallo(`No se puede leer frases.json. Revisa comas y comillas (${e.message})`);
  }
  if (!Array.isArray(datos)) throw fallo('frases.json tiene que ser una lista de frases entre corchetes');
  const frases = [...new Set(datos.filter((f) => typeof f === 'string').map((f) => f.trim()).filter(Boolean))];
  if (frases.length < minimo) throw fallo(`frases.json necesita al menos ${minimo} frases distintas y tiene ${frases.length}`);
  return frases;
}

export function barajar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Elige n frases sin repetir. `usadas` recuerda las de partidas anteriores de la misma sala. */
export function elegirFrases(frases, n, usadas = new Set()) {
  let libres = frases.filter((f) => !usadas.has(f));
  if (libres.length < n) {
    // Ya han salido casi todas: primero las que faltan y después se vuelve a empezar.
    usadas.clear();
    libres = [...barajar(libres), ...barajar(frases.filter((f) => !libres.includes(f)))];
  } else {
    libres = barajar(libres);
  }
  const elegidas = libres.slice(0, n);
  elegidas.forEach((f) => usadas.add(f));
  return elegidas;
}
