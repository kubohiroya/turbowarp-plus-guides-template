// SPDX-License-Identifier: MPL-2.0
// Shared authoring helpers; lesson text and exercises stay in their owning course.
import assert from 'node:assert/strict';
/** @typedef {{opcode: string, inputs?: object, fields?: object, mutation?: object, shadow?: boolean, numberShadow?: boolean, id?: string}} Block */

export const block = (opcode, inputs = {}, fields = {},
    extra = {}) => ({opcode, inputs, fields, ...extra});
/** Give a block a stable ID so a lesson line can point at it (`point: {block: id}`). */
export const named = (id, spec) => ({...spec, id});

export class SpriteBuilder {
    target;
    serial = 0;
    prefix;
    constructor(id, title) {
        this.prefix = id;
        this.target = {isStage: false, name: '講座：' + title, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {},
            currentCostume: 0, costumes: [], sounds: [], volume: 100, visible: true, x: 0, y: 0,
            size: 35, direction: 90, draggable: false, rotationStyle: "don't rotate"};
    }
    id(kind = 'block') {return this.prefix + '-' + kind + '-' + ++this.serial;}
    variable(name, value = 0) {
        const id = this.prefix + '-variable-' + name;
        this.target.variables[id] = [name, value]; return [name, id];
    }
    list(name) {
        const id = this.prefix + '-list-' + name;
        this.target.lists[id] = [name, []]; return [name, id];
    }
    message(name) {
        const id = this.prefix + '-message-' + name; this.target.broadcasts[id] = name; return [name, id];
    }
    read(name) {return block('data_variable', {}, {VARIABLE: [name, this.prefix + '-variable-' + name]});}
    set(name, value) {return block('data_setvariableto', {VALUE: value}, {VARIABLE: [name, this.prefix + '-variable-' + name]});}
    change(name, value) {return block('data_changevariableby', {VALUE: value}, {VARIABLE: [name, this.prefix + '-variable-' + name]});}
    add(name, value) {return block('data_addtolist', {ITEM: value}, {LIST: [name, this.prefix + '-list-' + name]});}
    clear(name) {return block('data_deletealloflist', {}, {LIST: [name, this.prefix + '-list-' + name]});}
    send(message, wait = false) {return block(wait ? 'event_broadcastandwait' : 'event_broadcast', {BROADCAST_INPUT: {primitive: [11, ...message]}});}
    receive(message) {return block('event_whenbroadcastreceived', {}, {BROADCAST_OPTION: message});}
    key(value = 'g') {return block('event_whenkeypressed', {}, {KEY_OPTION: [value, null]});}
    say(value) {return block('looks_say', {MESSAGE: value});}
    argument(name) {return block('argument_reporter_string_number', {}, {VALUE: [name, null]});}
    procedure(name, args, defaults, body, x = 420, y = 40,
        names = {}) {
        assert.ok(!names.inputs || names.inputs.length === args.length, name + ': one input name per argument');
        const ids = names.inputs ?? args.map((_, i) => this.prefix + '-argument-' + name + '-' + i);
        const proccode = name + args.map(() => ' %s').join('');
        const mutation = {tagName: 'mutation', children: [], proccode, argumentids: JSON.stringify(ids), warp: 'false'};
        const prototype = block('procedures_prototype', Object.fromEntries(args.map((arg, i) => [ids[i], {...this.argument(arg), shadow: true}])), {},
            {shadow: true, mutation: {...mutation, argumentnames: JSON.stringify(args), argumentdefaults: JSON.stringify(defaults)}});
        const definition = block('procedures_definition', {custom_block: prototype});
        this.stack([names.definition ? named(names.definition, definition) : definition, ...body], x, y);
        // TurboWarp marks reporter calls with return type 1. The prototype stays unchanged.
        const callMutation = names.reporter ? {...mutation, return: '1'} : mutation;
        return (...values) => block('procedures_call', Object.fromEntries(ids.map((id, i) => [id, values[i]])), {}, {mutation: callMutation});
    }
    compile(spec, parent) {
        const id = spec.id ?? this.id();
        assert.ok(!this.target.blocks[id], 'Duplicate block ID: ' + id);
        const result = {opcode: spec.opcode, next: null, parent, inputs: {}, fields: spec.fields || {}, shadow: !!spec.shadow, topLevel: parent === null};
        if (spec.mutation) result.mutation = spec.mutation;
        this.target.blocks[id] = result;
        for (const [name, value] of Object.entries(spec.inputs || {})) {
            if (Array.isArray(value)) {
                const first = this.sequence(value, id); if (first) result.inputs[name] = [2, first];
            } else if (value && typeof value === 'object' && 'primitive' in value) result.inputs[name] = [1, value.primitive];
            else if (value && typeof value === 'object' && 'opcode' in value) {
                const input = value ;
                const child = this.compile(input, id);
                // Keep an editable number field when the learner pulls the reporter out.
                result.inputs[name] = input.numberShadow ? [3, child, [4, '']] : [input.shadow ? 1 : 2, child];
            } else result.inputs[name] = [1, [typeof value === 'number' ? 4 : 10, String(value ?? '')]];
        }
        return id;
    }
    sequence(specs, parent) {
        let first = null, previous = parent;
        for (const spec of specs) {
            const id = this.compile(spec, previous);
            if (first) this.target.blocks[previous].next = id; else first = id;
            previous = id;
        }
        return first;
    }
    stack(specs, x = 30, y = 40) {
        const id = this.sequence(specs, null); if (id) Object.assign(this.target.blocks[id], {x, y}); return id;
    }
    note(text, bounds) {
        this.target.comments[this.id('note')] = {blockId: null, ...bounds, minimized: false, text};
    }
}

export const equals = (a, b) => block('operator_equals', {OPERAND1: a, OPERAND2: b});
export const plus = (a, b) => block('operator_add', {NUM1: a, NUM2: b});
export const times = (a, b) => block('operator_multiply', {NUM1: a, NUM2: b});
export const wait = (seconds) => block('control_wait', {DURATION: seconds});
export const repeat = (count, body) => block('control_repeat', {TIMES: count, SUBSTACK: body});
export const when = (condition, body, otherwise) => block(otherwise ? 'control_if_else' : 'control_if',
    {CONDITION: condition, SUBSTACK: body, ...(otherwise ? {SUBSTACK2: otherwise} : {})});
export const clone = () => block('control_create_clone_of', {CLONE_OPTION: block('control_create_clone_of_menu', {}, {CLONE_OPTION: ['_myself_', null]}, {shadow: true})});
