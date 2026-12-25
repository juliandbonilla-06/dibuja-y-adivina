// Sonidos hechos al vuelo, sin archivos: campanita, tic del reloj y fanfarria.
export class Sonido {
  constructor(activo = true) {
    this.activo = activo;
    this.ctx = null;
  }

  activar() {
    if (!this.activo) return;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  nota(frecuencia, inicio, dura, { tipo = 'sine', volumen = .18 } = {}) {
    if (!this.activo || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + inicio;
    const osc = this.ctx.createOscillator();
    const gan = this.ctx.createGain();
    osc.type = tipo;
    osc.frequency.value = frecuencia;
    gan.gain.setValueAtTime(0, t);
    gan.gain.linearRampToValueAtTime(volumen, t + .01);
    gan.gain.exponentialRampToValueAtTime(.0001, t + dura);
    osc.connect(gan).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dura + .05);
  }

  acierto() { [1047, 1319, 1568].forEach((f, i) => this.nota(f, i * .07, .5, { tipo: 'triangle' })); }
  tic(fuerte) { this.nota(fuerte ? 1200 : 900, 0, .07, { tipo: 'square', volumen: .05 }); }
  fin() { [523, 392, 330].forEach((f, i) => this.nota(f, i * .16, .45, { tipo: 'triangle', volumen: .2 })); }
  turno() { [659, 880].forEach((f, i) => this.nota(f, i * .12, .35, { tipo: 'sine' })); }
  fanfarria() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.nota(f, i * .13, .4, { tipo: 'triangle', volumen: .2 })); }
}
