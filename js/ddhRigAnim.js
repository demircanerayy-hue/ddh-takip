/**
 * DDH TAKIP — Rig Animation Engine 3.0
 * Dependency-free Canvas 2D renderer. ES module, browser only.
 * Compatible: mount, start, pause, resume, destroy, resize, setStatus,
 * setDepth, setPlannedDepth, getDepth, newHole.
 * New: setOptions, setSpeed, getState, theme, quality, speed,
 * coreEveryRods, onDepthChange, onPhaseChange, onComplete, onNewHole.
 * Events: rig:depth, rig:phase, rig:complete, rig:newhole (on canvas).
 * autoAdvance is illustrative simulation; use false for real telemetry.
 * Cross-section is schematic, not a geological model or scaled log.
 */
(function (global) {
  "use strict";

  const LOGICAL_W = 200;
  const LOGICAL_H = 320;
  const DPR_MAX = 3;
  const GROUND_Y = 242;
  const BASE_X = 66;
  const BASE_Y = 244;
  const LEAN_DEG = 8;
  const TILT_DOWN = 62;       // mast yatık konum açısı (ek)
  const ROD_METERS = 3;
  const STATES = new Set(["aktif", "durak", "pasif"]);
  const RAD = Math.PI / 180;

  const PIT = { x: 8, y: 247, w: 34, h: 14 };       // çamur havuzu
  const TRAY = { x: 156, y: 248, w: 38, h: 11 };    // karot tepsisi

  /* ---------- yardımcılar ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function hexToRgb(hex) {
    const raw = String(hex || "#f5b942").replace("#", "");
    const full = raw.length === 3 ? raw.split("").map(c => c + c).join("") : raw;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return {
      r: Number.isNaN(r) ? 245 : r,
      g: Number.isNaN(g) ? 185 : g,
      b: Number.isNaN(b) ? 66 : b
    };
  }
  const colA = (hex, a) => { const c = hexToRgb(hex); return `rgba(${c.r},${c.g},${c.b},${a})`; };
  const shade = (hex, f) => {
    const c = hexToRgb(hex);
    const m = v => clamp(Math.round(v * f), 0, 255);
    return `rgb(${m(c.r)},${m(c.g)},${m(c.b)})`;
  };
  const normalizeStatus = s => (STATES.has(s) ? s : "pasif");
  const finite = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
  const PALETTES = {
    light: { sky: "#f7fafb", horizon: "#e2ecee", mountain: "#c9d9da", far: "#e0e9eb", ground: "#b4c2be", rock: ["#d3cdb8", "#aebbbb", "#889aa0"], ink: "#20333b", muted: "#647b83", panel: "rgba(255,255,255,.86)", line: "rgba(43,70,77,.13)", water: "#539da8" },
    dark: { sky: "#101d27", horizon: "#1c3440", mountain: "#314852", far: "#223843", ground: "#506462", rock: ["#4a5148", "#354751", "#263b47"], ink: "#e6f0f1", muted: "#90a9b2", panel: "rgba(12,25,35,.88)", line: "rgba(174,202,212,.14)", water: "#4ca9b9" }
  };
  function line(c, pts, color, width = 1) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]); for (const pt of pts.slice(1)) c.lineTo(pt[0], pt[1]); c.stroke();
  }
  function poly(c, pts, color) {
    c.fillStyle = color; c.beginPath(); c.moveTo(pts[0][0],pts[0][1]);
    for (const pt of pts.slice(1)) c.lineTo(pt[0],pt[1]); c.closePath(); c.fill();
  }
  function box(c, x,y,w,h,r,color) { c.fillStyle=color; rr(c,x,y,w,h,r); c.fill(); }
  function bolt(c,x,y,r=1) { c.fillStyle="#82949d"; c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill(); }
  function label(c,t,x,y,size,color,weight=500) { c.font=`${weight} ${size}px system-ui, sans-serif`;c.fillStyle=color;c.fillText(t,x,y); }
  function fitText(c,t,width) { t=String(t);if(c.measureText(t).width<=width)return t;while(t.length&&c.measureText(t+"…").width>width)t=t.slice(0,-1);return t+"…"; }

  function seedFrom(name) {
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return () => {
      h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
      return ((h >>> 0) % 1000) / 1000;
    };
  }

  const motionQuery = typeof global.matchMedia === "function" ? global.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let REDUCED = !!(motionQuery && motionQuery.matches);
  const Ticker = {
    set: new Set(), raf: 0, last: 0,
    wake() {
      if (this.raf || REDUCED || (typeof document !== "undefined" && document.hidden)) return;
      if (![...this.set].some(c => c.visible && !c.destroyed)) return;
      this.last = performance.now(); this.raf = requestAnimationFrame(this.tick);
    },
    add(c) { this.set.add(c); this.wake(); },
    remove(c) { this.set.delete(c); if (!this.set.size) this.stop(); },
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; },
    tick(now) {
      Ticker.raf = 0;
      const dt = clamp((now - Ticker.last) / 1000, 0, 0.05); Ticker.last = now;
      for (const c of Ticker.set) if (c.visible && !c.destroyed) c.frame(dt);
      if (!REDUCED && !document.hidden && [...Ticker.set].some(c => c.visible && !c.destroyed)) Ticker.raf = requestAnimationFrame(Ticker.tick);
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.hidden ? Ticker.stop() : Ticker.wake());
  if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", e => {
    REDUCED = e.matches;
    if (REDUCED) { Ticker.stop(); for (const c of Ticker.set) c.renderFrame(); } else Ticker.wake();
  });
  const IO = (typeof IntersectionObserver !== "undefined")
    ? new IntersectionObserver(entries => {
        for (const e of entries) {
          const c = e.target.__rigController;
          if (c) { c.visible = e.isIntersecting; if (c.visible) Ticker.wake(); }
        }
      }, { threshold: 0.02 })
    : null;

  /* ---------- delgi çevrimi fazları ---------- */
  const PHASES = {
    drill:    { dur: 3.4 },
    lift:     { dur: 0.7 },
    wl_down:  { dur: 0.55 },
    wl_grab:  { dur: 0.3 },
    wl_up:    { dur: 1.1 },
    core_transfer: { dur: 3.6 },
    rodswing: { dur: 1.1 },
    clamp:    { dur: 0.35 }
  };
  const HEAD_BOT = -56;

  // operasyon (yaşam döngüsü) faz etiketleri — HUD'da gösterilir
  class RigController {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      if (!this.ctx) throw new Error("RigAnim requires a Canvas 2D context.");
      if (canvas.__rigController) canvas.__rigController.destroy();
      canvas.__rigController = this;

      this.opts = {
        status: normalizeStatus(options.status || "pasif"),
        machineName: String(options.machineName || "DDH RIG"),
        color: /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(options.color || "") ? options.color : "#f5b942",
        showDepth: options.showDepth !== false,
        initialDepth: Math.max(0, finite(options.initialDepth)),
        plannedDepth: Math.max(0, finite(options.plannedDepth)),
        autoAdvance: options.autoAdvance !== false,
        autoCycle: options.autoCycle !== false,
        theme: options.theme === "dark" ? "dark" : "light",
        speed: clamp(finite(options.speed, 1), 0.1, 8),
        quality: options.quality === "low" ? "low" : "high",
        coreEveryRods: Math.max(1, Math.round(finite(options.coreEveryRods, 1))),
        onDepthChange: options.onDepthChange, onPhaseChange: options.onPhaseChange,
        onComplete: options.onComplete, onNewHole: options.onNewHole
      };

      this.status = this.opts.status;
      this.depth = this.opts.initialDepth;
      this.displayDepth = this.depth;
      this.depthFlash = 0;

      this.time = 0;
      this.spin = 0;
      this.spinSpeed = 0;
      this.headY = -120;
      this.phase = "drill";
      this.phaseT = 0;
      this.rodCount = Math.floor(this.depth / ROD_METERS);
      this.completed = false;
      this.completionPending = false;
      this._reportedDepth = this.depth;
      this._reportedPhase = "";
      this.rackRods = 4;
      this.coreCount = 0;

      // operasyon yaşam döngüsü
      this.opPhase = "work";
      this.opT = 0;
      this.erect = this.status === "pasif" ? 0 : 1;  // 0 = yatık, 1 = dik
      this.walkX = 0;
      this.rodVis = 1;                                // yeraltı tij görünürlüğü

      // operatör
      this.man = { x: 44, tx: 44, step: 0, trayTimer: 0 };

      this.chips = []; this.dust = []; this.smoke = []; this.sparks = [];
      this.ripples = []; this.flow = [0, 0.25, 0.5, 0.75];

      const rnd = seedFrom(this.opts.machineName);
      this.v = {
        mastLen: 188 + rnd() * 14,
        bodyW: 100 + rnd() * 12,
        stripe: rnd() > 0.5
      };

      this.visible = true;
      this.destroyed = false;
      this.running = false;
      this._staticDirty = true;

      this.resize();
      if (typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(canvas);
      }
      if (IO) IO.observe(canvas);

      if (!canvas.hasAttribute("role")) canvas.setAttribute("role", "img");
      this._ownsAria = !canvas.hasAttribute("aria-label");
      this.renderFrame(); this.start();
    }

    /* ---------- yaşam döngüsü ---------- */
    resize() {
      if (this.destroyed) return;
      const dpr = Math.min(global.devicePixelRatio || 1, DPR_MAX);
      this.dpr = dpr;
      const cs = global.getComputedStyle(this.canvas);
      // Only replace the browser's unsized 300 × 150 default; respect CSS sizing.
      if (!this.canvas.style.width && !this.canvas.style.height &&
          !this.canvas.getAttribute("width") && !this.canvas.getAttribute("height") &&
          cs.width === "300px" && cs.height === "150px") {
        this.canvas.style.width = LOGICAL_W + "px";
        this.canvas.style.height = LOGICAL_H + "px";
      }
      const rect = this.canvas.getBoundingClientRect();
      const cssW = rect.width || LOGICAL_W, cssH = rect.height || LOGICAL_H;
      const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
      if (this.canvas.width !== w) this.canvas.width = w;
      if (this.canvas.height !== h) this.canvas.height = h;
      this.scaleX = this.scaleY = Math.min(cssW / LOGICAL_W, cssH / LOGICAL_H);
      this.offsetX = (cssW - LOGICAL_W * this.scaleX) / 2;
      this.offsetY = (cssH - LOGICAL_H * this.scaleY) / 2;
      this._staticDirty = true;
      this.renderFrame();
    }

    start() {
      if (this.destroyed || this.running) return;
      this.running = true;
      Ticker.add(this);
    }
    pause() { this.running = false; Ticker.remove(this); this.renderFrame(); }
    resume() { this.start(); }

    destroy() {
      if (this.destroyed) return;
      this.pause();
      this.destroyed = true;
      if (this._ro) this._ro.disconnect();
      if (IO) IO.unobserve(this.canvas);
      this.canvas.__rigController = null;
      this.chips.length = this.dust.length = this.smoke.length =
        this.sparks.length = this.ripples.length = 0;
      this.ctx && this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    setStatus(s) {
      s = normalizeStatus(s); if (this.destroyed || s === this.status) return;
      this.status = this.opts.status = s;
      this._staticDirty = true; this.notifyPhase(); this.renderFrame();
    }
    setDepth(m) {
      if (this.destroyed || !Number.isFinite(Number(m))) return;
      this.depth = Math.max(0, Number(m)); this.rodCount = Math.floor(this.depth / ROD_METERS);
      this.displayDepth = this.depth; this.depthFlash = 1;
      this.reportDepth(true); this.renderFrame();
    }
    setPlannedDepth(m) {
      if (this.destroyed || !Number.isFinite(Number(m))) return;
      this.opts.plannedDepth = Math.max(0, Number(m)); this.renderFrame();
    }
    getDepth() { return this.depth; }
    setSpeed(speed) { this.opts.speed = clamp(finite(speed, this.opts.speed), 0.1, 8); }
    setOptions(options = {}) {
      if (this.destroyed) return;
      if (options.status !== undefined) this.setStatus(options.status);
      if (options.plannedDepth !== undefined) this.setPlannedDepth(options.plannedDepth);
      if (options.initialDepth !== undefined) this.setDepth(options.initialDepth);
      if (options.speed !== undefined) this.setSpeed(options.speed);
      for (const key of ["autoAdvance","autoCycle","showDepth"]) if (key in options) this.opts[key] = !!options[key];
      if (options.machineName !== undefined) this.opts.machineName = String(options.machineName);
      if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(options.color || "")) this.opts.color = options.color;
      if (options.theme !== undefined) this.opts.theme = options.theme === "dark" ? "dark" : "light";
      if (options.quality !== undefined) this.opts.quality = options.quality === "low" ? "low" : "high";
      if (options.coreEveryRods !== undefined) this.opts.coreEveryRods = Math.max(1, Math.round(finite(options.coreEveryRods, 1)));
      for (const key of ["onDepthChange","onPhaseChange","onComplete","onNewHole"]) if (key in options) this.opts[key] = options[key];
      this._staticDirty = true; this.renderFrame();
    }
    getState() {
      const label = this.status === "pasif" ? "PARK HALİNDE" : this.status === "durak" ? "BEKLEME" : "AKTİF";
      const drilling = this.isDrilling();
      return { status:this.status, phase:this.phase, operation:this.opPhase, phaseLabel:label,
        depth:this.depth, plannedDepth:this.opts.plannedDepth, progress:this.opts.plannedDepth > 0 ? clamp(this.depth / this.opts.plannedDepth,0,1) : null,
        coreCount:this.coreCount, rodCount:this.rodCount, completed:this.completed,
        running:this.running, simulation:this.opts.autoAdvance, speed:this.opts.speed,
        telemetry:{ simulated:true, rpm:drilling?Math.round(680+Math.sin(this.time*2)*18):0, pressure:drilling?+(42+Math.sin(this.time*1.7)*1.4).toFixed(1):0, flow:drilling?+(28+Math.sin(this.time*2.3)*0.8).toFixed(1):0 } };
    }
    emitEvent(type, callback) {
      if (this.destroyed) return;
      const state = this.getState();
      if (typeof this.opts[callback] === "function") { try { this.opts[callback](state); } catch (e) { console.error("RigAnim callback:", e); } }
      if (typeof global.CustomEvent === "function") this.canvas.dispatchEvent(new CustomEvent("rig:"+type,{detail:state}));
    }
    reportDepth(force = false) {
      if (force && this.depth !== this._reportedDepth || Math.abs(this.depth-this._reportedDepth)>=0.02 || this.depth===this.opts.plannedDepth && this.depth!==this._reportedDepth) {
        this._reportedDepth=this.depth; this.emitEvent("depth","onDepthChange");
      }
    }
    notifyPhase() {
      const key=this.status+":"+this.opPhase+":"+this.phase;
      if (key!==this._reportedPhase) { this._reportedPhase=key; this.emitEvent("phase","onPhaseChange"); }
    }
    newHole(plannedDepth) {
      if (this.destroyed) return;
      if (Number.isFinite(Number(plannedDepth))) this.opts.plannedDepth=Math.max(0,Number(plannedDepth));
      this.depth=this.displayDepth=this.coreCount=this.rodCount=0;
      this.completed=this.completionPending=false;this._reportedDepth=0;
      this.rodVis=1;this.walkX=0;this.erect=0;this.rackRods=4;
      this.man.x=44;this.man.trayTimer=0;
      this.opPhase="raise";this.opT=0;this.phase="drill";this.phaseT=0;
      this.headY=this.headTop();this.chips=[];this.dust=[];this.smoke=[];this.sparks=[];
      this.emitEvent("newhole","onNewHole");this.notifyPhase();this.renderFrame();
    }

    /* ---------- geometri yardımcıları ---------- */
    erectEase() { return easeInOut(clamp(this.erect, 0, 1)); }
    curMastLen() { return this.v.mastLen * (0.55 + 0.45 * this.erectEase()); }
    headTop() { return -(this.curMastLen() - 46); }
    mastSway() {
      return this.isDrilling() ? Math.sin(this.time * 7.1) * 0.045 : 0;
    }
    mastAngleDeg() {
      return LEAN_DEG + this.mastSway() + (1 - this.erectEase()) * TILT_DOWN;
    }
    headWorld() {
      const a = this.mastAngleDeg() * RAD;
      return {
        x: BASE_X + this.walkX - this.headY * Math.sin(a),
        y: BASE_Y + this.headY * Math.cos(a)
      };
    }
    isDrilling() {
      return this.status === "aktif" && this.opPhase === "work" &&
        this.phase === "drill" && this.erect > 0.985;
    }

    /* ---------- güncelleme ---------- */
    frame(dt) {
      if (!this.running || this.destroyed) return;
      this.update(dt * this.opts.speed);
      if (this.visible) this.renderFrame();
    }

    update(dt) {
      dt = clamp(finite(dt), 0, 0.4);
      this.time += dt;
      this.displayDepth = lerp(this.displayDepth, this.depth, clamp(dt * 6, 0, 1));
      this.depthFlash = Math.max(0, this.depthFlash - dt * 1.6);

      // mast kurulum/indirme hedefi
      const wantUp = this.status !== "pasif" &&
        !["lower", "walkout", "walkin"].includes(this.opPhase);
      const target = wantUp ? 1 : 0;
      this.erect += clamp(target - this.erect, -dt / 2.4, dt / 2.4);

      const targetSpin = this.isDrilling() ? 10 : 0;
      this.spinSpeed = lerp(this.spinSpeed, targetSpin, clamp(dt * 4, 0, 1));
      this.spin += this.spinSpeed * dt;

      // operasyon yaşam döngüsü
      if (this.status === "aktif") this.updateOp(dt);

      if (this.status === "aktif" && this.opPhase === "work" && this.erect > 0.985) {
        this.updateCycle(dt);
      } else if (this.status !== "durak") {
        const park = (this.status === "durak" && this.erect > 0.97) ? -112 : this.headTop();
        this.headY = lerp(this.headY, park, clamp(dt * 3, 0, 1));
      }

      // efekt üretimi
      if (this.isDrilling()) {
        if (this.opts.quality !== "low") {
          this.emit("chip", this.chips, dt, 4, 10, () => this.mkChip());
          this.emit("dust", this.dust, dt, 1, 8, () => this.mkDust());
        }
        this._accRip = (this._accRip || 0) + dt * 1.6;
        if (this._accRip >= 1 && this.ripples.length < 4) {
          this._accRip = 0;
          this.ripples.push({ age: 0, life: 1.3 });
        }

        // dönüş suyu akışı
        for (let i = 0; i < this.flow.length; i++)
          this.flow[i] = (this.flow[i] + dt * 0.55) % 1;
      }
      const walking = this.opPhase === "walkout" || this.opPhase === "walkin";
      if (walking) {
        this.emit("wdust", this.dust, dt, 6, 10, () => this.mkWalkDust());
      }
      if (this.status !== "pasif" && this.opts.quality !== "low" && this.opPhase !== "done") {
        const rate = (this.status === "aktif" && this.opPhase !== "done") ? 3.6 : 1.1;
        this.emit("smoke", this.smoke, dt, rate, 12, () => this.mkSmoke());
      }
      this.stepParticles(dt);
      this.updateOperator(dt);
      this.reportDepth();this.notifyPhase();
    }

    updateOp(dt) {
      switch (this.opPhase) {
        case "work": break;
        case "tripout": {
          this.opT += dt;
          const t = clamp(this.opT / 3.0, 0, 1);
          this.rodVis = 1 - t;
          this.rackRods = Math.min(4, 1 + Math.floor(t * 4));
          if (t >= 1) {
            this.rodVis = 0;
            this.opPhase = this.opts.autoCycle ? "lower" : "done";
            this.opT = 0;
          }
          break;
        }
        case "lower":
          if (this.erect <= 0.01) { this.opPhase = "walkout"; this.opT = 0; }
          break;
        case "walkout":
          this.walkX += dt * 34;
          if (this.walkX > 210) {
            // yeni kuyu: sahaya soldan giriş
            this.depth = 0; this.displayDepth = 0;
            this.coreCount = 0; this.rodCount = 0;
            this.completed=false;this.completionPending=false;this._reportedDepth=0;
            this.emitEvent("newhole","onNewHole");
            this.walkX = -210;
            this.opPhase = "walkin";
          }
          break;
        case "walkin":
          this.walkX += dt * 40;
          if (this.walkX >= 0) {
            this.walkX = 0;
            this.rodVis = 1;
            this.opPhase = "raise";
          }
          break;
        case "raise":
          if (this.erect >= 0.99) {
            this.opPhase = "work";
            this.phase = "drill"; this.phaseT = 0;
          }
          break;
        case "done": break;
      }
    }

    updateCycle(dt) {
      let remaining=dt;
      while (remaining>0.000001 && this.opPhase==="work") {
        const def=PHASES[this.phase], step=Math.min(remaining,Math.max(0,def.dur-this.phaseT));
        this.phaseT+=step;remaining-=step;
        const t=clamp(this.phaseT/def.dur,0,1),top=this.headTop();
        if (this.phase==="drill") {
          this.headY=lerp(top,HEAD_BOT,easeInOut(t));
          if (this.opts.autoAdvance) {
            this.depth+=ROD_METERS/def.dur*step;
            if (this.opts.plannedDepth>0 && this.depth>=this.opts.plannedDepth-1e-8) {
              this.depth=this.opts.plannedDepth;this.completionPending=true;
              this.phaseT=def.dur;
            }
          }
        } else if (this.phase==="lift") this.headY=lerp(HEAD_BOT,top,easeOutCubic(t));
        else this.headY=top;
        if (this.phaseT+1e-8<def.dur) break;
        this.phaseT=0;
        if (this.phase==="drill") {
          this.rodCount++;this.phase="lift";
        } else if (this.phase==="lift") this.phase=(this.completionPending || this.rodCount%this.opts.coreEveryRods===0)?"wl_down":"rodswing";
        else if (this.phase==="wl_down") this.phase="wl_grab";
        else if (this.phase==="wl_grab") this.phase="wl_up";
        else if (this.phase==="wl_up") { this.phase="core_transfer";this.man.trayTimer=PHASES.core_transfer.dur;this.depthFlash=1; }
        else if (this.phase==="core_transfer") {
          this.coreCount++;this.man.trayTimer=0;
          if (this.completionPending) {
            this.completed=true;this.depthFlash=1;this.opPhase="tripout";this.opT=0;
            this.emitEvent("complete","onComplete");
          } else this.phase="rodswing";
        } else if (this.phase==="rodswing") { this.rackRods=this.rackRods>1?this.rackRods-1:4;this.phase="clamp"; }
        else if (this.phase==="clamp") this.phase="drill";
        this.notifyPhase();
      }
    }

    /* ---------- operatör ---------- */
    updateOperator(dt) {
      const m = this.man;
      if (this.status === "aktif") m.trayTimer = Math.max(0, m.trayTimer - dt);

      const walking = ["lower", "walkout", "walkin", "raise"].includes(this.opPhase);
      m.present = this.status !== "pasif" && !walking && this.opPhase !== "done";

      if (!m.present) return;
      if (this.status === "durak") { m.moving=false; return; }

      if (this.phase === "core_transfer" && this.status === "aktif") m.tx = TRAY.x + 8;                  // karot taşıma
      else if (this.status === "durak") m.tx = 52;               // yaslanma
      else if (this.opPhase === "tripout") m.tx = 58;            // mast dibi
      else if (this.phase === "rodswing") m.tx = 58;
      else m.tx = 42;                                            // kumanda paneli

      const dx = m.tx - m.x;
      const sp = clamp(dx, -dt * 48, dt * 48);
      m.x += sp;
      m.moving = Math.abs(dx) > 1;
      if (m.moving) m.step += dt * 9;
    }

    /* ---------- parçacıklar ---------- */
    emit(key, arr, dt, rate, cap, mk) {
      const k = "_acc_" + key;
      this[k] = (this[k] || 0) + dt * rate;
      while (this[k] >= 1) {
        this[k] -= 1;
        if (arr.length < cap) arr.push(mk());
      }
    }
    mkChip() {
      const ang = (70 + Math.random() * 110) * RAD;
      const sp = 5 + Math.random() * 9;
      return { x: BASE_X, y: BASE_Y, vx: Math.cos(ang) * sp, vy: -Math.sin(ang) * sp * 0.7,
        age: 0, life: 0.7 + Math.random() * 0.5, r: 0.45 + Math.random() * 0.5,
        c: Math.random() > 0.45 ? "#b59a76" : "#5d646f" };
    }
    mkDust() {
      return { x: BASE_X + (Math.random() * 18 - 9), y: BASE_Y - 2,
        vx: Math.random() * 8 - 4, vy: -7 - Math.random() * 7,
        age: 0, life: 1.4 + Math.random() * 0.9, r: 3 + Math.random() * 4 };
    }
    mkWalkDust() {
      const w = this.v.bodyW + 14;
      const x0 = 96 - w / 2 + 14 + this.walkX;
      const rear = this.opPhase === "walkout" ? x0 : x0 + w;
      return { x: rear + (Math.random() * 10 - 5), y: 236 + Math.random() * 4,
        vx: (this.opPhase === "walkout" ? -1 : 1) * (6 + Math.random() * 8),
        vy: -4 - Math.random() * 5,
        age: 0, life: 0.9 + Math.random() * 0.6, r: 2.5 + Math.random() * 3 };
    }
    mkSmoke() {
      return { x: 96 + this.v.bodyW / 2 + 14 - 19 + this.walkX + Math.random() * 2, y: 150,
        vx: -3 + Math.random() * 7, vy: -13 - Math.random() * 9,
        age: 0, life: 1.6 + Math.random() * 1.1, r: 2.6 + Math.random() * 4 };
    }
    mkSpark() {
      const ang = (60 + Math.random() * 60) * RAD;
      const sp = 50 + Math.random() * 55;
      return { x: BASE_X, y: BASE_Y, vx: Math.cos(ang) * sp * (Math.random() > 0.5 ? 1 : -1),
        vy: -Math.sin(ang) * sp, age: 0, life: 0.22 + Math.random() * 0.2 };
    }
    stepParticles(dt) {
      for (const p of this.chips) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 80 * dt; }
      for (const d of this.dust) { d.age += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.r += dt * 4; }
      for (const s of this.smoke) { s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 4.5; }
      for (const k of this.sparks) { k.age += dt; k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 160 * dt; }
      for (const r of this.ripples) r.age += dt;
      this.chips = this.chips.filter(p => p.age < p.life);
      this.dust = this.dust.filter(p => p.age < p.life);
      this.smoke = this.smoke.filter(p => p.age < p.life);
      this.sparks = this.sparks.filter(p => p.age < p.life);
      this.ripples = this.ripples.filter(p => p.age < p.life);
    }

    /* ---------- statik katman ---------- */
    buildStatic() {
      if (!this._static) this._static=document.createElement("canvas");
      const c=this._static.getContext("2d"),P=PALETTES[this.opts.theme];
      this._static.width=this.canvas.width;this._static.height=this.canvas.height;
      c.fillStyle=P.sky;c.fillRect(0,0,this._static.width,this._static.height);
      c.setTransform(this.dpr*this.scaleX,0,0,this.dpr*this.scaleY,this.offsetX*this.dpr,this.offsetY*this.dpr);
      const sky=c.createLinearGradient(0,0,0,GROUND_Y);sky.addColorStop(0,P.sky);sky.addColorStop(1,P.horizon);c.fillStyle=sky;c.fillRect(0,0,200,320);
      c.fillStyle=P.line;
      for(let y=46;y<220;y+=12)for(let x=8;x<200;x+=12)c.fillRect(x,y,.6,.6);
      poly(c,[[0,210],[15,191],[39,203],[76,164],[98,182],[121,173],[157,199],[185,186],[200,195],[200,242],[0,242]],P.far);
      poly(c,[[0,225],[30,209],[49,216],[86,195],[112,213],[145,200],[168,217],[200,207],[200,243],[0,243]],P.mountain);
      poly(c,[[76,164],[98,182],[88,177],[79,183],[74,178],[64,183]],this.opts.theme==="dark"?"#42606b":"#edf4f3");
      poly(c,[[30,209],[49,216],[40,225],[25,222],[0,236],[0,225]],P.ground);
      const terrain=c.createLinearGradient(0,227,0,246);terrain.addColorStop(0,P.ground);terrain.addColorStop(1,P.rock[0]);c.fillStyle=terrain;c.fillRect(0,237,200,9);
      // Schematic strata. Geometry represents no specific lithology or scale.
      poly(c,[[0,245],[200,245],[200,257],[155,260],[110,255],[70,263],[0,256]],P.rock[0]);
      poly(c,[[0,256],[70,263],[110,255],[155,260],[200,257],[200,279],[136,274],[84,284],[0,271]],P.rock[1]);
      poly(c,[[0,271],[84,284],[136,274],[200,279],[200,320],[0,320]],P.rock[2]);
      line(c,[[0,256],[70,263],[110,255],[155,260],[200,257]],P.line,.6);
      line(c,[[0,271],[84,284],[136,274],[200,279]],P.line,.6);
      const rnd=seedFrom(this.opts.machineName+"geology");
      for(let i=0;i<110;i++) { const x=rnd()*200,y=246+rnd()*43;c.fillStyle=P.line;c.fillRect(x,y,.5+rnd(),.5); }
      line(c,[[120,248],[131,261],[140,278],[145,288]],this.opts.theme==="dark"?"#b49a61":"#ac9972",2.5);
      line(c,[[126,254],[119,264],[125,272]],this.opts.theme==="dark"?"#b49a61":"#ac9972",1);
      line(c,[[0,243],[200,243]],P.line,1);
      c.save();c.translate(BASE_X,BASE_Y);c.rotate(LEAN_DEG*RAD);
      box(c,-4,0,8,44,2,"#15232b");line(c,[[-4,0],[-4,43]],"#607987",.6);
      box(c,-5.5,-9,11,12,1.5,"#334750");box(c,-5.5,-7,11,2,1,this.opts.color);
      c.restore();
      box(c,PIT.x,PIT.y,PIT.w,PIT.h,3,"#203c44");
      line(c,[[PIT.x,PIT.y+1],[PIT.x+PIT.w,PIT.y+1]],"#92adb0",1.2);
      box(c,TRAY.x,TRAY.y,TRAY.w,TRAY.h,1.5,"#75878b");box(c,TRAY.x+1.5,TRAY.y+1.5,TRAY.w-3,TRAY.h-3,1,"#d0c4a1");
      for(let i=1;i<6;i++)line(c,[[TRAY.x+i*TRAY.w/6,TRAY.y+1],[TRAY.x+i*TRAY.w/6,TRAY.y+TRAY.h-1]],"#7a816e",.6);
      for(const x of [12,188]) { box(c,x-2,233,4,9,1,"#f68a40");box(c,x-2,236,4,1.5,0,"#ffe7cb");box(c,x-3.5,241,7,1.5,1,"#334850"); }
      line(c,[[91,273],[111,273]],P.muted,.5);label(c,"ŞEMATİK KESİT",114,275,4.1,P.muted,600);
      this._staticDirty=false;
    }

    renderFrame() {
      if (this.destroyed) return;
      const ctx = this.ctx;
      if (this._staticDirty) this.buildStatic();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this._static, 0, 0);
      ctx.setTransform(this.dpr * this.scaleX, 0, 0, this.dpr * this.scaleY, this.offsetX * this.dpr, this.offsetY * this.dpr);

      ctx.save();ctx.beginPath();ctx.rect(0,0,LOGICAL_W,LOGICAL_H);ctx.clip();

      this.drawIsometricRig(ctx);
      this.drawHUD(ctx);
      ctx.restore();
    }

    drawIsometricRig(c) {
      const accent = this.opts.color;
      const top = shade(accent, 1.15), side = shade(accent, .82), end = shade(accent, .66);
      c.save();
      c.translate(0, 116);
      c.scale(LOGICAL_W / 320, LOGICAL_W / 320);
      // One orthographic projection for the chassis, drill axis and accessories.
      const angle=90 - this.mastAngleDeg()*Math.PI/180;
      const cos=Math.cos(angle), sin=Math.sin(angle);
      const pivot=sin>=0 ? 110-Math.min(110,30/Math.max(.001,sin))
        : -114+Math.min(114,30/Math.max(.001,-sin));
      const rail=(x,y,z)=>[19+(x-pivot)*cos+z*sin,y,35-(x-pivot)*sin+z*cos];
      const iso=([x,y,z])=>[Math.sqrt(3)/2*(x-y),.5*(x+y)-z];
      const bounds=[rail(-118,-10,20),rail(136,0,12),rail(-118,12,20),[-68,23,50],[-68,26,0],[106,50,0],[24,-24,0]].map(iso);
      const xs=bounds.map(p=>p[0]), ys=bounds.map(p=>p[1]);
      const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
      const zoom=Math.min(1.42,280/(right-left),174/(low-high));
      const project=point=>{
        const [u,v]=iso(point);
        return [160+zoom*(u-(left+right)/2),122+zoom*(v-(high+low)/2)];
      };
      const face = (points,fill) => poly(c,points.map(project),fill);
      const stroke = (a,b,color,width) => line(c,[project(a),project(b)],color,width);
      const world = (x,y,z) => [x,y,z];
      function block(x,y,z,w,d,h,colors,transform=world) {
        const p = (i,j,k) => transform(x+i*w,y+j*d,z+k*h);
        face([p(0,1,0),p(1,1,0),p(1,1,1),p(0,1,1)],colors[1]);
        face([p(1,0,0),p(1,1,0),p(1,1,1),p(1,0,1)],colors[2]);
        face([p(0,0,1),p(1,0,1),p(1,1,1),p(0,1,1)],colors[0]);
      }
      const machinePanels=[top,side,end], black=["#444044","#29272a","#17171b"], metal=["#f2f1ed","#b7bbca","#858a99"];
      // The tray stays at the collar when the crawler moves to another hole.
      block(71,31,0,35,15,2,["#e1a347","#aa712b","#87592b"]);
      const cores=Math.min(this.coreCount,4);
      for(let i=0;i<4;i++){
        stroke([73,33+i*3,2],[104,33+i*3,2],"#805c32",1.4);
        if(i<cores) stroke([74,33+i*3,3],[102,33+i*3,3],"#e7d6b1",2.1);
      }
      c.save();
      c.translate(this.walkX*1.65,0);
      // Tight contact shadows keep the rig legible on any host surface.
      c.fillStyle="rgba(18,25,32,.10)";
      for(const y of [-15,18]){
        const [u,v]=project([-22,y,0]);
        c.beginPath(); c.ellipse(u,v,49,6.2,Math.PI/6,0,Math.PI*2); c.fill();
      }
      const track = (y) => {
        const outline=[];
        for(const [x,start] of [[13,-90],[-57,90]]){
          for(let i=0;i<=12;i++){
            const a=(start+i*15)*Math.PI/180;
            outline.push([x+9*Math.cos(a),8+8*Math.sin(a)]);
          }
        }
        const ring = (offset) => outline.map(([x,z])=>[x,y+offset,z]);
        face(ring(0),"#232226");
        for(let i=0;i<outline.length;i++){
          const j=(i+1)%outline.length, [x,z]=outline[i], [u,v]=outline[j];
          face([[x,y,z],[u,y,v],[u,y+10,v],[x,y+10,z]],i%2?"#343136":"#3c383c");
        }
        face(ring(10),"#252327");
        c.lineCap="round";
        stroke([-57,y+10,8],[13,y+10,8],end,7.4);
        if(this.opts.quality==="high"){
          for(let x=-56+(Math.abs(this.walkX)%5);x<=13;x+=5){
            stroke([x,y,16.1],[x,y+10,16.1],"#5a6064",.68);
          }
          for(let x=-56;x<=14;x+=14){
            const [u,v]=project([x,y+10,8]);
            c.beginPath(); c.ellipse(u,v,2.7,3.5,-.48,0,Math.PI*2); c.fillStyle="#495157"; c.fill();
            bolt(c,u,v,1);
          }
        }
        c.lineCap="butt";
      }
      track(-22);
      block(-58,-15,11,76,32,9,black);
      track(12);
      block(-66,-20,18,88,38,8,machinePanels);
      block(-66,-18,26,40,34,21,machinePanels);
      block(-24,-15,26,36,30,15,machinePanels);
      if(this.opts.quality==="high"){
        block(-62,-14,47,30,22,1.4,[shade(accent,.94),shade(accent,.77),shade(accent,.62)]);
        for(let i=0;i<6;i++)stroke([-59+i*4,-11,48.5],[-59+i*4,5,48.5],shade(accent,.48),1.2);
        for(let i=0;i<7;i++)stroke([-61+i*3,16.1,31],[-61+i*3,16.1,41],shade(accent,.58),1.15);
        block(-22,15,28,14,2,10,black);
        stroke([-20,17.2,34],[-12,17.2,34],"#879696",1.8);
      }
      stroke([-24,7,25],rail(pivot-15,7,-2),"#535052",5);
      stroke([-24,7,25],rail(pivot-10,7,-2),"#cdd0cc",2.3);
      block(-114,-7,0,232,14,5,machinePanels,rail);
      for(const y of [-6,5])block(-113,y,5,228,2.5,3,metal,rail);
      block(-103,-5,8,62,8,7,metal,rail);
      block(105,-10,0,10,20,13,machinePanels,rail);
      block(117,-17,-5,7,34,5,black,rail);
      const feed=clamp((this.headY-this.headTop())/(HEAD_BOT-this.headTop()),0,1);
      const head=-43+79*feed;
      const t=clamp(this.phaseT/PHASES[this.phase].dur,0,1);
      const jaw=this.phase==="drill"?0:this.phase==="clamp"?1-easeInOut(t):1;
      for(const sign of [-1,1]){
        const y=sign*(3.3+3*(1-jaw));
        block(108,y-1.6,10,6,3.2,4,black,rail);
      }
      const joint=["drill","clamp"].includes(this.phase)?head+19:
        -24+79*clamp((HEAD_BOT-this.headTop())/(HEAD_BOT-this.headTop()),0,1);
      stroke(rail(joint,0,10),rail(114+18*this.rodVis,0,10),"#595763",3.2);
      stroke(rail(joint,0,11),rail(114+18*this.rodVis,0,11),"#d5d6df",1.2);
      block(head-13,-9,7,24,18,13,black,rail);
      block(head-11,-7,20,16,14,1.3,["#596068","#394046","#25292d"],rail);
      block(head+10,-5,8,9,10,7,metal,rail);
      if(this.opts.quality==="high"){
        // Flexible hydraulic lines bow as the carriage moves along the mast.
        for(const y of [8.5,10.5]){
          const a=project(rail(-56,y,8)), b=project(rail(head-10,y,15));
          const p=project(rail(-52,y+6,-9)), q=project(rail(head-15,y+4,-6));
          c.beginPath(); c.moveTo(...a); c.bezierCurveTo(...p,...q,...b);
          c.strokeStyle="#353d43"; c.lineWidth=1.4; c.stroke();
        }
        for(const x of [-9,3]){
          const p=project(rail(head+x,9.1,16)); bolt(c,...p,.8);
        }
      }
      for(let i=0;i<3;i++){
        const a=this.spin+i*2*Math.PI/3;
        const p=project(rail(head+19,3*Math.cos(a),11+2.4*Math.sin(a)));
        bolt(c,p[0],p[1],1.35);
      }
      if(this.phase.startsWith("wl_")){
        const f=this.phase==="wl_down"?t:this.phase==="wl_up"?1-t:1;
        stroke(rail(-102,0,13),rail(-36+145*f,0,13),"#3d3937",.9);
        stroke(rail(-36+145*f,0,13),rail(-29+145*f,0,13),"#e6ded3",2.6);
      }
      if(this.phase==="rodswing"){
        const gap=20*(1-easeInOut(t));
        stroke(rail(head+19,gap,10+gap*.55),rail(joint,gap*.25,10+gap*.18),"#e9e9ef",2.6);
      }
      if(this.phase==="core_transfer" && this.opPhase==="work"){
        const p=rail(head+20,0,14), f=easeInOut(t);
        const start=p.map((v,i)=>lerp(v,[74,33+3*(cores%4),3][i],f));
        start[2]+=12*Math.sin(Math.PI*f);
        stroke(start,[start[0]+28,start[1],start[2]],"#e7d6b1",2.5);
      }
      c.restore();
      c.restore();
    }

    drawHUD(ctx) {
      const P=PALETTES[this.opts.theme],state=this.getState();
      if(this._ownsAria && this.canvas.getAttribute("aria-label")!==this.opts.machineName)this.canvas.setAttribute("aria-label",this.opts.machineName);
      if(!this.opts.showDepth)return;
      box(ctx,7,288,186,26,4,P.panel);
      const percent=state.progress===null?null:Math.round(state.progress*100);
      label(ctx,"DERİNLİK",14,296,4.3,P.muted,700);
      ctx.font="700 10px ui-monospace,Consolas,monospace";ctx.fillStyle=P.ink;ctx.fillText(this.displayDepth.toFixed(1),14,308);
      const length=ctx.measureText(this.displayDepth.toFixed(1)).width;label(ctx,"m",16+length,308,5.8,P.muted,600);
      ctx.textAlign="right";label(ctx,this.opts.plannedDepth>0?"HEDEF "+this.opts.plannedDepth.toFixed(0)+" m":"HEDEF TANIMSIZ",185,296,4.3,P.muted,600);
      label(ctx,percent===null?"—":percent+"%",185,307,8,P.ink,700);ctx.textAlign="left";
      box(ctx,80,304,75,2.5,1,P.line);if(state.progress!==null)box(ctx,80,304,75*state.progress,2.5,1,this.opts.color);
    }
  }

  const RigAnim = {
    version: "3.0.0",
    mount(canvasElement, options) {
      if (!canvasElement || !canvasElement.getContext) {
        throw new Error("RigAnim.mount requires a canvas element.");
      }
      return new RigController(canvasElement, options);
    }
  };

  global.RigAnim = RigAnim;
  if (typeof module !== "undefined" && module.exports) module.exports = RigAnim;
})(typeof window !== "undefined" ? window : globalThis);

export const RigAnim = globalThis.RigAnim;
export default globalThis.RigAnim;
