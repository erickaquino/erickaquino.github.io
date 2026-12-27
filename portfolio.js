/* Progressive enhancement: content and destinations work without JavaScript. */
(() => {
  const toggle = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');
  if (toggle && links) {
    toggle.hidden = false;
    toggle.closest('nav').classList.add('nav-enhanced');
    const close = (restore) => {
      links.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.textContent = 'Menu';
      if (restore) toggle.focus();
    };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      links.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Close' : 'Menu';
    });
    links.addEventListener('click', (event) => { if (event.target.closest('a')) close(false); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') close(true); });
    document.addEventListener('click', (event) => { if (!event.target.closest('nav')) close(false); });
    window.matchMedia('(min-width: 701px)').addEventListener('change', () => close(false));
  }
  const explorer = document.getElementById('approachExplorer');
  if (explorer) {
    const tablist = explorer.querySelector('.scenario-tabs');
    const tabs = Array.from(explorer.querySelectorAll('.scenario-tab'));
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
    if (tablist && tabs.length && panels.every(Boolean)) {
      const activate = (index, focus = false) => {
        tabs.forEach((tab, i) => { tab.setAttribute('aria-selected', String(i === index)); tab.tabIndex = i === index ? 0 : -1; panels[i].hidden = i !== index; });
        if (focus) tabs[index].focus();
      };
      tablist.setAttribute('role', 'tablist');
      tablist.setAttribute('aria-orientation', 'vertical');
      tabs.forEach((tab, index) => {
        tab.setAttribute('role', 'tab');
        panels[index].setAttribute('role', 'tabpanel');
        panels[index].setAttribute('aria-labelledby', tab.id);
        panels[index].tabIndex = 0;
        tab.addEventListener('click', () => activate(index));
        tab.addEventListener('keydown', (event) => {
          let next;
          if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
          if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
          if (event.key === 'Home') next = 0;
          if (event.key === 'End') next = tabs.length - 1;
          if (next !== undefined) { event.preventDefault(); activate(next, true); }
        });
      });
      activate(tabs.length - 1);
      tablist.hidden = false;
      explorer.classList.add('approach-enhanced');
    }
  }
  if (navigator.clipboard && window.isSecureContext) {
    const status = document.getElementById('copyStatus');
    let timeout;
    document.querySelectorAll('[data-copy-email]').forEach(button => {
      button.hidden = false;
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { await navigator.clipboard.writeText(button.dataset.copyEmail); status.textContent = 'Email copied.'; }
        catch { status.textContent = 'Could not copy. Select the email address or use the email link.'; }
        finally { button.disabled = false; window.clearTimeout(timeout); timeout = window.setTimeout(() => { status.textContent = ''; }, 5000); }
      });
    });
  }
})();

/* One set of physical controls, with ordinary fragment links underneath. */
(() => {
  const deck = document.querySelector('.console');
  if (!deck) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const display = deck.querySelector('.display');
  const readout = deck.querySelector('.readout');
  const expression = deck.querySelector('.expression');
  const switches = document.querySelectorAll('[data-sound]');
  const keys = deck.querySelectorAll('.key');
  let audio;
  let sound = false;
  let hover;
  let focused;
  let capturing = false;
  let message = "";

  // A short, damped noise burst for the stem and a softer one for its return.
  function click() {
    if (!sound || !audio) return;
    for (const [delay, frequency, level] of [[0, 1200, .3], [.063, 1950, .14]]) {
      const time = audio.currentTime + delay;
      const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * .052), audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      filter.Q.value = 4;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(level, time);
      gain.gain.exponentialRampToValueAtTime(.001, time + .049);
      source.connect(filter).connect(gain).connect(audio.destination);
      source.start(time);
    }
  }
  function showSelection() {
    // A view transition can fire pointerleave just before it captures the keys.
    if (capturing) return;
    const control = focused || hover;
    const label = control?.classList.contains('dial') ? (sound ? 'Clicks on' : 'Clicks off') : control?.textContent.trim() || '';
    if (label === message) return;
    message = label;
    const about = control?.hash === '#about';
    display.classList.toggle('show-portrait', about);
    display.classList.toggle('show-label', Boolean(label) && !about);
    if (!label || about) return;
    const pixels = readout.getContext('2d');
    if (!pixels) return;

    // Render to the resolution of the device, rather than the browser window.
    pixels.clearRect(0, 0, 96, 40);
    pixels.textAlign = 'center';
    pixels.font = 'bold 17px Geologica, sans-serif';
    pixels.fillStyle = '#fff8eb';
    pixels.fillText(label, 48, 25, 85);
    pixels.fillStyle = '#ff6529';
    pixels.fillRect(42, 32, 12, 2);
    if (!reduce.matches) {
      readout.animate([{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 190, easing: 'cubic-bezier(.17,.84,.28,1)' });
    }
  }
  async function enableAudio() {
    audio ||= new AudioContext();
    if (audio.state !== 'running') await audio.resume();
  }
  function audioNotice(message) {
    const notice = document.getElementById('copyStatus');
    notice.textContent = message;
    setTimeout(() => { if (notice.textContent === message) notice.textContent = ''; }, 4000);
  }

  // The track shares the output device with the keys, but has its own gain and transport.
  function setupMusic(button) {
    if (!button) return;
    let buffer;
    let pending;
    let playing;
    let offset = 0;
    function update() {
      button.setAttribute('aria-pressed', String(!!playing));
      button.setAttribute('aria-busy', String(!!pending));
      button.title = pending ? 'Cancel music loading' : playing ? 'Pause background music' : 'Play background music';
    }
    function pause() {
      pending?.abort();
      pending = null;
      if (playing) {
        const { source, gain, start } = playing;
        const now = audio.currentTime;
        offset = (offset + now - start) % buffer.duration;
        const level = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(level, now);
        gain.linearRampToValueAtTime(0, now + .15);
        source.stop(now + .15);
        playing = null;
      }
      update();
    }
    button.hidden = false;
    button.addEventListener('click', async () => {
      if (playing || pending) return pause();
      const request = new AbortController();
      pending = request;
      update();
      try {
        await enableAudio();
        let track = buffer;
        if (!track) {
          const url = document.querySelector('.music-link')?.href || 'ambient.mp3';
          const response = await fetch(url, { signal: request.signal });
          if (!response.ok) throw new Error('Music unavailable');
          track = await audio.decodeAudioData(await response.arrayBuffer());
        }
        if (request.signal.aborted) return;
        buffer = track;
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const volume = audio.createGain();
        source.connect(volume).connect(audio.destination);
        const start = audio.currentTime;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(.48, start + .45);
        source.start(start, offset);
        playing = { source, gain: volume.gain, start };
      } catch {
        if (!request.signal.aborted) audioNotice('Music couldn’t load. Press Music to try again.');
      } finally {
        if (pending === request) {
          pending = null;
          update();
        }
      }
    });
    // Keep pause and resume in reach until the visitor returns to the header.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        button.classList.toggle('docked', !entry.isIntersecting && !!(playing || pending));
      }).observe(button.closest('header'));
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    window.addEventListener('pagehide', pause);
  }
  if (window.AudioContext) {
    setupMusic(document.querySelector('[data-music]'));
    switches.forEach(button => {
      button.hidden = false;
      button.addEventListener('click', async () => {
        try {
          await enableAudio();
          sound = !sound;
        } catch {
          audioNotice('Audio is unavailable in this browser.');
          return;
        }
        switches.forEach(control => control.setAttribute('aria-pressed', String(sound)));
        const keySound = document.querySelector('.sound');
        keySound.title = sound ? 'Turn off key sounds' : 'Turn on key sounds';
        keySound.querySelector('span').textContent = sound ? 'Clicks on' : 'Clicks off';
        showSelection();
        click();
      });
    });
  }
  for (const control of [...keys, deck.querySelector('.dial')]) {
    control.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hover = control;
      showSelection();
    });
    control.addEventListener('pointerleave', () => { hover = null; showSelection(); });
    control.addEventListener('pointerdown', () => { focused = null; hover = control; showSelection(); });
    control.addEventListener('focus', () => {
      if (!control.matches(':focus-visible')) return;
      focused = control;
      showSelection();
    });
    control.addEventListener('blur', () => { focused = null; showSelection(); });
  }
  deck.addEventListener('pointermove', event => {
    if (reduce.matches || event.pointerType !== 'mouse') return;
    const box = deck.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - .5;
    const y = (event.clientY - box.top) / box.height - .5;
    deck.style.setProperty('--pitch', -y * 7 + 'deg');
    deck.style.setProperty('--yaw', x * 8 + 'deg');
    expression.setAttribute('transform', 'translate(' + Math.round(x * 13) + ' ' + Math.round(y * 6) + ')');
  });
  function rest() {
    deck.style.removeProperty('--pitch');
    deck.style.removeProperty('--yaw');
    expression.removeAttribute('transform');
    hover = null;
    showSelection();
  }
  deck.addEventListener('pointerleave', rest);
  reduce.addEventListener('change', rest);
  document.addEventListener('click', event => {
    if (event.target.closest('.key, .scenario-tab, summary, .nav-toggle')) click();
    const link = event.target.closest('a[href^="#"]');
    if (!link || !event.detail || !event.isTrusted || reduce.matches || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !document.startViewTransition) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || (target.id === 'top' && scrollY < 1)) return;
    event.preventDefault();
    capturing = true;
    document.startViewTransition(() => {
      capturing = false;
      if (location.hash === link.hash) target.scrollIntoView({ behavior: 'instant' });
      else location.hash = link.hash;
      rest();
    });
  });
})();

/* Desktop case studies share one pinned space. On phones each keeps its artwork. */
(() => {
  const list = document.querySelector('.case-list');
  const cases = Array.from(document.querySelectorAll('.case-record'));
  if (!list || !cases.length) return;
  const wide = matchMedia('(min-width: 901px)');
  let current;
  let pending = false;
  function select(record) {
    if (record === current) return;
    current?.classList.remove('current');
    record.classList.add('current');
    current = record;
  }
  function update() {
    pending = false;
    const center = innerHeight * .5;
    const box = list.getBoundingClientRect();
    if (!wide.matches || box.bottom < 0 || box.top > innerHeight) return;
    select(cases.find(record => record.getBoundingClientRect().bottom > center) || cases.at(-1));
  }
  function schedule() {
    if (!pending && wide.matches) {
      pending = true;
      requestAnimationFrame(update);
    }
  }
  cases.forEach(record => {
    record.addEventListener('focusin', () => select(record));
    record.querySelector('.case-heading').addEventListener('pointermove', () => select(record));
    record.querySelector('.case-overview').addEventListener('pointermove', () => select(record));
    record.querySelector('details').addEventListener('toggle', () => select(record));
  });
  list.classList.add('staged');
  select(cases[0]);
  update();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
})();
