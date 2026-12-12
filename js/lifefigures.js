// The people of the map (maplife.js draws them): small solid silhouettes in the manner of a map-maker's
// vignette, a coat or a skirt, a hat by their station, shoulders and legs, with a thin paper edge so they stand
// apart from each other and from the map. Each pose is drawn once to a small offscreen canvas at the screen's
// pixel density and blitted from there; the sheet is kept per zoom step and thrown away when the zoom step or
// the pixel density changes. Drawing only: nothing here reads or changes the simulation.

const LIFE_PAPER = [244, 236, 216];
const LIFE_FLAME = [204, 92, 28];

// Every pose: its frames, and the box it is drawn in (in figure heights: feet at y = 0, the crown of the hat
// at y = -1, facing right).
const LIFE_POSES = {
  man:      { frames: 1, box: [-0.36, -1.1, 0.36, 0.08] },    // a working man in a cap, standing
  gent:     { frames: 1, box: [-0.36, -1.1, 0.36, 0.08] },    // a top hat and a frock coat
  woman:    { frames: 1, box: [-0.4, -1.1, 0.4, 0.08] },      // bonnet, shawl and skirt
  fist:     { frames: 2, box: [-0.36, -1.2, 0.42, 0.08] },    // a man with his fist in the air
  walk:     { frames: 4, box: [-0.42, -1.1, 0.42, 0.08] },    // a man walking
  walkW:    { frames: 4, box: [-0.42, -1.1, 0.42, 0.08] },    // a woman walking
  placard:  { frames: 3, box: [-0.5, -1.72, 0.6, 0.08] },     // a placard held up, swaying
  torch:    { frames: 3, box: [-0.36, -1.5, 0.5, 0.08] },     // a torch held up, flickering
  banner:   { frames: 4, box: [-0.42, -1.75, 0.42, 0.08] },   // walking with a pole (a banner or a colour is hung on it)
  soldier:  { frames: 4, box: [-0.46, -1.22, 0.42, 0.08] },   // marching, musket sloped
  atArms:   { frames: 1, box: [-0.4, -1.22, 0.4, 0.08] },     // standing, musket grounded
  aim:      { frames: 1, box: [-0.42, -1.1, 0.78, 0.08] },    // musket levelled
  warrior:  { frames: 2, box: [-0.4, -1.3, 0.46, 0.08] },     // a people's warrior with a spear
  migrant:  { frames: 4, box: [-0.46, -1.1, 0.42, 0.08] },    // a man on the road, a bundle on a stick
  migrantW: { frames: 4, box: [-0.5, -1.1, 0.42, 0.08] },     // a woman on the road, a bundle on her back
  rider:    { frames: 4, box: [-0.86, -1.34, 0.78, 0.08] },   // an envoy at the gallop with a pennant
};

Object.keys(LIFE_POSES).forEach((k, i) => { LIFE_POSES[k].id = i; });

const LifeFigures = {
  cache: new Map(),
  bucket: '',
  made: 0,

  // The sheet belongs to one zoom step and one pixel density.
  use(zoomStep, dpr) {
    const b = zoomStep + '@' + dpr;
    if (b !== this.bucket) { this.cache.clear(); this.bucket = b; this.dpr = dpr; }
  },

  frames(pose) { return LIFE_POSES[pose].frames; },

  // The sprite of a pose's frame, h pixels tall, in a colour, facing left or right.
  sprite(pose, frame, h, rgb, left) {
    if (h > 63) h = 63;
    const def = LIFE_POSES[pose], f = ((frame % def.frames) + def.frames) % def.frames;
    const key = (((def.id * 4 + f) * 2 + (left ? 1 : 0)) * 64 + h) * 16777216 + (rgb[0] << 16 | rgb[1] << 8 | rgb[2]);
    let s = this.cache.get(key);
    if (s) return s;
    if (this.cache.size > 900) this.cache.clear();
    const dpr = this.dpr || 1, u = h * dpr, pad = Math.ceil(dpr) + 1, [x0, y0, x1, y1] = def.box;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((x1 - x0) * u) + pad * 2; cv.height = Math.ceil((y1 - y0) * u) + pad * 2;
    const c = cv.getContext('2d');
    c.translate(left ? cv.width - pad + x0 * u : pad - x0 * u, pad - y0 * u);
    c.scale(left ? -u : u, u);
    lifeFigureDraw(c, pose, f, rgb, Math.max(0.05, 0.8 / h), h);
    s = { cv, ox: (left ? -x1 : x0) * h - pad / dpr, oy: y0 * h - pad / dpr, w: cv.width / dpr, h: cv.height / dpr };
    this.cache.set(key, s); this.made++;
    return s;
  },

  // Blits a figure with its feet at (x, y), snapped to the screen's pixels so the edges stay crisp.
  draw(ctx, pose, frame, x, y, h, rgb, left) {
    const s = this.sprite(pose, frame, h, rgb, left), d = this.dpr || 1;
    ctx.drawImage(s.cv, Math.round((x + s.ox) * d) / d, Math.round((y + s.oy) * d) / d, s.w, s.h);
  },
};

// One figure, in figure heights. Solid parts are gathered first, edged in paper and then filled in the
// figure's colour; the few details (a face, a crossbelt, the placard's sheet, a flame) go on top.
function lifeFigureDraw(c, pose, f, rgb, edge, px) {
  const solid = [], top = [];
  const col = (v, a) => `rgba(${v[0]},${v[1]},${v[2]},${a == null ? 1 : a})`;
  const mix = (a, b, k) => [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
  // A tapered limb from one point to another.
  const bar = (x1, y1, x2, y2, w1, w2) => p => {
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, a = w1 / 2, b = (w2 == null ? w1 : w2) / 2;
    p.moveTo(x1 + nx * a, y1 + ny * a); p.lineTo(x2 + nx * b, y2 + ny * b); p.lineTo(x2 - nx * b, y2 - ny * b); p.lineTo(x1 - nx * a, y1 - ny * a); p.closePath();
  };
  const disc = (x, y, r, ry) => p => { p.moveTo(x + r, y); p.ellipse(x, y, r, ry == null ? r : ry, 0, 0, Math.PI * 2); };
  const poly = pts => p => { p.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]); p.closePath(); };
  // A leg from the hip to a foot at (fx, fy), the knee a little forward, and a boot.
  const leg = (hx, fx, fy, knee) => {
    const kx = (hx + fx) / 2 + (knee || 0), ky = -0.19 + fy / 2;
    solid.push(bar(hx, -0.4, kx, ky, 0.13, 0.1), bar(kx, ky, fx, fy - 0.02, 0.1, 0.075), bar(fx - 0.035, fy - 0.022, fx + 0.085, fy - 0.022, 0.05, 0.04));
  };
  // The two legs of a stride: s = 1 or -1 at full stretch, 0 as one leg passes the other.
  const legs = (s, reach, stiff) => {
    if (Math.abs(s) > 0.5) { leg(-0.03, -reach * s, 0, stiff ? 0 : 0.02); leg(0.03, reach * s, 0, stiff ? 0 : 0.03); }
    else { leg(-0.02, -0.02, 0, 0); leg(0.03, 0.07, -0.075, stiff ? 0.05 : 0.08); }
  };
  const head = (x, y) => solid.push(disc(x, y, 0.088), bar(x - 0.02, y + 0.05, x - 0.02, y + 0.13, 0.08));
  const face = (x, y) => { if (px >= 9) top.push(p => { p.fillStyle = col(mix(rgb, LIFE_PAPER, 0.62), 0.9); p.beginPath(); p.ellipse(x + 0.04, y + 0.012, 0.042, 0.055, 0, 0, Math.PI * 2); p.fill(); }); };
  const hat = (kind, x, y) => {
    if (kind === 'cap') solid.push(p => { p.moveTo(x - 0.1, y - 0.035); p.quadraticCurveTo(x - 0.08, y - 0.15, x + 0.03, y - 0.13); p.lineTo(x + 0.15, y - 0.045); p.lineTo(x + 0.08, y - 0.03); p.closePath(); });
    else if (kind === 'top') solid.push(poly([[x - 0.075, y - 0.2], [x + 0.085, y - 0.2], [x + 0.08, y - 0.06], [x - 0.07, y - 0.06]]), bar(x - 0.14, y - 0.05, x + 0.15, y - 0.05, 0.035));
    else if (kind === 'shako') solid.push(poly([[x - 0.09, y - 0.2], [x + 0.09, y - 0.2], [x + 0.075, y - 0.04], [x - 0.075, y - 0.04]]), bar(x + 0.03, y - 0.045, x + 0.16, y - 0.03, 0.03), disc(x + 0.02, y - 0.235, 0.04));
    else if (kind === 'bonnet') solid.push(p => { p.moveTo(x - 0.12, y + 0.07); p.quadraticCurveTo(x - 0.16, y - 0.13, x + 0.02, y - 0.13); p.quadraticCurveTo(x + 0.15, y - 0.12, x + 0.15, y + 0.01); p.lineTo(x + 0.06, y - 0.02); p.lineTo(x - 0.04, y + 0.09); p.closePath(); });
    else if (kind === 'hood') solid.push(p => { p.moveTo(x - 0.13, y + 0.14); p.quadraticCurveTo(x - 0.17, y - 0.12, x + 0.02, y - 0.12); p.quadraticCurveTo(x + 0.12, y - 0.1, x + 0.11, y + 0.02); p.lineTo(x + 0.03, y + 0.14); p.closePath(); });
    else if (kind === 'cocked') solid.push(poly([[x - 0.17, y - 0.03], [x - 0.02, y - 0.15], [x + 0.17, y - 0.04], [x + 0.06, y - 0.03]]));
    else if (kind === 'band') solid.push(bar(x - 0.09, y - 0.045, x + 0.09, y - 0.045, 0.035), bar(x - 0.06, y - 0.05, x - 0.1, y - 0.2, 0.035, 0.012));
  };
  // The coat: shoulders, a waist, and a skirt to the hem (a frock coat's to the knee, a tunic's to the hip).
  const coat = (lean, hem, flare, bob) => solid.push(p => {
    const y = bob || 0;
    p.moveTo(lean - 0.1, -0.71 + y); p.quadraticCurveTo(lean + 0.02, -0.76 + y, lean + 0.13, -0.7 + y);
    p.quadraticCurveTo(lean + 0.16, -0.58 + y, 0.105, -0.46 + y); p.lineTo(0.1 + flare * 0.5, hem + y);
    p.lineTo(-0.11 - flare, hem + 0.015 + y); p.quadraticCurveTo(-0.13, -0.52 + y, lean - 0.14, -0.62 + y); p.closePath();
  });
  // A woman's dress: a shawl over the shoulders and a bell skirt to the ground, swaying as she walks.
  const dress = (sway, lean) => {
    solid.push(p => {
      p.moveTo(lean - 0.12, -0.7); p.quadraticCurveTo(lean + 0.01, -0.76, lean + 0.13, -0.69);
      p.quadraticCurveTo(lean + 0.19, -0.56, 0.1, -0.47);
      p.quadraticCurveTo(0.19 + sway, -0.25, 0.24 + sway, -0.02); p.quadraticCurveTo(0, 0.02, -0.23 + sway * 0.4, -0.02);
      p.quadraticCurveTo(-0.2, -0.3, -0.1, -0.47); p.quadraticCurveTo(lean - 0.19, -0.56, lean - 0.12, -0.7); p.closePath();
    });
    solid.push(bar(0.02 + sway, -0.02, 0.15 + sway, -0.012, 0.045));
  };
  const arm = (sx, sy, hx, hy, w) => solid.push(bar(sx, sy, (sx + hx) / 2 + 0.015, (sy + hy) / 2 + 0.01, w || 0.085, 0.07), bar((sx + hx) / 2 + 0.015, (sy + hy) / 2 + 0.01, hx, hy, 0.07, 0.06), disc(hx, hy, 0.036));
  const stride = [1, 0, -1, 0][f % 4], bobY = stride ? 0 : -0.018;

  if (pose === 'man' || pose === 'gent' || pose === 'fist') {
    leg(-0.045, -0.06, 0, 0); leg(0.045, 0.06, 0, 0);
    coat(0, pose === 'gent' ? -0.3 : -0.36, pose === 'gent' ? 0.04 : 0.015);
    head(0.01, -0.82); hat(pose === 'gent' ? 'top' : 'cap', 0.01, -0.87); face(0.01, -0.82);
    if (pose === 'fist') arm(0.07, -0.68, 0.17 + f * 0.03, -1.0 - f * 0.05, 0.09);
    else arm(0.02, -0.67, 0.07, -0.4);
  } else if (pose === 'woman') {
    dress(0, 0); head(0.01, -0.82); hat('bonnet', 0.01, -0.84); face(0.015, -0.815); arm(0.03, -0.66, 0.1, -0.45);
  } else if (pose === 'walk' || pose === 'banner') {
    legs(stride, 0.17);
    coat(0.03, -0.34 + bobY, 0.03, bobY);
    head(0.045, -0.82 + bobY); hat('cap', 0.045, -0.87 + bobY); face(0.045, -0.82 + bobY);
    if (pose === 'banner') { arm(0.05, -0.67 + bobY, 0.14, -0.72 + bobY); solid.push(bar(0.14, -0.3 + bobY, 0.14, -1.7 + bobY, 0.04, 0.035)); }
    else { arm(0.01, -0.67 + bobY, 0.01 - 0.11 * (stride || 0.2), -0.42 + bobY); arm(0.05, -0.67 + bobY, 0.05 + 0.12 * (stride || 0.2), -0.43 + bobY); }
  } else if (pose === 'walkW' || pose === 'migrantW') {
    const sway = stride * 0.05;
    dress(sway, 0.03);
    if (pose === 'migrantW') { solid.push(disc(-0.15, -0.62 + bobY, 0.13, 0.15)); head(0.05, -0.82 + bobY); hat('hood', 0.05, -0.84 + bobY); }
    else { head(0.045, -0.82 + bobY); hat('bonnet', 0.045, -0.84 + bobY); }
    face(0.05, -0.815 + bobY); arm(0.04, -0.66, 0.11 + sway, -0.47);
  } else if (pose === 'placard' || pose === 'torch') {
    leg(-0.045, -0.06, 0, 0); leg(0.045, 0.06, 0, 0);
    coat(0, -0.36, 0.015); head(0.01, -0.82); hat('cap', 0.01, -0.87); face(0.01, -0.82);
    const tilt = pose === 'placard' ? (f - 1) * 0.1 : 0.06, len = pose === 'placard' ? 0.72 : 0.48;
    const bx = 0.14, by = -0.62, tx = bx + Math.sin(tilt) * len, ty = by - Math.cos(tilt) * len;
    arm(0.07, -0.68, bx + Math.sin(tilt) * 0.12, by - 0.13, 0.09);
    solid.push(bar(bx - Math.sin(tilt) * 0.12, by + 0.12, tx, ty, 0.04, 0.035));
    if (pose === 'placard') {
      const w = 0.27, hh = 0.19, ca = Math.cos(tilt), sa = Math.sin(tilt), cx = tx + sa * 0.14, cy = ty - ca * 0.14;
      const pts = [[-w, -hh], [w, -hh], [w, hh], [-w, hh]].map(([a, b]) => [cx + a * ca - b * sa, cy + a * sa + b * ca]);
      solid.push(poly(pts));
      top.push(p => {
        p.fillStyle = col(LIFE_PAPER); p.beginPath(); poly(pts.map(([a, b]) => [cx + (a - cx) * 0.84, cy + (b - cy) * 0.8]))(p); p.fill();
        if (px >= 11) {
          p.strokeStyle = col(rgb, 0.75); p.lineWidth = 0.028; p.beginPath();
          for (const k of [-0.07, 0.03]) { p.moveTo(cx - 0.15 * ca - k * sa, cy - 0.15 * sa + k * ca); p.lineTo(cx + 0.15 * ca - k * sa, cy + 0.15 * sa + k * ca); }
          p.stroke();
        }
      });
    } else {
      const fl = [0, 0.05, -0.04][f % 3], fh = [0.3, 0.36, 0.27][f % 3];
      const flame = (s, k) => p => { p.moveTo(tx - 0.085 * s, ty + 0.03); p.quadraticCurveTo(tx - 0.13 * s, ty - 0.1 * s, tx + fl * k, ty - fh * s); p.quadraticCurveTo(tx + 0.13 * s, ty - 0.1 * s, tx + 0.085 * s, ty + 0.03); p.closePath(); };
      solid.push(flame(1, 1));
      top.push(p => { p.fillStyle = col(LIFE_FLAME); p.beginPath(); flame(1, 1)(p); p.fill(); p.fillStyle = col([246, 204, 92]); p.beginPath(); flame(0.55, 0.6)(p); p.fill(); });
    }
  } else if (pose === 'soldier' || pose === 'atArms' || pose === 'aim') {
    if (pose === 'soldier') legs(stride, 0.15, true);
    else if (pose === 'aim') { leg(-0.04, -0.13, 0, 0); leg(0.04, 0.14, 0, 0.03); }
    else { leg(-0.04, -0.05, 0, 0); leg(0.04, 0.05, 0, 0); }
    const b = pose === 'soldier' ? bobY : 0, lean = pose === 'aim' ? 0.04 : 0.01;
    solid.push(poly([[-0.2, -0.69 + b], [-0.1, -0.7 + b], [-0.1, -0.47 + b], [-0.2, -0.49 + b]]));   // the pack
    coat(lean, -0.33 + b, 0.035, b);
    head(lean + 0.01, -0.82 + b); hat('shako', lean + 0.01, -0.87 + b); face(lean + 0.01, -0.82 + b);
    if (pose === 'soldier') {
      arm(0.04, -0.67 + b, 0.12, -0.47 + b);
      solid.push(bar(0.13, -0.42 + b, -0.05, -1.0 + b, 0.05, 0.03), bar(-0.05, -1.0 + b, -0.095, -1.16 + b, 0.018, 0.008));
    } else if (pose === 'atArms') {
      arm(0.05, -0.67, 0.17, -0.5);
      solid.push(bar(0.18, -0.02, 0.18, -0.93, 0.05, 0.03), bar(0.18, -0.93, 0.18, -1.17, 0.018, 0.008));
    } else {
      arm(0.06, -0.68, 0.3, -0.69); arm(0.02, -0.66, 0.16, -0.62);
      solid.push(bar(0.02, -0.66, 0.56, -0.71, 0.055, 0.028), bar(0.56, -0.71, 0.73, -0.725, 0.018, 0.008));
    }
    if (px >= 9) top.push(p => {
      p.strokeStyle = col(LIFE_PAPER, 0.92); p.lineWidth = 0.035; p.lineCap = 'round'; p.beginPath();
      p.moveTo(lean - 0.07, -0.68 + b); p.lineTo(lean + 0.08, -0.43 + b);
      if (pose !== 'aim') { p.moveTo(lean + 0.1, -0.68 + b); p.lineTo(lean - 0.07, -0.44 + b); }
      p.stroke();
    });
  } else if (pose === 'warrior') {
    leg(-0.05, -0.1, 0, 0); leg(0.04, 0.1, 0, 0.02);
    coat(0.02, -0.3, 0.05); head(0.03, -0.82); hat('band', 0.03, -0.86); face(0.03, -0.82);
    const up = f ? -0.07 : 0;
    arm(0.07, -0.68, 0.2, -0.78 + up, 0.09);
    solid.push(bar(0.2, -0.12 + up, 0.2, -1.1 + up, 0.035, 0.03), poly([[0.165, -1.08 + up], [0.2, -1.27 + up], [0.235, -1.08 + up]]));
    solid.push(disc(-0.1, -0.5, 0.1, 0.16));   // a hide shield on the far arm
  } else if (pose === 'migrant') {
    legs(stride, 0.16);
    coat(0.05, -0.34 + bobY, 0.03, bobY);
    head(0.075, -0.81 + bobY); hat('cap', 0.075, -0.86 + bobY); face(0.075, -0.81 + bobY);
    arm(0.06, -0.67 + bobY, 0.17, -0.63 + bobY);
    solid.push(bar(0.18, -0.6 + bobY, -0.2, -0.86 + bobY, 0.035, 0.03), disc(-0.25, -0.86 + bobY, 0.115, 0.125));
  } else if (pose === 'rider') {
    // The horse at the gallop: stretched out, gathering, gathered, reaching.
    const g = f % 4, by = [0, -0.02, -0.035, -0.015][g];
    const fore = [[0.52, -0.03], [0.42, 0], [0.24, -0.05], [0.4, -0.12]][g], fore2 = [[0.62, -0.1], [0.5, -0.05], [0.16, 0], [0.5, -0.2]][g];
    const hind = [[-0.6, -0.04], [-0.38, 0], [-0.14, -0.03], [-0.34, -0.03]][g], hind2 = [[-0.7, -0.1], [-0.5, -0.04], [-0.06, 0], [-0.46, -0.1]][g];
    const hleg = (hx, hy, f2, kx) => solid.push(bar(hx, hy + by, (hx + f2[0]) / 2 + kx, (hy + f2[1]) / 2 - 0.03 + by, 0.1, 0.06), bar((hx + f2[0]) / 2 + kx, (hy + f2[1]) / 2 - 0.03 + by, f2[0], f2[1] - 0.015, 0.06, 0.045));
    hleg(0.22, -0.4, fore2, 0.05); hleg(0.26, -0.4, fore, 0.06); hleg(-0.28, -0.4, hind2, -0.02); hleg(-0.24, -0.4, hind, 0.05);
    solid.push(p => {   // barrel, quarters and chest
      p.moveTo(-0.38, -0.5 + by); p.quadraticCurveTo(-0.2, -0.6 + by, 0.05, -0.56 + by); p.quadraticCurveTo(0.26, -0.6 + by, 0.36, -0.52 + by);
      p.quadraticCurveTo(0.38, -0.36 + by, 0.24, -0.32 + by); p.quadraticCurveTo(0, -0.27 + by, -0.24, -0.31 + by); p.quadraticCurveTo(-0.42, -0.36 + by, -0.38, -0.5 + by); p.closePath();
    });
    solid.push(bar(0.27, -0.48 + by, 0.5, -0.76 + by, 0.19, 0.1), bar(0.47, -0.78 + by, 0.68, -0.66 + by, 0.11, 0.065), poly([[0.46, -0.8 + by], [0.5, -0.9 + by], [0.54, -0.8 + by]]));
    solid.push(p => { const s = [0.08, 0.02, -0.03, 0.04][g]; p.moveTo(-0.36, -0.5 + by); p.quadraticCurveTo(-0.56, -0.56 + by - s, -0.78, -0.42 + by - s * 2); p.quadraticCurveTo(-0.56, -0.44 + by, -0.37, -0.4 + by); p.closePath(); });
    // The rider, leaning into it, a cocked hat and the dispatch pennant on a short lance.
    solid.push(bar(0.02, -0.54 + by, 0.12, -0.3 + by, 0.1, 0.07), bar(0.09, -0.3 + by, 0.19, -0.3 + by, 0.05));
    solid.push(p => { p.moveTo(-0.1, -0.56 + by); p.lineTo(-0.04, -0.86 + by); p.quadraticCurveTo(0.08, -0.9 + by, 0.14, -0.82 + by); p.lineTo(0.1, -0.56 + by); p.closePath(); });
    solid.push(bar(0.08, -0.8 + by, 0.28, -0.66 + by, 0.075, 0.06));
    solid.push(disc(0.09, -0.93 + by, 0.07)); hat('cocked', 0.09, -0.96 + by);
    const w = [0, 0.03, 0, -0.03][g];
    solid.push(bar(-0.06, -0.62 + by, -0.12, -1.3 + by, 0.03, 0.025), poly([[-0.12, -1.3 + by], [-0.52, -1.2 + by + w], [-0.1, -1.08 + by]]));
    if (px >= 11) top.push(p => { p.fillStyle = col(mix(rgb, LIFE_PAPER, 0.62), 0.9); p.beginPath(); p.ellipse(0.12, -0.92 + by, 0.035, 0.045, 0, 0, Math.PI * 2); p.fill(); });
  }

  // The paper edge under everything, then the figure in its colour, then the details.
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.beginPath(); for (const s of solid) s(c);
  c.strokeStyle = col(LIFE_PAPER, 0.9); c.lineWidth = edge * 2; c.stroke();
  c.fillStyle = col(rgb);
  for (const s of solid) { c.beginPath(); s(c); c.fill(); }
  for (const t of top) t(c);
}
