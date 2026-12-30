import * as THREE from 'three';
import { ROOM, colliders } from './office.js';

const R = .24, EYE = 1.66;
export class Player {
  constructor(camera, canvas) {
    this.camera = camera; this.canvas = canvas; this.pos = new THREE.Vector3(2.35, 0, 4.7); this.vel = new THREE.Vector2();
    this.yaw = .32; this.pitch = -.1; this.keys = new Set(); this.enabled = false; this.focus = null; this.step = 0; this.dragging = false; this.last = [0, 0, -1];
    addEventListener('keydown', e => { if (this.enabled && !e.ctrlKey && !e.metaKey && !e.altKey) { this.keys.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault(); } });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.dragging = false; });
    canvas.addEventListener('pointerdown', e => { if (this.enabled && !this.locked) { this.dragging = true; this.last = [e.clientX, e.clientY, e.pointerId]; if (e.pointerType === 'mouse') this.lock(); } });
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (e.pointerId === this.last?.[2]) this.dragging = false; });
    this.#stick(document.getElementById('stick'));
    addEventListener('pointermove', e => {
      if (!this.enabled || !(this.locked || this.dragging)) return;
      if (!this.locked && e.pointerId !== this.last[2]) return;
      const touch = e.pointerType !== 'mouse', mx = touch ? (this.last[0] - e.clientX) * 1.8 : e.movementX, my = touch ? (this.last[1] - e.clientY) * 1.8 : e.movementY;
      if (touch) this.last = [e.clientX, e.clientY, e.pointerId];
      const k = Math.min(1, 120 / Math.max(1, Math.hypot(mx, my))); // brauzerin ani sıçrayışlarını kəsir
      this.yaw -= mx * k * .0021; this.pitch = THREE.MathUtils.clamp(this.pitch - my * k * .0021, -1.35, 1.35);
    });
  }
  /** Telefon üçün hərəkət çubuğu */
  #stick(pad) {
    this.move = [0, 0];
    const knob = pad.firstElementChild;
    const set = (x, y) => { const l = Math.max(1, Math.hypot(x, y)); this.move = [x / l, y / l]; knob.style.transform = `translate(${x / l * 34}px, ${y / l * 34}px)`; };
    const from = e => { const r = pad.getBoundingClientRect(); set((e.clientX - r.left - r.width / 2) / 40, (e.clientY - r.top - r.height / 2) / 40); };
    pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); from(e); });
    pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) from(e); });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => set(0, 0));
    this.release = () => set(0, 0);
  }
  get locked() { return document.pointerLockElement === this.canvas; }
  // Kilid alınmasa da siçanı basılı tutub çəkməklə baxmaq olur
  // Toxunma ekranında kilid barmaq hadisələrini bloklayır, ona görə yalnız siçan üçündür
  lock() { if (!matchMedia('(pointer: coarse)').matches) this.canvas.requestPointerLock()?.catch?.(() => {}); }
  setEnabled(on) { this.enabled = on; if (!on) { this.release(); this.keys.clear(); this.dragging = false; if (this.locked) document.exitPointerLock(); } }

  blocked(x, z) {
    if (Math.abs(x) > ROOM.w / 2 - R || Math.abs(z) > ROOM.d / 2 - R) return true;
    return colliders.some(([x0, z0, x1, z1]) => { const dx = x - THREE.MathUtils.clamp(x, x0, x1), dz = z - THREE.MathUtils.clamp(z, z0, z1); return dx * dx + dz * dz < R * R; });
  }
  update(dt) {
    const k = this.keys, has = (...c) => c.some(x => k.has(x)) ? 1 : 0;
    let f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), s = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
    f -= this.move[1]; s += this.move[0];
    const len = Math.max(1, Math.hypot(f, s)), speed = has('ShiftLeft', 'ShiftRight') ? 4 : 2.1; f = f / len * speed; s = s / len * speed;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.vel.x = THREE.MathUtils.damp(this.vel.x, -sin * f + cos * s, 10, dt); this.vel.y = THREE.MathUtils.damp(this.vel.y, -cos * f - sin * s, 10, dt);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;
    if (!this.blocked(nx, this.pos.z)) this.pos.x = nx; else this.vel.x = 0;
    if (!this.blocked(this.pos.x, nz)) this.pos.z = nz; else this.vel.y = 0;
    const v = this.vel.length(); this.step += v * dt * 4.4;
    if (this.focus) {
      // Söhbət zamanı kamera işçiyə tərəf dönür; panel sağda olduğu üçün işçi kadrın solunda qalır
      const dx = this.focus.x - this.pos.x, dz = this.focus.z - this.pos.z, shift = innerWidth > 900 ? .27 : 0;
      const ty = Math.atan2(-dx, -dz) - shift, diff = Math.atan2(Math.sin(ty - this.yaw), Math.cos(ty - this.yaw));
      this.yaw += diff * (1 - Math.exp(-6 * dt)); this.pitch = THREE.MathUtils.damp(this.pitch, Math.atan2(this.focus.y - EYE, Math.hypot(dx, dz)) - (innerWidth <= 760 ? .36 : 0), 6, dt);
    }
    this.camera.position.set(this.pos.x, EYE + Math.sin(this.step * 2) * .011 * Math.min(1, v), this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
