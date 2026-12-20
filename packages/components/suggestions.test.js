import test from 'node:test';
import assert from 'node:assert/strict';
import {createDocument} from '../schema/index.js';
import {CORE,nodeFromComponent} from './catalog.js';
import {contextualSuggestions} from './suggestions.js';
const card=(id,component)=>nodeFromComponent(CORE.find(c=>c.id==='core:'+component),{id});
test('local contextual suggestions avoid duplicate connected database and remain nonmutating',()=>{
  const d=createDocument({nodes:[card('api','fastapi'),card('db','mongodb')]});
  assert.ok(contextualSuggestions(d,'api').some(s=>s.component.id==='core:database'));
  d.edges.push({id:'edge',from:'api',to:'db'});const before=structuredClone(d);
  const r=contextualSuggestions(d,'api');assert.ok(!r.some(s=>s.component.id==='core:database'));assert.ok(r.some(s=>s.component.id==='core:queue'));assert.deepEqual(d,before);
  d.nodes[0].locked=true;assert.deepEqual(contextualSuggestions(d,'api'),[]);
});
