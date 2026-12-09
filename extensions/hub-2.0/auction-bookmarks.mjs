const AUCTION_PATH = /^\/aw\/insights\/auctioninsights\/?$/i;

export function findAuctionBookmarks(tree) {
  const found = new Map();
  function visit(node) {
    if (typeof node?.url === 'string') {
      try {
        const url = new URL(node.url);
        if (url.origin === 'https://ads.google.com' && AUCTION_PATH.test(url.pathname) && !url.username && !url.password) {
          if (!found.has(url.href)) found.set(url.href, { title: String(node.title || '').slice(0, 240), url: url.href });
        }
      } catch { /* Ignore invalid bookmarks. */ }
    }
    for (const child of Array.isArray(node?.children) ? node.children : []) visit(child);
  }
  for (const node of Array.isArray(tree) ? tree : []) visit(node);
  return [...found.values()];
}

export function chooseAuctionBookmark(bookmarks) {
  if (!Array.isArray(bookmarks) || bookmarks.length === 0) return { status: 'missing', bookmark: null };
  if (bookmarks.length !== 1) return { status: 'ambiguous', bookmark: null };
  return { status: 'ready', bookmark: bookmarks[0] };
}
