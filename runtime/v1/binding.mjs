// Logical words only. No CWL interpreter, staging, shell or execution.
// Always parse original JSON. A JS Number cannot restore a lost lexeme.
const exact = new WeakSet();
const own = Object.hasOwn;
const object = v => v !== null && typeof v === "object" && !Array.isArray(v) && !exact.has(v);
const only = (v, keys) => object(v) && Object.keys(v).every(k => keys.includes(k));
const simple = s => typeof s === "string" && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(s);

function numeric(lexeme) {
  const n = Number(lexeme);
  if (String(n) === lexeme && (!Number.isInteger(n) || Number.isSafeInteger(n))) return n;
  const boxed = Object.freeze({lexeme});
  exact.add(boxed);
  return boxed;
}

export function numberText(v) {
  if (exact.has(v)) return v.lexeme;
  if (!Number.isFinite(v)) return null;
  return Object.is(v, -0) ? "-0" : String(v);
}

export function parseJSON(text) {
  if (typeof text !== "string") throw new TypeError("Expected JSON text");
  const token = /[ \r\n\t]*("(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?|true|false|null|[\[\]{}:,])/y;
  let pos = 0;
  function fail(reason) { throw new SyntaxError(reason + " at " + pos); }
  function next() {
    token.lastIndex = pos;
    const m = token.exec(text);
    if (!m) fail("Invalid JSON token");
    pos = token.lastIndex;
    return m[1];
  }
  function read(item, depth) {
    if (depth > 256) fail("JSON nesting limit");
    if (item === "{" || item === "[") {
      const keyed = item === "{";
      const out = keyed ? Object.create(null) : [];
      const close = keyed ? "}" : "]";
      let part = next();
      if (part === close) return out;
      for (;;) {
        if (keyed) {
          if (part[0] !== '"' || next() !== ":") fail("Invalid JSON key");
          const key = JSON.parse(part);
          if (own(out, key)) fail("Duplicate key " + part);
          out[key] = read(next(), depth + 1);
        } else {
          out.push(read(part, depth + 1));
        }
        const end = next();
        if (end === close) return out;
        if (end !== ",") fail("Expected comma");
        part = next();
      }
    }
    return /^[-0-9]/.test(item) ? numeric(item) : JSON.parse(item);
  }
  const value = read(next(), 0);
  if (/[^ \n\r\t]/.test(text.slice(pos))) fail("Trailing data");
  return value;
}

export function stringify(value) {
  const number = numberText(value);
  if (number !== null) return number;
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + Array.from(value, stringify).join(",") + "]";
  if (!object(value)) throw new TypeError("Not a JSON value");
  return "{" + Object.keys(value).map(k => JSON.stringify(k) + ":" + stringify(value[k])).join(",") + "}";
}

const scalarKinds = ["int", "long", "float", "double", "boolean", "string", "File", "Directory"];
const resource = kind => kind === "File" || kind === "Directory";
function badType() { throw new TypeError("Unsupported help-v1 type"); }

export function typeInfo(type) {
  let nullable = false, array = false;
  if (Array.isArray(type)) {
    if (type.length !== 2 || !type.includes("null")) badType();
    nullable = true;
    type = type.find(t => t !== "null");
  } else if (typeof type === "string" && type.endsWith("?")) {
    nullable = true;
    type = type.slice(0, -1);
  }
  if (typeof type === "string" && type.endsWith("[]")) {
    array = true;
    type = type.slice(0, -2);
  } else if (only(type, ["type", "items"]) && type.type === "array") {
    array = true;
    type = type.items;
  }
  if (scalarKinds.includes(type)) return {kind:type, array, nullable};
  if (only(type, ["type", "symbols"]) && type.type === "enum") {
    const {symbols} = type;
    if (!Array.isArray(symbols) || !symbols.length || !symbols.every(simple) ||
        new Set(symbols).size !== symbols.length) badType();
    return {kind:"enum", array, nullable, symbols};
  }
  if (only(type, ["type", "fields"]) && type.type === "record" &&
      Array.isArray(type.fields) && type.fields.length) {
    return {kind:"record", array, nullable, fields:type.fields};
  }
  badType();
}

// The frozen library is inert comparison data, including its terminal LF.
export const fixedLibrary = "function tf_string_v1(value) {\n  if (typeof value !== \"string\") { throw new Error(\"TF_ENCODING_TYPE\"); }\n  if (/[\\u0000\\r\\n]/.test(value)) { throw new Error(\"TF_ENCODING_UNSUPPORTED_CONTROL\"); }\n  for (var i = 0; i < value.length; i++) {\n    var c = value.charCodeAt(i);\n    if (c >= 55296 && c <= 56319) {\n      i++;\n      if (i >= value.length || value.charCodeAt(i) < 56320 || value.charCodeAt(i) > 57343) { throw new Error(\"TF_ENCODING_UNPAIRED_SURROGATE\"); }\n    } else if (c >= 56320 && c <= 57343) { throw new Error(\"TF_ENCODING_UNPAIRED_SURROGATE\"); }\n  }\n  return value;\n}\nfunction tf_csv_v1(values) {\n  if (!Array.isArray(values)) { throw new Error(\"TF_ENCODING_TYPE\"); }\n  if (values.length === 0) { return null; }\n  var out = [];\n  for (var i = 0; i < values.length; i++) { out.push('\"' + tf_string_v1(values[i]).replace(/\"/g, '\"\"') + '\"'); }\n  return out.join(\",\");\n}\nfunction tf_word_v1(value) {\n  value = tf_string_v1(value);\n  if (/[;&|<>`]/.test(value) || value.indexOf(\"$(\") !== -1) { throw new Error(\"TF_ENCODING_UNSUPPORTED_TRANSPORT\"); }\n  return \"'\" + value.replace(/'/g, \"'\\\"'\\\"'\") + \"'\";\n}\nfunction tf_words_v1(values) {\n  if (!Array.isArray(values)) { throw new Error(\"TF_ENCODING_TYPE\"); }\n  if (values.length === 0) { return null; }\n  var out = [];\n  for (var i = 0; i < values.length; i++) { out.push(tf_word_v1(values[i])); }\n  return out;\n}\nfunction tf_csv_word_v1(values) {\n  var csv = tf_csv_v1(values);\n  return csv === null ? null : tf_word_v1(csv);\n}\nfunction tf_paths_v1(values) {\n  if (!Array.isArray(values)) { throw new Error(\"TF_ENCODING_TYPE\"); }\n  if (values.length === 0) { return null; }\n  var out = [];\n  for (var i = 0; i < values.length; i++) { out.push(tf_word_v1(values[i].path)); }\n  return out;\n}\n";

function libraryMatches(requirements) {
  if (!Array.isArray(requirements) || requirements.length !== 1) return false;
  const r = requirements[0];
  return only(r, ["class", "expressionLib"]) && r.class === "InlineJavascriptRequirement" &&
    Array.isArray(r.expressionLib) && r.expressionLib.length === 1 && r.expressionLib[0] === fixedLibrary;
}

const encoders = new Map([
  ["$(tf_csv_v1(self))", ["string", true, "csv"]],
  ["$(tf_csv_word_v1(self))", ["string", true, "csv-word"]],
  ["$(tf_word_v1(self))", ["string", false, "word"]],
  ["$(tf_words_v1(self))", ["string", true, "word"]],
  ["$(tf_word_v1(self.path))", ["resource", false, "word"]],
  ["$(tf_paths_v1(self))", ["resource", true, "word"]]
]);

const invalid = "invalid", unsupported = "unsupported", unresolved = "resources";
function characters(s) {
  if (typeof s !== "string" || /[\x00\uD800-\uDFFF]/u.test(s)) return invalid;
  if (/[\r\n]/.test(s)) return unsupported;
}

// Deliberately keep value validity separate from transport support.
function scalar(t, value) {
  const {kind} = t;
  if (kind === "string") return {word:value, issue:characters(value)};
  if (kind === "enum") return t.symbols.includes(value) ? {word:value} : {issue:invalid};
  if (kind === "boolean") return typeof value === "boolean" ? {word:value} : {issue:invalid};
  if (resource(kind)) {
    if (!object(value) || value.class !== kind || own(value, "resourceHint")) return {issue:invalid};
    if (!own(value, "path") || value.path === "") return {issue:unresolved};
    return {word:value.path, issue:characters(value.path)};
  }
  const s = numberText(value);
  if (s === null) return {issue:invalid};
  if (kind === "int" || kind === "long") {
    if (!/^-?\d+$/.test(s) || s.length > 20) return {issue:invalid};
    if (typeof value === "number" && !Number.isSafeInteger(value)) return {issue:unsupported};
    const bound = 1n << (kind === "int" ? 31n : 63n);
    const n = BigInt(s);
    return n < -bound || n >= bound ? {issue:invalid} : {word:n.toString()};
  }
  const n = Number(s);
  // The decimal token is still valid data for predicates. Only the small
  // plain-decimal subset can be projected to equivalent automatic words.
  if (!Number.isFinite(n) || !/^-?\d+\.\d+$/.test(s)) return {issue:unsupported};
  const canonical = Object.is(n, -0) ? "-0.0" : String(n) + (Number.isInteger(n) ? ".0" : "");
  const exp = Number(n.toExponential().split("e")[1]);
  if (s !== canonical || exp < -4 || exp > 15 || (kind === "float" && Math.fround(n) !== n))
    return {issue:unsupported};
  return {word:s};
}

function defaultIssue(t, v) {
  if (v === null) return t.nullable ? undefined : invalid;
  if (t.array && !Array.isArray(v)) return invalid;
  const items = t.array ? v : [v];
  // Object defaults fall outside the interoperable subset even if callers
  // override them. Keep malformed types distinct from unsupported defaults.
  if (t.kind === "record" || resource(t.kind)) {
    if (!items.length) return;
    if (items.some(item => !object(item) ||
        (resource(t.kind) && scalar(t, item).issue === invalid))) return invalid;
    return unsupported;
  }
  let transport;
  for (const item of items) {
    // Reject invalid declarations even when the caller overrides the value.
    // A valid but untransportable number is checked when actually selected.
    const issue = scalar(t, item).issue;
    if (issue === invalid) return issue;
    if (issue && !["float", "double"].includes(t.kind)) transport = issue;
  }
  return transport;
}

const bindings = ["prefix", "separate", "position", "itemSeparator", "valueFrom"];
function bindingIssue(b, t, leaf, library) {
  if (!only(b, bindings)) return unsupported;
  if (own(b, "position") && (!Number.isInteger(b.position) ||
      b.position <= -1000000 || b.position > 2147483647)) return unsupported;
  const hasPrefix = own(b, "prefix"), join = own(b, "itemSeparator");
  if (hasPrefix) {
    const issue = characters(b.prefix);
    if (issue) return issue;
    if (!b.prefix || /\s/u.test(b.prefix)) return unsupported;
  }
  if (own(b, "separate") && (!hasPrefix || typeof b.separate !== "boolean")) return unsupported;
  if (join) {
    const issue = characters(b.itemSeparator);
    if (issue) return issue;
    if (!t.array || !b.itemSeparator) return unsupported;
  }
  if (t.kind === "boolean" && (!hasPrefix || b.separate === false || t.array)) return unsupported;
  if (t.array && !join && b.separate === false) return unsupported;
  if (own(b, "valueFrom")) {
    const fn = encoders.get(b.valueFrom);
    if (!fn || leaf || !library || join || b.separate === false ||
        fn[0] !== (resource(t.kind) ? "resource" : t.kind) || fn[1] !== t.array) return unsupported;
  }
}

function encode(words, b) {
  if (!words.length) return [];
  const mode = encoders.get(b.valueFrom)?.[2];
  if (mode === "csv" || mode === "csv-word") {
    words = [words.map(w => '"' + w.replaceAll('"', '""') + '"').join(",")];
  }
  if (mode === "word" || mode === "csv-word") {
    if (words.some(w => /[;&|<>\x60]|\$\(/.test(w))) return null;
    words = words.map(w => "'" + w.replaceAll("'", "'\"'\"'") + "'");
  }
  if (b.itemSeparator) words = [words.join(b.itemSeparator)];
  if (b.prefix) {
    if (b.separate === false) words[0] = b.prefix + words[0];
    else words.unshift(b.prefix);
  }
  return words;
}

// Independent parameters and single-record leaves share one key space.
// Record-array fields sort by row before position; only negative independent
// positions may coexist with such a block.
function order(a, b) {
  return (a.row ?? a.pos) - (b.row ?? b.pos) || a.pos - b.pos ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}
const leafReserved = ["class", "id", "name", "source", "path", "location"];
const inputKeys = ["label", "doc", "type", "inputBinding", "taffish:cli", "taffish:choices", "taffish:inputRole"];
const fieldKeys = [...inputKeys, "name"];
const topKeys = [...inputKeys, "id", "default", "format", "secondaryFiles"];

const processKeys = ["class", "id", "label", "doc", "baseCommand", "inputs", "outputs", "stdin",
  "stdout", "stderr", "requirements", "taffish:form", "taffish:coverage", "taffish:streams",
  "taffish:verification", "cwlVersion", "$namespaces", "taffish:profile", "taffish:status",
  "taffish:baseLanguage", "taffish:app", "taffish:revision", "taffish:entryCoverage",
  "taffish:entryBasis", "taffish:evidence", "taffish:navigation"];

function declarations(process, report) {
  const items = Array.isArray(process.inputs) ? process.inputs : [];
  const byName = new Map(), sortKeys = new Map();
  const library = libraryMatches(process.requirements);
  const stream = typeof process.stdin === "string" &&
    /^\$\(inputs\.([A-Za-z_]\w*)\.path\)$/.exec(process.stdin)?.[1];
  if (own(process, "stdin") && !stream) report(unsupported, "stdin");
  if (own(process, "requirements") && (!library ||
      !items.some(i => encoders.has(i?.inputBinding?.valueFrom)))) report(unsupported, "requirements");
  let repeated = false;
  function declare(input, parent, inRow) {
    const name = parent ? input?.name : input?.id;
    if (typeof name !== "string") {
      report(unsupported, parent ? parent + "/fields" : "inputs");
      return;
    }
    const id = parent ? parent + "/" + name : name;
    if (!simple(name) || (parent ? leafReserved.includes(name) : name === "class") ||
        !only(input, parent ? fieldKeys : topKeys)) {
      report(unsupported, id);
      return;
    }
    let t;
    try { t = typeInfo(input.type); }
    catch { report(unsupported, id); return; }
    const b = input.inputBinding;
    const spec = {name, input, t, b, stream:!parent && name === stream};
    function block(issue) {
      if (!issue) return;
      report(issue, id);
      spec.blocked = true;
    }
    if (spec.stream && (t.kind !== "File" || t.array || t.nullable || own(input, "inputBinding")))
      block(unsupported);
    if (own(input, "default")) block(defaultIssue(t, input.default));
    if (t.array && (t.kind === "enum" || t.kind === "record") && (t.nullable || own(input, "default")))
      block(unsupported);
    if (t.kind === "record") {
      if (parent) { block(unsupported); return; }
      if (own(input, "inputBinding")) block(unsupported);
      if (t.array) {
        if (repeated) block(unsupported);
        repeated = true;
      }
      spec.fields = new Map();
      spec.names = new Set(t.fields.map(f => f?.name));
      for (const field of t.fields) {
        const leaf = declare(field, id, t.array);
        if (!leaf) continue;
        if (spec.fields.has(leaf.name)) block(unsupported);
        else spec.fields.set(leaf.name, leaf);
      }
    } else {
      if (t.array && (inRow || t.kind === "boolean")) block(unsupported);
      if (own(input, "inputBinding")) {
        block(bindingIssue(b, t, !!parent, library));
        if (!spec.blocked && !inRow) {
          const key = (b.position ?? 0) + "/" + name;
          if (sortKeys.has(key)) block(unsupported);
          else sortKeys.set(key, {pos:b.position ?? 0, id});
        }
      }
    }
    return spec;
  }
  for (const input of items) {
    const spec = declare(input, null, false);
    if (!spec) continue;
    if (byName.has(spec.name)) report(unsupported, spec.name);
    else byName.set(spec.name, spec);
  }
  if (repeated) {
    for (const {pos, id} of sortKeys.values()) if (pos >= 0) report(unsupported, id);
  }
  if (stream && !byName.has(stream)) report(unsupported, "stdin");
  return {byName, names:new Set(items.map(i => i?.id))};
}

function state(supplied, value, defined, emitted, words) {
  return {supplied, value, defined, emitted, words};
}
function silent(supplied) { return state(supplied, null, false, false, []); }
function unknown(supplied, value) { return state(supplied, value, null, null, null); }

// Call with a complete job snapshot. The assessment layer owns pending edits,
// partial snapshots, rules, scope, risk and all downstream capability decisions.
export function bind(process, values, {preserveElements = false, listDecoder = "unknown"} = {}) {
  const problems = {invalid:new Set(), missing:new Set(), unsupported:new Set(), resources:new Set()};
  function report(issue, id) { problems[issue].add(id); }
  const inputs = Object.create(null), pieces = [];
  if (!object(process)) process = {};
  if (!object(values)) {
    report(invalid, "values");
    values = {};
  }
  if (!only(process, processKeys) || !Array.isArray(process.inputs) ||
      (own(process, "class") && process.class !== "CommandLineTool") ||
      (own(process, "taffish:profile") && process["taffish:profile"] !== "help-v1"))
    report(unsupported, "process");
  const base = process.baseCommand;
  if (!Array.isArray(base) || !base.length) report(unsupported, "baseCommand");
  else base.forEach((word, index) => {
    const issue = characters(word);
    if (issue || !word) report(issue || unsupported, "baseCommand/" + index);
  });
  const {byName:specs, names} = declarations(process, report);
  const resources = [];

  function visit(spec, parent, id, row) {
    const {name, t, input, b, stream} = spec;
    const supplied = own(parent, name);
    const raw = supplied ? parent[name] : null;
    const value = raw === null && own(input, "default") ? input.default : raw;
    if (value === null) {
      if (!t.nullable) report(supplied ? invalid : "missing", id);
      return supplied && !t.nullable ? unknown(true, null) : silent(supplied);
    }
    const entries = t.array ? value : [value];
    if (!Array.isArray(entries)) {
      report(invalid, id);
      return unknown(supplied, value);
    }
    if (spec.fields) return group(spec, supplied, value, entries, id);
    const tokens = [];
    let blocked = spec.blocked, bad = false;
    for (const [index, entry] of entries.entries()) {
      const {word, issue} = scalar(t, entry);
      const path = t.array ? id + "/" + index : id;
      if (resource(t.kind)) resources.push({ref:path, kind:t.kind, path:issue ? null : word,
        mapped:!issue, source:stream ? "stdin" : "argument"});
      if (issue) {
        report(issue, path);
        blocked = true;
        if (issue === invalid) bad = true;
      } else tokens.push(word);
    }
    if (bad) return unknown(supplied, value);
    if (stream && !spec.blocked) return state(supplied, value, true, false, []);
    if (!b) {
      report(unsupported, id);
      blocked = true;
    }
    if (blocked) return state(supplied, value, true, null, null);
    if (preserveElements && b.itemSeparator && tokens.length) {
      const split = tokens.join(b.itemSeparator).split(b.itemSeparator);
      if (listDecoder !== "literal-left-preserve-empty" || split.length !== tokens.length ||
          tokens.some((token, index) => token !== split[index])) {
        report(unsupported, id);
        return state(supplied, value, true, null, null);
      }
    }
    const words = t.kind === "boolean" ? (value ? [b.prefix] : []) : encode(tokens, b);
    if (!words || words.some(characters)) {
      report(unsupported, id);
      return state(supplied, value, true, null, null);
    }
    if (words.length) pieces.push({name, pos:b.position ?? 0, row, words});
    return state(supplied, value, true, words.length > 0, words);
  }

  function group(spec, supplied, value, entries, id) {
    const offset = pieces.length;
    let emitted = false, known = !spec.blocked;
    const fields = Object.create(null);
    for (const [n, record] of entries.entries()) {
      const path = spec.t.array ? id + "/" + n : id;
      if (!object(record)) {
        report(invalid, path);
        known = false;
        if (!spec.t.array) return unknown(supplied, value);
        continue;
      }
      for (const key of Object.keys(record)) {
        if (!spec.names.has(key)) {
          report(invalid, path + "/" + key);
          known = false;
        }
      }
      for (const [name, leaf] of spec.fields) {
        const child = visit(leaf, record, path + "/" + name, spec.t.array ? n : undefined);
        if (!spec.t.array) fields[name] = child;
        if (child.emitted) emitted = true;
        else if (child.emitted === null) known = false;
      }
    }
    const words = known ? pieces.slice(offset).sort(order).flatMap(x => x.words) : null;
    const result = state(supplied, value, true, emitted || (known ? false : null), words);
    if (!spec.t.array) result.fields = fields;
    return result;
  }

  for (const [name, spec] of specs) {
    const item = visit(spec, values, name);
    if (spec.fields && !spec.t.array && !item.fields) {
      item.fields = Object.create(null);
      for (const key of spec.fields.keys())
        item.fields[key] = item.defined === false ? silent(false) : unknown(null, null);
    }
    inputs[name] = item;
  }
  for (const key of Object.keys(values)) if (!names.has(key)) report(invalid, key);
  const binding = problems.invalid.size ? invalid
    : problems.missing.size ? "missing"
    : problems.unsupported.size ? unsupported
    // Internal stdin contributes no argv words but its mapping is mandatory.
    // External stdin is checked separately by the assessment layer.
    : problems.resources.size ? "needs_resource"
    : "bound";
  const words = binding === "bound" ? base.concat(pieces.sort(order).flatMap(x => x.words)) : null;
  return {binding, words, inputs, resourceMappings:resources, invalid:[...problems.invalid], missing:[...problems.missing],
    unsupported:[...problems.unsupported], resources:[...problems.resources]};
}
