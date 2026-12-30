import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { texture } from './materials.js';
import { DESKS, DESK_H, SEAT_Z } from './office.js';

const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const A = v(), B = v(), C = v(), T = v(), E = v(), D1 = v(), D2 = v(), Q1 = q(), Q2 = q(), UP = new THREE.Vector3(0, 1, 0);

// FBX içindəki TGA istinadları istifadə olunmur: fakturaları skin() bağlayır
const fbxManager = new THREE.LoadingManager();
fbxManager.addHandler(/\.tga$/i, { path: '', setPath() { return this; }, load: () => new THREE.Texture() });

const json = url => fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); });
const clipCache = {};
const clips = sex => clipCache[sex] ??= json(`/assets/people/anims_${sex}.json`).then(data => Object.fromEntries(Object.entries(data).map(([name, a]) => {
  const tracks = a.tracks.map(t => {
    const n = t.p === 'position' ? 3 : 4, count = t.v.length / n, times = Array.from({ length: count }, (_, i) => i / a.fps);
    return new (n === 3 ? THREE.VectorKeyframeTrack : THREE.QuaternionKeyframeTrack)(`${t.n}.${t.p}`, times, t.v);
  });
  return [name, new THREE.AnimationClip(name, (a.frames - 1) / a.fps, tracks)];
})));

function skin(dir, part) {
  const t = (f, srgb) => texture(`/assets/people/${dir}/${part}_${f}.webp`, { srgb });
  return new THREE.MeshStandardMaterial({ map: t('color', true), normalMap: t('normal'), roughness: part === 'head' ? .62 : .82, normalScale: new THREE.Vector2(.8, .8) });
}

/** Dünya koordinatlarında verilmiş fırlanmanı sümüyə tətbiq edir. */
function turnWorld(bone, rot) {
  bone.parent.getWorldQuaternion(Q2);
  bone.quaternion.premultiply(Q2).premultiply(rot).premultiply(Q2.invert());
  bone.updateWorldMatrix(false, true);
}

export class Person {
  static async load(info, index) {
    const [fbx, set] = await Promise.all([new FBXLoader(fbxManager).loadAsync(`/assets/people/${info.avatar}/model.fbx`), clips(info.sex)]);
    return new Person(info, index, fbx, set);
  }

  constructor(info, index, fbx, set) {
    this.info = info;
    const d = DESKS[index];
    this.group = new THREE.Group();
    this.group.position.set(d.x, 0, d.z + SEAT_Z);
    fbx.scale.setScalar(.01);
    this.group.add(fbx);
    const lights = [], meshes = [];
    fbx.traverse(o => { if (o.isLight) lights.push(o); if (o.isSkinnedMesh) meshes.push(o); });
    lights.forEach(l => l.removeFromParent());
    this.bones = {};
    fbx.traverse(o => { if (o.isBone) this.bones[o.name.replace('Bip01_', '')] ??= o; });
    // Saç və kirpik ayrıca mesh olur ki, ambient occlusion-dan kənarda qalsın
    for (const mesh of meshes) {
      const mats = [].concat(mesh.material), groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
      for (const gr of groups) {
        const part = mats[gr.materialIndex].name.match(/head|body|opacity/i)?.[0].toLowerCase() ?? 'body';
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, a);
        g.setDrawRange(gr.start, gr.count);
        const mat = part === 'opacity'
          ? new THREE.MeshStandardMaterial({ map: texture(`/assets/people/${info.avatar}/opacity_color.webp`, { srgb: true }), alphaTest: .3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: .6 })
          : skin(info.avatar, part);
        const s = new THREE.SkinnedMesh(g, mat);
        s.name = part === 'opacity' ? 'foliage' : part;
        s.position.copy(mesh.position); s.quaternion.copy(mesh.quaternion); s.scale.copy(mesh.scale);
        s.castShadow = s.receiveShadow = true; s.frustumCulled = false;
        mesh.parent.add(s); s.updateMatrixWorld(true);
        s.bind(mesh.skeleton, mesh.bindMatrix);
      }
      mesh.removeFromParent();
    }
    this.mixer = new THREE.AnimationMixer(fbx);
    this.actions = Object.fromEntries(Object.entries(set).map(([k, c]) => [k, this.mixer.clipAction(c)]));
    this.base = this.actions.sit_table_idle_neutral_01;
    this.base.play(); this.base.time = index * 3.7;
    this.current = this.base;
    this.mixer.addEventListener('finished', () => this.#play(this.base));
    this.phase = index * 2.3; this.typing = 0; this.look = 0; this.lookYaw = 0; this.lookPitch = 0; this.jaw = 0;
    this.nextBlink = 1 + index * .7; this.nextGesture = 6 + index * 4; this.time = 0;
    this.keys = new THREE.Vector3(d.x, DESK_H + .075, d.z - .215);
    this.status = 'idle'; this.talking = false; this.attention = false;
    this.lids = ['LEyeBlinkTop', 'REyeBlinkTop'].map(n => this.bones[n]).filter(Boolean).map(b => ({ b, rest: b.position.clone() }));
    const moved = ['Neck', 'Head', ...['L', 'R'].flatMap(s => ['UpperArm', 'Forearm', 'Hand', ...[1, 2, 3, 4].flatMap(f => [`Finger${f}`, `Finger${f}1`, `Finger${f}2`])].map(n => `${s}_${n}`))];
    this.pose = new Map(moved.map(n => this.bones[n]).filter(Boolean).map(b => [b, b.quaternion.clone()]));
    this.jawRest = this.bones.MJaw?.quaternion.clone();
  }

  #play(action) {
    if (action === this.current) return;
    action.reset();
    if (action !== this.base) { action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; }
    action.crossFadeFrom(this.current, .6, false).play();
    this.current = action;
  }

  headPosition(out) { return this.bones.Head.getWorldPosition(out); }

  update(dt, eye) {
    this.time += dt;
    const t = this.time + this.phase, damp = (a, b, k) => THREE.MathUtils.damp(a, b, k, dt);
    const working = this.status === 'working' && !this.talking;
    // Tapşırığı olmayanlar da arabir klaviaturada işləyir
    const ambient = Math.sin(t * .23) > -.1;
    const wantType = !this.attention && (working || ambient);
    this.nextGesture -= dt;
    if (this.nextGesture < 0) {
      this.nextGesture = 9 + Math.random() * 14;
      if (!wantType && this.current === this.base) {
        const set = this.attention ? ['sit_table_gestic_thoughtful', 'sit_table_gestic_shrug_01'] : ['sit_table_idle_look_around', 'sit_table_idle_touch_face', 'sit_table_gestic_thoughtful'];
        this.#play(this.actions[set[Math.random() * set.length | 0]]);
      }
    }
    // Mikser yalnız dəyişən dəyərləri yazır, ona görə üzərinə əlavə etdiyimiz fırlanmalar hər kadr geri götürülür
    for (const [b, r] of this.pose) b.quaternion.copy(r);
    this.mixer.update(dt);
    for (const [b, r] of this.pose) r.copy(b.quaternion);
    this.group.updateWorldMatrix(true, true);

    this.typing = damp(this.typing, wantType && this.current === this.base ? 1 : 0, 4);
    if (this.typing > .01) { this.#arm('L', 1, t); this.#arm('R', -1, t); }

    // Baxış: danışanda oyunçuya, işləyəndə ekrana
    const head = this.headPosition(A);
    if (this.attention) T.copy(eye); else T.set(this.keys.x + (Math.sin(t * .4) > .55 ? .05 : .48), Math.sin(t * .4) > .55 ? .8 : 1.02, this.keys.z + .37);
    D1.copy(T).sub(head);
    const yaw = THREE.MathUtils.clamp(Math.atan2(D1.x, D1.z), -1.15, 1.15), pitch = THREE.MathUtils.clamp(Math.atan2(-D1.y, Math.hypot(D1.x, D1.z)), -.45, .5);
    this.look = damp(this.look, this.attention ? .92 : wantType ? .7 : .1, 3);
    this.lookYaw = damp(this.lookYaw, yaw, 5); this.lookPitch = damp(this.lookPitch, pitch, 5);
    this.#aim(this.bones.Neck, .4); this.#aim(this.bones.Head, .6);

    // Göz qırpma və danışıq
    this.nextBlink -= dt;
    const blink = this.nextBlink < .16 ? Math.sin(Math.max(0, .16 - this.nextBlink) / .16 * Math.PI) : 0;
    if (this.nextBlink < 0) this.nextBlink = 2 + Math.random() * 4;
    for (const { b, rest } of this.lids) {
      b.position.copy(rest);
      if (blink) { b.updateWorldMatrix(false, false); b.getWorldPosition(B); B.y -= .0095 * blink; b.position.copy(b.parent.worldToLocal(B)); }
      b.updateMatrixWorld();
    }
    this.jaw = damp(this.jaw, this.talking ? .5 + .5 * Math.sin(t * 13) * Math.sin(t * 5.1) : 0, 18);
    if (this.bones.MJaw) {
      this.bones.MJaw.quaternion.copy(this.jawRest); this.bones.MJaw.updateWorldMatrix(false, true);
      if (this.jaw > .01) turnWorld(this.bones.MJaw, Q1.setFromAxisAngle(D1.set(1, 0, 0), this.jaw * .09));
    }
  }

  #aim(bone, share) {
    const w = this.look * share;
    turnWorld(bone, Q1.setFromAxisAngle(UP, this.lookYaw * w));
    D2.set(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));
    turnWorld(bone, Q1.setFromAxisAngle(D2, this.lookPitch * w));
  }

  /** İki sümüklü IK: əl klaviaturanın üstünə gəlir, barmaqlar növbə ilə vurur. */
  #arm(side, sx, t) {
    const b = this.bones, up = b[`${side}_UpperArm`], fore = b[`${side}_Forearm`], hand = b[`${side}_Hand`];
    const saved = [up, fore, hand].map(x => x.quaternion.clone());
    const burst = Math.max(0, Math.sin(t * 1.7 + sx) + .55) > .2 ? 1 : 0;
    T.set(this.keys.x + sx * .085 + Math.sin(t * 2.3 + sx) * .012, this.keys.y + Math.abs(Math.sin(t * 9 + sx * 1.3)) * .004 * burst, this.keys.z - .1);
    up.getWorldPosition(A); fore.getWorldPosition(B); hand.getWorldPosition(C);
    const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
    D1.copy(T).sub(A); const dist = Math.min(D1.length(), (l1 + l2) * .995); D1.normalize();
    const cos = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    D2.set(sx * .55, -1, -.35); D2.addScaledVector(D1, -D2.dot(D1)).normalize();
    E.copy(A).addScaledVector(D1, l1 * cos).addScaledVector(D2, l1 * sin);
    turnWorld(up, Q1.setFromUnitVectors(B.sub(A).normalize(), E.sub(A).normalize()));
    fore.getWorldPosition(B); hand.getWorldPosition(C);
    turnWorld(fore, Q1.setFromUnitVectors(C.sub(B).normalize(), T.sub(B).normalize()));
    // Ovuc aşağı, barmaqlar irəli
    hand.getWorldPosition(A); b[`${side}_Finger2`].getWorldPosition(B); b[`${side}_Finger1`].getWorldPosition(C); b[`${side}_Finger4`].getWorldPosition(E);
    const basis = (f, l) => { const z = f.clone().normalize(), y = v().crossVectors(z, l).normalize(), x = v().crossVectors(y, z); return new THREE.Matrix4().makeBasis(x, y, z); };
    const now = basis(B.clone().sub(A), C.clone().sub(E)), want = basis(new THREE.Vector3(-sx * .22, -.2, 1), new THREE.Vector3(-sx, -.12, 0));
    turnWorld(hand, Q1.setFromRotationMatrix(want.multiply(now.transpose())));
    [up, fore, hand].forEach((bone, i) => bone.quaternion.copy(saved[i].slerp(bone.quaternion, this.typing)));
    for (let f = 1; f <= 4; f++) {
      const tap = burst * Math.max(0, Math.sin(t * (7 + f * 1.3) + f * 1.9 + sx)) * .22, root = b[`${side}_Finger${f}`];
      if (!root) continue;
      for (const [bone, a] of [[root, .22 + tap], [b[`${side}_Finger${f}1`], .5], [b[`${side}_Finger${f}2`], .3]]) if (bone) { Q1.setFromAxisAngle(D1.set(0, 0, 1), -a); bone.quaternion.slerp(Q2.identity().multiply(Q1), this.typing); }
    }
    up.updateWorldMatrix(false, true);
  }
}
