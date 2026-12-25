// Palabras que se pueden dibujar en un minuto, sin letras ni números.
export const NAVIDAD = [
  'árbol de navidad', 'pesebre', 'reno', 'trineo', 'estrella', 'campana', 'regalo', 'galleta', 'muñeco de nieve',
  'vela', 'corona', 'calcetín', 'bastón de caramelo', 'ángel', 'buñuelo', 'natilla', 'tamal', 'fuegos artificiales',
  'chimenea', 'papá noel', 'elfo', 'copo de nieve', 'bufanda', 'gorro', 'guirnalda', 'pino', 'burro', 'oveja',
  'camello', 'reyes magos', 'pavo', 'uvas', 'brindis', 'piñata', 'globo', 'maracas', 'tambor', 'pastor',
  'lechona', 'farol', 'cohete', 'esfera', 'muérdago', 'hielo', 'trompeta', 'abrazo', 'pastel', 'chocolate',
  'calendario', 'carta', 'cinta', 'moño', 'pantuflas', 'pijama', 'fogata', 'mesa servida', 'vino', 'sombrero',
];

export const GENERAL = [
  'casa', 'perro', 'gato', 'sol', 'luna', 'bicicleta', 'avión', 'barco', 'pizza', 'helado', 'guitarra', 'teléfono',
  'gafas', 'paraguas', 'zapato', 'reloj', 'dinosaurio', 'sirena', 'castillo', 'pirata', 'fantasma', 'arcoíris',
  'volcán', 'tiburón', 'pulpo', 'mariposa', 'araña', 'caracol', 'tortuga', 'jirafa', 'elefante', 'banano', 'piña',
  'sandía', 'hamburguesa', 'perro caliente', 'café', 'televisor', 'computador', 'cámara', 'llave', 'candado',
  'escalera', 'puente', 'montaña', 'playa', 'isla', 'tren', 'carro', 'moto', 'semáforo', 'cepillo de dientes',
  'tijeras', 'lápiz', 'libro', 'corazón', 'payaso', 'robot', 'extraterrestre', 'rey', 'bruja', 'nube', 'rayo',
  'tornado', 'balón', 'piscina', 'cama', 'silla', 'lámpara', 'ventana', 'flor', 'cactus', 'hongo', 'manzana',
  'huevo', 'pescado', 'gallina', 'vaca', 'cerdo', 'conejo', 'ratón', 'búho', 'pingüino', 'ballena', 'cangrejo',
  'arepa', 'empanada', 'hamaca', 'cometa', 'paracaídas', 'submarino', 'faro', 'ancla', 'espada', 'escudo',
];

export const MAZOS = {
  navidad: { nombre: 'Navideñas', palabras: NAVIDAD },
  general: { nombre: 'De todo', palabras: GENERAL },
  mezcla: { nombre: 'Mezcladas', palabras: [...NAVIDAD, ...GENERAL] },
};

// «Árbol de Navidad» y «arbol de navidad» cuentan igual.
export const comparable = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Distancia de edición, para avisar «¡casi!» cuando falta o sobra una letra.
export function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return fila[b.length];
}
