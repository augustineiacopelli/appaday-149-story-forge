'use strict';
const fs = require('fs');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win, ES = r.win.ENGINE_STORY;
  Kit.bundle.importText(fs.readFileSync(process.argv[2], 'utf8')); await wait(50);
  const b = Kit.bundle.current(), C = STORY.checks;
  const W = C.walkWorld(b), idx = STORY.engineIndex(b);
  const goal = STORY.quests.list(b).filter(q => q.kind === 'main').map(q => q.id);
  const w = ES.walk.start(idx, { sites: W.sites, events: W.events, npcs: W.npcs }, { cap: Number(process.argv[3]) || 3000, goal });
  while (!w.advance(50)) {}
  const res = w.finish();
  console.log('keys', Object.keys(res).join(','));
  console.log('facts keys', res.facts ? Object.keys(res.facts).join(',') : 'none');
  console.log('stats', JSON.stringify(res.stats));
  process.exit(0);
})();
