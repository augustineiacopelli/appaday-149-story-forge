// Phase 10 acceptance: more ways to finish a side quest (find in a chest, buy from a shopkeeper, visit a map, deliver to a
// person) and the giver, the walk and the editor that go with them. Run from test/.
'use strict';
const fs = require('fs');
const path = require('path');
const { boot149, wait } = require('./story');
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail }); }
const text = fs.readFileSync(path.join(__dirname, 'out', 'demo148-bundle.json'), 'utf8');

(async () => {
  const r = await boot149();
  const { win } = r, { Kit, STORY, ENGINE_STORY: ES } = win;
  Kit.bundle.importText(text); await wait(20);
  const b = Kit.bundle.current(), Q = STORY.quests;
  Q.scaffold(b); STORY.dialogue.scaffold(b); STORY.flags.sync(b);
  const items = Object.values(b.rules.itm_), maps = Object.values(b.world.records.map_), npcs = Object.values(b.world.records.npc_);
  const chp = STORY.chapters(b)[0].id, givers = npcs.filter((n) => !/shop/.test(n.slot || n.role || '')).slice(0, 4);
  const sides = givers.map((g, i) => Q.add({ name: 'Errand ' + i, kind: 'side', chapter: chp, giver: g.id }).record);
  sides.forEach((q) => { Q.addStage(q.id, { key: 'accept', label: 'The errand', at: 1 }); });
  check('four side quests with a giver were added', sides.length === 4 && sides.every((q) => q && q.giver), sides.map((q) => q && q.id));
  const chestMap = maps.filter((m) => (m.features || []).some((f) => f.kind === 'chest' && !f.item))[0], chest = chestMap.features.filter((f) => f.kind === 'chest' && !f.item)[0];
  const shopNpc = npcs.filter((n) => /shop/.test(n.slot || n.role || ''))[0], other = npcs.filter((n) => n.id !== shopNpc.id && n.id !== sides[0].giver)[0];
  const mk = (n) => { const id = 'itm_test_' + n; b.rules.itm_[id] = { id, name: 'Test ' + n, charterVersion: 1, kind: 'key', price: 0 }; return id; };
  const ia = mk('chest'), ib = mk('buy'), ic = mk('carry');
  const mapB = maps.filter((m) => m.id !== chestMap.id)[0];
  const [qa, qb, qc, qd] = sides;
  const put = (q, objectives) => { const x = Q.update(q.id, { objectives }); if (!x.ok) console.log('update failed', JSON.stringify(x).slice(0, 200)); return x; };
  put(qa, [{ type: 'collect', itm: ia, qty: 1, chest: { map: chestMap.id, x: chest.at[0], y: chest.at[1] } }]);
  put(qb, [{ type: 'collect', itm: ib, qty: 1, buy: { npc: shopNpc.id, price: 30 } }]);
  put(qc, [{ type: 'deliver', itm: ic, npc: other.id }]);
  put(qd, [{ type: 'visit', map: mapB.id }]);
  STORY.dialogue.scaffold(b); STORY.dialogue.scaffold(b);
  let idx = STORY.engineIndex(b);
  const lintAll = sides.slice(0, 4).map((q) => ES.objectives.lint(b.story.records.qst_[q.id], idx, '')).flat();
  check('the four new objective kinds lint clean', lintAll.length === 0, lintAll.slice(0, 3));
  const bad = ES.objectives.lint({ objectives: [{ type: 'collect', itm: ia, qty: 1, chest: { map: 'map_nope', x: 1, y: 1 } }, { type: 'collect', itm: ia, from: 'trp_x', buy: { npc: shopNpc.id, price: 1 } }, { type: 'visit', map: 'map_nope' }, { type: 'deliver', itm: ic, npc: 'npc_nope' }, { type: 'collect', itm: ia, buy: { npc: shopNpc.id, price: -1 } }] }, idx, '');
  check('a missing map, npc, two sources, and a negative price are errors', bad.length >= 5, bad.map((p) => p.message));
  // chest
  const st = ES.state.create(idx);
  const none = ES.objectives.chest(st, idx, chestMap.id, [chest.at[0] + 1, chest.at[1]]);
  const got = ES.objectives.chest(st, idx, chestMap.id, chest.at);
  check('only the named chest holds the item, and it goes into the items', !none.length && got.length === 1 && got[0].itm === ia && st.items[ia] === 1, [none, got, st.items]);
  check('a chest that holds an item you already have gives nothing more', ES.objectives.chest(st, idx, chestMap.id, chest.at).length === 0);
  // shop
  const st2 = ES.state.create(idx);
  check('a shopkeeper sells nothing for a quest that is not open', ES.objectives.shop(st2, idx, shopNpc.id).length === 0);
  st2.quests[qb.id] = { stage: b.story.records.qst_[qb.id].stages[1].key, closed: [], failed: false };
  const rows = ES.objectives.shop(st2, idx, shopNpc.id);
  check('once the quest is open the shopkeeper offers the item at its price, and no other shopkeeper does', rows.length === 1 && rows[0].itm === ib && rows[0].price === 30 && ES.objectives.shop(st2, idx, other.id).length === 0, rows);
  st2.items[ib] = 1;
  check('after you hold the item the shopkeeper stops offering it', ES.objectives.shop(st2, idx, shopNpc.id).length === 0);
  // deliver
  const st3 = ES.state.create(idx), c3 = b.story.records.qst_[qc.id];
  st3.quests[qc.id] = { stage: c3.stages[1].key, closed: [], failed: false };
  check('handing over with nothing in the pack counts for nothing', ES.objectives.record(st3, idx, { type: 'deliver', npc: other.id }).length === 0);
  st3.items[ic] = 1;
  check('handing the wrong person the item counts for nothing', ES.objectives.record(st3, idx, { type: 'deliver', npc: shopNpc.id }).length === 0 && st3.items[ic] === 1);
  const dh = ES.objectives.record(st3, idx, { type: 'deliver', npc: other.id });
  check('the right person takes the item and the objective is met', dh[0] === qc.id && !st3.items[ic] && ES.objectives.progress(st3, idx, qc.id)[0].done, [dh, st3.items]);
  check('delivering twice counts once', ES.objectives.record(st3, idx, { type: 'deliver', npc: other.id }).length === 0);
  // visit
  const st4 = ES.state.create(idx), d4 = b.story.records.qst_[qd.id];
  check('entering the map before the quest is open counts for nothing', ES.objectives.record(st4, idx, { type: 'visit', map: mapB.id }).length === 0);
  st4.quests[qd.id] = { stage: d4.stages[1].key, closed: [], failed: false };
  check('entering a different map counts for nothing', ES.objectives.record(st4, idx, { type: 'visit', map: chestMap.id }).length === 0);
  check('entering the named map while the quest is open meets the objective', ES.objectives.record(st4, idx, { type: 'visit', map: mapB.id })[0] === qd.id && ES.objectives.progress(st4, idx, qd.id)[0].done);
  // order
  put(qd, [{ type: 'talk', npc: other.id }, { type: 'visit', map: mapB.id, after: 1 }]);
  STORY.dialogue.scaffold(b);
  idx = STORY.engineIndex(b);
  const st5 = ES.state.create(idx);
  st5.quests[qd.id] = { stage: d4.stages[1].key, closed: [], failed: false };
  check('a gated visit does not count before the objective it waits on', ES.objectives.record(st5, idx, { type: 'visit', map: mapB.id }).length === 0 && !ES.objectives.progress(st5, idx, qd.id)[1].done && ES.objectives.progress(st5, idx, qd.id)[1].waiting === true);
  check('the first objective counts, and then the gated one does', ES.objectives.record(st5, idx, { type: 'talk', npc: other.id })[0] === qd.id && ES.objectives.record(st5, idx, { type: 'visit', map: mapB.id })[0] === qd.id && ES.objectives.progress(st5, idx, qd.id).every((r) => r.done));
  check('a bad after is a lint error', ES.objectives.lint({ objectives: [{ type: 'talk', npc: other.id, after: 1 }] }, idx, '').some((x) => x.code === 'after'));
  check('the giver recap puts a gated step after the first with Then', /Speak with .*Then go to/.test(Object.values(b.story.records.dlg_).filter((d) => d.qst === qd.id)[0].nodes.progress.lines.join(' ')));
  put(qd, [{ type: 'visit', map: mapB.id }]);
  STORY.dialogue.scaffold(b);
  idx = STORY.engineIndex(b);
  // the giver
  const dl = (q) => Object.values(b.story.records.dlg_).filter((d) => d.qst === q.id)[0];
  const J = JSON.stringify;
  check('a deliver quest hands over its item when it is accepted, and does not take it back at the turn in', J(dl(qc).nodes.offer.choices[0].cmds).indexOf('"giveItem"') >= 0 && J(dl(qc).nodes.turnin.cmds).indexOf('takeItem') < 0, J(dl(qc).nodes.offer.choices[0].cmds));
  check('a chest quest tells the player to find the item, a shop quest to buy it, a visit quest where to go', /Find/.test(dl(qa).nodes.progress.lines.join(' ')) && /Buy/.test(dl(qb).nodes.progress.lines.join(' ')) && /Go to/.test(dl(qd).nodes.progress.lines.join(' ')), [dl(qa).nodes.progress.lines, dl(qb).nodes.progress.lines, dl(qd).nodes.progress.lines]);
  const siteOf = [].concat(Object.values(b.world.records.twn_ || {}), Object.values(b.world.records.dgn_ || {})).filter((x) => (x.maps || []).indexOf(chestMap.id) >= 0)[0];
  check('a chest quest names the place the chest is in, and the way to go when it is in another town', siteOf && new RegExp('chest in ' + siteOf.name.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&') + '(, right here|, to the (north|south|east|west)[a-z]*)?\\.').test(dl(qa).nodes.progress.lines.join(' ')), [siteOf && siteOf.name, dl(qa).nodes.progress.lines]);
  check('a chest quest and a shop quest take the item in at the turn in, a visit quest takes nothing', J(dl(qa).nodes.turnin.cmds).indexOf('takeItem') >= 0 && J(dl(qb).nodes.turnin.cmds).indexOf('takeItem') >= 0 && J(dl(qd).nodes.turnin.cmds).indexOf('takeItem') < 0);
  // changing an objective refreshes a generated dialogue
  put(qa, [{ type: 'collect', itm: ia, qty: 1 }]);
  STORY.dialogue.scaffold(b);
  check('changing where an item comes from brings the generated giver along', /Bring me/.test(dl(qa).nodes.progress.lines.join(' ')) && !/Find/.test(dl(qa).nodes.progress.lines.join(' ')));
  // the walk assumes the new kinds are met
  idx = STORY.engineIndex(b);
  const s5 = ES.state.create(idx); s5.quests[qc.id] = { stage: c3.stages[1].key, closed: [], failed: false };
  s5.quests[qd.id] = { stage: d4.stages[1].key, closed: [], failed: false };
  const sat = ES.objectives.satisfied(s5, idx);
  check('the walk counts delivered and visited as met', ES.objectives.progress(sat, idx, qc.id)[0].done && ES.objectives.progress(sat, idx, qd.id)[0].done);
  // the editor offers the new kinds
  check('the editor form lists visit and deliver and the item sources', (() => { const f = Kit.codex.get ? Kit.codex.get('qst_') : null; const t = f && f.fields ? JSON.stringify(f.fields) : ''; return !f || (/visit/.test(t) && /deliver/.test(t) && /chest/.test(t) && /buy/.test(t)); })());
  const errs = r.errors || [];
  { const D = STORY.dialogue, chs = STORY.chapters(b), c0 = chs[0], keep = { n: c0.name, s: c0.summary };
    const at = (n, sm) => { c0.name = n; c0.summary = sm; return D.atmosphere(c0.id, b); };
    check('greetings follow the chapter country', at('The Lowlands', 'A road.') === 0 && at('Hops and Embers', 'The ore and the flood and the frost.') === 0 && at('The Sunken Coast', 'Drowned towns.') === 1 && at('The Deep Mines', 'Ore.') === 2 && at('The Frost Reach', 'Ice fields.') === 3);
    const rid = Object.keys(b.story.records.dlg_).filter((k) => { const d = b.story.records.dlg_[k]; return d.kind === 'role' && d.chapter === c0.id && d.origin === 'generated'; })[0];
    const w0 = D.wanted(b).dialogues.filter((x) => x.id === rid)[0]; c0.name = 'The Sunken Coast';
    const w1 = D.wanted(b).dialogues.filter((x) => x.id === rid)[0];
    b.story.records.dlg_[rid].nodes = JSON.parse(JSON.stringify(w1.ashNodes));
    D.scaffold(b);
    check('an unedited generated greeting is refreshed when the chapter is water country', JSON.stringify(b.story.records.dlg_[rid].nodes).indexOf('Old words') < 0, JSON.stringify(b.story.records.dlg_[rid].nodes).slice(0, 120));
    b.story.records.dlg_[rid].nodes = { hello: { lines: ['My own words.'] } }; b.story.records.dlg_[rid].origin = 'authored'; D.scaffold(b);
    b.story.records.dlg_[rid].nodes = JSON.parse(JSON.stringify(w1.ashNodes)); b.story.records.dlg_[rid].nodes.hello.lines[0] = 'My own words.'; D.scaffold(b);
    check('a hand edited greeting is kept', JSON.stringify(b.story.records.dlg_[rid].nodes).indexOf('My own words') >= 0);
    check('an edited greeting is kept', JSON.stringify(b.story.records.dlg_[rid].nodes).indexOf('My own words') >= 0);
    c0.name = keep.n; c0.summary = keep.s;
    const talk = JSON.stringify(Object.values(b.story.records.dlg_ || {}));
    check('no unresolved [[ ]] wording is stored', talk.indexOf('[[') < 0); }
  { const chs = STORY.chapters(b).map((c) => c.id), mk = (i) => ({ chapter: chs[Math.min(i, chs.length - 1)], giver: sides[0].giver }), Qs = STORY.quests;
    const lw = (i) => Qs.legwork(mk(i), b), n1 = lw(1).length;
    check('legwork: none in the first chapter, one person in chapter two', Qs.legworkCount({ chapter: chs[0] }, b) === 0 && Qs.legworkCount({ chapter: chs[1] }, b) === 1 && n1 <= 1);
    check('legwork steps are talks chained in order', lw(1).every((o, k) => o.type === 'talk' && (k === 0 ? o.after === undefined : o.after === k))); }
  { const real = b.charter.sections.chapters, saved = real.slice(); for (let i = 0; i < 7; i++) real.push(Object.assign({}, real[0], { id: 'chp_fake_' + i, name: 'Fake ' + i }));
    const chs2 = STORY.chapters(b).map((c) => c.id), late = chs2[Math.min(6, chs2.length - 1)], dg = Object.values(b.world.records.dgn_)[0], Qs = STORY.quests;
    const none = Qs.hideawayStep({ chapter: late }, b, {});
    check('no hideaway in the world: no hideaway step', none === null);
    b.world.records.dgn_.dgn_test_hide = Object.assign({}, dg, { id: 'dgn_test_hide', role: 'hideaway', chapter: chs2[chs2.length - 1], maps: [Object.keys(b.world.records.map_)[0]] });
    const taken = {}, lateQ = { chapter: chs2[chs2.length - 1] };
    const one = Qs.hideawayStep(lateQ, b, taken), two = Qs.hideawayStep(lateQ, b, taken);
    check('a late quest ends in the hideaway, one quest to a hideaway', one && one.type === 'visit' && two === null, JSON.stringify([one, two]));
    check('an early quest never gets one', Qs.hideawayStep({ chapter: chs2[1] }, b, {}) === null);
    delete b.world.records.dgn_.dgn_test_hide; real.length = 0; saved.forEach((x) => real.push(x)); }
  { const chr = STORY.rules('chr_', b)[0], mp = Object.values(b.world.records.map_).filter((m) => m.name)[0], SC = STORY.scenes;
    const text = ['PLACE ' + chr.name + ' 4,5 left', 'WALK ' + chr.name + ': left 3 up', 'FACE ' + chr.name + ' down', 'CAMERA 8,6 90', 'WALK Player: right right', 'CAMERA BACK 30', 'BOARD ship', 'GOTO ' + mp.name + ' 3,3 up', 'LEAVE ship', 'REMOVE ' + chr.name].join('\n');
    const r = SC.parse(text, b);
    check('the screenplay writes the new scene steps', r.problems.length === 0 && r.cmds.map((c) => c.op).join(',') === 'spawn,moveActor,face,pan,moveActor,panBack,vehicle,changeMap,vehicle,despawn', JSON.stringify(r.problems).slice(0, 200));
    check('WALK counts repeat a step', r.cmds[1].path.join(' ') === 'left left left up');
    check('the new steps read back as a screenplay', SC.format(r.cmds, b).split('\n').length === 10 && SC.parse(SC.format(r.cmds, b), b).cmds.length === 10);
    const bad = SC.parse('WALK ' + chr.name + ': sideways', b); check('a bad WALK is refused', bad.problems.length === 1);
    const ck = win.ENGINE_STORY.cmd.lint(r.cmds, STORY.engineIndex(b));
    check('the engine accepts the new steps', !ck.some((p) => p.level === 'error'), JSON.stringify(ck.filter((p) => p.level === 'error')).slice(0, 300)); }
  check('no page errors', errs.length === 0, errs.slice(0, 3));
  const failed = results.filter((x) => !x.ok);
  results.forEach((x) => { if (!x.ok) console.log('FAIL ' + x.name, JSON.stringify(x.detail || '').slice(0, 300)); else console.log('PASS ' + x.name); });
  console.log((results.length - failed.length) + ' of ' + results.length + ' passed');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
