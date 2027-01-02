// SPDX-License-Identifier: MPL-2.0
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import YAML from 'yaml';
import {loadActivities} from './activity-source.mjs';
import {revisionOf} from './activity-page.mjs';

// Specialist and introductory courses use different presentation formats.
// Only read the common source dialogue and public identifiers.
export async function catalog(roots) {
    const courses=[];
    for(const root of roots) {
        const read=file=>readFile(join(root,'story',file),'utf8');
        const course=JSON.parse(await read('course.json'));
        if(courses.some(c=>c.id===course.id)) throw Error('Duplicate course '+course.id);
        const lessons=[];
        for(const entry of course.lessons) {
            if(!/^[\w./-]+$/.test(entry.source)||entry.source.includes('..')||entry.source.startsWith('/')) throw Error('Invalid path');
            const source=await read(entry.source);
            const {variables,scenes}=YAML.parse(source);
            const sections=Object.entries(scenes).map(([id,actions])=>({
                id,title:variables[id+'_title']??id,steps:actions.flatMap(action=>{
                    const speech=action['Pura.say']??action['Moko.say'];
                    return speech?[{id:speech.anchor}]:[];
                })
            }));
            if(!variables.title||lessons.some(l=>l.entry.id===entry.id)) throw Error('Invalid lesson '+entry.id);
            lessons.push({entry,source,title:variables.title,manifest:{sections}});
        }
        const items=await loadActivities(root,lessons);
        const units=lessons.map(lesson=>{
            const questions=items.filter(q=>q.lesson===lesson.entry.id);
            return {id:lesson.entry.id,title:lesson.title,revision:revisionOf(course,questions,lesson),
                scenes:lesson.manifest.sections.map(s=>({id:s.id,title:s.title,lines:s.steps.length})),
                items:questions.map(({id,version,type})=>({id,version,type}))};
        });
        courses.push({id:course.id,title:course.title,version:course.version,units});
    }
    return {schema:'pura-catalog-v1',courses};
}
