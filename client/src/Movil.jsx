// El móvil como mando: entrar con nombre y avatar, responder y votar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { emitAck, storage, useEffectListener, useHub } from './useHub.js';
import { useWakeLock, vibrate } from './device.js';
import { Avatar, CabeceraRonda, Clasificacion, ElegirAvatar, Frase, Reconectando, Reloj, avatarAlAzar, ganadores, useRestante, votosTexto } from './comun.jsx';

export function Movil({ codigoInicial = '' }) {
  const [codigo, setCodigo] = useState(codigoInicial);
  const [yo, setYo] = useState(() => (codigoInicial ? storage.get(`jugador:${codigoInicial}`) : null));

  const volver = useCallback(async () => {
    const guardado = codigo && storage.get(`jugador:${codigo}`);
    if (!guardado) return;
    const res = await emitAck('player:resume', { code: codigo, ...guardado });
    // Solo se olvida la sesión si el servidor dice que ya no vale, no si la wifi ha fallado.
    if (!res.ok && !res.sinRespuesta) {
      storage.set(`jugador:${codigo}`, null);
      setYo(null);
    }
  }, [codigo]);
  const hub = useHub(volver);
  const { room, view, connected, closed } = hub;
  useWakeLock(Boolean(yo && room));
  useEffectListener(hub, (e) => {
    if (e.type === 'fase' && ['respuesta', 'votacion'].includes(e.fase)) vibrate(80);
  });

  if (closed) {
    return (
      <div className="pantalla centro">
        <h1>{closed}</h1>
        <button className="btn grande" onClick={() => location.assign(`/j/${codigo}`)}>Volver a entrar</button>
      </div>
    );
  }
  if (!yo) {
    return (
      <Entrar
        codigoInicial={codigo}
        alEntrar={(res) => {
          const sesion = { playerId: res.playerId, token: res.token };
          storage.set(`jugador:${res.code}`, sesion);
          setCodigo(res.code);
          setYo(sesion);
          history.replaceState(null, '', `/j/${res.code}`);
        }}
      />
    );
  }

  const red = <Reconectando connected={connected} />;
  const jugador = room?.players.find((p) => p.id === yo.playerId);
  if (!room || !jugador) return <div className="pantalla centro">{red}<p>Entrando en la sala…</p></div>;
  if (room.phase === 'playing' && view) return <>{red}<Partida view={view} yo={yo.playerId} accion={hub.action} /></>;

  const salir = async () => {
    await emitAck('player:leave');
    storage.set(`jugador:${codigo}`, null);
    location.assign('/join');
  };
  return <Espera jugador={jugador} room={room} red={red} salir={salir} />;
}

function Entrar({ codigoInicial, alEntrar }) {
  const perfil = storage.get('perfil') ?? {};
  const [codigo, setCodigo] = useState(codigoInicial);
  const [name, setName] = useState(perfil.name ?? '');
  const [avatar, setAvatar] = useState(perfil.avatar ?? avatarAlAzar());
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    const res = await emitAck('player:join', { code: codigo, name, avatar });
    setOcupado(false);
    if (!res.ok) return setError(res.error);
    storage.set('perfil', { name, avatar });
    alEntrar(res);
  };

  return (
    <form className="pantalla entrar-movil" onSubmit={enviar}>
      <h1 className="logo">El más <b>gracioso</b></h1>
      <label>
        Código de la sala
        <input className="campo-codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} autoCapitalize="characters" autoComplete="off" autoCorrect="off" required />
      </label>
      <label>
        Tu nombre
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoComplete="off" required />
      </label>
      <ElegirAvatar valor={avatar} alElegir={setAvatar} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn grande" disabled={ocupado || !name.trim() || codigo.length !== 4}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
    </form>
  );
}

function Espera({ jugador, room, red, salir }) {
  const [cambiando, setCambiando] = useState(false);
  const cambiar = (avatar) => {
    setCambiando(false);
    storage.set('perfil', { name: jugador.name, avatar });
    emitAck('player:update', { avatar });
  };
  return (
    <div className="pantalla centro espera">
      {red}
      <button className="mi-avatar" onClick={() => setCambiando(!cambiando)} aria-expanded={cambiando}>
        <Avatar emoji={jugador.avatar} />
        <span>Cambiar avatar</span>
      </button>
      {cambiando && <ElegirAvatar valor={jugador.avatar} alElegir={cambiar} />}
      <h1>Estás dentro, {jugador.name}</h1>
      <p>Sois {room.players.length}. La partida se empieza desde la pantalla grande.</p>
      <button className="enlace" onClick={salir}>Salir de la sala</button>
    </div>
  );
}

function Partida({ view, yo, accion }) {
  const restante = useRestante(view);
  const { fase } = view;
  const mio = view.clasificacion.find((j) => j.id === yo);

  if (fase === 'final') {
    const g = ganadores(view.clasificacion);
    const gano = g.some((j) => j.id === yo);
    return (
      <div className="pantalla movil">
        <h1 className="ganador">{gano ? (g.length > 1 ? '¡Empate en lo más alto!' : '¡Eres lo más gracioso de la noche!') : `Has quedado en el puesto ${mio?.puesto}`}</h1>
        <Clasificacion lista={view.clasificacion} yo={yo} />
      </div>
    );
  }
  return (
    <div className={`pantalla movil ${fase}`}>
      <header>
        <CabeceraRonda view={view} />
        <strong className="mis-puntos">{mio?.puntos ?? 0} puntos</strong>
      </header>
      {['respuesta', 'votacion'].includes(fase) && <Reloj restante={restante} duracion={view.duracionMs} />}
      {fase !== 'clasificacion' && <Frase texto={view.frase} />}
      {fase === 'respuesta' && <Responder key={view.ronda} view={view} accion={accion} />}
      {fase === 'votacion' && <Votar key={view.ronda} view={view} accion={accion} />}
      {fase === 'revelacion' && <MiResultado view={view} />}
      {fase === 'clasificacion' && <Clasificacion lista={view.clasificacion} yo={yo} />}
    </div>
  );
}

function Responder({ view, accion }) {
  const [texto, setTexto] = useState(view.miBorrador);
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const enviado = useRef(view.miBorrador);

  // Se va guardando lo escrito: si se acaba el tiempo o se bloquea el móvil, no se pierde.
  useEffect(() => {
    if (texto === enviado.current) return;
    const id = setTimeout(() => {
      enviado.current = texto;
      accion({ type: 'borrador', texto, ronda: view.ronda });
    }, 250);
    return () => clearTimeout(id);
  }, [texto]);

  if (view.miRespuesta) {
    return (
      <div className="listo" role="status">
        <p className="tarjeta">{view.miRespuesta}</p>
        <p>Enviada. Esperando al resto.</p>
      </div>
    );
  }
  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    const res = await accion({ type: 'responder', texto, ronda: view.ronda });
    setOcupado(false);
    setError(res.ok ? null : res.error);
  };
  return (
    <form className="responder" onSubmit={enviar}>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (texto.trim() && !ocupado) enviar(e); } }}
        maxLength={view.maxRespuesta}
        rows={3}
        enterKeyHint="send"
        aria-label="Tu respuesta"
        placeholder="Tu respuesta"
      />
      <p className="cuenta">{texto.length}/{view.maxRespuesta}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn grande" disabled={ocupado || !texto.trim()}>Enviar</button>
    </form>
  );
}

function Votar({ view, accion }) {
  const [error, setError] = useState(null);
  const votar = async (opcion) => {
    const res = await accion({ type: 'votar', opcion });
    setError(res.ok ? null : res.error);
  };
  return (
    <div className="votar">
      <p>{view.miVoto ? 'Voto enviado. Esperando al resto.' : 'Toca la que más te haga reír'}</p>
      {view.opciones.map((o) => {
        const mia = o.id === view.miOpcion;
        return (
          <button key={o.id} className={`tarjeta ${o.id === view.miVoto ? 'votada' : ''}`} disabled={mia || Boolean(view.miVoto)} onClick={() => votar(o.id)}>
            {o.texto}
            {mia && <small>Es la tuya</small>}
          </button>
        );
      })}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function MiResultado({ view }) {
  const mia = view.opciones.find((o) => o.id === view.miOpcion);
  // El resultado espera a que la pantalla grande termine de destapar, para no chivarlo.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const falta = view.opciones.length * 2000 - (view.duracionMs - view.restanteMs);
    const id = setTimeout(() => setVisible(true), Math.max(0, falta));
    return () => clearTimeout(id);
  }, []);
  if (!visible) return <p className="grande">Mira la pantalla grande</p>;
  if (!mia) return <p className="grande">Esta ronda no has respondido</p>;
  return (
    <div className="listo">
      <p className="tarjeta">{mia.texto}</p>
      <p className="grande">{view.opciones.length < 2 ? 'Esta ronda no se ha votado' : `${votosTexto(mia.votos)}, +${mia.puntos} puntos`}</p>
    </div>
  );
}
