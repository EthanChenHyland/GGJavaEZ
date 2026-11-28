import type {Vec3,WorldAnchor} from '../contracts/world'
import {curvedPath,prepareConnectorRouting,roundedConnectorPoints,type ConnectorObstacle} from './connectorRouting'

type Route=(from:Vec3,to:Vec3,source?:WorldAnchor,target?:WorldAnchor,left?:boolean,departure?:Vec3)=>readonly Vec3[]
export interface ConnectorRouter {
 forBodies(bodies:readonly ConnectorObstacle[]):Route
 stats():{contexts:number;routes:number;computedRoutes:number}
}
const contextLimit=2,routeLimit=256
const geometry=(anchor:ConnectorObstacle|undefined)=>anchor
 ?[anchor.entityId,anchor.position,anchor.size,...(anchor.frontClearance===undefined?[]:[anchor.frontClearance])]
 :null

/** Only represented geometry and exact terminal coordinates determine a route.
 * Two bounded contexts support returning from inspection to the same World.
 * No scene, trace, runtime root, value or provenance record is retained here. */
export function createConnectorRouter():ConnectorRouter {
 const contexts=new Map<string,{route:Route;paths:Map<string,readonly Vec3[]>}>()
 let computedRoutes=0
 return{
  stats:()=>({contexts:contexts.size,routes:[...contexts.values()].reduce((count,context)=>count+context.paths.size,0),computedRoutes}),
  forBodies(bodies){
   // Preserve obstacle ordering: the bounded nearest-obstacle policy uses its
   // stable order for equal-distance ties. Clearance compares terminal IDs
   // only to find their own faces. A virtual cell may take the same physical
   // slot under a new recorded index, so key those comparisons by face group.
   const groups=new Map<string,string>()
   const obstacles=bodies.map(body=>{
    let group=groups.get(body.entityId)
    if(group===undefined){group=String(groups.size);groups.set(body.entityId,group)}
    return {...body,entityId:group}
   })
   const key=JSON.stringify(obstacles.map(geometry)),prior=contexts.get(key)
   const terminal=(anchor:WorldAnchor|undefined):WorldAnchor|undefined=>anchor&&{...anchor,entityId:groups.get(anchor.entityId)??'-1'}
   const bound=(route:Route):Route=>(from,to,source,target,left,departure)=>route(from,to,terminal(source),terminal(target),left,departure)
   if(prior){contexts.delete(key);contexts.set(key,prior);return bound(prior.route)}
   const {clears,corridor}=prepareConnectorRouting(obstacles),paths=new Map<string,readonly Vec3[]>()
   const route:Route=(from,to,source,target,left=false,departure)=>{
    const key=JSON.stringify([from,to,geometry(source),geometry(target),left,departure]),cached=paths.get(key)
    if(cached){paths.delete(key);paths.set(key,cached);return cached}
    // Exit/enter the real side of each information face. A right-hand chip
    // can receive a short curve without cutting across its own face first.
    const departureLeft=source?(left||from[0]<source.position[0]):left
    const arrivalSide=target&&to[0]>target.position[0]?1:-1
    let points=curvedPath(from,to,departureLeft,arrivalSide)
    if(source&&target&&(departure||!clears(points,source,target))){
     const detour=corridor(from,to,source,target,departure)
     let clearPath:Vec3[]|undefined
     for(const radius of [.35,.18,.08]){
      const rounded=roundedConnectorPoints(detour,radius)
      if(clears(rounded,source,target,departure)){clearPath=rounded;break}
     }
     points=clearPath??roundedConnectorPoints(detour)
    }
    const immutable=Object.freeze(points.map(point=>Object.freeze([...point]) as Vec3))
    computedRoutes++;paths.set(key,immutable)
    if(paths.size>routeLimit)paths.delete(paths.keys().next().value!)
    return immutable
   }
   contexts.set(key,{route,paths})
   if(contexts.size>contextLimit)contexts.delete(contexts.keys().next().value!)
   return bound(route)
  },
 }
}
