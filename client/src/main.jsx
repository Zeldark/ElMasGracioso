import { createRoot } from 'react-dom/client';
import { PantallaGrande } from './PantallaGrande.jsx';
import { Movil } from './Movil.jsx';
import { unlockAudioOnGesture } from './sfx.js';
import './estilos.css';

unlockAudioOnGesture();

// Rutas: /host = pantalla grande · /j/ABCD = móvil que entra en la sala ABCD · /join = móvil sin código
function App() {
  const ruta = location.pathname;
  if (ruta.startsWith('/host')) return <PantallaGrande />;
  const sala = ruta.match(/^\/j\/([A-Za-z]{4})/);
  if (sala || ruta.startsWith('/join')) return <Movil codigoInicial={sala?.[1].toUpperCase()} />;
  return (
    <div className="pantalla centro">
      <h1 className="logo">El más <b>gracioso</b></h1>
      <a className="btn grande" href="/host">Soy la pantalla grande</a>
      <a className="btn grande suave" href="/join">Entrar con un código</a>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
