/**
 * DDH TAKIP — Isometric Rig Animation Engine 4.0
 * Dependency-free Canvas 2D renderer. ES module, browser only.
 * Compatible: mount, start, pause, resume, destroy, resize, setStatus,
 * setDepth, setPlannedDepth, getDepth, newHole.
 * New: setOptions, setSpeed, getState, theme, quality, speed,
 * coreEveryRods, onDepthChange, onPhaseChange, onComplete, onNewHole.
 * Events: rig:depth, rig:phase, rig:complete, rig:newhole (on canvas).
 * autoAdvance is illustrative simulation; use false for real telemetry.
 * Orthographic isometric scene with synchronized drill feed and tool handling.
 */
(function (global) {
  "use strict";

  const LOGICAL_W = 320;
  const LOGICAL_H = 258;
  const DPR_MAX = 3;
  const ROD_METERS = 3;
  const STATES = new Set(["aktif", "durak", "pasif"]);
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
    const raw = String(hex || "#ffbd27").replace("#", "");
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
  const shade = (hex, f) => {
    const c = hexToRgb(hex);
    const m = v => clamp(Math.round(v * f), 0, 255);
    return `rgb(${m(c.r)},${m(c.g)},${m(c.b)})`;
  };
  const normalizeStatus = s => (STATES.has(s) ? s : "pasif");
  const finite = (v, fallback = 0) => Number.isFinite(Number(v)) ? Number(v) : fallback;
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
    drill: { dur: 4.5 },
    hold: { dur: .65 },
    lift:     { dur: 0.7 },
    wl_down:  { dur: 0.55 },
    wl_grab:  { dur: 0.3 },
    wl_up:    { dur: 1.1 },
    core_transfer: { dur: 3.6 },
    rodswing: { dur: 1.1 },
    clamp:    { dur: 0.35 }
  };
  const titles={drill:"Delgi", hold:"Çene kapanıyor", lift:"Başlık geri çekiliyor", wl_down:"Overshot iniyor", wl_grab:"İç tüp yakalanıyor", wl_up:"İç tüp çekiliyor", core_transfer:"Karot sandığa alınıyor", rodswing:"Tij ekleniyor", clamp:"Tij bağlanıyor", raise:"Kızak kuruluyor",tripout:"Takım çekiliyor",lower:"Kızak indiriliyor",walkin:"Kuyuya yaklaşma",walkout:"Kuyu değişimi",done:"Kuyu tamamlandı"};
  const numeric=v=>v!==null && v!=="" && Number.isFinite(Number(v));
  const bearing = value => numeric(value) ? ((Number(value)%360)+360)%360 : null;
  const trNumber = new Intl.NumberFormat("tr-TR",{maximumFractionDigits:2});
  const istanbulTime = new Intl.DateTimeFormat("tr-TR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Istanbul"});
  const signedDip = value => (value>0?"+":"")+trNumber.format(value)+"°";
  function timestamp(value){
    if(value==null || value==="")return null;
    const ms=new Date(value).getTime();
    return Number.isFinite(ms)?ms:null;
  }
  function surveyAt(data){
    if(!data || !numeric(data.depth) || data.depth<0 || bearing(data.azimuth)===null ||
      !numeric(data.dip) || Math.abs(data.dip)>90)return null;
    return {depth:Number(data.depth),azimuth:bearing(data.azimuth),dip:Number(data.dip)};
  }
  function recoveredRun(data){
    if(!data || ![data.from,data.to,data.recovered].every(numeric))return null;
    const from=Number(data.from),to=Number(data.to),recovered=Number(data.recovered);
    if(from<0 || to<=from || recovered<0)return null;
    return {from,to,recovered,advance:to-from,tcr:100*recovered/(to-from)};
  }
  // Polar equal-area net. Upper and lower hemispheres share the displayed bearing.
  function drawStereonet(c, x, y, size, state, dark=false, compact=false){
    const ink=dark?"#e6eef0":"#29383c";
    const grid=dark?"#91a1ab":"#718288";
    const accent=dark?"#ffa94b":"#ab540c", measured=dark?"#62d6cf":"#007773";
    const rad=Math.PI/180, R=compact?75:73;
    const point=(a,r)=>[Math.sin(a*rad)*r,-Math.cos(a*rad)*r];
    const radius=d=>R*Math.SQRT2*Math.sin((90-Math.abs(d))*rad/2);
    const ring=(r,color,width)=>{
      c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.strokeStyle=color;c.lineWidth=width;c.stroke();
    };
    c.save();c.translate(x,y);c.scale(size/112,size/112);
    c.textAlign="center";c.textBaseline="middle";
    ring(100,ink,.8);ring(R,grid,.65);
    for(let a=0;a<360;a+=compact?10:1){
      const major=a%10===0;
      line(c,[point(a,100),point(a,major?94:a%5===0?96:98)],major?ink:grid,major?.65:.35);
      if(major){
        if(a%(compact?30:10)===0)line(c,[point(a,radius(75)),point(a,R)],grid,.38);
        if(!compact){
          const p=point(a,89),q=point(a,80);
          c.font=(a%90===0?"bold ":"")+"4.4px system-ui";c.fillStyle=a%90===0?measured:ink;c.fillText(String(a),...p);
          c.font="3.8px system-ui";c.fillStyle=grid;c.fillText(String((360-a)%360),...q);
        }
      }
    }
    for(const dip of [30,60,75])ring(radius(dip),grid,.55);
    for(const [a,t] of [[0,"K"],[90,"D"],[180,"G"],[270,"B"]]){
      c.font="bold "+(compact?15:5.8)+"px system-ui";c.fillStyle=ink;c.fillText(t,...point(a,107));
    }
    function mark(az,dip,color,survey){
      if(az===null || !Number.isFinite(az))return;
      const r=radius(dip), [u,v]=point(az,r);
      c.setLineDash(survey?[2,1.5]:[]);
      if(Math.abs(dip)<90)line(c,[[0,0],point(az,R)],color,compact?2:.95);
      c.setLineDash([]);c.beginPath();
      const k=compact?(survey?4:6):(survey?1.8:3.2);
      if(survey){c.moveTo(u,v-k);c.lineTo(u+k,v);c.lineTo(u,v+k);c.lineTo(u-k,v);c.closePath();}
      else c.arc(u,v,k,0,2*Math.PI);
      c.strokeStyle=c.fillStyle=color;c.lineWidth=compact?2:.95;
      if(dip<=0)c.fill();c.stroke();
    }
    mark(state.azimuth,state.dip,accent,false);
    if(state.survey)mark(state.survey.azimuth,state.survey.dip,measured,true);
    c.restore();
  }
  const HEAD_BOT = -56;

  // operasyon (yaşam döngüsü) faz etiketleri — HUD'da gösterilir
  class RigController {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.netCanvas=options.stereonetCanvas || null;
      this.ctx = canvas.getContext("2d");
      if (!this.ctx) throw new Error("RigAnim requires a Canvas 2D context.");
      if (canvas.__rigController) canvas.__rigController.destroy();
      canvas.__rigController = this;

      this.opts = {
        status: normalizeStatus(options.status || "pasif"),
        machineName: String(options.machineName || "DDH RIG"),
        color: /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(options.color || "") ? options.color : "#ffbd27",
        showDepth: options.showDepth !== false,
        initialDepth: Math.max(0, finite(options.initialDepth)),
        plannedDepth: Math.max(0, finite(options.plannedDepth)),
        autoAdvance: options.mode==="demo" || (!options.mode && options.autoAdvance===true),
        azimuth:bearing(options.azimuth),
        dip: numeric(options.dip)?clamp(Number(options.dip),-90,90):-60,
        view: options.view==="card"?"card":"detail",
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

      this.clearFieldDetails();
      this.fieldPhase=null; this.strokeEnd=HEAD_BOT; this.headY=this.headTop();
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
      this.tallCard = this.opts.view === "card" && cssH / cssW >= 1.25;
      this.layoutHeight = this.tallCard ? Math.min(520, LOGICAL_W * cssH / cssW) : LOGICAL_H;
      this.scaleX = this.scaleY = Math.min(cssW / LOGICAL_W, cssH / this.layoutHeight);
      this.offsetX = (cssW - LOGICAL_W * this.scaleX) / 2;
      this.offsetY = (cssH - this.layoutHeight * this.scaleY) / 2;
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
      this.ctx && this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    setStatus(s) {
      s = normalizeStatus(s); if (this.destroyed || s === this.status) return;
      this.status = this.opts.status = s;
      this._staticDirty = true; this.notifyPhase(); this.renderFrame();
    }
    setDepth(m) {
      if (this.destroyed || !Number.isFinite(Number(m))) return;
      if(!this.opts.autoAdvance){this.setFieldRecord({depth:m});return;}
      this.depth = Math.max(0, Number(m)); this.rodCount = Math.floor(this.depth / ROD_METERS);
      this.displayDepth = this.depth; this.depthFlash = 1;
      this.reportDepth(true); this.renderFrame();
    }
    setPlannedDepth(m) {
      if (this.destroyed || !Number.isFinite(Number(m))) return;
      this.opts.plannedDepth = Math.max(0, Number(m)); this.renderFrame();
    }
    getDepth() { return this.depth; }
    clearFieldDetails(){
      this.recordedAt=null;this.recordTimeText="";this.survey=null;this.run=null;this.stop=null;
    }
    setFieldRecord(data={}) {
      if(this.destroyed || this.opts.autoAdvance)return;
      if("azimuth" in data)this.opts.azimuth=bearing(data.azimuth);
      if("survey" in data)this.survey=surveyAt(data.survey);
      if("run" in data)this.run=recoveredRun(data.run);
      if("recordedAt" in data){
        this.recordedAt=timestamp(data.recordedAt);
        this.recordTimeText=this.recordedAt===null?"":istanbulTime.format(this.recordedAt);
      }
      if("stop" in data){
        const item=data.stop,start=timestamp(item?.startedAt);
        this.stop=item && start!==null && String(item.reason||"").trim()?{startedAt:start,reason:String(item.reason).trim()}:null;
      }
      if(data.status && data.status!=="durak")this.stop=null;
      if(numeric(data.plannedDepth))this.opts.plannedDepth=Math.max(0,Number(data.plannedDepth));
      if(numeric(data.dip)) this.opts.dip=clamp(Number(data.dip),-90,90);
      if(data.status!==undefined)this.status=this.opts.status=normalizeStatus(data.status);
      if(data.phase!==undefined){
        this.fieldPhase=Object.hasOwn(PHASES,data.phase)?data.phase:null;
        this.phase=this.fieldPhase || "drill";
        this.phaseT=0;
      }
      if(numeric(data.depth)){
        this.depth=this.displayDepth=Math.max(0,Number(data.depth));
        this.rodCount=Math.floor(this.depth/ROD_METERS);
      }
      if(numeric(data.phaseProgress))this.phaseT=clamp(Number(data.phaseProgress),0,1)*PHASES[this.phase].dur;
      else if(this.fieldPhase==="drill" && numeric(data.depth))this.phaseT=(this.depth%ROD_METERS)/ROD_METERS*PHASES.drill.dur;
      const t=this.phaseT/PHASES[this.phase].dur;
      const feed=this.fieldPhase==="drill"?t:this.fieldPhase==="hold"?1:this.fieldPhase==="lift"?1-easeOutCubic(t):0;
      this.headY=lerp(this.headTop(),HEAD_BOT,feed);
      if(numeric(data.coreCount))this.coreCount=Math.max(0,Math.floor(data.coreCount));
      this.reportDepth(true);this.notifyPhase();this.renderFrame();
    }
    setSpeed(speed) { this.opts.speed = clamp(finite(speed, this.opts.speed), 0.1, 8); }
    setOptions(options = {}) {
      if (this.destroyed) return;
      if(options.mode!==undefined || options.autoAdvance!==undefined){
        const demo=options.mode!==undefined?options.mode==="demo":!!options.autoAdvance;
        if(demo!==this.opts.autoAdvance){
          this.clearFieldDetails();
          this.opts.autoAdvance=demo;this.opPhase="work";this.phase="drill";this.phaseT=0;
          this.walkX=0;this.rodVis=1;this.completed=this.completionPending=false;
          this.fieldPhase=null;this.headY=this.headTop();this.notifyPhase();
        }
      }
      if("azimuth" in options)this.opts.azimuth=bearing(options.azimuth);
      if(numeric(options.dip))this.opts.dip=clamp(Number(options.dip),-90,90);
      if(options.view!==undefined)this.opts.view=options.view==="card"?"card":"detail";
      if (options.status !== undefined) this.setStatus(options.status);
      if (options.plannedDepth !== undefined) this.setPlannedDepth(options.plannedDepth);
      if (options.initialDepth !== undefined) this.setDepth(options.initialDepth);
      if (options.speed !== undefined) this.setSpeed(options.speed);
      for (const key of ["autoCycle","showDepth"]) if (key in options) this.opts[key] = !!options[key];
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
      const operationLabel=this.status!=="aktif"?label:titles[this.opPhase] || titles[this.opts.autoAdvance?this.phase:this.fieldPhase] || "Faz bildirilmedi";
      return { operationLabel, azimuth:this.opts.azimuth, recordedAt:this.recordedAt, survey:this.survey?{...this.survey}:null,
        lastRun:this.run?{...this.run}:null, stop:this.stop && this.status==="durak"?{...this.stop,minutes:Math.max(0,Math.floor((Date.now()-this.stop.startedAt)/60000))}:null, dip:this.opts.dip, view:this.opts.view, reportedPhase:this.fieldPhase, status:this.status, phase:this.phase, operation:this.opPhase, phaseLabel:label,
        depth:this.depth, plannedDepth:this.opts.plannedDepth, progress:this.opts.plannedDepth > 0 ? clamp(this.depth / this.opts.plannedDepth,0,1) : null,
        coreCount:this.coreCount, rodCount:this.rodCount, completed:this.completed,
        running:this.running, simulation:this.opts.autoAdvance, speed:this.opts.speed,
        telemetry:this.opts.autoAdvance?{ simulated:true, rpm:drilling?Math.round(680+Math.sin(this.time*2)*18):0, pressure:drilling?+(42+Math.sin(this.time*1.7)*1.4).toFixed(1):0, flow:drilling?+(28+Math.sin(this.time*2.3)*0.8).toFixed(1):0 }:null };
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
      const key=this.status+":"+this.opPhase+":"+this.phase+":"+this.fieldPhase;
      if (key!==this._reportedPhase) { this._reportedPhase=key; this.emitEvent("phase","onPhaseChange"); }
    }
    newHole(plannedDepth) {
      if (this.destroyed) return;
      if (Number.isFinite(Number(plannedDepth))) this.opts.plannedDepth=Math.max(0,Number(plannedDepth));
      this.clearFieldDetails();
      this.depth=this.displayDepth=this.coreCount=this.rodCount=0;
      this.completed=this.completionPending=false;this._reportedDepth=0;
      this.rodVis=1;this.walkX=0;this.erect=!this.opts.autoAdvance && this.status!=="pasif"?1:0;this.rackRods=4;
      this.man.x=44;this.man.trayTimer=0;
      this.fieldPhase=null;this.opPhase=this.opts.autoAdvance?"raise":"work";this.opT=0;this.phase="drill";this.phaseT=0;
      this.headY=this.headTop();
      this.emitEvent("newhole","onNewHole");this.notifyPhase();this.renderFrame();
    }

    /* ---------- geometri yardımcıları ---------- */
    erectEase() { return easeInOut(clamp(this.erect, 0, 1)); }
    curMastLen() { return this.v.mastLen * (0.55 + 0.45 * this.erectEase()); }
    headTop() { return -(this.curMastLen() - 46); }
    isDrilling() {
      return this.status === "aktif" && this.opPhase === "work" &&
        this.phase === "drill" && (this.opts.autoAdvance || this.fieldPhase==="drill") && this.erect > 0.985;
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
      this.displayDepth = this.depth;
      this.depthFlash = Math.max(0, this.depthFlash - dt * 1.6);

      // mast kurulum/indirme hedefi
      const wantUp = this.status !== "pasif" &&
        !["lower", "walkout", "walkin"].includes(this.opPhase);
      const target = wantUp ? 1 : 0;
      this.erect += clamp(target - this.erect, -dt / 2.4, dt / 2.4);

      const targetSpin = this.isDrilling() ? 10 : 0;
      this.spinSpeed = lerp(this.spinSpeed, targetSpin, clamp(dt * 4, 0, 1));
      this.spin += this.spinSpeed * dt;

      if(!this.opts.autoAdvance)return;
      // operasyon yaşam döngüsü
      if (this.status === "aktif") this.updateOp(dt);

      if (this.status === "aktif" && this.opPhase === "work" && this.erect > 0.985) {
        this.updateCycle(dt);
      } else if (this.status !== "durak") {
        const park = this.headTop();
        this.headY = lerp(this.headY, park, clamp(dt * 3, 0, 1));
      }

      this.displayDepth=this.depth;
      this.reportDepth(); this.notifyPhase();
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
          this.headY=lerp(top,HEAD_BOT,t);
          if (this.opts.autoAdvance) {
            this.depth+=ROD_METERS/def.dur*step;
            if (this.opts.plannedDepth>0 && this.depth>=this.opts.plannedDepth-1e-8) {
              this.headY=lerp(top,HEAD_BOT,clamp(t-(this.depth-this.opts.plannedDepth)/ROD_METERS,0,1));
              this.depth=this.opts.plannedDepth;this.completionPending=true;
              this.phaseT=def.dur;
            }
          }
        } else if(this.phase==="hold")this.headY=this.strokeEnd;
        else if (this.phase==="lift") this.headY=lerp(this.strokeEnd,top,easeOutCubic(t));
        else this.headY=top;
        if (this.phaseT+1e-8<def.dur) break;
        this.phaseT=0;
        if (this.phase==="drill") {
          this.strokeEnd=this.headY;this.rodCount++;this.phase="hold";
        } else if(this.phase==="hold")this.phase="lift";
        else if (this.phase==="lift") this.phase=(this.completionPending || this.rodCount%this.opts.coreEveryRods===0)?"wl_down":"rodswing";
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

    renderFrame() {
      if (this.destroyed) return;
      const c = this.ctx, dark = this.opts.theme === "dark";
      const accent = this.opts.color, top = shade(accent, 1.15), side = shade(accent, .82), end = shade(accent, .66);
      const ink = dark ? "#f0f2f4" : "#252c32";
      c.setTransform(1,0,0,1,0,0);
      c.clearRect(0,0,this.canvas.width,this.canvas.height);
      const scale = this.dpr*this.scaleX;
      c.setTransform(scale,0,0,scale,this.offsetX*this.dpr,this.offsetY*this.dpr);
      c.save();
      c.beginPath(); c.rect(0,0,LOGICAL_W,this.layoutHeight); c.clip();
      // One orthographic projection for the chassis, drill axis and accessories.
      const angle=lerp(2,-this.opts.dip,this.erectEase())*Math.PI/180;
      const cos=Math.cos(angle), sin=Math.sin(angle);
      const pivot=sin>=0 ? 110-Math.min(110,30/Math.max(.001,sin))
        : -114+Math.min(114,30/Math.max(.001,-sin));
      const rail=(x,y,z)=>[19+(x-pivot)*cos+z*sin,y,35-(x-pivot)*sin+z*cos];
      const iso=([x,y,z])=>[Math.sqrt(3)/2*(x-y),.5*(x+y)-z];
      const bounds=[rail(-118,-10,20),rail(136,0,12),rail(-118,12,20),[-68,23,50],[-68,26,0],[106,50,0],[24,-24,0]].map(iso);
      const xs=bounds.map(p=>p[0]), ys=bounds.map(p=>p[1]);
      const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
      const rigHeight = this.tallCard ? this.layoutHeight - 208 : 174;
      const rigCenter = this.tallCard ? 49 + rigHeight / 2 : 122;
      const wideDetail = this.opts.view === "detail" && !this.netCanvas;
      const rigWidth = wideDetail ? 206 : 304;
      const rigZoom = Math.min(this.tallCard ? 3 : 1.75, rigWidth / (right-left), rigHeight / (low-high));
      const rigX = wideDetail ? 110 : 160;
      const project=point=>{
        const [u,v]=iso(point);
        return [rigX+rigZoom*(u-(left+right)/2),rigCenter+rigZoom*(v-(high+low)/2)];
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
      const yellow=[top,side,end], black=["#444044","#29272a","#17171b"], metal=["#f2f1ed","#b7bbca","#858a99"];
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
      block(-66,-20,18,88,38,8,yellow);
      block(-66,-18,26,40,34,21,yellow);
      block(-24,-15,26,36,30,15,yellow);
      if(this.opts.quality==="high"){
        block(-62,-14,47,30,22,1.4,["#e0a82d","#c28c22","#996d20"]);
        for(let i=0;i<6;i++)stroke([-59+i*4,-11,48.5],[-59+i*4,5,48.5],"#715e37",1.2);
        for(let i=0;i<7;i++)stroke([-61+i*3,16.1,31],[-61+i*3,16.1,41],"#9d7028",1.15);
        block(-22,15,28,14,2,10,black);
        stroke([-20,17.2,34],[-12,17.2,34],"#879696",1.8);
      }
      stroke([-24,7,25],rail(pivot-15,7,-2),"#535052",5);
      stroke([-24,7,25],rail(pivot-10,7,-2),"#cdd0cc",2.3);
      block(-114,-7,0,232,14,5,yellow,rail);
      for(const y of [-6,5])block(-113,y,5,228,2.5,3,metal,rail);
      block(-103,-5,8,62,8,7,metal,rail);
      block(105,-10,0,10,20,13,yellow,rail);
      block(117,-17,-5,7,34,5,black,rail);
      const feed=clamp((this.headY-this.headTop())/(HEAD_BOT-this.headTop()),0,1);
      const head=-43+79*feed;
      const t=clamp(this.phaseT/PHASES[this.phase].dur,0,1);
      const jaw=this.phase==="drill"?0:this.phase==="hold"?easeInOut(t):this.phase==="clamp"?1-easeInOut(t):1;
      for(const sign of [-1,1]){
        const y=sign*(3.3+3*(1-jaw));
        block(108,y-1.6,10,6,3.2,4,black,rail);
      }
      const joint=["drill","hold","clamp"].includes(this.phase)?head+19:
        -24+79*clamp((this.strokeEnd-this.headTop())/(HEAD_BOT-this.headTop()),0,1);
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
      if(this._ownsAria)this.canvas.setAttribute("aria-label",this.opts.machineName);
      if(this.opts.view==="detail")label(c,fitName(this.opts.machineName),16,19,13,ink,750);
      function fitName(name){ c.font="750 9px system-ui";return fitText(c,name,200); }
      const state=this.getState();
      if(this.netCanvas){
        const net=this.netCanvas, side=Math.max(1,Math.round((net.clientWidth || 320)*this.dpr));
        const m=state.survey;
        const key=[side,dark,state.azimuth,state.dip,m?.depth,m?.azimuth,m?.dip].join("/");
        if(this.netKey!==key){
          this.netKey=key;net.width=net.height=side;
          drawStereonet(net.getContext("2d"),side/2,side/2,side*.485,state,dark);
          net.setAttribute("aria-label","Plan azimutu "+(state.azimuth??"—")+"°, eğim "+signedDip(state.dip)+(m?", survey "+m.azimuth+"°, "+signedDip(m.dip):""));
        }
      }
      const az=state.azimuth===null?"—":trNumber.format(state.azimuth)+"°";
      label(c,"Azimut "+az+"   ·   Eğim "+signedDip(state.dip),16,40,this.tallCard?15:12,ink,650);
      if (!this.netCanvas && this.tallCard) {
        const netY = this.layoutHeight - 90;
        label(c,"STEREONET",16,netY-90,15,ink,750);
        drawStereonet(c,160,netY,79,state,dark,true);
      }
      if(this.opts.view==="detail"){
        if(!this.netCanvas)drawStereonet(c,265,126,42,state,dark,true);
        const surveyInk=dark?"#6fe7e0":"#007875";
        if(state.survey){

          const m=state.survey;
          label(c,"Survey · "+trNumber.format(m.depth)+" m   /   Az "+trNumber.format(m.azimuth)+"°   /   Eğim "+signedDip(m.dip),16,211,7.1,surveyInk,650);
        }
        if(state.lastRun){
          const r=state.lastRun,f=n=>trNumber.format(n);
          label(c,"Manevra "+f(r.from)+"–"+f(r.to)+" m   ·   İlerleme "+f(r.advance)+" m   ·   Karot "+f(r.recovered)+" m   ·   TCR %"+f(r.tcr),16,221,6.7,ink,650);
        }
      }
      c.textAlign="right";c.font=(this.tallCard?"750 15px":"750 12px")+" system-ui";label(c,fitText(c,state.stop?state.stop.reason+" · "+state.stop.minutes+" dk":state.operationLabel,this.tallCard?288:150),304,19,this.tallCard?15:12,ink,750);c.textAlign="left";
      if(this.opts.showDepth){
        line(c,[[16,224],[304,224]],dark?"rgba(210,220,230,.28)":"rgba(35,47,58,.20)",.7);
        label(c,"DERİNLİK",16,238,6.4,ink,650);
        label(c,this.displayDepth.toFixed(1)+" m",16,251,10.8,ink,750);
        if(!state.simulation)label(c,"Son kayıt  "+(this.recordTimeText||"—"),88,248,6.2,ink,600);
        if(this.opts.view==="detail" && state.progress!==null){
          c.textAlign="right";label(c,"HEDEF  "+this.opts.plannedDepth+" m",304,239,7.3,ink,650);c.textAlign="left";
          label(c,Math.round(state.progress*100)+"%",178,249,8,ink,650);
          box(c,210,246,94,2,1,dark?"#545c62":"#d9dde0");
          if(state.progress>0)box(c,210,246,94*state.progress,2,1,ink);
        }
      }
      c.restore();
    }
  }

  const RigAnim = {
    version: "5.2.0",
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
