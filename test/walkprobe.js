'use strict';
const fs = require('fs'), path = require('path');
const { boot149, wait } = require('./story');
(async () => {
  for (const f of [path.join(__dirname,'out','four148-bundle.json')]) {
    const r = await boot149(); const { Kit, STORY } = r.win;
    let txt = fs.readFileSync(f,'utf8');
    if (process.env.CLONES) { const d = JSON.parse(txt), sd = d.rules.sdq_, ids = Object.keys(sd); const n = Number(process.env.CLONES);
      for (let i = 0; i < n; i++) { const src = sd[ids[i % ids.length]], id = 'sdq_clone_' + i + '_' + 'abcd'.charAt(i % 4) + 'x' + (i % 7) + 'q'; sd[id] = Object.assign({}, src, { id: id, name: 'Clone quest number ' + i }); }
      txt = JSON.stringify(d); }
    Kit.bundle.importText(txt); await wait(20);
    const b = Kit.bundle.current();
    STORY.quests.scaffold(b); STORY.dialogue.scaffold(b); STORY.flags.sync(b); STORY.ends.scaffold(b); STORY.events.scaffold(b);
    const C = STORY.checks, Qs = STORY.quests.list(b);
    const kinds = {}; Qs.forEach(q => kinds[q.kind] = (kinds[q.kind]||0)+1);
    const t0 = Date.now(); const prog = [];
    const out = await C.walkAsync(b, p => prog.push(Math.round(p.fraction*100)));
    const t1 = Date.now();
    C.invalidate();
    const t2 = Date.now(); const sync = C.walk(b); const t3 = Date.now();
    const S = out.result.stats, S2 = sync.result.stats;
    console.log(path.basename(f), JSON.stringify(kinds), 'async', t1-t0, 'ms', 'sync', t3-t2, 'ms', 'states', S.states, S2.states, 'proved', S.proved, 'capped', S.capped, 'equal', JSON.stringify(S)===JSON.stringify(S2), 'progress', prog.length, prog[0], prog[prog.length-1], 'mono', prog.every((v,i)=>i===0||v>=prog[i-1]));
    const run = C.run(b); console.log('errors', run.errors, 'warnings', run.warnings, run.cards.map(c=>c.key+':'+c.errors).join(' '));
  }
  process.exit(0);
})();
