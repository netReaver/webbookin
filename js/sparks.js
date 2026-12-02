import { SPARKS } from './config.js';

const TAU = Math.PI * 2;

// цвет остывающей искры: белый жар → жёлтый → оранжевый → красный → тёмный
const HEAT = [
  [0.0, 255, 246, 222],
  [0.16, 255, 216, 150],
  [0.42, 255, 150, 62],
  [0.72, 214, 62, 42],
  [1.0, 96, 20, 22],
];

const randomBetween = (min, max) => min + Math.random() * (max - min);

function heat(progress) {
  const p = Math.min(1, Math.max(0, progress));

  for (let index = 1; index < HEAT.length; index += 1) {
    const to = HEAT[index];
    if (p > to[0]) continue;

    const from = HEAT[index - 1];
    const t = (p - from[0]) / (to[0] - from[0] || 1);

    return `rgb(${Math.round(from[1] + (to[1] - from[1]) * t)}, ${Math.round(from[2] + (to[2] - from[2]) * t)}, ${Math.round(from[3] + (to[3] - from[3]) * t)})`;
  }

  const last = HEAT[HEAT.length - 1];
  return `rgb(${last[1]}, ${last[2]}, ${last[3]})`;
}

export class SparkField {
  constructor(host, canvas) {
    this.host = host;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.running = false;
    this.last = 0;
    this.width = 0;
    this.height = 0;
    this.ratio = 1;
    this.glow = this.createGlow();
    this.still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    this.resize();
    new ResizeObserver(() => this.resize()).observe(host);
  }

  createGlow() {
    const sprite = document.createElement('canvas');
    sprite.width = 64;
    sprite.height = 64;

    const ctx = sprite.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255, 214, 160, 0.85)');
    gradient.addColorStop(0.4, 'rgba(255, 140, 70, 0.28)');
    gradient.addColorStop(1, 'rgba(255, 120, 60, 0)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);

    return sprite;
  }

  resize() {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    if (!width || !height) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(width);
    const h = Math.round(height);

    if (w === this.width && h === this.height && ratio === this.ratio) return;

    this.width = w;
    this.height = h;
    this.ratio = ratio;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  burst(x, y, { count = 15, spread = 24, power = 1 } = {}) {
    if (this.still || document.body.classList.contains('animations-off')) return;

    const boost = SPARKS.intensity ?? 1;
    const sparks = Math.max(1, Math.round(count * 1.5 * boost));
    const embers = Math.round((3 + Math.random() * 3) * power * boost);
    const jitter = spread * 0.2;

    // короткая вспышка в точке удара
    this.particles.push({ kind: 'flash', x, y, age: 0, life: 260, size: 30 * power });

    // искры: веер вокруг «вниз», часть вылетает вверх и потом падает
    for (let index = 0; index < sparks; index += 1) {
      const fan = randomBetween(-1.35, 1.35);
      const angle = Math.PI / 2 + fan;
      const speed = randomBetween(80, 270) * Math.sqrt(power) * (1 - Math.abs(fan) * 0.18);
      const kick = Math.random() < 0.22 ? randomBetween(40, 120) : 0;

      this.particles.push({
        kind: 'spark',
        x: x + randomBetween(-jitter, jitter),
        y: y + randomBetween(-2, 2),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - kick,
        size: randomBetween(1.4, 2.7),
        life: randomBetween(SPARKS.lifeMin, SPARKS.lifeMax) * 0.56 * randomBetween(0.8, 1.2),
        age: 0,
        splitAt: Math.random() < 0.18 ? randomBetween(0.3, 0.55) : 0,
      });
    }

    // угольки: медленные, мерцают и чуть дрейфуют
    for (let index = 0; index < embers; index += 1) {
      this.particles.push({
        kind: 'ember',
        x: x + randomBetween(-jitter * 1.5, jitter * 1.5),
        y: y + randomBetween(0, 4),
        vx: randomBetween(-34, 34),
        vy: randomBetween(6, 46),
        size: randomBetween(1.6, 2.8),
        life: randomBetween(SPARKS.lifeMin, SPARKS.lifeMax),
        age: 0,
        phase: randomBetween(0, TAU),
      });
    }

    if (this.particles.length > 420) {
      this.particles.splice(0, this.particles.length - 420);
    }

    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame((time) => this.tick(time));
    }
  }

  tick(time) {
    const delta = Math.max(0, Math.min((time - this.last) / 1000, 0.05));
    this.last = time;

    this.ctx.clearRect(0, 0, this.width, this.height);
    this.update(delta);
    this.draw();

    if (this.particles.length) {
      requestAnimationFrame((next) => this.tick(next));
    } else {
      this.running = false;
    }
  }

  update(delta) {
    const keep = [];
    const born = [];
    const gravity = SPARKS.gravity * 1000 * 1.6;
    const drag = Math.pow(SPARKS.drag, delta * 60);
    const air = Math.pow(0.988, delta * 60);

    for (const particle of this.particles) {
      particle.age += delta * 1000;
      if (particle.age >= particle.life) continue;

      if (particle.kind === 'flash') {
        keep.push(particle);
        continue;
      }

      if (particle.kind === 'ember') {
        particle.vy += gravity * 0.12 * delta;
        particle.vx = particle.vx * drag + Math.sin(particle.age * 0.004 + particle.phase) * 14 * delta;
      } else {
        particle.vy += gravity * 0.5 * delta;
        particle.vx *= air;
        particle.vy *= air;
      }

      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;

      // часть искр «выстреливает» и делится на мелкие
      if (particle.splitAt && particle.age / particle.life >= particle.splitAt) {
        particle.splitAt = 0;

        for (let index = 0; index < 2; index += 1) {
          born.push({
            kind: 'spark',
            x: particle.x,
            y: particle.y,
            vx: particle.vx * 0.5 + randomBetween(-80, 80),
            vy: particle.vy * 0.4 + randomBetween(-70, 40),
            size: particle.size * 0.6,
            life: randomBetween(380, 720),
            age: 0,
            splitAt: 0,
          });
        }
      }

      keep.push(particle);
    }

    this.particles = keep.concat(born);
  }

  draw() {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (const particle of this.particles) {
      const progress = particle.age / particle.life;

      if (particle.kind === 'flash') {
        const radius = particle.size * (0.6 + progress * 1.4);
        ctx.globalAlpha = (1 - progress) ** 2 * 0.85;
        ctx.drawImage(this.glow, particle.x - radius, particle.y - radius, radius * 2, radius * 2);
        continue;
      }

      if (particle.kind === 'ember') {
        const flicker = 0.65 + 0.35 * Math.sin(particle.age * 0.02 + particle.phase);
        const alpha = (1 - progress) * flicker;
        const halo = particle.size * 7;

        ctx.globalAlpha = alpha * 0.55;
        ctx.drawImage(this.glow, particle.x - halo / 2, particle.y - halo / 2, halo, halo);

        ctx.globalAlpha = Math.min(1, alpha * 1.3);
        ctx.fillStyle = heat(progress * 0.8);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size * 0.55, 0, TAU);
        ctx.fill();
        continue;
      }

      // искра: длинный тусклый хвост + короткая яркая голова
      const speed = Math.hypot(particle.vx, particle.vy) || 1;
      const tail = Math.min(30, Math.max(4, speed * 0.05));
      const nx = particle.vx / speed;
      const ny = particle.vy / speed;
      const alpha = (1 - progress) ** 1.15;
      const color = heat(progress);
      const width = particle.size * (1 - progress * 0.55);

      ctx.strokeStyle = color;

      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = width * 0.7;
      ctx.beginPath();
      ctx.moveTo(particle.x - nx * tail, particle.y - ny * tail);
      ctx.lineTo(particle.x, particle.y);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(particle.x - nx * tail * 0.4, particle.y - ny * tail * 0.4);
      ctx.lineTo(particle.x, particle.y);
      ctx.stroke();

      if (progress < 0.5) {
        const halo = particle.size * 5;
        ctx.globalAlpha = alpha * 0.45;
        ctx.drawImage(this.glow, particle.x - halo / 2, particle.y - halo / 2, halo, halo);
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}
