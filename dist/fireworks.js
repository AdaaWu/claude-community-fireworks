import { GlowPass } from './glow.js';

const TAU = Math.PI * 2;
const SKY = 800;
const LIMIT = 3200;
const TILE = 40;
const random = (lo, hi) => lo + Math.random() * (hi - lo);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const colours = [
  '#ff754d', '#ffb452', '#ffe29a', '#fff3d7', '#ff829e', '#d199ff',
  '#ff506c', '#ffce42', '#85f398', '#45ead9', '#63baff', '#997aff',
  '#ff91dc', '#ff974b', '#df985e', '#f2c592', '#bcf9ff', '#c8bbff'
];

const schemes = {
  claude: [[0,1,2,3],[4,5,0,3],[13,4,15,2],[5,4,1,3],[14,0,4,2],[1,15,5,3]],
  festival: [[6,13,7,8,9,10,11,12],[9,10,11,16],[6,12,5,17],[8,9,7,3],[11,6,13,7],[10,12,9,2]],
  gold: [[14,1,2,3],[13,14,15,2],[2,15,1,3],[0,13,7,2],[15,2,14,3],[7,1,13,3]],
  aurora: [[9,10,11,16],[8,9,10,16],[11,5,12,17],[10,17,9,16],[12,5,10,16],[8,17,11,9]]
};

const forms = [
  'peony', 'chrysanthemum', 'willow', 'saturn', 'crossette', 'eclipse',
  'glitter', 'galaxy', 'heart', 'star', 'palm', 'butterfly', 'bouquet'
];

// 吉祥物點陣，每格寬 1 高 2，兩側缺口是眼睛
const MASCOT = [
  '000111111111111000',
  '000110111111011000',
  '011111111111111110',
  '000111111111111000',
  '000010100001010000'
];
const MASCOT_COLOURS = ['#d97757', '#e08560', '#cf6a4a'];
const MASCOT_Y = 0.43;
const MASCOT_LIGHT = 0.5;
const RISE = 0.8, LEAVE = 5.4, END = 7;

function surface(canvas, width, height) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const layer = canvas.cloneNode(false);
  layer.width = width;
  layer.height = height;
  return layer;
}

function makeAtlas(canvas) {
  const layer = surface(canvas, colours.length * TILE, TILE);
  const ctx = layer.getContext('2d');
  colours.forEach((colour, i) => {
    const x = (i + 0.5) * TILE;
    const glow = ctx.createRadialGradient(x, 20, 0, x, 20, 19);
    glow.addColorStop(0, '#fff9ed');
    glow.addColorStop(0.11, '#fff5df');
    glow.addColorStop(0.22, colour);
    glow.addColorStop(0.44, colour + '65');
    glow.addColorStop(0.76, colour + '14');
    glow.addColorStop(1, colour + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(i * TILE, 0, TILE, TILE);
  });
  return layer;
}

function spark() {
  return {
    x: 0, y: 0, ox: 0, oy: 0, vx: 0, vy: 0, gravity: 0, life: 0, age: 0,
    first: 0, last: 0, radius: 0, phase: 0, glitter: false, soft: false,
    split: 0, splitAt: 0, glow: false, next: -1
  };
}

export class FireworkRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.shader = GlowPass.create(canvas);
    this.ctx = this.shader ? null : canvas.getContext('2d', { alpha: true });
    this.time = 0;
    this.light = surface(canvas, 1, 1);
    this.ink = this.light.getContext('2d');
    this.sky = surface(canvas, 1, 1);
    this.frame = surface(canvas, 1, 1);
    this.mascot = null;
    this.title = 1;
    this.atlas = makeAtlas(canvas);
    this.pool = Array.from({ length: LIMIT }, spark);
    this.heads = new Int32Array(colours.length * 4);
    this.rockets = [];
    this.recent = [];
    this.n = 0;
    this.width = 0;
    this.quality = 1;
    this.frameTime = 1 / 60;
    this.afterglow = 0;
    this.stars = Array.from({ length: 145 }, () => ({
      x: Math.random(), y: Math.random(), r: random(0.45, 1.35), a: random(0.1, 0.48)
    }));
  }

  get count() {
    return this.n + this.rockets.length;
  }

  get mascotVisible() {
    return Boolean(this.mascot) && this.mascot.age > RISE * 0.5 && this.mascot.age < LEAVE + 0.7;
  }

  resize(width, height, dpr = 1) {
    // 光軌圖層上限 1450 像素，輸出畫布超過 1920 看不出差別
    if (this.shader) dpr = Math.min(dpr, 1920 / Math.max(width, height, 1));
    const w = Math.max(0, Math.round(width * dpr));
    const h = Math.max(0, Math.round(height * dpr));
    const previous = this.width;
    this.canvas.width = w;
    this.canvas.height = h;
    this.width = w && h ? SKY * w / h : 0;
    if (!this.width) {
      this.clear();
      return;
    }
    // 粒子沿用舞台高度座標，換比例時只需重定位水平方向。
    if (previous) {
      const ratio = this.width / previous;
      for (let i = 0; i < this.n; i++) {
        const p = this.pool[i];
        p.x *= ratio;
        p.vx *= ratio;
      }
    }
    const scale = Math.min(1, 1450 / w, 930 / h);
    this.light.width = this.sky.width = this.frame.width = Math.max(1, Math.round(w * scale));
    this.light.height = this.sky.height = this.frame.height = Math.max(1, Math.round(h * scale));
    const sx = this.light.width / this.width;
    const sy = this.light.height / SKY;
    this.ink.setTransform(sx, 0, 0, sy, 0, 0);
    const sky = this.sky.getContext('2d');
    sky.setTransform(sx, 0, 0, sy, 0, 0);
    sky.fillStyle = '#ffebdf';
    for (const star of this.stars) {
      sky.globalAlpha = star.a;
      sky.beginPath();
      sky.arc(star.x * this.width, star.y * SKY, star.r, 0, TAU);
      sky.fill();
    }
    if (this.shader) {
      this.shader.resize();
      return;
    }
    // 橢圓形透光遮罩讓中央投影文字保有對比。
    const ctx = this.ctx;
    ctx.setTransform(w, 0, 0, h, 0, 0);
    this.mask = ctx.createRadialGradient(0.5, 0.46, 0.02, 0.5, 0.46, 0.45);
    this.mask.addColorStop(0, 'rgba(0,0,0,.85)');
    this.mask.addColorStop(0.55, 'rgba(0,0,0,.72)');
    this.mask.addColorStop(1, 'transparent');
  }

  clear() {
    this.mascot = null;
    this.rockets.length = this.n = this.afterglow = 0;
    for (const ctx of [this.ctx, this.ink]) {
      if (!ctx) continue;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
  }

  launch({ x, y, size }, { palette = 'claude', density = 1, gentle = false } = {}) {
    if (!this.width || this.rockets.length >= 48) return;
    const choices = forms.filter(form => !this.recent.includes(form));
    const form = choices[Math.floor(Math.random() * choices.length)];
    this.recent.push(form);
    if (this.recent.length > 8) this.recent.shift();
    const options = schemes[palette] || schemes.claude;
    this.rockets.push({
      x: clamp(x, 0, 1), y: clamp(y, 0, 1), sx: clamp(x + random(-0.34, 0.34), 0.02, 0.98),
      bend: random(-0.065, 0.065), duration: random(0.55, 1.02), age: 0, embers: 0,
      form, scheme: options[Math.floor(Math.random() * options.length)],
      scale: ({ small: 0.73, medium: 1.04, large: 1.46 }[size] || 1) * random(0.91, 1.1),
      density: clamp(density, 0.35, 1.3), soft: gentle
    });
  }

  add(x, y, vx, vy, gravity, life, first, last, radius, soft) {
    if (this.n === LIMIT) return null;
    const p = this.pool[this.n++];
    p.ox = p.x = x;
    p.oy = p.y = y;
    Object.assign(p, { vx, vy, gravity, life, first, last, radius, soft });
    p.age = p.split = 0;
    p.phase = random(0, TAU);
    p.glow = Math.random() < 0.23 * this.quality;
    p.glitter = false;
    return p;
  }

  burst(r, gentle) {
    const soft = gentle || r.soft;
    const form = r.form;
    const scheme = r.scheme;
    const room = 1 - this.n / LIMIT;
    const count = Math.min(LIMIT - this.n, Math.max(8, Math.round(
      108 * r.scale * r.density * this.quality * room * (soft ? 0.4 : 1)
    )));
    const x = r.x * this.width;
    const y = r.y * SKY;
    const speed = 215 * r.scale * Math.min(1, this.width / 680);
    const tilt = form === 'heart' || form === 'butterfly' || form === 'palm' || form === 'willow'
      ? random(-0.16, 0.16) : random(-0.65, 0.65);
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    const offset = random(0, TAU);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const angle = TAU * u;
      const z = 1 - 2 * u;
      const latitude = Math.sqrt(1 - z * z);
      const longitude = i * 2.399963 + offset;
      let dx = latitude * Math.cos(longitude), dy = z;
      let depth = latitude * Math.sin(longitude);
      let gravity = 33, life = random(1.25, 1.85);
      let colour = scheme[Math.floor(u * scheme.length)];
      let radius = random(6, 11);
      let split = 0;
      switch (form) {
        case 'chrysanthemum': {
          const tier = i % 3;
          const a = angle + tier * 1.3;
          dx = Math.cos(a) * (1.1 - tier * 0.24);
          dy = Math.sin(a) * (1.1 - tier * 0.24);
          colour = scheme[tier];
          life += 0.6;
          break;
        }
        case 'willow':
          dx = Math.cos(longitude) * latitude * 0.92;
          dy = -Math.abs(z) * 1.12 - 0.14;
          gravity = 182;
          life = random(3.1, 4.2);
          colour = i % 4 ? 2 : scheme[0];
          break;
        case 'saturn': {
          if (i % 4 !== 0) {
            const ring = i % 3;
            dx = Math.cos(angle) * (1.24 + ring * 0.1);
            dy = Math.sin(angle) * (0.24 + ring * 0.05);
            depth = Math.sin(angle);
            colour = scheme[ring];
          } else {
            dx *= 0.50;
            dy *= 0.50;
          }
          gravity = 13;
          break;
        }
        case 'crossette':
        case 'bouquet':
          if (i % Math.max(2, Math.floor(count / 8)) === 0) split = form === 'bouquet' ? 11 : 4;
          if (!split) { dx *= 0.65; dy *= 0.65; }
          break;
        case 'eclipse':
          dx = Math.cos(angle) * (i % 3 ? 1 : 0.54);
          dy = Math.sin(angle) * (i % 3 ? 1 : 0.54);
          colour = scheme[0];
          life = 2.1;
          break;
        case 'galaxy': {
          const arm = i % 3;
          const a = offset + arm * TAU / 3 + u * 5;
          dx = Math.cos(a) * (0.12 + u);
          dy = Math.sin(a) * (0.12 + u) * 0.69;
          gravity = 9;
          colour = scheme[arm];
          break;
        }
        case 'heart':
          dx = Math.sin(angle) ** 3;
          dy = -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle)
            - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) / 16;
          gravity = 12;
          break;
        case 'star': {
          const edge = Math.floor(u * 10), t = u * 10 - edge;
          const a = edge * TAU / 10 - TAU / 4, b = a + TAU / 10;
          const outer = edge % 2 ? 0.43 : 1, inner = edge % 2 ? 1 : 0.43;
          dx = Math.cos(a) * outer * (1 - t) + Math.cos(b) * inner * t;
          dy = Math.sin(a) * outer * (1 - t) + Math.sin(b) * inner * t;
          gravity = 12;
          break;
        }
        case 'palm': {
          const a = -Math.PI + 0.2 + (i % 8) * (Math.PI - 0.4) / 7;
          const reach = (0.43 + u) * random(0.97, 1.03);
          dx = Math.cos(a) * reach;
          dy = Math.sin(a) * reach - 0.3;
          gravity = 127;
          life += 0.85;
          break;
        }
        case 'butterfly': {
          const lobe = 0.3 + 0.86 * Math.abs(Math.sin(2 * angle));
          dx = Math.cos(angle) * lobe;
          dy = Math.sin(angle) * lobe * (Math.sin(angle) > 0 ? 0.73 : 1.12);
          gravity = 12;
          break;
        }
      }
      const p = this.add(x, y, speed * (dx * cos - dy * sin), speed * (dx * sin + dy * cos),
        gravity, life, colour, scheme[(i + 1) % scheme.length], radius * (1 + depth * 0.28), soft);
      if (!p) break;
      p.glitter = form === 'glitter' || form === 'chrysanthemum' || form === 'willow';
      p.split = split;
      p.splitAt = random(0.48, 0.74);
    }
    if (!soft) this.sprite(x, y, scheme[0], 62 * r.scale, 0.46);
  }

  showMascot(options = {}) {
    if (!this.width || this.mascot) return;
    const dots = [];
    MASCOT.forEach((row, r) => [...row].forEach((cell, c) => {
      if (cell === '0') return;
      for (let sy = 0; sy < 6; sy++) for (let sx = 0; sx < 3; sx++) dots.push({
        x: c + (sx + 0.5) / 3 - 9, y: r * 2 + (sy + 0.5) / 3 - 5,
        wait: random(0, 0.35), phase: random(0, TAU), colour: MASCOT_COLOURS[Math.floor(Math.random() * 3)],
        vx: random(-150, 150), vy: random(-190, 20), px: null, py: null
      });
    }));
    this.mascot = { age: 0, dots, options, soft: options.gentle, burst: false, salutes: 0 };
  }

  // 火箭升空後炸開，火花聚成吉祥物，停留後散落
  drawMascot(dt, gentle) {
    const m = this.mascot, ink = this.ink, soft = gentle || m.soft;
    m.age += dt;
    if (m.age >= END) { this.mascot = null; return; }
    const cx = this.width / 2, cy = SKY * MASCOT_Y;
    if (m.age < RISE) {
      const y = cy + (SKY - cy) * (1 - m.age / RISE) ** 1.5;
      this.sprite(cx, y, 1, 34, soft ? 0.4 : 0.9);
      return;
    }
    if (!m.burst) {
      m.burst = true;
      this.burst({ x: 0.5, y: MASCOT_Y, form: 'chrysanthemum', scheme: schemes.claude[0], scale: 1.9, density: 1.3, soft }, gentle);
    }
    // 停留時左右兩側放禮炮
    while (m.salutes < 3 && m.age - RISE > m.salutes * 1.2) {
      m.salutes++;
      for (const x of [random(0.07, 0.17), random(0.83, 0.93)]) {
        this.launch({ x, y: random(0.15, 0.5), size: 'medium' }, m.options);
      }
    }
    const unit = Math.min(this.width * 0.56 / 18, SKY * 0.46 / 10);
    const t = m.age - RISE;
    const bob = -Math.abs(Math.sin(Math.max(0, t - 1.5) * 4.2)) * unit * 0.55 * (m.age < LEAVE ? 1 : 0);
    const out = this.frame.getContext('2d');
    out.setTransform(this.frame.width / this.width, 0, 0, this.frame.height / SKY, 0, 0);
    out.globalCompositeOperation = 'copy';
    out.globalAlpha = 1;
    out.drawImage(this.light, 0, 0, this.width, SKY);
    out.globalCompositeOperation = 'source-over';
    const side = unit / 3 * 0.74;
    for (const d of m.dots) {
      const q = clamp((t - d.wait) / 0.9, 0, 1) - 1;
      const k = 1 + 2.2 * q ** 3 + 1.2 * q ** 2;
      const e = Math.max(0, m.age - LEAVE - d.wait);
      const x = cx + d.x * unit * k + d.vx * e;
      const y = cy + d.y * unit * k + bob + d.vy * e + 230 * e * e;
      const twinkle = soft ? 0.7 : 0.88 + 0.12 * Math.sin(d.phase + m.age * 5);
      const alpha = twinkle * Math.max(0, 1 - e / 1.2);
      out.globalAlpha = alpha * MASCOT_LIGHT;
      out.fillStyle = d.colour;
      out.fillRect(x - side / 2, y - side / 2, side, side);
      // 飛行與散落時在光軌圖層留下尾巴
      if (d.px !== null && (q < -0.05 || e > 0)) {
        ink.globalAlpha = alpha * 0.22;
        ink.strokeStyle = d.colour;
        ink.lineWidth = 1.2;
        ink.beginPath();
        ink.moveTo(d.px, d.py);
        ink.lineTo(x, y);
        ink.stroke();
      }
      d.px = x;
      d.py = y;
    }
    m.drawn = true;
  }

  sprite(x, y, colour, size, alpha) {
    this.ink.globalAlpha = alpha;
    this.ink.drawImage(this.atlas, colour * TILE, 0, TILE, TILE,
      x - size / 2, y - size / 2, size, size);
  }

  fly(dt, gentle) {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      const old = r.age / r.duration;
      r.age += dt;
      const t = Math.min(1, r.age / r.duration);
      const xAt = t => this.width * (r.sx + (r.x - r.sx) * t + r.bend * Math.sin(Math.PI * t));
      const yAt = t => SKY * (r.y + (1.02 - r.y) * (1 - t) ** 1.55);
      const x = xAt(t), y = yAt(t), soft = gentle || r.soft;
      const ctx = this.ink;
      ctx.globalAlpha = soft ? 0.42 : 0.83;
      ctx.strokeStyle = colours[r.scheme[0]];
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(xAt(old), yAt(old));
      ctx.lineTo(x, y);
      ctx.stroke();
      this.sprite(x, y, r.scheme[1], soft ? 10 : 19, soft ? 0.4 : 0.86);
      r.embers += dt * (soft ? 12 : 39) * this.quality;
      while (r.embers >= 1) {
        r.embers--;
        const at = random(old, t);
        this.add(xAt(at), yAt(at), random(-18, 18), random(6, 42), 58,
          random(0.24, 0.49), r.scheme[2], r.scheme[0], 6, soft);
      }
      if (t === 1) {
        this.burst(r, gentle);
        this.rockets.splice(i, 1);
      }
    }
  }

  split(p, gentle) {
    const count = (gentle || p.soft) && p.split > 4 ? 5 : p.split;
    const speed = count === 4 ? 97 : 65;
    for (let j = 0; j < count; j++) {
      const a = p.phase + TAU * j / count;
      this.add(p.x, p.y, p.vx * 0.32 + Math.cos(a) * speed, p.vy * 0.32 + Math.sin(a) * speed,
        58, random(0.55, 0.98), p.last, p.first, 7, gentle || p.soft);
    }
  }

  particles(dt, gentle) {
    const ctx = this.ink;
    const drag = Math.exp(-0.67 * dt);
    this.heads.fill(-1);
    // 先壓實存活粒子，再依顏色與亮度合併筆畫。
    let i = 0;
    while (i < this.n) {
      const p = this.pool[i];
      p.age += dt;
      if (p.age >= p.life || p.y > SKY + 36) {
        this.pool[i] = this.pool[--this.n];
        this.pool[this.n] = p;
        continue;
      }
      p.ox = p.x;
      p.oy = p.y;
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.split && p.age >= p.splitAt) {
        this.split(p, gentle);
        p.split = 0;
        p.life = p.age + 0.08;
      }
      const t = p.age / p.life;
      const soft = gentle || p.soft;
      const twinkle = !soft && p.glitter ? 0.66 + 0.34 * Math.sin(p.phase + p.age * (12 + p.phase)) : 1;
      const strength = (1 - t * t) * twinkle * (soft ? 0.46 : 1);
      const colour = t < 0.43 + 0.12 * Math.sin(p.phase) ? p.first : p.last;
      const bucket = colour * 4 + Math.min(3, Math.floor(strength * 4));
      p.next = this.heads[bucket];
      this.heads[bucket] = i++;
      if (p.glow && strength > 0.14) {
        this.sprite(p.x, p.y, colour, p.radius * (1.15 - t * 0.4), strength * 0.8);
      }
    }
    for (let b = 0; b < this.heads.length; b++) {
      if (this.heads[b] < 0) continue;
      const level = b % 4;
      ctx.globalAlpha = [0.09, 0.29, 0.54, 0.79][level];
      ctx.strokeStyle = colours[b >> 2];
      ctx.lineWidth = 0.85 + level * 0.26;
      ctx.beginPath();
      for (let j = this.heads[b]; j >= 0; j = this.pool[j].next) {
        const p = this.pool[j];
        ctx.moveTo(p.ox - p.vx * 0.013, p.oy - p.vy * 0.013);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }

  render(dt, { gentle = false } = {}) {
    if (!this.width) return;
    dt = clamp(dt || 0, 0, 0.035);
    const ctx = this.ctx;
    const ink = this.ink;
    if (dt > 0) {
      this.frameTime += (dt - this.frameTime) * (1 - Math.exp(-dt * 2));
      if (this.frameTime > 0.019) this.quality = Math.max(0.32, this.quality - dt * 0.44);
      else if (this.frameTime < 0.0178) this.quality = Math.min(1, this.quality + dt * 0.065);
      if (this.count || this.afterglow > 0 || this.mascot) {
        ink.globalCompositeOperation = 'destination-out';
        ink.globalAlpha = -Math.expm1(-dt * (gentle ? 8 : 5.3));
        ink.fillStyle = '#000';
        ink.fillRect(0, 0, this.width, SKY);
        ink.globalCompositeOperation = 'lighter';
        this.fly(dt, gentle);
        this.particles(dt, gentle);
        if (this.mascot) this.drawMascot(dt, gentle);
        this.afterglow = this.count || this.mascot ? 1.45 : Math.max(0, this.afterglow - dt);
        if (!this.afterglow) ink.clearRect(0, 0, this.width, SKY);
      }
    }
    const light = this.mascot?.drawn ? this.frame : this.light;
    this.title = clamp(this.title + (this.mascotVisible ? -dt : dt) * 2, 0, 1);
    if (this.shader) {
      this.time += dt;
      this.shader.draw(light, this.sky, this.time, gentle, this.title);
      return;
    }
    ctx.globalCompositeOperation = 'copy';
    ctx.globalAlpha = 1;
    ctx.drawImage(this.sky, 0, 0, 1, 1);
    if (this.count || this.afterglow) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = gentle ? 0.68 : 1;
      ctx.drawImage(light, 0, 0, 1, 1);
      ctx.globalAlpha = this.title;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = this.mask;
      ctx.fillRect(0, 0, 1, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
