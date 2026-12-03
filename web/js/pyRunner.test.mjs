import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Minimal DOM & MessageChannel harness to test PyRunner lifecycle, queueing,
// timeout respawn, stale-generation filtering, and untrusted-result sanitization.
function installMockDom() {
  const iframes = [];

  class MockIframe {
    constructor() {
      this.attributes = new Map();
      this.style = {};
      this.listeners = new Map();
      this.removed = false;
      this.receivedPorts = [];
      this.contentWindow = {
        postMessage: (data, targetOrigin, transfer) => {
          this.lastInit = { data, targetOrigin, transfer };
          if (Array.isArray(transfer) && transfer[0]) {
            this.receivedPorts.push(transfer[0]);
          }
        },
      };
    }

    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }

    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }

    addEventListener(type, fn, opts) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push({ fn, once: Boolean(opts && opts.once) });
    }

    dispatch(type) {
      const list = this.listeners.get(type) || [];
      const remaining = [];
      for (const entry of list) {
        entry.fn();
        if (!entry.once) remaining.push(entry);
      }
      this.listeners.set(type, remaining);
    }

    remove() {
      this.removed = true;
      setTimeout(() => {
        for (const p of this.receivedPorts) {
          try {
            p.close();
          } catch {
            // ignore
          }
        }
      }, 5);
    }
  }

  globalThis.document = {
    body: {
      appendChild(el) {
        iframes.push(el);
        queueMicrotask(() => el.dispatch('load'));
      },
    },
    createElement(tag) {
      assert.equal(tag, 'iframe');
      return new MockIframe();
    },
    addEventListener() {},
  };

  return { iframes };
}

// Import before installing mock document so the module singleton does not spawn an extra channel.
const pyRunnerSrc = fs.readFileSync(new URL('./pyRunner.js', import.meta.url), 'utf8');
const i18nSpecifier = pyRunnerSrc.match(/['"](\.\/i18n\.js[^'"]*)['"]/)?.[1] || './i18n.js';
const { PyRunner, getSandboxMessages, translateErrorForPip } = await import('./pyRunner.js');
const { resetI18nForTests, setCatalog, setLocale } = await import(i18nSpecifier);
const { iframes } = installMockDom();

async function flushMicrotasks() {
  await new Promise((r) => setTimeout(r, 10));
}

test('spawns opaque-origin sandboxed iframe with allow-scripts only', async () => {
  const startLen = iframes.length;
  const runner = new PyRunner({ executionTimeoutMs: 80, bootTimeoutMs: 120 });
  await flushMicrotasks();

  assert.equal(iframes.length, startLen + 1);
  const iframe = iframes.at(-1);
  assert.equal(iframe.getAttribute('sandbox'), 'allow-scripts');
  assert.equal(iframe.lastInit.data.type, 'pyria:init');
  assert.equal(iframe.lastInit.targetOrigin, '*');
  assert.equal(iframe.receivedPorts.length, 1);

  // Duplicate load event must be ignored ({ once: true }) so port2 is never re-transferred
  iframe.dispatch('load');
  assert.equal(iframe.receivedPorts.length, 1);

  // Teardown sends deterministic terminate message to sandbox port
  const teardownMsgs = [];
  iframe.receivedPorts[0].onmessage = (ev) => teardownMsgs.push(ev.data);
  runner._teardownSandbox();
  await flushMicrotasks();
  assert.ok(teardownMsgs.some((m) => m && m.type === 'terminate'));
});

test('queues runs during boot and does NOT tear down sandbox on boot timeout', async () => {
  const startLen = iframes.length;
  const runner = new PyRunner({ executionTimeoutMs: 80, bootTimeoutMs: 50 });
  await flushMicrotasks();

  const iframe = iframes.at(-1);
  const sandboxPort = iframe.receivedPorts[0];
  const receivedRuns = [];
  sandboxPort.onmessage = (ev) => receivedRuns.push(ev.data);

  const res = await runner.runTrial('print(1)', '');
  assert.equal(res.passed, false);
  assert.equal(res.timedOut, false);
  assert.equal(res.errorType, 'BootTimeoutError');
  assert.equal(receivedRuns.length, 0, 'queued run must not be sent before ready');
  assert.equal(iframe.removed, false, 'boot timeout must not tear down the sandbox');
  assert.equal(iframes.length, startLen + 1, 'no duplicate iframe spawned');

  // Now Pyodide finishes downloading -> ready -> next run succeeds on same iframe
  sandboxPort.postMessage({ type: 'ready' });
  await flushMicrotasks();
  assert.equal(runner.getStatus().state, 'ready');

  sandboxPort.onmessage = (ev) => {
    sandboxPort.postMessage({
      type: 'result',
      id: ev.data.id,
      result: { passed: true, stdout: 'ok\n', stderr: '' },
    });
  };
  const ok = await runner.runTrial('print("ok")', '');
  assert.equal(ok.passed, true);
  assert.equal(ok.stdout, 'ok\n');

  runner._teardownSandbox();
});

test('flushes bootQueue on ready and enforces execution timeout with respawn', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 60, bootTimeoutMs: 500 });
  await flushMicrotasks();

  const iframe1 = iframes.at(-1);
  const port1 = iframe1.receivedPorts[0];
  const sentToPort1 = [];
  port1.onmessage = (ev) => sentToPort1.push(ev.data);

  // Queue an infinite-loop run before ready
  const loopPromise = runner.runTrial('while True:\n  pass', '');
  await flushMicrotasks();
  assert.equal(sentToPort1.length, 0);

  // Sandbox becomes ready -> run is flushed and hits 60ms execution timeout
  port1.postMessage({ type: 'ready' });
  const loopRes = await loopPromise;
  assert.equal(loopRes.passed, false);
  assert.equal(loopRes.timedOut, true);
  assert.equal(loopRes.errorType, 'TimeoutError');
  assert.equal(sentToPort1.length, 1);
  assert.equal(iframe1.removed, true, 'timed-out iframe must be torn down');

  // Respawned iframe2 handles subsequent runs cleanly
  await flushMicrotasks();
  const iframe2 = iframes.at(-1);
  assert.notEqual(iframe2, iframe1);
  const port2 = iframe2.receivedPorts[0];
  port2.onmessage = (ev) => {
    port2.postMessage({
      type: 'result',
      id: ev.data.id,
      result: { passed: true, stdout: 'recovered\n', stderr: '' },
    });
  };

  // Stale message from port1 must be ignored
  port1.postMessage({ type: 'ready' });
  await flushMicrotasks();
  assert.equal(runner.getStatus().state, 'loading');

  port2.postMessage({ type: 'ready' });
  const recovered = await runner.runTrial('print("recovered")', '');
  assert.equal(recovered.passed, true);
  assert.equal(recovered.stdout, 'recovered\n');

  runner._teardownSandbox();
});

test('sanitizes untrusted/malformed sandbox results without throwing', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 200, bootTimeoutMs: 200 });
  await flushMicrotasks();

  const iframe = iframes.at(-1);
  const port = iframe.receivedPorts[0];
  port.postMessage({ type: 'ready' });
  await flushMicrotasks();

  port.onmessage = (ev) => {
    port.postMessage({
      type: 'result',
      id: ev.data.id,
      result: {
        passed: 'truthy',
        stdout: 12345,
        stderr: { bad: true },
        errorLine: Number.NaN,
        ownedUnlockIds: 'not-an-array',
        byteShards: -999,
        purchased: [1, 'Valid Item', null],
        equipped: null,
        appearance: ['bad-array'],
        stats: { charisma: 'evil', courage: 3.9 },
      },
    });
  };

  const res = await runner.runWorkshop('wear_hat("explorer")', [], {});
  assert.equal(res.passed, true);
  assert.equal(res.stdout, '');
  assert.equal(res.stderr, '');
  assert.equal(res.errorLine, null);
  assert.deepEqual(res.ownedUnlockIds, []);
  assert.equal(res.byteShards, 0);
  assert.deepEqual(res.purchased, ['Valid Item']);
  assert.deepEqual(res.equipped, []);
  assert.deepEqual(res.appearance, {});
  assert.deepEqual(res.stats, { charisma: 0, courage: 3 });
  assert.deepEqual(res.inventory, { arrows: 0, potions: 0 });
  assert.deepEqual(res.customItems, []);

  runner._teardownSandbox();
});

test('#94: preserves streamed partial stdout on timeout and enforces cap', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 70, bootTimeoutMs: 200 });
  await flushMicrotasks();

  const iframe = iframes.at(-1);
  const port = iframe.receivedPorts[0];
  port.postMessage({ type: 'ready' });
  await flushMicrotasks();

  port.onmessage = (ev) => {
    if (ev.data.type !== 'run') return;
    port.postMessage({ type: 'stdout', id: ev.data.id, chunk: 'tick 0\ntick 1\n' });
    port.postMessage({ type: 'stdout', id: ev.data.id, chunk: 'tick 2\n' });
    // Never sends 'result' -> triggers execution timeout
  };

  const res = await runner.runTrial('while True:\n  print("tick")', '');
  assert.equal(res.passed, false);
  assert.equal(res.timedOut, true);
  assert.equal(res.errorType, 'TimeoutError');
  assert.equal(res.stdout, 'tick 0\ntick 1\ntick 2\n');
  assert.match(res.pipMessage, /while/i);
  assert.match(res.pipMessage, /endless loop/i);

  // Test cap truncation on huge streamed output
  await flushMicrotasks();
  const port2 = iframes.at(-1).receivedPorts[0];
  port2.postMessage({ type: 'ready' });
  await flushMicrotasks();
  port2.onmessage = (ev) => {
    if (ev.data.type !== 'run') return;
    const manyLines = Array.from({ length: 260 }, (_, i) => `line ${i}`).join('\n') + '\n';
    port2.postMessage({ type: 'stdout', id: ev.data.id, chunk: manyLines });
  };
  const capped = await runner.runTrial('while True:\n  print("x")', '');
  assert.equal(capped.timedOut, true);
  assert.ok(capped.stdout.includes('... (output truncated)'));
  assert.ok(capped.stdout.split('\n').length <= 205);

  runner._teardownSandbox();
});

test('#94: translateErrorForPip handles TimeoutError even without timedOut flag', () => {
  const timeoutRes = translateErrorForPip({
    passed: false,
    timedOut: false,
    errorType: 'TimeoutError',
    errorMessage: 'Execution exceeded 3 seconds',
  });
  assert.match(timeoutRes.pipMessage, /endless loop/i);
  assert.match(timeoutRes.pipMessage, /while/i);
});

test('#95: translateErrorForPip covers later Python concepts (colons, indentation, self, AttributeError, arg-count TypeError)', () => {
  // SyntaxError colon hint includes all later keywords
  const colonRes = translateErrorForPip({
    passed: false,
    errorType: 'SyntaxError',
    errorMessage: "expected ':'",
    errorLine: 3,
  });
  for (const kw of ['if', 'elif', 'else', 'for', 'while', 'def', 'class', 'try', 'except', 'with']) {
    assert.ok(colonRes.pipMessage.includes(`'${kw}'`), `colon hint missing ${kw}`);
  }

  // IndentationError includes later keywords
  const indentRes = translateErrorForPip({
    passed: false,
    errorType: 'IndentationError',
    errorMessage: 'expected an indented block after function definition',
    errorLine: 2,
  });
  assert.match(indentRes.pipMessage, /def/);
  assert.match(indentRes.pipMessage, /class/);
  assert.match(indentRes.pipMessage, /while/);
  assert.match(indentRes.pipMessage, /try/);

  // NameError special-case for self
  const selfNameRes = translateErrorForPip({
    passed: false,
    errorType: 'NameError',
    errorMessage: "name 'self' is not defined",
    errorLine: 4,
  });
  assert.match(selfNameRes.pipMessage, /action that belongs to a class/i);
  assert.match(selfNameRes.pipMessage, /def roar\(self/);

  // Normal NameError still gives variable hint
  const normalNameRes = translateErrorForPip({
    passed: false,
    errorType: 'NameError',
    errorMessage: "name 'drago' is not defined",
    errorLine: 1,
  });
  assert.match(normalNameRes.pipMessage, /drago/);

  // AttributeError for class/method typo
  const attrRes = translateErrorForPip({
    passed: false,
    errorType: 'AttributeError',
    errorMessage: "'Dragon' object has no attribute 'fly'",
    errorLine: 8,
  });
  assert.match(attrRes.pipMessage, /Dragon/);
  assert.match(attrRes.pipMessage, /self\.fly/);

  // AttributeError for NoneType
  const noneAttrRes = translateErrorForPip({
    passed: false,
    errorType: 'AttributeError',
    errorMessage: "'NoneType' object has no attribute 'append'",
    errorLine: 5,
  });
  assert.match(noneAttrRes.pipMessage, /None/);
  assert.match(noneAttrRes.pipMessage, /\.append/);

  // TypeError argument-count cases
  const missingArgRes = translateErrorForPip({
    passed: false,
    errorType: 'TypeError',
    errorMessage: "greet() missing 1 required positional argument: 'name'",
    errorLine: 6,
  });
  assert.match(missingArgRes.pipMessage, /without enough inputs/i);

  const tooManyArgsRes = translateErrorForPip({
    passed: false,
    errorType: 'TypeError',
    errorMessage: 'Dragon.roar() takes 1 positional argument but 2 were given',
    errorLine: 7,
  });
  assert.match(tooManyArgsRes.pipMessage, /different number of inputs/i);
  assert.match(tooManyArgsRes.pipMessage, /self/);
});

function extractSandboxPythonConstants() {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const html = fs.readFileSync(path.join(dir, '..', 'py-sandbox.html'), 'utf8');
  const extract = (name) => {
    const marker = `const ${name} = \``;
    const start = html.indexOf(marker);
    assert.notEqual(start, -1, `Could not find ${name} in py-sandbox.html`);
    let i = start + marker.length;
    let raw = '';
    while (i < html.length) {
      if (html[i] === '`' && html[i - 1] !== '\\') break;
      raw += html[i];
      i += 1;
    }
    return raw.replace(/\\\\/g, '\\');
  };
  return {
    guard: extract('SANDBOX_GUARD_PY'),
    trial: extract('TRIAL_HARNESS_PY'),
    charcreate: extract('CHARCREATE_HARNESS_PY'),
    workshop: extract('WORKSHOP_HARNESS_PY'),
    boss: extract('BOSS_BATTLE_HARNESS_PY'),
  };
}

test('#98: sanitizes workshop inventory and customItems fields', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 200, bootTimeoutMs: 200 });
  await flushMicrotasks();

  const port = iframes.at(-1).receivedPorts[0];
  port.postMessage({ type: 'ready' });
  await flushMicrotasks();

  port.onmessage = (ev) => {
    port.postMessage({
      type: 'result',
      id: ev.data.id,
      result: {
        passed: true,
        stdout: 'Forged!\n',
        stderr: '',
        byteShards: 40,
        inventory: { arrows: 10.7, potions: -2 },
        customItems: ['Flame Blade (Power 5)', 999, 'Frost Staff (Power 8)'],
      },
    });
  };

  const res = await runner.runWorkshop('forge_arrows(10)', [], { byteShards: 90 });
  assert.equal(res.passed, true);
  assert.deepEqual(res.inventory, { arrows: 10, potions: 0 });
  assert.deepEqual(res.customItems, ['Flame Blade (Power 5)', 'Frost Staff (Power 8)']);

  runner._teardownSandbox();
});

test('#94: embedded Python streaming buffer emits chunks and caps huge output', () => {
  const { guard, trial } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}

chunks = []
r_stream = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "for i in range(250):\\n    print('line', i)",
    "testCode": "",
}), emit_stdout=lambda c: chunks.append(c)))
assert r_stream["passed"], r_stream
assert len(chunks) > 0
assert "... (output truncated)" in r_stream["stdout"]
print("STREAMING_BUFFER_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('STREAMING_BUFFER_OK'));
});

test('#98: embedded Python workshop builtins (get_shards, forge_arrows, brew_potion, forge_custom)', () => {
  const { guard, workshop } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${workshop}

w_res = json.loads(_pyria_run_workshop(json.dumps({
    "code": '''
class Blade:
    def __init__(self, name, power, element):
        self.name = name
        self.power = power
        self.element = element

if get_shards() >= 50:
    forge_arrows(3)
    brew_potion(2)
    forge_custom("Star Dagger", 4)
    forge_custom(Blade("Sunblade", 9, "Fire"))
''',
    "unlockables": [],
    "saveState": {"byteShards": 100, "inventory": {"arrows": 2, "potions": 1}, "customItems": []},
})))
assert w_res["passed"], w_res
assert w_res["byteShards"] == 100 - 15 - 20 - 15 - 15, w_res
assert w_res["inventory"] == {"arrows": 5, "potions": 3}, w_res
assert w_res["customItems"] == ["Star Dagger (Power 4)", "Sunblade (Fire, Power 9)"], w_res

# Rejects overly long .element without spending shards
w_bad = json.loads(_pyria_run_workshop(json.dumps({
    "code": '''
class Huge:
    def __init__(self):
        self.name = "Orb"
        self.power = 5
        self.element = "X" * 30
forge_custom(Huge())
''',
    "unlockables": [],
    "saveState": {"byteShards": 50, "inventory": {"arrows": 0, "potions": 0}, "customItems": []},
})))
assert not w_bad["passed"] and w_bad["errorType"] == "ValueError" and "24 characters" in w_bad["errorMessage"], w_bad

# 8-bit players use the say() / shout() training spells in the workshop too
w_say = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'say("Saving up!")\\nshout("forge", 3)',
    "unlockables": [],
    "saveState": {"byteShards": 10, "inventory": {"arrows": 0, "potions": 0}, "customItems": []},
})))
assert w_say["passed"] and w_say["stdout"].strip() == "Saving up!\\nFORGE 3", w_say
print("WORKSHOP_BUILTINS_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('WORKSHOP_BUILTINS_OK'));
});

test('#89: shout() uppercases string arguments and preserves non-strings', () => {
  const { guard, trial } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}

r = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": 'shout("hello", "pyria", 42)\\nsay("quiet")',
    "testCode": 'assert OUTPUT.strip() == "HELLO PYRIA 42\\\\nquiet"',
})))
assert r["passed"], r
print("SHOUT_UPPERCASE_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('SHOUT_UPPERCASE_OK'));
});

test('#85: runTrial forwards requiredConstructs and variants in sandbox payload', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 200, bootTimeoutMs: 200 });
  await flushMicrotasks();

  const iframe = iframes.at(-1);
  const port = iframe.receivedPorts[0];
  port.postMessage({ type: 'ready' });
  await flushMicrotasks();

  let capturedPayload = null;
  port.onmessage = (ev) => {
    capturedPayload = ev.data.payload;
    port.postMessage({
      type: 'result',
      id: ev.data.id,
      result: { passed: true, stdout: '15\n', stderr: '' },
    });
  };

  const res = await runner.runTrial('a = 3\nb = 4\ntotal = a + b\nprint(total)', 'assert total == 7', false, {
    requiredConstructs: ['math_op'],
    variants: [{ overrides: { a: 10, b: 5 }, expectOutput: '15', expectVars: { total: 15 } }],
    mockInputs: ['WIND', 'STOP'],
  });
  assert.equal(res.passed, true);
  assert.deepEqual(capturedPayload.requiredConstructs, ['math_op']);
  assert.deepEqual(capturedPayload.variants, [
    { overrides: { a: 10, b: 5 }, expectOutput: '15', expectVars: { total: 15 } },
  ]);
  assert.deepEqual(capturedPayload.mockInputs, ['WIND', 'STOP']);

  runner._teardownSandbox();
});

test('#85: embedded Python harness enforces requiredConstructs and variants', () => {
  const { guard, trial } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}

# requiredConstructs catches missing construct and passes when present
r_miss = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": 'msg = "hello world"\\nprint(msg)',
    "testCode": 'assert OUTPUT.strip() == "hello world"',
    "requiredConstructs": ["str_concat"],
})))
assert not r_miss["passed"] and r_miss["stage"] == "constructs" and "+" in r_miss["errorMessage"], r_miss

r_hit = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": 'msg = "hello" + " " + "world"\\nprint(msg)',
    "testCode": 'assert OUTPUT.strip() == "hello world"',
    "requiredConstructs": ["str_concat", "call:print"],
})))
assert r_hit["passed"], r_hit

# OR syntax and AST construct tokens
r_multi = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": '''
def check(items, target):
    val = None
    count = 0
    if target in items:
        count += 1
        val = items[0:1]
    elif len(items) == 0:
        return "empty"
    else:
        return f"no {target.upper()}"
    return str(count)
''',
    "testCode": 'assert check(["a"], "a") == "1"',
    "requiredConstructs": ["def", "return", "none", "aug_assign", "if", "elif", "else", "in_op", "slice", "call:len", "str_call", "fstring|str_concat", "method_call:upper"],
})))
assert r_multi["passed"], r_multi

# variants rejects hard-coded answer and accepts real computation
r_cheat = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "a = 3\\nb = 4\\ntotal = 7\\nprint(total)",
    "testCode": "assert total == 7 and OUTPUT.strip() == '7'",
    "variants": [{"overrides": {"a": 10, "b": 5}, "expectOutput": "15", "expectVars": {"total": 15}}],
})))
assert not r_cheat["passed"] and r_cheat["stage"] == "variants", r_cheat

r_real = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "a = 3\\nb = 4\\ntotal = a + b\\nprint(total)",
    "testCode": "assert total == 7 and OUTPUT.strip() == '7'",
    "variants": [{"overrides": {"a": 10, "b": 5}, "expectOutput": "15", "expectVars": {"total": 15}}],
})))
assert r_real["passed"], r_real

# mockInputs supplies fresh input() lines per run and per variant, and raises friendly EOFError if over-read
r_mock = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "done = 0\\nwhile True:\\n    cmd = input('Command: ')\\n    if cmd == 'STOP':\\n        break\\n    done += 1\\nprint(done)",
    "testCode": "assert done == 2 and OUTPUT.strip() == '2'",
    "requiredConstructs": ["while_true", "break", "call:input"],
    "mockInputs": ["WIND", "WIND", "STOP"],
    "variants": [{"overrides": {}, "mockInputs": ["WIND", "STOP"], "expectOutput": "1", "expectVars": {"done": 1}}],
})))
assert r_mock["passed"], r_mock

r_mock_eof = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "while True:\\n    print(input('Command: '))",
    "testCode": "",
    "mockInputs": ["WIND"],
})))
assert not r_mock_eof["passed"] and r_mock_eof["errorType"] == "EOFError" and "input()" in r_mock_eof["errorMessage"], r_mock_eof
print("ANTI_CHEAT_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('ANTI_CHEAT_OK'));
});

test('boss battle: PyRunner.runBossPhase sanitizes actions, arena, and variantResults', async () => {
  const runner = new PyRunner({ executionTimeoutMs: 200, bootTimeoutMs: 200 });
  await flushMicrotasks();

  const iframe = iframes.at(-1);
  const port = iframe.receivedPorts[0];
  port.postMessage({ type: 'ready' });
  await flushMicrotasks();

  let captured = null;
  port.onmessage = (ev) => {
    captured = ev.data;
    port.postMessage({
      type: 'result',
      id: ev.data.id,
      result: {
        passed: true,
        stdout: 'ok\n',
        stderr: '',
        actions: [
          { type: 'move', dir: 'right', from: [1, 1], to: [2, 1] },
          { type: 'spell', x: 2, y: 1, value: 'Zap!', onPad: true },
        ],
        arena: { hero: { x: 2, y: 1 }, switches: ['sw1'], bumps: 0, hazardsHit: 0, steps: 2, onCastPad: true },
        variantResults: [
          { index: 0, label: 'Test 1', passed: true },
          {
            index: 1,
            label: 'Test 2',
            passed: true,
            actions: [
              { type: 'move', dir: 'down', from: [1, 1], to: [1, 2], junk: 'x' },
              { type: 'spell', x: 1, y: 2, value: 'FLAME', onPad: true },
            ],
          },
        ],
      },
    });
  };

  const res = await runner.runBossPhase('move_right()\ncast_spell("Zap!")', {
    arena: { width: 5, height: 3, tiles: ['#####', '#.G.B', '#####'], heroStart: { x: 1, y: 1 }, bossPos: { x: 4, y: 1 } },
    testCode: 'assert ARENA["spellsOnPad"] == ["Zap!"]',
    requiredConstructs: ['call:cast_spell'],
    variants: [],
  });
  assert.equal(captured.mode, 'boss_battle');
  assert.equal(res.passed, true);
  assert.equal(res.actions.length, 2);
  assert.equal(res.arena.hero.x, 2);
  assert.equal(res.variantResults.length, 2);
  // Each later test keeps its own moves, so its branch animates too.
  assert.deepEqual(res.variantResults[0].actions, []);
  assert.deepEqual(res.variantResults[1].actions, [
    { type: 'move', dir: 'down', from: [1, 1], to: [1, 2] },
    { type: 'spell', x: 1, y: 2, value: 'FLAME', onPad: true },
  ]);

  runner._teardownSandbox();
});

test('boss battle: embedded Python arena simulator handles moves, bumps, hazards, switches, spells, sensors, variants, and step cap', () => {
  const { guard, trial, boss } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}
${boss}

arena = {
    "width": 5,
    "height": 4,
    "tiles": [
        "#####",
        "#H.GB",
        "#S..#",
        "#####",
    ],
    "heroStart": {"x": 1, "y": 2},
    "bossPos": {"x": 4, "y": 1},
    "switches": [{"x": 1, "y": 2, "id": "sw1"}],
    "hazards": [{"x": 1, "y": 1, "kind": "thorns"}],
    "castPad": {"x": 3, "y": 1},
    "shield": 75,
    "rune": "  echo  ",
}

# Successful path with sensors, interact, spell, and variant check
r_ok = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": '''
if can_move("up") and not is_hazard("up"):
    move_up()
else:
    interact()
    move_right()
    move_up()
    move_right()
if read_boss_shield() > 50:
    cast_spell("ICE")
else:
    cast_spell("FLAME")
''',
    "arena": arena,
    "testCode": 'assert "sw1" in ARENA["switches"] and ARENA["spellsOnPad"] == ["ICE"] and ARENA["hazardsHit"] == 0',
    "requiredConstructs": ["if", "else", "call:can_move", "call:is_hazard", "call:read_boss_shield", "call:cast_spell"],
    "variants": [
        {
            "label": "Low Shield",
            "arena": {"shield": 30},
            "testCode": 'assert ARENA["spellsOnPad"] == ["FLAME"]',
        }
    ],
})))
assert r_ok["passed"], r_ok
assert len(r_ok["variantResults"]) == 2 and all(v["passed"] for v in r_ok["variantResults"]), r_ok

# Wall bump and hazard hit are recorded without crashing
r_bump = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": "move_left()\\nmove_up()",
    "arena": arena,
    "testCode": "assert ARENA['bumps'] == 1 and ARENA['hazardsHit'] == 1",
})))
assert r_bump["passed"], r_bump
assert [a["type"] for a in r_bump["actions"]] == ["bump", "hazard"], r_bump["actions"]

# Step cap stops runaway loops cleanly
r_cap = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": "for i in range(150):\\n    move_left()",
    "arena": arena,
    "testCode": "assert True",
})))
assert not r_cap["passed"] and r_cap["errorType"] == "RuntimeError", r_cap

# Era 2: at_goal() works with while loops, and scan_rune()/read_boss_shield() return deep copies
arena_e2 = {
    "width": 6,
    "height": 3,
    "tiles": ["######", "#...SB", "######"],
    "heroStart": {"x": 1, "y": 1},
    "bossPos": {"x": 5, "y": 1},
    "switches": [{"x": 4, "y": 1, "id": "sw_goal"}],
    "rune": ["coral", "pearl"],
    "shield": {"ember": 20},
}
r_e2 = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": '''
while not at_goal():
    move_right()
interact()
items = scan_rune()
items.append("amber")
bag = read_boss_shield()
bag["extra"] = 1
cast_spell(len(items))
''',
    "arena": arena_e2,
    "testCode": 'assert "sw_goal" in ARENA["switches"] and ARENA["spells"] == [3] and scan_rune() == ["coral", "pearl"] and read_boss_shield() == {"ember": 20}',
    "variants": [
        {
            "label": "Short Hall",
            "arena": {"width": 5, "tiles": ["#####", "#..SB", "#####"], "bossPos": {"x": 4, "y": 1}, "switches": [{"x": 3, "y": 1, "id": "sw_goal"}]},
            "testCode": 'assert "sw_goal" in ARENA["switches"] and ARENA["spells"] == [3]',
        }
    ],
})))
assert r_e2["passed"], r_e2
print("BOSS_ARENA_HARNESS_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('BOSS_ARENA_HARNESS_OK'));
});

test('secret dragon spells and progressive realm gear locks work in trial and workshop harnesses', () => {
  const { guard, trial, workshop } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}
${workshop}

# Unlearned secret spell still raises NameError
r_locked_spell = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "fire_spark()",
    "testCode": "",
    "unlockedSpells": [],
})))
assert not r_locked_spell["passed"] and r_locked_spell["errorType"] == "NameError", r_locked_spell

# Unlocked secret spells work in trials (and variants) and in Bram's Workshop
r_spell_trial = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "fire_spark()\\nice_shimmer('Frost')",
    "testCode": "assert 'Emberwing' in OUTPUT and 'Frost' in OUTPUT",
    "unlockedSpells": ["fire_spark()", "ice_shimmer"],
    "variants": [{"overrides": {}, "testCode": "assert 'Glacier' in OUTPUT"}],
})))
assert r_spell_trial["passed"], r_spell_trial

unlockables = [
    {"id": "hat-crown-64", "name": "Aurelion's 64-Bit Crown", "shardCost": 1400, "unlockRealmId": "realm-64-04-sanctum", "functionCall": 'wear_hat("crown_64")'},
    {"id": "shield-aegis-64", "name": "64-Bit Guardian Shield", "shardCost": 850, "unlockRealmId": "realm-64-08-terrace", "functionCall": 'equip_shield("aegis_64")'},
    {"id": "pip-scarf-crown", "name": "Pip's Royal Gold Scarf", "shardCost": 1150, "unlockRealmId": "realm-64-02-courtyard", "functionCall": 'equip_pip_scarf("royal")'},
    {"id": "stat-charisma-2", "name": "Prism Radiance Aura +2", "shardCost": 560, "unlockRealmId": "realm-32-08-deepvault", "functionCall": "add_charisma(2)"},
]

# Locked realm item is blocked without spending shards
w_locked = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'wear_hat("crown_64")',
    "unlockables": unlockables,
    "saveState": {"byteShards": 2000, "ownedUnlockIds": [], "unlockedRealmIds": ["realm-01-meadow"], "appearance": {}, "stats": {"charisma": 0, "courage": 0}},
})))
assert not w_locked["passed"] and w_locked["errorType"] == "ValueError" and "unlocks once you reach" in w_locked["errorMessage"], w_locked

# Unlocked realm gear + secret spells work cleanly in Bram's Workshop
w_ok = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'echo_call()\\ntide_wave()\\nwear_hat("crown_64")\\nequip_shield("aegis_64")\\nequip_pip_scarf("royal")\\nadd_charisma(2)',
    "unlockables": unlockables,
    "saveState": {
        "byteShards": 5000,
        "ownedUnlockIds": [],
        "unlockedSpells": ["echo_call()", "tide_wave()"],
        "unlockedRealmIds": ["realm-64-04-sanctum", "realm-64-08-terrace", "realm-64-02-courtyard", "realm-32-08-deepvault"],
        "appearance": {},
        "stats": {"charisma": 1, "courage": 0},
    },
})))
assert w_ok["passed"], w_ok
assert w_ok["byteShards"] == 5000 - 1400 - 850 - 1150 - 560, w_ok
assert w_ok["appearance"]["hat"] == "hat_crown_64", w_ok
assert w_ok["appearance"]["shield"] == "shield_aegis_64", w_ok
assert w_ok["appearance"]["pipScarf"] == "pip_scarf_royal", w_ok
assert w_ok["appearance"]["aura"] == "aura_prism", w_ok
assert w_ok["stats"]["charisma"] == 3, w_ok
assert "Bramble" in w_ok["stdout"] and "Mire" in w_ok["stdout"], w_ok
print("SPELLS_AND_GEAR_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('SPELLS_AND_GEAR_OK'));
});

test('i18n: getSandboxMessages and PyRunner forward active locale sandbox.* messages and sanitize budgetError', async () => {
  try {
    setCatalog('de', {
      'sandbox.trial.variantFailed': 'Pip hat deinen Zauber mit anderen Startwerten getestet!',
      'sandbox.workshop.notEnoughShards': 'Nicht genug Byte-Splitter für {item}!',
    });
    setLocale('de');

    const msgs = getSandboxMessages();
    assert.equal(msgs['sandbox.trial.variantFailed'], 'Pip hat deinen Zauber mit anderen Startwerten getestet!');
    assert.equal(msgs['sandbox.workshop.notEnoughShards'], 'Nicht genug Byte-Splitter für {item}!');
    assert.ok(msgs['sandbox.construct.if'].includes('if'), 'untranslated keys fall back to English');

    const runner = new PyRunner({ executionTimeoutMs: 200, bootTimeoutMs: 200 });
    await flushMicrotasks();
    const port = iframes.at(-1).receivedPorts[0];
    port.postMessage({ type: 'ready' });
    await flushMicrotasks();

    let capturedPayload = null;
    port.onmessage = (ev) => {
      capturedPayload = ev.data.payload;
      port.postMessage({
        type: 'result',
        id: ev.data.id,
        result: {
          passed: false,
          errorType: 'ValueError',
          errorMessage: 'Nicht genug Byte-Splitter für Entdecker-Hut!',
          budgetError: { item: 'Entdecker-Hut', need: 40, have: 10 },
        },
      });
    };

    const res = await runner.runWorkshop('wear_hat("explorer")', [], {});
    assert.equal(capturedPayload.messages['sandbox.workshop.notEnoughShards'], 'Nicht genug Byte-Splitter für {item}!');
    assert.deepEqual(res.budgetError, { item: 'Entdecker-Hut', need: 40, have: 10 });

    runner._teardownSandbox();
  } finally {
    resetI18nForTests();
  }
});

test('i18n: embedded Python harnesses honor translated messages across trial, forge, workshop, and boss battle', () => {
  const { guard, trial, charcreate, workshop, boss } = extractSandboxPythonConstants();
  const pyTestScript = `
${guard}
${trial}
${charcreate}
${workshop}
${boss}

custom_msgs = {
    "sandbox.guard.blockedImport": "DE_BLOCKED:{module}",
    "sandbox.spell.fireSpark": "DE_FIRE_SPARK",
    "sandbox.construct.if": "DE_NEED_IF",
    "sandbox.construct.fstring": "DE_FSTRING: f'Hallo {name}'",
    "sandbox.construct.call": "DE_CALL:{fn}",
    "sandbox.trial.eofInput": "DE_EOF",
    "sandbox.trial.variantFailed": "DE_VARIANT_FAIL",
    "sandbox.forge.nameLength": "DE_NAME_LEN",
    "sandbox.forge.nameEvent": "DE_NAME_EVT:{name}",
    "sandbox.forge.nameOutput": "DE_NAME_OUT:{name}",
    "sandbox.forge.skinUnknown": "DE_SKIN_UNK:{value}:{options}",
    "sandbox.forge.confirmEvent": "DE_CONFIRM_EVT",
    "sandbox.forge.confirmOutput": "DE_CONFIRM_OUT:{name}",
    "sandbox.forge.defaultName": "DE_DEFAULT_HERO",
    "sandbox.workshop.unknownBlueprint": "DE_NO_BLUEPRINT:{label}",
    "sandbox.workshop.lockedRealm": "DE_LOCKED:{item}:{realm}",
    "sandbox.workshop.notEnoughShards": "DE_SHORT:{item}:{cost}:{have}",
    "sandbox.workshop.forgedEquipped": "DE_FORGED:{item}:{shards}",
    "sandbox.workshop.tunicSwitched": "DE_TUNIC:{color}",
    "sandbox.workshop.arrowsNotEnough": "DE_ARROWS_SHORT:{count}:{cost}:{have}",
    "sandbox.workshop.arrowsOutput": "DE_ARROWS:{count}:{total}:{shards}",
    "sandbox.workshop.customLabel": "DE_CUSTOM_LBL:{name}:{power}",
    "sandbox.workshop.customOutput": "DE_CUSTOM:{label}:{shards}",
    "sandbox.boss.tooManyActions": "DE_BOSS_STEPS",
    "sandbox.boss.directionUnknown": "DE_BOSS_DIR:{direction}",
    "sandbox.boss.variantFailed": "DE_BOSS_VAR_FAIL",
}

# Trial: construct hints (including {name} preserved inside fstring hint), variant fail, EOF, blocked import
r_if = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "x = 1",
    "testCode": "",
    "requiredConstructs": ["if"],
    "messages": custom_msgs,
})))
assert r_if["errorMessage"] == "DE_NEED_IF", r_if

r_fstr = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "x = 1",
    "testCode": "",
    "requiredConstructs": ["fstring"],
    "messages": custom_msgs,
})))
assert r_fstr["errorMessage"] == "DE_FSTRING: f'Hallo {name}'", r_fstr

r_var = json.loads(_pyria_run_trial(json.dumps({
    "studentCode": "a = 2\\nprint(5)",
    "testCode": "assert OUTPUT.strip() == '5'",
    "variants": [{"overrides": {"a": 10}, "expectOutput": "20"}],
    "messages": custom_msgs,
})))
assert r_var["errorMessage"] == "DE_VARIANT_FAIL", r_var

# _pyria_active_messages must be cleared after run even if an exception occurred
assert _pyria_active_messages == {}, _pyria_active_messages

# Hero Forge: localized events, outputs, and errors
cc_ok = json.loads(_pyria_run_charcreate(json.dumps({
    "code": 'set_name("Lukas")\\nconfirm_hero()',
    "currentAppearance": {},
    "allowedValues": {"skin": ["warm_tan"], "hair": ["spiky"], "tunic": ["emerald"]},
    "messages": custom_msgs,
})))
assert cc_ok["passed"] and cc_ok["events"] == ["DE_NAME_EVT:Lukas", "DE_CONFIRM_EVT"], cc_ok
assert "DE_NAME_OUT:Lukas" in cc_ok["stdout"] and "DE_CONFIRM_OUT:Lukas" in cc_ok["stdout"], cc_ok

cc_err = json.loads(_pyria_run_charcreate(json.dumps({
    "code": 'preview_skin("neon")',
    "currentAppearance": {},
    "allowedValues": {"skin": ["warm_tan"]},
    "messages": custom_msgs,
})))
assert not cc_err["passed"] and cc_err["errorMessage"] == "DE_SKIN_UNK:neon:warm_tan", cc_err

# Workshop: localized budgetError + messages + locked realm + unknown blueprint + custom
unlockables = [
    {"id": "hat-explorer", "name": "Entdecker-Hut", "shardCost": 50},
    {"id": "hat-crown-64", "name": "64-Bit-Krone", "shardCost": 100, "unlockRealmId": "realm-64-04-sanctum"},
]
w_short = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'wear_hat("explorer")',
    "unlockables": unlockables,
    "saveState": {"byteShards": 10, "ownedUnlockIds": [], "appearance": {}, "stats": {}},
    "messages": custom_msgs,
})))
assert not w_short["passed"] and w_short["errorMessage"] == "DE_SHORT:Entdecker-Hut:50:10", w_short
assert w_short["budgetError"] == {"item": "Entdecker-Hut", "need": 50, "have": 10}, w_short

w_lock = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'wear_hat("crown_64")',
    "unlockables": unlockables,
    "saveState": {"byteShards": 200, "ownedUnlockIds": [], "unlockedRealmIds": ["realm-01-meadow"], "realmNamesById": {"realm-64-04-sanctum": "Heiligtum"}, "appearance": {}, "stats": {}},
    "messages": custom_msgs,
})))
assert not w_lock["passed"] and w_lock["errorMessage"] == "DE_LOCKED:64-Bit-Krone:Heiligtum", w_lock

w_done = json.loads(_pyria_run_workshop(json.dumps({
    "code": 'wear_hat("explorer")\\nset_tunic_color("amber")\\nforge_arrows(2)\\nforge_custom("Sternklinge", 5)',
    "unlockables": unlockables,
    "saveState": {"byteShards": 100, "ownedUnlockIds": [], "appearance": {}, "stats": {}},
    "messages": custom_msgs,
})))
assert w_done["passed"], w_done
assert "DE_FORGED:Entdecker-Hut:50" in w_done["stdout"], w_done
assert "DE_TUNIC:amber" in w_done["stdout"], w_done
assert "DE_ARROWS:2:2:40" in w_done["stdout"], w_done
assert "DE_CUSTOM:DE_CUSTOM_LBL:Sternklinge:5:25" in w_done["stdout"], w_done

# Boss battle: localized direction error and variant failure
arena = {"width": 3, "height": 3, "tiles": ["###", "#G#", "###"], "heroStart": {"x": 1, "y": 1}, "bossPos": {"x": 2, "y": 1}}
b_dir = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": 'can_move("sideways")',
    "arena": arena,
    "messages": custom_msgs,
})))
assert not b_dir["passed"] and b_dir["errorMessage"] == "DE_BOSS_DIR:sideways", b_dir

b_var = json.loads(_pyria_run_boss_battle(json.dumps({
    "studentCode": 'cast_spell("A")',
    "arena": arena,
    "testCode": 'assert ARENA["spells"] == ["A"]',
    "variants": [{"label": "V2", "expectOutput": "B"}],
    "messages": custom_msgs,
})))
assert not b_var["passed"] and b_var["errorMessage"] == "DE_BOSS_VAR_FAIL", b_var
print("SANDBOX_I18N_OK")
`;
  const out = execFileSync('python3', ['-c', pyTestScript], { encoding: 'utf8' });
  assert.ok(out.includes('SANDBOX_I18N_OK'));
});
