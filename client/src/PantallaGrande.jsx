// Pantalla grande (/host): crea la sala, enseña el QR y va mostrando la partida.
import { useCallback, useEffect, useRef, useState } from 'react';
import { emitAck, storage, useEffectListener, useHub } from './useHub.js';
import { QRCode } from './QRCode.jsx';
import { MuteButton } from './MuteButton.jsx';
import { useWakeLock } from './device.js';
import { useMusic } from './music.js';
import { sfx } from './sfx.js';
import { Avatar, CabeceraRonda, Clasificacion, Frase, Reconectando, Reloj, ganadores, juntar, useRestante, votosTexto } from './comun.jsx';

/** Dirección para los móviles: la IP del PC en la wifi, aunque aquí se haya abierto como 127.0.0.1. */
function useDireccion() {
  const [base, setBase] = useState(location.origin);
  const [redes, setRedes] = useState([]);
  useEffect(() => {
    fetch('/api/info')
      .then((r) => r.json())
      .then(({ publicUrl, lan }) => {
        if (publicUrl) return setBase(publicUrl.replace(/\/$/, ''));
        if (['localhost', '127.0.0.1', '::1'].includes(location.hostname) && lan?.length) {
          const urls = lan.map((ip) => `${location.protocol}//${ip}:${location.port}`);
          setRedes(urls);
          setBase(urls[0]);
        }
      })
      .catch(() => {});
  }, []);
  return [base, redes, setBase];
}

export function PantallaGrande() {
  const [error, setError] = useState(null);
  const volver = useCallback(async () => {
    const guardada = storage.get('host');
    if (guardada) {
      const res = await emitAck('host:resume', guardada);
      if (res.ok || res.sinRespuesta) return;
    }
    const res = await emitAck('host:create', { gameId: 'gracioso' });
    if (res.ok) storage.set('host', { code: res.code, hostToken: res.hostToken });
    else setError(res.error);
  }, []);
  const hub = useHub(volver);
  const { room, view, connected } = hub;
  const [base, redes, setBase] = useDireccion();
  useWakeLock(Boolean(room));
  useMusic(room?.phase === 'lobby' ? 'lobby' : null);
  useEffectListener(hub, (e) => {
    if (e.type === 'hecho') sfx('hecho');
    if (e.type === 'fase') sfx(e.fase);
  });

  const empezar = async () => {
    const res = await emitAck('host:start');
    setError(res.ok ? null : res.error);
  };
  const salaNueva = async () => {
    await emitAck('host:close');
    storage.set('host', null);
    location.reload();
  };

  if (!room) return <div className="pantalla centro"><p>{error ?? (connected ? 'Creando la sala…' : 'Conectando…')}</p></div>;

  const url = `${base}/j/${room.code}`;
  if (room.phase === 'playing' && view) {
    return (
      <>
        <Reconectando connected={connected} />
        <Partida view={view} room={room} url={url} accion={hub.action} empezar={empezar} error={error} />
        <MuteButton />
      </>
    );
  }

  const faltan = room.minPlayers - room.players.length;
  return (
    <div className="pantalla sala">
      <Reconectando connected={connected} />
      <header>
        <h1 className="logo">El más <b>gracioso</b></h1>
        <p>Completa la frase. Gana quien más haga reír.</p>
      </header>
      <main>
        <section className="entrar">
          <QRCode text={url} size={320} />
          <p>Escanea con el móvil o entra en <strong>{base.replace(/^https?:\/\//, '')}/join</strong></p>
          <p className="codigo">{room.code}</p>
          {redes.length > 1 && (
            <label className="redes">
              ¿Los móviles no conectan? Prueba otra red{' '}
              <select value={base} onChange={(e) => setBase(e.target.value)}>
                {redes.map((r) => <option key={r} value={r}>{r.replace(/^https?:\/\//, '')}</option>)}
              </select>
            </label>
          )}
        </section>
        <section className="dentro">
          <h2>Jugadores <span>{room.players.length} de {room.maxPlayers}</span></h2>
          <ul>
            {room.players.map((p) => (
              <li key={p.id} className={p.connected ? '' : 'fuera'}>
                <Avatar emoji={p.avatar} />
                <span className="nombre">{p.name}</span>
                <button className="quitar" onClick={() => emitAck('host:kick', { playerId: p.id })} aria-label={`Sacar a ${p.name}`}>✕</button>
              </li>
            ))}
          </ul>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn grande" disabled={faltan > 0} onClick={empezar}>
            {faltan > 0 ? `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan} para empezar` : 'Empezar'}
          </button>
          <button className="enlace" onClick={salaNueva}>Crear otra sala</button>
        </section>
      </main>
      <MuteButton />
    </div>
  );
}

function Partida({ view, room, url, accion, empezar, error }) {
  const restante = useRestante(view);
  const { fase } = view;
  const s = restante == null ? null : Math.ceil(restante / 1000);
  useEffect(() => {
    if (['respuesta', 'votacion'].includes(fase) && s > 0 && s <= 5) sfx('tick');
  }, [s, fase]);

  const terminar = () => emitAck('host:lobby');
  const cabe = room.players.length < room.maxPlayers;

  if (fase === 'final') {
    const g = ganadores(view.clasificacion);
    return (
      <div className="pantalla final">
        <p className="ronda">{g.length > 1 ? 'Empate. Los más graciosos sois' : 'El premio a lo más gracioso es para'}</p>
        <h1 className="ganador">{g.length ? juntar(g.map((j) => j.name)) : 'Nadie. Qué noche más triste.'}</h1>
        <div className="podio">{g.map((j) => <Avatar key={j.id} emoji={j.avatar} />)}</div>
        <Clasificacion lista={view.clasificacion} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="botones">
          <button className="btn" onClick={empezar}>Otra partida</button>
          <button className="btn suave" onClick={terminar}>Volver a la sala</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`pantalla partida ${fase}`}>
      <header>
        <CabeceraRonda view={view} />
        {['respuesta', 'votacion'].includes(fase) && <Reloj restante={restante} duracion={view.duracionMs} />}
        <span className="unirse">{cabe && <>Entra cuando quieras. Sala <strong>{room.code}</strong></>}</span>
      </header>
      {fase === 'clasificacion' ? (
        <main><h2 className="titulo">Clasificación</h2><Clasificacion lista={view.clasificacion} /></main>
      ) : (
        <main>
          <Frase texto={view.frase} />
          {fase === 'respuesta' && (
            <div className="escribiendo">
              {cabe && <QRCode text={url} size={170} />}
              <Pendientes view={view} texto="Escribid la respuesta en el móvil" />
            </div>
          )}
          {fase === 'votacion' && (
            <>
              <ul className={`respuestas n${view.opciones.length}`}>
                {view.opciones.map((o) => <li key={o.id} className="tarjeta"><p>{o.texto}</p></li>)}
              </ul>
              <Pendientes view={view} texto="Votad la más graciosa" />
            </>
          )}
          {fase === 'revelacion' && <Revelacion view={view} />}
        </main>
      )}
      <footer>
        <button className="enlace" onClick={terminar}>Terminar partida</button>
        {['revelacion', 'clasificacion'].includes(fase) && (
          <button className="btn" onClick={() => accion({ type: 'siguiente', fase })}>Siguiente</button>
        )}
      </footer>
    </div>
  );
}

/** Quién ha hecho ya su parte. No dice qué ha escrito ni a quién ha votado. */
function Pendientes({ view, texto }) {
  return (
    <div className="pendientes">
      <p>{texto}</p>
      <ul>
        {view.clasificacion.map((j) => (
          <li key={j.id} className={`${view.hechos.includes(j.id) ? 'hecho' : ''} ${j.conectado ? '' : 'fuera'}`}>
            <Avatar emoji={j.avatar} />
            <span>{j.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Va destapando de menos a más votada. Si se recarga la página a medias, retoma por donde iba. */
function Revelacion({ view }) {
  const { opciones } = view;
  const total = opciones.length;
  const transcurrido = useRef(performance.now() - (view.duracionMs - view.restanteMs));
  const destapadas = () => Math.min(total, Math.floor((performance.now() - transcurrido.current) / 2000) + 1);
  const [n, setN] = useState(destapadas);
  useEffect(() => {
    const id = setInterval(() => setN(destapadas()), 100);
    return () => clearInterval(id);
  }, [total]);
  useEffect(() => { if (total) sfx(n === total ? 'remate' : 'revelar'); }, [n]);

  if (total === 0) return <p className="vacio">Nadie ha escrito nada. A la siguiente.</p>;
  const mejor = Math.max(...opciones.map((o) => o.votos));
  return (
    <>
      {total === 1 && <p className="vacio">Solo hay una respuesta, así que no se vota.</p>}
      <ul className={`respuestas n${total}`}>
        {opciones.map((o, i) => {
          const vista = i < n;
          return (
            <li key={o.id} className={`tarjeta ${vista ? 'vista' : ''} ${n === total && mejor > 0 && o.votos === mejor ? 'mejor' : ''}`}>
              <p>{o.texto}</p>
              <div className="autor">
                {vista && (
                  <>
                    <Avatar emoji={o.avatar} />
                    <span className="nombre">{o.nombre}</span>
                    <strong>{total > 1 ? `${votosTexto(o.votos)}${o.puntos ? ` · +${o.puntos}` : ''}` : ''}</strong>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
