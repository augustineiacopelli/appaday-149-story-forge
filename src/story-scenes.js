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
  // Lines that start with # are notes and are left out. A command the screenplay cannot write (a choice, a condition, a battle)
  // is kept when a scene holds one: such a scene is edited in the Events tab, and Scenes shows it read only.
  var U = Kit.util, ES = ENGINE_STORY, E = STORY.events;
  var S = STORY.scenes = {};
  function cur() { return Kit.bundle.current(); }
  function trim(s) { return String(s === undefined || s === null ? '' : s).trim(); }
  function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
  var STYLE_HOLD = { narration: 0, title: 180, chapter: 180, end: 240 };
  S.SIMPLE = { card: 1, flash: 1, shake: 1, wait: 1, fade: 1, music: 1, sfx: 1, text: 1, callEvent: 1 };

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
  function speakerName(id, b) { return STORY.nameOf ? STORY.nameOf(id, id) : id; }

  // ---------------------------------------------------------------- screenplay to commands
  function lines2(s) { return String(s).split(/\s*\/\s*/).map(trim).filter(Boolean); }
  // parse(text, b) -> {cmds, problems [{line, message}]}
  S.parse = function (text, b) {
    b = b || cur();
    var cmds = [], problems = [], rows = String(text || '').split(/\r?\n/);
    rows.forEach(function (raw, i) {
      var ln = trim(raw);
      if (!ln || ln.charAt(0) === '#') return;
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
        case 'RUN': { if (!trim(rest)) { bad('RUN needs an event ID.'); break; } cmds.push({ op: 'callEvent', evt: runTarget(trim(rest), b) }); break; }
        default: bad('"' + ln.split(/\s+/)[0] + '" is not a screenplay command. Use CARD, SAY, NARRATE, FADE, FLASH, SHAKE, WAIT, MUSIC, SFX, or RUN.');
      }
    });
    return { cmds: cmds, problems: problems };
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
        case 'callEvent': { var r = cur() && cur().story.records.evt_[c.evt]; return 'RUN ' + (r ? r.name : c.evt); }
      }
      return '# ' + (E.cmdText ? E.cmdText(c) : c.op) + ' (edit this in the Events tab)';
    }).join('\n');
  };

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
})();
// === STORY:SCENES END ===
