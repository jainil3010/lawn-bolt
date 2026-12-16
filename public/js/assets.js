// Loads the photo surfaces, the sky picture and the garden objects (all from Poly Haven, CC0).
// Everything is fetched before the garden is built. A file that cannot be loaded is replaced
// by a plain colour (or the object is left out), so the game always starts.
import * as THREE from 'three';

const BASE = '/assets/', VER = '?v=3';                    // raise VER when a file in public/assets changes
const SURFACES = { pavers: '#8d8475', dirt: '#826950', brick: '#7a5645', lawn: '#596232', bark: '#5e553f', deck: '#8b7864', timber: '#8b7966' };
// The two towns have their own pictures. They are only fetched when one of the towns is picked: see need()
const TOWN = { tar: '#605f5d', tarpale: '#7b766e', path: '#9c9892', plaster: '#cfccc6', stone: '#b5a389', shutter: '#aaaaaa' };
const TOWNS = { mumbai: ['tar', 'path', 'plaster', 'stone', 'shutter', 'sky-coast'], ahmedabad: ['tarpale', 'path', 'plaster', 'stone', 'shutter', 'sky-dust'] };
const LOOKS = { duck: '#e8ab12', pot: '#a9583a', gnome: '#8a7a6a', can: '#8d9292', hose: '#1f6b3a', rocks: '#77736a', table: '#6e5238', tabletop: '#6e5238' };

const plainCanvas = (...colors) => { const c = document.createElement('canvas'); c.width = 4; c.height = colors.length; const g = c.getContext('2d'); colors.forEach((k, i) => { g.fillStyle = k; g.fillRect(0, i, 4, 1); }); return c; };
async function retry(job) { try { return await job(); } catch { return job(); } }
// Unpack pictures in the background where the browser can (Safari's version of this is unreliable).
const BITMAP = typeof createImageBitmap === 'function' && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
async function picture(url, spare, flip) {
  try {
    return await retry(async () => {
      if (BITMAP) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return createImageBitmap(await r.blob(), { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
      // onload, not decode(): that one waits for the screen to refresh, which crawls in a background tab
      return new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = url; });
    });
  } catch { console.warn('Could not load', url); return plainCanvas(...spare); }
}
const grab = (url, kind) => retry(async () => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r[kind](); });

export async function loadAssets({ mobile, aniso, onProgress }) {
  const tag = mobile ? '@s' : '', jobs = [], A = { surfaces: {}, looks: {}, shapes: {} };
  let done = 0; const track = p => { jobs.push(p.then(() => onProgress(++done / jobs.length))); };
  const tex = (name, spare, { srgb = false, flip = true, wrap = THREE.RepeatWrapping } = {}) => {
    const t = new THREE.Texture(); t.wrapS = t.wrapT = wrap; t.anisotropy = aniso; t.flipY = flip; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    track(picture(`${BASE}${name}${tag}.jpg${VER}`, spare, flip).then(im => { t.image = im; if (BITMAP && im instanceof ImageBitmap) t.flipY = false; t.needsUpdate = true; }));
    return t;
  };
  for (const [k, c] of Object.entries(SURFACES)) A.surfaces[k] = { map: tex(k + '-diff', [c], { srgb: true }), normalMap: tex(k + '-nor', ['#8080ff']), roughnessMap: k === 'lawn' ? null : tex(k + '-rough', ['#dddddd']) };   // grass has no shine
  for (const [k, c] of Object.entries(LOOKS)) { const arm = tex(k + '-arm', ['#ffb000'], { flip: false }); A.looks[k] = { map: tex(k + '-diff', [c], { srgb: true, flip: false }), normalMap: tex(k + '-nor', ['#8080ff'], { flip: false }), aoMap: arm, roughnessMap: arm, metalnessMap: arm }; }
  const later = {}, town = (name, set, spare, opts) => {
    const t = new THREE.Texture(plainCanvas(...spare)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (opts?.srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    (later[set] ||= []).push(() => picture(`${BASE}${name}${tag}.jpg${VER}`, spare, true).then(im => { t.dispose(); t.image = im; if (BITMAP && im instanceof ImageBitmap) t.flipY = false; t.needsUpdate = true; })); return t;
  };
  for (const [k, c] of Object.entries(TOWN)) A.surfaces[k] = { map: town(k + '-diff', k, [c], { srgb: true }), normalMap: town(k + '-nor', k, ['#8080ff']), roughnessMap: town(k + '-rough', k, ['#dddddd']) };
  A.skies = {}; for (const [k, c] of [['coast', ['#4f6fa0', '#c9d8dd', '#7c7870']], ['dust', ['#7087ab', '#e2d3bb', '#897c67']]]) { const t = A.skies[k] = town('sky-' + k, 'sky-' + k, c, { srgb: true }); t.wrapT = THREE.ClampToEdgeWrapping; t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  const got = {};
  // Resolves when everything this place needs has arrived. ready(place) tells whether that is so already
  A.need = place => Promise.all((TOWNS[place] || []).map(s => (got[s] ||= { p: Promise.all(later[s].map(f => f())).then(() => { got[s].ok = true; }) }).p));
  A.ready = place => (TOWNS[place] || []).every(s => got[s]?.ok);
  A.sky = tex('sky', ['#35506b', '#6f8aa2', '#4c5f30', '#4c5f30'], { srgb: true, wrap: THREE.ClampToEdgeWrapping }); A.sky.wrapS = THREE.RepeatWrapping;
  A.sky.mapping = THREE.EquirectangularReflectionMapping; A.sky.generateMipmaps = false; A.sky.minFilter = THREE.LinearFilter;
  track(Promise.all([grab(`${BASE}props.json${VER}`, 'json'), grab(`${BASE}props.bin${VER}`, 'arrayBuffer')]).then(([list, bin]) => {
    for (const [name, s] of Object.entries(list)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, ...s.pos), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bin, ...s.nor), v => v / 127), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, ...s.uv), 2));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, ...s.idx), 1));
      A.shapes[name] = { geo: g, look: s.look };
    }
  }).catch(e => console.warn('Garden objects left out', e)));
  await Promise.all(jobs);
  return A;
}
