import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {parse} from 'yaml';

const workflow = name => parse(readFileSync(new URL('../.github/workflows/' + name + '.yml', import.meta.url), 'utf8'));
const guard = "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')";
const permissions = {pages:'write', 'id-token':'write'};

test('Pages builds checked-in docs with read access and forwards only the verified artifact', () => {
    const docs = workflow('pages-docs');
    assert.deepEqual(Object.keys(docs.on), ['workflow_call']);
    const {build, deploy} = docs.jobs;
    assert.equal(build.if, guard);
    assert.deepEqual(build.permissions, {contents:'read', pages:'read'});
    assert.deepEqual(build.steps.filter(step => step.uses).map(step => step.uses), [
        'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
        'actions/jekyll-build-pages@44a6e6beabd48582f863aeeb6cb2151cc1716697',
        'actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf'
    ]);
    const upload = build.steps.at(-1);
    assert.equal(upload.id, 'upload');
    assert.equal(upload.with.path, './docs/_site');
    assert.equal(build.outputs.artifact_id, '${{ steps.upload.outputs.artifact_id }}');
    assert.equal(build.outputs.source, '${{ steps.mode.outputs.source }}');
    assert.equal(deploy.needs, 'build');
    assert.equal(deploy.if, "github.ref == 'refs/heads/main' && needs.build.outputs.source == 'workflow'");
    assert.equal(deploy.uses, './.github/workflows/pages-deploy.yml');
    assert.equal(deploy.with.artifact_id, '${{ needs.build.outputs.artifact_id }}');
    assert.deepEqual(deploy.permissions, permissions);
});

test('The docs check rejects missing Markdown output and changed localized files', t => {
    const {build} = workflow('pages-docs').jobs;
    const check = build.steps.at(-2).run;
    const cwd = mkdtempSync(join(tmpdir(), 'pages-check-'));
    t.after(() => rmSync(cwd, {recursive:true, force:true}));
    const files = ['index.html', 'en/work/unit 1.sb3', 'guide.md'];
    for (const dir of ['docs', 'docs/_site']) {
        mkdirSync(join(cwd, dir, 'en/work'), {recursive:true});
        for (const name of files) writeFileSync(join(cwd, dir, name), name);
    }
    const run = () => spawnSync('bash', ['-c',
        'git() { printf "%s\\0" "$INDEX" "$PROJECT" "$MARKDOWN"; }\n' + check
    ], {cwd, env:{INDEX:'docs/index.html', PROJECT:'docs/en/work/unit 1.sb3', MARKDOWN:'docs/guide.md'}}).status;
    assert.equal(run(), 1);
    writeFileSync(join(cwd, 'docs/_site/guide.html'), 'rendered');
    assert.equal(run(), 0);
    writeFileSync(join(cwd, 'docs/_site/en/work/unit 1.sb3'), 'different');
    assert.equal(run(), 1);
});

test('Pages deploys only from main using the Node 24 script and a checked artifact ID', () => {
    const shared = workflow('pages-deploy');
    assert.deepEqual(Object.keys(shared.on), ['workflow_call']);
    const input = shared.on.workflow_call.inputs.artifact_id;
    assert.equal(input.required, true);
    assert.equal(input.type, 'string');
    const {deploy} = shared.jobs;
    assert.equal(deploy.if, guard);
    assert.deepEqual(deploy.permissions, permissions);
    assert.equal(deploy.environment.name, 'github-pages');
    assert.equal(deploy.environment.url, '${{ steps.deployment.outputs.page_url }}');
    assert.equal(deploy.steps.length, 2);
    const [check, action] = deploy.steps;
    assert.equal(action.id, 'deployment');
    assert.equal(action.uses, 'actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3');
    assert.equal(action.env.PAGES_ARTIFACT_ID, '${{ inputs.artifact_id }}');
    assert.equal(action.with.debug, false);
    for (const source of ['workflow', 'legacy', 'unknown', 'error']) {
        const result = spawnSync('bash', ['-c', 'gh() { echo "$SOURCE"; test "$SOURCE" != error; }\n' + check.run],
            {env:{SOURCE:source, GITHUB_REPOSITORY:'example/course'}});
        assert.equal(result.status === 0, source === 'workflow', source);
    }
});

// Exercise the script embedded in the workflow with no runner credentials or network.
function pagesRun(statuses, artifact = '12345678900') {
    const {deploy} = workflow('pages-deploy').jobs;
    const script = deploy.steps.find(step => step.id === 'deployment').with.script;
    const runner = Object.assign(new EventEmitter(), {env:{PAGES_ARTIFACT_ID:artifact}});
    const calls = [];
    const outputs = {};
    let elapsed = 0;
    const route = '/repos/{owner}/{repo}/pages/deployments';
    const context = {repo:{owner:'example', repo:'guide'}, sha:'a'.repeat(40)};
    const core = {
        getIDToken: async () => 'mock-oidc',
        setOutput: (name, value) => { outputs[name] = value; }
    };
    const github = {request: async (method, params) => {
        calls.push(method);
        assert.equal(params.owner, context.repo.owner);
        assert.equal(params.repo, context.repo.repo);
        if (method === 'POST ' + route) {
            assert.equal(params.artifact_id, 12345678900);
            assert.equal(params.oidc_token, 'mock-oidc');
            assert.equal(params.pages_build_version, context.sha);
            return {data:{id:42, page_url:'https://example.test/guide/'}};
        }
        assert.equal(params.pages_deployment_id, 42);
        if (method === 'POST ' + route + '/{pages_deployment_id}/cancel') return {};
        assert.equal(method, 'GET ' + route + '/{pages_deployment_id}');
        const status = statuses.shift() ?? 'deploying';
        if (typeof status === 'number') throw Object.assign(new Error('HTTP ' + status), {status});
        return {data:{status}};
    }};
    const result = runInNewContext('(async () => {' + script + '})()', {
        github, context, core, process:runner, AbortSignal,
        Date:{now: () => elapsed},
        setTimeout: (resume, ms) => { elapsed += ms; resume(); }
    });
    return {result, calls, outputs, runner};
}

test('Pages retries a temporary status error without creating a second deployment', async () => {
    const {result, calls, outputs, runner} = pagesRun([503, 'deploying', 'succeed']);
    await result;
    assert.deepEqual(calls.map(call => call.split(' ')[0]), ['POST', 'GET', 'GET', 'GET']);
    assert.deepEqual(outputs, {page_url:'https://example.test/guide/'});
    assert.deepEqual(runner.eventNames(), []);
});

test('Pages rejects missing artifacts, permanent errors and failed deployments', async () => {
    const invalid = pagesRun([], '');
    await assert.rejects(invalid.result, /Invalid Pages artifact ID/);
    assert.deepEqual(invalid.calls, []);
    for (const status of [403, 'deployment_failed', 'deployment_content_failed', 'deployment_cancelled', 'deployment_lost']) {
        const {result, outputs, calls} = pagesRun([status]);
        await assert.rejects(result, new RegExp(String(status)));
        assert.deepEqual(outputs, {});
        assert.equal(calls.length, 2);
    }
});

test('Pages cancels a deployment that does not finish before the deadline', async () => {
    const {result, outputs, calls} = pagesRun([]);
    await assert.rejects(result, /timed out/);
    assert.match(calls.at(-1), /^POST .*\/cancel$/);
    assert.deepEqual(outputs, {});
});
