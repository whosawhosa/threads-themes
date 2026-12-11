import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = path => readFileSync(new URL('../threads-outlook-extension/src/'+path,import.meta.url),'utf8');
const sources=['security.js','threads-parser.js','outlook-ui.js'].map(read).join('\n');
function videoHarness(run) {
  const window = {};
  const location = {origin:'https://www.threads.com', pathname:'/', hash:''};
  const document = {activeElement:null};
  run({window,location,document});
  const ui = new window.TO_OUTLOOK_UI({hoverPeek:false,blurMedia:true});
  const post = {id:'test',url:location.origin+'/@demo/post/ABC',images:[],videos:[],linkCards:[]};
  return {window,location,document,ui,post};
}
const cases = [
  ['prefer direct video source; retain same-origin blob only as fallback', (h,eq) => {
    const read=h.window.TO_PARSER.readVideoSource;
    const mock=(currentSrc,src,urls,srcObject=null)=>({currentSrc,src,srcObject,querySelectorAll:()=>urls.map(src=>({src}))});
    const origin=h.location.origin;
    eq(read(mock('blob:'+origin+'/test','',['https://example.org/movie.mp4']),origin),'https://example.org/movie.mp4');
    eq(read(mock('javascript:alert(1)','','https://example.org/ok.mp4'.split(',')),origin),'https://example.org/ok.mp4');
    eq(read(mock('blob:'+origin+'/test','',[]),origin),'blob:'+origin+'/test');
    eq(read(mock('blob:https://example.org/test','',[]),origin),'');
    eq(read(mock('','',[],{}),origin),'');
  }],
  ['detect late source and poster updates even with unchanged counts', (h,eq) => {
    const a={...h.post,videos:[{src:'',poster:''}]};
    const b={...a,videos:[{src:'https://example.org/movie.mp4',poster:''}]};
    eq(h.ui.postChanged(a,b),true);
    eq(h.ui.postChanged(b,{...b,videos:[{...b.videos[0],poster:'https://example.org/poster.jpg'}]}),true);
    eq(h.ui.postChanged(b,{...b}),false);
  }],
  ['hidden video omits player; revealed video has controls and native fallback', (h,eq) => {
    const post={...h.post,videos:[{src:'https://example.org/movie.mp4',poster:''}]};
    const hidden=h.ui.renderMediaHtml(post,false,post.id);
    eq(hidden.includes('<video'),false);eq(hidden.includes('movie.mp4'),false);
    const visible=h.ui.renderMediaHtml(post,true,post.id);
    eq(visible.includes('controls muted playsinline preload="metadata"'),true);
    eq(visible.includes('#to-native-video'),true);
    const missing=h.ui.renderMediaHtml({...post,videos:[{src:'',poster:''}]},true,post.id);
    eq(missing.includes('此影片可能需要 Threads 原生播放器'),true);
    eq(missing.includes('#to-native-video'),true);
    eq(h.window.TO_SECURITY.nativeVideoUrl('https://example.org/@demo/post/ABC',h.location.origin),'');
  }],
  ['background updates preserve engaged or paused-in-progress video', (h,eq) => {
    h.ui.selectedPostId=h.post.id;h.ui._lastRenderedReadingId=h.post.id;
    const video={paused:false,ended:false,currentTime:0,error:null};
    const pane={querySelectorAll:()=>[video]};
    h.ui.root={querySelector:()=>pane};
    eq(h.ui.hasEngagedVideo(pane),true);
    h.ui.renderReadingPane({background:true});
    video.paused=true;video.currentTime=15;
    eq(h.ui.hasEngagedVideo(pane),true);
    video.error={code:4};eq(h.ui.hasEngagedVideo(pane),false);
    video.error=null;video.ended=true;eq(h.ui.hasEngagedVideo(pane),false);
    video.ended=false;h.ui.selectedPostId='different';eq(h.ui.hasEngagedVideo(pane),false);
  }],
  ['native video keyboard controls are not intercepted', (h,eq) => {
    h.ui.root={};
    h.document.activeElement={closest:selector=>selector==='video,audio'?{}:null};
    let intercepted=0;
    for(const key of [' ','ArrowDown','ArrowUp','Escape'])h.ui.handleKeydown({isTrusted:true,key,preventDefault:()=>intercepted++});
    eq(intercepted,0);
  }]
];
for(const [name,check] of cases) test(name,()=>check(videoHarness(context=>runInNewContext(sources,{...context,URL})),assert.equal));
test('native playback document skips boot and content without changing global settings',()=>{
  const context={location:{hash:'#to-native-video',pathname:'/@demo/post/ABC'}};
  runInNewContext(read('boot.js'),context);
  runInNewContext(read('content.js'),context);
});
