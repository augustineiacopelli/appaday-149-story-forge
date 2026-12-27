// === WS:SCENES BEGIN ===
(function () {
  'use strict';
  // The Scenes tab: every cutscene as a screenplay you can edit as words, plus a new scene, an import, and an export. The
  // scaffold writes a scene for the opening, each chapter card, each boss's arrival and fall, and each ending; yours play
  // wherever an event runs them. Logic lives in STORY.scenes (src/story-scenes.js). The title screen is the Art stage's.
  var U = Kit.util, el = U.el, esc = U.esc, S = STORY.scenes, E = STORY.events;
  function cur() { return Kit.bundle.current(); }
  function UI() { return STORY.ui; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function chName(id) { var c = STORY.chapters().filter(function (x) { return x.id === id; })[0]; return c ? c.name || id : id; }
  var st = STORY.scenesUi = { open: {}, draft: {}, help: false, ask: {}, before: {}, notes: {} };
  var SLOT_LABEL = { opening: 'Opening', chapter: 'Chapter cards', boss: 'Boss arrives', victory: 'Boss falls', ending: 'Endings', custom: 'Yours' };
  var HELP = [
    'CARD narration: The kingdom is falling.', 'CARD chapter 180: Chapter 1 | The Vale of Saint Anselm', 'CARD end: The End | The Open Sky',
    'SAY Agustin: Hello. / We leave at dawn.', 'NARRATE: The wind rises.', 'FADE out 30     FLASH red 24     SHAKE 2 50     WAIT 60',
    'MUSIC town     MUSIC STOP     SFX sfx_id     RUN Another Scene',
    'GOTO Duskfield 17,12 down     PLACE Bianca 18,12 down     PLACE Herald as guard 10,4 down     PLACE Old Friend as elder ghost 9,4 down',
    'WALK Player + Bianca slow: down 4 left 2     WALK Herald fast: to 12,8     FACE Bianca left     REMOVE Herald',
    'CAMERA 14,8 90     CAMERA BACK 60     BOARD ship     LEAVE ship'
  ];

  function redraw() {
    var host = document.getElementById('ws'), top = host ? host.scrollTop : 0, win = window.pageYOffset || 0;
    Kit.rerender();
    var h2 = document.getElementById('ws');
    if (h2) h2.scrollTop = top;
    if (win > 0) window.scrollTo(0, win);
  }
  function problemText(res) { return (res.problems || []).map(function (p) { return p.message; }).join(' ') || res.message || 'That change was not saved.'; }

  // ---------------------------------------------------------------- the staging notes under a screenplay
  function paintNotes(box, list) {
    U.clear(box);
    if (!list) return;
    if (!list.length) { box.appendChild(el('p', 'sc-ok', 'Staging looks clear: everyone stands and walks on open ground.')); return; }
    box.appendChild(el('p', 'sc-warn', plural(list.length, 'thing') + ' to look at. The scene still plays.'));
    var ul = el('ul', 'sc-notes'); list.forEach(function (m) { ul.appendChild(el('li', null, esc(m))); }); box.appendChild(ul);
  }
  function stageNotes(rec, text) {
    var r = S.parse(text, cur());
    return r.problems.length ? r.problems.map(function (p) { return p.message; }) : S.stage(r.cmds, cur(), { chapter: rec.chapter, lines: r.lines }).map(function (n) { return n.message; });
  }
  // Test Play lives in Saga Studio; on Story Forge's own page there is no player, so the button is left out.
  function player() { var tp = window.Studio && window.Studio.testplay; return tp && Array.isArray(tp.KINDS) && tp.KINDS.indexOf('scene') >= 0 ? tp : null; }

  // ---------------------------------------------------------------- draft with Claude
  // Describe the scene or the change, and the words land in the screenplay box above, unsaved, with the staging notes. The
  // person reads, edits, asks again, or takes the draft back; Save is always theirs.
  function draftBox(rec, b, ta, notes) {
    var ask = st.ask[rec.id] = st.ask[rec.id] || { wish: '', map: '', tier: (b.story.settings && b.story.settings.draftTier) || 'sonnet', open: false };
    var box = el('details', 'sc-draft'); box.open = ask.open;
    box.addEventListener('toggle', function () { ask.open = box.open; });
    box.appendChild(el('summary', null, 'Draft with Claude'));
    var wish = el('textarea', 'inp'); wish.rows = 4; wish.maxLength = 3000; wish.value = ask.wish; wish.setAttribute('aria-label', 'What should happen');
    wish.placeholder = 'Describe the scene, or the change you want: who is there, where, what happens, how it should feel.';
    wish.addEventListener('input', function () { ask.wish = wish.value; });
    var maps = S.mapsFor(rec.chapter, b), sel = el('select', 'inp'); sel.setAttribute('aria-label', 'Where it happens');
    var used = S.parse(ta.value, b).cmds.filter(function (c) { return c.op === 'changeMap' && STORY.world.get(c.map, b); })[0];
    if (used && !maps.some(function (m) { return m.id === used.map; })) maps.unshift({ id: used.map, name: STORY.nameOf(used.map, used.map) });
    maps.forEach(function (m) { var o = el('option', null, esc(m.name)); o.value = m.id; sel.appendChild(o); });
    sel.value = ask.map || (used ? used.map : maps.length ? maps[0].id : ''); if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    sel.addEventListener('change', function () { ask.map = sel.value; });
    var tier = el('select', 'inp'); tier.setAttribute('aria-label', 'Model');
    [['haiku', 'Haiku, quickest and cheapest'], ['sonnet', 'Sonnet'], ['opus', 'Opus, most careful']].forEach(function (x) { var o = el('option', null, x[1]); o.value = x[0]; tier.appendChild(o); });
    tier.value = ask.tier; tier.addEventListener('change', function () { ask.tier = tier.value; });
    [['What should happen', wish], ['Where it happens', sel], ['Model', tier]].forEach(function (x) { var f = el('div', 'field'); f.appendChild(el('label', 'field-label', x[0])); f.appendChild(x[1]); box.appendChild(f); });
    var row = el('div', 'btn-row'), back = UI().button('Take the draft back', 'undo', '', function () {
      ta.value = st.before[rec.id]; st.draft[rec.id] = ta.value; delete st.before[rec.id]; back.hidden = true; st.notes[rec.id] = null; paintNotes(notes, null);
    });
    back.hidden = st.before[rec.id] === undefined;
    async function go(change) {
      if (change && !trim(wish.value)) { Kit.ui.toast('Say what to change first.', 'warn'); wish.focus(); return; }
      if (!change && !trim(wish.value) && !rec.chapter) { Kit.ui.toast('Describe the scene first.', 'warn'); wish.focus(); return; }
      var was = ta.value, r = await S.draft({ chapter: rec.chapter, map: sel.value, wish: wish.value, text: change ? was : '', tier: tier.value }, cur());
      if (!r) return;
      st.before[rec.id] = was; st.draft[rec.id] = r.text; st.notes[rec.id] = r.problems.concat(r.notes);
      if (!ta.isConnected) { Kit.ui.toast('The draft of ' + rec.name + ' is waiting on the Scenes tab.', 'ok', 6000); return; }
      ta.value = r.text; ta.rows = Math.min(24, Math.max(8, r.text.split('\n').length + 1)); back.hidden = false; paintNotes(notes, st.notes[rec.id]);
      Kit.ui.toast('Draft ready. Read it, then save it to keep it.', 'ok', 5000);
      ta.scrollIntoView({ block: 'nearest' });
    }
    row.appendChild(Kit.ai.button('Write a new draft', function () { return go(false); }, { kind: 'primary', busyLabel: 'Staging the scene...' }));
    row.appendChild(Kit.ai.button('Change this scene', function () { return go(true); }, { kind: 'ghost', busyLabel: 'Staging the change...' }));
    row.appendChild(back);
    box.appendChild(row);
    box.appendChild(el('p', 'muted', 'Claude gets the chapter, the cast, and the real map, then a checker walks the draft and sends back anything that runs into a wall. It uses the Claude API key in Settings, which stays in this browser.'));
    return box;
  }
  function trim(s) { return String(s === undefined || s === null ? '' : s).trim(); }

  function sceneItem(rec, b) {
    var wrap = el('div', 'fg-item ev-item'), open = !!st.open[rec.id], simple = S.simple(rec), users = E.usedBy ? E.usedBy(rec.id, b) : [];
    wrap.dataset.scene = rec.id;
    var meta = UI().chip('chip-accent', SLOT_LABEL[rec.scene] || 'Scene') + (rec.chapter ? ' ' + UI().chip('chip-muted', chName(rec.chapter)) : '') +
      (rec.origin === 'user' ? ' ' + UI().chip('chip-muted', 'yours') : E.isEdited(rec) ? ' ' + UI().chip('chip-muted', 'edited') : '') +
      (users.length ? '' : ' ' + UI().chip('chip-warning', 'nothing plays it', 'No event runs this scene. Add a Run another event command that points at it.'));
    var head = el('button', 'btn fg-head', '<span class="fg-name">' + esc(rec.name) + '</span><span class="fg-meta">' + meta + '</span>');
    head.type = 'button'; head.setAttribute('aria-expanded', open ? 'true' : 'false');
    var body = el('div', 'fg-body'); body.hidden = !open;
    function fill() {
      U.clear(body);
      if (rec.notes && rec.origin !== 'user') body.appendChild(el('p', 'ev-notes muted', esc(rec.notes)));
      var ta = el('textarea', 'inp sc-script'); ta.rows = Math.min(16, Math.max(5, S.cmdsOf(rec).length + 2)); ta.spellcheck = false; ta.setAttribute('aria-label', 'Screenplay for ' + rec.name);
      ta.value = st.draft[rec.id] !== undefined ? st.draft[rec.id] : S.format(S.cmdsOf(rec), b);
      var msg = el('div', 'field-msg');
      if (!simple) {
        ta.readOnly = true;
        body.appendChild(el('p', 'msg msg-warning', 'This scene holds a choice, a condition, a battle, or more than one page, which a screenplay cannot write. Edit it in the Events tab.'));
      } else ta.addEventListener('input', function () { st.draft[rec.id] = ta.value; });
      var notes = el('div', 'sc-check'); notes.setAttribute('aria-live', 'polite');
      body.appendChild(ta); body.appendChild(msg); body.appendChild(notes);
      if (st.notes[rec.id]) paintNotes(notes, st.notes[rec.id]);
      function save() {
        var r = S.save(rec.id, ta.value, cur());
        if (!r.ok) { msg.innerHTML = '<span class="msg msg-error">' + esc(problemText(r)) + '</span>'; return false; }
        delete st.draft[rec.id]; delete st.before[rec.id]; st.notes[rec.id] = stageNotes(rec, ta.value);
        return true;
      }
      var row = el('div', 'btn-row');
      if (simple) {
        row.appendChild(UI().button('Save scene', 'check', 'btn-primary', function () { if (save()) { Kit.ui.toast('Scene saved.', 'ok'); redraw(); } }));
        if (player()) row.appendChild(UI().button('Save and play', 'jump', '', function () {
          if (!save()) return;
          var res = player().open({ kind: 'scene', scene: rec.id });
          if (res && res.ok === false) Kit.ui.toast(res.reason || 'That scene could not be played.', 'warn', 7000);
          redraw();
        }));
        row.appendChild(UI().button('Check the staging', 'search', '', function () { st.notes[rec.id] = stageNotes(rec, ta.value); paintNotes(notes, st.notes[rec.id]); }));
      }
      row.appendChild(UI().button('Open in Events', 'spark', '', function () { if (Kit.go('events') !== false && STORY.WS && STORY.WS.events && STORY.WS.events.focus) STORY.WS.events.focus(rec.id); }));
      if (rec.origin === 'generated') row.appendChild(UI().button('Reset to generated', 'undo', '', function () { var r = E.reset(rec.id, cur()); if (!r.ok) Kit.ui.toast(problemText(r), 'warn', 5000); else { delete st.draft[rec.id]; Kit.ui.toast('Scene reset.', 'ok'); redraw(); } }));
      if (rec.origin === 'user') row.appendChild(UI().button('Delete', 'x', '', function () { Kit.ui.confirm({ title: 'Delete ' + rec.name + '?', okLabel: 'Delete scene', message: users.length ? plural(users.length, 'event') + ' run it and will point at nothing.' : 'Nothing runs it.' }).then(function (ok) { if (!ok) return; S.remove(rec.id, cur()); Kit.ui.toast('Scene deleted.', 'ok'); redraw(); }); }));
      body.appendChild(row);
      if (simple) body.appendChild(draftBox(rec, b, ta, notes));
      if (users.length) body.appendChild(el('p', 'muted', 'Played by ' + users.map(function (u) { return esc(u.name); }).join(', ') + '.'));
    }
    if (open) fill();
    head.addEventListener('click', function () {
      st.open[rec.id] = body.hidden;
      if (body.hidden) fill();
      body.hidden = !body.hidden; head.setAttribute('aria-expanded', body.hidden ? 'false' : 'true');
    });
    wrap.appendChild(head); wrap.appendChild(body);
    return wrap;
  }

  function newScene() {
    var body = el('div', 'ev-dlg'), nm = el('input', 'inp'), slot = el('select', 'inp'), ch = el('select', 'inp');
    nm.type = 'text'; nm.maxLength = 120; nm.setAttribute('aria-label', 'Name');
    E.SCENES.forEach(function (k) { var o = el('option', null, esc(SLOT_LABEL[k])); o.value = k; slot.appendChild(o); }); slot.value = 'custom';
    var o0 = el('option', null, 'No chapter'); o0.value = ''; ch.appendChild(o0);
    STORY.chapters().forEach(function (c) { var o = el('option', null, esc(c.name || c.id)); o.value = c.id; ch.appendChild(o); });
    [['Name', nm], ['What it is for', slot], ['Chapter', ch]].forEach(function (x) { var f = el('div', 'field'); f.appendChild(el('label', 'field-label', x[0])); f.appendChild(x[1]); body.appendChild(f); });
    var msg = el('div', 'field-msg'); body.appendChild(msg);
    Kit.ui.dialog({ title: 'New scene', body: body, actions: [{ label: 'Cancel', kind: 'ghost', value: null }, { label: 'Add', kind: 'primary', onClick: function () {
      var r = S.add({ name: nm.value, scene: slot.value, chapter: ch.value, text: 'CARD narration: ...' }, cur());
      if (!r.ok) { msg.innerHTML = '<span class="msg msg-error">' + esc(problemText(r)) + '</span>'; return false; }
      st.open[r.record.id] = true; Kit.ui.toast('Scene added. Add a Run another event command where it should play.', 'ok', 6000); redraw();
    } }] });
  }
  function importScenes() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,.md,text/plain'; inp.style.display = 'none';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var r = S.importText(String(rd.result || ''), cur());
        if (!r.ok) { Kit.ui.toast(problemText(r), 'warn', 9000); return; }
        Kit.ui.toast(plural(r.made.length, 'scene') + ' added, ' + plural(r.updated.length, 'scene') + ' replaced' + (r.skipped.length ? ', ' + r.skipped.length + ' skipped' : '') + '.', 'ok', 6000); redraw();
      };
      rd.readAsText(f);
    });
    document.body.appendChild(inp); inp.click(); setTimeout(function () { U.detach(inp); }, 60000);
  }

  function render(host) {
    var b = cur(), list = S.list(b), exp = E.expected(b);
    var head = el('section', 'panel');
    head.innerHTML = '<h2 class="panel-title">Scenes</h2><p class="muted fg-lead">Cutscenes: full screen cards, flashes, shakes, fades, music, and spoken lines, written as a screenplay. The game opens on the premise, shows a card for each chapter, stages each boss, and ends with cards for the epilogue. Edit any of them here, write your own, or import a whole set from a text file.</p>';
    head.appendChild(el('div', 'fg-stats', UI().chip('chip-accent', plural(list.length, 'scene')) + (exp.missing || exp.stale ? ' ' + UI().chip('chip-warning', exp.missing ? 'not built yet' : 'out of date', 'Press Update events on the Events tab to build the scenes the story asks for.') : '')));
    var row = el('div', 'btn-row');
    row.appendChild(UI().button('New scene', 'plus', 'btn-primary', newScene));
    row.appendChild(UI().button('Import scenes', 'upload', '', importScenes));
    row.appendChild(UI().button('Export scenes', 'download', '', function () { U.download('scenes.txt', S.exportText(cur()), 'text/plain'); }));
    row.appendChild(UI().button(st.help ? 'Hide the screenplay guide' : 'Screenplay guide', 'book', '', function () { st.help = !st.help; redraw(); }));
    head.appendChild(row);
    if (st.help) head.appendChild(el('pre', 'sc-help', esc(HELP.join('\n') + '\n\nOne command to a line. A card number is its hold in frames (60 is about a second); 0 waits for a key. The words after | are a smaller line. Lines starting with # are notes. Import files start each scene with == Name | slot | chapter.')));
    host.appendChild(head);
    var title = el('section', 'panel fg-card');
    title.appendChild(el('h3', 'section-h', 'Title screen'));
    title.appendChild(el('p', 'muted', 'The title screen belongs to the Art stage: its text, size, layout, colors, credit line, and backdrop are set in Art and Audio, under the UI kit. This tab stages everything after it.'));
    host.appendChild(title);
    var groups = {};
    list.forEach(function (r) { (groups[r.scene || 'custom'] = groups[r.scene || 'custom'] || []).push(r); });
    // The author's own scenes come first, in chapter order; the generated cards and boss moments follow.
    var ord = {}; STORY.chapters(b).forEach(function (c, i) { ord[c.id] = i; });
    if (groups.custom) groups.custom.sort(function (x, y) { return (ord[x.chapter] === undefined ? 999 : ord[x.chapter]) - (ord[y.chapter] === undefined ? 999 : ord[y.chapter]); });
    ['custom'].concat(E.SCENES.filter(function (k) { return k !== 'custom'; })).forEach(function (k) {
      if (!groups[k]) return;
      var p = el('section', 'panel fg-card');
      p.appendChild(el('h3', 'section-h', SLOT_LABEL[k]));
      var items = el('div', 'fg-list');
      groups[k].forEach(function (r) { items.appendChild(sceneItem(r, b)); });
      p.appendChild(items); host.appendChild(p);
    });
    if (!list.length) host.appendChild(el('div', 'empty-line', 'No scenes yet. Build the events from the world on the Events tab and the opening, chapter, boss, and ending scenes appear here.'));
  }
  function focus(id) { if (id) { st.open[id] = true; } }
  STORY.WS = STORY.WS || {};
  STORY.WS.scenes = { render: render, focus: focus };
})();
// === WS:SCENES END ===
