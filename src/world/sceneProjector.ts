import type { ExecutionGraph, GraphEdge, GraphIO } from '../contracts/executionGraph'
import { arrayElementSlotId, referenceIdForSlot, type RuntimeClass, type RuntimeFrame, type RuntimeObject, type RuntimeSlot, type RuntimeState, type SourceLocation, type TraceDocument, type TraceEvent } from '../contracts/runtime'
import type { RecordingStatus } from '../instrumentation/contracts'
import type { Evidence, LayoutState, SceneArray, SceneCollection, SceneClass, SceneEntity, SceneExceptionPath, SceneFrame, SceneIo, SceneModel, SceneObject, SceneReference, SceneReturnFlow, SceneRow, WorldAnchor } from '../contracts/world'
import { createReductionEngine } from '../runtime/engine'
import { freezeValue, persistentAppend, persistentPut, persistentRecord } from '../runtime/storage'
import { runtimeValuesEqual } from '../runtime/valueValidation'
import { displayType } from './displayType'
import { collectionSummary } from './collectionSummary'
import { frameStatus } from './frameStatus'
import { frameTitle } from './frameTitle'
import { consoleIoSummaries, graphIoSummaries } from './ioSummary'
import { stringValueText, valueText,hasRecordedValuePort } from './valueText'
import {createRecordedReferenceBindings} from './recordedReferenceBindings'
import {acceptedEventIndex} from './acceptedEventIndex'
import {recordedReturnDestination} from './returnEvidence'
import {currentStorage} from './currentStorage'
import {observedExceptionEvent} from './forensicPresentation'

export interface ProjectionContext {
  sessionEnded: boolean
  pausedAtLiveHead: boolean
  /** Accepted, completely normalized semantic prefix, not lastRecordedSeq. */
  liveHead: number
  recording: RecordingStatus
}
export interface SceneProjector {
  advance(state: RuntimeState, layout: LayoutState, events: readonly TraceEvent[], from: number, to: number, context: ProjectionContext): SceneModel
  project(state: RuntimeState, layout: LayoutState, context: ProjectionContext): SceneModel
}

// Admission/local ordering need the first assignment/write. Retain every
// observation ordinal for exact seek evidence; keep singletons inline and
// allocate a list only when observations repeat.
type OrdinalHistory = number | number[] | undefined
interface SlotChanges { introduced: number; firstAssignment: number; observations: OrdinalHistory; firstWrite: number }
// Most slots have one captured observation. Encode its ordinal and the two
// first-evidence flags inline until a later event needs a separate history.
type SlotHistory = number | SlotChanges
const initialSlot = (seq: number, written: boolean, assigned: boolean) => seq * 4 + Number(written) + 2 * Number(assigned)
const slotIntroduced = (history: SlotHistory | undefined) => typeof history === 'number' ? Math.floor(history / 4) : history?.introduced
const firstSlotWrite = (history: SlotHistory | undefined) => typeof history === 'number' ? (history % 2 ? Math.floor(history / 4) : Infinity) : history?.firstWrite ?? Infinity
const firstSlotAssignment = (history: SlotHistory | undefined) => typeof history === 'number' ? (history % 4 >= 2 ? Math.floor(history / 4) : Infinity) : history?.firstAssignment ?? Infinity
interface OwnerHistory { introduced: number; changes: OrdinalHistory; sources: OrdinalHistory; slots?: Map<string, SlotHistory>; invocationNumber: number }
type DependencyTargets = string | ReadonlySet<string>
const dependencyValues = (value: DependencyTargets | undefined): Iterable<string> => typeof value === 'string' ? [value] : value ?? []
const hasDependency = (value: DependencyTargets | undefined, id: string): boolean => typeof value === 'string' ? value === id : value?.has(id) ?? false
interface CachedNode<T> { input: RuntimeFrame | RuntimeObject | RuntimeClass; anchor: WorldAnchor; fingerprint: readonly unknown[]; dependencies: readonly (RuntimeObject | string)[]; node: T }
const ioPreviewCharacters = 60
interface LineSummary { breaks: number; partial: boolean; pendingCR: boolean; current: string; currentLength: number; last: string; first: string; changed: string }
type Channels = Map<SceneIo['id'], LineSummary>
const unavailable = (reason: string): Evidence => ({ kind: 'unavailable', introducedSeq: null, changedSeq: null, eventIds: [], unavailableReason: reason })

function appendOrdinal(values: OrdinalHistory, ordinal: number): OrdinalHistory {
  if (values === undefined) return ordinal
  if (typeof values === 'number') return [values, ordinal]
  values.push(ordinal)
  return values
}
function lastBefore(values: number | readonly number[] | undefined, cursor: number): number | null {
  if (values === undefined) return null
  if (typeof values === 'number') return values < cursor ? values : null
  let low = 0, high = values.length
  while (low < high) { const mid = (low + high) >>> 1; if (values[mid] < cursor) low = mid + 1; else high = mid }
  return low ? values[low - 1] : null
}
/** Compare the small immutable projection inputs directly. Serializing them
 * retained copies of long source/type/value strings beside the scene itself. */
function sameProjectionKey(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  if (Array.isArray(left) && Array.isArray(right) && left.length !== right.length) return false
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>, keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameProjectionKey(a[key], b[key]))
}
/** The runtime leaf owns its fixed reference IDs. On a cache hit, inspect
 * only those targets rather than rebuilding/sorting every captured member.
 * An absent target retains its opaque ID so a later observation invalidates it. */
function dependenciesCurrent(dependencies: readonly (RuntimeObject | string)[], state: RuntimeState): boolean {
  return dependencies.every(value => typeof value === 'string' ? state.objects[value] === undefined : state.objects[value.id] === value)
}

function sameReferences(a: readonly SceneReference[], b: readonly SceneReference[]): boolean {
  return a.length === b.length && a.every((ref, i) => ref.id === b[i].id && ref.targetId === b[i].targetId && ref.overlay === b[i].overlay
    && ref.evidence.changedSeq === b[i].evidence.changedSeq && ref.evidence.introducedSeq === b[i].evidence.introducedSeq
    && ref.evidence.kind === b[i].evidence.kind && ref.evidence.derivation === b[i].evidence.derivation
    && ref.evidence.unavailableReason === b[i].evidence.unavailableReason
    && ref.evidence.eventIds.length === b[i].evidence.eventIds.length && ref.evidence.eventIds.every((id, index) => id === b[i].evidence.eventIds[index]))
}

interface ReferenceTree {
  count: number
  left?: ReferenceTree | null
  right?: ReferenceTree | null
  values?: readonly SceneReference[]
}
interface ReferenceGroup { root: ReferenceTree | null; depth: number; owners: number }
type ReferenceCategory = 0 | 1 | 2
const referenceCategory = (node: SceneEntity): ReferenceCategory => node.kind === 'frame' ? 0 : node.kind === 'class' ? 2 : 1

/** A changed owner copies only its O(log owners) path. Empty owner blocks keep
 * their ordinal, so adding a first reference never changes canonical ordering.
 */
function putReferenceBlock(root: ReferenceTree | null, depth: number, index: number, values: readonly SceneReference[]): ReferenceTree | null {
  if (!depth) return values.length ? { count: values.length, values } : null
  const half = 2 ** (depth - 1), left = index < half ? putReferenceBlock(root?.left ?? null, depth - 1, index, values) : root?.left ?? null
  const right = index >= half ? putReferenceBlock(root?.right ?? null, depth - 1, index - half, values) : root?.right ?? null
  const count = (left?.count ?? 0) + (right?.count ?? 0)
  return count ? { count, left, right } : null
}

/** Array-compatible immutable snapshot without eagerly flattening the catalog.
 * Sequential numeric reads cache their owner block; iteration skips empty branches.
 * Like runtime/storage's persistent vectors, the backing array has no hole storage.
 */
function referenceSnapshot(groups: readonly ReferenceGroup[]): readonly SceneReference[] {
  const roots = groups.map(group => group.root), length = roots.reduce((count, root) => count + (root?.count ?? 0), 0)
  let block: { start: number; values: readonly SceneReference[] } | undefined
  const at = (index: number): SceneReference | undefined => {
    if (index >= length) return undefined
    if (block && index >= block.start && index < block.start + block.values.length) return block.values[index - block.start]
    let start = 0
    for (const root of roots) {
      if (!root || index >= start + root.count) { start += root?.count ?? 0; continue }
      let node = root
      while (!node.values) {
        const count = node.left?.count ?? 0
        if (index < start + count) node = node.left!
        else { start += count; node = node.right! }
      }
      block = { start, values: node.values }
      return node.values[index - start]
    }
    return undefined
  }
  const numericIndex = (key: PropertyKey): number | null => typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key) && Number.isSafeInteger(Number(key)) ? Number(key) : null
  const reject = (): never => { throw new TypeError('Scene reference snapshots are immutable') }
  return new Proxy([] as SceneReference[], {
    set: reject, deleteProperty: reject, defineProperty: reject, setPrototypeOf: reject, preventExtensions: reject,
    get(target, key, receiver) {
      if (key === 'length') return length
      if (key === Symbol.iterator) return function* () {
        for (const root of roots) {
          if (!root) continue
          const stack = [root]
          while (stack.length) {
            const node = stack.pop()!
            if (node.values) yield* node.values
            else { if (node.right) stack.push(node.right); if (node.left) stack.push(node.left) }
          }
        }
      }
      const index = numericIndex(key)
      return index === null ? Reflect.get(target, key, receiver) : at(index)
    },
    has(target, key) { const index = numericIndex(key); return index === null ? Reflect.has(target, key) : index < length },
    ownKeys() { return [...Array.from({ length }, (_, index) => String(index)), 'length'] },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') return { ...Reflect.getOwnPropertyDescriptor(target, key)!, value: length }
      const index = numericIndex(key)
      return index !== null && index < length ? { value: at(index), enumerable: true, configurable: true, writable: false } : Reflect.getOwnPropertyDescriptor(target, key)
    },
  })
}

/** Append-only trace indexes contain evidence ordinals, never raw-sequence guesses.
 * Scene records are persistent; immutable runtime leaves share their projections on seek.
 * The catalog is complete. Camera, selection, cell windows and render budgets belong downstream.
 */
export function createSceneProjector(trace: TraceDocument): SceneProjector {
  let events: readonly TraceEvent[] = trace.events, indexed = 0, invocationNumber = 0, revision = 0
  const owners = new Map<string, OwnerHistory>(), slotOwners = new Map<string, string>()
  const bindingHistory=createRecordedReferenceBindings(trace.demoId,acceptedEventIndex(trace))
  const byEvent=bindingHistory.events
  // Semantic checkpoints keep their immutable leaves alive. Cache one current
  // projection per identity so revisiting checkpoints cannot retain a scene
  // node for every visited version of the same owner.
  const frameCache = new Map<string, CachedNode<SceneFrame>>()
  const objectCache = new Map<string, CachedNode<SceneObject | SceneArray | SceneCollection>>()
  const classCache = new Map<string, CachedNode<SceneClass>>()
  const referencesCache = new WeakMap<SceneEntity, readonly SceneReference[]>()
  const graphIoCache = new WeakMap<ExecutionGraph['io'], Channels>(), consoleIoCache = new WeakMap<RuntimeState['console'], Channels>()
  let priorGraphIo: { graph: ExecutionGraph; channels: Channels } | null = null
  let priorConsoleIo: { entries: RuntimeState['console']; channels: Channels } | null = null
  let previous: { state: RuntimeState; layout: LayoutState; scene: SceneModel; context: ProjectionContext } | null = null
  let referenceGroups: ReferenceGroup[] = []
  const referenceOwners = new Map<string, { category: ReferenceCategory; index: number; values: readonly SceneReference[] }>()
  function resetReferences() {
    referenceGroups = Array.from({ length: 3 }, () => ({ root: null, depth: 0, owners: 0 }))
    referenceOwners.clear()
  }
  function indexReferences(node: SceneEntity, values: readonly SceneReference[]) {
    let position = referenceOwners.get(node.id)
    if (!position) {
      const category = referenceCategory(node), group = referenceGroups[category]
      position = { category, index: group.owners++, values }
      referenceOwners.set(node.id, position)
    } else position.values = values
    const group = referenceGroups[position.category]
    while (position.index >= 2 ** group.depth) {
      group.root = group.root ? { count: group.root.count, left: group.root, right: null } : null
      group.depth++
    }
    group.root = putReferenceBlock(group.root, group.depth, position.index, values)
  }
  // Reverse dependencies keep target String/collection summaries fresh without scanning every owner.
  // Empty forward lists need no entry; singleton targets need no Set.
  const dependents = new Map<string, Set<string>>(), dependencies = new Map<string, DependencyTargets>()
  let returnIndex: Record<string, RuntimeState['returns'][number]> = persistentRecord({}), indexedReturns: RuntimeState['returns'] | null = null

  function owner(id: string, seq: number): OwnerHistory {
    let value = owners.get(id)
    if (!value) { value = { introduced: seq, changes: undefined, sources: undefined, invocationNumber: 0 }; owners.set(id, value) }
    return value
  }
  function appendSlotChange(slots: Map<string, SlotHistory>, slotId: string, history: SlotHistory, seq: number, written: boolean, assigned: boolean) {
    let record: SlotChanges
    if (typeof history === 'number') {
      const introduced = Math.floor(history / 4)
      record = { introduced, observations: introduced, firstWrite: firstSlotWrite(history), firstAssignment: firstSlotAssignment(history) }
      slots.set(slotId, record)
    } else record = history
    record.observations = appendOrdinal(record.observations, seq)
    if (written) record.firstWrite = Math.min(record.firstWrite, seq)
    if (assigned) record.firstAssignment = Math.min(record.firstAssignment, seq)
  }
  function observeSlot(id: string, slot: RuntimeSlot, seq: number, written: boolean, assigned = written) {
    const history = owner(id, seq), slots = history.slots ??= new Map()
    const record = slots.get(slot.id), assignedValue = assigned && slot.value.kind !== 'uninitialized'
    if (record === undefined) slots.set(slot.id, initialSlot(seq, written, assignedValue))
    else appendSlotChange(slots, slot.id, record, seq, written, assignedValue)
    slotOwners.set(slot.id, id)
  }
  function updateSlot(id: string, slotId: string, seq: number, written = true) {
    const slots = owner(id, seq).slots, record = slots?.get(slotId)
    if (slots && record !== undefined) appendSlotChange(slots, slotId, record, seq, written, true)
  }
  function eventOwners(event: TraceEvent, graph?: ExecutionGraph): Set<string> {
    const result = new Set<string>()
    if ('frameId' in event && event.frameId) result.add(event.frameId)
    if ('objectId' in event) result.add(event.objectId)
    if ('classId' in event) result.add(event.classId)
    if ('sourceSlot' in event) result.add(event.sourceSlot.kind === 'frame' ? event.sourceSlot.frameId : event.sourceSlot.objectId)
    if (event.type === 'RETURN_VALUE' && event.destination) result.add(event.destination.frameId)
    if (event.type === 'EXECUTION_FACT') {
      const fact = event.fact
      if (fact.context.frameId) result.add(fact.context.frameId)
      if ('invocationId' in fact) result.add(fact.invocationId)
      if ('objectId' in fact) result.add(fact.objectId)
      if ('classId' in fact) result.add(fact.classId)
      if ('target' in fact) result.add(fact.target.ownerId)
      if ('callId' in fact && fact.callId && graph) {
        const call = graph.calls[fact.callId]
        if (call?.callerInvocationId) result.add(call.callerInvocationId)
        if (call?.calleeInvocationId) result.add(call.calleeInvocationId)
      }
    }
    return result
  }
  function extend(next: readonly TraceEvent[]) {
    if (next.length < indexed || indexed && next[indexed - 1].eventId !== events[indexed - 1].eventId) throw new Error('SceneProjector requires one append-only recording')
    bindingHistory.append(next)
    events = next
    for (; indexed < next.length; indexed++) {
      const event = next[indexed]
      // bindingHistory validated the complete append envelope before admitting
      // its witnesses; this reader keeps no second identity-validation index.
      if (event.seq !== indexed) throw new Error('SceneProjector requires contiguous semantic ordinals')
      for (const id of eventOwners(event)) {
        const history = owner(id, event.seq)
        history.changes = appendOrdinal(history.changes, event.seq)
      }
      const frameId = 'frameId' in event ? event.frameId : event.type === 'EXECUTION_FACT' ? event.fact.context.frameId : null
      if (frameId && event.source) { const history = owner(frameId, event.seq); history.sources = appendOrdinal(history.sources, event.seq) }
      switch (event.type) {
        case 'ENTER_METHOD': {
          const history = owner(event.frameId, event.seq)
          history.introduced = event.seq; history.invocationNumber = ++invocationNumber
          event.locals.forEach(slot => observeSlot(event.frameId, slot, event.seq, false, true)); break
        }
        case 'DECLARE_LOCAL': observeSlot(event.frameId, event.slot, event.seq, false, true); break
        case 'ASSIGN_LOCAL': updateSlot(event.frameId, event.slotId, event.seq); break
        case 'CREATE_REFERENCE': case 'CLEAR_REFERENCE': updateSlot(event.sourceSlot.kind === 'frame' ? event.sourceSlot.frameId : event.sourceSlot.objectId, event.sourceSlot.slotId, event.seq); break
        case 'ALLOCATE_OBJECT':
          owner(event.objectId, event.seq).introduced = event.seq
          event.fields.forEach(slot => observeSlot(event.objectId, slot, event.seq, false)); break
        case 'ALLOCATE_ARRAY':
          owner(event.objectId, event.seq).introduced = event.seq
          event.elements.forEach((value, index) => observeSlot(event.objectId, { id: arrayElementSlotId(event.objectId, index), name: `[${index}]`, javaType: event.elementType, value }, event.seq, false)); break
        case 'OBJECT_OBSERVE':
          event.fields?.forEach(slot => observeSlot(event.objectId, slot, event.seq, false))
          event.arrayElements?.forEach(({ index, value }) => observeSlot(event.objectId, { id: arrayElementSlotId(event.objectId, index), name: `[${index}]`, javaType: '', value }, event.seq, false)); break
        case 'CLASS_OBSERVE': event.fields.forEach(slot => observeSlot(event.classId, slot, event.seq, false)); break
        case 'SET_STATIC': updateSlot(event.classId, event.slotId, event.seq); break
        case 'SET_FIELD': updateSlot(event.objectId, event.slotId, event.seq); break
        case 'ARRAY_WRITE': case 'ARRAY_READ': {
          const id = arrayElementSlotId(event.objectId, event.index), record = owners.get(event.objectId)?.slots?.get(id)
          if (record !== undefined) updateSlot(event.objectId, id, event.seq, event.type === 'ARRAY_WRITE')
          else observeSlot(event.objectId, { id, name: `[${event.index}]`, javaType: '', value: event.value }, event.seq, event.type === 'ARRAY_WRITE')
          if (event.type === 'ARRAY_READ' && event.destinationSlotId) updateSlot(event.frameId, event.destinationSlotId, event.seq)
          break
        }
        case 'INPUT_READ': updateSlot(event.frameId, event.destinationSlotId, event.seq); break
        case 'RETURN_VALUE': if (event.destination) updateSlot(event.destination.frameId, event.destination.slotId, event.seq); break
        case 'EXECUTION_FACT': if (event.fact.kind === 'write' && event.fact.target.kind === 'static') updateSlot(event.fact.target.ownerId, event.fact.target.id, event.seq); break
      }
    }
  }
  extend(events)

  const seqOf = (id: string | undefined, cursor: number): number | null => {
    const seq = id === undefined ? undefined : byEvent.get(id)?.seq
    return seq !== undefined && seq < cursor ? seq : null
  }
  // Keys are opaque, and update priority touches the newest frame first.
  // Catalog order instead follows the captured introducing event witness.
  function introduction(id: string, state: RuntimeState): number {
    const eventId = state.frames[id]?.enteredAt ?? state.objects[id]?.allocatedAt ?? state.classes?.[id]?.observedAt
    return eventId === undefined ? Infinity : byEvent.get(eventId)?.seq ?? Infinity
  }
  let lastSingleEvidence: Evidence | undefined
  function evidence(introduced: number | null, changed: number | null, cursor: number): Evidence {
    const first = introduced !== null && introduced < cursor ? introduced : null
    const last = changed !== null && changed < cursor ? changed : null
    if (first === null && last === null) return unavailable('No captured introducing or changing event in this semantic prefix')
    if (first !== null && first === last) {
      const eventId = events[first].eventId
      if (lastSingleEvidence?.introducedSeq === first && lastSingleEvidence.eventIds[0] === eventId) return lastSingleEvidence
      lastSingleEvidence = freezeValue({ kind: 'observed', introducedSeq: first, changedSeq: last, eventIds: [eventId] })
      return lastSingleEvidence
    }
    const eventIds = first === null ? [events[last!].eventId] : last === null ? [events[first].eventId] : [events[first].eventId, events[last].eventId]
    return { kind: 'observed', introducedSeq: first, changedSeq: last, eventIds }
  }
  function ownerEvidence(id: string, cursor: number): Evidence {
    const history = owners.get(id)
    return evidence(history?.introduced ?? null, history ? lastBefore(history.changes, cursor) : null, cursor)
  }
  function slotEvidence(ownerId: string, slot: RuntimeSlot, cursor: number): Evidence {
    const history = owners.get(ownerId)?.slots?.get(slot.id)
    const introduced = slotIntroduced(history)
    const observed = typeof history === 'number' ? introduced : history?.observations
    return evidence(introduced ?? seqOf(slot.observedAt, cursor), history === undefined ? seqOf(slot.changedAt ?? slot.observedAt, cursor) : lastBefore(observed, cursor), cursor)
  }
  // Accepted events own captured locations; histories retain only their ordinals.
  function sourceAt(id: string, cursor: number): SourceLocation | null {
    const seq = lastBefore(owners.get(id)?.sources, cursor)
    return seq === null ? null : events[seq].source
  }
  function row(slot: RuntimeSlot, role: SceneRow['role'], id: string, state: RuntimeState, anchor: WorldAnchor): SceneRow {
    const value=valueText(slot.value, { context: role === 'local' || role === 'parameter' || role === 'this' ? 'frame' : 'object', objects: state.objects })
    return { slotId: slot.id, name: slot.name, type: displayType(slot.javaType), role,
      value,
      ...(slot.declaringClass ? { declaringClass: slot.declaringClass } : {}),
      ...(slot.scopeId && state.scopes[slot.scopeId] ? { scopeDepth: state.scopes[slot.scopeId].depth } : {}),
      port: hasRecordedValuePort(value)?anchor.ports[slot.id] ?? null:null, evidence: slotEvidence(id, slot, state.cursor) }
  }
  function targetDependencies(slots: readonly RuntimeSlot[], state: RuntimeState): readonly (RuntimeObject | string)[] {
    return slots.flatMap(slot => slot.value.kind === 'reference' ? [state.objects[slot.value.objectId] ?? slot.value.objectId] : [])
  }
  function updateReturnIndex(state: RuntimeState) {
    const length = indexedReturns?.length ?? 0
    const extendsPrior = indexedReturns && state.returns.length >= length && (!length || indexedReturns[length - 1] === state.returns[length - 1])
    if (!extendsPrior) returnIndex = persistentRecord({})
    for (let i = extendsPrior ? length : 0; i < state.returns.length; i++) returnIndex = persistentPut(returnIndex, state.returns[i].frameId, state.returns[i])
    indexedReturns = state.returns
  }
  function provenReturn(frameId:string,state:RuntimeState) {
    const graph=state.executionGraph,valueId=graph?.invocations[frameId]?.returnValueId
    if(!graph||!valueId)return null
    for(const index of graph.incoming[valueId]??[]){
      const edge=graph.edges[index],event=byEvent.get(edge.eventId)
      if(!event||event.seq>=state.cursor)continue
      const returned=recordedReturnDestination(graph,edge,event,byEvent)
      if(returned?.frameId===frameId)return {edge,event,...returned}
    }
    return null
  }
  function frameNode(frame: RuntimeFrame, anchor: WorldAnchor, state: RuntimeState, context: ProjectionContext): SceneFrame {
    const event = state.cursor ? events[state.cursor - 1] : null, sourceLine = sourceAt(frame.id, state.cursor)
    const invocation = state.executionGraph?.invocations[frame.id]
    const status = frameStatus({ frame, state, cursorEvent: event, context, sourceLine, returnTransfer: returnIndex[frame.id] ?? null,
      returnDestinationProven: !!provenReturn(frame.id, state), valueOptions: { objects: state.objects, context: 'frame' } })
    const exception = state.exceptions.at(-1)
    const exceptionRole = exception?.caughtBy === frame.id ? 'caught' : exception?.frameIds.at(-1) === frame.id ? 'origin' : exception?.unwoundFrameIds.includes(frame.id) ? 'unwound' : null
    const live = frame.status === 'active' && !(context.sessionEnded && state.cursor === context.liveHead)
    const topOfStack = live && state.activeFrameIds.at(-1) === frame.id
    const ev = ownerEvidence(frame.id, state.cursor)
    const fingerprint = [status, sourceLine, live, topOfStack, exceptionRole, ev, invocation?.method, invocation?.metadata?.ownership]
    const cached = frameCache.get(frame.id)
    if (cached?.input === frame && cached.anchor === anchor && sameProjectionKey(cached.fingerprint, fingerprint) && dependenciesCurrent(cached.dependencies, state)) return cached.node
    const slots = Object.values(frame.locals), deps = targetDependencies(slots, state)
    const history = owners.get(frame.id)
    const ordered = slots.filter(slot => slot.name === 'this' || slot.role === 'parameter' || firstSlotAssignment(history?.slots?.get(slot.id)) < state.cursor)
      .sort((a, b) => {
        const category = (slot: RuntimeSlot) => slot.name === 'this' ? 0 : slot.role === 'parameter' ? 1 : 2
        const rank = (slot: RuntimeSlot) => { const entry = history?.slots?.get(slot.id); return category(slot) === 2 ? firstSlotAssignment(entry) : slotIntroduced(entry) ?? Infinity }
        return category(a) - category(b) || rank(a) - rank(b)
      })
    const rows = ordered.map(slot => row(slot, slot.name === 'this' ? 'this' : slot.role === 'parameter' ? 'parameter' : 'local', frame.id, state, anchor))
    const scopeDividers: NonNullable<SceneFrame['scopeDividers']>[number][] = []
    let lastScope: string | undefined
    ordered.forEach((slot, index) => { if (slot.scopeId !== lastScope) {
      const scope = slot.scopeId ? state.scopes[slot.scopeId] : undefined
      if (scope && scope.depth > 0 && scope.status === 'active') scopeDividers.push({ afterRow: index - 1, label: scope.label, depth: scope.depth })
      lastScope = slot.scopeId
    } })
    const entry = history ? events[history.introduced] : undefined
    const parameters = entry?.type === 'ENTER_METHOD' && entry.locals.some(slot=>slot.role==='parameter') ? entry.locals.filter(slot => slot.name !== 'this' && slot.role === 'parameter').map(slot => slot.javaType) : undefined
    const node: SceneFrame = freezeValue({ kind: 'frame', id: frame.id, invocationNumber: history?.invocationNumber ?? 0,
      title: frameTitle(frame, invocation ? { method: invocation.method } : { parameterTypes: parameters }), callerId: frame.callerFrameId, depth: frame.depth,
      rows, ...(scopeDividers.length ? { scopeDividers } : {}), status, live, topOfStack, exceptionRole, sourceLine, anchor,
      ownership: invocation?.metadata?.ownership ?? 'PROJECT', evidence: ev })
    frameCache.set(frame.id, { input: frame, anchor, fingerprint, dependencies: deps, node }); return node
  }
  function objectNode(object: RuntimeObject, anchor: WorldAnchor, state: RuntimeState): SceneObject | SceneArray | SceneCollection {
    const event = state.cursor ? events[state.cursor - 1] : null
    const previousEvent = events[state.cursor - 2]
    const fact = event?.type === 'EXECUTION_FACT' ? event.fact : null
    // The recorder can append provenance immediately after the matching
    // field update. Keep that same slot prominent when its origin is shown.
    const fieldWrite = event?.type === 'SET_FIELD' ? event
      : fact?.kind === 'write' && fact.target.kind === 'field' && fact.target.ownerId === object.id
        && previousEvent?.type === 'SET_FIELD' && previousEvent.objectId === fact.target.ownerId
        && previousEvent.slotId === fact.target.id && runtimeValuesEqual(previousEvent.value,fact.value)
        && previousEvent.source?.fileId === event?.source?.fileId && previousEvent.source?.line === event?.source?.line
        ? previousEvent : null
    const activity = state.arrayActivity?.objectId === object.id ? state.arrayActivity : null
    const mutation = fieldWrite?.objectId === object.id ? { slotId: fieldWrite.slotId }
      : event?.type === 'CREATE_REFERENCE' && event.sourceSlot.kind === 'object' && event.sourceSlot.objectId === object.id ? { slotId: event.sourceSlot.slotId } : null
    const ev = ownerEvidence(object.id, state.cursor)
    const fingerprint = [ev, mutation, activity], cached = objectCache.get(object.id)
    if (cached?.input === object && cached.anchor === anchor && sameProjectionKey(cached.fingerprint, fingerprint) && dependenciesCurrent(cached.dependencies, state)) return cached.node
    const cells = object.array ? [...object.array.elements.map((slot, index) => ({ slot, index })), ...Object.entries(object.array.sparseElements ?? {}).map(([index, slot]) => ({ slot, index: Number(index) }))].sort((a, b) => a.index - b.index) : []
    const fields = Object.values(object.fields).filter(slot => !slot.static)
    const deps = targetDependencies([...fields, ...cells.map(cell => cell.slot)], state)
    let node: SceneObject | SceneArray | SceneCollection
    if (object.array) {
      const observed = new Map(cells.map(cell => [cell.index, cell]))
      node = { kind: 'array', id: object.id, displayId: object.displayId, title: displayType(object.className), componentType: displayType(object.array.elementType), length: object.array.length,
        cells: [...observed.values()].map(({ slot, index }) => ({ index, slotId: arrayElementSlotId(object.id, index), value: valueText(slot.value, { objects: state.objects }), evidence: slotEvidence(object.id, slot, state.cursor) })),
        activity: activity && activity.kind !== 'compare' ? { kind: activity.kind, index: activity.index } : null,
        // The trace vocabulary has no array-access owner/index on throw. Do not guess from a message.
        outOfBounds: null, anchor, ownership: object.metadata?.ownership ?? (anchor.region==='heap'?'PROJECT':'LIBRARY'), evidence: ev }
    } else if (object.library && ['LIST','SET','MAP','QUEUE','DEQUE'].includes(object.library.kind)) {
      const summary=collectionSummary(object,anchor,{cursor:state.cursor,eventSeq:id=>seqOf(id,state.cursor),objects:state.objects});
      if(summary){freezeValue(summary);objectCache.set(object.id,{input:object,anchor,fingerprint,dependencies:deps,node:summary});return summary}
      node={kind:'object',id:object.id,displayId:object.displayId,title:displayType(object.className),groups:[],fieldCount:fields.length,summaryUnavailable:true,allocationSite:byEvent.get(object.allocatedAt)?.source??null,anchor,ownership:object.metadata?.ownership??(anchor.region==='heap'?'PROJECT':'LIBRARY'),evidence:ev,mutation:null}
    } else {
      const groups = new Map<string, SceneRow[]>()
      // Captured field lists already carry superclass-first traversal; preserve that recorded order.
      for (const slot of fields) {
        const declaringClass = slot.declaringClass ?? object.className
        const rows = groups.get(declaringClass) ?? []; rows.push(row(slot, 'field', object.id, state, anchor)); groups.set(declaringClass, rows)
      }
      if (object.string) {
        const string = stringValueText(object.string)
        groups.set(object.className, [...(groups.get(object.className) ?? []), { slotId: `${object.id}:captured-string`, name: 'value', type: 'String', role: 'field', value: string,
          declaringClass: object.className, port: null, evidence: evidence(seqOf(object.observedAt, state.cursor), seqOf(object.observedAt, state.cursor), state.cursor) }])
      }
      const allocation = byEvent.get(object.allocatedAt)
      node = { kind: 'object', id: object.id, displayId: object.displayId, title: displayType(object.className),
        groups: [...groups].map(([declaringClass, rows]) => ({ declaringClass, rows })), fieldCount: fields.length,
        ...(object.library ? { summaryUnavailable: true } : {}), allocationSite: allocation?.source ?? null,
        anchor, ownership: object.metadata?.ownership ?? (anchor.region==='heap'?'PROJECT':'LIBRARY'), evidence: ev, mutation }
    }
    freezeValue(node); objectCache.set(object.id, { input: object, anchor, fingerprint, dependencies: deps, node }); return node
  }
  function classNode(value: RuntimeClass, anchor: WorldAnchor, state: RuntimeState): SceneClass {
    const history = owners.get(value.id), ev = ownerEvidence(value.id, state.cursor)
    const fingerprint = [ev], cached = classCache.get(value.id)
    if (cached?.input === value && cached.anchor === anchor && sameProjectionKey(cached.fingerprint, fingerprint) && dependenciesCurrent(cached.dependencies, state)) return cached.node
    const slots = Object.values(value.statics).filter(slot => firstSlotWrite(history?.slots?.get(slot.id)) < state.cursor)
    const deps = targetDependencies(slots, state)
    const node: SceneClass = freezeValue({ kind: 'class', id: value.id, title: displayType(value.className), packageName: value.metadata?.packageName ?? value.className.slice(0, Math.max(0, value.className.lastIndexOf('.'))),
      initialization: value.initialization, rows: slots.map(slot => row(slot, 'static', value.id, state, anchor)), anchor, evidence: ev })
    classCache.set(value.id, { input: value, anchor, fingerprint, dependencies: deps, node }); return node
  }
  function refs(node: SceneEntity): readonly SceneReference[] {
    const cached = referencesCache.get(node)
    if (cached) return cached
    const values = node.kind === 'frame' || node.kind === 'class' ? node.rows
      : node.kind === 'object' ? node.groups.flatMap(group => group.rows) : node.kind === 'array' ? node.cells : node.entries.flatMap(entry=>entry.key&&entry.keySlotId?[entry,{slotId:entry.keySlotId,value:entry.key,evidence:entry.evidence}]:[entry])
    const result: SceneReference[] = []
    for (const slot of values) if (slot.value.kind === 'reference') result.push({ id: referenceIdForSlot(slot.slotId), sourceId: node.id, sourceSlotId: slot.slotId, targetId: slot.value.targetId,
      role: node.kind === 'frame' ? 'frame-object' : node.kind === 'class' ? 'class-object' : 'object-object', overlay: null, evidence: slot.evidence })
    referencesCache.set(node, freezeValue(result)); return result
  }
  function setDependencies(id: string, node: SceneEntity) {
    const old = dependencies.get(id)
    let next: string | Set<string> | undefined
    for (const ref of refs(node)) {
      if (next === undefined) next = ref.targetId
      else if (typeof next === 'string') { if (next !== ref.targetId) next = new Set([next, ref.targetId]) }
      else next.add(ref.targetId)
    }
    for (const target of dependencyValues(old)) if (!hasDependency(next, target)) {
      const incoming = dependents.get(target)
      incoming?.delete(id)
      if (!incoming?.size) dependents.delete(target)
    }
    for (const target of dependencyValues(next)) if (!hasDependency(old, target)) { const incoming = dependents.get(target) ?? new Set<string>(); incoming.add(id); dependents.set(target, incoming) }
    if (next === undefined) dependencies.delete(id)
    else dependencies.set(id, next)
  }
  function callLinks(state: RuntimeState): SceneModel['callLinks'] {
    const links: SceneModel['callLinks'][number][] = [], graph = state.executionGraph
    if (graph) {
      for (const call of Object.values(graph.calls)) {
        const callerId = call.callerInvocationId, calleeId = call.calleeInvocationId
        if (!callerId || !calleeId || !state.frames[callerId] || !state.frames[calleeId]) continue
        const edge = (graph.outgoing[call.id] ?? []).map(index => graph.edges[index]).find(edge => edge.kind === 'CALL' && edge.to === calleeId)
        const seq = seqOf(edge?.eventId, state.cursor)
        if (seq !== null) links.push({ id: call.id, callerId, calleeId, callSeq: seq })
      }
    } else for (const frame of Object.values(state.frames)) {
      const entry = byEvent.get(frame.enteredAt), seq = seqOf(frame.enteredAt, state.cursor)
      if (entry?.type === 'ENTER_METHOD' && entry.callerFrameId && seq !== null) links.push({ id: `call:${entry.eventId}`, callerId: entry.callerFrameId, calleeId: frame.id, callSeq: seq })
    }
    return freezeValue(links)
  }
  function returnFlows(state: RuntimeState): SceneModel['returnFlows'] {
    const result: SceneReturnFlow[] = []
    for (let i = state.returns.length - 1; i >= 0; i--) {
      const transfer=state.returns[i],returned=provenReturn(transfer.frameId,state)
      if(returned)result.push({id:returned.edge.id,frameId:transfer.frameId,destination:{entityId:returned.destination.ownerId,slotId:returned.destination.id},value:valueText(transfer.value,{objects:state.objects}),operands:transfer.expression??null,returnSeq:returned.event.seq,consumerSeq:returned.consumerSeq})
    }
    return freezeValue(result)
  }
  function exceptionPath(state: RuntimeState, context: ProjectionContext): SceneExceptionPath | null {
    const observed = observedExceptionEvent(events[state.cursor - 1], events[state.cursor - 2])
    let fact = state.exceptions.at(-1)
    if (observed && fact && observed.exceptionId !== fact.exceptionId) {
      for (let index = state.exceptions.length - 2; index >= 0; index--) {
        const candidate = state.exceptions[index]
        if (candidate.exceptionId === observed.exceptionId) { fact = candidate; break }
      }
    }
    if (!fact) return null
    const seq = seqOf(fact.eventId, state.cursor)
    if (seq === null) return null
    const current = observed?.exceptionId === fact.exceptionId ? {
      eventId: observed.eventId, phase: observed.phase, frameId: observed.frameId, source: observed.source,
    } : undefined
    if (fact.caughtBy && (current?.phase !== 'catch' || current.frameId !== fact.caughtBy)) return null
    const ids = [fact.eventId]
    // Retain recorded unwind/catch graph evidence by identity, including opaque crossings.
    const graph = state.executionGraph
    const inEpisode = (id: string) => (seqOf(id, state.cursor) ?? -1) >= seq
    for (const index of graph?.incoming[fact.exceptionId] ?? []) { const edge = graph!.edges[index]; if (['THROW', 'UNWIND'].includes(edge.kind) && inEpisode(edge.eventId)) ids.push(edge.eventId) }
    for (const index of graph?.outgoing[fact.exceptionId] ?? []) { const edge = graph!.edges[index]; if (edge.kind === 'CATCH' && inEpisode(edge.eventId)) ids.push(edge.eventId) }
    const uncaught = !fact.caughtBy && state.status === 'aborted' && !!state.abortReason?.startsWith('program_crashed:')
    return freezeValue({ exceptionId: fact.exceptionId, className: fact.className, simpleName: displayType(fact.className), message: fact.message,
      throwFrameId: fact.frameIds.at(-1) ?? null, unwound: fact.unwoundFrameIds, catchFrameId: fact.caughtBy ?? null,
      uncaught, causes: [], complete: !!fact.caughtBy || uncaught && context.sessionEnded && state.cursor === context.liveHead,
      throwLine: fact.source, stack: [], causeEvidence: unavailable('No captured cause-chain fact'), stackEvidence: unavailable('No captured stack-text fact'),
      evidence: { ...evidence(seq, Math.max(...ids.map(id => seqOf(id, state.cursor) ?? seq)), state.cursor), eventIds: [...new Set(ids)] }, ...(current ? {current} : {}) })
  }
  function addIo(channels: Channels, id: SceneIo['id'], text: string, eventId: string) {
    const old = channels.get(id)
    const summary: LineSummary = old ? { ...old, changed: eventId } : {
      breaks: 0, partial: false, pendingCR: false, current: '', currentLength: 0, last: '', first: eventId, changed: eventId,
    }
    for (const char of text) {
      if (char === '\n' && summary.pendingCR) {
        summary.pendingCR = false
        continue
      }
      if (char === '\n' || char === '\r') {
        summary.breaks++
        summary.last = summary.current
        summary.current = ''
        summary.currentLength = 0
        summary.partial = false
        summary.pendingCR = char === '\r'
        continue
      }
      summary.pendingCR = false
      summary.partial = true
      if (summary.currentLength < ioPreviewCharacters) {
        summary.current += char
        summary.currentLength++
      } else if (summary.currentLength === ioPreviewCharacters) {
        summary.current += '…'
        summary.currentLength++
      }
    }
    channels.set(id, summary)
  }
  function ioNodes(state: RuntimeState, layout: LayoutState): SceneModel['io'] {
    const graph = state.executionGraph
    let channels: Channels
    let consumedText: string | null = null
    if (graph) {
      graphIoSummaries(graph) // Share the preserved observation index; it never counts submissions/file IO as consumption.
      channels = graphIoCache.get(graph.io) ?? new Map()
      if (!graphIoCache.has(graph.io)) {
        const prior = priorGraphIo, boundary = prior?.graph.edges.length ?? 0
        const extendsPrior = prior && graph.edges.length >= boundary && (!boundary || graph.edges[boundary - 1] === prior.graph.edges[boundary - 1])
        if (extendsPrior) channels = new Map(prior.channels)
        const add = (item: GraphIO | undefined) => { if (item && item.channel !== 'file' && (item.kind === 'output' || item.kind === 'input-consume') && seqOf(item.eventId, state.cursor) !== null) addIo(channels, item.channel, item.text, item.eventId) }
        if (extendsPrior) for (let index = boundary; index < graph.edges.length; index++) { const edge = graph.edges[index]; if (edge.kind === 'OUTPUT') add(graph.io[edge.to]); else if (edge.kind === 'INPUT_CONSUME') add(graph.io[edge.from]) }
        else for (const item of Object.values(graph.io)) add(item)
        graphIoCache.set(graph.io, channels)
      }
      priorGraphIo = { graph, channels }
      // Current input means the consuming edge, never recently submitted bytes.
      const currentId = state.lastEventId
      for (let i = graph.edges.length - 1; i >= 0 && graph.edges[i].eventId === currentId; i--) {
        const edge = graph.edges[i]
        if (edge.kind === 'INPUT_CONSUME') consumedText = graph.io[edge.from]?.text ?? null
      }
    } else {
      consoleIoSummaries(state.console)
      channels = consoleIoCache.get(state.console) ?? new Map()
      if (!consoleIoCache.has(state.console)) {
        const prior = priorConsoleIo, boundary = prior?.entries.length ?? 0
        const extendsPrior = prior && state.console.length >= boundary && (!boundary || state.console[boundary - 1] === prior.entries[boundary - 1])
        if (extendsPrior) channels = new Map(prior.channels)
        for (let index = extendsPrior ? boundary : 0; index < state.console.length; index++) {
          const entry = state.console[index]
          if ((entry.kind !== 'input' || entry.destinationSlotId) && seqOf(entry.eventId, state.cursor) !== null) addIo(channels, entry.kind === 'input' ? 'stdin' : entry.channel ?? 'stdout', entry.text, entry.eventId)
        }
        consoleIoCache.set(state.console, channels)
      }
      priorConsoleIo = { entries: state.console, channels }
      const current = state.console.at(-1)
      if (current?.kind === 'input' && current.destinationSlotId && current.eventId === state.lastEventId) consumedText = current.text
    }
    return freezeValue((['stdin', 'stdout', 'stderr'] as const).flatMap(id => {
      const summary = channels.get(id), anchor = layout.anchors[id] ?? layout.anchors[`io:${id}`]
      if (!summary || !anchor) return []
      return [{ id, lines: summary.breaks + Number(summary.partial), preview: summary.partial ? summary.current : summary.last,
        consumedText: id === 'stdin' ? consumedText : null, anchor,
        evidence: { ...evidence(seqOf(summary.first, state.cursor), seqOf(summary.changed, state.cursor), state.cursor), kind: 'derived' as const, derivation: 'Line count and last-line preview of captured channel text' } }]
    }))
  }
  function bounded(state: RuntimeState, context: ProjectionContext): { state: RuntimeState; context: ProjectionContext } {
    const liveHead = Math.max(0, Math.min(events.length, Math.floor(context.liveHead)))
    const cursor = Math.max(0, Math.min(state.cursor, liveHead))
    if (cursor !== state.cursor) {
      const reducer = createReductionEngine()
      for (let i = 0; i < cursor; i++) reducer.apply(events[i])
      state = reducer.state
    }
    return { state, context: { ...context, liveHead } }
  }
  function cursorEvent(state: RuntimeState): SceneModel['cursorEvent'] {
    const event = state.cursor ? events[state.cursor - 1] : null
    return event ? freezeValue({ id: event.eventId, seq: event.seq, summary: event.label, subjects: [...eventOwners(event, state.executionGraph)], storageIds: currentStorage(event) }) : null
  }
  function assemble(state: RuntimeState, layout: LayoutState, context: ProjectionContext, entities: Record<string, SceneEntity>, order: SceneModel['order'], references: readonly SceneReference[], links: SceneModel['callLinks'], returns: SceneModel['returnFlows']): SceneModel {
    // Freeze ordinary children separately: walking the virtual reference array here
    // would undo the incremental index. Its facade rejects every mutation itself.
    const scene: SceneModel = Object.freeze({ ...freezeValue({ revision: ++revision, recordingId: trace.demoId, cursor: state.cursor, liveHead: context.liveHead,
      entities, order, callLinks: links, returnFlows: returns, exception: exceptionPath(state, context), io: ioNodes(state, layout),
      cursorEvent: cursorEvent(state), liveStack: state.activeFrameIds, recording: context.recording }), references, historicalBindings:bindingHistory.historical(state.cursor) })
    previous = { state, layout, context, scene }; return scene
  }
  function project(input: RuntimeState, layout: LayoutState, inputContext: ProjectionContext): SceneModel {
    extend(trace.events.length > events.length ? trace.events : events)
    const { state, context } = bounded(input, inputContext)
    updateReturnIndex(state)
    // Random access starts from a complete semantic prefix. Build its catalog
    // once as a frozen table; only incremental updates need persistent paths.
    const entities: Record<string, SceneEntity> = Object.create(null)
    const frames: string[] = [], objects: string[] = [], classes: string[] = []
    resetReferences(); dependencies.clear(); dependents.clear()
    if (state.cursor) {
      for (const frame of Object.values(state.frames).sort((a,b)=>introduction(a.id,state)-introduction(b.id,state))) { const anchor = layout.anchors[frame.id]; if (anchor && seqOf(frame.enteredAt, state.cursor) !== null) { entities[frame.id] = frameNode(frame, anchor, state, context); frames.push(frame.id) } }
      for (const object of Object.values(state.objects).sort((a,b)=>introduction(a.id,state)-introduction(b.id,state))) { const anchor = layout.anchors[object.id]; if (anchor && seqOf(object.allocatedAt, state.cursor) !== null) { entities[object.id] = objectNode(object, anchor, state); objects.push(object.id) } }
      for (const value of Object.values(state.classes ?? {}).sort((a,b)=>introduction(a.id,state)-introduction(b.id,state))) { const anchor = layout.anchors[value.id]; if (anchor && seqOf(value.observedAt, state.cursor) !== null) { entities[value.id] = classNode(value, anchor, state); classes.push(value.id) } }
    }
    for (const cache of [frameCache, objectCache, classCache])
      for (const id of cache.keys()) if (!Object.hasOwn(entities, id)) cache.delete(id)
    for (const id of [...frames, ...objects, ...classes]) { const node = entities[id]; indexReferences(node, refs(node)); setDependencies(id, node) }
    const order = { frames: Object.freeze(frames), objects: Object.freeze(objects), classes: Object.freeze(classes) }
    return assemble(state, layout, context, Object.freeze(entities), order, referenceSnapshot(referenceGroups), callLinks(state), returnFlows(state))
  }
  return {
    project,
    advance(input, layout, nextEvents, from, to, inputContext) {
      extend(nextEvents)
      const { state, context } = bounded(input, inputContext), prior = previous
      if (!prior || prior.state.cursor !== from || state.cursor !== to || to < from || to > events.length) return project(state, layout, context)
      // Sparse playback stays incremental. For a long seek through a compact
      // world, rebuild from the already reconstructed prefix instead of walking
      // thousands of skipped events and graph edges to find the same owners.
      const population = prior.scene.order.frames.length + prior.scene.order.objects.length + prior.scene.order.classes.length
      if (to - from > Math.max(256, population * 4)) return project(state, layout, context)
      updateReturnIndex(state)
      const touched = new Set<string>(prior.scene.cursorEvent?.subjects ?? [])
      const oldTop = prior.state.activeFrameIds.at(-1), newTop = state.activeFrameIds.at(-1)
      if (oldTop) touched.add(oldTop); if (newTop) touched.add(newTop)
      for (let i = from; i < to; i++) for (const id of eventOwners(events[i], state.executionGraph)) touched.add(id)
      const graph = state.executionGraph, priorGraph = prior.state.executionGraph
      if (graph) for (let i = priorGraph?.edges.length ?? 0; i < graph.edges.length; i++) {
        const edge: GraphEdge = graph.edges[i]
        const returned=graph.values[edge.from]
        if(returned?.kind==='return'&&returned.context.frameId)touched.add(returned.context.frameId)
        for (const id of [edge.from, edge.to, edge.originSlotId]) if (id) {
          const storageOwner = graph.storage[id]?.ownerId ?? slotOwners.get(id)
          if (storageOwner) touched.add(storageOwner)
        }
      }
      if (context.sessionEnded !== prior.context.sessionEnded || context.pausedAtLiveHead !== prior.context.pausedAtLiveHead || (prior.state.cursor === prior.context.liveHead) !== (state.cursor === context.liveHead)) {
        for (const id of [...prior.state.activeFrameIds, ...state.activeFrameIds]) touched.add(id)
      }
      for (const id of [...touched]) if (state.objects[id] !== prior.state.objects[id]) for (const source of dependents.get(id) ?? []) touched.add(source)
      let entities = prior.scene.entities as Record<string, SceneEntity>
      let frames = prior.scene.order.frames as string[], objects = prior.scene.order.objects as string[], classes = prior.scene.order.classes as string[]
      let referencesChanged = false, linksChanged = !priorGraph && !!graph
      for (const id of [...touched].sort((a,b)=>introduction(a,state)-introduction(b,state))) {
        const anchor = layout.anchors[id]
        if (!anchor) continue
        let node: SceneEntity | undefined
        if (state.frames[id]) node = frameNode(state.frames[id], anchor, state, context)
        else if (state.objects[id]) node = objectNode(state.objects[id], anchor, state)
        else if (state.classes?.[id]) node = classNode(state.classes[id], anchor, state)
        if (!node) continue
        const old = entities[id]
        if (old === node) continue
        entities = persistentPut(entities, id, node)
        if (!old) {
          if (node.kind === 'frame') { frames = persistentAppend(frames, id); linksChanged = true }
          else if (node.kind === 'class') classes = persistentAppend(classes, id)
          else objects = persistentAppend(objects, id)
        }
        const current = refs(node)
        const changed = !sameReferences(referenceOwners.get(id)?.values ?? [], current)
        if (!old || changed) {
          indexReferences(node, current)
          referencesChanged ||= changed
        }
        setDependencies(id, node)
      }
      for (let i = from; i < to; i++) if (events[i].type === 'EXECUTION_FACT' && (events[i] as Extract<TraceEvent, { type: 'EXECUTION_FACT' }>).fact.kind === 'enter') linksChanged = true
      const references = referencesChanged ? referenceSnapshot(referenceGroups) : prior.scene.references
      const returnsChanged = state.returns !== prior.state.returns || graph?.storage !== priorGraph?.storage || graph?.invocations !== priorGraph?.invocations
      return assemble(state, layout, context, entities, { frames, objects, classes }, references, linksChanged ? callLinks(state) : prior.scene.callLinks, returnsChanged ? returnFlows(state) : prior.scene.returnFlows)
    },
  }
}
