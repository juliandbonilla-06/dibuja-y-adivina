import { randomBytes, randomInt } from 'node:crypto';
import { MAZOS, comparable, distancia } from './palabras.js';

export const VUELTAS = [1, 2, 3];
// 0 es sin límite: el turno sigue hasta que adivinen todos o el host lo salte.
export const TIEMPOS = [0, 60, 90, 120];
// Puntos según el orden en que se adivina: vale más llegar primero.
export const PREMIOS = [100, 80, 65, 55, 50];
const PREMIO_MINIMO = 40;
export const PUNTOS_DIBUJO = 25;
// Sin límite, se destapa una letra cada tanto, nunca más de la mitad de la palabra.
export const PISTA_CADA = 30_000;
// Lo que dura cada momento, en milisegundos.
export const PAUSAS = { elegir: 15_000, revelar: 7_000 };
export const OPCIONES = 3;
const TOPE_JUGADORES = 20;
// Palabras de la familia: cada quien escribe las suyas desde el teléfono y nadie más las ve.
export const TOPE_PROPIAS_POR_PERSONA = 10;
const TOPE_PROPIAS = 150;
const TOPE_TRAZOS = 800;
const TOPE_PUNTOS = 60_000;
export const COLORES = ['#1d1a16', '#c8202a', '#2f62b5', '#1f8a5b', '#e08a1e', '#7a3fb0', '#8a5a2b', '#ffffff'];
export const GROSORES = [6, 14, 30, 60];

export class ErrorDeJuego extends Error {}
const exigir = (condicion, mensaje) => { if (!condicion) throw new ErrorDeJuego(mensaje); };
const limpiar = (texto, largo) => String(texto ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, largo).trim();
const barajar = (lista) => {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
};

export class Mesa {
  constructor({ alCambiar = () => {}, alDibujo = () => {}, pausas = PAUSAS } = {}) {
    this.alCambiar = alCambiar;
    this.alDibujo = alDibujo;
    this.pausas = pausas;
    this.relojes = [];
    this.vaciar();
  }

  vaciar() {
    this.parar();
    Object.assign(this, {
      estado: 'sala', vueltas: 2, tiempo: 0, mazo: 'mezcla', orden: [], turno: -1, lamina: 0,
      dibujante: null, opciones: [], palabra: null, pistas: [], hasta: null, duracion: 0, empezo: 0,
      aciertos: new Map(), mensajes: [], trazos: [], usadas: new Set(), jugadores: new Map(), propias: [], galeria: [],
    });
  }

  parar() {
    this.relojes.forEach(clearTimeout);
    this.relojes = [];
  }

  despues(ms, accion) {
    this.relojes.push(setTimeout(accion, ms));
  }

  cambio() { this.alCambiar(); }

  // -- Personas ----------------------------------------------------------

  entrar(nombreCrudo) {
    const nombre = limpiar(nombreCrudo, 18);
    exigir(nombre.length >= 2, 'Escribe tu nombre, de 2 letras en adelante.');
    const igual = [...this.jugadores.values()].find((j) => comparable(j.nombre) === comparable(nombre));
    // Quien se cae y vuelve con el mismo nombre recupera su puesto y sus puntos.
    if (igual && igual.conexiones === 0) {
      igual.clave = randomBytes(18).toString('base64url');
      this.cambio();
      return igual;
    }
    exigir(!igual, `Ya hay alguien conectado que se llama ${nombre}. Agrega tu apellido.`);
    exigir(this.jugadores.size < TOPE_JUGADORES, 'La sala está llena.');
    const jugador = { id: randomBytes(6).toString('hex'), clave: randomBytes(18).toString('base64url'), nombre, puntos: 0, conexiones: 0 };
    this.jugadores.set(jugador.id, jugador);
    // Quien llega con la partida andando dibuja en la última vuelta.
    if (this.estado !== 'sala' && this.estado !== 'final') this.orden.push(jugador.id);
    this.cambio();
    return jugador;
  }

  porClave(clave) {
    return clave ? [...this.jugadores.values()].find((j) => j.clave === clave) : undefined;
  }

  quitar(id) {
    exigir(this.jugadores.delete(id), 'Esa persona ya no está.');
    this.propias = this.propias.filter((p) => p.autor !== id);
    this.aciertos.delete(id);
    if (this.dibujante === id && ['elegir', 'dibujar'].includes(this.estado)) return this.revelar();
    if (this.estado === 'dibujar') this.revisarFin();
    this.cambio();
  }

  // -- Palabras de la familia --------------------------------------------

  agregarPalabra(jugador, textoCrudo) {
    const texto = limpiar(textoCrudo, 30).toLocaleLowerCase('es');
    exigir(comparable(texto).length >= 2, 'Escribe una palabra de 2 letras en adelante.');
    exigir(this.propias.filter((p) => p.autor === jugador.id).length < TOPE_PROPIAS_POR_PERSONA, `Puedes agregar hasta ${TOPE_PROPIAS_POR_PERSONA} palabras.`);
    exigir(this.propias.length < TOPE_PROPIAS, 'Ya hay suficientes palabras de la familia.');
    exigir(!this.propias.some((p) => comparable(p.texto) === comparable(texto)), 'Esa palabra ya está en la lista.');
    this.propias.push({ texto, autor: jugador.id });
    this.cambio();
  }

  quitarPalabra(jugador, texto) {
    const antes = this.propias.length;
    this.propias = this.propias.filter((p) => !(p.autor === jugador.id && p.texto === texto));
    exigir(this.propias.length < antes, 'Esa palabra ya no está.');
    this.cambio();
  }

  borrarPropias() {
    this.propias = [];
    this.cambio();
  }

  // Tres opciones: si hay palabras de la familia sin usar, una de ellas es de la familia.
  // Se prefieren las que no escribió quien dibuja.
  sacarOpciones() {
    const libres = MAZOS[this.mazo].palabras.filter((p) => !this.usadas.has(p));
    const fuente = libres.length >= OPCIONES ? libres : MAZOS[this.mazo].palabras;
    const propias = this.propias.filter((p) => !this.usadas.has(p.texto));
    const ajenas = propias.filter((p) => p.autor !== this.dibujante);
    const familia = barajar(ajenas.length ? ajenas : propias).slice(0, 1).map((p) => p.texto);
    const resto = barajar(fuente.filter((p) => !familia.includes(p))).slice(0, OPCIONES - familia.length);
    return barajar([...familia, ...resto]);
  }

  // -- Partida -----------------------------------------------------------

  configurar({ vueltas, tiempo, mazo }) {
    exigir(this.estado === 'sala', 'La partida ya empezó.');
    if (vueltas !== undefined) { exigir(VUELTAS.includes(vueltas), 'Ese número de vueltas no está.'); this.vueltas = vueltas; }
    if (tiempo !== undefined) { exigir(TIEMPOS.includes(tiempo), 'Ese tiempo no está.'); this.tiempo = tiempo; }
    if (mazo !== undefined) { exigir(Object.hasOwn(MAZOS, mazo), 'Esas palabras no están.'); this.mazo = mazo; }
    this.cambio();
  }

  empezar() {
    exigir(this.estado === 'sala', 'La partida ya empezó.');
    exigir(this.jugadores.size >= 2, 'Hacen falta al menos 2 personas.');
    const ronda = barajar([...this.jugadores.keys()]);
    this.orden = Array.from({ length: this.vueltas }, () => ronda).flat();
    this.turno = -1;
    this.galeria = [];
    this.siguiente();
  }

  siguiente() {
    this.parar();
    do this.turno += 1; while (this.turno < this.orden.length && !this.jugadores.has(this.orden[this.turno]));
    if (this.turno >= this.orden.length) return this.terminar();
    this.dibujante = this.orden[this.turno];
    Object.assign(this, {
      estado: 'elegir', opciones: this.sacarOpciones(), palabra: null,
      pistas: [], aciertos: new Map(), mensajes: [], hasta: Date.now() + this.pausas.elegir, duracion: this.pausas.elegir,
    });
    this.nuevaLamina();
    this.despues(this.pausas.elegir, () => this.elegir(this.jugadores.get(this.dibujante), randomInt(OPCIONES)));
    this.cambio();
  }

  nuevaLamina() {
    this.lamina += 1;
    this.trazos = [];
    this.alDibujo('dibujo', this.dibujo());
  }

  elegir(jugador, cual) {
    exigir(this.estado === 'elegir', 'Ya no es momento de elegir.');
    exigir(jugador?.id === this.dibujante, 'No te toca dibujar.');
    exigir(Number.isInteger(cual) && cual >= 0 && cual < this.opciones.length, 'Esa palabra no está.');
    this.parar();
    this.palabra = this.opciones[cual];
    this.usadas.add(this.palabra);
    this.estado = 'dibujar';
    this.duracion = this.tiempo * 1000;
    this.empezo = Date.now();
    this.hasta = this.duracion ? this.empezo + this.duracion : null;
    // Las pistas destapan letras con el tiempo, nunca más de la mitad.
    const letras = barajar([...this.palabra].map((c, i) => (c === ' ' ? null : i)).filter((i) => i !== null));
    const cuantas = this.duracion ? Math.min(3, Math.floor(letras.length / 2)) : Math.floor(letras.length / 2);
    for (let n = 0; n < cuantas; n++) {
      const cuando = this.duracion ? this.duracion * (n + 1) / (cuantas + 1.5) : PISTA_CADA * (n + 1);
      this.despues(cuando, () => { this.pistas.push(letras[n]); this.cambio(); });
    }
    if (this.duracion) this.despues(this.duracion, () => this.revelar());
    this.cambio();
  }

  // -- Dibujo ------------------------------------------------------------

  dibujo() { return { lamina: this.lamina, trazos: this.trazos }; }

  // El balde rellena desde un punto con un color, como un trazo más de la lista.
  rellenar(jugador, { id, color, x, y }) {
    exigir(this.estado === 'dibujar' && jugador.id === this.dibujante, 'Ahora no te toca dibujar.');
    exigir(typeof id === 'string' && /^[\w-]{1,24}$/.test(id), 'El trazo no se entiende.');
    exigir(COLORES.includes(color), 'Ese color no está.');
    exigir([x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= 1000), 'El relleno se sale de la hoja.');
    exigir(this.trazos.length < TOPE_TRAZOS, 'La hoja ya está llena: borra algo.');
    const relleno = { id, color, grosor: 0, relleno: true, puntos: [x, y] };
    this.trazos.push(relleno);
    this.alDibujo('trazo', { lamina: this.lamina, ...relleno });
  }

  trazar(jugador, { id, color, grosor, puntos }) {
    exigir(this.estado === 'dibujar' && jugador.id === this.dibujante, 'Ahora no te toca dibujar.');
    exigir(typeof id === 'string' && /^[\w-]{1,24}$/.test(id), 'El trazo no se entiende.');
    exigir(COLORES.includes(color) && GROSORES.includes(grosor), 'Ese color o grosor no está.');
    exigir(Array.isArray(puntos) && puntos.length >= 2 && puntos.length % 2 === 0 && puntos.length <= 2000, 'El trazo no se entiende.');
    exigir(puntos.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000), 'El trazo se sale de la hoja.');
    const total = this.trazos.reduce((suma, t) => suma + t.puntos.length, 0);
    exigir(total + puntos.length <= TOPE_PUNTOS, 'La hoja ya está llena: borra algo.');
    let trazo = this.trazos.at(-1);
    if (trazo?.id === id) {
      trazo.puntos.push(...puntos);
    } else {
      exigir(this.trazos.length < TOPE_TRAZOS, 'La hoja ya está llena: borra algo.');
      trazo = { id, color, grosor, puntos: [...puntos] };
      this.trazos.push(trazo);
    }
    this.alDibujo('trazo', { lamina: this.lamina, id, color, grosor, puntos });
  }

  deshacer(jugador) {
    exigir(this.estado === 'dibujar' && jugador.id === this.dibujante, 'Ahora no te toca dibujar.');
    this.trazos.pop();
    this.alDibujo('dibujo', this.dibujo());
  }

  borrar(jugador) {
    exigir(this.estado === 'dibujar' && jugador.id === this.dibujante, 'Ahora no te toca dibujar.');
    this.trazos = [];
    this.alDibujo('dibujo', this.dibujo());
  }

  // -- Adivinar ----------------------------------------------------------

  adivinar(jugador, textoCrudo) {
    exigir(this.estado === 'dibujar', 'Ahora no se puede adivinar.');
    exigir(jugador.id !== this.dibujante, 'Tú eres quien dibuja.');
    exigir(!this.aciertos.has(jugador.id), 'Ya adivinaste esta palabra.');
    const texto = limpiar(textoCrudo, 40);
    exigir(texto.length > 0, 'Escribe lo que crees que es.');
    const intento = comparable(texto);
    const meta = comparable(this.palabra);
    if (intento === meta) {
      const puntos = PREMIOS[this.aciertos.size] ?? PREMIO_MINIMO;
      jugador.puntos += puntos;
      this.aciertos.set(jugador.id, puntos);
      const dibuja = this.jugadores.get(this.dibujante);
      if (dibuja) dibuja.puntos += PUNTOS_DIBUJO;
      this.anotar({ tipo: 'acierto', nombre: jugador.nombre, puesto: this.aciertos.size, puntos });
      if (!this.revisarFin()) this.cambio();
      return { acierto: true, puntos };
    }
    // Un «casi» solo lo ve quien lo escribió: si saliera en pantalla, se regalaría la palabra.
    if (meta.length >= 4 && distancia(intento, meta) <= 1) return { casi: true };
    this.anotar({ tipo: 'intento', nombre: jugador.nombre, texto });
    this.cambio();
    return {};
  }

  anotar(mensaje) {
    this.mensajes.push(mensaje);
    if (this.mensajes.length > 40) this.mensajes.shift();
  }

  // Si ya adivinaron todos los que están conectados, no tiene sentido seguir esperando.
  revisarFin() {
    const faltan = [...this.jugadores.values()].filter((j) => j.id !== this.dibujante && j.conexiones > 0 && !this.aciertos.has(j.id));
    if (this.aciertos.size === 0 || faltan.length > 0) return false;
    this.revelar();
    return true;
  }

  revelar() {
    this.parar();
    // Cada dibujo terminado queda en la galería del final.
    if (this.trazos.length && this.palabra) {
      this.galeria.push({ palabra: this.palabra, autor: this.jugadores.get(this.dibujante)?.nombre ?? '', aciertos: this.aciertos.size, trazos: this.trazos });
    }
    this.estado = 'revelar';
    this.palabra ??= this.opciones[0];
    this.hasta = Date.now() + this.pausas.revelar;
    this.duracion = this.pausas.revelar;
    this.despues(this.pausas.revelar, () => this.siguiente());
    this.cambio();
  }

  saltar() {
    exigir(['elegir', 'dibujar', 'revelar'].includes(this.estado), 'No hay turno que saltar.');
    if (this.estado === 'revelar') return this.siguiente();
    return this.revelar();
  }

  terminar() {
    if (this.estado === 'dibujar' && this.trazos.length) {
      this.galeria.push({ palabra: this.palabra, autor: this.jugadores.get(this.dibujante)?.nombre ?? '', aciertos: this.aciertos.size, trazos: this.trazos });
    }
    this.parar();
    Object.assign(this, { estado: 'final', dibujante: null, palabra: null, hasta: null });
    this.cambio();
  }

  nuevaPartida() {
    this.parar();
    for (const j of this.jugadores.values()) j.puntos = 0;
    Object.assign(this, { estado: 'sala', orden: [], turno: -1, galeria: [], usadas: new Set(), dibujante: null, palabra: null, hasta: null, mensajes: [], aciertos: new Map() });
    this.nuevaLamina();
    this.cambio();
  }

  reiniciarTodo() {
    this.vaciar();
    this.nuevaLamina();
    this.cambio();
  }

  // -- Lo que ve cada quien ----------------------------------------------

  pista() {
    if (!this.palabra) return null;
    const abiertas = this.estado === 'revelar';
    return [...this.palabra].map((c, i) => (c === ' ' ? ' ' : abiertas || this.pistas.includes(i) ? c : '_')).join('');
  }

  posiciones() {
    const lista = [...this.jugadores.values()].sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre));
    return lista.map((j) => ({
      id: j.id, nombre: j.nombre, puntos: j.puntos, conectado: j.conexiones > 0,
      puesto: lista.findIndex((o) => o.puntos === j.puntos) + 1,
      acerto: this.aciertos.get(j.id) ?? null, dibuja: j.id === this.dibujante,
    }));
  }

  vistaComun() {
    const turnos = this.orden.length;
    return {
      estado: this.estado, vueltas: this.vueltas, tiempo: this.tiempo, mazo: this.mazo, lamina: this.lamina,
      turno: Math.min(this.turno + 1, turnos), turnos,
      dibujante: this.jugadores.get(this.dibujante)?.nombre ?? null,
      pista: this.pista(), palabra: this.estado === 'revelar' ? this.palabra : null,
      quedan: this.hasta ? Math.max(0, this.hasta - Date.now()) : null, duracion: this.duracion,
      mensajes: this.mensajes, posiciones: this.posiciones(),
      propias: this.propias.length, dibujos: this.galeria.length,
    };
  }

  vistaHost() { return this.vistaComun(); }

  vistaJugador(j) {
    const dibuja = j.id === this.dibujante && ['elegir', 'dibujar'].includes(this.estado);
    const sabe = dibuja || this.aciertos.has(j.id) || this.estado === 'revelar';
    return {
      ...this.vistaComun(),
      yo: { id: j.id, nombre: j.nombre, puntos: j.puntos },
      dibujo: dibuja, opciones: dibuja && this.estado === 'elegir' ? this.opciones : null, colores: COLORES, grosores: GROSORES,
      palabra: sabe ? this.palabra : null, acerte: this.aciertos.get(j.id) ?? null,
      misPalabras: this.propias.filter((p) => p.autor === j.id).map((p) => p.texto), topePropias: TOPE_PROPIAS_POR_PERSONA,
    };
  }
}
