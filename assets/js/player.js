// The lesson player: plays a lesson's scenes as a narrated, animated video.
// It keeps a clock per scene, reveals slide elements as the narration moves
// on, shows captions, and offers the usual video controls.

import { h, fill, icon, fmtClock, clamp, toast } from './ui.js';
import { renderScene, revealCount, sentences, wordCount } from './scenes.js';
import { createEngine, cap, whenVoicesReady, englishVoices, hasBrowserSpeech, capNow, ENGINE_NAMES } from './narrator.js';
import * as store from './store.js';

const WORDS_PER_SECOND = 2.6;
const TAIL_MS = 700;         // pause after the narration of a scene ends
const RATES = [0.75, 1, 1.25, 1.5, 2];
const PORTRAIT_BELOW = 540;  // stage width in px under which slides stack vertically

function buildTimeline(lesson) {
  return lesson.scenes.map((scene) => {
    const sents = sentences(scene.narration);
    const counts = sents.map(wordCount);
    const totalWords = counts.reduce((a, b) => a + b, 0) || 1;
    const speech = Math.max(4000, (totalWords / WORDS_PER_SECOND) * 1000);
    let acc = 0;
    const starts = counts.map((c) => {
      const s = (acc / totalWords) * speech;
      acc += c;
      return s;
    });
    return { scene, sents, starts, speech, total: speech + TAIL_MS };
  });
}

export class Player {
  constructor({ lesson, info, startScene = 0, onComplete, onScene, endActions, onAutoNext }) {
    this.lesson = lesson;
    this.info = info;
    this.onComplete = onComplete || (() => {});
    this.onScene = onScene || (() => {});
    this.endActions = endActions || (() => []);
    this.onAutoNext = onAutoNext || null; // called when autoplay moves to the next lesson
    this.timeline = buildTimeline(lesson);
    this.totalMs = this.timeline.reduce((a, s) => a + s.total, 0);
    this.i = clamp(startScene, 0, this.timeline.length - 1);
    this.t = 0;
    this.playing = false;
    this.started = false;
    this.ended = false;
    this.static = true;      // show every element of the slide (not playing through it)
    this.sent = 0;           // sentence the voice is on
    this.speechDone = false;
    this.speechToken = 0;
    this.blocked = new Set(); // engines that failed in this session
    this.warned = false;
    const s = store.get().settings;
    this.rate = RATES.includes(s.rate) ? s.rate : 1;
    this.engine = createEngine('off');
    this.portrait = false;
    this.level = -1;
    this.captionText = null;

    this.build();
    this.showScene(this.i, false);

    this.onKey = (e) => this.handleKey(e);
    document.addEventListener('keydown', this.onKey);
    this.onFs = () => this.el.classList.toggle('is-full', document.fullscreenElement === this.el);
    document.addEventListener('fullscreenchange', this.onFs);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.handleResize());
      this.ro.observe(this.stage);
    }
    // Warm up voices and host capabilities so the first play can use them.
    cap('tts');
    whenVoicesReady().then(() => this.renderVoiceMenu());
  }

  build() {
    this.slot = h('div', { class: 'scene-slot' });
    this.caption = h('p', { class: 'captions', 'aria-hidden': 'true' });
    this.poster = h('button', { class: 'poster', type: 'button', 'aria-label': 'Play lesson', onclick: () => this.play() },
      h('span', { class: 'poster-btn' }, icon('play', 34)),
      h('span', { class: 'poster-meta' }, `${fmtClock(this.totalMs / 1000)} · ${this.timeline.length} scenes`));
    this.endCard = h('div', { class: 'endcard', hidden: true });
    this.counter = h('span', { class: 'stage-counter', 'aria-hidden': 'true' });
    this.stage = h('div', { class: 'stage', tabindex: '0', role: 'group', 'aria-label': `Video lesson: ${this.lesson.title}`, onclick: (e) => {
      if (e.target.closest('.endcard, .poster, button, a')) return;
      this.toggle();
    } },
      h('div', { class: 'stage-bg', 'aria-hidden': 'true' }),
      this.slot, this.counter, this.caption, this.poster, this.endCard);

    this.segs = this.timeline.map((sc, k) => {
      const fill = h('span');
      const label = sc.scene.heading || sc.scene.text || `Scene ${k + 1}`;
      const b = h('button', { class: 'seg', type: 'button', title: `${k + 1}. ${label}`, 'aria-label': `Go to scene ${k + 1}: ${label}`, style: { flexGrow: String(Math.round(sc.total)) }, onclick: () => this.seekScene(k) }, fill);
      b.fill = fill;
      return b;
    });
    this.playBtn = h('button', { class: 'pc-btn pc-play', type: 'button', 'aria-label': 'Play', onclick: () => this.toggle() }, icon('play', 22));
    this.time = h('span', { class: 'pc-time' }, '');
    this.rateBtn = h('button', { class: 'pc-btn pc-rate', type: 'button', 'aria-label': 'Playback speed', title: 'Playback speed', onclick: () => this.cycleRate() }, `${this.rate}×`);
    this.ccBtn = h('button', { class: 'pc-btn', type: 'button', 'aria-label': 'Captions', title: 'Captions (C)', 'aria-pressed': 'true', onclick: () => this.toggleCaptions() }, icon('cc', 22));
    this.voiceBtn = h('button', { class: 'pc-btn', type: 'button', 'aria-label': 'Narration voice', title: 'Narration and autoplay', 'aria-expanded': 'false', onclick: () => this.toggleVoiceMenu() }, icon('voice', 22));
    this.voiceMenu = h('div', { class: 'voice-menu', hidden: true });
    this.fullBtn = h('button', { class: 'pc-btn', type: 'button', 'aria-label': 'Full screen', title: 'Full screen (F)', onclick: () => this.toggleFull() }, icon('full', 22));

    this.el = h('div', { class: 'player' },
      this.stage,
      h('div', { class: 'pc' },
        h('div', { class: 'pbar' }, this.segs),
        h('div', { class: 'pc-row' },
          this.playBtn,
          h('button', { class: 'pc-btn', type: 'button', 'aria-label': 'Previous scene', title: 'Previous scene (←)', onclick: () => this.seekScene(this.t > 2500 ? this.i : this.i - 1) }, icon('prev', 20)),
          h('button', { class: 'pc-btn', type: 'button', 'aria-label': 'Next scene', title: 'Next scene (→)', onclick: () => this.seekScene(this.i + 1) }, icon('next', 20)),
          this.time,
          h('span', { class: 'pc-gap' }),
          this.rateBtn, this.ccBtn,
          h('span', { class: 'voice-wrap' }, this.voiceBtn, this.voiceMenu),
          this.fullBtn)));
    this.applyCaptions();
  }

  // ---- rendering -------------------------------------------------------

  showScene(i, autoplay) {
    // When playing on, the next scene's narration replaces the current one.
    if (!autoplay) this.engine.stop();
    this.speechToken++;
    this.i = clamp(i, 0, this.timeline.length - 1);
    this.t = 0;
    this.sent = 0;
    this.speechDone = false;
    this.static = !autoplay;
    this.renderSlide();
    this.counter.textContent = `${this.i + 1} / ${this.timeline.length}`;
    this.paint(true);
    this.onScene(this.i);
    if (autoplay) this.startSpeech(0);
  }

  renderSlide() {
    const sc = this.timeline[this.i];
    this.portrait = this.stage.clientWidth > 0 && this.stage.clientWidth < PORTRAIT_BELOW;
    this.stage.classList.toggle('is-portrait', this.portrait);
    const el = renderScene(sc.scene, { ...this.info, portrait: this.portrait });
    this.slideEl = el;
    this.reveals = revealCount(el);
    this.level = -1;
    this.slot.replaceChildren(el);
    this.fit();
  }

  // Scales the slide body: as large as fits the stage, within limits.
  fit() {
    const el = this.slideEl;
    const body = el && el.querySelector('.sc-fit');
    if (!body || !this.stage.clientWidth) return;
    el.classList.add('measuring');
    // Ring diagrams place nodes on a circle; they must not collide or leave the frame.
    const ringNodes = [...el.querySelectorAll('.dg-ring .dg-node')];
    const ringBad = () => {
      if (!ringNodes.length) return false;
      const frame = body.getBoundingClientRect();
      const rects = ringNodes.map((n) => n.getBoundingClientRect());
      for (let a = 0; a < rects.length; a++) {
        const A = rects[a];
        if (A.top < frame.top - 1 || A.bottom > frame.bottom + 1) return true;
        for (let b = a + 1; b < rects.length; b++) {
          const B = rects[b];
          if (A.left < B.right + 4 && B.left < A.right + 4 && A.top < B.bottom + 4 && B.top < A.bottom + 4) return true;
        }
      }
      return false;
    };
    let fit = ringNodes.length ? 1.08 : this.portrait ? 1.12 : 1.3;
    el.style.setProperty('--fit', fit.toFixed(3));
    for (let n = 0; n < 18 && fit > 0.5; n++) {
      if (body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1 && !ringBad()) break;
      fit *= 0.94;
      el.style.setProperty('--fit', fit.toFixed(3));
    }
    el.classList.remove('measuring');
  }

  handleResize() {
    const portrait = this.stage.clientWidth > 0 && this.stage.clientWidth < PORTRAIT_BELOW;
    if (portrait !== this.portrait) {
      this.renderSlide();
      this.paint(true);
    } else {
      this.fit();
    }
  }

  paint(force) {
    const sc = this.timeline[this.i];
    // reveal level
    let level = this.reveals;
    if (!this.static) {
      const frac = this.t / sc.speech;
      level = 0;
      for (let k = 1; k <= this.reveals; k++) if (frac >= 0.05 + (0.78 * (k - 1)) / this.reveals) level = k;
    }
    if (level !== this.level || force) {
      this.level = level;
      for (const n of this.slideEl.querySelectorAll('[data-r]')) n.classList.toggle('on', Number(n.dataset.r) <= level);
    }
    // caption
    let text = '';
    if (!this.static && !this.ended) {
      let s = this.sent;
      if (this.engine.kind === 'silent') {
        s = 0;
        for (let k = 0; k < sc.starts.length; k++) if (this.t >= sc.starts[k]) s = k;
      }
      text = this.t < sc.speech + 200 ? sc.sents[s] || '' : '';
    }
    if (text !== this.captionText) {
      this.captionText = text;
      this.caption.textContent = text;
      this.caption.classList.toggle('show', Boolean(text));
    }
    // progress
    let before = 0;
    this.segs.forEach((b, k) => {
      const f = k < this.i ? 1 : k > this.i ? 0 : clamp(this.t / sc.total, 0, 1);
      b.fill.style.width = `${(this.ended ? 1 : f) * 100}%`;
      b.classList.toggle('current', k === this.i && !this.ended);
      if (k < this.i) before += this.timeline[k].total;
    });
    const elapsed = this.ended ? this.totalMs : before + this.t;
    this.time.textContent = `${fmtClock(elapsed / 1000)} / ${fmtClock(this.totalMs / 1000)}`;
  }

  // ---- playback --------------------------------------------------------

  chooseEngine() {
    const s = store.get().settings;
    const want = createEngine(s.voice, s.voiceURI, this.blocked);
    if (want.kind !== this.engine.kind || want.voiceURI !== this.engine.voiceURI) {
      this.engine.stop();
      this.engine = want;
      return true;
    }
    return false;
  }

  startSpeech(from) {
    if (this.engine.kind === 'silent') return;
    const token = ++this.speechToken;
    const sc = this.timeline[this.i];
    this.speechDone = false;
    this.engine.speak(sc.sents, from, this.rate, {
      onSentence: (k) => {
        if (token !== this.speechToken) return;
        this.sent = k;
        this.t = sc.starts[k] ?? this.t;
      },
      onDone: () => {
        if (token !== this.speechToken) return;
        this.speechDone = true;
        this.t = Math.max(this.t, sc.speech);
      },
      onError: (code) => {
        if (token !== this.speechToken) return;
        this.speechFailed(code);
      },
    });
  }

  speechFailed(code) {
    this.blocked.add(this.engine.kind);
    this.engine.stop();
    const s = store.get().settings;
    this.engine = createEngine(s.voice, s.voiceURI, this.blocked);
    if (this.engine.kind !== 'silent') {
      if (this.playing) this.startSpeech(this.sent);
    } else if (!this.warned) {
      this.warned = true;
      toast(code === 'rate_limited' ? 'Voice is busy right now. Playing with captions.' : 'Voice narration is not available here. Playing with captions.');
    }
    this.renderVoiceMenu();
  }

  play() {
    if (this.playing) return;
    clearInterval(this.autoTimer);
    this.endCard.querySelector('.endcard-auto')?.remove();
    if (this.ended) {
      this.ended = false;
      this.endCard.hidden = true;
      this.showScene(0, false);
    }
    this.playing = true;
    this.started = true;
    this.poster.hidden = true;
    this.el.classList.add('is-playing');
    this.playBtn.replaceChildren(icon('pause', 22));
    this.playBtn.setAttribute('aria-label', 'Pause');
    const swapped = this.chooseEngine();
    if (this.static) {
      // Start the current slide from its beginning.
      this.static = false;
      this.t = 0;
      this.sent = 0;
      this.speechDone = false;
      this.paint(true);
      this.startSpeech(0);
    } else if (this.engine.kind !== 'silent' && !this.speechDone) {
      if (swapped || !this.engine.sentences) this.startSpeech(this.sent);
      else this.engine.resume();
    }
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame((n) => this.tick(n));
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.engine.pause();
    this.el.classList.remove('is-playing');
    this.playBtn.replaceChildren(icon('play', 22));
    this.playBtn.setAttribute('aria-label', 'Play');
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  tick(now) {
    if (!this.playing) return;
    const dt = Math.min(120, now - this.lastNow);
    this.lastNow = now;
    const sc = this.timeline[this.i];
    let t = this.t + dt * this.rate;
    const voiced = this.engine.kind !== 'silent';
    if (voiced && !this.speechDone) {
      // Do not run ahead of the voice: wait at the end of the current sentence.
      const hold = this.sent + 1 < sc.starts.length ? sc.starts[this.sent + 1] : sc.speech;
      t = Math.min(t, hold);
    }
    this.t = Math.min(t, sc.total);
    this.paint(false);
    if (this.t >= sc.total && (!voiced || this.speechDone)) {
      if (this.i < this.timeline.length - 1) this.showScene(this.i + 1, true);
      else { this.finish(); return; }
    }
    this.raf = requestAnimationFrame((n) => this.tick(n));
  }

  seekScene(k) {
    if (k < 0) k = 0;
    if (k > this.timeline.length - 1) return;
    if (this.ended) {
      this.ended = false;
      this.endCard.hidden = true;
    }
    this.started = true;
    this.poster.hidden = true;
    this.showScene(k, this.playing);
  }

  finish() {
    this.pause();
    this.engine.stop();
    this.ended = true;
    this.static = true;
    this.paint(true);
    const result = this.onComplete() || {};
    const actions = this.endActions();
    this.endCard.replaceChildren(
      h('p', { class: 'endcard-kicker' }, result.first ? `Lesson complete · +${result.xp} XP` : 'Lesson complete'),
      h('h3', null, this.lesson.title),
      h('div', { class: 'endcard-actions' },
        actions.map((a) => h('button', { class: `btn ${a.kind || ''}`, type: 'button', onclick: a.run }, a.label)),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => this.play() }, icon('replay', 18), 'Replay')));
    this.endCard.hidden = false;
    this.endCard.querySelector('button')?.focus();
    if (this.onAutoNext && store.get().settings.autoplay) this.countdown();
  }

  // Autoplay: a short countdown on the end card, then on to the next lesson.
  countdown() {
    let left = 6;
    const label = h('span', null, `Next lesson in ${left}`);
    const stop = () => { clearInterval(this.autoTimer); this.autoTimer = null; note.remove(); };
    const note = h('p', { class: 'endcard-auto' }, label, h('button', { class: 'btn small ghost', type: 'button', onclick: stop }, 'Cancel'));
    this.endCard.append(note);
    clearInterval(this.autoTimer);
    this.autoTimer = setInterval(() => {
      left--;
      if (left > 0) { label.textContent = `Next lesson in ${left}`; return; }
      stop();
      this.onAutoNext();
    }, 1000);
  }

  // ---- controls --------------------------------------------------------

  cycleRate() {
    this.rate = RATES[(RATES.indexOf(this.rate) + 1) % RATES.length];
    this.rateBtn.textContent = `${this.rate}×`;
    this.engine.setRate(this.rate);
    store.setSetting('rate', this.rate);
  }

  applyCaptions() {
    const on = store.get().settings.captions !== false;
    this.stage.classList.toggle('no-captions', !on);
    this.ccBtn.setAttribute('aria-pressed', String(on));
    this.ccBtn.classList.toggle('on', on);
  }

  toggleCaptions() {
    store.setSetting('captions', store.get().settings.captions === false);
    this.applyCaptions();
  }

  toggleVoiceMenu(force) {
    const open = force ?? this.voiceMenu.hidden;
    this.voiceMenu.hidden = !open;
    this.voiceBtn.setAttribute('aria-expanded', String(open));
    document.removeEventListener('pointerdown', this.onOutside, true);
    if (open) {
      this.renderVoiceMenu();
      // Close when the viewer clicks anywhere outside the menu.
      this.onOutside = (e) => { if (!e.target.closest || !e.target.closest('.voice-wrap')) this.toggleVoiceMenu(false); };
      document.addEventListener('pointerdown', this.onOutside, true);
    }
  }

  renderVoiceMenu() {
    const s = store.get().settings;
    const voices = englishVoices();
    const claude = Boolean(capNow('tts')) && !this.blocked.has('claude');
    const browser = hasBrowserSpeech() && voices.length > 0 && !this.blocked.has('browser');
    this.voiceBtn.replaceChildren(icon(s.voice === 'off' || (!claude && !browser) ? 'mute' : 'voice', 22));
    if (this.voiceMenu.hidden) return;
    const option = (value, label, note, disabled) => h('label', { class: `vm-opt ${disabled ? 'disabled' : ''}` },
      h('input', { type: 'radio', name: 'pw-voice', id: `pw-voice-${value}`, value, checked: s.voice === value, disabled, onchange: () => this.setVoicePref(value) }),
      h('span', null, h('strong', null, label), note ? h('small', null, note) : null));
    const select = h('select', { id: 'pw-voice-select', 'aria-label': 'Browser voice', disabled: !browser, onchange: (e) => { store.setSetting('voiceURI', e.target.value); this.swapEngineLive(); } },
      voices.slice(0, 40).map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === s.voiceURI }, `${v.name} (${v.lang})`)));
    fill(this.voiceMenu,
      h('p', { class: 'vm-title' }, 'Narration'),
      option('auto', 'Best available', claude ? 'Uses the Claude voice here' : browser ? 'Uses your browser voice' : 'No voice found on this device', false),
      option('browser', 'Browser voice', browser ? null : 'Not available on this device', !browser),
      option('off', 'Off', 'Captions only, timed like the narration', false),
      browser ? h('div', { class: 'vm-select' }, h('label', { for: 'pw-voice-select' }, 'Browser voice'), select) : null,
      h('label', { class: 'vm-opt vm-auto' },
        h('input', { type: 'checkbox', id: 'pw-autoplay', checked: Boolean(s.autoplay), onchange: (e) => store.setSetting('autoplay', e.target.checked) }),
        h('span', null, h('strong', null, 'Autoplay'), h('small', null, 'Start the next lesson when this one ends'))),
      h('p', { class: 'vm-now' }, `Now: ${ENGINE_NAMES[this.playing ? this.engine.kind : createEngine(s.voice, s.voiceURI, this.blocked).kind]}`));
  }

  setVoicePref(value) {
    store.setSetting('voice', value);
    this.swapEngineLive();
    this.renderVoiceMenu();
  }

  // Switch narration engine while playing: restart the current sentence.
  swapEngineLive() {
    if (!this.playing) return;
    if (this.chooseEngine() || this.engine.kind !== 'silent') {
      this.speechToken++;
      this.engine.stop();
      if (this.engine.kind !== 'silent' && !this.speechDone) this.startSpeech(this.sent);
    }
  }

  toggleFull() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else {
        const p = this.el.requestFullscreen ? this.el.requestFullscreen() : Promise.reject(new Error('unsupported'));
        Promise.resolve(p).catch(() => toast('Full screen is not available here.'));
      }
    } catch {
      toast('Full screen is not available here.');
    }
  }

  handleKey(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !this.voiceMenu.hidden) { this.toggleVoiceMenu(false); this.voiceBtn.focus(); return; }
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('.scrim, .palette')) return;
    const onButton = t && /^(BUTTON|A|SUMMARY)$/.test(t.tagName);
    const key = e.key.toLowerCase();
    if (key === ' ' && !onButton) { e.preventDefault(); this.toggle(); }
    else if (key === 'k') this.toggle();
    else if (key === 'arrowright') this.seekScene(this.i + 1);
    else if (key === 'arrowleft') this.seekScene(this.t > 2500 ? this.i : this.i - 1);
    else if (key === 'c') this.toggleCaptions();
    else if (key === 'f') this.toggleFull();
  }

  destroy() {
    document.removeEventListener('pointerdown', this.onOutside, true);
    clearInterval(this.autoTimer);
    this.pause();
    this.engine.stop();
    this.speechToken++;
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('fullscreenchange', this.onFs);
    this.ro?.disconnect();
  }
}
