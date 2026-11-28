import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { TraceEvent } from '../contracts/runtime';
import type { WorldAnchor } from '../contracts/world';
import { loadPersonTrace } from '../examples/traces';
import { generateRawTrace } from '../testing/traceGen';
import { normalizeTrace } from '../instrumentation/normalize';
import { computeArrayWindow } from './arrayWindow';
import { createLayoutEngine } from './layoutEngine';
import { world } from '../theme/tokens';
const intersects = (a: WorldAnchor, b: WorldAnchor) => a.position.every((v, axis) => Math.abs(v - b.position[axis]) < (a.size[axis] + b.size[axis]) / 2 - 1e-6);
function generated(seed: number) {
    const raw = generateRawTrace({ seed, rawEvents: 35, classes: 3, maxDepth: 5, callRate: .4, allocateRate: .65 });
    return normalizeTrace(raw.rawEvents, raw.manifest, { status: 'complete', exitCode: 0, diagnostic: null }).trace;
}
describe('first-observation spatial layout', () => {
    it('retains omitted declaring groups, clears observed absent groups and only adds newly fitting ports', () => {
        const slot=(index:number,declaringClass?:string)=>({id:`field/${index}`,name:`field${index}`,javaType:'int',declaringClass,value:{kind:'primitive' as const,javaType:'int',value:index}});
        // Explicit normalized unit records, with two inherited declaring groups.
        const records=[
            {type:'ALLOCATE_OBJECT',objectId:'grouped',displayId:1,className:'Child',metadata:{ownership:'PROJECT'},fields:[slot(0,'Base'),slot(1,'Child'),slot(2,'Base'),slot(3,'Child')]},
            {type:'OBJECT_OBSERVE',objectId:'grouped',fields:[slot(0),slot(4)]},
            {type:'OBJECT_OBSERVE',objectId:'grouped',fields:[slot(1),slot(2),slot(3),slot(4)]},
        ];
        const events=records.map((record,seq)=>({...record,seq,eventId:`unit/layout-groups/${seq}`,source:null,label:'Observed groups',importance:'normal'})) as TraceEvent[];
        const engine=createLayoutEngine();engine.append(events.slice(0,1));
        const initial=engine.state,anchor=initial.anchors.grouped,original=JSON.stringify(initial);
        engine.append(events.slice(0,2));
        expect(engine.state.anchors.grouped.ports['field/4']).toBeUndefined();
        engine.append(events);
        const final=engine.state.anchors.grouped;
        expect(final.position).toEqual(anchor.position);expect(final.size).toEqual(anchor.size);
        for(const[id,port]of Object.entries(anchor.ports))expect(final.ports[id]).toEqual(port);
        expect(final.ports['field/4']).toEqual([anchor.position[0]+anchor.size[0]/2,anchor.position[1]+anchor.size[1]/2-world.object.header-world.object.row*4.5,anchor.position[2]+anchor.size[2]/2+.06]);
        expect(JSON.stringify(initial)).toBe(original);
        const batch=createLayoutEngine();batch.append(events);expect(batch.state).toEqual(engine.state);
    });
    it('Property 20: append never changes any reserved body or existing port (100 runs)', () => {
        fc.assert(fc.property(fc.integer({ min: 1, max: 100000 }), seed => {
            const trace = generated(seed), engine = createLayoutEngine();
            for (let end = 1; end <= trace.events.length; end++) {
                const prior = engine.state;
                engine.append(trace.events.slice(0, end));
                for (const [id, anchor] of Object.entries(prior.anchors)) {
                    const next = engine.state.anchors[id];
                    expect(next.position).toEqual(anchor.position);
                    expect(next.size).toEqual(anchor.size);
                    for (const [slot, port] of Object.entries(anchor.ports))
                        expect(next.ports[slot]).toEqual(port);
                }
            }
            const batch = createLayoutEngine();
            batch.append(trace.events);
            expect(engine.state).toEqual(batch.state);
        }), { numRuns: 100 });
    });
    it('Property 21: real call trees descend below callers and occupy separate deck slots (100 runs)', () => {
        fc.assert(fc.property(fc.integer({ min: 1, max: 100000 }), seed => {
            const trace = generated(seed), engine = createLayoutEngine();
            engine.append(trace.events);
            const frames = Object.values(engine.state.anchors).filter(a => a.region === 'stack');
            for (let i = 0; i < frames.length; i++) {
                expect(frames[i].size[0]).toBe(4.8);
                for (let j = i + 1; j < frames.length; j++)
                    expect(intersects(frames[i], frames[j])).toBe(false);
            }
            for (const entry of trace.events)
                if (entry.type === 'ENTER_METHOD' && entry.callerFrameId) {
                    const parent = engine.state.anchors[entry.callerFrameId], child = engine.state.anchors[entry.frameId];
                    expect(child.position[1] + child.size[1] / 2).toBeLessThan(parent.position[1] + parent.size[1] / 2);
                }
        }), { numRuns: 100 });
    });
    it('Property 22: statement locations never choose frame geometry (100 runs)', () => {
        fc.assert(fc.property(fc.integer({ min: 1, max: 100000 }), seed => {
            const trace = generated(seed), a = createLayoutEngine(), b = createLayoutEngine();
            a.append(trace.events);
            b.append(trace.events.map(e => ({ ...e, source: e.source ? { ...e.source, line: 1 + seed % 400 } : null })));
            expect(a.state).toEqual(b.state);
        }), { numRuns: 100 });
    });
    it('Property 23: project heap, library summaries and stack reservations stay separate (100 runs)', () => {
        fc.assert(fc.property(fc.integer({ min: 1, max: 100000 }), seed => {
            const trace = generated(seed), engine = createLayoutEngine();
            engine.append(trace.events);
            const anchors = Object.values(engine.state.anchors), heap = anchors.filter(a => a.region === 'heap'), frames = anchors.filter(a => a.region === 'stack');
            for (let i = 0; i < heap.length; i++) {
                expect(heap[i].position[0] - heap[i].size[0] / 2).toBeGreaterThanOrEqual(5.8 - 1e-9);
                for (const frame of frames)
                    expect(frame.position[0] + frame.size[0] / 2).toBeLessThan(heap[i].position[0] - heap[i].size[0] / 2);
                for (let j = i + 1; j < heap.length; j++)
                    expect(intersects(heap[i], heap[j])).toBe(false);
            }
            for (const library of anchors.filter(a => a.region === 'library')) {
                expect(library.size).toEqual([4.2, 2.4, 1.6]);
                expect(library.position[2] + library.size[2] / 2).toBeLessThanOrEqual(-3.15);
            }
        }), { numRuns: 100 });
    });
    it('Property 24: canonical small-array anchors equal semantic window cell geometry (100 runs)', () => {
        fc.assert(fc.property(fc.integer({ min: 0, max: 128 }), length => {
            const event: TraceEvent = { eventId: 'opaque/allocation', seq: 0, type: 'ALLOCATE_ARRAY', objectId: 'a', displayId: 9, elementType: 'int', length, elements: [], source: { fileId: 'f', line: 1 }, label: 'allocate', importance: 'normal' };
            const engine = createLayoutEngine();
            engine.append([event]);
            const parent = engine.state.anchors.a, window = computeArrayWindow({ recordingId: 'r', arrayId: 'a', recordedLength: length, nominalCellBudget: 128, anchor: parent });
            for (const [id, mapping] of window.mapping) {
                expect(engine.state.anchors[id].position).toEqual(mapping.anchor.position);
                expect(engine.state.anchors[id].size).toEqual(mapping.anchor.size);
                expect(parent.ports[id]).toEqual(mapping.port);
            }
        }), { numRuns: 100 });
    });
    it('rejects cursor-like rewind attempts and returns the same snapshot until append', () => {
        const engine = createLayoutEngine(), trace = loadPersonTrace();
        engine.append(trace.events);
        expect(engine.state).toBe(engine.state);
        expect(() => engine.append(trace.events, 0)).toThrow('Layout append expected');
        expect(() => engine.append([])).toThrow('discard accepted');
    });
    const terminalEvents = [
        { type: 'PROGRAM_END' },
        { type: 'PROGRAM_ABORT', reason: 'program_crashed', message: 'Fixture aborted' },
        { type: 'CAPTURE_STOP', recording: { state: 'STOPPED_LIMIT', reason: 'Fixture limit', budget: 'events', lastRecordedSeq: 0, executionContinued: true } },
    ] as const;
    it.each(terminalEvents)('keeps the published layout and can extend a standalone prefix after $type', terminal => {
        const { events } = loadPersonTrace();
        const split = events.findIndex(event => event.type === 'ALLOCATE_OBJECT');
        expect(split).toBeGreaterThan(0);
        const prefix = events.slice(0, split);
        const closing: TraceEvent = { ...terminal, seq: split, eventId: 'layout/terminal', source: null, label: 'Close layout', importance: 'normal' };
        const closedEvents = [...prefix, closing];
        const engine = createLayoutEngine();
        engine.append(prefix);
        const live = engine.state, serialized = JSON.stringify(live);
        engine.append(closedEvents, split);
        const closed = engine.state;
        expect(engine.length).toBe(closedEvents.length);
        expect(JSON.stringify(closed)).toBe(serialized);
        for (const [id, anchor] of Object.entries(live.anchors)) expect(closed.anchors[id]).toBe(anchor);
        for (const [id, entry] of Object.entries(live.placement)) expect(closed.placement[id]).toBe(entry);
        engine.append([...closedEvents]);
        expect(engine.state).toBe(closed);

        // Layout also accepts synthetic sequences without runtime validation.
        const extended = [...closedEvents, ...events.slice(split).map(event => ({ ...event, seq: event.seq + 1 }))];
        engine.append(extended, closedEvents.length);
        const batch = createLayoutEngine();
        batch.append(extended);
        expect(JSON.stringify(engine.state)).toBe(JSON.stringify(batch.state));
        expect(JSON.stringify(closed)).toBe(serialized);
        expect(engine.state.regions.stack).toEqual(batch.state.regions.stack);
        for (const [id, anchor] of Object.entries(closed.anchors)) {
            expect(engine.state.anchors[id].position).toBe(anchor.position);
            expect(engine.state.anchors[id].size).toBe(anchor.size);
        }
    });
});
