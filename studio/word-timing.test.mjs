import test from 'node:test';
import assert from 'node:assert/strict';
import { timePhrase, wordTimeline } from './word-timing.js';
import { lineKeys, reviewLine } from './review.js';
import { checkCode } from './server/lyric-code.mjs';

test('a missed word stays between the matched words around it', () => {
  const words = wordTimeline('go and go', 20, 23, [
    {text:'Go!', start:20.2, end:20.5}, {text:'go', start:21, end:22},
  ]);
  assert.deepEqual(words.map(w => [w.source,w.start,w.end]), [
    ['whisper',20.2,20.5], ['estimate',20.5,21], ['whisper',21,22],
  ]);
});

test('manual word anchors follow phrase shifts and map through a code rewrite', () => {
  const base = { time:20, text:'you can be great', words:wordTimeline('you can be great',20,24) };
  const edit = { onsets:{2:1.7}, shot:'wide', accent:'great' };
  const reviewed = reviewLine({...base,time:21},25,base,edit);
  for (const code of ['you.canBe("great");','you("can be great");']) {
    const lines = [{tokens:[{text:code,t0:0,t1:4}]}];
    timePhrase(lines,reviewed.words,20,5);
    const tokens=lines[0].tokens;
    assert.equal(tokens.map(t => t.text).join(''),code);
    assert.ok(Math.abs(tokens.find(t => t.text.toLowerCase()==='be').t0-2.7)<1e-6);
    assert.ok(tokens.every((t,i) => t.t0>=0 && t.t1>=t.t0 && t.t1<=5 && (!i || t.t0>=tokens[i-1].t1-1e-8)));
  }
  assert.equal(reviewed.shot,'wide');
  assert.equal(reviewed.accent,'great');
});

test('unmapped code keeps existing token timing', () => {
  const lines=[{tokens:[{text:'try {',t0:1,t1:2}]}], before=structuredClone(lines);
  timePhrase(lines,wordTimeline('you',1,2),0,2);
  assert.deepEqual(lines,before);
});

test('repeated chorus lines have separate edits and a single translated word triggers fallback', () => {
  const lines=[{text:'You can go'}, {text:'You can go'}];
  assert.notEqual(...lineKeys(lines));
  const {rows,problems}=checkCode(lines,{lines:[{i:0,code:['kamu.canGo();']},{i:1,code:['you.canGo();']}]});
  assert.equal(problems.length,1);
  assert.deepEqual(rows[1],['you.canGo();']);
  assert.ok(!rows[0].join('').includes('kamu'));
});
