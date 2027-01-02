#!/usr/bin/env node
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readCourse} from './src/lesson-dsl.mjs';
import {buildTalkAssets} from './src/build-talk-assets.mjs';
import {buildDslLessons} from './src/build-dsl-lessons.mjs';
const root=process.cwd();
const [command='build',target,option]=process.argv.slice(2);
if(command==='check:variable-panel'){
    const {parseArgs}=await import('node:util');
    const {values}=parseArgs({args:process.argv.slice(3),options:{
        hint:{type:'string'},'expect-visible':{type:'string'}
    }});
    const count=values['expect-visible'];
    if(count!==undefined && !/^\d+$/.test(count)) throw Error('--expect-visible requires a lesson count');
    if(values.hint!==undefined && !values.hint.trim()) throw Error('--hint requires non-empty text');
    const {checkCourseVariablePanels}=await import('./src/variable-panel.mjs');
    const {checked,visible,items,skipped}=await checkCourseVariablePanels(root,{
        hint:values.hint,expectVisible:count===undefined?undefined:Number(count)
    });
    console.log(`${checked ? 'PASS' : 'SKIP'}: ${checked} exercises, ${visible} with panel entries, ${items} items, ${skipped} without exercise`);
} else if(command==='check:chapter-scroll'){
    if((target && target!=='--require-multiple') || option) throw Error('check:chapter-scroll [--require-multiple]');
    // Resolve Playwright from the course even when the template is linked locally.
    const {createRequire}=await import('node:module');
    const {chromium}=createRequire(join(root,'package.json'))('playwright');
    const {checkChapterScroll}=await import('./src/chapter-scroll.mjs');
    await checkChapterScroll(chromium,{requireMultiple:target==='--require-multiple'});
} else if(command==='figures:blocks'){
    const {renderBlockFigures}=await import('./src/block-figures.mjs');
    await renderBlockFigures(root,process.argv.slice(3));
} else if(command==='check:locales'){
    const {checkLocales}=await import('./src/locale-check.mjs');
    for(const {locale,projects,pages} of await checkLocales(root)) console.log(`PASS ${locale}: ${projects} projects, ${pages} pages`);
} else if(command==='figures:results'){
    const {renderResultFigures}=await import('./src/result-figures.mjs');
    await renderResultFigures(process.argv.slice(3));
} else if(command==='check:talk'){
    const {checkTalkLessons}=await import('./src/talk-check.mjs');
    console.log(JSON.stringify(await checkTalkLessons(root)));
} else if(command==='preview'){
    const port=Number(process.env.GUIDE_PORT??target??8799);
    if(!Number.isInteger(port)||port<1||port>65535) throw Error('preview [port] [path]');
    const {preview}=await import('./src/preview.mjs');
    await preview(root,port);
    console.log(`http://127.0.0.1:${port}${option??'/'}`);
} else if(command==='check:glossary'){
    const {readCourse:readSpecialist}=await import('./src/specialist-dsl.mjs');
    const {buildGlossary}=await import('./src/specialist-glossary.mjs');
    const {course,lessons}=await readSpecialist(root);
    buildGlossary(root,course,lessons,true);
} else if(command==='inspector'){
    if(!['ja','en'].includes(option)) throw Error('inspector <new-course-id> ja|en');
    execFileSync(process.execPath,[fileURLToPath(import.meta.url),'init',target||'']);
    const {createInspectionCourse}=await import('./src/inspection.mjs');
    await createInspectionCourse(target,option);
} else if(command==='init'){
    if(!target || !/^[a-z][a-z0-9-]*$/.test(target)) throw Error('init <course-id>');
    let dependency;
    if(option==='--local'){
        dependency='file:'+relative(target,import.meta.dirname).split('\\').join('/');
    }else if(!option && !existsSync(join(import.meta.dirname,'.git'))){
        const manifest=JSON.parse(await readFile(new URL('./package.json',import.meta.url),'utf8'));
        dependency=manifest.version;
    }else{
        let revision=option;
        if(!revision && existsSync(join(import.meta.dirname,'.git'))){
            revision=execFileSync('git',['rev-parse','HEAD'],{cwd:import.meta.dirname,encoding:'utf8'}).trim();
        }
        if(!/^[a-f0-9]{40}$/.test(revision||'')){
            throw Error('Use init <course-id> <template-commit-sha> or run init from a template checkout');
        }
        dependency='https://codeload.github.com/kubohiroya/turbowarp-plus-guides-template/tar.gz/'+revision;
    }
    await mkdir(target);
    await cp(fileURLToPath(new URL('./starter',import.meta.url)),target,{recursive:true});
    // Keep the deployment workflow at the same revision as the installed CLI.
    const deployment='.github/workflows/pages-deploy.yml';
    await cp(join(import.meta.dirname,deployment),join(target,deployment));
    const pkg=join(target,"package.json");
    const config=JSON.parse(await readFile(pkg,"utf8"));
    config.name='turbowarp-plus-guides-'+target;
    config.dependencies["@kubohiroya/turbowarp-plus-guides-template"]=dependency;
    await writeFile(join(target,'.gitignore'),'node_modules/\napp-base/\n.tmp/\n');
    await writeFile(pkg,JSON.stringify(config,null,2)+"\n");
    const file=join(target,'story/course.json');
    const course=JSON.parse(await readFile(file,'utf8'));
    course.id=target;
    await writeFile(file,JSON.stringify(course,null,2)+'\n');
} else if(command==='playback'){
    if(process.env.PURA_CLASSROOM!=='1'||!target||!option)throw Error('PURA_CLASSROOM=1 pura-guides playback <lesson> <output.sb3>');
    const {playbackCopy}=await import('./src/playback.mjs');
    await writeFile(option,await playbackCopy(root,target),{flag:'wx'});
} else if(command==='catalog'){
    const {catalog}=await import('./src/catalog.mjs');
    process.stdout.write(JSON.stringify(await catalog(target?process.argv.slice(3):[root]),null,2)+'\n');
} else if(command==='rubric'){
    const {rubric}=await import('./src/activity-page.mjs');
    const {loadActivities}=await import('./src/activity-source.mjs');
    const {readCourse:readSpecialist}=await import('./src/specialist-dsl.mjs');
    const {course,lessons}=await (option==='--specialist'?readSpecialist:readCourse)(root);
    const lesson=lessons.find(l=>l.entry.id===target);
    if(!lesson) throw Error('Unknown lesson');
    process.stdout.write(JSON.stringify(rubric(course,lesson,await loadActivities(root,lessons)))+'\n');
} else if(command==='quiz'){
    const {loadActivities}=await import('./src/activity-source.mjs');
    const {withChoices}=await import('./src/activity-scenes.mjs');
    const {readCourse:readSpecialist}=await import('./src/specialist-dsl.mjs');
    const {lessons}=await (option==='--specialist'?readSpecialist:readCourse)(root);
    const lesson=lessons.find(l=>l.entry.id===target);
    const questions=(await loadActivities(root,lessons)).filter(q=>q.lesson===target && q.type==='single');
    if(!lesson||!questions.length) throw Error('Specify a lesson with a single-choice question');
    process.stdout.write(JSON.stringify(withChoices(lesson.document,questions),null,2)+'\n');
} else if(command==='prepare'){
    await import('./src/prepare.mjs');
} else if(command==='build'){
    const {course,lessons}=await readCourse(root);
    await buildTalkAssets(root,course,lessons);
    await buildDslLessons();
    const {render}=await import('./src/pages.mjs');
    await render(root,course,lessons);
    const {readLocales}=await import('./src/i18n.mjs');
    const {buildLocale}=await import('./src/locale-course.mjs');
    for(const locale of await readLocales(root)) await buildLocale(root,locale,{course,lessons});
} else throw Error('Use init, inspector, quiz, prepare, build, preview, figures:blocks, figures:results, check:glossary, check:talk, check:locales, check:variable-panel or check:chapter-scroll');
