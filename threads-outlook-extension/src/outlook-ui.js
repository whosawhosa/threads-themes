(() => {
  'use strict';

  const { httpUrl, mediaUrl, nativeVideoUrl } = window.TO_SECURITY;

  function mediaSignature(post) {
    if (!post) return '';
    return JSON.stringify([
      (post.images || []).map(i => [i.src, i.alt]),
      (post.videos || []).map(v => [v.src, v.poster]),
      (post.linkCards || []).map(c => [c.url, c.thumb]),
      post.quotedPost ? [post.quotedPost.id, mediaSignature(post.quotedPost)] : null
    ]);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Replace innerHTML only when the markup actually changed. Every scrape
  // (each Threads DOM mutation / SPA navigation) used to rebuild the list,
  // folders and ribbon, which drops hover state and causes visible flashing.
  function setHtml(el, html) {
    if (el.__toHtml === html) return false;
    el.__toHtml = html;
    el.innerHTML = html;
    return true;
  }

  // Minimal keyed reconciler. blocks: [{ key, html }], each html = one root element.
  // Unchanged blocks keep their DOM node; changed ones are swapped individually.
  function patchKeyedChildren(container, blocks) {
    container.__toHtml = null; // invalidate setHtml cache for this container
    const existing = new Map();
    for (const el of Array.from(container.children)) {
      const k = el.dataset?.toKey;
      if (k && !existing.has(k)) existing.set(k, el);
      else el.remove();
    }

    const build = (key, html) => {
      const tpl = document.createElement('template');
      tpl.innerHTML = html.trim();
      const el = tpl.content.firstElementChild;
      if (el) {
        el.dataset.toKey = key;
        el.__toHtml = html;
      }
      return el;
    };

    let cursor = container.firstElementChild;
    for (const { key, html } of blocks) {
      let el = existing.get(key);
      if (el) {
        existing.delete(key);
        if (el.__toHtml !== html) {
          // Content changed (selected / read / like count…): swap in place.
          const fresh = build(key, html);
          if (!fresh) continue;
          el.replaceWith(fresh);
          if (cursor === el) cursor = fresh;
          el = fresh;
        }
      } else {
        el = build(key, html);
        if (!el) continue;
      }
      if (el === cursor) {
        cursor = cursor.nextElementSibling;
      } else {
        container.insertBefore(el, cursor);
      }
    }
    // Nodes no longer in the list (deleted / filtered out).
    for (const el of existing.values()) el.remove();
  }

  function linkifyText(text) {
    return String(text || '').split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
      const href = index % 2 ? httpUrl(part) : '';
      return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(part)}</a>` : escapeHtml(part);
    }).join('');
  }

  const ICONS = {
    hamburger: `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3.5h12v1.2H2V3.5zm0 4h12v1.2H2V7.5zm0 4h12v1.2H2v-1.2z"/></svg>`,
    search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7" cy="7" r="4.8"/><path d="M10.8 10.8L14 14"/></svg>`,
    mailRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><path d="M2.5 5A1.5 1.5 0 0 1 4 3.5h12A1.5 1.5 0 0 1 17.5 5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5zm1.5.2v.4l6 4.1 6-4.1v-.4H4zm12 2.2l-5.6 3.8a.7.7 0 0 1-.8 0L4 7.4V15h12V7.4z"/></svg>`,
    calendarRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#4da3ff" stroke-width="1.4"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M6.5 2.5v3M13.5 2.5v3"/><circle cx="7" cy="11.5" r="0.9" fill="#4da3ff"/><circle cx="10" cy="11.5" r="0.9" fill="#4da3ff"/><circle cx="13" cy="11.5" r="0.9" fill="#4da3ff"/></svg>`,
    copilot: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="cp1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#33c5ff"/><stop offset="50%" stop-color="#6b69ff"/><stop offset="100%" stop-color="#f25092"/></linearGradient><linearGradient id="cp2" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#22c55e"/><stop offset="50%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#facc15"/></linearGradient></defs><path d="M6.5 8.2C7.4 5.6 9.5 4.5 12 4.5s4.6 1.1 5.5 3.7l1.8 5.2c.6 1.7-.4 3.6-2.1 4.1l-3.1.9c-1.4.4-2.8.4-4.2 0l-3.1-.9c-1.7-.5-2.7-2.4-2.1-4.1l1.8-5.2z" fill="url(#cp1)"/><path d="M8.5 10.5c0-1.9 1.6-3.5 3.5-3.5s3.5 1.6 3.5 3.5v2.2c0 1.4-1.1 2.5-2.5 2.5h-2c-1.4 0-2.5-1.1-2.5-2.5v-2.2z" fill="#182032"/><rect x="9.6" y="10.2" width="1.5" height="3.2" rx="0.75" fill="url(#cp2)"/><rect x="12.9" y="10.2" width="1.5" height="3.2" rx="0.75" fill="url(#cp2)"/></svg>`,
    peopleRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="#4da3ff"><circle cx="8" cy="7" r="2.7"/><path d="M3.2 15.2c0-2.4 2.1-4 4.8-4s4.8 1.6 4.8 4v.8H3.2v-.8z"/><circle cx="14.2" cy="8.2" r="2" opacity="0.75"/><path d="M13.6 11.4c1.9.2 3.4 1.4 3.4 3.4v1.2h-3.1v-1.2c0-1.3-.4-2.5-1.2-3.4h.9z" opacity="0.75"/></svg>`,
    todoRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M3.5 10.5l4.2 4.2 8.8-9.2" stroke="#36a3ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    notesRail: `<svg width="19" height="19" viewBox="0 0 20 20" fill="#4da3ff"><rect x="4" y="3" width="12" height="14" rx="2" opacity="0.88"/><path d="M7 7h6M7 10.5h6M7 14h4" stroke="#101824" stroke-width="1.4" stroke-linecap="round"/></svg>`,
    cloudRail: `<svg width="20" height="20" viewBox="0 0 20 20" fill="#37a6f8"><path d="M6.4 15.2h8.2a3.1 3.1 0 0 0 .6-6.1 4.4 4.4 0 0 0-8.4-1.2A3.6 3.6 0 0 0 6.4 15.2z"/></svg>`,
    appsRail: `<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="2" width="3.5" height="3.5" rx="0.8"/><rect x="2" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="7.2" width="3.5" height="3.5" rx="0.8"/><rect x="2" y="12.5" width="3.5" height="3.5" rx="0.8"/><rect x="7.2" y="12.5" width="3.5" height="3.5" rx="0.8"/><rect x="12.5" y="12.5" width="3.5" height="3.5" rx="0.8"/></svg>`,
    compose: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M11.8 2.2l2 2-7.4 7.4-2.6.6.6-2.6 7.4-7.4z"/><path d="M2.5 13.5h11" stroke-linecap="round"/></svg>`,
    caretDown: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.2L6 7.8l3.5-3.6"/></svg>`,
    caretRight: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4.2 2.5L7.8 6l-3.6 3.5"/></svg>`,
    trash: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.8 4.2h10.4M6 4.2V2.8h4v1.4M4.3 4.2l.6 9h6.2l.6-9M6.8 6.8v4.2M9.2 6.8v4.2"/></svg>`,
    archive: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#6ccb5f" stroke-width="1.3"><rect x="2" y="3" width="12" height="3" rx="0.8"/><path d="M3.2 6v7.2h9.6V6M6.4 9h3.2"/></svg>`,
    sweep: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M12.5 2.5l-5 5M4 9.5l2.5-2.5 3 3L7 12.5 4 9.5zM2.5 13.5h7"/></svg>`,
    reply: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#a68bf5" stroke-width="1.4"><path d="M6.5 4L2.5 7.5 6.5 11M3 7.5h6.5a4 4 0 0 1 4 4v1"/></svg>`,
    forward: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#4da3ff" stroke-width="1.4"><path d="M9.5 4l4 3.5-4 3.5M13 7.5H6.5a4 4 0 0 0-4 4v1"/></svg>`,
    bolt: `<svg width="15" height="15" viewBox="0 0 16 16" fill="#f7c948"><path d="M9.2 1.5L3.8 8.8h3.8L6.8 14.5l5.4-7.3H8.4l.8-5.7z"/></svg>`,
    markRead: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="3.5" width="12" height="9" rx="1.2"/><path d="M2.5 4.2l5.5 4 5.5-4"/></svg>`,
    flag: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#e56b6f" stroke-width="1.35"><path d="M3.5 2.5v11M3.5 3h8.5l-1.8 2.8 1.8 2.8H3.5"/></svg>`,
    flagFilled: `<svg width="14" height="14" viewBox="0 0 16 16" fill="#e56b6f"><path d="M3.5 2.5v11M3.5 3h8.5l-1.8 2.8 1.8 2.8H3.5"/></svg>`,
    inbox: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 9h3.4l1.2 1.8h2.8L10.6 9H14"/></svg>`,
    sent: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.2 3l11.6 5-11.6 5 2.2-5-2.2-5zM4.4 8h4.5"/></svg>`,
    draft: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M11.2 2.6l2.2 2.2-6.8 6.8-2.8.6.6-2.8 6.8-6.8z"/><path d="M2.5 13.5h11"/></svg>`,
    folder: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3.2l1.4 1.5h5A1.2 1.2 0 0 1 14 5.7v6.6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.3V4.2z"/></svg>`,
    folderPink: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="#d45b9d" stroke-width="1.35"><path d="M2 4.2A1.2 1.2 0 0 1 3.2 3h3.2l1.4 1.5h5A1.2 1.2 0 0 1 14 5.7v6.6a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 12.3V4.2z"/></svg>`,
    star: `<svg width="14" height="14" viewBox="0 0 16 16" fill="#c8c8c8"><path d="M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6L8 1.6z"/></svg>`,
    clip: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><path d="M11.8 4.8L6.2 10.4a1.8 1.8 0 0 1-2.5-2.5l6.2-6.2a3 3 0 0 1 4.2 4.2l-6.4 6.4a4.2 4.2 0 0 1-5.9-5.9l5.5-5.5"/></svg>`,
    smile: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="6"/><circle cx="6" cy="6.6" r="0.7" fill="currentColor"/><circle cx="10" cy="6.6" r="0.7" fill="currentColor"/><path d="M5.4 9.7c.7 1.1 1.6 1.6 2.6 1.6s1.9-.5 2.6-1.6" stroke-linecap="round"/></svg>`,
    info: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><circle cx="8" cy="8" r="6.2"/><path d="M8 7.2v3.6M8 5v.4" stroke-linecap="round"/></svg>`,
    summary: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h6M5 11h3.8"/></svg>`,
    filter: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 4h11M4.5 8h7M6.5 12h3" stroke-linecap="round"/></svg>`,
    sort: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M5 3v10M5 13l-2.2-2.2M5 13l2.2-2.2M11 13V3M11 3L8.8 5.2M11 3l2.2 2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    refresh: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.7h-2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    external: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9.5 2.5h4v4M13.5 2.5L7 9M6.5 3.5H3.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" stroke-linecap="round"/></svg>`,
    close: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l8 8M12 4l-8 8" stroke-linecap="round"/></svg>`
  };

  // ---- Gmail theme icons (Material-style, 20px) ----
  const GM = {
    logo: `<svg width="34" height="26" viewBox="0 0 34 26"><path d="M2 6v16a2 2 0 0 0 2 2h5V11z" fill="#4285f4"/><path d="M25 24h5a2 2 0 0 0 2-2V6l-7 5z" fill="#34a853"/><path d="M25 4v7l7-5V5a3.2 3.2 0 0 0-5.1-2.6z" fill="#fbbc04"/><path d="M9 11V4l8 6 8-6v7l-8 6z" fill="#ea4335"/><path d="M2 5v1l7 5V4L7.1 2.4A3.2 3.2 0 0 0 2 5z" fill="#c5221f"/></svg>`,
    help: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>`,
    gear: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
    sparkle: `<svg width="22" height="22" viewBox="0 0 24 24"><defs><linearGradient id="to-gm-spk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset=".6" stop-color="#9b72cb"/><stop offset="1" stop-color="#d96570"/></linearGradient></defs><path d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10z" fill="url(#to-gm-spk)"/></svg>`,
    apps: `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>`,
    tune: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h10M17 6h4M3 12h4M11 12h10M3 18h12M19 18h2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>`,
    pencil: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>`,
    checkbox: `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="2" width="14" height="14" rx="2"/></svg>`,
    star: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
    starOn: `<svg width="18" height="18" viewBox="0 0 24 24" fill="#f4b400" stroke="#f4b400" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`,
    important: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 6h11l5 6-5 6H4l4-6z"/></svg>`,
    refresh: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.6"/><path d="M20 3v5.6h-5.6"/></svg>`,
    moreVert: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>`,
    chevLeft: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 6l-6 6 6 6"/></svg>`,
    chevRight: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6l6 6-6 6"/></svg>`,
    inbox: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h5l1.5 2.5h5L16 14h5"/></svg>`,
    clock: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
    send: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 4l17 8-17 8 3-8z"/><path d="M7 12h14"/></svg>`,
    draft: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/></svg>`,
    trash: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
    tag: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>`,
    people: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 13.6c2.6.2 4.5 2 4.5 4.9"/></svg>`,
    info: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r=".7" fill="currentColor"/></svg>`,
    caretDown: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 10l5 5 5-5"/></svg>`,
    plus: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14"/></svg>`,
    labelDot: (color) => `<svg width="20" height="20" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h11.2l5.3 7-5.3 7H4.5A1.5 1.5 0 0 1 3 17.5z" fill="${color}"/></svg>`,
    railCalendar: `<svg width="20" height="20" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="2.5" fill="#1a73e8"/><rect x="5" y="8.5" width="14" height="10.5" rx="1" fill="#fff"/><text x="12" y="17.3" font-size="8" font-family="Arial" font-weight="700" text-anchor="middle" fill="#1a73e8">31</text></svg>`,
    railKeep: `<svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z" fill="#fbbc04"/><path d="M15 3v4h4z" fill="#f29900"/><circle cx="12.5" cy="12" r="2.6" fill="#fff"/><rect x="11.4" y="14.6" width="2.2" height="2.2" fill="#fff"/></svg>`,
    railTasks: `<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#1a73e8"/><path d="M8 12.2l2.6 2.6L16 9.4" fill="none" stroke="#fff" stroke-width="2.2"/></svg>`,
    railContacts: `<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="#1a73e8"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z" fill="#4285f4"/></svg>`
  };

  const PULL_REFRESH_THRESHOLD = 120;
  const PULL_WHEEL_IDLE = 220;

  class OutlookUI {
    constructor(settings) {
      this.settings = { ...settings };
      this.root = null;
      this.toastTimer = null;

      this.feedPosts = new Map();
      this.feedOrder = [];
      // Pending head-of-feed posts are not counted or rendered until accepted.
      this.pendingNewPosts = new Map();
      this.homeFeedPath = null;
      this.homeFeedAnchor = null;
      this.repliesByPostId = new Map();

      // Right-sidebar data from Threads, shown in their own folders.
      this.sidebarTrending = [];
      this.sidebarSuggested = [];
      this.selectedSideId = null;
      // When a trending topic is opened: show only posts loaded after that point.
      this.topicFilter = null; // { label, knownIds: Set }

      this.selectedPostId = null;
      this.bossSelectedId = 'boss-2';
      this.bossMode = false;
      this.folderCollapsed = false;
      this.activeFolder = 'inbox';
      this.activeRail = 'mail';
      this.filterMode = 'all';
      this.sortMode = 'newest';
      this.searchQuery = '';
      this.authorFilter = '';

      this.readIds = new Set();
      this.readingPositions = new Map();
      this.replyLoadFailedIds = new Set();
      this.flaggedIds = new Set();
      this.deletedIds = new Set();
      this.revealedMediaIds = new Set();
      this.summaryOpenIds = new Set();
      this.expandedRepliesIds = new Set();
      this.loadingMore = false;
      this.loadingRepliesId = null;
      this.navigatedDetailFromFeed = false;

      this.lightbox = null;
      this.helpOpen = false;
      this.dropdown = null;

      this._lastScrollTrigger = 0;
      this._lastListScrollTop = 0;
      this._pullAmount = 0;
      this._pullWheelTimer = null;
      this._pullWheelEligible = null;
      this._pullTouch = null;
      this._pullRefreshing = false;
      this._feedRequest = null;
      this._feedTimer = null;
      this._prefillTimer = null;
      this._prefillAttempts = 0;
      this._prefillDone = false;
      this.feedLoadResult = 'idle';
      this._lastReadingFp = '';
      this._lastListFp = '';
      this._boundKeydown = this.handleKeydown.bind(this);
      this._boundDocClick = this.handleDocClick.bind(this);
    }

    mount() {
      if (this.root && document.contains(this.root)) return;
      const root = document.createElement('div');
      root.id = 'to-outlook-root';
      root.innerHTML = this.buildSkeletonHtml();
      document.body.appendChild(root);
      this.root = root;

      this.bindStaticEvents();
      document.addEventListener('keydown', this._boundKeydown, true);
      document.addEventListener('click', this._boundDocClick, true);
      this.renderAll();
    }

    unmount() {
      this.rememberCurrentReadingPosition(this.root?.querySelector('#to-reading-pane'));
      this._lastRenderedReadingId = null;
      this.resetPullRefresh();
      this.cancelFeedLoad();
      document.removeEventListener('keydown', this._boundKeydown, true);
      document.removeEventListener('click', this._boundDocClick, true);
      if (this.root) {
        this.root.remove();
        this.root = null;
      }
    }

    updateSettings(nextSettings) {
      this.settings = { ...this.settings, ...nextSettings };
      if (this.root) {
        this.renderAll();
      }
    }

    buildSkeletonHtml() {
      return `
        <header class="to-menubar">
          <div class="to-menubar-left">
            <button class="to-hamburger-btn" data-action="toggle-folders" title="展開/摺疊資料夾窗格">${ICONS.hamburger}</button>
            <div class="to-gm-brand to-gm-only">${GM.logo}<span>Gmail</span></div>
            <button class="to-menu-tab to-ol-only" data-action="menu-file">檔案</button>
            <button class="to-menu-tab active to-ol-only" data-action="menu-home">首頁</button>
            <button class="to-menu-tab to-ol-only" data-action="menu-view">檢視</button>
            <button class="to-menu-tab to-ol-only" data-action="menu-help">說明</button>
          </div>
          <div class="to-menubar-center">
            <div class="to-search-wrap">
              ${ICONS.search}
              <input class="to-search-input" type="text" placeholder="搜尋已載入的貼文、作者或主題…" />
              <button class="to-search-clear" data-action="clear-search" style="display:none" title="清除搜尋">✕</button>
              <button class="to-gm-search-tune to-gm-only" data-action="list-filter" data-has-dropdown="1" title="顯示搜尋選項">${GM.tune}</button>
            </div>
          </div>
          <div class="to-menubar-right">
            <span class="to-subtle-status to-ol-only" id="to-status-badge">已連線</span>
            <div class="to-gm-topicons to-gm-only">
              <button class="to-gm-iconbtn" data-action="menu-help" title="支援">${GM.help}</button>
              <button class="to-gm-iconbtn" data-action="menu-view" data-has-dropdown="1" title="設定">${GM.gear}</button>
              <button class="to-gm-iconbtn" data-action="boss-toggle" title="詢問 Gemini (Esc)">${GM.sparkle}</button>
              <button class="to-gm-iconbtn" data-action="menu-file" data-has-dropdown="1" title="Google 應用程式">${GM.apps}</button>
              <button class="to-gm-avatar" id="to-gm-avatar" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="Google 帳戶">W</button>
            </div>
          </div>
        </header>

        <div class="to-shell">
          <nav class="to-app-rail" id="to-app-rail"></nav>
          <div class="to-main-area">
            <div class="to-ribbon-row" id="to-ribbon-row"></div>
            <div class="to-panes">
              <div class="to-left-dock">
                <aside class="to-folder-pane" id="to-folder-pane"></aside>
                <section class="to-list-pane" id="to-list-pane">
                  <div class="to-list-header" id="to-list-header"></div>
                  <div class="to-reading-nav" id="to-reading-nav"></div>
                  <div class="to-new-posts-notice" id="to-new-posts-notice" role="status" aria-live="polite"></div>
                  <div class="to-pull-refresh" id="to-pull-refresh" role="status" aria-live="polite"></div>
                  <div class="to-list-scroll" id="to-list-scroll"></div>
                </section>
              </div>
              <main class="to-reading-pane empty-wallpaper" id="to-reading-pane"></main>
            </div>
          </div>
        </div>

        <div id="to-modal-slot"></div>
        <div id="to-dropdown-slot"></div>
        <div class="to-toast" id="to-toast"></div>
      `;
    }

    bindStaticEvents() {
      const searchInput = this.root.querySelector('.to-search-input');
      const clearBtn = this.root.querySelector('.to-search-clear');

      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim();
        clearBtn.style.display = this.searchQuery ? 'inline-block' : 'none';
        this.renderMailList();
      });

      const listScroll = this.root.querySelector('#to-list-scroll');
      this.resetPullRefresh();
      listScroll.addEventListener('wheel', e => this.handlePullWheel(e, listScroll), { passive: false });
      listScroll.addEventListener('touchstart', e => this.handlePullTouchStart(e, listScroll), { passive: true });
      listScroll.addEventListener('touchmove', e => this.handlePullTouchMove(e, listScroll), { passive: false });
      listScroll.addEventListener('touchend', e => this.handlePullTouchEnd(e, listScroll), { passive: true });
      listScroll.addEventListener('touchcancel', () => this.resetPullRefresh(), { passive: true });
      listScroll.addEventListener('scroll', () => {
        const top = listScroll.scrollTop;
        const movingDown = top > this._lastListScrollTop;
        this._lastListScrollTop = top;
        if (!movingDown || !this.canAutoLoadFeed()) return;
        const remaining = listScroll.scrollHeight - top - listScroll.clientHeight;
        const now = Date.now();
        if (remaining <= Math.max(480, listScroll.clientHeight * 0.8) &&
            now - this._lastScrollTrigger >= 1600) {
          this._lastScrollTrigger = now;
          this.requestMoreFeedPosts({ automatic: true });
        }
      }, { passive: true });

      // Media errors do not bubble; capture them at the shared root.
      this.root.addEventListener('error', e => {
        if (!e.target?.matches?.('video.to-inline-video')) return;
        const note = e.target.closest('.to-video-item')?.querySelector('.to-video-error');
        if (note) note.hidden = false;
      }, true);
      this.root.addEventListener('loadedmetadata', e => {
        if (!e.target?.matches?.('video.to-inline-video')) return;
        const note = e.target.closest('.to-video-item')?.querySelector('.to-video-error');
        if (note) note.hidden = true;
      }, true);
      this.root.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        const target = e.target.closest('[data-action]');
        if (!target) return;
        const action = target.dataset.action;
        this.handleAction(action, target, e);
      });
    }

    handleDocClick(e) {
      if (this.dropdown && !e.target.closest('#to-dropdown-slot') && !e.target.closest('[data-has-dropdown]')) {
        this.dropdown = null;
        this.renderDropdown();
      }
    }

    handleKeydown(e) {
      if (!e.isTrusted || !this.root || e.defaultPrevented || e.isComposing ||
          e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement;
      if (document.fullscreenElement ||
          active?.closest?.('video,audio') ||
          e.target?.closest?.('video,audio') ||
          e.composedPath?.().some(node => node?.matches?.('video,audio'))) return;
      const inInput = Boolean(active?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),button,a[href]'));

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (this.lightbox) {
          this.lightbox = null;
          this.renderModal();
          return;
        }
        if (this.helpOpen) {
          this.helpOpen = false;
          this.renderModal();
          return;
        }
        if (this.dropdown) {
          this.dropdown = null;
          this.renderDropdown();
          return;
        }
        this.toggleBossMode();
        return;
      }

      if (this.lightbox) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          this.stepLightbox(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          this.stepLightbox(-1);
        }
        return;
      }

      if (inInput || e.shiftKey || this.dropdown || this.helpOpen) return;
      if (!this.bossMode && e.key.toLowerCase() === 'n' && this.canUseReadingNav()) {
        e.preventDefault();
        this.selectNextUnread();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        this.stepSelection(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        this.stepSelection(-1);
      } else if (e.key === ' ' && !this.bossMode && this.selectedPostId) {
        const post = this.getSelectedPost();
        const replies = post ? (this.repliesByPostId.get(post.id) || []) : [];
        const hasAnyVisual = post && (
          post.hasMedia ||
          (post.linkCards || []).some((c) => Boolean(c.thumb)) ||
          replies.some((r) => r.hasMedia || (r.linkCards || []).some((c) => Boolean(c.thumb)))
        );
        if (hasAnyVisual) {
          e.preventDefault();
          this.toggleRevealMedia(post.id);
        }
      }
    }

    ingestScrapedData(scraped) {
      if (!scraped) return;
      if (scraped.mode === 'detail-loading') return;

      const previousMode = this.lastScrapedMode;
      let listChanged = scraped.mode !== previousMode;
      let readingChanged = false;
      let noticeChanged = false;
      this.lastScrapedMode = scraped.mode;

      if (scraped.mode === 'detail') {
        if (scraped.mainPost) {
          if (this.pendingNewPosts.delete(scraped.mainPost.id)) noticeChanged = true;
          const prev = this.feedPosts.get(scraped.mainPost.id);
          if (!prev || this.postChanged(prev, scraped.mainPost)) {
            this.feedPosts.set(scraped.mainPost.id, scraped.mainPost);
            if (!this.feedOrder.includes(scraped.mainPost.id)) {
              this.feedOrder.unshift(scraped.mainPost.id);
            }
            listChanged = true;
            if (this.selectedPostId === scraped.mainPost.id) readingChanged = true;
          }
          if (!this.selectedPostId || this.loadingRepliesId === scraped.mainPost.id) {
            if (this.selectedPostId !== scraped.mainPost.id) readingChanged = true;
            this.selectedPostId = scraped.mainPost.id;
            this.readIds.add(scraped.mainPost.id);
          }
          const prevReplies = this.repliesByPostId.get(scraped.mainPost.id) || [];
          const repliesDiffer =
            scraped.replies.length !== prevReplies.length ||
            scraped.replies.some((r, idx) => {
              const p = prevReplies[idx];
              return (
                !p ||
                p.id !== r.id ||
                p.replyDepth !== r.replyDepth ||
                p.hasExpandReplies !== r.hasExpandReplies ||
                p.expandRepliesLabel !== r.expandRepliesLabel ||
                p.likeCount !== r.likeCount ||
                p.isLiked !== r.isLiked ||
                mediaSignature(p) !== mediaSignature(r) ||
                (p.linkCards?.length || 0) !== (r.linkCards?.length || 0)
              );
            });
          const recovered = this.replyLoadFailedIds.delete(scraped.mainPost.id);
          if (repliesDiffer || this.loadingRepliesId === scraped.mainPost.id || recovered) {
            this.repliesByPostId.set(scraped.mainPost.id, scraped.replies);
            this.expandedRepliesIds.add(scraped.mainPost.id);
            if (this.loadingRepliesId === scraped.mainPost.id) {
              this.loadingRepliesId = null;
            }
            readingChanged = true;
          }
        }
      } else if (scraped.mode === 'feed') {
        let added = 0;
        const posts = scraped.posts;
        const home = Boolean(window.TO_PARSER?.isOnHomeFeed());
        const path = (location.pathname || '/').replace(/\/+$/, '') === '/following' ? '/following' : '/for_you';
        const changedHome = home && this.homeFeedPath !== path;
        if (changedHome) {
          noticeChanged = this.pendingNewPosts.size > 0;
          this.pendingNewPosts.clear();
          this.homeFeedPath = path;
          this.homeFeedAnchor = null;
        }
        // Only classify new IDs ahead of an observed home-feed anchor.
        // During pagination or when the anchor is absent (e.g. virtualization),
        // default to ordinary append instead of claiming older posts are new.
        const anchorIndex = home && this.homeFeedAnchor
          ? posts.findIndex(p => p.id === this.homeFeedAnchor) : -1;
        const headIds = !changedHome && previousMode === 'feed' && !this.loadingMore && anchorIndex > 0
          ? new Set(posts.slice(0, anchorIndex).map(p => p.id)) : new Set();
        const nextPending = new Map();
        for (const p of posts) {
          const existing = this.feedPosts.get(p.id);
          if (!existing && home && (headIds.has(p.id) || this.pendingNewPosts.has(p.id))) {
            nextPending.set(p.id, p);
            if (!this.pendingNewPosts.has(p.id)) noticeChanged = true;
          } else if (!existing) {
            if (this.pendingNewPosts.delete(p.id)) noticeChanged = true;
            this.feedPosts.set(p.id, p);
            this.feedOrder.push(p.id);
            added++;
            listChanged = true;
          } else if (this.postChanged(existing, p)) {
            this.feedPosts.set(p.id, p);
            listChanged = true;
            if (this.selectedPostId === p.id) readingChanged = true;
          }
        }
        // A partial DOM snapshot need not contain previously queued posts.
        for (const [id, post] of this.pendingNewPosts) {
          if (!nextPending.has(id) && !this.feedPosts.has(id)) nextPending.set(id, post);
        }
        this.pendingNewPosts = nextPending;
        if (home && !this.homeFeedAnchor && posts.length) this.homeFeedAnchor = posts[0].id;
        // Only genuinely new IDs complete an append request.
        if (this._feedRequest && added > 0) {
          this.finishFeedLoad('success', false);
          listChanged = true;
        } else if (this.loadingMore && !this._feedRequest && window.TO_PARSER?.isOnHomeFeed()) {
          this.cancelFeedLoad();
          this.feedLoadResult = 'idle';
          listChanged = true;
        }
        if (this.feedOrder.length >= 24) this._prefillDone = true;
      }

      const sideChanged = this.ingestSidebar(scraped.sidebar);
      const inSideFolder = this.isSideFolder();

      if (this.root) {
        if (listChanged || sideChanged) {
          this.renderFolders();
          this.renderMailList();
          this.renderRibbon();
        } else if (noticeChanged) {
          this.renderNewPostsNotice();
        }
        if (readingChanged || (sideChanged && inSideFolder)) {
          this.renderReadingPane({ background: true });
        }
        if (scraped.mode === 'feed') this.scheduleInitialPrefill();
      }
    }

    isGmail() {
      return this.settings.theme === 'gmail';
    }

    isSideFolder() {
      return !this.bossMode && this.activeRail === 'mail' &&
        (this.activeFolder === 'trending' || this.activeFolder === 'suggested');
    }

    getSideItems() {
      return this.activeFolder === 'trending' ? this.sidebarTrending : this.sidebarSuggested;
    }

    getSelectedSideItem() {
      if (!this.selectedSideId) return null;
      return this.getSideItems().find((i) => i.id === this.selectedSideId) || null;
    }

    ingestSidebar(sidebar) {
      if (!sidebar) return false;
      let changed = false;
      // Threads hides the sidebar on narrow windows / sub-pages; keep the last
      // non-empty list instead of blanking the folder.
      for (const [key, prop] of [['trending', 'sidebarTrending'], ['suggested', 'sidebarSuggested']]) {
        const next = sidebar[key] || [];
        if (!next.length) continue;
        if (JSON.stringify(next) !== JSON.stringify(this[prop])) {
          this[prop] = next;
          changed = true;
        }
      }
      return changed;
    }

    postChanged(a, b) {
      return (
        a.timestamp !== b.timestamp ||
        a.timeLabel !== b.timeLabel ||
        a.bucket !== b.bucket ||
        a.likeCount !== b.likeCount ||
        a.replyCount !== b.replyCount ||
        a.repostCount !== b.repostCount ||
        a.isLiked !== b.isLiked ||
        a.bodyText !== b.bodyText ||
        mediaSignature(a) !== mediaSignature(b) ||
        (a.linkCards?.length || 0) !== (b.linkCards?.length || 0)
      );
    }

    toggleBossMode(forceValue) {
      this.bossMode = typeof forceValue === 'boolean' ? forceValue : !this.bossMode;
      if (this.bossMode) {
        this.resetPullRefresh();
        this.cancelFeedLoad();
      }
      this.dropdown = null;
      this.renderAll();
      this.showToast(this.bossMode ? '已切換至工作郵件檢視 (按 Esc 返回)' : '已返回郵件同步檢視');
    }

    canPullRefresh(scroll) {
      return Boolean(this.root && scroll && scroll.scrollTop <= 1 &&
        !document.hidden && !this._pullRefreshing && !this.lightbox &&
        !this.helpOpen && !this.dropdown && !this.loadingRepliesId &&
        this.canShowNewPostsNotice());
    }

    renderPullRefresh() {
      const slot = this.root?.querySelector('#to-pull-refresh');
      if (!slot) return;
      const label = this._pullRefreshing ? '正在重新整理最新貼文…' :
        this._pullAmount >= PULL_REFRESH_THRESHOLD ? '放開即可重新整理' :
        this._pullAmount > 0 ? '↓ 繼續下拉以重新整理' : '';
      if (slot.textContent !== label) slot.textContent = label;
    }

    resetPullRefresh() {
      clearTimeout(this._pullWheelTimer);
      this._pullWheelTimer = null;
      this._pullWheelEligible = null;
      this._pullTouch = null;
      this._pullAmount = 0;
      this.renderPullRefresh();
    }

    finishPullRefresh(scroll) {
      const ready = this._pullAmount >= PULL_REFRESH_THRESHOLD && this.canPullRefresh(scroll);
      this.resetPullRefresh();
      if (!ready) return;
      this._pullRefreshing = true;
      this.renderPullRefresh();
      this.refreshFeed();
    }

    handlePullWheel(event, scroll) {
      if (!event.isTrusted || event.ctrlKey || event.metaKey || !event.deltaY ||
          Math.abs(event.deltaX || 0) > Math.abs(event.deltaY)) return;
      // A new wheel gesture must begin at the top; momentum from scrolling
      // back through the list must not accidentally reload the page.
      if (this._pullWheelEligible === null) {
        this._pullWheelEligible = event.deltaY < 0 && this.canPullRefresh(scroll);
      }
      clearTimeout(this._pullWheelTimer);
      if (this._pullWheelEligible && event.deltaY < 0 && this.canPullRefresh(scroll)) {
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(1, scroll.clientHeight) : 1;
        this._pullAmount = Math.min(PULL_REFRESH_THRESHOLD, this._pullAmount + Math.min(80, -event.deltaY * unit));
        if (event.cancelable) event.preventDefault();
      } else {
        this._pullWheelEligible = false;
        this._pullAmount = 0;
      }
      this.renderPullRefresh();
      // Wheel/trackpad have no release event: end the gesture after a short idle.
      this._pullWheelTimer = setTimeout(() => this.finishPullRefresh(scroll), PULL_WHEEL_IDLE);
    }

    handlePullTouchStart(event, scroll) {
      if (!event.isTrusted) return;
      this.resetPullRefresh();
      if (event.touches.length !== 1 || !this.canPullRefresh(scroll)) return;
      const touch = event.touches[0];
      this._pullTouch = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
    }

    handlePullTouchMove(event, scroll) {
      if (!event.isTrusted || !this._pullTouch) return;
      const start = this._pullTouch;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch || touch.identifier !== start.id || !this.canPullRefresh(scroll)) {
        this.resetPullRefresh();
        return;
      }
      const dy = touch.clientY - start.y;
      const dx = touch.clientX - start.x;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
        this.resetPullRefresh();
        return;
      }
      this._pullAmount = Math.min(PULL_REFRESH_THRESHOLD, dy);
      if (event.cancelable) event.preventDefault();
      this.renderPullRefresh();
    }

    handlePullTouchEnd(event, scroll) {
      if (!event.isTrusted || !this._pullTouch) return;
      if (event.touches.length) {
        this.resetPullRefresh();
        return;
      }
      this.finishPullRefresh(scroll);
    }

    isFeedSort() {
      return ['newest', 'oldest', 'default'].includes(this.sortMode);
    }

    sortLabel() {
      return ({ newest: '最新發文優先', oldest: '最舊發文優先',
        default: 'Threads 推薦順序', likes: '依熱門度', replies: '依討論度' })[this.sortMode] || '排序方式';
    }

    setSortMode(mode) {
      if (!['newest', 'oldest', 'default', 'likes', 'replies'].includes(mode) || this.sortMode === mode) return;
      this.sortMode = mode;
      const scroll = this.root?.querySelector('#to-list-scroll');
      if (scroll) scroll.scrollTop = 0;
      this._lastListScrollTop = 0;
      this.renderMailList();
    }

    canCheckForNewPosts() {
      return Boolean(this.root && !document.hidden && !this.bossMode &&
        this.activeRail === 'mail' && this.activeFolder === 'inbox' &&
        !this.searchQuery && !this.authorFilter && !this.topicFilter &&
        !this.loadingRepliesId && this.filterMode === 'all' && this.isFeedSort() &&
        !this.loadingMore && window.TO_PARSER?.isOnHomeFeed());
    }

    canShowNewPostsNotice() {
      return Boolean(!this.bossMode && this.activeRail === 'mail' &&
        this.activeFolder === 'inbox' && !this.searchQuery && !this.authorFilter &&
        !this.topicFilter && this.filterMode === 'all' && this.isFeedSort() &&
        window.TO_PARSER?.isOnHomeFeed());
    }

    renderNewPostsNotice() {
      const slot = this.root?.querySelector('#to-new-posts-notice');
      if (!slot) return;
      const count = this.pendingNewPosts.size;
      setHtml(slot, count && this.canShowNewPostsNotice() ? `
        <button type="button" class="to-new-posts-btn" data-action="show-new-posts"
                title="將新出現的貼文依目前排序加入列表，保留目前閱讀內容">
          <span aria-hidden="true">↑</span> 有 ${count} 則新文章 · 點擊查看
        </button>
      ` : '');
    }

    showNewPosts() {
      if (!this.canShowNewPostsNotice() || !this.pendingNewPosts.size) return;
      const ids = [];
      for (const [id, post] of this.pendingNewPosts) {
        if (this.feedPosts.has(id)) continue;
        this.feedPosts.set(id, post);
        ids.push(id);
      }
      this.pendingNewPosts.clear();
      if (ids.length) {
        this.feedOrder = [...ids, ...this.feedOrder];
        this.homeFeedAnchor = ids[0];
        if (this.feedOrder.length >= 24) this._prefillDone = true;
      }
      // Leave selectedPostId and reading pane unchanged. Only this explicit
      // user action moves the list back to its top.
      this.renderFolders();
      this.renderMailList();
      this.renderRibbon();
      const scroll = this.root?.querySelector('#to-list-scroll');
      if (scroll) {
        const first = this.getVisiblePosts().find(post => ids.includes(post.id));
        const row = first && Array.from(scroll.querySelectorAll?.('[data-action="select-mail"]') || [])
          .find(el => el.dataset.postId === first.id);
        if (row && this.sortMode !== 'default') row.scrollIntoView({ block: 'start' });
        else scroll.scrollTop = 0;
        this._lastListScrollTop = scroll.scrollTop;
      }
    }

    canAutoLoadFeed() {
      return Boolean(this.root && !document.hidden && !this.bossMode &&
        this.activeRail === 'mail' && this.activeFolder === 'inbox' &&
        !this.searchQuery && !this.authorFilter && !this.topicFilter &&
        !this.loadingRepliesId && this.filterMode === 'all' && this.isFeedSort() &&
        !this.loadingMore && this.feedLoadResult !== 'stalled' &&
        window.TO_PARSER?.isOnHomeFeed());
    }

    scheduleInitialPrefill() {
      if (this._prefillDone || this._prefillAttempts >= 3 ||
          !this.feedOrder.length || this.feedOrder.length >= 24 ||
          !this.canAutoLoadFeed() || this._prefillTimer !== null) return;
      this._prefillTimer = setTimeout(() => {
        this._prefillTimer = null;
        if (!this.canAutoLoadFeed() || this.feedOrder.length >= 24) return;
        this._prefillAttempts++;
        this.requestMoreFeedPosts({ automatic: true });
      }, 350);
    }

    cancelFeedLoad() {
      clearTimeout(this._feedTimer);
      clearTimeout(this._prefillTimer);
      this._feedTimer = null;
      this._prefillTimer = null;
      this._feedRequest = null;
      this.loadingMore = false;
    }

    finishFeedLoad(result, render = true) {
      this.cancelFeedLoad();
      this.feedLoadResult = result;
      if (result === 'stalled') this._prefillDone = true;
      if (render && this.root) this.renderMailList();
    }

    requestMoreFeedPosts({ automatic = false } = {}) {
      if (!this.root || this.bossMode || document.hidden || this.loadingMore) return;
      if (automatic && !this.canAutoLoadFeed()) return;
      if (!window.TO_PARSER?.isOnHomeFeed()) {
        if (!automatic) this.goHomeFeed();
        return;
      }
      clearTimeout(this._prefillTimer);
      this._prefillTimer = null;
      this._feedRequest = { retries: 0 };
      this.loadingMore = true;
      this.feedLoadResult = 'idle';
      this.renderMailList();

      const request = this._feedRequest;
      const attempt = () => {
        if (this._feedRequest !== request) return;
        if (!this.root || document.hidden || this.bossMode ||
            this.activeRail !== 'mail' || !window.TO_PARSER?.isOnHomeFeed() ||
            (automatic && (this.searchQuery || this.authorFilter || this.topicFilter ||
              this.activeFolder !== 'inbox' || this.filterMode !== 'all' || !this.isFeedSort()))) {
          this.finishFeedLoad('idle');
          return;
        }
        window.TO_PARSER.triggerFeedScrollLoad();
        window.TO_CONTENT?.forceRescrape();
        this._feedTimer = setTimeout(() => {
          if (this._feedRequest !== request) return;
          if (request.retries++ < 1) attempt();
          else this.finishFeedLoad('stalled');
        }, 3500);
      };
      attempt();
    }

    refreshFeed() {
      if (!this.root || this.bossMode) return;
      this.cancelFeedLoad();
      if (!window.TO_PARSER?.isOnHomeFeed()) {
        this.goHomeFeed();
        return;
      }
      location.reload();
    }

    goHomeFeed() {
      this.cancelFeedLoad();
      this.feedLoadResult = 'idle';
      this.bossMode = false;
      this.navigatedDetailFromFeed = false;
      this.loadingRepliesId = null;
      this.activeRail = 'mail';
      this.activeFolder = 'inbox';
      this.authorFilter = '';
      this.loadingMore = true;
      this.renderAll();

      const ok = window.TO_PARSER?.navigateToHomeFeed();
      if (ok) {
        this.showToast('正在切回「為你推薦」載入完整郵件…');
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 450);
        setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
        this._feedTimer = setTimeout(() => {
          this._feedTimer = null;
          if (this._feedRequest) return;
          this.loadingMore = false;
          this.feedLoadResult = window.TO_PARSER?.isOnHomeFeed() ? 'idle' : 'stalled';
          window.TO_CONTENT?.forceRescrape();
          if (this.root) this.renderMailList();
        }, 3000);
      } else {
        this.loadingMore = false;
        this.renderMailList();
      }
    }

    formatSubject(post) {
      if (post.isBossMock) return post.subject;
      // Gmail has no [External] subject tag; it would look wrong there.
      const prefix = this.settings.externalPrefix && !this.isGmail() ? '[外部郵件]' : '';
      return `${prefix}${post.subjectBase}`;
    }

    // Gmail zh-TW list dates: 「上午10:44」 today, 「12月10日」 this year, else 「2025/12/10」.
    gmailTimeLabel(p) {
      if (!Number.isFinite(p.timestamp) || p.isBossMock) return p.timeLabel || '時間不明';
      const d = new Date(p.timestamp);
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        const h = d.getHours();
        return `${h < 12 ? '上午' : '下午'}${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
      if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
      return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    }

    buildGmailHeaderHtml(titleText) {
      const visibleCount = this.isSideFolder() ? this.getSideItems().length : this.getVisiblePosts().length;
      const hasFilter = Boolean(this.authorFilter || this.topicFilter);
      const tabFolders = ['inbox', 'external', 'suggested', 'trending'];
      const showTabs = this.activeRail === 'mail' && !hasFilter && tabFolders.includes(this.activeFolder);
      const showCrumb = !showTabs;

      let tabs = '';
      if (showTabs) {
        const media = this.feedOrder.map((id) => this.feedPosts.get(id))
          .filter((p) => p && !this.deletedIds.has(p.id) && (p.hasMedia || p.linkCards.length > 0));
        const tab = (id, icon, label, badge, badgeColor, sub) => `
          <button class="to-gm-tab ${this.activeFolder === id ? 'active' : ''}" data-action="select-folder" data-folder="${id}">
            <span class="to-gm-tab-icon">${icon}</span>
            <span class="to-gm-tab-text">
              <span class="to-gm-tab-label">${label}${badge ? ` <span class="to-gm-tab-badge" style="background:${badgeColor}">${badge} 則新郵件</span>` : ''}</span>
              ${sub ? `<span class="to-gm-tab-sub">${escapeHtml(sub)}</span>` : ''}
            </span>
          </button>`;
        tabs = `
          <div class="to-gm-tabs">
            ${tab('inbox', GM.inbox, '主要', 0, '', '')}
            ${tab('external', GM.tag, '促銷內容', media.length, '#188038', media[0] ? `${media[0].author} — ${media[0].subjectBase}` : '')}
            ${tab('suggested', GM.people, '社交網路', this.sidebarSuggested.length, '#1a73e8', this.sidebarSuggested.map((s) => s.username).slice(0, 3).join('、'))}
            ${tab('trending', GM.info, '最新快訊', this.sidebarTrending.length, '#e8710a', this.sidebarTrending[0]?.title || '')}
          </div>`;
      }

      return `
        <div class="to-gm-toolbar">
          <button class="to-gm-iconbtn small to-gm-selectall" data-action="mark-read-toggle" title="選取">${GM.checkbox}${GM.caretDown}</button>
          <button class="to-gm-iconbtn" data-action="list-refresh" title="重新整理最新貼文（列表頂端下拉亦可）">${GM.refresh}</button>
          <button class="to-gm-iconbtn ${this.sortMode !== 'default' || this.filterMode !== 'all' ? 'active' : ''}" data-action="list-sort" data-has-dropdown="1" title="${escapeHtml(this.sortLabel())}">${GM.moreVert}</button>
          ${showCrumb ? `<span class="to-gm-crumb">${escapeHtml(titleText)}</span>` : ''}
          ${hasFilter ? `<button class="to-gm-clear" data-action="clear-author-filter">顯示全部</button>` : ''}
          <div class="to-gm-spacer"></div>
          <span class="to-gm-range">已載入 ${visibleCount} 則</span>
          <button class="to-gm-iconbtn" disabled title="較新">${GM.chevLeft}</button>
          <button class="to-gm-iconbtn" data-action="load-more" title="載入更多貼文" ${this.loadingMore || this.bossMode ? 'disabled' : ''}>${GM.chevRight}</button>
        </div>
        ${tabs}
      `;
    }

    buildGmailRowHtml(p, isSelected) {
      const isUnread = p.isBossMock ? Boolean(p.unread) : !this.readIds.has(p.id);
      const isFlagged = !p.isBossMock && this.flaggedIds.has(p.id);
      const chip = p.topicTag ? `<span class="to-gm-chip">${escapeHtml(p.topicTag)}</span>` : '';
      return `
        <div class="to-mail-row to-gm-row ${isUnread ? 'unread' : ''} ${isSelected ? 'selected' : ''}" data-action="select-mail" data-post-id="${escapeHtml(p.id)}">
          <span class="to-gm-row-icons">
            <span class="to-gm-cb">${GM.checkbox}</span>
            <button class="to-gm-star ${isFlagged ? 'on' : ''}" data-action="flag-selected" data-post-id="${escapeHtml(p.id)}" title="${isFlagged ? '已加星號' : '未加星號'}">${isFlagged ? GM.starOn : GM.star}</button>
            <span class="to-gm-imp">${GM.important}</span>
          </span>
          <span class="to-mail-sender">${escapeHtml(p.author)}</span>
          <span class="to-gm-snippet">${chip}<span class="to-gm-subject">${escapeHtml(this.formatSubject(p))}</span><span class="to-gm-preview"> - ${escapeHtml(p.preview)}</span></span>
          <span class="to-mail-badges">${p.hasMedia ? ICONS.clip : ''}</span>
          <span class="to-mail-time" title="${escapeHtml(p.fullTimeLabel || p.timeLabel)}">${escapeHtml(this.gmailTimeLabel(p))}</span>
        </div>
      `;
    }

    getVisiblePosts() {
      if (this.bossMode) {
        const list = window.TO_FAKE_EMAILS || [];
        if (!this.searchQuery) return list;
        const q = this.searchQuery.toLowerCase();
        return list.filter((m) =>
          (m.author + m.subject + m.preview).toLowerCase().includes(q)
        );
      }

      if (this.isSideFolder()) return [];

      const ids = this.topicFilter
        ? this.feedOrder.filter((id) => !this.topicFilter.knownIds.has(id))
        : this.feedOrder;
      let list = ids
        .map((id) => this.feedPosts.get(id))
        .filter(Boolean);

      if (this.activeRail === 'todo') {
        list = list.filter((p) => this.flaggedIds.has(p.id) && !this.deletedIds.has(p.id));
      } else if (this.activeFolder === 'deleted') {
        list = list.filter((p) => this.deletedIds.has(p.id));
      } else {
        list = list.filter((p) => !this.deletedIds.has(p.id));
        if (this.activeFolder === 'external') {
          list = list.filter((p) => p.hasMedia || p.linkCards.length > 0);
        } else if (this.activeFolder === 'hot') {
          list = list.filter((p) => this.flaggedIds.has(p.id) || p.likeCountNum >= 100 || p.hasReplyCountNum >= 20);
        } else if (this.activeFolder === 'sent') {
          list = list.filter((p) => p.isLiked);
        }
      }

      if (this.authorFilter) {
        list = list.filter((p) => p.author === this.authorFilter);
      }

      if (this.filterMode === 'unread') {
        list = list.filter((p) => !this.readIds.has(p.id));
      } else if (this.filterMode === 'media') {
        list = list.filter((p) => p.hasMedia);
      }

      if (this.searchQuery) {
        const q = this.searchQuery.toLowerCase();
        list = list.filter((p) =>
          `${p.author} ${p.topicTag} ${p.bodyText} ${p.subjectBase}`.toLowerCase().includes(q)
        );
      }

      if (this.sortMode === 'newest' || this.sortMode === 'oldest') {
        const direction = this.sortMode === 'newest' ? -1 : 1;
        // Unknown timestamps last in either direction; stable equal times.
        list.sort((a, b) => {
          const knownA = Number.isFinite(a.timestamp);
          const knownB = Number.isFinite(b.timestamp);
          if (knownA !== knownB) return knownA ? -1 : 1;
          return knownA ? direction * (a.timestamp - b.timestamp) : 0;
        });
      } else if (this.sortMode === 'likes') {
        list = [...list].sort((a, b) => b.likeCountNum - a.likeCountNum);
      } else if (this.sortMode === 'replies') {
        list = [...list].sort((a, b) => b.hasReplyCountNum - a.hasReplyCountNum);
      }

      return list;
    }

    getSelectedPost() {
      if (this.bossMode) {
        const list = window.TO_FAKE_EMAILS || [];
        return list.find((m) => m.id === this.bossSelectedId) || null;
      }
      if (!this.selectedPostId) return null;
      return this.feedPosts.get(this.selectedPostId) || null;
    }

    canUseReadingNav() {
      return !this.bossMode && ['mail', 'todo'].includes(this.activeRail) && !this.isSideFolder();
    }

    selectNextUnread() {
      if (!this.canUseReadingNav()) return false;
      const posts = this.getVisiblePosts();
      const index = posts.findIndex(p => p.id === this.selectedPostId);
      const ordered = posts.slice(index + 1).concat(posts.slice(0, index + 1));
      const next = ordered.find(p => !this.readIds.has(p.id));
      if (!next) {
        this.showToast('目前清單沒有未讀貼文');
        return false;
      }
      this.selectPost(next.id);
      this.revealSelectedRow(next.id);
      return true;
    }

    revealSelectedRow(id) {
      const row = Array.from(this.root?.querySelectorAll?.('[data-action="select-mail"]') || [])
        .find(el => el.dataset.postId === id);
      row?.scrollIntoView({ block: 'nearest' });
    }

    jumpListTop() {
      const scroll = this.root?.querySelector('#to-list-scroll');
      if (scroll) scroll.scrollTop = 0;
      this._lastListScrollTop = 0;
    }

    toggleUnreadView() {
      if (!this.canUseReadingNav()) return;
      this.filterMode = this.filterMode === 'unread' ? 'all' : 'unread';
      this.jumpListTop();
      this.renderMailList();
    }

    renderReadingNav() {
      const slot = this.root?.querySelector('#to-reading-nav');
      if (!slot) return;
      if (!this.canUseReadingNav()) {
        setHtml(slot, '');
        return;
      }
      const posts = this.getVisiblePosts();
      const unread = posts.filter(post => !this.readIds.has(post.id)).length;
      const index = posts.findIndex(post => post.id === this.selectedPostId);
      const count = index >= 0 ? `${index + 1} / ${posts.length}` : `${posts.length} 則`;
      const nextDisabled = !posts.length || (index === posts.length - 1 && !this.canAutoLoadFeed());
      setHtml(slot, `
        <div class="to-nav-status">
          <span>${escapeHtml(this.sortLabel())} · ${count}</span>
          <span aria-live="polite">未讀 ${unread} 則</span>
        </div>
        <div class="to-nav-actions">
          <button type="button" data-action="previous-post" title="上一則 (↑ / K)" ${index <= 0 ? 'disabled' : ''}>‹ 上一則</button>
          <button type="button" data-action="next-post" title="下一則 (↓ / J)" ${nextDisabled ? 'disabled' : ''}>下一則 ›</button>
          <button type="button" data-action="next-unread" title="下一則未讀 (N)" ${unread ? '' : 'disabled'}>下一則未讀</button>
          <button type="button" data-action="toggle-unread-view" aria-pressed="${this.filterMode === 'unread'}">${this.filterMode === 'unread' ? '全部' : '只看未讀'}</button>
          <button type="button" data-action="jump-list-top" aria-label="回到列表頂端" title="回到列表頂端">↑</button>
        </div>
      `);
    }

    stepSelection(delta) {
      const list = this.getVisiblePosts();
      if (!list.length) return;
      const curId = this.bossMode ? this.bossSelectedId : this.selectedPostId;
      const idx = list.findIndex((p) => p.id === curId);
      const nextIdx = idx < 0 ? 0 : Math.max(0, Math.min(list.length - 1, idx + delta));
      if (nextIdx !== idx) {
        this.selectPost(list[nextIdx].id);
        this.revealSelectedRow(list[nextIdx].id);
      }
      if (delta > 0 && nextIdx >= list.length - 2 && this.canAutoLoadFeed()) {
        this.requestMoreFeedPosts({ automatic: true });
      }
    }

    selectPost(postId) {
      if (!postId) return;
      if (this.bossMode) {
        this.bossSelectedId = postId;
        this.renderMailList();
        this.renderReadingPane();
        return;
      }

      if (!this.feedPosts.has(postId)) return;
      if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl() && postId !== this.selectedPostId) {
        this.navigatedDetailFromFeed = false;
        this.loadingRepliesId = null;
        window.TO_PARSER.navigateBackToFeed();
      }

      this.activeRail = 'mail';
      this.selectedPostId = postId;
      this.readIds.add(postId);
      this.renderRail();
      this.renderFolders();
      this.renderRibbon();
      this.renderMailList();
      this.renderReadingPane();
    }

    toggleRevealMedia(postId) {
      if (this.revealedMediaIds.has(postId)) {
        this.revealedMediaIds.delete(postId);
      } else {
        this.revealedMediaIds.add(postId);
      }
      this.renderReadingPane();
    }

    stepLightbox(delta) {
      if (!this.lightbox) return;
      const len = this.lightbox.images.length;
      if (!len) return;
      this.lightbox.index = (this.lightbox.index + delta + len) % len;
      this.renderModal();
    }

    handleAction(action, el, e) {
      switch (action) {
        case 'toggle-folders':
          this.folderCollapsed = !this.folderCollapsed;
          this.renderFolders();
          break;
        case 'clear-search': {
          this.searchQuery = '';
          const inp = this.root.querySelector('.to-search-input');
          if (inp) inp.value = '';
          el.style.display = 'none';
          this.renderMailList();
          break;
        }
        case 'menu-file':
          this.openDropdown(el, [
            { label: '重新同步貼文清單', onClick: () => { window.TO_CONTENT?.forceRescrape(); this.showToast('已同步最新郵件'); } },
            { label: '載入更多貼文', onClick: () => this.requestMoreFeedPosts() },
            { label: '切換至原版 Threads 介面', onClick: () => window.TO_CONTENT?.setEnabled(false) }
          ]);
          break;
        case 'menu-home':
          if (!this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
            this.goHomeFeed();
            return;
          }
          this.activeRail = 'mail';
          this.authorFilter = '';
          this.renderAll();
          break;
        case 'go-home-feed':
          this.goHomeFeed();
          break;
        case 'menu-view':
          this.openDropdown(el, [
            { label: `${this.settings.blurMedia ? '✓ ' : ''}預設模糊圖片與影片`, onClick: () => window.TO_CONTENT?.updateOption('blurMedia', !this.settings.blurMedia) },
            { label: `${this.settings.hoverPeek ? '✓ ' : ''}滑鼠懸停微預覽圖片`, onClick: () => window.TO_CONTENT?.updateOption('hoverPeek', !this.settings.hoverPeek) },
            { label: `${this.settings.externalPrefix ? '✓ ' : ''}主旨顯示 [外部郵件] 前綴`, onClick: () => window.TO_CONTENT?.updateOption('externalPrefix', !this.settings.externalPrefix) },
            { label: `${this.folderCollapsed ? '' : '✓ '}顯示左側資料夾窗格`, onClick: () => { this.folderCollapsed = !this.folderCollapsed; this.renderFolders(); } }
          ]);
          break;
        case 'menu-help':
          this.helpOpen = true;
          this.renderModal();
          break;
        case 'close-modal':
          if (el.classList.contains('to-modal-backdrop') && e.target !== el) return;
          this.helpOpen = false;
          this.lightbox = null;
          this.renderModal();
          break;
        case 'boss-toggle':
          this.toggleBossMode();
          break;
        case 'rail-switch': {
          const view = el.dataset.rail;
          if (view === 'boss') {
            this.toggleBossMode();
            return;
          }
          if (view === 'apps') {
            this.openDropdown(el, [
              { label: '切換回原版 Threads', onClick: () => window.TO_CONTENT?.setEnabled(false) },
              { label: '快速鍵說明', onClick: () => { this.helpOpen = true; this.renderModal(); } }
            ]);
            return;
          }
          this.activeRail = view;
          if (view === 'mail') {
            this.authorFilter = '';
            if (!this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
              this.goHomeFeed();
              return;
            }
          }
          this.renderAll();
          break;
        }
        case 'select-side':
          this.selectedSideId = el.dataset.sideId;
          this.renderMailList();
          this.renderReadingPane();
          break;
        case 'side-open': {
          const item = this.getSelectedSideItem();
          if (!item) break;
          const ok = window.TO_PARSER?.openSidebarItem(item.id);
          if (!ok) {
            this.showToast('項目已不在頁面上，請重新同步');
            break;
          }
          this.activeFolder = 'inbox';
          if (item.kind === 'suggested') {
            this.topicFilter = null;
            this.authorFilter = item.username;
          } else {
            this.authorFilter = '';
            this.topicFilter = { label: item.title, knownIds: new Set(this.feedOrder) };
          }
          this.renderAll();
          this.showToast(item.kind === 'suggested' ? `正在載入 ${item.username} 的郵件…` : `正在載入「${item.title}」相關郵件…`);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 600);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1600);
          break;
        }
        case 'side-follow': {
          const item = this.getSelectedSideItem();
          if (!item) break;
          if (window.TO_PARSER?.followSidebarSuggestion(item.id)) {
            this.showToast(item.isFollowing ? '已更新追蹤狀態' : `已將 ${item.username} 加入連絡人`);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 600);
          } else {
            this.showToast('找不到原始追蹤按鈕，請重新同步');
          }
          break;
        }
        case 'select-folder':
          this.activeRail = 'mail';
          this.activeFolder = el.dataset.folder;
          this.authorFilter = '';
          this.topicFilter = null;
          if (el.dataset.folder === 'inbox' && !this.bossMode && window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed()) {
            this.goHomeFeed();
            return;
          }
          this.renderAll();
          break;
        case 'select-mail':
          this.selectPost(el.dataset.postId);
          break;
        case 'previous-post':
          this.stepSelection(-1);
          break;
        case 'next-post':
          this.stepSelection(1);
          break;
        case 'next-unread':
          this.selectNextUnread();
          break;
        case 'toggle-unread-view':
          this.toggleUnreadView();
          break;
        case 'jump-list-top':
          this.jumpListTop();
          break;
        case 'close-reading':
          if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl()) {
            this.navigatedDetailFromFeed = false;
            window.TO_PARSER.navigateBackToFeed();
          }
          if (this.bossMode) this.bossSelectedId = null;
          else this.selectedPostId = null;
          this.renderRibbon();
          this.renderMailList();
          this.renderReadingPane();
          break;
        case 'new-mail':
          this.activeRail = 'compose';
          this.renderReadingPane();
          break;
        case 'new-mail-menu':
          this.openDropdown(el, [
            { label: '開啟偽裝撰寫草稿（工作筆記）', onClick: () => { this.activeRail = 'compose'; this.renderReadingPane(); } },
            { label: '切換至原版 Threads 發文', onClick: () => { window.TO_CONTENT?.setEnabled(false); setTimeout(() => window.TO_PARSER?.triggerNativeCreate(), 200); } }
          ]);
          break;
        case 'quick-steps':
          this.openDropdown(el, [
            { label: '⚡ 立即同步 / 載入更多貼文', onClick: () => this.requestMoreFeedPosts() },
            { label: '🛡️ 立即啟用老闆鍵 (Esc)', onClick: () => this.toggleBossMode(true) },
            { label: '👁️ 切換全部圖片模糊設定', onClick: () => window.TO_CONTENT?.updateOption('blurMedia', !this.settings.blurMedia) },
            { label: '↩️ 暫時關閉 Outlook 模式', onClick: () => window.TO_CONTENT?.setEnabled(false) }
          ]);
          break;
        case 'mark-read-toggle': {
          const sel = this.getSelectedPost();
          if (this.bossMode) {
            this.showToast('已更新讀取狀態');
            return;
          }
          if (sel) {
            if (this.readIds.has(sel.id)) {
              this.readIds.delete(sel.id);
              this.showToast('已標記為未讀取');
            } else {
              this.readIds.add(sel.id);
              this.showToast('已標記為已讀取');
            }
          } else {
            this.getVisiblePosts().forEach((p) => this.readIds.add(p.id));
            this.showToast('已將目前清單全部標記為已讀取');
          }
          this.renderFolders();
          this.renderMailList();
          break;
        }
        case 'delete-selected': {
          const sel = this.getSelectedPost();
          if (!sel || this.bossMode) return;
          if (this.activeFolder === 'deleted') {
            this.deletedIds.delete(sel.id);
            this.showToast('已還原至收件匣');
          } else {
            this.deletedIds.add(sel.id);
            this.selectedPostId = null;
            this.showToast('已移至「已刪除的項目」');
          }
          this.renderAll();
          break;
        }
        case 'flag-selected': {
          const postId = el.dataset.postId || this.selectedPostId;
          if (!postId || this.bossMode) return;
          if (this.flaggedIds.has(postId)) {
            this.flaggedIds.delete(postId);
            this.showToast('已取消旗標');
          } else {
            this.flaggedIds.add(postId);
            this.showToast('已加上重點旗標');
          }
          this.renderFolders();
          this.renderMailList();
          this.renderReadingPane();
          break;
        }
        case 'toggle-summary': {
          const postId = el.dataset.postId;
          if (this.summaryOpenIds.has(postId)) this.summaryOpenIds.delete(postId);
          else this.summaryOpenIds.add(postId);
          this.renderReadingPane();
          break;
        }
        case 'toggle-reveal-media':
          this.toggleRevealMedia(el.dataset.postId);
          break;
        case 'open-lightbox': {
          const postId = el.dataset.postId;
          const idx = Number(el.dataset.index || 0);
          const post = this.feedPosts.get(postId) ||
            Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === postId);
          if (post && Number.isInteger(idx) && idx >= 0 && idx < (post.images?.length || 0)) {
            this.lightbox = { images: post.images, index: idx };
            this.renderModal();
          }
          break;
        }
        case 'lightbox-prev':
          e.stopPropagation();
          this.stepLightbox(-1);
          break;
        case 'lightbox-next':
          e.stopPropagation();
          this.stepLightbox(1);
          break;
        case 'like-post': {
          const postId = el.dataset.postId;
          if (this.bossMode) return;
          const res = window.TO_PARSER?.triggerAction(postId, 'like');
          if (res?.ok) {
            this.showToast('已同步讚狀態至 Threads');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 350);
          } else {
            this.showToast('請確認已在 Threads 登入後再互動');
          }
          break;
        }
        case 'repost-post': {
          const postId = el.dataset.postId;
          if (this.bossMode) return;
          const res = window.TO_PARSER?.triggerAction(postId, 'repost');
          if (res?.ok) {
            this.showToast('已觸發 Threads 轉發');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 400);
          } else {
            this.showToast('請先開啟原始貼文或登入 Threads');
          }
          break;
        }
        case 'load-replies': {
          const postId = el.dataset.postId;
          const post = this.feedPosts.get(postId);
          if (!post || this.loadingRepliesId === postId) return;
          const retry = this.replyLoadFailedIds.delete(postId);
          if (!retry && this.expandedRepliesIds.has(postId) && this.repliesByPostId.has(postId)) {
            this.expandedRepliesIds.delete(postId);
            if (this.navigatedDetailFromFeed && window.TO_PARSER?.getPostDetailIdFromUrl() === postId) {
              this.navigatedDetailFromFeed = false;
              window.TO_PARSER.navigateBackToFeed();
            }
            this.renderReadingPane();
            return;
          }
          this.expandedRepliesIds.add(postId);
          this.loadingRepliesId = postId;
          this.renderReadingPane();
          if (window.TO_PARSER?.getPostDetailIdFromUrl?.() === postId) {
            window.TO_CONTENT?.forceRescrape();
          } else {
            this.navigatedDetailFromFeed = true;
            if (!window.TO_PARSER?.navigateToPostDetail?.(post)) {
              this.loadingRepliesId = null;
              this.navigatedDetailFromFeed = false;
              this.replyLoadFailedIds.add(postId);
              this.renderReadingPane();
              return;
            }
          }
          setTimeout(() => {
            if (this.loadingRepliesId === postId) {
              this.loadingRepliesId = null;
              this.replyLoadFailedIds.add(postId);
              window.TO_CONTENT?.forceRescrape();
              if (this.root) this.renderReadingPane();
            }
          }, 6500);
          break;
        }
        case 'filter-author': {
          const author = el.dataset.author;
          this.authorFilter = this.authorFilter === author ? '' : author;
          this.activeRail = 'mail';
          this.renderAll();
          if (this.authorFilter) this.showToast(`僅顯示來自 ${author} 的郵件`);
          break;
        }
        case 'clear-author-filter':
          this.authorFilter = '';
          this.topicFilter = null;
          this.renderMailList();
          break;
        case 'show-new-posts':
          this.showNewPosts();
          break;
        case 'list-refresh':
          this.refreshFeed();
          break;
        case 'list-filter':
          this.openDropdown(el, [
            { label: `${this.filterMode === 'all' ? '✓ ' : ''}全部郵件`, onClick: () => { this.filterMode = 'all'; this.renderMailList(); } },
            { label: `${this.filterMode === 'unread' ? '✓ ' : ''}僅顯示未讀取`, onClick: () => { this.filterMode = 'unread'; this.renderMailList(); } },
            { label: `${this.filterMode === 'media' ? '✓ ' : ''}僅顯示含附件 (圖片/影片)`, onClick: () => { this.filterMode = 'media'; this.renderMailList(); } }
          ]);
          break;
        case 'list-sort':
          this.openDropdown(el, [
            ...[['newest', '最新發文優先'], ['oldest', '最舊發文優先'], ['default', 'Threads 推薦順序'],
              ['likes', '依熱門度 (讚數)'], ['replies', '依討論度 (回覆數)']].map(([mode, label]) => ({
              label: `${this.sortMode === mode ? '✓ ' : ''}${label}`,
              onClick: () => this.setSortMode(mode)
            }))
          ]);
          break;
        case 'load-more':
          this.requestMoreFeedPosts();
          break;
        case 'expand-sub-replies': {
          const replyId = el.dataset.replyId;
          const res = window.TO_PARSER?.triggerExpandSubReplies(replyId);
          if (res?.ok) {
            this.showToast('正在展開樓中樓回覆…');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 450);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
          } else {
            const replyObj = Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === replyId);
            if (replyObj) {
              this.navigatedDetailFromFeed = true;
              this.loadingRepliesId = replyObj.id;
              this.selectedPostId = replyObj.id;
              window.TO_PARSER?.navigateToPostDetail(replyObj);
              this.showToast('正在開啟子討論串…');
            }
          }
          break;
        }
        case 'open-reply-thread': {
          const replyId = el.dataset.replyId;
          const replyObj = Array.from(this.repliesByPostId.values()).flat().find((r) => r.id === replyId);
          if (!replyObj) return;
          const inlineRes = window.TO_PARSER?.triggerExpandSubReplies(replyId);
          if (inlineRes?.ok) {
            this.showToast('正在展開子回覆…');
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 500);
            setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1300);
            return;
          }
          this.navigatedDetailFromFeed = true;
          this.loadingRepliesId = replyObj.id;
          this.selectedPostId = replyObj.id;
          window.TO_PARSER?.navigateToPostDetail(replyObj);
          this.showToast('正在開啟此留言的子回覆串…');
          break;
        }
        case 'load-more-replies':
          window.TO_PARSER?.loadMoreReplies();
          this.showToast('正在載入更多回覆…');
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 700);
          setTimeout(() => window.TO_CONTENT?.forceRescrape(), 1700);
          break;
        case 'copy-link': {
          const url = el.dataset.url;
          if (url && navigator.clipboard) {
            navigator.clipboard.writeText(url).then(() => this.showToast('已複製貼文連結')).catch(() => {});
          }
          break;
        }
        case 'discard-compose':
          this.activeRail = 'mail';
          this.renderReadingPane();
          break;
        case 'save-draft':
          this.showToast('已將草稿儲存至「草稿」資料夾');
          break;
      }
    }

    openDropdown(anchorEl, items) {
      const rect = anchorEl.getBoundingClientRect();
      this.dropdown = {
        top: Math.min(window.innerHeight - 160, rect.bottom + 4),
        left: Math.min(window.innerWidth - 220, Math.max(8, rect.left)),
        items
      };
      this.renderDropdown();
    }

    showToast(msg) {
      if (!this.root) return;
      const el = this.root.querySelector('#to-toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
    }

    renderAll() {
      if (!this.root) return;
      this._lastReadingFp = '';
      this._lastListFp = '';
      const searchInput = this.root.querySelector('.to-search-input');
      if (searchInput) {
        searchInput.placeholder = '搜尋已載入的貼文、作者或主題…';
      }
      const avatar = this.root.querySelector('#to-gm-avatar');
      if (avatar) {
        const acct = this.settings.accountEmail || 'work@company.com.tw';
        avatar.textContent = (acct[0] || 'W').toUpperCase();
        avatar.title = `Google 帳戶\n${acct}`;
      }
      const badge = this.root.querySelector('#to-status-badge');
      if (badge) {
        badge.textContent = this.bossMode ? '工作模式 (Esc 返回)' : '已同步';
        badge.classList.toggle('boss-on', this.bossMode);
      }
      this.renderRail();
      this.renderRibbon();
      this.renderFolders();
      this.renderMailList();
      this.renderReadingPane();
      this.renderModal();
      this.renderDropdown();
    }

    renderRail() {
      const rail = this.root.querySelector('#to-app-rail');
      if (!rail) return;
      if (this.isGmail()) {
        // Gmail's right-hand side panel (Calendar / Keep / Tasks / Contacts).
        setHtml(rail, `
          <button class="to-rail-btn ${this.activeRail === 'calendar' ? 'active' : ''}" data-action="rail-switch" data-rail="calendar" title="日曆">${GM.railCalendar}</button>
          <button class="to-rail-btn" data-action="select-folder" data-folder="hot" title="Keep">${GM.railKeep}</button>
          <button class="to-rail-btn ${this.activeRail === 'todo' ? 'active' : ''}" data-action="rail-switch" data-rail="todo" title="Tasks">${GM.railTasks}</button>
          <button class="to-rail-btn ${this.activeRail === 'contacts' ? 'active' : ''}" data-action="rail-switch" data-rail="contacts" title="聯絡人">${GM.railContacts}</button>
          <div class="to-gm-rail-sep"></div>
          <button class="to-rail-btn" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="取得外掛程式">${GM.plus}</button>
        `);
        return;
      }
      setHtml(rail, `
        <button class="to-rail-btn ${this.activeRail === 'mail' ? 'active' : ''}" data-action="rail-switch" data-rail="mail" title="郵件">${ICONS.mailRail}</button>
        <button class="to-rail-btn ${this.activeRail === 'calendar' ? 'active' : ''}" data-action="rail-switch" data-rail="calendar" title="行事曆">${ICONS.calendarRail}</button>
        <button class="to-rail-btn" data-action="rail-switch" data-rail="boss" title="Copilot / 老闆鍵 (Esc)">${ICONS.copilot}</button>
        <button class="to-rail-btn ${this.activeRail === 'contacts' ? 'active' : ''}" data-action="rail-switch" data-rail="contacts" title="連絡人">${ICONS.peopleRail}</button>
        <button class="to-rail-btn ${this.activeRail === 'todo' ? 'active' : ''}" data-action="rail-switch" data-rail="todo" title="To Do (已標記旗標)">${ICONS.todoRail}</button>
        <button class="to-rail-btn" data-action="select-folder" data-folder="hot" title="重點討論">${ICONS.notesRail}</button>
        <button class="to-rail-btn" data-action="select-folder" data-folder="external" title="OneDrive (含附件貼文)">${ICONS.cloudRail}</button>
        <div class="to-rail-spacer"></div>
        <button class="to-rail-btn" data-action="rail-switch" data-rail="apps" data-has-dropdown="1" title="更多應用程式與設定">${ICONS.appsRail}</button>
      `);
    }

    renderRibbon() {
      const row = this.root.querySelector('#to-ribbon-row');
      if (!row) return;
      const sel = this.getSelectedPost();
      const hasSel = Boolean(sel);
      const isFlagged = sel && !this.bossMode && this.flaggedIds.has(sel.id);

      setHtml(row, `
        <div class="to-ribbon">
          <div class="to-new-mail-group">
            <button class="to-new-mail-btn" data-action="new-mail">${ICONS.compose}<span>新郵件</span></button>
            <button class="to-new-mail-caret" data-action="new-mail-menu" data-has-dropdown="1" title="更多選項">${ICONS.caretDown}</button>
          </div>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="delete-selected" ${hasSel ? '' : 'disabled'} title="${this.activeFolder === 'deleted' ? '還原項目' : '刪除 / 隱藏此貼文'}">${ICONS.trash}</button>
          <button class="to-ribbon-btn" data-action="delete-selected" ${hasSel ? '' : 'disabled'} title="封存">${ICONS.archive}</button>
          <button class="to-ribbon-btn" data-action="mark-read-toggle" title="清理">${ICONS.sweep}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="load-replies" data-post-id="${escapeHtml(sel?.id || '')}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="展開回覆串">${ICONS.reply}</button>
          <button class="to-ribbon-btn" data-action="repost-post" data-post-id="${escapeHtml(sel?.id || '')}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="轉寄 / 轉發">${ICONS.forward}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="quick-steps" data-has-dropdown="1">${ICONS.bolt}<span>快速步驟</span>${ICONS.caretDown}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="mark-read-toggle">${ICONS.markRead}<span>${hasSel ? '已讀取/未讀取' : '全部標記為已讀取'}</span></button>
          <button class="to-ribbon-btn ${isFlagged ? 'active' : ''}" data-action="flag-selected" data-post-id="${escapeHtml(sel?.id || '')}" ${hasSel && !this.bossMode ? '' : 'disabled'} title="標記旗標">${isFlagged ? ICONS.flagFilled : ICONS.flag}</button>
          <div class="to-ribbon-sep"></div>
          <button class="to-ribbon-btn" data-action="list-refresh" title="重新整理最新貼文（列表頂端下拉亦可）">${ICONS.refresh}<span>同步</span></button>
        </div>
        <button class="to-copilot-orb ${this.bossMode ? 'boss-active' : ''}" data-action="boss-toggle" title="Copilot / 老闆鍵 (Esc)">
          ${ICONS.copilot}
        </button>
      `);
    }

    renderFolders() {
      const pane = this.root.querySelector('#to-folder-pane');
      if (!pane) return;
      pane.classList.toggle('collapsed', this.folderCollapsed);

      const allActive = this.feedOrder
        .map((id) => this.feedPosts.get(id))
        .filter((p) => p && !this.deletedIds.has(p.id));

      const unreadCount = this.bossMode
        ? (window.TO_FAKE_EMAILS || []).filter((m) => m.unread).length
        : allActive.filter((p) => !this.readIds.has(p.id)).length;
      const mediaCount = this.bossMode ? 142 : allActive.filter((p) => p.hasMedia || p.linkCards.length > 0).length;
      const hotCount = this.bossMode ? 18 : allActive.filter((p) => this.flaggedIds.has(p.id) || p.likeCountNum >= 100 || p.hasReplyCountNum >= 20).length;
      const delCount = this.bossMode ? 6 : this.deletedIds.size;
      const accountLabel = escapeHtml(this.settings.accountEmail || 'work@company.com.tw');

      if (this.isGmail()) {
        const onMail = this.activeRail === 'mail';
        const nav = (opts) => `
          <button class="to-folder-item ${opts.active ? 'active' : ''} ${opts.bold ? 'bold' : ''}" data-action="${opts.action}" ${opts.attrs || ''}>
            ${opts.icon}
            <span class="to-folder-name">${opts.label}</span>
            <span class="to-folder-count">${opts.count || ''}</span>
          </button>`;
        const folder = (id) => `data-folder="${id}"`;
        setHtml(pane, `
          <button class="to-gm-compose" data-action="new-mail">${GM.pencil}<span>撰寫</span></button>
          ${nav({ label: '收件匣', icon: GM.inbox, action: 'select-folder', attrs: folder('inbox'), active: onMail && this.activeFolder === 'inbox', count: unreadCount, bold: unreadCount > 0 })}
          ${nav({ label: '已加星號', icon: GM.star, action: 'rail-switch', attrs: 'data-rail="todo"', active: this.activeRail === 'todo' })}
          ${nav({ label: '已延後', icon: GM.clock, action: 'select-folder', attrs: folder('hot'), active: onMail && this.activeFolder === 'hot' })}
          ${nav({ label: '寄件備份', icon: GM.send, action: 'select-folder', attrs: folder('sent'), active: onMail && this.activeFolder === 'sent' })}
          ${nav({ label: '草稿', icon: GM.draft, action: 'new-mail', active: this.activeRail === 'compose', count: 1 })}
          ${nav({ label: '垃圾桶', icon: GM.trash, action: 'select-folder', attrs: folder('deleted'), active: onMail && this.activeFolder === 'deleted', count: delCount })}
          <div class="to-gm-labels-head"><span>標籤</span><button class="to-gm-iconbtn small" data-action="menu-view" data-has-dropdown="1" title="建立新標籤">${GM.plus}</button></div>
          ${nav({ label: '01_重點追蹤', icon: GM.labelDot('#f28b82'), action: 'select-folder', attrs: folder('hot'), count: hotCount })}
          ${nav({ label: '02_專案通知', icon: GM.labelDot('#fdcfe8'), action: 'select-folder', attrs: folder('external'), active: onMail && this.activeFolder === 'external', count: mediaCount })}
          ${this.bossMode ? '' : nav({ label: '03_最新趨勢話題', icon: GM.labelDot('#aecbfa'), action: 'select-folder', attrs: folder('trending'), active: onMail && this.activeFolder === 'trending', count: this.sidebarTrending.length })}
          ${this.bossMode ? '' : nav({ label: '04_追蹤建議', icon: GM.labelDot('#a8dab5'), action: 'select-folder', attrs: folder('suggested'), active: onMail && this.activeFolder === 'suggested', count: this.sidebarSuggested.length })}
          ${nav({ label: '99_noreply', icon: GM.labelDot('#8ab4f8'), action: 'boss-toggle', count: 5 })}
        `);
        return;
      }

      setHtml(pane, `
        <div class="to-folder-section-title">${ICONS.caretDown}<span>我的最愛</span></div>
        <button class="to-folder-item ${this.activeFolder === 'inbox' && this.activeRail === 'mail' ? 'active' : ''}" data-action="select-folder" data-folder="inbox">
          ${ICONS.inbox}
          <span class="to-folder-name">收件匣</span>
          <span class="to-folder-count">${unreadCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'sent' ? 'active' : ''}" data-action="select-folder" data-folder="sent">
          ${ICONS.sent}
          <span class="to-folder-name">寄件備份</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'deleted' ? 'active' : ''}" data-action="select-folder" data-folder="deleted">
          ${ICONS.trash}
          <span class="to-folder-name">已刪除的項目</span>
          <span class="to-folder-count">${delCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'hot' ? 'active' : ''}" data-action="select-folder" data-folder="hot">
          ${ICONS.folder}
          <span class="to-folder-name">01_重點追蹤</span>
          <span class="to-folder-count">${hotCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'external' ? 'active' : ''}" data-action="select-folder" data-folder="external">
          ${ICONS.folderPink}
          <span class="to-folder-name">02_專案通知</span>
          <span class="to-folder-count">${mediaCount || ''}</span>
        </button>
        ${this.bossMode ? '' : `
        <button class="to-folder-item ${this.activeFolder === 'trending' ? 'active' : ''}" data-action="select-folder" data-folder="trending">
          ${ICONS.folder}
          <span class="to-folder-name">03_最新趨勢話題</span>
          <span class="to-folder-count">${this.sidebarTrending.length || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'suggested' ? 'active' : ''}" data-action="select-folder" data-folder="suggested">
          ${ICONS.folder}
          <span class="to-folder-name">04_追蹤建議</span>
          <span class="to-folder-count">${this.sidebarSuggested.length || ''}</span>
        </button>`}

        <div class="to-folder-divider"></div>

        <div class="to-folder-section-title">${ICONS.caretDown}<span title="${accountLabel}">${accountLabel}</span></div>
        <button class="to-folder-item ${this.activeFolder === 'inbox' && this.activeRail === 'mail' ? 'active' : ''}" data-action="select-folder" data-folder="inbox">
          ${ICONS.inbox}
          <span class="to-folder-name">收件匣</span>
          <span class="to-folder-count">${unreadCount || ''}</span>
        </button>
        <button class="to-folder-item ${this.activeRail === 'compose' ? 'active' : ''}" data-action="new-mail">
          ${ICONS.draft}
          <span class="to-folder-name">草稿</span>
          <span class="to-folder-count muted">[1]</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'sent' ? 'active' : ''}" data-action="select-folder" data-folder="sent">
          ${ICONS.sent}
          <span class="to-folder-name">寄件備份</span>
        </button>
        <button class="to-folder-item ${this.activeFolder === 'deleted' ? 'active' : ''}" data-action="select-folder" data-folder="deleted">
          ${ICONS.trash}
          <span class="to-folder-name">已刪除的項目</span>
          <span class="to-folder-count">${delCount || ''}</span>
        </button>
        <button class="to-folder-item" data-action="boss-toggle">
          ${ICONS.folder}
          <span class="to-folder-name">00_系統公告</span>
          <span class="to-folder-count muted">5</span>
        </button>
      `);
    }

    groupVisiblePosts(posts) {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
      const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
      const groups = [];
      for (const post of posts) {
        const t = post.timestamp;
        const bucket = post.isBossMock ? (post.bucket || '今天') :
          !Number.isFinite(t) ? '時間不明' :
          t >= today ? '今天' : t >= yesterday ? '昨天' : t >= week ? '本週' : '更早';
        const last = groups[groups.length - 1];
        if (last && last.bucket === bucket) last.items.push(post);
        else groups.push({ bucket, items: [post] });
      }
      return groups;
    }

    captureListAnchor(scroll) {
      if (scroll.scrollTop <= 1) return null;
      const viewport = scroll.getBoundingClientRect();
      for (const row of scroll.querySelectorAll('[data-action="select-mail"]')) {
        const rect = row.getBoundingClientRect();
        if (rect.bottom > viewport.top && rect.top < viewport.bottom) {
          return { id: row.dataset.postId, offset: rect.top - viewport.top };
        }
      }
      return null;
    }

    restoreListAnchor(scroll, anchor) {
      if (!anchor) return;
      const row = Array.from(scroll.querySelectorAll('[data-action="select-mail"]'))
        .find(el => el.dataset.postId === anchor.id);
      if (!row) return;
      const offset = row.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      scroll.scrollTop += offset - anchor.offset;
      this._lastListScrollTop = scroll.scrollTop;
    }

    renderMailList() {
      const header = this.root.querySelector('#to-list-header');
      const scrollEl = this.root.querySelector('#to-list-scroll');
      if (!header || !scrollEl) return;
      this.renderNewPostsNotice();
      this.renderReadingNav();
      if (!this._pullRefreshing && !this.canPullRefresh(scrollEl) && this._pullAmount) this.resetPullRefresh();

      const folderTitles = {
        inbox: '收件匣',
        external: '02_專案通知',
        hot: '01_重點追蹤',
        trending: '03_最新趨勢話題',
        suggested: '04_追蹤建議',
        sent: '寄件備份',
        deleted: '已刪除的項目'
      };
      const titleText =
        this.activeRail === 'todo' ? '已標記旗標' :
        this.activeRail === 'contacts' ? '聯絡人清單' :
        this.authorFilter ? `@${this.authorFilter}` :
        this.topicFilter ? `# ${this.topicFilter.label}` :
        folderTitles[this.activeFolder] || '收件匣';

      setHtml(header, this.isGmail() ? this.buildGmailHeaderHtml(titleText) : `
        <div class="to-list-title-wrap">
          <span class="to-list-title">${escapeHtml(titleText)}</span>
          ${ICONS.star}
          ${this.authorFilter || this.topicFilter ? `<button class="to-outline-btn" data-action="clear-author-filter" style="height:22px;font-size:11px">全部</button>` : ''}
        </div>
        <div class="to-list-actions">
          <button class="to-icon-btn" data-action="list-refresh" title="重新整理最新貼文（列表頂端下拉亦可）">${ICONS.refresh}</button>
          <button class="to-icon-btn ${this.filterMode !== 'all' ? 'active' : ''}" data-action="list-filter" data-has-dropdown="1" title="篩選郵件">${ICONS.filter}</button>
          <button class="to-icon-btn ${this.sortMode !== 'default' ? 'active' : ''}" data-action="list-sort" data-has-dropdown="1" title="${escapeHtml(this.sortLabel())}">${ICONS.sort}</button>
        </div>
      `);

      if (this.isSideFolder()) {
        const items = this.getSideItems();
        if (!items.length) {
          setHtml(scrollEl, `
            <div class="to-empty-list">
              <div>${this.activeFolder === 'trending' ? '尚未同步到趨勢話題' : '尚未同步到追蹤建議'}</div>
              <div style="margin-top:8px;font-size:12px;color:var(--to-text-muted)">請回到「收件匣」首頁並將視窗放寬，Threads 才會載入右側資訊</div>
            </div>
          `);
          return;
        }
        patchKeyedChildren(scrollEl, items.map((it) => {
          const isSelected = it.id === this.selectedSideId;
          const sender = it.kind === 'trending' ? it.title : it.username;
          const subject = it.kind === 'trending' ? it.summary : (it.displayName || it.username);
          const preview = it.kind === 'trending' ? '' : it.bio;
          const meta = it.kind === 'trending' ? it.countLabel : (it.isFollowing ? '追蹤中' : it.followersLabel);
          return {
            key: it.id,
            html: `
              <div class="to-mail-row ${isSelected ? 'selected' : ''}" data-action="select-side" data-side-id="${escapeHtml(it.id)}">
                <div class="to-mail-chevron">${ICONS.caretRight}</div>
                <div class="to-mail-content">
                  <div class="to-mail-top">
                    <span class="to-mail-sender">${escapeHtml(sender)}</span>
                  </div>
                  <div class="to-mail-mid">
                    <span class="to-mail-subject">${escapeHtml(subject)}</span>
                    <span class="to-mail-time">${escapeHtml(meta)}</span>
                  </div>
                  ${preview ? `<div class="to-mail-preview">${escapeHtml(preview)}</div>` : ''}
                </div>
              </div>
            `
          };
        }));
        return;
      }

      if (this.activeRail === 'contacts' && !this.bossMode) {
        const authors = new Map();
        for (const id of this.feedOrder) {
          const p = this.feedPosts.get(id);
          if (!p) continue;
          authors.set(p.author, (authors.get(p.author) || 0) + 1);
        }
        const entries = Array.from(authors.entries());
        setHtml(scrollEl, entries.length
          ? entries.map(([name, cnt]) => `
              <div class="to-mail-row" data-action="filter-author" data-author="${escapeHtml(name)}">
                <div class="to-reply-avatar" style="background:${this.feedPosts.get(this.feedOrder.find(i => this.feedPosts.get(i)?.author === name))?.avatarColor || '#1b4d7a'}">${escapeHtml((name[0] || 'U').toUpperCase())}</div>
                <div class="to-mail-content">
                  <div class="to-mail-top">
                    <span class="to-mail-sender">${escapeHtml(name)}</span>
                    <span class="to-mail-time">${cnt} 封</span>
                  </div>
                  <div class="to-mail-preview">${escapeHtml(name)}@threads.mail</div>
                </div>
              </div>
            `).join('')
          : `<div class="to-empty-list">尚未同步到任何聯絡人</div>`);
        return;
      }

      const posts = this.getVisiblePosts();
      if (!posts.length) {
        const filtered = Boolean(this.searchQuery || this.authorFilter || this.topicFilter || this.filterMode !== 'all' || this.activeFolder !== 'inbox');
        setHtml(scrollEl, `
          <div class="to-empty-list">
            <div role="status">${this.loadingMore ? '正在載入貼文…' : filtered ? '已載入的貼文中沒有符合條件的項目' : '尚未讀取到貼文，請確認 Threads 已登入並完成載入'}</div>
            ${this.bossMode ? '' : `<div style="margin-top:12px">
              <button class="to-load-more-btn" data-action="load-more" ${this.loadingMore ? 'disabled' : ''}>${this.loadingMore ? '載入中…' : '載入更多'}</button>
              <button class="to-load-more-btn" data-action="list-refresh">重新整理</button>
            </div>`}
          </div>
        `);
        return;
      }

      const groups = this.groupVisiblePosts(posts);

      const selectedId = this.bossMode ? this.bossSelectedId : this.selectedPostId;
      const isOffHome = !this.bossMode && Boolean(window.TO_PARSER && !window.TO_PARSER.isOnHomeFeed());
      const blocks = [];

      if (isOffHome) {
        blocks.push({
          key: 'banner',
          html: `
          <div class="to-subpage-banner">
            <span>目前位於單一討論串／子頁面</span>
            <button class="to-subpage-btn" data-action="go-home-feed">返回收件匣載入全部</button>
          </div>
        `
        });
      }

      const gmail = this.isGmail();
      for (const { bucket: bucketName, items } of groups) {
        // Gmail's inbox has no date group headers.
        if (!gmail) {
          // Keyed by the first post of the group so the header node survives appends.
          blocks.push({
            key: `h:${bucketName}:${(this.sortMode === 'newest' || this.sortMode === 'oldest') && !this.bossMode ? 'time' : items[0].id}`,
            html: `<div class="to-bucket-header">${ICONS.caretDown}<span>${bucketName}</span></div>`
          });
        }

        for (const p of items) {
          if (gmail) {
            blocks.push({ key: `p:${p.id}`, html: this.buildGmailRowHtml(p, p.id === selectedId) });
            continue;
          }
          const isUnread = p.isBossMock ? Boolean(p.unread) : !this.readIds.has(p.id);
          const isSelected = p.id === selectedId;
          const isFlagged = !p.isBossMock && this.flaggedIds.has(p.id);
          const subject = this.formatSubject(p);

          blocks.push({
            key: `p:${p.id}`,
            html: `
            <div class="to-mail-row ${isUnread ? 'unread' : ''} ${isSelected ? 'selected' : ''}" data-action="select-mail" data-post-id="${escapeHtml(p.id)}">
              <div class="to-mail-chevron">${ICONS.caretRight}</div>
              <div class="to-mail-content">
                <div class="to-mail-top">
                  <span class="to-mail-sender">${escapeHtml(p.author)}</span>
                  <span class="to-mail-badges">
                    ${p.hasMedia ? ICONS.clip : ''}
                    ${isFlagged ? ICONS.flagFilled : ''}
                  </span>
                </div>
                <div class="to-mail-mid">
                  <span class="to-mail-subject">${escapeHtml(subject)}</span>
                  <span class="to-mail-time" title="${escapeHtml(p.fullTimeLabel || p.timeLabel)}">${escapeHtml(p.timeLabel)}</span>
                </div>
                <div class="to-mail-preview">${escapeHtml(p.preview)}</div>
              </div>
            </div>
          `
          });
        }
      }

      if (!this.bossMode) {
        blocks.push({
          key: 'footer',
          html: `
          <div class="to-list-footer">
            <div class="to-feed-status" role="status" aria-live="polite">
              ${escapeHtml(this.sortLabel())} · 已顯示 ${posts.length} 則 · 共載入 ${this.feedOrder.length} 則
              ${this.loadingMore ? ' · 載入中…' : this.feedLoadResult === 'stalled' ? ' · 暫未取得更多貼文' : ''}
            </div>
            <div class="to-feed-hint">${isOffHome ? '返回首頁即可繼續瀏覽' : this.searchQuery || this.authorFilter || this.topicFilter || this.activeFolder !== 'inbox' || this.filterMode !== 'all' || !this.isFeedSort() ? '搜尋與篩選僅針對已載入貼文' : this.feedLoadResult === 'stalled' ? '原站尚未提供下一批，請稍後手動重試' : '下滑時會自動載入下一批'}</div>
            <button class="to-load-more-btn" data-action="${isOffHome ? 'go-home-feed' : 'load-more'}" ${this.loadingMore ? 'disabled' : ''}>
              ${this.loadingMore ? '載入中…' : isOffHome ? '返回收件匣' : this.feedLoadResult === 'stalled' ? '重試載入' : '載入更多'}
            </button>
          </div>
        `
        });
      }

      // Patch rows in place instead of rewriting innerHTML: appended posts are
      // just inserted at the end, so scroll position / momentum is untouched.
      const anchor = this.captureListAnchor(scrollEl);
      patchKeyedChildren(scrollEl, blocks);
      this.restoreListAnchor(scrollEl, anchor);
    }

    rememberReadingPosition(id, top) {
      if (!id || !Number.isFinite(top)) return;
      this.readingPositions.delete(id);
      this.readingPositions.set(id, Math.max(0, top));
      if (this.readingPositions.size > 100) {
        this.readingPositions.delete(this.readingPositions.keys().next().value);
      }
    }

    rememberCurrentReadingPosition(pane) {
      const scroll = pane?.querySelector('.to-reading-scroll');
      if (scroll && this._lastRenderedReadingId) {
        this.rememberReadingPosition(this._lastRenderedReadingId, scroll.scrollTop);
      }
    }

    hasEngagedVideo(pane) {
      if (!pane || this.bossMode || this.isSideFolder() ||
          !['mail', 'todo'].includes(this.activeRail) ||
          this._lastRenderedReadingId !== this.selectedPostId) return false;
      return Array.from(pane.querySelectorAll('video.to-inline-video')).some(video =>
        !video.error && (!video.paused || video.seeking || (!video.ended && video.currentTime > 0)));
    }

    renderReadingPane({ background = false } = {}) {
      const pane = this.root?.querySelector('#to-reading-pane');
      if (!pane) return;
      // Avoid destroying a player while watching or paused midway.
      if (background && this.hasEngagedVideo(pane)) return;
      this.rememberCurrentReadingPosition(pane);
      if (this.bossMode || this.isSideFolder() || ['calendar','compose'].includes(this.activeRail) ||
          !this.getSelectedPost()) this._lastRenderedReadingId = null;

      if (this.activeRail === 'calendar') {
        const fp = 'rail:calendar';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        pane.classList.remove('empty-wallpaper');
        const items = window.TO_FAKE_CALENDAR || [];
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject">今日行事曆排程 — ${new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</div>
            </div>
            <div class="to-calendar-view">
              ${items.map((ev) => `
                <div class="to-cal-item">
                  <div class="to-cal-bar" style="background:${ev.color}"></div>
                  <div>
                    <div style="font-size:12px;color:var(--to-text-muted)">${escapeHtml(ev.time)}</div>
                    <div style="font-size:14.5px;font-weight:600;margin:2px 0">${escapeHtml(ev.title)}</div>
                    <div style="font-size:12.5px;color:var(--to-text-secondary)">${escapeHtml(ev.location)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
        return;
      }

      if (this.activeRail === 'compose') {
        const fp = 'rail:compose';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        pane.classList.remove('empty-wallpaper');
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar" style="display:flex;justify-content:space-between;align-items:center">
              <div class="to-reading-subject">新郵件草稿</div>
              <div style="display:flex;gap:8px">
                <button class="to-outline-btn" data-action="save-draft">儲存草稿</button>
                <button class="to-outline-btn" data-action="discard-compose">關閉</button>
              </div>
            </div>
            <div class="to-compose-view">
              <div class="to-compose-field"><label>收件者</label><input type="text" placeholder="輸入收件者信箱..." /></div>
              <div class="to-compose-field"><label>副本</label><input type="text" placeholder="選填" /></div>
              <div class="to-compose-field"><label>主旨</label><input type="text" placeholder="新增主旨" /></div>
              <textarea class="to-compose-textarea" placeholder="在此輸入郵件內容或工作筆記..."></textarea>
            </div>
          </div>
        `;
        return;
      }

      if (this.isSideFolder()) {
        const item = this.getSelectedSideItem();
        const fp = item ? `side:${JSON.stringify(item)}` : 'empty';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        if (!item) {
          pane.classList.add('empty-wallpaper');
          pane.innerHTML = '';
          return;
        }
        pane.classList.remove('empty-wallpaper');
        const isTopic = item.kind === 'trending';
        const name = isTopic ? '趨勢摘要通知' : item.username;
        const letter = isTopic ? '#' : item.avatarLetter;
        const color = isTopic ? '#1e6091' : item.avatarColor;
        const subject = isTopic ? item.title : `連絡人建議：${item.displayName || item.username}`;
        const body = isTopic
          ? `<p>${escapeHtml(item.summary || '（無摘要）')}</p><p style="color:var(--to-text-muted)">${escapeHtml(item.countLabel)}</p>`
          : `<p><b>${escapeHtml(item.displayName || item.username)}</b> (@${escapeHtml(item.username)})</p>
             ${item.bio ? `<p style="white-space:pre-line">${escapeHtml(item.bio)}</p>` : ''}
             ${item.followersLabel ? `<p style="color:var(--to-text-muted)">${escapeHtml(item.followersLabel)}</p>` : ''}`;
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject-line">
                <span class="to-reading-subject">${escapeHtml(subject)}</span>
              </div>
            </div>
            <div class="to-reading-scroll">
              <div class="to-sender-card">
                <div class="to-sender-header">
                  <div class="to-sender-left">
                    <div class="to-avatar-circle" style="background:${color}">${escapeHtml(letter)}</div>
                    <div class="to-sender-meta">
                      <div class="to-sender-name-row">
                        <span class="to-sender-name">${escapeHtml(name)}</span>
                        ${isTopic ? '' : `<span class="to-sender-email">&lt;${escapeHtml(item.username)}@threads.mail&gt;</span>`}
                      </div>
                    </div>
                  </div>
                </div>
                <div class="to-email-body">
                  ${body}
                  <div style="display:flex;gap:8px;margin-top:16px">
                    <button class="to-outline-btn" data-action="side-open">${isTopic ? '載入相關郵件' : '檢視此寄件者的郵件'}</button>
                    ${isTopic ? '' : `<button class="to-outline-btn" data-action="side-follow">${item.isFollowing ? '追蹤中 ✓' : '加入連絡人 (追蹤)'}</button>`}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
        return;
      }

      const post = this.getSelectedPost();
      if (!post) {
        const fp = 'empty';
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        pane.classList.add('empty-wallpaper');
        pane.innerHTML = '';
        return;
      }

      const subject = this.formatSubject(post);
      const recipient = escapeHtml(this.settings.recipientName || '目前使用者');

      if (post.isBossMock) {
        const fp = `boss:${post.id}:${recipient}`;
        if (this._lastReadingFp === fp) return;
        this._lastReadingFp = fp;
        pane.classList.remove('empty-wallpaper');
        pane.innerHTML = `
          <div class="to-reading-card">
            <div class="to-reading-subject-bar">
              <div class="to-reading-subject-line">
                <span class="to-reading-subject">${escapeHtml(subject)}</span>
                <button class="to-summary-pill" data-action="boss-toggle">${ICONS.summary}<span>摘要此電子郵件</span></button>
              </div>
            </div>
            <div class="to-reading-scroll">
              <div class="to-sender-card">
                <div class="to-sender-header">
                  <div class="to-sender-left">
                    <div class="to-avatar-circle" style="background:${post.avatarColor}">${escapeHtml(post.avatarLetter)}</div>
                    <div class="to-sender-meta">
                      <div class="to-sender-name-row">
                        <span class="to-sender-name">${escapeHtml(post.author)}</span>
                        <span class="to-sender-email">&lt;${escapeHtml(post.email)}&gt;</span>
                      </div>
                      <div class="to-recipient-row">
                        <span>收件者:</span>
                        <span class="to-online-dot"></span>
                        <span>${recipient}</span>
                      </div>
                    </div>
                  </div>
                  <div class="to-sender-right">
                    <div class="to-mail-actions-row">
                      <button class="to-action-pill" title="反應">${ICONS.smile}</button>
                      <button class="to-action-pill" title="回覆">${ICONS.reply}</button>
                      <button class="to-action-pill" title="轉寄">${ICONS.forward}</button>
                      <button class="to-action-pill" data-action="close-reading" title="關閉預覽窗格">${ICONS.close}</button>
                    </div>
                    <div class="to-sender-date">${escapeHtml(post.fullTimeLabel)}</div>
                  </div>
                </div>
                ${post.blockedBanner ? `
                  <div class="to-blocked-banner">
                    <div class="to-blocked-banner-left">${ICONS.info}<span>模擬郵件提示（非安全掃描結果）。</span></div>
                    <div class="to-blocked-banner-btns">
                      <button class="to-outline-btn">顯示內容</button>
                      <button class="to-outline-btn">報告 ${ICONS.caretDown}</button>
                    </div>
                  </div>
                ` : ''}
                ${post.bodyHtml}
              </div>
            </div>
          </div>
        `;
        return;
      }

      const isRevealed = !this.settings.blurMedia || this.revealedMediaIds.has(post.id);
      const isSummaryOpen = this.summaryOpenIds.has(post.id);
      const isFlagged = this.flaggedIds.has(post.id);
      const replies = this.repliesByPostId.get(post.id) || [];
      const isRepliesOpen = this.expandedRepliesIds.has(post.id);
      const isLoadingReplies = this.loadingRepliesId === post.id;

      const replySig = isRepliesOpen
        ? replies.map((r) => JSON.stringify([r.id,r.replyDepth,r.likeCount,r.isLiked,r.hasExpandReplies,mediaSignature(r)])).join('|')
        : '';
      const readingFp = [
        post.id,
        subject,
        recipient,
        post.bodyText,
        mediaSignature(post),
        post.likeCount,
        post.replyCount,
        post.repostCount,
        post.isLiked,
        isRevealed,
        this.settings.hoverPeek,
        isSummaryOpen,
        isFlagged,
        isRepliesOpen,
        isLoadingReplies,
        this.replyLoadFailedIds.has(post.id),
        post.fullTimeLabel,
        replySig
      ].join('§');

      if (this._lastReadingFp === readingFp) return;
      this._lastReadingFp = readingFp;
      pane.classList.remove('empty-wallpaper');

      const prevReadingScrollTop = this.readingPositions.get(post.id) || 0;
      this._lastRenderedReadingId = post.id;
      const postHasLinkThumbs = (post.linkCards || []).some((c) => Boolean(c.thumb));
      const repliesHaveVisualMedia = replies.some(
        (r) => r.hasMedia || (r.linkCards || []).some((c) => Boolean(c.thumb))
      );
      const showMediaBanner = post.hasMedia || postHasLinkThumbs || (isRepliesOpen && repliesHaveVisualMedia);

      const mediaSummaryParts = [];
      if (post.images.length) mediaSummaryParts.push(`${post.images.length} 張圖片`);
      if (post.videos.length) mediaSummaryParts.push(`${post.videos.length} 段影片`);
      if (postHasLinkThumbs || (isRepliesOpen && repliesHaveVisualMedia)) {
        mediaSummaryParts.push('外部縮圖／回覆附件');
      }

      pane.innerHTML = `
        <div class="to-reading-card">
          <div class="to-reading-subject-bar">
            <div class="to-reading-subject-line">
              <span class="to-reading-subject">${escapeHtml(subject)}</span>
              <button class="to-summary-pill" data-action="toggle-summary" data-post-id="${escapeHtml(post.id)}">
                ${ICONS.summary}<span>摘要此電子郵件</span>
              </button>
            </div>
            ${isSummaryOpen ? `
              <div class="to-summary-box">
                <span>👍 讚數：<strong>${escapeHtml(post.likeCount || '0')}</strong></span>
                <span>💬 回覆：<strong>${escapeHtml(post.replyCount || '0')}</strong></span>
                <span>🔁 轉發：<strong>${escapeHtml(post.repostCount || '0')}</strong></span>
                ${post.topicTag ? `<span>🏷️ 分類：<strong>${escapeHtml(post.topicTag)}</strong></span>` : ''}
                <a href="${escapeHtml(post.url)}" target="_blank" rel="noopener noreferrer">在新分頁開啟原文 ↗</a>
              </div>
            ` : ''}
          </div>

          <div class="to-reading-scroll">
            <div class="to-sender-card">
              <div class="to-sender-header">
                <div class="to-sender-left">
                  <div class="to-avatar-circle" style="background:${post.avatarColor}">${escapeHtml(post.avatarLetter)}</div>
                  <div class="to-sender-meta">
                    <div class="to-sender-name-row">
                      <button class="to-sender-name" data-action="filter-author" data-author="${escapeHtml(post.author)}" title="篩選此作者的貼文">${escapeHtml(post.author)}</button>
                      <span class="to-sender-email">&lt;${escapeHtml(post.email)}&gt;</span>
                    </div>
                    <div class="to-recipient-row">
                      <span>收件者:</span>
                      <span class="to-online-dot"></span>
                      <span>${recipient}</span>
                    </div>
                  </div>
                </div>
                <div class="to-sender-right">
                  <div class="to-mail-actions-row">
                    <button class="to-action-pill ${post.isLiked ? 'liked' : ''}" data-action="like-post" data-post-id="${escapeHtml(post.id)}" title="按讚">
                      ${ICONS.smile}${post.likeCount ? `<span>${escapeHtml(post.likeCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill" data-action="load-replies" data-post-id="${escapeHtml(post.id)}" title="檢視回覆串">
                      ${ICONS.reply}${post.replyCount ? `<span>${escapeHtml(post.replyCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill" data-action="repost-post" data-post-id="${escapeHtml(post.id)}" title="轉發">
                      ${ICONS.forward}${post.repostCount ? `<span>${escapeHtml(post.repostCount)}</span>` : ''}
                    </button>
                    <button class="to-action-pill ${isFlagged ? 'flagged' : ''}" data-action="flag-selected" data-post-id="${escapeHtml(post.id)}" title="標記旗標">
                      ${isFlagged ? ICONS.flagFilled : ICONS.flag}
                    </button>
                    <button class="to-action-pill" data-action="copy-link" data-url="${escapeHtml(post.url)}" title="複製連結">
                      ${ICONS.external}
                    </button>
                    <button class="to-action-pill" data-action="close-reading" title="關閉預覽窗格 (返回桌布)">
                      ${ICONS.close}
                    </button>
                  </div>
                  <div class="to-sender-date">${escapeHtml(post.fullTimeLabel)}</div>
                </div>
              </div>

              ${showMediaBanner ? `
                <div class="to-blocked-banner">
                  <div class="to-blocked-banner-left">
                    ${ICONS.info}
                    <span>${isRevealed ? `已顯示附件內容（${mediaSummaryParts.join('、')}）。` : `媒體已隱藏（${mediaSummaryParts.join('、') || '含預覽圖片'}；按空白鍵或點擊顯示）。原站仍可能載入資源。`}</span>
                  </div>
                  <div class="to-blocked-banner-btns">
                    <button class="to-outline-btn" data-action="toggle-reveal-media" data-post-id="${escapeHtml(post.id)}">
                      ${isRevealed ? '隱藏內容' : '顯示內容'}
                    </button>
                    ${post.images.length ? `
                      <button class="to-outline-btn" data-action="open-lightbox" data-post-id="${escapeHtml(post.id)}" data-index="0">
                        燈箱檢視
                      </button>
                    ` : ''}
                  </div>
                </div>
              ` : ''}

              <div class="to-email-body">
                ${post.topicTag ? `<div><span class="to-tag-pill"># ${escapeHtml(post.topicTag)}</span></div>` : ''}
                <div class="to-email-text">${post.bodyText ? linkifyText(post.bodyText) : '<span style="color:var(--to-text-muted)">（此貼文無文字內容）</span>'}</div>
                ${this.renderMediaHtml(post, isRevealed, post.id)}
                ${this.renderQuotedHtml(post.quotedPost, isRevealed, post.id)}
                ${this.renderLinkCardsHtml(post.linkCards, isRevealed)}

                <div class="to-thread-controls">
                  <button class="to-thread-btn" data-action="load-replies" data-post-id="${escapeHtml(post.id)}">
                    ${ICONS.reply}
                    <span>${
                      isLoadingReplies
                        ? '正在載入回覆串…'
                        : this.replyLoadFailedIds.has(post.id)
                          ? '重試載入回覆'
                          : isRepliesOpen && this.repliesByPostId.has(post.id)
                            ? `收合回覆串 (${replies.length} 則)`
                          : `檢視回覆串${post.replyCount ? ` (${escapeHtml(post.replyCount)} 則)` : ''}`
                    }</span>
                  </button>
                  <a href="${escapeHtml(post.url)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;color:var(--to-text-muted)">開啟原文 ↗</a>
                </div>
              </div>
            </div>

            ${isRepliesOpen ? this.renderRepliesHtml(replies, isLoadingReplies, isRevealed, post.id) : ''}
          </div>
        </div>
      `;

      const nextReadingScrollEl = pane.querySelector('.to-reading-scroll');
      if (nextReadingScrollEl && prevReadingScrollTop > 0) {
        nextReadingScrollEl.scrollTop = prevReadingScrollTop;
      }
    }

    renderMediaHtml(post, isRevealed, revealTargetId) {
      if (!post.images?.length && !post.videos?.length) return '';
      const blurClass = isRevealed ? '' : `blurred ${this.settings.hoverPeek ? 'hover-peek' : ''}`;
      const revealId = revealTargetId || post.id;
      const showImages = isRevealed || this.settings.hoverPeek;
      const placeholder = '<div class="to-media-placeholder" aria-hidden="true"></div>';

      const imgHtml = (post.images || []).map((img, idx) => `
        <div class="to-media-item ${blurClass}"
             data-action="${isRevealed ? 'open-lightbox' : 'toggle-reveal-media'}"
             data-post-id="${escapeHtml(isRevealed ? post.id : revealId)}"
             data-index="${idx}"
             title="${isRevealed ? '點擊放大檢視 (← → 切換)' : '點擊解除模糊'}">
          ${showImages && mediaUrl(img.src, location.origin) ? `<img src="${escapeHtml(mediaUrl(img.src, location.origin))}" alt="${escapeHtml(img.alt)}" loading="lazy" referrerpolicy="no-referrer" />` : placeholder}
          ${!isRevealed ? `<div class="to-media-badge"><span>圖片附件 #${idx + 1}（點擊顯示）</span></div>` : ''}
        </div>
      `).join('');

      const vidHtml = (post.videos || []).map((v, idx) => {
        const src = mediaUrl(v.src, location.origin);
        const poster = mediaUrl(v.poster, location.origin);
        const original = nativeVideoUrl(post.url || post.postHref, location.origin) ||
          nativeVideoUrl(this.feedPosts.get(revealId)?.url, location.origin);
        return `
          <div class="to-media-item to-video-item ${blurClass}"
               ${!isRevealed ? `data-action="toggle-reveal-media" data-post-id="${escapeHtml(revealId)}"` : ''}>
            ${isRevealed && src
              ? `<video class="to-inline-video" src="${escapeHtml(src)}" ${poster ? `poster="${escapeHtml(poster)}"` : ''} controls muted playsinline preload="metadata"></video>`
              : showImages && poster
                ? `<img src="${escapeHtml(poster)}" alt="影片縮圖" loading="lazy" referrerpolicy="no-referrer" />`
                : placeholder}
            ${!isRevealed ? `<div class="to-media-badge"><span>影片附件 #${idx + 1}（點擊顯示）</span></div>` :
              `<div class="to-video-tools">
                <span class="to-video-error" role="status" ${src ? 'hidden' : ''}>此影片可能需要 Threads 原生播放器。</span>
                ${original ? `<a href="${escapeHtml(original)}" target="_blank" rel="noopener noreferrer">使用原站播放器 ↗</a>` : ''}
              </div>`}
          </div>
        `;
      }).join('');

      return `<div class="to-media-grid">${imgHtml}${vidHtml}</div>`;
    }

    renderQuotedHtml(quoted, isRevealed, revealTargetId) {
      if (!quoted) return '';
      return `
        <div class="to-quoted-card">
          <div class="to-quoted-meta">
            轉寄自 <strong>${escapeHtml(quoted.author)}</strong> &lt;${escapeHtml(quoted.email)}&gt; · ${escapeHtml(quoted.fullTimeLabel)}
          </div>
          <div class="to-email-text">${linkifyText(quoted.bodyText || '（引用內容）')}</div>
          ${this.renderMediaHtml(quoted, isRevealed, revealTargetId)}
        </div>
      `;
    }

    renderLinkCardsHtml(cards, isRevealed = true) {
      if (!cards?.length) return '';
      const blurClass = isRevealed ? '' : `blurred ${this.settings.hoverPeek ? 'hover-peek' : ''}`;
      return cards.filter((c) => httpUrl(c.url)).map((c) => `
        <a class="to-link-card" href="${escapeHtml(httpUrl(c.url))}" target="_blank" rel="noopener noreferrer">
          ${c.thumb ? `
            <div class="to-link-card-thumb ${blurClass}">
              ${(isRevealed || this.settings.hoverPeek) && mediaUrl(c.thumb, location.origin) ? `<img src="${escapeHtml(mediaUrl(c.thumb, location.origin))}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ''}
            </div>
          ` : ''}
          <div class="to-link-card-info">
            <div class="to-link-card-domain">${escapeHtml(c.domain)}</div>
            <div class="to-link-card-title">${escapeHtml(c.title)}</div>
            ${c.subtitle ? `<div class="to-link-card-sub">${escapeHtml(c.subtitle)}</div>` : ''}
          </div>
        </a>
      `).join('');
    }

    renderRepliesHtml(replies, isLoading, isRevealed, rootPostId) {
      if (!isLoading && this.replyLoadFailedIds.has(rootPostId)) {
        return `<div class="to-replies-section"><div class="to-reply-card" role="status">
          尚未取得回覆，請重試；這不代表貼文沒有留言。
          <button type="button" class="to-outline-btn" data-action="load-replies" data-post-id="${escapeHtml(rootPostId)}">重試</button>
        </div></div>`;
      }
      if (isLoading && !replies.length) {
        return `<div class="to-replies-section"><div class="to-reply-card" style="color:var(--to-text-muted)">正在從伺服器擷取郵件回覆串，請稍候…</div></div>`;
      }
      if (!replies.length) {
        return `<div class="to-replies-section"><div class="to-reply-card" style="color:var(--to-text-muted)">目前尚無可顯示的回覆內容。</div></div>`;
      }

      return `
        <div class="to-replies-section">
          ${replies.map((r) => `
            <div class="to-reply-card ${r.replyDepth > 0 ? 'nested' : ''}">
              ${r.replyDepth > 0 && r.parentAuthor ? `
                <div class="to-reply-parent-hint">↳ 回覆 @${escapeHtml(r.parentAuthor)}</div>
              ` : ''}
              <div class="to-reply-header">
                <div class="to-reply-author">
                  <span class="to-reply-avatar" style="background:${r.avatarColor}">${escapeHtml(r.avatarLetter)}</span>
                  <div class="to-reply-author-meta">
                    <span class="to-sender-name" style="font-size:13px">${escapeHtml(r.author)}</span>
                    ${r.isAuthor ? `<span class="to-author-badge">作者</span>` : ''}
                    <span class="to-sender-email" style="font-size:12px">&lt;${escapeHtml(r.email)}&gt;</span>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px">
                  <button class="to-action-pill ${r.isLiked ? 'liked' : ''}" data-action="like-post" data-post-id="${escapeHtml(r.id)}" title="按讚">
                    ${ICONS.smile}${r.likeCount ? `<span>${escapeHtml(r.likeCount)}</span>` : ''}
                  </button>
                  ${r.replyCount ? `
                    <button class="to-action-pill" data-action="open-reply-thread" data-reply-id="${escapeHtml(r.id)}" title="查看此留言的子回覆">
                      ${ICONS.reply}<span>${escapeHtml(r.replyCount)}</span>
                    </button>
                  ` : ''}
                  <span class="to-sender-date">${escapeHtml(r.fullTimeLabel)}</span>
                </div>
              </div>
              <div class="to-reply-body">
                <div class="to-email-text">${linkifyText(r.bodyText || '（無文字）')}</div>
                ${this.renderMediaHtml(r, isRevealed, rootPostId)}
                ${this.renderQuotedHtml(r.quotedPost, isRevealed, rootPostId)}
                ${this.renderLinkCardsHtml(r.linkCards, isRevealed)}
                ${r.hasExpandReplies ? `
                  <div class="to-expand-sub-wrap">
                    <button class="to-expand-sub-btn" data-action="expand-sub-replies" data-reply-id="${escapeHtml(r.id)}">
                      ↳ ${escapeHtml(r.expandRepliesLabel || '顯示回覆')}
                    </button>
                  </div>
                ` : ''}
              </div>
            </div>
          `).join('')}
          <div class="to-replies-footer">
            <button class="to-load-more-btn" data-action="load-more-replies">載入更多回覆</button>
          </div>
        </div>
      `;
    }

    renderModal() {
      const slot = this.root.querySelector('#to-modal-slot');
      if (!slot) return;

      if (this.lightbox) {
        const { images, index } = this.lightbox;
        const cur = images[index];
        if (!cur || !mediaUrl(cur.src, location.origin)) {
          this.lightbox = null;
          slot.innerHTML = '';
          return;
        }
        slot.innerHTML = `
          <div class="to-modal-backdrop" data-action="close-modal">
            <div class="to-lightbox-wrap">
              <img class="to-lightbox-img" src="${escapeHtml(mediaUrl(cur.src, location.origin))}" alt="${escapeHtml(cur.alt)}" referrerpolicy="no-referrer" />
              <div class="to-lightbox-bar">
                ${images.length > 1 ? `<button class="to-outline-btn" data-action="lightbox-prev">← 上一張</button>` : ''}
                <span>${index + 1} / ${images.length}</span>
                ${images.length > 1 ? `<button class="to-outline-btn" data-action="lightbox-next">下一張 →</button>` : ''}
                <button class="to-outline-btn" data-action="close-modal">關閉 (Esc)</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (this.helpOpen) {
        slot.innerHTML = `
          <div class="to-modal-backdrop" data-action="close-modal">
            <div class="to-help-dialog">
              <h3>鍵盤快速鍵與操作說明</h3>
              <div class="to-shortcut-list">
                <div class="to-shortcut-row"><span>老闆鍵（切換為模擬工作郵件 / 返回）</span><span class="to-kbd">Esc</span></div>
                <div class="to-shortcut-row"><span>上一則 / 下一則貼文</span><span class="to-kbd">↑ / ↓ 或 K / J</span></div>
                <div class="to-shortcut-row"><span>下一則未讀貼文</span><span class="to-kbd">N</span></div>
                <div class="to-shortcut-row"><span>顯示或隱藏目前郵件的圖片與影片</span><span class="to-kbd">Space</span></div>
                <div class="to-shortcut-row"><span>燈箱內切換上下張圖片</span><span class="to-kbd">← / →</span></div>
                <div class="to-shortcut-row"><span>全站開關 Outlook 模式</span><span class="to-kbd">Alt + Shift + O</span></div>
              </div>
              <div style="text-align:right">
                <button class="to-outline-btn" data-action="close-modal">知道了</button>
              </div>
            </div>
          </div>
        `;
        return;
      }

      slot.innerHTML = '';
    }

    renderDropdown() {
      const slot = this.root.querySelector('#to-dropdown-slot');
      if (!slot) return;
      if (!this.dropdown) {
        slot.innerHTML = '';
        return;
      }
      const { top, left, items } = this.dropdown;
      slot.innerHTML = `
        <div class="to-dropdown-menu" style="top:${top}px;left:${left}px">
          ${items.map((it, i) => `<button class="to-dropdown-item" data-dd-idx="${i}">${escapeHtml(it.label)}</button>`).join('')}
        </div>
      `;
      slot.querySelectorAll('[data-dd-idx]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          if (!e.isTrusted) return;
          const idx = Number(btn.dataset.ddIdx);
          const item = items[idx];
          this.dropdown = null;
          this.renderDropdown();
          item?.onClick?.();
        });
      });
    }
  }

  window.TO_OUTLOOK_UI = OutlookUI;
})();
