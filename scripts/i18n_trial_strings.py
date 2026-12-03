"""Translates the strings inside a trial's Python, and proves the result still grades.

A trial checks the child's code against exact text: what it must print, the
values its code compares, the messages its grader shows after a wrong answer.
To translate those, a translator fills in a per-trial table of strings, and
this tool rewrites every piece of the trial's code from it:

    {"SOLD OUT": "AGOTADO", "rope": "cuerda",
     "price should be SOLD OUT for {0}, but it is {1}.":
         "el precio debería ser AGOTADO para {0}, pero es {1}."}

Only string values change, found with Python's own tokenizer and parser, so
identifiers, numbers and structure stay exactly as written. Each string is
renamed in every place the trial uses it (reference solution, grader, starter
code, snippets, quiz choices, mock inputs, variant inputs), which keeps the
code consistent with itself.

An f-string is translated as a whole template: its `{expressions}` become
numbered placeholders `{0}`, `{1}` that the translation must keep (in any
order), and its literal braces are written `{{` and `}}`. The expressions
themselves are code and are put back as written.

Expected variant results are recomputed by running the translated reference
solution, not translated: slicing, len(), upper() and sorting depend on the
letters, so a translated input can have a different right answer. Then the
whole translated trial is graded by scripts/trial_runner.py, the same code
that grades every English trial, and any failure is reported.

Boss battles are also covered: each phase's code, arena values (`envVars`,
`shield`, `rune`), variants, and `skillRecap` code examples are rewritten
together and graded with `trial_runner.run_boss_phase`. Arena protocol keys
(`ARENA[...]`, switch IDs, and `can_move`/`is_hazard` direction arguments)
stay frozen automatically.

Run by scripts/i18n-scaffold.mjs and scripts/validate-i18n.mjs, which pass
JSON on stdin:

    python3 scripts/i18n_trial_strings.py candidates   # {"trials": [trial, ...]}
    python3 scripts/i18n_trial_strings.py generate     # {"trials": [{"trial": t, "table": {...}}]}
"""

import ast
import contextlib
import copy
import io
import json
import os
import re
import string
import sys
import tokenize

# Python 3.12 tokenizes the inside of an f-string, which is how a string inside
# an f-string's {expression} gets renamed too. Older versions would quietly
# skip those and generate different code.
if sys.version_info < (3, 12):
    sys.exit("i18n_trial_strings.py needs Python 3.12 or newer")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trial_runner  # noqa: E402  (the same runner that grades English trials)

_HAS_LETTER = re.compile(r"[^\W\d_]")

# What Python itself prints for True, False and None. A trial that compares
# output to "True" is checking a printed bool, which no translation changes.
_PYTHON_WORDS = {"True", "False", "None"}

# Where a string's kind comes from, highest priority first. A translator
# mostly cares about "printed" (the child sees it in code or output) and
# "message" (the grader says it after a wrong answer); "value" is grader-only
# data, renamed only when it must match a translated string.
_KIND_RANK = {"printed": 0, "message": 1, "value": 2}


# ---- locating strings in source ------------------------------------------

def _line_starts(code):
    starts, pos = [0], 0
    for line in code.splitlines(keepends=True):
        pos += len(line)
        starts.append(pos)
    return starts


def _char_offset(code, starts, lineno, byte_col):
    """ast columns are UTF-8 byte offsets; strings index by character."""
    line_start = starts[lineno - 1]
    line_end = starts[lineno] if lineno < len(starts) else len(code)
    line = code[line_start:line_end]
    return line_start + len(line.encode("utf-8")[:byte_col].decode("utf-8", errors="ignore"))


def _node_span(code, starts, node):
    return (
        _char_offset(code, starts, node.lineno, node.col_offset),
        _char_offset(code, starts, node.end_lineno, node.end_col_offset),
    )


def _string_prefix(token_text):
    i = 0
    while i < len(token_text) and token_text[i] in "rRbBuUfF":
        i += 1
    return token_text[:i].lower(), token_text[i:]


def _plain_strings(code):
    """(start, end, value) for every plain string literal, f-strings excluded.

    Raw and bytes literals are skipped: they are regex patterns and data, and
    rewriting them could change their meaning.
    """
    out = []
    starts = _line_starts(code)
    for tok in tokenize.generate_tokens(io.StringIO(code).readline):
        if tok.type != tokenize.STRING:
            continue
        prefix, _ = _string_prefix(tok.string)
        if "r" in prefix or "b" in prefix:
            continue
        try:
            value = ast.literal_eval(tok.string)
        except Exception:
            continue
        if isinstance(value, str):
            start = starts[tok.start[0] - 1] + tok.start[1]
            end = starts[tok.end[0] - 1] + tok.end[1]
            out.append((start, end, value))
    return out


def _fstrings(code):
    """Every outermost, non-raw f-string, as (start, end, template, fields, source).

    `template` is the text with each `{expression}` replaced by `{0}`, `{1}`…
    and literal braces doubled. `fields` holds each expression's source.
    """
    tree = ast.parse(code)
    starts = _line_starts(code)
    inner = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.FormattedValue):
            # A format spec, or an f-string inside an expression, belongs to
            # its outer f-string.
            for child in ast.walk(node):
                if child is not node and isinstance(child, ast.JoinedStr):
                    inner.add(id(child))
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.JoinedStr) or id(node) in inner:
            continue
        start, end = _node_span(code, starts, node)
        source = code[start:end]
        prefix, _ = _string_prefix(source)
        if "r" in prefix or "b" in prefix:
            continue
        parts, fields = [], []
        for value in node.values:
            if isinstance(value, ast.Constant):
                parts.append(value.value.replace("{", "{{").replace("}", "}}"))
            else:
                fs, fe = _node_span(code, starts, value)
                parts.append("{%d}" % len(fields))
                fields.append(code[fs:fe])
        out.append((start, end, "".join(parts), fields, source))
    return out


def _assert_message_spans(code):
    """Spans of every assert's message, which is what a child reads."""
    spans = []
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return spans
    starts = _line_starts(code)
    for node in ast.walk(tree):
        if isinstance(node, ast.Assert) and node.msg is not None:
            spans.append(_node_span(code, starts, node.msg))
    return spans


def _inside(span, spans):
    return any(s <= span[0] and span[1] <= e for s, e in spans)


# ---- what a trial holds --------------------------------------------------

def _is_arena_subscript(node):
    if not isinstance(node, ast.Subscript):
        return False
    cur = node.value
    while isinstance(cur, ast.Subscript):
        cur = cur.value
    return isinstance(cur, ast.Name) and cur.id == "ARENA"


def _boss_switch_ids(trial):
    ids = set()
    for phase in (trial.get("bossBattle") or {}).get("phases") or []:
        if not isinstance(phase, dict):
            continue
        for s in (phase.get("arena") or {}).get("switches") or []:
            if isinstance(s, dict) and isinstance(s.get("id"), str):
                ids.add(s["id"])
        for v in phase.get("variants") or []:
            if isinstance(v, dict):
                for s in (v.get("arena") or {}).get("switches") or []:
                    if isinstance(s, dict) and isinstance(s.get("id"), str):
                        ids.add(s["id"])
    return ids


def _frozen_boss_spans(code, switch_ids=()):
    """Spans in boss Python code that belong to the arena protocol, never prose/data."""
    spans = []
    starts = _line_starts(code)
    switch_set = set(switch_ids or ())
    try:
        tree = ast.parse(code)
    except SyntaxError:
        # Unparseable starterCode (e.g. empty else:): fall back to token scanning.
        try:
            tokens = [
                tok
                for tok in tokenize.generate_tokens(io.StringIO(code).readline)
                if tok.type not in (tokenize.NL, tokenize.NEWLINE, tokenize.INDENT, tokenize.DEDENT, tokenize.COMMENT)
            ]
        except (tokenize.TokenError, IndentationError):
            return spans
        for i, tok in enumerate(tokens):
            if tok.type == tokenize.STRING:
                s = starts[tok.start[0] - 1] + tok.start[1]
                e = starts[tok.end[0] - 1] + tok.end[1]
                try:
                    val = ast.literal_eval(tok.string)
                except Exception:
                    val = None
                if isinstance(val, str) and val in switch_set:
                    spans.append((s, e))
                    continue
                if i >= 2 and tokens[i - 1].string == "(" and tokens[i - 2].type == tokenize.NAME and tokens[i - 2].string in ("can_move", "is_hazard"):
                    spans.append((s, e))
                elif i >= 2 and tokens[i - 1].string == "[" and tokens[i - 2].type == tokenize.NAME and tokens[i - 2].string == "ARENA":
                    spans.append((s, e))
        return spans

    def is_arena_key(node, key_name):
        return (
            isinstance(node, ast.Subscript)
            and isinstance(node.value, ast.Name)
            and node.value.id == "ARENA"
            and isinstance(node.slice, ast.Constant)
            and node.slice.value == key_name
        )

    for node in ast.walk(tree):
        if _is_arena_subscript(node) and isinstance(node.slice, ast.Constant) and isinstance(node.slice.value, str):
            spans.append(_node_span(code, starts, node.slice))
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("can_move", "is_hazard"):
            for arg in node.args:
                if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
                    spans.append(_node_span(code, starts, arg))
            for kw in node.keywords:
                if isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                    spans.append(_node_span(code, starts, kw.value))
        elif isinstance(node, ast.Compare):
            operands = [node.left] + list(node.comparators)
            if any(is_arena_key(op, "hero") for op in operands):
                for op in operands:
                    if isinstance(op, ast.Dict):
                        for k in op.keys:
                            if isinstance(k, ast.Constant) and isinstance(k.value, str):
                                spans.append(_node_span(code, starts, k))
            if any(isinstance(op, (ast.In, ast.NotIn)) for op in node.ops) and any(is_arena_key(c, "switches") for c in node.comparators):
                if isinstance(node.left, ast.Constant) and isinstance(node.left.value, str):
                    spans.append(_node_span(code, starts, node.left))
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value in switch_set:
            spans.append(_node_span(code, starts, node))
    return spans


def _is_boss_battle(trial):
    return trial.get("trialType") == "boss_battle" and isinstance(trial.get("bossBattle"), dict)


def _code_sources(trial):
    """(where, code, default kind) for every piece of Python in a trial."""
    sources = []

    def add(where, code, kind):
        if isinstance(code, str) and code.strip():
            sources.append((where, code, kind))

    if _is_boss_battle(trial):
        for phase in trial["bossBattle"].get("phases") or []:
            if not isinstance(phase, dict):
                continue
            pid = phase.get("id") or ""
            add(f"phases.{pid}.referenceSolution", phase.get("referenceSolution"), "printed")
            starter = phase.get("starterCode")
            if isinstance(starter, dict):
                for tier, code in starter.items():
                    add(f"phases.{pid}.starterCode.{tier}", code, "printed")
            add(f"phases.{pid}.testCode", phase.get("testCode"), "value")
            for i, variant in enumerate(phase.get("variants") or []):
                if isinstance(variant, dict):
                    add(f"phases.{pid}.variants.{i}.testCode", variant.get("testCode"), "value")
        return sources

    add("referenceSolution", trial.get("referenceSolution"), "printed")
    starter = trial.get("starterCode")
    if isinstance(starter, dict):
        for tier, code in starter.items():
            add(f"starterCode.{tier}", code, "printed")
    add("codeSnippet", trial.get("codeSnippet"), "printed")
    for choice in trial.get("choices") or []:
        if isinstance(choice, dict):
            add(f"choices.{choice.get('id')}", choice.get("code"), "printed")
    intro = trial.get("introChoice")
    if isinstance(intro, dict):
        add("introChoice.codeSnippet", intro.get("codeSnippet"), "printed")
        for choice in intro.get("choices") or []:
            if isinstance(choice, dict):
                add(f"introChoice.choices.{choice.get('id')}", choice.get("code"), "printed")
    add("testCode", trial.get("testCode"), "value")
    for i, variant in enumerate(trial.get("variants") or []):
        if isinstance(variant, dict):
            add(f"variants.{i}.testCode", variant.get("testCode"), "value")
    return sources


def _data_strings(value, keys=True):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from _data_strings(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if keys:
                yield key
            yield from _data_strings(item)


def candidates(trial):
    """Every string a translator may translate in this trial, with its kind.

    Returns a list of {"text", "kind", "template"} in the order the strings
    first appear. Strings with no letters are left out: there is nothing to
    translate in "", ", " or "{0} {1}".
    """
    is_boss = _is_boss_battle(trial)
    switch_ids = _boss_switch_ids(trial) if is_boss else ()
    found = {}

    def note(text, kind, template):
        if text in _PYTHON_WORDS:
            return
        if not _HAS_LETTER.search(text.replace("{", "").replace("}", "")):
            return
        if template and not _HAS_LETTER.search(re.sub(r"\{\d+\}", "", text)):
            return
        prior = found.get(text)
        if prior is None or _KIND_RANK[kind] < _KIND_RANK[prior["kind"]]:
            found[text] = {"text": text, "kind": kind, "template": template}

    for where, code, kind in _code_sources(trial):
        try:
            fstrings = _fstrings(code)
        except SyntaxError:
            continue  # a fix-the-bug starter is allowed not to parse
        messages = _assert_message_spans(code)
        frozen = _frozen_boss_spans(code, switch_ids) if is_boss else ()
        for start, end, value in _plain_strings(code):
            if frozen and _inside((start, end), frozen):
                continue
            in_fstring = any(fs <= start and end <= fe for fs, fe, *_ in fstrings)
            message = where.endswith("testCode") and _inside((start, end), messages)
            # A string inside an f-string's {expression} is code, not message.
            note(value, "message" if message and not in_fstring else kind, False)
        for start, end, template, _fields, _src in fstrings:
            if frozen and _inside((start, end), frozen):
                continue
            message = where.endswith("testCode") and _inside((start, end), messages)
            note(template, "message" if message or where.endswith("testCode") else kind, True)

    if is_boss:
        for phase in trial["bossBattle"].get("phases") or []:
            if not isinstance(phase, dict):
                continue
            arena = phase.get("arena")
            if isinstance(arena, dict):
                for value in _data_strings(arena.get("envVars"), keys=False):
                    note(value, "value", False)
                for value in _data_strings(arena.get("shield"), keys=True):
                    note(value, "value", False)
                for value in _data_strings(arena.get("rune"), keys=True):
                    note(value, "value", False)
            for variant in phase.get("variants") or []:
                if not isinstance(variant, dict):
                    continue
                for value in _data_strings(variant.get("overrides"), keys=False):
                    note(value, "value", False)
                for value in _data_strings(variant.get("envVars"), keys=False):
                    note(value, "value", False)
                for value in _data_strings(variant.get("mockInputs")):
                    note(value, "value", False)
                v_arena = variant.get("arena")
                if isinstance(v_arena, dict):
                    for value in _data_strings(v_arena.get("envVars"), keys=False):
                        note(value, "value", False)
                    for value in _data_strings(v_arena.get("shield"), keys=True):
                        note(value, "value", False)
                    for value in _data_strings(v_arena.get("rune"), keys=True):
                        note(value, "value", False)
        return list(found.values())

    for value in _data_strings(trial.get("mockInputs")):
        note(value, "value", False)
    for variant in trial.get("variants") or []:
        if isinstance(variant, dict):
            for value in _data_strings(variant.get("overrides"), keys=False):
                note(value, "value", False)
            for value in _data_strings(variant.get("mockInputs")):
                note(value, "value", False)
    return list(found.values())


# ---- rewriting -------------------------------------------------------------

def _quote_plain(value, original):
    prefix, body = _string_prefix(original)
    quote = body[:3] if body[:3] in ('"""', "'''") else body[:1]
    if len(quote) == 1 and (quote in value or "\\" in value or "\n" in value):
        return repr(value)
    if len(quote) == 3 and (quote in value or "\\" in value):
        return repr(value)
    return f"{prefix}{quote}{value}{quote}"


def _escape_fstring_text(text, quote):
    text = text.replace("\\", "\\\\")
    if len(quote) == 1:
        text = text.replace(quote, "\\" + quote).replace("\n", "\\n")
    return text


def _rebuild_fstring(source, fields, translation):
    """The f-string `source` with its text replaced by `translation`."""
    prefix, body = _string_prefix(source)
    quote = body[:3] if body[:3] in ('"""', "'''") else body[:1]
    out = []
    for literal, name, spec, conv in string.Formatter().parse(translation):
        out.append(_escape_fstring_text(literal, quote).replace("{", "{{").replace("}", "}}"))
        if name is not None:
            out.append(fields[int(name)])
    return f"{prefix}{quote}{''.join(out)}{quote}"


def template_problem(english, translation):
    """Why a translated f-string template is unusable, or None.

    It must keep exactly the placeholders the English has, with nothing added
    to them, and every literal brace must be doubled.
    """
    def fields(template):
        names = []
        for _literal, name, spec, conv in string.Formatter().parse(template):
            if name is None:
                continue
            if not name.isdigit() or spec or conv:
                raise ValueError(f"{{{name}}} is not a placeholder like {{0}}")
            names.append(int(name))
        return sorted(names)

    try:
        want = fields(english)
        got = fields(translation)
    except ValueError as err:
        return str(err)
    if want != got:
        return f"has placeholders {got} but the English has {want}"
    return None


def _rewrite_code(code, table, templates, switch_ids=None):
    """Rename plain strings, then rebuild translated f-string messages."""
    if not code or not table:
        return code
    plain = {k: v for k, v in table.items() if k not in templates}
    if plain:
        frozen = _frozen_boss_spans(code, switch_ids) if switch_ids is not None else ()
        try:
            edits = [
                (s, e, plain[v])
                for s, e, v in _plain_strings(code)
                if v in plain and not (frozen and _inside((s, e), frozen))
            ]
        except (tokenize.TokenError, SyntaxError):
            edits = []
        originals = {(s, e): code[s:e] for s, e, _ in edits}
        for start, end, value in sorted(edits, reverse=True):
            code = code[:start] + _quote_plain(value, originals[(start, end)]) + code[end:]
    wanted = {k: v for k, v in table.items() if k in templates}
    if wanted:
        frozen = _frozen_boss_spans(code, switch_ids) if switch_ids is not None else ()
        try:
            fstrings = _fstrings(code)
        except SyntaxError:
            return code
        for start, end, template, fields, source in sorted(fstrings, reverse=True):
            if template in wanted and not (frozen and _inside((start, end), frozen)):
                code = code[:start] + _rebuild_fstring(source, fields, wanted[template]) + code[end:]
    return code


def _rename_data(value, table):
    """Renames strings in JSON data, dictionary keys included."""
    if isinstance(value, str):
        return table.get(value, value)
    if isinstance(value, list):
        return [_rename_data(item, table) for item in value]
    if isinstance(value, dict):
        return {table.get(k, k): _rename_data(item, table) for k, item in value.items()}
    return value


def _rename_overrides(overrides, table):
    """Variant overrides: the top-level keys are variable names, so they stay."""
    return {name: _rename_data(value, table) for name, value in overrides.items()}


def _json_safe(value):
    try:
        json.dumps(value)
        return value
    except TypeError:
        if isinstance(value, (tuple, set)):
            return [_json_safe(v) for v in value]
        return repr(value)


def _recompute_variants(trial):
    """Expected variant results from running the translated reference."""
    code = trial.get("referenceSolution") or ""
    trial_inputs = trial.get("mockInputs") if isinstance(trial.get("mockInputs"), list) else None
    for variant in trial.get("variants") or []:
        if not isinstance(variant, dict):
            continue
        if "expectOutput" not in variant and not variant.get("expectVars"):
            continue
        overrides = variant.get("overrides") if isinstance(variant.get("overrides"), dict) else {}
        inputs, for_vars = None, overrides
        if isinstance(variant.get("mockInputs"), list):
            inputs = variant["mockInputs"]
        elif isinstance(overrides.get("mockInputs"), list):
            inputs = overrides["mockInputs"]
            for_vars = {k: v for k, v in overrides.items() if k != "mockInputs"}
        elif trial_inputs:
            inputs = trial_inputs
        ns = {"say": print, "shout": trial_runner.shout_fn}
        if isinstance(inputs, list):
            ns["input"] = trial_runner.make_mock_input(inputs)
        ns.update(copy.deepcopy(for_vars))
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            trial_runner._exec_guarded(trial_runner.rewrite_overrides(code, for_vars), ns, None)
        if variant.get("expectOutput") is not None:
            variant["expectOutput"] = buf.getvalue().strip()
        if isinstance(variant.get("expectVars"), dict):
            variant["expectVars"] = {k: _json_safe(ns.get(k)) for k in variant["expectVars"]}


def _recompute_boss_phase_variants(phase):
    """Expected variant results for one translated boss phase."""
    code = phase.get("referenceSolution") or ""
    arena_cfg = copy.deepcopy(phase.get("arena") or {})
    for variant in phase.get("variants") or []:
        if not isinstance(variant, dict):
            continue
        if "expectOutput" not in variant and not variant.get("expectVars"):
            continue
        overrides = variant.get("overrides") if isinstance(variant.get("overrides"), dict) else {}
        v_arena = copy.deepcopy(arena_cfg)
        if isinstance(variant.get("arena"), dict):
            v_arena.update(copy.deepcopy(variant["arena"]))
        v_ns, _ = trial_runner.build_arena_env(v_arena, variant.get("envVars"))
        v_ns.update(copy.deepcopy(overrides))
        buf = io.StringIO()
        compiled = trial_runner.rewrite_overrides(code, overrides) if overrides else compile(code, "<variant>", "exec")
        with contextlib.redirect_stdout(buf):
            trial_runner._exec_guarded(compiled, v_ns, None)
        if variant.get("expectOutput") is not None:
            variant["expectOutput"] = buf.getvalue().strip()
        if isinstance(variant.get("expectVars"), dict):
            variant["expectVars"] = {k: _json_safe(v_ns.get(k)) for k in variant["expectVars"]}


def _generate_boss_battle(trial, table, templates, errors):
    t = copy.deepcopy(trial)
    switch_ids = _boss_switch_ids(trial)
    phases = t["bossBattle"].get("phases") or []
    orig_phases = (trial.get("bossBattle") or {}).get("phases") or []

    for phase in phases:
        if not isinstance(phase, dict):
            continue
        for field in ("referenceSolution", "testCode"):
            if isinstance(phase.get(field), str):
                phase[field] = _rewrite_code(phase[field], table, templates, switch_ids=switch_ids)
        if isinstance(phase.get("starterCode"), dict):
            for tier, code in phase["starterCode"].items():
                if isinstance(code, str):
                    phase["starterCode"][tier] = _rewrite_code(code, table, templates, switch_ids=switch_ids)
        arena = phase.get("arena")
        if isinstance(arena, dict):
            if isinstance(arena.get("envVars"), dict):
                arena["envVars"] = _rename_overrides(arena["envVars"], table)
            if "shield" in arena and arena["shield"] is not None:
                arena["shield"] = _rename_data(arena["shield"], table)
            if "rune" in arena and arena["rune"] is not None:
                arena["rune"] = _rename_data(arena["rune"], table)
        for variant in phase.get("variants") or []:
            if not isinstance(variant, dict):
                continue
            if isinstance(variant.get("overrides"), dict):
                variant["overrides"] = _rename_overrides(variant["overrides"], table)
            if isinstance(variant.get("envVars"), dict):
                variant["envVars"] = _rename_overrides(variant["envVars"], table)
            if isinstance(variant.get("mockInputs"), list):
                variant["mockInputs"] = _rename_data(variant["mockInputs"], table)
            v_arena = variant.get("arena")
            if isinstance(v_arena, dict):
                if isinstance(v_arena.get("envVars"), dict):
                    v_arena["envVars"] = _rename_overrides(v_arena["envVars"], table)
                if "shield" in v_arena and v_arena["shield"] is not None:
                    v_arena["shield"] = _rename_data(v_arena["shield"], table)
                if "rune" in v_arena and v_arena["rune"] is not None:
                    v_arena["rune"] = _rename_data(v_arena["rune"], table)
            if isinstance(variant.get("testCode"), str):
                variant["testCode"] = _rewrite_code(variant["testCode"], table, templates, switch_ids=switch_ids)

        if isinstance(phase.get("referenceSolution"), str) and phase["referenceSolution"].strip():
            pid = phase.get("id") or "?"
            try:
                _recompute_boss_phase_variants(phase)
                ok, message = trial_runner.run_boss_phase(phase["referenceSolution"], phase)
                if not ok:
                    errors.append(f"boss phase {pid} no longer grades: {message}")
            except Exception as err:
                errors.append(f"boss phase {pid} no longer grades: {type(err).__name__}: {err}")

    recap_items = ((t.get("bossBattle") or {}).get("skillRecap") or {}).get("items") or []
    orig_recap_items = (((trial.get("bossBattle") or {}).get("skillRecap") or {}).get("items") or [])
    for item in recap_items:
        if isinstance(item, dict) and isinstance(item.get("example"), str):
            item["example"] = _rewrite_code(item["example"], table, templates, switch_ids=switch_ids)

    fields = {}
    phases_diff = {}
    for phase, orig_phase in zip(phases, orig_phases):
        if not isinstance(phase, dict) or not isinstance(orig_phase, dict):
            continue
        p_diff = {}
        for field in ("referenceSolution", "testCode", "starterCode"):
            if field in phase and phase[field] != orig_phase.get(field):
                p_diff[field] = phase[field]
        arena = phase.get("arena") or {}
        orig_arena = orig_phase.get("arena") or {}
        arena_diff = {}
        for akey in ("envVars", "shield", "rune"):
            if akey in arena and arena[akey] != orig_arena.get(akey):
                arena_diff[akey] = arena[akey]
        if arena_diff:
            p_diff["arena"] = arena_diff
        v_diffs = []
        any_v_diff = False
        for v, orig_v in zip(phase.get("variants") or [], orig_phase.get("variants") or []):
            vd = {}
            if isinstance(v, dict) and isinstance(orig_v, dict):
                for vk in ("overrides", "envVars", "mockInputs", "testCode", "expectOutput", "expectVars"):
                    if vk in v and v[vk] != orig_v.get(vk):
                        vd[vk] = v[vk]
                va = v.get("arena") or {}
                orig_va = orig_v.get("arena") or {}
                vad = {}
                for ak in ("envVars", "shield", "rune"):
                    if ak in va and va[ak] != orig_va.get(ak):
                        vad[ak] = va[ak]
                if vad:
                    vd["arena"] = vad
            if vd:
                any_v_diff = True
            v_diffs.append(vd)
        if any_v_diff:
            p_diff["variants"] = v_diffs
        if p_diff:
            phases_diff[phase["id"]] = p_diff
    if phases_diff:
        fields["phases"] = phases_diff

    recap_diff = {}
    for idx, (item, orig_item) in enumerate(zip(recap_items, orig_recap_items)):
        if isinstance(item, dict) and isinstance(orig_item, dict) and item.get("example") != orig_item.get("example"):
            recap_diff[str(idx)] = item["example"]
    if recap_diff:
        fields["skillRecapExamples"] = recap_diff
    return {"fields": fields, "errors": errors}


def generate(trial, table):
    """The translated trial's code fields, plus any problems found.

    Returns {"fields": {...}, "errors": [...]}. `fields` holds only what
    changed shape: the code, inputs and variants. Prose is translated
    separately, in the overlay entries.
    """
    errors = []
    table = {k: v for k, v in (table or {}).items() if isinstance(v, str) and v != ""}
    if not table:
        return {"fields": {}, "errors": []}

    known = {c["text"]: c for c in candidates(trial)}
    templates = {k for k, c in known.items() if c["template"]}
    for key in list(table):
        if key not in known:
            errors.append(f"{key!r} is not a string in this trial")
            del table[key]
    for key in templates & set(table):
        problem = template_problem(key, table[key])
        if problem:
            errors.append(f"{key!r} {problem}")
            del table[key]

    # Two code values translated to one string would merge them, which can
    # turn two dictionary keys into one. Messages are only read, so they may.
    seen = {}
    for key, value in table.items():
        if known[key]["kind"] == "message":
            continue
        if value in seen:
            errors.append(f"{seen[value]!r} and {key!r} are both translated to {value!r}")
        seen[value] = key

    if _is_boss_battle(trial):
        return _generate_boss_battle(trial, table, templates, errors)

    t = copy.deepcopy(trial)
    for field in ("referenceSolution", "testCode", "codeSnippet"):
        if isinstance(t.get(field), str):
            t[field] = _rewrite_code(t[field], table, templates)
    if isinstance(t.get("starterCode"), dict):
        for tier, code in t["starterCode"].items():
            if isinstance(code, str):
                t["starterCode"][tier] = _rewrite_code(code, table, templates)
    for choice in t.get("choices") or []:
        if isinstance(choice, dict) and isinstance(choice.get("code"), str):
            choice["code"] = _rewrite_code(choice["code"], table, templates)
    intro = t.get("introChoice")
    if isinstance(intro, dict):
        if isinstance(intro.get("codeSnippet"), str):
            intro["codeSnippet"] = _rewrite_code(intro["codeSnippet"], table, templates)
        for choice in intro.get("choices") or []:
            if isinstance(choice, dict) and isinstance(choice.get("code"), str):
                choice["code"] = _rewrite_code(choice["code"], table, templates)
    if isinstance(t.get("mockInputs"), list):
        t["mockInputs"] = _rename_data(t["mockInputs"], table)
    for variant in t.get("variants") or []:
        if not isinstance(variant, dict):
            continue
        if isinstance(variant.get("overrides"), dict):
            variant["overrides"] = _rename_overrides(variant["overrides"], table)
        if isinstance(variant.get("mockInputs"), list):
            variant["mockInputs"] = _rename_data(variant["mockInputs"], table)
        if isinstance(variant.get("testCode"), str):
            variant["testCode"] = _rewrite_code(variant["testCode"], table, templates)

    if isinstance(t.get("referenceSolution"), str) and t["referenceSolution"].strip():
        try:
            _recompute_variants(t)
            ok, message, _ns = trial_runner.run_trial_code(
                t["referenceSolution"],
                t.get("testCode") or "",
                t.get("requiredConstructs") or [],
                t.get("variants") or [],
                t.get("mockInputs") or [],
            )
            if not ok:
                errors.append(f"the translated trial no longer grades: {message}")
        except Exception as err:  # the reference itself raised
            errors.append(f"the translated trial no longer grades: {type(err).__name__}: {err}")

    fields = {}
    for field in ("referenceSolution", "testCode", "codeSnippet", "starterCode", "mockInputs", "variants"):
        if field in t and t[field] != trial.get(field):
            fields[field] = t[field]
    choice_code = {
        c["id"]: c["code"]
        for c, orig in zip(t.get("choices") or [], trial.get("choices") or [])
        if isinstance(c, dict) and c.get("code") != orig.get("code")
    }
    if choice_code:
        fields["choicesCode"] = choice_code
    if isinstance(intro, dict):
        orig = trial.get("introChoice") or {}
        intro_fields = {}
        if intro.get("codeSnippet") != orig.get("codeSnippet"):
            intro_fields["codeSnippet"] = intro.get("codeSnippet")
        intro_code = {
            c["id"]: c["code"]
            for c, o in zip(intro.get("choices") or [], orig.get("choices") or [])
            if isinstance(c, dict) and c.get("code") != o.get("code")
        }
        if intro_code:
            intro_fields["choicesCode"] = intro_code
        if intro_fields:
            fields["introChoice"] = intro_fields
    return {"fields": fields, "errors": errors}


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    payload = json.load(sys.stdin)
    if command == "candidates":
        result = {t["id"]: candidates(t) for t in payload["trials"]}
    elif command == "generate":
        result = {}
        for item in payload["trials"]:
            trial = item["trial"]
            # Keep the runner's quiet: the reference prints as it runs.
            with contextlib.redirect_stdout(io.StringIO()):
                result[trial["id"]] = generate(trial, item.get("table"))
    else:
        print("usage: i18n_trial_strings.py candidates|generate < payload.json", file=sys.stderr)
        sys.exit(2)
    json.dump(result, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
