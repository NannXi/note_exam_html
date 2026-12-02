(() => {
  'use strict';
  const { VALUES, NAMES, PAIRS, Challenge, shuffled } = NoteExam;
  const app = document.querySelector('#app');
  const defaults = { mode: 'letter-number', count: 20, seconds: 5, order: 'random', relative: false };
  const modes = [
    { id: 'letter-number', title: '音名 ↔ 数字', hint: 'C、D、E ↔ 1、2、3', icon: 'C₁' },
    { id: 'letter-solfege', title: '音名 ↔ 唱名', hint: 'C、D、E ↔ do、re、mi', icon: 'C♪' },
    { id: 'solfege-number', title: '唱名 ↔ 数字', hint: 'do、re、mi ↔ 1、2、3', icon: '♪₁' }
  ];
  let settings = { ...defaults }, game = null, frame = null, screen = 'setup', audio = null;
  try {
    const saved = JSON.parse(localStorage.getItem('note-play-settings-v1'));
    if (saved && PAIRS[saved.mode]) settings.mode = saved.mode;
    if (saved && Number.isInteger(saved.count) && saved.count >= 1 && saved.count <= 200) settings.count = saved.count;
    if (saved && Number.isInteger(saved.seconds) && saved.seconds >= 1 && saved.seconds <= 60) settings.seconds = saved.seconds;
    if (saved && ['random', 'ordered'].includes(saved.order)) settings.order = saved.order;
    if (saved && typeof saved.relative === 'boolean') settings.relative = saved.relative;
  } catch (_) { /* Local files and private browsing may disable storage. */ }
  const modeTitle = () => modes.find(m => m.id === settings.mode).title;
  const anchorText = q => q.anchor ? `${VALUES.letter[q.anchor.letter]} = ${q.anchor.degree + 1}` : 'C = 1';
  const percent = (correct, total) => total ? `${Math.round(correct / total * 100)}%` : '—';
  const timeText = ms => { const s = Math.floor(ms / 1000); return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)}分 ${String(s % 60).padStart(2, '0')}秒`; };
  function persist() { try { localStorage.setItem('note-play-settings-v1', JSON.stringify(settings)); } catch (_) {} }
  function unlockAudio() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return Promise.resolve(null);
      if (!audio || audio.state === 'closed') audio = new Audio();
      const context = audio;
      if (context.state !== 'running') return context.resume().then(() => context).catch(() => null);
      return Promise.resolve(context);
    } catch (_) { return Promise.resolve(null); }
  }
  function vibrateError() {
    if (typeof navigator.vibrate !== 'function' || document.visibilityState === 'hidden') return false;
    try {
      navigator.vibrate(0);
      return navigator.vibrate(180);
    } catch (_) { return false; }
  }
  function playFeedback(correct) {
    if (!correct) vibrateError();
    unlockAudio().then(context => {
      if (!context || context.state !== 'running') return;
      const start = context.currentTime;
      const notes = correct ? [[659.25, 0, .13], [880, .1, .22]] : [[680, 0, .13], [540, .17, .16]];
      for (const [frequency, offset, duration] of notes) {
        const at = start + offset;
        const partials = correct ? [[1, .1, duration]] : [[1, .18, duration], [2.18, .045, .055], [3.47, .018, .035]];
        for (const [ratio, level, decay] of partials) {
          const oscillator = context.createOscillator(), gain = context.createGain();
          oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(frequency * ratio, at);
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(level, at + (correct ? .012 : .003));
          gain.gain.exponentialRampToValueAtTime(.001, at + decay);
          oscillator.connect(gain); gain.connect(context.destination);
          oscillator.start(at); oscillator.stop(at + decay + .02);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        }
        if (!correct) {
          // A brief filtered attack gives the tap a softer, less electronic texture.
          const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .025), context.sampleRate);
          const samples = buffer.getChannelData(0);
          for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (context.sampleRate * .004));
          const noise = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
          noise.buffer = buffer; filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1900, at); filter.Q.setValueAtTime(.7, at);
          gain.gain.setValueAtTime(.045, at);
          noise.connect(filter); filter.connect(gain); gain.connect(context.destination);
          noise.start(at); noise.stop(at + .03);
          noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
        }
      }
    }).catch(() => {});
  }
  function stopTimer() { if (frame !== null) cancelAnimationFrame(frame); frame = null; }
  function renderSetup() {
    stopTimer(); screen = 'setup';
    const hasSolfege = settings.mode !== 'letter-number';
    app.innerHTML = `<div class="setup-view view-enter"><section class="panel setup-panel" aria-label="挑战设置">
      <div class="section-heading"><h1>转换类型</h1></div>
      <div class="mode-list" role="group" aria-label="转换类型">${modes.map(m => `<button class="mode-card ${settings.mode === m.id ? 'selected' : ''}" data-mode="${m.id}" aria-pressed="${settings.mode === m.id}"><span class="mode-icon">${m.icon}</span><span class="mode-info"><strong>${m.title}</strong><small>${m.hint}</small></span><span class="radio-dot" aria-hidden="true"></span></button>`).join('')}</div>
      <div class="settings-divider"></div><div class="section-heading"><h2>练习设置</h2></div>
      <div class="setting-row"><label class="setting-label" for="count">题数<small>首轮题数，错题会追加复练</small></label><div class="stepper"><button data-step="count:-1" aria-label="减少题数">−</button><input id="count" type="number" min="1" max="200" step="1" value="${settings.count}" inputmode="numeric"><span class="unit">题</span><button data-step="count:1" aria-label="增加题数">+</button></div></div>
      <div class="setting-row"><label class="setting-label" for="seconds">每题限时<small>超时计错</small></label><div class="stepper"><button data-step="seconds:-1" aria-label="缩短答题时间">−</button><input id="seconds" type="number" min="1" max="60" step="1" value="${settings.seconds}" inputmode="numeric"><span class="unit">秒</span><button data-step="seconds:1" aria-label="延长答题时间">+</button></div></div>
      <div class="setting-row"><span class="setting-label">出题顺序<small>顺序分组，乱序混合</small></span><div class="segments" role="group" aria-label="出题顺序"><button data-order="ordered" class="${settings.order === 'ordered' ? 'active' : ''}" aria-pressed="${settings.order === 'ordered'}">顺序</button><button data-order="random" class="${settings.order === 'random' ? 'active' : ''}" aria-pressed="${settings.order === 'random'}">乱序</button></div></div>
      ${hasSolfege ? `<div class="setting-row relative-row"><span class="setting-label">唱名随机对应<small>唱名题逐题切换对应条件</small></span><button class="switch" role="switch" aria-label="唱名随机对应" aria-checked="${settings.relative}"><span></span></button></div>` : ''}
      <button class="primary start" id="start"><span>开始挑战</span><span aria-hidden="true">→</span></button>
    </section></div>`;
    app.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { readInputs(); settings.mode = b.dataset.mode; persist(); renderSetup(); }));
    app.querySelectorAll('[data-order]').forEach(b => b.addEventListener('click', () => { readInputs(); settings.order = b.dataset.order; persist(); renderSetup(); }));
    app.querySelector('.switch')?.addEventListener('click', () => { readInputs(); settings.relative = !settings.relative; persist(); renderSetup(); });
    app.querySelectorAll('input').forEach(input => input.addEventListener('change', () => {
      readInputs(); persist(); input.value = settings[input.id];
    }));
    app.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => { readInputs(); const [key, step] = b.dataset.step.split(':'); settings[key] = Math.min(key === 'count' ? 200 : 60, Math.max(1, settings[key] + Number(step))); persist(); renderSetup(); }));
    app.querySelector('#start').addEventListener('click', start);
  }
  function readInputs() {
    for (const key of ['count', 'seconds']) {
      const input = app.querySelector(`#${key}`);
      if (input) settings[key] = Math.max(1, Math.min(key === 'count' ? 200 : 60, Math.round(Number(input.value) || defaults[key])));
    }
  }
  function start() {
    readInputs(); persist(); stopTimer(); unlockAudio();
    game = new Challenge({ ...settings, relative: settings.relative && settings.mode !== 'letter-number' });
    screen = 'quiz'; renderQuestion(); window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function renderQuestion() {
    stopTimer();
    const q = game.current, done = game.index + (game.result ? 1 : 0);
    app.innerHTML = `<section class="session view-enter" aria-label="答题区域"><div class="session-top"><div class="session-badges"><span class="pill">${modeTitle()}</span></div></div><div class="session-heading"><strong id="progress-label">${game.round === 1 ? '首轮' : `复练 ${game.round - 1}`} <span id="done">${done}</span> / ${game.queue.length}</strong><span class="remaining" id="remaining">剩余 ${game.queue.length - done} 题</span></div><div class="progress-track" role="progressbar" aria-label="本轮进度" aria-valuemin="0" aria-valuemax="${game.queue.length}" aria-valuenow="${done}"><div class="progress-fill" style="width:${done / game.queue.length * 100}%"></div></div>
      <div class="panel question-card"><div class="timer-track"><div class="timer-fill"></div></div><div class="question-meta"><span class="direction">${NAMES[q.source]} <span aria-hidden="true">→</span> ${NAMES[q.target]}</span><span class="clock" role="timer" aria-label="本题剩余时间">◷ <strong id="timer">${settings.seconds.toFixed(1)}</strong> 秒</span></div><div class="anchor ${q.anchor ? '' : 'spacer'}"><strong>${anchorText(q)}</strong></div><div class="big-note">${q.prompt}</div><div class="feedback" role="status" aria-live="polite"></div><div class="answer-grid">${shuffled([0, 1, 2, 3, 4, 5, 6]).map(i => `<button class="answer-button" data-answer="${i}" aria-label="选择 ${VALUES[q.target][i]}">${VALUES[q.target][i]}</button>`).join('')}<button class="answer-button next" id="next" disabled aria-label="下一题">→</button></div></div><div class="session-bottom"><button class="end-button" id="end">结束挑战</button></div></section>`;
    app.querySelectorAll('[data-answer]').forEach(b => b.addEventListener('click', () => answer(Number(b.dataset.answer))));
    app.querySelector('#next').addEventListener('click', next);
    app.querySelector('#end').addEventListener('click', () => { game.end(); renderSummary(); });
    // Time starts once the question is present and its controls are ready.
    game.questionAt = performance.now();
    tick();
  }
  function tick() {
    if (screen !== 'quiz' || game.result || game.finished) return;
    const left = Math.max(0, settings.seconds * 1000 - (performance.now() - game.questionAt));
    app.querySelector('#timer').textContent = (left / 1000).toFixed(1);
    app.querySelector('.timer-fill').style.transform = `scaleX(${left / (settings.seconds * 1000)})`;
    app.querySelector('.clock').classList.toggle('urgent', left <= 2000);
    if (left <= 0) answer(null); else frame = requestAnimationFrame(tick);
  }
  function answer(choice) {
    if (screen !== 'quiz') return;
    const result = game.submit(choice);
    if (!result) return;
    playFeedback(result.correct);
    stopTimer();
    const q = game.current, feedback = app.querySelector('.feedback');
    app.querySelectorAll('[data-answer]').forEach(b => {
      b.disabled = true;
      const i = Number(b.dataset.answer);
      if (i === q.answerIndex) b.classList.add('correct');
      else if (i === result.choice) b.classList.add('wrong');
      else b.classList.add('faded');
    });
    feedback.className = `feedback ${result.correct ? 'success' : 'error'}`;
    feedback.textContent = result.correct ? `✓ 正确 · ${(result.elapsed / 1000).toFixed(1)} 秒` : `${result.timeout ? '◷ 超时' : '× 错误'} · 正确答案 ${q.answer}`;
    app.querySelector('.question-card').classList.add(result.correct ? 'is-correct' : 'is-wrong');
    app.querySelector('#timer').textContent = result.timeout ? '0.0' : ((settings.seconds * 1000 - result.elapsed) / 1000).toFixed(1);
    if (result.timeout) app.querySelector('.timer-fill').style.transform = 'scaleX(0)';
    const done = game.index + 1;
    app.querySelector('#done').textContent = done;
    app.querySelector('#remaining').textContent = `剩余 ${game.queue.length - done} 题`;
    app.querySelector('[role=progressbar]').setAttribute('aria-valuenow', done);
    app.querySelector('.progress-fill').style.width = `${done / game.queue.length * 100}%`;
    const nextButton = app.querySelector('#next'); nextButton.disabled = false;
    const last = game.index === game.queue.length - 1;
    nextButton.setAttribute('aria-label', last ? game.retry.length ? '进入错题复练' : '查看总结' : '下一题');
    if (result.correct && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const burst = document.createElement('div'); burst.className = 'burst'; burst.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 12; i++) { const part = document.createElement('i'); const a = i / 12 * Math.PI * 2; part.style.setProperty('--x', `${Math.cos(a) * 125}px`); part.style.setProperty('--y', `${Math.sin(a) * 75}px`); burst.append(part); }
      app.querySelector('.question-card').append(burst); burst.addEventListener('animationend', () => burst.remove(), { once: true });
    }
    nextButton.focus({ preventScroll: true });
  }
  function next() {
    if (!game.result || screen !== 'quiz') return;
    if (game.next()) renderQuestion(); else renderSummary();
  }
  function renderSummary() {
    stopTimer(); screen = 'summary';
    const s = game.summary();
    const total = timeText(s.totalMs), average = s.attempts ? (s.averageMs / 1000).toFixed(1) : '—';
    app.innerHTML = `<section class="summary view-enter"><div class="summary-hero"><div class="result-icon" aria-hidden="true">${s.completed ? '✦' : '♫'}</div><h1>${s.completed ? '挑战完成' : '挑战结束'}</h1><p>首轮 ${s.firstCount} / ${settings.count} 题</p></div><div class="stats"><div class="panel stat"><strong>${total}</strong><span>总共用时</span></div><div class="panel stat"><strong>${percent(s.firstCorrect, s.firstCount)}</strong><span>首轮正确率</span></div><div class="panel stat"><strong>${average}<small>秒</small></strong><span>平均每题答题时间</span></div></div><div class="summary-detail"><span>共作答 ${s.attempts} 次</span><span>全部作答正确率 ${percent(s.correct, s.attempts)}</span><span>复练 ${Math.max(0, s.attempts - s.firstCount)} 次</span><span>${s.completed ? '✓ 全部完成' : '提前结束'}</span></div><section class="panel mistakes"><div class="section-heading"><h2>错题</h2><span>${s.errors.length ? `${s.errors.length} 道` : ''}</span></div>${s.errors.length ? s.errors.map(e => `<div class="mistake-row"><span class="mistake-symbol">${e.question.prompt}</span><div class="mistake-info"><strong>${e.question.prompt} → ${e.question.answer}</strong><small>${NAMES[e.question.source]} → ${NAMES[e.question.target]} · ${e.question.anchor ? `条件 ${anchorText(e.question)}` : '固定 C=1'} · 原第 ${e.question.id} 题</small></div><div class="mistake-count">答错 ${e.count} 次${e.timeouts ? ` · 超时 ${e.timeouts} 次` : ''}<small>${e.resolved ? '✓ 已掌握' : '待复练'}</small></div></div>`).join('') : `<div class="empty">${s.attempts ? '没有错题' : '暂无记录'}</div>`}</section><div class="summary-actions"><button class="secondary" id="settings">调整设置</button><button class="primary" id="again">再练一轮 <span aria-hidden="true">↻</span></button></div></section>`;
    app.querySelector('#settings').addEventListener('click', () => { renderSetup(); window.scrollTo({ top: 0, behavior: 'instant' }); });
    app.querySelector('#again').addEventListener('click', start);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  document.addEventListener('keydown', event => {
    if (screen !== 'quiz' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select')) return;
    if (/^[1-7]$/.test(event.key) && !game.result) {
      event.preventDefault();
      const button = app.querySelectorAll('[data-answer]')[Number(event.key) - 1];
      if (button) answer(Number(button.dataset.answer));
    }
    else if (['Enter', 'ArrowRight', ' '].includes(event.key) && game.result) { event.preventDefault(); next(); }
  });
  // rAF pauses in background tabs; settle overdue questions immediately on return.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && screen === 'quiz' && !game.result) { stopTimer(); tick(); } });
  document.querySelector('.brand').addEventListener('click', event => {
    event.preventDefault(); if (screen === 'quiz') { game.end(); renderSummary(); } else { renderSetup(); window.scrollTo({ top: 0, behavior: 'instant' }); }
  });
  renderSetup();
})();
