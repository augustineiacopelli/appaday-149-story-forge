  // ---------------------------------------------------------------- quest objectives
  // A quest may list things the player has to do before its giver will take the quest in. Each objective is one of:
  //   {type: 'defeat', trp, count}            win battles against the troop trp, count times (default 1) while the quest is open
  //   {type: 'collect', itm, qty, from, chance}  hold qty (default 1) of itm; from (a troop) optionally drops it, with chance
  //                                             (default 1) per win, only while the quest is open and fewer than qty are held
  //   {type: 'talk', npc}                     speak with the person npc while the quest is open
  // Defeat and talk are counted in a flag the engine derives from the quest and the objective's position, flg|obj|<qst>|<n>,
  // so a save keeps them like any other flag. Counting happens through record(), which a shell calls after a won battle
  // (type 'defeat') and when the player talks to someone (type 'talk'); drops() rolls the item drops of a won battle.
  // cond(idx, qst) is the condition tree "every objective is met", for a giver's turn in choice. Nothing here is a command:
  // the quest's own stages and the dialogue decide what the story does about it.
  var OBJ_TYPES = { defeat: 1, collect: 1, talk: 1 };
  function objFlagId(qst, n) { return structuralId('flg_', 'flg|obj|' + qst + '|' + n); }
  function objectivesOf(q, qid) {
    var list = Array.isArray(q.objectives) ? q.objectives : [], out = [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!isObj(o) || !OBJ_TYPES[o.type]) continue;
      var n = out.length, x = { type: o.type, flg: o.type === 'collect' ? null : objFlagId(qid, n), at: i };
      if (o.type === 'defeat') { x.trp = typeof o.trp === 'string' ? o.trp : ''; x.count = Math.max(1, intOr(o.count, 1)); }
      else if (o.type === 'talk') x.npc = typeof o.npc === 'string' ? o.npc : '';
      else {
        x.itm = typeof o.itm === 'string' ? o.itm : ''; x.qty = Math.max(1, intOr(o.qty, 1));
        x.from = typeof o.from === 'string' && o.from ? o.from : null;
        x.chance = typeof o.chance === 'number' && o.chance >= 0 && o.chance <= 1 ? o.chance : 1;
      }
      out.push(x);
    }
    return out;
  }
  function objOpen(state, idx, qst) {
    return evalCond({ op: 'all', of: [{ op: 'quest', qst: qst, is: 'started' }, { op: 'not', of: { op: 'quest', qst: qst, is: 'done' } }, { op: 'not', of: { op: 'quest', qst: qst, is: 'failed' } }] }, state, idx);
  }
  // The condition "every objective is met" for a quest, or null when it has none.
  function objCond(idx, qst) {
    var q = idx && idx.quests ? idx.quests[qst] : null;
    if (!q || !q.objectives.length) return null;
    var of = q.objectives.map(function (o) {
      if (o.type === 'defeat') return { op: 'flag', flg: o.flg, cmp: 'gte', value: o.count };
      if (o.type === 'talk') return { op: 'flag', flg: o.flg, cmp: 'gte', value: 1 };
      return { op: 'item', itm: o.itm, cmp: 'gte', value: o.qty };
    });
    return of.length === 1 ? of[0] : { op: 'all', of: of };
  }
  // ev {type: 'defeat', trp} or {type: 'talk', npc}. Counts it toward every open quest that asks for it. Returns the quests
  // whose count changed.
  function objRecord(state, idx, ev) {
    var hit = [];
    if (!isObj(ev) || !idx || !idx.quests) return hit;
    each(idx.quests, function (q, qst) {
      var touched = false;
      for (var i = 0; i < q.objectives.length; i++) {
        var o = q.objectives[i];
        if (o.type !== ev.type || (o.type === 'defeat' && o.trp !== ev.trp) || (o.type === 'talk' && o.npc !== ev.npc)) continue;
        if (!objOpen(state, idx, qst)) continue;
        var have = readFlag(state, idx, o.flg), cap = o.type === 'defeat' ? o.count : 1;
        if (have < cap) { writeFlag(state, idx, o.flg, have + 1); touched = true; }
      }
      if (touched) hit.push(qst);
    });
    return hit;
  }
  // After a won battle against trp: rolls each open collect objective that names trp as its source. roll is a function that
  // returns a number from 0 up to but not including 1 (the shell supplies one so a save replays the same). Gives the item
  // into the story state's items and returns [{itm, qty, qst}] for the shell to announce.
  function objDrops(state, idx, trp, roll) {
    var got = [];
    if (!idx || !idx.quests) return got;
    each(idx.quests, function (q, qst) {
      for (var i = 0; i < q.objectives.length; i++) {
        var o = q.objectives[i];
        if (o.type !== 'collect' || o.from !== trp || !objOpen(state, idx, qst)) continue;
        var held = intOr(state.items && state.items[o.itm], 0);
        if (held >= o.qty) continue;
        if ((typeof roll === 'function' ? roll() : 0) < o.chance) {
          state.items = isObj(state.items) ? state.items : {};
          state.items[o.itm] = Math.min(999, held + 1);
          got.push({ itm: o.itm, qty: 1, qst: qst });
        }
      }
    });
    return got;
  }
  // Where each objective stands: [{type, ref, have, need, done}] with ref the troop, item, or person.
  function objProgress(state, idx, qst) {
    var q = idx && idx.quests ? idx.quests[qst] : null, out = [];
    if (!q) return out;
    q.objectives.forEach(function (o) {
      if (o.type === 'collect') { var h = intOr(state.items && state.items[o.itm], 0); out.push({ type: 'collect', ref: o.itm, have: Math.min(h, o.qty), need: o.qty, done: h >= o.qty }); }
      else { var need = o.type === 'defeat' ? o.count : 1, have = Math.min(readFlag(state, idx, o.flg), need); out.push({ type: o.type, ref: o.type === 'defeat' ? o.trp : o.npc, have: have, need: need, done: have >= need }); }
    });
    return out;
  }
  // Lint for one quest record's objectives against the ids the story knows: [{path, level, code, message}].
  function objLint(q, idx, path) {
    var out = [], list = Array.isArray(q.objectives) ? q.objectives : [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i], pt = path + '.objectives[' + i + ']';
      if (isObj(o)) { o = copy(o); o.op = String(o.type) + ' objective'; o.type = o.type === undefined ? '' : o.type; }
      if (!isObj(o) || !OBJ_TYPES[String(o.type)]) { problem(out, pt, 'error', 'objective-type', 'An objective is defeat, collect, or talk.'); continue; }
      if (o.type === 'defeat') { needRef(o, 'trp', ['trp_'], idx, pt, out); if (o.count !== undefined && intOr(o.count, 0) < 1) problem(out, pt + '.count', 'error', 'range', 'count is 1 or more.'); }
      else if (o.type === 'talk') needRef(o, 'npc', ['npc_'], idx, pt, out);
      else {
        needRef(o, 'itm', ['itm_', 'eqp_'], idx, pt, out);
        if (o.qty !== undefined && intOr(o.qty, 0) < 1) problem(out, pt + '.qty', 'error', 'range', 'qty is 1 or more.');
        if (o.from) needRef(o, 'from', ['trp_'], idx, pt, out);
      }
    }
    return out;
  }
  // What the walk assumes: the party has done in the field whatever each open quest asks. Returns the state itself when no quest
  // is open with an unmet objective, otherwise a copy with each counter at its cap and each wanted item in hand. The walk and the
  // host's replay both call it before a conversation, so they agree; the game itself never does.
  function objSatisfied(state, idx) {
    if (!idx || !idx.quests) return state;
    var out = null;
    each(idx.quests, function (q, qst) {
      if (!q.objectives.length || !objOpen(state, idx, qst)) return;
      for (var i = 0; i < q.objectives.length; i++) {
        var o = q.objectives[i];
        if (o.type === 'collect') {
          if (intOr(state.items && state.items[o.itm], 0) >= o.qty) continue;
          out = out || copy(state);
          out.items = isObj(out.items) ? out.items : {};
          out.items[o.itm] = o.qty;
        } else {
          var cap = o.type === 'defeat' ? o.count : 1;
          if (readFlag(out || state, idx, o.flg) >= cap) continue;
          out = out || copy(state);
          writeFlag(out, idx, o.flg, cap);
        }
      }
    });
    return out || state;
  }
  S.objectives = { TYPES: ['defeat', 'collect', 'talk'], flagId: objFlagId, cond: objCond, record: objRecord, drops: objDrops, progress: objProgress, lint: objLint, open: objOpen, satisfied: objSatisfied };
