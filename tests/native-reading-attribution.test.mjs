import test from 'node:test';
import assert from 'node:assert/strict';
import { publicNativeMessages } from '../server/native-reading.mjs';

function input(kind, text) {
  return {type: 'user/message', data: {source: {kind}, content: [{type: 'text', text}]}};
}

test('native task text skips DSH-generated user events and keeps the first real assignment', () => {
  const notices = [
    input('working-directory', 'Internal workspace change'),
    input('time-context', 'Internal time notice'),
    input('session-auto-resume', 'Internal continuation'),
    input('subagent-settled', 'Internal agent status'),
    input('future-context', 'Internal context'),
  ];
  assert.equal(publicNativeMessages(notices, 'session-synthetic').taskText, '');
  for (const kind of ['user', 'agent-message']) {
    const events = [...notices, input(kind, 'Review the design'), input('user', 'Follow-up')];
    assert.equal(publicNativeMessages(events, 'session-synthetic').taskText, 'Review the design');
  }
});

test('native task text extracts the question from a wrapped DSH agent relay', () => {
  const relay = input('agent-message', 'From earlier agent\n{"question":"Check the table"}');
  const wrapped = {type: 'user/message', data: {message: relay.data}};
  assert.equal(publicNativeMessages([wrapped], 'session-synthetic').taskText, 'Check the table');
});
