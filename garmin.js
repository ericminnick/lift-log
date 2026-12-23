// Reads Garmin .FIT workout files (or the .zip Garmin Connect wraps them in) on the device.
// Nothing here uses the network.
const Garmin = (() => {
  const EPOCH = 631065600; // FIT times count seconds from 1989-12-31 UTC
  // FIT base types: [size, reader, "no value" marker]
  const BASE = {
    0: [1, 'getUint8', 0xff], 1: [1, 'getInt8', 0x7f], 2: [1, 'getUint8', 0xff], 3: [2, 'getInt16', 0x7fff], 4: [2, 'getUint16', 0xffff],
    5: [4, 'getInt32', 0x7fffffff], 6: [4, 'getUint32', 0xffffffff], 8: [4, 'getFloat32', NaN], 9: [8, 'getFloat64', NaN],
    10: [1, 'getUint8', 0], 11: [2, 'getUint16', 0], 12: [4, 'getUint32', 0], 13: [1, 'getUint8', 0xff]
  };

  function messages(bytes, wanted) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
    let pos = 0;
    while (pos + 12 <= bytes.length) { // a file may hold several FIT files end to end
      const head = v.getUint8(pos);
      if (head < 12 || String.fromCharCode(...bytes.subarray(pos + 8, pos + 12)) !== '.FIT') { if (pos) break; throw Error('not fit'); }
      const end = pos + head + v.getUint32(pos + 4, true), defs = {};
      if (end > bytes.length) throw Error('cut short');
      let p = pos + head;
      while (p < end) {
        const h = v.getUint8(p++), id = h & 0x80 ? (h >> 5) & 3 : h & 15;
        if (!(h & 0x80) && h & 0x40) {
          const le = v.getUint8(p + 1) === 0, num = v.getUint16(p + 2, le), n = v.getUint8(p + 4), fields = [];
          p += 5;
          for (let i = 0; i < n; i++, p += 3) fields.push([v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2) & 31]);
          let extra = 0;
          if (h & 0x20) { const m = v.getUint8(p++); for (let i = 0; i < m; i++, p += 3) extra += v.getUint8(p + 1); }
          defs[id] = { le, num, fields, extra };
          continue;
        }
        const d = defs[id];
        if (!d) throw Error('bad record');
        const m = {}, keep = wanted.includes(d.num);
        for (const [f, size, type] of d.fields) {
          if (keep) {
            if (type === 7) m[f] = new TextDecoder().decode(bytes.subarray(p, p + size)).split('\0')[0];
            else if (BASE[type]) {
              const [s, get, none] = BASE[type], a = [];
              for (let i = 0; i + s <= size; i += s) { const x = v[get](p + i, d.le); a.push(x === none || Number.isNaN(x) ? null : x); }
              m[f] = a.length > 1 ? a : a[0];
            }
          }
          p += size;
        }
        p += d.extra;
        if (keep) out.push({ num: d.num, m });
      }
      pos = end + 2;
    }
    return out;
  }

  // Watch exercise numbers that match an exercise already in Lift log: "category:variant"
  const SAME = {};
  for (const line of `Bench press b 0:1|Close-grip bench press b 0:4|Dumbbell bench press d 0:6|Incline bench press b 0:8|Incline dumbbell press d 0:9
Seated calf raise m 1:6|Standing calf raise m 1:18|Barbell calf raise b 1:17|Dumbbell calf raise d 1:20
Cable crunch m 6:1|Leg extension m 6:33|Leg extension m 6:34|Barbell curl b 7:3|Hammer curl d 7:16|Preacher curl b 7:19|Dumbbell curl d 7:36|Dumbbell curl d 7:37|EZ-bar curl b 7:38|Dumbbell curl d 7:46
Deadlift b 8:0|Straight-leg deadlift b 8:1|Dumbbell deadlift d 8:2|Dumbbell Romanian deadlift d 8:4|Sumo deadlift b 8:15|Romanian deadlift b 8:23
Cable crossover m 9:0|Chest fly d 9:2|Incline chest fly d 9:3|Hip thrust b 10:1|Barbell glute bridge b 10:0
Front raise d 14:10|Rear delt fly d 14:3|Rear delt fly d 14:25|Lateral raise d 14:24|Lateral raise d 14:34|Leg curl m 15:0|Leg curl m 15:1|Good morning b 15:2|Good morning b 15:13
Hanging knee raise w 16:0|Hanging leg raise w 16:1|Hanging leg raise w 16:2|Bulgarian split squat d 17:18|Barbell split squat b 17:7|Dumbbell lunge d 17:21|Lunge w 17:32|Walking lunge d 17:77|Walking lunge d 17:78|Barbell walking lunge b 17:76
Power clean b 18:2|Hang power clean b 18:0|Clean and jerk b 18:5|Snatch b 18:9|Snatch b 18:28|Clean b 18:11|Plank w 19:43
Lat pulldown m 21:13|Lat pulldown m 21:25|Close-grip lat pulldown m 21:5|Straight-arm pulldown m 21:20|Pull-up w 21:38|Wide-grip pull-up w 21:26|Chin-up w 21:39|Push-up w 22:77
Dumbbell row d 23:2|Face pull m 23:5|Inverted row w 23:35|Seated cable row m 23:18|T-bar row b 23:28|Barbell row b 23:45|Barbell row b 23:46|Dumbbell row d 23:47|Dumbbell row d 23:13
Push press b 24:3|Overhead press b 24:4|Overhead press b 24:14|Overhead press b 24:25|Seated overhead press b 24:16|Dumbbell shoulder press d 24:15|Dumbbell shoulder press d 24:17|Dumbbell shoulder press d 24:24
Barbell shrug b 26:1|Dumbbell shrug d 26:5|Leg press m 28:0|Back squat b 28:2|Back squat b 28:6|Front squat b 28:8|Goblet squat d 28:37|Bodyweight squat w 28:61
Bench dip w 30:0|Dip w 30:2|Dip w 30:40|Overhead triceps extension m 30:5|Skull crusher b 30:13|Dumbbell overhead extension d 30:15|Rope pushdown m 30:19|Triceps pushdown m 30:39`.split(/[|\n]/)) {
    const [, n, k, id] = line.match(/^(.*) ([bdmw]) (\d+:\d+)$/);
    SAME[id] = [n, k];
  }
  const GROUP = ['Bench press:b', 'Calf raise', 'Cardio', 'Carry', 'Chop', 'Core', 'Crunch', 'Curl', 'Deadlift:b', 'Fly', 'Hip raise', 'Hip stability', 'Hip swing', 'Hyperextension', 'Lateral raise:d', 'Leg curl', 'Leg raise', 'Lunge', 'Olympic lift:b', 'Plank', 'Plyometrics', 'Pull-up:w', 'Push-up:w', 'Row', 'Shoulder press', 'Shoulder stability', 'Shrug', 'Sit-up:w', 'Squat', 'Total body', 'Triceps extension', 'Warm-up'];
  const SPORT = { 1: 'Run', 2: 'Ride', 5: 'Swim', 11: 'Walk', 13: 'Ski', 15: 'Row', 17: 'Hike', 4: 'Cardio', 10: 'Training' };
  const words = s => { const t = String(s || '').replace(/_/g, ' ').trim(); return t && t[0].toUpperCase() + t.slice(1); };
  const first = x => Array.isArray(x) ? x.find(y => y != null) : x;

  function exercise(cat, sub, titles, hasWeight) {
    const id = `${cat ?? 'x'}:${sub ?? 'x'}`;
    if (SAME[id]) return { g: id, n: SAME[id][0], k: SAME[id][1] };
    let [n, k] = (GROUP[cat] || 'Unknown exercise').split(':');
    const t = titles[id];
    if (t) n = words(t); else if (sub != null) n += ` (Garmin type ${sub})`;
    if (!k || t) k = /dumbbell|kettlebell/i.test(n) ? 'd' : /barbell/i.test(n) ? 'b' : hasWeight ? 'm' : 'w';
    return { g: id, n: n.slice(0, 60), k };
  }

  // Weights are stored to the nearest 1/16 kg, so 135 lb comes back as 135.03: settle on the plate-sized number.
  function weight(kg, unit) {
    const w = unit === 'lb' ? kg / 0.45359237 : kg, half = Math.round(w * 2) / 2;
    return Math.abs(w - half) < 0.08 ? half : Math.round(w * 10) / 10;
  }

  // What a workout has beyond its totals or its sets. Where it took place is left out on purpose.
  // pts: up to 120 points of [metres (or seconds, with no distance), speed in cm/s, heart rate, height in dm]
  // mi and km: splits of [metres, seconds, heart rate, change in height in dm]
  function details(of, s, sets = []) {
    const n = x => (Number.isFinite(x) ? x : 0), alt = m => m[78] ?? m[2], avg = a => (a.length ? a.reduce((x, y) => x + y) / a.length : null);
    // seconds on the timer, so pauses do not count
    const spans = [];
    for (const e of of(21)) if (e[0] === 0 && e[253]) {
      if (e[1] === 0) { if (!spans.length || spans.at(-1)[1] != null) spans.push([e[253], null]); } else if ([1, 4, 8, 9].includes(e[1]) && spans.length && spans.at(-1)[1] == null) spans.at(-1)[1] = e[253];
    }
    const first = s[2], timer = t => (spans.length ? spans.reduce((a, [b, e]) => a + Math.max(0, Math.min(t, e ?? t) - b), 0) : t - first);
    let far = 0;
    const rec = of(20).filter(r => r[253] >= first).map(r => ({ d: far = Math.max(far, n(r[5]) / 100), t: timer(r[253]), hr: r[3] || null, h: alt(r) == null ? null : alt(r) / 5 - 500 }));
    const moved = far > 100, x = r => (moved ? r.d : r.t), end = rec.length ? x(rec.at(-1)) : 0;
    const chunk = (from, to) => rec.filter(r => x(r) > from && x(r) <= to), hrOf = a => { const h = avg(a.map(r => r.hr).filter(Boolean)); return h && Math.round(h); };
    const at = (d, key) => { // value of key at distance d, between the two nearest records
      const i = rec.findIndex(r => r.d >= d), b = rec[i < 0 ? rec.length - 1 : i], a = rec[Math.max(0, i - 1)] || b;
      return a[key] == null || b[key] == null ? null : b.d > a.d ? a[key] + (b[key] - a[key]) * Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : b[key];
    };
    const splits = unit => {
      const out = [];
      if (!moved) return out;
      for (let a = 0; a < far - unit * 0.05 && out.length < 200; a += unit) {
        const b = Math.min(a + unit, far), h0 = at(a, 'h'), h1 = at(b, 'h');
        out.push([Math.round(b - a), Math.round((at(b, 't') - (a ? at(a, 't') : 0)) * 10) / 10, hrOf(chunk(a, b)), h0 == null || h1 == null ? null : Math.round((h1 - h0) * 10)]);
      }
      return out;
    };
    const pts = [], N = Math.min(120, Math.floor(rec.length / 3));
    let last = rec[0];
    for (let i = 1; i <= N && end; i++) {
      const c = chunk(end * (i - 1) / N, end * i / N);
      if (!c.length) continue;
      const z = c.at(-1), h = avg(c.map(r => r.h).filter(v => v != null));
      pts.push([Math.round(x(z)), moved && z.t > last.t ? Math.round((z.d - last.d) / (z.t - last.t) * 100) : null, hrOf(c), h == null ? null : Math.round(h * 10)]);
      last = z;
    }
    // time under the bar, and the rests between sets
    const sum = type => sets.filter(x => x[5] === type && x[0] > 0).map(x => x[0] / 1000), work = sum(1), rests = sum(0), tot = a => Math.round(a.reduce((x, y) => x + y, 0));
    const zone = of(216).find(m => m[0] === 18 && Array.isArray(m[2]) && Array.isArray(m[6]) && m[6].every(v => v > 0));
    return { el: Math.round(n(s[7]) / 1000), mhr: n(s[17]), cad: n(s[18]), mcad: n(s[19]), top: Math.round(n(s[125] ?? s[15]) / 10), down: n(s[23]), pw: n(s[20]), te: n(s[24]) / 10, ate: n(s[137]) / 10,
      moved: moved ? 1 : 0, ...(sets.length ? { wk: tot(work), rs: tot(rests), rn: rests.length } : {}), ...(zone ? { z: zone[2].map(v => Math.round(n(v) / 1000)), zb: zone[6] } : {}), mi: splits(1609.344), km: splits(1000), pts };
  }

  // One FIT file in, one workout out: {id, kg, data} or {why}
  function read(bytes, unit, dateOf) {
    const all = messages(bytes, [3, 12, 18, 20, 21, 216, 26, 225, 264]), of = n => all.filter(x => x.num === n).map(x => x.m);
    const s = of(18)[0], sets = of(225);
    if (!s || !s[2]) return { why: 'no workout in it' };
    const start = (s[2] + EPOCH) * 1000, id = 'w-garmin-' + s[2], name = words(of(12)[0]?.[3]).slice(0, 80);
    const kg = (of(3)[0]?.[4] || 0) / 10; // body weight from the Garmin profile
    const secs = Math.round((s[8] ?? s[7] ?? 0) / 1000);
    if (sets.length || (s[5] === 10 && s[6] === 20)) {
      const titles = {}, by = new Map();
      for (const t of of(264)) if (t[2]) titles[`${first(t[0])}:${first(t[1]) ?? 'x'}`] = t[2];
      let missed = 0;
      for (const x of sets) {
        if (x[5] !== 1) continue; // rests
        if (!(x[3] > 0)) { missed++; continue; }
        const e = exercise(first(x[7]), first(x[8]), titles, x[4] > 0);
        if (!by.has(e.g)) by.set(e.g, { ...e, sets: [] });
        by.get(e.g).sets.push({ w: x[4] ? weight(x[4] / 16, unit) : 0, r: x[3], done: true, warm: false });
      }
      if (!by.size) return { why: 'no sets with reps in it' };
      return { id, missed, kg, data: { name: words(of(26)[0]?.[8]).slice(0, 80) || name || 'Strength', date: dateOf(start), start, end: start + (s[7] ?? s[8] ?? 0), unit, notes: '', src: 'garmin', time: secs, hr: s[16] || 0, cal: s[11] || 0, more: details(of, s, sets), ex: [...by.values()] } };
    }
    return { id, kg, data: { cardio: true, name: name || SPORT[s[5]] || 'Cardio', sport: SPORT[s[5]] || name || 'Cardio', date: dateOf(start), start, time: secs, dist: (s[9] || 0) / 100, hr: s[16] || 0, cal: s[11] || 0, up: s[22] || 0, src: 'garmin', more: details(of, s) } };
  }

  // Unpacks one zip entry, and gives up on one far bigger than any real workout, which is how a "zip bomb" freezes a phone
  const MB = 1048576;
  async function inflate(raw, room) {
    const from = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      size += value.length;
      if (size > room) { from.cancel().catch(() => {}); throw Error('too big'); }
      parts.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  }

  async function unzip(b, left = { bytes: 1024 * MB }, deep = 0) {
    if (deep > 3) throw Error('too deep');
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw Error('bad zip');
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n--;) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (!/\.(fit|zip)$/i.test(name)) continue;
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(from, from + size);
      const file = how === 0 ? raw : await inflate(raw, Math.min(left.bytes, (/\.fit$/i.test(name) ? 32 : 512) * MB));
      left.bytes -= file.length;
      if (left.bytes < 0) throw Error('too big');
      if (isZip(file)) out.push(...await unzip(file, left, deep + 1)); // Garmin's full account download holds zips inside a zip
      else out.push(file);
    }
    return out;
  }
  const isZip = b => b[0] === 0x50 && b[1] === 0x4b, isFit = b => String.fromCharCode(...b.subarray(8, 12)) === '.FIT';
  return { read, unzip, isZip, isFit };
})();
