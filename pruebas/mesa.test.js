import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErrorDeJuego, Mesa } from '../mesa.js';
import { comparable, distancia } from '../palabras.js';

const PAUSAS = { elegir: 60_000, revelar: 60_000 };
const nueva = () => {
  const dibujos = [];
  const mesa = new Mesa({ pausas: PAUSAS, alDibujo: (evento, datos) => dibujos.push([evento, datos]) });
  return { mesa, dibujos };
};
const conectar = (...jugadores) => jugadores.forEach((j) => { j.conexiones = 1; });
const empezada = (n = 3) => {
  const { mesa, dibujos } = nueva();
  const gente = Array.from({ length: n }, (_, i) => mesa.entrar(`Persona ${i + 1}`));
  conectar(...gente);
  mesa.empezar();
  const dibuja = mesa.jugadores.get(mesa.dibujante);
  const otros = gente.filter((j) => j !== dibuja);
  return { mesa, dibujos, gente, dibuja, otros };
};

test('las palabras se comparan sin tildes, mayúsculas ni espacios de más', () => {
  assert.equal(comparable('  Árbol  de NAVIDAD! '), 'arbol de navidad');
  assert.equal(comparable('Muñeco'), comparable('muneco'));
  assert.equal(distancia('pesebre', 'pesebe'), 1);
  assert.equal(distancia('reno', 'trineo') > 1, true);
});

test('hacen falta 2 personas y nombres distintos', () => {
  const { mesa } = nueva();
  const ana = mesa.entrar('Ana');
  assert.throws(() => mesa.empezar(), ErrorDeJuego);
  ana.conexiones = 1;
  assert.throws(() => mesa.entrar('ana'), /Ya hay alguien/);
  assert.throws(() => mesa.entrar('A'), ErrorDeJuego);
});

test('quien se desconecta y vuelve con su nombre recupera sus puntos', () => {
  const { mesa } = nueva();
  const ana = mesa.entrar('Ana');
  ana.puntos = 120;
  const otra = mesa.entrar('ANA');
  assert.equal(otra.id, ana.id);
  assert.equal(otra.puntos, 120);
});

test('cada persona dibuja una vez por vuelta', () => {
  const { mesa } = nueva();
  const gente = ['Ana', 'Beto', 'Caro'].map((n) => mesa.entrar(n));
  conectar(...gente);
  mesa.configurar({ vueltas: 2 });
  mesa.empezar();
  assert.equal(mesa.orden.length, 6);
  assert.deepEqual(new Set(mesa.orden.slice(0, 3)), new Set(gente.map((j) => j.id)));
  assert.deepEqual(mesa.orden.slice(0, 3), mesa.orden.slice(3));
  mesa.parar();
});

test('solo quien dibuja ve las opciones y la palabra', () => {
  const { mesa, dibuja, otros } = empezada();
  assert.equal(mesa.estado, 'elegir');
  assert.equal(mesa.vistaJugador(dibuja).opciones.length, 3);
  assert.equal(mesa.vistaJugador(otros[0]).opciones, null);
  assert.throws(() => mesa.elegir(otros[0], 0), /No te toca/);
  mesa.elegir(dibuja, 1);
  assert.equal(mesa.estado, 'dibujar');
  assert.equal(mesa.vistaJugador(dibuja).palabra, mesa.palabra);
  assert.equal(mesa.vistaJugador(otros[0]).palabra, null);
  assert.equal(mesa.vistaHost().palabra, null);
  assert.match(mesa.vistaHost().pista, /^[_ ]+$/);
  mesa.parar();
});

test('los trazos se validan, se juntan y se pueden deshacer', () => {
  const { mesa, dibujos, dibuja, otros } = empezada();
  mesa.elegir(dibuja, 0);
  assert.throws(() => mesa.trazar(otros[0], { id: 'a', color: '#1d1a16', grosor: 6, puntos: [1, 2] }), ErrorDeJuego);
  assert.throws(() => mesa.trazar(dibuja, { id: 'a', color: 'red', grosor: 6, puntos: [1, 2] }), ErrorDeJuego);
  assert.throws(() => mesa.trazar(dibuja, { id: 'a', color: '#1d1a16', grosor: 6, puntos: [1, 2000] }), ErrorDeJuego);
  mesa.trazar(dibuja, { id: 'a', color: '#1d1a16', grosor: 6, puntos: [1, 2] });
  mesa.trazar(dibuja, { id: 'a', color: '#1d1a16', grosor: 6, puntos: [3, 4, 5, 6] });
  mesa.trazar(dibuja, { id: 'b', color: '#c8202a', grosor: 14, puntos: [10, 10] });
  assert.equal(mesa.trazos.length, 2);
  assert.deepEqual(mesa.trazos[0].puntos, [1, 2, 3, 4, 5, 6]);
  assert.equal(dibujos.filter(([ev]) => ev === 'trazo').length, 3);
  mesa.deshacer(dibuja);
  assert.equal(mesa.trazos.length, 1);
  mesa.borrar(dibuja);
  assert.equal(mesa.trazos.length, 0);
  assert.deepEqual(dibujos.at(-1), ['dibujo', { lamina: mesa.lamina, trazos: [] }]);
  mesa.parar();
});

test('adivinar da puntos por rapidez, avisa los casi y termina cuando todos aciertan', () => {
  const { mesa, dibuja, otros } = empezada();
  mesa.elegir(dibuja, 0);
  const palabra = mesa.palabra;
  assert.throws(() => mesa.adivinar(dibuja, palabra), /Tú eres/);
  assert.deepEqual(mesa.adivinar(otros[0], 'zzzz'), {});
  assert.equal(mesa.mensajes.at(-1).texto, 'zzzz');
  if (comparable(palabra).length >= 4) {
    const casi = `${palabra}x`;
    assert.deepEqual(mesa.adivinar(otros[0], casi), { casi: true });
    assert.notEqual(mesa.mensajes.at(-1).texto, casi, 'un casi no sale en pantalla');
  }
  const primero = mesa.adivinar(otros[0], palabra.toUpperCase());
  assert.equal(primero.acierto, true);
  assert.equal(primero.puntos, 100);
  assert.equal(dibuja.puntos, 25);
  assert.throws(() => mesa.adivinar(otros[0], palabra), /Ya adivinaste/);
  assert.equal(mesa.vistaJugador(otros[0]).palabra, palabra);
  assert.equal(mesa.estado, 'dibujar');
  mesa.adivinar(otros[1], palabra);
  assert.equal(mesa.estado, 'revelar');
  assert.equal(mesa.vistaHost().palabra, palabra);
  assert.equal(dibuja.puntos, 50);
  mesa.parar();
});

test('los desconectados no frenan el turno', () => {
  const { mesa, dibuja, otros } = empezada();
  mesa.elegir(dibuja, 0);
  otros[1].conexiones = 0;
  mesa.adivinar(otros[0], mesa.palabra);
  assert.equal(mesa.estado, 'revelar');
  mesa.parar();
});

test('saltar avanza y al final queda el podio', () => {
  const { mesa } = empezada(2);
  const turnos = mesa.orden.length;
  for (let i = 0; i < turnos; i++) {
    mesa.saltar();
    assert.equal(mesa.estado, 'revelar');
    mesa.saltar();
  }
  assert.equal(mesa.estado, 'final');
  mesa.nuevaPartida();
  assert.equal(mesa.estado, 'sala');
  assert.ok([...mesa.jugadores.values()].every((j) => j.puntos === 0));
});

test('si se va quien dibuja, se pasa al siguiente', () => {
  const { mesa, dibuja } = empezada();
  mesa.quitar(dibuja.id);
  assert.equal(mesa.estado, 'revelar');
  mesa.saltar();
  assert.equal(mesa.estado, 'elegir');
  assert.notEqual(mesa.dibujante, dibuja.id);
  mesa.parar();
});

test('las pistas destapan letras con el tiempo', async () => {
  const mesa = new Mesa({ pausas: PAUSAS });
  const gente = ['Ana', 'Beto'].map((n) => mesa.entrar(n));
  conectar(...gente);
  mesa.tiempo = 0.2;
  mesa.empezar();
  mesa.opciones = ['campana', 'reno', 'pino'];
  mesa.elegir(mesa.jugadores.get(mesa.dibujante), 0);
  await new Promise((listo) => setTimeout(listo, 170));
  assert.equal(mesa.estado, 'dibujar');
  const destapadas = [...mesa.pista()].filter((c) => c !== '_').length;
  assert.equal(destapadas, 3);
  await new Promise((listo) => setTimeout(listo, 80));
  assert.equal(mesa.estado, 'revelar');
  mesa.parar();
});

test('sin límite, el turno sigue hasta que adivinen todos y premia el orden', () => {
  const { mesa, dibuja, otros } = empezada(4);
  assert.equal(mesa.tiempo, 0);
  mesa.elegir(dibuja, 0);
  assert.equal(mesa.vistaHost().quedan, null);
  assert.equal(mesa.relojes.length, Math.floor([...mesa.palabra].filter((c) => c !== ' ').length / 2), 'solo quedan los relojes de las pistas');
  assert.equal(mesa.adivinar(otros[0], mesa.palabra).puntos, 100);
  assert.equal(mesa.adivinar(otros[1], mesa.palabra).puntos, 80);
  assert.equal(mesa.estado, 'dibujar');
  assert.equal(mesa.adivinar(otros[2], mesa.palabra).puntos, 65);
  assert.equal(mesa.estado, 'revelar');
  assert.equal(dibuja.puntos, 75);
  mesa.parar();
});

test('el balde rellena como un trazo más y se puede deshacer', () => {
  const { mesa, dibujos, dibuja, otros } = empezada();
  mesa.elegir(dibuja, 0);
  assert.throws(() => mesa.rellenar(otros[0], { id: 'r1', color: '#c8202a', x: 10, y: 10 }), ErrorDeJuego);
  assert.throws(() => mesa.rellenar(dibuja, { id: 'r1', color: 'blue', x: 10, y: 10 }), ErrorDeJuego);
  assert.throws(() => mesa.rellenar(dibuja, { id: 'r1', color: '#c8202a', x: 10.5, y: 10 }), ErrorDeJuego);
  mesa.rellenar(dibuja, { id: 'r1', color: '#c8202a', x: 10, y: 20 });
  assert.deepEqual(mesa.trazos.at(-1), { id: 'r1', color: '#c8202a', grosor: 0, relleno: true, puntos: [10, 20] });
  assert.equal(dibujos.at(-1)[1].relleno, true);
  mesa.deshacer(dibuja);
  assert.equal(mesa.trazos.length, 0);
  mesa.parar();
});

test('las palabras de la familia son secretas y salen entre las opciones', () => {
  const { mesa } = nueva();
  const ana = mesa.entrar('Ana');
  const beto = mesa.entrar('Beto');
  conectar(ana, beto);
  mesa.agregarPalabra(ana, '  La Finca del Tío ');
  assert.throws(() => mesa.agregarPalabra(beto, 'la finca del tio'), /ya está/);
  assert.throws(() => mesa.agregarPalabra(beto, 'x'), ErrorDeJuego);
  assert.deepEqual(mesa.vistaJugador(ana).misPalabras, ['la finca del tío']);
  assert.deepEqual(mesa.vistaJugador(beto).misPalabras, []);
  assert.equal(mesa.vistaHost().propias, 1);
  assert.ok(!JSON.stringify(mesa.vistaHost()).includes('finca'), 'la pantalla grande no muestra las palabras');
  for (let i = 0; i < 9; i++) mesa.agregarPalabra(ana, `palabra ${i}`);
  assert.throws(() => mesa.agregarPalabra(ana, 'una más'), /hasta 10/);
  mesa.quitarPalabra(ana, 'palabra 0');
  mesa.empezar();
  assert.equal(mesa.opciones.length, 3);
  assert.equal(mesa.opciones.filter((p) => mesa.propias.some((q) => q.texto === p)).length, 1);
  mesa.parar();
});

test('la galería guarda cada dibujo terminado y se vacía con la partida nueva', () => {
  const { mesa, dibuja, otros } = empezada();
  mesa.elegir(dibuja, 0);
  mesa.trazar(dibuja, { id: 'a', color: '#1d1a16', grosor: 6, puntos: [1, 2, 3, 4] });
  mesa.adivinar(otros[0], mesa.palabra);
  mesa.saltar();
  assert.equal(mesa.galeria.length, 1);
  assert.deepEqual({ ...mesa.galeria[0], trazos: mesa.galeria[0].trazos.length }, { palabra: mesa.galeria[0].palabra, autor: dibuja.nombre, aciertos: 1, trazos: 1 });
  mesa.saltar();
  assert.equal(mesa.galeria.length, 1, 'un turno sin dibujo no entra');
  assert.equal(mesa.vistaHost().dibujos, 1);
  mesa.terminar();
  mesa.nuevaPartida();
  assert.equal(mesa.galeria.length, 0);
});
