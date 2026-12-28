# El más gracioso 🎤

Juego de fiesta para 3 a 8 personas adultas. Sale una frase con un hueco, cada uno la completa desde el móvil y entre todos votáis la respuesta más graciosa sin saber de quién es.

Forma parte de [GamingHub](https://github.com/Zeldark/GamingHub), que lo descarga y lo abre solo. También se puede jugar por separado.

## Cómo jugar

1. Instala [Node.js](https://nodejs.org) (botón **LTS**, versión 20.19 o superior).
2. En GitHub, **Code → Download ZIP**, y descomprímelo.
3. Doble clic en **`Jugar.bat`** (en Mac, **`Jugar.command`**). La primera vez necesita internet.
4. Escanead el QR con los móviles, en la **misma wifi** que el PC. Cada uno pone su nombre y elige avatar.

## Reglas

- Son 8 rondas. En cada una hay 60 segundos para responder y 30 para votar.
- Los votos son anónimos y nadie puede votar su propia respuesta.
- Cada voto son 100 puntos. En la última ronda, 200.
- Al acabarse el tiempo cuenta lo que tuvieras escrito. Si hay menos de dos respuestas, esa ronda no se vota.
- Se puede entrar con la partida empezada, desde 0 puntos.
- Si un móvil se bloquea o recarga la página, vuelve a su sitio con sus puntos.

## Cambiar las frases

Están en [`frases.json`](frases.json): una lista de textos entre comillas, separados por comas. El hueco se escribe `____`, y también valen preguntas sin hueco. Hacen falta al menos 8, y los cambios valen desde la siguiente partida.

Si juegas desde GamingHub, edítalas **aquí, en GitHub**: el hub reemplaza su copia al actualizar.

## Frases sin repetir

El juego guarda en `historial.json` las frases que ya han salido, así que no se repiten aunque lo cierres. Cuando han salido todas, vuelve a barajarlas y empieza de nuevo. Para empezar antes, borra ese archivo con el juego cerrado.

## Desarrollo

```bash
npm install
npm run dev      # servidor en el 3300 y web en http://localhost:5173/host
npm test         # reglas, salas y reconexión
npm run build && npm start
npm run bots -- http://localhost:3300 8        # partida completa con bots
npm run bots -- http://localhost:3300 4 ABCD   # 4 bots entran en tu sala
```

- `server/index.js`: servidor web. Usa `PORT` (3300 por defecto).
- `server/salas.js`: salas, jugadores y reconexión, adaptado de ZelkaFiveMin.
- `server/juego.js`: reglas y lo que ve cada pantalla.
- `client/src/`: pantalla grande (`PantallaGrande.jsx`) y móvil (`Movil.jsx`).

La tipografía es Fredoka, con licencia OFL (`client/public/fuentes/OFL.txt`).
