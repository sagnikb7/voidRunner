'use strict';

const theme = document.querySelector('#theme');
const systemTheme = matchMedia('(prefers-color-scheme: light)');
let preferredTheme;
try {
  preferredTheme = localStorage.getItem('vr_guide_theme');
} catch {
  // The guide also works when storage is unavailable.
}

function updateTheme() {
  const mode = preferredTheme ?? (systemTheme.matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = mode;
  theme.textContent = mode === 'light' ? 'Dark theme' : 'Light theme';
}

updateTheme();
theme.hidden = false;
theme.addEventListener('click', () => {
  preferredTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try {
    localStorage.setItem('vr_guide_theme', preferredTheme);
  } catch {
    // The current page still keeps the selected theme.
  }
  updateTheme();
});
systemTheme.addEventListener('change', updateTheme);

function polygon(ctx, points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function backdrop(ctx, top, horizon, bottom) {
  const gradient = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height);
  gradient.addColorStop(0, top);
  gradient.addColorStop(.67, horizon);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function label(ctx, text, x, y) {
  ctx.font = '600 23px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width;
  ctx.fillStyle = '#13232d';
  ctx.fillRect(x - width / 2 - 10, y - 17, width + 20, 34);
  ctx.fillStyle = '#e0f3ee';
  ctx.fillText(text, x, y);
}

const terrainCaptions = {
  regions: 'The colors show three broad zones. Their irregular edges create a gradual change from basin to hills to ridges.',
  relief: 'The same zones now control height. The basin stays low while the ridge zone keeps taller, sharper features.',
  departure: 'The highlighted pad and corridor soften the terrain near arrival. Height blends back in at the edge of the clearing.',
  tiles: 'The final triangle mesh is organized into tiles. Neighbors sample the same heights along their shared edges.',
};

function drawTerrain(ctx, stage) {
  backdrop(ctx, '#14242d', '#263a43', '#192931');
  const size = 24;
  const palette = [[193, 162, 126], [137, 158, 147], [123, 146, 168]];
  const point = (x, z) => {
    const band = x / size + Math.sin(z * .23) * .07;
    const region = band < .35 ? 0 : band < .69 ? 1 : 2;
    const clearing = Math.hypot(x - 10, z - 20) < 4 || (z < 20 && z > 6 && Math.abs(x - 10) < 2.6);
    const lowland = 6 + Math.sin(x * .8 + z * .47) * 3;
    const hills = 18 + Math.sin(x * .55 + z * .27) * 11 + Math.cos(z * .42) * 8;
    const ridge = 27 + (1 - Math.abs(Math.sin(x * .66 + z * .23))) ** 3 * 77 + Math.cos(z * .34) * 9;
    const blend = Math.min(1, Math.max(0, (band - .27) / .49));
    const slope = blend < .5 ? lowland + (hills - lowland) * blend * 2 : hills + (ridge - hills) * (blend - .5) * 2;
    const corridorEdge = Math.min(Math.hypot(x - 10, z - 20) - 3, Math.max(Math.abs(x - 10) - 1.8, 6 - z, z - 20));
    const clearingBlend = Math.max(0, Math.min(1, corridorEdge / 2.4));
    const height = stage === 'regions' ? 0 : stage === 'relief' ? slope : 4 + (slope - 4) * clearingBlend;
    return { xy: [400 + (x - z) * 14, 86 + (x + z) * 5.1 - height], region, height, clearing };
  };
  const grid = Array.from({length: size + 1}, (_, z) => Array.from({length: size + 1}, (_, x) => point(x, z)));
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const a = grid[z][x], b = grid[z][x + 1], c = grid[z + 1][x], d = grid[z + 1][x + 1];
      const tint = stage === 'departure' && a.clearing ? [139, 220, 196] : palette[a.region];
      const shade = .76 + Math.sin(x * 9 + z * 7) * .05 + a.height * .0021;
      const color = brightness => 'rgb(' + tint.map(channel => Math.round(channel * brightness)).join(' ') + ')';
      const mesh = stage === 'tiles' ? '#263a4480' : null;
      polygon(ctx, [a.xy, b.xy, c.xy], color(shade), mesh);
      polygon(ctx, [b.xy, d.xy, c.xy], color(shade + (c.height - b.height) * .009), mesh);
    }
  }
  if (stage === 'tiles') {
    for (let tile = 0; tile <= size; tile += 8) {
      for (const points of [grid[tile], grid.map(row => row[tile])]) {
        ctx.beginPath();
        ctx.moveTo(...points[0].xy);
        for (const p of points.slice(1)) ctx.lineTo(...p.xy);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#e0f3eec2';
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }
  if (stage === 'regions') {
    label(ctx, 'Plain', 207, 185);
    label(ctx, 'Hills', 404, 213);
    label(ctx, 'Ridge', 600, 184);
  }
  if (stage === 'departure') label(ctx, 'Departure pad', 291, 292);
}

const rockProfiles = {
  desert: {width: 1.05, height: .89, ground: '#785b4b', faces: ['#c39472', '#a56e51', '#794d39'], caption: 'Desert · Mid-height, wind-worn silhouettes suggest hoodoos.'},
  ice: {width: .71, height: 1.47, ground: '#506675', faces: ['#c3e0ec', '#88b0c8', '#537c99'], caption: 'Ice · Narrower, taller rocks evoke fractured glacial spires.'},
  volcanic: {width: 1.27, height: 1.13, ground: '#554946', faces: ['#a49183', '#76635a', '#50443e'], caption: 'Volcanic · Broad, weighty shapes suggest basalt monoliths.'},
  mineral: {width: .82, height: 1.24, ground: '#666070', faces: ['#d0bac6', '#a38caa', '#756687'], caption: 'Mineral · Taller, narrow outcrops give the landscape a crystalline silhouette.'},
  canyon: {width: 1.38, height: .63, ground: '#7c5043', faces: ['#d6a082', '#a76450', '#76483e'], caption: 'Canyon · Wide, low rocks read as displaced slabs.'},
  tundra: {width: 1.1, height: .57, ground: '#57665d', faces: ['#a6b3a1', '#788c80', '#53675e'], caption: 'Tundra · Low, broad erratics sit close to the ground.'},
};

function drawRocks(ctx, family) {
  const profile = rockProfiles[family];
  backdrop(ctx, '#172630', '#2c3d44', profile.ground);
  polygon(ctx, [[0, 236], [126, 223], [245, 231], [405, 211], [625, 224], [800, 210], [800, 340], [0, 340]], profile.ground);
  for (const [x, y, size, lean] of [[150, 273, .69, -.25], [380, 277, 1, .09], [630, 267, .79, .24]]) {
    const w = size * profile.width * 83;
    const h = size * profile.height * 129;
    const base = [x, y];
    const footLeft = [x - w * .76, y - h * .12];
    const shoulderLeft = [x - w, y - h * .52];
    const crownLeft = [x - w * (.55 - lean), y - h * .89];
    const crownRight = [x + w * (.31 + lean), y - h];
    const shoulderRight = [x + w, y - h * .57];
    const footRight = [x + w * .63, y - h * .12];
    const center = [x + w * lean, y - h * .52];
    const [light, mid, dark] = profile.faces;
    ellipse(ctx, x + 16, y + 2, w * 1.07, 12, '#131b246d');
    polygon(ctx, [shoulderLeft, crownLeft, crownRight, center], light);
    polygon(ctx, [center, crownRight, shoulderRight, footRight, base], dark);
    polygon(ctx, [footLeft, shoulderLeft, center, base], mid);
  }
}

const moods = {
  dawn: {top: '#283b66', horizon: '#e5ab9d', ground: '#3b3e55', sun: [.21, .57, '#ffe4bd'], star: .21, caption: 'Dawn · A low, warm sun breaks into a cooler blue sky.'},
  daylight: {top: '#28679c', horizon: '#c2d7dc', ground: '#3f5560', sun: [.68, .2, '#fff8d8'], star: 0, caption: 'Daylight · A higher sun gives strong light and the stars disappear.'},
  golden: {top: '#3c5377', horizon: '#f1bd86', ground: '#4d414e', sun: [.31, .48, '#ffe4aa'], star: .04, caption: 'Golden hour · A low sun warms the air while cooler fill helps preserve shape in the shadows.'},
  twilight: {top: '#1a2546', horizon: '#b081a1', ground: '#332f4a', sun: null, star: .55, caption: 'Twilight · The sun sits below the horizon and stars start to stand out.'},
  night: {top: '#071120', horizon: '#465b75', ground: '#222e49', sun: null, star: .9, caption: 'Night · Stars are strong and cool planetlight gives nearby slopes definition.'},
};

function scatterStars(ctx, strength) {
  for (let i = 1; i <= 95; i++) {
    const x = ((i * 313) % 991) / 991 * ctx.canvas.width;
    const y = ((i * 179) % 977) / 977 * 175;
    const size = .45 + (i % 5) * .28;
    ellipse(ctx, x, y, size, size, 'rgba(233,238,255,' + strength * (1 - y / 225) + ')');
  }
}

function drawSky(ctx, key) {
  const mood = moods[key];
  backdrop(ctx, mood.top, mood.horizon, mood.ground);
  scatterStars(ctx, mood.star);
  if (mood.sun) {
    const [px, py, color] = mood.sun;
    const x = px * 800, y = py * 340;
    const glow = ctx.createRadialGradient(x, y, 3, x, y, 97);
    glow.addColorStop(0, color);
    glow.addColorStop(.27, color + '64');
    glow.addColorStop(1, color + '00');
    ellipse(ctx, x, y, 97, 97, glow);
    ellipse(ctx, x, y, 11, 11, color);
  }
  for (let band = 0; band < 3; band++) {
    const points = Array.from({length: 37}, (_, i) => {
      const x = i * 24;
      const y = 220 + band * 37 - Math.abs(Math.sin(i * .43 + band * 2.1) * (31 + band * 9) + Math.cos(i * 1.66) * 10);
      return [x, y];
    });
    const tint = ctx.createLinearGradient(0, 174 + band * 35, 0, 340);
    tint.addColorStop(0, band === 0 ? mood.horizon : mood.ground);
    tint.addColorStop(1, mood.top);
    polygon(ctx, [...points, [864, 340], [0, 340]], tint);
    if (band > 0) {
      for (let i = 0; i < points.length - 2; i += 3) {
        const a = points[i], b = points[i + 1], c = points[i + 2];
        polygon(ctx, [a, b, c, [b[0] + 19, b[1] + 39]], band === 2 ? '#d5d9f019' : '#d5d9f010');
      }
    }
  }
}

function drawRing(ctx, x, y, radius, front) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.28);
  for (const [scale, weight, color] of [[1.33, 7, '#b5ac9d8a'], [1.54, 14, '#d5bea78f'], [1.77, 6, '#dbc6b89c']]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * scale, radius * scale * .28, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
    ctx.lineWidth = weight;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlanet(ctx, elevation, rings) {
  backdrop(ctx, '#17243b', '#af8d88', '#383849');
  scatterStars(ctx, .21);
  const x = 454, y = 220 - elevation * 1.23, radius = 67;
  ellipse(ctx, 194, 95, 18, 18, '#a1a1ad');
  ellipse(ctx, 188, 92, 4, 3, '#6d7188');
  ellipse(ctx, 199, 101, 5, 3, '#7f8294');
  if (rings) drawRing(ctx, x, y, radius, false);
  ellipse(ctx, x, y, radius + 2, radius + 2, '#b9e5e267');
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#b8a18a';
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  for (let band = 0; band < 13; band++) {
    const row = y - radius + band * 11;
    ctx.beginPath();
    ctx.moveTo(x - radius, row - 8);
    ctx.quadraticCurveTo(x + 12, row + 20, x + radius, row - 9);
    ctx.lineWidth = band % 3 === 0 ? 7 : 2;
    ctx.strokeStyle = band % 2 === 0 ? '#d1c1ad' : '#876e73';
    ctx.stroke();
  }
  ellipse(ctx, x - 24, y + 16, 13, 4, '#845f65');
  const shadow = ctx.createLinearGradient(x - 62, y - 35, x + 63, y + 33);
  shadow.addColorStop(0, '#28354b00');
  shadow.addColorStop(.45, '#28354b15');
  shadow.addColorStop(1, '#171f36f0');
  ctx.fillStyle = shadow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
  if (rings) drawRing(ctx, x, y, radius, true);
  const haze = ctx.createLinearGradient(0, 83, 0, 299);
  haze.addColorStop(0, '#b4989400');
  haze.addColorStop(1, '#b49894d9');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 83, 800, 216);
  polygon(ctx, [[0, 303], [82, 285], [143, 297], [251, 282], [328, 299], [435, 306], [526, 283], [640, 302], [741, 287], [800, 295], [800, 360], [0, 360]], '#313340');
  polygon(ctx, [[0, 331], [187, 316], [278, 328], [415, 305], [571, 326], [674, 315], [800, 329], [800, 360], [0, 360]], '#242a38');
}

function connectChoices(studyId, draw, getCaption) {
  const study = document.getElementById(studyId);
  const canvas = study.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const caption = study.querySelector('figcaption');
  const buttons = Array.from(study.querySelectorAll('button'));
  if (!ctx) {
    study.querySelector('.choices').hidden = true;
    canvas.hidden = true;
    return;
  }
  function select(active) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button === active));
    draw(ctx, active.dataset.value);
    caption.textContent = getCaption(active.dataset.value);
  }
  for (const button of buttons) button.addEventListener('click', () => select(button));
  select(buttons.find(button => button.getAttribute('aria-pressed') === 'true'));
}

connectChoices('terrain-study', drawTerrain, stage => terrainCaptions[stage]);
connectChoices('rock-study', drawRocks, family => rockProfiles[family].caption);
connectChoices('sky-study', drawSky, mood => moods[mood].caption);

// Snapshots of the color inputs for the three world codes shown in the guide.
const worldPalettes = {
  opal: {
    code: '00000005',
    conditions: 'Mineral · Golden hour · High cloud · Polar blue',
    terrain: [['Salt basin', '#c4bbad'], ['Mineral badlands', '#a48f9d'], ['Weathered highland', '#82798e']],
    sky: ['#37557a', '#8a8993', '#b5ab97', '#d0af94'],
    keyLight: ['Sun', '#ffcb8f'],
    bands: ['#73899a', '#99a4a8'],
  },
  pale: {
    code: '00000008',
    conditions: 'Tundra · Daylight · Clear · Cobalt veil',
    terrain: [['Lichen moor', '#778778'], ['Slate highland', '#586968'], ['Granite crag', '#98a6a2']],
    sky: ['#26578d', '#6697ba', '#a3bacb', '#9fb2b4'],
    keyLight: ['Sun', '#fff4de'],
    bands: ['#73899a', '#9e9da7'],
  },
  scoria: {
    code: '00000003',
    conditions: 'Volcanic · Night · Hazy · Polar blue',
    terrain: [['Caldera floor', '#82726a'], ['Basalt terrace', '#685954'], ['Volcanic ridge', '#9d6950']],
    sky: ['#040b19', '#14253c', '#2a3f58', '#60616e'],
    keyLight: ['Planetlight', '#9ec2ef'],
    bands: ['#73899a', '#99a4a8'],
  },
};

const paletteStudy = document.getElementById('palette-study');
const paletteButtons = [...paletteStudy.querySelectorAll('button')];
const paletteContext = paletteStudy.querySelector('.palette-context');
const terrainSwatches = document.getElementById('terrain-swatches');
const skySwatches = document.getElementById('sky-swatches');
const bodySwatches = document.getElementById('body-swatches');

function showSwatches(list, colors) {
  list.replaceChildren(...colors.map(([name, hex]) => {
    const item = document.createElement('li');
    const chip = document.createElement('span');
    chip.className = 'swatch-chip';
    chip.style.backgroundColor = hex;
    chip.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'swatch-label';
    label.textContent = name;
    const value = document.createElement('code');
    value.className = 'swatch-value';
    value.textContent = hex.toUpperCase();
    item.append(chip, label, value);
    return item;
  }));
}

function showPalette(active) {
  const { code, conditions, terrain, sky, keyLight, bands } = worldPalettes[active.dataset.value];
  for (const button of paletteButtons) button.setAttribute('aria-pressed', String(button === active));
  const codeLabel = document.createElement('code');
  codeLabel.textContent = code;
  paletteContext.replaceChildren(codeLabel, ' · ' + conditions);
  showSwatches(terrainSwatches, terrain);
  const skyLabels = ['Overhead', 'Middle sky', 'Horizon', 'Below horizon'];
  showSwatches(skySwatches, [...sky.map((hex, index) => [skyLabels[index], hex]), keyLight]);
  showSwatches(bodySwatches, [
    ['Giant base', bands[0]], ['Giant accent', bands[1]], ['Giant limb', '#9acbdc'],
    ['Ring dust', '#bfb7af'], ['Moon base', '#74768a'], ['Moon highlight', '#d0bdac'],
  ]);
}

for (const button of paletteButtons) button.addEventListener('click', () => showPalette(button));
showPalette(paletteButtons[0]);
paletteStudy.hidden = false;

const planetStudy = document.getElementById('planet-study');
const elevation = document.getElementById('elevation');
const rings = document.getElementById('rings');
const planetCanvas = planetStudy.querySelector('canvas');
const planetCtx = planetCanvas.getContext('2d');
const planetCaption = planetStudy.querySelector('figcaption');

function updatePlanet() {
  const value = Number(elevation.value);
  drawPlanet(planetCtx, value, rings.checked);
  elevation.setAttribute('aria-valuetext', value > 58 ? 'High' : value > 30 ? 'Mid sky' : 'Low');
  const caption = value > 58 ? 'High above the horizon · The bands are easier to pick out.'
    : value > 30 ? 'Mid sky · The haze begins to soften the contrast.'
    : 'Near the horizon · More haze washes the giant toward the background color.';
  const message = caption + (rings.checked ? ' Rings visible.' : ' Ringless silhouette.');
  if (planetCaption.textContent !== message) planetCaption.textContent = message;
}

if (planetCtx) {
  elevation.addEventListener('input', updatePlanet);
  rings.addEventListener('change', updatePlanet);
  updatePlanet();
} else {
  planetStudy.querySelector('.planet-controls').hidden = true;
  planetCanvas.hidden = true;
}

const navLinks = Array.from(document.querySelectorAll('.contents a'));
const sections = navLinks.map(link => document.querySelector(link.hash));
function updateContents() {
  const active = sections.findLastIndex(section => section.getBoundingClientRect().top < innerHeight * .35);
  navLinks.forEach((link, index) => {
    if (index === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', updateContents, {passive: true});
window.addEventListener('resize', updateContents);
updateContents();
