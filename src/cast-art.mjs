import assert from 'node:assert/strict';
export function drawingSize(svg) {
    const source = Buffer.from(svg).toString('utf8');
    assert.doesNotMatch(source, /<image|<script|<style|href=|url\(/, 'Draw the character with paths only');
    const size = source.match(/^<svg [^>]*?width="(\d+)" height="(\d+)"/);
    assert.ok(size, 'The character drawing needs a width and a height');
    assert.ok(source.includes(`viewBox="0 0 ${size[1]} ${size[2]}"`), 'The viewBox must match the size');
    return [
        Number(size[1]),
        Number(size[2])
    ];
}
