// @ts-nocheck

const W = 320, H = 200;
const base = new Uint8Array(W * H), fb = new Uint8Array(W * H), lit = new Float32Array(W * H);
const BAYER = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)] / 16;

/* Paleta base (índices fijos) y variaciones por umbral de corrupción */
const PAL0 = ['#000000','#110a06','#23160c','#3b2614','#5c3c1e','#86592b','#c7a46a','#eedcae',
              '#7a1d16','#b98a2e','#d8541e','#f2a33c','#ffe7a0','#16242c','#5f8c99','#c48b63'];
const OVR = {
  0: {},
  25: {3:'#362618',4:'#533a22',5:'#7a5530',13:'#13252f',14:'#5a8f8a'},
  50: {2:'#261209',3:'#42200f',4:'#66301a',5:'#8e4626',6:'#c99572',8:'#8f1410',10:'#c83c18',11:'#ee8a30',12:'#ffd890',14:'#6fb09a'},
  75: {1:'#12060a',2:'#2a0c10',3:'#48141a',4:'#6e2224',5:'#963a30',6:'#c47a6c',7:'#e8b8a4',9:'#9a6a3a',10:'#b02a20',11:'#e86a3a',12:'#ffc8a0',13:'#1c1020',14:'#8ad0a8'},
  100:{1:'#0e0a0a',2:'#2a0f14',3:'#4a1622',4:'#7a2a34',5:'#a8483c',6:'#d48a7a',7:'#f0c8b4',8:'#3a0a10',9:'#6a5a3a',10:'#5a8a6a',11:'#a8d8a0',12:'#f0ffe0',13:'#0c1a14',14:'#a0f0c0',15:'#d0a090'}
};
const hex = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
let PAL = [];


/* Utilidades */
function hash(x, y) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), u0 = x - xi, v0 = y - yi, u = u0*u0*(3-2*u0), v = v0*v0*(3-2*v0);
  const a = hash(xi,yi), b = hash(xi+1,yi), c = hash(xi,yi+1), e = hash(xi+1,yi+1); return a + (b-a)*u + (c-a)*v + (a-b-c+e)*u*v; }
const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const ps = (buf, x, y, c) => { x |= 0; y |= 0; if (inb(x, y)) buf[y * W + x] = c; };
const L = (x, y) => inb(x|0, y|0) ? lit[(y|0) * W + (x|0)] : 0;

/* Velas: x, y (base), altura */
const CANDLES = [
  [124,108,8],[129,108,12],[134,108,6],[186,108,7],[191,108,11],[196,108,9],
  [143,107,6],[177,107,6],
  [84,162,9],[90,165,6],[206,160,10],[213,164,7],[200,166,5]
];
const LIGHTS = CANDLES.map(([x,y,h]) => ({ x: x + .5, y: y - h - 3 }));

function lightAt(x, y) { let l = .05; for (const c of LIGHTS) { const dx = x - c.x, dy = (y - c.y) * 1.25; l += .19 / (1 + (dx*dx + dy*dy) / 700); } return Math.min(l, 1.2); }

/* Mapas de píxeles de los exvotos */
const SHAPES = {
  pierna: ['.##..','.##..','.##..','.###.','.###.','..##.','..##.','..##.','..##.','..##.','..##.','..###','..####'],
  mano:   ['..#.#..','.##.##.','.#####.','.######','.#####.','..###..','..###..'],
  pulmon: ['....#....','....#....','.##.#.##.','####.####','####.####','####.####','####.####','.###.###.','..#...#..'],
  raro:   ['.#..#..#.','###.##.##','#########','.#######.','#########','##.###.##','.#..#..#.'],
  ojo:    ['..#####..','.#######.','#########','.#######.','..#####..']
};
const EXVOTOS = [
  ['pierna',46,50],['mano',58,54],['pulmon',70,46],['pierna',86,52],['mano',97,62],['pulmon',50,74],['raro',74,76],['mano',94,84],
  ['pulmon',214,48],['pierna',230,46],['ojo',242,58],['mano',256,50],['pierna',272,54],['pulmon',224,74],['mano',250,80],['raro',266,76]
];

let level = 0;

function drawShape(buf, rows, ox, oy) {
  const g = (x, y) => y >= 0 && y < rows.length && rows[y][x] === '#';
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
    if (!g(x, y)) continue;
    const l = L(ox + x, oy + y) + .12;
    let c = (!g(x, y-1) || !g(x-1, y)) ? 7 : (!g(x, y+1) || !g(x+1, y)) ? 5 : 6;
    if (l < .32) c = Math.max(3, c - 2); else if (l < .5) c = Math.max(4, c - 1);
    ps(buf, ox + x, oy + y, c);
  }
}

/* Escena estática: se reconstruye al cambiar la corrupción */
function buildCapilla(k, st) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) lit[y*W + x] = lightAt(x, y);
  // Roca con luz de velas tramada
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y*W + x;
    const floor = y > 140 + noise(x / 20, 3) * 6;
    const tex = floor ? .7 + .5 * noise(x / 16, y / 3) : .55 + .75 * noise(x / 9, y / 7) * (.7 + .3 * noise(x / 3, y / 3));
    let v = lit[i] * tex * 5.4 + (hash(x >> 1, y >> 1) - .5) * .15;
    let c = Math.floor(v + bay(x, y));
    c = Math.max(0, Math.min(5, c));
    // Viñeta: boca de la galería, irregular
    const ex = (x - 160) / 168, ey = (y - 104) / 112, r = ex*ex + ey*ey + (noise(x / 7, y / 7) - .5) * .25;
    if (r > 1) c = 0; else if (r > .86 && c > 1) c = 1;
    base[i] = c;
  }
  // Grietas en la roca
  for (let s = 0; s < 14; s++) {
    let x = hash(s, 7) * 300 + 10, y = hash(s, 11) * 120 + 15;
    for (let t = 0; t < 26; t++) { if (base[(y|0)*W + (x|0)] > 1) ps(base, x, y, 1); x += hash(s, t) - .5; y += .8 + hash(t, s) * .5; }
  }
  // Escalera de mano que sube al túnel
  for (let y = 40; y < 150; y++) { const c = y < 70 ? 2 : 3; ps(base, 26, y, c); ps(base, 35, y, c); if (y % 6 === 0) for (let x = 27; x < 35; x++) ps(base, x, y, c + (x === 27 ? 0 : 0)); }
  // Hornacina
  for (let y = 34; y < 109; y++) for (let x = 132; x < 189; x++) {
    const top = 62 - Math.sqrt(Math.max(0, 28*28 - (x - 160)**2));
    if (y < top) continue;
    const edge = y - top < 1.5 || x < 134 || x > 186;
    const v = lit[y*W + x] * .6 * 5.4 * (.8 + .4 * noise(x / 6, y / 6));
    base[y*W + x] = edge ? 4 : Math.max(1, Math.min(3, Math.floor(v + bay(x, y))));
  }
  // Inscripciones: surcos alrededor de la hornacina, brillan desde 50
  const glow = k >= 50;
  for (let n = 0; n < 34; n++) {
    const side = n % 3, x0 = side === 0 ? 112 + (n / 3 | 0) * 8 + hash(n, 1) * 3 : side === 1 ? 104 + hash(n, 2) * 22 : 194 + hash(n, 3) * 22;
    const y0 = side === 0 ? 22 + hash(n, 4) * 8 : 44 + hash(n, 5) * 56;
    const len = 2 + (hash(n, 6) * 3 | 0), bend = hash(n, 7) > .5 ? 1 : -1;
    for (let t = 0; t < len; t++) { const xx = x0 + (t > 1 ? bend : 0), yy = y0 + t; ps(base, xx, yy, glow ? 14 : 1); if (!glow) ps(base, xx + 1, yy, 4); }
  }
  // Halo y Santa Bárbara
  for (let a = 0; a < 64; a++) { if (a % 2) continue; const t = a / 64 * Math.PI * 2; ps(base, 160 + Math.cos(t) * 11, 53 + Math.sin(t) * 11, k >= 100 ? 8 : 9); }
  for (let y = 99; y < 108; y++) for (let x = 147; x < 174; x++) base[y*W + x] = y === 99 ? 9 : (x < 152 ? 3 : 4);
  for (let y = 64; y < 99; y++) { const hw = 5 + (y - 64) * .28;
    for (let x = Math.round(160 - hw); x <= Math.round(160 + hw); x++) {
      const rel = (x - (160 - hw)) / (2 * hw);
      let c = 8; if (rel < .3 && bay(x, y) > rel * 3) c = 1;
      if (x >= Math.round(160 + hw) - 1) c = 9; else if (x <= Math.round(160 - hw) + 1) c = 3;
      if (y === 72 && x > 155 && x < 166) c = 9; ps(base, x, y, c);
    } }
  // Torre en la mano (tres ventanas) y manos
  for (let y = 66; y < 88; y++) for (let x = 168; x < 175; x++) ps(base, x, y, x < 170 ? 5 : 6);
  for (let x = 168; x < 175; x += 2) ps(base, x, 65, 6);
  ps(base, 170, 70, 0); ps(base, 172, 70, 0); ps(base, 171, 75, 0);
  ps(base, 166, 80, 15); ps(base, 167, 80, 15); ps(base, 154, 76, 15); ps(base, 155, 76, 15);
  // Cabeza, corona, ojos pintados de negro
  for (let y = 49; y < 61; y++) for (let x = 154; x < 167; x++) { const dx = (x - 160) / 4.6, dy = (y - 55) / 5.6; if (dx*dx + dy*dy <= 1) ps(base, x, y, x < 157 ? 4 : (k >= 100 ? 7 : 15)); }
  for (let x = 156; x < 165; x++) { ps(base, x, 49, 9); if (x % 2 === 0) ps(base, x, 48, 9); }
  ps(base, 160, 61, 15); ps(base, 160, 62, 15); ps(base, 160, 63, 15);
  if (k >= 100) { for (let y = 52; y < 59; y++) { ps(base, 160, y, 0); if (y > 53 && y < 57) { ps(base, 159, y, 12); ps(base, 161, y, 12); } } }
  else {
    ps(base, 158, 55, 0); ps(base, 162, 55, 0); ps(base, 160, 58, 3);
    const tear = k >= 75 ? 14 : k >= 50 ? 6 : k >= 25 ? 2 : 0;
    for (let t = 1; t <= tear; t++) { ps(base, 158, 55 + t, 0); ps(base, 162, 55 + t + (t > 3 ? 1 : 0), 0); }
  }
  // Altar de roca viva, gastado en el centro, con mantel
  for (let y = 108; y < 137; y++) for (let x = 118; x < 203; x++) {
    let v = lit[y*W + x] * 5.4 * (.75 + .4 * noise(x / 5, y / 4));
    if (y < 111) v += 1; if (y === 136) v -= 2;
    ps(base, x, y, Math.max(1, Math.min(5, Math.floor(v + bay(x, y)))));
  }
  for (let x = 150; x < 171; x++) ps(base, x, 108, 3);
  for (let y = 111; y < 120; y++) for (let x = 126; x < 195; x++) { let c = L(x, y) > .55 ? 7 : 6; if (y === 112) c = 9; if (y === 119) c = (x % 2 ? 6 : 0) ; if (y === 119 && x % 2 === 0) continue; ps(base, x, y, c); }
  // Rosario de azabache colgando del mantel
  if (st.objetos.includes('rosario')) {
  for (let t = 0; t < 22; t++) { const a = t / 21 * Math.PI; if (t % 2) continue; ps(base, 140 + t * .6, 113 + Math.sin(a) * 7, 1); }
  ps(base, 146, 121, 1); ps(base, 146, 122, 1); ps(base, 145, 123, 1); ps(base, 146, 123, 1); ps(base, 147, 123, 1); ps(base, 146, 124, 1);
  }
  // Exvotos con su cordel
  for (const [s, x, y] of EXVOTOS) { const rows = SHAPES[s]; const cxm = x + (rows[0].length >> 1); for (let t = 1; t < 5; t++) ps(base, cxm, y - t, 2); ps(base, cxm, y - 5, 4); drawShape(base, rows, x, y); }
  // Pozo de bajada: brocal de piedras, boca negra y escaleras
  for (let y = 160; y < 192; y++) for (let x = 222; x < 296; x++) {
    const ex = (x - 258) / 34, ey = (y - 176) / 12, r = ex*ex + ey*ey;
    if (r > 1) continue;
    const ix = (x - 258) / 28, iy = (y - 177) / 9, ri = ix*ix + iy*iy;
    if (ri < 1) base[y*W + x] = ri > .8 && y < 177 ? 13 : 0;
    else { const st = noise(x / 3, y / 2); base[y*W + x] = st < .3 ? 1 : (y < 176 ? (st > .7 ? 4 : 3) : 2); }
  }
  for (let y = 170; y < 188; y++) { ps(base, 251, y, 3); ps(base, 264, y, 3); if (y % 4 === 0) for (let x = 252; x < 264; x++) ps(base, x, y, 2); }
  // Botella de orujo junto al capataz
  if (st.objetos.includes('orujo')) {
  for (let y = 150; y < 160; y++) for (let x = 124; x < 128; x++) ps(base, x, y, y < 153 ? (x === 125 || x === 126 ? 13 : base[y*W + x]) : 13);
  ps(base, 125, 154, 14); ps(base, 125, 155, 14); ps(base, 125, 149, 3); ps(base, 126, 149, 3);
  }
  // La grieta que solo ve el ojo, hacia las galerías
  if (st.ojo) { let x = 293; for (let t = 0; t < 46; t++) { x += (hash(t, 91) - .5) * 2.2; ps(base, x, 66 + t, 0); ps(base, x + 1, 66 + t, 14); } }
  // Velas: cuerpo de sebo y charco de cera
  CANDLES.forEach(([x, y, h], n) => {
    if (y > 140) for (let t = -2; t < 4; t++) ps(base, x + t, y, 6);
    for (let t = 1; t <= h; t++) { ps(base, x, y - t, 7); ps(base, x + 1, y - t, 6); }
    if (n % 2) ps(base, x + 1, y - h + 2, 7);
    ps(base, x, y - h - 1, 1);
  });
}

/* Sprites y animación */
const CAPATAZ = ['......######......','.....########.....','....##########....','......######......','......######......','......######......','.......####.......',
  '...############...','..##############..','.################.','.################.','##################','##################','##################','.################.','.################.',
  '..##############..','..##############..','..##############..','...############...','...############...','..##############..','.################.','##################',
  '##################','##################','.################.','.###..........###.'];
function drawCapataz(t, st) {
  if (level >= 100 || !st.capataz) return;
  const ox = 99, oy = 133, nod = (Math.sin(t / 700) > .6) ? 1 : 0;
  const g = (x, y) => y >= 0 && y < CAPATAZ.length && CAPATAZ[y][x] === '#';
  for (let y = 0; y < CAPATAZ.length; y++) for (let x = 0; x < 18; x++) {
    if (!g(x, y)) continue;
    let c = 1; if (!g(x + 1, y)) c = 4; else if (!g(x, y - 1)) c = 3; if (y === 27) c = 3; if (y < 3) c = (c === 1 ? 2 : c);
    ps(fb, ox + x, oy + y + (y < 7 ? nod : 0), c);
  }
  if (level >= 75) { for (let y = 3; y < 7; y++) for (let x = 12; x < 15; x++) if (g(x, y) || x === 12) ps(fb, ox + x, oy + y + nod, x === 12 && y > 4 ? 4 : 15); ps(fb, ox + 13, oy + 4 + nod, 0); ps(fb, ox + 14, oy + 4 + nod, 0); }
}
const FLAME = [[0,-2],[1,-2],[0,-3],[1,-3],[0,-4],[1,-5]];
function drawFlames() { CANDLES.forEach(([x, y, h], n) => FLAME.forEach(([dx, dy], k) => { if (k === 5 && n % 2) return; ps(fb, x + dx, y - h + dy - 1, 10 + ((k >> 1) + n) % 3); })); }

let drop = { y: 30, v: 0, wait: 900, rip: -1 };
function drawDrip(dt) {
  if (drop.wait > 0) { drop.wait -= dt; ps(fb, 262, 30, 14); }
  else if (drop.rip < 0) { drop.v += dt * .0006; drop.y += drop.v * dt; ps(fb, 262, drop.y, 7); ps(fb, 262, drop.y - 1, 14); if (drop.y >= 178) { drop.rip = 0; } }
  if (drop.rip >= 0) {
    drop.rip += dt * .012; const r = drop.rip;
    for (let a = 0; a < 40; a++) { if (r > 5 && a % 2) continue; const t = a / 40 * Math.PI * 2; ps(fb, 262 + Math.cos(t) * r, 178 + Math.sin(t) * r / 3.2, 14); }
    if (r > 9) drop = { y: 30, v: 0, wait: 1800 + Math.random() * 2600, rip: -1 };
  }
}
function drawMist(t) {
  for (let y = 150; y < 174; y++) for (let x = 234; x < 284; x++) {
    const ex = (x - 258) / 24, f = (174 - y) / 24; if (ex*ex > 1 - f * .6) continue;
    const m = noise(x / 8 + t / 2400, y / 5 - t / 1800) * (1 - f) * .9 * (1 - ex*ex);
    if (m > .32 + bay(x, y) * .5 && fb[y*W + x] < 3) fb[y*W + x] = 13;
  }
}
const motes = Array.from({ length: 9 }, (_, i) => ({ x: 110 + Math.random() * 100, y: 60 + Math.random() * 90, s: .004 + Math.random() * .006, p: i }));
function drawMotes(dt, t) { for (const m of motes) { m.y -= m.s * dt; m.x += Math.sin(t / 900 + m.p) * .02 * dt; if (m.y < 40) { m.y = 150; m.x = 110 + Math.random() * 100; } if (L(m.x, m.y) > .38) ps(fb, m.x, m.y, (m.p % 3) ? 7 : 12); } }
function drawTentacle(t) {
  if (level < 75) return;
  const arms = level >= 100 ? [[246, 56, 0], [272, 38, 2.1]] : [[248, 22, 0]];
  for (const [bx, hgt, ph] of arms) {
    const rise = hgt * (.75 + .25 * Math.sin(t / 1300 + ph));
    for (let s = 0; s < rise; s++) {
      const y = 178 - s, w = Math.max(1, 4.5 * (1 - s / rise) + .6), x = bx + Math.sin(s / 7 + t / 600 + ph) * (s / 6);
      for (let k = -w; k <= w; k++) ps(fb, x + k, y, k > w - 1.2 ? 8 : (k < -w + 1 ? 2 : 1));
    }
  }
}

/* Paleta animada: llamas en ciclo, parpadeo de la luz, latido */
let flick = 1, flickT = 1, cyc = 0, nextCyc = 0;
function palette(t, dt) {
  if (t > nextCyc) { cyc = (cyc + 1) % 3; nextCyc = t + 70 + Math.random() * 160; }
  if (Math.random() < dt / 120) flickT = .86 + Math.random() * .22;
  flick += (flickT - flick) * Math.min(1, dt / 60);
  const per = respira && level < 50 ? 4200 : level >= 75 ? 1150 : 1600, ph = (t % per) / per;
  const beat = (level >= 50 || respira) ? Math.exp(-(((ph - .08) / .045) ** 2)) + .7 * Math.exp(-(((ph - .24) / .05) ** 2)) : 0;
  const out = new Uint32Array(16), sw = [];
  for (let i = 0; i < 16; i++) {
    let [r, g, b] = PAL[i];
    if (i >= 3 && i <= 7) { const f = 1 + (flick - 1) * (i >= 4 ? 1.4 : .7); r *= f; g *= f; b *= f; }
    if (i >= 10 && i <= 12) [r, g, b] = PAL[10 + (i - 10 + cyc) % 3];
    if (beat && (i === 6 || i === 8)) { const a = beat * (level >= 75 ? .35 : .2); r += (200 - r) * a; g *= 1 - a * .6; b *= 1 - a * .6; }
    if (respira && (i === 13 || i === 14)) { const f = 1 + .18 * Math.sin(t / 1100); r *= f; g *= f; b *= f; }
    if (beat && i === 14) { const a = beat * .5; r += (255 - r) * a * .4; g += (255 - g) * a; b += (230 - b) * a; }
    r = Math.min(255, Math.max(0, r)) | 0; g = Math.min(255, Math.max(0, g)) | 0; b = Math.min(255, Math.max(0, b)) | 0;
    out[i] = (255 << 24) | (b << 16) | (g << 8) | r; sw.push(`rgb(${r},${g},${b})`);
  }
  return [out, sw];
}

/* ===== Sala: el frente de trabajo ===== */
const FR = { vx: 160, vy: 88, zf: [1.15, 2.1, 3.1, 4.1, 5.1, 6.1] };
function frGeo(x, y) {
  const dx = x - FR.vx, dy = y - FR.vy, ax = Math.abs(dx) / 110;
  if (dy > 0 && dy / 70 >= ax) { const z = 70 / dy; return { s: 'f', z, X: dx * z / 110 }; }
  if (dy < 0 && -dy / 52 >= ax) { const z = 52 / -dy; return { s: 'c', z, X: dx * z / 110 }; }
  const z = 110 / Math.max(.5, Math.abs(dx)); return { s: dx < 0 ? 'l' : 'r', z, Y: dy * z / 70 };
}
const frLight = (z, s) => .72 / (1 + .3 * z * z) * (s === 'r' ? 1.1 : s === 'c' ? .7 : s === 'f' ? .9 : .95);
const frSeam = (z, Y) => Y > -.38 + (noise(z * 3, 1) - .5) * .12 && Y < .22 + (noise(z * 3, 5) - .5) * .12;
const frEye = { z: 2.0, Y: -.08 };
function buildFrente(k, st) {
  base.fill(0);
  if (!st.luz) return;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const g = frGeo(x, y), i = y * W + x;
    if (g.z > 7.2) { lit[i] = 0; continue; }
    const l = frLight(g.z, g.s); lit[i] = l;
    let tex, c;
    if (g.s === 'f') tex = .65 + .5 * noise(g.X * 9, g.z * 5);
    else if (g.s === 'c') tex = (((g.X * 5) % 1 + 1) % 1 < .14 ? .35 : .8) * (.8 + .3 * noise(g.X * 3, g.z * 6));
    else tex = .55 + .7 * noise(g.z * 7, g.Y * 9);
    c = Math.max(0, Math.min(5, Math.floor(l * tex * 5.4 + bay(x, y))));
    // Veta de carbón en la pared izquierda: negra, húmeda, con brillos
    if (g.s === 'l' && frSeam(g.z, g.Y)) {
      c = Math.min(c, 1 + (l * tex > .5 ? 1 : 0));
      const h = hash(x, y);
      if (h > .992 && l > .1) c = (k >= 25 && h > .996) ? 14 : 7; else if (h > .975 && l > .3) c = 3;
      else if (k >= 50 && noise(g.z * 9, g.Y * 14) > (k >= 75 ? .66 : .74) && bay(x, y) < .5) c = 8;
    }
    // Boca del túnel de servicio, al este
    if (g.s === 'r' && g.z > 1.3 && g.z < 1.95 && g.Y > -.42) c = (g.z < 1.34 || g.z > 1.91 || g.Y < -.38) ? Math.min(5, c + 1) : 0;
    // Oscuridad al fondo
    if (g.z > 6.4 && c > 0 && bay(x, y) < (g.z - 6.4) / .8) c = 0;
    base[i] = c;
  }
  // Cuadros de entibo, del fondo hacia delante
  for (let n = FR.zf.length - 1; n >= 0; n--) {
    const z = FR.zf[n], xl = FR.vx - 110 / z, xr = FR.vx + 110 / z, yc = FR.vy - 52 / z, yf = FR.vy + 70 / z, t = Math.max(1, Math.round(10 / z));
    const l = frLight(z, 'l');
    const wood = (x, y, edge) => { let v = l * (.75 + .4 * noise(x / 2, y / 9)) * 5.4 + (edge ? .8 : 0); if (z > 6) v *= .5; return Math.max(1, Math.min(5, Math.floor(v + bay(x, y)))); };
    for (let y = Math.round(yc); y <= Math.round(yf); y++) for (let s = 0; s < t; s++) {
      ps(base, xl + s, y, wood(xl + s, y, s === t - 1)); ps(base, xr - s, y, wood(xr - s, y, s === t - 1));
    }
    for (let x = Math.round(xl); x <= Math.round(xr); x++) for (let s = 0; s < Math.max(1, t * .8); s++) ps(base, x, yc + s, wood(x, yc + s, s === 0));
  }
  // Cable de la luz: sigue el techo y cuelga roto cerca
  for (let z = 1.65; z < 6.3; z += .01) {
    const sag = Math.sin(((z - 1.15) % 1) * Math.PI) * 5 / z, x = FR.vx - 92 / z, y = FR.vy - 47 / z + sag;
    ps(base, x, y, 1); if (z < 3) ps(base, x, y - 1, frLight(z, 'c') > .5 ? 4 : 3);
  }
  { const x0 = FR.vx - 92 / 1.65, y0 = FR.vy - 47 / 1.65;
    for (let t = 0; t < 34; t++) { const x = x0 + Math.sin(t / 9) * 3, y = y0 + t; ps(base, x, y, 1); ps(base, x + 1, y, 4); }
    ps(base, x0 + Math.sin(34 / 9) * 3 - 1, y0 + 35, 9); ps(base, x0 + Math.sin(34 / 9) * 3 + 2, y0 + 35, 9); ps(base, x0 + Math.sin(34 / 9) * 3, y0 + 36, 9); }
  frVignette();
  // Fiambrera de Manolón, abierta y rebañada
  for (let y = 158; y < 166; y++) for (let x = 112; x < 126; x++) ps(base, x, y, y < 161 ? 5 : (y === 161 ? 7 : (x === 112 ? 5 : 6)));
  for (let y = 162; y < 165; y++) for (let x = 114; x < 124; x++) ps(base, x, y, 3);
  for (let x = 112; x < 126; x++) ps(base, x, 166, 1);
  // Colillas
  for (const [x, y] of [[104, 172], [131, 169], [138, 176], [121, 178], [146, 170]]) { ps(base, x, y, 7); ps(base, x + 1, y, 6); ps(base, x + 2, y, 4); }
  // Pico apoyado en el entibo (si no lo has cogido)
  if (st.objetos.includes('pico')) {
    for (let t = 0; t <= 60; t++) { const x = 247 - t * .18, y = 182 - t; ps(base, x, y, t % 7 ? 5 : 4); ps(base, x + 1, y, 4); }
    for (let t = -14; t <= 14; t++) { const x = 236 + t, y = 121 + (t * t) / 40 - 3; ps(base, x, y, 3); ps(base, x, y + 1, Math.abs(t) < 10 ? 6 : 3); }
  }
}
function frVignette() {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ex = (x - 160) / 172, ey = (y - 102) / 116, r = ex * ex + ey * ey + (noise(x / 7, y / 7) - .5) * .3, i = y * W + x;
    if (r > 1) base[i] = 0; else if (r > .8 && base[i] > 1 && bay(x, y) < (r - .8) * 5) base[i] = base[i] > 3 ? base[i] - 2 : 1;
  }
}
function drawCandil(st) {
  if (!st.lampara) return;
  // El candil de carburo en tu mano
  const lx = 270, ly = 150;
  for (let a = 0; a <= 20; a++) { const t = Math.PI * a / 20; ps(fb, lx + Math.cos(t) * 5, ly - 4 - Math.sin(t) * 6, 3); }
  for (let y = -3; y < 50; y++) for (let x = -9; x <= 9; x++) {
    const w = y < 0 ? 2 : y < 14 ? 6 : y < 16 ? 4 : 9;
    if (Math.abs(x) > w) continue;
    let c = x <= -w + 2 ? 5 : x >= w - 1 ? 3 : (x === -w + 3 ? 7 : 9);
    if (y < 0) c = 3; if (y === 14 || y === 15 || y === 24 || y === 40) c = 5;
    ps(fb, lx + x, ly + y, c);
  }
  for (let t = 0; t < 7; t++) { ps(fb, lx + 6 + t, ly + 8 - t * .6, 3); ps(fb, lx + 6 + t, ly + 9 - t * .6, 5); }
  const fx = lx + 13, fy = ly + 3;
  const FL = ['..c..', '.cbc.', '.bab.', 'cbab.', '.bab.', '.bab.', '..a..'];
  FL.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && ps(fb, fx - 2 + x, fy - 7 + y, 10 + ('abc'.indexOf(ch) + 2 - (x + y) % 2) % 3)));
}
let frDrop = { y: 0, v: 0, wait: 1200, rip: -1 }, frDust = [], frFig = { on: 0, next: 6000 }, frBlink = 0;
function drawFrente(t, dt, k, st) {
  if (!st.luz) return;
  // Gota al fondo, lenta como un reloj
  const z = 3.4, x = 172, yc = FR.vy - 52 / z, yf = FR.vy + 70 / z;
  if (frDrop.wait > 0) { frDrop.wait -= dt; frDrop.y = yc; ps(fb, x, yc + 1, 14); }
  else if (frDrop.rip < 0) { frDrop.v += dt * .0004; frDrop.y += frDrop.v * dt; ps(fb, x, frDrop.y, 14); if (frDrop.y >= yf) frDrop.rip = 0; }
  if (frDrop.rip >= 0) { frDrop.rip += dt * .006; const r = frDrop.rip; ps(fb, x - r, yf, 14); ps(fb, x + r, yf, 14); if (r > 3) frDrop = { y: yc, v: 0, wait: 1700, rip: -1 }; }
  // Polvo que cae del entibo que cruje
  if (Math.random() < dt / 2600) { const z0 = FR.zf[Math.random() * 2 | 0], x0 = FR.vx + (Math.random() - .5) * 180 / z0; for (let n = 0; n < 4; n++) frDust.push({ x: x0 + Math.random() * 4, y: FR.vy - 52 / z0 + 8 / z0, v: 0, d: Math.random() * 300, yf: FR.vy + 70 / z0 }); }
  frDust = frDust.filter(p => { if ((p.d -= dt) > 0) return true; p.v += dt * .0005; p.y += p.v * dt; ps(fb, p.x, p.y, 4); return p.y < p.yf; });
  // «Por un instante crees ver a alguien al fondo»
  frFig.next -= dt;
  if (frFig.next <= 0) { frFig.on = k >= 75 ? 1400 : 220; frFig.next = (k >= 75 ? 5000 : 16000) + Math.random() * 6000; }
  if (frFig.on > 0 || k >= 100) {
    frFig.on -= dt;
    const fx = 158, fy = FR.vy + 70 / 5.6 - 1;
    const body = ['.##.', '.##.', '####', '####', '####', '####', '.##.', '.##.', '.##.', '.#.#', '.#.#', '.#.#'];
    body.forEach((r, y) => [...r].forEach((ch, x) => ch === '#' && ps(fb, fx + x, fy - body.length + y, 2)));
    if (k >= 100) { ps(fb, fx + 1, fy - 11, 14); ps(fb, fx + 2, fy - 11, 14); }
  }
  // Fusión: un ojo se abre en la veta
  if (k >= 100) {
    frBlink = (t % 5200) > 5020;
    const ex = FR.vx - 110 / frEye.z, ey = FR.vy + frEye.Y * 70 / frEye.z;
    for (let y = -5; y <= 5; y++) for (let x = -3; x <= 3; x++) {
      const r = (x / 3.2) ** 2 + (y / 5.5) ** 2; if (r > 1) continue;
      ps(fb, ex - 4 + x, ey + y, frBlink ? 1 : (Math.abs(x) < 1 && Math.abs(y) < 4 ? 0 : r < .45 ? 14 : 7));
    }
  }
  drawCandil(st);
}

/* ===== Sala: el túnel de servicio ===== */
const TU = { vx: 160, vy: 74, hw: 92, fl: 64, ce: 40, zr: 2.7, zf: [1.0, 1.9] };
function tuGeo(x, y) {
  const dx = x - TU.vx, dy = y - TU.vy, ax = Math.abs(dx) / TU.hw;
  if (dy > 0 && dy / TU.fl >= ax) { const z = TU.fl / dy; return { s: 'f', z, X: dx * z / TU.hw }; }
  if (dy < 0 && -dy / TU.ce >= ax) { const z = TU.ce / -dy; return { s: 'c', z, X: dx * z / TU.hw }; }
  const z = TU.hw / Math.max(.5, Math.abs(dx)); return { s: dx < 0 ? 'l' : 'r', z, Y: dy * z / TU.fl };
}
const tuP = (X, Y, z) => [TU.vx + X * TU.hw / z, TU.vy + Y * TU.fl / z];
const tuHole = (g) => g.s === 'f' && g.X > .42 && g.z > 1.25 && g.z < 2.05;
function buildTunel(k, st) {
  base.fill(0);
  if (!st.luz) return;
  // Paredes, techo y suelo hasta el derrumbe
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const g = tuGeo(x, y), i = y * W + x;
    if (g.z > TU.zr) continue;
    const l = frLight(g.z, g.s) * 1.15; lit[i] = l;
    let tex = g.s === 'f' ? .6 + .5 * noise(g.X * 9, g.z * 6) : g.s === 'c' ? .5 + .5 * noise(g.X * 4, g.z * 9) : .5 + .75 * noise(g.z * 8, g.Y * 7);
    let c = Math.max(0, Math.min(5, Math.floor(l * tex * 5.4 + bay(x, y))));
    if (tuHole(g)) c = (g.z < 1.3 || g.X < .46) ? Math.min(5, c + 1) : (((g.z * 9) | 0) % 2 && g.z < 1.7 ? 2 : 0);
    if (g.s === 'r' && g.z > 1.25 && g.z < 2.05 && g.Y > .15) c = (g.Y < .2 || g.z < 1.3) ? Math.min(5, c + 1) : 0;
    base[i] = c;
  }
  // El derrumbe: piedras amontonadas que taponan la subida, aún calientes
  const [rx0] = tuP(-1, 0, TU.zr), [rx1] = tuP(1, 0, TU.zr), ry0 = tuP(0, -TU.ce / TU.fl, TU.zr)[1], ry1 = tuP(0, 1, TU.zr)[1];
  const pts = Array.from({ length: 46 }, (_, n) => [rx0 - 14 + hash(n, 1) * (rx1 - rx0 + 28), ry0 + hash(n, 2) * (ry1 - ry0 + 10), 5 + hash(n, 3) * 6]);
  for (let y = Math.floor(ry0); y <= ry1 + 12; y++) for (let x = Math.floor(rx0) - 16; x <= rx1 + 16; x++) {
    // Montón: llena la galería y se derrama hacia delante por abajo
    const spill = Math.max(0, y - ry1) * 1.6, top = ry0 + (noise(x / 9, 3) - .3) * 6;
    if (y < top || x < rx0 - 16 + spill || x > rx1 + 16 - spill || (y < ry1 && (x < rx0 || x > rx1))) continue;
    let best = 1e9, sec = 1e9, bi = 0;
    pts.forEach(([px, py, r], n) => { const d = Math.hypot(x - px, (y - py) * 1.2) / r; if (d < best) { sec = best; best = d; bi = n; } else if (d < sec) sec = d; });
    const edge = sec - best < .18, lt = .26 + (y - ry0) / (ry1 - ry0) * .14;
    let c = edge ? 1 : Math.max(1, Math.min(4, Math.floor((1.25 - best) * lt * 9 * (.8 + .4 * hash(bi, 5)) + bay(x, y))));
    if (edge && bay(x, y) < (k >= 50 ? .55 : .3) && hash(bi, 6) > .45) c = 8;
    if (inb(x, y)) base[y * W + x] = c;
  }
  // Escombro desparramado por delante
  for (let n = 0; n < 60; n++) { const z = TU.zr - hash(n, 8) * .6, X = (hash(n, 9) - .5) * 1.6, [x, y] = tuP(X, 1, z); if (base[(y | 0) * W + (x | 0)] !== 0) { ps(base, x, y - 1, 2); ps(base, x + 1, y - 1, 3); } }
  // Raíles oxidados y traviesas podridas, hasta perderse bajo las piedras
  for (let z = .72; z < TU.zr - .1; z += .012) {
    const l = frLight(z, 'f') * 1.15;
    for (const X of [-.34, .34]) { const [x, y] = tuP(X, 1, z); ps(base, x, y, l > .35 ? 5 : l > .2 ? 4 : 3); ps(base, x, y + 1, 1); if (z < 1.3) ps(base, x + (X < 0 ? 1 : -1), y, 4); }
  }
  for (let z = .8; z < TU.zr - .2; z += .32) {
    const [xa, y] = tuP(-.5, 1, z), [xb] = tuP(.5, 1, z), t = Math.max(1, 5 / z), l = frLight(z, 'f');
    for (let x = xa; x <= xb; x++) for (let s = 0; s < t; s++) if (hash(x | 0, z * 99 | 0) > .2) ps(base, x, y + 1 + s, l > .3 ? 3 : 2);
  }
  // Entibos viejos y podridos; el de en medio ha cedido
  TU.zf.slice().reverse().forEach((z, n) => {
    const [xl, yc] = tuP(-1, -TU.ce / TU.fl, z), [xr, yf] = tuP(1, 1, z), t = Math.max(1, Math.round(9 / z)), l = frLight(z, 'l') * 1.15, broken = z > 1.5;
    const wood = (x, y) => Math.max(1, Math.min(4, Math.floor(l * (.55 + .5 * noise(x / 2, y / 5)) * 5.4 + bay(x, y))));
    for (let y = Math.round(yc); y <= Math.round(yf); y++) for (let s = 0; s < t; s++) {
      if (!(broken && s < t / 2 && y > yc + 10 && y < yc + 18)) ps(base, xl + s, y, wood(xl + s, y));
      ps(base, xr - s, y, wood(xr - s, y));
    }
    for (let x = Math.round(xl); x <= Math.round(xr); x++) {
      const sag = broken && x > TU.vx - 18 ? Math.min(14, (x - (TU.vx - 18)) * .45) : 0;
      for (let s = 0; s < t * .8; s++) ps(base, x, yc + s + sag, wood(x, yc + s));
    }
  });
  frVignette();
  // La lámpara de Xuan, tirada y abollada
  {
    if (st.objetos.includes('lampara_xuan')) for (let y = 0; y < 8; y++) for (let x = 0; x < 18; x++) { const c = y === 0 ? 7 : y > 5 ? 5 : 9; if (!(x > 11 && y < 2)) ps(base, 92 + x, 164 + y, (x === 6 && y < 3) ? 3 : c); }
    if (st.objetos.includes('lampara_xuan')) { for (let x = 0; x < 6; x++) ps(base, 86 + x, 167 + (x % 2), 5); for (let x = 0; x < 18; x++) ps(base, 92 + x, 172, 1); }
    // Pañuelo de fardel, a cuadros
    if (st.objetos.includes('trapo')) for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) ps(base, 132 + x + (y > 3 ? 1 : 0), 176 + y, ((x >> 1) + (y >> 1)) % 2 ? 8 : 6);
    // Cuerda de cáñamo, en rollo
    if (st.objetos.includes('cuerda')) for (let ring = 0; ring < 3; ring++) for (let a = 0; a < 60; a++) { const t = a / 60 * Math.PI * 2; ps(base, 206 + Math.cos(t) * (10 - ring * 2), 170 + Math.sin(t) * (4 - ring) , (a + ring * 7) % 6 < 3 ? 6 : 5); }
  }
}
let tuShimmer = 0;
function drawTunel(t, dt, k, st) {
  if (!st.luz) return;
  // Las piedras calientes: un temblor de aire sobre el derrumbe
  const [rx0] = tuP(-1, 0, TU.zr), [rx1] = tuP(1, 0, TU.zr), ry0 = tuP(0, -TU.ce / TU.fl, TU.zr)[1];
  for (let n = 0; n < 14; n++) {
    const x = rx0 + hash(n, (t / 160) | 0) * (rx1 - rx0), y = ry0 + 4 + hash(n + 50, (t / 160) | 0) * 18;
    const i = (y | 0) * W + (x | 0); if (fb[i] >= 1 && fb[i] <= 3) fb[i] = fb[i] + 1;
  }
  // Polvo de la madera podrida
  if (Math.random() < dt / 3000) { const [x0, y0] = tuP((Math.random() - .5) * 1.2, -TU.ce / TU.fl, 1.9); for (let n = 0; n < 4; n++) frDust.push({ x: x0 + Math.random() * 3, y: y0 + 6, v: 0, d: Math.random() * 300, yf: tuP(0, 1, 1.9)[1] }); }
  frDust = frDust.filter(p => { if ((p.d -= dt) > 0) return true; p.v += dt * .0005; p.y += p.v * dt; ps(fb, p.x, p.y, 4); return p.y < p.yf; });
  // «Tu propia sombra se alarga por delante de ti, torcida»
  if (k >= 75) {
    for (let y = 199; y > 112; y--) {
      const f = (199 - y) / 87, w = 9 * (1 - f) + 2, x = 150 + Math.sin(f * 5 + t / 900) * 10 * f + (k >= 100 ? Math.sin(f * 17) * 3 : 0);
      for (let dx = -w; dx <= w; dx++) { const i = y * W + ((x + dx) | 0); if (fb[i] > 1 && fb[i] < 8) fb[i] = 1; }
      if (k >= 100 && f > .55 && f < .75) for (let a = 0; a < 14; a++) { const i = y * W + ((x + w + a) | 0); if (fb[i] > 1 && fb[i] < 8 && a < 14 * (1 - Math.abs(f - .65) * 10)) fb[i] = 1; }
    }
  }
  // Fusión: la bajada brilla con el color de lo de abajo
  if (k >= 100) for (let y = 100; y < 200; y++) for (let x = 200; x < 320; x++) { const g = tuGeo(x, y); if (tuHole(g) && fb[y * W + x] === 0 && bay(x, y) < .25 + .2 * Math.sin(t / 500)) fb[y * W + x] = 13; }
  drawCandil(st);
}

/* ===== Sala: el pozo inundado ===== */
const PO = { wl: 96 };
const poShore = x => 140 + Math.sin(x / 23) * 4 + (noise(x / 11, 7) - .5) * 8 - (x < 70 ? (70 - x) * .35 : 0);
const poLake = (x, y) => y >= PO.wl + (noise(x / 30, 2) - .5) * 3 && y < poShore(x);
const poLight = (x, y) => .9 / (1 + ((x - 190) / 150) ** 2 + ((y - 225) / 118) ** 2);
function buildPozo(k, st) {
  base.fill(0);
  if (!st.luz) return;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, l = poLight(x, y); lit[i] = l;
    if (poLake(x, y)) { base[i] = 0; continue; }
    const shore = y >= poShore(x);
    const tex = shore ? .65 + .5 * noise(x / 6, y / 3) : .5 + .75 * noise(x / 11, y / 8) * (.7 + .3 * noise(x / 3, y / 4));
    let c = Math.max(0, Math.min(5, Math.floor(l * tex * 5.6 + bay(x, y))));
    if (shore && y < poShore(x) + 2) c = 13;                                  // orilla mojada
    if (!shore && y > PO.wl - 3 && c > 0 && bay(x, y) < .5) c = 13;           // la marca del agua en la roca
    base[i] = c;
  }
  frVignette();
  // La galería del norte, hundida hasta el techo: solo asoma el cabezal
  for (let x = 116; x < 166; x++) { for (let s = 0; s < 3; s++) ps(base, x, PO.wl - 4 + s, s === 0 ? 3 : 2); }
  for (let y = PO.wl - 14; y < PO.wl - 4; y++) for (let x = 120; x < 162; x++) ps(base, x, y, 0);
  for (let y = PO.wl - 16; y < PO.wl; y++) { ps(base, 117, y, 2); ps(base, 118, y, 3); ps(base, 163, y, 2); ps(base, 164, y, 3); }
  for (let x = 117; x < 165; x++) { ps(base, x, PO.wl - 16, 3); ps(base, x, PO.wl - 15, 2); }
  // Escaleras de mano que suben a la capilla, con verdín
  for (let y = 0; y < 182; y++) {
    const xo = 22 + y * .08;
    for (const dx of [0, 1, 20, 21]) ps(base, xo + dx, y, y < 40 ? 2 : (dx % 2 ? 3 : 4));
    if (y % 9 === 4) for (let x = 2; x < 20; x++) ps(base, xo + x, y, hash(x, y) > .7 ? 13 : 3);
    if (hash(y, 3) > .8) ps(base, xo + (hash(y, 4) > .5 ? 0 : 21), y, 13);
  }
  // Huesos de mula, mondados y apilados con demasiado cuidado
  const bx = 226, by = 154;
  const bone = (x0, y0, len, up) => { for (let t = 0; t <= len; t++) { const x = x0 + t, y = y0 - t * up; ps(base, x, y, 7); ps(base, x, y + 1, 5); }
    for (const [ex, ey] of [[x0, y0], [x0 + len, y0 - len * up]]) { ps(base, ex - 1, ey - 1, 7); ps(base, ex - 1, ey + 1, 6); ps(base, ex + 1, ey - 1, 7); ps(base, ex + 1, ey + 1, 6); } };
  [[-16, 0, 30, 0], [-14, -3, 26, 0], [-12, -6, 22, 0], [-9, -9, 16, 0], [-17, 2, 12, .5], [6, 2, 12, -.4]].forEach(([x, y, l, u]) => bone(bx + x, by + y, l, u));
  for (let x = bx - 18; x < bx + 18; x++) ps(base, x, by + 3, 1);
  const SK = ['...######.........', '..#########.......', '.#############....', '################..', '.################.', '..##############..', '....#####...####..', '.....###.....##...'];
  SK.forEach((r, y) => [...r].forEach((ch, x) => ch === '#' && ps(base, bx - 10 + x, by - 19 + y, y < 2 ? 7 : x > 11 ? 5 : 6)));
  ps(base, bx - 6, by - 17, 0); ps(base, bx - 5, by - 17, 0); ps(base, bx - 5, by - 16, 0); ps(base, bx + 5, by - 16, 1); ps(base, bx + 6, by - 15, 1);
  if (st.cue === 2) buildCuelebreMuerto();
}
function buildCuelebreMuerto() {
  // Flota panza arriba, enorme
  for (let x = 128; x < 290; x++) {
    const f = (x - 128) / 162, h = Math.sin(f * Math.PI) * 15 + 4, y0 = 120 + Math.sin(f * 4) * 3;
    for (let y = y0 - h; y < y0; y++) {
      const v = (y - (y0 - h)) / h; let c = v < .45 ? (bay(x, y) < .5 ? 6 : 5) : v < .6 ? 3 : (hash(x >> 1, y >> 1) > .6 ? 13 : 2);
      if (x > 196 && x < 214 && v < .5 && Math.abs(y - (y0 - h * .7)) < 1.5) c = 8;
      ps(base, x, y, c);
    }
    ps(base, x, y0, 13);
  }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) if ((x / 16) ** 2 + ((y - 4) / 4.5) ** 2 < 1) ps(base, 112 + x, 116 + y, y < 3 ? 5 : 2);
  ps(base, 116, 119, 7); ps(base, 117, 119, 0);
}
let poDrop = { y: 20, v: 0, wait: 800, rip: -1 }, poBub = [];
function drawPozo(t, dt, k, st) {
  if (!st.luz) return;
  // Goteo sobre la laguna: anillos negros sobre negro, sin reflejo
  const dx = 176, wy = 108;
  if (poDrop.wait > 0) { poDrop.wait -= dt; ps(fb, dx, 20, 14); }
  else if (poDrop.rip < 0) { poDrop.v += dt * .0006; poDrop.y += poDrop.v * dt; ps(fb, dx, poDrop.y, 14); if (poDrop.y >= wy) poDrop.rip = 0; }
  if (poDrop.rip >= 0) {
    poDrop.rip += dt * .01; const r = poDrop.rip;
    for (let a = 0; a < 40; a++) { if (a % 2) continue; const th = a / 40 * Math.PI * 2; ps(fb, dx + Math.cos(th) * r, wy + Math.sin(th) * r / 4, 13); }
    if (r > 12) poDrop = { y: 20, v: 0, wait: 1200 + Math.random() * 1600, rip: -1 };
  }
  // Algo enorme respira bajo el agua: burbujas al compás
  if (st.cue === 0 && (t % 3800) < dt * 1.2) for (let n = 0; n < 4; n++) poBub.push({ x: 236 + Math.random() * 10, y: 116 + Math.random() * 6, life: 500 + n * 180 });
  poBub = poBub.filter(b => { b.life -= dt; if (b.life < 600) ps(fb, b.x, b.y, b.life < 120 ? 14 : 13); return b.life > 0; });
  // Umbral 75: el agua late en anillos hacia la galería hundida
  if (k >= 75) { const r = (t / 40) % 60; for (let a = 0; a < 90; a++) { const th = a / 90 * Math.PI * 2, x = 140 + Math.cos(th) * r * 2.2, y = PO.wl + 6 + Math.sin(th) * r * .45; if (poLake(x, y) && a % 3) ps(fb, x, y, 13); } }
  // Fusión: ojos de mula abiertos en el agua negra
  if (k >= 100) for (let n = 0; n < 7; n++) { if ((t / 900 + n * 1.7) % 6 < .25) continue; const x = 60 + hash(n, 21) * 200, y = 104 + hash(n, 22) * 28; if (poLake(x, y) && poLake(x + 6, y)) { ps(fb, x, y, 14); ps(fb, x + 1, y, 14); ps(fb, x + 5, y, 14); ps(fb, x + 6, y, 14); } }
  if (st.cue === 1) drawCuelebre(t);
  drawCandil(st);
}
function drawCuelebre(t) {
  // Grueso como un tronco de castaño, escamas de pizarra
  const P = s => [206 - 46 * s + 16 * Math.sin(s * 4.2 + t / 900), 122 - 86 * s + 4 * Math.sin(s * 3 + t / 700)];
  // Un anillo del lomo asoma detrás
  for (let a = 0; a <= 50; a++) { const th = Math.PI * a / 50, x = 262 + Math.cos(th) * 20, y = 120 - Math.sin(th) * 16; for (let r = -7; r <= 7; r++) ps(fb, x + Math.cos(th) * r, y - Math.sin(th) * r, r > 4 ? 4 : r < -4 ? 1 : (hash(a, r + 9) > .75 ? 13 : 2)); }
  for (let s = 0; s <= 1; s += .006) {
    const [x, y] = P(s), r = 15 - s * 6;
    for (let dx = -r; dx <= r; dx++) {
      const u = dx / r, px = x + dx, py = y + Math.sin(s * 40) * .5;
      let c = u > .55 ? 4 : u > .1 ? 3 : u > -.6 ? 2 : 1;
      if (((px * .5 + py) | 0) % 4 === 0 && u > -.5 && hash(px | 0, py | 0) > .4) c = u > .3 ? 13 : 1;
      ps(fb, px, py, c);
    }
  }
  for (let a = 0; a < 60; a++) { const th = a / 60 * Math.PI * 2, rr = 18 + ((t / 90) % 6); ps(fb, 206 + Math.cos(th) * rr, 123 + Math.sin(th) * rr / 4, 13); }
  // Cabeza, ojos de mula y corona de branquias que se abre y se cierra
  const [hx, hy] = P(1), open = .5 + .5 * Math.sin(t / 420);
  for (let n = 0; n < 9; n++) {
    const th = Math.PI * (.95 + n * .14), len = 6 + open * 12;
    for (let l = 0; l < len; l++) { ps(fb, hx + 6 + Math.cos(th) * (12 + l), hy + Math.sin(th) * (9 + l) * .8, l > len - 3 ? 12 : 8); ps(fb, hx + 7 + Math.cos(th) * (12 + l), hy + Math.sin(th) * (9 + l) * .8, 8); }
  }
  for (let y = -10; y <= 10; y++) for (let x = -18; x <= 13; x++) { if ((x / (x < 0 ? 18 : 13)) ** 2 + (y / 10) ** 2 > 1) continue; ps(fb, hx + x, hy + y, y > 3 ? 1 : x > 4 ? 4 : (hash(x + 40, y + 40) > .8 ? 13 : 3)); }
  for (let x = -18; x < 3; x++) ps(fb, hx + x, hy + 4 + (x < -12 ? 1 : 0), 0);
  for (const ex of [-9, 2]) { ps(fb, hx + ex, hy - 2, 15); ps(fb, hx + ex + 1, hy - 2, 15); ps(fb, hx + ex + 2, hy - 2, 15); ps(fb, hx + ex, hy - 1, 15); ps(fb, hx + ex + 1, hy - 1, 0); ps(fb, hx + ex + 2, hy - 1, 15); }
}

/* ===== Sala: las galerías viejas ===== */
const GA = { cx: z => 160 + 44 * (1 - 1 / z), cy: z => 106 - 14 * (1 - 1 / z), rx: 178, ry: 118 };
const gaP = (z, th, f = 1) => [GA.cx(z) + GA.rx / z * Math.cos(th) * f, GA.cy(z) + GA.ry / z * Math.sin(th) * f];
const gaL = (z, th) => .8 / (1 + .28 * z * z) * (.7 + .4 * Math.max(0, Math.cos(th - 1.25)));
const OJO_MAP = [0, 1, 13, 13, 14, 14, 14, 7, 13, 13, 14, 14, 7, 13, 14, 13];
function buildGalerias(k, st) {
  base.fill(0);
  if (!st.luz) return;
  // Un tubo liso y curvo, como por dentro de un animal: anillos de lejos a cerca
  for (let z = 8; z >= .85; z -= z / 190) {
    const rx = GA.rx / z, ry = GA.ry / z, n = Math.ceil(Math.PI * 2 * Math.max(rx, ry) * 1.3);
    for (let a = 0; a < n; a++) {
      const th = a / n * Math.PI * 2, [x, y] = gaP(z, th);
      const rib = ((z * 2.2) % 1) < .12;
      let v = (st.lampara ? gaL(z, th) : .62 / (1 + .08 * z * z)) * (.8 + .35 * noise(th * 3, z * 1.5)) * 5.4;
      let c = Math.max(0, Math.min(5, Math.floor(v + bay(x | 0, y | 0))));
      if (rib && c > 0) c = k >= 50 && bay(x | 0, y | 0) < .6 ? 8 : Math.max(1, c - 1);
      if (c > 1 && hash((th * 40) | 0, (z * 6) | 0) > .965 && hash((th * 40) | 0, 1) > .6) c = Math.min(6, c + 2);   // brillan como si sudaran
      if (z > 6.6 && bay(x | 0, y | 0) < (z - 6.6) / 1.4) c = 0;
      ps(base, x, y, c); ps(base, x + 1, y, c); ps(base, x, y + 1, c);
    }
  }
  frVignette();
  // Pozo de bajada, con grisú
  { const z = 3.1, [x, y] = gaP(z, Math.PI * .47, .93), rx = 26 / z, ry = 8 / z;
    for (let yy = -ry - 1; yy <= ry + 1; yy++) for (let xx = -rx - 1; xx <= rx + 1; xx++) { const r = (xx / rx) ** 2 + (yy / ry) ** 2; if (r <= 1) ps(base, x + xx, y + yy, 0); else if (r < 1.35 && yy < 0) ps(base, x + xx, y + yy, 13); } }
  // La procesión: muertos de rodillas en fila, con velas apagadas
  for (let i = 11; i >= 0; i--) {
    const z = 1.75 + i * .42, [x, y] = gaP(z, Math.PI * .7, .9), s = 1.7 / z, l = gaL(z, Math.PI * .7);
    const c1 = l > .35 ? 3 : l > .15 ? 2 : 1, c2 = Math.min(5, c1 + 1);
    for (let yy = -26 * s; yy <= 0; yy++) for (let xx = -6 * s; xx <= 6 * s; xx++) {
      const f = -yy / (26 * s), w = f > .8 ? 2.6 * s : f > .72 ? 1.6 * s : f > .35 ? 5 * s : 6 * s;
      if (Math.abs(xx) <= w) ps(base, x + xx, y + yy, xx > w - 1.2 ? c2 : c1);
    }
    const hx = x + (k >= 75 ? 1.4 * s : 0), hy = y - 23 * s;
    if (k >= 75 && s > .4) { ps(base, hx - s, hy, 7); ps(base, hx + s, hy, 7); }
    for (let t = 0; t < Math.max(2, 6 * s); t++) ps(base, x + 5 * s, y - 13 * s - t, l > .2 ? 7 : 6);
    ps(base, x + 5 * s, y - 13 * s - Math.max(2, 6 * s), 1);
  }
  // Escombros que tapan un hueco con brillo de plata, o la hornacina antigua
  { const [x, y] = gaP(1.35, Math.PI * .98, .93);
    if (!st.hueco) {
      for (let yy = -16; yy < 18; yy++) for (let xx = -12; xx < 14; xx++) { const cell = noise((x + xx) / 3.5, (y + yy) / 3); if ((xx / 13) ** 2 + (yy / 17) ** 2 > 1) continue; ps(base, x + xx, y + yy, cell > .62 || cell < .2 ? 1 : cell > .5 ? 4 : 3); }
    } else {
      for (let yy = -14; yy < 14; yy++) for (let xx = -9; xx < 10; xx++) { const top = -14 + (xx * xx) / 9; if (yy < top) continue; ps(base, x + xx, y + yy, (yy === Math.ceil(top) || Math.abs(xx) === 9) ? 4 : 1); }
      for (let xx = -4; xx < 5; xx++) { ps(base, x + xx, y + 8, 4); ps(base, x + xx, y + 9, 3); }                         // altar diminuto
      for (let t = 0; t < 9; t++) { ps(base, x, y - 8 + t, 3); ps(base, x - 1 - (t > 3 ? 1 : 0), y - 8 + t + 2, 3); }      // Santa tosca rayada
      ps(base, x + 2, y - 6, 3); ps(base, x + 2, y - 5, 3); ps(base, x + 3, y - 6, 3);
      for (let t = -2; t < 3; t++) ps(base, x + t, y - 10 + t, 2);                                                     // la cara tachada
    }
  }
  // Algo aplastado bajo un costero: un brazo con demasiadas articulaciones
  { const [x, y] = gaP(2.1, Math.PI * .22, .92);
    for (let yy = 0; yy < 9; yy++) for (let xx = -16; xx < 12; xx++) ps(base, x + xx + yy * .4, y - 12 + yy, yy === 0 ? 5 : xx > 6 ? 2 : 3);
    let ax = x - 12, ay = y - 3; const segs = [[-6, 3], [-5, -2], [-6, 3], [-4, -1], [-5, 2]];
    for (const [dx, dy] of segs) { for (let t = 0; t <= 6; t++) { ps(base, ax + dx * t / 6, ay + dy * t / 6, 5); ps(base, ax + dx * t / 6, ay + dy * t / 6 - 1, 6); ps(base, ax + dx * t / 6, ay + dy * t / 6 + 1, 1); } ax += dx; ay += dy; ps(base, ax, ay - 1, 7); ps(base, ax, ay, 7); }
    for (let n = 0; n < 4; n++) { ps(base, ax - 2 - n % 2, ay - 2 + n * 1.5, 3); ps(base, ax - 3 - n % 2, ay - 2 + n * 1.5, 4); }
  }
  // Topo del tamaño de un perro, sin ojos en la cara
  for (let yy = -5; yy <= 4; yy++) for (let xx = -13; xx <= 13; xx++) { const r = (xx / 13) ** 2 + (yy / 5) ** 2; if (r <= 1) ps(base, 118 + xx, 178 + yy, r > .7 && yy < 0 ? 4 : (hash(xx + 50, yy + 50) > .75 ? 2 : 1)); }
  for (const [xx, yy] of [[-15, 1], [-16, 1], [-15, 2], [-17, 2]]) ps(base, 118 + xx, 178 + yy, 15);
  for (const xx of [-8, 8]) for (let t = 0; t < 3; t++) ps(base, 118 + xx + t, 183, 1);
  // La grieta que solo ve el ojo, hacia la capilla
  if (st.ojo) { let x = gaP(2.5, Math.PI * 1.12, .93)[0], y = gaP(2.5, Math.PI * 1.12, .93)[1] - 24; for (let t = 0; t < 44; t++) { x += (hash(t, 77) - .5) * 2.4; ps(base, x, y + t, 0); ps(base, x + 1, y + t, 14); } }
}
let gaGas = [];
function drawGalerias(t, dt, k, st) {
  if (!st.luz) return;
  // Grisú que sube del pozo
  if (Math.random() < dt / 160) { const [x, y] = gaP(3.1, Math.PI * .47, .93); gaGas.push({ x: x + (Math.random() - .5) * 12, y, life: 1800, p: Math.random() * 6 }); }
  gaGas = gaGas.filter(g => { g.life -= dt; g.y -= dt * .012; const x = g.x + Math.sin(t / 400 + g.p) * 3; if (fb[(g.y | 0) * W + (x | 0)] < 4 && bay(x | 0, g.y | 0) < g.life / 2400) ps(fb, x, g.y, 13); return g.life > 0; });
  // Plata entre los escombros
  if (!st.hueco) { const [x, y] = gaP(1.35, Math.PI * .98, .93); for (let n = 0; n < 6; n++) if ((t / 300 + n * 1.3) % 3 < 1.5) ps(fb, x - 8 + hash(n, 31) * 18, y - 12 + hash(n, 32) * 24, n % 2 ? 7 : 14); }
  // El minero acurrucado, en los huesos, con los ojos blancos; se mece
  const rock = Math.sin(t / 600) > 0 ? 1 : 0, sx = 196, sy = 196;
  const MS = ['.......######.......', '......########......', '......########......', '......#WW##WW#......', '.......######.......', '....############....', '...##############...', '..################..', '..################..', '.##################.', '.##################.', '.###################', '####################', '####################', '####################', '.###################', '.##################.', '..################..', '..#######..#######..', '..######....######..', '.#######....#######.'];
  MS.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '.') return; let c = ch === 'W' ? 7 : x < 4 ? 5 : x < 8 ? 4 : x > 14 ? 1 : 3; if (y < 3 && c > 2) c = 2; if (ch === '#' && y > 5 && hash(x, y) > .8) c = 1; ps(fb, sx + x, sy - MS.length + y + (y < 5 ? rock : 0), c); }));
  // Fusión: los muertos encienden sus velas
  if (k >= 100) for (let i = 0; i < 12; i++) { const z = 1.75 + i * .42, [x, y] = gaP(z, Math.PI * .7, .9), s = 1.7 / z; ps(fb, x + 5 * s, y - 13 * s - Math.max(2, 6 * s) - 1, 10 + (i + (t / 150 | 0)) % 3); }
  drawCandil(st);
}

/* ===== Sala: La Garganta ===== */
const GG = { chim: [160, 14] };
const ggLight = (x, y) => (y < 150 ? .1 + .62 * Math.exp(-(((y - 150) / 62) ** 2)) : .72 * Math.exp(-(((y - 150) / 20) ** 2))) * (1 - ((x - 160) / 230) ** 2 * .8);
const ggLedge = x => 146 + Math.sin(x / 9) * 1.5 + (x - 196) * .04;
function buildGarganta(k, st) {
  base.fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    // Pared curva de la sima, forrada de membrana; la luz verde sale de la roca
    const u = Math.asin(Math.max(-1, Math.min(1, (x - 160) / 175))) * 2.2, v = y / 18;
    const cell = noise(u * 4, v * 1.6) * .7 + noise(u * 11, v * 4) * .3, vein = Math.abs(noise(u * 2.6 + 7, v * 1.1) - .5) < .014 + (k >= 25 ? .008 : 0) && bay(x, y) < .75;
    const l = ggLight(x, y) * (.75 + .5 * cell);
    let c;
    const q = l * 4.6 * (.82 + .36 * cell) + bay(x, y);
    c = q < 1 ? 0 : q < 1.8 ? 1 : q < 2.7 ? 13 : q < 3.5 ? (cell > .7 ? 15 : 13) : (cell > .72 ? 15 : 14);
    if (vein && q > 1.6) c = 8;
    // Bóveda que se cierra hacia la chimenea
    const dome = ((x - 160) / 168) ** 2 + ((y - 150) / 150) ** 2;
    if (dome > 1 && y < 150) c = dome > 1.08 ? 0 : 1;
    base[i] = c;
  }
  // La chimenea antigua, estrecha, arriba
  { const [cx, cy] = GG.chim; for (let y = 0; y < cy + 6; y++) for (let x = -5; x <= 5; x++) { const w = 3 + y * .12; if (Math.abs(x) <= w) ps(base, cx + x, y, Math.abs(x) > w - 1 ? 1 : 0); }
    for (let x = -7; x <= 7; x++) ps(base, cx + x, cy + 6, x % 3 ? 2 : 3); }
  // La repisa donde está la cuadrilla
  for (let x = 180; x < 268; x++) { const yl = ggLedge(x); for (let y = yl; y < yl + 9 - Math.abs(x - 224) / 14; y++) ps(base, x, y, y < yl + 1 ? 14 : y < yl + 3 ? 13 : 1); }
  // Boca de galería en la pared, junto a la repisa (por donde huirían)
  for (let y = 124; y < 146; y++) for (let x = 170; x < 184; x++) { const top = 124 + ((x - 177) ** 2) / 6; if (y >= top) ps(base, x, y, (x === 170 || x === 183) ? 13 : 0); }
  // Tu repisa, en primer plano
  for (let x = 0; x < W; x++) { const yl = 182 + Math.sin(x / 13) * 3 + (noise(x / 6, 3) - .5) * 6 + Math.abs(x - 160) * .06; for (let y = yl; y < H; y++) ps(base, x, y, y < yl + 1 ? 14 : y < yl + 2 ? 13 : 1); }
}
const MINERO = { arriba: ['#...#', '#.#.#', '.###.', '..#..', '.###.', '.###.', '.###.', '.###.', '.#.#.', '.#.#.', '.#.#.', '##.##'],
  quieto: ['.....', '..#..', '.###.', '..#..', '.###.', '#####', '#.#.#', '#.#.#', '.#.#.', '.#.#.', '.#.#.', '##.##'],
  gacha: ['.....', '.....', '.###.', '..##.', '.###.', '#####', '#.#.#', '#.#.#', '.#.#.', '.#.#.', '.#.#.', '##.##'],
  pico: ['####.', '#.#..', '..#..', '.##..', '.###.', '####.', '#.##.', '..##.', '.#.#.', '.#.#.', '.#.#.', '##.##'] };
function ggMinero(x, y, f, face) {
  const m = MINERO[f]; m.forEach((r, yy) => [...r].forEach((ch, xx) => ch === '#' && ps(fb, x + xx, y - m.length + yy, (f === 'pico' && yy < 2) ? 5 : (xx === 4 ? 13 : 1))));
  if (face) { const hy = y - m.length + (f === 'gacha' ? 3 : 2); ps(fb, x + 2, hy, 15); if (f !== 'gacha') ps(fb, x + 2, hy + 1, 15); }
}
let ggMist = 0;
function drawGarganta(t, dt, k, st) {
  // Niebla del fondo, a la deriva
  for (let y = 118; y < H; y++) for (let x = 0; x < W; x += 1) {
    const m = noise(x / 22 + t / 3000, y / 7) * noise(x / 9 - t / 2200, y / 4 + 3), f = Math.max(0, 1 - Math.abs(y - 158) / 40);
    if (m * f > .3 + bay(x, y) * .3) { const i = y * W + x; if (fb[i] !== 14) fb[i] = fb[i] === 0 ? 13 : (bay(x, y) < .5 ? 13 : fb[i]); }
  }
  // La cuadrilla, según tu corrupción (las bandas del pack)
  const xs = [200, 214, 228, 242];
  const g = st.grupo || (k < 25 ? 'sigue' : k < 50 ? 'sigue_recelo' : k < 75 ? 'huida' : k < 100 ? 'hostil' : '');
  if (g === 'sigue') xs.forEach((x, n) => ggMinero(x, ggLedge(x + 2), n === 1 && (t / 400 | 0) % 2 ? 'quieto' : 'arriba', true));
  else if (g === 'sigue_recelo') xs.forEach((x, n) => ggMinero(x + (n - 1.5) * 3, ggLedge(x + 2), 'gacha', true));
  else if (g === 'huida') { const p = (t / 25) % 140; xs.forEach((x, n) => { const xx = x - p + n * 6; if (xx > 176 && xx < 262) ggMinero(xx, ggLedge(xx + 2), (t / 160 + n | 0) % 2 ? 'quieto' : 'gacha', false); }); }
  else if (g === 'hostil') xs.forEach((x, n) => ggMinero(x + Math.sin(t / 300 + n) * 1.5, ggLedge(x + 2), 'pico', true));
  else if (g === 'muerta') xs.forEach((x) => { const y = ggLedge(x + 2) - 1; for (let d = 0; d < 9; d++) { ps(fb, x - 2 + d, y, 1); ps(fb, x - 2 + d, y - 1, d < 2 ? 15 : 1); } });
  // Fusión: en el fondo se abre un ojo
  if (k >= 100) {
    const open = Math.min(1, .55 + .45 * Math.sin(t / 2600));
    for (let y = -16; y <= 16; y++) for (let x = -60; x <= 60; x++) {
      const lid = 16 * open * (1 - (x / 60) ** 2); if (Math.abs(y) > lid) continue;
      const r = Math.hypot(x / 1.2, y); ps(fb, 160 + x, 178 + y * .9, r < 4 + 0 * x ? 0 : r < 13 ? (r < 11 ? 14 : 13) : (Math.abs(y) > lid - 1.5 ? 8 : 7));
    }
    for (let y = -10; y <= 10; y++) ps(fb, 160, 178 + y * .9, Math.abs(y) < 10 * open ? 0 : 7);
  }
  // Umbral 75+: la membrana tiende jirones hacia ti
  if (k >= 75) for (let n = 0; n < 5; n++) {
    const sx = n < 3 ? 0 : W - 1, sy = 60 + n * 24, len = 30 + 18 * Math.sin(t / 700 + n * 2);
    for (let s = 0; s < len; s++) { const x = sx + (n < 3 ? s : -s), y = sy + Math.sin(s / 6 + t / 400 + n) * 4; ps(fb, x, y, s > len - 3 ? 7 : 8); ps(fb, x, y + 1, 15); }
  }
}


/* ===== Registro de salas: id de sala del pack → dibujo ===== */
const ROOMS = {
  frente_trabajo: { build: buildFrente, draw: drawFrente },
  tunel_servicio: { build: buildTunel, draw: drawTunel },
  hornacina: { build: buildCapilla, draw: (t, dt, k, st) => { drawMist(t); drawTentacle(t); drawCapataz(t, st); drawFlames(); drawDrip(dt); drawMotes(dt, t); } },
  pozo_inundado: { build: buildPozo, draw: drawPozo },
  galerias_viejas: { build: buildGalerias, draw: drawGalerias },
  garganta: { build: buildGarganta, draw: drawGarganta, respira: true },
};
let respira = false;

/** Monta el arte en un canvas de 320×200. `set` recibe la vista que calcula web/arte.ts. */
export function crearArte(canvas) {
  const cx = canvas.getContext('2d');
  const img = cx.createImageData(W, H), d32 = new Uint32Array(img.data.buffer);
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let room = null, st = null, key = '', running = false, last = 0, acc = 0, visible = true;
  function paint(now, step) {
    fb.set(base);
    if (room && st.luz) room.draw(now, step, level, st);
    // A oscuras: la forma de la sala apenas se adivina y una bruma se mueve despacio
    if (st && !st.luz) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const m = noise(x / 26 + now / 5200, y / 12 - now / 7400) * noise(x / 11 - now / 4100, y / 6 + 5);
      if (m > .3 + bay(x, y) * .32) { const i = y * W + x; fb[i] = fb[i] >= 2 ? 3 : 2; }
    }
    if (st && st.ojoOscuras) for (let i = 0; i < fb.length; i++) fb[i] = OJO_MAP[fb[i]];
    const [p32] = palette(now, step);
    for (let i = 0; i < fb.length; i++) d32[i] = p32[fb[i]];
    cx.putImageData(img, 0, 0);
  }
  function frame(now) {
    if (!running) return;
    const dt = Math.min(100, now - last); last = now; acc += dt;
    if (acc >= 33) { const step = acc; acc = 0; paint(now, step); }
    requestAnimationFrame(frame);
  }
  function start() {
    if (reduce) { paint(performance.now(), 0); return; }
    if (running || !visible) return;
    running = true; last = performance.now(); requestAnimationFrame(frame);
  }
  return {
    set(v) {
      const k = JSON.stringify(v);
      if (k === key) return;
      key = k;
      room = ROOMS[v.sala] || null; st = v; level = v.nivel; respira = !!(room && room.respira);
      PAL = PAL0.map((h, i) => hex(OVR[level][i] || h));
      base.fill(0);
      if (room && st.luz) room.build(level, st);
      else if (room) {
        // Penumbra: solo la roca y lo fijo, casi negro; nada que se pueda coger ni nadie
        room.build(level, { ...st, luz: true, lampara: false, ojo: false, objetos: [], capataz: false, cue: 0, grupo: 'nadie' });
        for (let i = 0; i < base.length; i++) { const c = base[i]; base[i] = c === 0 ? 0 : (c >= 4 && c <= 7) || c === 9 ? (bay(i % W, (i / W) | 0) < .5 ? 2 : 1) : 1; }
      }
      start();
      if (reduce) paint(performance.now(), 0);
    },
    visible(on) { visible = on; if (!on) running = false; else start(); },
  };
}
