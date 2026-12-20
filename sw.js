/**
 * 电影镜头收藏 — 轻量离线与静态资源持久缓存 Service Worker
 *
 * 策略：
 * 1. thumbs/*.webp：Cache-First（突破 GitHub Pages 10 分钟缓存限制，二次访问 0ms 秒开）
 * 2. index.html / 根路径 / shots.json：Stale-While-Revalidate（先秒开缓存，后台静默刷新）
 * 3. images/* 无损原图：直接透传网络，避免占满用户浏览器存储配额
 */

const SHELL_CACHE = 'film-shots-shell-v8';
const THUMB_CACHE = 'film-shots-thumbs-v2';
const ACTIVE_CACHES = new Set([SHELL_CACHE, THUMB_CACHE]);

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !ACTIVE_CACHES.has(key))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

/**
 * 判断是否属于当前站点目录内的核心外壳文件
 */
function isShellResource(pathname) {
  return (
    pathname.endsWith('/') ||
    pathname.endsWith('/index.html') ||
    pathname.endsWith('/shots.json')
  );
}

/**
 * 判断是否属于独立 WebP 缩略图资源
 */
function isThumbResource(pathname) {
  return pathname.includes('/thumbs/') && pathname.endsWith('.webp');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. 独立缩略图：Cache-First（ignoreSearch/ignoreVary 避免请求头或优先级差异绕过缓存）
  if (isThumbResource(url.pathname)) {
    event.respondWith(
      caches.open(THUMB_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // 2. 页面外壳与 shots.json：Stale-While-Revalidate（命中缓存后延后 2s 再后台刷新，避免与首屏缩略图抢带宽）
  if (isShellResource(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
        const revalidate = () =>
          fetch(request)
            .then((response) => {
              if (response && response.ok && response.type === 'basic') {
                cache.put(request, response.clone()).catch(() => {});
              }
              return response;
            })
            .catch(() => null);

        if (cached) {
          event.waitUntil(
            new Promise((resolve) => setTimeout(resolve, 2000)).then(revalidate)
          );
          return cached;
        }
        const fresh = await revalidate();
        return fresh || fetch(request);
      })
    );
  }
});
