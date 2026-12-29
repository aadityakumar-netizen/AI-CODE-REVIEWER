'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const api = require('../src/api');

const ok = data => ({ok:true,json:async()=>({success:true,data})});
test('sign-in uses fixed HTTPS endpoint and does not forward redirects or an auth token', async () => {
  const result = await api.login('example@example.test','test-password',async(url,options)=>{
    assert.equal(url,api.API_BASE+'/auth/login');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,undefined);
    assert.deepEqual(JSON.parse(options.body),{email:'example@example.test',password:'test-password'});
    return ok({token:'fake-test-jwt'});
  });
  assert.equal(result.token,'fake-test-jwt');
});
test('review submits only language and source code to existing authenticated endpoint', async () => {
  await api.review('javascript','const x = 1;', 'test-jwt', undefined, async(url,options)=>{
    assert.equal(url,api.API_BASE+'/reviews');
    assert.deepEqual(JSON.parse(options.body),{language:'javascript',sourceCode:'const x = 1;'});
    assert.equal(options.headers.Authorization,'Bearer test-jwt');
    return ok({score:100});
  });
});
test('provider/network errors are safe and credential-free', async () => {
  await assert.rejects(api.review('javascript','const secret = "example";','test-jwt',undefined,async()=>({ok:false,status:401,json:async()=>({message:'raw'})})),
    error=>error.status===401 && !error.message.includes('raw'));
  await assert.rejects(api.login('test@example.test','test-password',async()=>{throw new Error('test-password');}),error=>!error.message.includes('test-password'));
});
test('cancelling the client does not claim the backend stopped', async () => {
  const abort = new AbortController(); abort.abort();
  await assert.rejects(api.review('javascript','const x=1;', 'test-jwt',abort.signal,async(_url,options)=>{
    assert.equal(options.signal.aborted,true);
    throw new Error('aborted');
  }),error=>error.status===-1 && error.message.includes('server'));
});
