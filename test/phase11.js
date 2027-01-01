// Phase 11 acceptance: staging a cutscene. Stand-ins, people walking together, the ground a scene stands on, the staging
// check, and drafting with Claude (the network is never touched: Kit.claude is replaced). Run from test/.
'use strict';
const fs = require('fs');
const path = require('path');
const { boot149, wait } = require('./story');
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }
const text = fs.readFileSync(path.join(__dirname, 'out', 'demo148-bundle.json'), 'utf8');

(async () => {
  const r = await boot149();
  const { win } = r, { Kit, STORY, ENGINE_STORY: ES } = win, S = STORY.scenes;
  Kit.bundle.importText(text); await wait(20);
  const b = Kit.bundle.current(), chs = STORY.chapters(b), idx = STORY.engineIndex(b);
  const town = Object.values(b.world.records.map_).filter((m) => m.kind === 'town')[0];
  const looks = S.looks(b), look = looks[0];
  check('the Art stage offers looks for stand-ins', looks.length > 2 && looks.every((l) => !/:/.test(l)), looks);

  // ---- screenplay
  const src = ['GOTO ' + town.name + ' 17,28 up', 'PLACE Old Herald as ' + look + ' 17,20 down', 'PLACE Shade as ' + look + ' ghost 18,20 down', 'WALK Player + Old Herald slow: up 2 left', 'WALK Shade fast: down', 'FACE Old Herald right', 'REMOVE Old Herald'].join('\n');
  const p = S.parse(src, b);
  check('a stand-in, a ghost, a group walk and a pace parse', p.problems.length === 0 && p.cmds.length === 7, p.problems);
  check('they carry what the player needs', p.cmds[1].look === look && p.cmds[2].ghost === true && p.cmds[3].with[0] === 'Old Herald' && p.cmds[3].pace === 'slow' && p.cmds[3].path.join() === 'up,up,left', p.cmds);
  check('they round trip through the words', JSON.stringify(S.parse(S.format(p.cmds, b), b).cmds) === JSON.stringify(p.cmds), S.format(p.cmds, b));
  check('they lint clean in the engine', ES.cmd.lint(p.cmds, idx, 'x').filter((x) => x.level === 'error').length === 0, ES.cmd.lint(p.cmds, idx, 'x'));
  check('each command knows its line', S.parse('# note\n\nWAIT 10\nWAIT 20', b).lines.join() === '3,4');
  check('a stand-in without a look is refused with the looks listed', /needs a look/.test((S.parse('PLACE Nobody 3,3 down', b).problems[0] || {}).message));
  check('an unknown look is refused', /no look called/i.test((S.parse('PLACE Nobody as zeppelin 3,3 down', b).problems[0] || {}).message));
  check('the engine refuses a stand-in with no look, a bad pace and a bad with', ES.cmd.lint([{ op: 'spawn', chr: 'Nobody', at: [1, 1] }, { op: 'moveActor', who: 'player', path: ['up'], pace: 'warp', with: 'x' }], idx, 'x').filter((x) => x.level === 'error').length === 3);

  // ---- people who may never have joined
  const rs = STORY.rules('chr_', b), friend = rs[1], ep = 'chr_' + friend.id.slice(4);
  const ws = ['WITH ' + friend.name + ': PLACE ' + friend.name + ' 17,20 down', 'WITH ' + friend.name + ': SAY ' + friend.name + ': Here!', 'WITHOUT ' + friend.name + ': NARRATE: The chair is empty.', 'WAIT 10'].join('\n'), wp = S.parse(ws, b);
  check('WITH and WITHOUT mark the line they stand before', !wp.problems.length && wp.cmds[0].ifIn === ep && wp.cmds[1].ifIn === ep && wp.cmds[2].ifOut === ep && !wp.cmds[3].ifIn, wp);
  check('they round trip through the words', S.format(wp.cmds, b) === ws, S.format(wp.cmds, b));
  check('WITH someone who cannot join is refused', /can join the party/.test((S.parse('WITH Nobody: WAIT 10', b).problems[0] || {}).message));
  check('they lint clean, and a wrong one does not', !ES.cmd.lint(wp.cmds, idx, 'x').some((x) => x.level === 'error') && ES.cmd.lint([{ op: 'wait', frames: 10, ifIn: 'chr_nobody_zz99' }], idx, 'x').some((x) => x.level === 'error'));
  const gi = Object.assign({}, idx, { events: Object.assign({}, idx.events, { evt_zz_party: { id: 'evt_zz_party', trigger: 'call', pages: [{ cmds: wp.cmds }] } }) });
  const ran = (party) => ES.run.play(Object.assign({}, ES.state.create(gi, {}), { party }), 'evt_zz_party', gi).effects.map((e) => e.kind).join();
  check('a scene plays the lines for who is there', /^spawn,text,wait/.test(ran([ep])) && /^text,wait/.test(ran([])), [ran([ep]), ran([])]);
  const pal = rs[2], many = 'WITH ' + friend.name + ', ' + pal.name + ': WAIT 10\nWITHOUT ' + friend.name + ', ' + pal.name + ': SHAKE 1 40', mp = S.parse(many, b);
  gi.events.evt_zz_party.pages[0].cmds = mp.cmds;
  check('several names: WITH is any of them, WITHOUT is none of them', !mp.problems.length && S.format(mp.cmds, b) === many && !ES.cmd.lint(mp.cmds, idx, 'x').some((x) => x.level === 'error') && /^wait/.test(ran([pal.id])) && /^shake/.test(ran([])), [mp, ran([pal.id]), ran([])]);
  check('the engine has a party condition', ES.cond.eval({ op: 'party', chr: ep }, { party: [ep] }, idx) === true && ES.cond.eval({ op: 'party', chr: ep }, { party: [] }, idx) === false && ES.cond.lint({ op: 'party', chr: 'chr_nobody_zz99' }, idx, 'x').some((x) => x.level === 'error'));
  check('it is worded plainly', STORY.events.condText({ op: 'party', chr: ep }) === friend.name + ' is in the party', STORY.events.condText({ op: 'party', chr: ep }));
  check('only characters a condition asks about tell two states apart', ES.walk.abstract({ party: ['chr_b', 'chr_a'], gil: 5 }, { chr_a: 1 }).party.join() === 'chr_a' && ES.walk.partyAsked({ events: { e: { pages: [{ cmds: [{ op: 'if', cond: { op: 'party', chr: 'chr_q' } }, { op: 'party', chr: 'chr_r', act: 'join' }] }] } } }).chr_q === 1);

  // ---- ground
  const g = S.ground(town.id, b), grid = S.grid(town.id, b);
  check('the ground of a town is rebuilt at its own size', g && g.w === town.w && g.h === town.h && grid.rows.length === town.h && grid.rows[0].length === town.w, g && [g.w, g.h]);
  check('its ways out are marked', (town.exits || []).every((e) => grid.rows[e.at[1]][e.at[0]] === 'E'), town.exits);
  const npcs = Object.values(b.world.records.npc_).filter((n) => n.map === town.id);
  check('people are marked, and each stands on open ground', npcs.length > 0 && npcs.every((n) => grid.rows[n.at[1]][n.at[0]] === 'n' && g.at(n.at[0], n.at[1]) === 'open'), npcs.map((n) => [n.at, g.at(n.at[0], n.at[1])]));
  const ow = Object.values(b.world.records.map_).filter((m) => m.kind === 'overworld')[0], og = S.ground(ow.id, b);
  check('the overworld start is open on foot and dry for a ship', og.at(ow.start[0], ow.start[1]) === 'open' && og.at(ow.start[0], ow.start[1], 'ship') === 'wall');
  check('a map that does not exist has no ground', S.ground('map_nope', b) === null);

  // ---- staging check
  const open = []; for (let y = 1; y < g.h - 1; y++) for (let x = 1; x < g.w - 1; x++) if ([0, 1, 2, 3].every((k) => grid.rows[y][x + k] === '.')) { open.push([x, y]); }
  const [ox, oy] = open[0]; let wall = null; for (let y = 0; y < g.h && !wall; y++) for (let x = 0; x < g.w; x++) if (grid.rows[y][x] === '#') { wall = [x, y]; break; }
  const notes = (t, o) => { const q = S.parse(t, b); if (q.problems.length) return ['PARSE ' + q.problems[0].message]; return S.stage(q.cmds, b, Object.assign({ lines: q.lines, chapter: chs[0].id }, o)).map((n) => n.message); };
  const go = 'GOTO ' + town.name + ' ' + ox + ',' + oy + ' right\n';
  check('a sound scene has no notes', notes('FADE out 20\n' + go + 'PLACE Herald as ' + look + ' ' + (ox + 2) + ',' + oy + ' left\nFADE in 30\nWALK Player: right\nCAMERA ' + ox + ',' + oy + ' 30\nCAMERA BACK 30').length === 0, notes('FADE out 20\n' + go + 'PLACE Herald as ' + look + ' ' + (ox + 2) + ',' + oy + ' left\nFADE in 30\nWALK Player: right\nCAMERA ' + ox + ',' + oy + ' 30\nCAMERA BACK 30'));
  const bad = [
    ['standing in a wall', 'GOTO ' + town.name + ' ' + wall.join(',') + ' up', /wall/], ['placing in a wall', go + 'PLACE Herald as ' + look + ' ' + wall.join(',') + ' up', /placed on a wall/],
    ['placing on the player', go + 'PLACE Herald as ' + look + ' ' + ox + ',' + oy + ' up', /stands/], ['walking through someone', go + 'PLACE Herald as ' + look + ' ' + (ox + 1) + ',' + oy + ' up\nWALK Player: right 2', /walks through Herald/],
    ['walking off the map', go + 'WALK Player: up 60', /Line 2.*walks (into|through)/], ['someone never placed', go + 'WALK Herald: up', /not on the stage/], ['removing no one', go + 'REMOVE Herald', /never placed/],
    ['a camera left away', go + 'CAMERA ' + ox + ',' + oy + ' 30', /camera never comes back/], ['a black ending', go + 'FADE out 30', /black screen/], ['a missing map', 'GOTO Atlantis 1,1 up', /no map called Atlantis/],
    ['a ship in a town', go + 'BOARD ship', /only shows on the overworld/], ['words in the dark', 'FADE out 20\n' + go + 'NARRATE: Hello.\nFADE in 20', /screen is black/]
  ];
  bad.forEach(([n, t, re]) => { const got = notes(t); check('the check catches ' + n, got.some((m) => re.test(m)), got); });
  const walkers = notes(go + 'PLACE Herald as ' + look + ' ' + (ox + 1) + ',' + oy + ' right\nWALK Player + Herald: right 2');
  check('people walking together do not walk through each other', walkers.length === 0, walkers);
  // ---- finding the way
  const inside = npcs.filter((n) => n.at[1] > 1 && grid.rows[n.at[1] + 1] !== undefined)[0];
  const far = open[open.length - 1], wt = S.parse(go + 'WALK Player: to ' + far.join(','), b), wc = wt.cmds[1];
  const walk = (at, path) => path.reduce((p, d) => [p[0] + (d === 'left' ? -1 : d === 'right' ? 1 : 0), p[1] + (d === 'up' ? -1 : d === 'down' ? 1 : 0)], at);
  check('WALK to finds a clear way across the town', !wt.problems.length && walk([ox, oy], wc.path).join() === far.join() && !S.stage(wt.cmds, b, {}).length, [wt.problems, wc && wc.path.length, S.stage(wt.cmds, b, {})]);
  check('and keeps the cell in its words', S.format(wt.cmds, b).split('\n')[1] === 'WALK Player: to ' + far.join(','));
  const gp = S.parse(go + 'PLACE Herald as ' + look + ' ' + (ox + 1) + ',' + oy + ' right\nWALK Player + Herald: to ' + far.join(','), b);
  check('a group finds a way that is clear for everyone', !gp.problems.length && !S.stage(gp.cmds, b, {}).length, [S.format(gp.cmds, b), S.stage(gp.cmds, b, {})]);
  check('WALK to without a map, or without the person, is refused with the reason', /no GOTO/.test((S.parse('WALK Player: to 3,3', b).problems[0] || {}).message) && /PLACE them first/.test((S.parse(go + 'WALK Herald: to 3,3', b).problems[0] || {}).message));
  check('a cell no one can reach is noted', notes(go + 'WALK Player: to ' + wall.join(',')).some((m) => /cannot get to|no way to/.test(m)) && notes(go + 'WALK Player: to ' + inside.at[0] + ',' + inside.at[1]).some((m) => /cannot get to/.test(m)), notes(go + 'WALK Player: to ' + inside.at.join(',')));
  const wreck = S.parse(go + 'PLACE Herald as ' + look + ' ' + wall.join(',') + ' up\nPLACE Page as ' + look + ' ' + ox + ',' + oy + ' up\nWALK Player: right 3 up 40', b), mended = S.direct(wreck.cmds, wreck.lines, b, true);
  check('mending moves people out of walls and around what is in the way', S.stage(wreck.cmds, b, {}).length >= 3 && S.stage(mended.cmds, b, {}).length === 0, [S.stage(wreck.cmds, b, {}), S.stage(mended.cmds, b, {}), S.format(mended.cmds, b)]);
  const lead = S.leader(b);
  check('the leader is on screen already, so placing them is noted, and their name moves the player', !lead || (notes(go + 'PLACE ' + lead.name + ' ' + (ox + 2) + ',' + oy + ' up').some((m) => /twice/.test(m)) && notes(go + 'WALK ' + lead.name + ': right').length === 0), lead && lead.name);
  const other = STORY.rules('chr_', b).filter((c) => !lead || c.id !== lead.id)[0];
  if (other && chs.length > 1) { const keep = other.joinsChapter; other.joinsChapter = chs[chs.length - 1].id; check('someone who has not joined yet is noted', notes(go + 'PLACE ' + other.name + ' ' + (ox + 2) + ',' + oy + ' up').some((m) => /does not join until/.test(m))); if (keep) other.joinsChapter = keep; else delete other.joinsChapter; }

  // ---- drafting
  const made = S.add({ name: 'The Herald', chapter: chs[0].id, text: 'CARD narration: ...' }, b), id = made.record.id;
  const pr = S.draftPrompt({ chapter: chs[0].id, map: town.id, wish: 'A herald arrives.' }, b);
  check('the prompt carries the request, the chapter, the looks and the map rows', /A herald arrives/.test(pr.user) && pr.user.includes(chs[0].name) && pr.user.includes(look) && grid.rows.every((row) => pr.user.includes(row)), pr.user.length);
  check('a change carries the scene as it stands', /The scene as it stands:\nWAIT 5/.test(S.draftPrompt({ chapter: chs[0].id, map: town.id, wish: 'Slower.', text: 'WAIT 5' }, b).user));
  check('the overworld is shown in part', /only the part around the scene/.test(S.draftPrompt({ chapter: chs[0].id, map: ow.id, wish: 'x' }, b).user));
  check('a reply is cleaned of fences, curly quotes and dashes', S.cleanReply('Here:\n```\nSAY A: It\u2019s dark \u2014 go.\n```') === "SAY A: It's dark, go.");
  const calls = [], real = Kit.claude, good = 'FADE out 20\n' + go + 'PLACE Herald as ' + look + ' ' + (ox + 2) + ',' + oy + ' left\nFADE in 30\nSAY Herald: The Beacon is dark.';
  let replies = [];
  const fake = async (o) => { calls.push(JSON.parse(JSON.stringify(o))); const t = replies.shift(); if (t instanceof Error) throw t; return { text: t }; };
  Kit.claude = Object.assign(fake, { NO_KEY_MSG: real.NO_KEY_MSG });
  Kit.ai.hasKey = () => false;
  check('without a key nothing is sent', (await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b)) === null && calls.length === 0);
  Kit.ai.hasKey = () => true;
  replies = [good]; let d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x', tier: 'opus' }, b);
  check('a sound draft takes one call, at the tier asked for', d.ok && d.tries === 1 && !d.notes.length && calls.length === 1 && calls[0].tier === 'opus', d);
  calls.length = 0; replies = [go + 'DANCE Herald', go + 'PLACE Herald as ' + look + ' ' + ox + ',' + (oy) + ' left\nCAMERA 2,2 30', good]; d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b);
  check('a bad line, then a lost camera, are sent back and mended', d.ok && d.tries === 3 && d.text === good.trim() && /DANCE/.test(calls[1].messages[2].content) && /camera never/.test(calls[2].messages[2].content) && /After line 2: .*Herald /.test(calls[2].messages[2].content) && calls[2].messages.length === 3, [d, calls.length]);
  calls.length = 0; replies = [go + 'DANCE Herald', go + 'DANCE Herald', go + 'DANCE Herald']; d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b);
  check('it stops after three and says what is still wrong', !d.ok && d.tries === 3 && calls.length === 3 && d.problems.length === 1, d);
  replies = [go + 'PLACE Herald as ' + look + ' ' + wall.join(',') + ' up']; calls.length = 0; d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b);
  check('someone in a wall is moved without asking again', d.ok && d.tries === 1 && !d.notes.length && calls.length === 1, d);
  replies = [go + 'PLACE Herald as ' + look + ' ' + (ox + 2) + ',' + oy + ' left\nWALK Player: to ' + wall.join(',')]; calls.length = 0; d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b);
  check('a walk to a cell no one can reach is settled without asking again', d.ok && calls.length === 1 && !d.problems.length && !d.notes.length, d);
  replies = [go + 'CAMERA 2,2 30', new Error('offline')]; d = await S.draft({ chapter: chs[0].id, map: town.id, wish: 'x' }, b);
  check('a repair that never arrives keeps the draft', d.ok && d.notes.length === 1, d);
  check('drafting saves nothing', S.format(S.cmdsOf(b.story.records.evt_[id]), b) === 'CARD narration: ...', S.format(S.cmdsOf(b.story.records.evt_[id]), b));

  // ---- the box on the Scenes tab
  STORY.scenesUi.open[id] = true; Kit.go('scenes'); await wait(30);
  const item = () => win.document.querySelector('[data-scene="' + id + '"]'), q = (s) => item().querySelector(s), btn = (t) => [...item().querySelectorAll('button')].filter((x) => x.textContent.trim() === t)[0];
  check('the scene has a draft box, and no play button without a player', !!q('.sc-draft') && !!btn('Write a new draft') && !!btn('Change this scene') && !btn('Save and play'));
  q('.sc-draft textarea').value = 'A herald arrives.'; q('.sc-draft textarea').dispatchEvent(new win.Event('input'));
  replies = [good]; btn('Write a new draft').click(); await wait(60);
  check('a draft lands in the screenplay, unsaved', q('.sc-script').value === good.trim() && S.cmdsOf(b.story.records.evt_[id]).length === 1 && /looks clear/.test(q('.sc-check').textContent), q('.sc-script').value);
  btn('Take the draft back').click();
  check('it can be taken back', q('.sc-script').value === 'CARD narration: ...');
  replies = [good]; btn('Change this scene').click(); await wait(60);
  check('a change is asked for with the words in the box', /The scene as it stands:\nCARD narration: \.\.\./.test(calls[calls.length - 1].messages[0].content));
  btn('Save scene').click(); await wait(30);
  check('saving keeps it', S.format(S.cmdsOf(b.story.records.evt_[id]), b).split('\n').length === good.split('\n').length && b.story.records.evt_[id].kind === 'scene', S.format(S.cmdsOf(b.story.records.evt_[id]), b));
  Kit.claude = real;
  check('no page errors', !(r.errors || []).length, r.errors);
  const bads = results.filter((x) => !x.ok);
  results.forEach((x) => { if (!x.ok) console.log('FAIL ' + x.name + ' :: ' + JSON.stringify(x.detail === undefined ? '' : x.detail).slice(0, 600)); });
  console.log((results.length - bads.length) + ' of ' + results.length + ' checks passed');
  process.exit(bads.length ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(1); });
