// Keyboard (PC) and on-screen touch buttons (phones). Touch uses Pointer Events
// tracked per finger, so steering and the pedals work at the same time. Turning the phone can steer too (tilt.js).
export class Input {
  constructor(touchRoot) {
    this.keys = new Set();
    this.pointers = new Map();     // pointerId -> key
    this.touchRoot = touchRoot;
    this.usedTouch = false;
    this.tilt = null;
    this.onTouchDetected = null;
    this.onItem = null;            // use the power-up (fires once per press)
    this.onReset = null;

    const map = {
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake',
    };
    window.addEventListener('keydown', e => {
      if (e.target.tagName !== 'INPUT' && !e.repeat) {
        if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Enter') { if (this.onItem) this.onItem(); }
        else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && this.onReset) this.onReset();
      }
      const k = map[e.code];
      if (!k || e.target.tagName === 'INPUT') return;
      this.keys.add(k); e.preventDefault();
    });
    window.addEventListener('keyup', e => { const k = map[e.code]; if (k) this.keys.delete(k); });
    window.addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); this.paint(); });

    const keyAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      const b = el && el.closest ? el.closest('[data-key]') : null;
      return b ? b.dataset.key : null;
    };
    touchRoot.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-key]');
      if (!b) return;
      e.preventDefault();
      if (b.dataset.key === 'item') { if (this.onItem) this.onItem(); }
      this.pointers.set(e.pointerId, b.dataset.key);
      this.paint();
    });
    window.addEventListener('pointermove', e => {
      if (!this.pointers.has(e.pointerId) || this.pointers.get(e.pointerId) === 'item') return;
      // sliding a thumb between the two steer buttons (or the two pedals) switches key
      const k = keyAt(e.clientX, e.clientY);
      if (k && k !== 'item' && k !== this.pointers.get(e.pointerId)) { this.pointers.set(e.pointerId, k); this.paint(); }
    });
    const up = e => { if (this.pointers.delete(e.pointerId)) this.paint(); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && !this.usedTouch) { this.usedTouch = true; if (this.onTouchDetected) this.onTouchDetected(); }
    }, true);
    touchRoot.addEventListener('contextmenu', e => e.preventDefault());
  }

  paint() {
    const down = new Set(this.pointers.values());
    for (const b of this.touchRoot.querySelectorAll('[data-key]')) b.classList.toggle('down', down.has(b.dataset.key));
  }

  has(k) {
    if (this.keys.has(k)) return true;
    for (const v of this.pointers.values()) if (v === k) return true;
    return false;
  }

  get() {
    const keys = (this.has('left') ? 1 : 0) - (this.has('right') ? 1 : 0);
    return {
      steer: keys || (this.tilt ? this.tilt.steer : 0),
      throttle: this.has('gas') ? 1 : 0,
      brake: this.has('brake') ? 1 : 0,
    };
  }
}
