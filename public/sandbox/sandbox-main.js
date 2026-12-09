// Boots scratch-vm + scratch-render inside the sandboxed iframe.
// Message types are documented in src/sandbox/protocol.ts.
(function () {
  // ---- hardened messaging ---------------------------------------------------
  // This page runs in a sandboxed iframe, so its own origin may be opaque ("null"). The host
  // page still has a real origin: learn it, address every message to it (never a wildcard
  // unless this page was opened directly) and accept nothing that did not come from it.
  // Fail closed: never fall back to "*". The host announces its origin in a handshake.
  function hostOrigin() {
    try {
      if (location.ancestorOrigins && location.ancestorOrigins.length) return location.ancestorOrigins[0]
    } catch (e) {}
    try {
      if (document.referrer) {
        var o = new URL(document.referrer).origin
        if (o && o !== "null") return o
      }
    } catch (e) {}
    return null
  }
  var HOST_ORIGIN = hostOrigin()
  var TARGET_ORIGIN = HOST_ORIGIN && HOST_ORIGIN !== "null" ? HOST_ORIGIN : null
  var outgoingQueue = []
  function flushQueue() {
    while (outgoingQueue.length && TARGET_ORIGIN) {
      var item = outgoingQueue.shift()
      try { window.parent.postMessage(item.msg, TARGET_ORIGIN, item.transfer || []) } catch (e) {}
    }
  }
  function post(msg, transfer) {
    if (!TARGET_ORIGIN) { outgoingQueue.push({ msg: msg, transfer: transfer }); return }
    window.parent.postMessage(msg, TARGET_ORIGIN, transfer || [])
  }
  function setHostOrigin(origin) {
    if (typeof origin !== "string" || !origin || origin === "null") return
    HOST_ORIGIN = origin
    TARGET_ORIGIN = origin
    flushQueue()
  }
  /** true only for a message that really came from the host page at its known origin */
  function fromHost(ev) {
    if (ev.source !== window.parent) return false
    if (HOST_ORIGIN === null) {
      // accept only the origin-announcement handshake until origin is known
      return ev.data && typeof ev.data.type === "string" && ev.data.type === "origin"
    }
    return ev.origin === HOST_ORIGIN
  }

  // ---- limits ---------------------------------------------------------------
  // Keep in sync with src/sandbox/protocol.ts. Messages in and out are bounded, so neither a
  // malformed message nor a project spamming the console can exhaust the host page.
  var MAX_TEXT = 2000
  var MAX_ANSWER = 4000
  var MAX_KEY = 64
  var MAX_WATCHERS = 100
  var MAX_PROJECT_BYTES = 128 * 1024 * 1024
  var LOGS_PER_SECOND = 60

  function clip(text, max) {
    var s = text === null || text === undefined ? "" : String(text)
    return s.length > max ? s.slice(0, max) + "\u2026" : s
  }
  // Console lines are rate limited: a `forever say` project otherwise posts thousands of
  // messages a second and starves the editor. Extra lines are dropped and counted.
  var logCount = 0
  var logStart = 0
  var suppressed = 0
  function log(level, text, sprite) {
    var now = Date.now()
    if (now - logStart >= 1000) {
      logStart = now
      logCount = 0
      if (suppressed) {
        var n = suppressed
        suppressed = 0
        post({ type: "log", level: "warn", text: "(" + n + " console line(s) suppressed: too many in one second)" })
      }
    }
    var s = clip(text, MAX_TEXT)
    if (logCount >= LOGS_PER_SECOND) { suppressed++; return }
    logCount++
    post({ type: "log", level: level, text: s, sprite: sprite })
    // opened directly in a tab (no parent page): show problems on the page itself
    if (window.parent === window) document.getElementById("out").textContent += level + ": " + s + "\n"
  }

  // ---- untrusted input ------------------------------------------------------
  function isProjectBuffer(b) {
    return b instanceof ArrayBuffer && b.byteLength > 0 && b.byteLength <= MAX_PROJECT_BYTES
  }
  function finite(n) { return typeof n === "number" && isFinite(n) ? n : null }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)) }
  /** Only known, in-range sprite properties are applied; anything else is dropped. */
  function cleanPatch(p) {
    if (!p || typeof p !== "object") return null
    var out = {}
    if (typeof p.name === "string" && p.name) out.name = clip(p.name, 100)
    var x = finite(p.x), y = finite(p.y)
    if (x !== null) out.x = clamp(x, -1e6, 1e6)
    if (y !== null) out.y = clamp(y, -1e6, 1e6)
    var size = finite(p.size)
    if (size !== null) out.size = clamp(size, 1, 1000)
    var direction = finite(p.direction)
    if (direction !== null) out.direction = direction
    if (p.rotationStyle === "all around" || p.rotationStyle === "left-right" || p.rotationStyle === "don't rotate") {
      out.rotationStyle = p.rotationStyle
    }
    if (typeof p.visible === "boolean") out.visible = p.visible
    return out
  }
  /** Watched variables, bounded in count and string length. */
  function cleanWatchers(vars) {
    if (!Array.isArray(vars)) return []
    var out = []
    for (var i = 0; i < vars.length && out.length < MAX_WATCHERS; i++) {
      var v = vars[i]
      if (!v || typeof v.key !== "string" || typeof v.name !== "string" || !v.name) continue
      out.push({
        key: clip(v.key, 200),
        label: clip(typeof v.label === "string" ? v.label : v.name, 100),
        scope: v.scope === "local" ? "local" : "global",
        sprite: typeof v.sprite === "string" ? clip(v.sprite, 100) : undefined,
      })
    }
    return out
  }

  // ---- Scratch's own translate service answers with `Access-Control-Allow-Origin: https://scratch.mit.edu`,
  // so the browser drops the response on any other site and the translate block reports an empty string.
  // Re-route just that request to Google's CORS-open translate endpoint and hand the extension back the
  // `{"result": "..."}` body it expects, so the block keeps working outside Scratch.
  var SCRATCH_TRANSLATE = /^https:\/\/translate-service\.scratch\.mit\.edu\/translate\?/i
  var GOOGLE_LANG = { "pt-br": "pt", "zh-cn": "zh-CN", "zh-tw": "zh-TW", "nb": "no", "fil": "tl" }
  var nativeFetch = window.fetch
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || ""
      if (!SCRATCH_TRANSLATE.test(url)) return nativeFetch.apply(this, arguments)
      var params = new URL(url).searchParams
      var lang = (params.get("language") || "en").toLowerCase()
      var google = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=" +
        encodeURIComponent(GOOGLE_LANG[lang] || lang) + "&q=" + encodeURIComponent(params.get("text") || "")
      return nativeFetch.call(this, google).then(function (r) {
        if (!r.ok) throw new Error("translate HTTP " + r.status)
        return r.json()
      }).then(function (data) {
        var out = ""
        var chunks = (data && data[0]) || []
        for (var i = 0; i < chunks.length; i++) out += (chunks[i] && chunks[i][0]) || ""
        return new Response(JSON.stringify({ result: out }), { status: 200, headers: { "Content-Type": "application/json" } })
      })
    }
  }

  // ---- A small audio engine implementing what scratch-vm needs (decodeSoundPlayer, banks, play/stop/volume).
  // Used when the scratch-audio bundle isn't available, so sound never depends on a package build.
  function TinyAudioEngine() {
    var Ctx = window.AudioContext || window.webkitAudioContext
    this.audioContext = new Ctx()
    this.inputNode = this.audioContext.createGain()
    this.inputNode.connect(this.audioContext.destination)
    this._n = 0
  }
  TinyAudioEngine.prototype.getLoudness = function () { return -1 }
  TinyAudioEngine.prototype.createBank = function () { return new TinyBank(this) }
  // scratch-vm's extensions (text to speech) call createEffectChain() and expect a chain with set().
  TinyAudioEngine.prototype.createEffectChain = function () {
    var gain = this.audioContext.createGain()
    gain.connect(this.inputNode)
    return {
      gain: gain,
      set: function (name, value) { if (name === "volume") gain.gain.value = value },
      connect: function (node) { gain.connect(node) },
      dispose: function () { try { gain.disconnect() } catch (e) {} },
    }
  }

  // A decoded sound, with the player API scratch-vm's text to speech extension uses
  // (setPlaybackRate, connect(chain), play(), stop() and the 'stop' event).
  function TinyPlayer(engine, id, buffer) {
    this.engine = engine; this.id = id; this.buffer = buffer
    this.rate = 1; this.chain = null; this.src = null; this.listeners = {}
  }
  TinyPlayer.prototype.setPlaybackRate = function (rate) { this.rate = rate || 1 }
  TinyPlayer.prototype.connect = function (chain) { this.chain = chain }
  TinyPlayer.prototype.on = function (name, fn) { (this.listeners[name] || (this.listeners[name] = [])).push(fn) }
  TinyPlayer.prototype._emit = function (name) {
    var list = this.listeners[name] || []
    this.listeners[name] = [] // 'stop' fires once, like the real player
    for (var i = 0; i < list.length; i++) { try { list[i]() } catch (e) {} }
  }
  TinyPlayer.prototype.play = function () {
    var self = this, ctx = this.engine.audioContext
    try { if (ctx.state === "suspended") ctx.resume() } catch (e) {}
    this.stop(false) // restart if it is already playing
    var src = ctx.createBufferSource()
    src.buffer = this.buffer
    src.playbackRate.value = this.rate
    if (this.chain) src.connect(this.chain.gain)
    else src.connect(this.engine.inputNode)
    src.onended = function () { if (self.src === src) { self.src = null; self._emit("stop") } }
    this.src = src
    src.start(0)
  }
  TinyPlayer.prototype.stop = function (notify) {
    var src = this.src
    this.src = null
    if (src) { try { src.onended = null; src.stop() } catch (e) {} }
    if (notify !== false) this._emit("stop")
  }
  TinyPlayer.prototype.dispose = function () { this.stop(false) }

  TinyAudioEngine.prototype.decodeSoundPlayer = function (sound) {
    var ctx = this.audioContext
    var engine = this
    var id = "snd" + this._n++
    var d = sound.data
    var ab = d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)
    return new Promise(function (resolve) {
      function ok(buffer) { resolve(new TinyPlayer(engine, id, buffer)) }
      function silent() { ok(ctx.createBuffer(1, 1, 22050)) } // undecodable (e.g. ADPCM): keep loading, play nothing
      var p = ctx.decodeAudioData(ab, ok, silent)
      if (p && p.then) p.then(ok, silent)
    })
  }
  function volumeOf(target) { return (target && typeof target.volume === "number" ? target.volume : 100) / 100 }
  function TinyBank(engine) { this.engine = engine; this.players = {}; this.playing = [] }
  TinyBank.prototype.addSoundPlayer = function (p) { this.players[p.id] = p }
  TinyBank.prototype.getSoundPlayer = function (id) { return this.players[id] }
  TinyBank.prototype.dispose = function () { this.stopAllSounds() }
  TinyBank.prototype.stop = function (target, soundId) { this._stop(function (e) { return e.target === target && e.soundId === soundId }) }
  TinyBank.prototype.stopAllSounds = function (target) { this._stop(function (e) { return !target || e.target === target }) }
  TinyBank.prototype._stop = function (match) {
    var keep = []
    for (var i = 0; i < this.playing.length; i++) {
      var e = this.playing[i]
      if (match(e)) { try { e.src.stop() } catch (err) {} e.done() } else keep.push(e)
    }
    this.playing = keep
  }
  TinyBank.prototype.setEffects = function (target) {
    for (var i = 0; i < this.playing.length; i++) if (this.playing[i].target === target) this.playing[i].gain.gain.value = volumeOf(target)
  }
  TinyBank.prototype.playSound = function (target, soundId) {
    var self = this, p = this.players[soundId]
    if (!p) return Promise.resolve()
    this.stop(target, soundId) // playing a sound again restarts it
    var ctx = this.engine.audioContext
    try { if (ctx.state === "suspended") ctx.resume() } catch (e) {}
    var src = ctx.createBufferSource()
    src.buffer = p.buffer
    var gain = ctx.createGain()
    gain.gain.value = volumeOf(target)
    src.connect(gain)
    gain.connect(this.engine.inputNode)
    return new Promise(function (resolve) {
      var entry = { src: src, gain: gain, target: target, soundId: soundId, done: resolve }
      src.onended = function () {
        self.playing = self.playing.filter(function (x) { return x !== entry })
        resolve()
      }
      self.playing.push(entry)
      src.start(0)
    })
  }

  function status(text) { post({ type: "status", text: text }) } // boot progress, shown next to the stage controls
  status("sandbox 0.6.0: scripts loaded")

  // anything that goes wrong in here is reported to the console under the stage
  window.addEventListener("error", function (e) {
    log("error", "Stage error: " + e.message + (e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : ""))
  })
  window.addEventListener("unhandledrejection", function (e) {
    log("error", "Stage error: " + (e.reason && e.reason.message ? e.reason.message : e.reason))
  })

  // The UMD bundles don't all export the class directly: depending on the version the global is the class itself,
  // or a module object like { default: Class } / { ScratchStorage: Class }. Unwrap whichever it is.
  function resolveCtor(obj, name) {
    if (typeof obj === "function") return obj
    if (obj && typeof obj === "object") {
      if (typeof obj.default === "function") return obj.default
      if (obj.default && typeof obj.default.default === "function") return obj.default.default
      if (typeof obj[name] === "function") return obj[name]
      var keys = Object.keys(obj)
      for (var i = 0; i < keys.length; i++) if (typeof obj[keys[i]] === "function") return obj[keys[i]]
    }
    return null
  }
  function describe(obj) {
    if (obj === undefined) return "not defined"
    if (obj && typeof obj === "object") return "an object with keys [" + Object.keys(obj).join(", ") + "]"
    return typeof obj
  }

  var VM = resolveCtor(window.VirtualMachine, "VirtualMachine")
  var Render = resolveCtor(window.ScratchRender, "ScratchRender")
  var Storage = resolveCtor(window.ScratchStorage, "ScratchStorage")
  var Audio = resolveCtor(window.AudioEngine, "AudioEngine")

  var missing = []
  if (!VM) missing.push("VirtualMachine (scratch-vm): " + describe(window.VirtualMachine))
  if (!Render) missing.push("ScratchRender (scratch-render): " + describe(window.ScratchRender))
  if (!Storage) missing.push("ScratchStorage (scratch-storage): " + describe(window.ScratchStorage))
  if (missing.length) {
    log("error", "Scratch bundles are not usable: " + missing.join("; ") + ". Check public/vendor/ (npm install runs the copy script).")
    return
  }

  // scratch-render needs WebGL; test on a throwaway canvas (a context can't be re-created with new attributes)
  var probe = document.createElement("canvas")
  if (!(probe.getContext("webgl") || probe.getContext("experimental-webgl"))) {
    log("error", "WebGL is not available in this browser, so the stage can't draw. In Firefox check about:support (WebGL) and that webgl.disabled is false.")
    return
  }

  status("WebGL ok")
  var canvas = document.getElementById("stage")
  // Keep the 4:3 picture whole whatever size the parent gives this frame: the stage is 373x280
  // in the phone sheet and the whole screen in fullscreen, so scale to fit and letterbox.
  function fitStage() {
    var s = Math.min(window.innerWidth / 480, window.innerHeight / 360)
    if (!(s > 0)) return
    canvas.style.width = Math.round(480 * s) + "px"
    canvas.style.height = Math.round(360 * s) + "px"
  }
  fitStage()
  window.addEventListener("resize", fitStage)
  var vm = new VM()
  vm.attachStorage(new Storage())
  var audio = null
  if (Audio) {
    try { audio = new Audio() } catch (e) { audio = null }
  }
  if (!audio) {
    try { audio = new TinyAudioEngine(); log("info", "Sound: using the built-in audio engine.") } catch (e) { audio = null; log("info", "Sound unavailable: " + e.message) }
  }
  if (audio) vm.attachAudioEngine(audio)

  // Scratch 2 / Scratch 1 projects need these adapters to convert their costumes
  var SvgLib = window.ScratchSVGRenderer
  if (SvgLib && !SvgLib.SVGRenderer && SvgLib.default) SvgLib = SvgLib.default
  var canConvertV2 = !!(SvgLib && SvgLib.SVGRenderer && SvgLib.BitmapAdapter)
  if (canConvertV2) {
    try { vm.attachV2SVGAdapter(new SvgLib.SVGRenderer()); vm.attachV2BitmapAdapter(new SvgLib.BitmapAdapter()) } catch (e) { canConvertV2 = false }
  }
  try {
    vm.attachRenderer(new Render(canvas))
  } catch (e) {
    log("error", "Could not create the renderer: " + (e && e.message ? e.message : e))
    return
  }
  status("renderer created")
  vm.setCompatibilityMode(true) // 30 fps, like the Scratch player
  vm.start()

  // browsers keep audio suspended until a user gesture; the click happened in the parent page
  function wakeAudio() {
    try { if (audio && audio.audioContext && audio.audioContext.state === "suspended") audio.audioContext.resume() } catch (e) {}
  }
  window.addEventListener("pointerdown", wakeAudio)
  window.addEventListener("keydown", wakeAudio)

  // scratch-vm: runtime.emit('SAY', target, 'say' | 'think', text)
  var lastSay = { key: "", at: 0 }
  vm.runtime.on("SAY", function (target, type, text) {
    var s = text === null || text === undefined ? "" : String(text)
    if (!s) return // empty text just clears the bubble
    var name = target && target.getName ? target.getName() : undefined
    var key = type + "|" + name + "|" + s
    var now = Date.now()
    if (key === lastSay.key && now - lastSay.at < 150) return // the VM can emit one bubble twice in a row
    lastSay = { key: key, at: now }
    log(type === "think" ? "think" : "say", s, name)
  })
  // `ask … and wait`: the parent shows the prompt and sends the answer back
  vm.runtime.on("QUESTION", function (q) {
    post({ type: "ask", question: q === null ? null : String(q) })
    if (q !== null) log("event", "Asking: " + String(q))
  })

  // ---- Granular engine logging -------------------------------------------------
  // Lifecycle, hats, clones, live property patches and (while scripts run) a diff of
  // positions, visibility, costumes and variables. Everything is reported to the console
  // under the stage, so a project can be debugged without opening devtools.
  var running = false
  var loading = false
  var lastState = null
  var lastKey = { key: "", at: 0 }
  var round2 = function (n) { return Math.round(n * 100) / 100 }

  function nameOf(t) { return t && t.getName ? t.getName() : "?" }
  function originalTargets() {
    var out = []
    for (var i = 0; i < vm.runtime.targets.length; i++) if (vm.runtime.targets[i].isOriginal) out.push(vm.runtime.targets[i])
    return out
  }
  function cloneCount() { return vm.runtime.targets.length - originalTargets().length }
  function blockCount() {
    var n = 0
    for (var i = 0; i < vm.runtime.targets.length; i++) {
      var blocks = vm.runtime.targets[i].blocks
      if (blocks && blocks._blocks) n += Object.keys(blocks._blocks).length
    }
    return n
  }
  function costumeCount() {
    var n = 0
    for (var i = 0; i < vm.runtime.targets.length; i++) if (vm.runtime.targets[i].getCostumes) n += vm.runtime.targets[i].getCostumes().length
    return n
  }
  function logKey(key) {
    var now = Date.now()
    if (key === lastKey.key && now - lastKey.at < 400) return // key repeat
    lastKey = { key: key, at: now }
    log("event", "Key pressed: " + key)
  }

  // hat blocks: which script was started, and with which menu field
  var startHats = vm.runtime.startHats.bind(vm.runtime)
  // Only report hats that actually started a script, and skip the ones the runtime polls every
  // frame (touching / greater-than) and the flag (which has its own lifecycle lines).
  var POLLED_HATS = { event_whentouchingobject: 1, event_whengreaterthan: 1, event_whenflagclicked: 1 }
  vm.runtime.startHats = function (requestedHat, optMatchFields) {
    var threads = startHats.apply(null, arguments)
    if (threads.length && !loading && !POLLED_HATS[requestedHat]) {
      var keys = optMatchFields ? Object.keys(optMatchFields) : []
      var detail = keys.length ? " [" + keys.map(function (k) { return k + "=" + optMatchFields[k] }).join(", ") + "]" : ""
      log("event", "Hat " + requestedHat + detail + " → " + threads.length + " script(s)")
    }
    return threads
  }

  vm.runtime.on("PROJECT_START", function () {
    if (!loading) log("event", "Green flag: starting scripts")
  })
  vm.runtime.on("PROJECT_RUN_START", function () {
    if (loading) return
    running = true
    lastState = null
    log("event", "Scripts running (" + vm.runtime.threads.length + " thread(s), " + cloneCount() + " clone(s))")
  })
  vm.runtime.on("PROJECT_RUN_STOP", function () {
    if (loading) return
    running = false
    lastState = null
    log("event", "Scripts finished — nothing is running (" + cloneCount() + " clone(s) left)")
  })
  vm.runtime.on("PROJECT_STOP_ALL", function () {
    // the Stop button logs this itself; loading a project also stops everything
    running = false
    lastState = null
  })
  vm.runtime.on("targetWasCreated", function (t, source) {
    if (loading || !t || t.isOriginal) return
    log("event", "Clone created: " + (source && source.getName ? nameOf(source) : nameOf(t)) + " (" + cloneCount() + " on stage)")
  })
  vm.runtime.on("targetWasRemoved", function (t) {
    if (loading || !t || t.isOriginal) return
    log("event", "Clone deleted: " + nameOf(t) + " (" + cloneCount() + " left)")
  })

  // before/after state of every original target and every variable value
  function snapshot() {
    var out = []
    var targets = originalTargets()
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i]
      var fields = { x: round2(t.x), y: round2(t.y), direction: round2(t.direction), size: round2(t.size) }
      if (!t.isStage) fields.visible = !!t.visible
      var c = t.getCurrentCostume ? t.getCurrentCostume() : null
      if (c) fields.costume = c.name
      out.push({ key: "t:" + nameOf(t), label: t.isStage ? "Stage" : "Sprite " + nameOf(t), fields: fields })
    }
    for (var j = 0; j < targets.length; j++) {
      var tt = targets[j]
      var vars = tt.variables || {}
      for (var id in vars) {
        if (!Object.prototype.hasOwnProperty.call(vars, id)) continue
        var v = vars[id]
        if (!v || v.type === "list") continue
        var label = (tt.isStage ? "" : nameOf(tt) + ".") + v.name
        out.push({ key: "v:" + label, label: label, fields: { value: typeof v.value === "number" ? round2(v.value) : v.value } })
      }
    }
    return out
  }
  function reportChanges(prev, next) {
    var lines = []
    for (var i = 0; i < next.length; i++) {
      var b = next[i], a = null
      for (var j = 0; j < prev.length; j++) if (prev[j].key === b.key) { a = prev[j]; break }
      if (!a) continue
      var diffs = []
      for (var f in b.fields) if (String(a.fields[f]) !== String(b.fields[f])) diffs.push(f + " " + a.fields[f] + " → " + b.fields[f])
      if (diffs.length) lines.push(b.label + ": " + diffs.join(", "))
    }
    for (var k = 0; k < lines.length && k < 6; k++) log("event", lines[k])
    if (lines.length > 6) log("event", "+" + (lines.length - 6) + " more change(s) this tick…")
  }
  setInterval(function () {
    if (!running) return
    var next = snapshot()
    if (lastState) reportChanges(lastState, next)
    lastState = next
  }, 500)

  // live property changes from the panel next to the stage (no project reload)
  function spriteByName(name) {
    var ts = vm.runtime.targets
    for (var i = 0; i < ts.length; i++) if (ts[i].isOriginal && !ts[i].isStage && nameOf(ts[i]) === name) return ts[i]
    return null
  }

  // ---- stage monitors -------------------------------------------------------
  // The panel next to the stage can pin a variable there; poll the watched ones
  // and post their values, so a running project can be read at a glance.
  var watching = []
  function watchedValue(w) {
    var t = w.scope === "global" ? vm.runtime.getTargetForStage() : spriteByName(w.sprite)
    if (!t || !t.variables) return null
    for (var id in t.variables) {
      if (!Object.prototype.hasOwnProperty.call(t.variables, id)) continue
      var v = t.variables[id]
      if (v && v.type !== "list" && v.name === w.name) return v.value
    }
    return null
  }
  setInterval(function () {
    if (!watching.length) return
    var out = []
    for (var i = 0; i < watching.length; i++) {
      var value = watchedValue(watching[i])
      out.push({ key: watching[i].key, text: value === null || value === undefined ? "" : String(value) })
    }
    post({ type: "values", values: out })
  }, 200)
  function applyPatch(msg) {
    var t = spriteByName(msg.name)
    if (!t) return log("warn", "Change ignored: sprite \"" + msg.name + "\" isn't on the stage yet.")
    var p = msg.props || {}, changes = [], before = nameOf(t)
    if (p.name && p.name !== before) {
      t.sprite.name = p.name
      vm.emitTargetsUpdate(false)
      changes.push("name " + before + " → " + p.name)
    }
    var x = typeof p.x === "number" ? p.x : t.x
    var y = typeof p.y === "number" ? p.y : t.y
    if (x !== t.x || y !== t.y) {
      var ox = t.x, oy = t.y
      t.setXY(x, y)
      changes.push("x " + round2(ox) + " → " + round2(t.x) + ", y " + round2(oy) + " → " + round2(t.y))
    }
    if (typeof p.size === "number" && p.size !== t.size) {
      var os = t.size
      t.setSize(p.size)
      changes.push("size " + round2(os) + " → " + round2(t.size))
    }
    if (typeof p.direction === "number" && p.direction !== t.direction) {
      var od = t.direction
      t.setDirection(p.direction)
      changes.push("direction " + round2(od) + " → " + round2(t.direction))
    }
    if (typeof p.visible === "boolean" && p.visible !== t.visible) {
      t.setVisible(p.visible)
      changes.push(p.visible ? "shown" : "hidden")
    }
    if (p.rotationStyle && p.rotationStyle !== t.rotationStyle) {
      t.setRotationStyle(p.rotationStyle)
      changes.push("rotation style → " + t.rotationStyle)
    }
    if (changes.length) log("event", "Sprite " + nameOf(t) + ": " + changes.join(", "))
  }

  // mouse
  function mouse(e, isDown) {
    var r = canvas.getBoundingClientRect()
    vm.postIOData("mouse", { x: e.clientX - r.left, y: e.clientY - r.top, canvasWidth: r.width, canvasHeight: r.height, isDown: isDown })
  }
  canvas.addEventListener("mousemove", function (e) { mouse(e, (e.buttons & 1) === 1) })
  canvas.addEventListener("mousedown", function (e) {
    mouse(e, true)
    try {
      var mx = Math.round(vm.runtime.ioDevices.mouse.getScratchX())
      var my = Math.round(vm.runtime.ioDevices.mouse.getScratchY())
      log("event", "Stage clicked at x " + mx + ", y " + my)
    } catch (err) { /* mouse device not ready */ }
  })
  window.addEventListener("mouseup", function (e) { mouse(e, false) })

  // keyboard (when this frame has focus; the parent forwards keys otherwise)
  window.addEventListener("keydown", function (e) { vm.postIOData("keyboard", { key: e.key, isDown: true }) })
  window.addEventListener("keyup", function (e) { vm.postIOData("keyboard", { key: e.key, isDown: false }) })

  window.addEventListener("message", function (ev) {
    // origin announcement handshake (accepted even before origin is known)
    if (ev.source === window.parent && ev.data && ev.data.type === "origin" && typeof ev.data.origin === "string") {
      setHostOrigin(ev.data.origin)
      return
    }
    if (!fromHost(ev)) return // only the host page, at its own origin, may drive us
    var msg = ev.data
    if (!msg || typeof msg.type !== "string") return
    try {
      if (msg.type === "load") {
        if (!isProjectBuffer(msg.buffer)) return log("warn", "Ignored a load message without a valid project file.")
        loading = true
        vm.stopAll()
        vm.loadProject(msg.buffer).then(function () {
          loading = false
          post({ type: "loaded" })
          log("event", "Project loaded: " + (vm.runtime.targets.length - 1) + " sprite(s), " + blockCount() + " block(s), " + costumeCount() + " costume(s)")
          if (msg.autostart) {
            wakeAudio(); vm.greenFlag(); post({ type: "started" })
            setTimeout(function () {
              if (audio && audio.audioContext && audio.audioContext.state === "suspended")
                log("warn", "The browser is blocking sound until you click the stage once. Click it, then press the flag again.")
            }, 500)
          }
        }).catch(function (err) {
          loading = false
          log("error", "Could not load project: " + (err && err.message ? err.message : err))
        })
      } else if (msg.type === "run") {
        vm.greenFlag()
      } else if (msg.type === "patch") {
        if (typeof msg.name !== "string") return log("warn", "Ignored a sprite change without a sprite name.")
        var props = cleanPatch(msg.props)
        if (props) applyPatch({ name: msg.name, props: props })
      } else if (msg.type === "convert") {
        // open any Scratch file in the VM (it reads .sb, .sb2 and .sb3) and hand back an .sb3 for the editor to import
        if (!isProjectBuffer(msg.buffer) || finite(msg.id) === null) {
          return post({ type: "convertError", id: msg.id, message: "The project file could not be read." })
        }
        loading = true
        vm.stopAll()
        vm.loadProject(msg.buffer)
          .then(function () { return vm.saveProjectSb3() })
          .then(function (blob) { return blob.arrayBuffer ? blob.arrayBuffer() : new Response(blob).arrayBuffer() })
          .then(function (buf) {
            loading = false
            log("event", "Converted a legacy project to .sb3 (" + buf.byteLength + " bytes)")
            post({ type: "converted", id: msg.id, buffer: buf }, [buf])
          })
          .catch(function (err) {
            loading = false
            var why = err && err.message ? err.message : String(err)
            if (!canConvertV2) why += " (Scratch 2 / 1 files need public/vendor/scratch-svg-renderer.js; run node scripts/copy-scratch-assets.mjs)"
            post({ type: "convertError", id: msg.id, message: why })
          })
      } else if (msg.type === "pause") {
        vm.quit() // stop stepping the runtime
        log("event", "Paused: the runtime stopped stepping (Resume to continue)")
      } else if (msg.type === "resume") {
        vm.start()
        log("event", "Resumed: the runtime is stepping again")
      } else if (msg.type === "stop") {
        vm.stopAll()
        vm.start() // in case we were paused
        post({ type: "ask", question: null })
        log("event", "Stop: scripts and clones cleared")
      } else if (msg.type === "watch") {
        watching = cleanWatchers(msg.vars)
      } else if (msg.type === "key") {
        if (typeof msg.key !== "string" || msg.key.length > MAX_KEY) return
        vm.postIOData("keyboard", { key: msg.key, isDown: msg.isDown === true })
        if (msg.isDown === true) logKey(msg.key)
      } else if (msg.type === "answer") {
        var reply = typeof msg.text === "string" ? clip(msg.text, MAX_ANSWER) : ""
        vm.runtime.emit("ANSWER", reply)
        log("event", "Answer: " + reply)
      }
    } catch (err) {
      log("error", String(err && err.message ? err.message : err))
    }
  })

  log("info", "Stage engine ready (sandbox 0.6.0)")
  post({ type: "ready" })
})()
