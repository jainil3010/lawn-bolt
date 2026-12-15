// Packs the seven Poly Haven models into public/assets/props.json + props.bin, with fewer triangles.
// Usage: node tools/photos/props.mjs <folder with the originals> <public/assets>
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';
const [src, out] = process.argv.slice(2);
await S.ready;
const chunks = [], list = {}; let size = 0;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = size; chunks.push(b); size += b.length; const pad = (4 - size % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); size += pad; } return [o, a.length]; };
function model(file, want) {
  const dir = path.join(src, 'models', file), g = JSON.parse(fs.readFileSync(path.join(dir, file + '.gltf'), 'utf8')), bin = fs.readFileSync(path.join(dir, g.buffers[0].uri));
  const read = i => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], T = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType]; if (v.byteStride && v.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error('interleaved'); const o = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0); return new T(bin.buffer.slice(o, o + a.count * n * T.BYTES_PER_ELEMENT)); };
  for (const nd of g.nodes) for (const p of nd.mesh === undefined ? [] : g.meshes[nd.mesh].primitives) {
    const w = want(nd, g.materials[p.material].name); if (!w) continue;
    let pos = read(p.attributes.POSITION), nor = read(p.attributes.NORMAL), uv = read(p.attributes.TEXCOORD_0), idx = Uint32Array.from(read(p.indices));
    const before = idx.length / 3;
    if (w.tris && w.tris < before) { const at = new Float32Array(pos.length / 3 * 5); for (let i = 0; i < pos.length / 3; i++) { at.set(nor.subarray(i * 3, i * 3 + 3), i * 5); at.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); } [idx] = S.simplifyWithAttributes(idx, pos, 3, at, 5, [0.3, 0.3, 0.3, 0.5, 0.5], null, w.tris * 3, 0.08, []); }
    const map = new Map(), P = [], N = [], U = [], I = new Uint16Array(idx.length); const s = nd.scale ? nd.scale[0] : 1;
    idx.forEach((v, k) => { if (!map.has(v)) { map.set(v, map.size); for (let c = 0; c < 3; c++) { P.push(pos[v * 3 + c] * s); N.push(nor[v * 3 + c]); } U.push(uv[v * 2], uv[v * 2 + 1]); } I[k] = map.get(v); });
    if (map.size > 65535) throw new Error('too many corners');
    list[w.name] = { look: w.look, pos: put(new Float32Array(P)), nor: put(Int8Array.from(N, v => Math.round(v * 127))), uv: put(new Float32Array(U)), idx: put(I) };
    const ax = [0, 1, 2].map(c => { let a = 1e9, b = -1e9; for (let i = c; i < P.length; i += 3) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); } return `${a.toFixed(2)}..${b.toFixed(2)}`; });
    console.log(w.name.padEnd(9), before, '->', idx.length / 3, 'triangles ', ax.join('  '));
  }
}
model('rubber_duck_toy', () => ({ name: 'duck', look: 'duck' }));
model('rubber_duck_toy', () => ({ name: 'duckSmall', look: 'duck', tris: 1500 }));
model('planter_pot_clay', () => ({ name: 'pot', look: 'pot', tris: 1300 }));
model('garden_gnome', () => ({ name: 'gnome', look: 'gnome', tris: 5000 }));
model('watering_can_metal_01', () => ({ name: 'can', look: 'can', tris: 5000 }));
model('garden_hose_wall_mounted_01', n => (n.name === 'garden_hose' ? { name: 'hose', look: 'hose', tris: 4000 } : { name: 'bracket', look: 'hose' }));
model('wooden_picnic_table', (n, m) => (m.endsWith('bottom') ? { name: 'table', look: 'table' } : { name: 'tabletop', look: 'tabletop', tris: 3000 }));
let r = 0; model('rock_moss_set_02', () => ({ name: 'rock' + r++, look: 'rocks', tris: 900 }));
fs.writeFileSync(path.join(out, 'props.bin'), Buffer.concat(chunks)); fs.writeFileSync(path.join(out, 'props.json'), JSON.stringify(list));
