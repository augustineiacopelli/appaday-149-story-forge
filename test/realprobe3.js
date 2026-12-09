'use strict';
const fs = require('fs');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win, ES = r.win.ENGINE_STORY;
  const bundle = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  Kit.bundle.importText(JSON.stringify(bundle)); await wait(50);
  const b = Kit.bundle.current(), C = STORY.checks;
  const W = C.walkWorld(b), idx = STORY.engineIndex(b);
  const Q = STORY.quests.list(b), mains = Q.filter(q => q.kind === 'main').map(q => q.id);
  const still = bundle.story.records.end_; let ids = []; 
  (function f(c) { if (c && typeof c === 'object') { if (c.op === 'quest') ids.push(c.qst); Object.values(c).forEach(f); } })(Object.values(still).filter(e => /still_sky/.test(e.id))[0].cond);
  const name = id => Q.filter(q => q.id === id)[0].name;
  function run(goalExtra, cap) {
    const t0 = Date.now(), w = ES.walk.start(idx, { sites: W.sites, events: W.events, npcs: W.npcs }, { cap, goal: mains.concat(goalExtra), targets: { chapters: [], quests: [], endings: [] }, extra: 0 });
    while (!w.advance(50)) {}
    const res = w.finish();
    return { endings: res.endings, goldenEnding: res.golden && res.golden.ending, golden: res.golden && res.goldenFull ? res.golden.steps || (res.golden.path && res.golden.path.length) || 'yes' : 'none', states: res.stats.states, s: Math.round((Date.now() - t0) / 1000) };
  }
  if (process.argv[3] === 'single') for (const id of ids) console.log(name(id), JSON.stringify(run([id], 6000)));
  else console.log('ALL17', JSON.stringify(run(ids, Number(process.argv[3]) || 20000)));
  process.exit(0);
})();
