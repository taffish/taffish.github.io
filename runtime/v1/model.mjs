// Isolated help-v1 reader. Input: the lossless parse of an already identified
// source. No loader, execution, adoption decision or inferred default entry.
import {fixedLibrary, numberText, parseJSON, stringify, typeInfo} from './binding.mjs'

const own = Object.hasOwn
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x) && numberText(x) === null
const text = x => typeof x === 'string' && x.trim().length > 0
const name = x => text(x) && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(x)
const fragment = x => text(x) && x.startsWith('#') && name(x.slice(1))
const coverage = 'complete partial unknown'
const dimensions = 'inputs outputs bindings rules scenarios results effects'
const extension = 'taffish:inputRole? taffish:cli? taffish:choices?'
const root = 'cwlVersion $namespaces taffish:profile taffish:status taffish:baseLanguage taffish:app taffish:revision taffish:entryCoverage taffish:entryBasis taffish:evidence taffish:navigation?'
const processKeys = 'class id label doc baseCommand inputs outputs taffish:coverage taffish:form stdin? stdout? stderr? requirements? taffish:streams? taffish:verification?'
const identity = ['repository','appName','version','command']

function check(ok, path, code = 'descriptor_error') {
  if (!ok) throw Object.assign(new Error(code + ': ' + path), {code, path})
}

function shape(obj, fields, path) {
  check(record(obj), path)
  const keys = new Set()
  for (const key of fields.split(' ')) {
    if (!key.endsWith('?')) check(own(obj, key), path + '/' + key)
    keys.add(key.replace(/\?$/, ''))
  }
  for (const key of Object.keys(obj)) {
    check(keys.has(key), path + '/' + key)
    if (['doc','label','basis','formatHint','sourceHint'].includes(key)) check(text(obj[key]), path + '/' + key)
  }
}

function one(value, options, path) {
  check(options.split(' ').includes(value), path)
}

function list(items, path, empty = false) {
  check(Array.isArray(items) && (empty || items.length), path)
  return items
}

function unique(items, path, validate = text, empty = false) {
  const seen = new Set()
  list(items, path, empty).forEach((item,i) => {
    check(validate(item) && !seen.has(item), path + '/' + i)
    seen.add(item)
  })
  return seen
}

function keyed(items, path, fields, empty = false) {
  list(items, path, empty).forEach((x,i) => shape(x, 'key ' + fields, path + '/' + i))
  return unique(items.map(x => x.key), path + '/key', name, empty)
}

function appIdentity(app, path, target = false) {
  shape(app, identity.join(' ') + (target ? ' entry' : ''), path)
  for (const key of identity) check(text(app[key]) && !/\s/.test(app[key]), path + '/' + key)
  check(/^https?:\/\/[^/?#]+\/[^?#]+$/.test(app.repository), path + '/repository')
  check(/^.+-r[1-9]\d*$/.test(app.version), path + '/version')
  if (target) check(fragment(app.entry), path + '/entry')
}

const refKey = r => JSON.stringify([r.input, ...(r.segments ?? [])])

function ref(r, path, types) {
  shape(r, 'input segments?', path)
  check(name(r.input) && (!own(r,'segments') || (Array.isArray(r.segments) &&
    r.segments.length <= 1 && r.segments.every(name))), path)
  const key = refKey(r)
  if (types) check(types.has(key), path + '/' + key)
  return key
}

function refs(items, path, types, empty = false) {
  return unique(list(items, path, empty).map((r,i) => ref(r, path + '/' + i, types)), path, text, empty)
}

function type(type, path) {
  try { return typeInfo(type) }
  catch { check(false, path + '/type') }
}

function inputTypes(entry) {
  const types = new Map()
  for (const input of entry.inputs) {
    const t = type(input.type, input.id)
    types.set(refKey({input:input.id}), t)
    if (t.kind === 'record' && !t.array) for (const f of t.fields) {
      types.set(refKey({input:input.id, segments:[f.name]}), type(f.type, f.name))
    }
  }
  return types
}

function literal(t, v, path, mode, declared) {
  if (v === null) return check(t.nullable, path)
  if (t.array) {
    list(v, path, true).forEach((x,i) => literal({...t, array:false, nullable:false}, x, path + '/' + i, mode))
    return
  }
  switch (t.kind) {
    case 'record':
      check(record(v) && mode !== 'default', path)
      for (const k of Object.keys(v)) {
        const field = t.fields.find(x => x.name === k)
        check(field && (!declared || declared(k)), path + '/' + k)
        literal(type(field.type, path), v[k], path + '/' + k, mode)
      }
      if (mode !== 'partial') for (const f of t.fields) {
        check(own(v,f.name) || type(f.type,path).nullable, path + '/' + f.name)
      }
      return
    case 'File': case 'Directory':
      check(['partial','complete'].includes(mode), path)
      shape(v,'resourceHint',path)
      return check(text(v.resourceHint), path)
    case 'string': return check(typeof v === 'string', path)
    case 'boolean': return check(typeof v === 'boolean', path)
    case 'enum': return check(t.symbols.includes(v), path)
    case 'long': case 'int': {
      const n = numberText(v)
      check(n !== null && n.length <= 20 && /^-?\d+$/.test(n), path)
      const bits = t.kind === 'int' ? 32 : 64
      return check(BigInt.asIntN(bits,BigInt(n)) === BigInt(n), path)
    }
    case 'float': case 'double':
      return check(numberText(v) !== null && Number.isFinite(Number(numberText(v))), path)
    default: check(false, path + '/type')
  }
}

function predicate(node, types, path, native = false) {
  let nodes = 0
  function visit(x, p, depth) {
    check(record(x) && depth <= 64 && ++nodes <= 4096, p)
    const {op} = x
    if (op === 'not') {
      shape(x,'op arg',p)
      return visit(x.arg,p+'/arg',depth+1)
    }
    if (op === 'all' || op === 'any') {
      shape(x,'op args',p)
      return list(x.args,p).forEach((a,i) => visit(a,p+'/args/'+i,depth+1))
    }
    const resolve = r => types.get(ref(r,p+'/ref',types))
    const scalar = t => !t.array && !['record','File','Directory'].includes(t.kind)
    if (op === 'sameLength' || op === 'different') {
      shape(x,'op refs',p)
      check(list(x.refs,p).length === 2,p)
      const [a,b] = x.refs.map(resolve)
      return check(op === 'sameLength' ? a.array && b.array :
        scalar(a) && scalar(b) && a.kind === b.kind && stringify(a.symbols ?? []) === stringify(b.symbols ?? []), p)
    }
    const t = resolve(x.ref)
    if (['supplied','defined','emitted'].includes(op)) {
      check(!(native && op === 'supplied'),p+'/op')
      return shape(x,'op ref',p)
    }
    if (['eq','ne','lt','le','gt','ge'].includes(op)) {
      shape(x,'op ref value',p)
      check(scalar(t),p)
      if (!['eq','ne'].includes(op)) check(['int','long','float','double'].includes(t.kind) && x.value !== null,p)
      return literal(t,x.value,p+'/value')
    }
    one(op,'count occurrences contains itemEquals',p+'/op')
    check(t.array,p)
    const bounds = op === 'count' || op === 'occurrences'
    shape(x, 'op ref' + (op === 'count' ? '' : ' value') + (bounds ? ' min? max?' : op === 'itemEquals' ? ' index' : ''),p)
    if (bounds) {
      check(own(x,'min') || own(x,'max'),p)
      check(!(x.min > x.max),p)
    }
    for (const k of ['min','max','index']) if (own(x,k)) check(Number.isSafeInteger(x[k]) && x[k] >= 0,p+'/'+k)
    if (op !== 'count') {
      const item = {...t,array:false,nullable:false}
      check(scalar(item),p)
      literal(item,x.value,p+'/value')
    }
  }
  visit(node,path,1)
}

function files(input,t,p) {
  if (own(input,'format')) check(t.kind === 'File' && text(input.format) &&
    /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/.test(input.format) && !/\$[({]/.test(input.format), p+'/format')
  if (own(input,'secondaryFiles')) for (const f of list(input.secondaryFiles,p)) {
    shape(f,'pattern required',p+'/secondaryFiles')
    check(t.kind === 'File' && typeof f.required === 'boolean' && text(f.pattern) && !/\$[({]/.test(f.pattern),p)
  }
}

function parameter(x,p,leaf = false) {
  shape(x,(leaf ? 'name' : 'id default? format? secondaryFiles?') + ' type label doc inputBinding? ' + extension,p)
  const t = type(x.type,p)
  const sections = x.doc.split(/^(Purpose:|Value:|If omitted:|Conditions:|Example:)/m)
  check(sections.filter((_,i) => i%2).join('') === 'Purpose:Value:If omitted:Conditions:Example:' &&
    sections.slice(2).every(text) && !sections[0].trim(),p+'/doc')
  if (leaf) check(t.kind !== 'record' && !['class','id','source','name','path','location'].includes(x.name),p+'/name')
  else check(x.id !== 'class',p+'/id')
  files(x,t,p)
  if (t.kind === 'record') {
    unique(list(t.fields,p).map(f=>f?.name),p+'/fields',name)
    for (const f of t.fields) parameter(f,p+'/'+f.name,true)
  }
  if (t.kind === 'enum') unique(t.symbols,p+'/symbols',name)
  if (own(x,'default')) literal(t,x.default,p+'/default','default')
  if (own(x,'inputBinding')) {
    const b = x.inputBinding
    shape(b,'position? prefix? separate? itemSeparator? valueFrom?',p+'/inputBinding')
    if (own(b,'position')) literal({kind:'int'},b.position,p+'/position')
    if (own(b,'separate')) check(typeof b.separate === 'boolean',p+'/separate')
    for (const k of ['prefix','itemSeparator']) if (own(b,k)) check(typeof b[k] === 'string',p+'/'+k)
    if (own(b,'valueFrom')) {
      check(!leaf && typeof b.valueFrom === 'string' &&
        /^\$\(tf_(?:(?:csv|csv_word|word|words|paths)_v1\(self\)|word_v1\(self\.path\))\)$/.test(b.valueFrom),p+'/valueFrom')
    }
  }
  if (own(x,'taffish:inputRole')) {
    const role = x['taffish:inputRole']
    one(role,'input-path output-path value input-path-or-stdin directory-path',p+'/taffish:inputRole')
    if (role === 'output-path') check(!t.array && t.kind === 'string',p)
  }
  if (own(x,'taffish:cli')) {
    const cli = x['taffish:cli']
    shape(cli,'origin long? short? aliases?',p+'/taffish:cli')
    one(cli.origin,'local shared automatic',p+'/origin')
    for (const k of ['long','short']) if (own(cli,k)) check(text(cli[k]),p+'/'+k)
    if (own(cli,'aliases')) unique(cli.aliases,p+'/aliases')
  }
  if (own(x,'taffish:choices')) {
    const choices = list(x['taffish:choices'],p)
    check(t.kind === 'enum',p)
    unique(choices.map(c=>c?.symbol),p+'/symbol',s=>t.symbols.includes(s))
    const seen = new Map()
    for (const c of choices) {
      shape(c,'symbol doc? aliases?',p+'/taffish:choices')
      check(own(c,'doc') || own(c,'aliases'),p)
      if (own(c,'aliases')) for (const a of unique(c.aliases,p+'/aliases')) {
        if (seen.has(a)) {
          const symbols = [seen.get(a),c.symbol]
          throw Object.assign(new Error('Conflicting choice aliases: '+p), {
            code:'descriptor_error',path:p+'/aliases',conflict:{alias:a,symbols}
          })
        }
        seen.set(a,c.symbol)
      }
    }
  }
}

function relative(path,p) {
  check(text(path) && !/^(?:[a-z]+:|[/\\])|\$[({]|(?:^|[/\\])\.\.(?:$|[/\\])/i.test(path),p)
}

function outputs(e,types,p) {
  for (const x of e.outputs) {
    const path = p+'/outputs/'+x.id
    shape(x,'id type label doc outputBinding format? secondaryFiles?',path)
    shape(x.outputBinding,'glob',path+'/outputBinding')
    const t = type(x.type,path)
    one(t.kind,'File Directory',path)
    files(x,t,path)
    const glob = x.outputBinding.glob
    if (Array.isArray(glob)) list(glob,path).forEach(g=>relative(g,path))
    else {
      const m = typeof glob === 'string' && glob.match(/^\$\(inputs\.([a-zA-Z_]\w*)(?:\.(basename|nameroot|nameext))?\)$/)
      if (!m) relative(glob,path)
      else {
        const input = types.get(refKey({input:m[1]}))
        check(input && !input.nullable && (m[2] ? input.kind === 'File' && !input.array : input.kind === 'string'),path)
      }
    }
  }
  for (const k of ['stdout','stderr']) if (own(e,k)) relative(e[k],p+'/'+k)
  if (own(e,'stdout')) check(e.stdout !== e.stderr,p+'/stderr')
  if (own(e,'stdin')) {
    const m = typeof e.stdin === 'string' && e.stdin.match(/^\$\(inputs\.([a-zA-Z_]\w*)\.path\)$/)
    const t = m && types.get(refKey({input:m[1]}))
    check(t && t.kind === 'File' && !t.array && !t.nullable,p+'/stdin')
  }
}

function validateUse(s,e,types,results,p) {
  one(s.level,'basic additional',p+'/level')
  one(s.kind,'analysis query generation interactive service preview',p+'/kind')
  one(s.inputScope,'open closed',p+'/inputScope')
  const scope = refs(s.inputs,p+'/inputs',types,true)
  for (const r of s.inputs) if (r.segments?.length) check(scope.has(refKey({input:r.input})),p+'/inputs/'+r.input)
  if (s.inputScope === 'closed') for (const input of e.inputs) {
    const k = refKey({input:input.id}), t = types.get(k)
    check(scope.has(k) || t.nullable || own(input,'default'),p+'/inputs/'+k)
    if (scope.has(k) && t.kind === 'record' && !t.array) for (const f of t.fields) {
      const child = refKey({input:input.id,segments:[f.name]})
      check(scope.has(child) || types.get(child).nullable,p+'/inputs/'+child)
    }
  }
  const common = refs(s.common,p+'/common',types,true)
  for (const k of common) check(scope.has(k),p+'/common/'+k)
  unique(s.results,p+'/results',k=>results.has(k),true)
  shape(s.context,'stdin doc?',p+'/context')
  const stdin = s.context.stdin
  one(stdin,'unused optional required',p+'/context/stdin')
  check(stdin === 'unused' ? !e.stdin : text(s.context.doc),p+'/context')
  if (own(s,'interaction')) {
    shape(s.interaction,'requires doc',p+'/interaction')
    unique(s.interaction.requires,p+'/requires',k=>['desktop','terminal','browser','service'].includes(k),true)
  }
  function values(items,path,mode) {
    const seen = new Set()
    for (const x of list(items,path,mode !== 'suggestion')) {
      shape(x, mode === 'suggestion' ? 'ref value doc' : 'ref value', path)
      const k = ref(x.ref,path,types)
      check(!seen.has(k) && !x.ref.segments?.length && scope.has(k),path+'/'+k)
      seen.add(k)
      const t = types.get(k)
      if (mode === 'suggestion') check(!['File','Directory'].includes(t.kind),path)
      const leaf = n => scope.has(refKey({input:x.ref.input,segments:[n]}))
      literal(t,x.value,path+'/'+k,mode,leaf)
    }
    if (mode === 'complete') for (const input of e.inputs) {
      const k = refKey({input:input.id})
      check(seen.has(k) || types.get(k).nullable || own(input,'default'),path+'/'+k)
    }
  }
  if (own(s,'suggestions')) values(s.suggestions,p+'/suggestions','suggestion')
  if (own(s,'examples')) keyed(s.examples,p+'/examples','doc completeness context values')
  if (s.level === 'basic') check(s.examples?.some(x=>x.completeness === 'complete'),p+'/examples')
  for (const x of s.examples ?? []) {
    const path = p+'/examples/'+x.key
    one(x.completeness,'partial complete',path)
    shape(x.context,'stdin',path+'/context')
    const stream = x.context.stdin
    shape(stream,'provided sourceHint?',path+'/stdin')
    check(typeof stream.provided === 'boolean' && stream.provided === own(stream,'sourceHint'),path+'/stdin')
    if (x.completeness === 'complete') check(stream.provided ?
      !e.stdin && stdin !== 'unused' : !!e.stdin || stdin !== 'required',path+'/provided')
    values(x.values,path+'/values',x.completeness)
  }
}

function validateProcess(e, app, evidence, p) {
  check(e.class === 'CommandLineTool',p+'/class')
  check(list(e.baseCommand,p+'/baseCommand').every(text) && e.baseCommand[0] === app.command,p+'/baseCommand')
  const inputs = list(e.inputs,p+'/inputs',true)
  const ports = list(e.outputs,p+'/outputs',true)
  unique([...inputs,...ports].map(i=>i?.id),p+'/id',name,true)
  for (const x of inputs) parameter(x,p+'/inputs/'+x.id)
  const types = inputTypes(e)
  outputs(e,types,p)
  if (inputs.some(i=>i.inputBinding?.valueFrom)) {
    const path = p+'/requirements'
    check(list(e.requirements,path).length === 1,path)
    const r = e.requirements[0]
    shape(r,'class expressionLib',path)
    check(r.class === 'InlineJavascriptRequirement' && list(r.expressionLib,path).length === 1 &&
      r.expressionLib[0] === fixedLibrary,path)
  } else check(!own(e,'requirements'),p+'/requirements')
  if (own(e,'taffish:streams')) {
    const streams = e['taffish:streams']
    shape(streams,'stdin? stdout? stderr?',p+'/streams')
    for (const [key,stream] of Object.entries(streams)) {
      shape(stream,'role doc formatHint?',p+'/streams/'+key)
      one(stream.role,'data diagnostic mixed unknown',p+'/streams/'+key+'/role')
    }
  }
  const verify = (item,path) => unique(item.evidence,path+'/evidence',key=>evidence.has(key))
  if (own(e,'taffish:verification')) for (const v of list(e['taffish:verification'],p+'/verification')) {
    shape(v,'kind result scope evidence date',p+'/verification')
    one(v.kind,'execution documentation',p+'/verification')
    one(v.result,'pass fail inconclusive',p+'/verification')
    check(list(v.scope,p).every(text) && text(v.date) && /^\d{4}-\d{2}-\d{2}$/.test(v.date),p+'/verification')
    verify(v,p+'/verification')
  }

  const f = e['taffish:form']
  shape(f,'entry aliases? groups? rules? scenarios results effects? slots?',p+'/form')
  shape(f.entry,'origin dispatch',p+'/entry')
  one(f.entry.origin,'upstream taffish-wrapper taffish-native',p+'/entry/origin')
  one(f.entry.dispatch,'host program flow',p+'/entry/dispatch')
  if (own(f,'aliases')) unique(f.aliases,p+'/aliases')
  if (own(f,'groups')) {
    keyed(f.groups,p+'/groups','label doc? inputs')
    const grouped = new Set()
    for (const g of f.groups) for (const key of refs(g.inputs,p+'/groups/'+g.key,types)) {
      check(!grouped.has(key),p+'/groups/'+g.key+'/'+key)
      grouped.add(key)
    }
  }
  function rules(owner,path) {
    if (!own(owner,'rules')) return
    keyed(owner.rules,path+'/rules','severity when? assert doc evidence')
    for (const r of owner.rules) {
      const loc = path+'/rules/'+r.key
      verify(r,loc)
      one(r.severity,'error warning',loc+'/severity')
      if (own(r,'when')) predicate(r.when,types,loc+'/when')
      predicate(r.assert,types,loc+'/assert')
    }
  }
  rules(f,p)
  const results = keyed(f.results,p+'/results','label doc kind quantity evidence when? output? pathFrom?',true)
  const uses = keyed(f.scenarios,p+'/scenarios','label doc level kind context interaction? inputScope inputs common rules? suggestions? examples? results evidence')
  check(f.scenarios.some(s=>s.level === 'basic'),p+'/scenarios')
  for (const s of f.scenarios) {
    const loc = p+'/scenarios/'+s.key
    verify(s,loc)
    rules(s,loc)
    validateUse(s,e,types,results,loc)
  }
  const collected = new Set()
  for (const r of f.results) {
    const loc = p+'/results/'+r.key
    verify(r,loc)
    one(r.kind,'file directory stdout stderr',loc+'/kind')
    one(r.quantity,'one zero-or-one one-or-more zero-or-more unknown',loc+'/quantity')
    const stream = ['stdout','stderr'].includes(r.kind)
    if (stream) check(r.quantity === 'one',loc+'/quantity')
    if (own(r,'when')) predicate(r.when,types,loc+'/when',true)
    if (own(r,'pathFrom')) {
      const t = types.get(ref(r.pathFrom,loc+'/pathFrom',types))
      check(!stream && !own(r,'output') && t.kind === 'string' && !t.array,loc+'/pathFrom')
    }
    if (own(r,'output')) {
      const port = ports.find(x=>x.id === r.output)
      check(port && !collected.has(r.output),loc+'/output')
      collected.add(r.output)
      const t = type(port.type,loc)
      if (stream) check(!t.array && !t.nullable && t.kind === 'File' && port.outputBinding.glob === e[r.kind],loc+'/output')
      else check(t.kind.toLowerCase() === r.kind,loc+'/output')
    }
  }
  if (own(f,'effects')) keyed(f.effects,p+'/effects','kind doc evidence target? when?')
  for (const effect of f.effects ?? []) {
    const loc = p+'/effects/'+effect.key
    verify(effect,loc)
    one(effect.kind,'create overwrite modify delete',loc+'/kind')
    if (own(effect,'when')) predicate(effect.when,types,loc+'/when',true)
    if (own(effect,'target')) {
      const t = types.get(ref(effect.target,loc+'/target',types))
      check(!t.array && ['File','Directory','string'].includes(t.kind),loc+'/target')
    }
  }
  const slots = own(f,'slots') ? keyed(f.slots,p+'/slots','marker uses doc evidence target? provided?') : new Set()
  const occupied = new Set()
  for (const slot of f.slots ?? []) {
    const loc = p+'/slots/'+slot.key
    check(f.entry.dispatch === 'flow' && text(slot.marker) && /^@[^@:\s]+:$/.test(slot.marker),loc+'/marker')
    verify(slot,loc)
    if (own(slot,'target')) appIdentity(slot.target,loc+'/target',true)
    if (own(slot,'provided')) {
      check(own(slot,'target'),loc+'/target')
      refs(slot.provided,loc+'/provided')
    }
    for (const u of unique(slot.uses,loc+'/uses',k=>uses.has(k))) {
      const key = slot.marker+u
      check(!occupied.has(key),loc+'/uses')
      occupied.add(key)
    }
  }

  const c = e['taffish:coverage']
  shape(c,dimensions+' basis gaps?',p+'/coverage')
  if (own(c,'gaps')) keyed(c.gaps,p+'/gaps','area impact doc when? uses? refs? results? slots?')
  const gaps = c.gaps ?? []
  for (const dim of dimensions.split(' ')) {
    one(c[dim],coverage,p+'/coverage/'+dim)
    check((c[dim] !== 'complete') === gaps.some(g=>g.area === dim),p+'/coverage/'+dim)
  }
  const open = new Set(f.scenarios.filter(s=>s.inputScope === 'open').map(s=>s.key))
  for (const g of gaps) {
    const loc = p+'/gaps/'+g.key
    one(g.area,dimensions+' scope',loc+'/area')
    one(g.impact,'review prediction binding collection',loc+'/impact')
    if (own(g,'when')) predicate(g.when,types,loc+'/when')
    if (own(g,'refs')) refs(g.refs,loc+'/refs',types)
    for (const [key,keys] of Object.entries({uses,slots,results})) if (own(g,key)) {
      unique(g[key],loc+'/'+key,k=>keys.has(k))
    }
    if (g.area === 'scope') check(g.impact === 'review' && g.uses?.every(k=>open.has(k)) &&
      !['when','slots','refs','results'].some(k=>own(g,k)),loc+'/scope')
    if (g.area === 'effects') check(g.impact === 'review' && !own(g,'results'),loc+'/effects')
  }
  for (const key of open) check(gaps.some(g=>g.area === 'scope' && g.uses.includes(key)),p+'/scope/'+key)
  for (const slot of f.slots ?? []) if (!slot.target) {
    check(gaps.some(g=>g.impact === 'review' && g.slots?.includes(slot.key)),p+'/slots/'+slot.key)
  }
}

export function model(doc) {
  check(record(doc),'root')
  check(doc['taffish:profile'] === 'help-v1','taffish:profile','unsupported_profile')
  check(doc['taffish:status'] !== 'template','taffish:status','unsupported_status')
  const graph = own(doc,'$graph')
  shape(doc,root+' '+(graph ? '$graph' : processKeys),'root')
  check(doc.cwlVersion === 'v1.2','cwlVersion')
  shape(doc.$namespaces,'taffish','$namespaces')
  check(doc.$namespaces.taffish === 'https://taffish.com/ns/cwl#','$namespaces/taffish')
  check(doc['taffish:status'] === 'ready','taffish:status')
  check(doc['taffish:baseLanguage'] === 'en','taffish:baseLanguage')
  const app = doc['taffish:app']
  appIdentity(app,'taffish:app')
  const revision = doc['taffish:revision']
  check(Number.isSafeInteger(revision) && revision > 0,'taffish:revision')
  one(doc['taffish:entryCoverage'],coverage,'taffish:entryCoverage')
  check(text(doc['taffish:entryBasis']),'taffish:entryBasis')
  const evidence = keyed(doc['taffish:evidence'],'taffish:evidence','doc')
  const entries = graph ? list(doc.$graph,'$graph') : [doc]
  unique(entries.map(e=>e?.id),'entries',fragment)
  const index = new Map(entries.map(e=>[e.id,e]))
  if (entries.length === 1) check(index.has('#main'),'#main')
  const navigation = own(doc,'taffish:navigation') ? doc['taffish:navigation'] : []
  if (own(doc,'taffish:navigation')) keyed(navigation,'taffish:navigation','label targets')
  const grouped = new Set()
  for (const group of navigation) {
    unique(group.targets,'taffish:navigation/'+group.key,k=>index.has(k))
    group.targets.forEach(k=>grouped.add(k))
  }
  for (const e of entries) {
    if (graph) shape(e,processKeys,e.id)
    validateProcess(e,app,evidence,e.id)
  }
  const lookup = id => index.get(id) ?? null
  return {doc, app, revision, entries, navigation, main:lookup('#main'), lookup,
    ungrouped:entries.filter(e=>!grouped.has(e.id))}
}

// Sources are selected and digested by the caller. The target cannot silently
// switch to another version/revision or supply a command for the parent.
export function resolveSlot(slot, sources, chain = []) {
  const target = slot.target
  const result = {declared:!!target, matched:false, resolved:false, entry:null,
    revision:null, sha256:null, chain:[...chain], reason:null}
  const fail = reason => ({...result, reason})
  if (!target) return fail('target_not_declared')
  const keys = [...identity,'entry']
  result.chain.push(target)
  const matches = sources.filter(s=>identity.every(k=>s.model.app[k] === target[k]) && s.model.lookup(target.entry))
  if (!matches.length) return fail('exact_target_unavailable')
  result.matched = true
  if (matches.length !== 1) return fail('ambiguous_source')
  if (chain.some(x=>keys.every(k=>x[k] === target[k]))) return fail('cycle')
  const {model:child,sha256} = matches[0]
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) return fail('missing_digest')
  const entry = child.lookup(target.entry)
  const types = inputTypes(entry)
  if (slot.provided?.some(r=>!types.has(refKey(r)))) return fail('unknown_provided_ref')
  return {...result,resolved:true,entry,revision:child.revision,sha256}
}

// The wire object includes all metadata and text escaping. This primitive
// knows only character offsets; cursor validation belongs to the owning view.
export function pageSegment(query, text, budget, start) {
  check(record(query) && typeof text === 'string' && Number.isSafeInteger(budget) && budget > 0,'page','invalid_query')
  const utf8 = new TextEncoder()
  const total = text.length
  check(Number.isSafeInteger(start) && start >= 0 && start <= total &&
    !/[\uDC00-\uDFFF]/.test(text.charAt(start)), 'offset', 'invalid_query')
  const token = globalThis.crypto.randomUUID()
  const page = end => ({query,start,end,total,complete:end === total,
    text:text.slice(start,end),next:end === total ? null : token})
  const fits = end => utf8.encode(stringify(page(end))).byteLength <= budget
  let high = Math.min(total,start + budget)
  let end = start
  if (high === total && fits(total)) return page(total)
  // Each JS code unit needs at least one byte. Probe only this bounded
  // window, keeping the UTF-16 offsets at scalar boundaries.
  while (end < high) {
    const mid = Math.ceil((end + high)/2)
    if (fits(mid)) end = mid
    else high = mid - 1
  }
  if (/[\uD800-\uDBFF]/.test(text.charAt(end-1))) end--
  check(end > start,'page','page_budget_exceeded')
  return page(end)
}

// A reader instance is bound to one query (identity, object path and view
// scope; for dynamic views include a unique snapshot ID). Discard it when
// editing or switching views. A single-use cursor never carries input data.
export function pager(query, text, budget = 16384) {
  check(record(query) && typeof text === 'string' && Number.isSafeInteger(budget) && budget > 0,'page','invalid_query')
  // "previous" is an editing link, not a snapshot input; do not drop a
  // similarly named user value nested under inputs.
  const current = () => {
    const {previous,...view} = query
    return stringify(view)
  }
  const anchor = current()
  let start = 0, expected = null, done = false
  return function next(cursor = null) {
    check(!done && current() === anchor && cursor === expected,'cursor','stale_cursor')
    const output = pageSegment(parseJSON(anchor),text,budget,start)
    start = output.end
    expected = output.next
    done = output.complete
    return output
  }
}
