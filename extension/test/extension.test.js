'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initialize, SESSION_KEY } = require('../src/extension');
const { ApiError } = require('../src/api');

function host({signedIn=true,confirm=true,language='javascript'}={}) {
  class Position { constructor(line,character){ this.line=line;this.character=character; } }
  class Range {
    constructor(a,b,c,d){ this.start=typeof a==='number'?new Position(a,b):a; this.end=typeof a==='number'?new Position(c,d):b; this.isEmpty=this.start.line===this.end.line&&this.start.character===this.end.character; }
  }
  class Diagnostic { constructor(range,message,severity){ Object.assign(this,{range,message,severity}); } }
  const uri={scheme:'file',toString:()=> 'file:///sample.js'};
  const source='const first = 1;\n  function same(x) { return x == 1; }\nconst last = 2;';
  const lines=source.split('\n');
  const offsets=lines.map((_,i)=>lines.slice(0,i).reduce((sum,l)=>sum+l.length+1,0));
  const doc={
    uri,languageId:language,version:1,isClosed:false,lineCount:lines.length,
    getText: r=>r?source.slice(offsets[r.start.line]+r.start.character,offsets[r.end.line]+r.end.character):source,
    positionAt:()=>new Position(lines.length-1,lines.at(-1).length),
    lineAt:i=>({text:lines[i]}),
  };
  const selection=new Range(1,2,1,lines[1].length);
  const secrets=new Map(signedIn?[[SESSION_KEY,'test-jwt']]:[]);
  const context={subscriptions:[],secrets:{get:async key=>secrets.get(key),store:async(key,value)=>secrets.set(key,value),delete:async key=>secrets.delete(key)}};
  const log=[],markers=new Map(),messages=[],registered=new Map(),inputOptions=[];
  const events={};
  let suggestionProvider,shownDocument;
  const noop={dispose(){}};
  const vscode={
    Position,Range,Diagnostic,DiagnosticSeverity:{Warning:1,Information:2,Hint:3},ProgressLocation:{Notification:1},ViewColumn:{Beside:2},
    Uri:{parse:value=>({scheme:value.split(':')[0],toString:()=>value})},
    env:{openExternal:async()=>true},
    commands:{registerCommand:(name,handler)=>{registered.set(name,handler);return noop;}},
    languages:{
      createDiagnosticCollection:()=>({delete:key=>markers.delete(key),set:(key,items)=>markers.set(key,items),clear:()=>markers.clear(),dispose(){}}),
      setTextDocumentLanguage:async(doc,id)=>({...doc,languageId:id}),
    },
    workspace:{
      registerTextDocumentContentProvider:(_scheme,provider)=>{suggestionProvider=provider; return noop;},
      onDidChangeTextDocument:callback=>{events.change=callback;return noop;},
      onDidCloseTextDocument:callback=>{events.close=callback;return noop;},
      openTextDocument:async uri=>({uri,text:suggestionProvider.provideTextDocumentContent(uri)}),
    },
    window:{
      activeTextEditor:{document:doc,selection,selections:[selection]},
      createOutputChannel:()=>({appendLine:line=>log.push(line),clear:()=>log.splice(0),show(){},dispose(){}}),
      showInputBox:async options=>{inputOptions.push(options);return options.password?'private-test-password':'example@example.test';},
      showInformationMessage:async(message,...choices)=>{ messages.push(message);return choices.includes('Sign In')?'Sign In':undefined;},
      showWarningMessage:async(message,...choices)=>{ messages.push(message);return confirm&&choices.includes('Review Code')?'Review Code':undefined;},
      showErrorMessage:async(message)=>{messages.push(message);},
      withProgress:async(_options,callback)=>callback({}, {isCancellationRequested:false,onCancellationRequested:()=>noop}),
      showTextDocument:async(doc)=>{shownDocument=doc;},
    },
  };
  const calls=[];
  const response={score:95,summary:'Use strict equality.',issues:[
    {line:1,column:30,title:'Loose equality',explanation:'Coercion',suggestion:'Use ===',severity:'low',source:'static',ruleId:'eqeqeq'},
    {line:99,title:'No location',severity:'medium',source:'ai'},
  ],staticAnalysis:{status:'completed',ruleCount:23},improvedCode:'function same(x) { return x === 1; }'};
  const service={login:async(email,password)=>{calls.push({email,password});return {token:'new-jwt'};},
    review:async(language,sourceCode,token,signal)=>{calls.push({language,sourceCode,token,signal});return response;}};
  const commands=initialize(vscode,context,service);
  return {vscode,doc,source,context,secrets,log,markers,messages,registered,inputOptions,events,calls,commands,service,response,getShown:()=>shownDocument};
}

test('extension registers commands, reviews only selection, maps diagnostics and opens read-only suggested text',async()=>{
  const h=host();
  assert.equal(h.registered.size,8);
  await h.commands.reviewSelection();
  assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].sourceCode,'function same(x) { return x == 1; }');
  assert.equal(h.calls[0].token,'test-jwt');
  assert.equal(h.markers.get(h.doc.uri).length,1);
  const marker=h.markers.get(h.doc.uri)[0];
  assert.equal(marker.range.start.line,1);
  assert.equal(marker.range.start.character,31);
  assert.equal(marker.code,'eqeqeq');
  assert.match(h.log.join('\n'),/95\/100/);
  await h.commands.showSuggestion();
  assert.equal(h.getShown().uri.scheme,'acr-suggestion');
  assert.equal(h.getShown().text,h.response.improvedCode);
  h.events.change({document:h.doc,contentChanges:[{}]});
  assert.equal(h.markers.size,0);
});
test('whole file and account sign-in use existing API; password is masked and only token stored', async()=>{
  const h=host({signedIn:false});
  await h.commands.reviewFile();
  assert.equal(h.inputOptions.find(o=>o.password).password,true);
  assert.deepEqual([...h.secrets.entries()],[[SESSION_KEY,'new-jwt']]);
  assert.equal(h.calls[1].sourceCode,h.source);
  assert.equal(h.calls[1].token,'new-jwt');
  assert.ok(!h.log.join('\n').includes('private-test-password'));
  await h.commands.signOut();
  assert.equal(h.secrets.size,0);
  assert.equal(h.markers.size,0);
});
test('declined consent and unsupported language never send code', async()=>{
  const h=host({confirm:false});
  await h.commands.reviewFile();
  assert.equal(h.calls.length,0);
  const unsupported=host({language:'plaintext'});
  await unsupported.commands.reviewFile();
  assert.equal(unsupported.calls.length,0);
});
test('document changes during request suppress all diagnostics', async()=>{
  const h=host();
  h.service.review=async()=>{h.doc.version++;return h.response;};
  await h.commands.reviewSelection();
  assert.equal(h.markers.size,0);
  assert.match(h.log.join('\n'),/document changed/);
});
test('expired account session is removed without retrying or leaking credentials', async()=>{
  const h=host();
  let attempts=0;
  h.service.review=async()=>{attempts++;throw new ApiError('Sign in again.',401);};
  await h.commands.reviewSelection();
  assert.equal(attempts,1);
  assert.equal(h.secrets.size,0);
  assert.ok(h.messages.includes('Sign in again.'));
});
