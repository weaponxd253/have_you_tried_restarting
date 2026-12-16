// The close-up desk: monitor apps, phone, in/out trays and the evidence board.
// Every action ends in the same engine calls the classic workstation uses, so scoring,
// SLA timers, follow-ups and close reviews behave identically in both views.
// eslint-disable-next-line no-unused-vars
function createDeskScene({ engine, world, onLeave, onClassic }) {
  const ART_W = 1672;
  const ART_H = 941;
  const VIEW_W = 960;
  const ART_TOP = 90;
  const artScale = VIEW_W / ART_W;
  const art = (x, y) => [x * artScale, ART_TOP + y * artScale];
  const artRect = (x1, y1, x2, y2) => {
    const [x, y] = art(x1, y1);
    return [x, y, (x2 - x1) * artScale, (y2 - y1) * artScale];
  };

  // The monitor's screen in game coordinates, and the zoom that makes it 900 px wide.
  const [screenX, screenY, screenW, screenH] = artRect(386, 128, 1287, 538);
  const zoomLevel = 900 / screenW;
  const screenCenter = [screenX + screenW / 2, screenY + screenH / 2];
  const zoomedX = 480 - (screenW * zoomLevel) / 2;
  const zoomedY = 360 - (screenH * zoomLevel) / 2;

  const hotspots = [
    { id: "monitor", label: "Monitor", rect: artRect(370, 108, 1305, 560) },
    { id: "keyboard", label: "Monitor", rect: artRect(460, 675, 1165, 810) },
    { id: "phone", label: "Phone · Call requester", rect: artRect(35, 495, 370, 760) },
    { id: "inbox", label: "Inbox · Ticket queue", rect: artRect(1340, 420, 1645, 552) },
    { id: "outbox", label: "Outbox · Troubleshoot & close", rect: artRect(1340, 552, 1645, 672) },
    { id: "notepad", label: "Notes · Evidence board", rect: artRect(185, 705, 430, 828) }
  ];

  const tools = {
    diagnostics: { app: "diagnostics", icon: "icon-diagnostics", title: "Diagnostics" },
    verify: { app: "verify", icon: "icon-verify", title: "Identity check" },
    records: { app: "records", icon: "icon-records", title: "Records" }
  };

  const noiseLog = [
    "svc-health: heartbeat OK (14 ms)",
    "dhcp: lease renewed for 10.4.12.77",
    "backup: nightly job completed, 0 errors",
    "av: definitions current (v1.8.442)",
    "print-spool: queue empty on PRN-2F",
    "ntp: clock drift 2 ms, within tolerance",
    "wifi-ctrl: AP-3F-02 serving 18 clients",
    "patch: maintenance window scheduled 22:00",
    "sso: session refresh OK for 41 users",
    "disk: FS-01 volume D: 61% used",
    "mail-gw: 1,204 messages delivered, 0 queued",
    "dns: cache hit ratio 97%",
    "license: 212 of 250 office seats in use",
    "ups: battery test passed in server room",
    "edr: scheduled scan finished on 212 endpoints with no new detections since the last policy update.",
    "change-mgmt: printer firmware rollout for floor 2 is approved and will run after business hours tonight.",
    "helpdesk-portal: password self-service usage is up 4% week over week, mostly from the sales floor.",
    "network: core switch uplink utilization peaked at 38% during the morning login rush, well within limits."
  ];

  const pinFrame = { red: 0, green: 1, blue: 2, yellow: 3, white: 4, black: 5 };
  const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  // Seeded Fisher-Yates shuffle: the same case always gets the same order.
  const shuffle = (list, seed) => {
    let state = seed || 1;
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const modalOpen = () => Boolean(document.querySelector(".modal-backdrop:not(.hidden)"));

  // ---- DOM layer: HUD strips, the monitor's screen, the phone call box, board picker and help ----
  const ui = document.createElement("div");
  ui.className = "desk-ui";
  ui.hidden = true;
  ui.innerHTML = `
    <header class="desk-hud desk-hud-top">
      <button type="button" class="desk-button" data-act="back">◂ <span data-back-label>Floor</span> <kbd>Esc</kbd></button>
      <div class="desk-ticket">
        <strong data-ref="title">No ticket selected</strong>
        <span data-ref="meta">Open the inbox to pick up work.</span>
      </div>
      <ol class="desk-steps" data-ref="steps" aria-label="Ticket steps" hidden></ol>
      <div class="desk-status">
        <span class="desk-clock" data-ref="clock"></span>
        <span class="sla-chip hidden" data-ref="sla"></span>
      </div>
      <div class="desk-menu">
        <button type="button" class="desk-button subtle" data-act="menu" aria-haspopup="true" aria-expanded="false" title="Menu">☰</button>
        <div class="desk-menu-list" data-ref="menu" hidden>
          <button type="button" data-act="help">How to play <kbd>H</kbd></button>
          <button type="button" data-act="classic">Classic view</button>
        </div>
      </div>
    </header>
    <section class="desk-screen" data-ref="screen" aria-label="Workstation monitor"></section>
    <section class="desk-call ui-frame" data-ref="call" hidden>
      <div class="desk-call-face" data-ref="call-face"></div>
      <div class="desk-call-main">
        <div class="desk-call-head"><span data-ref="call-who"></span><button type="button" class="desk-button" data-act="hangup">Hang up <kbd>Esc</kbd></button></div>
        <p data-ref="call-line" aria-live="polite"></p>
        <div class="desk-call-choices" data-ref="call-choices"></div>
      </div>
    </section>
    <section class="desk-picker" data-ref="picker" hidden aria-live="polite"></section>
    <section class="desk-help ui-frame" data-ref="help" hidden role="dialog" aria-label="How to play">
      <div class="desk-help-head"><h2>How to play</h2><button type="button" class="desk-button" data-act="help-close">Got it <kbd>Esc</kbd></button></div>
      <p>Each ticket has four steps. The tracker at the top shows where you are; click a step to jump to it.</p>
      <ol>
        <li><b>Gather</b>: use the monitor tools (<kbd>M</kbd>) and the phone (<kbd>C</kbd>) to collect evidence. Every action costs shift minutes.</li>
        <li><b>Diagnose</b>: on the evidence board (<kbd>B</kbd>), pick the cause, the team that owns it, and how urgent it is. Once a cause is pinned, each card is tagged <b>✓ Fits</b>, <b>? Doesn't fit</b> or <b>No bearing</b>. If a card doesn't fit, reconsider, or gather more.</li>
        <li><b>Fix</b>: choose the troubleshooting step that addresses the cause.</li>
        <li><b>Close</b>: fix it yourself, hand it off, refuse it, or watch it.</li>
      </ol>
      <p>Mini-games: getting it right first time saves 2 minutes; each mistake costs 1. Pins on the board: <span class="pin red">red</span> risk, <span class="pin green">green</span> reassuring, <span class="pin blue">blue</span> neutral, <span class="pin white">white</span> first report.</p>
      <p>Keys: <kbd>M</kbd> monitor · <kbd>C</kbd> call · <kbd>B</kbd> board · <kbd>1</kbd>–<kbd>6</kbd> pick an option · <kbd>H</kbd> help · <kbd>Esc</kbd> back.</p>
    </section>
    <footer class="desk-hud desk-hud-bottom">
      <div class="desk-next" data-ref="next">
        <div><strong data-ref="next-title"></strong><span data-ref="next-hint"></span></div>
      </div>
      <div class="desk-keys">
        <button type="button" class="desk-button" data-act="monitor"><kbd>M</kbd> Monitor</button>
        <button type="button" class="desk-button" data-act="phone"><kbd>C</kbd> Call</button>
        <button type="button" class="desk-button" data-act="board"><kbd>B</kbd> Board <span class="desk-badge" data-ref="badge" hidden></span></button>
      </div>
      <p class="desk-toast" data-ref="toast" role="status"></p>
    </footer>
  `;
  world.append(ui);
  const ref = (name) => ui.querySelector(`[data-ref="${name}"]`);
  const screen = ref("screen");
  screen.style.setProperty("--x", zoomedX);
  screen.style.setProperty("--y", zoomedY);
  screen.style.setProperty("--w", 900);
  screen.style.setProperty("--h", screenH * zoomLevel);

  return class DeskScene extends Phaser.Scene {
    constructor() {
      super("desk");
    }

    preload() {
      this.load.image("desk-view", "assets/desk-view.webp");
      this.load.image("corkboard", "assets/corkboard.webp");
      for (const card of ["blank", "good", "risk", "info"]) this.load.image("card-" + card, "assets/card-" + card + ".png");
      this.load.spritesheet("pushpins", "assets/pushpins.png", { frameWidth: 32, frameHeight: 32 });
    }

    create(data) {
      this.mode = "desk"; // desk | monitor | board | call
      this.app = "ticket";
      this.games = {};
      this.seenCards = {};
      this.cameras.main.setBackgroundColor("#0b111a");
      this.add.image(0, ART_TOP, "desk-view").setOrigin(0).setDisplaySize(VIEW_W, ART_H * artScale);

      this.focusRing = this.add.graphics().setDepth(5);
      this.hint = this.add.graphics().setDepth(4);
      this.tooltip = this.add.text(0, 0, "", {
        fontFamily: "monospace", fontSize: "15px", color: "#e8fbff", backgroundColor: "#131f30", padding: { x: 8, y: 4 }, resolution: 2
      }).setOrigin(0.5, 1).setDepth(6).setVisible(false);
      this.hovered = null;
      for (const spot of hotspots) {
        const [x, y, w, h] = spot.rect;
        spot.zone = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
        spot.zone.on("pointerover", () => { this.hovered = spot; this.drawFocus(); });
        spot.zone.on("pointerout", () => { if (this.hovered === spot) this.hovered = null; this.drawFocus(); });
        spot.zone.on("pointerdown", (pointer) => { if (this.onCanvas(pointer)) this.useHotspot(spot.id); });
      }

      // Permanent labels so every desk object says what it is for, not only on hover.
      const plaque = { fontFamily: "monospace", fontSize: "13px", color: "#dff4ff", backgroundColor: "#0f1925dd", padding: { x: 6, y: 3 }, resolution: 2 };
      this.labels = [
        [480, 418, "Monitor · M"],
        [116, 370, "Phone · C"],
        [176, 572, "Evidence board · B"],
        [857, 326, "Inbox · queue"],
        [857, 482, "Outbox · fix & close"]
      ].map(([x, y, text]) => this.add.text(x, y, text, plaque).setOrigin(0.5).setDepth(3).setAlpha(0.9));

      this.board = this.add.container(0, 0).setDepth(20).setVisible(false);
      this.board.add(this.add.image(0, ART_TOP, "corkboard").setOrigin(0).setDisplaySize(VIEW_W, ART_H * artScale));
      this.boardItems = this.add.container(0, 0);
      this.board.add(this.boardItems);
      this.paper = this.add.image(0, 0, "card-blank").setDepth(30).setVisible(false);

      ui.addEventListener("click", (event) => this.onClick(event));
      this.keyHandler = (event) => this.onKey(event);
      window.addEventListener("keydown", this.keyHandler);
      this.unsubscribe = engine.subscribe((type) => {
        if (!this.scene.isActive()) return;
        if (type === "change") this.render();
        if (type === "review") this.fileToOutbox();
        if (type === "restart" || type === "summary") this.leave();
      });
      this.events.on("wake", (_sys, wakeData) => this.enter(wakeData?.app));
      this.events.on("sleep", () => { ui.hidden = true; });
      this.enter(data?.app);
    }

    // ---- entering, leaving and view changes ----
    enter(app) {
      ui.hidden = false;
      this.setMode("desk", true);
      if (app) this.openApp(app);
      else if (!engine.selectedCase() || engine.selectedCase().status === "resolved") this.openApp("queue");
      this.render();
      try {
        if (!localStorage.getItem("hytr-desk-help-seen")) {
          localStorage.setItem("hytr-desk-help-seen", "1");
          this.toggleHelp(true);
        }
      } catch {
        // Storage can be unavailable (private mode); the help is still one key away.
      }
    }

    toggleHelp(show = ref("help").hidden) {
      ref("help").hidden = !show;
      this.toggleMenu(false);
    }

    toggleMenu(show = ref("menu").hidden) {
      ref("menu").hidden = !show;
      ui.querySelector('[data-act="menu"]').setAttribute("aria-expanded", String(show));
    }

    leave() {
      if (!this.scene.isActive()) return;
      this.setMode("desk", true);
      ui.hidden = true;
      onLeave();
    }

    back() {
      if (!ref("help").hidden) this.toggleHelp(false);
      else if (!ref("menu").hidden) this.toggleMenu(false);
      else if (this.mode === "board" && this.picker) { this.picker = null; this.renderPicker(); }
      else if (this.mode === "call") this.endCall();
      else if (this.mode === "monitor" || this.mode === "board") this.setMode("desk");
      else this.leave();
    }

    setMode(mode, instant = false) {
      const cam = this.cameras.main;
      this.mode = mode;
      const zoomed = mode === "monitor";
      const [cx, cy] = zoomed ? screenCenter : [480, 360];
      const zoom = zoomed ? zoomLevel : 1;
      if (instant) {
        cam.setZoom(zoom).centerOn(cx, cy);
      } else {
        cam.pan(cx, cy, 380, "Sine.easeInOut", true);
        cam.zoomTo(zoom, 380, "Sine.easeInOut", true);
      }
      ui.dataset.mode = mode;
      if (mode !== "call") {
        clearInterval(this.typer);
        clearTimeout(this.ring);
        ref("call").hidden = true;
      }
      ui.querySelector("[data-back-label]").textContent = mode === "desk" ? "Floor" : "Desk";
      this.board.setVisible(mode === "board");
      for (const spot of hotspots) spot.zone.input.enabled = mode === "desk";
      if (mode !== "desk") this.hovered = null;
      for (const label of this.labels) label.setVisible(mode === "desk");
      this.boardEntering = mode === "board";
      const item = engine.selectedCase();
      this.picker = mode === "board" && engine.workable(item) ? (this.nextMissing(item) || null) : null;
      this.render();
    }

    nextMissing(item) {
      if (!engine.classificationUnlocked(item)) return "locked";
      return ["diagnosis", "category", "priority"].find((kind) => !item[kind]);
    }

    openApp(app) {
      this.app = app;
      if (this.mode !== "monitor") this.setMode("monitor");
      else this.render();
    }

    useHotspot(id) {
      if (modalOpen()) return;
      if (id === "monitor" || id === "keyboard") this.openApp(this.app);
      if (id === "inbox") this.openApp("queue");
      if (id === "outbox") { this.resolveTab = null; this.openApp("routing"); }
      if (id === "phone") this.startCall();
      if (id === "notepad") this.setMode("board");
    }

    onKey(event) {
      if (!this.scene.isActive() || ui.hidden || world.closest("[hidden]") || modalOpen()) return;
      if (document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      if (key === "escape") this.back();
      else if (key === "h") this.toggleHelp();
      else if (!ref("help").hidden) return;
      else if (key === "m") this.openApp(this.app);
      else if (key === "c") this.startCall();
      else if (this.mode === "call" && /^[1-3]$/.test(key)) ui.querySelectorAll('[data-act="ask"]')[Number(key) - 1]?.click();
      else if (this.mode === "board" && this.picker && /^[1-6]$/.test(key)) ref("picker").querySelectorAll(".picker-option")[Number(key) - 1]?.click();
      else if (key === "b") this.setMode(this.mode === "board" ? "desk" : "board");
      else return;
      event.preventDefault();
    }

    onClick(event) {
      const button = event.target.closest("[data-act]");
      if (!button || button.disabled) return;
      const { act, id } = button.dataset;
      const item = engine.selectedCase();
      if (act !== "menu") this.toggleMenu(false);
      if (act === "back") this.back();
      if (act === "menu") this.toggleMenu();
      if (act === "help") this.toggleHelp(true);
      if (act === "help-close") this.toggleHelp(false);
      if (act === "step") this.goStep(id);
      if (act === "pick-slot") { this.picker = id; this.renderPicker(); }
      if (act === "picker-close") { this.picker = null; this.renderPicker(); }
      if (act === "resolve-tab") { this.resolveTab = id; this.render(); }
      if (act === "classic") onClassic();
      if (act === "monitor") this.openApp(this.app);
      if (act === "phone") this.startCall();
      if (act === "board") this.setMode(this.mode === "board" ? "desk" : "board");
      if (act === "hangup") this.endCall();
      if (act === "ask") this.ask(Number(id));
      if (act === "app") this.openApp(id);
      if (act === "select") { engine.selectTicket(id); this.openApp("ticket"); }
      if (act === "wait") engine.waitForWork();
      if (act === "hold") (item?.onHold ? engine.resumeCurrent : engine.postponeCurrent)();
      if (["diagnosis", "category", "priority"].includes(act)) this.choose(act, id);
      if (act === "troubleshoot") engine.toggleTroubleshooting(id);
      if (act === "resolve") engine.requestResolve(id);
      if (act === "pick") this.pick(button);
      if (act === "flag") this.flag(id);
      if (act === "submit-verify") this.submitVerify();
      if (act === "scan") this.finishTool(button.dataset.tool, 0, "Check complete.");
    }

    // ---- rendering ----
    render() {
      if (ui.hidden) return;
      const item = engine.selectedCase();
      const { state } = engine;
      ref("clock").textContent = engine.formatTime(state.time);
      ref("title").textContent = item ? item.title : "No ticket selected";
      ref("meta").textContent = item ? `${item.channel} · ${item.requester} · ${item.department}` : "Open the inbox to pick up work.";
      const sla = ref("sla");
      sla.className = "sla-chip";
      if (!item || item.status === "resolved") {
        sla.classList.add("hidden");
      } else if (item.onHold) {
        sla.classList.add("hold");
        sla.textContent = `On hold until ${engine.formatTime(item.holdUntil)}`;
      } else {
        const left = engine.slaDueMinute(item) - state.time;
        sla.textContent = left <= 0 ? "SLA breached" : `SLA ${left}m left`;
        if (left <= 0) sla.classList.add("danger");
        else if (left <= 10) sla.classList.add("warn");
      }
      const next = engine.nextActionFor(item);
      ref("next-title").textContent = next.title;
      ref("next-hint").textContent = this.deskHint(item, next);
      const fresh = item ? this.cardsFor(item).filter((card) => !card.missing && !this.seen(item).has(card.key)).length : 0;
      ref("badge").hidden = !fresh;
      ref("badge").textContent = fresh;
      ui.querySelector('[data-act="phone"]').disabled = !engine.workable(item);
      this.renderScreen(item);
      if (this.mode === "board") this.renderBoard();
      this.renderPicker();
      this.renderSteps(item);
      this.drawHint(next.target);
    }

    // ---- step tracker ----
    stepsFor(item) {
      const resolved = item.status === "resolved";
      const current = { investigate: "gather", classify: "diagnose", troubleshoot: "fix", close: "close" }[engine.currentStage(item).id];
      const evidence = engine.evidenceCount(item);
      const total = engine.evidenceTotal(item);
      const classified = ["diagnosis", "category", "priority"].filter((kind) => item[kind]).length;
      const fixed = item.troubleshooting.length > 0;
      const steps = [
        { id: "gather", label: "Gather", detail: `${evidence}/${total}`, done: evidence >= Math.min(3, total), open: true, why: "" },
        { id: "diagnose", label: "Diagnose", detail: `${classified}/3`, done: classified === 3, open: engine.classificationUnlocked(item), why: "Find at least one piece of evidence first." },
        { id: "fix", label: "Fix", detail: "", done: fixed, open: classified === 3, why: "Set the diagnosis, owner and priority first." },
        { id: "close", label: "Close", detail: "", done: resolved, open: classified === 3 && fixed, why: "Pick a troubleshooting step first." }
      ];
      return steps.map((step) => {
        let state = step.open ? "open" : "locked";
        if (resolved) state = step.done || step.id === "close" ? "done" : "open";
        else if (step.id === current) state = "current";
        else if (step.done) state = "done";
        else if (step.id === "gather") state = "partial";
        const titles = { locked: step.why, partial: "More evidence makes your call safer. Click to keep gathering.", done: "Done. Click to review.", current: "You are here.", open: "Click to open." };
        return { ...step, state, title: titles[state] };
      });
    }

    renderSteps(item) {
      const list = ref("steps");
      list.hidden = !item || item.onHold;
      if (list.hidden) return;
      list.innerHTML = this.stepsFor(item).map((step, i) => `
        <li><button type="button" class="desk-step ${step.state}" data-act="step" data-id="${step.id}" title="${escape(step.title)}" ${step.state === "locked" ? "disabled" : ""}>
          <span class="desk-step-mark">${step.state === "done" ? "✓" : i + 1}</span>${step.label}${step.detail ? ` <small>${step.detail}</small>` : ""}
        </button></li>`).join("");
    }

    goStep(id) {
      const item = engine.selectedCase();
      if (!item) return;
      if (id === "gather") {
        const tool = ["verify", "diagnostics", "records"].find((entry) => !item.revealed.includes(entry));
        if (tool || item.revealed.includes("question") || !engine.workable(item)) this.openApp(tool || "ticket");
        else this.startCall();
      }
      if (id === "diagnose") this.setMode("board");
      if (id === "fix" || id === "close") {
        this.resolveTab = id;
        this.openApp("routing");
      }
    }

    deskHint(item, next) {
      const where = {
        queue: "Open the inbox tray to take the first call.",
        resume: "Resume it from the ticket screen, or pick other work from the inbox.",
        actions: "Use the monitor tools or call the requester to gather evidence.",
        diagnosis: "Open the evidence board (B) and pick what's causing it.",
        category: "On the evidence board (B), pick the team that owns it.",
        priority: "On the evidence board (B), stamp how urgent it is.",
        classification: "Open the evidence board (B) to diagnose.",
        troubleshoot: "Open Fix in the tracker, or the outbox tray, and pick a troubleshooting step.",
        resolution: "Open Close in the tracker, or the outbox tray, and choose how to finish it."
      };
      if (item?.status === "resolved") return "Ticket closed. Check the inbox for the next one.";
      if (this.mode === "board" && this.picker && this.picker !== "locked") return "Pick from the list on the right. Hover a card to read it.";
      return where[next.target] || next.hint;
    }

    drawHint(target) {
      const map = { queue: "inbox", resume: "inbox", actions: "monitor", diagnosis: "notepad", category: "notepad", priority: "notepad", classification: "notepad", troubleshoot: "outbox", resolution: "outbox" };
      const spot = hotspots.find((entry) => entry.id === map[target]);
      this.hint.clear();
      this.hintSpot = this.mode === "desk" ? spot : null;
      this.drawFocus();
    }

    drawFocus() {
      this.focusRing.clear();
      const spot = this.hovered;
      this.tooltip.setVisible(Boolean(spot));
      if (!spot) return;
      const [x, y, w, h] = spot.rect;
      this.focusRing.lineStyle(3, 0x8af1d1, 0.95).strokeRoundedRect(x, y, w, h, 10);
      this.tooltip.setText(spot.label).setPosition(Phaser.Math.Clamp(x + w / 2, 120, 840), Math.max(ART_TOP + 26, y - 6));
    }

    update(time) {
      // Keep the HTML screen glued to the monitor while the camera zooms.
      const cam = this.cameras.main;
      const z = cam.zoom;
      const midX = cam.scrollX + cam.width / 2;
      const midY = cam.scrollY + cam.height / 2;
      const left = 480 + (screenX - midX) * z;
      const top = 360 + (screenY - midY) * z;
      const transform = `${(left - zoomedX).toFixed(2)},${(top - zoomedY).toFixed(2)},${(z / zoomLevel).toFixed(4)}`;
      if (transform !== this.lastTransform) {
        this.lastTransform = transform;
        const [tx, ty, scale] = transform.split(",");
        screen.style.setProperty("--tx", tx);
        screen.style.setProperty("--ty", ty);
        screen.style.setProperty("--scale", scale);
      }
      this.hint.clear();
      if (this.hintSpot && this.mode === "desk" && this.hovered !== this.hintSpot) {
        const [x, y, w, h] = this.hintSpot.rect;
        const pulse = 0.35 + 0.35 * Math.sin(time / 260);
        this.hint.lineStyle(3, 0xffc861, pulse).strokeRoundedRect(x - 2, y - 2, w + 4, h + 4, 12);
      }
    }

    toast(text, tone = "neutral") {
      const toast = ref("toast");
      toast.textContent = text;
      toast.dataset.tone = tone;
      toast.classList.remove("show");
      void toast.offsetWidth;
      toast.classList.add("show");
    }

    // ---- the monitor ----
    renderScreen(item) {
      const apps = [
        { id: "ticket", label: "Ticket", glyph: "▤" },
        { id: "queue", label: "Queue", glyph: "☰", count: engine.openCases().length },
        { id: "diagnostics", label: "Diagnostics", icon: "icon-diagnostics" },
        { id: "verify", label: "Identity", icon: "icon-verify" },
        { id: "records", label: "Records", icon: "icon-records" },
        { id: "routing", label: "Resolve", icon: "icon-routing" }
      ];
      const done = (id) => item && item.revealed.includes(id);
      const rail = apps.map((app) => `
        <button type="button" class="screen-app ${this.app === app.id ? "active" : ""}" data-act="app" data-id="${app.id}">
          ${app.icon ? `<img src="assets/${app.icon}.png" alt="">` : `<span class="screen-glyph">${app.glyph}</span>`}
          <span>${app.label}</span>
          ${done(app.id) ? '<i class="screen-done">✓</i>' : ""}
          ${app.count ? `<i class="screen-count">${app.count}</i>` : ""}
        </button>`).join("");
      const body = {
        ticket: () => this.ticketApp(item),
        queue: () => this.queueApp(item),
        diagnostics: () => this.toolApp(item, "diagnostics"),
        verify: () => this.toolApp(item, "verify"),
        records: () => this.toolApp(item, "records"),
        routing: () => this.routingApp(item)
      }[this.app]();
      screen.innerHTML = `<nav class="screen-rail">${rail}</nav><div class="screen-body">${body}</div>`;
    }

    ticketApp(item) {
      if (!item) return `<h3>No ticket open</h3><p class="screen-muted">Pick up work from the queue.</p>
        <button type="button" class="screen-button primary" data-act="app" data-id="queue">Open queue</button>`;
      const facts = Object.entries(item.facts || {}).map(([k, v]) => `<dt>${escape(k)}</dt><dd>${escape(v)}</dd>`).join("");
      const reqs = engine.requirementItems(item).map((r) => `<span class="${r.done ? "done" : ""}">${r.done ? "✓" : "○"} ${r.label}</span>`).join("");
      const holdLabel = item.onHold ? "Resume now" : `Postpone ${engine.HOLD_MINUTES}m`;
      return `
        <div class="screen-head"><h3>${escape(item.title)}</h3><span class="screen-tag">${escape(item.channel)}</span></div>
        <p class="screen-report">“${escape(item.report)}”</p>
        <div class="screen-signals">${engine.signalTags(item).map((s) => `<span>${escape(s)}</span>`).join("")}</div>
        <dl class="screen-facts">${facts}</dl>
        <div class="screen-reqs">${reqs}<span>· Evidence ${engine.evidenceCount(item)}/${engine.evidenceTotal(item)}</span></div>
        ${item.status === "resolved" ? "" : `<button type="button" class="screen-button" data-act="hold" ${item.onHold || engine.workable(item) ? "" : "disabled"}>${holdLabel}</button>`}`;
    }

    queueApp(selected) {
      const { active } = engine.queueOrder(engine.openCases());
      const closed = engine.availableCases().filter((item) => item.status === "resolved");
      const rows = active.map((item) => {
        const left = engine.slaDueMinute(item) - engine.state.time;
        const tone = item.onHold ? "hold" : left <= 0 ? "danger" : left <= 10 ? "warn" : "";
        return `<button type="button" class="queue-row ${item.id === selected?.id ? "active" : ""}" data-act="select" data-id="${item.id}">
          <span class="screen-tag">${escape(item.channel)}</span>
          <strong>${escape(item.title)}</strong>
          <span class="sla-chip ${tone}">${item.onHold ? "Held" : left <= 0 ? "Breached" : `${left}m`}</span>
        </button>`;
      }).join("");
      const started = engine.state.time > engine.START_MINUTE || engine.availableCases().length;
      return `
        <div class="screen-head"><h3>Live queue</h3><span class="screen-muted">${closed.length} closed</span></div>
        ${rows || `<p class="screen-muted">${started ? "No open tickets right now." : "The shift has not started."}</p>`}
        <button type="button" class="screen-button ${rows ? "" : "primary"}" data-act="wait">${started ? "Wait for work" : "Start shift"}</button>`;
    }

    // ---- investigation mini-games ----
    gameFor(item, tool) {
      const key = item.id + ":" + tool;
      if (!this.games[key]) this.games[key] = this.newGame(item, tool);
      return this.games[key];
    }

    newGame(item, tool) {
      const seed = hash(item.id + tool);
      if (tool === "diagnostics") {
        const lines = [];
        for (let i = 0; lines.length < 6; i++) {
          const line = noiseLog[(seed + i * 5) % noiseLog.length];
          if (!lines.includes(line)) lines.push(line);
        }
        const entry = item.reveals.diagnostics;
        const at = seed % 7;
        lines.splice(at, 0, `${entry.source.toLowerCase().replace(/\s+/g, "-")}: ${entry.text}`);
        return { answer: at, lines, misses: 0, wrong: [] };
      }
      if (tool === "records") {
        const others = engine.state.cases.filter((other) => other.id !== item.id && other.requester !== item.requester);
        const names = [...new Set(others.map((other) => `${other.requester} · ${other.department}`))];
        const rows = names.slice(seed % 3, (seed % 3) + 4);
        const at = seed % (rows.length + 1);
        rows.splice(at, 0, `${item.requester} · ${item.department}`);
        return { answer: at, rows, misses: 0, wrong: [] };
      }
      if (tool === "verify") return { flags: [] };
      if (tool === "question") {
        const count = item.minigames?.call?.questions.length || 0;
        const order = shuffle([...Array(count).keys()], hash(item.id + ":call"));
        return { order, asked: [], misses: 0 };
      }
      return {};
    }

    toolApp(item, tool) {
      const action = engine.investigationActions.find((entry) => entry.id === tool);
      const header = `<div class="screen-head"><h3>${tools[tool].title}</h3><span class="screen-muted">${action.cost}m · ${escape(action.description)}</span></div>`;
      if (!item) return header + `<p class="screen-muted">Select a ticket first.</p>`;
      if (item.revealed.includes(tool)) {
        const entry = item.reveals[tool];
        return header + `<div class="screen-result ${entry.tone}"><strong>${escape(entry.source)}</strong><p>${escape(entry.text)}</p><span>Pinned to the evidence board.</span></div>`;
      }
      if (!engine.workable(item)) return header + `<p class="screen-muted">${item.onHold ? "Ticket is on hold. Resume it first." : "Ticket is closed."}</p>`;
      const game = this.gameFor(item, tool);
      if (tool === "diagnostics") {
        return header + `<p class="screen-prompt">Recent logs. Click the entry that explains this ticket.</p>
          <ol class="log-list">${game.lines.map((line, i) => {
            const minute = engine.state.time - (game.lines.length - i) * 3;
            return `<li><button type="button" class="log-line ${game.wrong.includes(i) ? "wrong" : ""}" data-act="pick" data-tool="diagnostics" data-index="${i}" ${game.wrong.includes(i) ? "disabled" : ""}>
              <time>${engine.formatTime(minute)}</time> ${escape(line)}</button></li>`;
          }).join("")}</ol>`;
      }
      if (tool === "records") {
        return header + `<p class="screen-prompt">Pull the file that belongs to this ticket's requester.</p>
          <div class="file-drawer">${game.rows.map((row, i) => `
            <button type="button" class="file-tab ${game.wrong.includes(i) ? "wrong" : ""}" data-act="pick" data-tool="records" data-index="${i}" ${game.wrong.includes(i) ? "disabled" : ""}>
              <span>📁</span>${escape(row)}</button>`).join("")}</div>`;
      }
      const data = item.minigames?.verify;
      if (!data) {
        return header + `<p class="screen-prompt">Run the directory, MFA and manager checks for ${escape(item.requester)}.</p>
          <button type="button" class="screen-button primary" data-act="scan" data-tool="verify">Run identity check</button>`;
      }
      const [claimLabel, recordLabel] = data.labels || ["Caller says", "Directory"];
      const flagged = game.flags.length;
      return header + `<p class="screen-prompt">Flag every detail that does not match. If everything checks out, submit with no flags.</p>
        <table class="verify-table"><thead><tr><th></th><th>${escape(claimLabel)}</th><th>${escape(recordLabel)}</th><th></th></tr></thead><tbody>
        ${data.rows.map((row, i) => `<tr class="${game.flags.includes(i) ? "flagged" : ""}">
          <th>${escape(row.field)}</th><td>${escape(row.claimed)}</td><td>${escape(row.record)}</td>
          <td><button type="button" class="screen-button small" data-act="flag" data-id="${i}">${game.flags.includes(i) ? "⚑ Flagged" : "Flag"}</button></td></tr>`).join("")}
        </tbody></table>
        <button type="button" class="screen-button primary" data-act="submit-verify">${flagged ? `Submit ${flagged} flag${flagged > 1 ? "s" : ""}` : "Submit: everything matches"}</button>`;
    }

    pick(button) {
      const item = engine.selectedCase();
      const tool = button.dataset.tool;
      const index = Number(button.dataset.index);
      const game = this.gameFor(item, tool);
      if (index !== game.answer) {
        game.misses += 1;
        game.wrong.push(index);
        this.toast("Not that one. +1 minute.", "bad");
        this.render();
        return;
      }
      this.finishTool(tool, game.misses ? game.misses : -2, game.misses ? `Found it after ${game.misses} miss${game.misses > 1 ? "es" : ""}.` : "Found it first try.");
    }

    flag(id) {
      const game = this.gameFor(engine.selectedCase(), "verify");
      const index = Number(id);
      game.flags = game.flags.includes(index) ? game.flags.filter((f) => f !== index) : [...game.flags, index];
      this.render();
    }

    submitVerify() {
      const item = engine.selectedCase();
      const game = this.gameFor(item, "verify");
      const rows = item.minigames.verify.rows;
      const errors = rows.filter((row, i) => (row.claimed !== row.record) !== game.flags.includes(i)).length;
      const mismatches = rows.filter((row) => row.claimed !== row.record).length;
      const clean = mismatches ? "Every mismatch caught." : "Correct, everything checks out.";
      this.finishTool("verify", errors ? errors : -2, errors ? `${errors} detail${errors > 1 ? "s" : ""} misjudged.` : clean);
    }

    finishTool(tool, delta, message) {
      const item = engine.selectedCase();
      const cost = engine.investigationActions.find((entry) => entry.id === tool).cost;
      const spent = Math.max(1, cost + delta);
      engine.reveal(item, tool, delta);
      const diff = spent - cost;
      this.toast(`${message} ${spent}m spent${diff ? ` (${diff > 0 ? "+" : ""}${diff}m)` : ""}. Evidence pinned to the board.`, diff > 0 ? "bad" : "good");
    }

    // ---- phone ----
    // A short conversation: the requester opens, you pick a question, and only one question
    // gets the useful answer. A first-try hit saves 2 minutes, each wasted question adds 1.
    startCall() {
      const item = engine.selectedCase();
      if (!engine.workable(item) || this.mode === "call" || modalOpen()) return;
      const data = item.minigames?.call;
      this.setMode("call");
      ref("call").hidden = false;
      ref("call-who").textContent = `☎ ${data?.callee || item.requester} · ${item.department}`;
      ref("call-choices").innerHTML = "";
      this.callFace(data, "calm");
      if (item.revealed.includes("question")) {
        const useful = data?.questions.find((entry) => entry.useful);
        this.say(useful ? useful.answer : item.reveals.question.text, useful?.mood || "calm", data);
        return;
      }
      this.say("Ringing…", "calm", data, true);
      this.ring = setTimeout(() => {
        if (!data) {
          this.finishTool("question", 0, "Follow-up answer recorded.");
          this.say(item.reveals.question.text, "calm", data);
          return;
        }
        this.say(data.opener.text, data.opener.mood, data);
        this.renderChoices(item);
      }, 700);
    }

    callFace(data, mood) {
      const face = ref("call-face");
      if (data?.portrait) {
        face.innerHTML = `<img src="assets/portraits/${data.portrait}-${mood}.png" alt="">`;
      } else {
        const name = data?.callee || engine.selectedCase()?.requester || "?";
        const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
        face.innerHTML = `<span class="desk-call-initials" data-mood="${mood}">${escape(initials)}</span>`;
      }
    }

    say(text, mood, data, instant = false) {
      const line = ref("call-line");
      clearInterval(this.typer);
      this.callFace(data, mood);
      if (instant) {
        line.textContent = text;
        return;
      }
      let shown = 0;
      this.typer = setInterval(() => {
        shown += 2;
        line.textContent = text.slice(0, shown);
        if (shown >= text.length) clearInterval(this.typer);
      }, 18);
    }

    renderChoices(item) {
      const game = this.gameFor(item, "question");
      const { questions } = item.minigames.call;
      ref("call-choices").innerHTML = game.order.map((index, n) => `
        <button type="button" class="desk-call-choice" data-act="ask" data-id="${index}" ${game.asked.includes(index) ? "disabled" : ""}>
          <kbd>${n + 1}</kbd> ${escape(questions[index].ask)}</button>`).join("");
    }

    ask(index) {
      const item = engine.selectedCase();
      if (!engine.workable(item) || item.revealed.includes("question")) return;
      const data = item.minigames.call;
      const game = this.gameFor(item, "question");
      const question = data.questions[index];
      game.asked.push(index);
      this.say(question.answer, question.mood, data);
      if (!question.useful) {
        game.misses += 1;
        this.renderChoices(item);
        this.toast("That didn't move the case forward. +1 minute.", "bad");
        return;
      }
      ref("call-choices").innerHTML = "";
      this.finishTool("question", game.misses ? game.misses : -2, game.misses ? `Got there after ${game.misses} wasted question${game.misses > 1 ? "s" : ""}.` : "Right question first time.");
    }

    endCall() {
      if (this.mode === "call") this.setMode("desk");
    }

    // ---- evidence board ----
    seen(item) {
      if (!this.seenCards[item.id]) this.seenCards[item.id] = new Set();
      return this.seenCards[item.id];
    }

    cardsFor(item) {
      const cards = item.evidence.map((entry, i) => ({ key: "initial-" + i, ...entry, initial: true }));
      for (const action of engine.investigationActions) {
        if (item.revealed.includes(action.id)) cards.push({ key: action.id, ...item.reveals[action.id] });
        else cards.push({ key: action.id, missing: action });
      }
      return cards;
    }

    renderBoard() {
      const entering = this.boardEntering;
      this.boardEntering = false;
      const item = engine.selectedCase();
      this.tweens.killTweensOf(this.boardItems.list);
      this.boardItems.removeAll(true);
      if (!item) {
        this.boardItems.add(this.add.text(480, 360, "No ticket selected.\nPick one up from the inbox.", {
          fontFamily: "sans-serif", fontSize: "22px", color: "#3b2414", align: "center", resolution: 2
        }).setOrigin(0.5));
        return;
      }
      const seen = this.seen(item);
      // Once a diagnosis is pinned, each found card says whether it fits it.
      const fitKey = item.id + ":" + (item.diagnosis || "");
      const freshFit = this.lastFitKey !== fitKey;
      this.lastFitKey = fitKey;
      this.cardsFor(item).slice(0, 6).forEach((card, i) => {
        const x = 128 + (i % 3) * 170;
        const y = 238 + Math.floor(i / 3) * 222;
        const tilt = ((hash(item.id + card.key) % 7) - 3) * 0.9;
        const fresh = !card.missing && !seen.has(card.key);
        const node = card.missing ? this.missingCard(card) : this.evidenceCard(card, item.diagnosis, freshFit && !entering ? i : -1);
        node.setPosition(x, y).setAngle(card.missing ? 0 : tilt);
        this.boardItems.add(node);
        if (!card.missing) {
          seen.add(card.key);
          if (fresh || entering) {
            node.setAlpha(0).setY(y - 40);
            this.tweens.add({ targets: node, alpha: 1, y, duration: 320, delay: (fresh ? 120 : 0) + i * 60, ease: "Back.easeOut" });
          }
        }
      });
      this.decisionCards(item, entering);
      ref("badge").hidden = true;
    }

    evidenceCard(card, diagnosis, popIndex = -1) {
      const texture = card.initial ? "card-blank" : card.tone === "risk" ? "card-risk" : card.tone === "good" ? "card-good" : "card-info";
      const pin = card.initial ? "white" : card.tone === "risk" ? "red" : card.tone === "good" ? "green" : "blue";
      const node = this.add.container(0, 0);
      const paper = this.add.image(0, 0, texture).setDisplaySize(150, 202);
      const title = this.add.text(-62, -82, card.initial ? "Initial report" : card.source, {
        fontFamily: "sans-serif", fontSize: "12px", fontStyle: "bold", color: "#1d2733", wordWrap: { width: 104 }, resolution: 2
      });
      const body = this.add.text(-62, -50, card.text, {
        fontFamily: "sans-serif", fontSize: "11px", color: "#25313d", wordWrap: { width: 124 }, lineSpacing: 1, resolution: 2
      });
      const pinSprite = this.add.image(0, -96, "pushpins", pinFrame[pin]).setScale(1.2);
      node.add([paper, title, body, pinSprite]);
      if (diagnosis) node.add(this.fitMark(engine.evidenceFit(card, diagnosis), popIndex));
      node.setSize(150, 202).setInteractive({ useHandCursor: true });
      node.on("pointerover", () => {
        this.boardItems.bringToTop(node);
        this.tweens.add({ targets: node, scale: 1.55, angle: 0, duration: 140 });
      });
      node.on("pointerout", () => this.tweens.add({ targets: node, scale: 1, duration: 140 }));
      return node;
    }

    // A tag hanging off the bottom of a card: fits the pinned diagnosis, contradicts it, or has no bearing.
    fitMark(fit, popIndex) {
      const look = {
        fits: { text: "✓ Fits", fill: 0x2f7d3a, edge: 0x3f9b4a },
        against: { text: "? Doesn't fit", fill: 0xb86f12, edge: 0xe0952a },
        none: { text: "No bearing", fill: 0x5b5246, edge: null }
      }[fit || "none"];
      const parts = [];
      if (look.edge) {
        const glow = this.add.graphics();
        glow.lineStyle(4, look.edge, 0.9).strokeRoundedRect(-78, -104, 156, 208, 6);
        parts.push(glow);
      }
      const tag = this.add.container(0, 101);
      const label = this.add.text(0, 0, look.text, {
        fontFamily: "sans-serif", fontSize: "12px", fontStyle: "bold", color: "#ffffff", resolution: 2
      }).setOrigin(0.5);
      const width = label.width + 20;
      const pill = this.add.graphics();
      pill.fillStyle(look.fill, fit ? 1 : 0.85).fillRoundedRect(-width / 2, -11, width, 22, 11);
      tag.add([pill, label]);
      parts.push(tag);
      if (popIndex >= 0) {
        tag.setScale(0);
        this.tweens.add({ targets: tag, scale: 1, duration: 220, delay: 80 + popIndex * 90, ease: "Back.easeOut" });
        if (parts[0] !== tag) {
          parts[0].setAlpha(0);
          this.tweens.add({ targets: parts[0], alpha: 1, duration: 260, delay: 80 + popIndex * 90 });
        }
      }
      return parts;
    }

    missingCard(card) {
      const node = this.add.container(0, 0);
      const outline = this.add.graphics();
      outline.fillStyle(0x3b2414, 0.12).fillRoundedRect(-75, -101, 150, 202, 8);
      outline.lineStyle(2, 0x3b2414, 0.45).strokeRoundedRect(-75, -101, 150, 202, 8);
      const label = this.add.text(0, 0, `?\n${card.missing.label}`, {
        fontFamily: "sans-serif", fontSize: "13px", color: "#3b2414", align: "center", resolution: 2
      }).setOrigin(0.5).setAlpha(0.75);
      node.add([outline, label]);
      node.setSize(150, 202).setInteractive({ useHandCursor: true });
      node.on("pointerdown", (pointer) => {
        if (!this.onCanvas(pointer)) return;
        if (card.missing.id === "question") this.startCall();
        else this.openApp(card.missing.id);
      });
      return node;
    }

    decisionCards(item, entering) {
      const unlocked = engine.classificationUnlocked(item) || item.status === "resolved";
      const slots = [
        { id: "diagnosis", label: "Diagnosis", value: item.diagnosis && engine.labelFor(engine.diagnosisOptions, item.diagnosis), pin: "yellow", y: 196 },
        { id: "category", label: "Category", value: item.category && engine.labelFor(engine.categoryOptions, item.category), pin: "black", y: 352 }
      ];
      this.lastDecision = this.lastDecision || {};
      for (const slot of slots) {
        const node = this.add.container(762, slot.y);
        if (slot.value) {
          const paper = this.add.image(0, 0, "card-blank").setDisplaySize(130, 250).setAngle(90);
          const label = this.add.text(0, -34, slot.label.toUpperCase(), { fontFamily: "monospace", fontSize: "12px", color: "#5c6670", resolution: 2 }).setOrigin(0.5);
          const value = this.add.text(0, 6, slot.value, { fontFamily: "sans-serif", fontSize: "20px", fontStyle: "bold", color: "#1d2733", align: "center", wordWrap: { width: 220 }, resolution: 2 }).setOrigin(0.5);
          node.add([paper, label, value, this.add.image(0, -58, "pushpins", pinFrame[slot.pin]).setScale(1.2)]);
          if (slot.id === "diagnosis") {
            const fit = engine.evidenceFitSummary(item);
            const line = this.add.text(0, 40, `✓ ${fit.fits} fit   ? ${fit.against} don't`, {
              fontFamily: "sans-serif", fontSize: "13px", fontStyle: "bold", color: fit.against ? "#a35c00" : "#2f7d3a", resolution: 2
            }).setOrigin(0.5);
            node.add(line);
          }
        } else {
          const box = this.add.graphics();
          box.fillStyle(0x3b2414, 0.12).fillRoundedRect(-125, -65, 250, 130, 8);
          box.lineStyle(2, 0x3b2414, 0.45).strokeRoundedRect(-125, -65, 250, 130, 8);
          const text = this.add.text(0, 0, unlocked ? `${slot.label}\nClick to choose` : `${slot.label}\nGather evidence first`, {
            fontFamily: "sans-serif", fontSize: "15px", color: "#3b2414", align: "center", resolution: 2
          }).setOrigin(0.5).setAlpha(0.8);
          node.add([box, text]);
        }
        node.setSize(250, 130).setInteractive({ useHandCursor: true });
        node.on("pointerdown", (pointer) => this.openPicker(slot.id, pointer));
        this.boardItems.add(node);
        const key = item.id + slot.id;
        if (slot.value && (this.lastDecision[key] !== slot.value || entering)) {
          node.setAlpha(0).setY(slot.y - 30);
          this.tweens.add({ targets: node, alpha: 1, y: slot.y, duration: 280, ease: "Back.easeOut" });
        }
        this.lastDecision[key] = slot.value;
      }

      if (item.priority) {
        const stamp = this.add.container(762, 512).setAngle(-9);
        const ink = this.add.graphics();
        ink.lineStyle(5, 0xc8312b, 0.9).strokeRoundedRect(-78, -40, 156, 80, 12);
        const text = this.add.text(0, 2, item.priority, { fontFamily: "monospace", fontSize: "46px", fontStyle: "bold", color: "#c8312b", resolution: 2 }).setOrigin(0.5).setAlpha(0.9);
        const label = this.add.text(0, -54, "PRIORITY", { fontFamily: "monospace", fontSize: "12px", color: "#3b2414", resolution: 2 }).setOrigin(0.5).setAngle(9);
        stamp.add([ink, text, label]);
        stamp.setSize(170, 100).setInteractive({ useHandCursor: true }).on("pointerdown", (pointer) => this.openPicker("priority", pointer));
        this.boardItems.add(stamp);
        const key = item.id + "priority";
        if (this.lastDecision[key] !== item.priority) {
          stamp.setScale(2.2).setAlpha(0);
          this.tweens.add({ targets: stamp, scale: 1, alpha: 1, duration: 180, ease: "Quad.easeIn" });
        }
        this.lastDecision[key] = item.priority;
      } else {
        const node = this.add.text(762, 512, unlocked ? "Priority\nClick to stamp" : "Priority\nGather evidence first", {
          fontFamily: "sans-serif", fontSize: "15px", color: "#3b2414", align: "center", resolution: 2
        }).setOrigin(0.5).setAlpha(0.8);
        node.setInteractive({ useHandCursor: true }).on("pointerdown", (pointer) => this.openPicker("priority", pointer));
        this.boardItems.add(node);
      }
    }

    // ---- classification picker: diagnosis, then owner, then priority, each explained ----
    // Phaser also hears presses aimed at the DOM overlay; only act on ones that hit the canvas.
    onCanvas(pointer) {
      return !pointer?.event || pointer.event.target === this.game.canvas;
    }

    openPicker(kind, pointer) {
      if (!this.onCanvas(pointer) || !engine.workable(engine.selectedCase())) return;
      this.picker = kind;
      this.renderPicker();
    }

    choose(kind, id) {
      const item = engine.selectedCase();
      if (kind === "diagnosis") engine.chooseDiagnosis(id);
      if (kind === "category") engine.chooseCategory(id);
      if (kind === "priority") {
        engine.choosePriority(id);
        this.cameras.main.shake(140, 0.006);
      }
      this.picker = this.nextMissing(item) || null;
      this.render();
      if (!this.picker) this.toast("Diagnosis complete. Next: Fix.", "good");
      else if (kind === "diagnosis") {
        const fit = engine.evidenceFitSummary(item);
        const name = engine.labelFor(engine.diagnosisOptions, id);
        if (fit.against) this.toast(`${fit.against} card${fit.against > 1 ? "s" : ""} on the board ${fit.against > 1 ? "don't" : "doesn't"} fit ${name}.`, "warn");
        else this.toast(`${fit.fits} of ${fit.total} cards fit ${name}. Nothing contradicts it yet.`, "good");
      }
    }

    renderPicker() {
      const picker = ref("picker");
      const item = engine.selectedCase();
      picker.hidden = !(this.mode === "board" && this.picker && item);
      if (picker.hidden) return;
      if (this.picker === "locked" || !engine.classificationUnlocked(item)) {
        picker.innerHTML = `<div class="picker-head"><h3>Not yet</h3><button type="button" class="picker-x" data-act="picker-close" aria-label="Close">×</button></div>
          <p class="picker-prompt">Find at least one piece of evidence before you diagnose.</p>
          <button type="button" class="screen-button primary" data-act="step" data-id="gather">Gather evidence</button>`;
        return;
      }
      const kinds = [["diagnosis", "Cause"], ["category", "Owner"], ["priority", "Urgency"]];
      const prompts = {
        diagnosis: ["What is causing it?", "Three suspects fit this ticket. Once you pin one, each card shows whether it fits. You can change it any time."],
        category: ["Who owns this kind of problem?", "Pick the team whose job this is."],
        priority: ["How urgent is it?", "Judge the impact, not how loudly it was reported."]
      };
      let options;
      if (this.picker === "diagnosis") {
        const ids = shuffle([...(item.suspects || engine.diagnosisOptions.map((o) => o.id))], hash(item.id + ":suspects"));
        options = ids.map((id) => engine.diagnosisOptions.find((o) => o.id === id)).map((o) => ({ id: o.id, label: o.label, hint: o.hint }));
      } else if (this.picker === "category") {
        options = engine.categoryOptions.map((o) => ({ id: o.id, label: o.label, sub: o.owner, hint: o.hint }));
      } else {
        options = engine.priorities.map((p) => ({ id: p, label: p, sub: engine.priorityGuide[p].label, hint: engine.priorityGuide[p].hint }));
      }
      const [title, prompt] = prompts[this.picker];
      picker.innerHTML = `
        <div class="picker-head">
          <div class="picker-tabs">${kinds.map(([kind, label]) => `<button type="button" class="${kind === this.picker ? "active" : ""} ${item[kind] ? "done" : ""}" data-act="pick-slot" data-id="${kind}">${item[kind] ? "✓ " : ""}${label}</button>`).join("")}</div>
          <button type="button" class="picker-x" data-act="picker-close" aria-label="Close">×</button>
        </div>
        <h3>${title}</h3>
        <p class="picker-prompt">${prompt}</p>
        <div class="picker-options">${options.map((o, i) => `
          <button type="button" class="picker-option ${item[this.picker] === o.id ? "selected" : ""}" data-act="${this.picker}" data-id="${o.id}">
            <kbd>${i + 1}</kbd><span><strong>${escape(o.label)}</strong>${o.sub ? ` <em>${escape(o.sub)}</em>` : ""}<small>${escape(o.hint)}</small></span>
          </button>`).join("")}</div>`;
    }

    // ---- troubleshooting and closing ----
    routingApp(item) {
      if (!item) return `<div class="screen-head"><h3>Resolve</h3></div><p class="screen-muted">Select a ticket first.</p>`;
      if (!engine.workable(item)) {
        return `<div class="screen-head"><h3>Resolve</h3></div><p class="screen-muted">${item.onHold ? "Ticket is on hold. Resume it first." : `Closed as ${escape(engine.labelFor(engine.resolutionOptions, item.resolution))}.`}</p>`;
      }
      const unclassified = !item.diagnosis || !item.category || !item.priority;
      const noSteps = unclassified || !item.troubleshooting.length;
      const tab = this.resolveTab || (item.troubleshooting.length ? "close" : "fix");
      const tabs = `<div class="screen-tabs">
        <button type="button" class="${tab === "fix" ? "active" : ""}" data-act="resolve-tab" data-id="fix">3 · Fix${item.troubleshooting.length ? " ✓" : ""}</button>
        <button type="button" class="${tab === "close" ? "active" : ""}" data-act="resolve-tab" data-id="close">4 · Close</button>
      </div>`;
      if (tab === "fix") {
        const steps = engine.troubleshootingOptions.map((step) => `
          <button type="button" class="fix-card ${item.troubleshooting.includes(step.id) ? "selected" : ""}" data-act="troubleshoot" data-id="${step.id}" ${unclassified ? "disabled" : ""}>
            <strong>${escape(step.label)}</strong><small>${item.troubleshootingPerformed?.includes(step.id) ? "done" : step.cost + "m"}</small>
            <span>${escape(step.hint)}</span>
          </button>`).join("");
        return tabs + `<p class="screen-prompt">${unclassified
          ? "Finish the diagnosis on the evidence board first."
          : "Pick the step that addresses the cause. Extra steps cost time and are marked down in review."}</p>
          <div class="fix-grid">${steps}</div>`;
      }
      const readiness = engine.closeReadinessFor(item);
      const groups = engine.resolutionGroups.map((group) => `
        <div class="final-group ${group.ids.length > 2 ? "wide" : ""}"><h4>${escape(group.label)}</h4>${group.ids.map((id) => {
          const option = engine.resolutionOptions.find((entry) => entry.id === id);
          const hint = engine.finalActionHintFor(item, option, noSteps);
          const res = option.resource ? engine.state.resources[option.resource] : null;
          return `<button type="button" class="final-card ${noSteps ? "" : hint.tone}" data-act="resolve" data-id="${option.id}" title="${escape(hint.text)}" ${noSteps || engine.resourceExhausted(option) ? "disabled" : ""}>
            <strong>${escape(option.label)}</strong><small>${option.cost}m${res ? ` · ${res.remaining} left` : ""}</small>
            <span>${escape(option.note)}</span></button>`;
        }).join("")}</div>`).join("");
      return tabs + (noSteps
        ? `<p class="screen-prompt">${unclassified ? "Finish the diagnosis on the evidence board first." : "Pick a troubleshooting step on the Fix tab first."}</p>`
        : `<div class="screen-readiness ${readiness.tone}">${readiness.summary.startsWith(readiness.label) ? "" : `<b>${readiness.label}:</b> `}${escape(readiness.summary)}</div>`)
        + `<div class="final-groups">${groups}</div>`;
    }

    fileToOutbox() {
      const [x, y, w, h] = hotspots.find((spot) => spot.id === "outbox").rect;
      this.setMode("desk");
      this.paper.setVisible(true).setPosition(480, 280).setDisplaySize(120, 160).setAlpha(1).setAngle(0);
      this.tweens.add({
        targets: this.paper, x: x + w / 2, y: y + h / 2, displayWidth: 46, displayHeight: 62, angle: 80,
        duration: 650, ease: "Cubic.easeIn",
        onComplete: () => this.paper.setVisible(false)
      });
      this.app = engine.workable(engine.selectedCase()) ? "ticket" : "queue";
    }
  };
}
