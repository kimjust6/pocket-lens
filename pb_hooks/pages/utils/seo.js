const {
    SITE_NAME,
    AUTHOR_NAME,
    AUTHOR_URL,
    TWITTER_HANDLE,
    STATIC_PAGES,
    getPostTypeConfig,
} = require('./constants.js')
const {
    getBaseUrl,
    getImageUrl,
    getPostUrl,
    getPostDateRaw,
    extractPreviewText,
    getReadingStats,
    safeToIsoString,
    extractPostTags,
} = require('./format.js')

const STATIC_PAGE_METADATA = {
    about: (baseUrl, siteName = SITE_NAME, authorName = AUTHOR_NAME) => ({
        title: `About | ${siteName}`,
        ogTitle: `About | ${siteName}`,
        description: `About ${authorName} and ${siteName} — photography portfolio and visual stories.`,
        url: `${baseUrl}/about`,
        siteName,
    }),
    diary: (baseUrl, siteName = SITE_NAME, authorName = AUTHOR_NAME) => ({
        title: `Diary | ${siteName}`,
        ogTitle: `Diary | ${siteName}`,
        description: `Field notes, reflections, and visual stories by ${authorName}.`,
        url: `${baseUrl}/diary`,
        siteName,
    }),
    faq: (baseUrl, siteName = SITE_NAME, authorName = AUTHOR_NAME) => ({
        title: `Frequently Asked Questions (FAQ) | ${siteName}`,
        ogTitle: `Frequently Asked Questions | ${siteName}`,
        description: `Frequently asked questions about ${authorName}'s photography portfolio, photo albums, and site stack.`,
        url: `${baseUrl}/faq`,
        siteName,
    }),
    privacy: (baseUrl, siteName = SITE_NAME) => {
        const title = `Privacy Policy | ${siteName}`
        return {
            title,
            ogTitle: title,
            description: `Privacy Policy and data protection details for ${siteName}.`,
            url: `${baseUrl}/privacy`,
            siteName,
        }
    },
    terms: (baseUrl, siteName = SITE_NAME) => {
        const title = `Terms of Service | ${siteName}`
        return {
            title,
            ogTitle: title,
            description: `Terms of Service and conditions of use for ${siteName}.`,
            url: `${baseUrl}/terms`,
            siteName,
        }
    },
}

/**
 * Update an existing metadata entry or append a new one.
 * @param {Array<Object>} metadata
 * @param {string} name
 * @param {*} content
 */
function setOrUpdateMeta(metadata, name, content) {
    if (
        !metadata ||
        !Array.isArray(metadata) ||
        content === undefined ||
        content === null
    )
        return
    const existing = metadata.find((m) => m.name === name)
    if (existing) {
        existing.content = String(content)
    } else {
        metadata.push({ name, content: String(content) })
    }
}

/**
 * Set or update multiple metadata entries with the same content value.
 * @param {Array<Object>} metadata
 * @param {string[]} names
 * @param {*} content
 */
function setMetaFields(metadata, names, content) {
    ;(names || []).forEach((name) => setOrUpdateMeta(metadata, name, content))
}

/**
 * Apply shared list-section Open Graph / Twitter / document metadata.
 * @param {Array<Object>} metadata
 * @param {{ title: string, ogTitle: string, description: string, url: string, siteName: string }} opts
 */
function applySectionMeta(
    metadata,
    { title, ogTitle, description, url, siteName }
) {
    const ogImg = `${getBaseUrl()}/og-image.png`
    setOrUpdateMeta(metadata, 'title', title)
    setMetaFields(metadata, ['og:title', 'twitter:title'], ogTitle)
    setMetaFields(
        metadata,
        ['description', 'og:description', 'twitter:description'],
        description
    )
    setMetaFields(metadata, ['url', 'og:url', 'twitter:url'], url)
    setMetaFields(metadata, ['og:image', 'twitter:image'], ogImg)
    setOrUpdateMeta(metadata, 'og:site_name', siteName)
    setOrUpdateMeta(metadata, 'og:type', 'website')
}

/**
 * Apply metadata for static and error pages (FAQ, Privacy, Terms, Not Found).
 * @param {Array<Object>} metadata
 * @param {string} pageType - 'faq' | 'privacy' | 'terms' | 'notfound'
 * @param {{ siteName?: string, authorName?: string }} [siteInfo]
 */
function applyStaticPageMetadata(metadata, pageType, siteInfo = {}) {
    if (!metadata || !Array.isArray(metadata)) return
    const siteName = siteInfo?.siteName || SITE_NAME
    const authorName = siteInfo?.authorName || AUTHOR_NAME
    if (pageType === 'notfound') {
        setMetaFields(
            metadata,
            ['title', 'og:title', 'twitter:title'],
            `404 - Page Not Found | ${siteName}`
        )
        setOrUpdateMeta(metadata, 'robots', 'noindex, nofollow')
        return
    }

    const factory = STATIC_PAGE_METADATA[pageType]
    if (factory) {
        const baseMeta = factory(getBaseUrl(), siteName, authorName)
        if (siteInfo?.pageDef?.heading) {
            baseMeta.title = `${siteInfo.pageDef.heading} | ${siteName}`
            baseMeta.ogTitle = baseMeta.title
        }
        if (siteInfo?.pageDef?.description) {
            baseMeta.description = siteInfo.pageDef.description
        }
        applySectionMeta(metadata, baseMeta)
    }
}

/**
 * Populate SEO/OpenGraph/Twitter metadata for a resolved single post or climbing log.
 * Pure metadata mutation (no analytics side effects).
 * @param {Object} singleAlbum
 * @param {boolean} isClimbing
 * @param {Array<Object>} metadata
 * @param {{ siteName?: string, authorName?: string, authorUrl?: string, fallbackImageUrl?: string }} [options]
 */
function applySinglePostMetadata(
    singleAlbum,
    isClimbing,
    metadata,
    options = {}
) {
    const siteName = options?.siteName || SITE_NAME
    const authorName = options?.authorName || AUTHOR_NAME
    const authorUrl = options?.authorUrl || AUTHOR_URL
    const postTitle = singleAlbum.getString('title') || ''
    const baseUrl = getBaseUrl()
    const canonicalUrl = `${baseUrl}${getPostUrl(singleAlbum.id, postTitle, isClimbing)}`

    const pageTitle = `${postTitle} | ${siteName}`
    setOrUpdateMeta(metadata, 'title', pageTitle)
    setMetaFields(metadata, ['og:title', 'twitter:title'], postTitle)

    const { wordCount, readMinutes } = getReadingStats(singleAlbum, isClimbing)
    if (wordCount > 0) {
        setOrUpdateMeta(metadata, 'article:word_count', String(wordCount))
        setOrUpdateMeta(metadata, 'article:reading_time', `PT${readMinutes}M`)
        setOrUpdateMeta(metadata, 'twitter:label1', 'Reading time')
        setOrUpdateMeta(metadata, 'twitter:data1', `${readMinutes} min read`)
    }

    const rawLeadContent = isClimbing
        ? singleAlbum.getString('content') || ''
        : singleAlbum.getString('description') ||
          singleAlbum.getString('content') ||
          ''
    let metaDescription = extractPreviewText(rawLeadContent)
    if (metaDescription.length > 155) {
        metaDescription =
            metaDescription.slice(0, 155).replace(/\s+\S*$/, '') + '...'
    }
    if (!metaDescription) {
        metaDescription = `Photo album by ${authorName}.`
    }

    setMetaFields(
        metadata,
        ['description', 'og:description', 'twitter:description'],
        metaDescription
    )
    setMetaFields(metadata, ['url', 'og:url', 'twitter:url'], canonicalUrl)

    setOrUpdateMeta(metadata, 'og:type', 'article')
    setOrUpdateMeta(metadata, 'og:site_name', siteName)
    setOrUpdateMeta(metadata, 'og:locale', options?.ogLocale || 'en_CA')

    const rawImgUrl = getImageUrl(singleAlbum)
    const ogImageUrl = rawImgUrl
        ? `${rawImgUrl}?thumb=1200x630`
        : options?.fallbackImageUrl || `${baseUrl}/og-image.png`
    const coverAlt =
        singleAlbum.getString('coverImageAlt') ||
        postTitle ||
        'Album cover image'
    const mimeType = ogImageUrl.includes('.webp')
        ? 'image/webp'
        : ogImageUrl.includes('.png')
          ? 'image/png'
          : 'image/jpeg'

    setOrUpdateMeta(metadata, 'og:image', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:secure_url', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:type', mimeType)
    setOrUpdateMeta(metadata, 'twitter:image', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:alt', coverAlt)
    setOrUpdateMeta(metadata, 'og:image:width', '1200')
    setOrUpdateMeta(metadata, 'og:image:height', '630')

    const twitterHandle = options?.twitterHandle || TWITTER_HANDLE
    setOrUpdateMeta(
        metadata,
        'robots',
        'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    )
    setOrUpdateMeta(metadata, 'twitter:card', 'summary_large_image')
    setOrUpdateMeta(metadata, 'twitter:site', twitterHandle)
    setOrUpdateMeta(metadata, 'twitter:creator', twitterHandle)

    const { sectionLabel } = getPostTypeConfig(isClimbing)
    setOrUpdateMeta(metadata, 'author', authorName)
    setOrUpdateMeta(metadata, 'article:author', authorUrl)
    setOrUpdateMeta(metadata, 'article:author:name', authorName)
    setOrUpdateMeta(metadata, 'article:publisher', `${authorUrl}/`)
    setOrUpdateMeta(metadata, 'article:section', sectionLabel)

    const publishedIso = safeToIsoString(
        getPostDateRaw(singleAlbum, isClimbing)
    )
    if (publishedIso) {
        setOrUpdateMeta(metadata, 'article:published_time', publishedIso)
    }

    const updatedIso = safeToIsoString(singleAlbum.getString('updated'))
    if (updatedIso) {
        setOrUpdateMeta(metadata, 'article:modified_time', updatedIso)
    }

    for (let i = metadata.length - 1; i >= 0; i--) {
        if (metadata[i].name === 'article:tag') {
            metadata.splice(i, 1)
        }
    }

    const tagsList = extractPostTags(singleAlbum, isClimbing, true)

    tagsList.forEach((tag) => {
        metadata.push({ name: 'article:tag', content: tag })
    })
    if (tagsList.length > 0) {
        setOrUpdateMeta(metadata, 'keywords', tagsList.join(', '))
    }
}

/**
 * Build Schema.org JSON-LD `@graph` payload for the layout template.
 * @param {Object} data
 * @returns {Object}
 */
function buildJsonLdGraph(data) {
    const metadata = data?.metadata || []
    const metaGet = (key) => metadata.find((m) => m.name === key)?.content
    if (metaGet('robots') === 'noindex, nofollow') {
        return null
    }
    const isArticle = metaGet('og:type') === 'article'
    const baseUrl = data?.baseUrl || getBaseUrl()
    const pageCanonical = metaGet('og:url') || metaGet('url') || `${baseUrl}/`
    const pageTitle =
        metaGet('title') || metaGet('og:title') || data?.siteName || SITE_NAME
    const pageDesc =
        metaGet('description') ||
        metaGet('og:description') ||
        data?.siteDescription ||
        ''
    const pageImg = metaGet('og:image') || `${baseUrl}/og-image.png`
    const currentPath = data?.currentPath || '/'

    const breadcrumbItems = [
        {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${baseUrl}/`,
        },
    ]

    const inLanguage = (metaGet('og:locale') || 'en_CA').replace('_', '-')
    let isCollection = false
    const staticRouteNames = {}
    Object.keys(STATIC_PAGES).forEach((key) => {
        const page = STATIC_PAGES[key]
        if (page?.path) staticRouteNames[page.path] = page.heading || page.title
    })

    const sectionRoutes = [
        { prefix: '/albums', name: 'Albums', url: `${baseUrl}/` },
    ]
    const matchedSection = sectionRoutes.find((s) =>
        currentPath.startsWith(s.prefix)
    )
    if (matchedSection) {
        breadcrumbItems.push({
            '@type': 'ListItem',
            position: 2,
            name: matchedSection.name,
            item: matchedSection.url,
        })
        if (isArticle) {
            breadcrumbItems.push({
                '@type': 'ListItem',
                position: 3,
                name: metaGet('og:title') || pageTitle,
                item: pageCanonical,
            })
        } else {
            isCollection = true
        }
    } else {
        const matchedPrefix = Object.keys(staticRouteNames).find((p) =>
            currentPath.startsWith(p)
        )
        if (matchedPrefix) {
            breadcrumbItems.push({
                '@type': 'ListItem',
                position: 2,
                name: staticRouteNames[matchedPrefix],
                item: `${baseUrl}${matchedPrefix}`,
            })
        }
    }

    const graph = [
        {
            '@type': 'WebSite',
            '@id': `${baseUrl}/#website`,
            url: `${baseUrl}/`,
            name: data?.siteName || SITE_NAME,
            description: data?.siteDescription || '',
            inLanguage,
            publisher: {
                '@type': 'Person',
                '@id': `${baseUrl}/#author`,
            },
        },
        {
            '@type': 'Person',
            '@id': `${baseUrl}/#author`,
            name: data?.authorName || AUTHOR_NAME,
            url: data?.authorUrl || AUTHOR_URL,
            image: {
                '@type': 'ImageObject',
                '@id': `${baseUrl}/#authorImage`,
                url: `${baseUrl}/icons/icon-192.png`,
                caption: data?.authorName || AUTHOR_NAME,
            },
            sameAs: (data?.socials || []).map((s) => s.url).filter(Boolean),
        },
        {
            '@type': 'BreadcrumbList',
            '@id': `${pageCanonical}#breadcrumb`,
            itemListElement: breadcrumbItems,
        },
    ]

    if (isArticle) {
        const articleSchema = {
            '@type': 'ImageGallery',
            '@id': `${pageCanonical}#article`,
            isPartOf: {
                '@type': 'WebPage',
                '@id': pageCanonical,
            },
            mainEntityOfPage: pageCanonical,
            headline: metaGet('og:title') || pageTitle,
            description: pageDesc,
            image: {
                '@type': 'ImageObject',
                url: pageImg,
                width: 1200,
                height: 630,
            },
            inLanguage,
            breadcrumb: {
                '@id': `${pageCanonical}#breadcrumb`,
            },
            author: { '@id': `${baseUrl}/#author` },
            publisher: { '@id': `${baseUrl}/#author` },
        }

        const pubTime = metaGet('article:published_time')
        if (pubTime) articleSchema.datePublished = pubTime
        const modTime = metaGet('article:modified_time') || pubTime
        if (modTime) articleSchema.dateModified = modTime
        const keywords = metaGet('keywords')
        if (keywords) articleSchema.keywords = keywords
        const section = metaGet('article:section')
        if (section) articleSchema.articleSection = section

        const wordCount = metaGet('article:word_count')
        if (wordCount) articleSchema.wordCount = parseInt(wordCount, 10)
        const readingTime = metaGet('article:reading_time')
        if (readingTime) articleSchema.timeRequired = readingTime

        graph.push(articleSchema)
    } else if (
        currentPath.startsWith('/faq') &&
        STATIC_PAGES?.faq?.sections?.length
    ) {
        graph.push({
            '@type': 'FAQPage',
            '@id': `${pageCanonical}#faq`,
            url: pageCanonical,
            name: pageTitle,
            description: pageDesc,
            isPartOf: { '@id': `${baseUrl}/#website` },
            breadcrumb: { '@id': `${pageCanonical}#breadcrumb` },
            inLanguage,
            mainEntity: STATIC_PAGES.faq.sections.map((sec) => ({
                '@type': 'Question',
                name: sec.title,
                acceptedAnswer: {
                    '@type': 'Answer',
                    text: sec.body,
                },
            })),
        })
    } else {
        const isLensHome =
            currentPath === '/' &&
            data?.initialRouteData?.type === 'lens-gallery'
        const pageNode = {
            '@type': isLensHome
                ? 'ImageGallery'
                : isCollection
                  ? 'CollectionPage'
                  : 'WebPage',
            '@id': pageCanonical,
            url: pageCanonical,
            name: pageTitle,
            description: pageDesc,
            isPartOf: { '@id': `${baseUrl}/#website` },
            breadcrumb: { '@id': `${pageCanonical}#breadcrumb` },
            inLanguage,
        }
        if (
            isLensHome &&
            Array.isArray(data.initialRouteData.items) &&
            data.initialRouteData.items.length > 0
        ) {
            pageNode.mainEntity = {
                '@type': 'ItemList',
                itemListElement: data.initialRouteData.items.map(
                    (item, idx) => ({
                        '@type': 'ListItem',
                        position: idx + 1,
                        name: item.title,
                        url: item.postUrl
                            ? `${baseUrl}${item.postUrl}`
                            : pageCanonical,
                        ...(item.fullUrl ? { image: item.fullUrl } : {}),
                    })
                ),
            }
        }
        graph.push(pageNode)
    }

    return {
        '@context': 'https://schema.org',
        '@graph': graph,
    }
}

module.exports = {
    setOrUpdateMeta,
    setMetaFields,
    applySectionMeta,
    applyStaticPageMetadata,
    applySinglePostMetadata,
    buildJsonLdGraph,
}
