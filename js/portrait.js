'use strict';
// Procedural character portraits as inline SVG. Everything is derived from the
// character's look seed, age, sex, traits, loyalty and role, so a portrait evolves
// naturally as a character ages, rises to power, or falls under stress.

const SKIN_TONES = ['#f6d7c3', '#eec3a3', '#e0ac85', '#c98d64', '#a8704a', '#8a5636', '#6b4128', '#4f2f1d'];
const HAIR_COLORS = ['#1c1410', '#2e1f16', '#4a3020', '#6b4528', '#8c5a2c', '#b07a3c', '#d1a35b', '#9a3a1f'];

let _portraitUid = 0;

// Outfit by role and regime: [main color, accent color, style].
function outfitFor(ch, gov) {
  if (ch.role === 'general' || (ch.role === 'leader' && gov === 'junta')) return ['#3f4c2c', '#d2af4e', 'uniform'];
  if (ch.role === 'leader' && gov === 'fascist') return ['#342f2c', '#b42b2b', 'uniform'];
  if (ch.role === 'leader' && gov === 'communist') return ['#585c54', '#c53830', 'tunic'];
  if ((ch.role === 'leader' && gov === 'theocracy') || ch.faction === 'clergy') return ['#292136', '#e9dfc6', 'robe'];
  if (ch.role === 'monarch' || ch.role === 'heir' || (ch.role === 'leader' && gov === 'absMonarchy')) return ['#5c1c36', '#f3ecd9', 'royal'];
  if (ch.faction === 'military') return ['#344254', '#d2af4e', 'uniform'];
  if (ch.faction === 'workers') return ['#425062', '#8fa6be', 'workwear'];
  return [['#21293a', '#2b3040', '#382c26', '#233638'][Math.abs(ch.look || 0) % 4], '#f3efe6', 'suit'];
}

function backdropFor(gov, opts) {
  if (opts && opts.bg) return opts.bg;
  switch (gov) {
    case 'absMonarchy': case 'constMonarchy': return '#2a1a28';
    case 'junta': return '#1e2824';
    case 'communist': return '#2a1b1c';
    case 'fascist': return '#251e1b';
    case 'theocracy': return '#221c30';
    default: return '#192336';
  }
}

function portraitSVG(ch, opts) {
  opts = opts || {};
  const size = opts.size || 72;
  const gov = opts.gov || null;
  const rng = makeRng(ch.look || ch.id || 1);
  const skin = SKIN_TONES[rng.int(0, SKIN_TONES.length - 1)];
  const age = ch.age || 40;
  const baseHair = HAIR_COLORS[rng.int(0, HAIR_COLORS.length - 1)];
  const grayness = clamp((age - 46) / 30, 0, 1) * rng.range(0.55, 1);
  const hair = grayness > 0.14 ? mixHex(baseHair, '#dcdad4', grayness) : baseHair;
  const hairHi = mixHex(hair, '#ffffff', 0.18);
  const hairLo = mixHex(hair, '#000000', 0.28);
  const female = !!ch.female;
  const faceW = rng.range(25.5, 30), faceH = rng.range(32.5, 37.5), jaw = rng.range(0.83, 0.97);
  const eyeY = 52 + rng.range(-1.4, 1.4), eyeGap = rng.range(10.5, 12.6);
  const eyeColor = ['#3d2a18', '#466a8a', '#536c3e', '#281910', '#5e4b38'][rng.int(0, 4)];
  const [cloth, accent, style] = outfitFor(ch, gov);
  const clothLo = mixHex(cloth, '#000000', 0.34);
  const clothHi = mixHex(cloth, '#ffffff', 0.14);
  const bg = backdropFor(gov, opts);
  const id = 'p' + (ch.id || 0) + '_' + (++_portraitUid);

  const skinHi = mixHex(skin, '#fff7ed', 0.20);
  const skinSh = mixHex(skin, '#38190d', 0.26);
  const skinDeep = mixHex(skin, '#240f08', 0.40);
  const traits = ch.traits || [];
  const stressed = (ch.loyalty != null && ch.loyalty < 30) || ch.stance === 'radical' || traits.includes('paranoid') || traits.includes('cruel');
  const warm = traits.includes('charismatic') || traits.includes('populist') || traits.includes('reformist');

  let s = `<svg class="portrait" width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 0 100 120" role="img" aria-label="${esc(ch.name || '')}">`;
  s += `<defs>
    <clipPath id="${id}c"><rect x="1.5" y="1.5" width="97" height="117" rx="8.5"/></clipPath>
    <radialGradient id="${id}bg" cx="38%" cy="28%" r="76%">
      <stop offset="0" stop-color="${mixHex(bg, '#f2ddb2', 0.18)}"/>
      <stop offset=".65" stop-color="${bg}"/>
      <stop offset="1" stop-color="${mixHex(bg, '#000000', 0.45)}"/>
    </radialGradient>
    <radialGradient id="${id}sk" cx="38%" cy="32%" r="68%">
      <stop offset="0" stop-color="${skinHi}"/>
      <stop offset=".62" stop-color="${skin}"/>
      <stop offset="1" stop-color="${skinSh}"/>
    </radialGradient>
    <linearGradient id="${id}cl" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${clothHi}"/>
      <stop offset=".45" stop-color="${cloth}"/>
      <stop offset="1" stop-color="${clothLo}"/>
    </linearGradient>
    <linearGradient id="${id}hr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hairHi}"/>
      <stop offset=".45" stop-color="${hair}"/>
      <stop offset="1" stop-color="${hairLo}"/>
    </linearGradient>
  </defs>`;
  s += `<g clip-path="url(#${id}c)"><rect width="100" height="120" fill="url(#${id}bg)"/>`;

  // Back hair layer for long / wavy / updo styles.
  const hairStyle = female
    ? rng.pick(['long', 'wavy', 'bob', 'bun', 'updo', 'short'])
    : (age > 56 && rng.chance(0.38) ? 'bald' : rng.pick(['short', 'side', 'slick', 'curly', 'receding', 'side']));
  if (hairStyle === 'long' || hairStyle === 'wavy') {
    const flare = hairStyle === 'wavy' ? 8 : 5;
    s += `<path d="M${50 - faceW - 3} 48 Q${50 - faceW - flare} 84 ${50 - faceW + 1} 104 L${50 + faceW - 1} 104 Q${50 + faceW + flare} 84 ${50 + faceW + 3} 48 Z" fill="${hairLo}"/>`;
  }

  // Shoulders, torso & shaded neck.
  s += `<path d="M6 120 Q9 94 33 89 L67 89 Q91 94 94 120 Z" fill="url(#${id}cl)"/>`;
  s += `<path d="M6 120 Q9 94 33 89 L39 91 Q20 98 18 120 Z" fill="#ffffff" opacity=".06"/>`;
  s += `<rect x="42" y="77" width="16" height="17" rx="5" fill="${skin}"/>`;
  s += `<path d="M42 78 Q50 86 58 78 L58 87 Q50 93 42 87 Z" fill="${skinDeep}" opacity=".45"/>`;

  // Attire details by role and regime.
  if (style === 'suit') {
    s += `<path d="M39 89 L50 109 L61 89 Z" fill="${accent}"/>`;
    if (female && rng.chance(0.55)) {
      // Subtle pearl necklace or brooch.
      for (let i = -3; i <= 3; i++) s += `<circle cx="${50 + i * 3.1}" cy="${95.5 + (9 - i * i) * 0.35}" r="1.45" fill="#f7f2e4" stroke="#b9ad92" stroke-width="0.3"/>`;
    } else {
      const tie = ['#8a1f2d', '#1f3f85', '#24583b', '#684c1c', '#4b2a52'][rng.int(0, 4)];
      s += `<path d="M47.5 91 L52.5 91 L51.5 95 L48.5 95 Z" fill="${mixHex(tie, '#000000', 0.2)}"/>`;
      s += `<path d="M48.5 95 L51.5 95 L53.2 114 L50 119 L46.8 114 Z" fill="${tie}"/>`;
    }
    // Structured lapels & pocket square.
    s += `<path d="M33 89 L46 113 L41 113 L29 94 Z M67 89 L54 113 L59 113 L71 94 Z" fill="${clothLo}"/>`;
    s += `<path d="M34 89 L44 108 L40 91 Z M66 89 L56 108 L60 91 Z" fill="${clothHi}" opacity=".35"/>`;
    s += `<path d="M64 107 L72 105 L71 109 L64 110 Z" fill="${accent}" opacity=".85"/>`;
  } else if (style === 'uniform') {
    // High collar, sash, braided epaulettes, medal ribbons.
    s += `<rect x="41" y="86" width="18" height="7" rx="1.5" fill="${clothLo}" stroke="${accent}" stroke-width="0.9"/>`;
    s += `<path d="M24 94 L66 120 L56 120 L18 98 Z" fill="${accent}" opacity=".35"/>`;
    s += `<rect x="13" y="92" width="19" height="5.5" rx="2.2" fill="${accent}" stroke="#5f4915" stroke-width="0.6"/>`;
    s += `<rect x="68" y="92" width="19" height="5.5" rx="2.2" fill="${accent}" stroke="#5f4915" stroke-width="0.6"/>`;
    const nMedals = rng.int(2, 4);
    for (let i = 0; i < nMedals; i++) {
      s += `<rect x="${26 + i * 5.2}" y="103" width="4.2" height="5.5" rx="0.5" fill="${['#c4322e', '#2d5fb3', '#e0b83a', '#2e8249'][i % 4]}" stroke="#0006" stroke-width="0.35"/>`;
    }
    for (let i = 0; i < 3; i++) s += `<circle cx="50" cy="${99 + i * 7}" r="1.6" fill="${accent}" stroke="#4a370e" stroke-width="0.4"/>`;
  } else if (style === 'tunic') {
    s += `<rect x="41" y="86" width="18" height="7.5" rx="1.5" fill="${clothLo}" stroke="${mixHex(cloth, '#ffffff', 0.15)}" stroke-width="0.6"/>`;
    s += `<rect x="43" y="88" width="4" height="2.4" fill="${accent}"/><rect x="53" y="88" width="4" height="2.4" fill="${accent}"/>`;
    for (let i = 0; i < 4; i++) s += `<circle cx="50" cy="${98 + i * 5.8}" r="1.4" fill="#232422"/>`;
    s += `<rect x="27" y="101" width="12" height="8" rx="1" fill="${clothLo}" opacity=".65"/><rect x="61" y="101" width="12" height="8" rx="1" fill="${clothLo}" opacity=".65"/>`;
  } else if (style === 'robe') {
    s += `<path d="M37 89 Q50 99 63 89 L61 95 Q50 104 39 95 Z" fill="${accent}"/>`;
    s += `<path d="M40 94 L46 97 L44 120 L37 120 Z M60 94 L54 97 L56 120 L63 120 Z" fill="${accent}" opacity=".85"/>`;
    s += `<path d="M48.5 101 h3 v9 h-3 z M45.5 104 h9 v2.6 h-9 z" fill="#d4af37"/>`;
  } else if (style === 'royal') {
    // Ermine mantle + chain of office.
    s += `<path d="M27 91 Q50 103 73 91 L78 102 Q50 115 22 102 Z" fill="${accent}" stroke="#cbbd9c" stroke-width="0.7"/>`;
    for (let i = 0; i < 7; i++) s += `<path d="M${28 + i * 7.2} ${99 + Math.sin(i) * 1.4} l1.2 3.2 -2.4 0 z" fill="#24201c"/>`;
    s += `<path d="M35 104 Q50 114 65 104" stroke="#d4af37" stroke-width="2" fill="none" stroke-dasharray="3 2"/>`;
    s += `<path d="M46 111 L50 106 L54 111 L50 116 Z" fill="#e2be52" stroke="#6e4e10" stroke-width="0.6"/>`;
  } else {
    s += `<path d="M39 89 L50 100 L61 89 L58 95 L50 103 L42 95 Z" fill="${mixHex(cloth, '#e8e2d4', 0.28)}"/>`;
    s += `<path d="M33 89 L42 104 L36 93 Z M67 89 L58 104 L64 93 Z" fill="${clothLo}"/>`;
  }

  // Ears with subtle inner fold, then sculpted head.
  const earL = 50 - faceW + 0.8, earR = 50 + faceW - 0.8;
  s += `<ellipse cx="${earL}" cy="${eyeY + 3.5}" rx="3.8" ry="6.2" fill="${skin}" stroke="${skinSh}" stroke-width="0.6"/>`;
  s += `<ellipse cx="${earR}" cy="${eyeY + 3.5}" rx="3.8" ry="6.2" fill="${skinSh}" stroke="${skinDeep}" stroke-width="0.5"/>`;
  const chinY = 48 + faceH * jaw + 3.5;
  const top = 48 - faceH * 0.74;
  s += `<path d="M${50 - faceW} 48 Q${50 - faceW} ${48 + faceH * 0.94} 50 ${chinY} Q${50 + faceW} ${48 + faceH * 0.94} ${50 + faceW} 48 Q${50 + faceW} ${top} 50 ${top} Q${50 - faceW} ${top} ${50 - faceW} 48 Z" fill="url(#${id}sk)"/>`;
  // Gentle cheek contour & brow shadow.
  s += `<ellipse cx="${50 - faceW * 0.48}" cy="${eyeY + 9}" rx="6.5" ry="4" fill="#c95b48" opacity="${female ? '0.13' : '0.07'}"/>`;
  s += `<ellipse cx="${50 + faceW * 0.48}" cy="${eyeY + 9}" rx="6.5" ry="4" fill="#c95b48" opacity="${female ? '0.11' : '0.06'}"/>`;

  // Hair crown & temples (with natural silvering temples over age 46).
  if (hairStyle === 'bald') {
    s += `<path d="M${50 - faceW} 51 Q${50 - faceW - 1.5} 40 ${50 - faceW + 5} 37 L${50 - faceW + 3.5} 55 Z M${50 + faceW} 51 Q${50 + faceW + 1.5} 40 ${50 + faceW - 5} 37 L${50 + faceW - 3.5} 55 Z" fill="url(#${id}hr)"/>`;
    s += `<ellipse cx="43" cy="${top + 8}" rx="8" ry="3.2" fill="#ffffff" opacity=".16"/>`;
  } else if (hairStyle === 'curly') {
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * (0.04 + i / 9 * 0.92);
      s += `<circle cx="${50 - Math.cos(a) * (faceW - 1.5)}" cy="${47 - Math.sin(a) * (faceH * 0.71)}" r="${rng.range(5.6, 7.8)}" fill="url(#${id}hr)"/>`;
    }
  } else if (hairStyle === 'bun' || hairStyle === 'updo') {
    s += `<circle cx="50" cy="${top - 4.5}" r="${hairStyle === 'updo' ? 10.5 : 8.5}" fill="url(#${id}hr)"/>`;
    if (hairStyle === 'updo') s += `<path d="M42 ${top - 2} Q50 ${top - 8} 58 ${top - 2}" stroke="#d4af37" stroke-width="1.3" fill="none"/>`;
    s += `<path d="M${50 - faceW - 1} 52 Q${50 - faceW - 2.5} ${top - 2} 50 ${top - 2.5} Q${50 + faceW + 2.5} ${top - 2} ${50 + faceW + 1} 52 Q${50 + faceW - 6} 35 50 37.5 Q${50 - faceW + 6} 35 ${50 - faceW - 1} 52 Z" fill="url(#${id}hr)"/>`;
  } else {
    const sideLen = hairStyle === 'bob' ? 74 : (hairStyle === 'long' || hairStyle === 'wavy') ? 70 : 54;
    const crownDrop = hairStyle === 'receding' ? 7 : 12;
    s += `<path d="M${50 - faceW - 1.5} ${sideLen} Q${50 - faceW - 4} ${top - 2} 50 ${top - 3.5} Q${50 + faceW + 4} ${top - 2} ${50 + faceW + 1.5} ${sideLen} L${50 + faceW - 1.5} ${sideLen} Q${50 + faceW - 1} ${top + crownDrop + 2} ${50 + faceW - 7} ${top + crownDrop - 1} L${50 - faceW + 7} ${top + crownDrop - 1} Q${50 - faceW + 1} ${top + crownDrop + 2} ${50 - faceW + 1.5} ${sideLen} Z" fill="url(#${id}hr)"/>`;
    const f = hairStyle === 'side'
      ? `M${50 - faceW + 1} ${top + 16} Q45 ${top + 4} ${50 + faceW - 1} ${top + 19} Q54 ${top + 8} ${50 - faceW + 1} ${top + 16} Z`
      : hairStyle === 'slick' || hairStyle === 'receding'
        ? `M${50 - faceW + 3} ${top + 10} Q50 ${top + 4} ${50 + faceW - 3} ${top + 10} Q50 ${top + 8} ${50 - faceW + 3} ${top + 10} Z`
        : `M${50 - faceW + 1} ${top + 15} Q50 ${top + 20} ${50 + faceW - 1} ${top + 15} Q50 ${top + 6} ${50 - faceW + 1} ${top + 15} Z`;
    s += `<path d="${f}" fill="url(#${id}hr)"/>`;
    if (age > 45 && age < 68) {
      s += `<path d="M${50 - faceW - 1} 47 L${50 - faceW + 2.5} 45 L${50 - faceW + 1.5} 54 Z M${50 + faceW + 1} 47 L${50 + faceW - 2.5} 45 L${50 + faceW - 1.5} 54 Z" fill="#dcdad4" opacity=".55"/>`;
    }
  }

  // Brows, detailed eyes, and age/stress lines.
  const browTilt = stressed ? 2.6 : warm ? -1.1 : rng.range(-0.9, 1.3);
  const browColor = mixHex(hair, '#000000', 0.25);
  for (const side of [-1, 1]) {
    const ex = 50 + side * eyeGap;
    s += `<path d="M${ex - 5.2} ${eyeY - 5.2 + (side < 0 ? browTilt : 0)} Q${ex} ${eyeY - 8.2} ${ex + 5.2} ${eyeY - 5.2 + (side > 0 ? browTilt : 0)}" stroke="${browColor}" stroke-width="2.1" fill="none" stroke-linecap="round"/>`;
    // Upper eyelid shadow + sclera + iris + pupil + specular catchlight.
    s += `<ellipse cx="${ex}" cy="${eyeY}" rx="4.4" ry="${stressed ? 2.2 : 2.7}" fill="#faf8f2"/>`;
    s += `<circle cx="${ex}" cy="${eyeY}" r="2.1" fill="${eyeColor}"/><circle cx="${ex}" cy="${eyeY}" r="0.95" fill="#121010"/><circle cx="${ex - 0.7}" cy="${eyeY - 0.7}" r="0.65" fill="#ffffff"/>`;
    s += `<path d="M${ex - 4.5} ${eyeY - 0.5} Q${ex} ${eyeY - 3.6} ${ex + 4.5} ${eyeY - 0.5}" stroke="${skinDeep}" stroke-width="0.95" fill="none" stroke-linecap="round"/>`;
    if (age > 48 || stressed) {
      s += `<path d="M${ex - 3.5} ${eyeY + 3.2} Q${ex} ${eyeY + 4.2} ${ex + 3.5} ${eyeY + 3.2}" stroke="${skinSh}" stroke-width="0.65" fill="none" opacity=".65"/>`;
    }
    if (age > 52) {
      s += `<path d="M${ex + side * 4.8} ${eyeY + 0.6} l${side * 2.6} 1.4 M${ex + side * 4.8} ${eyeY + 2.6} l${side * 2.2} 1" stroke="${skinSh}" stroke-width="0.6" fill="none"/>`;
    }
  }
  if (age > 56 || stressed) {
    s += `<path d="M41 ${eyeY - 10.5} Q50 ${eyeY - 12} 59 ${eyeY - 10.5}" stroke="${skinSh}" stroke-width="0.65" fill="none" opacity=".7"/>`;
    if (stressed) s += `<path d="M48.5 ${eyeY - 7} v3.5 M51.5 ${eyeY - 7} v3.5" stroke="${skinSh}" stroke-width="0.65" fill="none" opacity=".75"/>`;
  }

  // Sculpted nose & expressive mouth.
  const noseLen = rng.range(9, 12.6);
  s += `<path d="M50 ${eyeY + 1.8} Q${48.5 - rng.range(0, 1.6)} ${eyeY + noseLen * 0.72} 46.8 ${eyeY + noseLen} Q50 ${eyeY + noseLen + 2.2} 53.2 ${eyeY + noseLen}" stroke="${skinSh}" stroke-width="1.15" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M49.6 ${eyeY + 3} L49.1 ${eyeY + noseLen - 1.5}" stroke="${skinHi}" stroke-width="0.8" fill="none" opacity=".65"/>`;

  const mouthY = eyeY + noseLen + 7.8;
  const curve = stressed ? -2.2 : warm ? 2.8 : rng.range(-1.1, 1.8);
  const lipColor = female ? mixHex(skin, '#9c323a', 0.62) : mixHex(skin, '#622320', 0.52);
  s += `<path d="M43.5 ${mouthY} Q50 ${mouthY + curve} 56.5 ${mouthY}" stroke="${lipColor}" stroke-width="${female ? 2.3 : 1.7}" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M46 ${mouthY + 2.2 + Math.max(0, curve * 0.3)} Q50 ${mouthY + 3.4 + curve * 0.35} 54 ${mouthY + 2.2 + Math.max(0, curve * 0.3)}" stroke="${skinSh}" stroke-width="0.6" fill="none" opacity=".6"/>`;
  if (age > 60) {
    s += `<path d="M40.5 ${mouthY - 4} q-1.2 4 0 6.5 M59.5 ${mouthY - 4} q1.2 4 0 6.5" stroke="${skinSh}" stroke-width="0.65" fill="none" opacity=".7"/>`;
  }

  // Facial hair for men.
  if (!female) {
    const fh = rng.int(0, 9);
    if (fh <= 1) {
      s += `<path d="M41.5 ${mouthY - 1.8} Q50 ${mouthY - 6.2} 58.5 ${mouthY - 1.8} Q50 ${mouthY - 2.6} 41.5 ${mouthY - 1.8} Z" fill="url(#${id}hr)"/>`;
    } else if (fh === 2) {
      s += `<path d="M${50 - faceW + 3} ${mouthY - 8} Q${50 - faceW + 4} ${mouthY + 14.5} 50 ${mouthY + 16} Q${50 + faceW - 4} ${mouthY + 14.5} ${50 + faceW - 3} ${mouthY - 8} Q${50 + faceW - 6} ${mouthY + 4} 50 ${mouthY + 3} Q${50 - faceW + 6} ${mouthY + 4} ${50 - faceW + 3} ${mouthY - 8} Z M42 ${mouthY - 2} Q50 ${mouthY - 6} 58 ${mouthY - 2} Q50 ${mouthY - 3} 42 ${mouthY - 2} Z" fill="url(#${id}hr)"/>`;
    } else if (fh === 3) {
      s += `<path d="M44.5 ${mouthY + 3.5} Q50 ${mouthY + 12.5} 55.5 ${mouthY + 3.5} Q50 ${mouthY + 6.8} 44.5 ${mouthY + 3.5} Z" fill="url(#${id}hr)"/>`;
    } else if (fh === 4 && age > 42) {
      // Classic diplomatic handlebar mustache.
      s += `<path d="M39.5 ${mouthY - 1} Q44 ${mouthY - 5.5} 50 ${mouthY - 3.4} Q56 ${mouthY - 5.5} 60.5 ${mouthY - 1} Q56 ${mouthY - 1.2} 50 ${mouthY - 2} Q44 ${mouthY - 1.2} 39.5 ${mouthY - 1} Z" fill="url(#${id}hr)"/>`;
    }
  }

  // Spectacles (wire-rim or tortoiseshell).
  if (rng.chance(0.24 + (age > 55 ? 0.22 : 0))) {
    const rim = rng.chance(0.5) ? '#262320' : '#b89448';
    s += `<g stroke="${rim}" stroke-width="1.2" fill="rgba(215,232,255,0.14)">
      <circle cx="${50 - eyeGap}" cy="${eyeY}" r="5.8"/><circle cx="${50 + eyeGap}" cy="${eyeY}" r="5.8"/>
      <path d="M${50 - eyeGap + 5.8} ${eyeY - 0.5} Q50 ${eyeY - 2} ${50 + eyeGap - 5.8} ${eyeY - 0.5}" fill="none"/>
      <path d="M${50 - eyeGap - 5.8} ${eyeY - 0.5} L${50 - faceW} ${eyeY - 1.5} M${50 + eyeGap + 5.8} ${eyeY - 0.5} L${50 + faceW} ${eyeY - 1.5}" fill="none" stroke-width="0.9"/>
    </g>`;
  }

  // Headwear by rank & regime.
  const crowned = (ch.role === 'leader' && gov === 'absMonarchy') || ch.role === 'monarch';
  if (crowned) {
    s += `<path d="M${50 - faceW + 3} ${top + 6} L${50 - faceW + 2} ${top - 10} L${50 - 10} ${top - 2} L50 ${top - 14} L${50 + 10} ${top - 2} L${50 + faceW - 2} ${top - 10} L${50 + faceW - 3} ${top + 6} Z" fill="#dfba4b" stroke="#7c5e14" stroke-width="1"/>`;
    s += `<circle cx="50" cy="${top - 2}" r="2.3" fill="#b42038"/><circle cx="${50 - 12}" cy="${top + 1}" r="1.6" fill="#2354b4"/><circle cx="${50 + 12}" cy="${top + 1}" r="1.6" fill="#2354b4"/>`;
  } else if (ch.role === 'heir' && rng.chance(0.7)) {
    s += `<path d="M${50 - faceW + 4} ${top + 5} Q50 ${top - 1} ${50 + faceW - 4} ${top + 5}" stroke="#dfba4b" stroke-width="2.4" fill="none"/>`;
    s += `<circle cx="50" cy="${top + 1.8}" r="1.8" fill="#dfba4b"/>`;
  } else if (style === 'uniform' && (ch.role === 'general' || rng.chance(0.5))) {
    s += `<path d="M${50 - faceW - 3} ${top + 10} Q50 ${top - 16} ${50 + faceW + 3} ${top + 10} Z" fill="url(#${id}cl)"/>`;
    s += `<path d="M${50 - faceW - 6} ${top + 12} Q50 ${top + 6} ${50 + faceW + 6} ${top + 12} Q50 ${top + 16} ${50 - faceW - 6} ${top + 12} Z" fill="#171717"/>`;
    s += `<rect x="${50 - faceW - 1}" y="${top + 6}" width="${faceW * 2 + 2}" height="3" fill="${accent}"/><circle cx="50" cy="${top}" r="3.1" fill="${accent}" stroke="#5b4310" stroke-width="0.5"/>`;
  } else if (style === 'robe' && rng.chance(0.6)) {
    s += `<path d="M${50 - faceW - 2} ${top + 10} Q50 ${top - 14} ${50 + faceW + 2} ${top + 10} Q50 ${top + 4} ${50 - faceW - 2} ${top + 10} Z" fill="${accent}" stroke="#bba982" stroke-width="0.6"/>`;
  }

  // Subtle brass studio frame bevel.
  s += `<rect x="1.5" y="1.5" width="97" height="117" rx="8.5" fill="none" stroke="#c9a45a" stroke-opacity=".42" stroke-width="1.6"/>`;
  s += '</g></svg>';
  return s;
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p, sh) => (p >> sh) & 255;
  const m = sh => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t);
  return '#' + ((m(16) << 16) | (m(8) << 8) | m(0)).toString(16).padStart(6, '0');
}
