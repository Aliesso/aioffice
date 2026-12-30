import * as THREE from 'three';

export const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);

export function texture(url, { srgb = false, repeat = true, flipY = true } = {}) {
  const t = loader.load(url);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = flipY;
  t.anisotropy = 8;
  return t;
}

/** ambientCG faktura dəsti. UV-lər metrlədir (bax: worldUV), `size` bir təkrarın eni, metrlə. */
function pbr(name, size, params = {}) {
  const maps = { map: ['color', true], normalMap: ['normal'], roughnessMap: ['rough'] };
  const m = new THREE.MeshStandardMaterial(params);
  for (const [k, [file, srgb]] of Object.entries(maps)) {
    m[k] = texture(`/assets/textures/${name}/${file}.webp`, { srgb });
    m[k].repeat.set(1 / size, 1 / size);
  }
  return m;
}

const flat = (m, k) => { m.normalScale.setScalar(k); return m; };
const std = p => new THREE.MeshStandardMaterial(p);
export const M = {
  floor: pbr('WoodFloor051', 2.6, { color: 0xe6ded4, roughness: .8 }),
  plaster: pbr('Plaster001', 3, { color: 0xffffff }),
  concrete: pbr('Concrete034', 3.2, { color: 0xd2d0cc }),
  ceiling: flat(pbr('OfficeCeiling001', 3.6, { color: 0xffffff, roughness: 1 }), .3),
  wood: pbr('Wood049', 1.4, { color: 0xffe9d2, roughness: .85 }),
  rug: pbr('Carpet016', 1.2, { color: 0xb9c0bd }),
  carpet: flat(pbr('Fabric030', 1.1, { color: 0xc4d0d2 }), .35),
  chairFabric: pbr('Fabric030', .5, { color: 0x9aa3a6 }),
  mesh: pbr('Fabric061', .22, { color: 0x5b6163 }),
  leather: pbr('Leather026', .6, {}),
  black: std({ color: 0x191b1c, roughness: .5 }),
  darkMetal: std({ color: 0x2a2d2f, metalness: .85, roughness: .42 }),
  steel: std({ color: 0xc4c7c8, metalness: 1, roughness: .28 }),
  white: std({ color: 0xf0efeb, roughness: .55 }),
  key: std({ color: 0x33383a, roughness: .7 }),
  ceramic: new THREE.MeshPhysicalMaterial({ color: 0xf2efe8, roughness: .25, clearcoat: .6 }),
  brass: std({ color: 0xb98d4f, metalness: 1, roughness: .35 }),
  green: std({ color: 0x27504a, roughness: .6 }),
  lamp: std({ color: 0xffffff, emissive: 0xfff0dc, emissiveIntensity: 5 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xdfeceb, transparent: true, opacity: .1, roughness: .03, envMapIntensity: .7, depthWrite: false }),
  paper: std({ color: 0xfaf9f5, roughness: .9 }),
};

/** UV-ni dünya ölçüsündən (metr) hesablayır ki, faktura hər ölçülü səthdə eyni miqyasda qalsın. */
export function worldUV(geo, { turn = false, offset = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 3; k++) { nx += n.getX(i + k); ny += n.getY(i + k); nz += n.getZ(i + k); }
    nx = Math.abs(nx); ny = Math.abs(ny); nz = Math.abs(nz);
    for (let k = i; k < i + 3; k++) {
      let u, v;
      if (ny >= nx && ny >= nz) { u = p.getX(k); v = -p.getZ(k); }
      else if (nx > nz) { u = p.getZ(k); v = p.getY(k); }
      else { u = p.getX(k); v = p.getY(k); }
      uv[k * 2] = (turn ? v : u) + offset; uv[k * 2 + 1] = (turn ? u : v) + offset;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
