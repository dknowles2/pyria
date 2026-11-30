// English UI message catalog — the source of truth every other locale is
// translated from, and the fallback `t()` uses for any key a locale is missing.
//
// This is a JS module rather than JSON on purpose: it is in the module graph, so
// English is available synchronously at boot and in unit tests with no fetch and
// no chance of a key showing through before a catalog loads. Other locales are
// JSON in this directory and are fetched at runtime.
//
// Conventions:
//   - Keys are namespaced by surface: pip.*, ui.*, onboarding.*, cutscene.*
//   - {placeholder} is substituted by i18n.js interpolate()
//   - Plurals use `<key>.one` / `<key>.other` (CLDR categories) via tPlural()
//
// Player-facing text here follows rule 0 in .agents/rules/lesson-authoring.md:
// short everyday words for a 10-year-old. `npm run test:text` checks this file.

export const messages = {
  // ---- Pip's error translator (web/js/pyRunner.js) ------------------------
  // {where} is either empty or ` on line 7`, so a translation can move it to
  // wherever the sentence needs it.
  'pip.where': ' on line {line}',
  'pip.success': 'Chirp! Your Python spell worked like a charm!',
  'pip.timeout':
    "Whoa! Your spell got stuck in an endless loop (like a 'while' loop that never stops)! I hit the emergency stop after 3 seconds so Pyria didn't freeze. Check that your 'while' loop updates its counter (like count += 1) or reaches a stopping condition, then try again!",
  'pip.bootTimeout':
    'Hold tight! Pip is still warming up the Python spellbook. Tap Run again in a few seconds!',

  'pip.syntax.unterminatedString':
    'Oops{where}! It looks like a quote mark (" or \') was opened but never closed. Wrap your text in matching quotes!',
  'pip.syntax.unclosed':
    "Almost there{where}! Check if you left an opening parenthesis '(' without its matching ')'!",
  'pip.syntax.expectedColon':
    "Chirp{where}! Remember that 'if', 'elif', 'else', 'for', 'while', 'def', 'class', 'try', 'except', and 'with' lines need a colon ':' at the very end!",
  'pip.syntax.generic':
    "Python got a tiny bit confused by the spelling or punctuation{where}. Double-check quotes, parentheses (), and colons ':'! ({msg})",

  'pip.indent.expectedBlock':
    "Watch your spacing{where}! After a colon ':' (like 'if', 'elif', 'else', 'for', 'while', 'def', 'class', 'try', 'except', or 'with'), the lines inside MUST be pushed over by 4 spaces. Put your cursor at the start of that line and tap '⇥ Indent' (or 4 spaces)!",
  'pip.indent.unexpected':
    "Extra spaces spotted{where}! Normal lines (not inside an 'if', 'for', 'while', 'def', 'class', 'try', or 'with' block) need to start all the way at the left edge with 0 spaces.",
  'pip.indent.generic':
    "Watch your spacing{where}! Code inside an 'if', 'elif', 'else', 'for', 'while', 'def', 'class', 'try', 'except', or 'with' block needs to be indented 4 spaces (tap '⇥ Indent'), and normal lines start at the left edge.",

  'pip.name.self':
    "Hmm{where}, Python doesn't know 'self' here! Remember: 'self' only works inside an action that belongs to a class, and it has to be the first input inside '()', like 'def roar(self, ...):'.",
  'pip.name.variable':
    'Hmm{where}, Python doesn\'t know what \'{name}\' is yet! Did you spell it the same way, or forget quotes around text like "{name}"?',
  'pip.name.generic':
    'Python couldn\'t find one of your variable or function names{where}. Check your spelling and capitalization!',

  'pip.attribute.none':
    "Oops{where}! That value is None (empty), so it doesn't have '.{attr}'. Make sure your variable or function actually returned a value before calling '.{attr}'!",
  'pip.attribute.object':
    "Pip checked your {objType}{where}, and it doesn't have '.{attr}'! Check the spelling after the dot. Inside a class, make sure you set 'self.{attr}' in '__init__', or that you spelled the action's name right!",
  'pip.attribute.generic':
    "Pip couldn't find that name after the dot{where}! Check your spelling after the dot '.' (and inside a class, values you stored need 'self.'). Detail: {msg}",

  'pip.type.missingArgs':
    "Almost there{where}! You called a function without enough inputs inside '()'. Check how many inputs it expects! ({msg})",
  'pip.type.argCount':
    "Whoa{where}! You passed a different number of inputs than the function expects inside '()' (if this is an action in a class, remember 'self' counts as the first input!). Detail: {msg}",
  'pip.type.mismatch':
    'Mix-and-match alert{where}! You tried to combine two different kinds of things (like adding text and a number, or passing in the wrong kind of value). Detail: {msg}',

  'pip.value': "Good spell format{where}, but the value didn't quite fit: {msg}",
  'pip.zeroDivision':
    "Whoa{where}! Even dragons can't divide by zero! Check the number after / or // or %.",
  'pip.index':
    'Careful{where}! You reached past the end of a list. Remember Python starts counting at 0!',
  'pip.key':
    'Pip peeked inside your dictionary{where} and couldn\'t find the key {msg}. Check the exact spelling!',
  'pip.eof': 'Whoa{where}! {msg}',
  'pip.eof.default':
    'Your spell called input() again after every input line was already read. Check your loop stopping rule!',
  'pip.assertion.withMessage':
    'Your code ran without crashing, nice! One tiny tweak needed: {msg}',
  'pip.assertion.generic':
    'Your code ran cleanly, but the output or variable value did not quite match the Trial objective yet. Check the exact spelling, numbers, and capitalization!',
  'pip.unknown': 'Pip spotted a {type}{where}: {msg}',
  'pip.unknown.default': 'Something unexpected happened. Try tweaking your spell!',

  // ---- static markup in web/index.html -----------------------------------
  // Generated by `node scripts/i18n-extract.mjs --write`, which marks each
  // element with data-i18n and leaves the English text inline as the default.
  // `npm run test:i18n` fails if a key here stops matching that inline text.
  "ui.account-signout.sign-out": "Sign Out",
  "ui.admin-account-bar.account": "Account:",
  "ui.cc-familiarity-options.arialabel.python-experience-level": "Python experience level",
  "ui.cc-live-python-box.generated-from-your-picks": "Generated from your picks",
  "ui.cc-live-python-box.live-python-preview": "🐍 Live Python Preview",
  "ui.charcreate-advanced-panel.click-or-tap-inside": "Click or tap inside the box to type",
  "ui.charcreate-advanced-panel.hero-forge-python-code": "⌨️ HERO FORGE PYTHON CODE",
  "ui.charcreate-advanced.advanced-mode-write-python": "⚡ Advanced Mode: Write Python",
  "ui.charcreate-back.back-to-title": "← Back to Title",
  "ui.charcreate-music.music-on": "🎵 Music: On",
  "ui.charcreate-music.title.toggle-background-music": "Toggle Background Music",
  "ui.charcreate-output.pip-says": "🐉 Pip says:",
  "ui.charcreate-output.run-python": "Run Python",
  "ui.charcreate-py-status.loading-python": "Loading Python...",
  "ui.charcreate-quick-keys.arialabel.python-quick-keys": "Python Quick Keys",
  "ui.charcreate-reset.reset-starter-code": "↺ Reset Starter Code",
  "ui.charcreate-run.run-python": "▶ Run Python",
  "ui.charcreate-spellbook-box.click-any-pill-to": "(click any pill to insert)",
  "ui.charcreate-start.start-adventure": "✦ Start Adventure",
  "ui.charcreate-visual-panel.2-16-characters": "(2–16 characters)",
  "ui.charcreate-visual-panel.calibrates-hints-starter-code": "(calibrates hints & starter code)",
  "ui.charcreate-visual-panel.hairstyle": "Hairstyle",
  "ui.charcreate-visual-panel.placeholder.enter-hero-name": "Enter hero name...",
  "ui.charcreate-visual-panel.skin-tone": "Skin Tone",
  "ui.charcreate-visual-panel.tunic-color": "Tunic Color",
  "ui.charcreate.forge-your-code-tamer": "Forge Your Code-Tamer Hero",
  "ui.enter-hero-code.enter-hero-code": "🔑 Enter Hero Code",
  "ui.forge-panel-title.hero-forge": "Hero Forge",
  "ui.game.shards": "Shards",
  "ui.game.title.byte-shards": "Byte Shards",
  "ui.hero-link-parent.link-account": "🔗 Link Account",
  "ui.hero-signout.switch-hero": "Switch Hero",
  "ui.hud-admin-cutscene-preview.arialabel.admin-preview-cutscene": "Admin Preview Cutscene",
  "ui.hud-admin-cutscene-preview.title.admin-preview-story-era": "Admin: Preview Story & Era-Transition Cutscenes",
  "ui.hud-admin-realm-jump.arialabel.admin-jump-to-era": "Admin Jump to Era or Realm",
  "ui.hud-admin-realm-jump.title.admin-jump-to-any": "Admin: Jump to any Era / Realm",
  "ui.hud-autopath.title.auto-walk-to-your": "Auto-walk to your next Trial or objective (or click any minimap marker to travel)",
  "ui.hud-autopath.walk-to-next": "🧭 Walk to Next",
  "ui.hud-dragons.title.rescued-dragons": "Rescued Dragons",
  "ui.hud-era-badge.8-bit-era": "8-Bit Era",
  "ui.hud-hero-code.save-to-cloud": "☁️ Save to Cloud",
  "ui.hud-hero-code.title.save-your-hero-to": "Save your hero to the cloud with a Hero Code",
  "ui.hud-hero-name.code-tamer": "Code-Tamer",
  "ui.hud-menu.menu": "☰ Menu",
  "ui.hud-menu.title.game-menu-esc": "Game Menu (Esc)",
  "ui.hud-music.music-on": "🎵 Music: On",
  "ui.hud-music.title.toggle-background-music": "Toggle Background Music",
  "ui.hud-mute.title.toggle-sound-effects": "Toggle Sound Effects",
  "ui.hud-objective.walk-with-wasd-or": "Walk with WASD or Arrow keys. Press E or click nearby to talk to Elder Ada!",
  "ui.hud-py-status.python-loading": "Python: Loading...",
  "ui.hud-realm-name.whispering-meadow": "Whispering Meadow",
  "ui.hud-rename.arialabel.rename-hero": "Rename Hero",
  "ui.hud-rename.title.rename-hero": "Rename Hero",
  "ui.hud-secrets.secrets-0": "✦ Secrets: 0",
  "ui.hud-secrets.title.secrets-found-bonus-trials": "Secrets Found (Bonus Trials & Easter Eggs)",
  "ui.hud-title.title": "← Title",
  "ui.hud-title.title.save-return-to-main": "Save & Return to Main Title Screen",
  "ui.hud-trials-progress.title.realm-trials-completed": "Realm Trials Completed",
  "ui.hud-trials-progress.trials-0-0": "★ Trials: 0/0",
  "ui.hud-workshop.title.open-bram-s-workshop": "Open Bram's Workshop",
  "ui.hud-workshop.workshop": "⚒ Workshop",
  "ui.interact-prompt-label.talk-to-elder-ada": "Talk to Elder Ada",
  "ui.new-adventure.start-new-adventure": "✦ Start New Adventure",
  "ui.parent-console.open-console": "Open Console →",
  "ui.preview-turn.title.turn-hero": "Turn hero",
  "ui.preview-turn.turn": "↻ Turn",
  "ui.region-banner.elder-ada-s-clearing": "Elder Ada's Clearing",
  "ui.saves-count.loading": "Loading...",
  "ui.saves-list.checking-elder-ada-s": "Checking Elder Ada's Great Compiler for saved heroes...",
  "ui.title-builder.builder": "🛠️ Builder",
  "ui.title-music.music-on": "🎵 Music: On",
  "ui.title-music.title.toggle-background-music": "Toggle Background Music",
  "ui.title-parents.sign-in": "👤 Sign In",
  "ui.title-user-pill.signed-in": "👤 Signed In",
  "ui.title.account-parent-console": "👤 Account & Parent Console",
  "ui.title.python-adventure-rpg": "PYTHON ADVENTURE RPG",
  "ui.title.return-of-the-bits": "Return of the Bits",
  "ui.title.saved-heroes": "Saved Heroes",
  "ui.title.sign-in-to-sync": "Sign in to sync heroes across devices, track Python progress, tune difficulty & Pip hints, or manage family heroes.",
  "ui.touch-interact-label.act": "Act",
  "ui.touch-interact.arialabel.interact": "Interact",
  "ui.touch-joystick.arialabel.virtual-thumbstick": "Virtual Thumbstick",
};

export default messages;
