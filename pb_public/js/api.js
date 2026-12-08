(function (global) {
    'use strict';

    const IMAGE_SIZES = globalThis.__IMAGE_SIZES__ || {
        hero: '(max-width: 1024px) 100vw, 50vw',
        grid: '(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 350px',
        detail: '(max-width: 1024px) 100vw, 896px',
    };

    function readJsonScript(id, fallback) {
        if (typeof document === 'undefined') return fallback;
        const el = document.getElementById(id);
        if (!el) return fallback;
        try {
            return JSON.parse(el.textContent || 'null') || fallback;
        } catch (err) {
            console.error(`Failed to parse #${id}:`, err);
            return fallback;
        }
    }

    function isDesktop() {
        return typeof window !== 'undefined' && window.innerWidth >= 1024;
    }

    function safeDecodePath(val) {
        if (typeof val !== 'string') return '';
        try {
            return decodeURIComponent(val);
        } catch (_) {
            return val;
        }
    }

    function preloadImage(url, timeoutMs, srcset, sizes) {
        if (!url || typeof Image === 'undefined') return Promise.resolve();
        return new Promise((resolve) => {
            let settled = false;
            const done = () => {
                if (!settled) {
                    settled = true;
                    resolve();
                }
            };
            const timer = setTimeout(done, timeoutMs || 180);
            try {
                const img = new Image();
                const finishDecode = () => {
                    clearTimeout(timer);
                    if (typeof img.decode === 'function') {
                        img.decode().then(done, done);
                    } else {
                        done();
                    }
                };
                img.onload = finishDecode;
                img.onerror = () => {
                    clearTimeout(timer);
                    done();
                };
                if (srcset && sizes) {
                    img.sizes = sizes;
                    img.srcset = srcset;
                }
                img.src = url;
                if (img.complete) finishDecode();
            } catch (_) {
                clearTimeout(timer);
                done();
            }
        });
    }

    function setBoundedCache(cache, key, value, maxSize) {
        if (!key) return;
        if (cache.has(key)) cache.delete(key);
        cache.set(key, value);
        while (cache.size > maxSize) {
            const oldestKey = cache.keys().next().value;
            cache.delete(oldestKey);
        }
    }

    function getListCacheKey(section, query) {
        const params = new URLSearchParams();
        params.set('section', section);
        if (query && query.page) params.set('page', String(query.page));
        if (query && query.query) params.set('query', String(query.query));
        if (query && query.climbType) params.set('climbType', String(query.climbType));
        return params.toString();
    }

    function createListSnapshot(section, data) {
        return {
            data,
            extraPosts: [],
            infinitePage: data.currentPage || 1,
            hasMore: section === 'home' && (data.currentPage || 1) < (data.totalPages || 1),
        };
    }

    function createBlogClient(initialPayload, fetchImpl) {
        const fetchFn = fetchImpl || (typeof fetch === 'function' ? fetch.bind(global) : null);
        const listCache = new Map();
        const postCache = new Map();
        let currentInitial = initialPayload || null;
        let resolvedRoutePayload = null;

        function consumeInitialPayload(expectedType, matcher) {
            if (!currentInitial || currentInitial.type !== expectedType) return null;
            if (matcher && !matcher(currentInitial)) return null;
            const consumed = currentInitial;
            currentInitial = null;
            return consumed;
        }

        function seedCacheFromInitial(routeLocation) {
            if (!currentInitial || !routeLocation) return;
            if (currentInitial.type === 'posts-list') {
                const section = currentInitial.isHomepage
                    ? 'home'
                    : (currentInitial.isClimbing ? 'climbing' : 'blog');
                const key = getListCacheKey(section, routeLocation.query);
                if (!listCache.has(key)) {
                    setBoundedCache(listCache, key, createListSnapshot(section, currentInitial), 25);
                }
            } else if (currentInitial.type === 'post-detail' && currentInitial.post && currentInitial.post.id) {
                const climbingFlag = !!currentInitial.post.isClimbing;
                const entry = { ok: true, found: true, data: currentInitial };
                setBoundedCache(postCache, `post:${climbingFlag}:id:${currentInitial.post.id}`, entry, 50);
            }
        }

        function consumeResolvedPayload(fullPath, expectedType) {
            if (!resolvedRoutePayload || resolvedRoutePayload.fullPath !== fullPath) return null;
            if (expectedType && resolvedRoutePayload.type !== expectedType) return null;
            const consumed = resolvedRoutePayload;
            resolvedRoutePayload = null;
            return consumed;
        }

        async function fetchPostsPayload(section, query, signal) {
            const key = getListCacheKey(section, query);
            if (listCache.has(key)) {
                return listCache.get(key);
            }
            const res = await fetchFn(`/api/posts?${key}`, signal ? { signal } : undefined);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            const entry = createListSnapshot(section, json);
            setBoundedCache(listCache, key, entry, 25);
            return entry;
        }

        async function fetchSinglePostPayload(isClimbing, params, signal) {
            const climbingFlag = !!isClimbing;
            const idKey = params && params.id ? `post:${climbingFlag}:id:${String(params.id)}` : null;
            const titleKey = params && params.title ? `post:${climbingFlag}:title:${String(params.title)}` : null;
            const cached = (idKey && postCache.get(idKey)) || (!idKey && titleKey && postCache.get(titleKey));
            if (cached) return cached;

            const queryParams = new URLSearchParams();
            queryParams.set('type', climbingFlag ? 'climbing' : 'blog');
            if (params && params.title) queryParams.set('title', String(params.title));
            if (params && params.id) queryParams.set('id', String(params.id));

            const res = await fetchFn(`/api/post?${queryParams.toString()}`, signal ? { signal } : undefined);
            const json = await res.json();
            const entry = {
                ok: res.ok,
                found: !!(res.ok && json && json.found),
                data: json,
            };
            if (entry.found && json.post && json.post.id) {
                setBoundedCache(postCache, `post:${climbingFlag}:id:${json.post.id}`, entry, 50);
                if (!idKey && titleKey) {
                    setBoundedCache(postCache, titleKey, entry, 50);
                }
            }
            return entry;
        }

        async function prefetchTargetRoute(to, from, signal) {
            resolvedRoutePayload = null;

            if (to.name === 'blog-list' || to.name === 'climbing-list') {
                const section = to.name === 'climbing-list' ? 'climbing' : 'blog';
                const entry = await fetchPostsPayload(section, to.query, signal);
                if (signal && signal.aborted) return null;

                resolvedRoutePayload = {
                    fullPath: to.fullPath,
                    type: 'posts-list',
                    entry,
                };

                const fromId = from && from.params && from.params.id ? String(from.params.id) : null;
                const d = entry.data || {};
                const candidates = [d.heroPost, ...(d.gridPosts || []), ...(entry.extraPosts || [])].filter(Boolean);
                const matchingCard = fromId ? candidates.find((c) => c && String(c.id) === fromId) : null;
                const targetCard = matchingCard || d.heroPost || d.gridPosts?.[0];
                const isHeroCard = targetCard && targetCard === d.heroPost;
                const imgUrl = targetCard ? (isHeroCard ? targetCard.heroImageUrl : targetCard.gridImageUrl) : null;
                const imgSrcset = targetCard?.imageSrcset || null;
                const imgSizes = imgSrcset ? (isHeroCard ? IMAGE_SIZES.hero : IMAGE_SIZES.grid) : null;
                if (imgUrl) {
                    await preloadImage(imgUrl, 160, imgSrcset, imgSizes);
                }
                return null;
            }

            if (
                to.name === 'album-detail' ||
                to.name === 'album-legacy' ||
                to.name === 'blog-detail' ||
                to.name === 'blog-legacy' ||
                to.name === 'climbing-detail' ||
                to.name === 'climbing-legacy'
            ) {
                const isClimbing = to.name.startsWith('climbing');
                const entry = await fetchSinglePostPayload(isClimbing, to.params, signal);
                if (signal && signal.aborted) return null;

                if (
                    entry.found &&
                    entry.data &&
                    entry.data.canonicalPath &&
                    safeDecodePath(to.path) !== safeDecodePath(entry.data.canonicalPath)
                ) {
                    return entry.data.canonicalPath;
                }

                resolvedRoutePayload = {
                    fullPath: to.fullPath,
                    type: 'post-detail',
                    entry,
                };

                if (entry.found && entry.data && entry.data.post && entry.data.post.imageUrl) {
                    const postSrcset = entry.data.post.imageSrcset || null;
                    await preloadImage(
                        entry.data.post.imageUrl,
                        200,
                        postSrcset,
                        postSrcset ? IMAGE_SIZES.detail : null
                    );
                }
                return null;
            }

            return null;
        }

        return {
            listCache,
            postCache,
            consumeInitialPayload,
            seedCacheFromInitial,
            consumeResolvedPayload,
            fetchPostsPayload,
            fetchSinglePostPayload,
            prefetchTargetRoute,
        };
    }

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
            crc ^= bytes[i];
            for (let j = 0; j < 8; j++) {
                crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
            }
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function createZipBlob(files) {
        const encoder = new TextEncoder();
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const file of files) {
            const nameBytes = encoder.encode(file.name);
            const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
            const crc = crc32(data);

            const localHeader = new Uint8Array(30 + nameBytes.length);
            const lv = new DataView(localHeader.buffer);
            lv.setUint32(0, 0x04034b50, true);
            lv.setUint16(4, 20, true);
            lv.setUint16(8, 0, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, data.length, true);
            lv.setUint32(22, data.length, true);
            lv.setUint16(26, nameBytes.length, true);
            localHeader.set(nameBytes, 30);

            localParts.push(localHeader, data);

            const centralHeader = new Uint8Array(46 + nameBytes.length);
            const cv = new DataView(centralHeader.buffer);
            cv.setUint32(0, 0x02014b50, true);
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, data.length, true);
            cv.setUint32(24, data.length, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint32(42, offset, true);
            centralHeader.set(nameBytes, 46);

            centralParts.push(centralHeader);
            offset += localHeader.length + data.length;
        }

        const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
        const eocd = new Uint8Array(22);
        const ev = new DataView(eocd.buffer);
        ev.setUint32(0, 0x06054b50, true);
        ev.setUint16(8, files.length, true);
        ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);

        return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
    }

    function runLocalViewTransition(updateFn, onDone) {
        const reducedMotion =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (
            reducedMotion ||
            typeof document === 'undefined' ||
            typeof document.startViewTransition !== 'function'
        ) {
            Promise.resolve(updateFn()).finally(() => {
                if (typeof onDone === 'function') onDone();
            });
            return;
        }
        const rootEl = document.documentElement;
        rootEl.classList.add('vt-local-active');
        try {
            const vt = document.startViewTransition(() => Promise.resolve(updateFn()));
            if (vt && vt.finished) {
                vt.finished.catch(() => {}).finally(() => {
                    rootEl.classList.remove('vt-local-active');
                    if (typeof onDone === 'function') onDone();
                });
            } else {
                rootEl.classList.remove('vt-local-active');
                if (typeof onDone === 'function') onDone();
            }
        } catch (_) {
            rootEl.classList.remove('vt-local-active');
            Promise.resolve(updateFn()).finally(() => {
                if (typeof onDone === 'function') onDone();
            });
        }
    }

    global.BlogApi = {
        IMAGE_SIZES,
        readJsonScript,
        isDesktop,
        safeDecodePath,
        preloadImage,
        runLocalViewTransition,
        setBoundedCache,
        getListCacheKey,
        createListSnapshot,
        createBlogClient,
        createZipBlob,
    };
})(typeof window !== 'undefined' ? window : globalThis);
