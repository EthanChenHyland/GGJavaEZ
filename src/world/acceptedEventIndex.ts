import type {TraceDocument,TraceEvent} from '../contracts/runtime'

/** Presentation envelope witnesses only; semantic validation stays upstream. */
export interface AcceptedEventIndex {
 readonly length:number
 accept(events:readonly TraceEvent[],from:number):AcceptedEventIndex
 get(id:string):TraceEvent|undefined
 at(ordinal:number):TraceEvent|undefined
}

const recordedIdPrefix='jvm:event:'

export function createAcceptedEventIndex():AcceptedEventIndex {
 // The recorder's ordinal IDs can use the accepted witness vector directly.
 // Opaque or noncanonical IDs keep their exact identity in the secondary map.
 const ordered:TraceEvent[]=[]
 const opaque=new Map<string,TraceEvent>()
 const get=(id:string)=>{
  const event=id.startsWith(recordedIdPrefix)?ordered[Number(id.slice(recordedIdPrefix.length))]:undefined
  return event?.eventId===id?event:opaque.get(id)
 }
 const invalid=()=>new Error('Presentation event index requires unique event IDs and contiguous normalized ordinals')
 const index:AcceptedEventIndex=Object.freeze({
  get length(){return ordered.length},
  get,
  at:(ordinal:number)=>ordered[ordinal],
  accept(events:readonly TraceEvent[],from:number){
   const length=ordered.length
   if(!Number.isSafeInteger(from)||from<0||from>length||events.length<from)throw invalid()
   if(from&&ordered[from-1]?.eventId!==events[from-1].eventId)throw invalid()
   const incoming=new Set<string>()
   let fork=false
   // A lagging reader may admit a prefix already indexed by the other reader.
   // Validate its exact witnesses without duplicating the retained map.
   for(let i=from;i<events.length;i++){
    const event=events[i]
    if(event.seq!==i||typeof event.eventId!=='string'||!event.eventId||incoming.has(event.eventId))throw invalid()
    const prior=get(event.eventId)
    if(prior&&prior.seq<from)throw invalid()
    if(i<length&&(prior!==event||prior.seq!==i))fork=true
    incoming.add(event.eventId)
   }
   if(fork){
    // Mutable normalized fixtures may replace unconsumed event objects. Keep
    // this reader's admitted witnesses, then give its new branch a private map.
    // The other reader's lookup and already-published snapshots stay unchanged.
    const branch=ordered.slice(0,from)
    for(let i=from;i<events.length;i++)branch.push(events[i])
    return createAcceptedEventIndex().accept(branch,0)
   }
   for(let i=length;i<events.length;i++){
    const event=events[i]
    ordered.push(event)
    if(event.eventId!==recordedIdPrefix+i)opaque.set(event.eventId,event)
   }
   return index
  },
 })
 return index
}

// No recording-ID interning or document back-reference: this owner disappears
// with its exact document and live consumers. Readers qualify lookup by their
// own admitted length, not this shared index's potentially later boundary.
const indexes=new WeakMap<TraceDocument,WeakRef<AcceptedEventIndex>>()
export function acceptedEventIndex(trace:TraceDocument):AcceptedEventIndex {
 let index=indexes.get(trace)?.deref()
 if(!index){index=createAcceptedEventIndex();indexes.set(trace,new WeakRef(index))}
 return index
}
