// Carga frases.json. Se lee al empezar cada partida: los cambios valen sin reiniciar.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ARCHIVO = fileURLToPath(new URL('../frases.json', import.meta.url));
const HISTORIAL = fileURLToPath(new URL('../historial.json', import.meta.url));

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

/**
 * Recuerda en historial.json qué frases han salido ya, para no repetirlas aunque se cierre el juego.
 * Cuando han salido todas, se vacía y se vuelve a empezar con otro orden.
 */
export class Historial {
  constructor(archivo = process.env.GRACIOSO_HISTORIAL || HISTORIAL) {
    this.archivo = archivo;
    try {
      const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
      this.usadas = new Set(Array.isArray(datos) ? datos : []);
    } catch {
      this.usadas = new Set(); // la primera vez no existe
    }
  }

  /** Elige n frases al azar: primero las que no han salido y, si no llegan, se completa con el resto. */
  elegir(frases, n) {
    const nuevas = frases.filter((f) => !this.usadas.has(f));
    const yaVistas = frases.filter((f) => this.usadas.has(f));
    return [...barajar(nuevas), ...barajar(yaVistas)].slice(0, n);
  }

  /** Se llama al salir la frase en pantalla: si se deja la partida a medias, las demás no se gastan. */
  marcar(frase, frases) {
    this.usadas.add(frase);
    if (frases.every((f) => this.usadas.has(f))) this.usadas.clear();
    try {
      // Se escribe aparte y se cambia de golpe, para que un cierre a medias no lo estropee.
      fs.writeFileSync(`${this.archivo}.tmp`, JSON.stringify([...this.usadas]));
      fs.renameSync(`${this.archivo}.tmp`, this.archivo);
    } catch (e) {
      console.error(`No se ha podido guardar historial.json: ${e.message}`);
    }
  }
}
