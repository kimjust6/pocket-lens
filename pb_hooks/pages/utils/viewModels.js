const {
    POCKET_DIARIES,
    SITE_NAME,
    AUTHOR_SHORT_NAME,
    getPostTypeConfig,
} = require('./constants.js')
const {
    createTtlCache,
    getSiteSettings,
    getPostById,
    getPostsByTitlePrefix,
    getAlbums,
    getAdjacentPosts,
    getLensAlbumPosts,
    getDiaries,
    getDiaryById,
    getAdjacentDiaries,
} = require('./pocket.js')

const lensPayloadCache = createTtlCache(60 * 1000, 10)
const format = require('./format.js')
const analytics = require('./analytics.js')
const seo = require('./seo.js')

const {
    formatDateTime,
    safeToIsoString,
    getRecordString,
    getBaseUrl,
    slugifyTitle,
    getPostUrl,
    getPostDateRaw,
    extractPreviewText,
    getReadingStats,
    toNoCookie,
    extractPostBadges,
    extractPostTags,
    resolvePostImage,
    resolvePostImageSrcset,
    normalizePostRecord,
} = format
const { fetchAlbumImages } = require('./albumScraper.js')

const { sanitizeSearchTerm, trackGAEvent } = analytics
const {
    setOrUpdateMeta,
    setMetaFields,
    applySectionMeta,
    applySinglePostMetadata,
} = seo

/**
 * Format a post record into a view-model object for cards (hero & grid).
 * @param {Object} post
 * @param {boolean} isHomepage
 * @param {boolean} isClimbing
 * @returns {Object|null}
 */
function formatPostViewModel(post, isHomepage = false, isClimbing = false) {
    if (!post) return null
    const itemIsClimbing = false
    const normalized = normalizePostRecord(post, itemIsClimbing)
    const previewText = extractPreviewText(normalized.leadContent)
    const { wordCount, readingTime } = getReadingStats(
        post,
        itemIsClimbing,
        previewText
    )

    const heroImageUrl = resolvePostImage(post, itemIsClimbing, '800x0')
    const gridImageUrl = resolvePostImage(post, itemIsClimbing, '350x0')
    const imageSrcset = resolvePostImageSrcset(post)
    const link = getPostUrl(normalized.id, normalized.title, itemIsClimbing)
    const formattedDate = formatDateTime(new Date(normalized.dateRaw))
    const badges = extractPostBadges(post, itemIsClimbing, false)

    return {
        id: normalized.id,
        title: normalized.title,
        slug: normalized.slug,
        link,
        previewText,
        heroImageUrl,
        gridImageUrl,
        imageSrcset,
        formattedDate,
        readingTime,
        wordCount,
        itemIsClimbing,
        badges,
        location: normalized.location,
        rawRecord: post,
    }
}

/**
 * Prepare album list view data on the server.
 */
function prepareAlbumsViewData(
    albums,
    isHomepage,
    isClimbing,
    params = {},
    req = null,
    data = {}
) {
    const rawQuery = params?.query || ''
    const query = sanitizeSearchTerm(rawQuery)
    const hasSearchQuery = !isHomepage && !!query

    const items = (albums?.items || []).map((post) =>
        formatPostViewModel(post, isHomepage, isClimbing)
    )

    let heroPost = null
    let gridPosts = items
    if (isHomepage && gridPosts.length > 0) {
        heroPost = gridPosts[0]
        gridPosts = gridPosts.slice(1)
    }

    const hasPosts = !!heroPost || gridPosts.length > 0
    const hasNoSearchResults = hasSearchQuery && !hasPosts

    let fullParams = hasSearchQuery ? `&query=${encodeURIComponent(query)}` : ''
    if (isClimbing && params?.climbType) {
        fullParams += `&climbType=${encodeURIComponent(params.climbType)}`
    }

    if (data?.metadata) {
        try {
            const cfg = getPostTypeConfig(isClimbing)
            const currentPage = Math.max(1, parseInt(params?.page, 10) || 1)
            if (isClimbing || !isHomepage) {
                const pageSuffix =
                    !hasSearchQuery && currentPage > 1
                        ? ` - Page ${currentPage}`
                        : ''
                const pageQuerySuffix =
                    !hasSearchQuery && currentPage > 1
                        ? `?page=${currentPage}`
                        : ''
                applySectionMeta(data.metadata, {
                    title: `${cfg.listTitle}${pageSuffix}`,
                    ogTitle: `${cfg.ogTitle}${pageSuffix}`,
                    description: cfg.listDescription,
                    url: `${getBaseUrl()}${cfg.routePrefix}${pageQuerySuffix}`,
                    siteName: cfg.listSiteName,
                })
            }

            if (hasSearchQuery) {
                const searchTitle = `Search: "${query}" | ${cfg.searchSiteName}`
                setMetaFields(
                    data.metadata,
                    ['title', 'og:title', 'twitter:title'],
                    searchTitle
                )
                setOrUpdateMeta(data.metadata, 'robots', 'noindex, follow')
            }
        } catch (err) {
            console.error('Error preparing album list view metadata: ', err)
        }
    }

    return {
        query,
        hasSearchQuery,
        heroPost,
        gridPosts,
        hasPosts,
        hasNoSearchResults,
        fullParams,
    }
}

/**
 * Prepare single album view data on the server, including metadata updates and GA view_item tracking.
 */
function prepareAlbumSingleViewData(
    singleAlbum,
    isClimbing,
    params = {},
    data = {},
    req = null,
    options = {}
) {
    const getById = options.getById || ((id) => getPostById(isClimbing, id))
    const getByPrefix =
        options.getByPrefix ||
        ((prefix) => getPostsByTitlePrefix(isClimbing, prefix))
    const findAdjacent = options.getAdjacent || getAdjacentPosts
    const trackEvent = options.trackEvent || trackGAEvent

    if (!singleAlbum && (params?.title || params?.id)) {
        if (params.id) {
            try {
                singleAlbum = getById(params.id)
            } catch (err) {
                const msg = String(err?.message || err || '')
                if (/no rows|not found/i.test(msg)) {
                    singleAlbum = null
                } else {
                    try {
                        singleAlbum = getById(params.id)
                    } catch (retryErr) {
                        console.error('Error fetching single album: ', retryErr)
                        throw retryErr
                    }
                }
            }
        } else if (params.title) {
            try {
                const titleParam = String(params.title)
                const firstWord = titleParam.split('-')[0]
                if (firstWord) {
                    const possibleAlbums = getByPrefix(firstWord)
                    const targetSlug = titleParam.toLowerCase()
                    singleAlbum =
                        possibleAlbums.find(
                            (b) =>
                                slugifyTitle(b.getString('title')) ===
                                targetSlug
                        ) || null
                }
            } catch (error) {
                console.error('Error fetching single album: ', error)
                throw error
            }
        }
    }

    if (!singleAlbum) {
        return null
    }

    const immichUrl =
        !isClimbing && typeof singleAlbum.getString === 'function'
            ? singleAlbum.getString('immichUrl') || ''
            : singleAlbum.immichUrl || ''
    const googlePhotosUrl =
        !isClimbing && typeof singleAlbum.getString === 'function'
            ? singleAlbum.getString('googlePhotosUrl') || ''
            : singleAlbum.googlePhotosUrl || ''
    const albumImages =
        !isClimbing && (googlePhotosUrl || immichUrl)
            ? fetchAlbumImages(googlePhotosUrl, immichUrl, options.httpSend)
            : []

    if (data?.metadata) {
        try {
            applySinglePostMetadata(singleAlbum, isClimbing, data.metadata, {
                siteName: data?.siteName,
                authorName: data?.authorName,
                authorUrl: data?.authorUrl,
                twitterHandle: data?.twitterHandle,
                ogLocale: data?.ogLocale,
                baseUrl: data?.baseUrl,
                fallbackImageUrl:
                    albumImages[0]?.fullUrl || data?.ogImage || null,
            })
        } catch (err) {
            console.error('Error preparing single album view metadata: ', err)
        }
    }

    const normalized = normalizePostRecord(singleAlbum, !!isClimbing)
    if (!options?.skipAnalytics) {
        trackEvent(
            'view_item',
            {
                event_category: 'album_engagement',
                item_id: normalized.id,
                item_name: normalized.title,
                item_category: singleAlbum.getString('tags') || '',
                author: AUTHOR_SHORT_NAME,
            },
            req
        )
    }

    const cfg = getPostTypeConfig(isClimbing)
    const imageUrl = resolvePostImage(singleAlbum, isClimbing, '1000x0')
    const imageSrcset = resolvePostImageSrcset(singleAlbum)
    const badges = extractPostBadges(singleAlbum, isClimbing, true)

    const formattedDate = formatDateTime(new Date(normalized.dateRaw))
    const formattedUpdated = normalized.updatedRaw
        ? formatDateTime(new Date(normalized.updatedRaw))
        : null

    const cleanContent = toNoCookie(
        isClimbing ? normalized.leadContent : normalized.content
    )

    const coverImageAlt = normalized.coverImageAlt
    const dateIso = safeToIsoString(normalized.dateRaw)
    const updatedIso = safeToIsoString(normalized.updatedRaw)
    const { wordCount, readingTime } = getReadingStats(singleAlbum, isClimbing)

    const adjacent = findAdjacent(singleAlbum, isClimbing)
    const formatAdjacent = (p) => {
        if (!p) return null
        const t = p.getString('title') || ''
        return {
            id: p.id,
            title: t,
            slug: slugifyTitle(t),
            link: getPostUrl(p.id, t, isClimbing),
            formattedDate: formatDateTime(
                new Date(getPostDateRaw(p, isClimbing))
            ),
        }
    }

    return {
        id: normalized.id,
        rawAlbum: singleAlbum,
        title: normalized.title,
        imageUrl,
        imageSrcset,
        coverImageAlt,
        badges,
        isClimbing,
        albumImages,
        formattedDate,
        formattedUpdated,
        dateIso,
        updatedIso,
        cleanContent,
        readingTime,
        wordCount,
        prevPost: formatAdjacent(adjacent.prev),
        nextPost: formatAdjacent(adjacent.next),
        prevLabel: adjacent.rightLabel || null,
        nextLabel: adjacent.leftLabel || null,
        backLink: cfg.routePrefix,
        backLabel: cfg.backLabel,
        dateLabel: cfg.dateLabel,
    }
}

/**
 * Strip raw PocketBase record from a formatted post card view model for JSON serialization.
 */
function serializePostCard(vm) {
    if (!vm) return null
    return {
        id: vm.id,
        title: vm.title,
        slug: vm.slug,
        link: vm.link,
        previewText: vm.previewText,
        heroImageUrl: vm.heroImageUrl,
        gridImageUrl: vm.gridImageUrl,
        imageSrcset: vm.imageSrcset || null,
        formattedDate: vm.formattedDate,
        readingTime: vm.readingTime || null,
        wordCount: vm.wordCount || 0,
        itemIsClimbing: vm.itemIsClimbing,
        badges: vm.badges || [],
        location: vm.location || null,
    }
}

/**
 * Build a JSON-serializable view payload for album list routes.
 */
function buildAlbumsPayload(
    isHomepage,
    isClimbing,
    params = {},
    req = null,
    data = {}
) {
    const currentPage = Math.max(1, parseInt(params?.page, 10) || 1)
    const perPage = Math.min(
        100,
        Math.max(1, parseInt(params?.perPage, 10) || (isHomepage ? 7 : 6))
    )

    const rawAlbums = getAlbums(currentPage, perPage, params?.query) ?? {
        items: [],
        totalPages: 1,
    }
    const totalPages = rawAlbums?.totalPages || 1

    const viewData = prepareAlbumsViewData(
        rawAlbums,
        isHomepage,
        false,
        params,
        req,
        data
    )
    const pageTitle = isHomepage ? SITE_NAME : getPostTypeConfig().listTitle

    return {
        type: 'posts-list',
        isHomepage: !!isHomepage,
        isClimbing: false,
        currentPage,
        totalPages,
        query: viewData.query || '',
        rawQuery: params?.query ? String(params.query) : '',
        hasSearchQuery: viewData.hasSearchQuery,
        hasPosts: viewData.hasPosts,
        hasNoSearchResults: viewData.hasNoSearchResults,
        fullParams: viewData.fullParams,
        pageTitle,
        heroPost: serializePostCard(viewData.heroPost),
        gridPosts: (viewData.gridPosts || []).map(serializePostCard),
    }
}

/**
 * Serialize a single post view model into a JSON-safe route payload.
 */
function serializeSinglePostPayload(view, isClimbing) {
    if (!view || !view.rawAlbum) {
        return {
            type: 'not-found',
            found: false,
            pageTitle: SITE_NAME,
        }
    }

    const postTitle = view.title || ''
    const canonicalPath = getPostUrl(view.id, postTitle, isClimbing)
    const pageTitle = `${postTitle} | ${SITE_NAME}`

    return {
        type: 'post-detail',
        found: true,
        canonicalPath,
        pageTitle,
        post: {
            id: view.id,
            title: view.title,
            imageUrl: view.imageUrl,
            imageSrcset: view.imageSrcset || null,
            coverImageAlt: view.coverImageAlt || null,
            badges: view.badges || [],
            isClimbing: !!view.isClimbing,
            formattedDate: view.formattedDate,
            formattedUpdated: view.formattedUpdated,
            dateIso: view.dateIso || null,
            updatedIso: view.updatedIso || null,
            readingTime: view.readingTime || null,
            wordCount: view.wordCount || 0,
            cleanContent: view.cleanContent,
            prevPost: view.prevPost || null,
            nextPost: view.nextPost || null,
            prevLabel: view.prevLabel || null,
            nextLabel: view.nextLabel || null,
            backLink: view.backLink,
            backLabel: view.backLabel,
            dateLabel: view.dateLabel,
            albumImages: view.albumImages || [],
        },
    }
}

/**
 * Build a JSON-serializable view payload for a single post or climbing log.
 */
function buildSinglePostPayload(
    isClimbing,
    params = {},
    req = null,
    data = {}
) {
    const metaCtx =
        data && data.metadata
            ? data
            : Object.assign({}, data || {}, { metadata: [] })
    const view = prepareAlbumSingleViewData(
        null,
        !!isClimbing,
        params,
        metaCtx,
        req,
        { skipAnalytics: true }
    )
    return serializeSinglePostPayload(view, isClimbing)
}

/**
 * Build serialized Lens album items from albums containing Immich or Google Photos album links.
 * Falls back to extracting a cover image from the album URL when `coverImage` is empty.
 * @param {Object} [options]
 * @returns {Array<Object>}
 */
function getLensAlbumsPayload(options = {}) {
    const canCache =
        typeof $app !== 'undefined' &&
        !options.getAlbumPosts &&
        !options.httpSend &&
        !options.bypassCache
    const sortOrder = canCache ? getSiteSettings().album_sort || 'newest' : ''
    const cacheKey = `lens:${sortOrder}`
    if (canCache) {
        const cached = lensPayloadCache.get(cacheKey)
        if (cached) return cached
    }

    const fetchAlbums = options.getAlbumPosts || getLensAlbumPosts
    let records = []
    try {
        records = fetchAlbums() || []
    } catch (_) {
        records = []
    }
    const items = records.map((post) => {
        const normalized = normalizePostRecord(post, false)
        const immichUrl = getRecordString(post, 'immichUrl')
        const googlePhotosUrl = getRecordString(post, 'googlePhotosUrl')
        let thumbUrl = resolvePostImage(post, false, '350x0')
        let fullUrl = resolvePostImage(post, false, '1000x0')
        let imageSrcset = resolvePostImageSrcset(post)
        if (!thumbUrl && !fullUrl) {
            const albumImgs = fetchAlbumImages(
                googlePhotosUrl,
                immichUrl,
                options.httpSend
            )
            if (albumImgs.length > 0) {
                thumbUrl = albumImgs[0].thumbUrl
                fullUrl = albumImgs[0].fullUrl
                imageSrcset = null
            }
        }
        return {
            id: normalized.id,
            title: normalized.title,
            description: extractPreviewText(normalized.leadContent),
            tags: extractPostTags(post, false, true),
            thumbUrl,
            fullUrl,
            imageSrcset,
            postUrl: getPostUrl(normalized.id, normalized.title, false),
            formattedDate: formatDateTime(new Date(normalized.dateRaw)),
            position: 'center',
        }
    })
    if (canCache) {
        lensPayloadCache.set(cacheKey, items)
    }
    return items
}

/**
 * Format a `diaries` record into a JSON-safe card/list view model.
 * @param {Object} record
 * @returns {Object|null}
 */
function formatDiaryCard(record) {
    if (!record) return null
    const id = getRecordString(record, 'id')
    if (!id) return null
    const collectionId =
        getRecordString(record, 'collectionId') || POCKET_DIARIES
    const title = getRecordString(record, 'title') || 'Untitled'
    const rawDescription = getRecordString(record, 'description')
    const rawContent = getRecordString(record, 'content')
    let preview = rawDescription
    if (!preview && rawContent) {
        preview = extractPreviewText(format.sanitizeHtml(rawContent)) || ''
    }
    const coverImage = getRecordString(record, 'coverImage')
    const coverImageAlt = getRecordString(record, 'coverImageAlt') || title
    const coverImageUrl = coverImage
        ? `/api/files/${encodeURIComponent(collectionId)}/${encodeURIComponent(id)}/${encodeURIComponent(coverImage)}`
        : ''
    const thumbUrl = coverImageUrl ? `${coverImageUrl}?thumb=600x0` : ''
    const dateRaw =
        getRecordString(record, 'manualPublishDate') ||
        getRecordString(record, 'created')
    const updatedRaw = getRecordString(record, 'updated') || dateRaw
    const formattedDate = dateRaw ? formatDateTime(new Date(dateRaw)) : ''
    const { wordCount, readingTime } = getReadingStats(record, false, preview)
    const tags = extractPostTags(record, false, true)
    const slug = slugifyTitle(title) || 'entry'

    return {
        id,
        title,
        description: preview,
        tags,
        coverImageUrl,
        thumbUrl,
        coverImageAlt,
        formattedDate,
        dateIso: safeToIsoString(dateRaw),
        updatedIso: safeToIsoString(updatedRaw),
        wordCount,
        readingTime,
        postUrl: `/diary/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
    }
}

/**
 * Fetch and serialize displayed diary entries for `/diary` and `/api/diaries`.
 * @param {Object} [options]
 * @returns {{ items: Array<Object>, query: string }}
 */
function getDiariesPayload(options = {}) {
    const query = sanitizeSearchTerm(options.query || '')
    const records = options.records || getDiaries({ ...options, query }) || []
    const items = records.map(formatDiaryCard).filter(Boolean)
    return { items, query }
}

/**
 * Prepare view data for a single diary entry `/diary/[title]/[id]`.
 * @param {Object|null} record
 * @param {Object} [params]
 * @param {Object} [options]
 * @returns {Object|null}
 */
function prepareDiarySingleViewData(record, params = {}, options = {}) {
    const entry = record || getDiaryById(params?.id, options)
    if (!entry) return null
    const card = formatDiaryCard(entry)
    if (!card) return null
    const rawContent = getRecordString(entry, 'content')
    const content = rawContent
        ? toNoCookie(format.sanitizeHtml(rawContent))
        : ''
    const adjacent = options.skipAdjacent
        ? { prevPost: null, nextPost: null }
        : getAdjacentDiaries(card.id, options)

    return {
        ...card,
        content,
        prevPost: adjacent.prevPost,
        nextPost: adjacent.nextPost,
    }
}

module.exports = {
    formatPostViewModel,
    prepareAlbumsViewData,
    prepareAlbumSingleViewData,
    serializePostCard,
    serializeSinglePostPayload,
    buildAlbumsPayload,
    buildSinglePostPayload,
    fetchAlbumImages,
    getLensAlbumsPayload,
    formatDiaryCard,
    getDiariesPayload,
    prepareDiarySingleViewData,
}
