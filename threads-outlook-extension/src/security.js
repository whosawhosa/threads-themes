// URL policy for untrusted Threads DOM data. No network access.
(() => {
  'use strict';

  const THREADS_HOSTS = new Set(['threads.com', 'www.threads.com', 'threads.net', 'www.threads.net']);

  function parseHttp(value, base) {
    if (typeof value !== 'string' || !value.trim() || /[\x00-\x1f\x7f]/.test(value)) return null;
    if (base === undefined && !/^https?:\/\//i.test(value.trim())) return null;
    try {
      const url = new URL(value, base);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
      return url;
    } catch (_) {
      return null;
    }
  }

  function httpUrl(value) {
    return parseHttp(value)?.href || '';
  }

  function externalUrl(value) {
    const outer = parseHttp(value);
    if (!outer) return '';
    if (outer.hostname !== 'l.threads.com') return outer.href;
    const target = parseHttp(outer.searchParams.get('u'));
    // Never hand an unresolved or nested redirect to the renderer.
    return target && target.hostname !== 'l.threads.com' ? target.href : '';
  }

  function threadsUrl(value, origin) {
    const url = parseHttp(value, origin);
    if (!url || url.protocol !== 'https:' || url.port || !THREADS_HOSTS.has(url.hostname)) return '';
    return url.href;
  }

  function postUrl(value, origin) {
    const href = threadsUrl(value, origin);
    if (!href || !/^\/@[^/]+\/post\/[A-Za-z0-9_-]+\/?$/.test(new URL(href).pathname)) return '';
    return href;
  }

  function mediaUrl(value, origin) {
    const http = httpUrl(value);
    if (http) return http;
    try {
      const url = new URL(value);
      if (url.protocol === 'blob:' && url.origin === origin && /^https:\/\//.test(origin)) return url.href;
    } catch (_) {}
    return '';
  }

  function nativeVideoUrl(value, origin) {
    const href = postUrl(value, origin);
    if (!href) return '';
    const url = new URL(href);
    url.search = '';
    url.hash = 'to-native-video';
    return url.href;
  }

  window.TO_SECURITY = Object.freeze({ httpUrl, externalUrl, threadsUrl, postUrl, mediaUrl, nativeVideoUrl });
})();
