  // ---------------------------------------------------------------- quest objectives
  // A quest may list things the player has to do before its giver will take the quest in. Each objective is one of:
  //   {type: 'defeat', trp, count}            win battles against the troop trp, count times (default 1) while the quest is open
  //   {type: 'collect', itm, qty, from, chance}  hold qty (default 1) of itm; from (a troop) optionally drops it, with chance
  //                                             (default 1) per win, only while the quest is open and fewer than qty are held
  //   {type: 'talk', npc}                     speak with the person npc while the quest is open
  //   {type: 'visit', map}                    walk into the map while the quest is open
  //   {type: 'deliver', itm, npc}             hand the item itm to the person npc (the giver hands it over when the quest is accepted)
  // A collect objective names at most one place the item comes from: from (a troop's drop), chest {map, at} (the treasure chest
  // at that cell holds it in place of its usual loot), or buy {npc, price} (that shopkeeper sells one while the quest is open).
  // Defeat and talk are counted in a flag the engine derives from the quest and the objective's position, flg|obj|<qst>|<n>,
  // so a save keeps them like any other flag. Counting happens through record(), which a shell calls after a won battle
  // (type 'defeat') and when the player talks to someone (type 'talk'); drops() rolls the item drops of a won battle.
  // cond(idx, qst) is the condition tree "every objective is met", for a giver's turn in choice. Nothing here is a command:
  // the quest's own stages and the dialogue decide what the story does about it.
  //   Any objective may add after: N (1 or more), the position in the list of another objective that must be met first. Until it is,
  //   this one does not count: a talk is not recorded, a drop does not roll, a shop does not stock it. (A chest still opens as it always did.)
  var OBJ_TYPES = { defeat: 1, collect: 1, talk: 1, visit: 1, deliver: 1 };
  // A chest is {map, x, y} (or {map, at: [x, y]}); null when it is neither.
  function chestOf(c) {
    if (!isObj(c) || typeof c.map !== 'string' || !c.map) return null;
    var at = Array.isArray(c.at) && c.at.length === 2 ? c.at : [c.x, c.y];
    return typeof at[0] === 'number' && typeof at[1] === 'number' ? { map: c.map, at: [intOr(at[0], 0), intOr(at[1], 0)] } : null;
  }
  function objFlagId(qst, n) { return structuralId('flg_', 'flg|obj|' + qst + '|' + n); }
  function objectivesOf(q, qid) {
    var list = Array.isArray(q.objectives) ? q.objectives : [], out = [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!isObj(o) || !OBJ_TYPES[o.type]) continue;
      var n = out.length, x = { type: o.type, flg: o.type === 'collect' ? null : objFlagId(qid, n), at: i };
      x.gate = typeof o.after === 'number' && Math.floor(o.after) === o.after && o.after >= 1 && o.after - 1 < i ? o.after - 1 : null;
      if (o.type === 'defeat') { x.trp = typeof o.trp === 'string' ? o.trp : ''; x.count = Math.max(1, intOr(o.count, 1)); }
      else if (o.type === 'talk') x.npc = typeof o.npc === 'string' ? o.npc : '';
      else if (o.type === 'visit') x.map = typeof o.map === 'string' ? o.map : '';
      else if (o.type === 'deliver') { x.itm = typeof o.itm === 'string' ? o.itm : ''; x.npc = typeof o.npc === 'string' ? o.npc : ''; }
      else {
        x.itm = typeof o.itm === 'string' ? o.itm : ''; x.qty = Math.max(1, intOr(o.qty, 1));
        x.from = typeof o.from === 'string' && o.from ? o.from : null;
        x.chance = typeof o.chance === 'number' && o.chance >= 0 && o.chance <= 1 ? o.chance : 1;
        x.chest = chestOf(o.chest);
        x.buy = isObj(o.buy) && typeof o.buy.npc === 'string' && o.buy.npc ? { npc: o.buy.npc, price: Math.max(0, intOr(o.buy.price, 0)) } : null;
      }
      out.push(x);
    }
    return out;
  }
  function objOpen(state, idx, qst) {
    return evalCond({ op: 'all', of: [{ op: 'quest', qst: qst, is: 'started' }, { op: 'not', of: { op: 'quest', qst: qst, is: 'done' } }, { op: 'not', of: { op: 'quest', qst: qst, is: 'failed' } }] }, state, idx);
  }
  // True when objective x of quest q is met, or has no gate; a gated objective is open once the objective it names is met.
  function objMet(state, idx, o) {
    if (o.type === 'collect') return intOr(state.items && state.items[o.itm], 0) >= o.qty;
    return readFlag(state, idx, o.flg) >= (o.type === 'defeat' ? o.count : 1);
  }
  function objUnlocked(state, idx, q, o) {
    if (o.gate === null || o.gate === undefined) return true;
    for (var k = 0; k < q.objectives.length; k++) if (q.objectives[k].at === o.gate) return objMet(state, idx, q.objectives[k]) && objUnlocked(state, idx, q, q.objectives[k]);
    return true;
  }
  // The condition "every objective is met" for a quest, or null when it has none.
  function objCond(idx, qst) {
    var q = idx && idx.quests ? idx.quests[qst] : null;
    if (!q || !q.objectives.length) return null;
    var of = q.objectives.map(function (o) {
      if (o.type === 'defeat') return { op: 'flag', flg: o.flg, cmp: 'gte', value: o.count };
      if (o.type === 'talk' || o.type === 'visit' || o.type === 'deliver') return { op: 'flag', flg: o.flg, cmp: 'gte', value: 1 };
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
        if (o.type !== ev.type || (o.type === 'defeat' && o.trp !== ev.trp) || ((o.type === 'talk' || o.type === 'deliver') && o.npc !== ev.npc) || (o.type === 'visit' && o.map !== ev.map)) continue;
        if (!objOpen(state, idx, qst) || !objUnlocked(state, idx, q, o)) continue;
        var have = readFlag(state, idx, o.flg), cap = o.type === 'defeat' ? o.count : 1;
        if (o.type === 'deliver') {
          var held = intOr(state.items && state.items[o.itm], 0);
          if (have >= cap || held < 1) continue;
          state.items[o.itm] = held - 1; if (!state.items[o.itm]) delete state.items[o.itm];
        }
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
        if (o.type !== 'collect' || o.from !== trp || !objOpen(state, idx, qst) || !objUnlocked(state, idx, q, o)) continue;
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
  // The player opens the treasure chest at cell at of map: every collect objective that names that chest and is not yet met
  // puts its item into the story state's items in place of the chest's usual loot. Open or not, so a chest looked into before
  // the quest was taken still holds it. Returns [{itm, qty, qst}] for the shell to announce.
  function objChest(state, idx, map, at) {
    var got = [];
    if (!idx || !idx.quests || !Array.isArray(at)) return got;
    each(idx.quests, function (q, qst) {
      if (evalCond({ op: 'quest', qst: qst, is: 'failed' }, state, idx)) return;
      for (var i = 0; i < q.objectives.length; i++) {
        var o = q.objectives[i];
        if (o.type !== 'collect' || !o.chest || o.chest.map !== map || o.chest.at[0] !== at[0] || o.chest.at[1] !== at[1]) continue;
        var held = intOr(state.items && state.items[o.itm], 0);
        if (held >= o.qty) continue;
        state.items = isObj(state.items) ? state.items : {};
        state.items[o.itm] = Math.min(999, held + 1);
        got.push({ itm: o.itm, qty: 1, qst: qst });
      }
    });
    return got;
  }
  // What a shopkeeper adds to the counter while quests are open: [{itm, price, qst}] for each open collect objective that
  // names this person as the seller and is not yet met.
  function objShop(state, idx, npc) {
    var out = [];
    if (!idx || !idx.quests) return out;
    each(idx.quests, function (q, qst) {
      if (!objOpen(state, idx, qst)) return;
      for (var i = 0; i < q.objectives.length; i++) {
        var o = q.objectives[i];
        if (o.type !== 'collect' || !o.buy || o.buy.npc !== npc || !objUnlocked(state, idx, q, o)) continue;
        if (intOr(state.items && state.items[o.itm], 0) >= o.qty) continue;
        out.push({ itm: o.itm, price: o.buy.price, qst: qst });
      }
    });
    return out;
  }
  // Where each objective stands: [{type, ref, have, need, done}] with ref the troop, item, or person.
  function objProgress(state, idx, qst) {
    var q = idx && idx.quests ? idx.quests[qst] : null, out = [];
    if (!q) return out;
    q.objectives.forEach(function (o) {
      if (o.type === 'collect') { var h = intOr(state.items && state.items[o.itm], 0); out.push({ type: 'collect', ref: o.itm, how: o.chest ? 'chest' : o.buy ? 'buy' : o.from ? 'drop' : 'any', have: Math.min(h, o.qty), need: o.qty, done: h >= o.qty, waiting: !objUnlocked(state, idx, q, o) }); }
      else { var need = o.type === 'defeat' ? o.count : 1, have = Math.min(readFlag(state, idx, o.flg), need); out.push({ type: o.type, ref: o.type === 'defeat' ? o.trp : o.type === 'visit' ? o.map : o.npc, item: o.type === 'deliver' ? o.itm : undefined, have: have, need: need, done: have >= need, waiting: !objUnlocked(state, idx, q, o) }); }
    });
    return out;
  }
  // Lint for one quest record's objectives against the ids the story knows: [{path, level, code, message}].
  function objLint(q, idx, path) {
    var out = [], list = Array.isArray(q.objectives) ? q.objectives : [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i], pt = path + '.objectives[' + i + ']';
      if (isObj(o)) { o = copy(o); o.op = String(o.type) + ' objective'; o.type = o.type === undefined ? '' : o.type; }
      if (!isObj(o) || !OBJ_TYPES[String(o.type)]) { problem(out, pt, 'error', 'objective-type', 'An objective is defeat, collect, talk, visit, or deliver.'); continue; }
      if (o.after !== undefined && o.after !== null && !(intOr(o.after, 0) >= 1 && intOr(o.after, 0) - 1 < i)) problem(out, pt + '.after', 'error', 'after', 'after names an objective listed earlier, counting from 1.');
      if (o.type === 'defeat') { needRef(o, 'trp', ['trp_'], idx, pt, out); if (o.count !== undefined && intOr(o.count, 0) < 1) problem(out, pt + '.count', 'error', 'range', 'count is 1 or more.'); }
      else if (o.type === 'talk') needRef(o, 'npc', ['npc_'], idx, pt, out);
      else if (o.type === 'visit') needRef(o, 'map', ['map_'], idx, pt, out);
      else if (o.type === 'deliver') { needRef(o, 'itm', ['itm_'], idx, pt, out); needRef(o, 'npc', ['npc_'], idx, pt, out); }
      else {
        needRef(o, 'itm', ['itm_', 'eqp_'], idx, pt, out);
        if (o.qty !== undefined && intOr(o.qty, 0) < 1) problem(out, pt + '.qty', 'error', 'range', 'qty is 1 or more.');
        if (o.from) needRef(o, 'from', ['trp_'], idx, pt, out);
        var src = (o.from ? 1 : 0) + (o.chest ? 1 : 0) + (o.buy ? 1 : 0);
        if (src > 1) problem(out, pt, 'error', 'one-source', 'An item comes from one place: a drop, a chest, or a shop.');
        if (o.chest !== undefined && o.chest !== null) {
          var ch = chestOf(o.chest);
          if (!ch || !refOk(idx, 'map_', ch.map)) problem(out, pt + '.chest', 'error', 'chest', 'A chest is a map and a cell (x and y).');
        }
        if (o.buy !== undefined && o.buy !== null) {
          if (!isObj(o.buy) || !refOk(idx, 'npc_', o.buy.npc)) problem(out, pt + '.buy', 'error', 'buy', 'A shop is a person who keeps it.');
          else if (intOr(o.buy.price, -1) < 0) problem(out, pt + '.buy.price', 'error', 'range', 'The price is 0 or more.');
        }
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
  S.objectives = { TYPES: ['defeat', 'collect', 'talk', 'visit', 'deliver'], chest: objChest, shop: objShop, flagId: objFlagId, cond: objCond, record: objRecord, drops: objDrops, progress: objProgress, lint: objLint, open: objOpen, satisfied: objSatisfied };
