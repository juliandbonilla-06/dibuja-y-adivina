// La hoja de dibujo: 1000 × 750 puntos, igual en todas las pantallas.
export const ANCHO = 1000;
export const ALTO = 750;

export class Lienzo {
  constructor(canvas) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d');
    this.lamina = 0;
    this.trazos = [];
    new ResizeObserver(() => this.medir()).observe(canvas);
    this.medir();
  }

  medir() {
    const caja = this.canvas.getBoundingClientRect();
    if (!caja.width) return;
    const escala = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(caja.width * escala);
    this.canvas.height = Math.round(caja.width * escala * ALTO / ANCHO);
    this.factor = this.canvas.width / ANCHO;
    this.pintarTodo();
  }

  poner({ lamina, trazos }) {
    this.lamina = lamina;
    this.trazos = trazos.map((t) => ({ ...t, puntos: [...t.puntos] }));
    this.pintarTodo();
  }

  // Un pedazo nuevo de un trazo: se pinta solo lo que llegó.
  sumar({ lamina, id, color, grosor, puntos }) {
    if (lamina !== this.lamina) return;
    let trazo = this.trazos.at(-1);
    let desde = 0;
    if (trazo?.id === id) {
      desde = trazo.puntos.length - 2;
      trazo.puntos.push(...puntos);
    } else {
      trazo = { id, color, grosor, puntos: [...puntos] };
      this.trazos.push(trazo);
    }
    this.pintar(trazo, desde);
  }

  pintarTodo() {
    if (!this.factor) return;
    this.c.fillStyle = '#ffffff';
    this.c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (const t of this.trazos) this.pintar(t, 0);
  }

  pintar({ color, grosor, puntos }, desde) {
    if (!this.factor) return;
    const c = this.c, f = this.factor;
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = grosor * f;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (puntos.length === 2) {
      c.beginPath();
      c.arc(puntos[0] * f, puntos[1] * f, grosor * f / 2, 0, Math.PI * 2);
      c.fill();
      return;
    }
    c.beginPath();
    c.moveTo(puntos[desde] * f, puntos[desde + 1] * f);
    for (let i = desde + 2; i < puntos.length; i += 2) c.lineTo(puntos[i] * f, puntos[i + 1] * f);
    c.stroke();
  }

  // De la posición del dedo en pantalla a puntos de la hoja.
  punto(evento) {
    const caja = this.canvas.getBoundingClientRect();
    const x = Math.round(((evento.clientX - caja.left) / caja.width) * ANCHO);
    const y = Math.round(((evento.clientY - caja.top) / caja.height) * ALTO);
    return [Math.min(ANCHO, Math.max(0, x)), Math.min(ALTO, Math.max(0, y))];
  }
}
