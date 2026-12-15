import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, rm, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const executable = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness';
const native = {skip:process.platform !== 'darwin' || !existsSync(executable)};
const runner = new URL('../server/execution/dsh-task-runner.mjs',import.meta.url).href;

async function probe(t, mode, requests) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'tongzhou-task-probe-')));
  t.after(() => rm(directory,{recursive:true,force:true}));
  await writeFile(join(directory,'task-config.json'), JSON.stringify({
    cwd:directory, sessionId:'isolated', provider:'deepseek-account', model:'deepseek-flash',
    tools:[{name:'task_read',description:'Read allowed input',inputSchema:{type:'object'}}],
    timeoutMs:1000, maxModelCalls:1, maxToolCalls:1,
  }));
  // Load the real runner and SDK, with a simulated agent that cannot call a model.
  const code = `
    import {apply} from ${JSON.stringify(runner)};
    const definitions = [];
    const agent = {model:{select(){}},session:{},cancel(cause){console.log('CAUSE '+JSON.stringify(cause))}};
    const scope = {
      tools:{
        restrict(){}, register(tool){definitions.push(tool)},
        getAll(subject){
          if(subject !== agent) throw Error('Missing scope');
          if(process.argv[2] === 'extra') return [...definitions, {name:'bash'}];
          if(process.argv[2] === 'missing') return [];
          if(process.argv[2] === 'unmounted') throw Error('No registry');
          return definitions;
        },
      },
      systemPrompt:{section(){},getSectionOrder(){return 0}}, on(){},
    };
    const ctx = {
      get(){}, on(){return ()=>{}}, sessions:{async flush(){}},
      agents:{async create({setup}){setup(scope,agent); return {agent, async dispose(){}}}},
    };
    apply(ctx,{directory:process.argv[1]});
  `;
  const result = spawnSync(executable,['--expose-internals','--input-type=module','-e',code,directory,mode],{
    env:{HOME:directory,DSH_HOME:join(directory,'.dsh'),TONGZHOU_DATA_DIR:directory,
      ELECTRON_RUN_AS_NODE:'1',DSH_TELEMETRY_DISABLED:'1'},
    timeout:8000,encoding:'utf8',input:requests.map(r=>JSON.stringify(r)+'\n').join(''),
  });
  assert.equal(result.status,0,result.stderr);
  const events = prefix => result.stdout.split('\n').filter(l=>l.startsWith(prefix)).map(l=>JSON.parse(l.slice(prefix.length)));
  return {messages:events('DSH_TASK '),causes:events('CAUSE ')};
}

test('DSH task startup refuses inherited, missing or unavailable tool registries', native, async t => {
  for (const mode of ['extra','missing','unmounted']) {
    const result = await probe(t,mode,[{type:'shutdown'}]);
    assert.deepEqual(result.messages.map(m=>m.type),['fatal'],mode);
    assert.equal(result.messages[0].code,'DSH_TASK_TOOL_SCOPE',mode);
  }
});

test('task cancellation uses native parent, hook and disposal causes', native, async t => {
  const result = await probe(t,'controlled',[
    {type:'cancel',code:'CANCELLED'}, {type:'cancel',code:'TIMEOUT'}, {type:'shutdown'},
  ]);
  assert.deepEqual(result.messages.map(m=>m.type),['ready']);
  assert.deepEqual(result.causes,[{kind:'parent'},{kind:'hook',reason:'TIMEOUT'},{kind:'disposed'}]);
});
