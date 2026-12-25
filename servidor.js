import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ErrorDeJuego, Mesa, PAUSAS, TIEMPOS, VUELTAS } from './mesa.js';
import { MAZOS } from './palabras.js';
import { qrcode } from './qr.mjs';
import { direcciones, esEstePC, ipsPropias } from './red.js';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const PUBLICO = join(RAIZ, 'publico');
const PUERTO = Number(process.env.DIBUJO_PUERTO ?? process.env.PORT ?? 2414);
// Render da la dirección pública en RENDER_EXTERNAL_URL; DIBUJO_URL manda si está.
const URL_PUBLICA = process.env.DIBUJO_URL ?? process.env.RENDER_EXTERNAL_URL;
const EN_LA_NUBE = Boolean(process.env.RENDER);
const CLAVE_HOST = process.env.DIBUJO_CLAVE_HOST ?? '';
if (EN_LA_NUBE && !CLAVE_HOST) {
  console.error('En internet hace falta DIBUJO_CLAVE_HOST: sin ella nadie podría manejar el juego.');
  process.exit(1);
}
if (URL_PUBLICA && !/^https?:\/\/[^/\s]+\/*$/.test(URL_PUBLICA)) {
  console.error('DIBUJO_URL debe ser solo la dirección pública, por ejemplo https://mi-pc.ejemplo.net');
  process.exit(1);
}
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
};

const catalogo = { vueltas: VUELTAS, tiempos: TIEMPOS, mazos: Object.fromEntries(Object.entries(MAZOS).map(([k, m]) => [k, m.nombre])) };
const publicoConectado = new Map();
// Claves de quienes el host sacó o se salieron: esos no vuelven a entrar solos.
const sacados = new Set();
const motivo = (clave) => (sacados.has(clave) ? 'sacado' : 'desconocido');
const hostsConectados = new Set();
const enviar = (res, evento, datos) => res.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);

const PUBLICA = URL_PUBLICA?.replace(/\/+$/, '');
const buscarRedes = async () => {
  // En un servidor de internet las direcciones internas no le sirven a nadie.
  const locales = EN_LA_NUBE ? [] : await direcciones(PUERTO);
  return PUBLICA ? [{ nombre: 'Internet', url: PUBLICA, internet: true }, ...locales] : locales;
};
let redes = await buscarRedes();

const mesa = new Mesa({
  pausas: { ...PAUSAS, ...JSON.parse(process.env.DIBUJO_PAUSAS ?? '{}') },
  alCambiar() {
    const vista = { ...mesa.vistaHost(), redes };
    for (const res of hostsConectados) enviar(res, 'estado', vista);
    for (const [res, id] of publicoConectado) {
      const jugador = mesa.jugadores.get(id);
      if (jugador && jugador.clave === res.clave) {
        enviar(res, 'estado', mesa.vistaJugador(jugador));
      } else {
        publicoConectado.delete(res);
        if (jugador) jugador.conexiones -= 1;
        // Si la persona existe pero cambió la clave, entró desde otro aparato.
        enviar(res, 'fuera', { motivo: jugador ? 'otro-aparato' : motivo(res.clave) });
        res.end();
      }
    }
  },
  // Los trazos van aparte del estado: llegan muchas veces por segundo.
  alDibujo(evento, datos) {
    const texto = `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
    for (const res of hostsConectados) res.write(texto);
    for (const res of publicoConectado.keys()) res.write(texto);
  },
});

// -- Acciones --------------------------------------------------------------

const delJugador = {
  elegir: (j, d) => mesa.elegir(j, d.cual),
  trazo: (j, d) => mesa.trazar(j, d),
  rellenar: (j, d) => mesa.rellenar(j, d),
  palabra: (j, d) => mesa.agregarPalabra(j, d.texto),
  'quitar-palabra': (j, d) => mesa.quitarPalabra(j, d.texto),
  deshacer: (j) => mesa.deshacer(j),
  borrar: (j) => mesa.borrar(j),
  adivinar: (j, d) => mesa.adivinar(j, d.texto),
  salir: (j) => { sacados.add(j.clave); return mesa.quitar(j.id); },
};
const delHost = {
  configurar: (d) => mesa.configurar(d),
  empezar: () => mesa.empezar(),
  saltar: () => mesa.saltar(),
  terminar: () => mesa.terminar(),
  nueva: () => mesa.nuevaPartida(),
  reiniciar: () => mesa.reiniciarTodo(),
  quitar: (d) => {
    const clave = mesa.jugadores.get(d.id)?.clave;
    if (clave) sacados.add(clave);
    return mesa.quitar(d.id);
  },
  'borrar-palabras': () => mesa.borrarPropias(),
};

const json = (res, codigo, datos) => {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(datos ?? {}));
};

async function leerCuerpo(req, tope = 4096) {
  let texto = '';
  for await (const trozo of req) {
    texto += trozo;
    if (texto.length > tope) throw new ErrorDeJuego('El mensaje es demasiado largo.');
  }
  try {
    const datos = JSON.parse(texto || '{}');
    if (datos && typeof datos === 'object' && !Array.isArray(datos)) return datos;
  } catch { /* cae al error de abajo */ }
  throw new ErrorDeJuego('El mensaje no se entiende.');
}

// El nombre de la dirección también cuenta, contra páginas ajenas que apunten a este PC.
// Lo que llega por un túnel sale de este mismo PC, pero viene reenviado: nunca es el host.
const esEsteEquipo = (req) => {
  if (['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip'].some((h) => req.headers[h])) return false;
  const nombre = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return esEstePC(req.socket.remoteAddress) && (nombre === 'localhost' || ipsPropias().has(nombre));
};

// -- Clave del host --------------------------------------------------------
// Con DIBUJO_CLAVE_HOST, quien escriba la clave también es host, desde cualquier aparato.
// La sesión vive en memoria: si el servidor se reinicia, se vuelve a escribir la clave.

const COOKIE = 'dibujo_host';
const sesionesHost = new Set();
const resumen = (texto) => createHash('sha256').update(String(texto)).digest();
const claveCorrecta = (texto) => CLAVE_HOST !== '' && timingSafeEqual(resumen(texto), resumen(CLAVE_HOST));
const leerCookie = (req) => {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [nombre, ...valor] = parte.trim().split('=');
    if (nombre === COOKIE) return valor.join('=');
  }
  return null;
};
const tieneSesion = (req) => CLAVE_HOST !== '' && sesionesHost.has(leerCookie(req));
const esHost = (req) => esEsteEquipo(req) || tieneSesion(req);

const fallos = [];
const MAX_FALLOS = 10;
const VENTANA_FALLOS = 10 * 60 * 1000;
async function entrarHost(req, res) {
  if (req.headers['x-dibujo'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  if (!CLAVE_HOST) return json(res, 404, { error: 'Este juego no usa clave de host.' });
  const ahora = Date.now();
  while (fallos.length && ahora - fallos[0] > VENTANA_FALLOS) fallos.shift();
  if (fallos.length >= MAX_FALLOS) return json(res, 429, { error: 'Demasiados intentos. Espera unos minutos.' });
  const datos = await leerCuerpo(req);
  if (!claveCorrecta(datos.clave ?? '')) {
    fallos.push(ahora);
    await new Promise((listo) => setTimeout(listo, 800));
    return json(res, 401, { error: 'Esa no es la clave.' });
  }
  const sesion = randomBytes(24).toString('base64url');
  sesionesHost.add(sesion);
  const segura = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('set-cookie', `${COOKIE}=${sesion}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${segura}`);
  return json(res, 200, {});
}

async function accion(req, res, ruta) {
  if (req.headers['x-dibujo'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  const [, zona, nombre] = ruta.split('/');
  const datos = await leerCuerpo(req, nombre === 'trazo' ? 16384 : 4096);
  if (zona === 'host') {
    if (!esHost(req)) return json(res, 403, { error: 'Solo el host puede hacer eso.' });
    if (!Object.hasOwn(delHost, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
    return json(res, 200, delHost[nombre](datos));
  }
  if (zona !== 'api') return json(res, 404, { error: 'Esa acción no existe.' });
  if (nombre === 'entrar') return json(res, 200, { clave: mesa.entrar(datos.nombre).clave });
  const jugador = mesa.porClave(datos.clave);
  if (!jugador) return json(res, 401, { error: 'Ya no estás en la sala. Entra de nuevo.' });
  if (!Object.hasOwn(delJugador, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
  return json(res, 200, delJugador[nombre](jugador, datos));
}

// -- Canales en vivo -------------------------------------------------------

const abrirCanal = (res) => {
  // Un teléfono que se apaga a medio envío no debe tumbar el servidor.
  res.on('error', () => {});
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  res.write('retry: 1500\n\n');
};

function canalJugador(req, res, clave) {
  const jugador = mesa.porClave(clave);
  abrirCanal(res);
  if (!jugador) {
    enviar(res, 'fuera', { motivo: motivo(clave) });
    return res.end();
  }
  res.clave = clave;
  enviar(res, 'dibujo', mesa.dibujo());
  publicoConectado.set(res, jugador.id);
  jugador.conexiones += 1;
  if (jugador.conexiones === 1) mesa.alCambiar();
  else enviar(res, 'estado', mesa.vistaJugador(jugador));
  req.on('close', () => {
    if (!publicoConectado.delete(res)) return;
    jugador.conexiones -= 1;
    if (jugador.conexiones === 0) {
      if (mesa.estado === 'dibujar') mesa.revisarFin();
      mesa.alCambiar();
    }
  });
}

async function canalHost(req, res) {
  redes = await buscarRedes();
  abrirCanal(res);
  hostsConectados.add(res);
  enviar(res, 'catalogo', catalogo);
  enviar(res, 'dibujo', mesa.dibujo());
  enviar(res, 'estado', { ...mesa.vistaHost(), redes });
  req.on('close', () => hostsConectados.delete(res));
}

setInterval(() => {
  for (const res of [...hostsConectados, ...publicoConectado.keys()]) res.write(': sigue\n\n');
}, 15000).unref();

// -- Archivos --------------------------------------------------------------

async function archivo(res, ruta, codigo = 200) {
  const destino = normalize(join(PUBLICO, ruta));
  if (!destino.startsWith(PUBLICO + sep)) return json(res, 404, { error: 'No existe.' });
  try {
    const contenido = await readFile(destino);
    res.writeHead(codigo, {
      'content-type': TIPOS[extname(destino)] ?? 'text/plain; charset=utf-8',
      'content-length': contenido.length,
      'cache-control': destino.endsWith('.woff2') ? 'max-age=86400' : 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    res.end(contenido);
  } catch {
    json(res, 404, { error: 'No existe.' });
  }
}

function dibujarQR(res, texto) {
  if (!redes.some((r) => r.url === texto)) return json(res, 404, { error: 'No existe.' });
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const lado = qr.getModuleCount();
  let trazo = '';
  for (let f = 0; f < lado; f++) for (let c = 0; c < lado; c++) if (qr.isDark(f, c)) trazo += `M${c} ${f}h1v1h-1z`;
  res.writeHead(200, { 'content-type': TIPOS['.svg'], 'cache-control': 'no-store' });
  res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><path fill="#06231b" d="${trazo}"/></svg>`);
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://dibujo');
    const ruta = decodeURIComponent(url.pathname);
    if (req.method === 'POST' && ruta === '/entrar-host') return await entrarHost(req, res);
    if (req.method === 'POST') return await accion(req, res, ruta);
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido.' });
    if (ruta === '/') return await archivo(res, 'jugador.html');
    if (ruta === '/eventos') return canalJugador(req, res, url.searchParams.get('clave'));
    if (ruta === '/host' || ruta.startsWith('/host/') || ruta === '/qr.svg') {
      if (!esHost(req)) return await archivo(res, CLAVE_HOST && ruta === '/host' ? 'entrar-host.html' : 'solo-host.html', 403);
      if (ruta === '/host/eventos') return await canalHost(req, res);
      if (ruta === '/host/galeria') return json(res, 200, mesa.galeria);
      if (ruta === '/qr.svg') return dibujarQR(res, url.searchParams.get('url'));
      return await archivo(res, 'host.html');
    }
    return await archivo(res, ruta);
  } catch (error) {
    if (res.headersSent) return res.end();
    if (error instanceof ErrorDeJuego) return json(res, 409, { error: error.message });
    if (error instanceof URIError) return json(res, 400, { error: 'La dirección no se entiende.' });
    console.error(error);
    return json(res, 500, { error: 'Algo falló en el servidor.' });
  }
});

const abrirNavegador = (url) => {
  const [programa, ...datos] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  spawn(programa, datos, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

servidor.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${PUERTO} ya está ocupado: ¿el juego ya está abierto?` : error.message);
  process.exit(1);
});
servidor.listen(PUERTO, '0.0.0.0', () => {
  console.log(`Host:      ${EN_LA_NUBE && PUBLICA ? PUBLICA : `http://localhost:${PUERTO}`}/host${CLAVE_HOST ? '   (pide la clave fuera de este PC)' : ''}`);
  for (const r of redes) console.log(`Jugadores: ${r.url}   ${r.nombre}`);
  if (process.argv.includes('--abrir')) abrirNavegador(`http://localhost:${PUERTO}/host`);
});

for (const senal of ['SIGINT', 'SIGTERM']) process.on(senal, () => process.exit(0));

// En una fiesta es mejor anotar el error y seguir jugando que tumbar la partida de todos.
process.on('uncaughtException', (error) => console.error('Error inesperado; el juego sigue.', error));
process.on('unhandledRejection', (error) => console.error('Error inesperado; el juego sigue.', error));
