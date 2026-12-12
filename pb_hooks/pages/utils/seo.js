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
const {
    getSiteSettings,
    getStaticPagesMap,
    getPageBySlug,
} = require('./pocket.js')

function resolveDbSeoContext(opts = {}) {
    const dbSite = typeof $app !== 'undefined' ? getSiteSettings() : {}
    const baseUrl =
        opts.baseUrl || getBaseUrl(dbSite.base_url)
    const ogImageSetting = opts.ogImage || dbSite.og_image || '/og-image.png'
    const defaultOgImage = /^https?:\/\//i.test(ogImageSetting)
        ? ogImageSetting
        : `${baseUrl}${ogImageSetting.startsWith('/') ? '' : '/'}${ogImageSetting}`
    return {
        baseUrl,
        siteName: opts.siteName || dbSite.site_title || SITE_NAME,
        siteDescription:
            opts.siteDescription || dbSite.site_description || '',
        authorName: opts.authorName || dbSite.author_name || AUTHOR_NAME,
        authorUrl: opts.authorUrl || dbSite.author_url || AUTHOR_URL,
        twitterHandle:
            opts.twitterHandle || dbSite.twitter_handle || TWITTER_HANDLE,
        ogLocale: opts.ogLocale || dbSite.og_locale || 'en_CA',
        homeSocialsBio: opts.homeSocialsBio || dbSite.home_socials_bio || '',
        defaultOgImage,
    }
}

function parseFaqSectionsFromHtml(html) {
    if (!html || typeof html !== 'string') return []
    const sections = []
    const regex = /<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2[^>]*>|$)/gi
    let match
    while ((match = regex.exec(html)) !== null) {
        const question = extractPreviewText(match[1])
        const answer = extractPreviewText(match[2])
        if (question && answer) {
            sections.push({ title: question, body: answer })
        }
    }
    return sections
}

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
    {
        title,
        ogTitle,
        description,
        url,
        siteName,
        ogImage,
        ogLocale,
        twitterHandle,
        baseUrl,
    }
) {
    const ctx = resolveDbSeoContext({
        siteName,
        ogImage,
        ogLocale,
        twitterHandle,
        baseUrl,
    })
    const ogImg = ctx.defaultOgImage
    const mimeType = ogImg.toLowerCase().includes('.webp')
        ? 'image/webp'
        : ogImg.toLowerCase().includes('.jpg') ||
            ogImg.toLowerCase().includes('.jpeg')
          ? 'image/jpeg'
          : 'image/png'
    setOrUpdateMeta(metadata, 'title', title)
    setMetaFields(metadata, ['og:title', 'twitter:title'], ogTitle)
    setMetaFields(
        metadata,
        ['description', 'og:description', 'twitter:description'],
        description
    )
    setMetaFields(metadata, ['url', 'og:url', 'twitter:url'], url)
    setMetaFields(
        metadata,
        ['og:image', 'og:image:secure_url', 'twitter:image'],
        ogImg
    )
    setOrUpdateMeta(metadata, 'og:image:type', mimeType)
    setOrUpdateMeta(metadata, 'og:site_name', ctx.siteName)
    setOrUpdateMeta(metadata, 'og:locale', ctx.ogLocale)
    setOrUpdateMeta(metadata, 'og:type', 'website')
    setOrUpdateMeta(metadata, 'twitter:site', ctx.twitterHandle)
    setOrUpdateMeta(metadata, 'twitter:creator', ctx.twitterHandle)
}

/**
 * Apply metadata for static and error pages (FAQ, Privacy, Terms, Not Found).
 * @param {Array<Object>} metadata
 * @param {string} pageType - 'faq' | 'privacy' | 'terms' | 'notfound'
 * @param {{ siteName?: string, authorName?: string, ogImage?: string, ogLocale?: string, twitterHandle?: string, baseUrl?: string, pageDef?: Object }} [siteInfo]
 */
function applyStaticPageMetadata(metadata, pageType, siteInfo = {}) {
    if (!metadata || !Array.isArray(metadata)) return
    const ctx = resolveDbSeoContext(siteInfo)
    if (pageType === 'notfound') {
        setMetaFields(
            metadata,
            ['title', 'og:title', 'twitter:title'],
            `404 - Page Not Found | ${ctx.siteName}`
        )
        setOrUpdateMeta(metadata, 'robots', 'noindex, nofollow')
        return
    }

    const factory = STATIC_PAGE_METADATA[pageType]
    if (factory) {
        const baseMeta = factory(ctx.baseUrl, ctx.siteName, ctx.authorName)
        if (siteInfo?.pageDef?.heading) {
            baseMeta.title = `${siteInfo.pageDef.heading} | ${ctx.siteName}`
            baseMeta.ogTitle = baseMeta.title
        }
        if (siteInfo?.pageDef?.description) {
            baseMeta.description = siteInfo.pageDef.description
        }
        if (siteInfo?.pageDef?.coverImageUrl) {
            const rawCover = siteInfo.pageDef.coverImageUrl
            baseMeta.ogImage = /^https?:\/\//i.test(rawCover)
                ? rawCover
                : `${ctx.baseUrl}${rawCover.startsWith('/') ? '' : '/'}${rawCover}`
        } else {
            baseMeta.ogImage = ctx.defaultOgImage
        }
        baseMeta.ogLocale = ctx.ogLocale
        baseMeta.twitterHandle = ctx.twitterHandle
        baseMeta.baseUrl = ctx.baseUrl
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
    const ctx = resolveDbSeoContext(options)
    const siteName = ctx.siteName
    const authorName = ctx.authorName
    const authorUrl = ctx.authorUrl
    const postTitle = singleAlbum.getString('title') || ''
    const baseUrl = ctx.baseUrl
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
    setOrUpdateMeta(metadata, 'og:locale', ctx.ogLocale)

    const rawImgUrl = getImageUrl(singleAlbum)
    const ogImageUrl = rawImgUrl
        ? `${rawImgUrl}?thumb=1200x630`
        : options?.fallbackImageUrl || ctx.defaultOgImage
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
    setOrUpdateMeta(metadata, 'twitter:image:alt', coverAlt)
    setOrUpdateMeta(metadata, 'og:image:width', '1200')
    setOrUpdateMeta(metadata, 'og:image:height', '630')

    const twitterHandle = ctx.twitterHandle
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
        setOrUpdateMeta(metadata, 'og:updated_time', updatedIso)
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
 * Populate SEO/OpenGraph/Twitter metadata for a resolved single diary entry.
 * @param {Object} diaryView
 * @param {Array<Object>} metadata
 * @param {{ siteName?: string, authorName?: string, authorUrl?: string, twitterHandle?: string, ogLocale?: string, fallbackImageUrl?: string }} [options]
 */
function applyDiaryPostMetadata(diaryView, metadata, options = {}) {
    if (!diaryView || !metadata || !Array.isArray(metadata)) return
    const ctx = resolveDbSeoContext(options)
    const siteName = ctx.siteName
    const authorName = ctx.authorName
    const authorUrl = ctx.authorUrl
    const postTitle = diaryView.title || ''
    const baseUrl = ctx.baseUrl
    const canonicalUrl = `${baseUrl}${diaryView.postUrl || ''}`

    setOrUpdateMeta(metadata, 'title', `${postTitle} | ${siteName}`)
    setMetaFields(metadata, ['og:title', 'twitter:title'], postTitle)

    const wordCount = Number(diaryView.wordCount) || 0
    if (wordCount > 0) {
        const readMinutes = Math.max(1, Math.ceil(wordCount / 200))
        setOrUpdateMeta(metadata, 'article:word_count', String(wordCount))
        setOrUpdateMeta(metadata, 'article:reading_time', `PT${readMinutes}M`)
        setOrUpdateMeta(metadata, 'twitter:label1', 'Reading time')
        setOrUpdateMeta(metadata, 'twitter:data1', `${readMinutes} min read`)
    }

    let metaDescription = extractPreviewText(
        diaryView.description || diaryView.content || ''
    )
    if (metaDescription.length > 155) {
        metaDescription =
            metaDescription.slice(0, 155).replace(/\s+\S*$/, '') + '...'
    }
    if (!metaDescription) {
        metaDescription = `Field notes and visual stories by ${authorName}.`
    }

    setMetaFields(
        metadata,
        ['description', 'og:description', 'twitter:description'],
        metaDescription
    )
    setMetaFields(metadata, ['url', 'og:url', 'twitter:url'], canonicalUrl)

    setOrUpdateMeta(metadata, 'og:type', 'article')
    setOrUpdateMeta(metadata, 'og:site_name', siteName)
    setOrUpdateMeta(metadata, 'og:locale', ctx.ogLocale)

    const rawImgUrl = diaryView.coverImageUrl || ''
    const ogImageUrl = rawImgUrl
        ? `${rawImgUrl}?thumb=1200x630`
        : options?.fallbackImageUrl || ctx.defaultOgImage
    const coverAlt =
        diaryView.coverImageAlt || postTitle || 'Diary entry cover image'
    const mimeType = ogImageUrl.toLowerCase().includes('.webp')
        ? 'image/webp'
        : ogImageUrl.toLowerCase().includes('.png')
          ? 'image/png'
          : 'image/jpeg'

    setOrUpdateMeta(metadata, 'og:image', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:secure_url', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:type', mimeType)
    setOrUpdateMeta(metadata, 'twitter:image', ogImageUrl)
    setOrUpdateMeta(metadata, 'og:image:alt', coverAlt)
    setOrUpdateMeta(metadata, 'twitter:image:alt', coverAlt)
    setOrUpdateMeta(metadata, 'og:image:width', '1200')
    setOrUpdateMeta(metadata, 'og:image:height', '630')

    const twitterHandle = ctx.twitterHandle
    setOrUpdateMeta(
        metadata,
        'robots',
        'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    )
    setOrUpdateMeta(metadata, 'twitter:card', 'summary_large_image')
    setOrUpdateMeta(metadata, 'twitter:site', twitterHandle)
    setOrUpdateMeta(metadata, 'twitter:creator', twitterHandle)

    setOrUpdateMeta(metadata, 'author', authorName)
    setOrUpdateMeta(metadata, 'article:author', authorUrl)
    setOrUpdateMeta(metadata, 'article:author:name', authorName)
    setOrUpdateMeta(metadata, 'article:publisher', `${authorUrl}/`)
    setOrUpdateMeta(metadata, 'article:section', 'Diary')

    if (diaryView.dateIso) {
        setOrUpdateMeta(metadata, 'article:published_time', diaryView.dateIso)
    }
    const modIso = diaryView.updatedIso || diaryView.dateIso
    if (modIso) {
        setOrUpdateMeta(metadata, 'article:modified_time', modIso)
        setOrUpdateMeta(metadata, 'og:updated_time', modIso)
    }

    for (let i = metadata.length - 1; i >= 0; i--) {
        if (metadata[i].name === 'article:tag') {
            metadata.splice(i, 1)
        }
    }
    const tagsList = Array.isArray(diaryView.tags) ? diaryView.tags : []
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
    const ctx = resolveDbSeoContext(data || {})
    const baseUrl = ctx.baseUrl
    const pageCanonical = metaGet('og:url') || metaGet('url') || `${baseUrl}/`
    const pageTitle =
        metaGet('title') || metaGet('og:title') || ctx.siteName
    const pageDesc =
        metaGet('description') ||
        metaGet('og:description') ||
        ctx.siteDescription ||
        ''
    const pageImg = metaGet('og:image') || ctx.defaultOgImage
    const currentPath = data?.currentPath || '/'

    const breadcrumbItems = [
        {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${baseUrl}/`,
        },
    ]

    const inLanguage = (metaGet('og:locale') || ctx.ogLocale).replace(
        '_',
        '-'
    )
    let isCollection = false
    const staticRouteNames = {}
    const pagesMap =
        typeof $app !== 'undefined' ? getStaticPagesMap() : STATIC_PAGES
    Object.keys(pagesMap).forEach((key) => {
        const page = pagesMap[key]
        if (page?.path) staticRouteNames[page.path] = page.heading || page.title
    })

    const sectionRoutes = [
        { prefix: '/albums', name: 'Albums', url: `${baseUrl}/` },
        { prefix: '/diary', name: 'Diary', url: `${baseUrl}/diary` },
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

    const sameAsUrls = (
        Array.isArray(data?.socialLinks) && data.socialLinks.length
            ? data.socialLinks
            : data?.socials || []
    )
        .map((s) => s?.url)
        .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u))

    const personNode = {
        '@type': 'Person',
        '@id': `${baseUrl}/#author`,
        name: ctx.authorName,
        url: ctx.authorUrl,
        image: {
            '@type': 'ImageObject',
            '@id': `${baseUrl}/#authorImage`,
            url: `${baseUrl}/icons/icon-192.png`,
            caption: ctx.authorName,
        },
        sameAs: sameAsUrls,
    }
    if (ctx.homeSocialsBio) {
        personNode.description = ctx.homeSocialsBio
    }

    const graph = [
        {
            '@type': 'WebSite',
            '@id': `${baseUrl}/#website`,
            url: `${baseUrl}/`,
            name: ctx.siteName,
            description: ctx.siteDescription,
            inLanguage,
            publisher: {
                '@type': 'Person',
                '@id': `${baseUrl}/#author`,
            },
            potentialAction: {
                '@type': 'SearchAction',
                target: {
                    '@type': 'EntryPoint',
                    urlTemplate: `${baseUrl}/?query={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
            },
        },
        personNode,
        {
            '@type': 'BreadcrumbList',
            '@id': `${pageCanonical}#breadcrumb`,
            itemListElement: breadcrumbItems,
        },
    ]

    if (isArticle) {
        const isDiaryArticle = currentPath.startsWith('/diary')
        const articleSchema = {
            '@type': isDiaryArticle ? 'BlogPosting' : 'ImageGallery',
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

        if (
            !isDiaryArticle &&
            Array.isArray(data?.initialRouteData?.post?.albumImages) &&
            data.initialRouteData.post.albumImages.length > 0
        ) {
            articleSchema.associatedMedia =
                data.initialRouteData.post.albumImages
                    .slice(0, 10)
                    .filter((img) => img && img.fullUrl)
                    .map((img, idx) => ({
                        '@type': 'ImageObject',
                        contentUrl: img.fullUrl,
                        name: `${metaGet('og:title') || pageTitle} photo ${idx + 1}`,
                    }))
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
    } else if (currentPath.startsWith('/faq')) {
        const dbFaq = typeof $app !== 'undefined' ? getPageBySlug('faq') : null
        const parsedFaq = dbFaq?.content
            ? parseFaqSectionsFromHtml(dbFaq.content)
            : []
        const faqSections = parsedFaq.length
            ? parsedFaq
            : dbFaq?.sections?.length
              ? dbFaq.sections
              : STATIC_PAGES?.faq?.sections || []
        if (faqSections.length) {
            graph.push({
                '@type': 'FAQPage',
                '@id': `${pageCanonical}#faq`,
                url: pageCanonical,
                name: pageTitle,
                description: pageDesc,
                isPartOf: { '@id': `${baseUrl}/#website` },
                breadcrumb: { '@id': `${pageCanonical}#breadcrumb` },
                inLanguage,
                mainEntity: faqSections.map((sec) => ({
                    '@type': 'Question',
                    name: sec.title,
                    acceptedAnswer: {
                        '@type': 'Answer',
                        text: sec.body,
                    },
                })),
            })
        }
    } else {
        const isLensHome =
            currentPath === '/' &&
            data?.initialRouteData?.type === 'lens-gallery'
        const isDiaryList =
            currentPath.startsWith('/diary') &&
            data?.initialRouteData?.type === 'diary-list'
        const isAboutPage = currentPath.startsWith('/about')
        const pageNode = {
            '@type': isLensHome
                ? 'ImageGallery'
                : isAboutPage
                  ? 'AboutPage'
                  : isCollection || isDiaryList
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
        if (isAboutPage) {
            pageNode.mainEntity = { '@id': `${baseUrl}/#author` }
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
        } else if (
            isDiaryList &&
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
                        ...(item.coverImageUrl
                            ? { image: item.coverImageUrl }
                            : {}),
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
    applyDiaryPostMetadata,
    buildJsonLdGraph,
}
