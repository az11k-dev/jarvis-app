// Pure barge-in logic (no React Native): unit-tested under node.
import { BARGE_IN } from '../config/jarvis.js';

const MIN_DB = -90;

/** RMS level of 16-bit PCM in dBFS. */
export function levelDb(samples) {
  if (!samples.length) return MIN_DB;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] / 32768;
    sum += s * s;
  }
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? Math.max(MIN_DB, 20 * Math.log10(rms)) : MIN_DB;
}

/**
 * Hears the user talking over JARVIS's own voice.
 *
 * The microphone still picks up some of his voice after the echo canceller.
 * His echo level is the `echoRank`-th loudest 250 ms window of the last
 * `echoWindowMs`: it follows his louder words without sinking in pauses, and
 * the odd window where the user's voice is just starting can't raise it.
 * In the first 2 s of his voice, the loudest window counts.
 * Audio `marginDb` above that (and above the room's speech threshold) for
 * `triggerMs` — short dips between syllables allowed — is the user. The
 * first `learnMs` of his voice on the mic only learn the echo.
 */
export class BargeInDetector {
  constructor(options = {}) {
    this.options = { ...BARGE_IN, ...options };
    this.reset();
  }

  reset() {
    this.playing = false;
    this.playedMs = 0;
    this.heardMs = 0; // since his voice first reached the mic
    this.learned = false;
    this.peaks = []; // loudest level of each 250 ms window of his echo
    this.window = { ms: 0, db: MIN_DB, user: false };
    this.runMs = 0;
    this.gapMs = 0;
    this.lastLoud = false; // the last buffer was above the bar
    this.preRoll = [];
    this.preRollMs = 0;
    // For the dev logs: per 250 ms "loudest/echo estimate" pairs.
    this.stats = { maxEchoDb: MIN_DB, maxDb: MIN_DB, trace: [] };
  }

  /** His voice has started playing: the echo clock starts now. */
  playbackStarted() {
    this.playing = true;
  }

  /** The echo level the user must beat, from the recent windows. */
  get echoDb() {
    if (!this.peaks.length) return null;
    const sorted = [...this.peaks].sort((a, b) => b - a);
    // Too little of his voice heard yet (his first words are often
    // quieter): the loudest so far.
    const rank = sorted.length < 8 ? 1 : this.options.echoRank;
    return sorted[rank - 1];
  }

  /**
   * Feeds one mic buffer. Returns the audio to hand to the VAD (pre-roll
   * included) once the user is heard, else null.
   * `roomThresholdDb` is the VAD's current speech threshold.
   */
  process(samples, sampleRate, roomThresholdDb) {
    const durationMs = (samples.length / sampleRate) * 1000;
    const db = levelDb(samples);
    const o = this.options;

    this.preRoll.push(samples);
    this.preRollMs += durationMs;
    while (this.preRoll.length > 1 && this.preRollMs > o.preRollMs) {
      const dropped = this.preRoll.shift();
      this.preRollMs -= (dropped.length / sampleRate) * 1000;
    }
    if (db > this.stats.maxDb) this.stats.maxDb = db;

    // Still synthesizing: nothing is playing, nothing to learn.
    if (!this.playing) return null;
    this.playedMs += durationMs;
    // The speaker starts ~0.5 s after play(): learn from his first sound.
    if (this.heardMs > 0 || db > roomThresholdDb) this.heardMs += durationMs;

    const echo = this.echoDb;
    // Nothing of him reached the mic for learnCapMs: the echo canceller
    // removes all of it, and the room's threshold is the bar. Once over,
    // learning doesn't start again.
    this.learned ||=
      this.heardMs > 0
        ? this.heardMs > o.learnMs
        : this.playedMs > o.learnCapMs;
    const learning = !this.learned;
    const threshold = learning
      ? Infinity
      : Math.max(
          roomThresholdDb,
          echo === null ? -Infinity : echo + o.marginDb
        );
    const loud = db > threshold;
    this.lastLoud = loud;
    const hit = this.track(loud, durationMs);

    // Close a 250 ms window. One with the user in it isn't his echo.
    this.window.ms += durationMs;
    this.window.db = Math.max(this.window.db, db);
    this.window.user ||= loud;
    if (this.window.ms >= 250) {
      // Silence before his first sound isn't his echo level.
      if (!this.window.user && this.heardMs > 0) {
        this.peaks.push(this.window.db);
        const keep = Math.max(o.echoRank, Math.round(o.echoWindowMs / 250));
        if (this.peaks.length > keep) this.peaks.shift();
        this.stats.maxEchoDb = Math.max(this.stats.maxEchoDb, this.window.db);
      }
      const e = this.echoDb;
      this.stats.trace.push(
        `${Math.round(this.window.db)}${e === null ? '' : `/${Math.round(e)}`}`
      );
      this.window = { ms: 0, db: MIN_DB, user: false };
    }

    if (!hit) return null;
    const chunks = this.preRoll;
    this.preRoll = [];
    this.preRollMs = 0;
    return { chunks, sampleRate, db, thresholdDb: threshold };
  }

  /** Starts over after a candidate that wasn't for him. */
  rearm() {
    this.runMs = this.gapMs = 0;
  }

  /** Counts loud time; a dip up to `gapMs` (between syllables) is allowed. */
  track(loud, durationMs) {
    if (loud) {
      this.runMs += durationMs;
      this.gapMs = 0;
    } else if (this.runMs > 0) {
      this.gapMs += durationMs;
      if (this.gapMs > this.options.gapMs) this.runMs = this.gapMs = 0;
    }
    return this.runMs >= this.options.triggerMs;
  }
}

const words = (text) =>
  (text || '')
    .toLowerCase()
    // Uzbek o‘/g‘ come with any of these apostrophes, or none.
    .replace(/[‘’ʻʼ`']/g, '')
    .replace(/[^a-zа-яёўқғҳ0-9\s-]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean);

/**
 * The transcript of a barge-in is his own voice coming back (the echo
 * canceller let it through), not the user: one or two words that he said
 * in that order, or mostly runs of 3+ words lifted from his reply. A user who repeats a few of
 * his words ("no, the weather in Tashkent tomorrow") is still the user.
 */
export function isSelfEcho(transcript, spoken) {
  const heard = words(transcript);
  if (!heard.length) return false;
  const said = ` ${words(spoken).join(' ')} `;
  // A word or two lifted from his reply, in order: «Обычно значит».
  if (heard.length < 3) return said.includes(` ${heard.join(' ')} `);
  const covered = new Array(heard.length).fill(false);
  for (let i = 0; i + 3 <= heard.length; i++) {
    if (said.includes(` ${heard.slice(i, i + 3).join(' ')} `)) {
      covered[i] = covered[i + 1] = covered[i + 2] = true;
    }
  }
  return covered.filter(Boolean).length / heard.length >= 0.6;
}

/** The first word matches: «Стой, я имел в виду…» opens with a stop word. */
export function opensWith(text, pattern) {
  const first = words(text)[0];
  return !!first && pattern.test(first);
}

export const startsWithStop = (text) => opensWith(text, BARGE_IN.stopWord);

/**
 * «…не знаю, Джарой»: a word like the wake word anywhere, as heard over his
 * own voice.
 */
export const mentionsWake = (text) =>
  words(text).some((w) => BARGE_IN.wakeStart.test(w));

/** «Стоп», "enough", «хватит, Джарвис»: just stop talking. */
export function isStopPhrase(text, pattern = BARGE_IN.stopPattern) {
  const command = words(text)
    .join(' ')
    .replace(/^(?:джарвис|jarvis)\s+/, '');
  return pattern.test(command);
}
