// Brings in new Garmin workouts from the person's own private GitHub repository, where an hourly job puts them.
// The access token is typed into the app and kept only on this device: never put one in this file.
const GarminSync = (() => {
  const API = 'https://api.github.com/repos/', KEY = 'liftlog.sync';
  localStorage.removeItem('liftlog.garmin'); // an earlier version kept a Garmin key here
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const store = change => localStorage.setItem(KEY, JSON.stringify({ ...load(), ...change }));
  const fail = code => Object.assign(Error(code), { code });

  async function get(path, accept) {
    const s = load();
    let r;
    try {
      r = await fetch(API + s.repo + path, {
        headers: { Authorization: 'Bearer ' + s.token, Accept: accept },
        credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000)
      });
    } catch (e) { throw fail(!navigator.onLine ? 'offline' : e.name === 'TimeoutError' ? 'slow' : 'unreached'); }
    if (r.status === 401) throw fail('token');
    if (r.status === 404) throw fail('missing');
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw fail('busy');
    if (r.status === 403) throw fail('token');
    if (!r.ok) throw fail('other');
    return r;
  }

  const file = path => get('/contents/' + path, 'application/vnd.github.raw+json');

  let running = false;
  // again(bytes) is shown, once, each workout that came in before the app kept details like splits and heart rate
  // peek(bytes), if given, is shown the latest workout already here, to read the body weight in it
  // weights(list) is given every weigh-in as [date, grams, time], whenever the job has found a change
  // take(bytes) files one workout; progress(n, of) reports; resolves to how many were new
  async function run(take, progress, peek, again, weights) {
    if (running || !load().token) return null;
    running = true;
    const mine = load().token, same = () => { if (load().token !== mine) throw fail('stopped'); };
    let added = 0;
    try {
      // these files hold heart rate and routes: stop if the repository is ever made public
      let about;
      try { about = await (await get('', 'application/vnd.github+json')).json(); } catch (e) { throw e.code ? e : fail('other'); }
      if (about.private !== true) throw fail('public');
      let list, mark;
      try { ({ files: list, weights: mark } = await (await file('index.json')).json()); } catch (e) { throw e.code ? e : fail('other'); }
      if (!Array.isArray(list)) throw fail('other');
      if (weights && mark && mark !== load().weights) {
        let w;
        try { w = await (await file('weight.json')).json(); } catch (e) { throw e.code ? e : fail('other'); }
        same();
        if (Array.isArray(w)) { weights(w); store({ weights: mark }); }
      }
      const seen = new Set(load().seen), todo = list.filter(id => /^\d+$/.test(id) && !seen.has(id));
      if (again && load().deep !== 3) store({ deep: 3, old: [...seen] }); // raise the number when the app keeps more than before
      const last = peek && !todo.length && list.filter(id => /^\d+$/.test(id)).sort((a, b) => b - a)[0];
      if (last) { const b = new Uint8Array(await (await file(`data/${last}.zip`)).arrayBuffer()); same(); await peek(b); }
      for (const [i, id] of todo.entries()) {
        same();
        progress(i + 1, todo.length);
        const bytes = new Uint8Array(await (await file(`data/${id}.zip`)).arrayBuffer());
        same();
        if (await take(bytes)) added++;
        store({ seen: [...(load().seen || []), id] });
      }
      const old = again ? list.filter(id => load().old.includes(id)).sort((a, b) => b - a) : [];
      for (const [i, id] of old.entries()) {
        same();
        progress(i + 1, old.length, true);
        const bytes = new Uint8Array(await (await file(`data/${id}.zip`)).arrayBuffer());
        same();
        await again(bytes);
        store({ old: load().old.filter(x => x !== id) });
      }
      store({ at: Date.now(), error: '' });
      return added;
    } catch (e) {
      if (load().token === mine) store({ error: e.code || 'other', tried: Date.now() });
      throw e;
    } finally { running = false; }
  }
  return { load, run, get running() { return running; },
    connect(repo, token) { store({ repo, token, error: '', at: 0, tried: 0 }); },
    forget() { const { seen, repo, old, deep } = load(); localStorage.setItem(KEY, JSON.stringify({ seen, repo, old, deep })); } };
})();
