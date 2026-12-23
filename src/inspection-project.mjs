// SPDX-License-Identifier: MPL-2.0
import {createHash} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';

const extension='kubohiroyastructureddata';
// Build editable Scratch scripts, not a recorded trace. Only the X stack added
// by installPractice starts the exercise in a combined lesson.
export function exercise(binary, target, name, {prepared=false,key=9}={}) {
    const blocks={}, variables={};
    let serial=0;
    const data=op=>extension+'_'+op;
    const variable=key=>[12,key,'lab_'+key];
    function node(opcode, inputs={}, fields={}) {
        const id='lab'+(++serial);
        const block=blocks[id]={opcode,inputs:{},fields,next:null,parent:null,shadow:false,topLevel:false};
        for(const [key,value] of Object.entries(inputs)){
            const child=typeof value==='object' && !Array.isArray(value);
            const literal=[typeof value==='number'?4:10,String(value)];
            if(child) blocks[value.id].parent=id;
            const noShadow=key.startsWith('SUBSTACK')||key==='CONDITION'||key.startsWith('OPERAND')&&opcode==='operator_or';
            block.inputs[key]=child&&noShadow?[2,value.id]:child||Array.isArray(value)?
                [3,child?value.id:value,[10,'']]:[1,literal];
        }
        return {id};
    }
    function chain(...nodes){
        for(let i=1;i<nodes.length;i++){
            blocks[nodes[i-1].id].next=nodes[i].id;
            blocks[nodes[i].id].parent=nodes[i-1].id;
        }
        return nodes[0];
    }
    function set(key,VALUE){
        variables['lab_'+key]=[key,0];
        return node('data_setvariableto',{VALUE},{VARIABLE:[key,'lab_'+key]});
    }
    const math=(op,NUM1,NUM2)=>node('operator_'+op,{NUM1,NUM2});
    const compare=(op,OPERAND1,OPERAND2)=>node('operator_'+op,{OPERAND1,OPERAND2});
    const path=index=>node('operator_join',{STRING1:'$[',STRING2:node('operator_join',{STRING1:index,STRING2:']'})});
    const read=i=>node(data('getTextAtPath'),{NAME:name,PATH:path(i)});
    const v=variable;
    if(prepared&&!binary) throw Error('Only search uses a preloaded array');
    const init=node(data('parseJson'),{NAME:name,TEXT:prepared?'[1,3,5,7,9]':binary?'[1,3,5,7,9,11,13,15]':'[3,1,3,2]'});
    const steps=binary?[
        set('key',key),set('lo',0),set('hi',prepared?4:7),set('result',-1),
        node('control_repeat_until',{
            CONDITION:compare('or',compare('gt',v('lo'),v('hi')),compare('gt',v('result'),-1)),
            SUBSTACK:chain(
                set('mid',node('operator_mathop',{NUM:math('divide',math('add',v('lo'),v('hi')),2)},{OPERATOR:['floor',null]})),
                set('item',read(v('mid'))),
                node('control_if_else',{CONDITION:compare('equals',v('item'),v('key')),
                    SUBSTACK:set('result',v('mid')),
                    SUBSTACK2:node('control_if_else',{CONDITION:compare('lt',v('item'),v('key')),
                        SUBSTACK:set('lo',math('add',v('mid'),1)),SUBSTACK2:set('hi',math('subtract',v('mid'),1))})}))
        })
    ]:[
        set('end',3),
        node('control_repeat',{TIMES:3,SUBSTACK:chain(
            set('i',0),
            node('control_repeat',{TIMES:v('end'),SUBSTACK:chain(
                node('control_if',{CONDITION:compare('gt',read(v('i')),read(math('add',v('i'),1))),
                    SUBSTACK:node(data('swapItems'),{NAME:name,PATH:'$',A:v('i'),B:math('add',v('i'),1)})}),
                set('i',math('add',v('i'),1)))}),
            set('end',math('subtract',v('end'),1)))}),
        set('result',node(data('toJson'),{NAME:name}))
    ];
    const hat=chain(node('event_whenflagclicked'),init,...(prepared?[]:steps));
    if(prepared){
        const run=chain(node('event_whenkeypressed',{}, {KEY_OPTION:['x',null]}),...steps);
        Object.assign(blocks[run.id],{x:28,y:154,topLevel:true});
    }
    Object.assign(blocks[hat.id],{x:28,y:18,topLevel:true});
    const svg=strToU8('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>');
    const id=createHash('md5').update(svg).digest('hex');
    const common={costumes:[{name:'blank',assetId:id,md5ext:id+'.svg',dataFormat:'svg',bitmapResolution:1,
        rotationCenterX:1,rotationCenterY:1}],currentCostume:0,lists:{},broadcasts:{},comments:{},sounds:[],volume:100};
    const project={targets:[
        {...common,isStage:true,name:'Stage',blocks:{},variables:{},layerOrder:0},
        {...common,isStage:false,name:target,variables,blocks,visible:false,x:0,y:0,size:100,direction:90,
            rotationStyle:"don't rotate",draggable:false,layerOrder:1}
    ],monitors:[{id:'lab_result',mode:'default',opcode:'data_variable',params:{VARIABLE:'result'},
        spriteName:target,value:0,width:0,height:0,x:8,y:6,visible:true,sliderMin:0,sliderMax:100,isDiscrete:true}],
    extensions:[extension],extensionURLs:{[extension]:'https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-structured-data@0.15.0/dist/structured-data.startup-flags.js'},
    meta:{semver:'3.0.0',vm:'0.2.0',agent:'Pura and Moko'}};
    return zipSync({'project.json':strToU8(JSON.stringify(project)),[id+'.svg']:svg},{mtime:new Date(1980,0,1)});
}
