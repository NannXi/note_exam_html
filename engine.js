(function (root) {
  'use strict';
  const VALUES = { letter: ['C', 'D', 'E', 'F', 'G', 'A', 'B'], number: ['1', '2', '3', '4', '5', '6', '7'], solfege: ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'] };
  const NAMES = { letter: '音名', number: '数字', solfege: '唱名' };
  const PAIRS = { 'letter-number': ['letter', 'number'], 'letter-solfege': ['letter', 'solfege'], 'solfege-number': ['solfege', 'number'] };
  const mod = n => ((n % 7) + 7) % 7;
  function shuffled(items, random = Math.random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
    return result;
  }
  // A letter anchor L=d means L has movable-solfege degree d. Numeric answers
  // remain fixed pitch labels (C=1); only solfege representations move.
  function valueIndex(type, pitch, anchor) {
    return type === 'solfege' && anchor ? mod(pitch - anchor.letter + anchor.degree) : pitch;
  }
  function makeQuestion(id, source, target, pitch, anchor = null) {
    const answerIndex = valueIndex(target, pitch, anchor);
    return { id, source, target, pitch, anchor, prompt: VALUES[source][valueIndex(source, pitch, anchor)], answerIndex, answer: VALUES[target][answerIndex] };
  }
  function generateQuestions(settings, random = Math.random) {
    const pair = PAIRS[settings.mode];
    if (!pair || !Number.isInteger(settings.count) || settings.count < 1 || settings.count > 200) throw new Error('题目设置无效');
    let firstCount = Math.floor(settings.count / 2);
    if (settings.count % 2 && random() < .5) firstCount++;
    const questions = [];
    const pitches = [[], []];
    for (let direction = 0; direction < 2; direction++) {
      const count = direction === 0 ? firstCount : settings.count - firstCount;
      const source = pair[direction], target = pair[1 - direction];
      for (let i = 0; i < count; i++) {
        if (!pitches[direction].length) pitches[direction] = shuffled([0, 1, 2, 3, 4, 5, 6], random);
        // Per the requested scope, random anchors appear only on solfege-source questions.
        const anchor = settings.relative && source === 'solfege' ? { letter: Math.floor(random() * 7), degree: Math.floor(random() * 7) } : null;
        questions.push(makeQuestion(questions.length + 1, source, target, pitches[direction].pop(), anchor));
      }
    }
    const ordered = settings.order === 'random' ? shuffled(questions, random) : questions;
    return ordered.map((q, i) => ({ ...q, id: i + 1 }));
  }
  class Challenge {
    constructor(settings, now = performance.now(), random = Math.random) {
      this.settings = { ...settings }; this.random = random;
      this.original = generateQuestions(settings, random); this.queue = [...this.original];
      this.index = 0; this.round = 1; this.retry = []; this.history = [];
      this.startedAt = now; this.questionAt = now; this.result = null; this.finished = false; this.completed = false;
    }
    get current() { return this.queue[this.index]; }
    get remainingMs() { return this.settings.seconds * 1000; }
    submit(choice, now = performance.now()) {
      if (this.finished || this.result) return null;
      const elapsed = Math.min(Math.max(now - this.questionAt, 0), this.remainingMs);
      const timeout = choice === null || now - this.questionAt >= this.remainingMs;
      const correct = !timeout && choice === this.current.answerIndex;
      this.result = { id: this.current.id, question: this.current, round: this.round, choice: timeout ? null : choice, timeout, correct, elapsed };
      this.history.push(this.result);
      if (!correct) this.retry.push(this.current);
      // Stop the session clock at the final answer, without waiting for the arrow.
      if (this.index === this.queue.length - 1 && this.retry.length === 0) this.completedAt = now;
      return this.result;
    }
    next(now = performance.now()) {
      if (this.finished || !this.result) return false;
      if (this.index + 1 < this.queue.length) this.index++;
      else if (this.retry.length) {
        this.queue = this.settings.order === 'random' ? shuffled(this.retry, this.random) : [...this.retry];
        this.retry = []; this.index = 0; this.round++;
      } else { this.end(now, true); return false; }
      this.result = null; this.questionAt = now; return true;
    }
    end(now = performance.now(), completed = false) {
      if (this.finished) return;
      this.finished = true; this.completed = completed || Boolean(this.completedAt !== undefined);
      this.endedAt = this.completed ? this.completedAt ?? now : now;
    }
    summary() {
      const first = this.history.filter(r => r.round === 1);
      const errors = this.original.map(q => {
        const records = this.history.filter(r => r.id === q.id);
        return { question: q, count: records.filter(r => !r.correct).length, timeouts: records.filter(r => r.timeout).length, resolved: records.length > 0 && records[records.length - 1].correct };
      }).filter(r => r.count).sort((a, b) => b.count - a.count || a.question.id - b.question.id);
      return { totalMs: Math.max(0, (this.endedAt ?? this.startedAt) - this.startedAt), firstCount: first.length, firstCorrect: first.filter(r => r.correct).length, attempts: this.history.length, correct: this.history.filter(r => r.correct).length, averageMs: this.history.length ? this.history.reduce((sum, r) => sum + r.elapsed, 0) / this.history.length : 0, errors, completed: this.completed, rounds: this.round };
    }
  }
  const api = { VALUES, NAMES, PAIRS, mod, shuffled, valueIndex, makeQuestion, generateQuestions, Challenge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NoteExam = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
