// Phase 9 acceptance: cutscenes (card, flash, shake; scene events; the Scenes tab; screenplay import and export).
// Run from test/.
'use strict';
const fs = require('fs');
const path = require('path');
const { engine } = require('./storyfx');
const { boot149, wait } = require('./story');
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }
const OUT = path.join(__dirname, 'out');
const text = fs.readFileSync(path.join(OUT, 'demo148-bundle.json'), 'utf8');

(async () => {
  const r = await boot149();
  const { win } = r, { Kit, STORY, ENGINE_STORY: ES } = win;
  Kit.bundle.importText(text); await wait(20);
  const b = Kit.bundle.current(), E = STORY.events, S = STORY.scenes;
  STORY.quests.scaffold(b); STORY.dialogue.scaffold(b); STORY.flags.sync(b); STORY.ends.scaffold(b); E.scaffold(b);
  // the commands
  const bad = ES.cmd.lint([{ op: 'card' }, { op: 'card', text: 'x', style: 'nope' }, { op: 'card', text: 'x', hold: 601 }, { op: 'flash', color: 'blue' }, { op: 'shake', power: 9 }], null, 'cmds');
  check('card, flash, and shake are linted', bad.length >= 5, bad.map((p) => p.message));
  const ok = ES.cmd.lint([{ op: 'card', text: 'Hi', sub: 'There', style: 'title', hold: 0 }, { op: 'flash', frames: 10, color: 'red' }, { op: 'shake', frames: 30, power: 3 }], null, 'cmds');
  check('well formed cutscene commands lint clean', ok.filter((p) => p.level === 'error').length === 0, ok);
  check('there are 24 commands and a call trigger', ES.cmd.OPS.length === 24 && ES.pages.TRIGGERS.indexOf('call') >= 0);
  // scenes the scaffold made
  const list = S.list(b), by = {};
  list.forEach((s) => { by[s.scene] = (by[s.scene] || 0) + 1; });
  check('the scaffold makes opening, chapter, boss, victory, and ending scenes', by.opening === 1 && by.chapter >= 1 && by.boss >= 1 && by.victory >= 1 && by.ending >= 1, by);
  check('every scene is a call event with one simple page', list.every((s) => s.trigger === 'call' && S.simple(s)));
  check('the first chapter opener plays the opening and its chapter card', (() => { const o = Object.values(b.story.records.evt_).filter((e) => e.kind === 'open' && e.chapter === STORY.chapters(b)[0].id)[0]; const calls = []; ES.cmd.walk(o.pages[0].cmds, (c) => { if (c.op === 'callEvent') calls.push(c.evt); }); return calls.length === 2 && calls.every((id) => b.story.records.evt_[id] && b.story.records.evt_[id].kind === 'scene'); })());
  check('a second scaffold changes nothing', !E.scaffold(b).changed);
  const rep = Kit.validate.summary(Kit.refreshValidation());
  check('validation has no errors with scenes in', rep.errors === 0 && rep.broken === 0, rep);
  // the screenplay round trip
  const opening = list.filter((s) => s.scene === 'opening')[0], txt = S.format(S.cmdsOf(opening), b), back = S.parse(txt, b);
  check('the opening scene formats and parses back to the same commands', back.problems.length === 0 && JSON.stringify(back.cmds) === JSON.stringify(S.cmdsOf(opening)), { txt, back });
  const sample = 'CARD title: The Lantern | A Tale\nSAY Agustin: Hello. / Bye.\nNARRATE: Wind.\nFADE out 20\nFLASH gold 12\nSHAKE 3 25\nWAIT 40\nMUSIC town\nMUSIC STOP\n# a note';
  const ps = S.parse(sample, b);
  check('the screenplay parses every command', ps.problems.length === 0 && ps.cmds.length === 9 && ps.cmds[0].sub === 'A Tale' && ps.cmds[1].lines.length === 2, ps);
  check('a bad line is refused with its line number', S.parse('CARD narration: ok\nDANCE now', b).problems[0].line === 2);
  // saving and editing
  const sv = S.save(opening.id, 'CARD narration: A new opening.\nFADE in 20', b);
  check('saving a screenplay replaces the scene commands', sv.ok && S.cmdsOf(b.story.records.evt_[opening.id])[0].text === 'A new opening.');
  check('the edited scene counts as edited and a rebuild keeps it', E.isEdited(b.story.records.evt_[opening.id]) && (E.scaffold(b), S.cmdsOf(b.story.records.evt_[opening.id])[0].text === 'A new opening.'));
  check('Reset to generated brings the scene back', E.reset(opening.id, b).ok && S.cmdsOf(b.story.records.evt_[opening.id])[0].text !== 'A new opening.');
  check('a screenplay with a problem is not saved', !S.save(opening.id, 'NOPE', b).ok);
  // custom scene, export, import
  const add = S.add({ name: 'The Storm Breaks', scene: 'custom', text: 'SHAKE 2 40\nCARD narration: The storm.' }, b);
  check('a custom scene can be added', add.ok && b.story.records.evt_[add.record.id].kind === 'scene' && b.story.records.evt_[add.record.id].origin === 'user');
  const exp = S.exportText(b);
  check('export lists every scene under a == header', (exp.match(/^== /gm) || []).length === S.list(b).length && /== The Storm Breaks \| custom/.test(exp));
  const imp = S.importText('== The Storm Breaks | custom\nCARD end: Changed\n\n== Brand New | custom\nWAIT 10\nCARD title: Hi', b);
  check('import replaces a scene by name and makes a new one', imp.ok && imp.updated.length === 1 && imp.made.length === 1 && S.list(b).filter((s) => s.name === 'Brand New').length === 1, imp);
  check('import refuses bad text and writes nothing', (() => { const n = S.list(b).length; const x = S.importText('== Bad | custom\nGARBAGE', b); return !x.ok && S.list(b).length === n; })());
  check('import of text with no scenes is refused', !S.importText('hello', b).ok);
  const rt = S.importText(S.exportText(b), b);
  check('an export imports back with nothing lost', rt.ok && rt.skipped.length === 0, rt);
  // the engine plays the scenes
  const idx = STORY.engineIndex(b);
  const fin = Object.values(b.story.records.evt_).filter((e) => e.kind === 'finale')[0];
  check('validation is still clean after all of that', (() => { const s = Kit.validate.summary(Kit.refreshValidation()); return s.errors === 0 && s.broken === 0; })());
  // the tab
  Kit.go('scenes'); await wait(60);
  const d = win.document, ws = d.getElementById('ws');
  check('the Scenes tab lists the scenes by slot', !!ws && ws.querySelectorAll('.ev-item').length === S.list(b).length && /Opening/.test(ws.textContent) && /Title screen/.test(ws.textContent), ws && ws.textContent.slice(0, 200));
  const first = ws.querySelector('.ev-item .fg-head'); first.click(); await wait(30);
  const ta = ws.querySelector('textarea.sc-script');
  check('opening a scene shows its screenplay', !!ta && /CARD|SHAKE|FLASH/.test(ta.value));
  ta.value = 'CARD narration: Typed in the tab.'; ta.dispatchEvent(new win.Event('input', { bubbles: true }));
  Array.from(ws.querySelectorAll('button')).filter((x) => /Save scene/.test(x.textContent))[0].click(); await wait(60);
  check('Save scene in the tab writes the commands', JSON.stringify(Object.values(b.story.records.evt_).filter((e) => e.kind === 'scene').map((e) => S.cmdsOf(e)[0] && S.cmdsOf(e)[0].text)).indexOf('Typed in the tab.') >= 0);
  const errs = r.errors || [];
  check('no page errors', errs.length === 0, errs.slice(0, 3));
  const failed = results.filter((x) => !x.ok);
  results.forEach((x) => { if (!x.ok) console.log('FAIL ' + x.name, JSON.stringify(x.detail || '').slice(0, 300)); else console.log('PASS ' + x.name); });
  console.log((results.length - failed.length) + ' of ' + results.length + ' passed');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
