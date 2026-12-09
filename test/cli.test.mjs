import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const cli = fileURLToPath(new URL('../delta.mjs', import.meta.url));
const demo = fileURLToPath(new URL('../fixtures/demo.json', import.meta.url));
const section = (id, rev='v1', inherits=[]) => ({id, rev, inherits});
const approvals = a => a.map(({id,rev})=>({id,rev}));
function run(path,args=['--strict']) {
  const x = spawnSync(process.execPath,[cli,path,...args],{encoding:'utf8'});
  return { status:x.status, output:x.stdout && JSON.parse(x.stdout), stdout:x.stdout, stderr:x.stderr };
}
function trial(baseline,candidate,records=approvals(baseline),args) {
  const dir=mkdtempSync(join(tmpdir(),'review-test-'));
  try {
    const path=join(dir,'input.json');
    writeFileSync(path,JSON.stringify({baseline,candidate,approvals:records}));
    return run(path,args);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
test('demo flags distant inheritance changes, additions and removal',()=>{
  const x=run(demo);
  assert.equal(x.status,1);
  assert.equal(x.output.reviewRequired,4);
  assert.deepEqual(x.output.removed,['obsolete']);
  const s=x.output.sections.find(s=>s.id==='handling');
  assert.deepEqual(s.inheritedChanges,[{section:'storage',path:['handling','handoff','storage'],reasons:['revision_changed']}]);
});
test('reordering sections and dependency lists preserves approvals',()=>{
  const a=[section('a','v1',['b','c']),section('b'),section('c')];
  const b=[section('c'),section('b'),section('a','v1',['c','b'])];
  assert.equal(trial(a,b).status,0);
  assert.equal(trial(a,b).output.reviewRequired,0);
});
test('changed inheritance propagates and removal cannot be hidden',()=>{
  const a=[section('a','v1',['b']),section('b','v1',['c']),section('c')];
  const x=trial(a,[section('a','v1',['b']),section('b')]);
  assert.deepEqual(x.output.sections[0].inheritedChanges,[{section:'b',path:['a','b'],reasons:['inheritance_changed']}]);
  assert.deepEqual(x.output.removed,['c']);
});
test('strict removal signals review even if all surviving approvals carry',()=>{
  const x=trial([section('a'),section('b')],[section('a')]);
  assert.equal(x.status,1); assert.equal(x.output.reviewRequired,0);
});
test('shortest witness is stable for diamonds and prefers direct edge',()=>{
  const a=[section('a','v1',['c','b']),section('b','v1',['d']),section('c','v1',['d']),section('d')];
  const b=a.map(x=>x.id==='d'?section('d','v2'):x);
  assert.deepEqual(trial(a,b).output.sections[0].inheritedChanges[0].path,['a','b','d']);
  b[0]=section('a','v1',['c','d','b']);
  assert.deepEqual(trial(a,b).output.sections[0].inheritedChanges[0].path,['a','d']);
});
test('stale approval differs from missing approval',()=>{
  const a=[section('a'),section('b')];
  const x=trial(a,a,[{id:'b',rev:'v0'}]);
  assert.deepEqual(x.output.sections.map(x=>x.reasons),[['missing_approval'],['approval_revision_mismatch']]);
});
test('cycles, missing clauses, duplicate IDs and approvals fail closed',()=>{
  const a=[section('a'),section('b')];
  const cases=[
    trial(a,[section('a','v1',['a'])]),
    trial(a,[section('a','v1',['b'])]),
    trial(a,[section('a'),section('a')]),
    trial(a,a,[{id:'a',rev:'v1'},{id:'a',rev:'v1'}]),
  ];
  for(const x of cases){assert.equal(x.status,2);assert.equal(x.stdout,'');}
});
test('non-strict returns report with success and invalid switch errors',()=>{
  assert.equal(run(demo,[]).status,0);
  assert.equal(run(demo,['--no']).status,2);
});
