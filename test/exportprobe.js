'use strict';
const fs = require('fs'), path = require('path');
const { boot149, wait } = require('./story');
(async () => {
  const r = await boot149(); const { Kit, STORY } = r.win;
  Kit.bundle.importText(fs.readFileSync(path.join(__dirname,'out','four148-bundle.json'),'utf8')); await wait(20);
  const b = Kit.bundle.current();
  STORY.quests.scaffold(b); STORY.dialogue.scaffold(b); STORY.flags.sync(b); STORY.ends.scaffold(b); STORY.events.scaffold(b);
  const C = STORY.checks; C.run(b);
  console.log('ready after run', C.ready(b));
  const k1 = Kit.index(b);
  const d = Kit.buildExport('draft', { engines: true });
  const m = JSON.parse(d.files[1].text);
  console.log('ready after draft export', C.ready(Kit.bundle.current()), 'index same', k1 === Kit.index(Kit.bundle.current()), 'checks', m.checks && m.checks.proven);
  process.exit(0);
})();
