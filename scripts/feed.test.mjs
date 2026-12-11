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
  const location = { reload: () => reloads++ };
  const setTimeout = (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  run({ window, document, location, setTimeout, clearTimeout });
  const ui = new window.TO_OUTLOOK_UI({ theme: 'outlook' });
  ui.root = {};
  for (const method of ['renderMailList','renderFolders','renderRibbon','renderReadingPane']) ui[method] = () => {};
  const feed = (...ids) => ui.ingestScrapedData({ mode: 'feed', posts: ids.map(id => ({ id, images: [], videos: [], linkCards: [], likeCount: '0' })) });
  const tick = delay => {
    const entry = [...timers].find(([, timer]) => timer.delay === delay);
    if (!entry) throw Error('expected timer ' + delay);
    timers.delete(entry[0]); entry[1].fn();
  };
  return { ui, feed, tick, document, timers, setHome: value => { home = value; }, scrolls: () => scrolls, reloads: () => reloads };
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
  }]
];
for (const [name, check] of cases) test(name, () => check(harness(context => runInNewContext(source, context)), assert.equal));
