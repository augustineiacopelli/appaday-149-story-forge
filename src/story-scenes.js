// === STORY:SCENES BEGIN ===
(function () {
  'use strict';
  // Cutscenes. A scene is an evt_ record of kind scene whose trigger is call: it starts only when another event runs it with
  // a callEvent command, so the chapter openers, the boss events, and the finale call the scenes the scaffold makes, and an
  // author's own scene plays wherever a Run another event command points at it. A scene is written here as a screenplay,
  // one command to a line, and read back from the same text, so a scene can be edited as words, exported, and imported:
  //   CARD narration: The kingdom is falling.            a full screen card (style narration, title, chapter, end)
  //   CARD chapter 180: Chapter 1 | The Vale             a number after the style is the hold in frames (0 waits for a key)
  //   CARD end bg=bgd_x: The End | Kept                  bg= names a backdrop; the words after | are the smaller line
  //   SAY Agustin: Hello. / We leave at dawn.            a text box (speaker by name or ID), / starts a new line
  //   NARRATE: The wind rises.                           a text box with no speaker
  //   FADE out 30        FLASH red 24        SHAKE 2 50        WAIT 60        (frames, 60 is about a second)
  //   MUSIC town        MUSIC mus_x        MUSIC STOP        SFX sfx_x        RUN evt_x
  //   GOTO Duskfield 17,12 down        PLACE Bianca 18,12 down        PLACE Herald as guard 10,4 down        REMOVE Herald
  //   WALK Bianca: to 12,8        (finds the way around walls and people)
  //   WALK Player + Bianca slow: down 4        FACE Bianca left        CAMERA 14,8 90        CAMERA BACK 60        BOARD ship
  // Lines that start with # are notes and are left out. A command the screenplay cannot write (a choice, a condition, a battle)
  // is kept when a scene holds one: such a scene is edited in the Events tab, and Scenes shows it read only.
  var U = Kit.util, ES = ENGINE_STORY, E = STORY.events;
  var S = STORY.scenes = {};
  function cur() { return Kit.bundle.current(); }
  function trim(s) { return String(s === undefined || s === null ? '' : s).trim(); }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
  var STYLE_HOLD = { narration: 0, title: 180, chapter: 180, end: 240 };
  S.SIMPLE = { card: 1, flash: 1, shake: 1, wait: 1, fade: 1, music: 1, sfx: 1, text: 1, callEvent: 1, spawn: 1, despawn: 1, moveActor: 1, face: 1, pan: 1, panBack: 1, vehicle: 1, changeMap: 1 };

  S.list = function (b) {
    b = b || cur();
    var R = b && b.story && b.story.records.evt_ || {};
    return Object.keys(R).map(function (k) { return R[k]; }).filter(function (r) { return r.kind === 'scene'; }).sort(function (a, c) { return String(a.name).localeCompare(String(c.name)); });
  };
  S.cmdsOf = function (rec) { var p = rec && Array.isArray(rec.pages) ? rec.pages[0] : null; return p && Array.isArray(p.cmds) ? p.cmds : []; };
  // True when every command of the scene's first page, and only one page, is something the screenplay writes.
  S.simple = function (rec) {
    if (!rec || !Array.isArray(rec.pages) || rec.pages.length !== 1) return false;
    var p = rec.pages[0];
    if (U.isObj(p) && p.cond !== undefined && p.cond !== null && !(U.isObj(p.cond) && p.cond.op === 'true')) return false;
    return S.cmdsOf(rec).every(function (c) { return U.isObj(c) && S.SIMPLE[c.op]; });
  };

  // ---------------------------------------------------------------- speakers by name
  function speakers(b) {
    var out = [];
    try { (STORY.rules ? STORY.rules('chr_', b) : []).forEach(function (r) { out.push({ id: r.id, name: r.name }); }); } catch (e) { /* none */ }
    try { (STORY.world.list ? STORY.world.list('npc_', b) : []).forEach(function (r) { out.push({ id: r.id, name: r.name }); }); } catch (e) { /* none */ }
    return out;
  }
  function speakerId(name, b) {
    var n = trim(name).toLowerCase();
    if (!n) return null;
    if (/^(chr|npc)_/.test(n)) return trim(name);
    var all = speakers(b), hit = all.filter(function (x) { return trim(x.name).toLowerCase() === n; })[0] || all.filter(function (x) { return trim(x.name).toLowerCase().split(' ')[0] === n; })[0];
    return hit ? hit.id : trim(name);
  }
  // Someone a scene places: a character by name or ID, else the plain name of a stand-in. A person who merely shares a first
  // name with a stand-in never captures it, so only a character or an exact npc_ name counts.
  function castId(name, b) {
    var id = speakerId(name, b);
    return /^npc_/.test(id) && trim(STORY.nameOf(id, '')).toLowerCase() !== trim(name).toLowerCase() ? trim(name) : id;
  }
  // Someone on the stage: PLAYER, a character, a stand-in or a person by name or ID.
  function actorId(name, b) { var n = trim(name); return /^(player|you|leader)$/i.test(n) ? 'player' : castId(n, b); }
  // The roles a stand-in can wear: every field sprite the Art stage drew for a role.
  S.looks = function (b) {
    b = b || cur();
    var R = b && b.art && b.art.records && b.art.records.spr_ || {}, out = {};
    Object.keys(R).forEach(function (k) { var s = R[k]; if (s && s.mode === 'field' && s.subject && s.subject.kind === 'role' && s.subject.ref) out[String(s.subject.ref).replace(/^npc:/, '')] = 1; });
    return Object.keys(out).sort();
  };
  function actorName(id, b) { return id === 'player' ? 'Player' : speakerName(id, b); }
  var DIRW = { up: 1, down: 1, left: 1, right: 1 };
  function cellOf(s) { var m = /(\d+)\s*,\s*(\d+)/.exec(s); return m ? [Number(m[1]), Number(m[2])] : null; }
  function mapId(name, b) {
    var n = trim(name);
    if (/^map_/.test(n)) return n;
    var low = n.toLowerCase(), hit = (STORY.world.list ? STORY.world.list('map_', b) : []).filter(function (m) { return trim(m.name).toLowerCase() === low; })[0];
    return hit ? hit.id : n;
  }
  function speakerName(id, b) { return STORY.nameOf ? STORY.nameOf(id, id) : id; }

  // ---------------------------------------------------------------- screenplay to commands
  function lines2(s) { return String(s).split(/\s*\/\s*/).map(trim).filter(Boolean); }
  // parse(text, b) -> {cmds, problems [{line, message}]}
  // o.mend lets a WALK to a cell no one can reach end as near as they can get, instead of being refused.
  S.parse = function (text, b, o) {
    b = b || cur();
    var cmds = [], at = [], problems = [], rows = String(text || '').split(/\r?\n/);
    rows.forEach(function (raw, i) {
      var ln = trim(raw);
      if (!ln || ln.charAt(0) === '#') return;
      // WITH Bianca: or WITHOUT Bianca: before any line plays it only when she is, or is not, in the party.
      var wi = /^(WITH|WITHOUT)\s+([^:]+?)\s*:\s*(\S.*)$/i.exec(ln), had = cmds.length, who = null;
      if (wi) { who = wi[2].split(/\s*,\s*/).filter(Boolean).map(function (x) { return castId(x, b); }); ln = trim(wi[3]); }
      var m = /^([A-Za-z]+)\b\s*(.*)$/.exec(ln), op = m ? m[1].toUpperCase() : '', rest = m ? m[2] : '';
      function bad(msg) { problems.push({ line: i + 1, message: 'Line ' + (i + 1) + ': ' + msg }); }
      var nums = function (s) { return (s.match(/-?\d+/g) || []).map(Number); };
      switch (op) {
        case 'CARD': {
          var c = /^([^:]*):\s*(.*)$/.exec(rest);
          if (!c || !trim(c[2])) { bad('CARD needs a colon and its words, like CARD narration: The kingdom falls.'); break; }
          var head = trim(c[1]).split(/\s+/).filter(Boolean), card = { op: 'card', style: 'narration' }, hold = null;
          head.forEach(function (t) {
            var tl = t.toLowerCase();
            if (STYLE_HOLD[tl] !== undefined) card.style = tl;
            else if (/^\d+$/.test(t)) hold = Number(t);
            else if (/^bg=/i.test(t)) card.bgd = t.slice(3);
            else bad('"' + t + '" is not a card style, a hold number, or bg=<backdrop>.');
          });
          var parts = c[2].split(/\s*\|\s*/);
          card.text = trim(parts[0]).replace(/\s*\\n\s*/g, '\n'); if (trim(parts[1])) card.sub = trim(parts[1]);
          card.hold = hold === null ? STYLE_HOLD[card.style] : Math.max(0, Math.min(600, hold));
          cmds.push(card); break;
        }
        case 'SAY': case 'NARRATE': {
          var t = /^([^:]*):\s*(.*)$/.exec(rest);
          if (op === 'SAY' && (!t || !trim(t[1]))) { bad('SAY needs a speaker and a colon, like SAY Agustin: Hello.'); break; }
          var words = op === 'SAY' ? t[2] : (t ? t[2] : rest), ls = lines2(words);
          if (!ls.length) { bad(op + ' needs words.'); break; }
          var tx = { op: 'text', lines: ls };
          if (op === 'SAY') tx.speaker = speakerId(t[1], b);
          cmds.push(tx); break;
        }
        case 'FADE': { var f = /^(out|in)\b\s*(\d*)/i.exec(rest); if (!f) { bad('FADE is out or in, then frames.'); break; } cmds.push({ op: 'fade', to: f[1].toLowerCase(), frames: Math.max(1, Math.min(600, Number(f[2]) || 30)) }); break; }
        case 'FLASH': { var fl = /^(white|red|gold)?\s*(\d*)/i.exec(rest); cmds.push({ op: 'flash', color: (fl && fl[1] || 'white').toLowerCase(), frames: Math.max(1, Math.min(120, Number(fl && fl[2]) || 20)) }); break; }
        case 'SHAKE': { var n = nums(rest); cmds.push({ op: 'shake', power: Math.max(1, Math.min(3, n.length > 1 ? n[0] : 2)), frames: Math.max(1, Math.min(300, n.length > 1 ? n[1] : n[0] || 40)) }); break; }
        case 'WAIT': { var w = nums(rest)[0]; cmds.push({ op: 'wait', frames: Math.max(1, Math.min(600, w || 30)) }); break; }
        case 'MUSIC': { var mu = trim(rest); if (!mu) { bad('MUSIC needs a role, a track, or STOP.'); break; } if (/^stop$/i.test(mu)) cmds.push({ op: 'music', stop: true }); else if (/^mus_/.test(mu)) cmds.push({ op: 'music', mus: mu }); else cmds.push({ op: 'music', role: mu }); break; }
        case 'SFX': { if (!trim(rest)) { bad('SFX needs a sound ID.'); break; } cmds.push({ op: 'sfx', sfx: trim(rest) }); break; }
        case 'PLACE': {
          var pl = /^(.*?)(?:\s+as\s+([a-z][a-z_-]*))?(\s+ghost)?\s+(\d+\s*,\s*\d+)\s*(up|down|left|right)?\s*$/i.exec(rest);
          if (!pl || !trim(pl[1])) { bad('PLACE needs a character, a cell and a facing, like PLACE Bianca 10,12 left, or PLACE Old Comrade as guard ghost 10,12 down.'); break; }
          var pc = { op: 'spawn', chr: castId(pl[1], b), at: cellOf(pl[4]) };
          if (pl[2]) pc.look = pl[2].toLowerCase(); if (pl[3]) pc.ghost = true; if (pl[5]) pc.dir = pl[5].toLowerCase();
          if (/^npc_/.test(pc.chr)) { bad(trim(pl[1]) + ' already stands on a map. Give the stand-in another name.'); break; }
          if (!/^chr_/.test(pc.chr) && !pc.look) { bad('No character is called ' + trim(pl[1]) + '. A stand-in needs a look: PLACE ' + trim(pl[1]) + ' as ' + (S.looks(b)[0] || 'guard') + ' ' + pl[4] + '. Looks: ' + S.looks(b).join(', ') + '.'); break; }
          if (pc.look && S.looks(b).length && S.looks(b).indexOf(pc.look) < 0) { bad('There is no look called ' + pc.look + '. Looks: ' + S.looks(b).join(', ') + '.'); break; }
          cmds.push(pc); break;
        }
        case 'REMOVE': { if (!trim(rest)) { bad('REMOVE needs a character.'); break; } cmds.push({ op: 'despawn', chr: castId(rest, b) }); break; }
        case 'WALK': {
          var wk = /^([^:]*):\s*(.*)$/.exec(rest);
          if (!wk || !trim(wk[1])) { bad('WALK needs a name, a colon and steps, like WALK Bianca: left left up 3.'); break; }
          var path = [], ok = true, toks = trim(wk[2]).toLowerCase().split(/[\s,]+/).filter(Boolean), last = null;
          toks.forEach(function (t) { if (DIRW[t]) { path.push(t); last = t; } else if (/^\d+$/.test(t) && last) { for (var q = 1; q < Number(t) && path.length < 400; q++) path.push(last); } else ok = false; });
          var to = /^to\s+(\d+)\s*,\s*(\d+)$/i.exec(trim(wk[2]));
          if (to) path = null;
          else if (!ok || !path.length) { bad('WALK steps are up, down, left and right, each optionally followed by a count, or to and a cell, like WALK Bianca: to 12,8.'); break; }
          var names = trim(wk[1]), pm = /^(.*\S)\s+(slow|fast)$/i.exec(names), mc = { op: 'moveActor' };
          if (pm) names = pm[1];
          var whos = names.split(/\s*[+&]\s*/).filter(Boolean).map(function (n) { return actorId(n, b); });
          if (!whos.length) { bad('WALK needs a name.'); break; }
          mc.who = whos[0]; if (to) mc.to = [Number(to[1]), Number(to[2])]; else mc.path = path; if (whos.length > 1) mc.with = whos.slice(1); if (pm) mc.pace = pm[2].toLowerCase();
          cmds.push(mc); break;
        }
        case 'FACE': { var fc = /^(.*?)\s+(up|down|left|right)\s*$/i.exec(rest); if (!fc) { bad('FACE needs a name and a direction, like FACE Bianca up.'); break; } cmds.push({ op: 'face', who: actorId(fc[1], b), dir: fc[2].toLowerCase() }); break; }
        case 'CAMERA': {
          if (/^back\b/i.test(trim(rest))) { var bf = nums(rest)[0]; cmds.push({ op: 'panBack', frames: Math.max(1, Math.min(600, bf || 60)) }); break; }
          var cc = cellOf(rest); if (!cc) { bad('CAMERA needs a cell like CAMERA 14,8 90, or CAMERA BACK.'); break; }
          var cf = (rest.replace(/(\d+)\s*,\s*(\d+)/, '').match(/\d+/) || [])[0]; cmds.push({ op: 'pan', at: cc, frames: Math.max(1, Math.min(600, Number(cf) || 60)) }); break;
        }
        case 'BOARD': case 'LEAVE': { var vk = trim(rest).toLowerCase(); if (vk !== 'ship' && vk !== 'airship') { bad(op + ' needs ship or airship.'); break; } cmds.push({ op: 'vehicle', kind: vk, act: op === 'BOARD' ? 'board' : 'leave' }); break; }
        case 'GOTO': {
          var gt = /^(.*?)\s+(\d+\s*,\s*\d+)\s*(up|down|left|right)?\s*$/i.exec(rest);
          if (!gt) { bad('GOTO needs a map, a cell and a facing, like GOTO Duskfield 10,12 down.'); break; }
          var gc = { op: 'changeMap', map: mapId(gt[1], b), at: cellOf(gt[2]) }; if (gt[3]) gc.dir = gt[3].toLowerCase(); cmds.push(gc); break;
        }
        case 'RUN': { if (!trim(rest)) { bad('RUN needs an event ID.'); break; } cmds.push({ op: 'callEvent', evt: runTarget(trim(rest), b) }); break; }
        default: bad('"' + ln.split(/\s+/)[0] + '" is not a screenplay command. Use CARD, SAY, NARRATE, FADE, FLASH, SHAKE, WAIT, MUSIC, SFX, PLACE, REMOVE, WALK, FACE, CAMERA, BOARD, LEAVE, GOTO, or RUN.');
      }
      if (wi) {
        var lost = who.filter(function (x) { return !/^chr_/.test(x); });
        if (lost.length || !who.length) bad('No character is called ' + (lost[0] || trim(wi[2])) + '. ' + wi[1].toUpperCase() + ' names someone who can join the party.');
        else for (var q = had; q < cmds.length; q++) cmds[q][wi[1].toUpperCase() === 'WITH' ? 'ifIn' : 'ifOut'] = who.length > 1 ? who.slice() : who[0];
      }
      while (at.length < cmds.length) at.push(i + 1);
    });
    if (cmds.some(function (c) { return c.op === 'moveActor' && c.to; })) {
      var d = S.direct(cmds, at, b, !!(o && o.mend));
      return { cmds: d.cmds, lines: d.lines, problems: problems.concat(d.problems) };
    }
    return { cmds: cmds, lines: at, problems: problems };
  };
  function runTarget(t, b) {
    if (/^evt_/.test(t)) return t;
    var low = t.toLowerCase(), hit = (S.list(b).concat(E.list ? E.list(b) : [])).filter(function (r) { return trim(r.name).toLowerCase() === low; })[0];
    return hit ? hit.id : t;
  }

  // ---------------------------------------------------------------- commands to screenplay
  S.format = function (cmds, b) {
    b = b || cur();
    return (Array.isArray(cmds) ? cmds : []).map(function (c) {
      if (!U.isObj(c)) return '# unreadable command';
      var line = formatOne(c, b);
      return line.charAt(0) === '#' ? line : c.ifIn || c.ifOut ? (c.ifIn ? 'WITH ' : 'WITHOUT ') + [].concat(c.ifIn || c.ifOut).map(function (x) { return speakerName(x, b); }).join(', ') + ': ' + line : line;
    }).join('\n');
  };
  function formatOne(c, b) {
      switch (c.op) {
        case 'card': {
          var st = c.style || 'narration', hold = c.hold === undefined ? STYLE_HOLD[st] : c.hold, head = 'CARD ' + st + (hold !== STYLE_HOLD[st] ? ' ' + hold : '') + (c.bgd ? ' bg=' + c.bgd : '');
          return head + ': ' + String(c.text || '').replace(/\n/g, ' \\n ') + (c.sub ? ' | ' + c.sub : '');
        }
        case 'text': return (c.speaker ? 'SAY ' + speakerName(c.speaker, b) : 'NARRATE') + ': ' + (Array.isArray(c.lines) ? c.lines : []).join(' / ');
        case 'fade': return 'FADE ' + (c.to || 'out') + ' ' + (c.frames || 30);
        case 'flash': return 'FLASH ' + (c.color || 'white') + ' ' + (c.frames || 20);
        case 'shake': return 'SHAKE ' + (c.power || 2) + ' ' + (c.frames || 40);
        case 'wait': return 'WAIT ' + (c.frames || 30);
        case 'music': return 'MUSIC ' + (c.stop ? 'STOP' : c.mus || c.role || '');
        case 'sfx': return 'SFX ' + (c.sfx || '');
        case 'spawn': return 'PLACE ' + speakerName(c.chr, b) + (c.look ? ' as ' + c.look : '') + (c.ghost ? ' ghost' : '') + ' ' + (c.at || [0, 0]).join(',') + (c.dir ? ' ' + c.dir : '');
        case 'despawn': return 'REMOVE ' + speakerName(c.chr, b);
        case 'moveActor': return 'WALK ' + [c.who].concat(Array.isArray(c.with) ? c.with : []).map(function (w) { return actorName(w, b); }).join(' + ') + (c.pace ? ' ' + c.pace : '') + ': ' + (Array.isArray(c.to) ? 'to ' + c.to.join(',') : (c.path || []).join(' '));
        case 'face': return 'FACE ' + actorName(c.who, b) + ' ' + (c.dir || 'down');
        case 'pan': return 'CAMERA ' + (c.at || [0, 0]).join(',') + ' ' + (c.frames || 60);
        case 'panBack': return 'CAMERA BACK ' + (c.frames || 60);
        case 'vehicle': return (c.act === 'leave' ? 'LEAVE ' : 'BOARD ') + (c.kind || 'ship');
        case 'changeMap': { var mr = STORY.world.get ? STORY.world.get(c.map, b) : null; return 'GOTO ' + (mr && mr.name ? mr.name : c.map) + ' ' + (c.at || [0, 0]).join(',') + (c.dir ? ' ' + c.dir : ''); }
        case 'callEvent': { var r = cur() && cur().story.records.evt_[c.evt]; return 'RUN ' + (r ? r.name : c.evt); }
      }
      return '# ' + (E.cmdText ? E.cmdText(c) : c.op) + ' (edit this in the Events tab)';
  }

  // ---------------------------------------------------------------- saving
  // Writes a scene's screenplay: parse it, refuse on a problem, then replace the scene's one page of commands.
  S.save = function (id, text, b) {
    b = b || cur();
    var rec = b && b.story.records.evt_[id];
    if (!rec || rec.kind !== 'scene') return { ok: false, problems: [{ level: 'error', message: 'That scene does not exist.' }] };
    var r = S.parse(text, b);
    if (r.problems.length) return { ok: false, problems: r.problems.map(function (p) { return { level: 'error', message: p.message }; }) };
    return E.updatePage(id, 0, { cmds: r.cmds }, b);
  };
  S.add = function (spec, b) {
    b = b || cur();
    spec = spec || {};
    var nm = trim(spec.name);
    if (!nm) return { ok: false, problems: [{ level: 'error', message: 'A scene needs a name.' }] };
    var r = E.add({ name: nm, trigger: 'call', chapter: spec.chapter || '' }, b);
    if (!r.ok) return r;
    var parsed = spec.text ? S.parse(spec.text, b) : { cmds: [], problems: [] };
    if (parsed.problems.length) { E.remove(r.record.id, b); return { ok: false, problems: parsed.problems.map(function (p) { return { level: 'error', message: p.message }; }) }; }
    var e = E.edit(r.record.id, function (rec) { rec.kind = 'scene'; rec.scene = E.SCENES.indexOf(spec.scene) >= 0 ? spec.scene : 'custom'; rec.pages = [{ cmds: parsed.cmds }]; delete rec.priority; }, b);
    return e;
  };
  S.remove = function (id, b) { var rec = (b || cur()).story.records.evt_[id]; return rec && rec.kind === 'scene' ? E.remove(id, b) : { ok: false, message: 'That is not a scene.' }; };

  // ---------------------------------------------------------------- export and import
  // One file for every scene:  == Name | slot | chapter name  then the screenplay, scenes in name order.
  S.exportText = function (b) {
    b = b || cur();
    var out = ['# Saga Studio scenes. A line starting with == begins a scene: == Name | slot | chapter. Slots: ' + E.SCENES.join(', ') + '.', ''];
    S.list(b).forEach(function (r) {
      var ch = r.chapter && STORY.chapters(b).filter(function (c) { return c.id === r.chapter; })[0];
      out.push('== ' + r.name + ' | ' + (r.scene || 'custom') + (ch ? ' | ' + (ch.name || ch.id) : ''));
      out.push(S.simple(r) ? S.format(S.cmdsOf(r), b) : '# This scene holds commands a screenplay cannot write. Edit it in the Events tab.');
      out.push('');
    });
    return out.join('\n');
  };
  // Reads exportText's format (or any text with == headers). A scene whose name matches an existing scene replaces its commands;
  // a new name makes a custom scene. Nothing is written when any scene has a problem. Returns {ok, made, updated, skipped, problems}.
  S.importText = function (text, b) {
    b = b || cur();
    var blocks = [], curB = null;
    String(text || '').split(/\r?\n/).forEach(function (ln) {
      var h = /^==\s*(.+)$/.exec(ln);
      if (h) { var p = h[1].split('|').map(trim); curB = { name: p[0], scene: p[1] || '', chapter: p[2] || '', lines: [] }; blocks.push(curB); }
      else if (curB) curB.lines.push(ln);
    });
    if (!blocks.length) return { ok: false, problems: [{ level: 'error', message: 'No scenes found. Each scene starts with a line like == The Opening | opening.' }], made: [], updated: [], skipped: [] };
    var problems = [], plan = [];
    var chapters = STORY.chapters(b);
    blocks.forEach(function (bl) {
      if (!bl.name) { problems.push({ level: 'error', message: 'A scene has no name after ==.' }); return; }
      var body = bl.lines.join('\n'), onlyNote = !body.split('\n').some(function (l) { return trim(l) && trim(l).charAt(0) !== '#'; }), r = S.parse(body, b);
      if (r.problems.length) { r.problems.forEach(function (p) { problems.push({ level: 'error', message: bl.name + ': ' + p.message }); }); return; }
      var have = S.list(b).filter(function (x) { return trim(x.name).toLowerCase() === trim(bl.name).toLowerCase(); })[0];
      var ch = bl.chapter ? chapters.filter(function (c) { return trim(c.name || c.id).toLowerCase() === bl.chapter.toLowerCase() || c.id === bl.chapter; })[0] : null;
      plan.push({ bl: bl, cmds: r.cmds, have: have, ch: ch ? ch.id : '', note: onlyNote });
    });
    if (problems.length) return { ok: false, problems: problems, made: [], updated: [], skipped: [] };
    var made = [], updated = [], skipped = [];
    plan.forEach(function (p) {
      if (p.have) {
        if (!S.simple(p.have) && p.note) { skipped.push(p.bl.name); return; }
        var r = E.updatePage(p.have.id, 0, { cmds: p.cmds }, b);
        if (r.ok) updated.push(p.bl.name); else skipped.push(p.bl.name);
      } else {
        var a = S.add({ name: p.bl.name, scene: p.bl.scene, chapter: p.ch, text: S.format(p.cmds, b) }, b);
        if (a.ok) made.push(p.bl.name); else skipped.push(p.bl.name);
      }
    });
    return { ok: true, made: made, updated: updated, skipped: skipped, problems: [] };
  };

  // ---------------------------------------------------------------- the ground a scene stands on
  // ground(mapId, b) -> {id, name, kind, w, h, at(x, y, veh)} or null, where at names a cell: 'open', 'wall', 'water', 'exit'
  // or 'out'. The layers come from the bake when it holds the map, else from the vendored ENGINE_WORLD with the spec Day 148
  // built it from, so a scene is checked against the ground the player draws. People are not ground; S.stage tracks them.
  var EW = ENGINE_WORLD, ET = ENGINE_RENDER.tiles, GROUND = { key: null, maps: {}, ow: null };
  function minutesOf(b) { var m = {}; (b.charter && b.charter.sections && Array.isArray(b.charter.sections.chapters) ? b.charter.sections.chapters : []).filter(U.isObj).forEach(function (c) { m[c.id] = Number(c.targetMinutes) || 60; }); return m; }
  function buildOverworld(b) {
    if (GROUND.ow) return GROUND.ow;
    var pal = EW.overworld.palette(b.art, EW.climate.table(b.art, ENGINE_RENDER)), paint = b.world.overrides && U.isObj(b.world.overrides.cells) ? b.world.overrides.cells : {};
    GROUND.ow = EW.overworld.build({ seed: b.world.seed, settings: b.world.settings, graph: b.world.progression, minutes: minutesOf(b), palette: pal, paint: paint });
    return GROUND.ow;
  }
  function interiorLayers(rec, b) {
    var baked = null;
    try { baked = EW.bake.load(b, rec.id); } catch (e) { baked = null; }
    if (baked) return baked;
    var ow = buildOverworld(b), key = String(rec.key || '').replace(/^map\|/, '').replace(/\|\d+$/, '');
    var s = ow.sites.filter(function (x) { return x.key === key; })[0];
    if (!s) return null;
    var g = STORY.world.graph(b), nd = (g ? g.nodes : []).filter(function (n) { return n.key === key; })[0] || {}, gr = ow.ground[s.front], arch = {};
    var R = b.art && b.art.records && b.art.records.spr_ || {};
    Object.keys(R).forEach(function (k) { var ref = R[k] && R[k].subject && R[k].subject.kind === 'role' && String(R[k].subject.ref || ''); if (ref && /^npc:/.test(ref)) arch[ref.slice(4)] = 1; });
    var al = Object.keys(arch), site = EW.interiors.build({ seed: EW.hash.seed(b.world.seed, 'interior|' + key), key: key, kind: s.interior || (s.kind === 'twn' ? 'town' : 'dungeon'), role: s.role,
      settings: b.world.settings, palette: EW.interiors.palette(b.art), outdoor: gr && String(gr).indexOf(':') < 0 ? gr : null, archetypes: al.length ? al : EW.interiors.ARCHETYPES.slice(),
      prize: s.role === 'key' ? (nd.grants || [])[0] || null : null, troop: nd.troop || null, grants: (nd.grants || []).slice(), finale: !!nd.finale });
    return site && site.floors.filter(function (f) { return f.floor === rec.floor; })[0] || null;
  }
  S.ground = function (id, b) {
    b = b || cur();
    var rec = b && STORY.world.get(id, b);
    if (!rec || Kit.ids.prefixOf(id) !== 'map_') return null;
    var ow0 = STORY.world.overworld(b), key = [b.kit && b.kit.bundleId, b.world.seed, ow0 && ow0.digest].join('|');
    if (GROUND.key !== key) GROUND = { key: key, maps: {}, ow: null };
    var tag = id + '|' + (rec.digest || '') + '|' + (rec.paramHash || '');
    if (GROUND.maps[tag] !== undefined) return GROUND.maps[tag];
    var out = null;
    try {
      if (rec.kind === 'overworld') {
        var ow = buildOverworld(b), all = {};
        STORY.world.gateKeys(b).forEach(function (k) { all[k] = true; });
        out = { id: id, name: rec.name || 'Overworld', kind: 'overworld', w: ow.w, h: ow.h, at: function (x, y, veh) {
          if (x < 0 || y < 0 || x >= ow.w || y >= ow.h) return 'out';
          var i = y * ow.w + x;
          if (ow.st[i] === EW.overworld.ST.DOOR) return 'exit';
          if (veh === 'airship') return ow.st[i] === EW.overworld.ST.WALL ? 'wall' : 'open';
          if (ow.sea[i]) return veh === 'ship' ? (EW.overworld.walkable(ow, i, all, true) ? 'open' : 'wall') : 'water';
          return veh === 'ship' ? 'wall' : EW.overworld.walkable(ow, i, all, false) ? 'open' : 'wall';
        } };
      } else {
        var L = interiorLayers(rec, b);
        if (L) {
          var lay = { w: L.w, h: L.h, ground: L.ground, deco: L.deco }, ex = {};
          (Array.isArray(rec.exits) ? rec.exits : []).forEach(function (e) { if (Array.isArray(e.at)) ex[e.at[0] + ',' + e.at[1]] = 1; });
          out = { id: id, name: rec.name || id, kind: rec.kind, w: L.w, h: L.h, at: function (x, y) {
            if (x < 0 || y < 0 || x >= lay.w || y >= lay.h) return 'out';
            return ex[x + ',' + y] ? 'exit' : (ET.flagsAt(b.art, lay, x, y) & ET.FLAGS.passable) ? 'open' : 'wall';
          } };
        }
      }
    } catch (e) { out = null; if (window.console) console.warn('[story] The ground of ' + id + ' could not be built: ' + e.message); }
    GROUND.maps[tag] = out;
    return out;
  };
  function peopleOn(mapId, b) { return STORY.world.list('npc_', b).filter(function (n) { return n.map === mapId && Array.isArray(n.at); }); }
  // The ground as rows of letters, for a person or a model to read: . open, # wall, ~ water, E a way out, n someone standing.
  S.grid = function (id, b, box) {
    var g = S.ground(id, b);
    if (!g) return null;
    var x0 = box ? Math.max(0, box[0]) : 0, y0 = box ? Math.max(0, box[1]) : 0, x1 = box ? Math.min(g.w - 1, box[2]) : g.w - 1, y1 = box ? Math.min(g.h - 1, box[3]) : g.h - 1;
    var ppl = {}, rows = [], MARK = { open: '.', wall: '#', water: '~', exit: 'E', out: '#' };
    peopleOn(id, b).forEach(function (n) { ppl[n.at[0] + ',' + n.at[1]] = 1; });
    for (var y = y0; y <= y1; y++) { var r = ''; for (var x = x0; x <= x1; x++) r += ppl[x + ',' + y] ? 'n' : MARK[g.at(x, y)]; rows.push(r); }
    return { x: x0, y: y0, rows: rows };
  };
  // The character the player's own sprite shows: the Charter's protagonist, else its first starting member, else the first
  // character who does not join later. A scene may call them by name instead of Player.
  S.leader = function (b) {
    b = b || cur();
    var sec = b && b.charter && b.charter.sections || {}, chars = STORY.rules('chr_', b), found = null;
    function norm(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
    var pr = norm(sec.protagonist && sec.protagonist.protagonist);
    if (pr) found = chars.filter(function (c) { var n = norm(c.name); return !c.joinsChapter && n && (pr === n || pr.indexOf(n + ' ') === 0); })[0];
    if (!found) (sec.party && Array.isArray(sec.party.members) ? sec.party.members : []).some(function (m) { found = chars.filter(function (c) { return !c.joinsChapter && norm(c.name) === norm(m && m.name); })[0]; return !!found; });
    return found || chars.filter(function (c) { return !c.joinsChapter; })[0] || null;
  };

  // ---------------------------------------------------------------- finding the way
  // direct(cmds, lines, b, mend) follows where everyone stands and gives every WALK to a cell its steps, around walls and
  // people, for the whole group at once when the ground is wide enough and one by one when it is not. With mend it also moves
  // anyone standing in a wall, or on someone, to the nearest open cell, and turns a counted walk that hits something into a
  // walk to where it was going. Returns {cmds, lines, problems}; a cell no one can reach ends as near to it as they can get.
  var STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  S.direct = function (cmds, lines, b, mend) {
    b = b || cur();
    var out = [], ol = [], probs = [], lead = S.leader(b), G = null, veh = null, pos = {}, cast = {};
    function key(id) { return id === 'player' || (lead && id === lead.id && !cast[id]) ? 'player' : id; }
    function taken(x, y, but) { return Object.keys(pos).some(function (k) { return but.indexOf(k) < 0 && pos[k][0] === x && pos[k][1] === y; }); }
    function free(x, y, but, v) { return G.at(x, y, v) === 'open' && !taken(x, y, but); }
    function near(at, but, v) {
      if (free(at[0], at[1], but, v)) return at;
      for (var r = 1; r <= 12; r++) for (var dy = -r; dy <= r; dy++) { var w = r - Math.abs(dy), xs = w ? [-w, w] : [0]; for (var q = 0; q < xs.length; q++) if (free(at[0] + xs[q], at[1] + dy, but, v)) return [at[0] + xs[q], at[1] + dy]; }
      return at;
    }
    // The shortest way for a group that keeps its shape; exact is false when it only gets near.
    function way(ks, to) {
      var s = pos[ks[0]], off = ks.map(function (k) { return [pos[k][0] - s[0], pos[k][1] - s[1]]; }), v = ks[0] === 'player' ? veh : null, W = G.w, prev = {}, start = s[1] * W + s[0], best = start, bd = Infinity, q = [start], h = 0, goal = to[1] * W + to[0];
      prev[start] = -1;
      while (h < q.length && h < 70000) {
        var i = q[h++], x = i % W, y = (i - x) / W, d = Math.abs(x - to[0]) + Math.abs(y - to[1]);
        if (d < bd) { bd = d; best = i; if (i === goal) break; }
        ['up', 'down', 'left', 'right'].forEach(function (dir) {
          var nx = x + STEP[dir][0], ny = y + STEP[dir][1], n = ny * W + nx;
          if (nx < 0 || ny < 0 || nx >= W || ny >= G.h || prev[n] !== undefined) return;
          if (!off.every(function (o) { return free(nx + o[0], ny + o[1], ks, v); })) return;
          prev[n] = [i, dir]; q.push(n);
        });
      }
      var path = []; for (var c = best; prev[c] !== -1; c = prev[c][0]) path.unshift(prev[c][1]);
      return { path: path, exact: best === goal };
    }
    function shift(k, path) { path.forEach(function (d) { pos[k] = [pos[k][0] + STEP[d][0], pos[k][1] + STEP[d][1]]; }); }
    (cmds || []).forEach(function (c0, i) {
      var c = U.clone(c0);
      function put(x) { out.push(x); ol.push(lines ? lines[i] : i + 1); }
      if (c.op === 'changeMap') {
        G = S.ground(c.map, b); veh = null; pos = {}; cast = {};
        if (G) peopleOn(c.map, b).forEach(function (n) { pos[n.id] = n.at.slice(); });
        var afloat = cmds.slice(i + 1, i + 3).some(function (n) { return n && n.op === 'vehicle' && n.act !== 'leave'; });
        if (G && Array.isArray(c.at)) { if (mend) c.at = near(c.at, [], afloat ? 'ship' : null); pos.player = c.at.slice(); }
      } else if (c.op === 'vehicle') veh = c.act === 'leave' ? null : c.kind || 'ship';
      else if (c.op === 'spawn') { cast[c.chr] = 1; if (G && Array.isArray(c.at)) { if (mend) c.at = near(c.at, [c.chr], null); pos[c.chr] = c.at.slice(); } }
      else if (c.op === 'despawn') { delete cast[c.chr]; delete pos[c.chr]; }
      else if (c.op === 'moveActor') {
        var ids = [c.who].concat(Array.isArray(c.with) ? c.with : []), ks = ids.map(key), here = G && ks.every(function (k) { return !!pos[k]; }), to = c.to;
        if (!here) {
          if (to) { probs.push({ line: lines ? lines[i] : i + 1, message: 'Line ' + (lines ? lines[i] : i + 1) + ': the way to ' + to.join(',') + ' cannot be found, because ' + (G ? 'someone in this WALK is not on the stage. PLACE them first.' : 'no GOTO names the map before it.') }); return; }
          put(c); return;
        }
        if (!to && mend) {
          var bad = ks.some(function (k) { var p = pos[k].slice(); return (c.path || []).some(function (d) { p = [p[0] + STEP[d][0], p[1] + STEP[d][1]]; return !free(p[0], p[1], ks, k === 'player' ? veh : null); }); });
          if (bad) { to = pos[ks[0]].slice(); c.path.forEach(function (d) { to = [to[0] + STEP[d][0], to[1] + STEP[d][1]]; }); }
        }
        if (to) {
          if (mend) to = near(to, ks, ks[0] === 'player' ? veh : null);
          var w = way(ks, to);
          if (!w.exact && ks.length > 1) {
            // Too narrow for the shape: the first goes, then each of the others to the open cell nearest their old place beside them.
            var home = pos[ks[0]].slice(), offs = ks.map(function (k) { return [pos[k][0] - home[0], pos[k][1] - home[1]]; });
            ks.forEach(function (k, n) {
              var t = n ? near([to[0] + offs[n][0], to[1] + offs[n][1]], [k], null) : to, wn = way([k], t);
              shift(k, wn.path);
              if (wn.path.length) { var one = { op: 'moveActor', who: ids[n], to: mend ? pos[k].slice() : t, path: wn.path }; if (c.pace) one.pace = c.pace; put(one); }
            });
            return;
          }
          ks.forEach(function (k) { shift(k, w.path); });
          if (!w.path.length) { if (!w.exact && !mend) probs.push({ line: lines ? lines[i] : i + 1, message: 'Line ' + (lines ? lines[i] : i + 1) + ': there is no way to ' + to.join(',') + ' from where they stand.' }); return; }
          c.path = w.path; c.to = mend ? pos[ks[0]].slice() : to; put(c); return;
        }
        ks.forEach(function (k) { shift(k, c.path || []); });
      }
      put(c);
    });
    return { cmds: out, lines: ol, problems: probs };
  };

  // ---------------------------------------------------------------- the staging check
  // stage(cmds, b, {chapter, lines}) walks a scene over the real map without playing it, and lists what would look wrong:
  // [{line, message}]. Nothing here stops a save, since a scene ignores walls when it moves people; it says where one would.
  S.stage = function (cmds, b, o) {
    b = b || cur(); o = o || {};
    var out = [], chs = STORY.chapters(b), order = {}, lead = S.leader(b), map = null, G0 = null, me = null, veh = null, cast = {}, ppl = {}, cam = false, black = false;
    chs.forEach(function (c, i) { order[c.id] = i; });
    function say(i, m) { out.push({ line: o.lines ? o.lines[i] : i + 1, message: (o.lines ? 'Line ' + o.lines[i] : 'Step ' + (i + 1)) + ': ' + m }); }
    function nm(id) { return id === 'player' ? (lead ? String(lead.name).split(' ')[0] : 'The player') : String(speakerName(id, b)); }
    function standing(x, y, but) {
      if (me && but.indexOf('player') < 0 && me[0] === x && me[1] === y) return 'player';
      var hit = Object.keys(cast).filter(function (k) { return but.indexOf(k) < 0 && cast[k][0] === x && cast[k][1] === y; })[0];
      return hit || Object.keys(ppl).filter(function (k) { return but.indexOf(k) < 0 && ppl[k][0] === x && ppl[k][1] === y; })[0] || null;
    }
    function find(id) {
      if (id === 'player' || (lead && id === lead.id && !cast[id])) return { id: 'player', at: me, set: function (p) { me = p; } };
      if (cast[id]) return { id: id, at: cast[id], set: function (p) { cast[id] = p; } };
      if (ppl[id]) return { id: id, at: ppl[id], set: function (p) { ppl[id] = p; } };
      return null;
    }
    var WHAT = { wall: 'a wall or furniture', water: 'water', out: 'off the map', exit: 'a way out' };
    // o.trace, a list, gathers where everyone stands after each step that moves someone.
    function mark(i) {
      if (!Array.isArray(o.trace)) return;
      o.trace.push('After line ' + (o.lines ? o.lines[i] : i + 1) + ': ' + (me ? [nm('player') + ' (the player) ' + me.join(',')] : []).concat(Object.keys(cast).map(function (k) { return nm(k) + ' ' + cast[k].join(','); })).join('; '));
    }
    (Array.isArray(cmds) ? cmds : []).forEach(function (c, i) {
      if (!U.isObj(c)) return;
      switch (c.op) {
        case 'changeMap': {
          var g = S.ground(c.map, b);
          if (!g) { say(i, STORY.world.get(c.map, b) ? 'the ground of ' + nm(c.map) + ' could not be read, so it is not checked.' : 'there is no map called ' + c.map + '.'); map = c.map; G0 = null; me = null; cast = {}; ppl = {}; break; }
          map = c.map; G0 = g; me = Array.isArray(c.at) ? c.at.slice() : null; cast = {}; ppl = {}; veh = null;
          peopleOn(map, b).forEach(function (n) { ppl[n.id] = n.at.slice(); });
          if (cam) { say(i, 'the camera is still away from the player when the map changes. Put CAMERA BACK first.'); cam = false; }
          if (me) {
            var k = g.at(me[0], me[1]);
            if (k !== 'open' && !(k === 'water' && cmds.slice(i + 1, i + 3).some(function (n) { return n && n.op === 'vehicle' && n.act !== 'leave'; }))) say(i, 'cell ' + me.join(',') + ' of ' + g.name + ' is ' + WHAT[k] + '.');
            var s0 = standing(me[0], me[1], ['player']); if (s0) say(i, nm(s0) + ' already stands at ' + me.join(',') + '.');
          }
          break;
        }
        case 'spawn': {
          var r = STORY.rules('chr_', b).filter(function (x) { return x.id === c.chr; })[0];
          if (!map) say(i, 'no GOTO comes before this, so ' + nm(c.chr) + ' appears on whatever map the party is on, unchecked.');
          if (lead && c.chr === lead.id) say(i, nm(c.chr) + ' leads the party and is already on screen as the player, so this shows them twice. Use GOTO to choose where they stand.');
          if (r && r.joinsChapter && o.chapter && order[r.joinsChapter] > order[o.chapter]) say(i, nm(c.chr) + ' does not join until ' + (chs[order[r.joinsChapter]].name || 'a later chapter') + '.');
          if (G0 && Array.isArray(c.at)) {
            var kk = G0.at(c.at[0], c.at[1]); if (kk !== 'open') say(i, nm(c.chr) + ' is placed on ' + WHAT[kk] + ' at ' + c.at.join(',') + '.');
            var s1 = standing(c.at[0], c.at[1], [c.chr]); if (s1) say(i, nm(c.chr) + ' is placed where ' + nm(s1) + ' stands, at ' + c.at.join(',') + '.');
          }
          cast[c.chr] = Array.isArray(c.at) ? c.at.slice() : [0, 0];
          if (!(cmds[i + 1] && cmds[i + 1].op === 'spawn')) mark(i);
          break;
        }
        case 'despawn': if (!cast[c.chr]) say(i, nm(c.chr) + ' was never placed, so there is no one to remove.'); delete cast[c.chr]; break;
        case 'face': if (map && !find(c.who)) say(i, nm(c.who) + ' is not on the stage. PLACE them first.'); break;
        case 'moveActor': {
          var ids = [c.who].concat(Array.isArray(c.with) ? c.with : []), all = ids.map(find).filter(function (f, n) { if (!f && map) say(i, nm(ids[n]) + ' is not on the stage. PLACE them first.'); return !!f; }), group = all.map(function (f) { return f.id; });
          all.forEach(function (f) {
            if (!f.at) return;
            var p = f.at.slice(), told = false;
            (c.path || []).forEach(function (d, n) {
              p = [p[0] + (d === 'left' ? -1 : d === 'right' ? 1 : 0), p[1] + (d === 'up' ? -1 : d === 'down' ? 1 : 0)];
              if (told || !G0) return;
              var q = G0.at(p[0], p[1], f.id === 'player' ? veh : null), who = standing(p[0], p[1], group);
              if (q !== 'open' && q !== 'exit') { told = true; say(i, nm(f.id) + ' walks into ' + WHAT[q] + ' at ' + p.join(',') + ' (step ' + (n + 1) + ').'); }
              else if (who) { told = true; say(i, nm(f.id) + ' walks through ' + nm(who) + ' at ' + p.join(',') + ' (step ' + (n + 1) + ').'); }
            });
            f.set(p);
            if (f.id === group[0] && Array.isArray(c.to) && (p[0] !== c.to[0] || p[1] !== c.to[1])) say(i, nm(f.id) + ' cannot get to ' + c.to.join(',') + ' and stops at ' + p.join(',') + '.');
          });
          mark(i);
          break;
        }
        case 'pan': cam = true; if (G0 && Array.isArray(c.at) && G0.at(c.at[0], c.at[1]) === 'out') say(i, 'the camera goes off the map at ' + c.at.join(',') + '.'); break;
        case 'panBack': cam = false; break;
        case 'fade': black = c.to !== 'in'; break;
        case 'text': case 'choice': if (black && c.op === 'text') { say(i, 'someone speaks while the screen is black. Add FADE in first, or use a CARD.'); black = null; } break;
        case 'vehicle':
          if (c.act === 'leave') { veh = null; if (G0 && me && G0.at(me[0], me[1]) === 'water' && !cmds.slice(i + 1).some(function (n) { return n && n.op === 'changeMap'; })) say(i, 'the party is left standing on the water. Put a GOTO after LEAVE.'); break; }
          if (G0 && G0.kind !== 'overworld') say(i, 'a ' + (c.kind || 'ship') + ' only shows on the overworld, and this is ' + G0.name + '.');
          else { veh = c.kind || 'ship'; if (G0 && me && veh === 'ship' && G0.at(me[0], me[1], 'ship') !== 'open') say(i, 'the ship is boarded on dry land at ' + me.join(',') + '.'); }
          break;
      }
    });
    if (veh) out.push({ line: 0, message: 'The scene ends with the party still aboard. End with LEAVE ' + veh + ' and a GOTO.' });
    if (cam) out.push({ line: 0, message: 'The camera never comes back. End with CAMERA BACK.' });
    if (black) out.push({ line: 0, message: 'The scene ends on a black screen. End with FADE in.' });
    return out;
  };

  // ---------------------------------------------------------------- drafting a scene with Claude
  // The prompt is built here so a test can read it; S.draft sends it. The reply is a screenplay, read by the same parser as the
  // text a person types and walked by the same staging check, and what either finds goes back to Claude, twice at most.
  // Nothing is saved: the caller gets the words and decides.
  S.GUIDE = [
    'CARD narration: words | smaller line      a full screen card. Styles: narration, title, chapter, end. A number after the style holds it that many frames; 0 waits for a key. Write \\n for a new line.',
    'SAY <name>: words / second line      a text box. Up to 3 short lines a box.',
    'NARRATE: words      a text box with no speaker.',
    'FADE out 30  or  FADE in 30      to and from black.',
    'FLASH white 20  (white, red, gold)      SHAKE 2 40  (power 1 to 3, frames)      WAIT 60      frames; 60 is one second.',
    'MUSIC <role>  or  MUSIC STOP',
    'GOTO <map name> x,y up      moves the player to a cell of a map, facing up, down, left or right. It also clears everyone who was placed.',
    'PLACE <character> x,y left      puts a character on the map.',
    'PLACE <any name> as <look> x,y down      puts a stand-in on the map, wearing a role. Add ghost after the look to make them see through: PLACE Old Friend as guard ghost 10,12 down.',
    'REMOVE <name>      takes them away.',
    'WITH <character>: <any line above or below>      plays that line only when they have joined the party. WITHOUT <character>: plays it only when they have not. Name several with commas: WITH plays for any of them, WITHOUT only when none of them is there. Use it for anyone the player may never have met: WITH Pico: PLACE Pico 4,7 up, then WITH Pico: SAY Pico: Here!',
    'WALK <name>: to x,y      walks them to a cell. The way around walls and people is found for you. WALK Bianca + Anya: to 12,8 moves people together: the first goes to the cell and the rest keep their places beside them. WALK Bianca slow: to 12,8 changes the pace (slow or fast).',
    'WALK <name>: up 3 left 2      the same, step by step, for small movements. One step is one cell.',
    'FACE <name> right',
    'CAMERA x,y 90      glides the view to a cell and leaves it there.   CAMERA BACK 60      returns it to the player.',
    'BOARD ship  and  LEAVE ship  (or airship)      overworld only; the GOTO before it names a water cell, WALK then sails, and LEAVE is followed by a GOTO to land.'
  ].join('\n');
  function townOf(chp, b) { return STORY.world.list('twn_', b).filter(function (t) { return t.chapter === chp; })[0] || null; }
  // The maps a scene of a chapter is likely to use, its towns first. [{id, name}]
  S.mapsFor = function (chp, b) {
    b = b || cur();
    var ms = STORY.world.list('map_', b).filter(function (m) { return m.kind !== 'overworld' && (!chp || m.chapter === chp || (STORY.world.get(m.site, b) || {}).chapter === chp); });
    ms.sort(function (a, c) { return (a.kind === 'town' ? 0 : 1) - (c.kind === 'town' ? 0 : 1) || String(a.name).localeCompare(String(c.name)); });
    var ow = STORY.world.overworld(b);
    return ms.concat(ow ? [ow] : []).map(function (m) { return { id: m.id, name: m.name || m.id }; });
  };
  // A 256 cell world does not fit a prompt, so the overworld is shown around one place: a cell the scene already uses, else
  // the chapter's town.
  function owBox(chp, cell, b) {
    var ow = STORY.world.overworld(b), at = cell;
    if (!at) { var t = townOf(chp, b), s = (ow && ow.sites || []).filter(function (x) { return t && (x.site === t.id || x.key === t.key); })[0]; at = s && s.entrance || ow && ow.start || [0, 0]; }
    return [at[0] - 24, at[1] - 18, at[0] + 24, at[1] + 18];
  }
  function mapSheet(id, chp, cell, b) {
    var g = S.ground(id, b);
    if (!g) return '';
    var gr = S.grid(id, b, g.kind === 'overworld' ? owBox(chp, cell, b) : null), ruler = '', ones = '', i;
    for (i = 0; i < gr.rows[0].length; i++) { var n = gr.x + i; ruler += n % 10 === 0 ? String(n / 10 % 10) : ' '; ones += n % 10; }
    var pad = function (n) { return ('   ' + n).slice(-3) + ' '; };
    var here = peopleOn(id, b).map(function (p) { return (p.name || p.id) + ' at ' + p.at.join(','); }), rec = STORY.world.get(id, b), ex = (rec.exits || []).slice(0, 6).map(function (e) { return e.at.join(','); });
    return 'Map "' + g.name + '", ' + g.w + ' by ' + g.h + (g.kind === 'overworld' ? ' (only the part around the scene is shown)' : '') + '. x runs right, y runs down. Every row is labelled with its y; the two lines above give x, tens then ones.\n' +
      '. open ground   # wall or furniture   ~ water   E way out   n a person standing\n    ' + ruler + '\n    ' + ones + '\n' + gr.rows.map(function (r, k) { return pad(gr.y + k) + r; }).join('\n') +
      '\nPeople there: ' + (here.length ? here.join('; ') : 'none') + '.' + (ex.length ? ' Ways out: ' + ex.join('; ') + '.' : '');
  }
  S.draftPrompt = function (o, b) {
    b = b || cur(); o = o || {};
    var chs = STORY.chapters(b), order = {}, ch = chs.filter(function (c) { return c.id === o.chapter; })[0] || null, lead = S.leader(b);
    chs.forEach(function (c, i) { order[c.id] = i; });
    var cast = STORY.rules('chr_', b).map(function (c) {
      var when = !c.joinsChapter || order[c.joinsChapter] === undefined ? 'with the party from the start' : 'joins in Chapter ' + (order[c.joinsChapter] + 1) + (ch && order[c.joinsChapter] > order[ch.id] ? ', so NOT here yet' : '');
      return '- ' + c.name + ': ' + when + (lead && c.id === lead.id ? '. This is the player. Never PLACE them; GOTO puts them on the map' : '');
    });
    var seen = {}, sheets = [], parsed = o.text ? S.parse(o.text, b).cmds : [], used = parsed.filter(function (c) { return c.op === 'changeMap'; });
    (o.map ? [{ map: o.map }] : []).concat(used).forEach(function (c) { if (seen[c.map] || sheets.length >= 3) return; seen[c.map] = 1; var cell = c.at || (used.filter(function (u) { return u.map === c.map; })[0] || {}).at, t = mapSheet(c.map, o.chapter, cell, b); if (t) sheets.push(t); });
    var res = b.charter && b.charter.specs || {}, reach = Math.max(6, Math.floor((Number(res.resolution && res.resolution.w) || 256) / (Number(res.tileSize) || 16) / 2) - 1);
    var system = [
      'You stage cutscenes for a 16 bit style JRPG. You write a screenplay, one command to a line, in exactly this language:', S.GUIDE,
      'Rules:',
      '1. Begin with FADE out 20, then GOTO the map, PLACE everyone who should be seen, then FADE in 40. End with the camera on the player and the screen lit.',
      '2. Every cell you name for PLACE, GOTO and WALK to must be open ground (.) on the map rows, never #, ~, E or n, and never where someone already stands. Prefer WALK with to over counted steps.',
      '3. Use only the maps, characters and looks listed. Someone who has not joined yet cannot appear. Nobody but the first two party members is sure to have been found: put WITH <name>: before every line that places, moves or gives words to anyone else who can join, so the scene still makes sense without them. Anyone with no record of their own is a stand-in with a look.',
      '4. Keep people within ' + reach + ' cells left or right and 6 cells above what the camera looks at (the player, unless a CAMERA line moved it), and no more than 3 cells below it, because the text box covers the bottom of the screen. Someone who should arrive later can wait farther off and WALK in.',
      '5. People do not walk through each other. A party moves in formation: put everyone in one WALK joined with +, on and they keep their places.',
      '6. Show rather than tell: movement, turns, pauses and the camera carry the moment, and people speak briefly, in character. Aim for 15 to 40 lines.',
      '7. Follow the Charter summary: canon, names, tone. Do not add plot the request does not ask for. Faith is written with respect.',
      '8. No dashes or hyphens as punctuation. Plain ASCII.',
      'Reply with the screenplay alone. No explanation and no code fence. A line starting with # is a note, allowed sparingly.'
    ].join('\n');
    var user = [
      'Charter summary:\n' + JSON.stringify(Kit.ai.charterSummary(b)),
      ch ? 'This scene is in ' + (ch.name || ch.id) + '. What happens in the chapter: ' + (ch.summary || 'not written.') : 'This scene belongs to no chapter.',
      'Characters:\n' + cast.join('\n'), 'Looks for stand-ins: ' + (S.looks(b).join(', ') || 'none') + '.', 'Music roles: ' + E.musicRoles(b).join(', ') + '.',
      'Other maps by name: ' + S.mapsFor(o.chapter, b).map(function (m) { return m.name; }).join(', ') + '.'
    ].concat(sheets);
    if (o.text) user.push('The scene as it stands:\n' + o.text, 'Change it as asked and keep everything the request does not touch. Reply with the whole scene.\nRequest: ' + trim(o.wish));
    else user.push('Request: ' + (trim(o.wish) || 'Stage the key moment of this chapter.'));
    return { system: system, user: user.join('\n\n') };
  };
  S.cleanReply = function (t) {
    t = String(t || '');
    var f = /```[a-z]*\s*\n([\s\S]*?)```/i.exec(t);
    if (f) t = f[1];
    return t.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, '...').replace(/\s*[\u2013\u2014]\s*/g, ', ').split(/\r?\n/).map(trim).filter(Boolean).join('\n');
  };
  // draft({chapter, map, wish, text, tier}, b) -> {ok, text, problems [message], notes [message], tries} or null without a key.
  // text is the best of the tries: one the parser reads beats one it does not, then the fewest staging notes.
  S.draft = async function (o, b) {
    b = b || cur(); o = o || {};
    if (!Kit.ai.hasKey()) { Kit.ui.toast(Kit.claude.NO_KEY_MSG, 'warn'); return null; }
    var p = S.draftPrompt(o, b), messages = [{ role: 'user', content: p.user }], best = null, tries = 0;
    while (tries < 3) {
      var out;
      try { out = await Kit.claude({ tier: o.tier || (b.story.settings && b.story.settings.draftTier) || 'sonnet', system: p.system, messages: messages, maxTokens: 4000 }); }
      catch (e) { if (best) break; throw e; }  // a repair that fails to arrive still leaves the draft it was repairing
      tries++;
      var text = S.cleanReply(out.text), r = S.parse(text, b), near = r.problems.length ? S.parse(text, b, { mend: true }) : null;
      if (near && !near.problems.length) { text = S.format(near.cmds, b); r = S.parse(text, b); }
      var trace = [], notes = r.problems.length ? [] : S.stage(r.cmds, b, { chapter: o.chapter, lines: r.lines, trace: trace }).map(function (n) { return n.message; });
      // What is only a matter of cells is mended here: someone in a wall steps to the nearest open cell, a walk that hits
      // something finds its way around. Claude is asked again only for what is left.
      if (!r.problems.length && notes.length) {
        var fix = S.format(S.direct(r.cmds, r.lines, b, true).cmds, b), r2 = S.parse(fix, b), tr2 = [], n2 = r2.problems.length ? null : S.stage(r2.cmds, b, { chapter: o.chapter, lines: r2.lines, trace: tr2 }).map(function (n) { return n.message; });
        if (n2 && n2.length < notes.length) { text = fix; r = r2; notes = n2; trace = tr2; }
      }
      var got = { ok: !r.problems.length && r.cmds.length > 0, text: text, problems: r.problems.map(function (x) { return x.message; }), notes: notes };
      if (!best || (got.ok && !best.ok) || (got.ok === best.ok && got.problems.length + got.notes.length < best.problems.length + best.notes.length)) best = got;
      if (got.ok && !notes.length) break;
      messages = messages.slice(0, 1).concat([{ role: 'assistant', content: text || '(nothing)' }, { role: 'user', content: 'The checker found these faults. Line numbers count the lines of your reply.\n' + (got.problems.concat(notes).join('\n') || 'The reply held no commands.') + (notes.length && trace.length ? '\n\nWhere everyone stands as you wrote it, x,y:\n' + trace.join('\n') + '\n' : '') + '\nFix every one, keep the rest, and reply with the whole corrected screenplay and nothing else.' }]);
    }
    best.tries = tries;
    return best;
  };
})();
// === STORY:SCENES END ===
