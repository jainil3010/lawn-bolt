// Thin WebSocket wrapper. The socket lives on the same host/port as the page.
export class Net {
  constructor() {
    this.ws = null;
    this.handlers = {};
    this.onClose = null;
    this.open = false;
  }

  on(type, fn) { this.handlers[type] = fn; }

  connect() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}`);
      this.ws = ws;
      ws.onopen = () => { this.open = true; resolve(); };
      ws.onerror = () => { if (!this.open) reject(new Error('Could not reach the game server')); };
      ws.onclose = () => {
        const was = this.open;
        this.open = false;
        if (was && this.onClose) this.onClose();
      };
      ws.onmessage = ev => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        const h = this.handlers[m.t];
        if (h) h(m);
      };
    });
  }

  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  close() { if (this.ws) { this.onClose = null; this.ws.close(); } this.open = false; }
}
