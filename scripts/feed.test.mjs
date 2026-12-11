import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../threads-outlook-extension/src/outlook-ui.js', import.meta.url), 'utf8');
function harness(run) {
  let scrolls = 0, reloads = 0, nextTimer = 0, home = true;
  const timers = new Map();
  const document = { hidden: false };
  const window = {
    TO_SECURITY: {},
    TO_PARSER: { isOnHomeFeed: () => home, triggerFeedScrollLoad: () => scrolls++ },
    TO_CONTENT: { forceRescrape() {} }
  };
  const location = { pathname: '/', reload: () => reloads++ };
  const setTimeout = (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  run({ window, document, location, setTimeout, clearTimeout });
  const ui = new window.TO_OUTLOOK_UI({ theme: 'outlook' });
  const scroll = { scrollTop: 360, clientHeight: 600 };
  ui.root = { querySelector: selector => selector === '#to-list-scroll' ? scroll : null };
  for (const method of ['renderMailList','renderFolders','renderRibbon','renderReadingPane','renderNewPostsNotice']) ui[method] = () => {};
  const feed = (...ids) => ui.ingestScrapedData({ mode: 'feed', posts: ids.map(id => ({ id, images: [], videos: [], linkCards: [], likeCount: '0' })) });
  const tick = delay => {
    const entry = [...timers].find(([, timer]) => timer.delay === delay);
    if (!entry) throw Error('expected timer ' + delay);
    timers.delete(entry[0]); entry[1].fn();
  };
  return { ui, feed, tick, document, timers, location, scroll, setHome: value => { home = value; }, scrolls: () => scrolls, reloads: () => reloads };
}
const cases = [
  ['initial prefill counts only new posts and is bounded', (h, eq) => {
    h.feed('a'); h.tick(350); eq(h.scrolls(),1);
    h.ui.ingestScrapedData({ mode:'feed', posts:[{id:'a',images:[],videos:[],linkCards:[],likeCount:'1'}] });
    eq(h.ui.loadingMore,true);
    h.feed('b'); eq(h.ui.loadingMore,false);
    h.tick(350); h.feed('c'); h.tick(350); h.feed('d');
    eq(h.scrolls(),3); eq(h.timers.size,0);
  }],
  ['one retry then stops until manual retry', (h,eq) => {
    h.feed('a'); h.tick(350); h.tick(3500); h.tick(3500);
    eq(h.scrolls(),2); eq(h.ui.feedLoadResult,'stalled');
    h.ui.requestMoreFeedPosts({automatic:true}); eq(h.scrolls(),2);
    h.ui.requestMoreFeedPosts(); eq(h.scrolls(),3);
    h.feed('b'); eq(h.ui.feedLoadResult,'success');
  }],
  ['no automatic loading in filtered hidden or off-home view', (h,eq) => {
    h.ui.searchQuery='demo'; h.feed('a'); eq(h.timers.size,0);
    h.ui.searchQuery=''; h.document.hidden=true;
    h.ui.requestMoreFeedPosts({automatic:true});
    h.document.hidden=false; h.setHome(false);
    h.ui.requestMoreFeedPosts({automatic:true}); eq(h.scrolls(),0);
  }],
  ['refresh reloads and cancels pending work', (h,eq) => {
    h.feed('a'); h.tick(350); h.ui.refreshFeed();
    eq(h.reloads(),1); eq(h.scrolls(),1); eq(h.timers.size,0); eq(h.ui.loadingMore,false);
  }],
  ['new head posts queue without changing selection or scroll; accept prepends once', (h,eq) => {
    h.ui._prefillDone=true;
    h.feed('a','b'); h.ui.selectedPostId='b';
    h.feed('new1','a','b','c');
    eq(h.ui.pendingNewPosts.size,1);
    eq(h.ui.feedOrder.join(','),'a,b,c');
    eq(h.scroll.scrollTop,360);
    h.feed('new2','new1','a','b','c');
    eq(h.ui.pendingNewPosts.size,2);
    h.feed('new2','new1','a','b','c');
    eq(h.ui.pendingNewPosts.size,2);
    h.ui.showNewPosts();
    eq(h.ui.feedOrder.join(','),'new2,new1,a,b,c');
    eq(h.ui.pendingNewPosts.size,0);
    eq(h.ui.selectedPostId,'b');
    eq(h.scroll.scrollTop,0);
    h.feed('new2','new1','a','b','c');
    eq(h.ui.pendingNewPosts.size,0);
    h.feed('new3','new2','new1','a');
    eq(h.ui.pendingNewPosts.size,1);
  }],
  ['pagination and snapshots without the anchor do not trigger a new-post notice', (h,eq) => {
    h.ui._prefillDone=true;
    h.feed('a','b');
    h.ui.requestMoreFeedPosts();
    h.feed('old','a','b','c');
    eq(h.ui.pendingNewPosts.size,0);
    eq(h.ui.feedOrder.join(','),'a,b,old,c');
    h.feed('d','e');
    eq(h.ui.pendingNewPosts.size,0);
    eq(h.ui.feedOrder.join(','),'a,b,old,c,d,e');
  }],
  ['pending survives partial snapshots; filters hide notice and route changes reset anchor', (h,eq) => {
    h.ui._prefillDone=true;
    h.feed('a','b'); h.feed('new','a','b');
    h.feed('b','c');
    eq(h.ui.pendingNewPosts.size,1);
    h.ui.searchQuery='example';
    eq(h.ui.canShowNewPostsNotice(),false);
    eq(h.ui.canCheckForNewPosts(),false);
    h.ui.showNewPosts(); eq(h.ui.pendingNewPosts.size,1);
    h.ui.searchQuery=''; h.document.hidden=true;
    eq(h.ui.canCheckForNewPosts(),false);
    h.document.hidden=false;
    eq(h.ui.canCheckForNewPosts(),true);
    h.location.pathname='/following';
    h.feed('followed','a');
    eq(h.ui.pendingNewPosts.size,0);
    eq(h.ui.homeFeedAnchor,'followed');
  }],
  ['detail page promotion removes a pending duplicate', (h,eq) => {
    h.ui._prefillDone=true;
    h.feed('a'); h.feed('new','a');
    eq(h.ui.pendingNewPosts.size,1);
    h.setHome(false);
    h.ui.ingestScrapedData({ mode:'detail', mainPost:{id:'new',images:[],videos:[],linkCards:[]}, replies:[] });
    eq(h.ui.pendingNewPosts.size,0);
    eq(h.ui.feedOrder.join(','),'new,a');
  }],
  ['top pull wheel refreshes only after threshold and release', (h,eq) => {
    h.scroll.scrollTop=0;
    const wheel = deltaY => h.ui.handlePullWheel({ isTrusted:true, deltaY, deltaMode:0 },h.scroll);
    wheel(-40); wheel(-40); eq(h.reloads(),0);
    h.tick(220); eq(h.reloads(),0);
    wheel(-65); wheel(-65); eq(h.reloads(),0);
    h.tick(220); eq(h.reloads(),1);
    wheel(-65); wheel(-65); h.tick(220); eq(h.reloads(),1);
  }],
  ['wheel momentum from below top and downward scroll never reload', (h,eq) => {
    const wheel = deltaY => h.ui.handlePullWheel({ isTrusted:true, deltaY, deltaMode:0 },h.scroll);
    wheel(-80); h.scroll.scrollTop=0; wheel(-80); wheel(-80);
    h.tick(220); eq(h.reloads(),0);
    wheel(80); wheel(80); h.tick(220); eq(h.reloads(),0);
  }],
  ['touch pull refreshes only on release', (h,eq) => {
    h.scroll.scrollTop=0;
    const touch=y=>({identifier:1,clientX:10,clientY:y});
    h.ui.handlePullTouchStart({isTrusted:true,touches:[touch(10)]},h.scroll);
    h.ui.handlePullTouchMove({isTrusted:true,touches:[touch(150)]},h.scroll);
    eq(h.reloads(),0);
    h.ui.handlePullTouchEnd({isTrusted:true,touches:[]},h.scroll);
    eq(h.reloads(),1);
  }],
  ['pull cannot refresh when filtered, hidden, or after gesture cancellation', (h,eq) => {
    h.scroll.scrollTop=0;
    const wheel=()=>h.ui.handlePullWheel({isTrusted:true,deltaY:-80},h.scroll);
    h.ui.searchQuery='example'; wheel(); wheel(); h.tick(220); eq(h.reloads(),0);
    h.ui.searchQuery=''; h.document.hidden=true; wheel(); wheel(); h.tick(220); eq(h.reloads(),0);
    h.document.hidden=false; wheel(); wheel(); h.ui.resetPullRefresh();
    eq(h.timers.size,0); eq(h.reloads(),0);
  }],
  ['newest default, oldest, stable ties, unknowns at end', (h,eq) => {
    h.ui._prefillDone=true;
    const posts=[['unknown',null],['old',100],['new',300],['tie',300],['middle',200],['invalid',NaN]]
      .map(([id,timestamp])=>({id,timestamp,images:[],videos:[],linkCards:[]}));
    h.ui.ingestScrapedData({mode:'feed',posts});
    const order=()=>h.ui.getVisiblePosts().map(p=>p.id).join(',');
    eq(h.ui.sortMode,'newest');
    eq(order(),'new,tie,middle,old,unknown,invalid');
    h.ui.setSortMode('oldest');
    eq(order(),'old,middle,new,tie,unknown,invalid');
    eq(h.ui.canAutoLoadFeed(),true);
    h.ui.setSortMode('default');
    eq(order(),'unknown,old,new,tie,middle,invalid');
  }],
  ['date grouping preserves chronological direction', (h,eq) => {
    const now=Date.now();
    const groups=h.ui.groupVisiblePosts([{id:'old',timestamp:now-20*86400000},{id:'recent',timestamp:now},{id:'unknown',timestamp:null}]);
    eq(groups.map(g=>g.bucket).join(','),'更早,今天,時間不明');
    eq(groups.flatMap(g=>g.items).map(p=>p.id).join(','),'old,recent,unknown');
  }],
  ['list anchor restores visible row after insertion', (h,eq) => {
    let position=115;
    const row={dataset:{postId:'reading'},getBoundingClientRect:()=>({top:position,bottom:position+50})};
    const scroll={scrollTop:300,getBoundingClientRect:()=>({top:100,bottom:600}),querySelectorAll:()=>[row]};
    const anchor=h.ui.captureListAnchor(scroll);
    eq(anchor.id,'reading'); eq(anchor.offset,15);
    position=195;
    h.ui.restoreListAnchor(scroll,anchor);
    eq(scroll.scrollTop,380); eq(h.ui._lastListScrollTop,380);
  }],
  ['timestamp correction updates existing post', (h,eq) => {
    h.ui._prefillDone=true;
    const post=(id,timestamp)=>({id,timestamp,images:[],videos:[],linkCards:[]});
    h.ui.ingestScrapedData({mode:'feed',posts:[post('a',null),post('b',100)]});
    eq(h.ui.getVisiblePosts()[0].id,'b');
    h.ui.ingestScrapedData({mode:'feed',posts:[post('a',200),post('b',100)]});
    eq(h.ui.getVisiblePosts()[0].id,'a'); eq(h.ui.feedOrder.length,2);
  }],
  ['next unread continues from selection and wraps through visible list', (h,eq) => {
    h.ui._prefillDone=true;
    h.feed('a','b','c','d');
    h.ui.selectedPostId='b';
    h.ui.readIds.add('b'); h.ui.readIds.add('c');
    h.ui.selectPost=id=>{h.ui.selectedPostId=id;h.ui.readIds.add(id)};
    h.ui.showToast=()=>{};
    eq(h.ui.selectNextUnread(),true);eq(h.ui.selectedPostId,'d');
    eq(h.ui.selectNextUnread(),true);eq(h.ui.selectedPostId,'a');
    eq(h.ui.selectNextUnread(),false);
  }],
  ['navigation does not reselect same item at boundaries', (h,eq) => {
    h.ui._prefillDone=true;h.feed('a','b');h.ui.selectedPostId='a';
    let calls=0;h.ui.selectPost=id=>{calls++;h.ui.selectedPostId=id};
    h.ui.stepSelection(-1);eq(calls,0);
    h.ui.stepSelection(1);eq(calls,1);eq(h.ui.selectedPostId,'b');
  }],
  ['unread toggle and jump to top keep selection', (h,eq) => {
    h.ui._prefillDone=true;h.feed('a','b');h.ui.selectedPostId='a';
    h.ui.readIds.add('a');h.scroll.scrollTop=280;
    h.ui.toggleUnreadView();eq(h.scroll.scrollTop,0);
    eq(h.ui.getVisiblePosts().map(p=>p.id).join(','),'b');
    eq(h.ui.selectedPostId,'a');
    h.ui.toggleUnreadView();eq(h.ui.getVisiblePosts().length,2);
  }],
  ['per-post reading positions are bounded to 100', (h,eq) => {
    h.ui.rememberReadingPosition('first',420);
    h.ui.rememberReadingPosition('second',90);
    eq(h.ui.readingPositions.get('first'),420);
    h.ui._lastRenderedReadingId='first';
    h.ui.rememberCurrentReadingPosition({querySelector:()=>({scrollTop:560})});
    eq(h.ui.readingPositions.get('first'),560);
    for(let i=0;i<101;i++)h.ui.rememberReadingPosition('post'+i,i);
    eq(h.ui.readingPositions.size,100);eq(h.ui.readingPositions.has('first'),false);
  }],
  ['failed reply navigation is explicit and retryable', (h,eq) => {
    h.ui._prefillDone=true;h.feed('a');h.ui.selectedPostId='a';
    h.ui.handleAction('load-replies',{dataset:{postId:'a'}},{});
    eq(h.ui.loadingRepliesId,null);eq(h.ui.replyLoadFailedIds.has('a'),true);
    eq(h.ui.renderRepliesHtml([],false,false,'a').includes('重試'),true);
  }]
];
for (const [name, check] of cases) test(name, () => check(harness(context => runInNewContext(source, context)), assert.equal));
