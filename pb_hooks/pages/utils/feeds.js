const { SITE_NAME, AUTHOR_NAME, STATIC_PAGES } = require('./constants.js')
const {
    getRecordString,
    getBaseUrl,
    getImageUrl,
    getPostUrl,
    getPostDateRaw,
    slugifyTitle,
    toNoCookie,
    extractPreviewText,
    extractPostTags,
    escapeXml,
    escapeCdata,
    safeToIsoString,
} = require('./format.js')
const { getAllPosts, getDiaries, getSiteSettings } = require('./pocket.js')

function formatSitemapIsoDate(rawDate) {
    return (safeToIsoString(rawDate) || new Date().toISOString()).replace(
        /\.\d{3}Z$/,
        'Z'
    )
}

function logFeedError(message, err) {
    if (typeof $app !== 'undefined' && $app?.logger) {
        $app.logger().error(message, 'error', err)
    }
}

/**
 * Build the RSS 2.0 XML feed for published albums.
 * @param {{ getPosts?: Function, siteSettings?: Object }} [options]
 * @returns {string}
 */
function buildRssFeedXml(options = {}) {
    const site = options.siteSettings || getSiteSettings()
    const siteName = site.site_title || SITE_NAME
    const authorName = site.author_name || AUTHOR_NAME
    const baseUrl = getBaseUrl(site.base_url)
    const fetchPosts =
        options.getPosts ||
        (() => getAllPosts('albums', '-manualPublishDate,-updated'))
    const fetchDiaries = options.getDiaries || (() => getDiaries({ limit: 50 }))

    let posts = []
    try {
        posts = (fetchPosts() || []).map((p) => ({
            record: p,
            isDiary: false,
            date: new Date(getPostDateRaw(p, false) || Date.now()),
        }))
    } catch (err) {
        logFeedError('Error loading albums for RSS', err)
    }

    try {
        const diaryItems = (fetchDiaries() || []).map((d) => ({
            record: d,
            isDiary: true,
            date: new Date(getPostDateRaw(d, false) || Date.now()),
        }))
        posts = posts.concat(diaryItems)
    } catch (err) {
        logFeedError('Error loading diaries for RSS', err)
    }

    posts.sort((a, b) => b.date.getTime() - a.date.getTime())

    const feedTitle = siteName
    const feedLink = `${baseUrl}/`
    const selfLink = `${baseUrl}/rss.xml`
    const buildDate = new Date().toUTCString()
    const description =
        site.site_description ||
        `${feedTitle} — Visual stories and photography albums by ${authorName}.`

    const items = posts
        .map(({ record: post, isDiary, date }) => {
            const pubDate = date.toUTCString()
            const title = getRecordString(post, 'title') || 'Untitled'
            const postLink = isDiary
                ? `${baseUrl}/diary/${encodeURIComponent(slugifyTitle(title) || 'entry')}/${encodeURIComponent(post.id)}`
                : `${baseUrl}${getPostUrl(post.id, title, false)}`

            const rawPreviewContent =
                getRecordString(post, 'description') ||
                getRecordString(post, 'content')
            const rawFullContent =
                getRecordString(post, 'content') ||
                getRecordString(post, 'description')
            const preview = extractPreviewText(rawPreviewContent)
            const postDesc =
                preview.substring(0, 300) + (preview.length > 300 ? '...' : '')
            const fullContent = toNoCookie(rawFullContent)
            const imgUrl = getImageUrl(post)

            const tags = [
                isDiary ? 'Diary' : 'Photography',
                ...extractPostTags(post, false),
            ]
            const categoriesXml = tags
                .map(
                    (t) =>
                        `      <category><![CDATA[${escapeCdata(t)}]]></category>`
                )
                .join('\n')

            let mediaXml = ''
            if (imgUrl) {
                const mime = imgUrl.endsWith('.webp')
                    ? 'image/webp'
                    : imgUrl.endsWith('.png')
                      ? 'image/png'
                      : 'image/jpeg'
                mediaXml = `
      <media:content url="${escapeXml(imgUrl)}" medium="image" />
      <media:thumbnail url="${escapeXml(imgUrl)}" />
      <enclosure url="${escapeXml(imgUrl)}" type="${escapeXml(mime)}" length="0" />`
            }

            return `
    <item>
      <title><![CDATA[${escapeCdata(title)}]]></title>
      <link>${escapeXml(postLink)}</link>
      <guid isPermaLink="true">${escapeXml(postLink)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <dc:creator><![CDATA[${escapeCdata(authorName)}]]></dc:creator>
${categoriesXml}
      <description><![CDATA[${escapeCdata(postDesc)}]]></description>
      <content:encoded><![CDATA[${escapeCdata(fullContent)}]]></content:encoded>${mediaXml}
    </item>`
        })
        .join('')

    return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(feedTitle)}</title>
    <link>${escapeXml(feedLink)}</link>
    <description>${escapeXml(description)}</description>
    <language>en-ca</language>
    <lastBuildDate>${escapeXml(buildDate)}</lastBuildDate>
    <managingEditor>${escapeXml(authorName)}</managingEditor>
    <webMaster>${escapeXml(authorName)}</webMaster>
    <image>
      <url>${escapeXml(baseUrl)}/icons/icon-192.png</url>
      <title>${escapeXml(feedTitle)}</title>
      <link>${escapeXml(feedLink)}</link>
    </image>
    <atom:link href="${escapeXml(selfLink)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`
}

/**
 * Build the XML sitemap for static pages and album entries.
 * @param {{ albums?: Array<Object>, baseUrl?: string }} sitemapData
 * @returns {string}
 */
function buildSitemapXml(sitemapData = {}) {
    const albumRecords = sitemapData.albums || []
    const diaryRecords = sitemapData.diaries || []
    const site =
        typeof $app !== 'undefined' ? getSiteSettings() : {}
    const siteBaseUrl =
        sitemapData.baseUrl || getBaseUrl(site.base_url)

    const latestAlbumUpdate =
        albumRecords.length > 0
            ? formatSitemapIsoDate(
                  getRecordString(albumRecords[0], 'updated') ||
                      getRecordString(albumRecords[0], 'created')
              )
            : formatSitemapIsoDate()
    const latestDiaryUpdate =
        diaryRecords.length > 0
            ? formatSitemapIsoDate(
                  getRecordString(diaryRecords[0], 'updated') ||
                      getRecordString(diaryRecords[0], 'created')
              )
            : latestAlbumUpdate

    const pagesSource = sitemapData.staticPages || STATIC_PAGES
    const staticPages = [
        {
            loc: `${siteBaseUrl}/`,
            lastmod: latestAlbumUpdate,
            priority: '1.00',
            changefreq: 'weekly',
        },
        {
            loc: `${siteBaseUrl}/diary`,
            lastmod: latestDiaryUpdate,
            priority: '0.85',
            changefreq: 'weekly',
        },
        ...Object.keys(pagesSource).map((key) => {
            const p = pagesSource[key]
            const rawCover = p?.coverImageUrl || ''
            const coverLoc = rawCover
                ? /^https?:\/\//i.test(rawCover)
                    ? rawCover
                    : `${siteBaseUrl}${rawCover.startsWith('/') ? '' : '/'}${rawCover}`
                : ''
            return {
                loc: `${siteBaseUrl}${p.path || `/${key}`}`,
                lastmod: p?.updated
                    ? formatSitemapIsoDate(p.updated)
                    : latestAlbumUpdate,
                priority: key === 'faq' ? '0.60' : '0.30',
                changefreq: key === 'faq' ? 'monthly' : 'yearly',
                image: coverLoc
                    ? {
                          loc: coverLoc,
                          title: p.heading || key,
                          caption: p.coverImageAlt || p.heading || key,
                      }
                    : null,
            }
        }),
    ]

    const renderUrl = ({ loc, lastmod, changefreq, priority, image }) => {
        let xml = `  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>${escapeXml(changefreq)}</changefreq>
    <priority>${escapeXml(priority)}</priority>`
        if (image && image.loc) {
            xml += `
    <image:image>
      <image:loc>${escapeXml(image.loc)}</image:loc>`
            if (image.title) {
                xml += `
      <image:title>${escapeXml(image.title)}</image:title>`
            }
            if (image.caption) {
                xml += `
      <image:caption>${escapeXml(image.caption)}</image:caption>`
            }
            xml += `
    </image:image>`
        }
        xml += `\n  </url>`
        return xml
    }

    const xmlStaticPages = staticPages.map(renderUrl).join('\n')
    const xmlAlbums = albumRecords
        .filter((post) => post && post.id)
        .map((post) => {
            const imgUrl = getImageUrl(post)
            const postTitle = getRecordString(post, 'title') || 'Untitled'
            const coverAlt = getRecordString(post, 'coverImageAlt') || postTitle
            return renderUrl({
                loc: `${siteBaseUrl}${getPostUrl(post.id, postTitle, false)}`,
                lastmod: formatSitemapIsoDate(
                    getRecordString(post, 'updated') ||
                        getRecordString(post, 'created')
                ),
                changefreq: 'weekly',
                priority: '0.80',
                image: imgUrl
                    ? { loc: imgUrl, title: postTitle, caption: coverAlt }
                    : null,
            })
        })
        .join('\n')

    const xmlDiaries = diaryRecords
        .filter((post) => post && post.id)
        .map((post) => {
            const imgUrl = getImageUrl(post)
            const postTitle = getRecordString(post, 'title') || 'Untitled'
            const coverAlt = getRecordString(post, 'coverImageAlt') || postTitle
            const slug = slugifyTitle(postTitle) || 'entry'
            return renderUrl({
                loc: `${siteBaseUrl}/diary/${encodeURIComponent(slug)}/${encodeURIComponent(post.id)}`,
                lastmod: formatSitemapIsoDate(
                    getRecordString(post, 'updated') ||
                        getRecordString(post, 'created')
                ),
                changefreq: 'monthly',
                priority: '0.75',
                image: imgUrl
                    ? { loc: imgUrl, title: postTitle, caption: coverAlt }
                    : null,
            })
        })
        .join('\n')

    const sections = [xmlStaticPages, xmlAlbums, xmlDiaries]
        .filter(Boolean)
        .join('\n')

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sections}
</urlset>`
}

/**
 * Build the XML sitemap index referencing `/sitemap.xml`.
 * @param {{ latestUpdateRaw?: string|null, baseUrl?: string }} indexData
 * @returns {string}
 */
function buildSitemapIndexXml(indexData = {}) {
    const siteBaseUrl = indexData.baseUrl || getBaseUrl()
    const latestUpdate = formatSitemapIsoDate(indexData.latestUpdateRaw)

    return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${escapeXml(siteBaseUrl)}/sitemap.xml</loc>
    <lastmod>${escapeXml(latestUpdate)}</lastmod>
  </sitemap>
</sitemapindex>`
}

module.exports = {
    formatSitemapIsoDate,
    buildRssFeedXml,
    buildSitemapXml,
    buildSitemapIndexXml,
}
