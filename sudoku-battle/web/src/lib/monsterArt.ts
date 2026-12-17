/**
 * Selbst gezeichnete Monsterchen als SVG-Text (viewBox 0 0 200 200).
 * Körper je Monster, Gesicht gemeinsam mit Stimmungen.
 */
import type { MonsterId } from '../../../shared/src/monsters';

export type Mood = 'idle' | 'attack' | 'hit' | 'happy' | 'sad';

const O = '#3a2320';
const st = `stroke="${O}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;

function fluff(cx: number, cy: number, r: number, n: number, a: number): string {
  let d = '';
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    if (i === 0) {
      d += `M${x.toFixed(1)} ${y.toFixed(1)}`;
      continue;
    }
    const tm = ((i - 0.5) / n) * Math.PI * 2 - Math.PI / 2;
    d += ` Q${(cx + (r + a) * Math.cos(tm)).toFixed(1)} ${(cy + (r + a) * Math.sin(tm)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + 'Z';
}

function star(cx: number, cy: number, r: number, fill: string): string {
  const p: string[] = [];
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    p.push(`${(cx + rr * Math.cos(t)).toFixed(1)},${(cy + rr * Math.sin(t)).toFixed(1)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="${fill}" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>`;
}

type MouthKind = 'smile' | 'fang' | 'w' | 'teeth' | 'fangs';

interface Face {
  y: number;
  dx: number;
  ry?: number;
  mouthY: number;
  mouth: MouthKind;
  cheekY: number;
  cheekDx: number;
  brows?: boolean;
  glow?: boolean;
}

interface Art {
  back: string;
  body: string;
  face: Face;
  crown: [number, number, number];
}

const ART: Record<MonsterId, Art> = {
  blubb: {
    back: `<path d="M100 70 Q97 56 102 46" fill="none" ${st}/>
<path d="M102 48 Q84 28 70 42 Q86 56 102 48Z" fill="#6cc070" ${st}/><path d="M102 48 Q120 26 134 38 Q118 56 102 48Z" fill="#82d47c" ${st}/>`,
    body: `<path d="M46 170 Q38 110 70 86 Q100 64 130 86 Q162 110 154 170 Q100 182 46 170Z" fill="#7fd8b0" ${st}/>
<ellipse cx="100" cy="148" rx="32" ry="20" fill="#cdf4df"/><ellipse cx="70" cy="102" rx="7" ry="12" fill="#fff" opacity=".55"/>`,
    face: { y: 116, dx: 18, mouthY: 128, mouth: 'smile', cheekY: 130, cheekDx: 32 },
    crown: [134, 82, 18],
  },
  glimmi: {
    back: `<path d="M146 142 Q174 134 170 104 Q160 124 148 120Z" fill="#ffd24d" ${st}/>
<ellipse cx="78" cy="170" rx="14" ry="9" fill="#e8743b" ${st}/><ellipse cx="122" cy="170" rx="14" ry="9" fill="#e8743b" ${st}/>`,
    body: `<path d="M78 96 Q74 62 94 50 Q92 70 104 72 Q104 46 124 36 Q116 66 124 96Z" fill="#ffd24d" ${st}/>
<ellipse cx="100" cy="130" rx="50" ry="44" fill="#ff9a4d" ${st}/>
<ellipse cx="100" cy="150" rx="28" ry="20" fill="#ffe0b8"/>`,
    face: { y: 122, dx: 18, mouthY: 138, mouth: 'fang', cheekY: 136, cheekDx: 32 },
    crown: [66, 96, -22],
  },
  wuschel: {
    back: `<ellipse cx="78" cy="172" rx="13" ry="8" fill="#9a70d8" ${st}/><ellipse cx="122" cy="172" rx="13" ry="8" fill="#9a70d8" ${st}/>
<path d="M76 92 Q64 68 78 54 Q82 74 94 84Z" fill="#fff1d6" ${st}/><path d="M124 92 Q136 68 122 54 Q118 74 106 84Z" fill="#fff1d6" ${st}/>`,
    body: `<path d="${fluff(100, 126, 50, 14, 9)}" fill="#b48cf0" ${st}/>
<ellipse cx="100" cy="132" rx="32" ry="26" fill="#e6d8ff"/>`,
    face: { y: 124, dx: 15, ry: 11, mouthY: 140, mouth: 'w', cheekY: 138, cheekDx: 28 },
    crown: [100, 72, 0],
  },
  pilzling: {
    back: `<ellipse cx="62" cy="140" rx="9" ry="12" fill="#fff0dc" ${st}/><ellipse cx="138" cy="140" rx="9" ry="12" fill="#fff0dc" ${st}/>`,
    body: `<path d="M68 172 Q62 124 74 104 L126 104 Q138 124 132 172 Q100 180 68 172Z" fill="#fff0dc" ${st}/>
<path d="M38 112 Q42 48 100 44 Q158 48 162 112 Q100 128 38 112Z" fill="#ff7f93" ${st}/>
<circle cx="72" cy="80" r="9" fill="#fff"/><circle cx="110" cy="62" r="7" fill="#fff"/><circle cx="138" cy="88" r="8" fill="#fff"/><circle cx="96" cy="92" r="5" fill="#fff"/>`,
    face: { y: 138, dx: 15, ry: 9, mouthY: 150, mouth: 'smile', cheekY: 152, cheekDx: 26 },
    crown: [100, 36, 0],
  },
  schnapp: {
    back: `<path d="M88 86 Q98 52 124 62 Q112 72 118 88Z" fill="#3fa9b3" ${st}/>
<path d="M50 140 Q30 136 34 118 Q46 126 56 124Z" fill="#3fa9b3" ${st}/><path d="M150 140 Q170 136 166 118 Q154 126 144 124Z" fill="#3fa9b3" ${st}/>`,
    body: `<ellipse cx="100" cy="130" rx="56" ry="46" fill="#5cc8cf" ${st}/>
<ellipse cx="100" cy="152" rx="34" ry="20" fill="#d8f6ef"/>
<circle cx="66" cy="108" r="5" fill="#45adb5"/><circle cx="138" cy="104" r="6" fill="#45adb5"/><circle cx="130" cy="92" r="3.5" fill="#45adb5"/>`,
    face: { y: 118, dx: 20, mouthY: 138, mouth: 'teeth', cheekY: 132, cheekDx: 36, brows: true },
    crown: [70, 88, -18],
  },
  kiesel: {
    back: `<ellipse cx="50" cy="146" rx="11" ry="13" fill="#9590a6" ${st}/>`,
    body: `<path d="M52 170 Q44 112 62 94 Q100 72 140 94 Q158 112 150 170 Q100 182 52 170Z" fill="#aaa5b8" ${st}/>
<path d="M140 124 L160 104 L168 126 L152 140Z" fill="#ff9fd0" ${st}/><path d="M150 112 L158 118" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
<path d="M64 94 Q80 76 100 78 Q122 74 138 94 Q126 102 114 95 Q100 104 88 95 Q76 102 64 94Z" fill="#8ccf6e" ${st}/>
<path d="M70 150 L78 158 L74 166" fill="none" stroke="#7d7890" stroke-width="3" stroke-linecap="round"/>`,
    face: { y: 124, dx: 17, mouthY: 136, mouth: 'smile', cheekY: 138, cheekDx: 30 },
    crown: [100, 66, 0],
  },
  nebi: {
    back: `<path d="M146 138 L176 118 L164 116 L184 92 L154 112 L166 114Z" fill="#ffd84d" ${st}/>`,
    body: `<path d="${fluff(100, 128, 48, 10, 8)}" fill="#eef1ff" ${st}/>
<ellipse cx="100" cy="150" rx="30" ry="14" fill="#d9defa"/>
<path d="M84 76 L94 60 L92 72 L102 70 L92 88 L94 78Z" fill="#ffd84d" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>`,
    face: { y: 122, dx: 17, mouthY: 134, mouth: 'smile', cheekY: 136, cheekDx: 30 },
    crown: [122, 74, 14],
  },
  mondi: {
    back: `<path d="M140 158 Q176 160 170 130" fill="none" stroke="${O}" stroke-width="5" stroke-linecap="round"/>${star(170, 124, 10, '#ffd84d')}
<path d="M72 104 Q30 76 26 40 Q46 54 56 48 Q62 72 86 90Z" fill="#3a3f78" ${st}/><path d="M66 92 Q44 74 40 60 Q54 66 70 84Z" fill="#8a7fd0"/>
<path d="M128 104 Q170 76 174 40 Q154 54 144 48 Q138 72 114 90Z" fill="#3a3f78" ${st}/><path d="M134 92 Q156 74 160 60 Q146 66 130 84Z" fill="#8a7fd0"/>`,
    body: `<ellipse cx="100" cy="130" rx="46" ry="44" fill="#565ca0" ${st}/>
<ellipse cx="100" cy="152" rx="26" ry="18" fill="#c9c6f2"/>
${star(100, 100, 9, '#ffd84d')}`,
    face: { y: 124, dx: 18, ry: 11, mouthY: 140, mouth: 'fangs', cheekY: 138, cheekDx: 32, glow: true },
    crown: [100, 80, 0],
  },
  drachi: {
    back: `${star(36, 60, 8, '#fff3a8')}${star(166, 52, 6, '#fff3a8')}${star(158, 92, 5, '#fff3a8')}
<path d="M140 160 Q178 160 170 128" fill="none" stroke="${O}" stroke-width="5" stroke-linecap="round"/>
<path d="M170 132 Q160 118 168 112 Q172 114 172 118 Q174 112 180 114 Q186 122 170 132Z" fill="#ff5f8f" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>
<path d="M66 114 Q34 90 38 64 Q54 78 62 72 Q66 94 82 104Z" fill="#ffc2d6" ${st}/>
<path d="M134 114 Q166 90 162 64 Q146 78 138 72 Q134 94 118 104Z" fill="#ffc2d6" ${st}/>
<path d="M80 92 Q72 72 80 62 Q86 78 92 86Z" fill="#ffd36b" ${st}/><path d="M120 92 Q128 72 120 62 Q114 78 108 86Z" fill="#ffd36b" ${st}/>
<ellipse cx="80" cy="172" rx="13" ry="8" fill="#ff86ab" ${st}/><ellipse cx="120" cy="172" rx="13" ry="8" fill="#ff86ab" ${st}/>`,
    body: `<ellipse cx="100" cy="132" rx="44" ry="42" fill="#ff9fc0" ${st}/>
<path d="M78 140 Q100 132 122 140 Q120 166 100 170 Q80 166 78 140Z" fill="#fff0e6"/>
<path d="M84 150 Q100 146 116 150 M86 160 Q100 156 114 160" fill="none" stroke="#f3c9b6" stroke-width="3" stroke-linecap="round"/>`,
    face: { y: 122, dx: 17, mouthY: 134, mouth: 'smile', cheekY: 134, cheekDx: 30 },
    crown: [100, 80, 0],
  },
};

const line = (d: string, w = 4) => `<path d="${d}" fill="none" stroke="${O}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

function eyesNormal(f: Face): string {
  const ry = f.ry ?? 10;
  return [-1, 1]
    .map((s) => {
      const x = 100 + s * f.dx;
      return `<ellipse cx="${x}" cy="${f.y}" rx="7" ry="${ry}" fill="${O}"/><circle cx="${x + 2}" cy="${f.y - 4}" r="3" fill="#fff"/>`;
    })
    .join('');
}

function eyesGlow(f: Face): string {
  return [-1, 1]
    .map((s) => {
      const x = 100 + s * f.dx;
      return `<ellipse cx="${x}" cy="${f.y}" rx="9" ry="11" fill="#ffe15a" stroke="${O}" stroke-width="3"/><ellipse cx="${x + 1}" cy="${f.y + 1}" rx="3" ry="7" fill="${O}"/>`;
    })
    .join('');
}

function face(f: Face, mood: Mood): string {
  const { y, dx, mouthY: m } = f;
  let eyes = '';
  let mouth = '';
  let extra = '';
  if (mood === 'happy') {
    eyes = [-1, 1].map((s) => line(`M${100 + s * dx - 8} ${y + 3} Q${100 + s * dx} ${y - 9} ${100 + s * dx + 8} ${y + 3}`, 4.5)).join('');
    mouth = `<path d="M90 ${m - 2} Q100 ${m + 14} 110 ${m - 2}Z" fill="#7a2e3a" stroke="${O}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="100" cy="${m + 6}" rx="4.5" ry="2.6" fill="#ff8fa3"/>`;
  } else if (mood === 'hit') {
    eyes = [-1, 1]
      .map((s) => {
        const x = 100 + s * dx;
        return line(`M${x - 7 * s} ${y - 7} L${x + 6 * s} ${y} L${x - 7 * s} ${y + 7}`, 4.5);
      })
      .join('');
    mouth = `<ellipse cx="100" cy="${m + 3}" rx="4.5" ry="5.5" fill="${O}"/>`;
  } else if (mood === 'sad') {
    eyes = [-1, 1]
      .map((s) => {
        const x = 100 + s * dx;
        return `<ellipse cx="${x}" cy="${y + 2}" rx="7" ry="7" fill="${O}"/>${line(`M${x - 9} ${y - 5 - s * 3} L${x + 9} ${y - 5 + s * 3}`, 4)}`;
      })
      .join('');
    extra = `<path d="M${100 + dx + 4} ${y + 10} Q${100 + dx + 9} ${y + 19} ${100 + dx + 4} ${y + 22} Q${100 + dx - 1} ${y + 19} ${100 + dx + 4} ${y + 10}Z" fill="#7cc6fe" stroke="${O}" stroke-width="2"/>`;
    mouth = line(`M92 ${m + 6} Q100 ${m - 2} 108 ${m + 6}`);
  } else {
    eyes = f.glow ? eyesGlow(f) : eyesNormal(f);
    if (mood === 'attack' || f.brows) {
      extra = [-1, 1].map((s) => line(`M${100 + s * (dx + 10)} ${y - 16} L${100 + s * (dx - 8)} ${y - 10}`, 4)).join('');
    }
    const kind: MouthKind = mood === 'attack' && f.mouth === 'smile' ? 'fang' : mood === 'attack' && f.mouth === 'w' ? 'fangs' : f.mouth;
    const tri = (pts: string) => `<path d="${pts}" fill="#fff" stroke="${O}" stroke-width="2" stroke-linejoin="round"/>`;
    if (kind === 'smile') mouth = line(`M93 ${m} Q100 ${m + 8} 107 ${m}`);
    else if (kind === 'w') mouth = line(`M93 ${m} Q96.5 ${m + 5} 100 ${m} Q103.5 ${m + 5} 107 ${m}`, 3.5);
    else if (kind === 'fang') mouth = line(`M90 ${m} Q100 ${m + 9} 110 ${m}`) + tri(`M95 ${m + 3} L98 ${m + 10} L102 ${m + 4}Z`);
    else if (kind === 'fangs') mouth = line(`M90 ${m} Q100 ${m + 7} 110 ${m}`) + tri(`M93 ${m + 2} L96 ${m + 8} L99 ${m + 3}Z M101 ${m + 3} L104 ${m + 8} L107 ${m + 2}Z`);
    else mouth = line(`M80 ${m} Q100 ${m + 12} 120 ${m}`) + tri(`M90 ${m + 3} L93 ${m + 11} L97 ${m + 5}Z M103 ${m + 5} L107 ${m + 11} L110 ${m + 3}Z`);
  }
  const cheeks = [-1, 1].map((s) => `<ellipse cx="${100 + s * f.cheekDx}" cy="${f.cheekY}" rx="7" ry="4" fill="#ff8fa3" opacity=".7"/>`).join('');
  return cheeks + eyes + mouth + extra;
}

function crown([x, y, rot]: [number, number, number]): string {
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M-18 8 L-20 -12 L-9 -2 L0 -16 L9 -2 L20 -12 L18 8Z" fill="#ffd24d" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="0" cy="1" r="3" fill="#ff5f8f"/></g>`;
}

/** Fertiges SVG eines Monsters. */
export function monsterSvg(id: MonsterId, mood: Mood = 'idle', opts: { boss?: boolean } = {}): string {
  const a = ART[id] ?? ART.blubb;
  return `<svg viewBox="10 22 180 170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="100" cy="178" rx="54" ry="8" fill="rgba(80,40,10,.18)"/>
${a.back}${a.body}${face(a.face, mood)}${opts.boss ? crown(a.crown) : ''}</svg>`;
}
