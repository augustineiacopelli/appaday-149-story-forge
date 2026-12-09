'use strict';
const fs = require('fs');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win;
  Kit.bundle.importText(fs.readFileSync(process.argv[2], 'utf8')); await wait(50);
  const b = Kit.bundle.current(), C = STORY.checks, t0 = Date.now();
  const Q = b.story.records.qst_, E = b.story.records.end_;
  (function strip(c) { if (!c || typeof c !== 'object') return; if (Array.isArray(c.of)) { c.of = c.of.filter(x => !(x && x.op === 'quest' && Q[x.qst] && Q[x.qst].kind === 'bstory')); c.of.forEach(strip); } })(E['end_end_3_the_long_winter_yxpm'].cond);
  console.log('events', JSON.stringify(STORY.events.scaffold(b).refreshed));
  const out = await C.walkAsync(b, () => {}); const S = out.result.stats;
  const run = C.run(b);
  console.log('secs', Math.round((Date.now() - t0) / 1000), 'states', S.states, 'stalled', S.stalled, 'errors', run.errors, run.cards.map(c => c.key + ':' + c.errors + '/' + c.warnings).join(' '));
  process.exit(0);
})();
