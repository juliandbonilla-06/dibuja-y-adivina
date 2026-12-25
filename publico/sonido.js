// Sonidos hechos al vuelo, sin archivos: efectos y una cajita de música de fondo.
const NOTA = (n) => 440 * 2 ** ((n - 69) / 12);

// Melodía propia de cajita de música, en do mayor: acordes I–vi–IV–V, ocho tiempos cada uno.
const ACORDES = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const MELODIA = [
  76, null, 79, 76, 74, null, 72, null,
  72, null, 76, 72, 69, null, 71, 72,
  69, null, 72, 77, 76, null, 74, 72,
  71, null, 74, 79, 77, 76, 74, null,
];

export class Sonido {
  constructor({ efectos = true, musica = false } = {}) {
    this.activos = { efectos, musica };
    this.ctx = null;
    this.paso = 0;
    this.siguiente = 0;
    this.reloj = null;
    this.musicaPedida = false;
  }

  activar() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      // Un compresor deja todo más fuerte sin que se rompa en los parlantes del televisor.
      const compresor = this.ctx.createDynamicsCompressor();
      compresor.threshold.value = -18;
      compresor.ratio.value = 4;
      this.salida = this.ctx.createGain();
      this.salida.gain.value = 1.4;
      this.salida.connect(compresor).connect(this.ctx.destination);
      this.fondo = this.ctx.createGain();
      this.fondo.gain.value = .5;
      this.fondo.connect(this.salida);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.musicaPedida) this.arrancarMusica();
  }

  listo() { return this.ctx && this.ctx.state === 'running'; }

  ajustar(cual, si) {
    this.activos[cual] = si;
    if (cual === 'musica') this.musica(this.musicaPedida);
  }

  nota(frecuencia, inicio, dura, { tipo = 'sine', volumen = .25, destino, desliza } = {}) {
    if (!this.listo()) return;
    const t = this.ctx.currentTime + inicio;
    const osc = this.ctx.createOscillator();
    const gan = this.ctx.createGain();
    osc.type = tipo;
    osc.frequency.setValueAtTime(frecuencia, t);
    if (desliza) osc.frequency.exponentialRampToValueAtTime(desliza, t + dura);
    gan.gain.setValueAtTime(0, t);
    gan.gain.linearRampToValueAtTime(volumen, t + .008);
    gan.gain.exponentialRampToValueAtTime(.0001, t + dura);
    osc.connect(gan).connect(destino ?? this.salida);
    osc.start(t);
    osc.stop(t + dura + .05);
  }

  // Campanita: fundamental más un armónico brillante que se apaga rápido.
  campana(n, inicio = 0, volumen = .25, dura = .9) {
    this.nota(NOTA(n), inicio, dura, { tipo: 'sine', volumen });
    this.nota(NOTA(n) * 2.76, inicio, dura * .35, { tipo: 'sine', volumen: volumen * .35 });
  }

  efecto(fn) { if (this.activos.efectos) fn(); }

  turno() { this.efecto(() => [72, 76, 79, 84].forEach((n, i) => this.campana(n, i * .09, .3))); }
  llega() { this.efecto(() => this.nota(520, 0, .14, { tipo: 'triangle', volumen: .3, desliza: 1040 })); }
  intento() { this.efecto(() => this.nota(300, 0, .09, { tipo: 'triangle', volumen: .18, desliza: 220 })); }
  casi() { this.efecto(() => { this.campana(76, 0, .25, .3); this.campana(77, .14, .25, .4); }); }
  pista() { this.efecto(() => [88, 91, 96].forEach((n, i) => this.campana(n, i * .06, .12, .5))); }
  // Cuanto antes se adivina, más alta y larga la escala.
  acierto(puesto = 1) {
    this.efecto(() => {
      const base = puesto === 1 ? 79 : puesto === 2 ? 76 : 72;
      [0, 4, 7, 12].forEach((s, i) => this.campana(base + s, i * .07, .32, 1));
    });
  }
  otroAcerto() { this.efecto(() => this.campana(84, 0, .15, .5)); }
  tic(fuerte) { this.efecto(() => this.nota(fuerte ? 1500 : 1100, 0, .05, { tipo: 'square', volumen: .08 })); }
  revelar(alguien) {
    this.efecto(() => {
      if (alguien) [72, 76, 79].forEach((n, i) => this.campana(n, i * .12, .28, 1.2));
      else [67, 63, 60].forEach((n, i) => this.nota(NOTA(n), i * .22, .4, { tipo: 'triangle', volumen: .25 }));
    });
  }
  fanfarria() {
    this.efecto(() => [[72, 0], [76, .14], [79, .28], [84, .42], [79, .62], [84, .76]].forEach(([n, t]) => {
      this.campana(n, t, .3, .8);
      this.nota(NOTA(n - 12), t, .3, { tipo: 'triangle', volumen: .12 });
    }));
  }

  // -- Música de fondo -------------------------------------------------------

  musica(si) {
    this.musicaPedida = si;
    if (si && this.activos.musica) this.arrancarMusica();
    else this.pararMusica();
  }

  arrancarMusica() {
    if (this.reloj || !this.activos.musica || !this.listo()) return;
    this.siguiente = this.ctx.currentTime + .1;
    this.reloj = setInterval(() => this.programar(), 100);
  }

  pararMusica() {
    clearInterval(this.reloj);
    this.reloj = null;
  }

  programar() {
    const corchea = 60 / 104 / 2;
    while (this.siguiente < this.ctx.currentTime + .3) {
      const inicio = this.siguiente - this.ctx.currentTime;
      const i = this.paso % MELODIA.length;
      const acorde = ACORDES[Math.floor(i / 8)];
      if (MELODIA[i]) {
        this.nota(NOTA(MELODIA[i]), inicio, 1.1, { volumen: .07, destino: this.fondo });
        this.nota(NOTA(MELODIA[i]) * 3, inicio, .25, { volumen: .015, destino: this.fondo });
      }
      if (i % 2 === 0) this.nota(NOTA(acorde[(i / 2) % 3] - 12), inicio, .8, { tipo: 'triangle', volumen: .035, destino: this.fondo });
      if (i % 8 === 0) this.nota(NOTA(acorde[0] - 24), inicio, 1.8, { volumen: .06, destino: this.fondo });
      this.paso += 1;
      this.siguiente += corchea;
    }
  }
}
