(() => {
  'use strict';

  const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const AVATAR_COLORS = [
    '#1b4d7a', '#2b579a', '#1c5d58', '#5c3c6b',
    '#7a3b2e', '#365838', '#4a4e69', '#1e6091'
  ];

  const { externalUrl, postUrl, threadsUrl, mediaUrl } = window.TO_SECURITY;
  const liveNodeMap = new Map();
  const expandRepliesBtnMap = new Map();

  function hashColor(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
  }

  function formatTimeParts(date) {
    if (!date || Number.isNaN(date.getTime())) {
      return {
        bucket: '時間不明',
        timeLabel: '時間不明',
        fullTimeLabel: '未取得確切發文時間'
      };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
    const startOfWeek = new Date(startOfToday.getTime() - 6 * 86400000);

    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const period = hours < 12 ? '上午' : '下午';
    const hour12 = String(hours % 12 || 12).padStart(2, '0');
    const hm = `${period} ${hour12}:${minutes}`;
    const wd = WEEKDAYS_ZH[date.getDay()];
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');

    let bucket = '更早';
    let timeLabel = `${yyyy}/${mm}/${dd}`;

    if (date >= startOfToday) {
      bucket = '今天';
      timeLabel = hm;
    } else if (date >= startOfYesterday) {
      bucket = '昨天';
      timeLabel = `${wd} ${hm}`;
    } else if (date >= startOfWeek) {
      bucket = '本週';
      timeLabel = `${wd} ${hm}`;
    }

    return {
      bucket,
      timeLabel,
      fullTimeLabel: `${wd} ${yyyy}/${mm}/${dd} ${hm}`
    };
  }

  function isOwnedBy(node, container) {
    return node.closest('[data-pressable-container="true"]') === container;
  }

  function getSvgActionLabel(btn) {
    const aria = btn.getAttribute('aria-label');
    if (aria) return aria.trim();
    const svg = btn.querySelector('svg');
    if (!svg) return '';
    return (
      svg.getAttribute('aria-label') ||
      svg.querySelector('title')?.textContent ||
      ''
    ).trim();
  }

  function getButtonNumericText(btn) {
    // Collect text excluding <svg> (so <svg><title>讚</title></svg> never leaks into counts)
    const parts = [];
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.parentElement?.closest('svg')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      const t = n.nodeValue.trim();
      if (t) parts.push(t);
    }
    const joined = parts.join(' ').trim();
    const match = joined.match(/[\d,.]+\s*[KkMm萬千]?/);
    return match ? match[0].replace(/\s+/g, '') : '';
  }

  function extractActions(container) {
    const result = {
      likeCount: '',
      replyCount: '',
      repostCount: '',
      shareCount: '',
      isLiked: false,
      likeBtn: null,
      replyBtn: null,
      repostBtn: null
    };

    const buttons = Array.from(container.querySelectorAll('[role="button"], button'))
      .filter((b) => isOwnedBy(b, container));

    for (const btn of buttons) {
      const label = getSvgActionLabel(btn);
      if (!label) continue;
      const countText = getButtonNumericText(btn);

      if (/^(Like|Unlike|讚|取消讚|喜歡|收回讚)/i.test(label)) {
        result.likeBtn = btn;
        result.likeCount = countText;
        const svg = btn.querySelector('svg');
        const fill = svg ? getComputedStyle(svg).color : '';
        result.isLiked =
          /^(Unlike|取消讚|收回讚)/i.test(label) ||
          /255,\s*(0|48),\s*(52|64)/.test(fill);
      } else if (/^(Comment|Reply|留言|回覆)/i.test(label)) {
        result.replyBtn = btn;
        result.replyCount = countText;
      } else if (/^(Repost|Remove repost|轉發|移除轉發)/i.test(label)) {
        result.repostBtn = btn;
        result.repostCount = countText;
      } else if (/^(Share|分享)/i.test(label)) {
        result.shareCount = countText;
      }
    }

    return result;
  }

  function rectsOverlapMostly(a, b) {
    if (!a || !b || a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) return false;
    const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const overlapArea = xOverlap * yOverlap;
    const minArea = Math.min(a.width * a.height, b.width * b.height);
    return minArea > 0 && overlapArea / minArea > 0.65;
  }

  function readVideoSource(video, origin) {
    // Prefer a validated direct file over a possibly element-bound MediaSource URL.
    if (video.srcObject) return '';
    const candidates = [video.currentSrc, video.src,
      ...Array.from(video.querySelectorAll('source')).map(source => source.src)]
      .map(value => mediaUrl(value, origin)).filter(Boolean);
    return candidates.find(value => /^https?:\/\//i.test(value)) || candidates[0] || '';
  }

  function extractMedia(container, authorAvatarSrc) {
    const videos = [];
    const images = [];
    const seenSrc = new Set();
    const videoThumbSrcs = new Set();
    const videoRects = [];

    const videoEls = Array.from(container.querySelectorAll('video'))
      .filter((v) => isOwnedBy(v, container));

    for (const v of videoEls) {
      const src = readVideoSource(v, location.origin);
      const vRect = v.getBoundingClientRect();
      if (vRect.width > 20 && vRect.height > 20) videoRects.push(vRect);

      let poster = v.poster || '';
      const wrapper = v.closest('[role="button"]') || v.parentElement?.parentElement || v.parentElement;
      if (wrapper && container.contains(wrapper)) {
        wrapper.querySelectorAll('img').forEach((im) => {
          if (im.src) {
            videoThumbSrcs.add(im.src);
            if (!poster) poster = im.src;
          }
        });
      }
      poster = mediaUrl(poster, location.origin);
      // Keep even posterless and stream-only video attachments.
      videos.push({ src, poster });
    }

    const imgEls = Array.from(container.querySelectorAll('img'))
      .filter((img) => isOwnedBy(img, container));

    for (const img of imgEls) {
      const src = mediaUrl(img.src, location.origin);
      if (!src || seenSrc.has(src) || videoThumbSrcs.has(src)) continue;
      if (authorAvatarSrc && src === authorAvatarSrc) continue;

      const alt = (img.alt || '').toLowerCase();
      if (
        alt.includes('profile picture') ||
        alt.includes('大頭貼') ||
        alt.includes('頭像')
      ) {
        continue;
      }

      const parentLink = img.closest('a');
      if (parentLink) {
        const href = parentLink.getAttribute('href') || '';
        if (/^\/@[^/]+\/?$/.test(href)) continue;
        if (href.startsWith('https://l.threads.com/') || href.startsWith('http')) {
          continue;
        }
      }

      // Skip video poster thumbnails that visually overlap a <video> element
      if (videoRects.length > 0) {
        const iRect = img.getBoundingClientRect();
        if (videoRects.some((vr) => rectsOverlapMostly(iRect, vr))) continue;
      }

      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if ((w > 0 && w < 44) && (h > 0 && h < 44)) continue;

      seenSrc.add(src);
      images.push({ src, alt: img.alt || '' });
    }

    return { images, videos };
  }

  function extractLinkCards(container) {
    const cards = [];
    const seen = new Set();
    const links = Array.from(container.querySelectorAll('a[href]'))
      .filter((a) => isOwnedBy(a, container));

    for (const a of links) {
      const href = a.getAttribute('href') || '';
      if (!href.startsWith('http://') && !href.startsWith('https://')) continue;
      if (href.includes('threads.com/@') || href.includes('threads.net/@')) continue;

      const imgEl = a.querySelector('img');
      let thumb = imgEl?.src || '';
      if (!thumb) {
        const bgNode = Array.from(a.querySelectorAll('[style*="background-image"]'))[0];
        const m = bgNode?.style?.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/);
        if (m) thumb = m[1];
      }

      const hasPreviewImg = Boolean(thumb);
      const text = (a.innerText || '').trim();
      const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
      const isCardLike = hasPreviewImg || lines.length >= 2;
      if (!isCardLike) continue;

      const displayUrl = externalUrl(href);
      if (!displayUrl) continue;
      thumb = mediaUrl(thumb, location.origin);

      if (seen.has(displayUrl)) continue;
      seen.add(displayUrl);

      let fallbackDomain = displayUrl;
      try {
        fallbackDomain = new URL(displayUrl).hostname.replace(/^www\./, '');
      } catch (_) {
        // Keep displayUrl
      }

      const firstLooksDomain = lines[0] && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(lines[0]);
      const domain = fallbackDomain; // Do not trust a preview's claimed hostname.
      const contentLines = firstLooksDomain ? lines.slice(1) : lines;
      const title = contentLines[0] || displayUrl;
      const subtitle = contentLines.slice(1).join(' · ');

      cards.push({
        url: displayUrl,
        domain,
        title,
        subtitle,
        thumb
      });
    }

    return cards;
  }

  const BLOCK_TAGS = new Set(['DIV', 'P', 'BR', 'LI', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

  function extractStructuredText(root) {
    let out = '';
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.nodeValue || '';
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName;
      if (tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT') return;
      if (tag === 'BR') {
        out += '\n';
        return;
      }
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
      for (const child of node.childNodes) {
        walk(child);
      }
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
    }
    walk(root);
    return out;
  }

  function extractBodyText(container, author, topicTag, actionButtons) {
    const clone = container.cloneNode(true);

    // Strip nested quoted posts & all SVGs (removes <title>儲存</title>, <title>讚</title>, etc.)
    clone.querySelectorAll('[data-pressable-container="true"], svg').forEach((n) => n.remove());

    // Strip videos & media players
    clone.querySelectorAll('video, [aria-label="Video player"], [aria-label="影片播放器"]').forEach((n) => n.remove());

    // Strip header links (author profile, timestamp, topic tag) & external link preview cards
    clone.querySelectorAll('a').forEach((a) => {
      if (a.querySelector('img')) {
        a.remove();
        return;
      }
      const href = a.getAttribute('href') || '';
      if (a.querySelector('time')) {
        a.remove();
        return;
      }
      if (href.includes('tag_id=') || href.includes('serp_type=tags')) {
        a.remove();
        return;
      }
      if (/^\/@[^/]+\/?$/.test(href)) {
        const txt = (a.textContent || '').trim();
        if (!txt || txt === author || txt === `@${author}`) {
          a.remove();
        }
      }
    });

    // Strip action buttons, bookmark/save, More, Translate, carousel pills
    clone.querySelectorAll('[role="button"], button').forEach((btn) => {
      const text = (btn.textContent || '').trim();
      const aria = (btn.getAttribute('aria-label') || '').trim();
      if (
        /^(Like|Unlike|Comment|Reply|Repost|Remove repost|Share|Save|Unsave|Bookmark|More|Audio|Mute|Unmute|讚|取消讚|留言|回覆|轉發|分享|儲存|已儲存|取消儲存|收藏|更多|翻譯|Translate|See translation|See original|查看翻譯|顯示原文|顯示更多|See more)/i.test(aria) ||
        /^(Translate|翻譯|查看翻譯|顯示原文|儲存|已儲存|取消儲存|收藏|讚|留言|回覆|轉發|分享|更多|Audio is muted|已靜音|Follow|追蹤|Following|追蹤中|AI\s*內容|AI\s*info|\d+\s*\/\s*\d+)$/i.test(text)
      ) {
        btn.remove();
      }
    });

    // Extract text preserving real block line breaks even on detached clone
    const rawText = extractStructuredText(clone).replace(/\u00A0/g, ' ');
    let lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const skipFirstSet = new Set([
      author,
      `@${author}`,
      topicTag,
      '·',
      '•',
      'Author',
      '作者',
      'Verified',
      '已驗證',
      'Pinned',
      '已置頂',
      'Follow',
      '追蹤'
    ].filter(Boolean));

    while (lines.length > 0 && skipFirstSet.has(lines[0])) {
      lines.shift();
    }

    if (lines.length > 0 && /^\d+[smhdw]$|^剛剛$|^\d+\s*(秒|分鐘|小時|天|週)/.test(lines[0])) {
      lines.shift();
    }
    while (lines.length > 0 && skipFirstSet.has(lines[0])) {
      lines.shift();
    }

    // Filter out standalone noise lines (carousel counters, AI badge, bookmark label, trailing action counts)
    const trailingCounts = new Set(
      [actionButtons.likeCount, actionButtons.replyCount, actionButtons.repostCount, actionButtons.shareCount].filter(Boolean)
    );
    lines = lines.filter((line) => !/^(儲存|已儲存|AI\s*內容|AI\s*info|\d+\s*\/\s*\d+|Translate|查看翻譯|翻譯)$/i.test(line));
    while (lines.length > 0 && trailingCounts.has(lines[lines.length - 1])) {
      lines.pop();
    }

    lines = lines
      .map((line) => line.replace(/\s*(Translate|查看翻譯|翻譯|儲存|AI\s*內容)$/i, '').trim())
      .filter(Boolean);

    return lines.join('\n').trim();
  }

  function parsePostContainer(container, isNested = false) {
    const ownedLinks = Array.from(container.querySelectorAll('a[href]'))
      .filter((a) => isOwnedBy(a, container));

    const timeLink = ownedLinks.find((a) => a.querySelector('time'));
    const timeEl = timeLink?.querySelector('time') ||
      Array.from(container.querySelectorAll('time')).find((t) => isOwnedBy(t, container));

    const postHref = postUrl(timeLink?.getAttribute('href'), location.origin);
    const postMatch = postHref && new URL(postHref).pathname.match(/^\/@([^/]+)\/post\/([A-Za-z0-9_-]+)\/?$/);

    const authorLink = ownedLinks.find((a) => {
      const h = a.getAttribute('href') || '';
      return /^\/@[^/]+\/?$/.test(h);
    });

    const author =
      postMatch?.[1] ||
      (authorLink?.getAttribute('href') || '').replace(/^\/@/, '').replace(/\/$/, '') ||
      'unknown';

    if (author === 'unknown' && !postMatch) return null;

    const postId = postMatch?.[2] || `post-${author}-${(container.innerText || '').slice(0, 32).replace(/\W+/g, '')}`;
    const baseOrigin = /^https?:$/i.test(location.protocol)
      ? location.origin
      : 'https://www.threads.com';
    const fullUrl = postHref || threadsUrl(`/@${encodeURIComponent(author)}`, baseOrigin);

    const avatarImg = ownedLinks
      .filter((a) => /^\/@[^/]+\/?$/.test(a.getAttribute('href') || ''))
      .map((a) => a.querySelector('img'))
      .find(Boolean);
    const authorAvatarSrc = mediaUrl(avatarImg?.src, location.origin);

    const topicLink = ownedLinks.find((a) => {
      const h = a.getAttribute('href') || '';
      return h.includes('tag_id=') || h.includes('serp_type=tags');
    });
    const topicTag = (topicLink?.innerText || '').trim();

    const dtAttr = timeEl?.getAttribute('datetime');
    const parsedDate = dtAttr ? new Date(dtAttr) : null;
    const dateObj = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate : null;
    const { bucket, timeLabel, fullTimeLabel } = formatTimeParts(dateObj);
    const rawRelTime = (timeEl?.innerText || '').trim();

    const rawTextHead = (container.innerText || '').split('\n').slice(0, 6).map((s) => s.trim());
    const isAuthorBadge = rawTextHead.some((line) => /^(Author|作者)$/i.test(line));

    const actions = extractActions(container);
    const media = extractMedia(container, authorAvatarSrc);
    const linkCards = extractLinkCards(container);
    const bodyText = extractBodyText(container, author, topicTag, actions);

    // Parse nested quoted post if present
    let quotedPost = null;
    if (!isNested) {
      const nestedContainer = container.querySelector('[data-pressable-container="true"]');
      if (nestedContainer) {
        quotedPost = parsePostContainer(nestedContainer, true);
      }
    }

    // Build Outlook-style subject & preview
    const textLines = bodyText.split('\n').map((s) => s.trim()).filter(Boolean);
    let subjectBase = textLines[0] || '';
    if (!subjectBase && topicTag) subjectBase = `${topicTag} 討論通知`;
    if (!subjectBase && media.videos.length > 0) subjectBase = `傳送了 ${media.videos.length} 段影片附件`;
    if (!subjectBase && media.images.length > 0) subjectBase = `傳送了 ${media.images.length} 張圖片附件`;
    if (!subjectBase && quotedPost) subjectBase = `轉寄：${quotedPost.author} 的訊息`;
    if (!subjectBase) subjectBase = `來自 ${author} 的新訊息`;

    const cleanSubject = subjectBase.length > 68 ? `${subjectBase.slice(0, 68)}…` : subjectBase;
    const previewText =
      textLines.slice(1).join(' ') ||
      bodyText ||
      (quotedPost ? `Re: ${quotedPost.author}: ${quotedPost.bodyText}` : '') ||
      (media.images.length || media.videos.length ? '（此郵件包含多媒體附件）' : '點擊以檢視完整內容');

    if (!isNested) {
      liveNodeMap.set(postId, container);
    }

    return {
      id: postId,
      author,
      email: `${author}@threads.mail`,
      avatarLetter: (author[0] || 'U').toUpperCase(),
      avatarColor: hashColor(author),
      avatarUrl: authorAvatarSrc,
      topicTag,
      url: fullUrl,
      postHref,
      timestamp: dateObj ? dateObj.getTime() : null,
      rawRelTime,
      bucket,
      timeLabel: dateObj ? timeLabel : (rawRelTime || timeLabel),
      fullTimeLabel: dateObj ? fullTimeLabel : (rawRelTime ? `${rawRelTime}（未取得確切發文時間）` : fullTimeLabel),
      subjectBase: cleanSubject,
      preview: previewText.slice(0, 120),
      bodyText,
      images: media.images,
      videos: media.videos,
      linkCards,
      quotedPost,
      likeCount: actions.likeCount,
      replyCount: actions.replyCount,
      repostCount: actions.repostCount,
      shareCount: actions.shareCount,
      isLiked: actions.isLiked,
      hasMedia: media.images.length > 0 || media.videos.length > 0,
      hasReplyCountNum: parseCompactNumber(actions.replyCount),
      likeCountNum: parseCompactNumber(actions.likeCount),
      isAuthor: isAuthorBadge,
      replyDepth: 0,
      parentAuthor: '',
      hasExpandReplies: false,
      expandRepliesLabel: ''
    };
  }

  function parseCompactNumber(str) {
    if (!str) return 0;
    const clean = str.replace(/,/g, '').trim();
    const m = clean.match(/^([\d.]+)\s*([KkMm萬千]?)$/);
    if (!m) return parseInt(clean, 10) || 0;
    const num = parseFloat(m[1]);
    const unit = m[2].toUpperCase();
    if (unit === 'K' || unit === '千') return Math.round(num * 1000);
    if (unit === '萬') return Math.round(num * 10000);
    if (unit === 'M') return Math.round(num * 1000000);
    return Math.round(num);
  }

  function isVisibleInActiveScreen(el) {
    if (!el || !document.contains(el)) return false;
    if (el.closest('[hidden]')) return false;
    // Inactive Meta Comet views are hidden with [hidden]/display:none so offsetParent is null and rect is 0x0
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const rect = el.getBoundingClientRect();
    return rect.width >= 100 && rect.height >= 20;
  }

  function getTopLevelContainers() {
    const all = Array.from(document.querySelectorAll('[data-pressable-container="true"]'));
    return all.filter((el) => {
      if (el.closest('#to-outlook-root')) return false;
      if (!isVisibleInActiveScreen(el)) return false;
      const parent = el.parentElement?.closest('[data-pressable-container="true"]');
      return !parent;
    });
  }

  function getPostDetailIdFromUrl() {
    const m = location.pathname.match(/\/@[^/]+\/post\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  }

  const EXPAND_REPLY_RE = /^(顯示回覆|顯示更多回覆|查看回覆|顯示\s*\d+\s*則回覆|查看其他.*回覆|View replies|View more replies|Show replies|View \d+ more repl|Show \d+ more repl)/i;

  function findExpandRepliesButton(scopeEl, excludedContainers) {
    if (!scopeEl) return null;
    const candidates = Array.from(scopeEl.querySelectorAll('a, button, [role="button"]'));
    for (const el of candidates) {
      if (el.closest('#to-outlook-root')) continue;
      if (excludedContainers.some((c) => c.contains(el))) continue;
      const txt = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      if (txt && txt.length <= 40 && EXPAND_REPLY_RE.test(txt)) {
        return { el, label: txt };
      }
    }
    return null;
  }

  function findReplyClusterAnchor(container, mainContainer) {
    // Walk up 1..3 levels to find the thread-group wrapper (excludes ancestors containing mainPost or >= 8 replies)
    let cur = container.parentElement;
    let best = container.parentElement;
    for (let depth = 0; depth < 3 && cur && cur !== document.body; depth++) {
      if (mainContainer && cur.contains(mainContainer)) break;
      const topInside = Array.from(cur.querySelectorAll('[data-pressable-container="true"]'))
        .filter((n) => !n.parentElement?.closest('[data-pressable-container="true"]'));
      if (topInside.length >= 1 && topInside.length <= 6) {
        best = cur;
      } else {
        break;
      }
      cur = cur.parentElement;
    }
    return best;
  }

  // ================= RIGHT SIDEBAR (最新趨勢話題 / 追蹤建議) =================
  const SIDEBAR_HEADINGS = {
    trending: /^(最新趨勢話題|趨勢話題|熱門話題|Trending( now| topics)?)$/i,
    suggested: /^(追蹤建議|推薦追蹤|Suggested for you|Suggestions for you|Follow suggestions|Who to follow)$/i
  };
  const TOPIC_COUNT_RE = /^[\d,.]+\s*(萬|千|K|M)?\s*(則貼文|篇貼文|posts?)$/i;
  const FOLLOW_BTN_RE = /^(追蹤|Follow|追蹤中|Following|已追蹤|已要求|Requested)$/i;
  const FOLLOWING_RE = /^(追蹤中|Following|已追蹤|已要求|Requested)$/i;
  const FOLLOWERS_RE = /(位粉絲|粉絲|followers?)$/i;
  const sidebarNodeMap = new Map(); // id -> { openEl, followEl }

  function textLinesOf(el) {
    return (el.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
  }

  // Locate each sidebar section by its heading, then widen to the largest
  // ancestor that still lives in the right column and doesn't swallow the
  // other section or the main feed.
  function findSidebarSections() {
    const headings = {};
    const candidates = document.querySelectorAll('h1, h2, h3, [role="heading"], span');
    for (const el of candidates) {
      if (el.childElementCount > 1) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 24) continue;
      for (const [kind, re] of Object.entries(SIDEBAR_HEADINGS)) {
        if (headings[kind] || !re.test(txt)) continue;
        if (el.closest('#to-outlook-root') || el.closest('[hidden]')) continue;
        // Short headings are < 100px wide, so isVisibleInActiveScreen() would reject them.
        const r = el.getBoundingClientRect();
        if (el.offsetParent === null || r.width === 0 || r.height === 0) continue;
        headings[kind] = el;
      }
      if (headings.trending && headings.suggested) break;
    }

    const sections = {};
    for (const [kind, heading] of Object.entries(headings)) {
      const other = Object.entries(headings).find(([k]) => k !== kind)?.[1] || null;
      const hRect = heading.getBoundingClientRect();
      let best = heading.parentElement;
      let cur = heading.parentElement;
      while (cur && cur !== document.body) {
        if (other && cur.contains(other)) break;
        const r = cur.getBoundingClientRect();
        if (r.left < hRect.left - 48 || r.width > 520) break;
        best = cur;
        cur = cur.parentElement;
      }
      if (best) sections[kind] = best;
    }
    return sections;
  }

  function parseTrendingSection(root) {
    const countLeaves = Array.from(root.querySelectorAll('span, div')).filter(
      (el) => el.childElementCount === 0 && TOPIC_COUNT_RE.test((el.textContent || '').trim())
    );
    const items = [];
    const seen = new Set();
    for (const leaf of countLeaves) {
      let item = leaf;
      while (
        item.parentElement &&
        item.parentElement !== root &&
        countLeaves.filter((c) => item.parentElement.contains(c)).length === 1
      ) {
        item = item.parentElement;
      }
      const lines = textLinesOf(item);
      const countLine = lines.find((l) => TOPIC_COUNT_RE.test(l)) || '';
      const title = lines.find((l) => l !== countLine) || '';
      if (!title) continue;
      const id = `tr:${title}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const summary = lines.filter((l) => l !== title && l !== countLine).join(' ');
      const openEl = item.closest('a[href], [role="link"], [role="button"]') || item;
      sidebarNodeMap.set(id, { openEl, followEl: null });
      items.push({
        id,
        kind: 'trending',
        title,
        summary,
        countLabel: countLine,
        href: openEl.getAttribute?.('href') || ''
      });
    }
    return items;
  }

  function parseSuggestedSection(root) {
    const userOf = (a) => {
      const m = (a.getAttribute('href') || '').match(/^\/@([^/?#]+)\/?$/);
      return m ? m[1] : null;
    };
    const links = Array.from(root.querySelectorAll('a[href^="/@"]')).filter(userOf);
    const byUser = new Map();
    for (const a of links) {
      const u = userOf(a);
      if (!byUser.has(u)) byUser.set(u, a);
    }

    const items = [];
    for (const [username, link] of byUser.entries()) {
      let item = link;
      while (item.parentElement && item.parentElement !== root) {
        const usersInside = new Set(
          Array.from(item.parentElement.querySelectorAll('a[href^="/@"]')).map(userOf).filter(Boolean)
        );
        if (usersInside.size > 1) break;
        item = item.parentElement;
      }

      const followEl = Array.from(item.querySelectorAll('button, [role="button"]')).find((b) =>
        FOLLOW_BTN_RE.test((b.innerText || b.textContent || '').trim())
      ) || null;
      const followText = followEl ? (followEl.innerText || followEl.textContent || '').trim() : '';

      const lines = textLinesOf(item).filter((l) => l !== followText && l !== username);
      const followersLabel = lines.find((l) => FOLLOWERS_RE.test(l)) || '';
      const rest = lines.filter((l) => l !== followersLabel);
      const id = `sg:${username}`;
      sidebarNodeMap.set(id, { openEl: link, followEl });
      items.push({
        id,
        kind: 'suggested',
        username,
        displayName: rest[0] || '',
        bio: rest.slice(1).join('\n'),
        followersLabel,
        isFollowing: FOLLOWING_RE.test(followText),
        avatarLetter: (username[0] || 'U').toUpperCase(),
        avatarColor: hashColor(username)
      });
    }
    return items;
  }

  function scrapeSidebar() {
    const sections = findSidebarSections();
    return {
      roots: Object.values(sections),
      data: {
        trending: sections.trending ? parseTrendingSection(sections.trending) : [],
        suggested: sections.suggested ? parseSuggestedSection(sections.suggested) : []
      }
    };
  }

  function openSidebarItem(id) {
    const ref = sidebarNodeMap.get(id);
    if (!ref?.openEl || !document.contains(ref.openEl)) return false;
    ref.openEl.click();
    return true;
  }

  function followSidebarSuggestion(id) {
    const ref = sidebarNodeMap.get(id);
    if (!ref?.followEl || !document.contains(ref.followEl)) return false;
    ref.followEl.click();
    return true;
  }

  function scrapePage() {
    for (const [id, node] of liveNodeMap) if (!node.isConnected) liveNodeMap.delete(id);
    for (const [id, node] of expandRepliesBtnMap) if (!node.isConnected) expandRepliesBtnMap.delete(id);
    const sidebar = scrapeSidebar();
    const containers = getTopLevelContainers().filter(
      (c) => !sidebar.roots.some((r) => r.contains(c))
    );
    const entries = [];
    const seenIds = new Set();

    for (const c of containers) {
      const post = parsePostContainer(c, false);
      if (post && !seenIds.has(post.id)) {
        seenIds.add(post.id);
        entries.push({ post, container: c });
      }
    }

    const detailId = getPostDetailIdFromUrl();
    if (detailId) {
      const mainEntry = entries.find((e) => e.post.id === detailId) || null;
      if (!mainEntry) {
        // Detail screen is still transitioning / hydrating; don't mistake background feed posts for replies
        return {
          mode: 'detail-loading',
          detailId,
          mainPost: null,
          replies: []
        };
      }

      const mainPost = mainEntry.post;
      const mainContainer = mainEntry.container;
      const mainRect = mainContainer.getBoundingClientRect();

      // Only include replies in the SAME main column & strictly AFTER the main post (excludes hidden feed + right sidebar "引用內容")
      const replyEntries = entries.filter((e) => {
        if (e.post.id === mainPost.id) return false;
        const pos = mainContainer.compareDocumentPosition(e.container);
        if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
        const r = e.container.getBoundingClientRect();
        // Must align horizontally with the main column (rejects right sidebar panels)
        const overlapX = Math.min(mainRect.right, r.right) - Math.max(mainRect.left, r.left);
        if (overlapX < Math.min(mainRect.width, r.width) * 0.45) return false;
        return true;
      });

      // Group replies into nested clusters (樓中樓) by shared thread-group wrapper
      const clusterRoots = new Map();
      const clusterContainers = new Map();

      for (const entry of replyEntries) {
        const anchor = findReplyClusterAnchor(entry.container, mainContainer);
        if (mainPost && entry.post.author === mainPost.author) {
          entry.post.isAuthor = true;
        }

        if (anchor && clusterRoots.has(anchor)) {
          const rootPost = clusterRoots.get(anchor);
          entry.post.replyDepth = 1;
          entry.post.parentAuthor = rootPost.author;
          clusterContainers.get(anchor).push(entry);
        } else {
          entry.post.replyDepth = 0;
          entry.post.parentAuthor = '';
          if (anchor) {
            clusterRoots.set(anchor, entry.post);
            clusterContainers.set(anchor, [entry]);
          }
        }
      }

      // Attach any "顯示回覆 / View replies" expand button found on each reply cluster
      for (const [anchor, groupEntries] of clusterContainers.entries()) {
        const lastEntry = groupEntries[groupEntries.length - 1];
        const found = findExpandRepliesButton(
          anchor,
          groupEntries.map((g) => g.container)
        );
        if (found) {
          lastEntry.post.hasExpandReplies = true;
          lastEntry.post.expandRepliesLabel = found.label;
          expandRepliesBtnMap.set(lastEntry.post.id, found.el);
        }
      }

      return {
        mode: 'detail',
        sidebar: sidebar.data,
        detailId,
        mainPost,
        replies: replyEntries.map((e) => e.post)
      };
    }

    return {
      mode: 'feed',
      sidebar: sidebar.data,
      detailId: null,
      // Real feed posts always carry a /@user/post/ID time link; cards without
      // one (follow suggestions, promos) are not mail.
      posts: entries.map((e) => e.post).filter((p) => Boolean(p.postHref))
    };
  }

  function triggerAction(postId, actionType) {
    const container = liveNodeMap.get(postId);
    if (!container || !document.contains(container)) return { ok: false, reason: 'detached' };

    const actions = extractActions(container);
    const btn =
      actionType === 'like' ? actions.likeBtn :
      actionType === 'repost' ? actions.repostBtn :
      actionType === 'reply' ? actions.replyBtn : null;

    if (!btn) return { ok: false, reason: 'not-found' };

    btn.click();
    return { ok: true };
  }

  function navigateToPostDetail(post) {
    const container = liveNodeMap.get(post.id);
    if (container && document.contains(container)) {
      const timeLink = Array.from(container.querySelectorAll('a[href*="/post/"]'))
        .find((a) => isOwnedBy(a, container) && a.querySelector('time') &&
          postUrl(a.getAttribute('href'), location.origin) === post.url);
      if (timeLink) {
        timeLink.click();
        return true;
      }
    }
    const destination = postUrl(post.url, location.origin);
    if (destination) {
      location.href = destination;
      return true;
    }
    return false;
  }

  function isOnHomeFeed() {
    if (!/^https?:$/i.test(location.protocol)) return true;
    return location.pathname === '/' || /^\/(for_you|following)\/?$/i.test(location.pathname);
  }

  function navigateToHomeFeed() {
    const candidates = Array.from(document.querySelectorAll('nav a[href="/"], [role="navigation"] a[href="/"], header a[href="/"], a[href="/"]'))
      .filter((a) => !a.closest('#to-outlook-root'));

    const preferred = candidates.find((a) => {
      const txt = (a.innerText || a.textContent || '').trim();
      const lbl = getSvgActionLabel(a);
      return /^(Home|For you|首頁|為你推薦)$/i.test(txt) || /^(Home|For you|首頁|為你推薦)$/i.test(lbl);
    });

    const navLink = preferred || candidates.find((a) => a.closest('nav, [role="navigation"]')) || candidates[0];
    if (navLink) {
      navLink.click();
      return true;
    }

    if (/^https?:$/i.test(location.protocol)) {
      location.href = '/';
      return true;
    }
    return false;
  }

  function navigateBackToFeed() {
    const backBtn = Array.from(document.querySelectorAll('button, [role="button"]')).find((b) => {
      if (b.closest('#to-outlook-root')) return false;
      const lbl = getSvgActionLabel(b);
      return /^(Back|返回)$/i.test(lbl);
    });
    if (backBtn) {
      backBtn.click();
      return true;
    }
    if (history.length > 1) {
      history.back();
      return true;
    }
    return navigateToHomeFeed();
  }

  function triggerFeedScrollLoad() {
    const step = Math.max(window.innerHeight * 1.4, 900);
    // Native feed may scroll in a nested container rather than the document.
    if (isOnHomeFeed()) {
      const posts = getTopLevelContainers().filter(container =>
        Array.from(container.querySelectorAll('a[href]')).some(a =>
          isOwnedBy(a, container) && a.querySelector('time') &&
          postUrl(a.getAttribute('href'), location.origin)));
      const last = posts.at(-1);
      if (last) {
        last.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
        for (let parent = last.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          if (parent === document.scrollingElement) break;
          if (parent.scrollHeight > parent.clientHeight + 8 &&
              /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) {
            parent.scrollBy({ top: step, behavior: 'auto' });
            return;
          }
        }
      }
    }
    window.scrollBy({ top: step, behavior: 'auto' });
  }

  function triggerNativeCreate() {
    const createBtn = Array.from(document.querySelectorAll('button, [role="button"], a')).find((el) => {
      if (el.closest('#to-outlook-root')) return false;
      const lbl = getSvgActionLabel(el);
      return /^(Create|建立|發文|新串文)$/i.test(lbl);
    });
    if (createBtn) {
      createBtn.click();
      return true;
    }
    return false;
  }

  function triggerExpandSubReplies(replyId) {
    const btn = expandRepliesBtnMap.get(replyId);
    if (btn && document.contains(btn)) {
      btn.click();
      return { ok: true, mode: 'inline' };
    }
    const container = liveNodeMap.get(replyId);
    if (container && document.contains(container)) {
      const scope = container.parentElement?.parentElement || container.parentElement;
      const found = findExpandRepliesButton(scope, [container]);
      if (found?.el) {
        found.el.click();
        return { ok: true, mode: 'inline' };
      }
    }
    return { ok: false };
  }

  function loadMoreReplies() {
    const candidates = Array.from(document.querySelectorAll('button, [role="button"], a'))
      .filter((el) => !el.closest('#to-outlook-root'));
    const moreBtn = candidates.find((el) => {
      const txt = (el.innerText || el.textContent || '').trim();
      return /^(顯示更多回覆|查看其他回覆|View more replies|Show more replies|Load more replies)/i.test(txt);
    });
    if (moreBtn) {
      moreBtn.click();
    }
    triggerFeedScrollLoad();
    return true;
  }

  window.TO_PARSER = {
    scrapePage,
    readVideoSource,
    triggerAction,
    triggerExpandSubReplies,
    loadMoreReplies,
    navigateToPostDetail,
    navigateBackToFeed,
    navigateToHomeFeed,
    isOnHomeFeed,
    triggerFeedScrollLoad,
    triggerNativeCreate,
    getPostDetailIdFromUrl,
    openSidebarItem,
    followSidebarSuggestion
  };
})();
