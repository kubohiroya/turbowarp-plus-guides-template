import assert from 'node:assert/strict';
const id = 'kubohiroyakamishibai4';
const paths = {
    playback: 'dist/builder/generated/dsl4-playback-runtime-extension.js',
    authoring: 'dist/extensions/kubohiroyakamishibai4/authored.js',
    narrative: 'dist/builder/generated/dsl4-narrative-authoring-runtime-extension.js'
};
export function runtimeReference(version, profile, sha256) {
    assert.match(version, /^4\.0\.(0|[1-9]\d*)$/u, 'Expected an exact stable App release');
    assert.match(sha256, /^[0-9a-f]{64}$/u);
    assert(Object.hasOwn(paths, profile));
    const url = `https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-kamishibai-app@${version}/${paths[profile]}`;
    return {
        id,
        execution: 'unsandboxed',
        sha256,
        source: {
            type: 'remote-cacheable',
            url
        }
    };
}
export function bindRuntime(project, spec) {
    const { id } = spec;
    assert([
        'kubohiroyakamishibai4',
        'kubohiroyakamishibairuntime'
    ].includes(id));
    assert(project.extensions.includes(id), 'Missing Kamishibai extension');
    const manifest = project.turboWarpPlus ?? {
        schemaVersion: 1,
        extensions: []
    };
    assert.equal(manifest.schemaVersion, 1);
    const previous = manifest.extensions.find((entry)=>entry.id === id);
    if (previous) assert.deepEqual(previous, spec, 'Conflicting runtime reference');
    else manifest.extensions.push(spec);
    project.turboWarpPlus = manifest;
    if (project.extensionURLs) delete project.extensionURLs[id];
    if (project.turboWarpPlusProject) project.turboWarpPlusProject.sb3Format = 'plus';
}
