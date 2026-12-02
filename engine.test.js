'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PAIRS, VALUES, generateQuestions, makeQuestion, Challenge } = require('./engine.js');
const base = { mode: 'letter-number', count: 20, seconds: 5, relative: false, order: 'random' };
function rng(seed = 123456) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
test('fixed notes use common sol and si spelling', () => {
  assert.equal(makeQuestion(1, 'letter', 'solfege', 0).answer, 'do');
  assert.equal(makeQuestion(1, 'letter', 'solfege', 4).answer, 'sol');
  assert.equal(makeQuestion(1, 'letter', 'solfege', 6).answer, 'si');
});
test('all modes balance directions for even and odd counts and return valid answers', () => {
  for (const mode of Object.keys(PAIRS)) for (const count of [1, 7, 20, 21, 200]) {
    const qs = generateQuestions({ ...base, mode, count }, rng());
    assert.equal(qs.length, count);
    const a = qs.filter(q => q.source === PAIRS[mode][0]).length;
    assert.ok(Math.abs(a - (count - a)) <= 1);
    for (const q of qs) { assert.equal(q.prompt, VALUES[q.source][q.pitch]); assert.equal(q.answer, VALUES[q.target][q.pitch]); }
    assert.equal(new Set(qs.map(q => q.id)).size, count);
  }
});
test('random order shuffles whole queue; ordered mode groups directions', () => {
  const ordered = generateQuestions({ ...base, order: 'ordered' }, rng());
  assert.ok(ordered.slice(0, 10).every(q => q.source === 'letter'));
  assert.ok(ordered.slice(10).every(q => q.source === 'number'));
  const random = generateQuestions(base, rng());
  assert.ok(random.slice(0, 10).some(q => q.source === 'number'));
  assert.ok(random.slice(10).some(q => q.source === 'letter'));
});
test('anchors vary by question and apply only when the prompt is solfege', () => {
  for (const mode of Object.keys(PAIRS)) {
    const qs = generateQuestions({ ...base, mode, count: 50, relative: true }, rng());
    for (const q of qs) assert.equal(Boolean(q.anchor), q.source === 'solfege');
    if (mode !== 'letter-number') assert.ok(new Set(qs.filter(q => q.anchor).map(q => `${q.anchor.letter}:${q.anchor.degree}`)).size > 1);
  }
});
test('all 49 anchors produce reversible seven-note mapping and concrete examples', () => {
  for (let letter = 0; letter < 7; letter++) for (let degree = 0; degree < 7; degree++) {
    const anchor = { letter, degree }, seen = new Set();
    for (let pitch = 0; pitch < 7; pitch++) {
      const q = makeQuestion(1, 'solfege', 'letter', pitch, anchor);
      seen.add(q.prompt); assert.equal(q.answer, VALUES.letter[pitch]);
      assert.equal(makeQuestion(1, 'letter', 'solfege', pitch, anchor).answer, q.prompt);
    }
    assert.equal(seen.size, 7);
  }
  assert.equal(makeQuestion(1, 'solfege', 'letter', 4, { letter: 0, degree: 3 }).prompt, 'do');
  assert.equal(makeQuestion(1, 'solfege', 'number', 4, { letter: 0, degree: 3 }).answer, '5');
  assert.equal(makeQuestion(1, 'solfege', 'letter', 5, { letter: 2, degree: 4 }).prompt, 'do');
  assert.equal(makeQuestion(1, 'solfege', 'letter', 5, { letter: 2, degree: 4 }).answer, 'A');
});
test('wrong and timed-out questions repeat in rounds until all pass, retaining original anchors', () => {
  const g = new Challenge({ ...base, mode: 'solfege-number', relative: true, count: 4, order: 'ordered' }, 0, rng());
  const originals = [...g.original];
  g.submit((g.current.answerIndex + 1) % 7, 100); g.next(200);
  g.submit(g.current.answerIndex, 300); g.next(400);
  g.submit(null, 5400); g.next(5500);
  g.submit(g.current.answerIndex, 5600); g.next(5700);
  assert.equal(g.round, 2); assert.equal(g.queue.length, 2);
  assert.equal(g.current, originals[0]);
  g.submit((g.current.answerIndex + 1) % 7, 5800); g.next(5900);
  assert.equal(g.current, originals[2]);
  g.submit(g.current.answerIndex, 6000); g.next(6100);
  assert.equal(g.round, 3); assert.equal(g.queue.length, 1);
  g.submit(g.current.answerIndex, 6200); assert.equal(g.next(9000), false);
  const s = g.summary();
  assert.equal(s.completed, true); assert.equal(s.attempts, 7); assert.equal(s.firstCorrect, 2);
  assert.equal(s.errors[0].count, 2); assert.ok(s.errors.every(e => e.resolved));
  assert.equal(s.totalMs, 6200); assert.equal(s.errors[1].timeouts, 1);
});
test('deadline is enforced even before timer callback, and double submission cannot alter result', () => {
  const g = new Challenge(base, 0, rng());
  assert.equal(g.next(1), false);
  assert.equal(g.submit(g.current.answerIndex, 5000).timeout, true);
  assert.equal(g.submit(g.current.answerIndex, 5001), null);
  assert.equal(g.history.length, 1); assert.equal(g.history[0].elapsed, 5000);
});
test('early ending never marks unanswered questions wrong or creates NaN statistics', () => {
  const g = new Challenge(base, 100, rng()); g.end(200);
  const s = g.summary();
  assert.equal(s.attempts, 0); assert.equal(s.errors.length, 0); assert.equal(s.averageMs, 0); assert.equal(s.completed, false);
  assert.equal(g.submit(0, 300), null);
});
test('averages include active answer time only, excluding the wait before next', () => {
  const g = new Challenge({ ...base, count: 2 }, 0, rng());
  g.submit(g.current.answerIndex, 1000); g.next(10000);
  g.submit(g.current.answerIndex, 12000); g.next(14000);
  assert.equal(g.summary().averageMs, 1500); assert.equal(g.summary().totalMs, 12000);
});
