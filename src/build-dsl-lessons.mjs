import {installPlayback} from './playback.mjs';
import {loadActivities} from './activity-source.mjs';
import { drawingSize } from './cast-art.mjs';
import assert from 'node:assert/strict';
import { bindRuntime, runtimeReference } from './kamishibai-loader.mjs';
import { createHash } from 'node:crypto';
import {copyStory,inspectionStory} from './inspection.mjs';
import {tmpdir} from 'node:os';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate';
import YAML from 'yaml';
import { appBasePath, readAppRelease } from './app-dependency.mjs';
import { readCourse } from './lesson-dsl.mjs';
const root = process.cwd();
import { installPractice, screenState } from './practice.mjs';
import { translator } from './ui.mjs';
const sha = (data, algorithm = 'sha256')=>createHash(algorithm).update(data).digest('hex');
const zip = (files)=>zipSync(files, {
        mtime: new Date(1980, 0, 1)
    });
const literal = (value)=>[
        1,
        [
            10,
            value
        ]
    ];
const block = (opcode, next, parent, inputs = {}, fields = {}, topLevel = false)=>({
        opcode,
        next,
        parent,
        inputs,
        fields,
        shadow: false,
        topLevel,
        ...topLevel ? {
            x: 40,
            y: 240
        } : {}
    });
const escape = (text)=>text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function lessonWorkspace(project, providerId, documentId, practiceName) {
    const signature = JSON.stringify(project.targets.map((target)=>JSON.stringify([
            target.isStage,
            target.isStage ? 'Stage' : target.name,
            target.costumes[0]?.assetId ?? ''
        ])).sort());
    return {
        version: 1,
        savedAt: Date.UTC(2026, 11, 13),
        slices: {
            workspace: {
                version: 1,
                project: signature,
                grid: {
                    root: {
                        type: 'branch',
                        data: [
                            {
                                type: 'leaf',
                                data: {
                                    id: 'lesson-group',
                                    views: [
                                        'lesson-source',
                                        'lesson-practice'
                                    ],
                                    activeView: 'lesson-practice'
                                },
                                size: 660
                            },
                            {
                                type: 'leaf',
                                data: {
                                    id: 'lesson-stage',
                                    views: [
                                        'tw-plus-stage-display'
                                    ],
                                    activeView: 'tw-plus-stage-display'
                                },
                                size: 340
                            }
                        ],
                        size: 700
                    },
                    width: 1000,
                    height: 700,
                    orientation: 'HORIZONTAL'
                },
                activeGroup: 'lesson-group',
                editingView: 'lesson-practice',
                panels: {
                    'lesson-source': {
                        kind: 'document',
                        providerId,
                        documentId
                    },
                    'lesson-practice': {
                        kind: 'sprite',
                        name: practiceName,
                        stage: false,
                        section: 0,
                        pane: {
                            code: {
                                scale: 0.45,
                                x: 0,
                                y: 50
                            }
                        }
                    },
                    'tw-plus-stage-display': {
                        kind: 'stage'
                    }
                },
                stageDrawer: {
                    open: false,
                    selected: false,
                    pinned: false,
                    width: 490
                }
            }
        }
    };
}
function installWait(stage, message, spec, index, label) {
    const prefix = 'guide' + index, variable = prefix + 'Result';
    const b = (name)=>prefix + name;
    stage.broadcasts[prefix] = message;
    stage.variables[variable] = [
        label + index,
        ''
    ];
    Object.assign(stage.blocks, {
        [b('Hat')]: block('event_whenbroadcastreceived', b('Result'), null, {}, {
            BROADCAST_OPTION: [
                message,
                prefix
            ]
        }, true),
        [b('Result')]: block('data_setvariableto', b('Guard'), b('Hat'), {
            VALUE: [
                3,
                b('Wait'),
                [
                    10,
                    ''
                ]
            ]
        }, {
            VARIABLE: [
                label + index,
                variable
            ]
        }),
        [b('Wait')]: block('kubohiroyaeditorguide_showAndWait', null, b('Result'), {
            TARGET: literal(spec.target),
            MESSAGE: literal(spec.message),
            ACTION: literal(spec.action)
        }),
        [b('Guard')]: block('control_if', null, b('Result'), {
            CONDITION: [
                2,
                b('Not')
            ],
            SUBSTACK: [
                2,
                b('Stop')
            ]
        }),
        [b('Not')]: block('operator_not', null, b('Guard'), {
            OPERAND: [
                2,
                b('Completed')
            ]
        }),
        [b('Completed')]: block('operator_equals', null, b('Not'), {
            OPERAND1: [
                3,
                b('Value'),
                [
                    10,
                    ''
                ]
            ],
            OPERAND2: literal('completed')
        }),
        [b('Value')]: block('data_variable', null, b('Completed'), {}, {
            VARIABLE: [
                label + index,
                variable
            ]
        }),
        [b('Stop')]: {
            ...block('control_stop', null, b('Guard'), {}, {
                STOP_OPTION: [
                    'all',
                    null
                ]
            }),
            mutation: {
                tagName: 'mutation',
                children: [],
                hasnext: 'false'
            }
        }
    });
}
function board(hint) {
    return strToU8('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#eef2fb"/><rect width="480" height="68" fill="#343c78"/><text x="18" y="340" font-family="sans-serif" font-size="12" fill="#343c78">' + hint + '</text></svg>');
}
const blankCostume = strToU8('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>');
import {installPopout} from './popout.mjs';
export {guideTargets} from './popout.mjs';
/** Without a translation (see locale-course.mjs) this builds the Japanese course into docs/work. */
export async function buildDslLessons(translation) {
    const { course, lessons } = translation ?? await readCourse(root);
    const recording=process.env.PURA_CLASSROOM==='1'?translation?.items??await loadActivities(root,lessons):null;
    const { locale, storyRoot = path.join(root, 'story') } = translation ?? {}, t = translator(locale);
    const docs = path.join(root, 'docs', locale ?? ''), output = path.join(docs, 'work');
    const appRoot = process.env.KAMISHIBAI_APP_ROOT ? path.resolve(process.env.KAMISHIBAI_APP_ROOT) : path.join(root, 'node_modules/@kubohiroya/turbowarp-kamishibai-app');
    const release = await readAppRelease(root), base = await readFile(appBasePath(release.version, root));
    assert.equal(sha(base), release.artifact.sha256);
    assert.equal(base.length, release.artifact.size);
    assert.equal(JSON.parse(await readFile(path.join(appRoot, 'package.json'), 'utf8')).version, release.version);
    const runtime = await readFile(path.join(appRoot, 'dist/builder/generated/dsl4-playback-runtime-extension.js'), 'utf8');
    const playback = runtimeReference(release.version, 'playback', sha(runtime));
    assert.ok(runtime.includes('Kamishibai capabilities: direct-story-start-v1'), 'The pinned Kamishibai App must provide direct-story-start-v1.');
    const { buildDsl4RuntimeComponent, createDsl4ProductionSourceFrontend, dsl4CliDefaultLimits } = await import(pathToFileURL(path.join(appRoot, 'dist/builder/index.js')).href);
    const schema = JSON.parse(await readFile(path.join(appRoot, 'schema/dsl-4.schema.json'), 'utf8'));
    await mkdir(output, {
        recursive: true
    });
    const jobs = lessons.map((lesson)=>({
            name: lesson.entry.id,
            sourcePath: lesson.entry.source,
            source: lesson.source,
            document: lesson.document,
            waits: lesson.presentation.operationWaits,
            lessons: [
                lesson
            ]
        }));
    const records = [];
    for (const job of jobs){
        const files = unzipSync(base);
        const project = JSON.parse(strFromU8(files['project.json'])), stage = project.targets[0];
        stage.blocks.titleFlagShow.opcode = 'kubohiroyakamishibai4_kubohiroyakamishibairuntime4__startStory';
        delete stage.blocks.titleStageClick;
        delete stage.blocks.titleStageClickClose;
        const addAsset = (name, data, format, center)=>{
            const assetId = sha(data, 'md5'), md5ext = `${assetId}.${format}`;
            files[md5ext] = data;
            return {
                name,
                assetId,
                md5ext,
                dataFormat: format,
                bitmapResolution: 1,
                rotationCenterX: center[0],
                rotationCenterY: center[1]
            };
        };
        stage.costumes.push(addAsset('board', board(t('ステージをクリックして進む　Space で一時停止・再生')), 'svg', [
            240,
            180
        ]));
        stage.currentCostume = stage.costumes.length - 1;
        Object.entries(job.waits).forEach(([message, spec], i)=>installWait(stage, message, spec, i, t('講座の操作結果')));
        const practiceName = await installPractice(root, job.lessons[0], project, files, { docs, t });
        for (const [actor, costume, filename] of [
            [
                'Pura',
                'PuraExplain',
                'pura-explain.svg'
            ],
            [
                'Moko',
                'MokoThink',
                'moko-think.svg'
            ]
        ]){
            const archive = unzipSync(await readFile(path.join(root, 'docs/talk-lessons/assets', actor.toLowerCase() + '.sprite3')));
            const sprite = JSON.parse(strFromU8(archive['sprite.json']));
            const image = await readFile(path.join(import.meta.dirname, '../assets', filename));
            sprite.name = actor;
            sprite.visible = false;
            sprite.costumes = [
                addAsset(costume, image, 'svg', drawingSize(image).map((n)=>n / 2))
            ];
            if (actor === 'Moko') {
                const image = await readFile(path.join(import.meta.dirname, '../assets/moko-celebrate.svg'));
                sprite.costumes.push(addAsset('MokoCelebrate', image, 'svg', drawingSize(image).map((n)=>n / 2)));
            }
            project.targets.push(sprite);
        }
        const heading = structuredClone(project.targets.at(-1));
        Object.assign(heading, {
            name: 'Heading',
            visible: false,
            blocks: {},
            variables: {},
            lists: {},
            broadcasts: {},
            comments: {},
            costumes: [
                addAsset('Heading', blankCostume, 'svg', [
                    1,
                    1
                ])
            ],
            currentCostume: 0,
            sounds: [],
            layerOrder: project.targets.length,
            x: 0,
            y: 146,
            size: 100,
            direction: 90,
            draggable: false
        });
        project.targets.push(heading);
        if (Object.values(project.targets).some((target)=>Object.values(target.blocks).some((b)=>b.opcode.startsWith('kubohiroyaeditorguide_')))) project.extensions = [
            ...new Set([
                ...project.extensions,
                'kubohiroyaeditorguide'
            ])
        ];
        project.meta.agent = 'Pura and Moko / editable tutorial DSL';
        files['project.json'] = strToU8(JSON.stringify(project));
        const sourceName = path.basename(job.sourcePath);
        const composed = inspectionStory(job.lessons[0], project,
            schema.$defs.choiceButton?.properties?.inspectData && runtime.includes('TW_INSPECT_DATA'));
        const temporary = composed && await mkdtemp(path.join(tmpdir(), 'pura-inspect-'));
        let result;
        try {
            if (temporary) {
                job.source = composed;
                await copyStory(path.dirname(path.join(storyRoot, job.sourcePath)), temporary, sourceName, composed);
            }
            result = await buildDsl4RuntimeComponent({
                baseSb3Bytes: zip(files),
                projectRoot: temporary || path.dirname(path.join(storyRoot, job.sourcePath)),
                sourceManifest: {
                    formatVersion: 1,
                    mode: 'external',
                    sourceId: sourceName,
                    path: sourceName
                },
                sourceFrontend: createDsl4ProductionSourceFrontend(schema, {
                    narrativeControlEnabled: true
                }),
                controlProfile: 'tutorial',
                historyNavigationAvailable: true,
                channel: 'bundled',
                ...dsl4CliDefaultLimits,
                featureFlags: {
                    dsl4Runtime: true,
                    dsl4AppShell: true,
                    dsl4BroadcastMessageAndWait: true,
                    dsl4NarrativeControl: true,
                    dsl4TurboWarpActionSurface: true,
                    dsl4SpeechAdvanceTypewriter: true
                },
                replaceExisting: true,
                distributionProfile: 'source',
                embeddedSourceDocuments: true
            });
        } finally {
            if (temporary) await rm(temporary, {recursive:true,force:true});
        }
        const built = unzipSync(result.bytes), builtProject = JSON.parse(strFromU8(built['project.json']));
        builtProject.extensionStorage.kubohiroyakamishibai4.components.kubohiroyakamishibairuntime4.application.startup = 'story';
        installPopout(builtProject, job.lessons, new Map([[job.name, {name: practiceName, prefix: ''}]]));
        if(recording) installPlayback(builtProject,course,job.lessons,recording);
        bindRuntime(builtProject, playback);
        built['project.json'] = strToU8(JSON.stringify(builtProject));
        const hat = Object.values(builtProject.targets[0].blocks).find((b)=>b.opcode.endsWith('__embeddedYamlRoot'));
        assert.ok(hat, 'Missing editable source root');
        const reference = hat.fields.DOCUMENT[0].split(':');
        assert.equal(reference.length, 4);
        assert.equal(reference[0], 'tw-embedded-yaml');
        const screen = lessonWorkspace(builtProject, decodeURIComponent(reference[2]), decodeURIComponent(reference[3]), practiceName);
        // Keep the variables that installPractice chose for the variable panel beside the layout of the lesson.
        const chosen = files[screenState] && JSON.parse(strFromU8(files[screenState])).slices.variablePanel;
        if (chosen) screen.slices.variablePanel = chosen;
        built[screenState] = strToU8(JSON.stringify(screen));
        const bytes = zip(built), filename = job.name + '-4.0.sb3';
        await writeFile(path.join(output, filename), bytes);
        await writeFile(path.join(output, job.name + '.k4.yml'), job.source);
        records.push({
            filename,
            bytes: bytes.length,
            sha256: sha(bytes),
            source: locale ? `docs/${locale}/work/${job.name}.k4.yml` : 'story/' + job.sourcePath,
            sourceSha256: sha(job.source),
            sections: Object.keys(job.document.scenes).length,
            speeches: job.lessons.reduce((n, l)=>n + l.manifest.sections.reduce((n, s)=>n + s.steps.length, 0), 0),
            targets: builtProject.targets.map((t)=>t.name),
            operationWaits: Object.keys(job.waits).length
        });
        console.log(`${course.id}: ${filename} (${bytes.length} bytes)`);
    }
    const manifest = {
        version: 1,
        course: course.id,
        app: {
            version: release.version,
            baseSha256: release.artifact.sha256,
            runtimeSha256: playback.sha256,
            runtimeUrl: playback.source.url,
            requiredCapability: 'direct-story-start-v1'
        },
        artifacts: records
    };
    await writeFile(path.join(output, 'dsl-build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(path.join(output, 'build-manifest.json'), JSON.stringify({
        ...manifest,
        formatVersion: 1,
        title: course.title,
        app: release,
        runtime: manifest.app
    }, null, 2) + '\n');
}
