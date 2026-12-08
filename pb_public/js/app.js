;(function () {
    'use strict'

    function initApp() {
        if (
            typeof Vue === 'undefined' ||
            typeof VueRouter === 'undefined' ||
            !window.BlogComponents ||
            !window.BlogApi ||
            !window.BlogComposables
        )
            return
        const mountEl = document.getElementById('app')
        const initialScriptEl = document.getElementById('initial-route-data')
        if (!mountEl || !initialScriptEl) return

        const {
            IMAGE_SIZES,
            prefersReducedMotion,
            readJsonScript,
            safeDecodePath,
            createBlogClient,
            runLocalViewTransition,
        } = window.BlogApi

        const { createZipBlob } = window.BlogZip

        const { useRouteLoader, useInfiniteScroll } = window.BlogComposables

        const {
            DEFAULT_SITE_NAME,
            AppIcon,
            PostBadgeList,
            AdjacentPostsNav,
            ProseContent,
            SiteNavbar,
            SiteSidebar,
            SiteFooter,
            NotFoundView,
            RouteErrorView,
            StaticPageView,
            LensGalleryView,
        } = window.BlogComponents

        const initialPayload = readJsonScript('initial-route-data', null)
        const appConfig = readJsonScript('app-config-data', {
            siteName: DEFAULT_SITE_NAME,
            currentYear: new Date().getFullYear(),
            navigation: [],
            socials: [],
            staticPages: [],
        })

        const {
            consumeInitialPayload,
            seedCacheFromInitial,
            consumeResolvedPayload,
            fetchSinglePostPayload,
            prefetchTargetRoute,
        } = createBlogClient(initialPayload)

        const {
            createApp,
            ref,
            shallowRef,
            computed,
            watch,
            nextTick,
            onMounted,
            onBeforeUnmount,
            inject,
        } = Vue
        const { createRouter, createWebHistory, useRoute, useRouter } =
            VueRouter

        function updateHeadMeta({ title, description, url, robots } = {}) {
            if (typeof document === 'undefined') return
            if (title) document.title = title
            const setMeta = (selector, attr, val) => {
                if (!val) return
                const el = document.head?.querySelector(selector)
                if (el) el.setAttribute(attr, val)
            }
            if (title) {
                setMeta('meta[property="og:title"]', 'content', title)
                setMeta('meta[name="twitter:title"]', 'content', title)
            }
            if (description) {
                setMeta('meta[name="description"]', 'content', description)
                setMeta(
                    'meta[property="og:description"]',
                    'content',
                    description
                )
                setMeta(
                    'meta[name="twitter:description"]',
                    'content',
                    description
                )
            }
            if (url) {
                setMeta('link[rel="canonical"]', 'href', url)
                setMeta('meta[property="og:url"]', 'content', url)
                setMeta('meta[name="twitter:url"]', 'content', url)
            }
            if (robots) {
                setMeta('meta[name="robots"]', 'content', robots)
            }
        }

        const HIDE_FOOTER_ROUTES = new Set(['home'])

        function isFooterHiddenRoute(routeName) {
            return HIDE_FOOTER_ROUTES.has(routeName)
        }

        function slugifyAlbumTitle(title) {
            return (
                (title || 'album')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '') || 'album'
            )
        }

        let turnstileScriptPromise = null
        function loadTurnstileScript() {
            if (typeof window === 'undefined') {
                return Promise.reject(new Error('Window unavailable'))
            }
            if (window.turnstile) {
                return Promise.resolve(window.turnstile)
            }
            if (turnstileScriptPromise) return turnstileScriptPromise
            turnstileScriptPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script')
                script.src =
                    'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
                script.async = true
                script.defer = true
                script.onload = () => {
                    if (window.turnstile) resolve(window.turnstile)
                    else reject(new Error('Turnstile failed to initialize'))
                }
                script.onerror = () => {
                    turnstileScriptPromise = null
                    reject(new Error('Failed to load Turnstile'))
                }
                document.head.appendChild(script)
            })
            return turnstileScriptPromise
        }

        const BlogDetailView = {
            name: 'BlogDetailView',
            components: {
                NotFoundView,
                RouteErrorView,
                PostBadgeList,
                AppIcon,
                ProseContent,
                AdjacentPostsNav,
            },
            setup() {
                const route = useRoute()
                const router = useRouter()
                const injectedConfig = inject('appConfig', {})
                const { loading, fetchError, runLoad } = useRouteLoader()
                const post = shallowRef(null)
                const notFound = ref(false)

                function applyDetailEntry(entry) {
                    const json = entry.data || {}
                    if (!entry.found) {
                        post.value = null
                        notFound.value = true
                        updateHeadMeta({
                            title:
                                json.pageTitle ||
                                injectedConfig.siteName ||
                                DEFAULT_SITE_NAME,
                            robots: 'noindex, nofollow',
                        })
                        return
                    }
                    post.value = json.post
                    notFound.value = false
                    const canonicalUrl = json.canonicalPath
                        ? `${window.location.origin}${json.canonicalPath}`
                        : window.location.href
                    updateHeadMeta({
                        title: json.pageTitle || json.post?.title,
                        url: canonicalUrl,
                        robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
                    })
                }

                function loadPost() {
                    return runLoad({
                        tryHydrate: () => {
                            const hydratedPost =
                                consumeInitialPayload('post-detail')
                            if (hydratedPost) {
                                post.value = hydratedPost.post
                                notFound.value = false
                                if (hydratedPost.pageTitle)
                                    document.title = hydratedPost.pageTitle
                                return hydratedPost
                            }
                            const hydratedNotFound =
                                consumeInitialPayload('not-found')
                            if (hydratedNotFound) {
                                post.value = null
                                notFound.value = true
                                document.title =
                                    hydratedNotFound.pageTitle ||
                                    injectedConfig.siteName ||
                                    DEFAULT_SITE_NAME
                                return hydratedNotFound
                            }
                            return null
                        },
                        tryPrefetch: () => {
                            const prefetched = consumeResolvedPayload(
                                route.fullPath,
                                'post-detail'
                            )
                            if (prefetched && prefetched.entry) {
                                applyDetailEntry(prefetched.entry)
                                return prefetched
                            }
                            return null
                        },
                        fetchRemote: (signal) => {
                            notFound.value = false
                            return fetchSinglePostPayload(
                                false,
                                route.params,
                                signal
                            )
                        },
                        onSuccess: (entry) => {
                            applyDetailEntry(entry)
                            const canonicalPath = entry.data?.canonicalPath
                            if (
                                entry.found &&
                                canonicalPath &&
                                safeDecodePath(route.path) !==
                                    safeDecodePath(canonicalPath)
                            ) {
                                router.replace(canonicalPath)
                            }
                        },
                    })
                }

                const ALBUM_INITIAL_BATCH = 24
                const ALBUM_LOAD_STEP = 18
                const lightboxIndex = ref(null)
                const activeMorphIndex = ref(null)
                const visibleAlbumCount = ref(ALBUM_INITIAL_BATCH)
                const loadMoreSentinelRef = ref(null)
                const downloadingAll = ref(false)
                const downloadProgress = ref('')
                const downloadError = ref('')
                const showTurnstileChallenge = ref(false)
                const turnstileLoading = ref(false)
                const turnstileVerifying = ref(false)
                const turnstileError = ref('')
                const turnstileDialogRef = ref(null)
                const downloadBtnRef = ref(null)
                const turnstileContainerRef = ref(null)
                let turnstileWidgetId = null
                let activeTurnstileSiteKey = ''
                let activeTurnstileAlbumId = ''

                const visibleAlbumImages = computed(() => {
                    const all = post.value?.albumImages || []
                    return all.slice(0, visibleAlbumCount.value)
                })

                const albumColumnCount = ref(
                    typeof window !== 'undefined' && window.innerWidth >= 640
                        ? 3
                        : 2
                )

                function updateAlbumColumnCount() {
                    if (typeof window === 'undefined') return
                    const next = window.innerWidth >= 640 ? 3 : 2
                    if (albumColumnCount.value !== next) {
                        albumColumnCount.value = next
                    }
                }

                const albumMasonryColumns = computed(() => {
                    const count = albumColumnCount.value
                    const cols = Array.from({ length: count }, () => [])
                    visibleAlbumImages.value.forEach((img, idx) => {
                        cols[idx % count].push({ img, idx })
                    })
                    return cols
                })

                const hasMoreAlbumImages = computed(() => {
                    const total = post.value?.albumImages?.length || 0
                    return visibleAlbumCount.value < total
                })

                function loadMoreAlbumImages() {
                    const total = post.value?.albumImages?.length || 0
                    if (visibleAlbumCount.value >= total) return
                    const nextCount = Math.min(
                        total,
                        visibleAlbumCount.value + ALBUM_LOAD_STEP
                    )
                    runLocalViewTransition(
                        async () => {
                            visibleAlbumCount.value = nextCount
                            await nextTick()
                        },
                        () => {
                            if (isDetailActive) {
                                setupLoadMoreObserver()
                            }
                        }
                    )
                }

                const { setup: setupLoadMoreObserver } = useInfiniteScroll(
                    loadMoreSentinelRef,
                    {
                        isEnabled: () => hasMoreAlbumImages.value,
                        isLoading: () => false,
                        onLoadMore: loadMoreAlbumImages,
                    }
                )

                let isDetailActive = true
                let currentAlbumToken = 0
                let downloadAbortController = null

                function resetTurnstileChallenge({ restoreFocus = true } = {}) {
                    const wasOpen = showTurnstileChallenge.value
                    if (
                        typeof window !== 'undefined' &&
                        window.turnstile &&
                        turnstileWidgetId !== null
                    ) {
                        try {
                            window.turnstile.remove(turnstileWidgetId)
                        } catch (_) {}
                    }
                    if (
                        turnstileDialogRef.value &&
                        turnstileDialogRef.value.open
                    ) {
                        try {
                            turnstileDialogRef.value.close()
                        } catch (_) {}
                    }
                    turnstileWidgetId = null
                    activeTurnstileSiteKey = ''
                    activeTurnstileAlbumId = ''
                    showTurnstileChallenge.value = false
                    turnstileLoading.value = false
                    turnstileVerifying.value = false
                    turnstileError.value = ''
                    if (lightboxIndex.value === null) {
                        setBodyScrollLock(false)
                    }
                    if (wasOpen && restoreFocus && isDetailActive) {
                        nextTick(() => {
                            downloadBtnRef.value?.focus()
                        })
                    }
                }

                function cancelDownload() {
                    if (downloadAbortController) {
                        downloadAbortController.abort()
                        downloadAbortController = null
                    }
                    downloadingAll.value = false
                    downloadProgress.value = ''
                    resetTurnstileChallenge()
                }

                async function startAlbumDownload(downloadToken = '') {
                    const albumId = post.value?.id
                    const albumTitle = post.value?.title
                    const images = post.value?.albumImages || []
                    if (!albumId || !images.length || downloadingAll.value)
                        return

                    cancelDownload()
                    const controller = new AbortController()
                    downloadAbortController = controller
                    downloadingAll.value = true
                    downloadError.value = ''
                    downloadProgress.value = `0 / ${images.length}`
                    try {
                        const files = []
                        const tokenParam = downloadToken
                            ? `&downloadToken=${encodeURIComponent(downloadToken)}`
                            : ''
                        for (let i = 0; i < images.length; i++) {
                            if (controller.signal.aborted) return
                            downloadProgress.value = `${i + 1} / ${images.length}`
                            const res = await fetch(
                                `/api/album-photo?id=${encodeURIComponent(albumId)}&index=${i}${tokenParam}`,
                                { signal: controller.signal }
                            )
                            if (!res.ok)
                                throw new Error(
                                    `Failed to fetch photo ${i + 1}`
                                )
                            const buf = await res.arrayBuffer()
                            const num = String(i + 1).padStart(2, '0')
                            files.push({
                                name: `photo-${num}.jpg`,
                                data: new Uint8Array(buf),
                            })
                        }
                        if (controller.signal.aborted) return
                        const zipBlob = createZipBlob(files)
                        const slug = slugifyAlbumTitle(albumTitle)
                        const url = URL.createObjectURL(zipBlob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `${slug}.zip`
                        document.body.appendChild(a)
                        a.click()
                        a.remove()
                        setTimeout(() => URL.revokeObjectURL(url), 1000)
                    } catch (err) {
                        if (err && err.name === 'AbortError') return
                        console.error('Download all failed:', err)
                        downloadError.value =
                            'Could not download all photos. Please try again.'
                    } finally {
                        if (downloadAbortController === controller) {
                            downloadAbortController = null
                            downloadingAll.value = false
                            downloadProgress.value = ''
                        }
                    }
                }

                async function mountTurnstileWidget(siteKey, albumId) {
                    turnstileError.value = ''
                    turnstileLoading.value = true
                    turnstileVerifying.value = false
                    await nextTick()

                    try {
                        const turnstile = await loadTurnstileScript()
                        if (
                            !isDetailActive ||
                            !showTurnstileChallenge.value ||
                            !turnstileContainerRef.value
                        ) {
                            return
                        }
                        turnstileLoading.value = false
                        const theme =
                            document.documentElement.getAttribute(
                                'data-theme'
                            ) === 'nord'
                                ? 'light'
                                : 'dark'
                        turnstileWidgetId = turnstile.render(
                            turnstileContainerRef.value,
                            {
                                sitekey: siteKey,
                                theme,
                                callback: async (token) => {
                                    turnstileError.value = ''
                                    turnstileVerifying.value = true
                                    try {
                                        const res = await fetch(
                                            '/api/album-download-token',
                                            {
                                                method: 'POST',
                                                headers: {
                                                    'Content-Type':
                                                        'application/json',
                                                },
                                                body: JSON.stringify({
                                                    albumId,
                                                    token,
                                                }),
                                            }
                                        )
                                        const json = await res.json()
                                        if (!res.ok || !json?.downloadToken) {
                                            throw new Error(
                                                json?.error ||
                                                    'Verification failed'
                                            )
                                        }
                                        resetTurnstileChallenge({
                                            restoreFocus: true,
                                        })
                                        await startAlbumDownload(
                                            json.downloadToken
                                        )
                                    } catch (err) {
                                        console.error(
                                            'Turnstile token exchange failed:',
                                            err
                                        )
                                        turnstileVerifying.value = false
                                        turnstileError.value =
                                            'Human verification failed. Please try again.'
                                    }
                                },
                                'error-callback': () => {
                                    turnstileLoading.value = false
                                    turnstileVerifying.value = false
                                    turnstileError.value =
                                        'Human verification failed. Please try again.'
                                },
                                'expired-callback': () => {
                                    turnstileLoading.value = false
                                    turnstileVerifying.value = false
                                    turnstileError.value =
                                        'Verification expired. Please try again.'
                                },
                            }
                        )
                    } catch (err) {
                        console.error('Turnstile load error:', err)
                        turnstileLoading.value = false
                        turnstileVerifying.value = false
                        turnstileError.value =
                            'Could not load verification widget. Please try again.'
                    }
                }

                async function retryTurnstileChallenge() {
                    if (!showTurnstileChallenge.value) return
                    turnstileError.value = ''
                    if (
                        typeof window !== 'undefined' &&
                        window.turnstile &&
                        turnstileWidgetId !== null
                    ) {
                        try {
                            window.turnstile.reset(turnstileWidgetId)
                            return
                        } catch (_) {
                            try {
                                window.turnstile.remove(turnstileWidgetId)
                            } catch (_) {}
                            turnstileWidgetId = null
                        }
                    }
                    if (activeTurnstileSiteKey && activeTurnstileAlbumId) {
                        await mountTurnstileWidget(
                            activeTurnstileSiteKey,
                            activeTurnstileAlbumId
                        )
                    }
                }

                async function downloadAllPhotos() {
                    const albumId = post.value?.id
                    const images = post.value?.albumImages || []
                    if (!albumId || !images.length || downloadingAll.value)
                        return

                    const siteKey = String(
                        injectedConfig.turnstileSiteKey || ''
                    ).trim()
                    if (!siteKey) {
                        await startAlbumDownload('')
                        return
                    }

                    if (showTurnstileChallenge.value) return
                    downloadError.value = ''
                    activeTurnstileSiteKey = siteKey
                    activeTurnstileAlbumId = albumId
                    showTurnstileChallenge.value = true
                    setBodyScrollLock(true)
                    await nextTick()
                    if (
                        turnstileDialogRef.value &&
                        !turnstileDialogRef.value.open
                    ) {
                        turnstileDialogRef.value.showModal()
                    }
                    await mountTurnstileWidget(siteKey, albumId)
                }

                function setBodyScrollLock(locked) {
                    if (typeof document === 'undefined') return
                    const val = locked ? 'hidden' : ''
                    document.documentElement.style.overflow = val
                    document.body.style.overflow = val
                }

                function syncLightboxQuery(idx, { replace = false } = {}) {
                    if (!route || !router) return
                    const desired =
                        idx === null || idx === undefined ? '' : String(idx + 1)
                    const current =
                        typeof route.query?.photo === 'string'
                            ? route.query.photo
                            : ''
                    if (desired === current) return
                    const nextQuery = Object.assign({}, route.query || {})
                    if (desired) {
                        nextQuery.photo = desired
                    } else {
                        delete nextQuery.photo
                    }
                    const nav = { path: route.path, query: nextQuery }
                    if (replace) {
                        router.replace(nav)
                    } else {
                        router.push(nav)
                    }
                }

                let lightboxOpeningToken = 0
                let pendingLightboxIdx = null
                let isClosingLightbox = false

                async function openLightbox(idx, { syncRoute = true } = {}) {
                    const albumToken = currentAlbumToken
                    const images = post.value?.albumImages || []
                    const len = images.length
                    if (
                        idx < 0 ||
                        idx >= len ||
                        !isDetailActive ||
                        albumToken !== currentAlbumToken
                    )
                        return
                    if (
                        pendingLightboxIdx === idx ||
                        lightboxIndex.value === idx
                    )
                        return
                    isClosingLightbox = false
                    const openToken = ++lightboxOpeningToken
                    pendingLightboxIdx = idx

                    const targetUrl = images[idx]?.fullUrl
                    if (targetUrl && window.BlogApi?.preloadImage) {
                        await window.BlogApi.preloadImage(targetUrl, 400)
                    }
                    if (
                        !isDetailActive ||
                        albumToken !== currentAlbumToken ||
                        openToken !== lightboxOpeningToken ||
                        pendingLightboxIdx !== idx
                    ) {
                        return
                    }
                    if (!syncRoute) {
                        const rawPhoto = route.query?.photo
                        const parsed = parseInt(String(rawPhoto || ''), 10)
                        if (!Number.isFinite(parsed) || parsed - 1 !== idx) {
                            pendingLightboxIdx = null
                            return
                        }
                    }

                    activeMorphIndex.value = idx
                    await nextTick()
                    runLocalViewTransition(async () => {
                        if (
                            !isDetailActive ||
                            albumToken !== currentAlbumToken ||
                            openToken !== lightboxOpeningToken
                        )
                            return
                        if (idx >= visibleAlbumCount.value) {
                            visibleAlbumCount.value = Math.min(len, idx + 1)
                        }
                        pendingLightboxIdx = null
                        lightboxIndex.value = idx
                        setBodyScrollLock(true)
                        if (syncRoute) {
                            syncLightboxQuery(idx, { replace: false })
                        }
                        await nextTick()
                    })
                    preloadLightboxAdjacent(idx)
                }

                function closeLightbox({ syncRoute = true } = {}) {
                    lightboxOpeningToken += 1
                    pendingLightboxIdx = null
                    if (lightboxIndex.value === null || isClosingLightbox)
                        return
                    isClosingLightbox = true
                    activeMorphIndex.value = lightboxIndex.value
                    runLocalViewTransition(
                        async () => {
                            lightboxIndex.value = null
                            setBodyScrollLock(false)
                            if (syncRoute) {
                                syncLightboxQuery(null, { replace: true })
                            }
                            await nextTick()
                        },
                        () => {
                            isClosingLightbox = false
                            activeMorphIndex.value = null
                        }
                    )
                }

                function preloadLightboxAdjacent(idx) {
                    const images = post.value?.albumImages || []
                    if (!images.length || !window.BlogApi?.preloadImage) return
                    if (idx + 1 < images.length && images[idx + 1]?.fullUrl) {
                        window.BlogApi.preloadImage(
                            images[idx + 1].fullUrl,
                            1000
                        )
                    }
                    if (idx - 1 >= 0 && images[idx - 1]?.fullUrl) {
                        window.BlogApi.preloadImage(
                            images[idx - 1].fullUrl,
                            1000
                        )
                    }
                }

                function prevLightbox() {
                    if (
                        lightboxIndex.value === null ||
                        lightboxIndex.value <= 0
                    )
                        return
                    const nextIdx = lightboxIndex.value - 1
                    lightboxIndex.value = nextIdx
                    syncLightboxQuery(nextIdx, { replace: true })
                    preloadLightboxAdjacent(nextIdx)
                }

                function nextLightbox() {
                    const len = post.value?.albumImages?.length || 0
                    if (
                        !len ||
                        lightboxIndex.value === null ||
                        lightboxIndex.value >= len - 1
                    )
                        return
                    const nextIdx = lightboxIndex.value + 1
                    lightboxIndex.value = nextIdx
                    if (nextIdx >= visibleAlbumCount.value) {
                        visibleAlbumCount.value = Math.min(len, nextIdx + 1)
                    }
                    syncLightboxQuery(nextIdx, { replace: true })
                    preloadLightboxAdjacent(nextIdx)
                }

                function photoFilename(idx) {
                    return `${slugifyAlbumTitle(post.value?.title)}-${String(idx + 1).padStart(2, '0')}.jpg`
                }

                function onLightboxKeyDown(e) {
                    if (showTurnstileChallenge.value) return
                    if (lightboxIndex.value === null) return
                    if (e.key === 'Escape') {
                        e.preventDefault()
                        closeLightbox()
                    } else if (e.key === 'ArrowLeft') {
                        e.preventDefault()
                        prevLightbox()
                    } else if (e.key === 'ArrowRight') {
                        e.preventDefault()
                        nextLightbox()
                    }
                }

                onMounted(() => {
                    updateAlbumColumnCount()
                    window.addEventListener('resize', updateAlbumColumnCount)
                    window.addEventListener('keydown', onLightboxKeyDown)
                    setupLoadMoreObserver()
                })

                onBeforeUnmount(() => {
                    isDetailActive = false
                    cancelDownload()
                    window.removeEventListener('resize', updateAlbumColumnCount)
                    window.removeEventListener('keydown', onLightboxKeyDown)
                    setBodyScrollLock(false)
                })

                watch(
                    () => post.value?.id,
                    () => {
                        currentAlbumToken += 1
                        cancelDownload()
                        lightboxIndex.value = null
                        activeMorphIndex.value = null
                        downloadError.value = ''
                        setBodyScrollLock(false)
                        visibleAlbumCount.value = ALBUM_INITIAL_BATCH
                        nextTick(setupLoadMoreObserver)
                    }
                )

                watch(loadMoreSentinelRef, () => {
                    setupLoadMoreObserver()
                })

                function goBack() {
                    const nextQuery = Object.assign({}, route.query || {})
                    if (post.value?.id) {
                        nextQuery.album = post.value.id
                    }
                    router.push({ path: '/', query: nextQuery })
                }

                watch(
                    [() => route.query?.photo, () => post.value?.albumImages],
                    ([rawPhoto, images]) => {
                        if (!Array.isArray(images) || !images.length) return
                        if (rawPhoto == null || rawPhoto === '') {
                            if (lightboxIndex.value !== null) {
                                closeLightbox({ syncRoute: false })
                            }
                            return
                        }
                        const parsed = parseInt(String(rawPhoto), 10)
                        if (
                            !Number.isFinite(parsed) ||
                            parsed < 1 ||
                            parsed > images.length
                        )
                            return
                        const targetIdx = parsed - 1
                        if (lightboxIndex.value !== targetIdx) {
                            openLightbox(targetIdx, { syncRoute: false })
                        }
                    },
                    { immediate: true }
                )

                watch(
                    () => route.path,
                    () => {
                        if (
                            route.name !== 'album-detail' &&
                            route.name !== 'album-legacy' &&
                            route.name !== 'blog-detail' &&
                            route.name !== 'blog-legacy'
                        ) {
                            return
                        }
                        if (
                            route.params?.id &&
                            post.value?.id === String(route.params.id)
                        ) {
                            return
                        }
                        loadPost()
                    },
                    { immediate: true }
                )

                return {
                    siteName: injectedConfig.siteName || DEFAULT_SITE_NAME,
                    detailSizes: IMAGE_SIZES.detail,
                    loading,
                    fetchError,
                    post,
                    notFound,
                    loadPost,
                    goBack,
                    lightboxIndex,
                    activeMorphIndex,
                    openLightbox,
                    closeLightbox,
                    prevLightbox,
                    nextLightbox,
                    photoFilename,
                    visibleAlbumImages,
                    albumMasonryColumns,
                    hasMoreAlbumImages,
                    loadMoreSentinelRef,
                    loadMoreAlbumImages,
                    downloadingAll,
                    downloadProgress,
                    downloadError,
                    cancelDownload,
                    showTurnstileChallenge,
                    turnstileLoading,
                    turnstileVerifying,
                    turnstileError,
                    turnstileDialogRef,
                    downloadBtnRef,
                    turnstileContainerRef,
                    resetTurnstileChallenge,
                    retryTurnstileChallenge,
                    downloadAllPhotos,
                }
            },
            template: `
                <not-found-view v-if="notFound" :site-name="siteName" />
                <route-error-view v-else-if="fetchError" @retry="loadPost" />
                <div v-else-if="loading && !post" class="bg-base-200 py-24 flex-1 flex justify-center items-start">
                    <span class="loading loading-spinner loading-lg text-accent" role="status" aria-label="Loading post"></span>
                </div>
                <article v-else-if="post" class="hero bg-base-200 py-8 flex-1 flex flex-col items-center justify-start">
                    <div class="hero-content max-w-4xl 2xl:max-w-6xl flex flex-col w-full gap-0">
                        <adjacent-posts-nav
                            :prev-post="post.prevPost"
                            :next-post="post.nextPost"
                            :prev-label="post.prevLabel || ''"
                            :next-label="post.nextLabel || ''"
                            :is-climbing="!!post.isClimbing"
                        />

                        <img v-if="post.imageUrl" :src="post.imageUrl"
                            :srcset="post.imageSrcset || null"
                            :sizes="post.imageSrcset ? detailSizes : null"
                            class="rounded-xl shadow-lg w-full h-auto max-h-96 2xl:max-h-[30rem] object-cover m-0 mb-6 blog-image-transition"
                            :style="'--blog-image-id: blog-image-' + post.id + '; aspect-ratio: 16/9;'"
                            :alt="post.coverImageAlt || post.title" width="896" height="504" fetchpriority="high" decoding="async" />

                        <div class="w-full pt-4 pb-6 border-b border-base-content/10 flex flex-col gap-4">
                            <h1 class="w-fit mx-auto text-4xl md:text-5xl font-bold text-accent leading-tight blog-title-transition text-center mb-1"
                                :style="'--blog-title-id: blog-title-' + post.id">
                                {{ post.title }}
                            </h1>

                            <post-badge-list
                                :badges="post.badges || []"
                                :item-is-climbing="!!post.isClimbing"
                                size-class="badge-lg"
                                wrap-class="flex flex-wrap justify-center gap-2"
                                :stop-propagation="false"
                            />

                            <div class="flex justify-between items-center w-full text-sm text-base-content flex-wrap gap-4">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <button type="button" @click="goBack"
                                        class="btn btn-ghost bg-transparent hover:bg-base-content/10 border border-base-content/15 text-base-content hover:text-primary btn-sm gap-2 rounded-full transition-all duration-200 active:scale-[0.98]">
                                        <app-icon name="back" />
                                        Back
                                    </button>
                                    <button
                                        v-if="post.albumImages && post.albumImages.length"
                                        ref="downloadBtnRef"
                                        type="button"
                                        :disabled="downloadingAll"
                                        @click="downloadAllPhotos"
                                        class="btn btn-accent btn-sm gap-2 rounded-full transition-all duration-200 shadow-sm"
                                    >
                                        <span v-if="downloadingAll" class="loading loading-spinner loading-xs"></span>
                                        {{ downloadingAll ? 'Downloading ' + downloadProgress : 'Download All (' + post.albumImages.length + ')' }}
                                    </button>
                                    <button
                                        v-if="downloadingAll"
                                        type="button"
                                        @click="cancelDownload"
                                        class="btn btn-ghost btn-sm rounded-full text-base-content/75 hover:text-error"
                                    >
                                        Cancel
                                    </button>
                                </div>
                                <div class="not-prose text-right flex flex-col items-end gap-1 text-xs font-bold text-base-content/70">
                                    <div>
                                        {{ post.dateLabel }}:
                                        <time v-if="post.dateIso" :datetime="post.dateIso"><strong class="blog-date-transition inline-block" :style="'--blog-date-id: blog-date-' + post.id">{{ post.formattedDate }}</strong></time>
                                        <strong v-else class="blog-date-transition inline-block" :style="'--blog-date-id: blog-date-' + post.id">{{ post.formattedDate }}</strong>
                                    </div>
                                    <div v-if="post.formattedUpdated">
                                        Updated:
                                        <time v-if="post.updatedIso" :datetime="post.updatedIso"><strong>{{ post.formattedUpdated }}</strong></time>
                                        <strong v-else>{{ post.formattedUpdated }}</strong>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <dialog
                            v-if="showTurnstileChallenge"
                            ref="turnstileDialogRef"
                            class="modal not-prose"
                            aria-labelledby="download-modal-title"
                            aria-describedby="download-modal-desc"
                            @cancel.prevent="resetTurnstileChallenge"
                            @click.self="resetTurnstileChallenge"
                        >
                            <div class="modal-box bg-base-100 border border-base-content/15 shadow-2xl max-w-md">
                                <div class="flex items-start justify-between gap-3">
                                    <h3 id="download-modal-title" class="text-lg font-bold text-base-content m-0">
                                        Download All Photos
                                    </h3>
                                    <button
                                        type="button"
                                        @click="resetTurnstileChallenge"
                                        aria-label="Close verification modal"
                                        class="btn btn-ghost btn-xs btn-circle text-base-content/60 hover:text-base-content"
                                    >
                                        ✕
                                    </button>
                                </div>
                                <p id="download-modal-desc" class="text-sm text-base-content/75 mt-2 mb-4">
                                    Verify you are human to download all {{ post.albumImages.length }} photos as a ZIP archive.
                                </p>
                                <div class="relative flex min-h-[65px] w-full flex-col items-center justify-center my-2">
                                    <div
                                        v-if="turnstileLoading || turnstileVerifying"
                                        class="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-lg bg-base-100/90 text-xs text-base-content/75"
                                        role="status"
                                        aria-live="polite"
                                    >
                                        <span class="loading loading-spinner loading-xs"></span>
                                        {{ turnstileVerifying ? 'Verifying...' : 'Loading verification...' }}
                                    </div>
                                    <div ref="turnstileContainerRef" class="flex justify-center"></div>
                                </div>
                                <div
                                    v-if="turnstileError"
                                    role="alert"
                                    class="alert alert-error mt-3 py-2 px-3 text-xs rounded-xl flex items-center justify-between gap-2"
                                >
                                    <span>{{ turnstileError }}</span>
                                    <button
                                        type="button"
                                        @click="retryTurnstileChallenge"
                                        class="btn btn-ghost btn-xs font-semibold"
                                    >
                                        Retry
                                    </button>
                                </div>
                                <div class="modal-action mt-4">
                                    <button type="button" @click="resetTurnstileChallenge" class="btn btn-ghost btn-sm rounded-full">
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        </dialog>

                        <div v-if="downloadError" role="alert" class="alert alert-error mt-3 text-sm py-2 px-4 rounded-xl flex justify-between items-center">
                            <span>{{ downloadError }}</span>
                            <button type="button" @click="downloadError = ''" class="btn btn-ghost btn-xs">✕</button>
                        </div>

                        <prose-content :content="post.cleanContent" />

                        <section v-if="post.albumImages && post.albumImages.length" class="not-prose w-full px-4 sm:px-6 pb-8" aria-label="Album photos">
                            <div class="flex items-start gap-3">
                                <div
                                    v-for="(colItems, colIdx) in albumMasonryColumns"
                                    :key="colIdx"
                                    class="flex flex-1 min-w-0 flex-col gap-3"
                                >
                                    <div
                                        v-for="{ img, idx } in colItems"
                                        :key="img.thumbUrl || idx"
                                        v-memo="[img.thumbUrl, activeMorphIndex === idx && lightboxIndex === null]"
                                        class="group relative overflow-hidden rounded-xl bg-base-300 shadow-sm"
                                    >
                                        <button
                                            type="button"
                                            @click="openLightbox(idx)"
                                            :aria-label="'View photo ' + (idx + 1)"
                                            class="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                        >
                                            <img
                                                :src="img.thumbUrl"
                                                :alt="post.title + ' photo ' + (idx + 1)"
                                                referrerpolicy="no-referrer"
                                                loading="lazy"
                                                decoding="async"
                                                :style="activeMorphIndex === idx && lightboxIndex === null ? { viewTransitionName: 'lightbox-photo' } : (!post.imageUrl && idx === 0 ? { '--blog-image-id': 'blog-image-' + post.id } : null)"
                                                :class="['block w-full h-auto transition-transform duration-300 group-hover:scale-[1.03]', { 'blog-image-transition': !post.imageUrl && idx === 0 }]"
                                            />
                                        </button>
                                        <a
                                            :href="'/api/album-photo?id=' + encodeURIComponent(post.id) + '&index=' + idx"
                                            :download="photoFilename(idx)"
                                            @click.stop
                                            title="Download photo"
                                            aria-label="Download photo"
                                            class="btn btn-circle btn-xs absolute bottom-2 right-2 border-white/20 bg-black/60 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 hover:bg-black"
                                        >
                                            ↓
                                        </a>
                                    </div>
                                </div>
                            </div>
                            <div
                                v-if="hasMoreAlbumImages"
                                ref="loadMoreSentinelRef"
                                class="mt-6 flex items-center justify-center gap-2 py-4 text-xs text-base-content/60"
                            >
                                <span class="loading loading-spinner loading-xs" aria-hidden="true"></span>
                                <span>Loading more photos ({{ visibleAlbumImages.length }} / {{ post.albumImages.length }})</span>
                            </div>
                        </section>

                        <teleport to="body">
                            <div
                                v-if="lightboxIndex !== null && post.albumImages && post.albumImages[lightboxIndex]"
                                role="dialog"
                                aria-modal="true"
                                :aria-label="post.title + ' photo viewer'"
                                style="view-transition-name: lightbox-overlay;"
                                class="not-prose fixed inset-0 z-[100] flex h-screen w-screen items-center justify-center bg-black"
                                @click.self="closeLightbox"
                            >
                                <button
                                    type="button"
                                    @click="closeLightbox"
                                    aria-label="Back to album"
                                    class="btn btn-sm gap-1.5 rounded-full absolute top-4 left-4 z-20 border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black"
                                >
                                    <app-icon name="back" />
                                    Back
                                </button>
                                <div class="pointer-events-none absolute top-4 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium tracking-wider text-white/90 backdrop-blur-md">
                                    {{ lightboxIndex + 1 }} / {{ post.albumImages.length }}
                                </div>
                                <div class="absolute top-4 right-4 z-20 flex items-center gap-2">
                                    <a
                                        :href="'/api/album-photo?id=' + encodeURIComponent(post.id) + '&index=' + lightboxIndex"
                                        :download="photoFilename(lightboxIndex)"
                                        class="btn btn-sm rounded-full border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black"
                                    >
                                        Download
                                    </a>
                                    <button
                                        type="button"
                                        @click="closeLightbox"
                                        aria-label="Close photo"
                                        title="Close (Esc)"
                                        class="btn btn-circle btn-sm border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black"
                                    >
                                        <app-icon name="close" icon-class="h-4 w-4" />
                                    </button>
                                </div>
                                <button
                                    v-if="lightboxIndex > 0"
                                    type="button"
                                    @click="prevLightbox"
                                    aria-label="Previous photo"
                                    class="btn btn-circle btn-md glass-nav-btn absolute left-4 top-1/2 z-20 -translate-y-1/2"
                                >
                                    <app-icon name="chevron-left" icon-class="h-5 w-5" />
                                </button>
                                <img
                                    :src="post.albumImages[lightboxIndex].fullUrl"
                                    :alt="post.title + ' photo ' + (lightboxIndex + 1)"
                                    referrerpolicy="no-referrer"
                                    style="view-transition-name: lightbox-photo;"
                                    class="max-h-full max-w-full w-auto h-auto object-contain select-none"
                                />
                                <button
                                    v-if="lightboxIndex < post.albumImages.length - 1"
                                    type="button"
                                    @click="nextLightbox"
                                    aria-label="Next photo"
                                    class="btn btn-circle btn-md glass-nav-btn absolute right-4 top-1/2 z-20 -translate-y-1/2"
                                >
                                    <app-icon name="chevron-right" icon-class="h-5 w-5" />
                                </button>
                            </div>
                        </teleport>
                    </div>
                </article>
            `,
        }

        const siteTitle = appConfig.siteName || DEFAULT_SITE_NAME
        const staticRoutes = (appConfig.staticPages || []).map(
            ({ path, name, heading, sections }) => ({
                path,
                name,
                component: StaticPageView,
                meta: { title: `${heading} | ${siteTitle}` },
                props: {
                    heading,
                    sections,
                    siteName: siteTitle,
                    onEnter: () => consumeInitialPayload('static-page'),
                },
            })
        )

        const routes = [
            {
                path: '/',
                name: 'home',
                component: LensGalleryView,
                props: { onEnter: () => consumeInitialPayload('lens-gallery') },
            },
            {
                path: '/albums',
                redirect: (to) => ({ path: '/', query: to.query }),
            },
            {
                path: '/albums/:title/:id',
                name: 'album-detail',
                component: BlogDetailView,
            },
            {
                path: '/albums/:title',
                name: 'album-legacy',
                component: BlogDetailView,
            },
            {
                path: '/blog',
                redirect: (to) => ({ path: '/', query: to.query }),
            },
            {
                path: '/blog/posts',
                redirect: (to) => ({ path: '/', query: to.query }),
            },
            {
                path: '/blog/posts/:title/:id',
                name: 'blog-detail',
                component: BlogDetailView,
            },
            {
                path: '/blog/posts/:title',
                name: 'blog-legacy',
                component: BlogDetailView,
            },
            ...staticRoutes,
            {
                path: '/pagenotfound',
                name: 'pagenotfound',
                component: NotFoundView,
                meta: { title: `404 - Page Not Found | ${siteTitle}` },
                props: {
                    siteName: siteTitle,
                    onEnter: () => consumeInitialPayload('not-found'),
                },
            },
            {
                path: '/:pathMatch(.*)*',
                name: 'not-found',
                component: NotFoundView,
                meta: { title: `404 - Page Not Found | ${siteTitle}` },
                props: {
                    siteName: siteTitle,
                    onEnter: () => consumeInitialPayload('not-found'),
                },
            },
        ]

        let pendingViewUpdateResolve = null
        let pendingFallbackTimer = null
        let navSeq = 0
        let activeNavController = null

        function resolvePendingViewUpdate() {
            if (pendingFallbackTimer) {
                clearTimeout(pendingFallbackTimer)
                pendingFallbackTimer = null
            }
            if (pendingViewUpdateResolve) {
                const fn = pendingViewUpdateResolve
                pendingViewUpdateResolve = null
                fn()
            }
        }

        const router = createRouter({
            history: createWebHistory(),
            routes,
            scrollBehavior(to, from, savedPosition) {
                if (
                    (to.name === 'home' && from.name === 'home') ||
                    (to.path === from.path && to.name === from.name && !to.hash)
                ) {
                    nextTick(resolvePendingViewUpdate)
                    return false
                }
                let target = { top: 0, behavior: 'instant' }
                if (savedPosition)
                    target = Object.assign({}, savedPosition, {
                        behavior: 'instant',
                    })
                else if (to.hash) target = { el: to.hash, behavior: 'smooth' }
                nextTick(resolvePendingViewUpdate)
                return target
            },
        })
        window.__blogRouter = router

        const drawerOpen = ref(false)
        const currentTheme = ref(
            document.documentElement.getAttribute('data-theme') === 'nord'
                ? 'nord'
                : 'dark'
        )

        router.beforeResolve(async (to, from) => {
            if (from === VueRouter.START_LOCATION) {
                seedCacheFromInitial(to)
                return true
            }

            if (
                to.path === from.path &&
                to.name === from.name &&
                to.name !== 'home'
            ) {
                return true
            }

            const seq = ++navSeq
            if (activeNavController) {
                activeNavController.abort()
            }
            const controller = new AbortController()
            activeNavController = controller

            try {
                const redirectTarget = await prefetchTargetRoute(
                    to,
                    from,
                    controller.signal
                )
                if (seq !== navSeq || controller.signal.aborted) {
                    return false
                }
                if (redirectTarget) {
                    return redirectTarget
                }
            } catch (err) {
                if (err && err.name === 'AbortError') return false
                console.error('Error preparing route:', err)
            } finally {
                if (activeNavController === controller) {
                    activeNavController = null
                }
            }

            if (seq !== navSeq) return false

            const samePageHashOnly =
                to.path === from.path &&
                JSON.stringify(to.query) === JSON.stringify(from.query) &&
                to.hash !== from.hash

            const sameHomeSearch = to.name === 'home' && from.name === 'home'

            if (
                samePageHashOnly ||
                sameHomeSearch ||
                prefersReducedMotion() ||
                typeof document.startViewTransition !== 'function'
            ) {
                return true
            }

            resolvePendingViewUpdate()

            await new Promise((allowCommit) => {
                let committed = false
                const commitOnce = () => {
                    if (!committed) {
                        committed = true
                        allowCommit()
                    }
                }
                const startTimer = setTimeout(commitOnce, 200)

                try {
                    const transition = document.startViewTransition(() => {
                        clearTimeout(startTimer)
                        const updateDone = new Promise((resolve) => {
                            pendingViewUpdateResolve = resolve
                            pendingFallbackTimer = setTimeout(
                                resolvePendingViewUpdate,
                                600
                            )
                        })
                        commitOnce()
                        return updateDone
                    })
                    if (transition && transition.finished) {
                        transition.finished.catch(() => {})
                    }
                } catch (_) {
                    clearTimeout(startTimer)
                    commitOnce()
                }
            })

            return true
        })

        router.onError(() => {
            resolvePendingViewUpdate()
        })

        router.afterEach((to, from, failure) => {
            drawerOpen.value = false
            if (failure) {
                resolvePendingViewUpdate()
                return
            }
            if (to.meta && to.meta.title) {
                const isNotFoundRoute =
                    to.name === 'pagenotfound' || to.name === 'not-found'
                updateHeadMeta({
                    title: to.meta.title,
                    url: `${window.location.origin}${to.path}`,
                    robots: isNotFoundRoute
                        ? 'noindex, nofollow'
                        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
                })
            } else if (to.name === 'home') {
                updateHeadMeta({
                    title: siteTitle,
                    url: `${window.location.origin}/`,
                    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
                })
            }
            if (
                from !== VueRouter.START_LOCATION &&
                typeof window.gtag === 'function'
            ) {
                nextTick(() => {
                    window.gtag('event', 'page_view', {
                        page_path: to.fullPath,
                        page_title: document.title,
                        page_location: window.location.href,
                    })
                })
            }
        })

        const syncThemeState = (evt) => {
            if (evt && typeof evt.detail === 'string') {
                currentTheme.value = evt.detail === 'nord' ? 'nord' : 'dark'
                return
            }
            currentTheme.value =
                document.documentElement.getAttribute('data-theme') === 'nord'
                    ? 'nord'
                    : 'dark'
        }
        window.addEventListener('pageshow', syncThemeState)
        window.addEventListener('theme-change', syncThemeState)

        const app = createApp({
            components: { SiteNavbar, SiteSidebar, SiteFooter },
            setup() {
                function onToggleTheme() {
                    if (typeof window.toggleTheme === 'function') {
                        window.toggleTheme()
                    }
                    syncThemeState()
                }

                return {
                    navigation: appConfig.navigation || [],
                    socials: appConfig.socials || [],
                    navbarTitle:
                        appConfig.navbarTitle || "Through Frank's Frame",
                    navbarSubtitle:
                        appConfig.navbarSubtitle || 'Visual Stories',
                    footerText: appConfig.footerText || '',
                    currentYear:
                        appConfig.currentYear || new Date().getFullYear(),
                    drawerOpen,
                    currentTheme,
                    onToggleTheme,
                    isFooterHiddenRoute,
                }
            },
            template: `
                <a href="#main-content" class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-4 focus:left-4 focus:p-4 focus:bg-primary focus:text-primary-content focus:rounded-md focus:shadow-lg">Skip to main content</a>
                <div class="drawer flex-1">
                    <input id="my-drawer-3" v-model="drawerOpen" type="checkbox" class="drawer-toggle" aria-label="Toggle navigation drawer" />
                    <div class="drawer-content flex min-h-full flex-col">
                        <site-navbar :navigation="navigation" :socials="socials" :navbar-title="navbarTitle" :navbar-subtitle="navbarSubtitle" :current-theme="currentTheme" :drawer-open="drawerOpen" @toggle-theme="onToggleTheme" />
                        <main id="main-content" tabindex="-1" class="prose max-w-none flex-1 flex flex-col lg:pt-16" :class="{ 'pb-16 lg:pb-0 min-h-0 overflow-hidden': isFooterHiddenRoute($route.name) }">
                            <router-view :key="$route.name || $route.path"></router-view>
                        </main>
                    </div>
                    <site-sidebar :navigation="navigation" :socials="socials" @close="drawerOpen = false" />
                </div>
                <site-footer v-if="!isFooterHiddenRoute($route.name)" :socials="socials" :current-year="currentYear" :footer-text="footerText" />
            `,
        })

        app.config.errorHandler = (err, _instance, info) => {
            console.error('Vue runtime error:', info, err)
        }
        app.provide('appConfig', appConfig)
        app.use(router)
        router.isReady().then(() => {
            app.mount(mountEl)
        })
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initApp)
    } else {
        initApp()
    }
})()
