import * as THREE from 'three';
import { manager } from './materials.js';
import { buildOffice, buildCity, setClock } from './office.js';
import { Person } from './people.js';
import { Player } from './player.js';
import { createRenderer, addLights, addSky, bakeEnvironment, Pipeline } from './render.js';
import { Live } from './live.js';
import { openStore, memoryStore } from './store.js';
import { ChatPanel, Roster, drawScreen, setupKeyDialog, userKey } from './ui.js';

const $ = id => document.getElementById(id);
const REACH = 2.3;

async function start() {
  const live = await new Live({ store: await openStore().catch(memoryStore), key: userKey }).load();
  const openKey = setupKeyDialog(); $('own-key').onclick = openKey;

  const canvas = $('scene'), renderer = createRenderer(canvas), scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .08, 3000);
  manager.onProgress = (_, done, total) => { $('enter').textContent = `Ofis hazırlanır ${Math.min(99, Math.round(done / total * 100))}%`; };
  const failed = []; manager.onError = url => failed.push(url);
  const loaded = new Promise(r => { manager.onLoad = r; });

  const sky = addSky(scene);
  const cityMaterials = buildCity(scene);
  const updateShadows = addLights(scene);
  const office = buildOffice(scene);
  const people = await Promise.all(live.agents.map((a, i) => Person.load(a, i)));
  people.forEach(p => scene.add(p.group));
  await loaded;
  if (failed.length) throw new Error(`Bəzi fayllar yüklənmədi: ${failed.slice(0, 3).join(', ')}`);

  const player = new Player(camera, canvas), eye = camera.position;
  player.update(0);
  live.agents.forEach((a, i) => drawScreen(office.desks[i].screen, a));
  people.forEach(p => p.update(.01, eye));
  $('enter').textContent = 'İşıqlandırma hazırlanır';
  await bakeEnvironment(renderer, scene, camera, sky, cityMaterials);
  const pipe = new Pipeline(renderer, scene, camera);

  // Keyfiyyət: istifadəçi seçməyibsə, kadr sürətinə görə azaldılır
  const names = ['sürətli', 'orta', 'yüksək'], saved = localStorage.getItem('quality');
  let auto = saved === null;
  const quality = l => { pipe.setQuality(l); $('quality').textContent = `Keyfiyyət: ${names[l]}`; };
  quality(saved === null ? (matchMedia('(pointer: coarse)').matches ? 0 : 2) : THREE.MathUtils.clamp(Number(saved) || 0, 0, 2));
  $('quality').onclick = () => { auto = false; quality((pipe.level + 1) % 3); localStorage.setItem('quality', pipe.level); };

  const byId = id => live.agents.findIndex(a => a.id === id);
  let near = -1, active = -1, entered = false;
  const openChat = i => {
    active = i; const a = live.agents[i];
    player.setEnabled(false); player.focus = people[i].headPosition(new THREE.Vector3());
    chat.open(a); live.agents.forEach(x => roster.update(x, a.id)); $('prompt').hidden = $('crosshair').hidden = $('keys').hidden = $('stick').hidden = true;
  };
  const chat = new ChatPanel({ live, onKey: openKey, onClose: () => { active = -1; player.focus = null; player.setEnabled(true); player.lock(); live.agents.forEach(x => roster.update(x)); $('crosshair').hidden = $('keys').hidden = $('stick').hidden = false; } });
  const roster = new Roster(live.agents, id => openChat(byId(id)));
  $('prompt').onclick = () => { if (near >= 0) openChat(near); };
  addEventListener('keydown', e => { if (e.code === 'KeyE' && player.enabled && near >= 0 && !e.repeat) { e.preventDefault(); openChat(near); } });

  const talkUntil = people.map(() => 0);
  live.addEventListener('change', ({ detail: { agent, message, finished } }) => {
    const i = byId(agent.id);
    if (finished && chat.agent !== agent) roster.unread.add(agent.id);
    roster.update(agent, chat.agent?.id); chat.update(agent, message, !agent.messages.length); drawScreen(office.desks[i].screen, agent);
    if (message?.activity === 'Yazır') talkUntil[i] = performance.now() + 350;
  });

  // Başların üstündəki adlar
  const tags = live.agents.map(a => { const t = document.createElement('div'); t.className = 'tag'; t.append(a.name, document.createElement('small')); $('tags').append(t); return t; });
  const head = new THREE.Vector3(), dir = new THREE.Vector3(), proj = new THREE.Vector3();

  function frame(dt) {
    player.update(dt);
    camera.getWorldDirection(dir);
    let best = -1, score = .72;
    people.forEach((p, i) => {
      const a = live.agents[i];
      p.status = a.status; p.attention = active === i || (active < 0 && near === i); p.talking = active === i && performance.now() < talkUntil[i];
      p.update(dt, eye); p.headPosition(head);
      const dist = Math.hypot(head.x - eye.x, head.z - eye.z), facing = proj.copy(head).sub(eye).normalize().dot(dir);
      if (dist < REACH && facing > score) { best = i; score = facing; }
      proj.copy(head); proj.y += .27; proj.project(camera);
      const show = entered && active < 0 && facing > .3 && dist < 9; tags[i].hidden = !show;
      if (show) { tags[i].style.transform = `translate(${(proj.x + 1) / 2 * innerWidth}px, ${(1 - proj.y) / 2 * innerHeight}px) translate(-50%, -100%) scale(${THREE.MathUtils.clamp(1.25 - dist * .06, .75, 1.1)})`; tags[i].lastChild.textContent = roster.items[a.id].lastChild.textContent; }
    });
    if (best !== near && active < 0) { near = best; $('prompt').hidden = near < 0 || !entered; if (near >= 0) { const k = document.createElement('kbd'); k.textContent = matchMedia('(pointer: coarse)').matches ? 'Toxun' : 'E'; $('prompt').replaceChildren(k, `${live.agents[near].name} ilə danış`); } }
    setClock(office.hands);
    updateShadows();
    pipe.render();
  }

  let last = performance.now(), slow = 0, count = 0;
  renderer.setAnimationLoop(now => {
    const raw = Math.max(0, now - last) / 1000; last = now; // ilk kadrın vaxt damğası keçmişdə ola bilər
    frame(Math.min(raw, .05));
    // Gizli tab və tək-tük ilişmələr sayılmır
    if (auto && entered && raw < .5 && pipe.level > 0) { count++; slow += raw; if (slow > 3) { if (count / slow < 32) quality(pipe.level - 1); slow = count = 0; } }
  });

  const enter = $('enter'); enter.disabled = false; enter.textContent = 'Ofisə daxil ol'; enter.focus();
  enter.onclick = () => { entered = true; $('intro').hidden = true; for (const id of ['roster', 'keys', 'crosshair', 'corner', 'stick']) $(id).hidden = false; $('prompt').hidden = near < 0; player.setEnabled(true); player.lock(); enter.blur(); };
  if (import.meta.env.DEV) window.__office = { player, people, live, pipe, renderer, scene, openChat };
}

addEventListener('beforeunload', e => { if (document.querySelector('#roster .working')) e.preventDefault(); }); // işləyən tapşırıq tabla birlikdə itir

start().catch(e => { console.error(e); $('enter').textContent = 'Ofis açılmadı'; $('load-error').textContent = `${e.message} Səhifəni yeniləyin.`; });
