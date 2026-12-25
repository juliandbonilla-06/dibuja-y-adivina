import { $, Aro, celebrar, el, miles, pedir, plural } from '/comun.js';
import { Lienzo } from '/lienzo.js';
import { Sonido } from '/sonido.js';

const guardado = (llave) => ({ get: () => localStorage.getItem(llave), set: (v) => (v ? localStorage.setItem(llave, v) : localStorage.removeItem(llave)) });
const claveGuardada = guardado('dibujo-clave');
const nombreGuardado = guardado('dibujo-nombre');
const memoria = {
  get clave() { return claveGuardada.get(); }, set clave(v) { claveGuardada.set(v); },
  get nombre() { return nombreGuardado.get(); }, set nombre(v) { nombreGuardado.set(v); },
};
const sonido = new Sonido({ efectos: localStorage.getItem('dibujo-sonido-tel') !== 'no' });
const vibrar = (patron) => { if (sonido.activos.efectos) navigator.vibrate?.(patron); };
function pintarBotonSonido() {
  $('#sonido').setAttribute('aria-pressed', String(sonido.activos.efectos));
  $('#sonido').textContent = sonido.activos.efectos ? '🔊' : '🔇';
}
pintarBotonSonido();
$('#sonido').addEventListener('click', () => {
  sonido.ajustar('efectos', !sonido.activos.efectos);
  localStorage.setItem('dibujo-sonido-tel', sonido.activos.efectos ? 'si' : 'no');
  pintarBotonSonido();
  if (sonido.activos.efectos) sonido.campana(84, 0, .2, .4);
});
const mio = new Lienzo($('#lienzo'));
const mirar = new Lienzo($('#mirar'));
const reloj = new Aro($('#reloj'), { bombillos: 24 });
let e = null;
let canal = null;
let avisoHasta = null;
let lamina = { lamina: 0, trazos: [] };

for (const evento of ['pointerdown', 'keydown']) addEventListener(evento, () => sonido.activar(), { capture: true });

function avisar(texto) {
  clearTimeout(avisoHasta);
  $('#aviso').textContent = texto;
  $('#aviso').hidden = false;
  avisoHasta = setTimeout(() => { $('#aviso').hidden = true; }, 4000);
}
const mandar = async (accion, datos = {}) => {
  try {
    return await pedir(`/api/${accion}`, { ...datos, clave: memoria.clave });
  } catch (error) {
    if (error.codigo === 401) return mostrarEntrada(error.message);
    avisar(error.message);
    return null;
  }
};

// -- Entrar ------------------------------------------------------------------

function mostrarEntrada(mensaje = '') {
  canal?.close();
  canal = null;
  memoria.clave = null;
  e = null;
  $('#mesa').hidden = true;
  $('#entrada').hidden = false;
  $('#error').textContent = mensaje;
}

$('#formulario').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const boton = ev.submitter ?? $('#formulario button');
  boton.disabled = true;
  $('#error').textContent = '';
  try {
    const { clave } = await pedir('/api/entrar', { nombre: $('#nombre').value });
    memoria.clave = clave;
    memoria.nombre = $('#nombre').value.trim();
    conectar();
  } catch (error) {
    $('#error').textContent = error.message;
  } finally {
    boton.disabled = false;
  }
});

// -- Dibujar -----------------------------------------------------------------
// El trazo se pinta aquí al instante y sale al servidor en tandas, una a la vez y en orden.

let color = null;
let balde = false;
let grosor = null;
let trazo = null;
let serie = 0;
let pendiente = [];
// Un solo envío a la vez. Mientras uno viaja, lo nuevo espera en la fila y los pedazos
// del mismo trazo se juntan en uno: así la pantalla grande no se queda atrás con internet lento.
const fila = [];
let enVuelo = false;
const TOPE_TANDA = 1800;
function encolar(accion, datos = {}) {
  const ultimo = fila.at(-1);
  if (accion === 'trazo' && ultimo?.accion === 'trazo' && ultimo.datos.id === datos.id && ultimo.datos.puntos.length + datos.puntos.length <= TOPE_TANDA) {
    ultimo.datos.puntos.push(...datos.puntos);
  } else {
    fila.push({ accion, datos });
  }
  bombear();
}
async function bombear() {
  if (enVuelo || fila.length === 0) return;
  enVuelo = true;
  const { accion, datos } = fila.shift();
  try {
    await mandar(accion, datos);
  } finally {
    enVuelo = false;
    bombear();
  }
}

function prepararHerramientas() {
  if ($('#colores').childElementCount) return;
  color = e.colores[0];
  grosor = e.grosores[1];
  const nombres = { '#1d1a16': 'Negro', '#c8202a': 'Rojo', '#2f62b5': 'Azul', '#1f8a5b': 'Verde', '#e08a1e': 'Naranja', '#7a3fb0': 'Morado', '#8a5a2b': 'Café', '#ffffff': 'Borrador blanco' };
  $('#colores').replaceChildren(...e.colores.map((c) => el('button', { type: 'button', role: 'radio', 'aria-label': nombres[c] ?? c, style: `--c:${c}`, 'aria-checked': String(c === color), onclick: (ev) => {
    color = c;
    for (const b of $('#colores').children) b.setAttribute('aria-checked', String(b === ev.currentTarget));
  } })));
  $('#grosores').replaceChildren(...e.grosores.map((g, i) => el('button', { type: 'button', role: 'radio', 'aria-label': ['Fino', 'Medio', 'Grueso', 'Muy grueso'][i], 'aria-checked': String(g === grosor), onclick: (ev) => {
    grosor = g;
    for (const b of $('#grosores').children) b.setAttribute('aria-checked', String(b === ev.currentTarget));
  } }, el('i', { style: `--g:${[.3, .6, 1, 1.5][i]}rem` }))));
}

function enviarPendiente() {
  if (!trazo || pendiente.length === 0 || e?.estado !== 'dibujar') return;
  const tanda = { id: trazo.id, color: trazo.color, grosor: trazo.grosor, puntos: pendiente };
  pendiente = [];
  encolar('trazo', tanda);
}
setInterval(enviarPendiente, 70);

const hoja = $('#lienzo');
hoja.addEventListener('pointerdown', (ev) => {
  if (e?.estado !== 'dibujar' || !e.dibujo) return;
  ev.preventDefault();
  enviarPendiente();
  const [x, y] = mio.punto(ev);
  if (balde) {
    trazo = null;
    const relleno = { id: `r${Date.now().toString(36)}${(serie += 1)}`, color, x, y };
    mio.sumar({ lamina: mio.lamina, id: relleno.id, color, grosor: 0, relleno: true, puntos: [x, y] });
    encolar('rellenar', relleno);
    return;
  }
  hoja.setPointerCapture(ev.pointerId);
  trazo = { id: `t${Date.now().toString(36)}${(serie += 1)}`, color, grosor };
  pendiente = [x, y];
  mio.sumar({ lamina: mio.lamina, ...trazo, puntos: [x, y] });
});
hoja.addEventListener('pointermove', (ev) => {
  if (!trazo || !hoja.hasPointerCapture(ev.pointerId)) return;
  for (const p of ev.getCoalescedEvents?.() ?? [ev]) {
    const [x, y] = mio.punto(p);
    const ultimo = mio.trazos.at(-1).puntos;
    if (Math.abs(ultimo.at(-2) - x) + Math.abs(ultimo.at(-1) - y) < 3) continue;
    pendiente.push(x, y);
    mio.sumar({ lamina: mio.lamina, ...trazo, puntos: [x, y] });
  }
});
for (const fin of ['pointerup', 'pointercancel']) {
  hoja.addEventListener(fin, () => {
    enviarPendiente();
    trazo = null;
  });
}
$('#balde').addEventListener('click', () => {
  balde = !balde;
  $('#balde').setAttribute('aria-pressed', String(balde));
  $('#v-dibujar').classList.toggle('con-balde', balde);
});
for (const caja of ['#grosores']) {
  // Elegir un grosor vuelve al lápiz.
  $(caja).addEventListener('click', () => { if (balde) $('#balde').click(); });
}
$('#deshacer').addEventListener('click', () => {
  enviarPendiente();
  trazo = null;
  mio.trazos.pop();
  mio.pintarTodo();
  encolar('deshacer');
});
$('#borrar').addEventListener('click', () => {
  if (!mio.trazos.length) return;
  trazo = null;
  pendiente = [];
  mio.poner({ lamina: mio.lamina, trazos: [] });
  encolar('borrar');
});

// -- Palabras de la familia --------------------------------------------------

$('#propias').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const texto = $('#propia').value.trim();
  if (!texto) return;
  if (await mandar('palabra', { texto })) $('#propia').value = '';
  $('#propia').focus();
});

function pintarPropias() {
  const mias = e.misPalabras ?? [];
  $('#mis-palabras').replaceChildren(...mias.map((p) => el('li', {}, p,
    el('button', { type: 'button', 'aria-label': `Quitar ${p}`, onclick: () => mandar('quitar-palabra', { texto: p }) }, '×'))));
  const lleno = mias.length >= e.topePropias;
  $('#propia').disabled = lleno;
  $('#propia').placeholder = lleno ? `Ya agregaste ${e.topePropias}` : 'Por ejemplo: la finca del tío';
}

// -- Adivinar ----------------------------------------------------------------

$('#intento').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const texto = $('#texto').value.trim();
  if (!texto) return;
  $('#texto').value = '';
  const r = await mandar('adivinar', { texto });
  if (!r) return;
  const caja = $('#respuesta');
  caja.className = 'respuesta';
  if (r.acierto) {
    caja.classList.add('bien');
    caja.textContent = `¡Adivinaste! +${r.puntos} puntos`;
    sonido.acierto(1);
    vibrar([60, 40, 120]);
    celebrar({ papeles: 90 });
  } else if (r.casi) {
    caja.classList.add('casi');
    caja.textContent = `«${texto}»: ¡casi! Revisa cómo se escribe.`;
    sonido.casi();
  } else {
    caja.textContent = `«${texto}» no es.`;
    sonido.intento();
  }
});

// -- Pintar ------------------------------------------------------------------

function vista() {
  if (e.estado === 'sala') return 'sala';
  if (e.estado === 'final') return 'final';
  if (e.estado === 'revelar') return 'revelar';
  if (e.estado === 'elegir') return e.dibujo ? 'elegir' : 'espera';
  return e.dibujo ? 'dibujar' : 'adivinar';
}

function pintar(antes) {
  const ver = vista();
  const mesa = $('#mesa');
  mesa.dataset.ver = ver;
  $('#yo').textContent = e.yo.nombre;
  $('#mis-puntos').textContent = `${miles(e.yo.puntos)} pts`;
  if (!antes || antes.estado !== e.estado || antes.lamina !== e.lamina) {
    reloj.poner(['elegir', 'dibujar'].includes(e.estado) ? e.quedan : null, e.duracion);
    $('#respuesta').textContent = '';
    if (ver === 'elegir' && antes) { sonido.turno(); vibrar([150, 80, 150]); }
    if (antes && e.estado === 'revelar') sonido.revelar(e.posiciones.some((p) => p.acerto != null));
    if (antes && e.estado === 'final') sonido.fanfarria();
  }
  // Cuando otra persona adivina, suena una campanita (la propia ya sonó al enviar).
  if (antes && e.estado === 'dibujar' && antes.lamina === e.lamina) {
    const nuevos = e.mensajes.slice(antes.mensajes.length).filter((m) => m.tipo === 'acierto' && m.nombre !== e.yo.nombre);
    if (nuevos.length) sonido.otroAcerto();
  }

  if (ver === 'sala') {
    $('#sala-gente').textContent = `${plural(e.posiciones.length, 'persona', 'personas')} en la sala.`;
    pintarPropias();
  }
  if (ver === 'elegir') {
    $('#opciones').replaceChildren(...e.opciones.map((p, i) => el('button', { type: 'button', clase: 'boton principal', onclick: () => mandar('elegir', { cual: i }) }, p)));
  }
  if (ver === 'espera') $('#espera-titulo').textContent = `${e.dibujante} está eligiendo qué dibujar`;
  if (ver === 'dibujar') {
    prepararHerramientas();
    $('#secreta').textContent = e.palabra;
    if (antes?.estado !== 'dibujar') mio.poner(lamina);
  }
  if (ver === 'adivinar') {
    $('#quien-dibuja').textContent = `${e.dibujante} está dibujando`;
    $('#pista').textContent = e.acerte != null ? e.palabra : e.pista;
    $('#intento').hidden = e.acerte != null;
    if (e.acerte != null) {
      $('#respuesta').className = 'respuesta bien';
      $('#respuesta').textContent = `¡Adivinaste! +${e.acerte} puntos`;
    }
    $('#mensajes').replaceChildren(...e.mensajes.slice(-5).reverse().map((m) => (m.tipo === 'acierto'
      ? el('li', { clase: 'acierto' }, `${['🥇', '🥈', '🥉'][m.puesto - 1] ?? '🎉'} ${m.nombre} adivinó`)
      : el('li', {}, el('b', {}, `${m.nombre}: `), m.texto))));
  }
  if (ver === 'revelar') {
    $('#palabra').textContent = e.palabra;
    const yo = e.posiciones.find((p) => p.id === e.yo.id);
    const aciertos = e.posiciones.filter((p) => p.acerto != null).length;
    $('#revelar-texto').textContent = yo?.dibuja
      ? (aciertos ? `${plural(aciertos, 'persona adivinó', 'personas adivinaron')} tu dibujo.` : 'Nadie adivinó tu dibujo.')
      : (e.acerte != null ? `Ganaste ${e.acerte} puntos.` : 'Esta vez no fue.');
  }
  if (ver === 'final') {
    const yo = e.posiciones.find((p) => p.id === e.yo.id);
    $('#final-titulo').textContent = yo?.puesto === 1 ? '¡Ganaste la partida!' : `Quedaste de ${yo?.puesto ?? '–'}`;
    $('#posiciones').replaceChildren(...e.posiciones.map((p) => el('li', { clase: p.id === e.yo.id ? 'yo' : '' },
      el('span', {}, `${p.puesto}.`), el('span', {}, p.nombre), el('b', {}, miles(p.puntos)))));
    if (antes && antes.estado !== 'final' && yo?.puesto === 1) celebrar({ cohetes: 3 });
  }
}

// -- Caídas -------------------------------------------------------------------
// Si el servidor se reinició, la persona vuelve a entrar sola con su nombre.
let ultimoReingreso = 0;
async function alQuedarFuera(motivo) {
  canal?.close();
  if (motivo === 'sacado') return mostrarEntrada('El host te sacó de la sala. Si fue un error, entra de nuevo.');
  if (motivo === 'otro-aparato') return mostrarEntrada('Entraste con tu nombre desde otro aparato. Para jugar aquí, entra de nuevo.');
  if (memoria.nombre && Date.now() - ultimoReingreso > 8000) {
    ultimoReingreso = Date.now();
    try {
      const { clave } = await pedir('/api/entrar', { nombre: memoria.nombre });
      memoria.clave = clave;
      conectar();
      avisar('El juego se reinició y volviste a entrar.');
      return;
    } catch { /* cae a la entrada */ }
  }
  $('#nombre').value = memoria.nombre ?? '';
  mostrarEntrada('El juego se reinició. Entra de nuevo.');
}

// -- Canal en vivo -----------------------------------------------------------

function conectar() {
  canal?.close();
  $('#entrada').hidden = true;
  $('#mesa').hidden = false;
  canal = new EventSource(`/eventos?clave=${encodeURIComponent(memoria.clave)}`);
  canal.addEventListener('estado', (ev) => {
    const antes = e;
    e = JSON.parse(ev.data);
    $('#corte').hidden = true;
    pintar(antes);
  });
  canal.addEventListener('dibujo', (ev) => {
    lamina = JSON.parse(ev.data);
    mirar.poner(lamina);
    // Quien dibuja ya tiene su propia copia; solo la toma al cambiar de hoja o al volver a conectarse.
    if (lamina.lamina !== mio.lamina || (!trazo && pendiente.length === 0 && fila.length === 0 && !enVuelo && !e?.dibujo)) mio.poner(lamina);
  });
  canal.addEventListener('trazo', (ev) => {
    const datos = JSON.parse(ev.data);
    lamina.trazos = mirar.trazos;
    mirar.sumar(datos);
  });
  canal.addEventListener('fuera', (ev) => alQuedarFuera(JSON.parse(ev.data || '{}').motivo));
  canal.addEventListener('error', () => {
    if (e) $('#corte').hidden = false;
    if (canal?.readyState === EventSource.CLOSED) setTimeout(() => { if (memoria.clave && canal?.readyState === EventSource.CLOSED) conectar(); }, 3000);
  });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && memoria.clave && canal?.readyState === EventSource.CLOSED) conectar();
});

if (memoria.clave) conectar();
else mostrarEntrada();
