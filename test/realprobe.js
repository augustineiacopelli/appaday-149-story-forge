'use strict';
const fs = require('fs');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win;
  Kit.bundle.importText(fs.readFileSync(process.argv[2], 'utf8')); await wait(50);
  const b = Kit.bundle.current(), C = STORY.checks;
  console.log('endings', Object.keys(b.story.records.end_ || {}).length, 'quests', Object.keys(b.story.records.qst_).length);
  const t0 = Date.now(); let last = 0;
  const out = await C.walkAsync(b, p => { if (Date.now() - last > 5000) { last = Date.now(); console.log(Math.round(p.fraction*100) + '%', p.states, 'states', p.reached + '/' + p.total, Math.round((Date.now()-t0)/1000) + 's'); } });
  const S = out.result.stats;
  console.log('done in', Math.round((Date.now()-t0)/1000), 's', JSON.stringify({ states: S.states, capped: S.capped, proved: S.proved, maxDepth: S.maxDepth }));
  console.log('result keys', Object.keys(out.result).join(','));
  const run = C.run(b);
  console.log('errors', run.errors, run.cards.map(c => c.key + ':' + c.errors + '/' + c.warnings).join(' '));
  const pc = run.cards.filter(c => c.key === 'proofs')[0];
  pc.items.filter(i => i.level === 'error').forEach(i => console.log('ERR', i.code, i.message));
  process.exit(0);
})();
