;(function () {
    'use strict'

    function initApp() {
        if (
            typeof Vue === 'undefined' ||
            typeof VueRouter === 'undefined' ||
            !window.AlbumComponents ||
            !window.AlbumApi ||
            !window.AlbumComposables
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
            createAlbumClient,
            runLocalViewTransition,
        } = window.AlbumApi

        const { createZipBlob } = window.AlbumZip

        const { useRouteLoader, useInfiniteScroll } = window.AlbumComposables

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
            DiariesView,
            DiaryDetailView,
            LensGalleryView,
        } = window.AlbumComponents

        const initialPayload = readJsonScript('initial-route-data', null)
        const appConfig = readJsonScript('app-config-data', {
            siteName: DEFAULT_SITE_NAME,
            currentYear: new Date().getFullYear(),
            navigation: [],
            socials: [],
            footerLinks: [],
            staticPages: [],
        })

        const albumClient = createAlbumClient(initialPayload)
        const {
            consumeInitialPayload,
            seedCacheFromInitial,
            consumeResolvedPayload,
            fetchSinglePostPayload,
            prefetchTargetRoute,
        } = albumClient

        const {
            createApp,
            ref,
            reactive,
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

        const AlbumDetailView = {
            name: 'AlbumDetailView',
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
                const lightboxImgLoading = ref(false)
                const lightboxRetryCount = ref(0)
                const lightboxImgRef = ref(null)
                const coverImgLoaded = ref(false)
                const loadedAlbumImages = reactive({})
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

                function parseDownloadFilename(res, index) {
                    const disposition =
                        res.headers?.get?.('content-disposition') || ''
                    const utf8Match = disposition.match(
                        /filename\*=(?:UTF-8''|utf-8'')([^;\r\n]+)/i
                    )
                    if (utf8Match) {
                        try {
                            const decoded = decodeURIComponent(
                                utf8Match[1].trim().replace(/^["']|["']$/g, '')
                            )
                            const clean = decoded
                                .split(/[\\/]/)
                                .pop()
                                ?.replace(/[\x00-\x1f\x7f"]/g, '')
                                .trim()
                            if (clean) return clean
                        } catch (_) {}
                    }
                    const plainMatch = disposition.match(
                        /filename="?([^";\r\n]+)"?/i
                    )
                    if (plainMatch) {
                        const clean = plainMatch[1]
                            .split(/[\\/]/)
                            .pop()
                            ?.replace(/[\x00-\x1f\x7f"]/g, '')
                            .trim()
                        if (clean) return clean
                    }
                    const ct = (
                        res.headers?.get?.('content-type') || ''
                    ).toLowerCase()
                    const ext = ct.includes('png')
                        ? 'png'
                        : ct.includes('webp')
                          ? 'webp'
                          : ct.includes('gif')
                            ? 'gif'
                            : ct.includes('heic')
                              ? 'heic'
                              : ct.includes('avif')
                                ? 'avif'
                                : 'jpg'
                    return `photo-${String(index + 1).padStart(2, '0')}.${ext}`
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
                        const usedNames = new Set()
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
                            let fileName = parseDownloadFilename(res, i)
                            if (usedNames.has(fileName)) {
                                const dotIdx = fileName.lastIndexOf('.')
                                const base =
                                    dotIdx > 0
                                        ? fileName.slice(0, dotIdx)
                                        : fileName
                                const ext =
                                    dotIdx > 0 ? fileName.slice(dotIdx) : ''
                                let counter = 2
                                while (
                                    usedNames.has(`${base} (${counter})${ext}`)
                                ) {
                                    counter++
                                }
                                fileName = `${base} (${counter})${ext}`
                            }
                            usedNames.add(fileName)
                            files.push({
                                name: fileName,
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
                    if (targetUrl && window.AlbumApi?.preloadImage) {
                        await window.AlbumApi.preloadImage(targetUrl, 400)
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
                    if (!images.length || !window.AlbumApi?.preloadImage) return
                    if (idx + 1 < images.length && images[idx + 1]?.fullUrl) {
                        window.AlbumApi.preloadImage(
                            images[idx + 1].fullUrl,
                            1000
                        )
                    }
                    if (idx - 1 >= 0 && images[idx - 1]?.fullUrl) {
                        window.AlbumApi.preloadImage(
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

                let lightboxRetryTimer = null

                function clearLightboxRetryTimer() {
                    if (lightboxRetryTimer) {
                        clearTimeout(lightboxRetryTimer)
                        lightboxRetryTimer = null
                    }
                }

                function onLightboxImgLoad() {
                    clearLightboxRetryTimer()
                    lightboxImgLoading.value = false
                }

                function onLightboxImgError() {
                    clearLightboxRetryTimer()
                    if (!isDetailActive || lightboxIndex.value === null) return
                    lightboxImgLoading.value = true
                    const delay = Math.min(
                        4000,
                        Math.round(
                            500 * Math.pow(1.5, lightboxRetryCount.value)
                        )
                    )
                    lightboxRetryTimer = setTimeout(() => {
                        lightboxRetryTimer = null
                        if (!isDetailActive || lightboxIndex.value === null)
                            return
                        lightboxRetryCount.value += 1
                    }, delay)
                }

                watch(lightboxIndex, (idx) => {
                    clearLightboxRetryTimer()
                    lightboxRetryCount.value = 0
                    if (idx === null) {
                        lightboxImgLoading.value = false
                        return
                    }
                    lightboxImgLoading.value = true
                    nextTick(() => {
                        const el = lightboxImgRef.value
                        if (el && el.complete && el.naturalWidth > 0) {
                            lightboxImgLoading.value = false
                        }
                    })
                })

                let lbTouchStartX = null
                let lbTouchStartY = null

                function onLightboxTouchStart(e) {
                    if (!e.touches || e.touches.length !== 1) return
                    lbTouchStartX = e.touches[0].clientX
                    lbTouchStartY = e.touches[0].clientY
                }

                function onLightboxTouchEnd(e) {
                    if (
                        lbTouchStartX === null ||
                        !e.changedTouches ||
                        !e.changedTouches.length
                    )
                        return
                    const dx = e.changedTouches[0].clientX - lbTouchStartX
                    const dy = e.changedTouches[0].clientY - lbTouchStartY
                    lbTouchStartX = null
                    lbTouchStartY = null
                    if (
                        Math.abs(dx) > 48 &&
                        Math.abs(dx) > Math.abs(dy) * 1.3
                    ) {
                        if (dx < 0) nextLightbox()
                        else prevLightbox()
                    }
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
                    clearLightboxRetryTimer()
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
                        coverImgLoaded.value = false
                        Object.keys(loadedAlbumImages).forEach(
                            (k) => delete loadedAlbumImages[k]
                        )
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
                            route.name !== 'album-legacy'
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
                    lightboxImgLoading,
                    lightboxRetryCount,
                    lightboxImgRef,
                    coverImgLoaded,
                    loadedAlbumImages,
                    onLightboxImgLoad,
                    onLightboxImgError,
                    activeMorphIndex,
                    openLightbox,
                    closeLightbox,
                    prevLightbox,
                    nextLightbox,
                    onLightboxTouchStart,
                    onLightboxTouchEnd,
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
                <div v-else-if="loading && !post" class="bg-base-200 py-8 sm:py-10 px-4 sm:px-6 flex-1 flex flex-col items-center justify-start" role="status" aria-label="Loading album">
                    <div class="max-w-4xl 2xl:max-w-6xl flex flex-col w-full gap-6 animate-pulse">
                        <div class="flex items-center justify-between gap-2">
                            <div class="h-8 w-36 rounded-full bg-base-300/80"></div>
                            <div class="h-8 w-36 rounded-full bg-base-300/80"></div>
                        </div>
                        <div class="w-full aspect-video max-h-96 2xl:max-h-[30rem] rounded-2xl bg-base-300/80"></div>
                        <div class="flex flex-col items-center gap-3 pb-6 border-b border-base-content/10">
                            <div class="h-10 w-64 sm:w-80 rounded-xl bg-base-300/80"></div>
                            <div class="flex gap-2">
                                <div class="h-7 w-20 rounded-full bg-base-300/70"></div>
                                <div class="h-7 w-24 rounded-full bg-base-300/70"></div>
                                <div class="h-7 w-16 rounded-full bg-base-300/70"></div>
                            </div>
                            <div class="flex justify-between items-center w-full mt-2">
                                <div class="flex gap-2">
                                    <div class="h-8 w-20 rounded-full bg-base-300/70"></div>
                                    <div class="h-8 w-32 rounded-full bg-base-300/70"></div>
                                </div>
                                <div class="h-4 w-28 rounded bg-base-300/70"></div>
                            </div>
                        </div>
                        <div class="space-y-2.5 px-4 sm:px-8">
                            <div class="h-4 w-full rounded bg-base-300/70"></div>
                            <div class="h-4 w-5/6 rounded bg-base-300/70"></div>
                            <div class="h-4 w-2/3 rounded bg-base-300/70"></div>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            <div v-for="n in 6" :key="n" class="aspect-[3/4] rounded-xl bg-base-300/80"></div>
                        </div>
                    </div>
                </div>
                <article v-else-if="post" class="bg-base-200 py-8 sm:py-10 px-4 sm:px-6 flex-1 flex flex-col items-center justify-start">
                    <div class="max-w-4xl 2xl:max-w-6xl flex flex-col w-full gap-0">
                        <adjacent-posts-nav
                            :prev-post="post.prevPost"
                            :next-post="post.nextPost"
                            :prev-label="post.prevLabel || ''"
                            :next-label="post.nextLabel || ''"
                            :is-climbing="!!post.isClimbing"
                        />

                        <div v-if="post.imageUrl" class="relative w-full mb-6 rounded-2xl overflow-hidden bg-base-300/70 shadow-lg ring-1 ring-base-content/10" style="aspect-ratio: 16/9;">
                            <div v-if="!coverImgLoaded" class="skeleton absolute inset-0 rounded-2xl pointer-events-none"></div>
                            <img :src="post.imageUrl"
                                :srcset="post.imageSrcset || null"
                                :sizes="post.imageSrcset ? detailSizes : null"
                                @load="coverImgLoaded = true"
                                @error="coverImgLoaded = true"
                                class="relative w-full h-full max-h-96 2xl:max-h-[30rem] object-cover m-0 album-image-transition"
                                :style="'--album-image-id: album-image-' + post.id + '; aspect-ratio: 16/9;'"
                                :alt="post.coverImageAlt || post.title" width="896" height="504" fetchpriority="high" decoding="async" />
                        </div>

                        <div class="w-full pt-4 pb-6 border-b border-base-content/10 flex flex-col gap-4">
                            <h1 class="w-fit mx-auto text-4xl md:text-5xl font-bold text-accent leading-tight album-title-transition text-center mb-1"
                                :style="'--album-title-id: album-title-' + post.id">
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
                                        class="btn btn-accent btn-sm gap-2 rounded-full transition-all duration-200 shadow-sm tabular-nums"
                                    >
                                        <span v-if="downloadingAll" class="loading loading-spinner loading-xs"></span>
                                        <app-icon v-else name="download" icon-class="h-3.5 w-3.5" />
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
                                <div class="not-prose text-right flex flex-col items-end gap-1 text-xs font-medium text-base-content/65 tabular-nums">
                                    <div>
                                        {{ post.dateLabel }}:
                                        <time v-if="post.dateIso" :datetime="post.dateIso"><strong class="album-date-transition inline-block" :style="'--album-date-id: album-date-' + post.id">{{ post.formattedDate }}</strong></time>
                                        <strong v-else class="album-date-transition inline-block" :style="'--album-date-id: album-date-' + post.id">{{ post.formattedDate }}</strong>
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

                        <section v-if="post.albumImages && post.albumImages.length" class="not-prose w-full pb-8" aria-label="Album photos">
                            <div class="flex items-start gap-3">
                                <div
                                    v-for="(colItems, colIdx) in albumMasonryColumns"
                                    :key="colIdx"
                                    class="flex flex-1 min-w-0 flex-col gap-3"
                                >
                                    <div
                                        v-for="{ img, idx } in colItems"
                                        :key="img.thumbUrl || idx"
                                        v-memo="[img.thumbUrl, !!loadedAlbumImages[idx], activeMorphIndex === idx && lightboxIndex === null]"
                                        class="group relative overflow-hidden rounded-xl bg-base-300/70 ring-1 ring-base-content/5 shadow-sm hover:shadow-md transition-shadow duration-200"
                                        :class="{ 'min-h-[10rem]': !loadedAlbumImages[idx] }"
                                    >
                                        <div
                                            v-if="!loadedAlbumImages[idx]"
                                            class="skeleton absolute inset-0 rounded-xl pointer-events-none"
                                        ></div>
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
                                                @load="loadedAlbumImages[idx] = true"
                                                @error="loadedAlbumImages[idx] = true"
                                                :style="activeMorphIndex === idx && lightboxIndex === null ? { viewTransitionName: 'lightbox-photo' } : (!post.imageUrl && idx === 0 ? { '--album-image-id': 'album-image-' + post.id } : null)"
                                                :class="['relative block w-full h-auto transition-transform duration-300 group-hover:scale-[1.03]', { 'album-image-transition': !post.imageUrl && idx === 0 }]"
                                            />
                                        </button>
                                        <a
                                            :href="'/api/album-photo?id=' + encodeURIComponent(post.id) + '&index=' + idx"
                                            download
                                            @click.stop
                                            title="Download photo"
                                            aria-label="Download photo"
                                            class="btn btn-circle btn-xs absolute bottom-2 right-2 border-white/20 bg-black/60 text-white backdrop-blur-sm opacity-90 sm:opacity-0 transition-opacity duration-200 sm:group-hover:opacity-100 hover:bg-black"
                                        >
                                            <app-icon name="download" icon-class="h-3.5 w-3.5" />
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
                                class="not-prose fixed inset-0 z-[100] flex h-screen w-screen items-center justify-center bg-black/95"
                                @click.self="closeLightbox"
                                @touchstart.passive="onLightboxTouchStart"
                                @touchend.passive="onLightboxTouchEnd"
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
                                <div class="pointer-events-none absolute top-4 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs font-medium tracking-wider text-white/90 backdrop-blur-md tabular-nums">
                                    {{ lightboxIndex + 1 }} / {{ post.albumImages.length }}
                                </div>
                                <div class="absolute top-4 right-4 z-20 flex items-center gap-2">
                                    <a
                                        :href="'/api/album-photo?id=' + encodeURIComponent(post.id) + '&index=' + lightboxIndex"
                                        download
                                        class="btn btn-sm gap-1.5 rounded-full border-white/20 bg-black/70 text-white backdrop-blur-md hover:bg-black"
                                    >
                                        <app-icon name="download" icon-class="h-3.5 w-3.5" />
                                        <span class="hidden sm:inline">Download</span>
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
                                <div
                                    v-if="lightboxImgLoading"
                                    class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6"
                                    role="status"
                                    aria-label="Loading photo"
                                >
                                    <div class="flex w-full max-w-2xl aspect-[3/2] items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10 animate-pulse">
                                        <span class="loading loading-spinner loading-md text-white/75"></span>
                                    </div>
                                </div>
                                <img
                                    v-show="!lightboxImgLoading"
                                    ref="lightboxImgRef"
                                    :key="lightboxIndex + '-' + lightboxRetryCount"
                                    :src="post.albumImages[lightboxIndex].fullUrl"
                                    :alt="post.title + ' photo ' + (lightboxIndex + 1)"
                                    referrerpolicy="no-referrer"
                                    @load="onLightboxImgLoad"
                                    @error="onLightboxImgError"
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
            ({
                path,
                name,
                heading,
                content,
                coverImageUrl,
                coverImageAlt,
                sections,
            }) => ({
                path,
                name,
                component: StaticPageView,
                meta: { title: `${heading} | ${siteTitle}` },
                props: {
                    isAbout: name === 'about',
                    heading,
                    content: content || '',
                    coverImageUrl: coverImageUrl || '',
                    coverImageAlt: coverImageAlt || '',
                    sections,
                    siteName: siteTitle,
                    onEnter: () => consumeInitialPayload('static-page'),
                },
            })
        )

        const GoogleSyncView = {
            name: 'GoogleSyncView',
            setup() {
                const route = useRoute()
                const superuserToken = ref('')
                const authEmail = ref('')
                const authPassword = ref('')
                const authLoading = ref(false)
                const authError = ref('')

                const statusLoading = ref(false)
                const hasClientId = ref(false)
                const hasClientSecret = ref(false)
                const hasRefreshToken = ref(false)
                const clientIdPreview = ref('')
                const clientIdInput = ref('')
                const clientSecretInput = ref('')
                const syncUrlsInput = ref('')
                const syncEnabled = ref(true)
                const scopeMode = ref('readonly')

                const actionLoading = ref(false)
                const syncLoading = ref(false)
                const feedback = ref('')
                const feedbackType = ref('info')
                const syncSummary = ref(null)
                const copiedRedirect = ref(false)

                const redirectUri = computed(() =>
                    typeof window !== 'undefined'
                        ? `${window.location.origin}/api/google-oauth/callback`
                        : '/api/google-oauth/callback'
                )

                function readStoredToken() {
                    if (typeof window === 'undefined') return ''
                    const sessionTok =
                        sessionStorage.getItem('pb_sync_superuser_token') || ''
                    if (sessionTok) return sessionTok
                    try {
                        const raw = localStorage.getItem(
                            '__pb_superuser_auth__'
                        )
                        if (raw) {
                            const parsed = JSON.parse(raw)
                            if (parsed?.token) return String(parsed.token)
                        }
                    } catch (_) {}
                    return ''
                }

                function setFeedback(msg, type = 'info') {
                    feedback.value = msg
                    feedbackType.value = type
                }

                async function loadStatus() {
                    if (!superuserToken.value) return
                    statusLoading.value = true
                    try {
                        const res = await fetch('/api/google-oauth/status', {
                            headers: {
                                Authorization: superuserToken.value,
                            },
                        })
                        if (res.status === 401 || res.status === 403) {
                            superuserToken.value = ''
                            sessionStorage.removeItem('pb_sync_superuser_token')
                            return
                        }
                        const json = await res.json()
                        if (res.ok && json?.ok) {
                            hasClientId.value = !!json.hasClientId
                            hasClientSecret.value = !!json.hasClientSecret
                            hasRefreshToken.value = !!json.hasRefreshToken
                            clientIdPreview.value = json.clientIdPreview || ''
                            syncUrlsInput.value = json.syncUrls || ''
                            syncEnabled.value = json.syncEnabled !== false
                        }
                    } catch (err) {
                        setFeedback('Could not load sync status.', 'error')
                    } finally {
                        statusLoading.value = false
                    }
                }

                async function loginSuperuser() {
                    authError.value = ''
                    authLoading.value = true
                    try {
                        const res = await fetch(
                            '/api/collections/_superusers/auth-with-password',
                            {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({
                                    identity: authEmail.value.trim(),
                                    password: authPassword.value,
                                }),
                            }
                        )
                        const json = await res.json()
                        if (!res.ok || !json?.token) {
                            throw new Error(
                                json?.message || 'Invalid superuser credentials'
                            )
                        }
                        superuserToken.value = json.token
                        sessionStorage.setItem(
                            'pb_sync_superuser_token',
                            json.token
                        )
                        authPassword.value = ''
                        await loadStatus()
                    } catch (err) {
                        authError.value =
                            err?.message || 'Authentication failed'
                    } finally {
                        authLoading.value = false
                    }
                }

                function signOut() {
                    superuserToken.value = ''
                    sessionStorage.removeItem('pb_sync_superuser_token')
                    setFeedback('')
                    syncSummary.value = null
                }

                async function saveConfig() {
                    actionLoading.value = true
                    setFeedback('')
                    try {
                        const res = await fetch('/api/google-oauth/config', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                Authorization: superuserToken.value,
                            },
                            body: JSON.stringify({
                                clientId: clientIdInput.value,
                                clientSecret: clientSecretInput.value,
                                syncUrls: syncUrlsInput.value,
                                syncEnabled: syncEnabled.value,
                            }),
                        })
                        const json = await res.json()
                        if (!res.ok) {
                            throw new Error(json?.error || 'Save failed')
                        }
                        clientIdInput.value = ''
                        clientSecretInput.value = ''
                        await loadStatus()
                        setFeedback('Sync settings saved.', 'success')
                    } catch (err) {
                        setFeedback(
                            err?.message || 'Failed to save settings.',
                            'error'
                        )
                    } finally {
                        actionLoading.value = false
                    }
                }

                async function connectGoogle() {
                    actionLoading.value = true
                    setFeedback('')
                    try {
                        if (
                            clientIdInput.value.trim() ||
                            clientSecretInput.value.trim()
                        ) {
                            await saveConfig()
                        }
                        const res = await fetch('/api/google-oauth/start', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                Authorization: superuserToken.value,
                            },
                            body: JSON.stringify({
                                scopeMode: scopeMode.value,
                            }),
                        })
                        const json = await res.json()
                        if (!res.ok || !json?.authUrl) {
                            throw new Error(
                                json?.error || 'Failed to start Google OAuth'
                            )
                        }
                        window.location.assign(json.authUrl)
                    } catch (err) {
                        setFeedback(
                            err?.message || 'Could not start Google OAuth.',
                            'error'
                        )
                        actionLoading.value = false
                    }
                }

                async function disconnectGoogle() {
                    actionLoading.value = true
                    setFeedback('')
                    try {
                        const res = await fetch(
                            '/api/google-oauth/disconnect',
                            {
                                method: 'POST',
                                headers: {
                                    Authorization: superuserToken.value,
                                },
                            }
                        )
                        if (!res.ok) throw new Error('Disconnect failed')
                        await loadStatus()
                        setFeedback('Google account disconnected.', 'info')
                    } catch (err) {
                        setFeedback('Failed to disconnect.', 'error')
                    } finally {
                        actionLoading.value = false
                    }
                }

                async function runSyncNow() {
                    syncLoading.value = true
                    syncSummary.value = null
                    setFeedback('')
                    try {
                        const res = await fetch('/api/sync-albums', {
                            method: 'POST',
                            headers: {
                                Authorization: superuserToken.value,
                            },
                        })
                        const json = await res.json()
                        if (!res.ok) {
                            throw new Error(json?.error || 'Sync failed')
                        }
                        syncSummary.value = json
                        setFeedback(
                            `Sync complete: ${json.created || 0} created, ${json.refreshed || 0} refreshed.`,
                            json.errors?.length ? 'warning' : 'success'
                        )
                    } catch (err) {
                        setFeedback(
                            err?.message || 'Album sync failed.',
                            'error'
                        )
                    } finally {
                        syncLoading.value = false
                    }
                }

                async function copyRedirectUri() {
                    try {
                        await navigator.clipboard.writeText(redirectUri.value)
                        copiedRedirect.value = true
                        setTimeout(() => {
                            copiedRedirect.value = false
                        }, 1500)
                    } catch (_) {}
                }

                onMounted(() => {
                    superuserToken.value = readStoredToken()
                    if (route.query?.connected === '1') {
                        setFeedback(
                            'Google account connected! Refresh token saved.',
                            'success'
                        )
                    } else if (route.query?.error) {
                        setFeedback(
                            `Google OAuth error: ${route.query.error}`,
                            'error'
                        )
                    }
                    if (superuserToken.value) {
                        loadStatus()
                    }
                })

                return {
                    superuserToken,
                    authEmail,
                    authPassword,
                    authLoading,
                    authError,
                    statusLoading,
                    hasClientId,
                    hasClientSecret,
                    hasRefreshToken,
                    clientIdPreview,
                    clientIdInput,
                    clientSecretInput,
                    syncUrlsInput,
                    syncEnabled,
                    scopeMode,
                    actionLoading,
                    syncLoading,
                    feedback,
                    feedbackType,
                    syncSummary,
                    copiedRedirect,
                    redirectUri,
                    loginSuperuser,
                    signOut,
                    saveConfig,
                    connectGoogle,
                    disconnectGoogle,
                    runSyncNow,
                    copyRedirectUri,
                }
            },
            template: `
                <section class="not-prose bg-base-200 flex-1 py-10 px-4 flex justify-center items-start" aria-label="Google Photos Sync">
                    <div class="card bg-base-100 border border-base-content/10 shadow-xl w-full max-w-2xl">
                        <div class="card-body gap-5">
                            <div class="flex items-center justify-between gap-3 flex-wrap">
                                <div>
                                    <h1 class="text-2xl font-bold text-base-content">Google Photos Sync</h1>
                                    <p class="text-sm text-base-content/70 mt-1">Connect your Google OAuth credentials and sync albums into PocketBase (hidden by default).</p>
                                </div>
                                <button v-if="superuserToken" type="button" @click="signOut" class="btn btn-ghost btn-xs rounded-full">Sign out</button>
                            </div>

                            <div v-if="feedback" role="alert" class="alert text-sm py-2.5 px-4 rounded-xl"
                                :class="{
                                    'alert-success': feedbackType === 'success',
                                    'alert-error': feedbackType === 'error',
                                    'alert-warning': feedbackType === 'warning',
                                    'alert-info': feedbackType === 'info',
                                }">
                                <span>{{ feedback }}</span>
                            </div>

                            <form v-if="!superuserToken" @submit.prevent="loginSuperuser" class="flex flex-col gap-3">
                                <p class="text-sm text-base-content/80">Sign in with your PocketBase superuser account to manage Google OAuth credentials.</p>
                                <label class="form-control w-full">
                                    <span class="label-text text-xs font-medium mb-1">Superuser Email</span>
                                    <input v-model="authEmail" type="email" required autocomplete="username" class="input input-bordered input-sm w-full" placeholder="admin@example.com" />
                                </label>
                                <label class="form-control w-full">
                                    <span class="label-text text-xs font-medium mb-1">Password</span>
                                    <input v-model="authPassword" type="password" required autocomplete="current-password" class="input input-bordered input-sm w-full" />
                                </label>
                                <div v-if="authError" role="alert" class="text-xs text-error">{{ authError }}</div>
                                <div class="flex justify-end mt-1">
                                    <button type="submit" :disabled="authLoading" class="btn btn-accent btn-sm rounded-full">
                                        <span v-if="authLoading" class="loading loading-spinner loading-xs"></span>
                                        Sign In
                                    </button>
                                </div>
                            </form>

                            <template v-else>
                                <div class="flex items-center justify-between gap-2 rounded-xl bg-base-200/70 px-4 py-3 text-sm flex-wrap">
                                    <div class="flex items-center gap-2">
                                        <span class="font-medium">Google Account:</span>
                                        <span class="badge badge-sm" :class="hasRefreshToken ? 'badge-success' : 'badge-ghost'">
                                            {{ hasRefreshToken ? 'Connected' : 'Not connected' }}
                                        </span>
                                    </div>
                                    <div class="flex items-center gap-2">
                                        <span class="text-xs text-base-content/70">Redirect URI:</span>
                                        <code class="text-xs bg-base-300 px-2 py-0.5 rounded">{{ redirectUri }}</code>
                                        <button type="button" @click="copyRedirectUri" class="btn btn-ghost btn-xs">{{ copiedRedirect ? 'Copied' : 'Copy' }}</button>
                                    </div>
                                </div>

                                <form @submit.prevent="saveConfig" class="flex flex-col gap-3">
                                    <label class="form-control w-full">
                                        <span class="label-text text-xs font-medium mb-1">Google Client ID {{ hasClientId ? '(' + clientIdPreview + ')' : '' }}</span>
                                        <input v-model="clientIdInput" type="text" class="input input-bordered input-sm w-full" :placeholder="hasClientId ? 'Leave blank to keep existing Client ID' : '123456.apps.googleusercontent.com'" />
                                    </label>
                                    <label class="form-control w-full">
                                        <span class="label-text text-xs font-medium mb-1">Google Client Secret {{ hasClientSecret ? '(saved)' : '' }}</span>
                                        <input v-model="clientSecretInput" type="password" class="input input-bordered input-sm w-full" :placeholder="hasClientSecret ? 'Leave blank to keep existing Secret' : 'GOCSPX-...'" />
                                    </label>
                                    <label class="form-control w-full">
                                        <span class="label-text text-xs font-medium mb-1">Shared Album URLs (optional, one per line or comma-separated)</span>
                                        <textarea v-model="syncUrlsInput" rows="3" class="textarea textarea-bordered textarea-sm w-full" placeholder="https://photos.app.goo.gl/..."></textarea>
                                    </label>
                                    <label class="label cursor-pointer justify-start gap-3">
                                        <input v-model="syncEnabled" type="checkbox" class="toggle toggle-accent toggle-sm" />
                                        <span class="label-text text-sm">Enable scheduled 4-hour background sync</span>
                                    </label>
                                    <div class="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-base-content/10">
                                        <div class="flex items-center gap-2 flex-wrap">
                                            <select v-model="scopeMode" class="select select-bordered select-sm" aria-label="Google Photos OAuth scope">
                                                <option value="readonly">Full Library (photoslibrary.readonly)</option>
                                                <option value="appcreated">App-Created Only (appcreateddata)</option>
                                            </select>
                                            <button type="button" :disabled="actionLoading" @click="connectGoogle" class="btn btn-primary btn-sm rounded-full">
                                                {{ hasRefreshToken ? 'Reconnect Google' : 'Connect Google Account' }}
                                            </button>
                                            <button v-if="hasRefreshToken" type="button" :disabled="actionLoading" @click="disconnectGoogle" class="btn btn-ghost btn-sm rounded-full text-error">
                                                Disconnect
                                            </button>
                                        </div>
                                        <div class="flex items-center gap-2">
                                            <button type="submit" :disabled="actionLoading" class="btn btn-ghost btn-sm rounded-full border border-base-content/15">
                                                Save Settings
                                            </button>
                                            <button type="button" :disabled="syncLoading" @click="runSyncNow" class="btn btn-accent btn-sm rounded-full">
                                                <span v-if="syncLoading" class="loading loading-spinner loading-xs"></span>
                                                Sync Albums Now
                                            </button>
                                        </div>
                                    </div>
                                </form>

                                <div v-if="syncSummary" class="rounded-xl bg-base-200/70 p-3 text-xs flex flex-col gap-1">
                                    <div><strong>Created:</strong> {{ syncSummary.created }} · <strong>Refreshed:</strong> {{ syncSummary.refreshed }} · <strong>Updated:</strong> {{ syncSummary.updated }} · <strong>Skipped:</strong> {{ syncSummary.skipped }}</div>
                                    <div v-if="syncSummary.errors && syncSummary.errors.length" class="text-error">
                                        <strong>Errors:</strong> {{ syncSummary.errors.join(' | ') }}
                                    </div>
                                </div>
                            </template>
                        </div>
                    </div>
                </section>
            `,
        }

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
                component: AlbumDetailView,
            },
            {
                path: '/albums/:title',
                name: 'album-legacy',
                component: AlbumDetailView,
            },
            {
                path: '/diary',
                name: 'diary',
                component: DiariesView,
                meta: { title: `Diary | ${siteTitle}` },
                props: { onEnter: () => consumeInitialPayload('diary-list') },
            },
            {
                path: '/diaries',
                redirect: (to) => ({ path: '/diary', query: to.query }),
            },
            {
                path: '/diary/:title/:id',
                name: 'diary-detail',
                component: DiaryDetailView,
                props: { onEnter: () => consumeInitialPayload('diary-detail') },
            },
            ...staticRoutes,
            {
                path: '/admin/google-sync',
                name: 'admin-google-sync',
                component: GoogleSyncView,
                meta: { title: `Google Photos Sync | ${siteTitle}` },
            },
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
        window.__albumRouter = router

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
                    to.name === 'pagenotfound' ||
                    to.name === 'not-found' ||
                    to.name === 'admin-google-sync'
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
                    footerLinks: appConfig.footerLinks || [],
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
                    <site-sidebar :navigation="navigation" :socials="socials" :navbar-title="navbarTitle" @close="drawerOpen = false" />
                </div>
                <site-footer v-if="!isFooterHiddenRoute($route.name)" :socials="socials" :footer-links="footerLinks" :current-year="currentYear" :footer-text="footerText" />
            `,
        })

        app.config.errorHandler = (err, _instance, info) => {
            console.error('Vue runtime error:', info, err)
        }
        app.provide('appConfig', appConfig)
        app.provide('albumClient', albumClient)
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
