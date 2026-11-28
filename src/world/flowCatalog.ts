import type { RuntimeState, RuntimeValue, TraceDocument } from '../contracts/runtime'
import type { ExecutionGraph, GraphEdge } from '../contracts/executionGraph'
import type { Evidence, SceneModel } from '../contracts/world'
import { graphTransitionEndpoints, type FlowEndpoint } from '../motion/semanticTransition'
import { seek } from '../runtime'
import { valueText,hasRecordedValuePort } from './valueText'
import {collectionEntryFace} from './collectionFace'
import {consumingWrite,consumingWriteDestination,recordedReturnDestination} from './returnEvidence'
import {acceptedEventIndex,type AcceptedEventIndex} from './acceptedEventIndex'
export type FlowKind='argument'|'receiver'|'local-field'|'field-read'|'assignment'|'reference'|'array-read'|'array-write'|'return'|'input'|'output'|'throw'|'unwind'|'catch'
export interface SceneFlow {id:string;edgeIndex:number;kind:FlowKind;from:FlowEndpoint|null;to:FlowEndpoint;evidenceEventIds:readonly string[];evidenceSeqs:readonly number[];valueText:string|null;consumerSeq?:number}
export interface RecordedFlow extends Omit<SceneFlow,'to'> {to:FlowEndpoint|null}
export interface RecordedProvenance {edgeId:string;edgeIndex:number;kind:GraphEdge['kind'];from:string;to:string;originSlotId:string|null;eventId:string;graphEvidence:GraphEdge['evidence'];evidence:Evidence;spatial:{drawable:boolean;reason:string|null}}
export interface FlowPriorityInput {selectedIds:ReadonlySet<string>;focusedIds:ReadonlySet<string>;currentIds:ReadonlySet<string>}
export interface FlowBundle {id:string;from:FlowEndpoint;to:FlowEndpoint;count:number;drawable:boolean;reason:string|null}
export interface FlowCatalog {
 extend(graph:ExecutionGraph,trace:TraceDocument):void
 query(input:{cursor:number;scene:SceneModel;priority:FlowPriorityInput;limit:number}):SceneFlow[]
 bundles(input:{cursor:number;scene:SceneModel;exclude:ReadonlySet<string>}):FlowBundle[]
 atEvent(cursor:number,scene:SceneModel):SceneFlow[]
 /** Complete supported-edge prefix, including evidence without spatial endpoints. */
 prefix(cursor:number,scene:SceneModel):readonly RecordedFlow[]
 /** One complete, ordered pass. Topology needs display text only for returns. */
 iteratePrefix(cursor:number,scene:SceneModel,textMode?:'all'|'returns'):Iterable<RecordedFlow>
 recordedProvenanceOf(valueOrSlotId:string,cursor:number):readonly RecordedProvenance[]
 drawableFlowsOf(valueOrSlotId:string,cursor:number,scene:SceneModel):readonly SceneFlow[]
}
interface Candidate {edgeIndex:number;edge:GraphEdge;seq:number;kind:FlowKind;value:RuntimeValue|undefined}
interface ResolvedEndpoints {from:FlowEndpoint|null;to:FlowEndpoint|null}
interface PrefixResolution {
 trace:TraceDocument;cursor:number;length:number;state:RuntimeState
 objects:Map<number,ResolvedEndpoints>
 tags:Uint8Array;fromIds:(string|null)[];toIds:(string|null)[]
}
const endpointCode=(point:FlowEndpoint|null):number=>!point?0:point.kind==='slot'?1:point.kind==='frame'?2:point.kind==='object'?3:point.kind==='class'?4:point.id==='stdin'?5:point.id==='stdout'?6:7
const endpointFromCode=(code:number,id:string|null|undefined):FlowEndpoint|null=>code===1?{kind:'slot',id:id!}:code===2?{kind:'frame',id:id!}:code===3?{kind:'object',id:id!}:code===4?{kind:'class',id:id!}:code===5?{kind:'io',id:'stdin'}:code===6?{kind:'io',id:'stdout'}:code===7?{kind:'io',id:'stderr'}:null
const kinds:Partial<Record<GraphEdge['kind'],FlowKind>>={ARGUMENT_BIND:'argument',RECEIVER_BIND:'receiver',ASSIGN:'assignment',FIELD_WRITE:'local-field',STATIC_WRITE:'local-field',FIELD_READ:'field-read',STATIC_READ:'field-read',REFERENCE_BIND:'reference',ARRAY_READ:'array-read',ARRAY_WRITE:'array-write',RETURN:'return',INPUT_CONSUME:'input',OUTPUT:'output',THROW:'throw',UNWIND:'unwind',CATCH:'catch'}
const edgeIdSeparator=':edge:'
/** Complete recorded adjacency is independent of drawable-flow filtering; all IDs are looked up explicitly. */
export function createFlowCatalog(initialTrace?:TraceDocument):FlowCatalog {
 let graph:ExecutionGraph|null=null,acceptedTrace:TraceDocument|null=null,indexedEvents=0,indexedEdges=0,lastScene:SceneModel|null=null
 // History owns retained semantic prefixes. Derived endpoint records belong
 // only to the currently resolved graph, rather than multiplying across every
 // retained checkpoint/recent root after scrubbing.
 let currentPrefix:PrefixResolution|undefined
 const resolutionAt=(cursor:number):PrefixResolution|null=>{
  const trace=acceptedTrace
  if(!trace)return null
  const prefix=currentPrefix,length=trace.events.length
  if(prefix?.cursor===cursor&&prefix.trace===trace&&prefix.length===length)return prefix
  return currentPrefix={trace,cursor,length,state:seek(trace,cursor),objects:new Map(),tags:new Uint8Array(0),fromIds:[],toIds:[]}
 }
 const stateAt=(cursor:number):RuntimeState|null=>resolutionAt(cursor)?.state??null
 // Capture each supported edge's append-time value, and keep its event ordinal
 // beside the accepted graph's ordered edge vector. Keep opaque ID lookup for
 // selection without retaining a second edge DTO and per-event bucket.
 let eventIndex:AcceptedEventIndex|undefined=initialTrace?acceptedEventIndex(initialTrace):undefined
 const events={get:(id:string)=>{const event=eventIndex?.get(id);return event&&event.seq<indexedEvents?event:undefined}}
 const opaqueEdgeIndices=new Map<string,number>(), capturedValues:(RuntimeValue|undefined)[]=[]
 let edgeEventOrdinals=new Uint32Array(0)
 const lowerBound=(cursor:number,limit=indexedEdges)=>{
  let low=0,high=limit
  while(low<high){
   const middle=low+Math.floor((high-low)/2)
   if(edgeEventOrdinals[middle]<cursor)low=middle+1
   else high=middle
  }
  return low
 }
 const edgeIndexOf=(id:string):number|undefined=>{
  const opaque=opaqueEdgeIndices.get(id)
  const separator=id.lastIndexOf(edgeIdSeparator)
  const event=separator<0?undefined:events.get(id.slice(0,separator))
  if(!event||!graph)return opaque
  // Reducer IDs lead back to the emitting event. Verify the exact edge in
  // that ordinal range and preserve the last match for opaque fixtures too.
  for(let index=lowerBound(event.seq+1)-1;index>=0&&edgeEventOrdinals[index]===event.seq;index--){
   const edge=graph.edges[index]
   if(edge.id===id&&kinds[edge.kind])return Math.max(opaque??index,index)
  }
  return opaque
 }
 let prefixCache:{scene:SceneModel;cursor:number;indexedEdges:number;items:readonly RecordedFlow[]}|undefined
 const physical=(id:string,state:RuntimeState):FlowEndpoint|null=>{
  const storage=state.executionGraph?.storage[id]
  if(storage)return{kind:'slot',id}
  if(state.objects[id])return{kind:'object',id}
  if(state.classes?.[id])return{kind:'class',id}
  const item=state.executionGraph?.io[id]
  return item&&item.channel!=='file'&&(item.kind==='input-consume'||item.kind==='output')?{kind:'io',id:item.channel}:null
 }
 const mapped=(point:FlowEndpoint|null,scene:SceneModel):boolean=>{
  if(!point)return false
  if(point.kind==='io')return scene.io.some(io=>io.id===point.id)
  if(point.kind!=='slot')return !!scene.entities[point.id]
  const storage=stateAt(scene.cursor)?.executionGraph?.storage[point.id],owner=storage?scene.entities[storage.ownerId]:null
  if(!owner)return false
  if(owner.kind==='array')return owner.cells.some(cell=>cell.slotId===point.id&&hasRecordedValuePort(cell.value)) // actual window attachment is checked by the planner
  if(owner.kind==='collection')return owner.entries.some((entry,index)=>((entry.slotId===point.id&&hasRecordedValuePort(entry.value))||(entry.keySlotId===point.id&&!!entry.key&&hasRecordedValuePort(entry.key)))&&!!collectionEntryFace(owner.anchor,index,owner.collectionKind==='Map'))
  const rows=owner.kind==='frame'||owner.kind==='class'?owner.rows:owner.groups.flatMap(g=>g.rows)
  return rows.some(row=>row.slotId===point.id&&hasRecordedValuePort(row.value)&&(owner.kind==='frame'||row.port!==null)) // actual frame row windows are resolved by the planner
 }
 const formatted=(candidate:Candidate,scene:SceneModel,points=resolve(candidate,scene.cursor),includeText=true,resolution?:PrefixResolution|null):SceneFlow|null=>{
  if(!points.to)return null
  const value=includeText?candidate.value:undefined
  const target=value?.kind==='reference'?scene.entities[value.objectId]:null
  const text=value?.kind==='reference'?target?`${target.title} #${'displayId'in target?target.displayId:'?'}`:'⟨not recorded⟩':value?valueText(value).text:null
  const prefix=candidate.kind==='input'?(resolution??resolutionAt(scene.cursor))?.state.executionGraph:null
  const consumer=prefix?consumingWrite(prefix,candidate.edge.to,events):null
  return{id:candidate.edge.id,edgeIndex:candidate.edgeIndex,kind:candidate.kind,from:points.from,to:points.to,evidenceEventIds:[candidate.edge.eventId],evidenceSeqs:[candidate.seq],valueText:text,
    ...(consumer?{consumerSeq:consumer.consumerSeq}:{})}
 }
 const resolve=(candidate:Candidate,cursor:number,retain=true,cache?:Map<string,FlowEndpoint|null>,resolution=resolutionAt(cursor)):ResolvedEndpoints=>{
  if(!resolution||candidate.seq>=cursor)return{from:null,to:null}
  const {state,objects,tags,fromIds,toIds}=resolution
  const prior=objects.get(candidate.edgeIndex);if(prior)return prior
  const tag=tags[candidate.edgeIndex]
  if(tag){
   const result={from:endpointFromCode((tag>>3)&7,fromIds[candidate.edgeIndex]),to:endpointFromCode(tag&7,toIds[candidate.edgeIndex])}
   if(retain)objects.set(candidate.edgeIndex,result)
   return result
  }
  const prefix=state.executionGraph
  if(!prefix)return{from:null,to:null}
  const edge=candidate.edge
  let from:FlowEndpoint|null,to:FlowEndpoint|null
  if(edge.kind==='RETURN'){
   const returned=recordedReturnDestination(prefix,edge,eventIndex!.at(candidate.seq)!,events)
   from=returned&&state.frames[returned.frameId]?{kind:'frame',id:returned.frameId}:null
   to=returned?{kind:'slot',id:returned.destination.id}:null
  }else if(edge.kind==='FIELD_READ'||edge.kind==='STATIC_READ'||edge.kind==='ARRAY_READ'||edge.kind==='INPUT_CONSUME'){
   from=physical(edge.from,state)
   const storage=consumingWriteDestination(prefix,edge.to,events)
   to=storage?{kind:'slot',id:storage.id}:null
  }else{
   const endpoints=graphTransitionEndpoints(eventIndex!.at(candidate.seq)!,edge,state,prefix,cache)
   from=endpoints.from??(edge.evidence==='unknown'?null:physical(edge.originSlotId??edge.from,state))
   to=endpoints.to??physical(edge.to,state)
  }
  if(from?.kind==='slot'&&from.id.startsWith('return:')){const id=from.id.slice('return:'.length),invocation=prefix.invocations[id];from=invocation?.returnValueId&&invocation.returnValueId===edge.from&&state.frames[id]?{kind:'frame',id}:null}
  if(from?.id===to?.id&&from?.kind===to?.kind)from=null
  const result={from:from??null,to:to??null}
  if(retain)objects.set(candidate.edgeIndex,result)
  else{
   // Bit 6 marks a resolved entry, including the null/null pair.
   if(candidate.edgeIndex>=tags.length){const expanded=new Uint8Array(indexedEdges);expanded.set(tags);resolution.tags=expanded}
   fromIds[candidate.edgeIndex]=result.from?.id??null;toIds[candidate.edgeIndex]=result.to?.id??null
   resolution.tags[candidate.edgeIndex]=64|(endpointCode(result.from)<<3)|endpointCode(result.to)
  }
  return result
 }
 // Replanning reuses packed endpoints at this prefix. Only callers of the
 // explicit snapshot API need a resident array of full flow records.
 function* iterate(cursor:number,scene:SceneModel,retain:boolean,edgeLimit:number,textMode:'all'|'returns'):IterableIterator<RecordedFlow>{
  const resolution=resolutionAt(cursor),boundary=lowerBound(cursor,edgeLimit)
  const endpoints=new Map<string,FlowEndpoint|null>()
  for(let index=0;index<boundary;index++){
   const candidate=candidateAt(index)
   if(!candidate)continue
   const points=resolve(candidate,cursor,retain,endpoints,resolution)
   const flow=textMode==='all'||candidate.kind==='return'||candidate.kind==='input'
    ?formatted(candidate,scene,points,textMode==='all'||candidate.kind==='return',resolution):null
   yield flow??{id:candidate.edge.id,edgeIndex:candidate.edgeIndex,kind:candidate.kind,from:points.from,to:points.to,evidenceEventIds:[candidate.edge.eventId],evidenceSeqs:[candidate.seq],valueText:null}
  }
 }
 const drawable=(candidate:Candidate,scene:SceneModel)=>{const points=resolve(candidate,scene.cursor);return mapped(points.from,scene)&&mapped(points.to,scene)}
 const adjacency=(ids:ReadonlySet<string>,result:Set<number>,tail:number,cursor=Infinity)=>{
  if(!graph)return
  for(const id of ids)for(const record of[graph.incoming,graph.outgoing]){
   // Opaque IDs may name Object.prototype members; only recorded entries count.
   const indices=Object.hasOwn(record,id)?record[id]:undefined
   if(!indices)continue
   let lo=0,hi=indices.length
   while(lo<hi){const mid=(lo+hi)>>>1,seq=edgeEventOrdinals[indices[mid]];if(seq<cursor)lo=mid+1;else hi=mid}
   for(let i=Math.max(0,lo-tail);i<lo;i++)result.add(indices[i])
  }
 }
 const candidateAt=(edgeIndex:number):Candidate|undefined=>{
  const edge=graph?.edges[edgeIndex],kind=edge?kinds[edge.kind]:undefined
  if(!edge||!kind||edgeIndex>=indexedEdges)return undefined
  return{edgeIndex,edge,seq:edgeEventOrdinals[edgeIndex],kind,value:capturedValues[edgeIndex]}
 }
 const api:FlowCatalog={
  extend(next,trace){
   if(next.edges.length<indexedEdges||trace.events.length<indexedEvents)throw new Error('FlowCatalog requires one append-only accepted recording')
   eventIndex??=acceptedEventIndex(trace)
   eventIndex=eventIndex.accept(trace.events,indexedEvents)
   indexedEvents=trace.events.length
   graph=next;acceptedTrace=trace
   if(indexedEdges===next.edges.length)return
   if(edgeEventOrdinals.length<next.edges.length){
    const ordinals=new Uint32Array(Math.max(next.edges.length,edgeEventOrdinals.length*2))
    ordinals.set(edgeEventOrdinals)
    edgeEventOrdinals=ordinals
   }
   for(;indexedEdges<next.edges.length;indexedEdges++){
    const edge=next.edges[indexedEdges],event=events.get(edge.eventId),kind=kinds[edge.kind]
    if(!event)throw new Error(`Graph edge lacks accepted event ${edge.eventId}`)
    edgeEventOrdinals[indexedEdges]=event.seq
    if(!kind)continue
    capturedValues[indexedEdges]=next.values[edge.from]?.value??next.values[edge.to]?.value??(event.type==='EXECUTION_FACT'&&'value'in event.fact?event.fact.value:undefined)
    const separator=edge.id.lastIndexOf(edgeIdSeparator)
    if(separator<0||edge.id.slice(0,separator)!==event.eventId)
     opaqueEdgeIndices.set(edge.id,indexedEdges)
   }
  },
  query({cursor,scene,priority,limit}){
   lastScene=scene
   if(limit<=0)return[]
   const tiers=[priority.selectedIds,priority.focusedIds,priority.currentIds],seen=new Set<number>(),result:SceneFlow[]=[]
   const add=(indices:Iterable<number>)=>{for(const index of[...indices].sort((a,b)=>b-a)){if(seen.has(index))continue;seen.add(index);const candidate=candidateAt(index);if(candidate&&candidate.seq<cursor&&drawable(candidate,scene)){const flow=formatted(candidate,scene);if(flow)result.push(flow)}if(result.length>=limit)return}}
   for(const ids of tiers){const indices=new Set<number>();for(const id of ids){const edgeIndex=edgeIndexOf(id);if(edgeIndex!==undefined)indices.add(edgeIndex)}adjacency(ids,indices,128,cursor);add(indices);if(result.length>=limit)return result.slice(0,limit)}
   const boundary=lowerBound(cursor)
   add(Array.from({length:Math.min(256,boundary)},(_,i)=>boundary-1-i))
   return result.slice(0,Math.max(0,limit))
  },
  atEvent(cursor,scene){
   lastScene=scene
   if(!cursor||!scene.cursorEvent)return[]
   const flows:SceneFlow[]=[],seq=cursor-1
   for(let index=lowerBound(seq);index<indexedEdges&&edgeEventOrdinals[index]===seq;index++){
    const candidate=candidateAt(index)
    if(candidate?.edge.eventId!==scene.cursorEvent.id||!drawable(candidate,scene))continue
    const flow=formatted(candidate,scene)
    if(flow)flows.push(flow)
   }
   return flows
  },
  prefix(cursor,scene){
   lastScene=scene
   if(prefixCache?.scene===scene&&prefixCache.cursor===cursor&&prefixCache.indexedEdges===indexedEdges)return prefixCache.items
   const result=Object.freeze([...iterate(cursor,scene,true,indexedEdges,'all')]);prefixCache={scene,cursor,indexedEdges,items:result};return result
  },
  iteratePrefix(cursor,scene,textMode='all'){
   lastScene=scene
   if(prefixCache?.scene===scene&&prefixCache.cursor===cursor&&prefixCache.indexedEdges===indexedEdges){
    if(textMode==='all')return prefixCache.items
   }else prefixCache=undefined
   return{[Symbol.iterator]:iterate.bind(null,cursor,scene,false,indexedEdges,textMode)}
  },
  bundles({cursor,scene,exclude}){
   lastScene=scene;const groups=new Map<string,FlowBundle>()
   for(const flow of api.prefix(cursor,scene)){
    if(exclude.has(flow.id)||!flow.from||!flow.to)continue
    const id=`presentation:flow-bundle:${JSON.stringify([scene.recordingId,flow.from.kind,flow.from.id,flow.to.kind,flow.to.id,flow.kind])}`,prior=groups.get(id)
    if(prior){prior.count++;continue}
    const canDraw=mapped(flow.from,scene)&&mapped(flow.to,scene)
    groups.set(id,{id,from:flow.from,to:flow.to,count:1,drawable:canDraw,reason:canDraw?null:'An endpoint is absent, retired or lacks a captured spatial mapping'})
   }
   return [...groups.values()]
  },
  recordedProvenanceOf(id,cursor){
   if(!graph)return[]
   const indices=new Set<number>();adjacency(new Set([id]),indices,Infinity)
   return[...indices].sort((a,b)=>a-b).flatMap(index=>{
    const edge=graph!.edges[index],event=events.get(edge.eventId);if(!event||event.seq>=cursor)return[]
    const candidate=candidateAt(index),canDraw=!!candidate&&lastScene?.cursor===cursor&&drawable(candidate,lastScene)
    return[{edgeId:edge.id,edgeIndex:index,kind:edge.kind,from:edge.from,to:edge.to,originSlotId:edge.originSlotId??null,eventId:edge.eventId,graphEvidence:edge.evidence,evidence:{kind:edge.evidence==='observed'?'observed' as const:edge.evidence==='bytecode-derived'?'derived' as const:'unavailable' as const,introducedSeq:event.seq,changedSeq:event.seq,eventIds:[edge.eventId],...(edge.evidence==='unknown'?{unavailableReason:'Recorder marks provenance unknown'}:{})},spatial:{drawable:canDraw,reason:canDraw?null:'Recorded evidence has no evaluated drawable mapping at this prefix'}}]
   })
  },
  drawableFlowsOf(id,cursor,scene){lastScene=scene;const indices=new Set<number>();adjacency(new Set([id]),indices,Infinity);return[...indices].sort((a,b)=>b-a).flatMap(index=>{const candidate=candidateAt(index);if(!candidate||candidate.seq>=cursor||!drawable(candidate,scene))return[];const flow=formatted(candidate,scene);return flow?[flow]:[]})},
 }
 return api
}
