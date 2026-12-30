import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { M, manager, texture, worldUV } from './materials.js';

export const ROOM = { w: 18, d: 12, h: 3.3 }; // x: ±9, z: ±6; pəncərələr z = -6 tərəfində
export const DESKS = [
  { x: -3.4, z: -2.7 }, { x: .4, z: -2.7 }, { x: 4.2, z: -2.7 },
  { x: -3.4, z: 1 }, { x: .4, z: 1 }, { x: 4.2, z: 1 },
];
export const DESK_H = .74;
export const SEAT_Z = -.62; // işçinin masanın mərkəzinə nisbətən yeri

/** Oyunçunun keçə bilmədiyi düzbucaqlılar: [x0, z0, x1, z1] */
export const colliders = [];
const block = (x, z, w, d) => colliders.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);

const shadow = m => { m.castShadow = m.receiveShadow = true; return m; };
export function box(parent, mat, w, h, d, x, y, z, { r = 0, turn = false, cast = true } = {}) {
  const g = r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
  const m = shadow(new THREE.Mesh(worldUV(g, { turn, offset: x * .37 + z * .61 }), mat));
  m.castShadow = cast;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function cyl(parent, mat, r0, r1, h, x, y, z, seg = 24) {
  const m = shadow(new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
const group = (parent, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g; };

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildOffice(scene) {
  const root = group(scene);
  shell(root);
  const desks = DESKS.map((d, i) => desk(root, d, i));
  lounge(root);
  kitchen(root);
  shelves(root);
  walls(root);
  pendants(root);
  mergeStatic(root, [...root.userData.clock, ...desks.map(d => d.screen.mesh)]);
  models(root);
  return { root, desks, hands: root.userData.clock };
}

/** Tərpənməyən mesh-ləri material üzrə birləşdirir: yüzlərlə çəkmə çağırışı əvəzinə bir neçəsi qalır. */
function mergeStatic(root, keep) {
  const sets = new Map(), kept = new Set(keep.flatMap(k => { const all = []; k.traverse(o => all.push(o)); return all; }));
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.name || kept.has(o)) return;
    const key = [o.material.uuid, o.castShadow, o.receiveShadow, !!o.userData.outside].join();
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(o);
  });
  for (const list of sets.values()) {
    const geo = mergeGeometries(list.map(o => {
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(toRoot.clone().multiply(o.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.clearGroups();
      return g;
    }));
    const m = new THREE.Mesh(geo, list[0].material);
    m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; Object.assign(m.userData, list[0].userData);
    for (const o of list) { o.removeFromParent(); o.geometry.dispose(); }
    root.add(m);
  }
}

function shell(root) {
  const { w, d, h } = ROOM;
  box(root, M.floor, w + .6, .2, d + .6, 0, -.1, 0);
  box(root, M.carpet, 11.2, .012, 7.3, .4, .006, -1.35, { cast: false });
  box(root, M.ceiling, w + .6, .3, d + .6, 0, h + .15, 0);
  box(root, M.concrete, .3, h, d + .6, -w / 2 - .15, h / 2, 0);
  box(root, M.plaster, .3, h, d + .6, w / 2 + .15, h / 2, 0);
  box(root, M.plaster, w, h, .3, 0, h / 2, d / 2 + .15);
  for (const [x, z, ww, dd] of [[-w / 2 + .01, 0, .025, d], [w / 2 - .01, 0, .025, d], [0, d / 2 - .01, w, .025]]) box(root, M.white, ww, .09, dd, x, .045, z);
  // Pəncərə divarı
  const z = -d / 2;
  box(root, M.white, w, .34, .34, 0, .17, z - .02);
  box(root, M.wood, w, .035, .42, 0, .357, z + .02);
  box(root, M.darkMetal, w, .12, .14, 0, h - .06, z);
  box(root, M.darkMetal, w, .05, .1, 0, 2.55, z);
  for (let i = 0; i <= 9; i++) box(root, M.darkMetal, .06, h - .34, .13, -w / 2 + i * 2, .34 + (h - .34) / 2, z);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h - .34), M.glass);
  glass.position.set(0, .34 + (h - .34) / 2, z); glass.name = 'glass';
  root.add(glass);
  // Yarıya qədər endirilmiş pərdələr
  const blind = new THREE.MeshStandardMaterial({ color: 0xe9e6de, roughness: .95, side: THREE.DoubleSide });
  for (const [i, drop] of [[0, .5], [1, .5], [4, .35], [7, .7], [8, .7]]) box(root, blind, 1.9, drop, .012, -w / 2 + 1 + i * 2, h - .12 - drop / 2, z + .11);
  block(0, z + .05, w, .5);
}

function desk(root, { x, z }, i) {
  const g = group(root, x, 0, z);
  box(g, M.wood, 1.7, .035, .8, 0, DESK_H - .0175, 0, { r: .008 });
  for (const s of [-1, 1]) {
    box(g, M.darkMetal, .05, .7, .05, s * .78, .36, -.32); box(g, M.darkMetal, .05, .7, .05, s * .78, .36, .32);
    box(g, M.darkMetal, .05, .04, .7, s * .78, .02, 0); box(g, M.darkMetal, .05, .04, .7, s * .78, .69, 0);
  }
  box(g, M.darkMetal, 1.5, .04, .04, 0, .685, .32);
  box(g, M.carpet, 1.5, .34, .02, 0, .5, .36, { r: .008 });
  // Siyirmə
  box(g, M.white, .4, .54, .5, -.52, .3, .04, { r: .01 });
  for (const y of [.13, .3, .47]) { box(g, M.white, .385, .155, .012, -.52, y, -.214, { r: .004 }); box(g, M.steel, .12, .01, .015, -.52, y + .05, -.226); }

  // Monitor işçinin yan tərəfindədir ki, üzü görünsün
  const mon = group(g, .5, DESK_H, .16, -.5);
  box(mon, M.black, .62, .365, .018, 0, .3, 0, { r: .008 });
  box(mon, M.darkMetal, .3, .2, .03, 0, .3, .02, { r: .012 });
  box(mon, M.steel, .045, .26, .02, 0, .15, .045); box(mon, M.steel, .24, .01, .18, 0, .005, .03, { r: .004 });
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 448;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.6, .35), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .95, roughness: .25 }));
  screen.rotation.y = Math.PI; screen.position.set(0, .3, -.0105); mon.add(screen);

  keyboard(g, 0, DESK_H, -.2);
  const mouse = box(g, M.black, .06, .03, .1, -.31, DESK_H + .014, -.2, { r: .015 });
  mouse.rotation.y = .1;
  box(g, M.leather, .24, .003, .2, -.31, DESK_H + .0015, -.2);

  // Hər masada bir az fərqli əşyalar
  const mug = group(g, i % 2 ? -.62 : -.45, DESK_H, .16, i);
  const profile = [[0, .004], [.036, .004], [.04, .01], [.041, .09], [.038, .092], [.036, .088], [.035, .014], [0, .012]].map(p => new THREE.Vector2(...p));
  mug.add(shadow(new THREE.Mesh(new THREE.LatheGeometry(profile, 32), [M.ceramic, M.green, M.black][i % 3])));
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(.036, 24), new THREE.MeshStandardMaterial({ color: 0x2c1608, roughness: .55 })); coffee.rotation.x = -Math.PI / 2; coffee.position.y = .075; mug.add(coffee);
  const handle = shadow(new THREE.Mesh(new THREE.TorusGeometry(.024, .006, 10, 20), mug.children[0].material)); handle.position.set(.05, .05, 0); mug.add(handle);
  if (i % 2 === 0) { box(g, M.green, .17, .018, .24, -.66, DESK_H + .009, -.12, { r: .004 }).rotation.y = .12; box(g, M.paper, .16, .012, .22, -.655, DESK_H + .024, -.12).rotation.y = .05; }
  else for (let k = 0; k < 3; k++) box(g, M.paper, .21, .0015, .297, -.62 + k * .012, DESK_H + .001 + k * .0016, -.12).rotation.y = .1 + k * .07;
  if (i % 3 === 1) deskLamp(g, -.72, DESK_H, .2);
  chair(g, 0, SEAT_Z - .02);
  block(x, z, 1.75, .85);
  block(x, z + SEAT_Z - .08, .66, .6);
  return { screen: { canvas, tex, mesh: screen } };
}

let keysGeo;
function keyboard(parent, x, y, z) {
  const g = group(parent, x, y, z);
  box(g, M.darkMetal, .43, .014, .135, 0, .008, 0, { r: .005 });
  keysGeo ??= new RoundedBoxGeometry(.0225, .008, .02, 2, .003);
  const keys = new THREE.InstancedMesh(keysGeo, M.key, 80), m = new THREE.Matrix4();
  for (let i = 0; i < 80; i++) keys.setMatrixAt(i, m.makeTranslation(-.1955 + (i % 16) * .0261, .018, -.05 + (i / 16 | 0) * .025));
  keys.castShadow = keys.receiveShadow = true; g.add(keys);
}

function deskLamp(parent, x, y, z) {
  const g = group(parent, x, y, z, -.6);
  cyl(g, M.black, .075, .08, .018, 0, .009, 0, 32);
  const a = cyl(g, M.brass, .007, .007, .36, 0, .18, .05, 12); a.rotation.x = .3;
  const b = cyl(g, M.brass, .007, .007, .3, 0, .41, -.01, 12); b.rotation.x = -1.1;
  const s = shadow(new THREE.Mesh(new THREE.ConeGeometry(.075, .1, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x27504a, roughness: .5, side: THREE.DoubleSide }))); s.position.set(0, .46, -.16); g.add(s);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.024, 16, 12), M.lamp); bulb.position.set(0, .435, -.16); g.add(bulb);
}

/** Ofis kreslosu: oturacağı +z istiqamətinə baxır. */
function chair(parent, x, z) {
  const g = group(parent, x, 0, z);
  for (let i = 0; i < 5; i++) {
    const leg = group(g, 0, 0, 0, i / 5 * Math.PI * 2 + .3);
    const b = box(leg, M.darkMetal, .045, .03, .29, 0, .095, .155, { r: .01 }); b.rotation.x = .12;
    for (const s of [-1, 1]) { const c = cyl(leg, M.black, .028, .028, .018, s * .014, .028, .3, 18); c.rotation.z = Math.PI / 2; }
  }
  cyl(g, M.darkMetal, .035, .04, .16, 0, .17, 0); cyl(g, M.steel, .02, .02, .2, 0, .31, 0);
  box(g, M.darkMetal, .26, .035, .28, 0, .4, 0, { r: .01 });
  // Oturacaq və söykənəcək əyilmiş səthlərdir
  const bend = (w, h, d, f) => { const geo = new RoundedBoxGeometry(w, h, d, 6, .03); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) f(p, i); geo.computeVertexNormals(); return worldUV(geo); };
  const seatGeo = new THREE.BoxGeometry(.5, .075, .48, 16, 4, 16), sp = seatGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    let px = sp.getX(i) / .25, py = sp.getY(i), pz = sp.getZ(i) / .24;
    const e = Math.min(1, Math.pow(Math.max(Math.abs(px), Math.abs(pz)), 6));
    sp.setXYZ(i, px * .25 * (1 - .04 * e * pz * pz), py * (1 - .55 * e) - (pz > .5 ? (pz - .5) * .05 : 0) + .014 * px * px, pz * .24 * (1 - .04 * e * px * px));
  }
  seatGeo.computeVertexNormals();
  const seat = shadow(new THREE.Mesh(worldUV(seatGeo), M.chairFabric)); seat.position.set(0, .45, .02); g.add(seat);
  const backGeo = new THREE.BoxGeometry(.46, .6, .028, 16, 20, 1), bp = backGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const px = bp.getX(i) / .23, py = bp.getY(i) / .3;
    bp.setXYZ(i, px * .23 * (1 - .14 * Math.pow(Math.abs(py), 5)), bp.getY(i), bp.getZ(i) + .05 * px * px - .05 * py * py + .035 * Math.exp(-Math.pow((py + .45) * 2.4, 2)));
  }
  backGeo.computeVertexNormals();
  const back = shadow(new THREE.Mesh(worldUV(backGeo), M.mesh)); back.position.set(0, .86, -.25); back.rotation.x = -.13; g.add(back);
  box(g, M.black, .06, .5, .03, 0, .64, -.265, { r: .012 }).rotation.x = -.08;
  box(g, M.darkMetal, .06, .03, .24, 0, .405, -.16, { r: .01 });
  for (const s of [-1, 1]) {
    box(g, M.darkMetal, .03, .2, .05, s * .285, .53, -.06, { r: .01 });
    box(g, M.darkMetal, .12, .025, .05, s * .24, .43, -.06, { r: .01 });
    box(g, M.black, .075, .025, .23, s * .285, .64, -.03, { r: .012 });
  }
}

function lounge(root) {
  box(root, M.rug, 2.9, .02, 4, -7.2, .01, .4, { cast: false });
  const t = group(root, -6.75, 0, .4);
  cyl(t, M.wood, .46, .46, .035, 0, .39, 0, 64); cyl(t, M.darkMetal, .03, .03, .36, 0, .19, 0); cyl(t, M.darkMetal, .24, .25, .015, 0, .025, 0, 48);
  box(t, M.green, .2, .02, .27, .12, .418, .1).rotation.y = .4; box(t, M.paper, .19, .014, .25, .12, .435, .1).rotation.y = .7;
  const bowl = [[0, .01], [.05, .01], [.12, .06], [.125, .065], [.115, .062], [.05, .02], [0, .02]].map(p => new THREE.Vector2(...p));
  const b = shadow(new THREE.Mesh(new THREE.LatheGeometry(bowl, 40), M.ceramic)); b.position.set(-.16, .407, -.1); t.add(b);
  block(-6.75, .4, .85, .85);
}

function kitchen(root) {
  const x = 8.62, z = 3.4;
  box(root, M.green, .62, .86, 3.4, x, .47, z, { r: .006 });
  box(root, M.concrete, .68, .04, 3.46, x - .01, .92, z, { r: .006 });
  for (let i = 0; i < 6; i++) { box(root, M.green, .02, .8, .545, x - .315, .48, z - 1.42 + i * .567, { r: .004 }); box(root, M.brass, .018, .012, .16, x - .338, .8, z - 1.42 + i * .567); }
  box(root, M.wood, .3, .035, 3.2, 8.84, 1.62, z); box(root, M.wood, .3, .035, 3.2, 8.84, 2.02, z);
  // Qəhvə maşını
  const m = group(root, 8.6, .94, 2.5, -Math.PI / 2);
  box(m, M.steel, .34, .1, .36, 0, .05, 0, { r: .015 }); box(m, M.darkMetal, .34, .3, .16, 0, .24, -.1, { r: .02 }); box(m, M.steel, .34, .12, .36, 0, .38, 0, { r: .02 });
  cyl(m, M.black, .035, .03, .05, 0, .3, .08); box(m, M.black, .03, .02, .15, 0, .29, .18, { r: .008 }); cyl(m, M.brass, .016, .016, .02, .1, .38, .185).rotation.x = Math.PI / 2;
  for (const [i, mat] of [M.ceramic, M.green, M.ceramic, M.black, M.ceramic, M.green, M.ceramic].entries()) cyl(root, mat, .04, .034, .09, 8.82, 1.685, 2.1 + i * .16);
  for (let i = 0; i < 8; i++) cyl(root, M.ceramic, .1, .06, .02, 8.82, 2.05 + i * .012, 2.4, 32);
  for (let i = 0; i < 4; i++) { cyl(root, M.glass, .05, .05, .16, 8.82, 2.12, 3.1 + i * .16); cyl(root, [M.wood, M.brass, M.leather, M.paper][i], .044, .044, .09, 8.82, 2.085, 3.1 + i * .16); }
  box(root, M.black, .36, .015, .52, 8.62, .944, 3.9, { r: .006 }); const tap = cyl(root, M.steel, .012, .012, .28, 8.8, 1.08, 3.9); tap.rotation.z = .1;
  block(x, z, .85, 3.55);
}

function shelves(root) {
  // Kitab rəfi şərq divarında
  const g = group(root, 8.8, 0, -2.4);
  for (const zz of [-1.2, 0, 1.2]) box(g, M.wood, .34, 2.3, .03, 0, 1.15, zz, { turn: true });
  for (let i = 0; i < 6; i++) box(g, M.wood, .34, .03, 2.42, 0, .06 + i * .445, 0);
  const cols = [0x27504a, 0xb7a488, 0x8c3f30, 0xe5e0d3, 0x39434a, 0xc79445, 0x5d7486, 0x20282b].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 }));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < 5; s++) for (const c of [-1.17, .03]) {
    if (rnd() < .2) continue;
    let zz = c + .02; const end = c + .35 + rnd() * .75;
    while (zz < end) { const t = .018 + rnd() * .03, h = .2 + rnd() * .12; box(g, cols[rnd() * cols.length | 0], .16 + rnd() * .06, h, t, .02, .075 + s * .445 + h / 2, zz + t / 2, { r: .003 }); zz += t + .001; }
  }
  block(8.75, -2.4, .55, 2.6);
}

function walls(root) {
  // Loqo: beton divarda
  const logo = canvasTexture(1024, 256, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '600 170px "Segoe UI", sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText('AiOffice', w / 2, h / 2); });
  const lm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .65), new THREE.MeshStandardMaterial({ color: 0x1c2224, alphaMap: logo, transparent: true, roughness: .5, depthWrite: false }));
  lm.position.set(-8.985, 2.35, .4); lm.rotation.y = Math.PI / 2; lm.name = 'decal'; root.add(lm);
  // Lövhə cənub divarında
  const board = canvasTexture(2048, 1024, (c, w, h) => {
    c.fillStyle = '#f8f9f8'; c.fillRect(0, 0, w, h); c.lineCap = 'round';
    c.font = '64px "Segoe Print", "Comic Sans MS", cursive'; c.fillStyle = '#23508a'; c.fillText('Bu həftə', 120, 140); c.fillText('Növbəti', 1180, 140);
    c.strokeStyle = '#23508a'; c.lineWidth = 6; c.beginPath(); c.moveTo(110, 170); c.quadraticCurveTo(250, 182, 400, 166); c.moveTo(1170, 172); c.quadraticCurveTo(1300, 160, 1460, 174); c.stroke();
    c.font = '50px "Segoe Print", "Comic Sans MS", cursive'; c.fillStyle = '#2b2f31';
    ['Planı təsdiqlə', 'Prototip', 'İstifadəçi testi', 'Büdcə'].forEach((s, i) => { c.strokeStyle = '#2b2f31'; c.lineWidth = 5; c.strokeRect(130, 240 + i * 120, 44, 44); if (i < 2) { c.strokeStyle = '#2d8a4e'; c.lineWidth = 9; c.beginPath(); c.moveTo(136, 262 + i * 120); c.lineTo(155, 284 + i * 120); c.lineTo(196, 226 + i * 120); c.stroke(); } c.fillText(s, 220, 284 + i * 120); });
    c.strokeStyle = '#b23a2e'; c.lineWidth = 7; c.strokeRect(1190, 260, 260, 130); c.strokeRect(1600, 260, 260, 130); c.strokeRect(1395, 560, 260, 130);
    c.fillStyle = '#b23a2e'; c.fillText('İdeya', 1245, 342); c.fillText('Test', 1670, 342); c.fillText('Satış', 1455, 642);
    c.beginPath(); for (const [a, b, d, e] of [[1465, 325, 1585, 325], [1720, 405, 1620, 545], [1430, 545, 1330, 405]]) { c.moveTo(a, b); c.lineTo(d, e); } c.stroke();
  });
  box(root, M.steel, 2.9, 1.5, .03, -1.6, 1.6, 5.975, { r: .006 });
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(2.82, 1.42), new THREE.MeshPhysicalMaterial({ map: board, roughness: .3, clearcoat: .4 })); bm.position.set(-1.6, 1.6, 5.955); bm.rotation.y = Math.PI; bm.receiveShadow = true; root.add(bm);
  // Giriş qapısı
  box(root, M.darkMetal, 1.16, 2.3, .06, 3.2, 1.15, 5.98); box(root, M.wood, 1.04, 2.2, .06, 3.2, 1.12, 5.95, { turn: true }); box(root, M.brass, .02, .3, .05, 2.8, 1.08, 5.9, { r: .008 });
  // Rəsmlər
  const art = (x, y, z, ry, w, h, draw) => { const g = group(root, x, y, z, ry); box(g, M.black, w, h, .03, 0, 0, 0, { r: .004 }); const p = new THREE.Mesh(new THREE.PlaneGeometry(w - .04, h - .04), new THREE.MeshStandardMaterial({ map: canvasTexture(512, Math.round(512 * h / w), draw), roughness: .8 })); p.position.z = .0165; p.receiveShadow = true; g.add(p); };
  const hills = cs => (c, w, h) => { c.fillStyle = cs[0]; c.fillRect(0, 0, w, h); c.fillStyle = cs[1]; c.beginPath(); c.arc(w * .66, h * .3, w * .13, 0, 7); c.fill(); cs.slice(2).forEach((k, i) => { c.fillStyle = k; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 8) c.lineTo(x, h * (.5 + i * .14) + Math.sin(x / w * (4 + i * 1.7) + i * 2) * h * .06); c.lineTo(w, h); c.fill(); }); };
  art(-5.6, 1.7, 5.98, Math.PI, .8, 1.1, hills(['#e9dcc3', '#c9613f', '#8fa39a', '#4f716b', '#24423f']));
  art(-6.7, 1.7, 5.98, Math.PI, .8, 1.1, hills(['#d5dcda', '#f1ead8', '#a9b8bb', '#6b848c', '#2c4048']));
  art(8.98, 1.75, .3, -Math.PI / 2, 1.3, .9, hills(['#efe3cd', '#dba04b', '#b98a63', '#7d5d49', '#3d3330']));
  // Divar saatı: vaxt həqiqidir
  const ck = group(root, 1.2, 2.35, 5.985, Math.PI);
  const rim = cyl(ck, M.black, .19, .19, .04, 0, 0, 0, 64); rim.rotation.x = Math.PI / 2;
  const face = canvasTexture(512, 512, c => { c.fillStyle = '#f6f5f0'; c.fillRect(0, 0, 512, 512); c.translate(256, 256); for (let i = 0; i < 60; i++) { c.fillStyle = '#222'; c.fillRect(i % 5 ? -2 : -5, -236, i % 5 ? 4 : 10, i % 5 ? 14 : 36); c.rotate(Math.PI / 30); } });
  const fm = new THREE.Mesh(new THREE.CircleGeometry(.178, 64), new THREE.MeshStandardMaterial({ map: face, roughness: .6 })); fm.position.z = .021; ck.add(fm);
  const hand = (len, w, z, mat) => { const p = group(ck, 0, 0, z); box(p, mat, w, len, .003, 0, len / 2 - .015, 0); return p; };
  root.userData.clock = [hand(.1, .011, .025, M.black), hand(.15, .008, .029, M.black), hand(.16, .003, .033, new THREE.MeshStandardMaterial({ color: 0xb5402e }))];
}

export function setClock([h, m, s], now = new Date()) {
  const sec = now.getSeconds(), min = now.getMinutes() + sec / 60, hr = now.getHours() + min / 60;
  h.rotation.z = -hr / 12 * Math.PI * 2; m.rotation.z = -min / 60 * Math.PI * 2; s.rotation.z = -sec / 60 * Math.PI * 2;
}

function pendants(root) {
  for (const z of [-2.75, .95]) {
    const g = group(root, .4, 2.55, z);
    box(g, M.black, 8.6, .07, .09, 0, 0, 0); box(g, M.lamp, 8.5, .008, .07, 0, -.038, 0, { cast: false });
    for (const x of [-3.8, 0, 3.8]) cyl(g, M.black, .003, .003, .72, x, .39, 0, 6);
  }
}

function models(root) {
  const loader = new GLTFLoader(manager);
  const put = (src, x, y, z, ry, height) => {
    const o = src.clone(true), b = new THREE.Box3().setFromObject(o), s = height / (b.max.y - b.min.y), g = group(root, x, y, z, ry);
    o.scale.multiplyScalar(s); o.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
    g.add(o); return g;
  };
  const prep = gltf => { gltf.scene.traverse(o => { if (o.isMesh) shadow(o); }); return gltf.scene; };
  loader.load('/assets/models/DiffuseTransmissionPlant.glb', g => {
    const s = prep(g);
    // Torpaq modeli tək başına 54 min üçbucaqdır; eyni fakturalı disk kifayətdir
    let soil = null;
    s.traverse(o => { if (o.isMesh && /dirt/i.test(o.name + o.material.name)) soil = o; });
    if (soil) {
      const b = soil.geometry.boundingBox ?? (soil.geometry.computeBoundingBox(), soil.geometry.boundingBox), disc = new THREE.CircleGeometry((b.max.x - b.min.x) / 2, 40).rotateX(-Math.PI / 2);
      disc.translate((b.min.x + b.max.x) / 2, b.min.y + (b.max.y - b.min.y) * .6, (b.min.z + b.max.z) / 2);
      soil.geometry = disc; soil.material = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 1 });
    }
    s.traverse(o => { if (o.isMesh && (o.material.alphaTest > 0 || o.material.transparent)) { o.name = 'foliage'; o.material.side = THREE.DoubleSide; } });
    for (const [x, z, ry, h] of [[-8.3, -5.1, .4, 1.5], [8.35, -5.05, 2, 1.45], [-8.3, 5.2, 3, 1.55], [5.9, 5.35, 1.2, 1.3], [-5.4, -5, 4, 1.05]]) {
      put(s, x, 0, z, ry, h); block(x, z, .6, .6);
    }
    put(s, -4.02, DESK_H, 1.2, 1, .34); put(s, 3.5, DESK_H, -2.5, 3, .3); put(s, 8.8, .06 + 5 * .445 + .015, -3.1, 2, .45);
  });
  loader.load('/assets/models/GlamVelvetSofa.glb', g => { put(prep(g), -8.25, .02, .4, Math.PI / 2, .82); block(-8.25, .4, 1.15, 2.4); });
  loader.load('/assets/models/SheenChair.glb', g => { const s = prep(g); put(s, -6.5, .02, 1.95, Math.PI + .25, .82); put(s, -6.5, .02, -1.15, -.25, .82); block(-6.5, 1.95, .7, .7); block(-6.5, -1.15, .7, .7); });
}

/** Pəncərədən görünən şəhər; ofis təxminən 20-ci mərtəbədədir. */
export function buildCity(parent) {
  const scene = group(parent);
  const base = -68, parts = [];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mats = ['Facade021A', 'Facade023A', 'Facade024A'].map(n => {
    const t = (f, srgb) => { const x = texture(`/assets/textures/${n}/${f}.webp`, { srgb }); x.repeat.set(1 / 30, 1 / 30); return x; };
    return new THREE.MeshStandardMaterial({ map: t('color', true), color: 0xffffff, normalMap: t('normal'), roughnessMap: t('rough'), metalnessMap: t('metal'), metalness: 1 });
  });
  const roof = new THREE.MeshStandardMaterial({ color: 0x8a8d8c, roughness: .95 });
  for (let i = 0; i < 150; i++) {
    const a = -Math.PI / 2 + (rnd() - .5) * 2.9, dist = 75 + Math.pow(rnd(), .8) * 620;
    const w = 20 + rnd() * 26, d = 20 + rnd() * 26, h = Math.min(30 + rnd() * 55 + (rnd() < .22 ? 60 + rnd() * 60 : 0), dist * .75);
    const x = Math.cos(a) * dist, z = Math.sin(a) * dist - 10;
    if (parts.some(p => Math.abs(p[0] - x) < (p[2] + w) / 2 + 9 && Math.abs(p[1] - z) < (p[3] + d) / 2 + 9)) continue;
    parts.push([x, z, w, d]);
    const m = box(scene, mats[rnd() * 3 | 0], w, h, d, x, base + h / 2, z), top = box(scene, roof, w - 1, 1.2, d - 1, x, base + h + .3, z);
    const unit = box(scene, roof, w * .3, 4, d * .35, x + w * .1, base + h + 2, z);
    for (const o of [m, top, unit]) { o.castShadow = o.receiveShadow = false; o.userData.outside = true; }
  }
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2400, 48), new THREE.MeshStandardMaterial({ color: 0x6f7674, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = base; ground.userData.outside = true; scene.add(ground);
  mergeStatic(scene, []);
  return [...mats, roof, ground.material];
}
