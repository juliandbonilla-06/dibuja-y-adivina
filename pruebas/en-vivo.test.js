import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SERVIDOR = fileURLToPath(new URL('../servidor.js', import.meta.url));
const PUERTO = 24700 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PUERTO}`;
const CABECERAS = { 'content-type': 'application/json', 'x-dibujo': '1', 'x-forwarded-for': '203.0.113.9' };
let proceso;

before(() => new Promise((listo, falla) => {
  proceso = spawn(process.execPath, [SERVIDOR], { env: { ...process.env, DIBUJO_PUERTO: String(PUERTO), DIBUJO_CLAVE_HOST: 'x' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let salida = '';
  proceso.stdout.on('data', (t) => { salida += t; if (salida.includes('Host:')) listo(); });
  proceso.on('exit', (codigo) => falla(new Error(`El servidor salió con ${codigo}`)));
}));
after(() => proceso?.kill());

const api = async (accion, datos) => {
  const r = await fetch(`${BASE}/api/${accion}`, { method: 'POST', headers: CABECERAS, body: JSON.stringify(datos) });
  return { status: r.status, cuerpo: await r.json() };
};

// Lee el canal en vivo de un jugador y guarda cada evento.
function escuchar(clave) {
  const eventos = [];
  const control = new AbortController();
  const listo = fetch(`${BASE}/eventos?clave=${encodeURIComponent(clave)}`, { signal: control.signal }).then(async (r) => {
    const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '';
    try {
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        resto += value;
        const partes = resto.split('\n\n');
        resto = partes.pop();
        for (const p of partes) {
          const evento = /^event: (.+)$/m.exec(p)?.[1];
          const datos = /^data: (.+)$/m.exec(p)?.[1];
          if (evento) eventos.push([evento, JSON.parse(datos)]);
        }
      }
    } catch { /* se cerró */ }
  });
  return { eventos, cerrar: () => control.abort(), listo };
}
const esperar = async (condicion) => {
  for (let i = 0; i < 100; i++) {
    const valor = condicion();
    if (valor) return valor;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('No llegó a tiempo');
};
const ultimoEstado = (canal) => canal.eventos.filter(([e]) => e === 'estado').at(-1)?.[1];

test('una partida entera por la red: elegir, dibujar en vivo y adivinar', async () => {
  const ana = (await api('entrar', { nombre: 'Ana' })).cuerpo.clave;
  const beto = (await api('entrar', { nombre: 'Beto' })).cuerpo.clave;
  const canalAna = escuchar(ana);
  const canalBeto = escuchar(beto);
  await esperar(() => ultimoEstado(canalAna)?.posiciones.every((p) => p.conectado));

  // Las acciones del host desde afuera necesitan la clave.
  assert.equal((await fetch(`${BASE}/host/empezar`, { method: 'POST', headers: CABECERAS, body: '{}' })).status, 403);
  const sesion = (await fetch(`${BASE}/entrar-host`, { method: 'POST', headers: CABECERAS, body: JSON.stringify({ clave: 'x' }) })).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`${BASE}/host/empezar`, { method: 'POST', headers: { ...CABECERAS, cookie: sesion }, body: '{}' })).status, 200);

  const enElegir = await esperar(() => [canalAna, canalBeto].find((c) => ultimoEstado(c)?.estado === 'elegir' && ultimoEstado(c).dibujo));
  const [dibuja, adivina, canalAdivina] = enElegir === canalAna ? [ana, beto, canalBeto] : [beto, ana, canalAna];
  assert.equal(ultimoEstado(canalAdivina).opciones, null);
  assert.equal((await api('elegir', { clave: dibuja, cual: 0 })).status, 200);
  const palabra = (await esperar(() => ultimoEstado(enElegir)?.estado === 'dibujar' && ultimoEstado(enElegir))).palabra;
  assert.ok(palabra);
  assert.equal(ultimoEstado(canalAdivina).palabra, null, 'quien adivina no ve la palabra');

  const r = await api('trazo', { clave: dibuja, id: 't1', color: '#c8202a', grosor: 14, puntos: [10, 20, 30, 40] });
  assert.equal(r.status, 200);
  const trazo = await esperar(() => canalAdivina.eventos.find(([e]) => e === 'trazo')?.[1]);
  assert.deepEqual(trazo.puntos, [10, 20, 30, 40]);
  assert.equal((await api('trazo', { clave: adivina, id: 't2', color: '#c8202a', grosor: 14, puntos: [1, 1] })).status, 409);

  assert.deepEqual((await api('adivinar', { clave: adivina, texto: 'nada que ver' })).cuerpo, {});
  const acierto = (await api('adivinar', { clave: adivina, texto: palabra })).cuerpo;
  assert.equal(acierto.acierto, true);
  const revelar = await esperar(() => ultimoEstado(canalAdivina)?.estado === 'revelar' && ultimoEstado(canalAdivina));
  assert.equal(revelar.palabra, palabra);

  canalAna.cerrar();
  canalBeto.cerrar();
});

test('el canal dice por qué alguien quedó fuera', async () => {
  const desconocida = escuchar('clave-que-no-existe');
  const motivo = await esperar(() => desconocida.eventos.find(([e]) => e === 'fuera')?.[1].motivo);
  assert.equal(motivo, 'desconocido', 'tras un reinicio del servidor la clave no existe y se puede volver a entrar solo');

  const caro = (await api('entrar', { nombre: 'Caro' })).cuerpo.clave;
  const canalCaro = escuchar(caro);
  await esperar(() => ultimoEstado(canalCaro));
  const sesion = (await fetch(`${BASE}/entrar-host`, { method: 'POST', headers: CABECERAS, body: JSON.stringify({ clave: 'x' }) })).headers.get('set-cookie').split(';')[0];
  const id = ultimoEstado(canalCaro).yo.id;
  await fetch(`${BASE}/host/quitar`, { method: 'POST', headers: { ...CABECERAS, cookie: sesion }, body: JSON.stringify({ id }) });
  assert.equal(await esperar(() => canalCaro.eventos.find(([e]) => e === 'fuera')?.[1].motivo), 'sacado');
  desconocida.cerrar();
  canalCaro.cerrar();
});
