// Dynamic evaluation of an already selected, validated help-v1 process.
// No I/O, program execution, path resolution, or shell interpretation.
import {bind, numberText, stringify} from './binding.mjs';

const owns = Object.hasOwn;
const refID = r => [r.input, ...(r.segments ?? [])].join('/');
const nullable = t => Array.isArray(t) ? t.includes('null') : typeof t === 'string' && t.endsWith('?');
const unwrap = t => Array.isArray(t) ? t.find(v => v !== 'null') :
  typeof t === 'string' ? t.replace(/\?$/, '') : t;
const all = list => list.includes(false) ? false : list.includes(null) ? null : true;
const any = list => list.includes(true) ? true : list.includes(null) ? null : false;
const byKey = (a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
const active = truth => truth === true ? 'active' : 'possible';
const noValue = () => ({value:null,supplied:null,defined:null,emitted:null,words:null});

// pendingIndex is only meaningful when there is one unambiguous list.
// The editor can identify several pending controls via pending[id].
function contextOf(process,raw,context) {
  const ctx = {stdin:false,complete:true,slots:[],resourceIds:{},...context};
  ctx.interaction = context.interaction ?? context.available ?? [];
  ctx.pending = Object.assign(Object.create(null),context.pending);
  if (Number.isSafeInteger(context.pendingIndex) && context.pendingIndex >= 0) {
    const lists = process.inputs.filter(p => {
      const t = unwrap(p.type);
      return t?.type === 'array' || (typeof t === 'string' && t.endsWith('[]'));
    });
    const supplied = lists.filter(p => owns(raw,p.id));
    const candidates = supplied.length ? supplied : lists;
    if (candidates.length === 1) ctx.pending[candidates[0].id] = context.pendingIndex;
    else ctx.complete = false;
  }
  return ctx;
}

// Compare signed significands at their decimal orders, never the rounded JS
// projection. No expansion by the exponent (even for an unsupported binding).
function decimal(text) {
  const [mantissa,exp='0'] = text.toLowerCase().split('e');
  const [whole,frac=''] = mantissa.replace(/^-/, '').split('.');
  const digits = (whole + frac).replace(/^0+/, '');
  return {sign: !digits ? 0 : text.startsWith('-') ? -1 : 1,
    order: BigInt(digits.length - frac.length) + BigInt(exp), digits};
}

function compare(a,b) {
  const x = decimal(a), y = decimal(b);
  if (x.sign !== y.sign) return x.sign - y.sign;
  if (!x.sign) return 0;
  if (x.order !== y.order) return x.sign * (x.order < y.order ? -1 : 1);
  const width = Math.max(x.digits.length, y.digits.length);
  const left = x.digits.padEnd(width,'0'), right = y.digits.padEnd(width,'0');
  return left === right ? 0 : x.sign * (left < right ? -1 : 1);
}

function equal(a,b) {
  if (a === b) return true;
  const left = numberText(a), right = numberText(b);
  return left != null && right != null && compare(left, right) === 0;
}

function lookup(inputs, ref) {
  const root = inputs[ref.input];
  if (!ref.segments?.length) return root;
  if (ref.segments.length !== 1) return undefined;
  return root?.fields?.[ref.segments[0]];
}

// null in truth positions means unknown. A null *value* can still satisfy eq.
function atom(expr, cells, keepEmpty) {
  if (cells.some(c => !c)) return null;
  const [cell, other] = cells;
  const {value,op} = expr;
  if (['supplied','defined','emitted'].includes(op)) return cell[op];
  if (cells.some(c => c.defined === null || c.missing)) return null;
  const v = cell.value;
  const min = Number(numberText(expr.min) ?? 0), max = Number(numberText(expr.max) ?? Infinity);
  if (keepEmpty && cell.virtual && op === 'count' && max === 0 && min === 0) return true;
  if (op === 'different') return !equal(v,other.value);
  if (op === 'eq' || op === 'ne') return equal(v,value) === (op === 'eq');
  if (v == null) return null;
  if (['lt','le','gt','ge'].includes(op)) {
    const a = numberText(v), b = numberText(value);
    if (a == null || b == null) return null;
    const order = compare(a,b);
    return {lt:order < 0, le:order <= 0, gt:order > 0, ge:order >= 0}[op];
  }
  if (!Array.isArray(v)) return null;
  const pending = cell.pending != null;
  if (op === 'sameLength') return pending || other.pending != null || !Array.isArray(other.value)
    ? null : v.length === other.value.length;
  if (op === 'itemEquals') {
    const index = Number(numberText(expr.index));
    if (pending && (index >= cell.pending || index >= v.length)) return null;
    return index < v.length && equal(v[index],value);
  }
  if (op === 'contains') return v.some(x => equal(x,value)) ? true : pending ? null : false;
  if (op === 'count' || op === 'occurrences') {
    const n = op === 'count' ? v.length : v.filter(x => equal(x,value)).length;
    return n > max ? false : pending ? null : n >= min;
  }
  return null;
}

// Carry independent failures through conjunctions, retain alternatives as a
// group. The residual tracks only unresolved operands after simplification.
function evaluate(expr, inputs, negative=false, keepEmpty=false) {
  if (!expr) return {truth:true, causes:[], residual:[]};
  const {op} = expr;
  if (op === 'not') return evaluate(expr.arg,inputs,!negative,keepEmpty);
  if (op === 'all' || op === 'any') {
    const and = (op === 'all') !== negative;
    const parts = expr.args.map(e => evaluate(e,inputs,negative,keepEmpty && and));
    const truth = (and ? all : any)(parts.map(p => p.truth));
    const failures = parts.filter(p => p.truth === false);
    const causes = failures.flatMap(p => p.causes);
    const residual = !and && truth === true ? [] : parts.flatMap(p => p.residual);
    if (and || truth !== false) return {truth,causes:and ? causes : [],residual};
    const missing = failures.some(p => !p.residual.length && p.causes.length &&
      p.causes.every(c => c.reason === 'needs_input'));
    return {truth,residual,causes:[{reason:missing ? 'needs_input' : 'invalid',
      refs:[...new Set(causes.flatMap(c => c.refs))], alternatives:failures.map(p => p.causes)}]};
  }
  const refs = expr.refs ?? [expr.ref];
  const ids = refs.map(refID);
  const cells = refs.map(ref => lookup(inputs,ref));
  const raw = atom(expr,cells,keepEmpty && !negative);
  const truth = negative && raw !== null ? !raw : raw;
  const effective = negative ? op === 'ne' ? 'eq' : op === 'eq' ? 'ne' : 'not-' + op : op;
  const absent = effective === 'defined' || effective === 'supplied' ||
    (cells[0]?.value === null && ((effective === 'eq' && expr.value !== null) ||
      (effective === 'ne' && expr.value === null)));
  return {truth, residual:truth === null ? ids : [],
    causes:truth === false ? [{reason:absent ? 'needs_input' : 'invalid',refs:ids,op:effective}] : []};
}

function constraints(process, rules, inputs) {
  const required = new Map(), fixed = [];
  const add = ref => required.set(refID(ref),ref);
  for (const p of process.inputs) {
    if (!nullable(p.type) && !owns(p,'default')) add({input:p.id});
    if (inputs[p.id]?.defined === true) {
      for (const field of unwrap(p.type)?.fields ?? []) {
        if (!nullable(field.type)) add({input:p.id,segments:[field.name]});
      }
    }
  }
  function visit(expr, negative=false) {
    if (expr.op === 'not') return visit(expr.arg,!negative);
    if (expr.op === (negative ? 'any' : 'all')) return expr.args.forEach(e => visit(e,negative));
    const {ref,op,value} = expr;
    if (!ref) return;
    if (op === (negative ? 'ne' : 'eq')) {
      fixed.push({ref,value});
      if (value !== null) add(ref);
    } else if (op === (negative ? 'eq' : 'ne') && value === null) add(ref);
    else if (!negative && (['defined','supplied','emitted'].includes(op) ||
      (op === 'count' && Number(numberText(expr.min)) > 0))) add(ref);
  }
  for (const rule of rules) {
    if (rule.severity === 'error' && rule.when === true) visit(rule.assert);
  }
  return {required:[...required.values()],fixed};
}

function outsideInputs(process, scenario, raw) {
  const allowed = new Set(scenario.inputs.map(refID));
  const baseline = {...raw}, outside = [];
  for (const {id,type} of process.inputs) {
    if (!owns(raw,id)) continue;
    if (!allowed.has(id)) {
      outside.push({input:id});
      delete baseline[id];
    } else if (raw[id] && typeof raw[id] === 'object') {
      for (const {name} of unwrap(type)?.fields ?? []) {
        const ref = {input:id,segments:[name]};
        if (!owns(raw[id],name) || allowed.has(refID(ref))) continue;
        outside.push(ref);
        if (baseline[id] === raw[id]) baseline[id] = {...raw[id]};
        delete baseline[id][name];
      }
    }
  }
  return {allowed,baseline,outside};
}

function inspect(process, scenario, raw, ctx, virtual=[]) {
  const form = process['taffish:form'];
  const bound = bind(process,raw,ctx), {inputs} = bound;
  const hidden = new Set(), origins = Object.create(null);
  for (const p of process.inputs) {
    const id = p.id, cell = inputs[id] ??= noValue();
    const supplied = owns(raw,id);
    const pending = owns(ctx.pending,id) ? ctx.pending[id] : null;
    const unseen = !supplied && !ctx.complete;
    const masked = unseen || pending === true || (!supplied && pending != null);
    const source = unseen ? 'unknown' : !supplied ? 'omitted' :
      raw[id] === null ? 'explicit-null' : 'explicit-value';
    origins[id] = [source,!masked && (!supplied || raw[id] === null) && owns(p,'default')];
    if (masked) {
      hidden.add(id);
      for (const field of Object.values(cell.fields ?? {})) Object.assign(field,noValue());
      Object.assign(cell,noValue());
    } else if (pending != null) {
      Object.assign(cell,{pending,words:null,emitted:null});
    } else if (virtual.includes(id)) {
      Object.assign(cell,{virtual:true,value:null,defined:false,emitted:false,words:[]});
    } else {
      cell.missing = !supplied && !nullable(p.type) && !owns(p,'default');
      for (const f of unwrap(p.type)?.fields ?? []) {
        const leaf = cell.fields?.[f.name];
        if (!leaf) continue;
        if (!ctx.complete && cell.defined === true && !leaf.supplied) {
          hidden.add(id+'/'+f.name);
          Object.assign(leaf,noValue());
          cell.words = null;
          if (!cell.emitted) cell.emitted = null;
        } else leaf.missing = cell.defined === true && !leaf.supplied && !nullable(f.type);
      }
    }
  }
  if (!ctx.complete || Object.keys(ctx.pending).length) {
    // A partial editor snapshot must not leak a complete binding, words from
    // a provisional row, or missing-value errors for an unseen member.
    const known = path => !hidden.has(path) && !hidden.has(path.split('/')[0]);
    for (const list of ['missing','invalid','unsupported','resources'])
      bound[list] = bound[list].filter(known);
    bound.resourceMappings = bound.resourceMappings.filter(x => known(x.ref));
    bound.words = null;
    bound.binding = bound.invalid.length ? 'invalid' : bound.missing.length ? 'missing' :
      bound.unsupported.length ? 'unsupported' : null;
  }

  const test = expr => evaluate(expr,inputs);
  const rules = [['entry',form],['use',scenario]].flatMap(([layer,source]) =>
    (source.rules ?? []).map(rule => {
      const condition = test(rule.when);
      const check = evaluate(rule.assert,inputs,false,!rule.when && rule.severity === 'error');
      const status = condition.truth === false ? 'inactive' :
        condition.truth === null || check.truth === null ? 'unknown' : check.truth ? 'pass' : 'fail';
      return {...rule,layer,status,condition,when:condition.truth,check};
    }));
  const path = ref => {
    if (!ref) return null;
    const cell = lookup(inputs,ref);
    const v = cell?.defined === true ? cell.value : null;
    return typeof v === 'string' ? v : v?.path ?? null;
  };
  const results = new Map(form.results.map(r => [r.key,r]));
  const cards = scenario.results.map(key => {
    const r = results.get(key);
    return r ? {...r,condition:test(r.when),path:path(r.pathFrom)} :
      {key,unresolved:true,condition:{truth:null,residual:[],causes:[]},path:null};
  });
  const effects = (form.effects ?? []).map(e =>
    ({...e,condition:test(e.when),path:path(e.target)}));
  const gaps = (process['taffish:coverage'].gaps ?? []).map(g => {
    const selected = g.results ? any(cards.filter(c => g.results.includes(c.key))
      .map(c => c.condition.truth)) : true;
    const slots = !g.slots ? true : ctx.slots == null ? null :
      g.slots.some(key => ctx.slots.includes(key));
    const condition = test(g.when);
    const applies = all([!g.uses || g.uses.includes(scenario.key),slots,selected,condition.truth]);
    return {...g,condition,applies};
  });
  return {inputs,origins,hidden,bound,rules,cards,effects,gaps};
}

// Compare facts before suppressing results. Identical unresolved facts only
// cancel when no remaining operand depends on a changed field.
function impact(a,b,refs) {
  let changed = false, uncertain = false;
  const touched = id => refs.some(r => r === id || r.startsWith(id + '/') || id.startsWith(r + '/'));
  function difference(x,y) {
    if (x === y) return;
    if (x == null || y == null) uncertain = true;
    else changed = true;
  }
  function predicate(left,right) {
    difference(left.truth,right.truth);
    if (left.truth === null && right.truth === null &&
        (left.residual.some(touched) || right.residual.some(touched) ||
        stringify(left.residual) !== stringify(right.residual))) uncertain = true;
  }
  for (const id of Object.keys(a.inputs).filter(touched)) {
    const x = a.inputs[id], y = b.inputs[id];
    if (!x.words || !y.words) uncertain = true;
    else if (stringify(x.words) !== stringify(y.words)) changed = true;
    if (x.value?.path !== y.value?.path) changed = true;
  }
  a.rules.forEach((x,i) => {
    const y = b.rules[i];
    predicate(x.condition,y.condition);
    if (x.when === false && y.when === false) return;
    predicate(x.check,y.check);
    if (x.status === 'fail' && y.status === 'fail' &&
        stringify(x.check.causes) !== stringify(y.check.causes)) changed = true;
  });
  for (const kind of ['cards','effects']) a[kind].forEach((x,i) => {
    const y = b[kind][i];
    predicate(x.condition,y.condition);
    if (x.condition.truth !== false && x.path !== y.path) changed = true;
  });
  a.gaps.forEach((x,i) => {
    const y = b.gaps[i];
    difference(x.applies,y.applies);
    if (x.applies === null && y.applies === null) predicate(x.condition,y.condition);
  });
  return {changed,uncertain};
}

function scopeOf(process, scenario, raw, ctx, actual) {
  const {allowed,baseline,outside} = outsideInputs(process,scenario,raw);
  const without = outside.length ? inspect(process,scenario,baseline,ctx) : actual;
  const delta = outside.length ? impact(actual,without,outside.map(refID)) :
    {changed:false,uncertain:false};
  const complete = ctx.complete && !Object.keys(ctx.pending).length;
  const defaults = complete ? process.inputs.filter(p => !allowed.has(p.id) && p.default != null)
    .map(p => p.id) : [];
  const groups = defaults.map(id => [id]);
  if (defaults.length > 1) groups.push(defaults);
  const defaultAudit = groups.map(ids => {
    const trial = inspect(process,scenario,baseline,ctx,ids);
    return {ids,...impact(without,trial,ids)};
  });
  const disputed = defaultAudit.some(item => item.changed || item.uncertain);
  const closed = scenario.inputScope === 'closed';
  const scope = !ctx.complete || disputed ? 'unconfirmed' :
    delta.changed && closed ? 'custom' : delta.changed || delta.uncertain ? 'unconfirmed' : 'guided';
  return {scope,outside,defaultAudit,disputed,...delta};
}

function stream(process,scenario,inputs,ctx,diagnostics) {
  const external = ctx.stdin?.provided ?? ctx.stdin;
  const supplied = external === true || external === 'mapped';
  const mode = scenario.context.stdin;
  if (external === null || external === 'unknown' || external === 'undecided') {
    diagnostics.add('unknown/stream/stdin');
    return 'unknown';
  }
  if (process.stdin) {
    if (mode === 'unused') diagnostics.add('descriptor_error/stream/stdin');
    if (supplied) diagnostics.add('invalid/stream/stdin');
    const id = process.stdin.match(/^\$\(inputs\.([a-zA-Z_][a-zA-Z_0-9]*)\.path\)$/)?.[1];
    return inputs[id]?.defined === true && inputs[id].value?.path ? 'internal' : 'unresolved';
  }
  if (mode === 'unused' && supplied) diagnostics.add('invalid/stream/stdin');
  if (mode === 'required' && !supplied) {
    diagnostics.add('needs_resource/stream/stdin');
    return 'missing';
  }
  return supplied ? 'external' : mode === 'unused' ? 'unused' : 'omitted';
}

// Compare declared literal paths and explicit virtual identities only.
// Different spellings are never proof that the actual objects differ.
function conflicts(process, snapshot, ctx) {
  const ids = ctx.resourceIds;
  const paths = [];
  const norm = path => path.replace(/^(\.\/)+/,'');
  const writes = new Map();
  // The same declared destination can have several independent effects
  // (e.g. create and truncate). Keep every warning but compare the target
  // once. Different refs holding the same path must still collide.
  for (const e of snapshot.effects) {
    if (e.condition.truth === false || !e.target) continue;
    const target = refID(e.target);
    if (!writes.has(target)) writes.set(target,{key:'effect/'+e.key,path:e.path});
  }
  for (const c of snapshot.cards) {
    if (c.condition.truth === false || !c.pathFrom) continue;
    const target = refID(c.pathFrom);
    if (!writes.has(target)) writes.set(target,{key:'result/'+c.key,path:c.path});
  }
  function add(key,path,write) {
    if (typeof path !== 'string' || !path) return;
    const value = norm(path);
    const explicit = write ? ctx.writeObject : ctx.readObject;
    const identity = owns(ids,path) ? ids[path] : owns(ids,value) ? ids[value] : explicit ?? null;
    paths.push({key,value,write,identity});
  }
  function read(param,value,key) {
    if (Array.isArray(value)) {
      value.forEach((v,index) => read(param,v,key+'/'+index));
    } else if (value?.class === 'File' || value?.class === 'Directory') {
      add(key,value.path,false);
      for (const [i,file] of (Array.isArray(value.secondaryFiles) ? value.secondaryFiles : []).entries())
        add(key+'/secondary/'+i,file?.path,false);
    } else if (value && typeof value === 'object') {
      const type = unwrap(param.type);
      for (const f of (type.items ?? type).fields ?? []) read(f,value[f.name],key+'/'+f.name);
    } else if (['input-path','input-path-or-stdin'].includes(param['taffish:inputRole']) ||
        (param['taffish:inputRole'] === 'directory-path' && !writes.has(key.slice('input/'.length)))) {
      add(key,value,false);
    }
  }
  for (const p of process.inputs) read(p,snapshot.inputs[p.id].value,'input/'+p.id);
  for (const {key,path} of writes.values()) add(key,path,true);
  for (const stream of ['stdout','stderr']) add('stream/'+stream,process[stream],true);
  const pairs = [];
  for (const [i,b] of paths.entries()) {
    if (!b.write) continue;
    if (b.key.startsWith('stream/') && ctx.occupied?.some(path => norm(path) === b.value))
      pairs.push(['occupied/'+b.value,b.key]);
    for (let j=0; j<i; j++) {
      const a = paths[j];
      if (a.value === b.value || (a.identity != null && a.identity === b.identity))
        pairs.push([a.key,b.key]);
    }
  }
  return pairs;
}

function diagnose(snapshot,ctx,scope) {
  const {bound,hidden,rules,gaps} = snapshot;
  const diagnostics = new Set();
  const statuses = {invalid:'invalid',missing:'needs_input',resources:'needs_resource',unsupported:'unsupported'};
  for (const [group,status] of Object.entries(statuses)) {
    for (const id of bound[group]) {
      if (!hidden.has(id.split('/')[0])) diagnostics.add(status+'/input/'+id);
    }
  }
  if (!ctx.complete) diagnostics.add('unknown/snapshot/incomplete');
  for (const id of Object.keys(ctx.pending)) diagnostics.add('unknown/snapshot/pending/'+id);
  for (const rule of rules) {
    const path = '/'+rule.layer+'/'+rule.key;
    if (rule.status === 'inactive' || rule.status === 'pass') continue;
    const warning = rule.severity === 'warning';
    if (rule.status === 'fail') {
      if (warning) diagnostics.add('warning'+path);
      else for (const cause of rule.check.causes) {
        for (const id of cause.refs) diagnostics.add(cause.reason+path+'/'+id);
      }
    }
    const residual = rule.when === null ? rule.condition.residual : rule.check.residual;
    for (const id of residual) diagnostics.add((warning ? 'pending_warning' : 'unknown')+path+'/'+id);
  }
  for (const gap of gaps) if (gap.applies !== false && gap.impact === 'binding')
    diagnostics.add('unsupported/entry/'+gap.key);
  for (const card of snapshot.cards) if (card.unresolved) diagnostics.add('descriptor_error/result/'+card.key);
  if (scope.disputed) diagnostics.add('descriptor_error/use/defaults');
  return diagnostics;
}

// Preserve declaration order, including row and leaf order inside record[].
// "Any" alternatives remain one explanation; they are not all mandatory.
function missingFields(process,bound,rules) {
  const absent = new Set(bound.missing);
  for (const r of rules) if (r.severity === 'error' && r.status === 'fail') {
    for (const c of r.check.causes) {
      if (c.reason === 'needs_input' && !c.alternatives) c.refs.forEach(id => absent.add(id));
    }
  }
  const ids = [...absent];
  return process.inputs.flatMap(p => ids.filter(id => id.split('/')[0] === p.id));
}

function optionAmbiguity(process,inputs) {
  // An unprefixed value resembling an option warrants review. Neither a
  // literal "-" nor an explicit relative path is such an option.
  return process.inputs.some(p => {
    if (!p.inputBinding || p.inputBinding.prefix) return false;
    const first = inputs[p.id]?.words?.[0];
    return typeof first === 'string' && first.startsWith('-') && first.length > 1 &&
      !/^-[0-9]/.test(first);
  });
}

const priority = ['descriptor_error','invalid','needs_input','needs_resource','unsupported','unknown'];
function inactive(state,scope) {
  return {state,scope,words:null,bindingComplete:false,predict:'withheld',results:[],paths:{},
    inputs:{},origins:{},rules:[],outside:[],required:[],fixed:[],risks:[],gaps:[],collisions:[],
    diagnostics:[state+'/snapshot/'+scope],stdin:'unknown',authorized:false,copyVerified:false};
}

/**
 * Inputs are explicit values only. pending[id] is the index of an unfinished
 * item or true for an unanswered control; neither creates a value. A caller
 * holding edited text must label previous risks as historical, never current.
 */
export function assess(process, scenario, values, context={}) {
  if (context.manual) return inactive('unknown','manual');
  const form = process['taffish:form'];
  const key = typeof scenario === 'string' ? scenario : scenario?.key;
  const use = form?.scenarios.find(s => s.key === key);
  if (!use) return inactive('descriptor_error','unconfirmed');
  if (values === null || typeof values !== 'object' || Array.isArray(values) || numberText(values) !== null)
    return {...inactive('invalid','unconfirmed'),invalid:true,inputValid:false};
  const ctx = contextOf(process,values,context);
  const snapshot = inspect(process,use,values,ctx);
  const {inputs,origins,bound,rules,cards,effects,gaps} = snapshot;
  const scope = scopeOf(process,use,values,ctx,snapshot);
  const diagnostics = diagnose(snapshot,ctx,{...scope,disputed:scope.disputed && use.inputScope === 'closed'});
  const streamState = stream(process,use,inputs,ctx,diagnostics);
  const stdin = scope.scope !== 'guided' && ['unused','omitted'].includes(streamState)
    ? 'unknown' : streamState;
  const collisions = conflicts(process,snapshot,ctx);
  for (const [a,b] of collisions) {
    if (a.startsWith('occupied/') && ctx.overwriteApproved === true) continue;
    diagnostics.add('needs_resource/collision/'+a+'/'+b);
  }
  const inputCollision = collisions.some(([a]) => a.startsWith('input/'));
  const captureCollision = collisions.some(([,b]) => b.startsWith('stream/'));
  const capture = Object.fromEntries(['stdout','stderr'].filter(k => owns(process,k)).map(k => [k,process[k]]));
  const interaction = scope.scope === 'guided' ? use.interaction?.requires ?? null : null;
  const unmet = interaction?.filter(req => !ctx.interaction.includes(req)) ?? null;
  for (const req of unmet ?? []) diagnostics.add('needs_resource/use/interaction/'+req);
  const statuses = new Set([...diagnostics].map(d => d.split('/')[0]));
  const pending = Object.keys(ctx.pending).length > 0;
  const complete = ctx.complete && !pending;
  const parentComplete = complete && !!bound.words &&
    !['unsupported','descriptor_error','invalid','needs_input','unknown'].some(x => statuses.has(x));
  // An unsupported forwarding request blocks the combined call, not the
  // parent's independent ability to express its own arguments.
  const transfer = !!ctx.transferRequested || !!ctx.slots?.length;
  if (transfer) {
    diagnostics.add('unsupported/entry/slots');
    statuses.add('unsupported');
  }
  const state = priority.find(x => statuses.has(x)) ?? 'preview';
  const bindingComplete = complete && !!bound.words && !statuses.has('unsupported');
  const words = parentComplete && !transfer ? bound.words : null;
  const capturePlan = !!Object.keys(capture).length && ctx.capture === true &&
    !collisions.some(([a,b]) => b.startsWith('stream/') &&
      !(a.startsWith('occupied/') && ctx.overwriteApproved === true)) && words !== null;
  const visibleGaps = gaps.filter(g => g.applies !== false);
  const allowed = state === 'preview' && scope.scope === 'guided' && !!words;
  const predictions = cards.filter(c => allowed && c.condition.truth === true &&
    (!c.pathFrom || c.path !== null) && !visibleGaps.some(g => g.impact === 'prediction' &&
      (!g.results || g.results.includes(c.key))));
  const results = predictions.map(c => c.key);
  const paths = Object.fromEntries(predictions.filter(c => c.pathFrom).map(c => [c.key,c.path]));
  const predict = !results.length ? 'withheld' :
    results.length < cards.filter(c => c.condition.truth !== false).length ? 'partial' : 'conditional';
  const visibleEffects = effects.filter(e => e.condition.truth !== false);
  const risks = visibleEffects
    .map(e => [e.key,e.kind,e.path,active(e.condition.truth)]).sort(byKey);
  const hard = rules.filter(r => r.layer === 'use' && r.severity === 'error');
  const order = hard.some(r => r.status === 'fail') ? 'fail' :
    hard.some(r => r.status === 'unknown') ? 'unknown' : 'pass';
  const ignored = rules.some(r => r.severity === 'warning' && r.status === 'fail' &&
    r.check.causes.some(c => c.op === 'not-defined' || c.op === 'not-emitted'));
  const planReady = allowed && stdin !== 'unknown';
  // A primitive CWL binding may succeed even though the author explicitly
  // limits this usage. The source's active gaps gate the product contract,
  // independently of a higher priority missing-resource diagnostic.
  const binding = statuses.has('unsupported') && bound.binding === 'bound'
    ? 'unsupported' : bound.binding;
  return {
    state,...scope,words,bindingComplete,inputs,origins,rules,...constraints(process,rules,inputs),
    diagnostics:[...diagnostics].sort(),collisions,stdin,interaction,unmet,
    // The detail view also renders this raw report. Do not smuggle a full
    // invocation through a nested binding when the preview is withheld.
    bound:{...bound,cwlBinding:bound.binding,binding,words},cards,effects,riskKeys:visibleEffects.map(e => e.key),streamState,
    inputValid:!bound.invalid.length,invalid:statuses.has('invalid'),missing:missingFields(process,bound,rules),
    order,pending,complete,verifyOption:optionAmbiguity(process,inputs),
    ignored,warningUnknown:statuses.has('pending_warning'),inputCollision,captureCollision,capturePlan,
    planReady,runBlocked:!planReady,parentComplete,
    risks,effectsCoverage:process['taffish:coverage'].effects,
    gaps:visibleGaps.map(g => [g.key,active(g.applies)]).sort(byKey),
    predict,results,paths,undecided:cards.filter(c => c.condition.truth === null).map(c => c.key),
    capture,
    collect:predictions.some(c => c.output) ? 'unverified' : 'none',
    authorized:false,copyVerified:false
  };
}
