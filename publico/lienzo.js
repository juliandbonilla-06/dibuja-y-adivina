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
  sumar({ lamina, id, color, grosor, puntos, relleno }) {
    if (lamina !== this.lamina) return;
    let trazo = this.trazos.at(-1);
    let desde = 0;
    if (trazo?.id === id) {
      desde = trazo.puntos.length - 2;
      trazo.puntos.push(...puntos);
    } else {
      trazo = { id, color, grosor, relleno, puntos: [...puntos] };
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

  pintar({ color, grosor, puntos, relleno }, desde) {
    if (!this.factor) return;
    if (relleno) return this.rellenar(puntos[0] * this.factor, puntos[1] * this.factor, color);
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

  // Balde de pintura: rellena la zona del color tocado, con algo de tolerancia para los bordes suavizados.
  rellenar(x0, y0, color) {
    const { width: an, height: al } = this.canvas;
    const x = Math.min(an - 1, Math.max(0, Math.floor(x0)));
    const y = Math.min(al - 1, Math.max(0, Math.floor(y0)));
    const imagen = this.c.getImageData(0, 0, an, al);
    const px = new Uint32Array(imagen.data.buffer);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const nuevo = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    const base = px[y * an + x];
    if (base === nuevo) return;
    const br = base & 255, bg = (base >> 8) & 255, bb = (base >> 16) & 255;
    const parecido = (v) => Math.abs((v & 255) - br) + Math.abs(((v >> 8) & 255) - bg) + Math.abs(((v >> 16) & 255) - bb) < 120;
    const visto = new Uint8Array(an * al);
    const pila = [x, y];
    while (pila.length) {
      const fy = pila.pop();
      let fx = pila.pop();
      let i = fy * an + fx;
      while (fx > 0 && !visto[i - 1] && parecido(px[i - 1])) { fx -= 1; i -= 1; }
      let arriba = false, abajo = false;
      for (; fx < an && !visto[i] && parecido(px[i]); fx += 1, i += 1) {
        visto[i] = 1;
        px[i] = nuevo;
        if (fy > 0) {
          const sube = !visto[i - an] && parecido(px[i - an]);
          if (sube && !arriba) pila.push(fx, fy - 1);
          arriba = sube;
        }
        if (fy < al - 1) {
          const baja = !visto[i + an] && parecido(px[i + an]);
          if (baja && !abajo) pila.push(fx, fy + 1);
          abajo = baja;
        }
      }
    }
    // Un píxel de más alrededor tapa el halo claro que deja el borde suavizado.
    for (let fy = 1; fy < al - 1; fy++) {
      for (let fx = 1, i = fy * an + 1; fx < an - 1; fx++, i++) {
        if (!visto[i] && (visto[i - 1] === 1 || visto[i + 1] === 1 || visto[i - an] === 1 || visto[i + an] === 1)) { px[i] = nuevo; visto[i] = 2; }
      }
    }
    this.c.putImageData(imagen, 0, 0);
  }

  // De la posición del dedo en pantalla a puntos de la hoja.
  punto(evento) {
    const caja = this.canvas.getBoundingClientRect();
    const x = Math.round(((evento.clientX - caja.left) / caja.width) * ANCHO);
    const y = Math.round(((evento.clientY - caja.top) / caja.height) * ALTO);
    return [Math.min(ANCHO, Math.max(0, x)), Math.min(ALTO, Math.max(0, y))];
  }
}
