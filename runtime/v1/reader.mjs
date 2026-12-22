// Read-only help surface. No external reader, launcher, resource or execution.
// Session state contains data, not callbacks. Each branch receives its own
// active-source selection, machine values, and (when present) a page prefix.
import {model, resolveSlot, pageSegment} from './model.mjs'
import {parseJSON, stringify, numberText, typeInfo} from './binding.mjs'

const own = Object.hasOwn
const encoder = new TextEncoder()
const bytes = s => encoder.encode(s).length
const copy = value => parseJSON(stringify(value))
const nonempty = s => typeof s === 'string' && s.trim() !== ''
const maxSource = 32 << 20

async function digest(s) {
  const hash = await crypto.subtle.digest('SHA-256',encoder.encode(s))
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

// A different property order is not a different snapshot. Numeric lexemes,
// explicit nulls, list ordering and names with literal dots must survive.
function canonical(v) {
  if (v === null || typeof v !== 'object' || numberText(v) !== null) return stringify(v)
  if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']'
  return '{'+Object.keys(v).sort().map(k=>stringify(k)+':'+canonical(v[k])).join(',')+'}'
}

function lookupAlias(m, entry, name) {
  const matches = []
  if (!nonempty(name)) throw new TypeError('Expected a nonempty spelling')
  function visit(x,ref) {
    const cli = x['taffish:cli']
    if (cli && [cli.short,cli.long,...(cli.aliases ?? [])].includes(name)) matches.push({ref})
    for (const c of x['taffish:choices'] ?? []) {
      if (c.aliases?.includes(name)) matches.push({ref,symbol:c.symbol})
    }
    const t = typeInfo(x.type)
    if (t.kind === 'record' && !t.array) {
      for (const f of t.fields) visit(f,{...ref,segments:[f.name]})
    }
  }
  if (entry) for (const input of entry.inputs) visit(input,{input:input.id})
  else for (const e of m.entries) {
    if (e['taffish:form'].aliases?.includes(name)) matches.push({entry:e.id})
  }
  return {name,matches,resolved:matches.length === 1 ? matches[0] : null}
}

function audit(m,entry,ctx,trace) {
  const root = m.doc['taffish:evidence']
  const effects = entry['taffish:form'].effects ?? []
  trace.evidence = {
    version:m.app.version, keys:root.map(item=>item.key),
    effects:effects.map(({key,evidence})=>({key,evidence})),
    coverage:entry['taffish:coverage'].effects
  }
  // The model has already validated every root key and local reference.
  // No English prose parsing; only supplied evidence identities can extend
  // or contradict what this version declares. Other dimensions stay separate.
  const issues = trace.evidenceIssues
  if (own(ctx,'evidenceVersion') && ctx.evidenceVersion !== m.app.version) {
    issues.push({code:'different_version',version:ctx.evidenceVersion})
  }
  if (own(ctx,'effectEvidence') && !effects.some(e=>e.evidence.includes(ctx.effectEvidence))) {
    issues.push({code:'unverified_effect',evidence:ctx.effectEvidence})
  }
  if (trace.evidence.coverage !== 'complete') {
    issues.push({code:'incomplete_effects',gaps:entry['taffish:coverage'].gaps.filter(g=>g.area === 'effects')})
  }
  return {acceptAsComplete:issues.length === 0}
}

// A translation is a separate display resource, never part of the parsed
// descriptor. Render only one addressed English field at a time.
export function translatedField(address,english,resources) {
  const match = resources.filter(r=>
    r.sha256 === address.sha256 && r.entry === address.entry &&
    r.field === address.field && r.language === address.language &&
    stringify(r.path) === stringify(address.path) &&
    (nonempty(r.text) || r.virtual === true))
  const item = match.length === 1 && address.language !== 'en' ? match[0] : null
  return {address,english,display:item ? item.language : 'en',
    translated:item?.text ?? null,virtual:item?.virtual === true}
}

function localize(m,entry,use,ctx,sha256) {
  const path = use ? ['taffish:form','scenarios',use.key] : []
  const address = {sha256,entry:entry.id,path,field:'doc',language:ctx.language ?? 'en'}
  const resources = [...(ctx.translations ?? [])]
  // The virtual environment supplies availability, not translated prose.
  // A previous revision is deliberately *not* assigned today's digest.
  if (ctx.translation === 'current' || ctx.translation === 'stale') {
    const current = ctx.translation === 'current'
    resources.push({...address,virtual:true,revision:current ? m.revision : m.revision-1,
      sha256:current ? sha256 : null})
  }
  return translatedField(address,(use ?? entry).doc,resources)
}

const sourceFor = (catalog,id) => catalog instanceof Map ? catalog.get(id)
  : catalog && own(catalog,id) ? catalog[id] : null

async function slotHelp(m,entry,use,ctx,catalog,trace) {
  const slot = entry['taffish:form'].slots?.find(s=>s.key === ctx.slot && s.uses.includes(use.key))
  if (!slot) throw new RangeError('No such slot for this use')
  const sources = []
  trace.catalog = []
  for (const selector of ctx.catalog ?? []) {
    const match = /^([^@#]+)(?:@([^#@]+))?$/.exec(selector)
    const source = match && sourceFor(catalog,match[1])
    const observation = {selector,accepted:false}
    trace.catalog.push(observation)
    if (!source || !nonempty(source.text) || bytes(source.text) > maxSource) {
      observation.reason = 'unavailable'
      continue
    }
    const sha256 = await digest(source.text)
    if (sha256 !== source.sha256) {
      observation.reason = 'digest_mismatch'
      continue
    }
    let child
    try { child = model(parseJSON(source.text)) }
    catch (e) {
      if (!e.code && !(e instanceof SyntaxError)) throw e
      observation.reason = e.code ?? 'invalid_json'
      continue
    }
    if (match[2] && match[2] !== child.app.version) {
      observation.reason = 'version_not_in_source'
      continue
    }
    Object.assign(observation,{accepted:true,sha256,app:child.app,revision:child.revision})
    sources.push({model:child,sha256})
  }
  const chain = [{...m.app,entry:entry.id}]
  for (const v of ctx.visited ?? []) {
    const match = /^([^#@]+)(?:@([^#@]+))?(#.+)$/.exec(v)
    if (!match) throw new TypeError('Malformed visit')
    const [,appName,version = slot.target?.version,fragment] = match
    // Expand compact visit names using the actual catalogue identity only.
    const found = sources.filter(s=>s.model.app.appName === appName &&
      s.model.app.version === version && s.model.lookup(fragment))
    if (found.length === 1) chain.push({...found[0].model.app,entry:fragment})
    else chain.push({appName,version:version ?? null,entry:fragment})
  }
  const {entry:child,...resolution} = resolveSlot(slot,sources,chain)
  trace.slot = {key:slot.key,marker:slot.marker,target:slot.target ?? null,
    provided:slot.provided ?? [],...resolution}
  // No slot in v1 confers override authority. Only a separate verification
  // path could grant it; looking up help does not touch the parent controls.
  trace.overrideChecks = []
  trace.help = child && {id:child.id,label:child.label,doc:child.doc,inputs:child.inputs}
  return {slot:slot.key,target:slot.target?.entry ?? null,provided:trace.slot.provided.map(r=>r.input),
    helpResolved:resolution.resolved,overrideProven:trace.overrideChecks.some(item=>item.verified),
    cycle:resolution.reason === 'cycle',stop:!resolution.resolved}
}

function selectReview(m,ctx,sha256,state,trace) {
  const review = ctx.review
  const source = ctx.source
  const approved = !!(nonempty(source) && nonempty(review?.identity) && review.status === 'approved')
  const candidate = {app:m.app,revision:m.revision,sha256,source:source ?? null,review:review ?? null}
  if (approved) state.active = copy(candidate)
  else if (own(ctx,'review') && source && state.active?.source === source &&
           state.active.sha256 === sha256) {
    // A new review of this exact source supersedes its prior approval;
    // another source cannot revoke it even for byte-identical content.
    state.active = null
  }
  Object.assign(trace,{candidate,active:state.active,adopted:approved})
  return {canAdopt:approved,review:review?.status ?? null,replaceActive:approved}
}

function preparedFrame(ctx) {
  const frame = copy(ctx.frame)
  if (own(ctx,'fillBytes')) {
    const padding = ctx.fillBytes - bytes(stringify(frame))
    if (typeof frame.text !== 'string' || !Number.isSafeInteger(ctx.fillBytes) ||
        padding < 0 || ctx.fillBytes > maxSource) throw new RangeError('Invalid frame size')
    frame.text += 'z'.repeat(padding)
  }
  return stringify(frame)
}

// Keep only outstanding view identifiers and offsets, never the caller's
// drafts or document bodies. A branch may fork the same immutable predecessor.
// After eviction or a page reload, a new first page is required.
const pending = new Map()
const cursorLimit = 256

async function pages(request,previous,cursor,text,sha256,state,trace) {
  const {entry,use,values,action} = request
  const {page,cursorFrom,...context} = request.context
  const framed = own(context,'frame')
  const body = framed ? preparedFrame(context) : text
  const snapshot = await digest(canonical({document:request.document ?? null,sha256,
    active:state.active,entry,use,values,context,frame:framed ? await digest(body) : null}))
  const budget = context.budget ?? 16384
  if (!Number.isSafeInteger(budget) || budget < 1) throw new RangeError('Invalid page budget')
  const resume = action === 'resume'
  Object.assign(trace,{snapshot,frames:[],merged:false,fullRead:false})
  if (resume) {
    const issued = pending.get(cursor)
    trace.snapshotMatch = previous?.snapshot === snapshot &&
      canonical(previous.values ?? null) === canonical(values)
    trace.chainMatch = !!issued && cursor === previous?.cursor &&
      issued.snapshot === previous.snapshot && issued.chain === previous.chain &&
      issued.page === previous.page && page === issued.page + 1 &&
      issued.end === previous.end && previous.content === body.slice(0,issued.end)
    if (!trace.snapshotMatch || !trace.chainMatch) {
      trace.reason = !trace.snapshotMatch ? 'changed_snapshot' : 'stale_cursor'
      return {complete:false,continuation:false,cursorIssued:false,mergePage:false}
    }
  } else if (page !== undefined && page !== 1) throw new RangeError('Expected first page')
  const onePage = page !== undefined || context.read === 'first'
  const chain = resume ? previous.chain : crypto.randomUUID()
  const query = {sha256,snapshot,chain,entry,use,path:framed ? 'frame' : 'raw'}
  // Preframed objects already include metadata. Test the original compact
  // frame before falling back to a sequence of bounded wire segments.
  const size = bytes(body)
  if (framed && size <= budget && !resume) {
    state.content = body
    state.cursor = null
    trace.frames.push({bytes:size,start:0,end:body.length,complete:true,next:null})
  } else {
    state.content = resume ? previous.content : ''
    do {
      const next = pageSegment(query,body,budget,state.content.length)
      const wire = stringify(next)
      const part = parseJSON(wire)
      state.content += part.text
      state.cursor = part.next
      trace.frames.push({bytes:bytes(wire),start:part.start,end:part.end,
        complete:part.complete,next:part.next})
    } while (state.cursor && !onePage)
  }
  Object.assign(state,{page:(resume ? previous.page : 0) + trace.frames.length,
    snapshot,chain,end:state.content.length})
  if (state.cursor) {
    if (pending.size >= cursorLimit) pending.delete(pending.keys().next().value)
    pending.set(state.cursor,{snapshot,chain,page:state.page,end:state.end})
  }
  trace.merged = resume && trace.frames.length > 0
  trace.fullRead = !state.cursor && state.end === body.length
  trace.byteMatch = state.content === body.slice(0,state.end)
  trace.total = body.length
  trace.budget = budget
  trace.query = query
  const facts = {bytes:size,split:state.page > 1 || !!state.cursor,
    complete:trace.fullRead,continuation:!!state.cursor,cursorIssued:!!state.cursor,mergePage:trace.merged}
  if (trace.fullRead) {
    facts.reassembledHash = await digest(state.content)
    trace.byteMatch = trace.byteMatch && facts.reassembledHash === (framed ? await digest(body) : sha256)
  }
  return facts
}

export async function read({doc,text,sha256,catalog,request,previous = null,cursor = null}) {
  if (typeof text !== 'string' || !text.length || bytes(text) > maxSource) {
    throw new RangeError('Invalid source size')
  }
  const {context:ctx,action,values} = request
  const before = stringify(values)
  const state = {active:copy(previous?.active ?? null),values:parseJSON(before),cursor:null}
  const actual = await digest(text)
  const hashMatch = sha256 === actual && (!own(ctx,'declaredHash') || ctx.declaredHash === actual)
  const facts = {hashMatch,descriptorAccepted:false,canAdopt:false,replaceActive:false}
  const trace = {actual,declared:ctx.declaredHash ?? sha256,active:state.active,adopted:false,
    selectedEntry:null,forwarded:[],automaticConclusions:[],resourceMappings:[],collections:[],
    evidenceIssues:[],descriptorError:null}
  function finish() {
    trace.machineValuesUnchanged = before === stringify(values) && before === stringify(state.values)
    if (own(ctx,'slot')) facts.parentUnchanged = trace.machineValuesUnchanged && trace.forwarded.length === 0
    if (own(facts,'display')) trace.display = facts.display
    return {facts,trace,state}
  }
  if (!hashMatch) {
    trace.reason = 'digest_mismatch'
    return finish()
  }
  let m
  try {
    const original = parseJSON(text)
    if (doc !== undefined && stringify(original) !== stringify(doc)) {
      throw new TypeError('Document does not represent the supplied source')
    }
    m = model(original)
  } catch (e) {
    if (e.code !== 'descriptor_error') throw e
    trace.descriptorError = {code:e.code,path:e.path}
    if (action === 'audit') {
      trace.evidenceIssues.push(trace.descriptorError)
      facts.acceptAsComplete = false
    }
    if (action === 'localize') facts.display = 'reject'
    if (action === 'lookup' && e.conflict && e.conflict.alias === ctx.alias) {
      trace.alias = {name:ctx.alias,matches:e.conflict.symbols.map(symbol=>({symbol})),resolved:null}
      facts.aliasEnabled = false
    }
    return finish()
  }
  const entry = request.entry ? m.lookup(request.entry) : action === 'resolve' ? m.main : null
  if (request.entry && !entry) throw new RangeError('Unknown entry')
  const use = entry?.['taffish:form'].scenarios.find(s=>s.key === request.use)
  if (request.use && !use) throw new RangeError('Unknown use')
  trace.selectedEntry = entry?.id ?? null
  trace.identity = {app:m.app,revision:m.revision,sha256,entry:trace.selectedEntry,use:use?.key ?? null}
  Object.assign(facts,{descriptorAccepted:true,appName:m.app.appName,revision:m.revision})
  switch (action) {
    case 'navigate':
    case 'resolve': {
      const groups = own(ctx,'group') ? m.navigation.filter(g=>g.key === ctx.group) : m.navigation
      const targets = groups.flatMap(g=>g.targets)
      if (!own(ctx,'group')) targets.push(...m.ungrouped.map(e=>e.id))
      trace.groups = groups
      trace.ungrouped = m.ungrouped.map(e=>e.id)
      Object.assign(facts,{targets,words:null,explicitEntryRequired:!entry && !m.main})
      break
    }
    case 'lookup':
      if (own(ctx,'alias')) {
        trace.alias = lookupAlias(m,entry,ctx.alias)
        facts.aliasEnabled = !!trace.alias.resolved
      } else {
        Object.assign(facts,await slotHelp(m,entry,use,ctx,catalog,trace))
      }
      break
    case 'inspect':
    case 'localize':
      Object.assign(facts,selectReview(m,ctx,sha256,state,trace))
      trace.streams = entry?.['taffish:streams'] ?? null
      facts.formatHint = trace.streams?.stdout?.formatHint ?? null
      if (action === 'localize') {
        trace.translation = localize(m,entry,use,ctx,sha256)
        facts.display = trace.translation.display
      }
      break
    case 'audit':
      Object.assign(facts,audit(m,entry,ctx,trace))
      break
    case 'page':
    case 'resume':
      Object.assign(facts,await pages(request,previous,cursor,text,sha256,state,trace))
      break
    default: throw new TypeError('Unknown read operation')
  }
  return finish()
}
