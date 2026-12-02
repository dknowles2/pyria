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

Boss battles are not covered: their phases run in an arena with their own
grader.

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

def _code_sources(trial):
    """(where, code, default kind) for every piece of Python in a trial."""
    sources = []

    def add(where, code, kind):
        if isinstance(code, str) and code.strip():
            sources.append((where, code, kind))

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
    if trial.get("trialType") == "boss_battle":
        return []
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
        for start, end, value in _plain_strings(code):
            in_fstring = any(fs <= start and end <= fe for fs, fe, *_ in fstrings)
            message = where.endswith("testCode") and _inside((start, end), messages)
            # A string inside an f-string's {expression} is code, not message.
            note(value, "message" if message and not in_fstring else kind, False)
        for start, end, template, _fields, _src in fstrings:
            message = where.endswith("testCode") and _inside((start, end), messages)
            note(template, "message" if message or where.endswith("testCode") else kind, True)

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


def _rewrite_code(code, table, templates):
    """Rename plain strings, then rebuild translated f-string messages."""
    if not code or not table:
        return code
    plain = {k: v for k, v in table.items() if k not in templates}
    if plain:
        try:
            edits = [(s, e, plain[v]) for s, e, v in _plain_strings(code) if v in plain]
        except (tokenize.TokenError, SyntaxError):
            edits = []
        originals = {(s, e): code[s:e] for s, e, _ in edits}
        for start, end, value in sorted(edits, reverse=True):
            code = code[:start] + _quote_plain(value, originals[(start, end)]) + code[end:]
    wanted = {k: v for k, v in table.items() if k in templates}
    if wanted:
        try:
            fstrings = _fstrings(code)
        except SyntaxError:
            return code
        for start, end, template, fields, source in sorted(fstrings, reverse=True):
            if template in wanted:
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
    if trial.get("trialType") == "boss_battle":
        return {"fields": {}, "errors": ["boss battles cannot have translated strings yet"]}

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
