# Dibuja y adivina

Un juego de dibujar y adivinar para reuniones familiares. Un computador o televisor hace de **host** y muestra el dibujo en grande. Cada persona juega desde su celular, sin instalar nada.

- En cada turno, una persona elige una de tres palabras y la dibuja con el dedo en su teléfono.
- El dibujo aparece en vivo en la pantalla grande y en los teléfonos de los demás.
- Los demás escriben qué creen que es. El turno sigue hasta que todos adivinen, o hasta que el host lo salte.
- Vale más adivinar primero: 100 puntos el primero, 80 el segundo, 65 el tercero, 55 el cuarto, 50 el quinto y 40 los demás.
- Si prefieren jugar contra el reloj, en la sala se puede poner un límite de 60, 90 o 120 segundos por turno.
- Quien dibuja gana 25 puntos por cada persona que adivina.
- Con el tiempo se destapan algunas letras como pista: sin límite, una cada 30 segundos, hasta la mitad de la palabra.
- Si alguien escribe una palabra casi bien, solo esa persona ve el aviso "¡casi!", para no regalarle la respuesta a los demás.
- Hay palabras navideñas, palabras de todo tipo o una mezcla de las dos.
- **Palabras de la familia:** mientras esperan en la sala, cada quien escribe desde su teléfono hasta 10 palabras propias, como apodos, lugares o chistes de la casa. Nadie más las ve, ni siquiera la pantalla grande, que solo muestra cuántas hay. Si quedan sin usar, una de las tres opciones de cada turno es de la familia, y se prefieren las que no escribió quien dibuja.
- **Balde de pintura:** rellena una zona cerrada con el color elegido. Se deshace como cualquier trazo.
- **Sonido:** efectos para cada momento (alguien entra, empieza un turno, alguien adivina, se destapa una pista, se revela la palabra) y una música de fondo suave en la pantalla grande. "Efectos" y "Música" se apagan aparte. En los teléfonos hay un botón 🔊 y el teléfono vibra cuando te toca dibujar o adivinas.
- **Galería:** al final, la pantalla grande muestra todos los dibujos de la partida, uno cada 7 segundos, con su palabra, su autor y cuántas personas lo adivinaron.

Usa la misma base que [stop-en-vivo](https://github.com/Juanm0331123/stop-en-vivo) y [bingo-nochebuena](https://github.com/Juanm0331123/bingo-nochebuena): Node.js sin dependencias, código QR para entrar, actualizaciones en vivo y clave del host.

## Opción 1: en la red de la casa

1. Instala [Node.js](https://nodejs.org/es/download) 20 o más reciente.
2. Haz doble clic en `iniciar.bat` (Windows) o ejecuta `npm start`.
3. Se abre la pantalla del host en `http://localhost:2414/host`. Las personas escanean el código QR desde sus teléfonos, conectados al mismo Wi-Fi.

Si los teléfonos no cargan la página, revisa que el firewall de Windows permita el puerto 2414 y que la red esté como *privada*.

## Opción 2: en un servidor de internet (Render)

Sirve para jugar desde cualquier casa sin depender del Wi-Fi.

1. Sube este repositorio a tu cuenta de GitHub.
2. En [Render](https://render.com), entra a **New > Blueprint** y elige el repositorio. Render lee `render.yaml`.
3. Render te pide `DIBUJO_CLAVE_HOST`. Escribe una clave que solo conozca quien maneja el juego.
4. Cuando el servicio diga *Live*, abre `https://tu-servicio.onrender.com/host` y escribe la clave. Los demás entran escaneando el QR.

El plan gratis de Render se duerme después de 15 minutos sin visitas, y la primera visita tarda en despertarlo. Ábrelo unos minutos antes de jugar. La partida vive en la memoria del servidor. Si el servidor se reinicia, los teléfonos vuelven a entrar solos con su nombre y la pantalla del host se reconecta, pero los puntos se pierden. **Cada vez que se sube un cambio a GitHub, Render reinstala el juego y lo reinicia**: no subas cambios con una partida en curso, o apaga *Auto-Deploy* en Settings del servicio en Render y despliega a mano con *Manual Deploy*.

## Seguridad

- En la red de la casa, solo el computador que sirve el juego abre la pantalla del host.
- Con `DIBUJO_CLAVE_HOST`, quien escriba la clave también puede manejar el juego desde otro aparato. La sesión queda en una cookie `HttpOnly` y `SameSite=Strict`. Después de 10 intentos fallidos hay que esperar 10 minutos.
- En internet, el servidor no arranca sin la clave.
- Los trazos se validan en el servidor: colores y grosores permitidos, puntos dentro de la hoja y un tope de tamaño por dibujo.

## Ajustes

| Variable | Para qué sirve |
| --- | --- |
| `DIBUJO_PUERTO` | Puerto local. Por defecto 2414. En Render se usa `PORT`. |
| `DIBUJO_CLAVE_HOST` | Clave para abrir `/host` desde otro aparato. Obligatoria en internet. |
| `DIBUJO_URL` | Dirección pública que muestra el QR, por ejemplo la de un túnel. En Render se toma sola. |
| `DIBUJO_PAUSAS` | JSON con los milisegundos para elegir palabra y para ver la respuesta, por ejemplo `{"elegir":15000,"revelar":7000}`. |

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `servidor.js` | Servidor HTTP, canales en vivo, clave del host y código QR. |
| `mesa.js` | Reglas del juego: turnos, palabras, trazos, aciertos y puntos. |
| `palabras.js` | Las listas de palabras y la comparación sin tildes. |
| `red.js`, `qr.mjs` | Direcciones de la red local y generador de QR, tomados de stop-en-vivo. |
| `publico/` | Pantallas del host y del jugador, el lienzo y los sonidos. |
| `pruebas/` | Pruebas de las reglas, de la clave y de una partida completa por la red (`npm test`). |

## Licencia

MIT. Parte del código y las fuentes vienen de stop-en-vivo, de Juan Miguel León Gómez, también con licencia MIT.
