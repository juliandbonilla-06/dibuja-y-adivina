import { $, $$, Aro, celebrar, el, miles, pedir, plural, podio } from '/comun.js';
import { Lienzo } from '/lienzo.js';
import { Sonido } from '/sonido.js';

const sonido = new Sonido({ efectos: true, musica: true, ...JSON.parse(localStorage.getItem('dibujo-sonido') ?? '{}') });
const hoja = new Lienzo($('#hoja'));
const cuadro = new Lienzo($('#cuadro'));
let catalogo = null;
let e = null;
let red = null;
let bandaHasta = null;
const vistos = new Set();

const reloj = new Aro($('#reloj'), {
  alSegundo(queda) {
    if (e?.estado === 'dibujar' && queda <= 10 && queda > 0) sonido.tic(queda <= 3);
  },
});

function mostrarBanda(texto) {
  clearTimeout(bandaHasta);
  $('#banda').textContent = texto;
  $('#banda').hidden = false;
  bandaHasta = setTimeout(() => { $('#banda').hidden = true; }, 4500);
}
const mandar = async (accion, datos) => {
  try { return await pedir(`/host/${accion}`, datos); } catch (error) { mostrarBanda(error.message); return null; }
};

// -- Ajustes de arriba -------------------------------------------------------

for (const boton of $$('[data-ajuste]')) {
  const cual = boton.dataset.ajuste;
  boton.setAttribute('aria-pressed', sonido.activos[cual]);
  boton.addEventListener('click', () => {
    sonido.activar();
    sonido.ajustar(cual, !sonido.activos[cual]);
    boton.setAttribute('aria-pressed', sonido.activos[cual]);
    localStorage.setItem('dibujo-sonido', JSON.stringify(sonido.activos));
  });
}
for (const evento of ['pointerdown', 'keydown']) addEventListener(evento, () => sonido.activar(), { capture: true });
$('#pantalla').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}));

function preguntar(titulo, texto, si, peligro = false) {
  const cuerpo = $('#dialogo-cuerpo');
  cuerpo.replaceChildren(el('h2', {}, titulo), el('p', {}, texto),
    el('div', { clase: 'dialogo-botones' }, el('button', { clase: 'boton', value: 'no' }, 'Cancelar'),
      el('button', { clase: `boton ${peligro ? 'peligro' : 'principal'}`, value: 'si' }, si)));
  return new Promise((listo) => {
    $('#dialogo').addEventListener('close', () => listo($('#dialogo').returnValue === 'si'), { once: true });
    $('#dialogo').showModal();
  });
}

$('#reiniciar').addEventListener('click', async () => {
  if (await preguntar('¿Reiniciar todo?', 'Se borran la partida, los puntos y la lista de personas. Cada quien tendrá que entrar otra vez.', 'Reiniciar', true)) mandar('reiniciar');
});
$('#empezar').addEventListener('click', () => mandar('empezar'));
$('#saltar').addEventListener('click', () => mandar('saltar'));
$('#terminar').addEventListener('click', async () => {
  if (await preguntar('¿Terminar la partida?', 'Se muestran los puntos finales y el podio.', 'Terminar')) mandar('terminar');
});
$('#nueva').addEventListener('click', () => mandar('nueva'));
$('#borrar-palabras').addEventListener('click', async () => {
  if (await preguntar('¿Borrar las palabras de la familia?', 'Se borran todas las que escribieron desde los teléfonos.', 'Borrar', true)) mandar('borrar-palabras');
});

// -- Galería -----------------------------------------------------------------
// Pasa sola cada 7 segundos, como un cuadro tras otro en una exposición.

const galeria = { dibujos: [], i: 0, pulso: null, pausada: false, abierta: false };

function mostrarCuadro() {
  const d = galeria.dibujos[galeria.i];
  cuadro.poner({ lamina: galeria.i, trazos: d.trazos });
  $('#cuadro').style.animation = 'none';
  void $('#cuadro').offsetWidth;
  $('#cuadro').style.animation = '';
  $('#placa').replaceChildren(`«${d.palabra}»`, el('small', {}, `por ${d.autor} · ${d.aciertos ? plural(d.aciertos, 'persona adivinó', 'personas adivinaron') : 'nadie adivinó'}`));
  $('#cuenta').textContent = `${galeria.i + 1} de ${galeria.dibujos.length}`;
}
function moverGaleria(paso) {
  galeria.i = (galeria.i + paso + galeria.dibujos.length) % galeria.dibujos.length;
  mostrarCuadro();
}
function andarGaleria() {
  clearInterval(galeria.pulso);
  if (!galeria.pausada) galeria.pulso = setInterval(() => moverGaleria(1), 7000);
}
async function abrirGaleria() {
  const respuesta = await fetch('/host/galeria').catch(() => null);
  galeria.dibujos = respuesta?.ok ? await respuesta.json() : [];
  if (!galeria.dibujos.length) return mostrarBanda('No quedó ningún dibujo en esta partida.');
  galeria.abierta = true;
  galeria.i = 0;
  $('#final').hidden = true;
  $('#galeria').hidden = false;
  mostrarCuadro();
  andarGaleria();
}
function cerrarGaleria() {
  galeria.abierta = false;
  clearInterval(galeria.pulso);
  $('#galeria').hidden = true;
  if (e?.estado === 'final') $('#final').hidden = false;
}
$('#ver-galeria').addEventListener('click', abrirGaleria);
$('#cerrar-galeria').addEventListener('click', cerrarGaleria);
$('#anterior').addEventListener('click', () => { moverGaleria(-1); andarGaleria(); });
$('#proximo').addEventListener('click', () => { moverGaleria(1); andarGaleria(); });
$('#pausa').addEventListener('click', () => {
  galeria.pausada = !galeria.pausada;
  $('#pausa').setAttribute('aria-pressed', String(galeria.pausada));
  $('#pausa').textContent = galeria.pausada ? 'Seguir' : 'Pausar';
  andarGaleria();
});
addEventListener('keydown', (ev) => {
  if (!galeria.abierta) return;
  if (ev.key === 'ArrowRight') $('#proximo').click();
  if (ev.key === 'ArrowLeft') $('#anterior').click();
  if (ev.key === 'Escape') cerrarGaleria();
});

// -- Opciones de la sala -----------------------------------------------------

function opciones(caja, valores, alElegir) {
  caja.replaceChildren(...valores.map(([valor, texto]) =>
    el('button', { type: 'button', role: 'radio', 'data-valor': String(valor), onclick: () => alElegir(valor) }, texto)));
}
function elegir(caja, valor) {
  for (const b of caja.children) {
    const si = b.dataset.valor === String(valor);
    b.setAttribute('aria-checked', si);
    b.tabIndex = si ? 0 : -1;
  }
}
document.addEventListener('keydown', (ev) => {
  const salto = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  if (!salto || ev.target.getAttribute?.('role') !== 'radio') return;
  ev.preventDefault();
  const hermanos = [...ev.target.parentElement.children];
  const otro = hermanos[(hermanos.indexOf(ev.target) + salto + hermanos.length) % hermanos.length];
  otro.focus();
  otro.click();
});

function prepararOpciones() {
  const configurar = (cual) => (valor) => mandar('configurar', { [cual]: valor });
  opciones($('#vueltas'), catalogo.vueltas.map((n) => [n, String(n)]), configurar('vueltas'));
  opciones($('#tiempo'), catalogo.tiempos.map((s) => [s, s ? `${s} s` : 'Hasta que adivinen']), configurar('tiempo'));
  opciones($('#mazo'), Object.entries(catalogo.mazos), configurar('mazo'));
}

// -- Sala --------------------------------------------------------------------

const sinHttp = (r) => r.url.replace(/^https?:\/\//, '');
// La dirección larga se parte en los puntos para que quepa al lado del código.
const partida = (texto) => texto.split(/(?<=\.)/).flatMap((trozo, i) => (i ? [el('wbr'), trozo] : [trozo]));

function ayudaRed(r, varias) {
  if (r.internet) return 'Sirve desde cualquier lugar: apunta la cámara al código o abre la dirección.';
  if (r.wifi) return `Conéctate al ${r.nombre} y apunta la cámara al código.`;
  if (varias) return 'Apunta la cámara al código. Si no carga, prueba con la otra dirección.';
  return 'Conéctate a la misma red de este PC y apunta la cámara al código, o escribe la dirección en el navegador.';
}

function pintarRedes() {
  red = e.redes.find((r) => r.url === red?.url) ?? e.redes[0];
  $('#qr').hidden = !red;
  if (!red) {
    $('#ayuda-red').textContent = 'Este PC no está conectado a ninguna red. Conéctalo y recarga la página.';
    return;
  }
  const fuente = `/qr.svg?url=${encodeURIComponent(red.url)}`;
  if ($('#qr').getAttribute('src') !== fuente) $('#qr').src = fuente;
  const varias = e.redes.length > 1;
  $('#direccion').hidden = varias;
  $('#direccion').replaceChildren(...partida(sinHttp(red)));
  $('#ayuda-red').textContent = ayudaRed(red, varias);
  $('#redes').replaceChildren(...(varias ? e.redes : []).map((r) =>
    el('button', { type: 'button', 'aria-pressed': String(r === red), onclick: () => { red = r; pintarRedes(); } },
      el('span', {}, r.nombre), el('strong', {}, sinHttp(r)))));
}

$('#copiar').addEventListener('click', async () => {
  const texto = `Vamos a jugar Dibuja y adivina: abre ${red?.url ?? ''} en tu celular.`;
  try {
    await navigator.clipboard.writeText(texto);
    mostrarBanda('Enlace copiado. Pégalo en el chat de la familia.');
  } catch {
    mostrarBanda(texto);
  }
});

async function quitarPersona(p) {
  if (await preguntar(`¿Sacar a ${p.nombre}?`, 'Pierde sus puntos. Puede volver a entrar desde su teléfono.', 'Sacar', true)) mandar('quitar', { id: p.id });
}

function pintarSala() {
  pintarRedes();
  elegir($('#vueltas'), e.vueltas);
  elegir($('#tiempo'), e.tiempo);
  elegir($('#mazo'), e.mazo);
  const n = e.posiciones.length;
  $('#t-gente').textContent = n ? `${plural(n, 'persona lista', 'personas listas')}` : 'Esperando a que entren…';
  $('#gente').replaceChildren(...e.posiciones.map((p) => {
    const nuevo = !vistos.has(p.id);
    vistos.add(p.id);
    return el('li', { clase: `${p.conectado ? '' : 'ausente'} ${nuevo ? 'llega' : ''}` },
      el('button', { type: 'button', title: `Sacar a ${p.nombre}`, onclick: () => quitarPersona(p) },
        el('span', {}, p.nombre), el('small', {}, p.conectado ? 'Sacar' : 'Sin conexión')));
  }));
  $('#ayuda-vueltas').textContent = n >= 2 ? `Cada persona dibuja ${plural(e.vueltas, 'vez', 'veces')}: ${plural(n * e.vueltas, 'turno', 'turnos')} en total.` : 'Hacen falta al menos 2 personas.';
  $('#empezar').disabled = n < 2;
  $('#familia').textContent = e.propias ? `${plural(e.propias, 'palabra de la familia', 'palabras de la familia')} en el sombrero. Se agregan desde los teléfonos.` : 'Desde los teléfonos pueden agregar palabras de la familia.';
  $('#borrar-palabras').hidden = !e.propias;
}

// -- Juego -------------------------------------------------------------------

function velo(...hijos) {
  $('#velo').hidden = hijos.length === 0;
  $('#velo').replaceChildren(...(hijos.length ? [el('div', { clase: 'tarjeta' }, ...hijos)] : []));
}

function pintarJuego(antes) {
  $('#ronda').textContent = `Turno ${e.turno} de ${e.turnos}`;
  if (e.estado === 'elegir') {
    $('#quien').textContent = `Le toca a ${e.dibujante}`;
    velo(el('p', {}, `${e.dibujante} está eligiendo qué dibujar…`), el('strong', {}, '✏️'));
    $('#pista').textContent = '';
    $('#pie-ayuda').textContent = 'Si no elige a tiempo, el juego escoge una palabra al azar.';
  } else if (e.estado === 'dibujar') {
    $('#quien').textContent = `${e.dibujante} está dibujando`;
    velo();
    $('#pista').textContent = e.pista;
    const faltan = e.posiciones.filter((p) => !p.dibuja && p.conectado && p.acerto == null).length;
    $('#pie-ayuda').textContent = faltan ? `${plural(faltan, 'persona sigue', 'personas siguen')} intentando.` : '';
  } else if (e.estado === 'revelar') {
    const ganaron = e.posiciones.filter((p) => p.acerto != null).sort((a, b) => b.acerto - a.acerto);
    $('#quien').textContent = ganaron.length ? `¡${plural(ganaron.length, 'persona adivinó', 'personas adivinaron')}!` : 'Nadie adivinó esta vez';
    velo(el('p', {}, 'La palabra era'), el('strong', {}, e.palabra),
      ganaron.length > 0 && el('ul', {}, ganaron.map((p) => el('li', {}, `${p.nombre} `, el('b', {}, `+${p.acerto}`)))));
    $('#pista').textContent = e.palabra;
    $('#pie-ayuda').textContent = 'El siguiente turno empieza solo en unos segundos.';
  }
  if (!antes || antes.estado !== e.estado || antes.lamina !== e.lamina) {
    reloj.poner(e.quedan, e.duracion);
    // Sin límite de tiempo no hay reloj que mostrar mientras dibujan.
    $('#reloj').style.visibility = e.quedan == null ? 'hidden' : '';
  }
  $('#saltar').textContent = e.estado === 'revelar' ? 'Pasar al siguiente turno' : 'Saltar este turno';

  $('#mensajes').replaceChildren(...e.mensajes.slice(-14).map((m) => (m.tipo === 'acierto'
    ? el('li', { clase: 'acierto' }, `${['🥇', '🥈', '🥉'][m.puesto - 1] ?? '🎉'} ${m.nombre} adivinó `, el('b', {}, `+${m.puntos}`))
    : el('li', {}, el('b', {}, `${m.nombre}: `), m.texto))));
  $('#tabla').replaceChildren(...e.posiciones.map((p) => el('li', { clase: [p.acerto != null && 'acerto', p.dibuja && 'dibuja', !p.conectado && 'ausente'].filter(Boolean).join(' ') },
    el('span', {}, p.dibuja ? '✏️' : p.acerto != null ? '✅' : `${p.puesto}.`), el('span', {}, p.nombre), el('b', {}, miles(p.puntos)))));
}

function pintarFinal(antes) {
  $('#ronda').textContent = '';
  $('#podio').replaceChildren(podio(e.posiciones));
  $('#ver-galeria').hidden = !e.dibujos;
  $('#ver-galeria').textContent = `Ver la galería (${plural(e.dibujos, 'dibujo', 'dibujos')})`;
  $('#resto').replaceChildren(...e.posiciones.filter((p) => p.puesto > 3).map((p) => el('li', {}, `${p.puesto}. ${p.nombre} `, el('b', {}, miles(p.puntos)))));
  if (antes && antes.estado !== 'final') {
    celebrar({ cohetes: 4 });
  }
}

// Cada novedad tiene su sonido; la música suena de fondo durante toda la partida.
const letras = (pista) => [...(pista ?? '')].filter((c) => c !== '_' && c !== ' ').length;
function novedades(antes) {
  sonido.musica(true);
  if (!antes) return;
  const mismoTurno = antes.lamina === e.lamina;
  if (e.estado === 'sala' && e.posiciones.length > antes.posiciones.length) sonido.llega();
  if (e.estado === 'elegir' && antes.estado !== 'elegir') sonido.turno();
  if (e.estado === 'dibujar' && mismoTurno) {
    for (const m of e.mensajes.slice(antes.estado === 'dibujar' ? antes.mensajes.length : 0)) {
      if (m.tipo === 'acierto') sonido.acierto(m.puesto);
      else sonido.intento();
    }
    if (antes.estado === 'dibujar' && letras(e.pista) > letras(antes.pista)) sonido.pista();
  }
  if (e.estado === 'revelar' && antes.estado !== 'revelar') sonido.revelar(e.posiciones.some((p) => p.acerto != null));
  if (e.estado === 'final' && antes.estado !== 'final') sonido.fanfarria();
}

function pintar(antes) {
  novedades(antes);
  const pantalla = e.estado === 'sala' ? 'sala' : e.estado === 'final' ? 'final' : 'juego';
  if (pantalla !== 'final' && galeria.abierta) cerrarGaleria();
  for (const id of ['sala', 'juego', 'final']) $(`#${id}`).hidden = id !== pantalla || (id === 'final' && galeria.abierta);
  if (pantalla === 'sala') { $('#ronda').textContent = ''; pintarSala(); }
  if (pantalla === 'juego') pintarJuego(antes);
  if (pantalla === 'final') pintarFinal(antes);
}

// -- Canal en vivo -----------------------------------------------------------

function conectar() {
  const canal = new EventSource('/host/eventos');
  canal.addEventListener('catalogo', (ev) => { catalogo = JSON.parse(ev.data); prepararOpciones(); });
  canal.addEventListener('estado', (ev) => {
    const antes = e;
    e = JSON.parse(ev.data);
    $('#corte').hidden = true;
    pintar(antes);
  });
  canal.addEventListener('dibujo', (ev) => hoja.poner(JSON.parse(ev.data)));
  canal.addEventListener('trazo', (ev) => hoja.sumar(JSON.parse(ev.data)));
  canal.addEventListener('error', async () => {
    if (e) $('#corte').hidden = false;
    if (canal.readyState !== EventSource.CLOSED) return;
    // El navegador se rinde si el servidor responde con error (por ejemplo mientras se reinstala).
    // Se vuelve a intentar; si el servidor se reinició y pide la clave, se recarga para escribirla.
    setTimeout(async () => {
      const respuesta = await fetch('/host', { cache: 'no-store' }).catch(() => null);
      if (respuesta?.status === 403) return location.reload();
      conectar();
    }, 3000);
  });
}
conectar();
