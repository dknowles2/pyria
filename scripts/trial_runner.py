"""Runs and grades trials the way the game does: required constructs, the
trial's testCode, and every variant's inputs and expected output.

`npm run test:content` runs this as a script over every English trial
(scripts/validate-content.mjs pipes them in on stdin). The translation tools
import its functions instead, so a translated trial is graded by exactly the
same code as the English one.
"""

import ast, contextlib, copy, io, json, math, sys
errs = []
passed = 0
coding = 0
cheat_passed = []
seen_features = set()
seen_after = {}
fine_seen = set()
fine_after = {}
MAX_STARTER_STEPS = 25000

class _StepLimitExceeded(Exception):
    pass

def _exec_guarded(code_obj, ns, max_steps=None):
    if not max_steps:
        exec(code_obj, ns)
        return
    steps = [0]
    prev_trace = sys.gettrace()
    def _tracer(frame, event, arg):
        if event == "line":
            steps[0] += 1
            if steps[0] > max_steps:
                raise _StepLimitExceeded(f"Exceeded {max_steps} execution steps")
        return _tracer
    sys.settrace(_tracer)
    try:
        exec(code_obj, ns)
    finally:
        sys.settrace(prev_trace)

def fine_features(code):
    """Every Python building block a piece of code uses: statement and value kinds, operators,
    built-in commands and actions. Names the code defines itself (its own functions, classes,
    and class actions) are not new pieces to the player."""
    try:
        tree = ast.parse(code or "")
    except SyntaxError:
        return set()
    own = {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.ClassDef))}
    f = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and (
            (isinstance(n.func, ast.Name) and n.func.id in own) or (isinstance(n.func, ast.Attribute) and n.func.attr in own)
        ):
            f.add("Call")
            continue
        name = type(n).__name__
        if name in ("Module", "Expr", "Load", "Store", "Del", "Name"):
            continue
        f.add(name)
        if isinstance(n, (ast.BinOp, ast.AugAssign, ast.BoolOp, ast.UnaryOp)):
            f.add("op:" + type(n.op).__name__)
        elif isinstance(n, ast.Compare):
            for o in n.ops:
                f.add("op:" + type(o).__name__)
        elif isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name):
                f.add("call:" + n.func.id)
            elif isinstance(n.func, ast.Attribute):
                f.add("method:" + n.func.attr)
        elif isinstance(n, ast.Constant):
            f.add("const:" + type(n.value).__name__)
    return f

def fine_teach(t):
    out = set()
    for c in t.get("teachCode") or []:
        out |= fine_features(c)
    return out

def _calls(tree, names):
    for n in ast.walk(tree):
        if isinstance(n, ast.Call):
            f = n.func
            if isinstance(f, ast.Name) and f.id in names: return True
            if isinstance(f, ast.Attribute) and f.attr in names: return True
    return False

def _has(tree, types):
    return any(isinstance(n, types) for n in ast.walk(tree))

def _nested_loop(tree):
    for n in ast.walk(tree):
        if isinstance(n, (ast.For, ast.While)):
            for d in ast.walk(n):
                if d is not n and isinstance(d, (ast.For, ast.While)): return True
    return False

def _nested_dict(tree):
    for n in ast.walk(tree):
        if isinstance(n, ast.Dict) and any(isinstance(v, ast.Dict) for v in n.values): return True
        if isinstance(n, ast.Subscript) and isinstance(n.value, ast.Subscript): return True
    return False

CONCEPT_SIGNATURES = {
    "while_loops":            lambda t: _has(t, ast.While),
    "for_loops":              lambda t: _has(t, (ast.For, ast.comprehension)),
    "list_iteration":         lambda t: _has(t, (ast.For, ast.comprehension)),
    "nested_loops":           _nested_loop,
    "functions_def":          lambda t: _has(t, ast.FunctionDef),
    "functions_return":       lambda t: any(isinstance(n, ast.Return) and n.value is not None for n in ast.walk(t)),
    "classes_intro":          lambda t: _has(t, ast.ClassDef),
    "class_inheritance":      lambda t: any(isinstance(n, ast.ClassDef) and n.bases for n in ast.walk(t)),
    "lists":                  lambda t: _has(t, (ast.List, ast.ListComp)) or _calls(t, {"list", "sorted", "split"}),
    "list_comprehensions":    lambda t: _has(t, ast.ListComp),
    "generator_expressions":  lambda t: _has(t, ast.GeneratorExp),
    "dictionaries":           lambda t: _has(t, (ast.Dict, ast.DictComp)) or _calls(t, {"dict"}),
    "dict_iteration":         lambda t: _calls(t, {"items", "keys", "values"}),
    "dictionaries_nested":    _nested_dict,
    "sets":                   lambda t: _has(t, (ast.Set, ast.SetComp)) or _calls(t, {"set", "frozenset"}),
    "tuples":                 lambda t: _has(t, ast.Tuple) or _calls(t, {"tuple", "zip", "enumerate", "divmod"}),
    "error_handling":         lambda t: _has(t, (ast.Try, ast.Raise, ast.Assert)),
    "f_strings":              lambda t: _has(t, ast.JoinedStr),
    "range_function":         lambda t: _calls(t, {"range"}),
    "conditionals_if":        lambda t: _has(t, (ast.If, ast.IfExp)),
    "conditionals_elif_else": lambda t: any(isinstance(n, ast.If) and n.orelse for n in ast.walk(t)),
    "sorting_lambdas":        lambda t: _has(t, ast.Lambda) or _calls(t, {"sorted", "sort"}),
    "type_conversion":        lambda t: _calls(t, {"int", "str", "float", "bool"}),
}

def concept_backed(concept, code):
    sig = CONCEPT_SIGNATURES.get(concept)
    if sig is None or not (code or "").strip():
        return True
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return True
    return bool(sig(tree))

def extract_features(code):
    feats = set()
    if not code.strip():
        return feats
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return feats
    for n in ast.walk(tree):
        if isinstance(n, ast.If):
            feats.add("if")
            if n.orelse:
                if len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If):
                    feats.add("elif")
                else:
                    feats.add("else")
        elif isinstance(n, ast.For): feats.add("for")
        elif isinstance(n, ast.While): feats.add("while")
        elif isinstance(n, ast.FunctionDef): feats.add("def")
        elif isinstance(n, ast.ClassDef): feats.add("class")
        elif isinstance(n, ast.Try): feats.add("try")
        elif isinstance(n, ast.Pass): feats.add("pass")
        elif isinstance(n, ast.Constant) and isinstance(n.value, bool): feats.add("bool_literal")
        elif isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name) and n.func.id in ("len", "range", "str", "int", "float", "print", "say", "shout", "enumerate", "input"):
                feats.add(f"builtin:{n.func.id}")
            elif isinstance(n.func, ast.Attribute) and n.func.attr in ("upper", "lower", "strip", "values", "items", "keys", "split", "replace", "append", "get"):
                feats.add(f"method:.{n.func.attr}()")
    return feats

def shout_fn(*args, **kwargs):
    print(*(a.upper() if isinstance(a, str) else a for a in args), **kwargs)

def has_single_construct(tree, token):
    if token.startswith("call:"):
        target = token[5:]
        return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == target for n in ast.walk(tree))
    if token.startswith("method_call:"):
        target = token[12:]
        return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == target for n in ast.walk(tree))
    if token == "str_call": return has_single_construct(tree, "call:str")
    if token == "int_call": return has_single_construct(tree, "call:int")
    if token == "float_call": return has_single_construct(tree, "call:float")
    for n in ast.walk(tree):
        if token == "if" and isinstance(n, ast.If): return True
        elif token == "elif" and isinstance(n, ast.If) and len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If): return True
        elif token == "else" and isinstance(n, ast.If) and n.orelse and not (len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If)): return True
        elif token == "for" and isinstance(n, ast.For): return True
        elif token == "while" and isinstance(n, ast.While): return True
        elif token == "while_true" and isinstance(n, ast.While) and isinstance(n.test, ast.Constant) and n.test.value is True: return True
        elif token == "break" and isinstance(n, ast.Break): return True
        elif token == "continue" and isinstance(n, ast.Continue): return True
        elif token == "def" and isinstance(n, ast.FunctionDef): return True
        elif token == "return" and isinstance(n, ast.Return): return True
        elif token == "class" and isinstance(n, ast.ClassDef): return True
        elif token == "try" and isinstance(n, ast.Try): return True
        elif token == "except" and isinstance(n, ast.ExceptHandler): return True
        elif token == "with" and isinstance(n, ast.With): return True
        elif token == "list_comp" and isinstance(n, ast.ListComp): return True
        elif token == "gen_exp" and isinstance(n, ast.GeneratorExp): return True
        elif token == "lambda" and isinstance(n, ast.Lambda): return True
        elif token == "str_concat" and ((isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add)) or (isinstance(n, ast.AugAssign) and isinstance(n.op, ast.Add))): return True
        elif token == "aug_assign" and isinstance(n, ast.AugAssign): return True
        elif token == "assign" and isinstance(n, (ast.Assign, ast.AnnAssign, ast.AugAssign)): return True
        elif token == "compare" and isinstance(n, ast.Compare): return True
        elif token == "bool_op" and (isinstance(n, ast.BoolOp) or (isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not))): return True
        elif token == "in_op" and isinstance(n, ast.Compare) and any(isinstance(op, (ast.In, ast.NotIn)) for op in n.ops): return True
        elif token == "math_op" and ((isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow))) or (isinstance(n, ast.AugAssign) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)))): return True
        elif token == "fstring" and isinstance(n, ast.JoinedStr): return True
        elif token == "self_attr" and isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "self": return True
        elif token == "list" and (isinstance(n, (ast.List, ast.ListComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "list")): return True
        elif token == "dict" and (isinstance(n, (ast.Dict, ast.DictComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "dict")): return True
        elif token == "tuple" and (isinstance(n, ast.Tuple) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "tuple")): return True
        elif token == "set" and (isinstance(n, (ast.Set, ast.SetComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "set")): return True
        elif token == "slice" and isinstance(n, ast.Subscript) and isinstance(n.slice, ast.Slice): return True
        elif token == "subscript" and isinstance(n, ast.Subscript): return True
        elif token == "none" and isinstance(n, ast.Constant) and n.value is None: return True
        elif token == "bool" and isinstance(n, ast.Constant) and isinstance(n.value, bool): return True
    return False

def check_constructs(code, required):
    if not required:
        return []
    tree = ast.parse(code)
    missing = []
    for req in required:
        parts = [p.strip() for p in req.split("|") if p.strip()]
        if parts and not any(has_single_construct(tree, p) for p in parts):
            missing.append(req)
    return missing

def rewrite_overrides(code, overrides):
    tree = ast.parse(code)
    replaced = set()
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1 and isinstance(stmt.targets[0], ast.Name):
            var_name = stmt.targets[0].id
            if var_name in overrides and var_name not in replaced:
                stmt.value = ast.parse(repr(overrides[var_name]), mode="eval").body
                replaced.add(var_name)
    ast.fix_missing_locations(tree)
    return compile(tree, "<variant>", "exec")

def values_match(actual, expected):
    if isinstance(actual, float) and isinstance(expected, (int, float)) and not isinstance(expected, bool):
        return math.isclose(actual, float(expected), rel_tol=1e-6, abs_tol=1e-6)
    if isinstance(expected, float) and isinstance(actual, (int, float)) and not isinstance(actual, bool):
        return math.isclose(float(actual), expected, rel_tol=1e-6, abs_tol=1e-6)
    return actual == expected

def make_mock_input(values):
    queue = [str(v) for v in values]
    def _mock_input(prompt=""):
        if not queue:
            raise EOFError(
                "Your spell called input() again after every input line was already read! Check your loop stopping rule (like breaking on 'STOP' or 'END')."
            )
        return queue.pop(0)
    return _mock_input

def run_trial_code(code, test_code, required, variants, mock_inputs=None, max_steps=None):
    missing = check_constructs(code, required)
    if missing:
        return False, f"Missing required constructs: {missing}", {}
    ns = {"say": print, "shout": shout_fn}
    if isinstance(mock_inputs, list) and len(mock_inputs) > 0:
        ns["input"] = make_mock_input(mock_inputs)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        _exec_guarded(compile(code, "<student>", "exec"), ns, max_steps)
    ns["OUTPUT"] = buf.getvalue()
    exec(compile(test_code, "<test>", "exec"), ns)
    for idx, v in enumerate(variants or []):
        overrides = v.get("overrides", {})
        if not isinstance(overrides, dict):
            overrides = {}
        v_mock_inputs = None
        overrides_for_vars = overrides
        if isinstance(v.get("mockInputs"), list):
            v_mock_inputs = v.get("mockInputs")
        elif isinstance(overrides.get("mockInputs"), list):
            v_mock_inputs = overrides.get("mockInputs")
            overrides_for_vars = {k: val for k, val in overrides.items() if k != "mockInputs"}
        elif isinstance(mock_inputs, list) and len(mock_inputs) > 0:
            v_mock_inputs = mock_inputs
        v_ns = {"say": print, "shout": shout_fn}
        if isinstance(v_mock_inputs, list):
            v_ns["input"] = make_mock_input(v_mock_inputs)
        v_ns.update(copy.deepcopy(overrides_for_vars))
        v_buf = io.StringIO()
        compiled = rewrite_overrides(code, overrides_for_vars)
        with contextlib.redirect_stdout(v_buf):
            _exec_guarded(compiled, v_ns, max_steps)
        v_out = v_buf.getvalue().strip()
        v_ns["OUTPUT"] = v_buf.getvalue()
        if "expectOutput" in v and v["expectOutput"] is not None:
            if v_out != str(v["expectOutput"]).strip():
                return False, f"Variant[{idx}] output mismatch: expected {v['expectOutput']!r}, got {v_out!r}", ns
        if "expectVars" in v and v["expectVars"]:
            for k, expected_val in v["expectVars"].items():
                if k not in v_ns or not values_match(v_ns[k], expected_val):
                    return False, f"Variant[{idx}] var {k!r} mismatch: expected {expected_val!r}, got {v_ns.get(k)!r}", ns
        if v.get("testCode"):
            exec(compile(v["testCode"], f"<variant_{idx}>", "exec"), v_ns)
    return True, None, ns

def build_arena_env(arena_cfg, extra_env=None):
    tiles = list(arena_cfg.get("tiles") or [])
    height = len(tiles)
    width = len(tiles[0]) if height > 0 else 0
    hero_start = arena_cfg.get("heroStart") or {"x": 0, "y": 0}
    boss_pos = arena_cfg.get("bossPos") or {"x": width - 1, "y": 0}
    cast_pad = arena_cfg.get("castPad")
    switches_list = list(arena_cfg.get("switches") or [])
    hazards_list = list(arena_cfg.get("hazards") or [])
    shield_val = arena_cfg.get("shield")
    rune_val = arena_cfg.get("rune")

    switch_by_pos = {(int(s["x"]), int(s["y"])): s.get("id", f"sw_{i}") for i, s in enumerate(switches_list)}
    hazard_by_pos = {(int(h["x"]), int(h["y"])): h.get("kind", "hazard") for h in hazards_list}
    dirs = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}

    state = {
        "x": int(hero_start.get("x", 0)),
        "y": int(hero_start.get("y", 0)),
        "switches": [],
        "spells": [],
        "spellsOnPad": [],
        "bumps": 0,
        "hazardsHit": 0,
        "steps": 0,
        "actions": [],
    }
    MAX_STEPS = 120

    def tile_at(x, y):
        if y < 0 or y >= height or x < 0 or x >= width:
            return "#"
        return tiles[y][x]

    def is_hazard_pos(x, y):
        return tile_at(x, y) == "H" or (x, y) in hazard_by_pos

    def is_blocked_pos(x, y):
        t = tile_at(x, y)
        if t in ("#", "B", "D"):
            return True
        if x == int(boss_pos.get("x", -1)) and y == int(boss_pos.get("y", -1)):
            return True
        return False

    def bump_step():
        state["steps"] += 1
        if state["steps"] > MAX_STEPS:
            raise RuntimeError("Too many arena actions! Check your loop so your hero does not move forever.")

    def do_move(d):
        bump_step()
        dx, dy = dirs[d]
        hx, hy = state["x"], state["y"]
        nx, ny = hx + dx, hy + dy
        if is_blocked_pos(nx, ny):
            state["bumps"] += 1
            state["actions"].append({"type": "bump", "dir": d, "x": hx, "y": hy, "tx": nx, "ty": ny})
            return False
        if is_hazard_pos(nx, ny):
            state["hazardsHit"] += 1
            state["actions"].append({"type": "hazard", "dir": d, "x": hx, "y": hy, "tx": nx, "ty": ny, "kind": hazard_by_pos.get((nx, ny), "hazard")})
            return False
        state["x"], state["y"] = nx, ny
        state["actions"].append({"type": "move", "dir": d, "from": [hx, hy], "to": [nx, ny]})
        return True

    def parse_dir(direction):
        if not isinstance(direction, str):
            raise TypeError('Direction must be text like "up", "down", "left", or "right"')
        key = direction.strip().lower()
        if key not in dirs:
            raise ValueError(f'Unknown direction "{direction}". Use "up", "down", "left", or "right".')
        return key

    def can_move(direction):
        key = parse_dir(direction)
        dx, dy = dirs[key]
        return not is_blocked_pos(state["x"] + dx, state["y"] + dy)

    def is_hazard(direction):
        key = parse_dir(direction)
        dx, dy = dirs[key]
        return is_hazard_pos(state["x"] + dx, state["y"] + dy)

    def interact():
        bump_step()
        pos = (state["x"], state["y"])
        hit = False
        sw_id = None
        if pos in switch_by_pos:
            sw_id = switch_by_pos[pos]
            hit = True
        elif tile_at(pos[0], pos[1]) == "S":
            sw_id = f"sw_{pos[0]}_{pos[1]}"
            hit = True
        if hit and sw_id not in state["switches"]:
            state["switches"].append(sw_id)
        state["actions"].append({"type": "interact", "x": pos[0], "y": pos[1], "hit": hit, "switchId": sw_id})
        return hit

    def cast_spell(value):
        bump_step()
        on_pad = True
        if isinstance(cast_pad, dict):
            on_pad = (state["x"] == int(cast_pad.get("x", -1)) and state["y"] == int(cast_pad.get("y", -1)))
        state["spells"].append(value)
        if on_pad:
            state["spellsOnPad"].append(value)
        state["actions"].append({"type": "spell", "x": state["x"], "y": state["y"], "value": value, "onPad": on_pad})
        return value

    def at_goal():
        pos = (state["x"], state["y"])
        if pos in switch_by_pos or tile_at(pos[0], pos[1]) in ("S", "G"):
            return True
        if isinstance(cast_pad, dict) and pos[0] == int(cast_pad.get("x", -1)) and pos[1] == int(cast_pad.get("y", -1)):
            return True
        return False

    def read_boss_shield():
        return copy.deepcopy(shield_val)

    def scan_rune():
        return copy.deepcopy(rune_val)

    ns = {
        "say": print,
        "shout": shout_fn,
        "move_up": lambda: do_move("up"),
        "move_down": lambda: do_move("down"),
        "move_left": lambda: do_move("left"),
        "move_right": lambda: do_move("right"),
        "interact": interact,
        "cast_spell": cast_spell,
        "can_move": can_move,
        "is_hazard": is_hazard,
        "at_goal": at_goal,
        "read_boss_shield": read_boss_shield,
        "scan_rune": scan_rune,
    }
    if isinstance(arena_cfg.get("envVars"), dict):
        ns.update(copy.deepcopy(arena_cfg["envVars"]))
    if isinstance(extra_env, dict):
        ns.update(copy.deepcopy(extra_env))

    def finalize_arena():
        on_pad = True
        if isinstance(cast_pad, dict):
            on_pad = (state["x"] == int(cast_pad.get("x", -1)) and state["y"] == int(cast_pad.get("y", -1)))
        return {
            "hero": {"x": state["x"], "y": state["y"]},
            "switches": list(state["switches"]),
            "allSwitches": len(switches_list),
            "spells": list(state["spells"]),
            "spellsOnPad": list(state["spellsOnPad"]),
            "bumps": state["bumps"],
            "hazardsHit": state["hazardsHit"],
            "steps": state["steps"],
            "onCastPad": on_pad,
            "actions": list(state["actions"]),
        }

    return ns, finalize_arena

def run_boss_phase(code, phase):
    required = phase.get("requiredConstructs") or []
    missing = check_constructs(code, required)
    if missing:
        return False, f"Missing required constructs: {missing}"
    arena_cfg = copy.deepcopy(phase.get("arena") or {})
    ns, finalize = build_arena_env(arena_cfg)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec(compile(code, "<student>", "exec"), ns)
    ns["OUTPUT"] = buf.getvalue()
    arena_out = finalize()
    ns["ARENA"] = arena_out
    ns["ACTIONS"] = arena_out["actions"]
    exec(compile(phase.get("testCode") or "", "<test>", "exec"), ns)

    for idx, v in enumerate(phase.get("variants") or []):
        overrides = v.get("overrides") or {}
        v_arena = copy.deepcopy(arena_cfg)
        if isinstance(v.get("arena"), dict):
            v_arena.update(copy.deepcopy(v["arena"]))
        v_ns, v_finalize = build_arena_env(v_arena, v.get("envVars"))
        v_ns.update(copy.deepcopy(overrides))
        v_buf = io.StringIO()
        compiled = rewrite_overrides(code, overrides) if overrides else compile(code, f"<variant_{idx}>", "exec")
        with contextlib.redirect_stdout(v_buf):
            exec(compiled, v_ns)
        v_out = v_buf.getvalue().strip()
        v_ns["OUTPUT"] = v_buf.getvalue()
        v_arena_out = v_finalize()
        v_ns["ARENA"] = v_arena_out
        v_ns["ACTIONS"] = v_arena_out["actions"]
        if "expectOutput" in v and v["expectOutput"] is not None:
            if v_out != str(v["expectOutput"]).strip():
                return False, f"Variant[{idx}] output mismatch: expected {v['expectOutput']!r}, got {v_out!r}"
        if "expectVars" in v and v["expectVars"]:
            for k, expected_val in v["expectVars"].items():
                if k not in v_ns or not values_match(v_ns[k], expected_val):
                    return False, f"Variant[{idx}] var {k!r} mismatch: expected {expected_val!r}, got {v_ns.get(k)!r}"
        v_test = v.get("testCode") or phase.get("testCode") or ""
        if v_test.strip():
            exec(compile(v_test, f"<variant_{idx}_test>", "exec"), v_ns)
    return True, None


if __name__ == "__main__":
    payload = json.loads(sys.stdin.read())
    trials = payload["trials"]
    check_cheats = payload.get("checkCheats", False)

    for t in trials:
        tid = f"{t['eraId']}/{t['id']}"
        if t["trialType"] == "boss_battle" and t.get("bossBattle"):
            phases = t["bossBattle"].get("phases") or []
            all_phase_feats = set()
            for p_idx, phase in enumerate(phases):
                pid = f"{tid}[{phase.get('id', p_idx)}]"
                p_code = phase.get("referenceSolution") or ""
                all_phase_feats |= extract_features(p_code)
                coding += 1
                try:
                    ast.parse(p_code)
                except SyntaxError as e:
                    errs.append(f"Boss phase {pid} referenceSolution SyntaxError: {e}")
                    continue
                try:
                    ok, msg = run_boss_phase(p_code, phase)
                    if ok:
                        passed += 1
                    else:
                        errs.append(f"Boss phase {pid} referenceSolution failed: {msg}")
                except Exception as e:
                    errs.append(f"Boss phase {pid} referenceSolution failed: {type(e).__name__}: {e}")
                starter_std = (phase.get("starterCode") or {}).get("standard", "")
                if starter_std.strip():
                    try:
                        s_ok, _ = run_boss_phase(starter_std, phase)
                        if s_ok:
                            errs.append(f"Boss phase {pid}: starterCode.standard already passes without player edits!")
                    except Exception:
                        pass
            if t["isBoss"] or t["isBonus"]:
                new_feats = sorted(all_phase_feats - seen_features)
                if new_feats:
                    errs.append(f"Trial {tid}: debuts features in boss trial: {', '.join(new_feats)}")
            continue

        code = t["referenceSolution"]
        code_for_feats = code or t["codeSnippet"]
        feats = extract_features(code_for_feats)
        if t.get("skillRuneFor"):
            # A Skill Rune unlocks right after the lesson it repeats, so it may only use
            # the Python pieces the player had seen in a required lesson by then.
            known = fine_after.get(t["skillRuneFor"], fine_seen)
            new_feats = sorted(fine_teach(t) - known)
            if new_feats:
                errs.append(f"Trial {tid}: Skill Rune uses Python not yet taught by {t['skillRuneFor']}: {', '.join(new_feats)}")
        elif t["isBoss"] or t["isBonus"]:
            new_feats = sorted(feats - seen_features)
            if new_feats:
                kind = "bonus" if t["isBonus"] else "boss"
                errs.append(f"Trial {tid}: debuts features in {kind} trial: {', '.join(new_feats)}")
        else:
            seen_features |= feats
        if not t.get("skillRuneFor"):
            seen_after[t["id"]] = frozenset(seen_features)
            if not t["isBonus"]:
                fine_seen |= fine_teach(t)
            fine_after[t["id"]] = frozenset(fine_seen)

        if t["trialType"] == "code" and t.get("skillRuneFor") and code.strip():
            # A Skill Rune's variant is what stops a hard-coded answer passing, so it has to
            # change one of the values the solution starts from. An empty "overrides" reruns the
            # same code against the same answer and proves nothing. Trials that bind no name at
            # the top level, like the first realm's one-line say(), have nothing to vary.
            try:
                top_names = {
                    st.targets[0].id
                    for st in ast.parse(code).body
                    if isinstance(st, ast.Assign) and len(st.targets) == 1
                    and isinstance(st.targets[0], ast.Name)
                }
            except SyntaxError:
                top_names = set()
            trial_mocks = t.get("mockInputs") or []
            has_mock_variant = bool(trial_mocks) and any(
                (isinstance((v or {}).get("mockInputs"), list) and (v or {}).get("mockInputs") != trial_mocks)
                or (isinstance(((v or {}).get("overrides") or {}).get("mockInputs"), list) and ((v or {}).get("overrides") or {}).get("mockInputs") != trial_mocks)
                for v in (t["variants"] or [])
            )
            if top_names and not has_mock_variant and not any(
                set((v or {}).get("overrides") or {}) & top_names for v in (t["variants"] or [])
            ):
                errs.append(
                    f"Trial {tid}: Skill Rune needs a variant that overrides one of its own values "
                    f"({', '.join(sorted(top_names))}); an empty overrides lets a hard-coded answer pass"
                )

        if t["trialType"] not in ("code", "fix_bug") or not code.strip() or not t["testCode"].strip():
            continue
        coding += 1
        concepts = set(t.get("concepts", []))
        try:
            ast.parse(code)
        except SyntaxError as e:
            errs.append(f"Trial {tid} referenceSolution SyntaxError: {e}")
            continue
        if "def" in feats and not (concepts & {"functions_def", "functions_return", "classes_intro", "class_inheritance", "world_scripting_3d", "debugging"}):
            errs.append(f"Trial {tid}: uses 'def' in referenceSolution but concepts={sorted(concepts)}")
        if "class" in feats and not (concepts & {"classes_intro", "class_inheritance", "world_scripting_3d"}):
            errs.append(f"Trial {tid}: uses 'class' in referenceSolution but concepts={sorted(concepts)}")
        if "for" in feats and not (concepts & {"for_loops", "list_iteration", "nested_loops", "list_comprehensions", "dictionaries", "dictionaries_nested", "world_scripting_3d", "debugging", "sorting_lambdas"}):
            errs.append(f"Trial {tid}: uses 'for' in referenceSolution but concepts={sorted(concepts)}")
        if "while" in feats and not (concepts & {"while_loops", "debugging"}):
            errs.append(f"Trial {tid}: uses 'while' in referenceSolution but concepts={sorted(concepts)}")
        if "try" in feats and "error_handling" not in concepts:
            errs.append(f"Trial {tid}: uses 'try' in referenceSolution but concepts={sorted(concepts)}")

        # Reverse of the checks above: a declared concept the code never demonstrates.
        # The checks above only catch a MISSING tag; without this one, a tag claiming
        # something the trial does not contain is silent, and the concepts a player
        # sees as pills (and a parent sees in the weekly digest) drift from the lesson.
        # Only concepts with an unambiguous AST signature are checked.
        unbacked = sorted(c for c in concepts if c in CONCEPT_SIGNATURES
                          and not concept_backed(c, code_for_feats))
        if unbacked:
            errs.append(
                f"Trial {tid}: concepts {unbacked} are not demonstrated by its code "
                f"(concepts={sorted(concepts)})"
            )
        try:
            ok, msg, ns = run_trial_code(code, t["testCode"], t.get("requiredConstructs") or [], t.get("variants") or [], t.get("mockInputs") or [])
            if ok:
                passed += 1
            else:
                errs.append(f"Trial {tid} referenceSolution failed: {msg}")
                continue
        except Exception as e:
            errs.append(f"Trial {tid} referenceSolution failed: {type(e).__name__}: {e}")
            continue

        # Explorer starter code on code / fix_bug trials must never pass testCode + requiredConstructs unmodified.
        starter_exp = t.get("starterExplorer") or ""
        if starter_exp.strip():
            try:
                exp_ok, _, _ = run_trial_code(
                    starter_exp,
                    t["testCode"],
                    t.get("requiredConstructs") or [],
                    [],
                    t.get("mockInputs") or [],
                    max_steps=MAX_STARTER_STEPS,
                )
            except BaseException:
                exp_ok = False
            if exp_ok:
                errs.append(f"Trial {tid}: starterCode.explorer already passes testCode + requiredConstructs before the player edits it")

        if t.get("skillRuneFor"):
            # A rune's starter code must not already pass (lesson-authoring rule 4).
            tiers = [("standard", t.get("starterStandard") or "")]
            if t["trialType"] == "fix_bug":
                tiers.append(("challenge", t.get("starterChallenge") or ""))
            for tier, starter in tiers:
                if not starter.strip():
                    continue
                try:
                    s_ok, _, _ = run_trial_code(
                        starter,
                        t["testCode"],
                        t.get("requiredConstructs") or [],
                        t.get("variants") or [],
                        t.get("mockInputs") or [],
                        max_steps=MAX_STARTER_STEPS,
                    )
                except BaseException:
                    s_ok = False
                if s_ok:
                    errs.append(f"Trial {tid}: Skill Rune starterCode.{tier} already passes before the player edits it")

        if check_cheats:
            cheat_lines = []
            for k, v in ns.items():
                if k in ("__builtins__", "say", "shout", "input", "OUTPUT"):
                    continue
                if isinstance(v, (int, float, str, bool, type(None), list, dict, tuple)):
                    cheat_lines.append(f"{k} = {v!r}")
            out_val = ns.get("OUTPUT", "")
            if out_val:
                for line in out_val.rstrip("\n").splitlines():
                    cheat_lines.append(f"print({line!r})")
            cheat_code = "\n".join(cheat_lines) + "\n"
            try:
                c_ok, _, _ = run_trial_code(cheat_code, t["testCode"], t.get("requiredConstructs") or [], t.get("variants") or [], t.get("mockInputs") or [])
                if c_ok:
                    cheat_passed.append(tid)
            except Exception:
                pass

    print(json.dumps({"passed": passed, "coding": coding, "errors": errs, "cheatPassed": cheat_passed}))
