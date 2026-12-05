import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BargeInDetector,
  isSelfEcho,
  isStopPhrase,
  levelDb,
  mentionsWake,
  startsWithStop,
} from '../src/audio/bargeIn.js';

const RATE = 16000;
const BUFFER = 1600; // 100 ms

// A 100 ms buffer at roughly `db` dBFS (a square wave: RMS = amplitude).
function buffer(db) {
  const amp = Math.round(32768 * 10 ** (db / 20));
  return Int16Array.from({ length: BUFFER }, (_, i) => (i % 2 ? amp : -amp));
}

const options = {
  learnMs: 700,
  learnCapMs: 1500,
  echoWindowMs: 5000,
  echoRank: 3,
  gapMs: 100,
  marginDb: 8,
  triggerMs: 300,
  echoDecayDbPerSec: 4,
  preRollMs: 600,
};
const ROOM = -58;

function feed(detector, levels) {
  for (const db of levels) {
    const hit = detector.process(buffer(db), RATE, ROOM);
    if (hit) return hit;
  }
  return null;
}

test('levelDb measures a square wave', () => {
  assert.ok(Math.abs(levelDb(buffer(-30)) - -30) < 0.1);
});

test('his own echo never cuts him off', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  // Learns echo up to -40, then the echo wanders between -50 and -38.
  const echo = [-45, -40, -42, -44, -41, -43, -40];
  const more = Array.from({ length: 50 }, (_, i) => -50 + (i % 7) * 2);
  assert.equal(feed(d, [...echo, ...more]), null);
});

test('the user talking clearly over the echo cuts him off', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  feed(d, [-45, -40, -42, -44, -41, -43, -40, -42, -44]);
  const hit = feed(d, [-28, -27, -26, -27]);
  assert.ok(hit, 'barge-in expected');
  assert.ok(hit.chunks.length >= 3, 'the user’s first words are kept');
});

test('a short knock is not speech', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  feed(d, [-45, -40, -42, -44, -41, -43, -40]);
  assert.equal(feed(d, [-20, -20, -45, -44, -20, -45]), null);
});

test('nothing is decided while the reply is still being synthesized', () => {
  const d = new BargeInDetector(options);
  // Loud room audio before playback: not learned, not a barge-in.
  assert.equal(feed(d, [-20, -20, -20, -20, -20]), null);
  d.playbackStarted();
  // The learning window starts only now.
  assert.equal(feed(d, [-30, -30, -30, -30, -30, -30, -30]), null);
});

test('the echo level relaxes after a loud word', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  feed(d, [-45, -45, -45, -45, -45, -45, -30]); // one loud word at the end
  // 5 s of quieter echo: the learned level falls ~20 dB, not stuck at -30.
  feed(
    d,
    Array.from({ length: 50 }, () => -50)
  );
  assert.ok(feed(d, [-28, -28, -28, -28]), 'user heard again');
});

test('a quiet room still needs speech above its own threshold', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  // Echo canceller removed everything: nothing of him for 1.5 s.
  feed(
    d,
    Array.from({ length: 16 }, () => -80)
  );
  assert.equal(feed(d, [-62, -62, -62, -62]), null); // below ROOM
  assert.ok(feed(d, [-50, -50, -50, -50]));
});

test('his own words coming back are recognized as echo', () => {
  const spoken =
    'The weather in Tashkent tomorrow is sunny, sir, with a high of twenty degrees.';
  assert.equal(isSelfEcho('sunny sir with a high of twenty', spoken), true);
  assert.equal(
    isSelfEcho(
      'Погода в Ташкенте солнечная',
      'Сэр, погода в Ташкенте солнечная.'
    ),
    true
  );
});

test('the user repeating a few of his words is still the user', () => {
  const spoken = 'The weather in Tashkent tomorrow is sunny, sir.';
  assert.equal(
    isSelfEcho('no I asked about the weather in Samarkand next week', spoken),
    false
  );
  assert.equal(isSelfEcho('stop', spoken), false);
  assert.equal(isSelfEcho('', spoken), false);
});

test('stop phrases', () => {
  for (const text of [
    'Стоп.',
    'Хватит!',
    'Джарвис, хватит',
    'Stop.',
    'Enough, please',
    'Jarvis, stop',
    'shut up',
    'To‘xta',
  ]) {
    assert.equal(isStopPhrase(text), true, text);
  }
  for (const text of [
    'Стоп, а какая погода завтра?',
    'Stop the music',
    'wait for me at the door',
  ]) {
    assert.equal(isStopPhrase(text), false, text);
  }
});

test('a voice getting louder syllable by syllable is not taken for echo', () => {
  const d = new BargeInDetector(options);
  d.playbackStarted();
  feed(
    d,
    Array.from({ length: 25 }, (_, i) => -45 + (i % 4) * 2)
  ); // 2.5 s of him
  // The user's voice rises 4 dB per 100 ms from his echo level.
  const ramp = Array.from({ length: 6 }, (_, i) => -40 + i * 4);
  assert.ok(feed(d, [...ramp, -18, -18, -18]), 'barge-in expected');
});

// Real traces from a test phone (low volume): the loudest level of
// each 250 ms of mic audio while he spoke, from his first word.
const QUARTER = 4000; // 250 ms at 16 kHz
function feedTrace(levels) {
  const d = new BargeInDetector(); // the settings in src/config/jarvis.js
  d.playbackStarted();
  for (const db of levels) {
    const amp = Math.round(32768 * 10 ** (db / 20));
    const quarter = Int16Array.from({ length: QUARTER }, (_, i) =>
      i % 2 ? amp : -amp
    );
    // In 100 ms buffers, like the microphone stream.
    for (let i = 0; i < QUARTER; i += BUFFER) {
      if (d.process(quarter.subarray(i, i + BUFFER), RATE, ROOM)) return true;
    }
  }
  return false;
}

test('real trace: his own reply never cuts him off («Обычно значит»)', () => {
  const his = [
    -48, -41, -49, -57, -44, -50, -44, -56, -50, -51, -49, -57, -54, -49, -42,
    -41, -51, -45, -52, -50, -54, -46, -48, -44, -58, -53, -42, -48, -44, -49,
    -47, -41, -43, -43, -43,
  ];
  assert.equal(feedTrace(his), false);
  const another = [
    -49, -45, -47, -40, -47, -43, -43, -43, -40, -44, -49, -44, -45, -46, -39,
    -48, -42,
  ];
  assert.equal(feedTrace(another), false);
  const long = [
    -41, -39, -42, -59, -79, -75, -42, -44, -45, -49, -47, -51, -56, -41, -45,
    -41,
  ];
  assert.equal(feedTrace(long), false);
  // «Чтобы прославить Родину»: his words cut him off on the old settings.
  const glory = [
    -43, -44, -47, -48, -46, -46, -52, -45, -43, -47, -45, -59, -46, -40, -44,
    -44, -39, -47, -50, -44, -49, -45, -51, -39, -49, -45, -50, -42, -45, -46,
    -51, -51, -46, -41, -51, -40, -44, -47, -46, -42, -38, -51, -44, -43, -43,
  ];
  assert.equal(feedTrace(glory), false);
});

test('real trace: the user talking over him stops him', () => {
  // «Джарвис, стоп» at the end, -34/-35 dB.
  const stop = [
    -41, -39, -42, -59, -79, -75, -42, -44, -45, -49, -47, -51, -56, -41, -45,
    -41, -34, -34, -35,
  ];
  assert.equal(feedTrace(stop), true);
  // «Нет, стоп, это неправильно» at -37 dB.
  const no = [
    -44, -51, -47, -51, -47, -52, -42, -44, -51, -48, -54, -60, -48, -51, -45,
    -48, -47, -45, -47, -46, -50, -37, -37, -37,
  ];
  assert.equal(feedTrace(no), true);
});

test('real trace: speaker silence before his first word is not learned', () => {
  // «Слушаю, сэр» cut itself off: 0.5 s of silence after play(), then him.
  assert.equal(feedTrace([-80, -77, -43, -41, -45, -60]), false);
});

test('real trace: a soft first word does not set his echo level («Знаете, сэр»)', () => {
  assert.equal(
    feedTrace([-55, -58, -42, -45, -43, -47, -42, -50, -44, -46, -43, -48]),
    false
  );
});

test('a phrase opening with a stop word stops him', () => {
  for (const text of [
    'Стой, я имел в виду другое',
    'стоп',
    'Wait, no',
    'Хватит.',
  ]) {
    assert.equal(startsWithStop(text), true, text);
  }
  for (const text of ['Я говорю не тебе', 'Нет, стой', 'stopwatch', '']) {
    assert.equal(startsWithStop(text), false, text);
  }
});

test('«стой» alone just silences him', () => {
  assert.equal(isStopPhrase('Стой!'), true);
  assert.equal(isStopPhrase('Джарвис, стой'), true);
});

test('over his voice, a garbled wake word anywhere still counts', () => {
  for (const text of [
    'Джарой.',
    'Джарвис, стоп',
    'Jarbis wait',
    'не знаю, Джарвис',
  ]) {
    assert.equal(mentionsWake(text), true, text);
  }
  for (const text of ['Жарко сегодня', 'Я говорю другу', 'Айра.']) {
    assert.equal(mentionsWake(text), false, text);
  }
});

test('«стоп» with its «с» lost still stops him', () => {
  assert.equal(startsWithStop('Топ.'), true);
});
