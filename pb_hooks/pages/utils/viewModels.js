const {
    SITE_NAME,
    AUTHOR_SHORT_NAME,
    getPostTypeConfig,
} = require("./constants.js");
const {
    getPostById,
    getPostsByTitlePrefix,
    getBlogPosts,
    getClimbingLogs,
    getCombinedHomepagePosts,
    isClimbingRecord,
    getAdjacentPosts,
    getLensAlbumPosts,
} = require("./pocket.js");
const format = require("./format.js");
const analytics = require("./analytics.js");
const seo = require("./seo.js");

const {
    formatDateTime,
    safeToIsoString,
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
    extractAlbumCoverFromHtml,
    extractAlbumImagesFromHtml,
    buildAlbumImageUrls,
} = format;
const { decodeHttpBody } = require("./http.js");

const { sanitizeSearchTerm, trackGAEvent } = analytics;
const { setOrUpdateMeta, setMetaFields, applySectionMeta, applySinglePostMetadata } = seo;

/**
 * Format a post record into a view-model object for cards (hero & grid).
 * @param {Object} post
 * @param {boolean} isHomepage
 * @param {boolean} isClimbing
 * @returns {Object|null}
 */
function formatPostViewModel(post, isHomepage = false, isClimbing = false) {
    if (!post) return null;
    const itemIsClimbing = isClimbing || isClimbingRecord(post);
    const normalized = normalizePostRecord(post, itemIsClimbing);
    const previewText = extractPreviewText(normalized.leadContent);
    const { wordCount, readingTime } = getReadingStats(post, itemIsClimbing, previewText);

    const heroImageUrl = resolvePostImage(post, itemIsClimbing, "800x0");
    const gridImageUrl = resolvePostImage(post, itemIsClimbing, "350x0");
    const imageSrcset = resolvePostImageSrcset(post);
    const link = getPostUrl(normalized.id, normalized.title, itemIsClimbing);
    const formattedDate = formatDateTime(new Date(normalized.dateRaw));
    const badges = extractPostBadges(post, itemIsClimbing, false);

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
    };
}

/**
 * Prepare blog posts view data on the server.
 */
function prepareBlogPostsViewData(blogposts, isHomepage, isClimbing, params = {}, req = null, data = {}) {
    const rawQuery = params?.query || "";
    const query = sanitizeSearchTerm(rawQuery);
    const hasSearchQuery = !isHomepage && !!query;

    const items = (blogposts?.items || []).map((post) => formatPostViewModel(post, isHomepage, isClimbing));

    let heroPost = null;
    let gridPosts = items;
    if (isHomepage && gridPosts.length > 0) {
        heroPost = gridPosts[0];
        gridPosts = gridPosts.slice(1);
    }

    const hasPosts = !!heroPost || gridPosts.length > 0;
    const hasNoSearchResults = hasSearchQuery && !hasPosts;

    let fullParams = hasSearchQuery ? `&query=${encodeURIComponent(query)}` : "";
    if (isClimbing && params?.climbType) {
        fullParams += `&climbType=${encodeURIComponent(params.climbType)}`;
    }

    if (data?.metadata) {
        try {
            const cfg = getPostTypeConfig(isClimbing);
            const currentPage = Math.max(1, parseInt(params?.page, 10) || 1);
            if (isClimbing || !isHomepage) {
                const pageSuffix = !hasSearchQuery && currentPage > 1 ? ` - Page ${currentPage}` : "";
                const pageQuerySuffix = !hasSearchQuery && currentPage > 1 ? `?page=${currentPage}` : "";
                applySectionMeta(data.metadata, {
                    title: `${cfg.listTitle}${pageSuffix}`,
                    ogTitle: `${cfg.ogTitle}${pageSuffix}`,
                    description: cfg.listDescription,
                    url: `${getBaseUrl()}${cfg.routePrefix}${pageQuerySuffix}`,
                    siteName: cfg.listSiteName,
                });
            }

            if (hasSearchQuery) {
                const searchTitle = `Search: "${query}" | ${cfg.searchSiteName}`;
                setMetaFields(data.metadata, ["title", "og:title", "twitter:title"], searchTitle);
                setOrUpdateMeta(data.metadata, "robots", "noindex, follow");
            }
        } catch (err) {
            console.error("Error preparing blog posts view metadata: ", err);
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
    };
}

/**
 * Prepare single blog view data on the server, including metadata updates and GA view_item tracking.
 */
function prepareBlogSingleViewData(singleBlog, isClimbing, params = {}, data = {}, req = null, options = {}) {
    const getById = options.getById || ((id) => getPostById(isClimbing, id));
    const getByPrefix = options.getByPrefix || ((prefix) => getPostsByTitlePrefix(isClimbing, prefix));
    const findAdjacent = options.getAdjacent || getAdjacentPosts;
    const trackEvent = options.trackEvent || trackGAEvent;

    if (!singleBlog && (params?.title || params?.id)) {
        try {
            if (params.id) {
                try {
                    singleBlog = getById(params.id);
                } catch (_) {
                    singleBlog = null;
                }
            }

            if (!singleBlog && params.title) {
                const titleParam = String(params.title);
                const firstWord = titleParam.split("-")[0];
                if (firstWord) {
                    const possibleBlogs = getByPrefix(firstWord);
                    const targetSlug = titleParam.toLowerCase();
                    singleBlog =
                        possibleBlogs.find((b) => slugifyTitle(b.getString("title")) === targetSlug) || null;
                }
            }
        } catch (error) {
            console.error("Error fetching single blog post: ", error);
        }
    }

    if (!singleBlog) {
        return null;
    }

    const immichUrl = !isClimbing && typeof singleBlog.getString === "function" ? (singleBlog.getString("immichUrl") || "") : (singleBlog.immichUrl || "");
    const googlePhotosUrl = !isClimbing && typeof singleBlog.getString === "function" ? (singleBlog.getString("googlePhotosUrl") || "") : (singleBlog.googlePhotosUrl || "");
    const albumImages = !isClimbing && (googlePhotosUrl || immichUrl)
        ? fetchAlbumImages(googlePhotosUrl, immichUrl, options.httpSend)
        : [];

    if (data?.metadata) {
        try {
            applySinglePostMetadata(singleBlog, isClimbing, data.metadata, {
                siteName: data?.siteName,
                authorName: data?.authorName,
                authorUrl: data?.authorUrl,
                fallbackImageUrl: albumImages[0]?.fullUrl || null,
            });
        } catch (err) {
            console.error("Error preparing single blog view metadata: ", err);
        }
    }

    const normalized = normalizePostRecord(singleBlog, !!isClimbing);
    if (!options?.skipAnalytics) {
        trackEvent(
            "view_item",
            {
                event_category: isClimbing ? "climbing_engagement" : "blog_engagement",
                item_id: normalized.id,
                item_name: normalized.title,
                item_category: isClimbing ? singleBlog.getString("climbType") || "" : singleBlog.getString("tags") || "",
                author: AUTHOR_SHORT_NAME,
            },
            req
        );
    }

    const cfg = getPostTypeConfig(isClimbing);
    const imageUrl = resolvePostImage(singleBlog, isClimbing, "1000x0");
    const imageSrcset = resolvePostImageSrcset(singleBlog);
    const badges = extractPostBadges(singleBlog, isClimbing, true);

    const formattedDate = formatDateTime(new Date(normalized.dateRaw));
    const formattedUpdated = normalized.updatedRaw ? formatDateTime(new Date(normalized.updatedRaw)) : null;

    const cleanContent = toNoCookie(isClimbing ? normalized.leadContent : normalized.content);

    const coverImageAlt = normalized.coverImageAlt;
    const dateIso = safeToIsoString(normalized.dateRaw);
    const updatedIso = safeToIsoString(normalized.updatedRaw);
    const { wordCount, readingTime } = getReadingStats(singleBlog, isClimbing);

    const adjacent = findAdjacent(singleBlog, isClimbing);
    const formatAdjacent = (p) => {
        if (!p) return null;
        const t = p.getString("title") || "";
        return {
            id: p.id,
            title: t,
            slug: slugifyTitle(t),
            link: getPostUrl(p.id, t, isClimbing),
            formattedDate: formatDateTime(new Date(getPostDateRaw(p, isClimbing))),
        };
    };

    return {
        id: normalized.id,
        rawBlog: singleBlog,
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
    };
}

/**
 * Strip raw PocketBase record from a formatted post card view model for JSON serialization.
 */
function serializePostCard(vm) {
    if (!vm) return null;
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
    };
}

/**
 * Build a JSON-serializable view payload for list routes (homepage, dev blog, climbing).
 */
function buildBlogPostsPayload(isHomepage, isClimbing, params = {}, req = null, data = {}) {
    const currentPage = Math.max(1, parseInt(params?.page, 10) || 1);
    const perPage = Math.max(1, parseInt(params?.perPage, 10) || (isHomepage ? 7 : 6));

    const rawBlogPosts = isHomepage
        ? getCombinedHomepagePosts(currentPage, perPage, params?.query) ?? { items: [], totalPages: 1 }
        : isClimbing
            ? getClimbingLogs(currentPage, perPage, params?.query, params?.climbType) ?? { items: [], totalPages: 1 }
            : getBlogPosts(currentPage, perPage, params?.query) ?? { items: [], totalPages: 1 };
    const totalPages = rawBlogPosts?.totalPages || 1;

    const viewData = prepareBlogPostsViewData(rawBlogPosts, isHomepage, isClimbing, params, req, data);
    const pageTitle = isHomepage ? SITE_NAME : getPostTypeConfig(isClimbing).listTitle;

    return {
        type: "posts-list",
        isHomepage: !!isHomepage,
        isClimbing: !!isClimbing,
        currentPage,
        totalPages,
        query: viewData.query || "",
        rawQuery: params?.query ? String(params.query) : "",
        climbType: params?.climbType ? String(params.climbType) : "",
        hasSearchQuery: viewData.hasSearchQuery,
        hasPosts: viewData.hasPosts,
        hasNoSearchResults: viewData.hasNoSearchResults,
        fullParams: viewData.fullParams,
        pageTitle,
        heroPost: serializePostCard(viewData.heroPost),
        gridPosts: (viewData.gridPosts || []).map(serializePostCard),
    };
}

/**
 * Serialize a single post view model into a JSON-safe route payload.
 */
function serializeSinglePostPayload(view, isClimbing) {
    if (!view || !view.rawBlog) {
        return {
            type: "not-found",
            found: false,
            pageTitle: SITE_NAME,
        };
    }

    const postTitle = view.title || "";
    const canonicalPath = getPostUrl(view.id, postTitle, isClimbing);
    const pageTitle = isClimbing ? `${postTitle} | Climbing Blog` : `${postTitle} | ${SITE_NAME}`;

    return {
        type: "post-detail",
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
    };
}

/**
 * Build a JSON-serializable view payload for a single post or climbing log.
 */
function buildSinglePostPayload(isClimbing, params = {}, req = null, data = {}) {
    const metaCtx = data && data.metadata ? data : Object.assign({}, data || {}, { metadata: [] });
    const view = prepareBlogSingleViewData(null, !!isClimbing, params, metaCtx, req, { skipAnalytics: true });
    return serializeSinglePostPayload(view, isClimbing);
}

const ALBUM_COVER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const albumImagesCache = new Map();

/**
 * Fetch and cache all photo URLs from a post's Google Photos or Immich album link.
 * @param {string} googlePhotosUrl
 * @param {string} immichUrl
 * @param {Function} [httpSend]
 * @returns {Array<{ thumbUrl: string, fullUrl: string }>}
 */
function fetchAlbumImages(googlePhotosUrl, immichUrl, httpSend) {
    const send = httpSend || (typeof $http !== "undefined" && typeof $http.send === "function" ? $http.send.bind($http) : null);
    if (!send) return [];

    const candidates = [googlePhotosUrl, immichUrl].filter(Boolean);
    const now = Date.now();
    for (const url of candidates) {
        const cached = albumImagesCache.get(url);
        if (cached && now - cached.ts < ALBUM_COVER_CACHE_TTL_MS) {
            if (cached.images && cached.images.length > 0) return cached.images;
            continue;
        }
        let images = [];
        try {
            const res = send({ url, method: "GET", timeout: 5 });
            if (res && res.statusCode >= 200 && res.statusCode < 400) {
                const html = typeof res.raw === "string" && res.raw ? res.raw : decodeHttpBody(res.body);
                images = extractAlbumImagesFromHtml(html);
            }
        } catch (_) {}
        albumImagesCache.set(url, { images, ts: now });
        if (images.length > 0) return images;
    }
    return [];
}

/**
 * Build serialized Lens album items from blog posts containing Immich or Google Photos album links.
 * Falls back to extracting a cover image from the album URL when `coverImage` is empty.
 * @param {Object} [options]
 * @returns {Array<Object>}
 */
function getLensAlbumsPayload(options = {}) {
    const fetchAlbums = options.getAlbumPosts || getLensAlbumPosts;
    let records = [];
    try {
        records = fetchAlbums() || [];
    } catch (_) {
        records = [];
    }
    return records.map((post) => {
        const normalized = normalizePostRecord(post, false);
        const immichUrl = typeof post.getString === "function" ? (post.getString("immichUrl") || "") : (post.immichUrl || "");
        const googlePhotosUrl = typeof post.getString === "function" ? (post.getString("googlePhotosUrl") || "") : (post.googlePhotosUrl || "");
        let thumbUrl = resolvePostImage(post, false, "350x0");
        let fullUrl = resolvePostImage(post, false, "1000x0");
        let imageSrcset = resolvePostImageSrcset(post);
        if (!thumbUrl && !fullUrl) {
            const albumImgs = fetchAlbumImages(googlePhotosUrl, immichUrl, options.httpSend);
            if (albumImgs.length > 0) {
                thumbUrl = albumImgs[0].thumbUrl;
                fullUrl = albumImgs[0].fullUrl;
                imageSrcset = null;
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
            position: "center",
        };
    });
}

module.exports = {
    formatPostViewModel,
    prepareBlogPostsViewData,
    prepareBlogSingleViewData,
    serializePostCard,
    serializeSinglePostPayload,
    buildBlogPostsPayload,
    buildSinglePostPayload,
    fetchAlbumImages,
    getLensAlbumsPayload,
};
