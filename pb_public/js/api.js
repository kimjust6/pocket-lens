;(function (global) {
    'use strict'

    const IMAGE_SIZES = globalThis.__IMAGE_SIZES__ || {}

    function prefersReducedMotion() {
        return (
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
    }

    function readJsonScript(id, fallback) {
        if (typeof document === 'undefined') return fallback
        const el = document.getElementById(id)
        if (!el) return fallback
        try {
            return JSON.parse(el.textContent || 'null') || fallback
        } catch (err) {
            console.error(`Failed to parse #${id}:`, err)
            return fallback
        }
    }

    function safeDecodePath(val) {
        if (typeof val !== 'string') return ''
        try {
            return decodeURIComponent(val)
        } catch (_) {
            return val
        }
    }

    function preloadImage(url, timeoutMs, srcset, sizes) {
        if (!url || typeof Image === 'undefined') return Promise.resolve()
        return new Promise((resolve) => {
            let settled = false
            const done = () => {
                if (!settled) {
                    settled = true
                    resolve()
                }
            }
            const timer = setTimeout(done, timeoutMs || 180)
            try {
                const img = new Image()
                const finishDecode = () => {
                    clearTimeout(timer)
                    if (typeof img.decode === 'function') {
                        img.decode().then(done, done)
                    } else {
                        done()
                    }
                }
                img.onload = finishDecode
                img.onerror = () => {
                    clearTimeout(timer)
                    done()
                }
                if (srcset && sizes) {
                    img.sizes = sizes
                    img.srcset = srcset
                }
                img.src = url
                if (img.complete) finishDecode()
            } catch (_) {
                clearTimeout(timer)
                done()
            }
        })
    }

    function setBoundedCache(cache, key, value, maxSize) {
        if (!key) return
        if (cache.has(key)) cache.delete(key)
        cache.set(key, value)
        while (cache.size > maxSize) {
            const oldestKey = cache.keys().next().value
            cache.delete(oldestKey)
        }
    }

    function getListCacheKey(section, query) {
        const params = new URLSearchParams()
        params.set('section', section)
        if (query && query.page) params.set('page', String(query.page))
        if (query && query.query) params.set('query', String(query.query))
        return params.toString()
    }

    function createListSnapshot(section, data) {
        return {
            data,
            extraPosts: [],
            infinitePage: data.currentPage || 1,
            hasMore:
                section === 'home' &&
                (data.currentPage || 1) < (data.totalPages || 1),
        }
    }

    function createAlbumClient(initialPayload, fetchImpl) {
        const fetchFn =
            fetchImpl ||
            (typeof fetch === 'function' ? fetch.bind(global) : null)
        const listCache = new Map()
        const postCache = new Map()
        const diariesCache = new Map()
        const diaryEntryCache = new Map()
        let currentInitial = initialPayload || null
        let resolvedRoutePayload = null

        function consumeInitialPayload(expectedType, matcher) {
            if (!currentInitial || currentInitial.type !== expectedType)
                return null
            if (matcher && !matcher(currentInitial)) return null
            const consumed = currentInitial
            currentInitial = null
            return consumed
        }

        function seedCacheFromInitial(routeLocation) {
            if (!currentInitial || !routeLocation) return
            if (currentInitial.type === 'posts-list') {
                const section = currentInitial.isHomepage
                    ? 'home'
                    : currentInitial.isClimbing
                      ? 'climbing'
                      : 'albums'
                const key = getListCacheKey(section, routeLocation.query)
                if (!listCache.has(key)) {
                    setBoundedCache(
                        listCache,
                        key,
                        createListSnapshot(section, currentInitial),
                        25
                    )
                }
            } else if (
                currentInitial.type === 'post-detail' &&
                currentInitial.post &&
                currentInitial.post.id
            ) {
                const climbingFlag = !!currentInitial.post.isClimbing
                const entry = { ok: true, found: true, data: currentInitial }
                setBoundedCache(
                    postCache,
                    `post:${climbingFlag}:id:${currentInitial.post.id}`,
                    entry,
                    50
                )
            } else if (currentInitial.type === 'diary-list') {
                const q = String(currentInitial.query || '').trim()
                setBoundedCache(
                    diariesCache,
                    q,
                    {
                        items: Array.isArray(currentInitial.items)
                            ? currentInitial.items
                            : [],
                        query: q,
                    },
                    25
                )
            } else if (
                currentInitial.type === 'diary-detail' &&
                currentInitial.found &&
                currentInitial.entry &&
                currentInitial.entry.id
            ) {
                setBoundedCache(
                    diaryEntryCache,
                    String(currentInitial.entry.id),
                    {
                        ok: true,
                        found: true,
                        data: currentInitial,
                    },
                    50
                )
            }
        }

        function consumeResolvedPayload(fullPath, expectedType) {
            if (
                !resolvedRoutePayload ||
                resolvedRoutePayload.fullPath !== fullPath
            )
                return null
            if (expectedType && resolvedRoutePayload.type !== expectedType)
                return null
            const consumed = resolvedRoutePayload
            resolvedRoutePayload = null
            return consumed
        }

        async function fetchPostsPayload(section, query, signal) {
            const key = getListCacheKey(section, query)
            if (listCache.has(key)) {
                return listCache.get(key)
            }
            const res = await fetchFn(
                `/api/posts?${key}`,
                signal ? { signal } : undefined
            )
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json()
            const entry = createListSnapshot(section, json)
            setBoundedCache(listCache, key, entry, 25)
            return entry
        }

        async function fetchSinglePostPayload(isClimbing, params, signal) {
            const climbingFlag = !!isClimbing
            const idKey =
                params && params.id
                    ? `post:${climbingFlag}:id:${String(params.id)}`
                    : null
            const titleKey =
                params && params.title
                    ? `post:${climbingFlag}:title:${String(params.title)}`
                    : null
            const cached =
                (idKey && postCache.get(idKey)) ||
                (!idKey && titleKey && postCache.get(titleKey))
            if (cached) return cached

            const queryParams = new URLSearchParams()
            queryParams.set('type', climbingFlag ? 'climbing' : 'albums')
            if (params && params.title)
                queryParams.set('title', String(params.title))
            if (params && params.id) queryParams.set('id', String(params.id))

            const res = await fetchFn(
                `/api/post?${queryParams.toString()}`,
                signal ? { signal } : undefined
            )
            if (res.status === 404) {
                let notFoundJson = null
                try {
                    notFoundJson = await res.json()
                } catch (_) {}
                return {
                    ok: false,
                    found: false,
                    status: 404,
                    data: notFoundJson,
                }
            }
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json()
            const entry = {
                ok: true,
                found: !!(json && json.found),
                data: json,
            }
            if (entry.found && json.post && json.post.id) {
                setBoundedCache(
                    postCache,
                    `post:${climbingFlag}:id:${json.post.id}`,
                    entry,
                    50
                )
                if (!idKey && titleKey) {
                    setBoundedCache(postCache, titleKey, entry, 50)
                }
            }
            return entry
        }

        async function fetchDiariesPayload(query, signal) {
            const q = String(query || '').trim()
            if (diariesCache.has(q)) {
                return diariesCache.get(q)
            }
            if (q && diariesCache.has('')) {
                const base = diariesCache.get('')
                const qLower = q.toLowerCase()
                const filtered = (base.items || []).filter((item) => {
                    const title = (item.title || '').toLowerCase()
                    const desc = (item.description || '').toLowerCase()
                    const tags = Array.isArray(item.tags)
                        ? item.tags.join(' ').toLowerCase()
                        : ''
                    return (
                        title.includes(qLower) ||
                        desc.includes(qLower) ||
                        tags.includes(qLower)
                    )
                })
                const localPayload = { items: filtered, query: q }
                setBoundedCache(diariesCache, q, localPayload, 25)
                return localPayload
            }
            const url = q
                ? `/api/diaries?query=${encodeURIComponent(q)}`
                : '/api/diaries'
            const res = await fetchFn(
                url,
                signal
                    ? { signal, headers: { Accept: 'application/json' } }
                    : { headers: { Accept: 'application/json' } }
            )
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json()
            const entry = {
                items: Array.isArray(json.items) ? json.items : [],
                query: typeof json.query === 'string' ? json.query : q,
            }
            setBoundedCache(diariesCache, q, entry, 25)
            return entry
        }

        async function fetchDiaryEntryPayload(id, signal) {
            const cleanId = String(id || '').trim()
            if (cleanId && diaryEntryCache.has(cleanId)) {
                return diaryEntryCache.get(cleanId)
            }
            const res = await fetchFn(
                `/api/diaries?id=${encodeURIComponent(cleanId)}`,
                signal
                    ? { signal, headers: { Accept: 'application/json' } }
                    : { headers: { Accept: 'application/json' } }
            )
            if (res.status === 404) {
                return { ok: false, found: false, status: 404, data: null }
            }
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const json = await res.json()
            const entry = {
                ok: true,
                found: !!(json && json.found && json.entry),
                data: json,
            }
            if (entry.found && json.entry.id) {
                setBoundedCache(
                    diaryEntryCache,
                    String(json.entry.id),
                    entry,
                    50
                )
            }
            return entry
        }

        async function prefetchTargetRoute(to, from, signal) {
            resolvedRoutePayload = null

            if (to.name === 'diary') {
                const q =
                    typeof to.query?.query === 'string' ? to.query.query : ''
                const entry = await fetchDiariesPayload(q, signal)
                if (signal && signal.aborted) return null
                resolvedRoutePayload = {
                    fullPath: to.fullPath,
                    type: 'diary-list',
                    entry,
                }
                const firstThumb = entry?.items?.[0]?.thumbUrl
                if (firstThumb) {
                    await preloadImage(firstThumb, 150)
                }
                return null
            }

            if (to.name === 'diary-detail') {
                const entry = await fetchDiaryEntryPayload(
                    to.params?.id,
                    signal
                )
                if (signal && signal.aborted) return null
                resolvedRoutePayload = {
                    fullPath: to.fullPath,
                    type: 'diary-detail',
                    entry,
                }
                const coverUrl = entry?.data?.entry?.coverImageUrl
                if (coverUrl) {
                    await preloadImage(coverUrl, 150)
                }
                return null
            }

            if (to.name === 'album-detail' || to.name === 'album-legacy') {
                const entry = await fetchSinglePostPayload(
                    false,
                    to.params,
                    signal
                )
                if (signal && signal.aborted) return null

                if (
                    entry.found &&
                    entry.data &&
                    entry.data.canonicalPath &&
                    safeDecodePath(to.path) !==
                        safeDecodePath(entry.data.canonicalPath)
                ) {
                    return entry.data.canonicalPath
                }

                resolvedRoutePayload = {
                    fullPath: to.fullPath,
                    type: 'post-detail',
                    entry,
                }

                if (
                    entry.found &&
                    entry.data &&
                    entry.data.post &&
                    entry.data.post.imageUrl
                ) {
                    const postSrcset = entry.data.post.imageSrcset || null
                    await preloadImage(
                        entry.data.post.imageUrl,
                        200,
                        postSrcset,
                        postSrcset ? IMAGE_SIZES.detail : null
                    )
                }
                return null
            }

            return null
        }

        return {
            listCache,
            postCache,
            diariesCache,
            diaryEntryCache,
            consumeInitialPayload,
            seedCacheFromInitial,
            consumeResolvedPayload,
            fetchPostsPayload,
            fetchSinglePostPayload,
            fetchDiariesPayload,
            fetchDiaryEntryPayload,
            prefetchTargetRoute,
        }
    }

    let localViewTransitionToken = 0

    function runLocalViewTransition(updateFn, onDone) {
        if (
            prefersReducedMotion() ||
            typeof document === 'undefined' ||
            typeof document.startViewTransition !== 'function'
        ) {
            Promise.resolve(updateFn()).finally(() => {
                if (typeof onDone === 'function') onDone()
            })
            return
        }
        const token = ++localViewTransitionToken
        const rootEl = document.documentElement
        rootEl.classList.add('vt-local-active')
        try {
            const vt = document.startViewTransition(() =>
                Promise.resolve(updateFn())
            )
            if (vt && vt.finished) {
                vt.finished
                    .catch(() => {})
                    .finally(() => {
                        if (token === localViewTransitionToken) {
                            rootEl.classList.remove('vt-local-active')
                        }
                        if (typeof onDone === 'function') onDone()
                    })
            } else {
                if (token === localViewTransitionToken) {
                    rootEl.classList.remove('vt-local-active')
                }
                if (typeof onDone === 'function') onDone()
            }
        } catch (_) {
            if (token === localViewTransitionToken) {
                rootEl.classList.remove('vt-local-active')
            }
            Promise.resolve(updateFn()).finally(() => {
                if (typeof onDone === 'function') onDone()
            })
        }
    }

    function navigateWithRouter(targetUrl) {
        if (!targetUrl) return
        if (
            typeof window !== 'undefined' &&
            window.__albumRouter &&
            typeof window.__albumRouter.push === 'function'
        ) {
            window.__albumRouter.push(targetUrl)
            return
        }
        window.location.href = targetUrl
    }

    if (
        typeof document !== 'undefined' &&
        typeof document.addEventListener === 'function'
    ) {
        document.addEventListener('click', (event) => {
            const target =
                event.target && typeof event.target.closest === 'function'
                    ? event.target
                    : null
            if (!target) return

            const badgeEl = target.closest('[data-badge-href]')
            if (badgeEl) {
                event.preventDefault()
                event.stopPropagation()
                navigateWithRouter(badgeEl.getAttribute('data-badge-href'))
                return
            }

            const backEl = target.closest('[data-back-album]')
            if (backEl) {
                event.preventDefault()
                const params = new URLSearchParams(window.location.search)
                params.set(
                    'album',
                    backEl.getAttribute('data-back-album') || ''
                )
                navigateWithRouter('/?' + params.toString())
                return
            }

            if (target.closest('[data-close-drawer]')) {
                const drawer = document.getElementById('my-drawer-3')
                if (drawer) drawer.checked = false
            }
        })

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            const target =
                event.target && typeof event.target.closest === 'function'
                    ? event.target
                    : null
            const badgeEl = target ? target.closest('[data-badge-href]') : null
            if (badgeEl) {
                event.preventDefault()
                event.stopPropagation()
                navigateWithRouter(badgeEl.getAttribute('data-badge-href'))
            }
        })
    }

    global.AlbumApi = {
        IMAGE_SIZES,
        prefersReducedMotion,
        readJsonScript,
        safeDecodePath,
        preloadImage,
        runLocalViewTransition,
        setBoundedCache,
        getListCacheKey,
        createListSnapshot,
        createAlbumClient,
    }
})(typeof window !== 'undefined' ? window : globalThis)
