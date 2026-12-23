import { drawingSize } from './cast-art.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
export async function buildTalkAssets(root, course, lessons) {
    const output = path.join(root, 'docs/talk-lessons'), assets = path.join(output, 'assets');
    await mkdir(assets, {
        recursive: true
    });
    const hash = (bytes)=>createHash('md5').update(bytes).digest('hex');
    const zip = (files)=>zipSync(files, {
            mtime: new Date(1980, 0, 1)
        });
    for (const [actor, filename, name] of [
        [
            'pura',
            'pura-explain.svg',
            'プラ（講座）'
        ],
        [
            'moko',
            'moko-think.svg',
            'モコ（講座）'
        ]
    ]){
        const image = await readFile(path.join(import.meta.dirname, '../assets', filename));
        const assetId = hash(image), [width, height] = drawingSize(image);
        const target = {
            isStage: false,
            name,
            variables: {},
            lists: {},
            broadcasts: {},
            blocks: {},
            comments: {},
            currentCostume: 0,
            costumes: [
                {
                    assetId,
                    name,
                    md5ext: assetId + '.svg',
                    dataFormat: 'svg',
                    bitmapResolution: 1,
                    rotationCenterX: width / 2,
                    rotationCenterY: height / 2
                }
            ],
            sounds: [],
            volume: 100,
            visible: false,
            x: 0,
            y: 0,
            size: 9000 / Math.max(width, height),
            direction: 90,
            draggable: false,
            rotationStyle: "don't rotate"
        };
        await copyFile(path.join(import.meta.dirname, '../assets', filename), path.join(assets, filename));
        await writeFile(path.join(assets, actor + '.sprite3'), zip({
            'sprite.json': strToU8(JSON.stringify(target)),
            [assetId + '.svg']: image
        }));
    }
    await copyFile(path.join(import.meta.dirname, '../assets/moko-celebrate.svg'), path.join(assets, 'moko-celebrate.svg'));
}
