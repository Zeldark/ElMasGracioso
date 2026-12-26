// Piezas que comparten la pantalla grande y el móvil.
import { useEffect, useState } from 'react';

const AVATARES = ['🥳', '🎩', '🦄', '🐸', '🍾', '🦊', '🐼', '🤖', '👻', '🐙', '🦖', '🐧', '🌟', '🐲', '🧙', '🦉'];
export const avatarAlAzar = () => AVATARES[Math.floor(Math.random() * AVATARES.length)];

export function Avatar({ emoji }) {
  const i = AVATARES.indexOf(emoji);
  if (i < 0) return <span className="avatar">{emoji}</span>;
  return <img className="avatar" src={`/avatares/avatar-${String(i + 1).padStart(2, '0')}.png`} alt="" draggable={false} />;
}

export function ElegirAvatar({ valor, alElegir }) {
  return (
    <div className="elegir-avatar" role="radiogroup" aria-label="Avatar">
      {AVATARES.map((a, i) => (
        <button type="button" key={a} role="radio" aria-checked={a === valor} aria-label={`Avatar ${i + 1}`} onClick={() => alElegir(a)}>
          <Avatar emoji={a} />
        </button>
      ))}
    </div>
  );
}

/** La frase, con el hueco dibujado como una línea. */
export function Frase({ texto }) {
  const trozos = texto.split(/_{2,}/);
  return (
    <h2 className="frase">
      {trozos.map((t, i) => (
        <span key={i}>{i > 0 && <i className="hueco" aria-label="hueco" />}{t}</span>
      ))}
    </h2>
  );
}

/** Milisegundos que quedan. El reloj corre en cada pantalla: el servidor solo avisa cuando algo cambia. */
export function useRestante(view) {
  const [ahora, setAhora] = useState(() => performance.now());
  const [fin, setFin] = useState(null);
  useEffect(() => {
    const t = performance.now();
    setAhora(t);
    setFin(view?.restanteMs == null ? null : t + view.restanteMs);
  }, [view]);
  useEffect(() => {
    const id = setInterval(() => setAhora(performance.now()), 200);
    return () => clearInterval(id);
  }, []);
  return fin == null ? null : Math.max(0, fin - ahora);
}

export function Reloj({ restante, duracion }) {
  if (restante == null) return null;
  const s = Math.ceil(restante / 1000);
  return (
    <div className={`reloj ${s <= 10 ? 'prisa' : ''}`} role="timer" aria-label={`Quedan ${s} segundos`}>
      <span className="barra"><span style={{ transform: `scaleX(${Math.min(1, restante / duracion)})` }} /></span>
      <strong>{s}</strong>
    </div>
  );
}

export const CabeceraRonda = ({ view }) => (
  <p className="ronda">
    Ronda {view.ronda} de {view.rondas}
    {view.doble && <span className="doble">Vale doble</span>}
  </p>
);

export function Clasificacion({ lista, yo }) {
  return (
    <ol className="clasificacion">
      {lista.map((j) => (
        <li key={j.id} className={`${j.puesto === 1 && j.puntos ? 'primero' : ''} ${j.id === yo ? 'yo' : ''}`}>
          <span className="puesto">{j.puesto}</span>
          <Avatar emoji={j.avatar} />
          <span className="nombre">{j.name}</span>
          <strong>{j.puntos}</strong>
        </li>
      ))}
    </ol>
  );
}

export const ganadores = (lista) => lista.filter((j) => j.puesto === 1 && j.puntos > 0);
export const juntar = (nombres) => new Intl.ListFormat('es', { type: 'conjunction' }).format(nombres);
export const votosTexto = (n) => (n === 1 ? '1 voto' : `${n} votos`);
export const Reconectando = ({ connected }) => !connected && <div className="aviso-red" role="status">Reconectando…</div>;
