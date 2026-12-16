// What makes the two towns look used, on top of plain three.js materials: the sun's shadow over the whole town, stained and
// peeling walls, window glass that mirrors the sky, roads without a visible repeat, and paint that has worn away.
// Everything works from the place in the world, so it needs no extra corners and no extra draw calls.
import * as THREE from 'three';

// add something to a material. name keeps the finished programs of different additions apart
function add(mat, name, uniforms, change) {
  const was = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat)();
  mat.onBeforeCompile = (sh, renderer) => { was.call(mat, sh, renderer); Object.assign(sh.uniforms, uniforms); change(sh); };
  mat.customProgramCacheKey = () => key + '|' + name; mat.needsUpdate = true; return mat;
}
const PLACE = `
#ifndef AT_WORLD
#define AT_WORLD
vec3 atWorld(vec3 v) { return transpose(mat3(viewMatrix)) * (v - viewMatrix[3].xyz); }
#endif
`;
const after = (sh, chunk, code) => { sh.fragmentShader = sh.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`); };

// ---------- the sun over the whole town ----------
// The moving shadow box only reaches a few metres round your car. This picture is drawn once, when the town has been built,
// from everything that stands still. Near the car the sharp one is used, further away (and on Low everywhere) this one.
const shade = { townMap: { value: null }, townMat: { value: new THREE.Matrix4() }, townOn: { value: 0 }, townPx: { value: 1 / 2048 } };
const SUN = PLACE + `
uniform highp sampler2DShadow townMap; uniform mat4 townMat; uniform float townOn, townPx;
float townSun(vec3 n, vec3 v) {
  if (townOn < 0.5) return 1.0;
  float near = 0.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec2 q = abs(vDirectionalShadowCoord[0].xy / vDirectionalShadowCoord[0].w - 0.5);
    if (receiveShadow) near = 1.0 - smoothstep(0.4, 0.48, max(q.x, q.y));
    if (near > 0.999) return 1.0;
  #endif
  vec3 c = (townMat * vec4(atWorld(v) + transpose(mat3(viewMatrix)) * n * 0.8, 1.0)).xyz;
  if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
  float s = texture(townMap, vec3(c.xy + vec2(0.4, 1.1) * townPx, c.z)) + texture(townMap, vec3(c.xy + vec2(-1.1, 0.4) * townPx, c.z)) + texture(townMap, vec3(c.xy + vec2(-0.4, -1.1) * townPx, c.z)) + texture(townMap, vec3(c.xy + vec2(1.1, -0.4) * townPx, c.z));
  return mix(s * 0.25, 1.0, near);
}
`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= townSun( geometryNormal, geometryPosition );');
export function sunlit(root) {
  root.traverse(o => { for (const m of [].concat(o.material || [])) if ((m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.userData.sunlit) { m.userData.sunlit = true; add(m, 'sun', shade, sh => { after(sh, 'shadowmap_pars_fragment', SUN); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS); }); } });
}
export function noShade() { shade.townOn.value = 0; }
let target = null;
export function bakeShade(renderer, root, sunDir, X, Z, size) {
  if (!target) { const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; target = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: d, generateMipmaps: false }); }
  const cam = new THREE.OrthographicCamera(), v = new THREE.Vector3(), b = new THREE.Box3(); cam.position.copy(sunDir).multiplyScalar(1600); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  for (const x of [-X, X]) for (const z of [-Z, Z]) for (const y of [-10, 110]) b.expandByPoint(v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse));
  Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(1, -b.max.z - 260), far: -b.min.z + 40 }); cam.updateProjectionMatrix(); cam.layers.set(5);
  const plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), cut = new Map(), swapped = [];
  const look = o => { if (o.userData.moves) return; if (o.isMesh && o.castShadow && o.visible) { const m = [].concat(o.material)[0]; let s = plain; if (m.alphaTest && m.map) { s = cut.get(m.map); if (!s) cut.set(m.map, s = new THREE.MeshBasicMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide, colorWrite: false })); } swapped.push([o, o.material]); o.material = s; o.layers.enable(5); } o.children.forEach(look); };
  look(root); const old = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(root, cam); renderer.setRenderTarget(old);
  for (const [o, m] of swapped) { o.material = m; o.layers.disable(5); } plain.dispose(); for (const m of cut.values()) m.dispose();
  shade.townMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); shade.townMap.value = target.depthTexture; shade.townPx.value = 1 / size; shade.townOn.value = 1;
}

// ---------- walls ----------
// pic: a photo surface, size: how many units one picture covers, mean: its average colour (linear), so the paint keeps its tone.
// strength: how much of the photo shows; dirt: splashes near the ground and streaks from the rain; dust: the colour of it
export function walled(mat, pic, { size = 46, mean = [0.62, 0.6, 0.565], strength = 0.8, dirt = 1, bump = 0.8, dust = [0.3, 0.22, 0.14], lite = false } = {}) {
  const u = { wallMap: { value: pic.map }, wallNor: { value: pic.normalMap }, wallMean: { value: new THREE.Vector3(...mean) }, wallSet: { value: new THREE.Vector4(1 / size, strength, dirt, bump) }, wallDust: { value: new THREE.Vector3(...dust) } };
  return add(mat, 'wall' + (lite ? 'Lite' : ''), u, sh => {          // lite, for phones: without the small bumps
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PLACE + 'uniform sampler2D wallMap, wallNor; uniform vec3 wallMean, wallDust; uniform vec4 wallSet;');
    after(sh, 'color_fragment', `
      vec3 wP = atWorld(-vViewPosition), wD = dFdx(wP), wE = dFdy(wP), wN = abs(transpose(mat3(viewMatrix)) * normalize(vNormal)); int wI = wN.y > 0.7 ? 1 : wN.x > wN.z ? 0 : 2;
      vec2 wU = wI == 1 ? wP.xz : wI == 0 ? wP.zy : wP.xy, wX = wI == 1 ? wD.xz : wI == 0 ? wD.zy : wD.xy, wY = wI == 1 ? wE.xz : wI == 0 ? wE.zy : wE.xy; float wS = wallSet.x, wUp = wI == 1 ? 0.0 : 1.0, wG = 0.0;
      #ifdef USE_BUMPMAP
        wG = 1.0 - smoothstep(0.2, 0.3, texture2D(bumpMap, vBumpMapUv).r);
      #endif
      vec3 wT = textureGrad(wallMap, wU * wS, wX * wS, wY * wS).rgb / wallMean; float wL = textureGrad(wallMap, wU.yx * 0.0043 + 0.31, wX.yx * 0.0043, wY.yx * 0.0043).g / wallMean.g, wR = textureGrad(wallMap, wU * vec2(0.019, 0.0011) + 0.13, wX * vec2(0.019, 0.0011), wY * vec2(0.019, 0.0011)).g / wallMean.g;
      float wK = 1.0 - wG; diffuseColor.rgb *= mix(vec3(1.0), clamp(wT, 0.25, 1.5), wallSet.y * wK * (0.3 + 0.7 * smoothstep(0.98, 0.66, wL)));
      diffuseColor.rgb *= 1.0 - wallSet.z * wK * (0.3 * wUp * smoothstep(0.95, 0.55, wR) + 0.16 * smoothstep(1.05, 0.7, wL));
      float wF = wallSet.z * wUp * (1.0 - smoothstep(0.0, 8.0 + 9.0 * wT.g, max(wP.y, 0.0))) * step(-0.5, wP.y); diffuseColor.rgb = mix(diffuseColor.rgb, wallDust * (0.5 + 0.5 * diffuseColor.g), wF * 0.62);
      diffuseColor.rgb = mix(diffuseColor.rgb, wallDust * 1.3, wallSet.z * (1.0 - wUp) * 0.3 * smoothstep(0.75, 1.1, wL));`);
    after(sh, 'roughnessmap_fragment', 'roughnessFactor = mix(roughnessFactor, 0.05, wG);');
    if (!lite) after(sh, 'normal_fragment_maps', `
      vec3 wB = (textureGrad(wallNor, wU * wS, wX * wS, wY * wS).xyz * 2.0 - 1.0) * wallSet.w * wK; vec3 wO = wI == 1 ? vec3(wB.x, 0.0, wB.y) : wI == 0 ? vec3(0.0, wB.y, wB.x) : vec3(wB.xy, 0.0);
      normal = normalize(mix(normal, normalize(vNormal), wG * 0.8) + mat3(viewMatrix) * wO);`);
    // glass mirrors more than paint does
    after(sh, 'lights_physical_fragment', 'material.specularColor = mix(material.specularColor, vec3(0.2), wG); material.specularColorBlended = mix(material.specularColorBlended, vec3(0.2), wG);');
  });
}

// ---------- roads and footpaths ----------
// The same photo is laid over itself larger and turned, and once very large for light and dark areas, so no repeat shows.
export function grounded(mat, { mean, dust = [0.3, 0.24, 0.17], dusty = 0.3, blend = 0.5, fine = 0.4 }) {
  return add(mat, 'ground' + (fine ? 'Fine' : ''), { groundMean: { value: new THREE.Vector3(...mean) }, groundDust: { value: new THREE.Vector4(...dust, dusty) }, groundMix: { value: blend }, groundFine: { value: fine } }, sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 groundMean; uniform vec4 groundDust; uniform float groundMix, groundFine;');
    after(sh, 'map_fragment', `
      vec2 gU = vec2(vMapUv.x * 0.83 - vMapUv.y * 0.56, vMapUv.x * 0.56 + vMapUv.y * 0.83); vec3 g2 = texture2D(map, gU * 0.37 + 0.17).rgb / groundMean; float g3 = texture2D(map, gU.yx * 0.047 + 0.4).g / groundMean.g, g4 = texture2D(map, vMapUv * 0.019 + 0.7).g / groundMean.g;
      ${fine ? 'diffuseColor.rgb *= mix(1.0, clamp(texture2D(map, gU.yx * 4.3 + 0.2).g / groundMean.g, 0.45, 1.6), groundFine);' : ''}      // grain for when the camera is right above it
      diffuseColor.rgb *= mix(vec3(1.0), clamp(g2, 0.4, 1.7), groundMix); diffuseColor.rgb *= mix(0.7, 1.12, smoothstep(0.6, 1.4, g3));
      diffuseColor.rgb = mix(diffuseColor.rgb, groundDust.rgb * (0.7 + 0.3 * g2.g), groundDust.a * smoothstep(0.85, 1.3, g4 * 0.6 + g3 * 0.4));`);
  });
}

// ---------- road paint: gone where the tar stands up through it ----------
export function worn(mat, pic, { size, mean, keep = 0.5 }) {
  mat.transparent = true; mat.depthWrite = false;
  return add(mat, 'worn', { wornMap: { value: pic.map }, wornSet: { value: new THREE.Vector3(1 / size, mean[1], keep) } }, sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PLACE + 'uniform sampler2D wornMap; uniform vec3 wornSet;');
    after(sh, 'color_fragment', `
      vec2 oU = atWorld(-vViewPosition).xz * wornSet.x; float o1 = texture2D(wornMap, oU * 1.7).g / wornSet.y, o2 = texture2D(wornMap, oU * 0.09).g / wornSet.y;
      diffuseColor.rgb *= 0.72 + 0.28 * o1; diffuseColor.a *= clamp(wornSet.z + (o1 - 0.9) * 1.5 + (o2 - 0.9) * 0.9, 0.06, 0.94);`);
  });
}
