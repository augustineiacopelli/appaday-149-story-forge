'use strict';
const fs = require('fs');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win;
  Kit.bundle.importText(fs.readFileSync(process.argv[2], 'utf8')); await wait(50);
  const b = Kit.bundle.current();
  function stillBs() { const f = b.story.records.evt_['evt_evt_finale_pfp1']; const s = JSON.stringify(f.pages[0].cmds); return (s.match(/qst_bstory/g) || []).length; }
  console.log('before: B story refs in finale', stillBs(), 'events status', JSON.stringify(STORY.events.status ? STORY.events.status(b) : null).slice(0, 300));
  const rep = STORY.events.scaffold(b);
  console.log('scaffold report', JSON.stringify(rep).slice(0, 400));
  console.log('after: B story refs in finale', stillBs());
  process.exit(0);
})();
