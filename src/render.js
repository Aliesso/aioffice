import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SUN = new THREE.Vector3(-.52, .62, -.78).normalize();

export function createRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .82;
  return r;
}

export function addLights(scene) {
  const sun = new THREE.DirectionalLight(0xffe3bd, 9);
  sun.position.copy(SUN).multiplyScalar(22); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -11, near: 4, far: 42 });
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0002; sun.shadow.normalBias = .018; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  // Döşəmədən və masalardan tavana qayıdan işıq
  scene.add(new THREE.HemisphereLight(0xe8eef2, 0xffe9d0, .45));
  const lights = [sun];
  // Tavandan yumşaq kölgə: masa və kreslolar yerə "otursun"
  for (const x of [-3, 4]) {
    const s = new THREE.SpotLight(0xfff3e4, 26, 9, 1.15, 1, 1.6);
    s.position.set(x, 3.2, .2); s.target.position.set(x, 0, -.4); s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.radius = 7; s.shadow.bias = -.0006; s.shadow.normalBias = .02;
    scene.add(s, s.target); lights.push(s);
  }
  // Kölgə xəritələri növbə ilə, iki kadrdan bir yenilənir
  lights.forEach(l => { l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; });
  let turn = 0;
  return () => { if (turn++ % 2 === 0) lights[(turn >> 1) % lights.length].shadow.needsUpdate = true; };
}

export function addSky(scene) {
  const sky = new Sky(); sky.scale.setScalar(2300); sky.userData.outside = true;
  const u = sky.material.uniforms; u.turbidity.value = 3; u.rayleigh.value = 1.1; u.mieCoefficient.value = .004; u.mieDirectionalG.value = .8; u.sunPosition.value.copy(SUN);
  // Səma fiziki parlaqlıqdadır; interyer ekspozisiyasına uyğunlaşdırılır
  sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( min( retColor, vec3( 6.0 ) ) * 1.5, 1.0 );');
  scene.add(sky);
  scene.fog = new THREE.Fog(0xc3d3de, 60, 1300);
  return sky;
}

const hdrTarget = samples => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });

/**
 * Otağın içindən mühit xəritəsi çəkir: əks olunma və dolayı işıq buradan gəlir.
 * Bütün xəritələr eyni ölçüdədir, ona görə hər material üçün bir şeyder kifayət edir
 * və onlar əvvəlcədən, səhifəni dondurmadan paralel kompilyasiya olunur.
 */
export async function bakeEnvironment(renderer, scene, camera, sky, outsideMaterials) {
  const pmrem = new THREE.PMREMGenerator(renderer), size = 256;
  const skyOnly = new THREE.Scene(); skyOnly.add(sky);
  const out = pmrem.fromScene(skyOnly, 0, 1, 3000, { size }).texture;
  scene.add(sky);
  for (const m of outsideMaterials) m.envMap = out;
  scene.environment = out; scene.environmentIntensity = .25;
  const target = hdrTarget(4);
  renderer.setRenderTarget(target);
  const ready = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await ready;
  target.dispose();
  // Üç keçid = üç dəfə səthlərdən qayıdan işıq
  const at = { size, position: new THREE.Vector3(.4, 1.9, .3) };
  for (let i = 0; i < 3; i++) {
    const env = pmrem.fromScene(scene, i === 2 ? .01 : .04, .05, 3000, at).texture;
    if (i) scene.environment.dispose();
    scene.environment = env; scene.environmentIntensity = 1;
  }
  pmrem.dispose();
}

export class Pipeline {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    const rt = hdrTarget(4);
    this.level = 2;
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new GTAOPass(scene, camera, 1, 1);
    this.ao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.4, thickness: 1, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1.4, rings: 2, samples: 12 });
    // Şüşə, yarpaq və saç AO buferində bərk səth kimi görünməməlidir
    const skip = []; scene.traverse(o => { if (['glass', 'foliage', 'decal'].includes(o.name)) skip.push(o); });
    const render = this.ao.render.bind(this.ao);
    this.ao.render = (...a) => { skip.forEach(o => { o.visible = false; }); renderer.shadowMap.enabled = false; render(...a); renderer.shadowMap.enabled = true; skip.forEach(o => { o.visible = true; }); };
    // AO kiçik ölçüdə hesablanır: yumşaq effektdir, fərqi görünmür, amma xeyli sürətlidir
    const size = this.ao.setSize.bind(this.ao);
    this.ao.setSize = (w, h) => { const k = this.level === 2 ? .5 : .36; size(Math.ceil(w * k), Math.ceil(h * k)); };
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .14, .6, 1.2);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    addEventListener('resize', () => this.resize());
  }
  setQuality(level) { // 0: sürətli, 1: orta, 2: yüksək
    this.level = level;
    const samples = level === 2 ? 4 : 2;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); } this.ao.enabled = level > 0; this.bloom.enabled = level > 1;
    this.ao.updateGtaoMaterial({ samples: level === 2 ? 12 : 8 }); this.resize();
  }
  resize() {
    const ratio = Math.min(devicePixelRatio, [.8, 1, 1.5][this.level]);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(ratio); this.composer.setSize(innerWidth, innerHeight);
  }
  render() { this.composer.render(); }
}
