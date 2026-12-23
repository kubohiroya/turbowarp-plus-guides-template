// SPDX-License-Identifier: MPL-2.0
// No DOM or storage dependencies. Public practice questions, not secure exams.
export function judge(q, value) {
    if (q.type === 'task') return {status:'review', message:q.rubric};
    const invalid = {status:'invalid', message:'回答の形式を確認してください。'};
    let ok, feedback;
    if (q.type === 'number') {
        if (typeof value !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) ||
            !Number.isFinite(Number(value))) return invalid;
        const x = Number(value);
        const roundoff = Math.min(q.tolerance, Number.EPSILON * Math.max(Math.abs(x), Math.abs(q.answer)));
        ok = Math.abs(x-q.answer) <= q.tolerance + roundoff;
    } else {
        if (!Array.isArray(value) || !value.length || new Set(value).size !== value.length ||
            value.some(id => !q.options.some(o => o.id === id))) return invalid;
        if (q.type === 'order') {
            if (value.length !== q.options.length) return invalid;
            ok = q.before.every(([a,b]) => value.indexOf(a) < value.indexOf(b));
        } else {
            if (q.type === 'single' && value.length !== 1) return invalid;
            ok = value.length === q.answer.length && value.every(id => q.answer.includes(id));
            feedback = value.filter(id => !q.answer.includes(id)).map(id => q.options.find(o=>o.id===id).feedback).join(' ');
        }
    }
    return {status:ok?'correct':'retry', message:ok?q.explanation:(feedback || q.retry)};
}

export function attempt(q) {
    let turn = 1, result = null, hints = 0;
    return {
        submit(value, token) {
            if (token !== turn || result) return null;
            const r = judge(q,value);
            if (r.status !== 'invalid') result = r;
            return {...r, turn, hints};
        },
        hint() { return q.hints?.[hints] ? q.hints[hints++] : null; },
        reset() { result = null; return ++turn; }
    };
}
