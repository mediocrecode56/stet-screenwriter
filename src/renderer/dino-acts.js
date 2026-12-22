// The writing companion's repertoire: what it does on its own (activities),
// how it answers a click (reactions, chosen by what it was doing at that
// moment), and how it takes part in what happens around it (environment
// reactions: rain, wind, a visiting bird…).
//
// Every activity and reaction is a generator of short steps (≤ 1.5 s):
//   { f: frame, t: ms, dx?: px moved, jump?: arc height, lift?: [y0, y1] height,
//     face?: ±1, fx?: glyph, flip?: upside down, hatUp?: raise the hat,
//     do?: (critter) => void, run at the start of the step }
// The engine (dino.js) plays them one at a time, slots reactions in between
// steps, and bridges postures so nothing ever jumps. `d` is the Critter.

import { postureOf, H, PROPS, rockArt } from './dino-art.js';

const H_SKY = H + 18; // where things drift down from
export const CRITTERS = { mouse: 1.2, lizard: 0.8, bunny: 0.6 }; // what lives in the grass, and how often each shows

export const ACTIVITIES = {
  // -- idle, rest and personality --
  *rest(d) {
    yield* d.getTo('sit');
    const n = d.rint(6, 14);
    // Each rest has its own little habit: tapping its tail, gazing about, a scratch.
    const habit = d.pick({ none: 2, tap: 1, gaze: 1, scratch: 0.6 });
    for (let i = 0; i < n; i++) {
      yield { f: 'sit', t: d.rnd(450, 700) };
      yield { f: 'sitBreath', t: d.rnd(450, 650) };
      if (d.chance(0.25)) yield { f: 'sitBlink', t: 140 };
      if (d.chance(0.12)) yield { f: 'sit', t: 400, face: -d.face };
      if (!d.chance(0.2)) continue;
      if (habit === 'tap') for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sitTap2' : 'sitTap1', t: 160 };
      else if (habit === 'gaze') yield { f: 'sitUp', t: d.rnd(700, 1200), fx: d.chance(0.3) ? d.pick({ note: 1, heart: 1, '?': 1 }) : null };
      else if (habit === 'scratch') for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sitScratch1' : 'sitScratch2', t: 120 };
    }
    if (d.chance(0.25)) {
      // …and stretches out on the ground, chin up.
      yield* d.getTo('lie');
      for (let i = 0, m = d.rint(2, 4); i < m; i++) { yield { f: 'lieUp', t: d.rnd(900, 1300) }; yield { f: d.chance(0.3) ? 'lieUpBlink' : 'lieUp', t: 300 }; }
      yield { f: 'lie', t: 500 };
    }
  },
  *sleep(d) {
    if (!d.deep || postureOf(d.frame) !== 'lie') { // (found asleep after a long while away: already down)
      yield* d.getTo('sit');
      yield { f: 'sitBlink', t: 500 };
      if (d.chance(0.3)) { yield { f: 'sitChew', t: 700 }; yield { f: 'sitBlink', t: 300 }; } // a big yawn first
      yield { f: 'lie', t: 500 };
    }
    const n = d.deep ? 0 : d.rint(12, 30);
    const turn = d.chance(0.4) ? d.rint(3, n - 3) : -1, back = d.chance(0.08) ? d.rint(2, n - 4) : -1;
    for (let i = 0; i < n; i++) {
      if (i === turn) { yield { f: 'lieBreath', t: 400 }; yield { f: 'fallen', t: 500 }; yield { f: 'lie', t: 500, face: -d.face }; } // turns over
      if (i === back) for (let k = 0; k < 2; k++) yield { f: 'fallen', t: 800, fx: k === 1 ? 'z' : null }; // a while on its back, feet in the air
      const dream = d.chance(0.06) ? d.pick({ note: 1, heart: 1, '?': 0.6 }) : null;
      yield { f: 'lie', t: 600, fx: dream || (i % 3 === 0 ? 'z' : null) };
      yield { f: 'lieBreath', t: 600 };
    }
    // Long in the background: it sleeps on, slow breaths and the odd z, until the writer is back (deepWake).
    // Dormant (nothing else going on), it lies quite still, and the app rests too, until the focus comes back.
    if (d.deepDue()) d.deep = true;
    while (d.deep) {
      if (d.dormant) { yield { f: 'lie', t: d.T.dormantTick, dormant: true }; continue; }
      yield { f: 'lie', t: 1500, fx: d.chance(0.1) ? 'z' : null };
      yield { f: 'lieBreath', t: 1500 };
    }
    yield { f: 'lie', t: 400 };
    if (d.chance(0.5)) { yield { f: 'lieUpBlink', t: 500 }; yield { f: 'lieUp', t: 800 }; yield { f: 'lieUpBlink', t: 200 }; } // a look at the sky before getting up
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'sit', t: 400 };
  },
  *look(d) {
    yield* d.getTo('stand');
    const n = d.rint(2, 4);
    for (let i = 0; i < n; i++) {
      yield { f: 'stand', t: d.rnd(500, 900) };
      if (d.chance(0.4)) yield { f: 'blink', t: 130 };
      const what = d.pick({ turn: 3, ground: 1, sky: 1, wag: 0.6, peer: 0.7 });
      if (what === 'ground') { yield { f: 'sniff', t: d.rnd(500, 800) }; yield { f: 'sniffBlink', t: 200 }; yield { f: 'stand', t: 300 }; }
      else if (what === 'sky') yield { f: 'up', t: d.rnd(700, 1100), fx: d.chance(0.3) ? '?' : null };
      else if (what === 'wag') for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'wag' : 'stand', t: 170 };
      else if (what === 'peer') { yield { f: 'hunch', t: 700, fx: d.chance(0.3) ? 'dots' : null }; yield { f: 'stand', t: 300 }; } // squints into the distance
      else yield { f: d.chance(0.3) ? 'up' : 'stand', t: d.rnd(400, 700), face: -d.face };
    }
    yield { f: 'stand', t: 400 };
  },
  *walk(d) {
    // Somewhere worth walking to: a fair way off, usually in the middle stretch.
    let target = d.spot();
    for (let i = 0; i < 4 && Math.abs(target - d.x) < (d.zone(1) - d.zone(0)) / 4; i++) target = d.spot();
    const pace = d.rnd(0.75, 1.3);
    if (d.chance(0.3)) {
      // Halfway there, something smells interesting.
      yield* d.walkTo((d.x + target) / 2, pace);
      yield { f: 'sniff', t: 600 };
      yield { f: 'sniffBlink', t: 300, do: d.chance(0.4) ? (c) => c.dirt(1) : undefined };
      yield { f: 'stand', t: 250 };
    }
    yield* d.walkTo(target, pace, { pauses: true });
    const end = d.pick({ stand: 3, up: 1, wag: 1, back: 1 });
    if (end === 'up') yield { f: 'up', t: 700, fx: d.chance(0.3) ? 'note' : null };
    else if (end === 'wag') for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'wag' : 'stand', t: 170 };
    else if (end === 'back') yield { f: 'stand', t: 600, face: -d.face }; // a look back at where it came from
    yield { f: 'stand', t: 300 };
  },
  *stretch(d) {
    if (d.chance(0.25)) {
      // A long stretch out on the ground, front first, with a yawn at the sky.
      yield* d.getTo('lie');
      yield { f: 'lieUp', t: 600 };
      yield { f: 'lieUpHowl', t: 800 };
      yield { f: 'lieUpBlink', t: 300 };
      yield* d.getTo('stand');
      yield { f: 'stretch', t: 800 };
      yield { f: 'stand', t: 300 };
      return;
    }
    yield* d.getTo('stand');
    yield { f: 'crouch', t: 300 };
    yield { f: 'stretch', t: 900 };
    yield { f: 'armsUp', t: 500 };
    if (d.chance(0.3)) yield { f: 'oneLeg', t: 700, fx: d.chance(0.4) ? 'dots' : null }; // and a wobbly balance to finish
    yield { f: 'stand', t: 200 };
    if (d.chance(0.5)) { yield { f: 'yawn', t: 700 }; yield { f: 'blink', t: 200 }; }
    yield { f: 'stand', t: 300 };
  },
  *wag(d) {
    // Pleased with life: the tail goes.
    yield* d.getTo('stand');
    yield { f: 'stand', t: 300, face: d.inward() || d.face };
    const n = d.rint(6, 12);
    for (let i = 0; i < n; i++) yield { f: i % 2 ? 'wag' : 'stand', t: d.rnd(150, 200), fx: i === 3 ? 'heart' : null };
    yield { f: 'blink', t: 150 };
    yield { f: 'stand', t: 400 };
  },
  *scratch(d) {
    yield* d.getTo('sit');
    yield { f: 'sit', t: 400 };
    const n = d.rint(6, 12);
    for (let i = 0; i < n; i++) yield { f: i % 2 ? 'sitScratch1' : 'sitScratch2', t: 120, do: i % 4 === 0 ? (c) => c.dirt(1) : undefined };
    yield { f: 'sitBlink', t: 400, fx: d.chance(0.5) ? 'heart' : null };
    yield { f: 'sit', t: 500 };
  },
  *doze(d) {
    // Nodding off sitting up, then jerking awake — did anyone see?
    yield* d.getTo('sit');
    const n = d.rint(3, 5);
    for (let i = 0; i < n; i++) {
      yield { f: 'sit', t: d.rnd(500, 900) };
      yield { f: 'sitBlink', t: d.rnd(600, 1100), fx: i === n - 1 ? 'z' : null };
    }
    yield { f: 'sitBlink', t: 1200 };
    yield { f: 'sitUp', t: 300, fx: '!' };
    yield { f: 'sit', t: 300, face: -d.face };
    yield { f: 'sit', t: 300, face: -d.face };
    yield { f: 'sitBlink', t: 200, fx: 'dots' };
    yield { f: 'sit', t: 500 };
  },
  *ponder(d) {
    // Paces, thinking, until the idea arrives.
    yield* d.getTo('stand');
    const home = d.x, span = d.rnd(18, 30), n = d.rint(2, 3);
    for (let i = 0; i < n; i++) {
      yield* d.walkTo(d.clampX(home + span), 0.7);
      yield { f: 'up', t: 500, fx: i === 0 ? '?' : null };
      yield* d.walkTo(d.clampX(home - span), 0.7);
      yield { f: 'stand', t: 400 };
    }
    yield { f: 'up', t: 300, fx: '!' };
    yield { f: 'crouch', t: 100 };
    yield { f: 'jump', t: 340, jump: 5 };
    yield { f: 'armsUp', t: 400 };
    yield { f: 'stand', t: 300 };
  },
  *sunbathe(d) {
    yield* d.getTo('lie');
    yield { f: 'lie', t: 800 };
    yield { f: 'fallen', t: 400 }; // rolls onto its back
    const n = d.rint(2, 4);
    for (let i = 0; i < n; i++) yield { f: 'fallen', t: d.rnd(600, 900), fx: i === 1 ? 'heart' : null };
    yield { f: 'lie', t: 500, face: -d.face }; // and back, the other way round
    yield { f: 'lieBreath', t: 600 };
    yield { f: 'lie', t: 400 };
  },
  *watchWriter(d) {
    // Sits in the middle and watches the page fill up.
    yield* d.walkTo(d.zone(d.rnd(0.4, 0.6)), 1);
    yield* d.getTo('sit');
    const n = d.rint(5, 9);
    for (let i = 0; i < n; i++) {
      yield { f: 'sitUp', t: d.rnd(900, 1400), face: d.chance(0.3) ? -d.face : d.face };
      if (d.heat > 3 && d.chance(0.4)) yield { f: 'sitUp', t: 400, fx: d.pick({ '!': 1, heart: 1, note: 0.6 }) };
      else yield { f: 'sitBlink', t: 160 };
    }
    yield { f: 'sit', t: 500 };
  },
  *readScript(d) {
    // Reads a page of its own, then gives its verdict.
    yield* d.getTo('sit');
    let pg;
    yield { f: 'sit', t: 300, do: (c) => { pg = c.spawn('page', { carried: true }); c.puffAt(c.center()); } };
    const n = d.rint(4, 7);
    for (let i = 0; i < n; i++) {
      yield { f: 'sitUp', t: d.rnd(800, 1300) };
      yield { f: 'sit', t: 400, fx: i % 2 ? null : 'dots' };
      if (d.chance(0.35)) yield { f: 'sitBlink', t: 150, do: (c) => c.puffAt(c.nose()) }; // turns the page
    }
    const verdict = d.pick([['love', 2], ['hmm', 1.5], ['nod', 2]]);
    if (verdict === 'love') yield { f: 'sitUp', t: 700, fx: 'heart' };
    else if (verdict === 'hmm') yield { f: 'sitUp', t: 700, fx: '?' };
    else for (let i = 0; i < 2; i++) { yield { f: 'sit', t: 200 }; yield { f: 'sitUp', t: 200 }; }
    yield { f: 'sit', t: 300, do: (c) => { c.remove(pg); c.puffAt(c.center()); } };
    yield { f: 'sitBreath', t: 400 };
  },
  *coffeeBreak(d) {
    yield* d.getTo('sit');
    // (on a little table of its own, never down in the sand)
    const table = d.spawn('table', { x: d.front(6, 0) });
    const mug = d.spawn('mug', { x: table.x + d.u, y: PROPS.table[0].length });
    yield { f: 'sitBlink', t: 300, fx: 'puff', do: (c) => c.puffAt(table.x + c.u) };
    const n = d.rint(3, 5);
    for (let i = 0; i < n; i++) {
      yield { f: 'sit', t: d.rnd(900, 1300), do: (c) => c.steam(mug) };
      yield { f: 'sitUp', t: 500, do: () => { mug.carried = true; } }; // a sip
      yield { f: 'sitBlink', t: 500, fx: i === 1 ? 'heart' : null, do: () => { mug.carried = false; } };
    }
    yield { f: 'sit', t: 300, do: (c) => { c.remove(mug); c.remove(table); c.puffAt(table.x + c.u); } };
    yield { f: 'sitBreath', t: 400 };
  },
  *writeAlong(d) {
    // Typing along on a tiny typewriter while you write.
    yield* d.getTo('stand');
    const room = d.face > 0 ? d.maxX - d.x : d.x;
    if (room < 10 * d.du) yield { f: 'stand', t: 200, face: -d.face };
    yield* d.getTo('sit');
    const tw = d.spawn('typewriter', { x: d.front(7, -3) });
    yield { f: 'sitBlink', t: 200, fx: 'puff' };
    const n = d.rint(14, 34);
    for (let i = 0; i < n; i++) {
      yield { f: i % 2 ? 'sitTap1' : 'sitTap2', t: d.rnd(90, 170) };
      if (i % 9 === 8) yield { f: 'sitUp', t: 260, fx: d.chance(0.5) ? '!' : 'note' };
      if (d.chance(0.06)) yield { f: 'sitBlink', t: 300 };
    }
    yield { f: 'sit', t: 300, do: (c) => { c.remove(tw); c.puffAt(tw.x); } };
    yield { f: 'sitBreath', t: 400 };
  },
  *stargaze(d) {
    const lying = d.chance(0.4);
    yield* d.getTo(lying ? 'lie' : 'sit');
    const n = d.rint(6, 12);
    for (let i = 0; i < n; i++) {
      yield { f: lying ? 'lieUp' : 'sitUp', t: d.rnd(700, 1200), fx: d.chance(0.3) ? 'star' : null };
      if (d.chance(0.2)) yield { f: lying ? 'lieUpBlink' : 'sitBlink', t: 150 };
    }
    yield { f: lying ? 'lie' : 'sit', t: 500 };
  },
  *howl(d) {
    // At night, a song for the moon.
    yield* d.getTo('sit');
    yield { f: 'sitUp', t: 800 };
    const n = d.rint(2, 3);
    for (let i = 0; i < n; i++) { yield { f: 'sitHowl', t: 900, fx: 'note' }; yield { f: 'sitUp', t: 600 }; }
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'sit', t: 500, fx: d.chance(0.4) ? 'heart' : null };
  },
  *sing(d) {
    yield* d.getTo(d.chance(0.5) ? 'sit' : 'stand');
    const sitting = d.sitting();
    const n = d.rint(5, 9);
    for (let i = 0; i < n; i++) yield { f: sitting ? (i % 2 ? 'sitHowl' : 'sitUp') : (i % 2 ? 'howl' : 'up'), t: d.rnd(300, 500), fx: i % 2 ? 'note' : null };
    yield { f: sitting ? 'sitBlink' : 'blink', t: 400 };
    if (sitting) yield { f: 'sit', t: 400 };
    else { yield { f: 'sniff', t: 500 }; yield { f: 'stand', t: 300 }; } // a bow
  },
  *yoga(d) {
    yield* d.getTo('stand');
    for (const [f, t] of [['stretch', 1200], ['oneLeg', 1300], ['crouch', 900], ['armsUp', 1200], ['sniff', 1000]]) {
      yield { f, t: t * d.rnd(0.9, 1.1), fx: f === 'oneLeg' && d.chance(0.3) ? 'dots' : null };
    }
    yield { f: 'stand', t: 400 };
    yield { f: 'blink', t: 400, fx: 'heart' };
    yield { f: 'stand', t: 300 };
  },
  *workout(d) {
    yield* d.getTo('stand');
    const n = d.rint(4, 7);
    for (let i = 0; i < n; i++) { yield { f: 'crouch', t: 300 }; yield { f: 'armsUp', t: 300 }; }
    yield { f: 'oneLeg', t: 700 };
    yield { f: 'oneLeg', t: 600, face: -d.face };
    yield { f: 'stand', t: 400, fx: 'drop' };
    yield { f: 'yawn', t: 500 };
    yield { f: 'stand', t: 300 };
  },
  *shakeOff(d) {
    // A good shake, like a wet dog.
    yield* d.getTo('stand');
    yield { f: 'crouch', t: 200 };
    for (let i = 0; i < 8; i++) yield { f: i % 2 ? 'hunch' : 'stand', t: 90, jump: 1, dx: i % 2 ? 1 : -1, do: i % 2 ? (c) => c.splashAt(c.center(), 2) : undefined };
    yield { f: 'stand', t: 300, fx: 'star' };
    yield { f: 'blink', t: 200 };
    yield { f: 'stand', t: 400 };
  },

  *daydream(d) {
    // Lies on its front, chin up, watching the sky go by — and now and then something in it.
    yield* d.getTo('lie');
    yield { f: 'lie', t: 500 };
    yield { f: 'lieUp', t: 900 };
    let b = null;
    if (d.loose < 3 && d.floating() < 2 && d.chance(0.35)) { const left = d.chance(0.5); b = d.spawn('butterfly', d.arrive({ y: 14, vx: left ? 14 : -14, life: 14000 }, 3, left ? -1 : 1)); }
    const n = d.rint(5, 10);
    for (let i = 0; i < n; i++) {
      const r = d.rng();
      if (r < 0.2) yield { f: 'lieUpBlink', t: 160 };
      else if (r < 0.35) for (let k = 0; k < 3; k++) yield { f: k % 2 ? 'lieUp' : 'lieUpTail', t: 220 }; // the tail sways
      else if (r < 0.45) yield { f: 'lieUp', t: 700, face: -d.face };
      else if (r < 0.55) yield { f: 'lieUp', t: 900, fx: d.pick({ heart: 1, note: 1, '?': 0.7, star: d.night() ? 1.5 : 0.3 }) };
      yield { f: 'lieUp', t: d.rnd(800, 1400), face: b && d.has(b) ? d.dirTo(b) : undefined };
    }
    if (d.chance(0.35)) { yield { f: 'lieUpHowl', t: 700 }; yield { f: 'lieUpBlink', t: 300, fx: 'dots' }; } // a yawn
    yield { f: 'lie', t: 600 };
  },

  // -- on the move --
  *hop(d) {
    yield* d.getTo('stand');
    const n = d.rint(2, 4);
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    const big = d.chance(0.3);
    yield { f: 'stand', t: 120, face: dir };
    for (let i = 0; i < n; i++) {
      const last = big && i === n - 1; // saving the best for last
      yield { f: 'crouch', t: last ? 220 : 110 };
      yield { f: 'jump', t: last ? 480 : 360, jump: (4 + 3 * d.energy) * (last ? 1.8 : 1), dx: 6 * dir, fx: last ? 'star' : null };
    }
    if (d.chance(0.25)) { yield { f: 'crouch', t: 110 }; yield { f: 'jump', t: 360, jump: 4, face: -dir }; } // and one turning back
    yield { f: 'crouch', t: 120 };
    yield { f: 'stand', t: 300 };
  },
  *zoomies(d) {
    // A sudden burst: there and back at full tilt, skidding at each end, then a sit and a pant.
    yield* d.getTo('stand');
    yield { f: 'crouch', t: 250, fx: '!' };
    const a = d.zone(d.rnd(0.2, 0.32)), b = d.zone(d.rnd(0.68, 0.8));
    const first = d.x < d.zone(0.5) ? b : a;
    yield* d.walkTo(first, 3);
    yield { f: 'crouch', t: 120, do: (c) => c.dirt(3) };
    yield* d.walkTo(first === a ? b : a, 3);
    yield { f: 'crouch', t: 120, do: (c) => c.dirt(3) };
    if (d.chance(0.5)) yield* d.walkTo(d.zone(0.5), 3);
    yield* d.getTo('sit');
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitChew' : 'sit', t: 220 };
    yield { f: 'sitBlink', t: 300, fx: 'heart' };
  },
  *patrol(d) {
    // A longer stroll: to one end, a look around, to the other end, a proud pause.
    // The ends of the play area are an occasional excursion, not a habit.
    yield* d.walkTo(d.zone(d.x < d.zone(0.5) ? 0.06 : 0.94), 1);
    yield { f: 'up', t: 700 };
    yield { f: 'stand', t: 500, face: -d.face };
    yield* d.walkTo(d.zone(d.face > 0 ? 0.94 : 0.06), 1, { pauses: true });
    yield { f: 'up', t: 600 };
    yield { f: 'armsUp', t: 500, fx: 'star' };
    yield { f: 'stand', t: 400 };
  },
  *explore(d) {
    // Curiosity: a long stroll out past its home stretch, a good look around out there, and home again.
    const lo = d.zone(0), hi = d.zone(1);
    const left = lo > d.maxX - hi ? d.chance(0.7) : d.chance(0.3);
    const target = left ? d.rnd(0.1, 0.8) * Math.max(0, lo - 30) : hi + 30 + d.rnd(0.2, 0.9) * Math.max(0, d.maxX - hi - 30);
    yield* d.getTo('stand');
    yield { f: 'up', t: 500, face: left ? -1 : 1, fx: '?' };
    yield* d.walkTo(target, d.rnd(0.9, 1.2), { max: 600, pauses: true });
    yield { f: 'stand', t: 500 };
    const what = d.pick({ look: 2, sniff: 1.5, sit: 1, dig: 0.6 });
    if (what === 'look') { yield { f: 'up', t: 900 }; yield { f: 'stand', t: 500, face: -d.face }; yield { f: 'up', t: 700, fx: d.chance(0.4) ? '!' : null }; }
    else if (what === 'sniff') { yield { f: 'sniff', t: 700, fx: '?' }; yield { f: 'creep1', t: 260, dx: 1.5 * d.face }; yield { f: 'creep2', t: 260, dx: 1.5 * d.face }; yield { f: 'sniffBlink', t: 300 }; }
    else if (what === 'sit') { yield* d.getTo('sit'); for (let i = 0; i < 3; i++) { yield { f: 'sitUp', t: 900 }; yield { f: 'sit', t: 600, face: -d.face }; } yield* d.getTo('stand'); }
    else for (let i = 0; i < 4; i++) yield { f: 'sniff', t: 160, do: (c) => c.dirt(2) };
    yield { f: 'stand', t: 400, fx: d.chance(0.3) ? 'heart' : null };
    yield* d.walkTo(d.spot(), d.rnd(1, 1.3), { max: 600 });
    yield { f: 'stand', t: 400 };
  },
  *cornerBite(d) {
    // Very rarely: all the way to the bottom-left corner of the window, for a bite at the border.
    yield* d.getTo('stand');
    yield { f: 'up', t: 600, face: -1, fx: '!' };
    yield* d.walkTo(0, 1.4, { max: 800, pauses: true });
    yield { f: 'stand', t: 500, face: -1 };
    yield { f: 'sniff', t: 700, fx: '?' };
    yield { f: 'sniffBlink', t: 250 };
    yield { f: 'crouch', t: 250 };
    for (let i = 0, n = d.rint(3, 5); i < n; i++) {
      yield { f: 'gnaw', t: 180 };
      yield { f: 'gnawShut', t: 160, do: (c) => c.puffAt(c.x - c.u, 0) };
    }
    yield { f: 'crouch', t: 300 };
    const end = d.pick({ proud: 1, ouch: 1, puzzled: 1 });
    if (end === 'proud') yield { f: 'armsUp', t: 700, fx: 'star' };
    else if (end === 'ouch') { yield { f: 'roar', t: 400, fx: 'hash' }; yield { f: 'stand', t: 500, fx: 'dots' }; }
    else { yield { f: 'up', t: 800, fx: '?' }; yield { f: 'stand', t: 400, face: 1 }; yield { f: 'stand', t: 400, face: -1 }; }
    yield { f: 'stand', t: 400, face: 1 };
    yield* d.walkTo(d.spot(), 1.2, { max: 800, pauses: true });
    yield { f: 'stand', t: 400 };
  },
  *pounce(d) {
    // Stalks something in the grass, pounces — and finds nothing there.
    yield* d.getTo('stand');
    const dir = d.inward() || d.face;
    yield { f: 'sniff', t: 500, face: dir, fx: '?' };
    yield { f: 'crouch', t: 400 };
    for (let i = 0; i < 4; i++) yield { f: 'crouch', t: 110, dx: i % 2 ? 1 : -1 };
    yield { f: 'jump', t: 420, jump: 7, dx: 22 * dir };
    yield { f: 'sniff', t: 400, do: (c) => c.dirt(2) };
    yield { f: 'sniffBlink', t: 300 };
    yield { f: 'up', t: 500, fx: d.chance(0.6) ? '?' : 'star' };
    yield { f: 'stand', t: 300 };
  },
  *roll(d) {
    yield* d.getTo('lie');
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    yield { f: 'lie', t: 300, face: dir };
    const n = d.rint(2, 4);
    for (let i = 0; i < n; i++) { yield { f: 'fallen', t: 260, dx: 5 * dir }; yield { f: 'lie', t: 260, dx: 5 * dir }; }
    yield { f: 'lie', t: 600, fx: 'star' };
    yield { f: 'lieBreath', t: 500 };
  },
  *somersault(d) {
    yield* d.getTo('stand');
    const dir = d.inward() || d.face;
    yield { f: 'stand', t: 200, face: dir };
    const n = d.rint(1, 3);
    for (let i = 0; i < n; i++) {
      yield { f: 'crouch', t: 150 };
      yield { f: 'jump', t: 180, lift: [0, 4], dx: 5 * dir };
      yield { f: 'crouch', t: 180, lift: [4, 4], dx: 5 * dir, flip: true };
      yield { f: 'jump', t: 180, lift: [4, 0], dx: 5 * dir };
    }
    yield { f: 'crouch', t: 200 };
    yield { f: 'armsUp', t: 500, fx: d.chance(0.5) ? 'star' : 'note' };
    yield { f: 'stand', t: 300 };
  },
  *headstand(d) {
    yield* d.getTo('stand');
    yield { f: 'crouch', t: 300 };
    yield { f: 'sniff', t: 300 };
    yield { f: 'stand', t: 400, flip: true };
    const n = d.rint(3, 6);
    for (let i = 0; i < n; i++) yield { f: i % 2 ? 'armsUp' : 'stand', t: d.rnd(300, 500), flip: true, dx: d.chance(0.5) ? (d.chance(0.5) ? 1 : -1) : 0 };
    if (d.chance(0.5)) { yield { f: 'fallen', t: 900, fx: 'star' }; yield { f: 'sit', t: 300 }; }
    else { yield { f: 'crouch', t: 200 }; yield { f: 'armsUp', t: 500, fx: 'star' }; }
    yield { f: 'stand', t: 300 };
  },
  *dance(d) {
    yield* d.getTo('stand');
    const n = d.rint(6, 10);
    const move = d.pick({ shuffle: 2, bounce: 1, kick: 1, twirl: 1 }); // today's favourite move
    for (let i = 0; i < n; i++) {
      yield { f: i % 2 ? 'walk1' : 'walk2', t: 220, fx: i % 4 === 0 ? 'note' : null };
      if (i % 3 !== 2) continue;
      if (move === 'bounce') { yield { f: 'crouch', t: 110 }; yield { f: 'jump', t: 300, jump: 3 }; }
      else if (move === 'kick') { yield { f: 'kick', t: 200 }; yield { f: 'oneLeg', t: 220, face: -d.face }; }
      else if (move === 'twirl') for (let k = 0; k < 3; k++) yield { f: k % 2 ? 'up' : 'armsUp', t: 140, face: -d.face };
      else yield { f: 'armsUp', t: 220, face: -d.face };
    }
    yield { f: 'stand', t: 300 };
  },
  *trip(d) {
    yield* d.getTo('stand');
    const dir = d.x > d.zone(0.5) ? -1 : 1;
    yield { f: 'stand', t: 100, face: dir };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'walk2' : 'walk1', t: 170, dx: 3 * dir };
    yield { f: 'walk1', t: 120, dx: 2 * dir };
    yield { f: 'fallen', t: 800, fx: 'star' };
    yield { f: 'sit', t: 400 };
    yield { f: 'stand', t: 300 };
    yield { f: 'stand', t: 500, face: -d.face, fx: 'dots' }; // nobody saw that
    yield { f: 'blink', t: 150 };
    yield { f: 'stand', t: 500, face: -d.face };
  },
  *moonwalk(d) {
    yield* d.getTo('stand');
    const dir = d.x > d.zone(0.5) ? -1 : 1;
    yield { f: 'stand', t: 200, face: -dir };
    for (let i = 0; i < 10 && d.x + 3 * dir >= 0 && d.x + 3 * dir <= d.maxX; i++) yield { f: i % 2 ? 'walk2' : 'walk1', t: 200, dx: 3 * dir };
    yield { f: 'armsUp', t: 400, fx: 'star' };
    yield { f: 'stand', t: 300 };
  },
  *chaseTail(d) {
    yield* d.getTo('stand');
    for (let i = 0; i < 8; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 130, face: -d.face };
    yield { f: 'stand', t: 400, fx: 'star' };
    yield { f: 'blink', t: 200 };
    yield { f: 'stand', t: 400, fx: 'star' };
  },
  *sneeze(d) {
    yield* d.getTo('stand');
    yield { f: 'up', t: 300 };
    yield { f: 'yawn', t: 300 };
    yield { f: 'yawn', t: 300 };
    yield { f: 'crouch', t: 160, jump: 2, dx: -2 * d.face, fx: 'puff' };
    yield { f: 'stand', t: 300 };
    yield { f: 'blink', t: 150 };
    yield { f: 'stand', t: 400 };
  },
  *roar(d) {
    yield* d.getTo('stand');
    yield { f: 'up', t: 300 };
    yield { f: 'roar', t: 700, fx: '!' };
    yield { f: 'stand', t: 300 };
    yield { f: 'blink', t: 150 };
  },

  // -- with props --
  *fetch(d) {
    yield* d.getTo('stand');
    const fromLeft = d.x > d.zone(0.5);
    const ball = d.spawn('ball', d.arrive({ vx: (fromLeft ? 1 : -1) * d.rnd(40, 70) }, 4, fromLeft ? -1 : 1));
    ball.x = d.clampProp(ball.x, 4);
    yield { f: 'stand', t: 500 };
    yield { f: 'up', t: 400, face: d.dirTo(ball), fx: '!' };
    const kicks = d.rint(2, 5);
    for (let i = 0; i < kicks && d.has(ball); i++) {
      yield* d.walkTo(() => d.reach(ball), 1.5, { max: 60 });
      if (!d.has(ball) || Math.abs(d.reach(ball) - d.x) > 4) break;
      yield { f: 'stand', t: 160, face: d.dirTo(ball) };
      yield { f: 'kick', t: 220, do: (c) => c.kick(ball, c.face, 0.8 + 0.6 * c.energy) };
      yield { f: 'stand', t: 250 };
      if (d.chance(0.3)) yield { f: 'armsUp', t: 300, fx: d.chance(0.5) ? 'note' : 'star' };
      yield* d.watch(ball, 2500);
    }
    if (d.has(ball)) d.expire(ball, 25000);
    yield { f: 'stand', t: 400 };
  },
  *dig(d) {
    if (d.chance(0.6)) yield* d.walkTo(d.x + d.rnd(-50, 50), 1); // a spot nearby smells interesting
    yield* d.getTo('stand');
    yield { f: 'sniff', t: 500, fx: '?' };
    yield { f: 'sniffBlink', t: 200 };
    const n = d.rint(6, 11);
    for (let i = 0; i < n; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => c.dirt(3) };
    const found = d.chance(0.8) ? 'bone' : 'pebble';
    let prop;
    yield { f: 'sniff', t: 300, do: (c) => { prop = c.spawn(found, { carried: true }); } };
    yield { f: 'up', t: 600, fx: found === 'bone' ? '!' : '?' };
    if (found === 'pebble') {
      yield { f: 'stand', t: 400, do: (c) => c.drop(prop, -c.face * 20) };
      yield { f: 'blink', t: 150, fx: 'dots' };
      d.expire(prop, 15000);
      return;
    }
    if (d.chance(0.6)) yield* d.walkTo(d.spot(), 1);
    yield* d.getTo('sit');
    const chews = d.rint(8, 16);
    for (let i = 0; i < chews; i++) yield { f: i % 2 ? 'sitChew' : 'sit', t: d.rnd(160, 260), fx: i === 3 && d.chance(0.4) ? 'heart' : null };
    yield { f: 'sitBlink', t: 200 };
    yield* d.getTo('stand');
    if (d.chance(0.5)) {
      // Bury it for later.
      yield { f: 'sniff', t: 300, do: (c) => { c.drop(prop, 0); } };
      for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => { c.dirt(2); if (i === 5) c.remove(prop); } };
      yield { f: 'stand', t: 400, fx: 'star' };
    } else {
      yield { f: 'stand', t: 300, do: (c) => c.drop(prop, c.face * 6) };
      d.expire(prop, 40000);
      yield { f: 'blink', t: 200 };
    }
  },
  *leaf(d) {
    yield* d.getTo('stand');
    const leaf = d.spawn('leaf', { x: d.clampProp(d.x + d.face * d.rnd(8, 40)), y: 25, fall: true });
    while (d.has(leaf) && leaf.y > 12) yield { f: 'up', t: 300, face: d.dirTo(leaf) };
    const plan = d.pick([['catch', 3], ['head', 2], ['watch', 2]]);
    if (plan === 'catch') {
      yield* d.walkTo(() => d.centreOn(leaf), 2, { max: 10 });
      yield { f: 'crouch', t: 100 };
      yield { f: 'jump', t: 380, jump: 6, do: (c) => { c.remove(leaf); c.wear('leaf', 20000); } };
      yield { f: 'stand', t: 300 };
      yield { f: 'armsUp', t: 500, fx: 'star' };
      yield { f: 'stand', t: 600 };
    } else if (plan === 'head') {
      yield* d.walkTo(() => d.centreOn(leaf), 1.5, { max: 10 });
      yield* d.watch(leaf, 3000, 'up');
      yield { f: 'up', t: 300, do: (c) => { c.remove(leaf); c.wear('leaf', 3000); } };
      yield { f: 'yawn', t: 300 };
      yield { f: 'crouch', t: 160, fx: 'puff', do: (c) => { c.unwear(); c.spawn('leaf', { x: c.clampProp(c.center() + c.face * 5 * c.du), y: 10, fall: true, life: 12000 }); } };
      yield { f: 'stand', t: 500, fx: 'dots' };
    } else {
      yield* d.watch(leaf, 4000, 'up');
      yield* d.walkTo(() => d.reach(leaf), 1, { max: 30 });
      yield { f: 'sniff', t: 600, fx: '?' };
      yield { f: 'sniffBlink', t: 200 };
      yield { f: 'stand', t: 400 };
      d.expire(leaf, 15000);
    }
  },
  *butterfly(d) {
    yield* d.getTo('stand');
    const left = d.chance(0.5);
    const b = d.spawn('butterfly', d.arrive({ y: 12, vx: left ? 14 : -14, life: 16000 }, 3, left ? -1 : 1));
    for (let i = 0; i < 6 && d.has(b); i++) yield { f: d.chance(0.5) ? 'up' : 'stand', t: 400, face: d.dirTo(b) };
    const tries = d.rint(1, 3);
    for (let i = 0; i < tries && d.has(b); i++) {
      yield* d.walkTo(() => d.centreOn(b), 2, { max: 12 });
      yield { f: 'crouch', t: 100 };
      yield { f: 'jump', t: 360, jump: 7, do: (c) => { b.vy = 18; b.vx = (c.chance(0.5) ? 1 : -1) * 20; } };
      yield { f: 'stand', t: 300, fx: i === tries - 1 ? 'dots' : null };
    }
    if (d.has(b) && d.chance(0.35)) {
      // It lands on the dinosaur's nose. Hold still…
      yield { f: 'stand', t: 300, do: (c) => { c.remove(b); c.wear('butterfly', 4000); } };
      yield { f: 'blink', t: 800, fx: 'heart' };
      yield { f: 'stand', t: 1200 };
      yield { f: 'stand', t: 900, do: (c) => { c.unwear(); c.spawn('butterfly', { x: c.center() + 5 * c.du, y: 14, vx: 16 * c.face, vy: 10, life: 4000 }); } };
    }
    yield { f: 'stand', t: 400 };
  },
  *inspect(d) {
    const p = d.restingProp();
    if (!p) return yield* ACTIVITIES.look(d);
    yield* d.walkTo(() => d.reach(p), 1, { max: 80 });
    if (!d.has(p)) return;
    yield { f: 'sniff', t: 600, fx: '?' };
    yield { f: 'sniffBlink', t: 200 };
    const round = p.kind === 'ball' || p.kind === 'coconut';
    const what = d.pick([['nudge', 2], ['carry', round ? 0 : 2], ['kick', round ? 3 : 0], ['leave', 1]]);
    if (what === 'nudge') { yield { f: 'sniff', t: 250, do: (c) => { p.vx = c.face * 18; } }; yield { f: 'stand', t: 500, fx: 'dots' }; }
    else if (what === 'kick') { yield { f: 'kick', t: 220, do: (c) => c.kick(p, c.face, 1) }; yield* d.watch(p, 2000); }
    else if (what === 'carry') {
      yield { f: 'sniff', t: 200, do: (c) => c.pickUp(p) };
      yield { f: 'up', t: 400 };
      yield* d.walkTo(d.spot(), 1);
      yield { f: 'sniff', t: 300, do: (c) => c.drop(p, 0) };
      yield { f: 'stand', t: 400, fx: 'star' };
    }
    d.expire(p, 20000);
    yield { f: 'stand', t: 300 };
  },
  *juggle(d) {
    yield* d.getTo('stand');
    const ball = d.spawn('ball', { balance: true });
    yield { f: 'up', t: 300, fx: '!' };
    const n = d.rint(6, 14);
    for (let i = 0; i < n; i++) yield { f: 'up', t: 260, ...(d.chance(0.5) ? { dx: d.rnd(-1.5, 1.5), jump: 1 } : {}) }; // little hops under the ball
    if (d.chance(0.35)) {
      yield { f: 'up', t: 200, do: () => { ball.balance = false; ball.y = 6; ball.vy = -5; ball.vx = 0; } };
      yield { f: 'crouch', t: 200 };
      yield { f: 'fallen', t: 900, fx: 'star' };
      yield { f: 'sit', t: 300 };
      yield { f: 'stand', t: 300 };
    } else {
      yield { f: 'kick', t: 220, do: (c) => { ball.balance = false; ball.y = 10; c.kick(ball, c.face, 0.7); } };
      yield { f: 'armsUp', t: 500, fx: 'star' };
    }
    if (d.has(ball)) d.expire(ball, 20000);
    yield { f: 'stand', t: 300 };
  },
  *pebbleToss(d) {
    // Tosses a pebble and catches it on its snout… until it doesn't.
    yield* d.getTo('stand');
    yield { f: 'sniff', t: 400, fx: '?' };
    let p;
    yield { f: 'sniff', t: 250, do: (c) => { p = c.spawn('pebble', { carried: true }); } };
    yield { f: 'up', t: 400 };
    const n = d.rint(3, 5), miss = d.chance(0.45);
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      yield { f: 'up', t: 150, do: (c) => c.toss(p) };
      yield { f: 'up', t: 330 };
      if (last && miss) break;
      yield { f: 'crouch', t: 160, do: (c) => c.pickUp(p) };
      yield { f: 'up', t: 200 };
    }
    if (miss) {
      yield { f: 'crouch', t: 200, fx: 'star' }; // bonk
      yield { f: 'blink', t: 300 };
      yield { f: 'stand', t: 400, fx: 'dots' };
    } else {
      yield { f: 'armsUp', t: 400, fx: 'star' };
      yield { f: 'stand', t: 200, do: (c) => c.drop(p, c.face * 10) };
    }
    if (d.has(p)) d.expire(p, 12000);
    yield { f: 'stand', t: 300 };
  },
  *doodle(d) {
    // Draws in the sand with a claw: a stroke at a time, a step back to look,
    // and then it either likes it, adds a flourish, or scuffs it out and walks off.
    if (d.chance(0.4)) yield* d.walkTo(d.spot(), 0.9);
    yield* d.getTo('stand');
    const x = d.front(7, 0);
    let art;
    yield { f: 'sniff', t: 500, do: (c) => { art = c.spawn('doodle', { x, frame: 0 }); } };
    for (let i = 1; i < 4; i++) {
      for (let k = 0; k < 3; k++) yield { f: k % 2 ? 'oneLeg' : 'kick', t: 170, do: k === 1 ? (c) => c.dirt(1) : undefined };
      yield { f: 'sniff', t: d.rnd(300, 500), do: () => { art.frame = i; } };
      if (i === 2 && d.chance(0.4)) yield { f: 'up', t: d.rnd(500, 800), fx: '?' }; // what comes next?
    }
    const face = d.face;
    yield* d.walkTo(d.clampX(d.x - 3 * face), 0.6); // a step back to see it
    yield { f: 'up', t: d.rnd(700, 1100), face };
    const end = d.pick({ like: 3, flourish: 1.5, scuff: 1.5 });
    if (end === 'scuff') {
      yield { f: 'stand', t: 400, fx: 'dots' };
      for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'stand' : 'kick', t: 160, do: k === 3 ? (c) => { c.remove(art); c.dirt(3); } : undefined };
      yield { f: 'stand', t: 400, face: -d.face };
    } else {
      if (end === 'flourish') { yield { f: 'kick', t: 200, do: (c) => c.dirt(1) }; yield { f: 'armsUp', t: 500, fx: 'star' }; }
      else yield { f: 'wag', t: 400, fx: 'heart' };
      d.expire(art, 25000);
      yield { f: 'stand', t: 400 };
    }
  },
  *sandcastle(d) {
    // Builds a little mound of earth, admires it — and then…
    if (d.chance(0.5)) yield* d.walkTo(d.spot(), 1);
    yield* d.getTo('stand');
    const x = d.front(6, -1);
    let m;
    yield { f: 'sniff', t: 400, do: (c) => { m = c.spawn('mound', { x, frame: 0 }); } };
    for (let i = 0; i < 9; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 170, do: (c) => { c.dirt(1); if (i === 3 || i === 7) m.frame = Math.min(2, m.frame + 1); } };
    yield { f: 'stand', t: 400 };
    yield { f: 'up', t: 700, fx: 'star' };
    const end = d.pick([['stomp', 2], ['collapse', 1.5], ['keep', 1.5]]);
    if (end === 'stomp') {
      yield { f: 'crouch', t: 150 };
      yield { f: 'jump', t: 380, jump: 6, dx: 4 * d.face };
      yield { f: 'crouch', t: 200, do: (c) => { c.remove(m); c.puffAt(m.x); c.dirt(4); } };
      yield { f: 'armsUp', t: 500, fx: 'note' };
    } else if (end === 'collapse') {
      yield { f: 'stand', t: 600, do: (c) => { m.frame = 0; c.puffAt(m.x); } };
      yield { f: 'blink', t: 300 };
      yield { f: 'stand', t: 700, fx: 'dots' };
      d.expire(m, 6000);
    } else {
      yield { f: 'sniffBlink', t: 400 };
      d.expire(m, 30000);
      yield { f: 'stand', t: 300, fx: 'heart' };
    }
    yield { f: 'stand', t: 300 };
  },
  *bubbles(d) {
    yield* d.getTo('stand');
    yield { f: 'up', t: 400 };
    const mine = [];
    const n = d.rint(2, 3);
    for (let i = 0; i < n; i++) {
      yield { f: 'yawn', t: 350 };
      yield { f: 'up', t: 300, do: (c) => mine.push(c.blowBubble()) };
    }
    const b = mine.find((x) => d.has(x));
    if (b) {
      yield { f: 'up', t: 300, face: d.dirTo(b) };
      yield { f: 'crouch', t: 100 };
      yield { f: 'jump', t: 360, jump: 6, do: (c) => { if (c.has(b)) { c.remove(b); c.puffAt(b.x, b.y); } } };
    }
    yield { f: 'stand', t: 400, fx: d.chance(0.5) ? 'star' : 'note' };
    yield { f: 'up', t: 600 };
    yield { f: 'stand', t: 300 };
  },

  // -- its environment: things that grow and visit, and what it does with them --
  *palmTree(d) {
    // A palm tree grows from the ground; it watches, goes over, inspects it, and settles in.
    yield* d.getTo('stand');
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const tree = d.spawn('palm', { x: d.clampProp(d.center() + side * d.rnd(50, 90) - 6.5 * d.u, 13), grows: true, life: d.rnd(100000, 160000) });
    d.envMark('palm');
    yield { f: 'stand', t: 600, do: (c) => c.puffAt(tree.x + 4 * c.u) };
    yield { f: 'up', t: 700, face: d.dirTo(tree), fx: '!' };
    yield { f: 'blink', t: 150 };
    for (let i = 0; i < 12 && d.has(tree) && tree.frame < 3; i++) yield { f: 'up', t: 500 };
    yield* d.walkTo(() => d.reach(tree, 6), 1, { max: 50 });
    yield { f: 'sniff', t: 600, fx: '?', face: d.dirTo(tree) };
    yield { f: 'sniffBlink', t: 200 };
    yield { f: 'up', t: 700, fx: 'heart' };
    const plan = d.pick([['shade', 3], ['nap', 1.5], ['admire', 2]]);
    if (plan === 'admire') { yield { f: 'armsUp', t: 500, fx: 'star' }; yield { f: 'stand', t: 400 }; return; }
    yield* d.walkTo(() => d.under(tree), 1, { max: 30 });
    yield* d.getTo(plan === 'nap' ? 'lie' : 'sit');
    const n = d.rint(4, 8);
    for (let i = 0; i < n && d.has(tree); i++) {
      if (plan === 'nap') { yield { f: 'lie', t: 700, fx: i % 2 ? 'z' : null }; yield { f: 'lieBreath', t: 700 }; }
      else { yield { f: 'sit', t: d.rnd(600, 900) }; yield { f: 'sitBreath', t: 600 }; if (d.chance(0.3)) yield { f: 'sitUp', t: 600 }; }
    }
    yield* d.getTo('sit');
    yield { f: 'sitBlink', t: 300 };
  },
  *treeShade(d) {
    const tree = d.grownTree();
    if (!tree) return yield* ACTIVITIES.rest(d);
    yield* d.walkTo(() => d.under(tree), 1, { max: 80 });
    if (d.chance(0.3)) {
      // Stretched out in the shade, looking up into the fronds.
      yield* d.getTo('lie');
      for (let i = 0, n = d.rint(4, 7); i < n && d.has(tree); i++) { yield { f: 'lieUp', t: d.rnd(800, 1200), fx: i === 1 ? 'heart' : null }; yield { f: d.chance(0.3) ? 'lieUpBlink' : 'lieUpTail', t: 300 }; }
      yield { f: 'lie', t: 400 };
      return;
    }
    yield* d.getTo('sit');
    yield { f: 'sit', t: 300, face: d.awayFrom(tree) };
    const n = d.rint(5, 10);
    for (let i = 0; i < n && d.has(tree); i++) {
      yield { f: 'sit', t: d.rnd(600, 900) };
      yield { f: 'sitBreath', t: d.rnd(500, 700) };
      if (d.chance(0.25)) yield { f: 'sitUp', t: 600, fx: d.chance(0.5) ? 'heart' : null }; // up into the fronds
      if (d.chance(0.15)) yield { f: 'sitBlink', t: 800, fx: 'z' };
    }
    yield { f: 'sitBlink', t: 300 };
  },
  *shakeTree(d) {
    // Bumps the palm to see what falls out: a coconut (on its head, sometimes), a frond, or a startled bird.
    const tree = d.grownTree();
    if (!tree) return yield* ACTIVITIES.look(d);
    yield* d.walkTo(() => d.reach(tree, 6), 1, { max: 80 });
    yield { f: 'up', t: 600, face: d.dirTo(tree), fx: '?' };
    for (let i = 0; i < 3; i++) { yield { f: 'crouch', t: 120 }; yield { f: 'jump', t: 320, jump: 4, do: () => { tree.wobble = 450; } }; }
    const what = d.pick([['coconut', 3], ['leaf', 1.5], ['bird', 0.7]]);
    if (what === 'coconut') {
      const bonk = d.chance(0.5);
      let nut;
      yield { f: 'up', t: 320, do: (c) => { nut = c.spawn('coconut', { x: bonk ? c.headX() - 2 * c.u : c.trunk(tree) + c.face * 3 * c.u, y: 22, gravity: true }); } };
      if (bonk) {
        yield { f: 'crouch', t: 250, fx: 'star', do: (c) => { nut.y = c.height(); nut.vy = 25; nut.vx = -c.face * 35; } };
        yield { f: 'sitBlink', t: 400 };
        yield { f: 'sit', t: 500, fx: 'dots' };
        yield* d.getTo('stand');
      } else yield { f: 'up', t: 500, fx: '!' };
      yield { f: 'stand', t: 300, face: d.dirTo(nut) };
      yield* d.walkTo(() => d.reach(nut), 1, { max: 40 });
      yield { f: 'kick', t: 220, do: (c) => c.kick(nut, c.face, 0.8) };
      yield* d.watch(nut, 2000);
      d.expire(nut, 25000);
    } else if (what === 'leaf') {
      yield { f: 'up', t: 400, do: (c) => c.spawn('leaf', { x: c.trunk(tree) - 2 * c.u, y: 15, fall: true, life: 14000 }) };
      yield* d.watch(d.find('leaf'), 3000, 'up');
      yield { f: 'stand', t: 400, fx: 'dots' };
    } else {
      yield { f: 'up', t: 300, do: (c) => c.spawn('bird', { x: c.trunk(tree) - 2 * c.u, y: 19, vx: 30 * c.face, vy: 14, fly: true, life: 3500, frame: 1 }) };
      yield { f: 'cower', t: 500, fx: '!' };
      yield { f: 'up', t: 600, fx: '?' };
    }
    yield { f: 'stand', t: 300 };
  },
  *visitPlant(d) {
    // Goes over to see the plant that came up: sniffs it, and then… depends what it is.
    const p = d.plantToVisit();
    if (!p) return yield* ACTIVITIES.look(d);
    p.visited = true;
    yield* d.getTo('stand');
    yield { f: 'up', t: 500, face: d.dirTo(p), fx: d.chance(0.5) ? '?' : null };
    const careful = p.kind === 'cactus';
    yield* d.walkTo(() => (d.has(p) ? d.reach(p, careful ? -3 : 0) : null), d.gap(p) > 200 ? 1.8 : d.rnd(0.9, 1.3), { max: 600, pauses: d.gap(p) <= 200 }); // brisker when it's a long way
    if (!d.has(p)) return;
    yield* d.walkTo(() => (d.has(p) ? d.reach(p, careful ? -1 : 1) : null), 0.6, { max: 12, creep: true }); // the last bit, nose first
    if (!d.has(p)) return;
    yield { f: 'sniff', t: d.rnd(500, 800), face: d.dirTo(p) };
    yield { f: 'sniffBlink', t: 200 };
    if (p.kind === 'palm' && d.grownTree() === p) return yield* ACTIVITIES.treeShade(d);
    if (p.kind === 'palm') {
      for (let i = 0; i < 6 && d.has(p) && p.frame < 3; i++) yield { f: 'up', t: 500 }; // watches it grow
      yield { f: 'up', t: 600, fx: 'heart' };
    } else if (p.kind === 'cactus') {
      const plan = d.pick({ prick: 2, admire: 1.2, wary: 1 });
      if (plan === 'prick') {
        yield { f: 'creep1', t: 300, dx: 1.5 * d.face };
        yield { f: 'cower', t: 260, fx: '!' };
        yield { f: 'jump', t: 320, jump: 4, dx: -6 * d.face }; // ow!
        yield { f: 'stand', t: 500, fx: 'dots' };
        if (d.chance(0.4)) yield { f: 'roar', t: 400, fx: 'hash' };
      } else if (plan === 'admire') {
        yield* d.getTo('sit');
        for (let i = 0, n = d.rint(3, 5); i < n; i++) { yield { f: 'sit', t: d.rnd(600, 900) }; yield { f: 'sitUp', t: 600, fx: i === 1 ? 'heart' : null }; }
        yield* d.getTo('stand');
      } else { yield { f: 'hunch', t: 700, fx: '?' }; yield { f: 'stand', t: 300, face: -d.face }; }
    } else {
      const plan = d.pick({ nibble: d.focused ? 2 : 0, lieBy: 1.2, sniff: 0.8 }); // it eats only while you're here
      if (plan === 'nibble') {
        for (let i = 0; i < 3; i++) { yield { f: 'chomp', t: 220 }; yield { f: 'sniff', t: 220 }; }
        yield { f: 'sniff', t: 200, do: (c) => { p.cut = 1; c.fed = c.now; } }; // a bite taken out of it
        yield* d.getTo('sit');
        for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitChew' : 'sit', t: 260 };
        yield { f: 'sitBlink', t: 400, fx: 'heart' };
      } else if (plan === 'lieBy') {
        yield* d.getTo('lie');
        for (let i = 0, n = d.rint(3, 6); i < n; i++) { yield { f: 'lieUp', t: d.rnd(800, 1200) }; yield { f: d.chance(0.4) ? 'lieUpTail' : 'lieUpBlink', t: 300 }; }
        yield { f: 'lie', t: 500 };
      } else { yield { f: 'up', t: 600, fx: 'note' }; yield { f: 'wag', t: 200 }; yield { f: 'stand', t: 200 }; }
    }
    yield { f: d.sitting() ? 'sit' : postureOf(d.frame) === 'lie' ? 'lie' : 'stand', t: 400 };
    if (d.away() && d.chance(0.7)) yield* d.walkTo(d.spot(), 1, { max: 600 }); // and back home
  },
  // -- shameless --
  *backScratch(d) {
    // An itch it can't reach: it flops onto its back in the dust and wriggles, feet paddling the air,
    // with a happy sigh now and then. Sometimes it gets stuck and has to rock to roll back over. Then up,
    // a good shake to get the dust off, and a look round in case anyone saw. (Wet from the rain, all the more.)
    yield* d.getTo('sit');
    for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sitScratch2' : 'sitScratch1', t: 130 }; // can't reach it
    yield { f: 'sitBlink', t: 300, fx: d.chance(0.4) ? 'hash' : null };
    yield { f: 'lie', t: 250 };
    yield { f: 'fallen', t: 300, fx: '!' }; // flop
    for (let i = 0, n = d.rint(3, 5); i < n; i++) {
      yield { f: 'fallen', t: d.rnd(150, 220), face: -d.face, do: (c) => c.dirt(1) }; // a wriggle one way…
      yield { f: 'fallen', t: d.rnd(150, 220), face: -d.face, fx: i === 2 && d.chance(0.6) ? 'heart' : null }; // …and the other
      if (d.chance(0.15)) yield { f: 'fallen', t: d.rnd(600, 1000), fx: 'dots' }; // bliss
    }
    if (d.chance(0.15)) { // stuck: a rock or two to get over
      for (let k = 0; k < 3; k++) { yield { f: 'fallen', t: 200, face: -d.face }; yield { f: 'lie', t: 160 }; }
      yield { f: 'fallen', t: 300, fx: '?' };
    }
    yield { f: 'lie', t: 300 };
    yield* d.getTo('stand');
    for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'hunch' : 'stand', t: 110, do: k === 1 ? (c) => { c.puffAt(c.center() - 3, 3); c.wetUntil = 0; } : undefined }; // shakes off the dust
    yield { f: 'up', t: 600, face: -d.face, fx: d.chance(0.5) ? '?' : null }; // anyone see that?
    yield { f: 'blink', t: 200 };
  },
  *strut(d) {
    // Showing off, without a shred of modesty: chest out, chin up, a slow swagger with a proud pause on
    // every other step, and a pose at the end of its little catwalk (arms up, a star), then a look round
    // to see who saw. Nobody clapped? Back the other way, bigger. More of a swagger once today's goal is met.
    yield* d.getTo('stand');
    const { today = 0, goal = 0 } = d.getProgress() || {};
    const proud = goal > 0 && today >= goal;
    let dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    yield { f: 'stretch', t: 500, face: dir }; // chest out
    for (let lap = 0, laps = proud || d.chance(0.35) ? 2 : 1; lap < laps; lap++) {
      for (let i = 0, n = d.rint(5, 8) + 2 * lap; i < n; i++) {
        yield { f: i % 2 ? 'walk2' : 'walk1', t: d.rnd(300, 380), dx: dir * 2.2 * d.du }; // a big, slow stride
        if (i % 2) yield { f: 'up', t: d.rnd(200, 320) }; // chin up
      }
      yield { f: 'armsUp', t: 600, fx: 'star' }; // ta-da
      yield { f: 'up', t: 700, face: -dir, fx: lap ? 'heart' : '?' }; // well? did you see?
      dir = -dir;
    }
    yield { f: 'blink', t: 250 };
  },
  *burp(d) {
    // Something it ate repeats on it. A pause, a pat of the tummy, a breath in, and a burp that rocks it
    // back on its heels. Then it looks pleased with itself, or sheepish, or a second, smaller one escapes.
    const sit = postureOf(d.frame) !== 'stand';
    yield* d.getTo(sit ? 'sit' : 'stand');
    d.fed = -Infinity; // out it comes: one a meal
    yield { f: sit ? 'sitBlink' : 'blink', t: 450 };
    for (let k = 0; k < 2; k++) { yield { f: sit ? 'sitTap1' : 'hunch', t: 260 }; yield { f: sit ? 'sitTap2' : 'stand', t: 260 }; } // pats its tummy
    yield { f: sit ? 'sitUp' : 'up', t: 380 }; // a breath in…
    yield { f: sit ? 'sitHowl' : 'roar', t: 480, fx: 'puff', do: (c) => c.puffAt(c.nose() - 3, c.height() - 4) }; // …BURP
    yield { f: sit ? 'sit' : 'crouch', t: 200 };
    const after = d.pick({ proud: 1.4, sheepish: 1, again: 0.6 });
    if (after === 'proud') { yield { f: sit ? 'sitUp' : 'up', t: 650, fx: 'star' }; yield { f: sit ? 'sitBlink' : 'blink', t: 250 }; }
    else if (after === 'sheepish') { yield { f: sit ? 'sitBlink' : 'sniffBlink', t: 700, face: -d.face, fx: 'dots' }; yield { f: sit ? 'sit' : 'stand', t: 300, face: -d.face }; }
    else { yield { f: sit ? 'sit' : 'stand', t: 500 }; yield { f: sit ? 'sitChew' : 'yawn', t: 260, fx: 'puff' }; yield { f: sit ? 'sitUp' : 'up', t: 500, fx: '?' }; } // a little one
    yield { f: sit ? 'sit' : 'stand', t: 300 };
  },
  *photobomb(d) {
    // Something worth a look stands nearby (a palm, a flower, a rainbow, its sandcastle…): it trots over,
    // plants itself right in front of it and strikes a pose, grinning, arms up, with a flash. A glance
    // along the strip (still watching?), a cheekier pose, maybe one in the air, and it saunters off as if
    // nothing had happened.
    const p = d.sight();
    if (!p) return yield* ACTIVITIES.look(d);
    yield* d.getTo('stand');
    yield { f: 'up', t: 400, face: d.dirTo(p), fx: '!' };
    yield* d.walkTo(() => (d.has(p) ? d.centreOn(p) : null), d.gap(p) > 120 ? 1.8 : 1.2, { max: 400 });
    if (!d.has(p)) return;
    yield { f: 'stand', t: 200, face: d.chance(0.5) ? 1 : -1 };
    yield { f: 'armsUp', t: 700, fx: 'star' }; // cheese!
    yield { f: 'armsUp', t: 300, do: (c) => c.spark(c.center(), c.height() + 2, 5) }; // the flash
    yield { f: 'up', t: 500, face: -d.face, fx: '?' };
    yield { f: d.pick({ oneLeg: 1, wag: 1, stretch: 1 }), t: 700, fx: d.pick({ heart: 1, note: 1, star: 0.6 }) };
    if (d.chance(0.4)) { yield { f: 'crouch', t: 120 }; yield { f: 'jump', t: 380, jump: 5, fx: 'star' }; yield { f: 'crouch', t: 120 }; } // and one in the air
    yield { f: 'stand', t: 300 };
    yield { f: 'blink', t: 200, face: -d.face };
    yield* d.walkTo(d.clampX(d.x + d.face * d.rnd(25, 50)), 0.8, { max: 40 }); // nothing to see here
  },
  // -- longer routines --
  *settleIn(d) {
    // Makes its bed before a proper rest: sniffs out the spot, turns round and round on it, scrapes it
    // smooth and flops down with a sigh. Sometimes it isn't quite right, and it gets up and starts again.
    yield* d.getTo('stand');
    if (d.chance(0.6)) yield* d.walkTo(d.clampX(d.x + d.rnd(-40, 40)), 0.8, { max: 50 });
    yield { f: 'sniff', t: d.rnd(500, 800) };
    yield { f: 'sniffBlink', t: 200 };
    for (let tries = 0; tries < 2; tries++) {
      for (let i = 0, n = d.rint(2, 3); i < n; i++) {
        // Round on the spot: two little steps, and about.
        for (let k = 0; k < 2; k++) yield { f: k ? 'walk2' : 'walk1', t: 170, dx: d.face * 1.5 * d.du };
        yield { f: 'stand', t: 150, face: -d.face };
      }
      for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sniff' : 'crouch', t: 150, do: k % 2 ? (c) => c.dirt(1) : undefined }; // scrapes it smooth
      yield* d.getTo('sit');
      yield { f: 'sitBlink', t: 400 };
      yield { f: 'lie', t: 600, fx: 'dots' }; // flop — and a sigh
      if (tries || !d.chance(0.3)) break;
      yield { f: 'lieUpBlink', t: 400, fx: '?' }; // not quite right: up again
      yield* d.getTo('stand');
    }
    for (let i = 0, n = d.rint(3, 6); i < n; i++) {
      yield { f: 'lie', t: d.rnd(800, 1200) };
      yield { f: 'lieBreath', t: d.rnd(700, 1000) };
      if (d.chance(0.3)) { yield { f: 'lieUp', t: d.rnd(800, 1200) }; yield { f: d.chance(0.5) ? 'lieUpTail' : 'lieUpBlink', t: 300 }; }
    }
    if (!d.pending && d.energy < 0.2 && d.chance(0.35)) d.pending = 'sleep'; // so comfortable it drops off
    yield { f: 'lie', t: 500, fx: d.chance(0.3) ? 'heart' : null };
  },
  *crumple(d) {
    // A page of its own draft: read, a frown, crumpled up and tossed over its shoulder. Now and then a
    // look back at it, and once in a while it trots over and has another go.
    yield* d.getTo('sit');
    let pg, wad;
    yield { f: 'sit', t: 300, do: (c) => { pg = c.spawn('page', { carried: true }); } };
    for (let i = 0, n = d.rint(2, 4); i < n; i++) { yield { f: 'sitUp', t: d.rnd(700, 1100) }; yield { f: 'sit', t: 300 }; }
    yield { f: 'sitUp', t: 600, fx: d.pick({ hash: 1, dots: 1.4, '?': 0.8 }) };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitChew' : 'sitBlink', t: 140, do: i === 3 ? (c) => { c.remove(pg); wad = c.spawn('wad', { carried: true, life: 30000 }); } : undefined };
    yield* d.getTo('stand');
    yield { f: 'up', t: 200, do: (c) => { const m = c.mouthAt(); wad.carried = false; wad.x = c.clampProp(m.x, 4); wad.y = m.y; wad.vx = -c.face * c.rnd(45, 70); wad.vy = c.rnd(35, 50); wad.gravity = true; } };
    yield { f: 'stand', t: 700 };
    if (d.chance(0.5)) { yield { f: 'up', t: 600, face: -d.face, fx: '?' }; yield { f: 'stand', t: 300, face: -d.face }; }
    if (d.chance(0.3) && d.has(wad)) { // second thoughts
      yield* d.walkTo(() => d.reach(wad), 1, { max: 80 });
      yield { f: 'sniff', t: 500, do: (c) => c.pickUp(wad) };
      yield* d.getTo('sit');
      yield { f: 'sitUp', t: 900, fx: d.chance(0.5) ? '!' : 'dots' };
      yield { f: 'sit', t: 300, do: (c) => { c.remove(wad); c.puffAt(c.center()); } };
    } else d.expire(wad, 15000);
    yield { f: 'stand', t: 300 };
  },
  *drink(d) {
    // A drink at the puddle: up to the edge, a sniff, and a good long lap, with a look up now and then.
    const pd = d.find('puddle');
    if (!pd) return yield* ACTIVITIES.look(d);
    yield* d.walkTo(() => d.reach(pd, 2), 0.9, { max: 80 });
    yield { f: 'sniff', t: 500, face: d.dirTo(pd) };
    for (let i = 0, n = d.rint(2, 3); i < n; i++) {
      for (let k = 0, m = d.rint(4, 7); k < m; k++) yield { f: k % 2 ? 'sniffBlink' : 'sniff', t: 150, do: k % 3 === 2 ? (c) => c.splashAt(c.nose(), 1) : undefined };
      yield { f: 'up', t: d.rnd(500, 900), fx: i === n - 1 && d.chance(0.4) ? 'heart' : null }; // a look round, chin dripping
    }
    yield { f: 'blink', t: 200 };
    yield { f: 'stand', t: 300 };
  },
  *stick(d) {
    // Rarely: a stick turns up. It fetches it as proud as anything, settles down with it between its paws
    // and has a good chew, then leaves it where it lies.
    yield* d.getTo('stand');
    d.envMark('stick');
    const st = d.spawn('stick', { x: d.clampProp(d.center() + (d.inward() || d.face) * d.rnd(35, 60), 7), life: 60000 });
    yield { f: 'stand', t: 500 };
    yield { f: 'up', t: 500, fx: '!', face: d.dirTo(st) };
    yield* d.walkTo(() => d.reach(st), 1.3, { max: 80 });
    yield { f: 'sniff', t: 400 };
    yield { f: 'chomp', t: 250, do: (c) => c.pickUp(st) };
    yield { f: 'up', t: 600, fx: 'heart' };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'wag' : 'stand', t: 160 };
    yield* d.getTo('lie');
    for (let i = 0, n = d.rint(6, 12); i < n; i++) {
      yield { f: i % 2 ? 'lieBreath' : 'lie', t: d.rnd(220, 340), do: i % 4 === 3 ? (c) => c.puffAt(c.nose(), 0) : undefined };
      if (d.chance(0.12)) yield { f: 'lieUp', t: 700 }; // a look round between chews
    }
    yield* d.getTo('sit');
    yield { f: 'sit', t: 300, do: (c) => { c.drop(st, 0); c.expire(st, 20000); } };
    yield { f: 'sitBlink', t: 300 };
  },
  *gatherPebbles(d) {
    // Lines up pebbles: finds them one by one along the ground and sets each down next to the last,
    // in a neat little row. Then it stands back to look, and is proud of it, sits and admires it, or
    // knocks it flying with a swish of its tail.
    yield* d.getTo('stand');
    const f0 = d.inward() || d.face, x0 = d.x, row = [];
    yield { f: 'sniff', t: 500, face: f0, fx: d.chance(0.4) ? '?' : null };
    for (let i = 0, n = d.rint(3, 4); i < n; i++) {
      yield* d.walkTo(d.clampX(x0 + (d.chance(0.5) ? 1 : -1) * d.rnd(30, 70)), d.rnd(0.8, 1.15), { max: 80 }); // off to look for one
      yield { f: 'sniff', t: d.rnd(400, 700) };
      if (d.chance(0.35)) { // not that one: a little further
        yield { f: 'sniffBlink', t: 200 };
        yield* d.walkTo(d.clampX(d.x + d.face * d.rnd(8, 16)), 0.7, { max: 12, creep: true });
        yield { f: 'sniff', t: 400 };
      }
      let p = null;
      yield { f: 'chomp', t: 220, do: (c) => { p = c.spawn('pebble', { carried: true }); } };
      yield { f: 'up', t: 300 };
      yield* d.walkTo(d.clampX(x0 - f0 * i * 4 * d.u), d.rnd(0.9, 1.2), { max: 80 }); // back to the row, a step further back each time, so the row stays in front of it
      yield { f: 'stand', t: 200, face: f0 };
      yield { f: 'sniff', t: 300, do: (c) => { c.drop(p, 0); c.expire(p, c.rnd(40000, 70000)); row.push(p); } };
      yield { f: 'stand', t: 250 };
    }
    yield* d.walkTo(d.clampX(d.x - f0 * 14), 0.8, { max: 20 }); // stands back to look
    yield { f: 'stand', t: 300, face: f0 };
    const end = d.pick({ proud: 2, admire: 1.4, swish: 0.8 });
    if (end === 'proud') { yield { f: 'up', t: 700 }; yield { f: 'armsUp', t: 500, fx: 'heart' }; yield { f: 'stand', t: 300 }; }
    else if (end === 'admire') { yield* d.getTo('sit'); for (let i = 0; i < 3; i++) yield { f: i % 2 ? 'sitUp' : 'sit', t: d.rnd(600, 900), fx: i === 1 ? 'note' : null }; }
    else {
      yield { f: 'stand', t: 200, face: -f0 };
      yield { f: 'wag', t: 200, do: (c) => { for (const q of row) if (c.has(q)) c.kick(q, f0, 0.35); } };
      yield { f: 'stand', t: 500, fx: '!' };
      yield { f: 'blink', t: 300, face: f0, fx: 'dots' };
    }
  },
  *tightrope(d) {
    // Less common: a balancing act along the line it stands on. Arms out, one careful foot in front of the
    // other, a wobble that nearly has it off, and at the end a bow, a hop down or a tumble.
    yield* d.getTo('stand');
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    yield { f: 'sniff', t: 600, face: dir }; // eyes the line
    yield { f: 'up', t: 500, fx: '!' };
    yield { f: 'armsUp', t: 600 }; // arms out
    const steps = d.rint(8, 12), wobble = d.rint(3, steps - 3);
    for (let i = 0; i < steps; i++) {
      yield { f: i % 2 ? 'creep2' : 'creep1', t: d.rnd(340, 440), dx: dir * 1.2 * d.du }; // a slow step, watching its feet
      yield { f: 'armsUp', t: d.rnd(200, 320) };
      if (i === wobble) {
        yield { f: 'oneLeg', t: 280, fx: '!' };
        yield { f: 'armsUp', t: 220, face: -dir };
        yield { f: 'oneLeg', t: 260, face: dir };
        yield { f: 'cower', t: 300 };
        yield { f: 'armsUp', t: 500, fx: 'dots' }; // phew
      }
    }
    const end = d.pick({ bow: 2, hop: 1, tumble: 0.6 });
    if (end === 'bow') { yield { f: 'stand', t: 300, face: d.inward() || -dir }; yield { f: 'sniff', t: 700 }; yield { f: 'sniffBlink', t: 250 }; yield { f: 'armsUp', t: 500, fx: 'star' }; }
    else if (end === 'hop') { yield { f: 'crouch', t: 150 }; yield { f: 'jump', t: 420, jump: 6, dx: dir * 4 * d.du, fx: 'star' }; yield { f: 'crouch', t: 150 }; yield { f: 'armsUp', t: 500 }; }
    else { yield { f: 'oneLeg', t: 250, fx: '!' }; yield { f: 'fallen', t: 1000, fx: 'star' }; yield { f: 'sit', t: 400 }; yield { f: 'sitBlink', t: 300, fx: 'dots' }; yield* d.getTo('stand'); }
    yield { f: 'stand', t: 300 };
  },
  *plantSeed(d) {
    // Less common: it plants something. It finds a seed, digs a little hole, drops the seed in, pats it down,
    // and sits and waits… until a flower comes up. It is delighted, or sneezes at it.
    yield* d.getTo('stand');
    yield { f: 'up', t: 500, fx: '?' };
    let seed = null;
    yield { f: 'sniff', t: 400, do: (c) => { seed = c.spawn('seed', { carried: true }); } };
    yield { f: 'up', t: 500, fx: 'heart' };
    yield* d.walkTo(d.spot(), d.rnd(0.8, 1.1), { max: 120 }); // a good spot
    yield { f: 'sniff', t: 500 };
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => c.dirt(2) }; // a little hole
    const x = d.front(7, 1);
    yield { f: 'sniff', t: 350, do: (c) => { c.remove(seed); c.dirt(1); } }; // in it goes
    for (let i = 0; i < 3; i++) { yield { f: 'crouch', t: 160 }; yield { f: 'stand', t: 160, do: (c) => c.dirt(1) }; } // patted down
    yield* d.getTo('sit');
    for (let i = 0, n = d.rint(3, 5); i < n; i++) { yield { f: 'sit', t: d.rnd(700, 1100) }; yield { f: d.chance(0.5) ? 'sitBlink' : 'sitTap1', t: 300, fx: i === 1 ? 'dots' : null }; }
    let fl = null;
    yield { f: 'sitUp', t: 500, fx: '!', do: (c) => { fl = c.spawn('flower', { x: c.clampProp(x, 7), grows: true, life: 70000 }); } };
    for (let i = 0; i < 8 && d.has(fl) && fl.frame < 3; i++) yield { f: 'sitUp', t: 450 };
    yield* d.getTo('stand');
    if (d.chance(0.7)) {
      yield { f: 'crouch', t: 120 };
      yield { f: 'jump', t: 380, jump: 5, fx: 'heart' };
      yield { f: 'stand', t: 300 };
      for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'wag' : 'stand', t: 170 };
    } else {
      yield { f: 'sniff', t: 600 };
      yield { f: 'up', t: 300 };
      yield { f: 'yawn', t: 300 };
      yield { f: 'crouch', t: 160, jump: 2, dx: -2 * d.face, fx: 'puff' };
      yield { f: 'stand', t: 500, fx: 'dots' };
    }
  },
  *graze(d) {
    // Back at work after a while away: the grass that grew meanwhile. It eats its way through a tuft at a
    // time and a bite at a time (each bite leaves it shorter), and leaves the rest for later. Only ever
    // while you're here: if the window goes into the background, it stops.
    let p = d.nearestTuft();
    if (!p) return yield* ACTIVITIES.look(d);
    yield* d.getTo('stand');
    yield { f: 'up', t: 400, face: d.dirTo(p), fx: d.chance(0.4) ? '!' : null };
    for (let n = 0; p && n < 3; n++) {
      yield* d.walkTo(() => (d.has(p) ? d.reach(p, 1) : null), d.gap(p) > 150 ? 1.6 : d.rnd(0.8, 1.1), { max: 600 });
      if (!d.has(p) || !d.focused) break;
      yield { f: 'sniff', t: d.rnd(300, 600), face: d.dirTo(p) };
      while (d.has(p) && d.focused) {
        yield { f: 'chomp', t: 220 };
        yield { f: 'sniff', t: 220, do: (c) => { if (c.focused) c.bite(p); } };
        if (d.chance(0.4)) { yield { f: 'stand', t: d.rnd(250, 500) }; yield { f: 'chomp', t: 200 }; yield { f: 'stand', t: 200 }; } // a good chew
      }
      yield { f: 'stand', t: d.rnd(300, 700), fx: d.chance(0.25) ? 'heart' : null };
      const next = d.nearestTuft();
      p = next && d.gap(next) < 90 && d.chance(0.5) ? next : null; // the next one is right there
    }
    const end = d.pick({ content: 1.2, sit: 1, wag: 0.8 });
    if (end === 'sit') { yield* d.getTo('sit'); for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitChew' : 'sit', t: 280 }; yield { f: 'sitBlink', t: 400 }; }
    else if (end === 'wag') for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'wag' : 'stand', t: 170 };
    else { yield { f: 'blink', t: 300 }; yield { f: 'up', t: 600, fx: d.chance(0.5) ? 'heart' : null }; }
    yield { f: d.sitting() ? 'sit' : 'stand', t: 400 };
  },
  *flower(d) {
    // A flower comes up and opens. A sniff — and then a sneeze, a snack, a long look, or a gift.
    yield* d.getTo('stand');
    const fl = d.spawn('flower', { x: d.front(7, 3), grows: true, life: 70000 });
    d.envMark('flower');
    yield { f: 'stand', t: 800 };
    yield { f: 'sniff', t: 500, fx: '!', face: d.dirTo(fl) };
    for (let i = 0; i < 10 && d.has(fl) && fl.frame < 3; i++) yield { f: 'sniffBlink', t: 400 };
    yield* d.walkTo(() => d.reach(fl), 0.8, { max: 30 });
    yield { f: 'sniff', t: 800, fx: 'heart' };
    const plan = d.pick([['sneeze', 2], ['eat', 1.5], ['admire', 2], ['pick', 1]]);
    if (plan === 'sneeze') {
      yield { f: 'up', t: 300 };
      yield { f: 'yawn', t: 300 };
      yield { f: 'crouch', t: 160, jump: 2, dx: -2 * d.face, fx: 'puff', do: (c) => { fl.grows = false; fl.frame = 4; c.puffAt(fl.x, 4); } };
      yield { f: 'stand', t: 600, fx: 'dots' };
      d.expire(fl, 15000);
    } else if (plan === 'eat') {
      for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sniff' : 'chomp', t: 220, do: i === 3 ? (c) => { c.remove(fl); c.fed = c.now; } : undefined };
      yield { f: 'blink', t: 400, fx: 'heart' };
      yield { f: 'stand', t: 400 };
    } else if (plan === 'admire') {
      yield* d.getTo('sit');
      for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitBreath' : 'sit', t: 800, fx: i === 1 ? 'heart' : null };
    } else {
      yield { f: 'chomp', t: 250, do: (c) => { fl.grows = false; fl.frame = 3; c.pickUp(fl); } };
      yield { f: 'up', t: 500 };
      yield* d.walkTo(d.spot(), 1);
      yield { f: 'armsUp', t: 600, fx: 'heart' };
      yield { f: 'sniff', t: 300, do: (c) => { c.drop(fl, 0); c.expire(fl, 20000); } };
    }
    yield { f: d.sitting() ? 'sit' : 'stand', t: 300 };
  },
  *mushroom(d) {
    // A mushroom pops up; it makes a fine trampoline.
    yield* d.getTo('stand');
    const m = d.spawn('mushroom', { x: d.clampProp(d.center() + (d.inward() || d.face) * d.rnd(30, 60) - 4.5 * d.u, 9), grows: true, life: 60000 });
    d.envMark('mushroom');
    yield { f: 'stand', t: 500, do: (c) => c.puffAt(m.x + 2 * c.u) };
    yield { f: 'up', t: 600, fx: '?', face: d.dirTo(m) };
    yield* d.walkTo(() => d.reach(m), 1, { max: 40 });
    yield { f: 'sniff', t: 600 };
    yield { f: 'sniffBlink', t: 200 };
    yield { f: 'crouch', t: 200 };
    yield { f: 'jump', t: 350, lift: [0, 7], jump: 3, dx: d.centreOn(m) - d.x, do: () => { m.grows = false; m.frame = 2; } };
    const n = d.rint(3, 5);
    for (let i = 0; i < n; i++) {
      yield { f: 'crouch', t: 150, lift: [7, 4], do: () => { m.frame = 3; } };
      yield { f: 'jump', t: 520, lift: [4, 7], jump: 9 + 2 * i, fx: i === n - 1 ? 'star' : null, do: () => { m.frame = 2; } };
    }
    const off = d.inward() || d.face;
    yield { f: 'jump', t: 400, lift: [7, 0], jump: 5, dx: 16 * off, face: off };
    yield { f: 'crouch', t: 150 };
    yield { f: 'armsUp', t: 500, fx: 'note', do: () => { m.grows = true; m.frame = 2; } };
    yield { f: 'stand', t: 300 };
    if (d.chance(0.5)) d.wither(m); else d.expire(m, 25000);
  },
  *snail(d) {
    // A snail crawls up. It lies down nose to nose to watch; a sniff sends the snail into its shell.
    yield* d.getTo('stand');
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const sn = d.spawn('snail', { x: d.clampProp(d.center() + side * d.rnd(60, 80), 7), alpha: 0, fadeIn: true, life: 60000 });
    d.envMark('snail');
    sn.face = -side;
    sn.tx = d.clampProp(d.center() + side * 22, 7);
    yield { f: 'stand', t: 900 };
    yield { f: 'sniff', t: 600, fx: '?', face: side };
    yield* d.getTo('lie');
    yield { f: 'lie', t: 400, face: side };
    for (let i = 0; i < 14 && d.has(sn) && Math.abs(sn.x - sn.tx) > 1; i++) yield { f: i % 2 ? 'lieBreath' : 'lie', t: 600, fx: i === 3 ? 'heart' : null };
    yield { f: 'lie', t: 500, fx: '!', do: () => { sn.hide = 3000; } }; // boop
    yield { f: 'lie', t: 1000, fx: '?' };
    yield { f: 'lieBreath', t: 900 };
    yield { f: 'lie', t: 800 };
    yield { f: 'lie', t: 900, fx: 'note', do: (c) => { sn.face = side; sn.tx = c.clampProp(sn.x + side * 30, 7); c.fadeOut(sn, 7000); } };
    yield { f: 'lieBreath', t: 900 };
    yield* d.getTo('sit');
    yield { f: 'sitUp', t: 700, fx: 'heart' };
    yield { f: 'sit', t: 400 };
  },
  *fireflies(d) {
    // At night: fireflies drift about; it watches, and tries to catch one.
    yield* d.getTo('sit');
    const flies = [];
    for (let i = 0; i < 2; i++) flies.push(d.spawn('firefly', { x: d.clampProp(d.center() + d.rnd(-60, 60), 1), y: d.rnd(6, 18), wander: true, alpha: 0, fadeIn: true, life: d.rnd(22000, 28000) }));
    d.envMark('fireflies');
    yield { f: 'sitUp', t: 800, fx: '!' };
    const n = d.rint(4, 7);
    for (let i = 0; i < n; i++) yield { f: 'sitUp', t: d.rnd(600, 900), face: d.dirTo(flies[i % flies.length]) };
    const f0 = flies.find((f) => d.has(f));
    if (f0) {
      yield* d.getTo('stand');
      yield* d.walkTo(() => d.centreOn(f0), 1.5, { max: 20 });
      yield { f: 'crouch', t: 120 };
      const caught = d.chance(0.5);
      yield { f: 'jump', t: 380, jump: 7, do: (c) => { if (caught && c.has(f0)) c.pickUp(f0); } };
      if (caught) {
        yield { f: 'up', t: 900, fx: 'heart' };
        yield { f: 'up', t: 500, do: (c) => c.release(f0) };
      } else yield { f: 'stand', t: 500, fx: '?' };
      yield { f: 'stand', t: 300 };
      yield* d.getTo('sit');
    }
    yield { f: 'sitUp', t: 900 };
    yield { f: 'sit', t: 500, do: (c) => { for (const f of flies) if (c.has(f)) c.fadeOut(f, 3000); } };
  },
  *puddleJump(d) {
    // What a puddle is for.
    const pd = d.find('puddle');
    if (!pd) return yield* ACTIVITIES.hop(d);
    yield* d.walkTo(() => d.reach(pd, 4), 1, { max: 60 });
    yield { f: 'up', t: 500, fx: '!', face: d.dirTo(pd) };
    const n = d.rint(2, 4);
    for (let i = 0; i < n; i++) {
      yield { f: 'crouch', t: 150 };
      yield { f: 'jump', t: 380, jump: 6 + i, dx: i === 0 ? d.centreOn(pd) - d.x : 0 };
      yield { f: 'crouch', t: 120, do: (c) => c.splashAt(c.center(), 6) };
    }
    yield { f: 'armsUp', t: 500, fx: 'note' };
    yield* ACTIVITIES.shakeOff(d);
  },

  // -- visitors that turn up now and then --
  *balloon(d) {
    // A balloon drifts by on the breeze. It jumps for the string: catches it (and is lifted, just a little), misses, or pops it.
    yield* d.getTo('stand');
    const left = d.chance(0.5);
    const b = d.spawn('balloon', d.arrive({ y: 9, vx: (left ? 1 : -1) * d.rnd(16, 22), vy: 0.35, life: 40000 }, 5, left ? -1 : 1));
    d.envMark('balloon');
    yield { f: 'stand', t: 700 };
    yield { f: 'up', t: 600, face: d.dirTo(b), fx: '!' };
    yield* d.walkTo(() => (d.has(b) ? d.centreOn(b) : null), 1.6, { max: 40 });
    if (!d.has(b)) return;
    yield { f: 'up', t: 300, face: d.dirTo(b) };
    yield { f: 'crouch', t: 120 };
    const plan = d.pick([['catch', 2], ['miss', 1.5], ['pop', 0.7]]);
    if (plan === 'pop') {
      yield { f: 'jump', t: 380, jump: 7, do: (c) => { c.remove(b); c.puffAt(b.x, b.y); } };
      yield { f: 'cower', t: 600, fx: '!' };
      yield { f: 'up', t: 600, fx: '?' };
    } else if (plan === 'miss') {
      yield { f: 'jump', t: 380, jump: 6 };
      yield { f: 'stand', t: 200, do: () => { b.vy = 4; b.vx *= 0.6; } };
      for (let i = 0; i < 6 && d.has(b); i++) yield { f: 'up', t: 400, face: d.dirTo(b) };
      yield { f: 'stand', t: 500, fx: 'dots' };
    } else {
      yield { f: 'jump', t: 380, jump: 6, do: () => { b.held = true; } };
      yield { f: 'up', t: 600, fx: 'heart' };
      yield { f: 'armsUp', t: 700, lift: [0, 3] }; // up it goes…
      yield { f: 'armsUp', t: 900, lift: [3, 3], fx: '!' };
      yield { f: 'up', t: 700, lift: [3, 0] };
      for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 260, dx: 2 * d.face }; // a proud little stroll with it
      yield { f: 'up', t: 400, do: (c) => { b.held = false; b.vy = 4; b.vx = c.face * 6; } }; // and lets it go
      for (let i = 0; i < 4 && d.has(b); i++) yield { f: 'up', t: 400 };
      yield { f: 'armsUp', t: 500, fx: 'heart' };
    }
    yield { f: 'stand', t: 300 };
  },
  *paperPlane(d) {
    // A paper plane glides in and lands nearby. It reads the note, or sends the plane off again.
    yield* d.getTo('stand');
    const left = d.chance(0.5), dir = left ? 1 : -1;
    const pl = d.spawn('plane', d.arrive({ y: 24, vx: dir * d.rnd(55, 75), sink: d.rnd(3.5, 5), face: dir, life: 45000 }, 6, -dir));
    d.envMark('paperPlane');
    yield { f: 'stand', t: 500 };
    yield { f: 'up', t: 500, face: d.dirTo(pl), fx: '!' };
    for (let i = 0; i < 20 && d.has(pl) && pl.vx; i++) yield { f: 'up', t: 300, face: d.dirTo(pl) };
    if (!d.has(pl) || pl.fadeOutAt != null) return yield { f: 'stand', t: 500, fx: '?' };
    yield* d.walkTo(() => (d.has(pl) ? d.reach(pl) : null), 1.3, { max: 60 });
    if (!d.has(pl)) return;
    yield { f: 'sniff', t: 500, fx: '?' };
    yield { f: 'sniff', t: 250, do: (c) => c.pickUp(pl) };
    yield { f: 'up', t: 500 };
    if (d.chance(0.5)) {
      // Unfolds it: a note, just for it.
      yield* d.getTo('sit');
      yield { f: 'sitUp', t: 1100, fx: 'dots' };
      yield { f: 'sitUp', t: 900, fx: d.pick({ heart: 2, '!': 1, note: 1 }) };
      yield { f: 'sit', t: 400, do: (c) => { c.remove(pl); c.puffAt(c.nose()); } };
    } else {
      // Off it goes again.
      yield { f: 'crouch', t: 200 };
      yield { f: 'armsUp', t: 250, do: (c) => {
        const m = c.mouthAt();
        Object.assign(pl, { carried: false, x: c.clampProp(m.x - 3 * c.u, 6), y: Math.min(20, m.y + 1), vx: c.face * c.rnd(50, 70), sink: 2.5, face: c.face });
        c.expire(pl, 15000);
      } };
      for (let i = 0; i < 10 && d.has(pl) && pl.vx; i++) yield { f: 'up', t: 300, face: d.dirTo(pl) };
      yield { f: 'armsUp', t: 500, fx: 'star' };
    }
    yield { f: d.sitting() ? 'sit' : 'stand', t: 300 };
  },
  *frog(d) {
    // A frog hops up. They take turns, hop for hop — then the frog leaps off.
    yield* d.getTo('stand');
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const fr = d.spawn('frog', { x: d.clampProp(d.center() + side * d.rnd(90, 110), 6), vx: -side * 30, face: -side, tx: d.clampProp(d.center() + side * d.rnd(36, 50), 6), alpha: 0, fadeIn: true, life: 50000 });
    d.envMark('frog');
    yield { f: 'stand', t: 600 };
    yield { f: 'sniff', t: 500, face: side, fx: '?' };
    for (let i = 0; i < 20 && d.has(fr) && fr.vx; i++) yield { f: 'stand', t: 300 };
    yield { f: 'crouch', t: 400, fx: '!' };
    const n = d.rint(3, 5);
    for (let i = 0; i < n && d.has(fr); i++) {
      yield { f: 'stand', t: 700, face: d.dirTo(fr), do: () => { fr.bounce = true; } }; // the frog hops…
      yield { f: 'crouch', t: 120, do: () => { fr.bounce = false; } };
      yield { f: 'jump', t: 360, jump: 4 + i, fx: i === n - 1 ? 'note' : null }; // …and so does it
    }
    yield { f: 'up', t: 400, fx: d.chance(0.5) ? 'heart' : 'star' };
    yield { f: 'stand', t: 300, do: (c) => { if (c.has(fr)) fr.vx = c.dirTo(fr) * 24; } }; // the frog leaps away
    for (let i = 0; i < 8 && d.has(fr); i++) yield { f: 'up', t: 300, face: d.dirTo(fr) };
    yield { f: 'stand', t: 400, fx: 'dots' };
    if (d.has(fr)) d.fadeOut(fr, 1500);
  },
  *ladybug(d) {
    // A ladybird crawls up. It watches nose to the ground; the ladybird climbs onto its head, or flies off.
    yield* d.getTo('stand');
    const side = d.inward() || d.face;
    const lb = d.spawn('ladybug', { x: d.clampProp(d.center() + side * d.rnd(45, 60), 3), alpha: 0, fadeIn: true, life: 50000 });
    d.envMark('ladybug');
    yield { f: 'stand', t: 600, face: side };
    yield { f: 'sniff', t: 700, fx: '?', do: (c) => { lb.tx = c.front(3, 1); } };
    for (let i = 0; i < 16 && d.has(lb) && Math.abs(lb.x - lb.tx) > 1; i++) yield { f: i % 2 ? 'sniffBlink' : 'sniff', t: 500 };
    yield { f: 'sniff', t: 600, fx: 'heart' };
    if (d.chance(0.6)) {
      yield { f: 'sniff', t: 400, do: (c) => { c.remove(lb); c.wear('ladybug', 6000); } }; // it climbs aboard
      yield { f: 'up', t: 900, fx: '!' };
      yield { f: 'blink', t: 300 };
      yield { f: 'up', t: 1000 };
      yield { f: 'up', t: 600, do: (c) => { c.unwear(); c.spawn('ladybug', { x: c.clampProp(c.headX(), 3), y: c.height(), fly: true, vx: c.face * 10, life: 6000 }); } };
      yield { f: 'up', t: 900, fx: 'heart' };
    } else {
      yield { f: 'sniff', t: 300, fx: '!', do: () => { Object.assign(lb, { fly: true, vx: side * 12, y: 1 }); } };
      yield { f: 'up', t: 900, fx: 'dots' };
    }
    yield { f: 'stand', t: 400 };
  },
  *dandelion(d) {
    // A dandelion comes up and goes to seed. A deep breath — or a sneeze — and the seeds float away.
    yield* d.getTo('stand');
    const dl = d.spawn('dandelion', { x: d.front(5, 3), grows: true, life: 60000 });
    d.envMark('dandelion');
    yield { f: 'stand', t: 700 };
    yield { f: 'sniff', t: 500, fx: '?', face: d.dirTo(dl) };
    for (let i = 0; i < 10 && d.has(dl) && dl.frame < 2; i++) yield { f: 'sniffBlink', t: 400 };
    yield* d.walkTo(() => d.reach(dl), 0.8, { max: 30 });
    yield { f: 'sniff', t: 700, fx: 'heart' };
    const sneeze = d.chance(0.35);
    if (sneeze) { yield { f: 'up', t: 300 }; yield { f: 'yawn', t: 300 }; } else { yield { f: 'stand', t: 400 }; yield { f: 'up', t: 500 }; }
    yield { f: sneeze ? 'crouch' : 'sniff', t: 300, fx: 'puff', dx: sneeze ? -2 * d.face : 0, jump: sneeze ? 2 : 0, do: (c) => {
      dl.grows = false; dl.frame = 3; c.expire(dl, 15000);
      for (let i = 0, k = c.rint(2, 3); i < k && c.props.length < 6; i++) c.spawn('seed', { x: c.clampProp(dl.x + c.u, 3), y: 5 + i, vx: c.face * c.rnd(10, 22), vy: c.rnd(2, 3.5), life: 14000 });
    } };
    for (let i = 0; i < 5; i++) yield { f: 'up', t: 500 };
    yield { f: 'stand', t: 400, fx: sneeze ? 'dots' : 'star' };
  },
  *worm(d) {
    // A worm pokes its head out of the ground — here, then there. It pounces each time, a moment too late.
    yield* d.getTo('stand');
    d.envMark('worm');
    const n = d.rint(2, 4);
    for (let k = 0; k < n; k++) {
      const wm = d.spawn('worm', { x: d.clampProp(d.center() + (d.chance(0.5) ? 1 : -1) * d.rnd(30, 60), 5), life: 20000 });
      yield { f: 'stand', t: 300, do: () => { wm.frame = 1; } };
      yield { f: 'up', t: 400, face: d.dirTo(wm), fx: '!', do: () => { wm.frame = 2; } };
      yield* d.walkTo(() => d.reach(wm), 1.8, { max: 20 });
      yield { f: 'crouch', t: 300 };
      yield { f: 'jump', t: 420, jump: 6, dx: d.centreOn(wm) - d.x, do: () => { wm.frame = 0; } }; // gone again
      yield { f: 'sniff', t: 500, do: (c) => c.dirt(2) };
      yield { f: 'sniffBlink', t: 300, fx: '?', do: (c) => { c.remove(wm); c.puffAt(wm.x); } };
    }
    yield { f: 'up', t: 500, fx: d.chance(0.5) ? 'hash' : 'dots' };
    yield { f: 'stand', t: 300 };
  },
  // Four small finds, from the commonest to the rarest: an acorn, a cricket, a feather, a gem.
  *acorn(d) {
    // An acorn drops out of nowhere with a bonk. A sniff, a nudge with the nose to see it roll, after it,
    // and then it digs a little hole and buries it for later.
    yield* d.getTo('stand');
    d.envMark('acorn');
    const ac = d.spawn('acorn', { x: d.clampProp(d.center() + (d.inward() || d.face) * d.rnd(30, 50), 4), y: 26, gravity: true, life: 40000 });
    yield { f: 'stand', t: 700 };
    yield { f: 'up', t: 400, fx: '!', face: d.dirTo(ac) };
    yield* d.walkTo(() => d.reach(ac), 1, { max: 60 });
    yield { f: 'sniff', t: 600, fx: '?' };
    for (let i = 0, n = d.rint(1, 3); i < n && d.has(ac); i++) {
      yield { f: 'sniff', t: 250, do: (c) => { ac.vx = c.face * c.rnd(30, 45); } }; // a nudge, and off it rolls
      yield { f: 'stand', t: 500 };
      yield* d.walkTo(() => d.reach(ac), 1, { max: 40 });
    }
    yield { f: 'sniff', t: 300, do: (c) => c.pickUp(ac) };
    yield { f: 'up', t: 500, fx: 'heart' };
    yield { f: 'sniff', t: 300, do: (c) => c.drop(ac, 0) };
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => { c.dirt(2); if (i === 5) c.remove(ac); } };
    yield { f: 'stand', t: 400, fx: 'dots' };
  },
  *cricket(d) {
    // A cricket hops up and chirps. It listens, creeps in and pounces: the cricket is long gone, chirping
    // somewhere else.
    yield* d.getTo('stand');
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const cr = d.spawn('cricket', { x: d.clampProp(d.center() + side * d.rnd(80, 100), 5), vx: -side * 26, face: -side, tx: d.clampProp(d.center() + side * d.rnd(34, 46), 5), alpha: 0, fadeIn: true, life: 45000 });
    d.envMark('cricket');
    for (let i = 0; i < 20 && d.has(cr) && cr.vx; i++) yield { f: 'stand', t: 300 };
    for (let k = 0, n = d.rint(1, 2); k <= n && d.has(cr); k++) {
      yield { f: 'up', t: 700, face: d.dirTo(cr), fx: 'note' }; // chirp
      yield { f: 'hunch', t: 500 };
      yield { f: 'crouch', t: 300 };
      if (k === n) break;
      yield { f: 'jump', t: 400, jump: 6, dx: d.clampX(d.x + d.dirTo(cr) * 14) - d.x, do: (c) => { if (c.has(cr)) cr.vx = c.dirTo(cr) * 30; } }; // too late: it hops off
      yield { f: 'stand', t: 300, fx: '?' };
      for (let i = 0; i < 6 && d.has(cr) && cr.vx; i++) yield { f: 'stand', t: 300, face: d.dirTo(cr) };
    }
    yield { f: 'stand', t: 300, do: (c) => { if (c.has(cr)) { cr.vx = c.dirTo(cr) * 30; cr.tx = null; } } };
    for (let i = 0; i < 6 && d.has(cr); i++) yield { f: 'up', t: 300, face: d.dirTo(cr) };
    yield { f: 'stand', t: 400, fx: 'dots' };
    if (d.has(cr)) d.fadeOut(cr, 1200);
  },
  *critter(d) {
    // A rustle in the grass and something small darts out: a mouse, a lizard, a bunny. A start, and
    // often a chase, flat out, but it is always just quicker (and quicker still when it is close): it
    // dives into another tuft or is off the strip. A look about, out of breath, and on with its day.
    const homes = d.props.filter((p) => (p.tuft || p.lush) && !p.carried && p.frame >= 1);
    if (!homes.length) return yield* ACTIVITIES.look(d);
    yield* d.getTo('stand');
    d.envMark('critter');
    const home = homes[d.rint(0, homes.length - 1)], kind = d.pick(CRITTERS), dir = Math.sign(d.propCenter(home) - d.center()) || (d.chance(0.5) ? 1 : -1);
    home.wobble = 600;
    const cr = d.spawn(kind, { x: d.propCenter(home) - (PROPS[kind][0][0].length * d.u) / 2, face: dir, home, hide: d.chance(0.5), life: 30000 });
    yield { f: 'stand', t: 500, face: dir };
    yield { f: 'up', t: 350, fx: '!', do: () => { cr.vx = dir * { mouse: 85, lizard: 72, bunny: 78 }[kind]; } };
    if (d.chance(0.6)) {
      yield { f: 'crouch', t: 140 };
      yield* d.walkTo(() => (d.has(cr) ? d.propCenter(cr) - d.dw / 2 : null), 3.2, { max: 70 });
      yield { f: 'stand', t: 300, face: dir };
      yield { f: 'hunch', t: 600, fx: d.pick({ dots: 1, '?': 1, hash: 0.3 }) }; // out of breath
      if (d.chance(0.5)) { yield { f: 'sniff', t: 500 }; yield { f: 'sniffBlink', t: 200 }; } // where did it go?
    } else {
      for (let i = 0; i < 8 && d.has(cr); i++) yield { f: 'up', t: 300, face: d.dirTo(cr) };
      yield { f: 'blink', t: 200, fx: d.chance(0.5) ? '?' : null };
    }
    yield { f: 'stand', t: 300 };
  },
  *feather(d) {
    // A feather drifts down, this way and that. It watches it all the way and it lands on its head;
    // that tickles, a sneeze, and up it goes again.
    yield* d.getTo('stand');
    d.envMark('feather');
    const fe = d.spawn('feather', { x: d.clampProp(d.headX() + d.rnd(-20, 20), 4), y: H_SKY, sway: d.rnd(0, 6), life: 40000 });
    yield { f: 'up', t: 600, fx: '?' };
    for (let i = 0; i < 24 && d.has(fe) && fe.y > d.height() + 1; i++) {
      fe.tx = d.headX() - 2 * d.u;
      yield { f: i % 3 === 2 ? 'blink' : 'up', t: 400, face: d.dirTo(fe) };
    }
    if (d.has(fe)) { d.remove(fe); d.wear('feather', 6000); }
    yield { f: 'stand', t: 800, fx: 'heart' };
    yield { f: 'up', t: 300 };
    yield { f: 'yawn', t: 400 }; // aah…
    yield { f: 'crouch', t: 300, fx: 'puff', dx: -2 * d.face, jump: 2, do: (c) => { c.unwear(); c.spawn('feather', { x: c.clampProp(c.headX() - 2 * c.u, 4), y: c.height(), rise: true, sway: 0, life: 9000 }); } }; // …choo
    for (let i = 0; i < 4; i++) yield { f: 'up', t: 400 };
    yield { f: 'stand', t: 400, fx: 'dots' };
  },
  *gem(d) {
    // Something glints in the sand. It digs it up, holds it up to the light, admires it a long while,
    // and buries it again, for nobody else to find.
    yield* d.getTo('stand');
    d.envMark('gem');
    const x = d.clampProp(d.center() + (d.inward() || d.face) * d.rnd(35, 55), 3);
    const glint = (c) => c.spark(x + 1.5 * c.u, 1, 3);
    yield { f: 'stand', t: 500, do: glint };
    yield { f: 'up', t: 500, fx: '!', face: Math.sign(x - d.center()) || d.face };
    yield { f: 'stand', t: 400, do: glint };
    const gm = d.spawn('gem', { x, frame: 1, life: 40000 });
    yield* d.walkTo(() => d.reach(gm), 0.9, { max: 60 });
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => c.dirt(2) };
    yield { f: 'sniff', t: 300, do: (c) => { gm.frame = 0; c.pickUp(gm); } };
    for (let i = 0; i < 3; i++) yield { f: 'up', t: 600, fx: i === 1 ? 'star' : null, do: (c) => { const m = c.mouthAt(); c.spark(m.x, m.y + 1, 2); } };
    yield { f: 'up', t: 500, fx: 'heart' };
    yield { f: 'sniff', t: 300, do: (c) => c.drop(gm, 0) };
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => { c.dirt(2); if (i === 5) c.remove(gm); } };
    yield { f: 'stand', t: 300 };
    yield { f: 'stand', t: 500, face: -d.face, fx: 'dots' }; // nobody saw
  },

  // -- the theme turning dark or light on its schedule --
  *nightfall(d) {
    // The sun goes down, it waves goodnight, the moon comes up, and it lies chin up to watch the stars come out.
    yield* d.getTo('stand');
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const sun = d.sky('sun', { x: d.clampProp(d.center() + side * d.rnd(60, 100), 7), y: 22, ty: 0, life: 12000 });
    yield { f: 'stand', t: 500, face: side };
    yield { f: 'up', t: 800, fx: '!' };
    for (let i = 0; i < 2; i++) { yield { f: 'armsUp', t: 300 }; yield { f: 'stand', t: 300 }; } // bye, sun
    for (let i = 0; i < 8 && d.has(sun) && sun.y > 2; i++) yield { f: 'up', t: 500 };
    yield { f: 'yawn', t: 700, do: (c) => c.fadeOut(sun, 1200) };
    yield { f: 'blink', t: 200 };
    yield { f: 'stand', t: 500, face: -side, do: (c) => { c.sky('moon', { x: c.clampProp(c.center() - side * c.rnd(50, 90), 5), y: 2, ty: 24, alpha: 0, fadeIn: true, life: 40000 }); } };
    yield { f: 'up', t: 900, fx: 'heart' };
    yield* d.getTo('lie');
    const n = d.rint(5, 8);
    for (let i = 0; i < n; i++) {
      yield { f: 'lieUp', t: d.rnd(800, 1200), do: (c) => c.twinkle(c.rint(1, 3)) };
      if (i === 2) yield { f: 'lieUpHowl', t: 900, fx: 'note' }; // a song for the moon
      else if (d.chance(0.3)) yield { f: 'lieUpBlink', t: 160, fx: d.chance(0.4) ? 'star' : null };
    }
    yield { f: 'lieUpBlink', t: 400 };
    yield { f: 'lie', t: 600, fx: 'z' };
  },
  *daybreak(d) {
    // The moon goes, the sun comes up, and it greets the day: a stretch, a good-morning roar, a hop for joy.
    const moon = d.find('moon');
    if (moon) d.fadeOut(moon, 1500);
    const side = d.inward() || (d.chance(0.5) ? 1 : -1);
    const sun = d.sky('sun', { x: d.clampProp(d.center() + side * d.rnd(60, 100), 7), y: 0, ty: 22, alpha: 0, fadeIn: true, life: 30000 });
    if (postureOf(d.frame) === 'lie') {
      // Woken by the light.
      yield { f: 'lie', t: 900 };
      yield { f: 'lieBreath', t: 700 };
      yield { f: 'lieUpBlink', t: 500 };
      yield { f: 'lieUp', t: 900, face: d.dirTo(sun), fx: '!' };
      yield { f: 'lieUpBlink', t: 200 };
    }
    yield* d.getTo('stand');
    yield { f: 'up', t: 900, face: d.dirTo(sun), fx: '!' };
    yield { f: 'crouch', t: 300 };
    yield { f: 'stretch', t: 1000 };
    yield { f: 'yawn', t: 700 };
    yield { f: 'roar', t: 800, fx: 'note' }; // good morning!
    yield { f: 'up', t: 500 };
    for (let i = 0; i < 2; i++) { yield { f: 'crouch', t: 110 }; yield { f: 'jump', t: 360, jump: 5, fx: i ? 'heart' : 'star' }; }
    yield { f: 'armsUp', t: 600 };
    yield { f: 'stand', t: 400 };
  },

  // -- celebrations and growth --
  *celebrate(d) {
    // Today's goal was just reached.
    yield* d.getTo('stand');
    yield { f: 'up', t: 300, fx: '!' };
    for (let i = 0; i < 2; i++) { yield { f: 'crouch', t: 110 }; yield { f: 'jump', t: 380, jump: 8, fx: i ? 'heart' : 'star' }; }
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'armsUp' : 'walk2', t: 200, fx: i === 2 ? 'note' : null };
    yield { f: 'stand', t: 400 };
  },
  *grow(d) {
    // A writing-streak milestone: it grows a pixel, with a proud stretch.
    yield* d.walkTo(d.zone(d.rnd(0.35, 0.65)), 1);
    yield* d.getTo('stand');
    yield { f: 'up', t: 500, fx: '!' };
    yield { f: 'crouch', t: 300 };
    yield { f: 'stretch', t: 900, fx: 'star', do: (c) => { c.g = c.targetG; c.sparkle(); } };
    yield { f: 'armsUp', t: 600, fx: 'heart' };
    yield { f: 'stand', t: 400 };
  },
  *shrink(d) {
    // The streak ended: back to its first size, no fuss.
    yield* d.getTo('stand');
    yield { f: 'blink', t: 400 };
    yield { f: 'crouch', t: 500, fx: 'dots', do: (c) => { c.g = c.targetG; c.puffAt(c.center()); } };
    yield { f: 'stand', t: 600 };
    yield { f: 'blink', t: 300 };
  },

  // -- special loops, unlocked by the writing streak --
  *skateboard(d) {
    // Rides a tiny skateboard along the desk, with an ollie in the middle.
    yield* d.getTo('stand');
    const dir = d.x < d.zone(0.5) ? 1 : -1;
    const board = d.spawn('skateboard', { x: d.front(7, 1) });
    yield { f: 'stand', t: 300, face: dir, do: (c) => c.puffAt(board.x) };
    yield { f: 'up', t: 500, fx: '!' };
    yield { f: 'crouch', t: 150 };
    yield { f: 'jump', t: 360, jump: 4, lift: [0, 2], dx: d.centreOn(board) - d.x };
    yield { f: 'crouch', t: 150, lift: [2, 2], do: () => { board.ride = true; } };
    const end = d.zone(dir > 0 ? 0.85 : 0.15);
    let ollie = false;
    for (let i = 0; i < 60 && Math.abs(end - d.x) > 3; i++) {
      if (!ollie && Math.abs(d.x - d.zone(0.5)) < 12) {
        ollie = true;
        yield { f: 'crouch', t: 120, lift: [2, 2], dx: 4 * dir };
        yield { f: 'jump', t: 440, lift: [2, 2], jump: 7, dx: 14 * dir, fx: 'star', do: () => { board.ollie = true; } };
        yield { f: 'crouch', t: 120, lift: [2, 2], dx: 3 * dir, do: () => { board.ollie = false; } };
      } else yield { f: 'stand', t: 150, lift: [2, 2], dx: Math.min(7, Math.abs(end - d.x)) * dir };
    }
    yield { f: 'armsUp', t: 400, lift: [2, 2], face: -dir };
    yield { f: 'jump', t: 360, lift: [2, 0], jump: 4, do: () => { board.ride = false; } };
    yield { f: 'crouch', t: 150 };
    yield { f: 'stand', t: 400, fx: 'heart', do: (c) => { c.remove(board); c.puffAt(board.x); } };
  },
  *fireworks(d) {
    // Sets off a few tiny fireworks — and covers its ears.
    yield* d.getTo('stand');
    const n = d.rint(2, 3);
    for (let k = 0; k < n; k++) {
      const dir = d.inward() || d.face;
      const r = d.spawn('rocket', { x: d.clampProp(d.center() + dir * 6 * d.du, 3) });
      yield { f: 'stand', t: 300, face: dir, do: (c) => c.puffAt(r.x) };
      yield { f: 'sniff', t: 400, do: (c) => c.spark(r.x + c.u, 3, 3) };
      yield* d.walkTo(d.clampX(d.x - dir * 30), 2);
      yield { f: 'cower', t: 600, face: dir, fx: '!' };
      yield { f: 'cower', t: 500, do: () => { r.launch = true; } };
      yield { f: 'up', t: 900 };
      yield { f: 'armsUp', t: 700, fx: 'star' };
      yield { f: 'stand', t: 400 };
    }
    yield { f: 'armsUp', t: 500, fx: 'heart' };
    yield { f: 'stand', t: 300 };
  },
  *rainDance(d) {
    // The long one: a rain dance; a cloud answers, a palm tree grows where the rain fell, a rainbow — and a rest in the shade.
    yield* d.walkTo(d.zone(d.rnd(0.35, 0.65)), 1);
    yield* d.getTo('stand');
    for (let i = 0; i < 8; i++) yield { f: i % 2 ? 'armsUp' : 'walk2', t: 230, face: i % 4 === 3 ? -d.face : undefined, fx: i % 3 === 0 ? 'note' : null };
    yield { f: 'crouch', t: 120 };
    yield { f: 'jump', t: 400, jump: 7, fx: '!' };
    const side = d.inward() || d.face;
    const spot = d.clampProp(d.center() + side * 45 - 6.5 * d.u, 13);
    const cl = d.summonCloud(spot + 6.5 * d.u);
    yield { f: 'up', t: 900, face: side };
    for (let i = 0; i < 15 && d.has(cl) && cl.phase === 'enter'; i++) yield { f: 'up', t: 300 };
    yield { f: 'up', t: 1200, do: () => { cl.raining = true; } };
    let tree = d.grownTree();
    yield { f: 'up', t: 1000, fx: '!', do: (c) => { if (!tree) tree = c.spawn('palm', { x: spot, grows: true, life: 120000 }); } };
    for (let i = 0; i < 10 && tree && d.has(tree) && tree.frame < 3; i++) yield { f: 'up', t: 500 };
    yield { f: 'armsUp', t: 800, fx: 'heart', do: (c) => { c.endRain(); c.spawnRainbow(); } };
    if (tree && d.has(tree)) {
      yield* d.walkTo(() => d.under(tree), 1, { max: 40 });
      yield* d.getTo('sit');
      for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitBreath' : 'sitUp', t: 900, fx: i === 2 ? 'heart' : null };
    }
    yield { f: d.sitting() ? 'sit' : 'stand', t: 400 };
  },

  // -- rare surprises --
  *egg(d) {
    yield* d.getTo('stand');
    const x = d.clampProp(d.x + (d.x < d.zone(0.5) ? 1 : -1) * d.rnd(30, 60));
    const egg = d.spawn('egg', { x, y: 20, gravity: true });
    yield { f: 'stand', t: 700 };
    yield { f: 'up', t: 500, fx: '!', face: d.dirTo(egg) };
    yield* d.walkTo(() => d.reach(egg), 0.8, { max: 80 });
    yield { f: 'sniff', t: 700, fx: '?' };
    yield { f: 'sniffBlink', t: 300 };
    yield* d.getTo('sit');
    for (let i = 0; i < 3; i++) { yield { f: 'sit', t: 900 }; yield { f: 'sitUp', t: 300, do: () => { egg.wobble = 600; } }; }
    yield { f: 'sitUp', t: 600, fx: '!', do: () => { egg.frame = 1; egg.wobble = 900; } };
    yield { f: 'sit', t: 900 };
    yield { f: 'sitUp', t: 300, do: (c) => {
      c.remove(egg);
      c.spawn('shell', { x: egg.x, life: 9000 });
      const dir = egg.x > c.zone(0.5) + c.dw / 2 ? -1 : 1; // toddles off towards the middle, then blinks away
      c.spawn('baby', { x: egg.x, vx: 9 * dir, hops: true, face: dir, life: 7000 });
    } };
    yield { f: 'sitUp', t: 800, fx: 'heart' };
    yield* d.getTo('stand');
    for (let i = 0; i < 3; i++) { yield { f: 'armsUp', t: 300 }; yield { f: 'stand', t: 300 }; }
    yield { f: 'stand', t: 800, fx: 'heart' };
  },
  *ufo(d) {
    yield* d.getTo('stand');
    const ufo = d.spawn('ufo', d.arrive({ y: 24, tx: d.center() - 4.5 * d.u }, 9, d.x < d.zone(0.5) ? 1 : -1));
    yield { f: 'stand', t: 1200 };
    yield { f: 'up', t: 800, fx: '!', face: d.dirTo(ufo) };
    yield { f: 'up', t: 600, do: () => { ufo.beam = true; } };
    yield { f: 'armsUp', t: 700, lift: [0, 4] };
    yield { f: 'jump', t: 600, lift: [4, 7], face: -d.face };
    yield { f: 'jump', t: 500, lift: [7, 7], face: -d.face, flip: true };
    yield { f: 'jump', t: 500, lift: [7, 6], face: -d.face };
    yield { f: 'armsUp', t: 600, lift: [6, 2], do: () => { ufo.beam = false; } };
    yield { f: 'jump', t: 200, lift: [2, 0] };
    yield { f: 'fallen', t: 1000, fx: 'star', do: (c) => { ufo.tx = ufo.x + (ufo.x < c.zone(0.5) + c.dw / 2 ? -1 : 1) * 30; ufo.leaving = true; c.expire(ufo, 1600); } };
    yield { f: 'sit', t: 500 };
    yield { f: 'stand', t: 400 };
    yield { f: 'up', t: 900, fx: '?' };
    yield { f: 'stand', t: 600, face: -d.face, fx: 'dots' };
  },

  // -- odd little routines --
  *hiccups(d) {
    yield* d.getTo('stand');
    const n = d.rint(5, 9);
    for (let i = 0; i < n; i++) {
      yield { f: 'stand', t: d.rnd(500, 1400) };
      yield { f: 'jump', t: 180, jump: 2, fx: 'puff' };
      yield { f: 'blink', t: 150 };
    }
    yield { f: 'stand', t: 600, fx: 'dots' };
  },
  *flamingo(d) {
    yield* d.getTo('stand');
    const n = d.rint(3, 6);
    for (let i = 0; i < n; i++) yield { f: 'oneLeg', t: d.rnd(400, 800), ...(d.chance(0.5) ? { dx: d.chance(0.5) ? 1 : -1, jump: 1 } : {}) };
    if (d.chance(0.35)) { yield { f: 'fallen', t: 900, fx: 'star' }; yield { f: 'sit', t: 300 }; }
    else yield { f: 'armsUp', t: 500, fx: 'star' };
    yield { f: 'stand', t: 300 };
  },
  *peekaboo(d) {
    // Creeps off with its head down, as if nobody can see it, freezes when it
    // thinks it's been spotted, then pops up: boo!
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    yield* d.getTo('stand');
    yield { f: 'stand', t: 300, face: dir };
    yield { f: 'sniff', t: 250 };
    for (let i = 0, n = d.rint(5, 9); i < n; i++) {
      yield { f: i % 2 ? 'creep2' : 'creep1', t: 260, dx: 1.5 * dir, face: dir };
      if (d.chance(0.18)) { yield { f: 'sniff', t: d.rnd(500, 900), face: -dir }; yield { f: 'sniff', t: 200, face: dir }; } // freeze, look back
    }
    yield { f: 'crouch', t: 400, face: -dir };
    yield { f: 'crouch', t: d.rnd(400, 900) };
    yield { f: 'jump', t: 380, jump: 6, fx: '!' };
    yield { f: 'armsUp', t: 500, fx: d.chance(0.5) ? 'heart' : 'star' };
    yield { f: 'stand', t: 400 };
  },
  *groom(d) {
    // Sits and tidies itself up: nibbles a claw, has a look at it, a quick scratch, and is satisfied.
    yield* d.getTo('sit');
    yield { f: 'sit', t: d.rnd(300, 500), face: d.inward() || d.face };
    for (let i = 0, n = d.rint(2, 4); i < n; i++) {
      for (let k = 0; k < 3; k++) { yield { f: 'sitChew', t: 150 }; yield { f: 'sit', t: 130 }; }
      yield { f: 'sitUp', t: d.rnd(400, 700) }; // inspects the result
      if (d.chance(0.4)) for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sitScratch1' : 'sitScratch2', t: 110 };
      yield { f: d.chance(0.3) ? 'sitBlink' : 'sit', t: d.rnd(250, 450) };
    }
    yield { f: 'sitBlink', t: 300, fx: d.chance(0.4) ? 'heart' : null };
    yield { f: 'sit', t: 500 };
  },
  *sniffTrail(d) {
    // Picks up a scent: nose to the ground, it follows it in little stretches,
    // stopping to check, and either finds something or loses the trail.
    yield* d.getTo('stand');
    let dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    yield { f: 'sniff', t: 500, face: dir };
    yield { f: 'sniffBlink', t: 200 };
    for (let i = 0, n = d.rint(3, 5); i < n; i++) {
      for (let k = 0, m = d.rint(3, 6); k < m; k++) yield { f: k % 2 ? 'creep2' : 'creep1', t: 200, dx: 1.2 * dir, face: dir };
      yield { f: 'sniff', t: d.rnd(400, 700) };
      if (d.chance(0.25)) { dir = -dir; yield { f: 'stand', t: 300, face: dir, fx: '?' }; } // the trail doubles back
    }
    if (d.chance(0.55)) { yield { f: 'up', t: 300, fx: '!' }; yield { f: 'jump', t: 300, jump: 3 }; yield { f: 'wag', t: 180 }; yield { f: 'stand', t: 180 }; yield { f: 'wag', t: 180 }; }
    else { yield { f: 'stand', t: 700, fx: 'dots' }; yield { f: 'blink', t: 150 }; }
    yield { f: 'stand', t: 400 };
  },
  *hum(d) {
    // Sits and hums a tune only it can hear: the head sways one way and the other in time, the tail
    // taps, a note now and then; it loses the thread, and picks it up again.
    yield* d.getTo('sit');
    const beat = d.rnd(300, 380), bars = d.rint(3, 5);
    for (let b = 0; b < bars; b++) {
      for (let k = 0; k < 4; k++) yield { f: k % 2 ? 'sitTap2' : 'sitUp', t: beat, face: k === 2 ? -d.face : undefined, fx: k === 0 && d.chance(0.6) ? 'note' : null };
      if (b === 1 && d.chance(0.35)) { yield { f: 'sit', t: 700, fx: '?' }; yield { f: 'sitBlink', t: 160 }; } // …how did it go?
    }
    yield { f: 'sitUp', t: 500, fx: d.chance(0.4) ? 'heart' : null };
    yield { f: 'sit', t: 400 };
  },
  *cloudGaze(d) {
    // Flat on its back, feet in the air, finding shapes in the sky: a long look, a thought, a turn
    // of the head; then it rolls back over.
    yield* d.getTo('lie');
    yield { f: 'lieBreath', t: 400 };
    yield { f: 'fallen', t: 500 };
    for (let i = 0, n = d.rint(3, 6); i < n; i++) {
      yield { f: 'fallen', t: d.rnd(900, 1400), fx: d.chance(0.45) ? d.pick({ '?': 1, heart: 1, star: d.night() ? 1.5 : 0.4, note: 0.5 }) : null };
      if (d.chance(0.3)) yield { f: 'fallen', t: 500, face: -d.face }; // (over there: that one looks like a bone)
    }
    yield { f: 'lie', t: 500 };
    yield { f: 'lieUp', t: 600 };
    yield { f: 'lieUpBlink', t: 200 };
  },
  *kickPebble(d) {
    // Finds a pebble and dribbles it along the ground: a nudge, a few steps after it, another nudge;
    // the last one goes too far, and it lets it be.
    yield* d.getTo('stand');
    yield { f: 'sniff', t: 450, fx: '?' };
    const dir = d.inward() || d.face;
    yield { f: 'stand', t: 300, face: dir };
    const peb = d.spawn('pebble', { x: d.front(PROPS.pebble[0][0].length, 1), life: 60000 });
    for (let i = 0, n = d.rint(3, 5); i < n && d.has(peb); i++) {
      yield* d.walkTo(() => d.reach(peb), 1.2, { max: 50 });
      if (!d.has(peb) || Math.abs(d.reach(peb) - d.x) > 4) break;
      yield { f: 'stand', t: 140, face: d.dirTo(peb) };
      const last = i === n - 1;
      yield { f: 'kick', t: 200, do: (c) => { peb.vx = c.face * (last ? c.rnd(60, 80) : c.rnd(18, 28)); peb.vy = last ? c.rnd(10, 16) : 0; peb.gravity = true; } };
      yield { f: 'stand', t: 300 };
    }
    yield* d.watch(peb, 1500);
    yield { f: 'stand', t: 400, fx: d.chance(0.5) ? 'note' : 'dots' };
    if (d.has(peb)) d.expire(peb, 20000);
  },
  *shadowbox(d) {
    yield* d.getTo('stand');
    const n = d.rint(6, 12);
    for (let i = 0; i < n; i++) yield { f: i % 2 ? 'armsUp' : 'stand', t: 140, jump: 1, dx: i % 4 < 2 ? 1.5 : -1.5, fx: i === 4 ? 'star' : null };
    yield { f: 'stand', t: 300, fx: 'drop' };
  },

  // -- five newer neighbours (0.43), each met its own way: snapped at, run from, held on to, climbed, helped --
  *dragonfly(d) {
    // A dragonfly darts in and hovers about its head, here, then there. It snaps at it, a moment too late
    // every time (a hop for the last try); now and then it settles on its head, and it holds quite still,
    // eyes up, until the dragonfly is off again.
    yield* d.getTo('stand');
    d.envMark('dragonfly');
    const df = d.spawn('dragonfly', d.arrive({ y: 18, aim: 'head', life: 40000 }, 7, d.chance(0.5) ? 1 : -1));
    yield { f: 'stand', t: 600 };
    yield { f: 'up', t: 500, face: d.dirTo(df), fx: '!' };
    for (let i = 0; i < 12 && d.has(df) && d.gap(df) > 30; i++) yield { f: 'up', t: 300, face: d.dirTo(df) };
    const n = d.rint(2, 4);
    for (let k = 0; k < n && d.has(df); k++) {
      for (let i = 0, m = d.rint(2, 4); i < m && d.has(df); i++) yield { f: i % 2 ? 'blink' : 'up', t: d.rnd(250, 420), face: d.dirTo(df) };
      if (k < n - 1) yield { f: 'chomp', t: 200, face: d.dirTo(df), do: (c) => { df.dodge = c.now; } }; // snap — too slow
      else { yield { f: 'crouch', t: 120 }; yield { f: 'jump', t: 380, jump: 6, do: (c) => { df.dodge = c.now; } }; }
      yield { f: 'stand', t: 300, fx: k === n - 1 ? 'dots' : null };
    }
    if (d.has(df) && d.chance(0.4)) {
      yield { f: 'stand', t: 400, do: (c) => { c.remove(df); c.wear('dragonfly', 6000); } }; // it lands on its head
      yield { f: 'up', t: 1000, fx: '!' }; // hold still…
      yield { f: 'up', t: 1100 };
      yield { f: 'blink', t: 300 };
      yield { f: 'stand', t: 600, do: (c) => { c.unwear(); c.spawn('dragonfly', { x: c.clampProp(c.headX() - 3.5 * c.u, 7), y: c.height() + 1, aim: 'away', life: 6000 }); } };
      yield { f: 'up', t: 800, fx: 'heart' };
    } else if (d.has(df)) df.aim = 'away';
    yield { f: 'stand', t: 400 };
  },
  *bee(d) {
    // A bee comes buzzing to a flower (or just about the place). It creeps up for a sniff; the bee takes
    // that the wrong way and comes at it. It turns tail and runs, hides its face till the buzzing has gone,
    // and peeks out.
    yield* d.getTo('stand');
    d.envMark('bee');
    const fl = d.bloom();
    const side = fl ? Math.sign(d.propCenter(fl) - d.center()) || 1 : d.inward() || d.face;
    const b = d.spawn('bee', d.arrive({ y: 12, aim: fl ? 'flower' : 'about', at: fl, life: 40000 }, 5, side));
    yield { f: 'stand', t: 500 };
    yield { f: 'up', t: 500, face: d.dirTo(b), fx: '?' };
    for (let i = 0; i < 14 && d.has(b) && d.gap(b) > 60; i++) yield { f: 'up', t: 300, face: d.dirTo(b) };
    if (!d.has(b)) return;
    yield* d.walkTo(() => (d.has(b) ? d.clampX(d.propCenter(b) - d.dw / 2 - d.dirTo(b) * 16) : null), 0.8, { max: 24, creep: true });
    yield { f: 'sniff', t: 500, face: d.dirTo(b) };
    yield { f: 'sniff', t: 300, do: () => { b.aim = 'dino'; } }; // bzz!
    yield { f: 'up', t: 250, fx: '!' };
    const away = -d.dirTo(b);
    yield { f: 'crouch', t: 100, face: away };
    yield* d.walkTo(d.clampX(d.x + away * d.rnd(90, 140)), 3, { max: 60 });
    yield { f: 'cower', t: 900, face: -away, fx: 'dots', do: (c) => { if (c.has(b)) b.aim = 'away'; } }; // hides its face
    yield { f: 'cower', t: 800 };
    yield { f: 'up', t: 500, fx: '?' };
    yield { f: 'blink', t: 200 };
    yield { f: 'stand', t: 400, fx: d.chance(0.4) ? 'hash' : null };
  },
  *kite(d) {
    // Seldom: a breeze gets up and brings a kite tumbling along. It grabs the string; the kite tugs it
    // along a few steps, a gust lifts it right off its feet for a moment, and in the end it lets go and
    // watches the kite sail away (or the string slips, and it sits down hard).
    yield* d.getTo('stand');
    d.envMark('kite');
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1); // the way the breeze blows
    d.wind = { dir, t0: d.now, until: d.now + 25000 };
    const k = d.spawn('kite', d.arrive({ y: 14, dir, come: true, life: 60000 }, 5, -dir));
    yield { f: 'stand', t: 600, face: -dir };
    yield { f: 'up', t: 600, fx: '!' };
    for (let i = 0; i < 20 && d.has(k) && Math.abs(d.propCenter(k) - d.center() - dir * 24) > 6; i++) yield { f: 'up', t: 300, face: d.dirTo(k) };
    if (!d.has(k)) return;
    yield { f: 'crouch', t: 150, face: dir };
    yield { f: 'jump', t: 380, jump: 5, do: () => { k.come = false; k.held = true; } }; // got it
    yield { f: 'up', t: 500, fx: 'heart' };
    for (let i = 0, n = d.rint(5, 8); i < n && d.has(k); i++) yield { f: i % 2 ? 'creep2' : 'creep1', t: 260, dx: dir * 1.4 * d.du, face: dir }; // tugged along
    yield { f: 'armsUp', t: 300, do: () => { k.gust = true; } };
    yield { f: 'armsUp', t: 700, lift: [0, 3], fx: '!' }; // up it goes…
    yield { f: 'armsUp', t: 600, lift: [3, 3] };
    yield { f: 'up', t: 600, lift: [3, 0], do: () => { k.gust = false; } };
    if (d.chance(0.7)) {
      yield { f: 'up', t: 600 };
      yield { f: 'up', t: 300, do: () => { k.held = false; } }; // lets it go
      for (let i = 0; i < 6 && d.has(k); i++) yield { f: 'up', t: 400, face: dir };
      yield { f: 'armsUp', t: 500, fx: 'star' };
    } else {
      yield { f: 'up', t: 200, do: () => { k.held = false; } }; // it slips
      yield { f: 'crouch', t: 150, fx: '!' };
      yield* d.getTo('sit');
      yield { f: 'sitBlink', t: 600, fx: 'star' };
      yield { f: 'sitUp', t: 800, face: dir, fx: 'dots' };
    }
    yield { f: d.sitting() ? 'sit' : 'stand', t: 300 };
  },
  *boulder(d) {
    // Seldom: it scrapes at the sand and a rock comes up, never the same shape twice. Up it climbs, stands
    // tall on top and has a look round — a roar from up there, or a little dance — and jumps down. The rock
    // stays a good while: something to climb again, to hide behind, to pose by.
    yield* d.getTo('stand');
    let rock = d.find('rock');
    if (!rock) {
      d.envMark('boulder');
      const art = rockArt(d.rng), w = art[0].length;
      const x = d.clearSpot(w * d.u, 0.05, 4) ?? d.front(w, 3);
      yield { f: 'sniff', t: 600, fx: '?', face: Math.sign(x + (w * d.u) / 2 - d.center()) || d.face };
      for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => c.dirt(2) };
      yield { f: 'up', t: 600, fx: '!', do: (c) => { rock = c.spawn('rock', { x, art, alpha: 0, fadeIn: true, life: c.rnd(6, 12) * 60000 }); c.puffAt(x + (w * c.u) / 2); } };
      yield { f: 'stand', t: 500 };
    }
    yield* d.walkTo(() => (d.has(rock) ? d.reach(rock) : null), 1, { max: 160 });
    if (!d.has(rock)) return;
    const h = rock.art.length, side = d.dirTo(rock);
    yield { f: 'up', t: 400, face: side };
    yield { f: 'crouch', t: 200 };
    yield { f: 'jump', t: 420, jump: 5, lift: [0, h], dx: d.centreOn(rock) - d.x };
    const top = (o) => ({ lift: [h, h], ...o });
    yield top({ f: 'crouch', t: 150 });
    yield top({ f: 'stand', t: 500 });
    const show = d.pick({ roar: 1.2, look: 1, dance: 0.7 });
    if (show === 'roar') { yield top({ f: 'up', t: 400 }); yield top({ f: 'roar', t: 800, fx: '!' }); yield top({ f: 'stand', t: 400 }); }
    else if (show === 'look') { for (let i = 0; i < 3; i++) yield top({ f: 'up', t: d.rnd(500, 800), face: i % 2 ? side : -side }); yield top({ f: 'blink', t: 200, fx: 'heart' }); }
    else for (let i = 0; i < 6; i++) yield top({ f: i % 2 ? 'armsUp' : 'wag', t: 200, fx: i === 1 ? 'note' : null });
    yield top({ f: 'armsUp', t: 500, fx: 'star' });
    yield top({ f: 'crouch', t: 150 });
    const off = d.clampX(side > 0 ? rock.x + d.propW(rock) + 2 : rock.x - d.dw - 2);
    yield { f: 'jump', t: 420, jump: 4, lift: [h, 0], dx: off - d.x };
    yield { f: 'crouch', t: 120 };
    yield { f: 'stand', t: 400 };
  },
  *beetle(d) {
    // A dung beetle comes by, rolling its ball. It watches nose down, follows it a few steps, and gives the
    // ball a helpful nudge: off it rolls, the beetle scurrying after it. Or it just watches it on its way.
    yield* d.getTo('stand');
    d.envMark('beetle');
    const dir = d.inward() || (d.chance(0.5) ? 1 : -1);
    const bx = d.clampProp(d.center() - dir * d.rnd(70, 90), 4);
    const ball = d.spawn('dung', { x: bx + (dir > 0 ? 4 : -3) * d.u, alpha: 0, fadeIn: true, life: 70000 });
    const bt = d.spawn('beetle', { x: bx, dir, face: dir, speed: 16, ball, alpha: 0, fadeIn: true, life: 70000 });
    yield { f: 'stand', t: 700, face: -dir };
    yield { f: 'sniff', t: 600, fx: '?' };
    for (let i = 0; i < 20 && d.has(bt) && d.gap(bt) > 24 && Math.sign(d.center() - d.propCenter(bt)) === dir; i++) yield { f: i % 3 ? 'sniff' : 'sniffBlink', t: 300 };
    yield { f: 'up', t: 400, fx: 'heart', face: dir };
    for (let i = 0, n = d.rint(4, 7); i < n && d.has(bt); i++) yield { f: i % 2 ? 'creep2' : 'creep1', t: 300, dx: dir * 1.2 * d.du, face: dir }; // alongside it
    if (d.has(ball) && d.chance(0.65)) {
      yield* d.walkTo(() => (d.has(ball) ? d.reach(ball) : null), 1, { max: 30 });
      yield { f: 'sniff', t: 300, face: dir, do: (c) => { if (c.has(ball)) ball.vx = dir * c.rnd(45, 60); } }; // a helping nudge
      yield { f: 'up', t: 400, fx: '!' };
      for (let i = 0; i < 6 && d.has(bt); i++) yield { f: 'up', t: 300, face: d.dirTo(bt) };
      yield { f: 'stand', t: 400, fx: d.chance(0.5) ? 'star' : 'dots' };
    } else {
      for (let i = 0; i < 6 && d.has(bt); i++) yield { f: 'stand', t: 400, face: d.dirTo(bt) };
      yield { f: 'blink', t: 300, fx: 'dots' };
    }
    yield { f: 'stand', t: 300 };
  },

  // -- three newer habits (0.43) --
  *leafPile(d) {
    // Leaves lie about (after a breeze, under a palm): it noses them together one by one into a heap —
    // then a run, a leap, and in it goes, leaves everywhere. A shake, and a happy sit among them.
    yield* d.getTo('stand');
    let leaves = d.groundLeaves();
    if (leaves.length < 2) { // the breeze brought a few down: they drift down around it first
      for (let i = leaves.length; i < 3; i++) d.spawn('leaf', { x: d.clampProp(d.center() + d.rnd(-70, 70), 4), y: d.rnd(14, 24), fall: true, life: 60000 });
      yield { f: 'up', t: 500, fx: '?' };
      for (let i = 0; i < 16 && d.props.some((p) => p.kind === 'leaf' && p.fall); i++) yield { f: 'up', t: 400 };
      leaves = d.groundLeaves();
    }
    const spot = d.clampProp(d.center() + (d.inward() || d.face) * 30, 8);
    for (const lf of leaves.slice(0, 4)) {
      if (!d.has(lf) || Math.abs(lf.x - spot) < 4) continue;
      yield* d.walkTo(() => (d.has(lf) ? d.reach(lf) : null), 1, { max: 120 });
      if (!d.has(lf)) continue;
      const to = Math.sign(spot - lf.x) || 1;
      yield { f: 'sniff', t: 300, face: to, do: (c) => { if (c.has(lf)) { lf.vx = to * Math.min(90, 3 * Math.abs(spot - lf.x)); c.expire(lf, 60000); } } }; // a nudge towards the heap
      yield { f: 'stand', t: 500 };
    }
    let pile = null;
    yield { f: 'stand', t: 300, do: (c) => {
      for (const lf of c.groundLeaves()) if (Math.abs(lf.x - spot) < 24) c.remove(lf);
      pile = c.spawn('pile', { x: spot, life: 40000 });
    } };
    yield { f: 'up', t: 500, face: d.dirTo(pile), fx: 'heart' };
    yield* d.walkTo(d.clampX(d.x - d.dirTo(pile) * 30), 1.2, { max: 30 }); // a run-up
    yield { f: 'stand', t: 300, face: d.dirTo(pile) };
    yield* d.walkTo(() => (d.has(pile) ? d.reach(pile) : null), 2.6, { max: 30 });
    yield { f: 'crouch', t: 120 };
    yield { f: 'jump', t: 420, jump: 7, dx: d.has(pile) ? d.centreOn(pile) - d.x : 0, fx: '!', do: (c) => {
      if (!c.has(pile)) return;
      c.remove(pile);
      for (let i = 0; i < 4; i++) c.spawn('leaf', { x: c.clampProp(spot + c.rnd(-6, 10), 4), y: c.rnd(6, 12), fall: true, vx: c.rnd(-30, 30), life: c.rnd(12000, 20000) });
    } };
    yield { f: 'crouch', t: 150 };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'wag' : 'stand', t: 150 }; // a shake
    yield* d.getTo('sit');
    yield { f: 'sitUp', t: 900, fx: 'heart' };
    yield { f: 'sit', t: 500 };
  },
  *hideSeek(d) {
    // Hide and seek, all by itself: it tiptoes behind something big enough (in its own mind: a grown palm,
    // a cactus, a rock), crouches there, peeks out one side, ducks back, peeks out the other — and out it
    // jumps: boo!
    const spot = d.hideout();
    if (!spot) return yield* ACTIVITIES.peekaboo(d);
    yield* d.getTo('stand');
    yield { f: 'up', t: 400, face: d.dirTo(spot), fx: '?' };
    yield* d.walkTo(() => (d.has(spot) ? d.centreOn(spot) : null), 0.9, { max: 240, creep: true });
    if (!d.has(spot)) return;
    d.hideIn = spot;
    yield { f: 'crouch', t: 700, hide: true };
    for (let i = 0, n = d.rint(2, 3); i < n; i++) {
      const side = i % 2 ? -1 : 1;
      yield { f: 'cower', t: d.rnd(700, 1200), hide: true, fx: i === 0 ? 'dots' : null };
      yield { f: 'creep1', t: 260, dx: side * 2 * d.du, face: side, hide: true }; // a peek out…
      yield { f: 'sniff', t: d.rnd(500, 800), hide: true };
      yield { f: 'creep2', t: 260, dx: -side * 2 * d.du, hide: true }; // …and back
    }
    yield { f: 'crouch', t: d.rnd(400, 900), hide: true };
    yield { f: 'jump', t: 400, jump: 7, dx: (d.inward() || d.face) * 6 * d.du, fx: '!', do: (c) => { c.hideIn = null; } }; // boo!
    yield { f: 'armsUp', t: 500, fx: d.chance(0.5) ? 'heart' : 'star' };
    yield { f: 'stand', t: 400 };
  },
  *tidyUp(d) {
    // Things left lying about (pebbles, a stick, a crumpled page, a ball…): it tidies up, one at a time in
    // its mouth to the end of its home stretch, where each goes into a little hole; then a dust-off, and a
    // look back at the clean ground.
    const items = d.litter();
    if (!items.length) return yield* ACTIVITIES.look(d);
    yield* d.getTo('stand');
    yield { f: 'up', t: 500, fx: 'dots' };
    const side = d.x < d.zone(0.5) ? -1 : 1, dump = d.zone(side < 0 ? 0.04 : 0.96);
    for (const p of items.slice(0, 3)) {
      if (!d.has(p) || p.carried) continue;
      yield* d.walkTo(() => (d.has(p) ? d.reach(p) : null), 1.1, { max: 240 });
      if (!d.has(p)) continue;
      yield { f: 'sniff', t: 300, face: d.dirTo(p), do: (c) => c.pickUp(p) };
      yield { f: 'up', t: 300 };
      yield* d.walkTo(dump, 1.1, { max: 300 });
      yield { f: 'stand', t: 200, face: side };
      yield { f: 'sniff', t: 300, do: (c) => c.drop(p, 0) };
      for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 150, do: (c) => { c.dirt(1); if (i === 3) c.remove(p); } };
    }
    yield { f: 'stand', t: 300, face: -side };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'wag' : 'stand', t: 150 }; // a dust-off
    yield { f: 'up', t: 600, fx: 'heart' };
  },
};

// Activities that start something of their own in the environment.
export const ENV_ACTIVITIES = new Set(['visitPlant', 'palmTree', 'flower', 'mushroom', 'snail', 'fireflies', 'rainDance', 'balloon', 'paperPlane', 'frog', 'ladybug', 'dandelion', 'worm', 'acorn', 'cricket', 'feather', 'gem', 'stick', 'critter', 'dragonfly', 'bee', 'kite', 'boulder', 'beetle']);
// Activities in the middle of which nothing else should happen in the environment.
export const ABSORBED = new Set([...ENV_ACTIVITIES, 'cornerBite', 'tightrope', 'plantSeed', 'egg', 'ufo', 'skateboard', 'fireworks', 'grow', 'shrink', 'celebrate', 'zoomies', 'nightfall', 'daybreak']);
// The streak's special loops, in the order they are unlocked.
export const SPECIALS = ['skateboard', 'fireworks', 'rainDance'];

// ---- reactions ---------------------------------------------------------------------------------
//
// cat: subtle | normal | big | absurd | none | context | escalate | asleep | env.  w: base weight.
// ctx(k, d): for a reaction that only makes sense in some situations, how
// fitting it is in the one the click came in (k = d.context() at the click;
// 0 = not at all). mood: extra weight per mood. cool: minimum ms between two
// uses (rare jokes stay rare). delay: [min, max] ms before it happens.
// asleep: usable on a sleeping dinosaur; wakes: false keeps it asleep.
// stay: don't get up first (it reacts in its current posture; when lying, only
// with asleep or lying: true).
// env reactions are never chosen for a click: the environment picks them.

const DANCING = new Set(['dance', 'sing', 'celebrate', 'rainDance']);
export const QUIET = new Set(['writeAlong', 'readScript', 'stargaze', 'watchWriter', 'coffeeBreak', 'yoga', 'treeShade', 'daydream']);
const sitOr = (d, sitting, standing) => (d.sitting() ? sitting : standing);

export const REACTIONS = {
  // subtle — an acknowledgement
  ack: { cat: 'subtle', w: 1.2, stay: true, *fn(d) { yield { f: sitOr(d, 'sitBlink', 'blink'), t: 160, face: d.towardCursor() }; yield { f: sitOr(d, 'sit', 'stand'), t: 400 }; } },
  lookUp: { cat: 'subtle', w: 1, *fn(d) { yield { f: 'up', t: 700, face: d.towardCursor() }; yield { f: 'blink', t: 150 }; } },
  wave: { cat: 'subtle', w: 1, *fn(d) { yield { f: 'stand', t: 120, face: d.towardCursor() }; for (let i = 0; i < 2; i++) { yield { f: 'armsUp', t: 220 }; yield { f: 'stand', t: 180 }; } } },
  tilt: { cat: 'subtle', w: 0.9, stay: true, *fn(d) { yield { f: sitOr(d, 'sitUp', 'up'), t: 600, fx: '?' }; yield { f: sitOr(d, 'sit', 'stand'), t: 300 }; } },
  // A look round at you, whatever it is doing: up from lying, up from sitting, up on its feet.
  glance: { cat: 'subtle', w: 1, stay: true, lying: true, ctx: (k) => (k.posture === 'stand' ? 0.6 : 2.2), *fn(d) {
    const face = d.towardCursor(), pose = postureOf(d.frame), fx = d.chance(0.25) ? 'heart' : null;
    if (pose === 'lie') { yield { f: 'lieUp', t: 700, face, fx }; yield { f: 'lieUpBlink', t: 220 }; yield { f: 'lieUp', t: 500 }; yield { f: 'lie', t: 300 }; }
    else if (pose === 'sit') { yield { f: 'sitUp', t: 700, face, fx }; yield { f: 'sitBlink', t: 220 }; yield { f: 'sitUp', t: 400 }; }
    else { yield { f: 'up', t: 600, face, fx }; yield { f: 'blink', t: 160 }; }
  } },
  nod: { cat: 'subtle', w: 0.8, *fn() { for (let i = 0; i < 2; i++) { yield { f: 'sniff', t: 160 }; yield { f: 'stand', t: 180 }; } } },
  wagHappy: { cat: 'subtle', w: 0.9, mood: { playful: 1.5 }, *fn(d) { yield { f: 'stand', t: 150, face: d.towardCursor() }; for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'wag' : 'stand', t: 160, fx: i === 2 ? 'heart' : null }; } },
  scratchHead: { cat: 'subtle', w: 0.7, stay: true, mood: { curious: 1.5 }, *fn(d) {
    yield* d.getTo('sit');
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sitScratch1' : 'sitScratch2', t: 130, fx: i === 0 ? '?' : null };
    yield { f: 'sitBlink', t: 300 };
  } },
  doubleTake: { cat: 'subtle', w: 0.8, stay: true, *fn(d) {
    yield { f: sitOr(d, 'sit', 'stand'), t: 700 }; // didn't notice… wait, what?
    yield { f: sitOr(d, 'sitUp', 'up'), t: 120, face: d.towardCursor(), fx: '!' };
    yield { f: sitOr(d, 'sitBlink', 'blink'), t: 160 };
    yield { f: sitOr(d, 'sitUp', 'up'), t: 500 };
  } },
  yawnBored: { cat: 'subtle', w: 0.6, stay: true, mood: { sleepy: 3, grumpy: 1.5 }, *fn(d) {
    yield { f: sitOr(d, 'sitChew', 'yawn'), t: 700 };
    yield { f: sitOr(d, 'sitBlink', 'blink'), t: 400, fx: 'dots' };
    yield { f: sitOr(d, 'sit', 'stand'), t: 300, face: -d.towardCursor() };
  } },
  smile: { cat: 'subtle', w: 0.8, stay: true, *fn(d) { yield { f: sitOr(d, 'sitBlink', 'blink'), t: 500, face: d.towardCursor(), fx: 'heart' }; yield { f: sitOr(d, 'sitUp', 'up'), t: 400 }; } },
  peek: { cat: 'subtle', w: 0.7, *fn(d) { yield { f: 'sniff', t: 400, face: d.towardCursor() }; yield { f: 'sniffBlink', t: 200 }; yield { f: 'up', t: 500, fx: '?' }; yield { f: 'stand', t: 200 }; } },
  // normal
  achoo: { cat: 'normal', w: 0.6, *fn(d) { yield { f: 'up', t: 250, face: d.towardCursor() }; yield { f: 'yawn', t: 250 }; yield { f: 'yawn', t: 200 }; yield { f: 'crouch', t: 160, jump: 2, dx: -2 * d.face, fx: 'puff' }; yield { f: 'blink', t: 300, fx: '?' }; } },
  startle: { cat: 'normal', w: 1, lively: true, asleep: true, *fn() { yield { f: 'crouch', t: 80 }; yield { f: 'jump', t: 420, jump: 8, fx: '!' }; yield { f: 'crouch', t: 120 }; yield { f: 'stand', t: 300 }; yield { f: 'blink', t: 150 }; } },
  love: { cat: 'normal', w: 1, lively: true, *fn(d) { yield { f: 'crouch', t: 100, face: d.towardCursor() }; yield { f: 'jump', t: 360, jump: 4, fx: 'heart' }; yield { f: 'stand', t: 400 }; } },
  spin: { cat: 'normal', w: 0.9, *fn(d) { for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 110, face: -d.face }; yield { f: 'stand', t: 500, fx: 'star' }; } },
  confused: { cat: 'normal', w: 0.9, asleep: true, *fn(d) { yield { f: 'stand', t: 300, fx: '?' }; yield { f: 'stand', t: 300, face: -d.face }; yield { f: 'stand', t: 300, face: -d.face }; yield { f: 'blink', t: 150 }; } },
  roarBack: { cat: 'normal', w: 0.8, *fn(d) { yield { f: 'up', t: 200, face: d.towardCursor() }; yield { f: 'roar', t: 600, fx: '!' }; yield { f: 'roar', t: 300 }; yield { f: 'stand', t: 300 }; } },
  boogie: { cat: 'normal', w: 0.8, *fn() { for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'armsUp' : 'walk2', t: 180, fx: i === 0 ? 'note' : null }; yield { f: 'stand', t: 250 }; } },
  hopAway: { cat: 'normal', w: 0.8, lively: true, *fn(d) { const dir = -d.towardCursor(); yield { f: 'crouch', t: 90, face: dir }; yield { f: 'jump', t: 380, jump: 6, dx: 10 * dir, fx: '!' }; yield { f: 'stand', t: 300, face: -dir }; } },
  giggle: { cat: 'normal', w: 0.8, *fn() { for (let i = 0; i < 3; i++) { yield { f: 'crouch', t: 120 }; yield { f: 'stand', t: 120, fx: i === 1 ? 'note' : null }; } yield { f: 'blink', t: 200 }; } },
  shy: { cat: 'normal', w: 0.6, *fn(d) { yield { f: 'stand', t: 200, face: -d.towardCursor() }; yield { f: 'sniffBlink', t: 900, fx: 'heart' }; yield { f: 'stand', t: 300, face: d.towardCursor() }; } },
  pounceCursor: { cat: 'normal', w: 0.7, lively: true, mood: { playful: 2 }, *fn(d) {
    const dir = d.towardCursor();
    yield { f: 'crouch', t: 300, face: dir };
    for (let i = 0; i < 4; i++) yield { f: 'crouch', t: 110, dx: i % 2 ? 1 : -1 };
    yield { f: 'jump', t: 420, jump: 6, dx: 14 * dir };
    yield { f: 'sniff', t: 400, fx: '?' };
    yield { f: 'stand', t: 300 };
  } },
  highFive: { cat: 'normal', w: 0.7, lively: true, *fn(d) { yield { f: 'crouch', t: 120, face: d.towardCursor() }; yield { f: 'armsUp', t: 400, jump: 9, fx: 'star' }; yield { f: 'crouch', t: 150 }; yield { f: 'stand', t: 300 }; } },
  cower: { cat: 'normal', w: 0.6, mood: { sleepy: 1.3 }, *fn() {
    yield { f: 'cower', t: 200, fx: '!' };
    for (let i = 0; i < 4; i++) yield { f: 'cower', t: 100, dx: i % 2 ? 1 : -1 };
    yield { f: 'cower', t: 600 };
    yield { f: 'up', t: 400, fx: '?' }; // peeks
    yield { f: 'stand', t: 300 };
  } },
  sulk: { cat: 'normal', w: 0.5, mood: { grumpy: 4, sleepy: 1.5 }, *fn(d) {
    const away = -d.towardCursor();
    yield { f: 'stand', t: 200, face: away, fx: 'hash' };
    yield* d.getTo('sit');
    yield { f: 'sit', t: 900, fx: 'dots' };
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'sitUp', t: 400, face: -away }; // a glance back
    yield { f: 'sit', t: 600, face: away };
  } },
  puffUp: { cat: 'normal', w: 0.6, mood: { grumpy: 2 }, *fn(d) { yield { f: 'crouch', t: 150, face: d.towardCursor() }; yield { f: 'stretch', t: 700, fx: '!' }; yield { f: 'roar', t: 400 }; yield { f: 'stand', t: 300 }; } },
  curiousFollow: { cat: 'normal', w: 0.6, cool: 20000, mood: { curious: 3 }, *fn(d) {
    // Goes to see what was over there, sniffs about, looks back at you.
    const dir = d.towardCursor();
    yield { f: 'up', t: 300, face: dir, fx: '?' };
    yield* d.walkTo(d.clampX(d.x + dir * d.rnd(30, 50)), 1.6);
    yield { f: 'sniff', t: 500 };
    yield { f: 'sniffBlink', t: 200 };
    yield { f: 'sniff', t: 400, do: (c) => c.dirt(1) };
    yield { f: 'up', t: 600, face: -dir, fx: d.chance(0.5) ? 'heart' : '?' };
  } },
  // big — exaggerated
  faint: { cat: 'big', w: 0.8, *fn() { yield { f: 'up', t: 250 }; yield { f: 'armsUp', t: 250, fx: '!' }; yield { f: 'fallen', t: 1400 }; yield { f: 'fallen', t: 500, fx: 'star' }; yield { f: 'sit', t: 350 }; yield { f: 'stand', t: 300 }; } },
  flatten: { cat: 'big', w: 0.7, *fn() { yield { f: 'crouch', t: 120 }; yield { f: 'lie', t: 900 }; yield { f: 'lie', t: 400, fx: '?' }; yield { f: 'sit', t: 250 }; yield { f: 'stand', t: 250 }; } },
  backflip: { cat: 'big', w: 0.7, lively: true, cool: 30000, *fn() {
    yield { f: 'crouch', t: 140 };
    yield { f: 'jump', t: 200, lift: [0, 7] };
    yield { f: 'jump', t: 170, lift: [7, 9], flip: true };
    yield { f: 'jump', t: 170, lift: [9, 6], flip: true };
    yield { f: 'jump', t: 200, lift: [6, 0] };
    yield { f: 'crouch', t: 150 };
    yield { f: 'armsUp', t: 500, fx: 'star' };
    yield { f: 'stand', t: 250 };
  } },
  bigJump: { cat: 'big', w: 0.7, lively: true, *fn() { yield { f: 'crouch', t: 200 }; yield { f: 'jump', t: 600, jump: 13, fx: '!' }; yield { f: 'crouch', t: 160 }; yield { f: 'stand', t: 300, fx: 'star' }; } },
  runAway: { cat: 'big', w: 0.5, cool: 60000, *fn(d) {
    // Bolts off towards the roomier side, sulks with its back turned, then peeks round.
    const dir = d.x < d.zone(0.5) ? 1 : -1;
    const start = d.x;
    yield { f: 'stand', t: 150, face: dir, fx: '!' };
    yield* d.walkTo(d.x + dir * Math.min(140, d.maxX * 0.45), 3);
    yield* d.getTo('sit');
    yield { f: 'sit', t: d.rnd(600, 1000), fx: 'dots' };
    yield { f: 'sitUp', t: 500, face: -dir, fx: '?' };
    yield { f: 'sitBlink', t: 200 };
    yield* d.walkTo(start, 2.2);
  } },
  zoomAround: { cat: 'big', w: 0.6, mood: { playful: 2.5 }, *fn(d) {
    const start = d.x, dir = d.inward() || d.towardCursor();
    yield { f: 'crouch', t: 150, face: dir, fx: '!' };
    yield* d.walkTo(d.clampX(d.x + dir * 60), 3);
    yield { f: 'crouch', t: 120, do: (c) => c.dirt(3) };
    yield* d.walkTo(start, 3);
    yield { f: 'crouch', t: 120, do: (c) => c.dirt(2) };
    yield { f: 'armsUp', t: 400, fx: 'star', face: d.towardCursor() };
  } },
  cartwheel: { cat: 'big', w: 0.5, lively: true, cool: 30000, *fn(d) {
    const dir = d.inward() || -d.towardCursor();
    yield { f: 'stand', t: 150, face: dir };
    for (let i = 0; i < 2; i++) {
      yield { f: 'armsUp', t: 160, lift: [0, 3], dx: 4 * dir };
      yield { f: 'stand', t: 160, lift: [3, 3], dx: 4 * dir, flip: true };
      yield { f: 'armsUp', t: 160, lift: [3, 0], dx: 4 * dir };
    }
    yield { f: 'armsUp', t: 500, fx: 'star', face: -dir };
    yield { f: 'stand', t: 250 };
  } },
  showOff: { cat: 'big', w: 0.5, lively: true, cool: 45000, mood: { playful: 2, silly: 2 }, *fn(d) {
    // A whole routine, just for you.
    yield { f: 'up', t: 300, face: d.towardCursor(), fx: '!' };
    yield { f: 'crouch', t: 110 };
    yield { f: 'jump', t: 360, jump: 6 };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 120, face: -d.face };
    yield { f: 'crouch', t: 140 };
    yield { f: 'jump', t: 200, lift: [0, 6] };
    yield { f: 'jump', t: 200, lift: [6, 6], flip: true };
    yield { f: 'jump', t: 200, lift: [6, 0] };
    yield { f: 'armsUp', t: 500, fx: 'star', face: d.towardCursor() };
    yield { f: 'sniff', t: 500 }; // a bow
    yield { f: 'stand', t: 300, fx: 'heart' };
  } },
  // absurd — completely unexpected
  partyHat: { cat: 'absurd', w: 0.6, lively: true, cool: 120000, *fn() { yield { f: 'crouch', t: 150, do: (c) => c.wear('party', 45000) }; yield { f: 'jump', t: 380, jump: 5, fx: 'star' }; yield { f: 'armsUp', t: 400, fx: 'note' }; yield { f: 'stand', t: 300 }; } },
  statue: { cat: 'absurd', w: 0.6, cool: 40000, *fn() { yield { f: 'stand', t: 1300 }; yield { f: 'stand', t: 1200, fx: 'dots' }; yield { f: 'blink', t: 250 }; yield { f: 'stand', t: 300, fx: 'heart' }; } },
  playDead: { cat: 'absurd', w: 0.6, cool: 40000, *fn() { yield { f: 'armsUp', t: 250, fx: '!' }; yield { f: 'fallen', t: 1500 }; yield { f: 'fallen', t: 800, fx: 'dots' }; yield { f: 'sitBlink', t: 300 }; yield { f: 'lie', t: 400 }; yield { f: 'sit', t: 300 }; yield { f: 'stand', t: 300, fx: '?' }; } },
  pretendSleep: { cat: 'absurd', w: 0.5, cool: 40000, *fn(d) { yield* d.getTo('lie'); for (let i = 0; i < 3; i++) { yield { f: 'lie', t: 450, fx: i === 0 ? 'z' : null }; yield { f: 'lieBreath', t: 450 }; } yield { f: 'sitBlink', t: 250, fx: '!' }; yield* d.getTo('stand'); } },
  bow: { cat: 'absurd', w: 0.5, *fn(d) { yield { f: 'stand', t: 150, face: d.towardCursor() }; yield { f: 'sniff', t: 700 }; yield { f: 'sniffBlink', t: 300 }; yield { f: 'armsUp', t: 400, fx: 'star' }; yield { f: 'stand', t: 200 }; } },
  sneezeLeaf: { cat: 'absurd', w: 0.5, cool: 30000, *fn(d) { yield { f: 'up', t: 300 }; yield { f: 'yawn', t: 300 }; yield { f: 'crouch', t: 160, jump: 2, dx: -2 * d.face, fx: 'puff', do: (c) => c.spawn('leaf', { x: c.clampProp(c.center() + c.face * 6 * c.du), y: 9, fall: true, life: 12000 }) }; yield { f: 'stand', t: 600, fx: '?' }; } },
  gift: { cat: 'absurd', w: 0.5, cool: 60000, *fn(d) {
    // Brings you something: a prop that's lying about, or one dug up on the spot.
    let p = d.restingProp();
    if (p) { yield* d.walkTo(() => d.reach(p), 2, { max: 40 }); if (!d.has(p)) return; yield { f: 'sniff', t: 200, do: (c) => c.pickUp(p) }; }
    else { yield { f: 'sniff', t: 300 }; for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'sniff' : 'crouch', t: 130, do: (c) => c.dirt(2) }; yield { f: 'sniff', t: 200, do: (c) => { p = c.spawn('bone', { carried: true }); } }; }
    yield { f: 'up', t: 300 };
    yield* d.walkTo(d.clampX(d.cursorX() - d.dw / 2), 2, { max: 40 });
    yield { f: 'sniff', t: 250, do: (c) => { c.drop(p, 0); c.expire(p, 30000); } };
    yield { f: 'up', t: 600, face: d.towardCursor(), fx: 'heart' };
  } },
  // none — as if nothing happened (sometimes noticed a moment later)
  nothing: { cat: 'none', w: 1, stay: true, *fn() {} },
  noticeLater: { cat: 'none', w: 0.8, stay: true, delay: [1500, 3800], *fn(d) { yield { f: sitOr(d, 'sitUp', 'up'), t: 600, face: d.towardCursor(), fx: '?' }; yield { f: sitOr(d, 'sit', 'stand'), t: 300 }; } },

  // context — only where they fit what it was doing
  stopInTracks: { cat: 'context', w: 1, ctx: (k) => (k.moving ? 5 : 0), *fn(d) {
    // Freezes mid-stride, looks at you, and carries on.
    yield { f: 'walk1', t: 600, face: d.towardCursor(), still: true };
    yield { f: 'up', t: 500, fx: '?' };
    yield { f: 'blink', t: 150 };
    yield { f: 'stand', t: 200, face: -d.face };
  } },
  skip: { cat: 'context', w: 1, lively: true, ctx: (k) => (k.moving ? 3 : 0), *fn(d) {
    const dir = d.face;
    for (let i = 0; i < 2; i++) { yield { f: 'crouch', t: 100 }; yield { f: 'jump', t: 300, jump: 4, dx: 6 * dir, fx: i ? 'note' : null }; }
    yield { f: 'stand', t: 250 };
  } },
  tripUp: { cat: 'context', w: 1, ctx: (k) => (k.moving ? 2 : 0), *fn(d) {
    yield { f: 'walk2', t: 120, dx: 2 * d.face, fx: '!' };
    yield { f: 'fallen', t: 900, fx: 'star' };
    yield { f: 'sit', t: 400 };
    yield { f: 'stand', t: 300, fx: 'dots' };
  } },
  guardBone: { cat: 'context', w: 1, ctx: (k) => (k.carrying === 'bone' ? 5 : k.near.bone ? 2 : 0), mood: { grumpy: 2 }, *fn(d) {
    // Mine.
    const away = -d.towardCursor();
    yield { f: 'cower', t: 200, face: away, fx: 'hash' };
    yield { f: 'cower', t: 900 };
    yield { f: 'up', t: 300, face: -away };
    yield { f: 'cower', t: 600, face: away, fx: 'dots' };
  } },
  shareSnack: { cat: 'context', w: 1, ctx: (k) => (k.carrying === 'bone' ? 3 : 0), *fn(d) {
    // Holds the bone out to you… and thinks better of it.
    yield { f: 'up', t: 600, face: d.towardCursor(), fx: 'heart' };
    yield { f: 'armsUp', t: 500 };
    yield { f: 'up', t: 400, fx: '?' };
    yield { f: 'stand', t: 400, face: -d.towardCursor(), fx: 'dots' };
  } },
  kickToYou: { cat: 'context', w: 1, ctx: (k) => (k.near.ball || k.near.coconut || k.activity === 'fetch' ? 4 : 0), *fn(d) {
    const ball = d.find('ball') || d.find('coconut');
    if (!ball) { yield { f: 'kick', t: 220 }; yield { f: 'stand', t: 300, fx: '?' }; return; }
    yield* d.walkTo(() => d.reach(ball), 1.5, { max: 30 });
    yield { f: 'stand', t: 150, face: d.dirTo(ball) };
    yield { f: 'kick', t: 220, do: (c) => c.kick(ball, c.towardCursor(), 0.7) };
    yield { f: 'up', t: 500, fx: 'star', face: d.towardCursor() };
  } },
  headBall: { cat: 'context', w: 1, ctx: (k) => (k.near.ball ? 3 : k.activity === 'juggle' ? 3 : 0), *fn(d) {
    const ball = d.find('ball');
    if (!ball) { yield { f: 'up', t: 400, fx: '?' }; return; }
    yield* d.walkTo(() => d.reach(ball), 1.5, { max: 30 });
    yield { f: 'sniff', t: 250, do: () => { ball.balance = true; ball.carried = false; } };
    for (let i = 0; i < 4; i++) yield { f: 'up', t: 260 };
    yield { f: 'kick', t: 220, do: (c) => { ball.balance = false; ball.y = 10; c.kick(ball, c.towardCursor(), 0.6); } };
    yield { f: 'armsUp', t: 400, fx: 'star' };
  } },
  carriageReturn: { cat: 'context', w: 1, stay: true, ctx: (k) => (k.activity === 'writeAlong' && k.posture === 'sit' ? 5 : 0), *fn(d) {
    // Ding!
    const tw = d.find('typewriter');
    yield* d.getTo('sit');
    yield { f: 'sitUp', t: 250, fx: '!' };
    yield { f: 'sitTap2', t: 160, do: () => { if (tw) tw.wobble = 400; } };
    yield { f: 'sitUp', t: 500, fx: 'note' };
    yield { f: 'sit', t: 250 };
  } },
  showPage: { cat: 'context', w: 1, stay: true, ctx: (k) => ((k.activity === 'writeAlong' || k.activity === 'readScript') && k.posture === 'sit' ? 4 : 0), *fn(d) {
    // Holds up its page for you to see.
    let pg = d.props.find((p) => p.kind === 'page' && p.carried), own = false;
    yield* d.getTo('sit');
    yield { f: 'sitBlink', t: 200, face: d.towardCursor(), do: (c) => { if (!pg) { pg = c.spawn('page', { carried: true }); own = true; } } };
    yield { f: 'sitUp', t: 900, fx: '!' };
    yield { f: 'sitUp', t: 600, fx: 'heart' };
    yield { f: 'sit', t: 300, do: (c) => { if (own) { c.remove(pg); c.puffAt(c.nose()); } } };
  } },
  shush: { cat: 'context', w: 1, stay: true, ctx: (k) => (QUIET.has(k.activity) ? 3 : 0), *fn(d) {
    const was = d.face;
    yield { f: sitOr(d, 'sitBlink', 'blink'), t: 700, face: d.towardCursor(), fx: 'dots' };
    yield { f: sitOr(d, 'sit', 'stand'), t: 300, face: was };
  } },
  dancePartner: { cat: 'context', w: 1, ctx: (k) => (DANCING.has(k.activity) || k.reaction === 'boogie' ? 5 : 0), *fn(d) {
    yield { f: 'stand', t: 150, face: d.towardCursor(), fx: 'heart' };
    for (let i = 0; i < 6; i++) yield { f: i % 3 === 2 ? 'armsUp' : i % 2 ? 'walk1' : 'walk2', t: 200, fx: i === 3 ? 'note' : null };
    yield { f: 'sniff', t: 500 };
    yield { f: 'stand', t: 300 };
  } },
  twirl: { cat: 'context', w: 1, ctx: (k) => (DANCING.has(k.activity) ? 3 : 0), *fn(d) {
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'armsUp' : 'stand', t: 140, lift: i === 0 ? [0, 2] : i === 3 ? [2, 0] : [2, 2], face: -d.face };
    yield { f: 'armsUp', t: 400, fx: 'star' };
  } },
  pointUp: { cat: 'context', w: 1, stay: true, ctx: (k) => (k.night || k.activity === 'stargaze' || k.activity === 'howl' ? 4 : 0), *fn(d) {
    // Look — up there!
    yield { f: sitOr(d, 'sitUp', 'up'), t: 600, face: d.towardCursor(), fx: '!' };
    yield { f: sitOr(d, 'sitUp', 'up'), t: 600, face: -d.face, fx: 'star' };
    yield { f: sitOr(d, 'sitBlink', 'blink'), t: 200 };
  } },
  treeHide: { cat: 'context', w: 1, lively: true, ctx: (k) => (k.tree ? 4 : 0), *fn(d) {
    // Hides behind the (very thin) trunk. Nobody can see it there.
    const tree = d.grownTree();
    if (!tree) { yield { f: 'cower', t: 800, fx: 'dots' }; return; }
    yield* d.walkTo(() => d.under(tree), 2.6, { max: 30 });
    yield { f: 'cower', t: 900, fx: 'dots', face: d.towardCursor() };
    yield { f: 'cower', t: 600, face: -d.face };
    yield { f: 'crouch', t: 100 };
    yield { f: 'jump', t: 360, jump: 6, fx: '!', face: d.towardCursor() };
    yield { f: 'armsUp', t: 400, fx: 'heart' };
  } },
  bumpTree: { cat: 'context', w: 1, lively: true, ctx: (k) => (k.tree ? 3 : 0), *fn(d) {
    // Jumps in surprise, straight into the palm; a frond lands on its head.
    const tree = d.grownTree();
    yield { f: 'crouch', t: 80 };
    yield { f: 'jump', t: 400, jump: 7, fx: '!', do: () => { if (tree) tree.wobble = 500; } };
    yield { f: 'crouch', t: 150, do: (c) => c.wear('leaf', 8000) };
    yield { f: 'stand', t: 500, fx: 'star' };
    yield { f: 'up', t: 400, fx: '?' };
  } },
  splash: { cat: 'context', w: 1, lively: true, ctx: (k) => (k.near.puddle ? 4 : k.raining ? 3 : 0), *fn(d) {
    yield { f: 'crouch', t: 120, face: d.towardCursor() };
    yield { f: 'jump', t: 360, jump: 5 };
    yield { f: 'crouch', t: 150, do: (c) => c.splashAt(c.center(), 7, c.towardCursor()) };
    yield { f: 'armsUp', t: 400, fx: 'note' };
  } },
  shakeDry: { cat: 'context', w: 1, ctx: (k) => (k.raining || k.wet ? 4 : 0), *fn(d) {
    yield { f: 'stand', t: 150, face: d.towardCursor() };
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'hunch' : 'stand', t: 90, jump: 1, dx: i % 2 ? 1 : -1, do: (c) => c.splashAt(c.center(), 2) };
    yield { f: 'stand', t: 400, fx: 'dots' };
  } },
  tipHat: { cat: 'context', w: 1, ctx: (k) => (k.hat === 'party' || k.hat === 'leaf' || k.hat === 'umbrella' ? 4 : 0), *fn(d) {
    yield { f: 'stand', t: 150, face: d.towardCursor() };
    yield { f: 'sniff', t: 600, hatUp: true };
    yield { f: 'stand', t: 400, fx: 'star' };
  } },
  birdShoo: { cat: 'context', w: 1, stay: true, ctx: (k) => (k.hat === 'bird' ? 6 : 0), *fn(d) {
    yield { f: sitOr(d, 'sitUp', 'up'), t: 200, fx: '!', do: (c) => c.birdOff() };
    yield { f: sitOr(d, 'sitUp', 'up'), t: 600, fx: '?' };
    yield { f: sitOr(d, 'sitBlink', 'blink'), t: 200 };
  } },
  offerFlower: { cat: 'context', w: 1, ctx: (k) => (k.near.flower ? 4 : 0), *fn(d) {
    const fl = d.find('flower');
    if (!fl) { yield { f: 'sniff', t: 400, fx: '?' }; return; }
    yield* d.walkTo(() => d.reach(fl), 1.5, { max: 30 });
    yield { f: 'chomp', t: 250, do: (c) => { fl.grows = false; fl.frame = 3; c.pickUp(fl); } };
    yield { f: 'up', t: 900, face: d.towardCursor(), fx: 'heart' };
    yield { f: 'sniff', t: 300, do: (c) => { c.drop(fl, 0); c.expire(fl, 20000); } };
  } },
  snailBoop: { cat: 'context', w: 1, stay: true, lying: true, ctx: (k) => (k.activity === 'snail' && k.posture === 'lie' ? 5 : 0), *fn(d) {
    const sn = d.find('snail');
    yield* d.getTo('lie');
    yield { f: 'lie', t: 300, fx: '!', do: () => { if (sn) sn.hide = 2500; } };
    yield { f: 'lie', t: 900, fx: '?' };
    yield { f: 'lieBreath', t: 500 };
  } },
  dropIt: { cat: 'context', w: 1, ctx: (k) => (k.carrying && k.carrying !== 'bone' ? 3 : 0), *fn(d) {
    // Startled into dropping what it's holding — then picks it back up.
    const p = d.props.find((q) => q.carried);
    yield { f: 'jump', t: 300, jump: 3, fx: '!', do: (c) => { if (p) c.drop(p, 0); } };
    yield { f: 'stand', t: 400, fx: '?' };
    yield { f: 'sniff', t: 300, do: (c) => { if (p && c.has(p)) c.pickUp(p); } };
    yield { f: 'stand', t: 200 };
  } },
  encore: { cat: 'context', w: 1, ctx: (k) => (k.activity === 'strut' || k.activity === 'photobomb' ? 5 : 0), *fn(d) {
    // Showing off and somebody noticed: a deep bow, a twirl, and a star for its audience.
    yield { f: 'stand', t: 150, face: d.towardCursor() };
    yield { f: 'sniff', t: 600, fx: 'heart' }; yield { f: 'sniffBlink', t: 250 };
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 110, face: -d.face };
    yield { f: 'armsUp', t: 550, fx: 'star' }; yield { f: 'stand', t: 250 };
  } },
  scootOver: { cat: 'context', w: 1, stay: true, ctx: (k) => (k.posture === 'sit' && !k.asleep ? 3 : 0), *fn(d) {
    const dir = -d.towardCursor();
    yield* d.getTo('sit');
    for (let i = 0; i < 3; i++) yield { f: i % 2 ? 'sitBreath' : 'sit', t: 220, jump: 1, dx: 3 * dir }; // a little hitch over on its haunches
    yield { f: 'sitUp', t: 500, face: -dir, fx: d.chance(0.5) ? 'dots' : 'heart' };
  } },
  tailThump: { cat: 'context', w: 1, stay: true, ctx: (k) => (k.posture === 'sit' && !k.asleep ? 2 : 0), *fn(d) {
    yield* d.getTo('sit');
    yield { f: 'sitBlink', t: 160, face: d.towardCursor() };
    for (let i = 0; i < 6; i++) yield { f: i % 2 ? 'sitTap2' : 'sitTap1', t: 150, fx: i === 3 ? 'heart' : null };
    yield { f: 'sit', t: 300 };
  } },
  chinUp: { cat: 'context', w: 1, stay: true, lying: true, ctx: (k) => (k.posture === 'lie' && !k.asleep ? 3 : 0), *fn(d) {
    // Lying down: lifts its chin to look at you.
    yield* d.getTo('lie');
    yield { f: 'lieUp', t: 500, face: d.towardCursor(), fx: '!' };
    yield { f: 'lieUpBlink', t: 200 };
    yield { f: 'lieUp', t: 700, fx: d.chance(0.5) ? 'heart' : '?' };
    yield { f: 'lie', t: 300 };
  } },
  rollUp: { cat: 'context', w: 1, stay: true, lying: true, ctx: (k) => (k.posture === 'lie' && !k.asleep ? 4 : 0), *fn(d) {
    yield* d.getTo('lie');
    yield { f: 'fallen', t: 300, fx: '!' };
    yield { f: 'lie', t: 300 };
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'sit', t: 400, fx: 'dots' };
  } },

  // escalation — lots of clicks
  annoyed: { cat: 'escalate', w: 1, *fn(d) { for (let i = 0; i < 3; i++) { yield { f: 'crouch', t: 120 }; yield { f: 'stand', t: 140, fx: i === 0 ? 'hash' : null }; } yield { f: 'roar', t: 500 }; yield { f: 'stand', t: 300, face: -d.face }; } },
  stomp: { cat: 'escalate', w: 1, *fn(d) { yield { f: 'roar', t: 300, face: d.towardCursor(), fx: 'hash' }; for (let i = 0; i < 4; i++) { yield { f: 'crouch', t: 120 }; yield { f: 'stand', t: 160, do: (c) => c.dirt(3) }; } yield { f: 'roar', t: 500 }; yield { f: 'stand', t: 300 }; } },
  dizzy: { cat: 'escalate', w: 1, *fn(d) { for (let i = 0; i < 10; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 90, face: -d.face, fx: i === 6 ? 'star' : null }; yield { f: 'fallen', t: 1000, fx: 'star' }; yield { f: 'sit', t: 300 }; yield { f: 'stand', t: 300 }; } },
  storm: { cat: 'escalate', w: 1, *fn(d) { yield { f: 'roar', t: 400, fx: 'hash', face: d.towardCursor() }; const dir = d.x < d.zone(0.5) ? 1 : -1; yield { f: 'stand', t: 150, face: dir }; yield* d.walkTo(d.x + dir * Math.min(150, d.maxX * 0.5), 2.2); yield* d.getTo('sit'); yield { f: 'sit', t: 1200, face: dir, fx: 'dots' }; yield* d.getTo('stand'); } },
  hideFace: { cat: 'escalate', w: 1, *fn(d) { yield { f: 'cower', t: 1200, face: -d.towardCursor(), fx: 'dots' }; yield { f: 'cower', t: 900 }; yield { f: 'up', t: 300, fx: '?' }; yield { f: 'cower', t: 600 }; } },

  // asleep — clicks on a sleeping dinosaur
  stir: { cat: 'asleep', w: 1.3, asleep: true, wakes: false, stay: true, *fn(d) { yield { f: 'lieBreath', t: 500 }; yield { f: 'lieUpBlink', t: 500, face: d.towardCursor() }; yield { f: 'lie', t: 600, fx: 'z' }; } }, // half wakes, and back to sleep
  snore: { cat: 'asleep', w: 1, asleep: true, wakes: false, stay: true, *fn() { yield { f: 'lieBreath', t: 500, fx: 'z' }; yield { f: 'lie', t: 400, fx: 'z' }; } },
  grumble: { cat: 'asleep', w: 0.8, asleep: true, wakes: false, stay: true, *fn() { yield { f: 'sitBlink', t: 300 }; yield { f: 'sit', t: 400, fx: 'hash' }; yield { f: 'lie', t: 400 }; } },
  sleepTalk: { cat: 'asleep', w: 0.8, asleep: true, wakes: false, stay: true, *fn() { yield { f: 'lie', t: 500, fx: 'note' }; yield { f: 'lieBreath', t: 500 }; yield { f: 'lie', t: 500, fx: '?' }; yield { f: 'lieBreath', t: 500 }; } },
  rollOver: { cat: 'asleep', w: 0.8, asleep: true, wakes: false, stay: true, *fn(d) { yield { f: 'lie', t: 300 }; yield { f: 'fallen', t: 500 }; yield { f: 'lie', t: 400, face: -d.face }; yield { f: 'lieBreath', t: 500, fx: 'z' }; } },
  wakeGrumpy: { cat: 'asleep', w: 0.7, asleep: true, wakes: false, stay: true, *fn(d) {
    // Sits up, glares, and lies back down with its back to you.
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'sit', t: 600, face: d.towardCursor(), fx: 'hash' };
    yield { f: 'sitBlink', t: 300 };
    yield { f: 'lie', t: 500, face: -d.towardCursor() };
    yield { f: 'lieBreath', t: 500, fx: 'z' };
  } },

  // env — its part in what happens around it (chosen by the event, never by a click)
  rainTolerate: { cat: 'env', w: 1, stay: true, *fn(d) {
    // Sits (or stands) it out, a little damp and unimpressed.
    const s = d.sitting();
    for (let i = 0; i < 3; i++) {
      yield { f: s ? 'sitBlink' : 'hunch', t: 900, fx: i === 0 ? 'drop' : i === 2 ? 'dots' : null };
      yield { f: s ? 'sit' : 'blink', t: 800 };
    }
    yield { f: s ? 'sitUp' : 'up', t: 700, fx: '?', do: (c) => c.endRain() };
  } },
  rainEscape: { cat: 'env', w: 1, *fn(d) {
    // Runs for it. The cloud follows. It gives up.
    const dir = d.x < d.zone(0.5) ? 1 : -1;
    yield { f: 'up', t: 300, fx: '!' };
    yield* d.walkTo(d.clampX(d.x + dir * Math.min(110, d.maxX * 0.35)), 2.8);
    yield { f: 'up', t: 500, fx: '?' };
    yield* d.walkTo(d.clampX(d.x - dir * 50), 2.8);
    yield { f: 'up', t: 400 };
    yield { f: 'hunch', t: 1200, fx: 'hash' };
    yield { f: 'hunch', t: 900, do: (c) => c.endRain() };
    yield { f: 'stand', t: 300, fx: 'dots' };
  } },
  rainShelter: { cat: 'env', w: 1, *fn(d) {
    // Off to the palm tree; the fronds keep it dry.
    const tree = d.grownTree();
    yield { f: 'up', t: 300, fx: '!' };
    if (tree) yield* d.walkTo(() => d.under(tree), 2.6, { max: 40 });
    yield* d.getTo('sit');
    yield { f: 'sit', t: 1200, do: (c) => { c.sheltered = true; } };
    yield { f: 'sitUp', t: 800, fx: 'heart' };
    yield { f: 'sitBreath', t: 1000 };
    yield { f: 'sit', t: 1000, do: (c) => c.endRain() };
    yield { f: 'sitBlink', t: 300, do: (c) => { c.sheltered = false; } };
  } },
  rainDrink: { cat: 'env', w: 1, *fn() {
    // Mouth open to the sky.
    yield { f: 'up', t: 400, fx: '!' };
    yield { f: 'howl', t: 900 };
    yield { f: 'howl', t: 900, fx: 'drop' };
    yield { f: 'blink', t: 300 }; // gulp
    yield { f: 'howl', t: 800 };
    yield { f: 'armsUp', t: 500, fx: 'heart', do: (c) => c.endRain() };
  } },
  rainUmbrella: { cat: 'env', w: 1, *fn() {
    // Produces a big leaf and holds it over its head.
    yield { f: 'sniff', t: 400, fx: '!' };
    yield { f: 'stand', t: 300, do: (c) => c.wear('umbrella', 25000) };
    yield { f: 'stand', t: 1200, fx: 'note' };
    yield { f: 'blink', t: 300 };
    yield { f: 'stand', t: 1500 };
    yield { f: 'stand', t: 800, fx: 'star', do: (c) => c.endRain() };
  } },
  rainSleep: { cat: 'env', w: 1, asleep: true, wakes: false, stay: true, *fn() {
    // Sleeps right through it.
    for (let i = 0; i < 3; i++) { yield { f: 'lie', t: 900, fx: i === 0 ? 'drop' : 'z' }; yield { f: 'lieBreath', t: 900 }; }
    yield { f: 'lie', t: 600, do: (c) => c.endRain() };
  } },
  rainJig: { cat: 'env', w: 1, *fn(d) {
    // Dances in the rain.
    for (let i = 0; i < 10; i++) yield { f: i % 3 === 2 ? 'armsUp' : i % 2 ? 'walk1' : 'walk2', t: 230, face: i % 4 === 3 ? -d.face : undefined, fx: i % 4 === 0 ? 'note' : null, do: i % 2 ? (c) => c.splashAt(c.center(), 2) : undefined };
    yield { f: 'armsUp', t: 500, fx: 'heart', do: (c) => c.endRain() };
  } },
  windLean: { cat: 'env', w: 1, *fn(d) {
    // Leans into the wind, and is pushed back a step anyway.
    const dir = d.windDir();
    yield { f: 'hunch', t: 400, face: -dir };
    for (let i = 0; i < 4; i++) { yield { f: 'hunch', t: 300 }; yield { f: i % 2 ? 'walk2' : 'walk1', t: 250, dx: 1.5 * dir }; } // staggers back a step
    yield { f: 'blink', t: 300 };
    yield { f: 'stand', t: 400, fx: 'dots' };
  } },
  windHat: { cat: 'env', w: 1, *fn(d) {
    // The wind takes its hat. After it!
    const hat = d.props.find((p) => p.blownHat);
    yield { f: 'up', t: 300, fx: '!' };
    if (hat) {
      yield* d.walkTo(() => (d.has(hat) ? d.reach(hat) : null), 2.6, { max: 40 });
      if (d.has(hat)) yield { f: 'sniff', t: 300, do: (c) => { c.remove(hat); c.wear(hat.kind, 20000); } };
    }
    yield { f: 'armsUp', t: 400, fx: 'star' };
    yield { f: 'stand', t: 300 };
  } },
  windHunker: { cat: 'env', w: 1, asleep: true, wakes: false, stay: true, *fn(d) {
    const p = postureOf(d.frame);
    for (let i = 0; i < 3; i++) {
      if (p === 'lie') { yield { f: 'lie', t: 800, fx: i === 1 ? 'z' : null }; yield { f: 'lieBreath', t: 700 }; }
      else if (p === 'sit') { yield { f: 'sitBlink', t: 800, fx: i === 1 ? 'dots' : null }; yield { f: 'sit', t: 500 }; }
      else { yield { f: 'cower', t: 800 }; yield { f: 'hunch', t: 500 }; }
    }
  } },
  windEnjoy: { cat: 'env', w: 1, *fn(d) {
    yield { f: 'stand', t: 300, face: -d.windDir() };
    yield { f: 'armsUp', t: 900, fx: 'note' };
    yield { f: 'stand', t: 600 };
    yield { f: 'armsUp', t: 800 };
    yield { f: 'blink', t: 300, fx: 'heart' };
  } },
  birdHead: { cat: 'env', w: 1, stay: true, *fn(d) {
    // A bird lands on its head. It holds very still… until it has to sneeze.
    const s = d.sitting();
    yield { f: s ? 'sit' : 'stand', t: 900 };
    yield { f: s ? 'sitUp' : 'up', t: 700, fx: 'heart' };
    yield { f: s ? 'sitBlink' : 'blink', t: 600, fx: 'note' };
    yield { f: s ? 'sit' : 'stand', t: 800, fx: 'note' };
    yield { f: s ? 'sitChew' : 'yawn', t: 300 };
    yield { f: s ? 'sitBlink' : 'crouch', t: 200, fx: 'puff', do: (c) => c.birdOff() };
    yield { f: s ? 'sitUp' : 'up', t: 600, fx: '?' };
  } },
  birdSleep: { cat: 'env', w: 1, asleep: true, wakes: false, stay: true, *fn() {
    yield { f: 'lie', t: 900, fx: 'note' };
    yield { f: 'lieBreath', t: 900 };
    yield { f: 'lie', t: 900, fx: 'z' };
    yield { f: 'lieBreath', t: 700, fx: 'note' };
    yield { f: 'lie', t: 600, do: (c) => c.birdOff() };
  } },
  birdTree: { cat: 'env', w: 1, *fn(d) {
    const bird = d.find('bird');
    yield { f: 'up', t: 800, face: bird ? d.dirTo(bird) : d.face, fx: '?' };
    yield { f: 'up', t: 700, fx: 'note' };
    yield { f: 'armsUp', t: 500 };
    yield { f: 'crouch', t: 120 };
    yield { f: 'jump', t: 380, jump: 6, do: (c) => c.birdOff() };
    yield { f: 'stand', t: 400, fx: 'dots' };
  } },
  tumbleJump: { cat: 'env', w: 1, *fn(d) {
    // Waits for the tumbleweed and hops clean over it.
    const tw = d.find('tumbleweed');
    for (let i = 0; i < 14 && tw && d.has(tw) && d.gap(tw) > 22; i++) yield { f: 'up', t: 150, face: d.dirTo(tw) };
    yield { f: 'crouch', t: 120 };
    yield { f: 'jump', t: 520, jump: 10, fx: '!' };
    yield { f: 'crouch', t: 150 };
    yield { f: 'stand', t: 400, fx: 'star', face: tw ? -d.face : d.face };
  } },
  tumbleBowled: { cat: 'env', w: 1, *fn(d) {
    // Doesn't see it coming.
    const tw = d.find('tumbleweed');
    for (let i = 0; i < 16 && tw && d.has(tw) && d.gap(tw) > 6; i++) yield { f: 'stand', t: 150 };
    yield { f: 'fallen', t: 900, fx: 'star', do: () => { if (tw) tw.bump = 1; } };
    yield { f: 'sit', t: 300 };
    yield { f: 'stand', t: 400, fx: '?' };
  } },
  tumbleChase: { cat: 'env', w: 1, *fn(d) {
    const tw = d.find('tumbleweed');
    for (let i = 0; i < 14 && tw && d.has(tw) && d.gap(tw) > 10; i++) yield { f: 'up', t: 150, face: d.dirTo(tw) };
    yield { f: 'up', t: 300, fx: '!' };
    if (tw) yield* d.walkTo(() => (d.has(tw) ? d.reach(tw) : null), 2.6, { max: 22 });
    yield { f: 'up', t: 500, fx: '?' };
    yield { f: 'stand', t: 300 };
  } },
  tumbleWatch: { cat: 'env', w: 1, stay: true, *fn(d) {
    const tw = d.find('tumbleweed'), s = d.sitting();
    for (let i = 0; i < 12 && tw && d.has(tw); i++) yield { f: s ? 'sitUp' : 'up', t: 300, face: d.dirTo(tw) };
    yield { f: s ? 'sit' : 'stand', t: 300, fx: '?' };
  } },
  wish: { cat: 'env', w: 1, stay: true, *fn(d) {
    // A shooting star: a wish, eyes shut tight.
    yield { f: sitOr(d, 'sitUp', 'up'), t: 500, fx: '!' };
    yield* d.getTo('sit');
    yield { f: 'sitBlink', t: 1200, fx: 'heart' };
    yield { f: 'sitUp', t: 600, fx: 'star' };
    yield { f: 'sit', t: 300 };
  } },
  plantNotice: { cat: 'env', w: 1, stay: true, lying: true, *fn(d) {
    // Something new has come up: a look at it from where it is, in its own good time.
    const p = d.props.find((q) => q.wild && q.noticed && !q.visited), face = p ? d.dirTo(p) : d.face, pose = postureOf(d.frame);
    const fx = d.pick({ '!': 1, '?': 1.4, heart: 0.4 });
    if (pose === 'lie') { yield { f: 'lieUp', t: 700, face, fx }; yield { f: 'lieUpBlink', t: 200 }; yield { f: 'lieUp', t: 500 }; }
    else if (pose === 'sit') { yield { f: 'sitUp', t: 800, face, fx }; yield { f: 'sitBlink', t: 200 }; }
    else { yield { f: 'up', t: 700, face, fx }; yield { f: d.chance(0.5) ? 'hunch' : 'blink', t: 400 }; yield { f: 'stand', t: 300 }; }
  } },
  deepWake: { cat: 'env', w: 1, asleep: true, stay: true, lying: true, *fn(d) {
    // The writer is back after a long while: it comes round slowly — a stir, a long look about, a big yawn,
    // up onto its haunches with a chew, and a good stretch.
    d.deep = false;
    yield* d.getTo('lie');
    yield { f: 'lieBreath', t: 900 };
    yield { f: 'lie', t: 700, face: d.chance(0.3) ? -d.face : undefined };
    yield { f: 'lieUpBlink', t: 600 };
    yield { f: 'lieUp', t: 900 };
    yield { f: 'lieUpBlink', t: 300 };
    yield { f: 'lieUpHowl', t: 900 };
    yield { f: 'lieUp', t: 500 };
    yield* d.getTo('sit');
    yield { f: 'sitBlink', t: 500 };
    yield { f: 'sitChew', t: 600 };
    yield* d.getTo('stand');
    yield { f: 'stretch', t: 900 };
    yield { f: 'stand', t: 400, fx: d.tufts().length || d.props.some((p) => p.lush) ? '!' : null }; // oh — grass (and more)
  } },
  rainbowLook: { cat: 'env', w: 1, *fn(d) {
    yield { f: 'up', t: 900, fx: '!' };
    yield { f: 'armsUp', t: 600, fx: 'heart' };
    yield { f: 'up', t: 900 };
    yield* d.getTo('sit');
    yield { f: 'sitUp', t: 1200 };
    yield { f: 'sit', t: 400 };
  } },
};

// ---- bridges -------------------------------------------------------------------------------------
//
// What it does between two activities, so one thing grows out of the last instead of simply starting:
// it gets its breath back after running about, stretches after lying down, turns round before settling,
// licks its lips after eating, puts its nose down before digging, gathers itself before something
// lively. Each lasts a second or two and ends in the posture the next activity wants. Which one comes
// depends on how it stands now, what it did and what it is about to do (`k`, Critter.bridgeTo).
// None is an activity of its own: what it chooses to do, and how often, is exactly as before.
const SETTLES = new Set(['rest', 'sleep', 'scratch', 'doze', 'watchWriter', 'readScript', 'coffeeBreak', 'crumple', 'fireflies', 'groom', 'hum', 'stretch', 'sunbathe', 'daydream', 'cloudGaze', 'stargaze']);
const NOSE_FIRST = new Set(['dig', 'graze', 'sniffTrail', 'worm', 'beetle', 'critter', 'gem', 'acorn', 'mushroom', 'snail', 'inspect', 'visitPlant', 'cricket', 'flower']);
const ATE = new Set(['graze', 'drink', 'burp', 'acorn', 'worm', 'beetle', 'cricket', 'mushroom']);
const DUSTY = new Set(['dig', 'roll', 'sandcastle', 'leafPile', 'puddleJump', 'boulder', 'kickPebble', 'plantSeed']);
const THE_PAGE = new Set(['readScript', 'writeAlong', 'watchWriter', 'crumple', 'doodle', 'ponder']);
export const settles = (a) => SETTLES.has(a);

export const BRIDGES = {
  // Coming up from lying down.
  wakeStretch: { fit: (k) => (k.pose === 'lie' && !k.down ? 3 : 0), *fn(d) {
    yield { f: 'lieUp', t: 420 }; yield { f: 'lieUpBlink', t: 140 }; yield { f: 'sitUp', t: 320 }; yield { f: 'sitChew', t: 420 };
    yield { f: 'crouch', t: 200 }; yield { f: 'stretch', t: 520 }; yield { f: 'stand', t: 220 };
  } },
  slowRise: { fit: (k) => (k.pose === 'lie' && !k.down ? 2 : 0), *fn(d) {
    yield { f: 'lieUp', t: 380 }; yield { f: 'lieUpTail', t: 200 }; yield { f: 'lieUp', t: 200 }; yield { f: 'sitBlink', t: 220 }; yield { f: 'sit', t: 260 };
    yield { f: 'crouch', t: 200 }; yield { f: 'stand', t: 240 }; yield { f: 'blink', t: 130 };
  } },
  // Getting up from sitting.
  rouse: { fit: (k) => (k.pose === 'sit' && !k.down && k.to !== 'calm' ? 2 : 0), *fn(d) {
    yield { f: 'sitUp', t: 340 }; yield { f: 'sitBlink', t: 130 }; yield { f: 'crouch', t: 180 }; yield { f: 'stand', t: 180 };
    for (let i = 0; i < 3; i++) yield { f: i % 2 ? 'stand' : 'wag', t: 150 };
  } },
  easeUp: { fit: (k) => (k.pose === 'sit' && !k.down ? 1.2 : 0), *fn(d) {
    yield { f: 'sitBreath', t: 340 }; yield { f: 'sit', t: 240 }; yield { f: 'crouch', t: 220 }; yield { f: 'stand', t: 240 };
  } },
  // Already sitting, and staying down.
  shuffle: { fit: (k) => (k.pose === 'sit' && k.down ? 1 : 0), *fn(d) {
    yield { f: 'sitBreath', t: 360 }; yield { f: 'sitBlink', t: 130 }; yield { f: 'sit', t: 320, face: -d.face }; yield { f: 'sit', t: 300, face: -d.face };
  } },
  // Settling down from standing.
  circleDown: { fit: (k) => (k.pose === 'stand' && k.down ? 2 : 0), *fn(d) { // as a dog turns round before lying down
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'walk1' : 'walk2', t: 130, face: i % 2 ? d.face : -d.face };
    yield { f: 'sniff', t: 260 }; yield { f: 'crouch', t: 200 }; yield { f: 'sit', t: 280 }; yield { f: 'sitBreath', t: 320 };
  } },
  sinkDown: { fit: (k) => (k.pose === 'stand' && k.down ? (k.night ? 2.4 : 1.4) : 0), *fn(d) {
    yield { f: 'blink', t: 200 }; yield { f: 'hunch', t: 320 }; yield { f: 'crouch', t: 240 }; yield { f: 'sit', t: 320 }; yield { f: 'sitBlink', t: 180 };
  } },
  // Between two things on its feet.
  catchBreath: { fit: (k) => (k.pose === 'stand' && k.from === 'lively' && k.to !== 'lively' ? 3 : 0), *fn(d) {
    for (let i = 0; i < 3; i++) { yield { f: 'hunch', t: 240 }; yield { f: 'stand', t: 240, fx: i === 0 ? 'dots' : null }; }
    yield { f: 'blink', t: 150 };
  } },
  windUp: { fit: (k) => (k.pose === 'stand' && k.to === 'lively' ? 2 : 0), *fn(d) { // the haunches wiggle before it goes
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'wag' : 'crouch', t: 130 };
    yield { f: 'stand', t: 160 };
  } },
  perkUp: { fit: (k) => (k.pose === 'stand' && k.from === 'calm' && k.to === 'lively' ? 2.4 : 0), *fn(d) {
    yield { f: 'blink', t: 160 }; yield { f: 'up', t: 420, fx: '!' }; yield { f: 'stand', t: 160 };
  } },
  lookAround: { fit: (k) => (k.pose === 'stand' ? 1 : 0), *fn(d) {
    yield { f: 'up', t: 420, face: -d.face }; yield { f: 'blink', t: 130 }; yield { f: 'up', t: 340, face: -d.face }; yield { f: 'stand', t: 180 };
  } },
  thinkItOver: { fit: (k) => (k.pose === 'stand' && k.to !== 'calm' ? 0.8 : 0), *fn(d) {
    yield { f: 'up', t: 520, fx: '?' }; yield { f: 'blink', t: 130 }; yield { f: 'stand', t: 240 };
  } },
  noseDown: { fit: (k) => (k.pose === 'stand' && NOSE_FIRST.has(k.next) ? 3 : 0), *fn(d) {
    yield { f: 'sniff', t: 340 }; yield { f: 'sniffBlink', t: 150 }; yield { f: 'sniff', t: 300 }; yield { f: 'stand', t: 170 };
  } },
  lickLips: { fit: (k) => (k.pose === 'stand' && ATE.has(k.after) ? 3 : 0), *fn(d) {
    yield { f: 'chomp', t: 180 }; yield { f: 'stand', t: 180 }; yield { f: 'chomp', t: 180 }; yield { f: 'stand', t: 200 }; yield { f: 'blink', t: 240 };
  } },
  dustOff: { fit: (k) => (k.pose === 'stand' && (DUSTY.has(k.after) || k.wet) ? 2.6 : 0), *fn(d) {
    for (let i = 0; i < 4; i++) yield { f: i % 2 ? 'stand' : 'wag', t: 120, fx: i === 1 ? (d.now < d.wetUntil ? 'drop' : 'puff') : null };
    yield { f: 'blink', t: 150 };
  } },
  lookAtThePage: { fit: (k) => (k.pose === 'stand' && THE_PAGE.has(k.next) ? 3 : 0), *fn(d) {
    yield { f: 'up', t: 520 }; yield { f: 'blink', t: 130 }; yield { f: 'up', t: 300 }; yield { f: 'stand', t: 170 };
  } },
  bigYawn: { fit: (k) => (k.pose === 'stand' && (k.night || k.to === 'calm') ? 1.2 : 0), *fn(d) {
    yield { f: 'up', t: 240 }; yield { f: 'yawn', t: 620 }; yield { f: 'blink', t: 260 }; yield { f: 'stand', t: 170 };
  } },
  shiftWeight: { fit: (k) => (k.pose === 'stand' ? 0.8 : 0), *fn(d) {
    yield { f: 'oneLeg', t: 300 }; yield { f: 'stand', t: 240 }; yield { f: 'blink', t: 130 };
  } },
};

/** Back to what it was doing after a reaction: it takes a moment to find its place again. */
export function* findPlace(d, pose, r) {
  if (pose === 'sit') { yield { f: 'sitBlink', t: 140 }; yield { f: 'sit', t: 260 }; return; }
  if (r < 0.5) { yield { f: 'blink', t: 140 }; yield { f: 'stand', t: 240 }; return; }
  yield { f: 'stand', t: 260, face: -d.face }; yield { f: 'blink', t: 130 }; yield { f: 'stand', t: 240, face: -d.face };
}

export const CATEGORY = {
  subtle: (a) => Math.max(0.15, 1.6 - 0.35 * a),
  normal: () => 1,
  big: (a) => 0.25 + 0.3 * a,
  absurd: (a) => 0.18 + 0.22 * a,
  none: (a) => (a <= 1 ? 0.45 : 0.08),
  context: () => 1,
  escalate: () => 0,
  asleep: () => 0,
  env: () => 0,
};

// Moods drift every several minutes and tilt the odds.
export const MOODS = {
  content: { act: {}, react: {} },
  playful: { act: { critter: 1.8, photobomb: 1.6, doodle: 1.3, tightrope: 1.4, gatherPebbles: 1.2, balloon: 1.6, frog: 1.8, worm: 1.6, cricket: 1.6, acorn: 1.3, fetch: 2.5, hop: 1.6, dance: 1.5, juggle: 2, peekaboo: 1.6, butterfly: 1.4, zoomies: 2, pounce: 2, bubbles: 1.6, pebbleToss: 1.5, somersault: 1.5, wag: 1.5 }, react: { normal: 1.3, absurd: 1.3, big: 1.2 } },
  curious: { act: { doodle: 1.6, sniffTrail: 2, explore: 2.2, visitPlant: 2, gatherPebbles: 1.6, plantSeed: 1.5, ladybug: 2, dandelion: 1.8, gem: 1.6, feather: 1.5, paperPlane: 1.6, inspect: 2.5, look: 1.5, leaf: 2, butterfly: 2, dig: 1.8, patrol: 1.5, readScript: 1.8, sandcastle: 1.5, ponder: 1.8, watchWriter: 1.5 }, react: { subtle: 1.4, context: 1.3 } },
  sleepy: { act: { strut: 0.4, doodle: 0.6, groom: 1.4, explore: 0.4, settleIn: 2, tightrope: 0.5, daydream: 2, rest: 1.8, sleep: 2, stretch: 1.5, stargaze: 1.4, doze: 2.5, sunbathe: 1.6, coffeeBreak: 1.5, yoga: 1.4, dance: 0.4, hop: 0.4, zoomies: 0.2 }, react: { none: 2, subtle: 1.3, big: 0.6 } },
  grumpy: { act: { strut: 0.5, photobomb: 0.4, roar: 2.5, look: 1.3, dance: 0.3, rest: 1.2, scratch: 1.5, wag: 0.3, sing: 0.4 }, react: { normal: 1.2, none: 1.6, big: 0.8 } },
  silly: { act: { strut: 2.2, photobomb: 2, burp: 1.5, tightrope: 2, trip: 2.5, moonwalk: 2, chaseTail: 2, flamingo: 2.5, hiccups: 2, shadowbox: 2, headstand: 1.6, somersault: 2, roll: 2, sing: 1.6 }, react: { absurd: 2, big: 1.4 } },
};

/** The audit baseline: what 0.8.0 had (activities + click reactions + the cursor glance). */
export const BASELINE_0_8 = 28 + 33 + 1;
