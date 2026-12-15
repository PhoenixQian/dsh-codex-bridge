import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHostDiscussions} from '../lib/host-discussions.js';

const message = {kind:'run', requestId:'request', messageId:'message', conversationId:'topic',
  laneId:'lane', fingerprint:'fingerprint', authorId:'peer', model:'provider:model',
  effort:'default', text:'test'};

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'tongzhou-host-registry-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const events = [], tools = new Map(), observations = {flushes:0};
  const agent = {
    id:'session-synthetic', status:'idle', model:{select(){}},
    session:{get seq(){return events.length;}, eventAt(n){return events[n];},
      append(type,data){events.push({type,data});}},
    cancel(cause){observations.cancelled = cause;},
    async steer(){
      await observations.duringTurn?.();
      this.session.append('assistant/message',{message:{content:[{type:'text',text:'reply'}]}});
      this.session.append('turn/end',{reason:{kind:'completed'}});
    },
    async whenIdle(){}
  };
  const ctx = {
    tools:{
      register(tool){tools.set(tool.name,tool);},
      get(name, viewer){
        if (observations.offline) throw Object.assign(Error('unloaded'),{code:'TOOL_REGISTRY_UNAVAILABLE'});
        if (name === 'mnemon_recall') return viewer === undefined || viewer === agent ? {name} : undefined;
        if (name === 'mnemon_related' && !viewer) return {name};
        return tools.get(name);
      },
      registered(name){return {name};}
    },
    sessions:{async flush(){observations.flushes++; return true;}},
    workspaceRegistry:{async create(){return {async attachSession(){}};}},
    agents:{
      get(){}, async resume(){throw Error('unexpected resume');},
      async create(options){
        agent.session.header = options.meta;
        options.setup({on(){},tools:{
          restrict(filter){observations.filter = filter;},
          guard(policy){observations.guard = policy;}
        }},agent);
        return {agent, dispose(){}};
      }
    }
  };
  const host = createHostDiscussions({ctx,directory,defineTool:x=>x,createUserMessage:x=>x,SessionSeq:x=>x});
  return {host,agent,ctx,observations};
}

test('DSH 0.3 registry lookups use the actual Agent and preserve read-only scope and durability', async t => {
  const {host,agent,observations} = await fixture(t);
  assert.equal(host.capabilities().canRespond,true);
  const names = ['mnemon_recall','tongzhou_group_history'];
  observations.duringTurn = () => {
    assert.deepEqual(observations.filter,{allow:names});
    assert.equal(observations.guard({name:'mnemon_recall',agent}),undefined);
    for (const name of ['run_code','bash','mnemon_save','mnemon_related']) {
      assert.ok(observations.guard({name,agent}));
    }
    assert.ok(observations.guard({name:'mnemon_recall',agent:{...agent}}));
  };
  const result = await host.execute({...message,deadline:Date.now()+10000});
  assert.equal(result.text,'reply');
  assert.deepEqual(result.tools,names);
  assert.equal(observations.flushes,2);
  assert.ok(observations.guard({name:'mnemon_recall',agent}));
});

test('a temporarily unloaded DSH registry cannot claim readiness and can recover', async t => {
  const {host,ctx,observations} = await fixture(t);
  observations.offline = true;
  assert.deepEqual(host.capabilities(),{canRespond:false,memoryCapability:'unavailable',tools:[]});
  await assert.rejects(host.execute({...message,kind:'prepare'}),{code:'HOST_API_UNAVAILABLE'});
  observations.offline = false;
  assert.equal(host.capabilities().canRespond,true);
  delete ctx.tools.get;
  assert.equal(host.capabilities().canRespond,false);
  ctx.tools.executable = name => name === 'mnemon_read' ? {name} : undefined;
  assert.equal(host.capabilities().canRespond,true);
  assert.deepEqual(host.capabilities().tools,['mnemon_read','tongzhou_group_history']);
});

test('cancel targets a running native request with an SDK-recognized cause', async t => {
  const {host,observations} = await fixture(t);
  observations.duringTurn = async () => {
    const result = await host.execute({kind:'cancel',targetRequestId:message.requestId});
    assert.equal(result.cancelled,true);
    assert.deepEqual(observations.cancelled,{kind:'parent'});
  };
  await host.execute({...message,deadline:Date.now()+10000});
});
