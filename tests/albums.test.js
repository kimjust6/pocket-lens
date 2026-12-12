const { describe, it } = require('node:test')
const assert = require('node:assert/strict')

const {
    getReadingStats,
    extractPostBadges,
    resolvePostImage,
    resolvePostImageSrcset,
    normalizePostRecord,
} = require('../pb_hooks/pages/utils/format.js')
const { getPostTypeConfig } = require('../pb_hooks/pages/utils/constants.js')
const {
    formatPostViewModel,
    serializePostCard,
    prepareAlbumsViewData,
    prepareAlbumSingleViewData,
    buildLayoutContext,
    getLensAlbumsPayload,
    getNavbarLinks,
    getSocialLinks,
    getSiteSettings,
    getStaticPagesMap,
    getPageBySlug,
    getDiaries,
    getDiaryById,
    getDiariesPayload,
    prepareDiarySingleViewData,
} = require('../pb_hooks/pages/utils/albums.js')
const {
    extractAlbumImagesFromHtml,
    buildAlbumImageUrls,
} = require('../pb_hooks/pages/utils/albumScraper.js')
const { applySinglePostMetadata } = require('../pb_hooks/pages/utils/seo.js')
const {
    resolveAlbumSort,
    getAdjacentPosts,
    getAdjacentLabels,
} = require('../pb_hooks/pages/utils/pocket.js')

function makeRecord(id, fields, collectionName = 'albums') {
    return {
        id,
        collectionName,
        collectionId: 'col_1',
        getString(key) {
            return fields[key] != null ? String(fields[key]) : ''
        },
    }
}

describe('album format & view-model helpers', () => {
    it('computes reading stats across album description and content', () => {
        const words250 = Array(250).fill('word').join(' ')
        const albumRec = makeRecord('b1', {
            description: `<p>${words250}</p>`,
            content: `<p>${words250}</p>`,
        })
        const stats = getReadingStats(albumRec, false)
        assert.equal(stats.wordCount, 500)
        assert.equal(stats.readingTime, '3 min read')
        assert.deepEqual(getReadingStats(albumRec, false, words250), stats)

        const emptyAlbum = makeRecord('b2', { description: '', content: '' })
        assert.equal(
            getReadingStats(emptyAlbum, false).readingTime,
            '1 min read'
        )
    })

    it('extracts badges for album tags', () => {
        const albumRec = makeRecord('b1', { tags: 'JS ; PocketBase ; ' })
        assert.deepEqual(extractPostBadges(albumRec, false), [
            { text: 'JS', query: 'JS' },
            { text: 'PocketBase', query: 'PocketBase' },
        ])
    })

    it('resolves post images with thumb spec or fallbacks', () => {
        const withCover = makeRecord('b1', { coverImage: 'hero.webp' })
        assert.match(
            resolvePostImage(withCover, false, '350x0'),
            /\/api\/files\/col_1\/b1\/hero\.webp\?thumb=350x0$/
        )

        const noCover = makeRecord('b2', {})
        assert.equal(resolvePostImage(noCover, false, '800x0'), null)
        assert.equal(resolvePostImageSrcset(noCover), null)

        const srcset = resolvePostImageSrcset(withCover)
        assert.match(srcset, /350x0 350w/)
        assert.match(srcset, /800x0 800w/)
        assert.match(srcset, /1000x0 1000w/)
    })

    it('formats view models, strips rawRecord on serializePostCard, and splits homepage hero/grid', () => {
        const p1 = makeRecord('id1', {
            title: 'First Post',
            description: '<p>Alpha</p>',
            manualPublishDate: '2026-11-01 10:00:00',
        })
        const p2 = makeRecord('id2', {
            title: 'Second Post',
            description: '<p>Beta</p>',
            manualPublishDate: '2026-10-01 10:00:00',
        })

        const vm = formatPostViewModel(p1, true, false)
        assert.ok(vm.rawRecord)
        const card = serializePostCard(vm)
        assert.equal(card.rawRecord, undefined)
        assert.equal(card.link, '/albums/first-post/id1')

        const metadata = []
        const homeView = prepareAlbumsViewData(
            { items: [p1, p2] },
            true,
            false,
            {},
            null,
            { metadata }
        )
        assert.equal(homeView.heroPost.id, 'id1')
        assert.equal(homeView.gridPosts.length, 1)
        assert.equal(homeView.gridPosts[0].id, 'id2')

        const searchMeta = []
        const emptySearch = prepareAlbumsViewData(
            { items: [] },
            false,
            false,
            { query: 'alps' },
            null,
            { metadata: searchMeta }
        )
        assert.equal(emptySearch.hasNoSearchResults, true)
        assert.equal(
            searchMeta.find((m) => m.name === 'robots')?.content,
            'noindex, follow'
        )
        assert.equal(
            searchMeta.find((m) => m.name === 'og:site_name')?.content,
            "frame | frank's portfolio"
        )
        assert.equal(
            searchMeta.find((m) => m.name === 'title')?.content,
            'Search: "alps" | frame | frank\'s portfolio'
        )

        const devMeta = []
        prepareAlbumsViewData({ items: [p1] }, false, false, {}, null, {
            metadata: devMeta,
        })
        assert.equal(
            devMeta.find((m) => m.name === 'og:title')?.content,
            "Through Frank's Frame"
        )

        const page2Meta = []
        prepareAlbumsViewData(
            { items: [p1] },
            false,
            false,
            { page: '2' },
            null,
            { metadata: page2Meta }
        )
        assert.equal(
            page2Meta.find((m) => m.name === 'title')?.content,
            'Frame Albums | Frank Huang - Page 2'
        )
        assert.match(
            page2Meta.find((m) => m.name === 'og:url')?.content || '',
            /\/albums\?page=2$/
        )
    })

    it('applies single post metadata cleanly without duplicate article:tag entries', () => {
        const longText = Array(40).fill('photography').join(' ')
        const rec = makeRecord('b9', {
            title: 'Alpine Dawn',
            description: `<p>${longText}</p>`,
            tags: 'Mountains; Sunrise',
            manualPublishDate: '2026-11-20T12:00:00Z',
            updated: '2026-11-21T12:00:00Z',
        })
        const metadata = [{ name: 'article:tag', content: 'stale-tag' }]
        applySinglePostMetadata(rec, false, metadata)

        const tags = metadata
            .filter((m) => m.name === 'article:tag')
            .map((m) => m.content)
        assert.deepEqual(tags, ['Mountains', 'Sunrise'])
        const desc = metadata.find((m) => m.name === 'description')?.content
        assert.ok(desc.length <= 158 && desc.endsWith('...'))

        const badDateRec = makeRecord('b10', {
            title: 'Bad Date',
            description: '<p>Hi</p>',
            manualPublishDate: 'not-a-date',
            updated: 'bad',
        })
        assert.doesNotThrow(() =>
            applySinglePostMetadata(badDateRec, false, [])
        )
    })

    it('normalizes album records uniformly', () => {
        assert.equal(getPostTypeConfig().collection, 'albums')

        const albumRec = makeRecord('b2', {
            title: 'Typed Post',
            description: '<p>One</p>',
            content: '<p>Two</p>',
            manualPublishDate: '2026-12-01',
        })
        const normAlbum = normalizePostRecord(albumRec)
        assert.equal(normAlbum.postType, 'albums')
        assert.equal(normAlbum.isClimbing, false)
        assert.equal(normAlbum.secondaryContent, '<p>Two</p>')
    })

    it('supports dependency injection in prepareAlbumSingleViewData without global $app', () => {
        const rec = makeRecord('b99', {
            title: 'Injected Post',
            description: '<p>Desc</p>',
            content: '<p>Hello</p>',
            manualPublishDate: '2026-12-01T10:00:00Z',
        })
        const tracked = []
        const view = prepareAlbumSingleViewData(
            null,
            false,
            { id: 'b99' },
            { metadata: [] },
            null,
            {
                getById: (id) => (id === 'b99' ? rec : null),
                getAdjacent: () => ({ prev: null, next: null }),
                trackEvent: (name, params) => tracked.push({ name, params }),
            }
        )

        assert.equal(view.id, 'b99')
        assert.equal(view.title, 'Injected Post')
        assert.equal(view.cleanContent, '<p>Hello</p>')
        assert.equal(tracked.length, 1)
        assert.equal(tracked[0].name, 'view_item')
    })

    it('assembles layout context with LCP preload and appConfig', () => {
        const ctx = buildLayoutContext({
            siteName: 'Frame',
            metadata: [],
            initialRouteData: {
                type: 'post-detail',
                post: {
                    imageUrl: '/img.webp?thumb=1000x0',
                    imageSrcset: '/img.webp?thumb=350x0 350w',
                },
            },
        })
        assert.equal(ctx.lcpPreload.href, '/img.webp?thumb=1000x0')
        assert.equal(ctx.lcpPreload.sizes, '(max-width: 1024px) 100vw, 896px')
        assert.equal(ctx.appConfig.staticPages.length, 4)
    })

    it('filters navbar links to safe URLs, resolves target, and preserves order', () => {
        const links = getNavbarLinks({
            bypassCache: true,
            findRecords: () => [
                { text: 'Portfolio', link: 'https://www.jkim.win' },
                { text: 'FAQ', link: '/faq' },
                {
                    text: 'External Self',
                    link: 'https://example.com',
                    target: '_self',
                },
                {
                    text: 'Internal Blank',
                    link: '/about',
                    target: '_blank',
                },
                { text: 'XSS', link: 'javascript:alert(1)' },
                { text: 'Proto', link: '//evil.example/x' },
                { text: 'Empty', link: '' },
            ],
        })
        assert.deepEqual(links, [
            {
                name: 'Portfolio',
                url: 'https://www.jkim.win',
                target: '_blank',
            },
            { name: 'FAQ', url: '/faq', target: '_self' },
            {
                name: 'External Self',
                url: 'https://example.com',
                target: '_self',
            },
            { name: 'Internal Blank', url: '/about', target: '_blank' },
        ])
    })

    it('merges site_settings overrides with defaults', () => {
        const settings = getSiteSettings({
            bypassCache: true,
            findRecords: () => [
                { name: 'site_title', value: 'Custom Title' },
                { name: 'navbar_subtitle', value: 'Custom Subtitle' },
                { name: 'empty_val', value: '' },
            ],
        })
        assert.equal(settings.site_title, 'Custom Title')
        assert.equal(settings.navbar_subtitle, 'Custom Subtitle')
        assert.equal(settings.navbar_title, "Through Frank's Frame")
        assert.equal(settings.twitter_handle, '@MatchaLatteTea')
        assert.equal(
            settings.footer_text,
            `© ${new Date().getFullYear()} Frank H. All rights reserved.`
        )

        const customFooter = getSiteSettings({
            bypassCache: true,
            findRecords: () => [
                { name: 'footer_text', value: 'Custom Footer Text' },
            ],
        })
        assert.equal(customFooter.footer_text, 'Custom Footer Text')
    })

    it('loads social links from social_links and home_socials_* from site_settings', () => {
        const links = getSocialLinks({
            bypassCache: true,
            findRecords: () => [
                {
                    text: 'Instagram',
                    link: 'https://www.instagram.com/ilyfrankh/',
                    target: '_blank',
                    svg: '<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><path d="M12 2L2 7"/></svg>',
                },
                {
                    text: 'Custom',
                    link: 'https://example.com',
                    target: '_blank',
                    svg: '/icons/custom.svg',
                },
                { text: 'Unsafe', link: 'javascript:alert(1)' },
            ],
        })
        assert.deepEqual(links, [
            {
                name: 'Instagram',
                url: 'https://www.instagram.com/ilyfrankh/',
                target: '_blank',
                svg: '<svg viewBox="0 0 24 24"><path d="M12 2L2 7"/></svg>',
            },
            {
                name: 'Custom',
                url: 'https://example.com',
                target: '_blank',
                svg: '/icons/custom.svg',
            },
        ])

        const settings = getSiteSettings({
            bypassCache: true,
            findRecords: () => [
                { name: 'home_socials_title', value: 'Connect' },
                { name: 'home_socials_name', value: 'Frank' },
                { name: 'home_socials_bio', value: 'Custom bio' },
            ],
        })
        assert.equal(settings.home_socials_title, 'Connect')
        assert.equal(settings.home_socials_name, 'Frank')
        assert.equal(settings.home_socials_bio, 'Custom bio')

        const ctx = buildLayoutContext({
            socialLinks: links,
            homeSocialsTitle: settings.home_socials_title,
            homeSocialsName: settings.home_socials_name,
            homeSocialsBio: settings.home_socials_bio,
        })
        assert.deepEqual(ctx.appConfig.socialLinks, links)
        assert.equal(ctx.appConfig.homeSocialsTitle, 'Connect')
        assert.equal(ctx.appConfig.homeSocialsName, 'Frank')
        assert.equal(ctx.appConfig.homeSocialsBio, 'Custom bio')
    })

    it('loads pages by slug, sanitizes HTML content, and falls back to STATIC_PAGES', () => {
        const pagesMap = getStaticPagesMap({
            bypassCache: true,
            findRecords: () => [
                {
                    id: 'page123',
                    collectionId: 'pages',
                    slug: 'about',
                    title: 'About Frank',
                    description: 'Custom about description',
                    content:
                        '<p>Hello <strong>world</strong></p><script>alert(1)</script><img src="x" onerror="alert(2)">',
                    coverImage: 'hero.jpg',
                    coverImageAlt: 'Portrait',
                },
                {
                    id: 'bad1',
                    slug: '../etc/passwd',
                    title: 'Invalid Slug',
                    content: '<p>ignored</p>',
                },
            ],
        })

        assert.equal(pagesMap.about.heading, 'About Frank')
        assert.equal(pagesMap.about.description, 'Custom about description')
        assert.equal(
            pagesMap.about.content,
            '<p>Hello <strong>world</strong></p><img src="x">'
        )
        assert.equal(
            pagesMap.about.coverImageUrl,
            '/api/files/pages/page123/hero.jpg'
        )
        assert.equal(pagesMap.about.coverImageAlt, 'Portrait')
        assert.equal(pagesMap['../etc/passwd'], undefined)

        // Built-in fallback preserved for pages not overridden in DB
        assert.equal(pagesMap.faq.heading, 'Frequently Asked Questions')
        assert.equal(pagesMap.faq.content, '')
        assert.ok(Array.isArray(pagesMap.faq.sections))

        // getPageBySlug resolves DB override, fallback, and empty/unknown slugs safely
        const aboutPage = getPageBySlug('ABOUT', {
            bypassCache: true,
            findRecords: () => [
                {
                    id: 'page123',
                    slug: 'about',
                    title: 'About Me',
                    content: '<p>Bio</p>',
                },
            ],
        })
        assert.equal(aboutPage.heading, 'About Me')
        assert.equal(aboutPage.content, '<p>Bio</p>')

        const emptyPage = getPageBySlug('')
        assert.equal(emptyPage.heading, '')
        assert.deepEqual(emptyPage.sections, [])
    })

    it('loads displayed diaries, filters by query, and prepares single diary view data', () => {
        const mockRecords = [
            {
                id: 'd1',
                collectionId: 'diaries',
                title: 'Morning Coffee in Kyoto',
                description: '',
                content:
                    '<p>Quiet streets and pour-over coffee.</p><script>evil()</script>',
                coverImage: 'kyoto.jpg',
                tags: 'travel;kyoto',
                manualPublishDate: '2026-10-01 09:00:00.000Z',
                isDisplayed: true,
            },
            {
                id: 'd2',
                collectionId: 'diaries',
                title: 'Draft Entry',
                content: '<p>Should stay hidden</p>',
                isDisplayed: false,
            },
            {
                id: 'd3',
                collectionId: 'diaries',
                title: 'Rainy Walk',
                description: 'A walk in the rain',
                content: '<p>Umbrellas everywhere.</p>',
                tags: 'street',
                manualPublishDate: '2026-09-15 12:00:00.000Z',
                isDisplayed: true,
            },
        ]

        const displayed = getDiaries({
            findRecords: () => mockRecords,
        })
        assert.deepEqual(
            displayed.map((r) => r.id),
            ['d1', 'd3']
        )

        const searched = getDiaries({
            query: 'kyoto',
            findRecords: () => mockRecords,
        })
        assert.deepEqual(
            searched.map((r) => r.id),
            ['d1']
        )

        const payload = getDiariesPayload({ records: displayed })
        assert.equal(payload.items.length, 2)
        assert.equal(
            payload.items[0].postUrl,
            '/diary/morning-coffee-in-kyoto/d1'
        )
        assert.equal(
            payload.items[0].description,
            'Quiet streets and pour-over coffee.'
        )
        assert.equal(
            payload.items[0].thumbUrl,
            '/api/files/diaries/d1/kyoto.jpg?thumb=600x0'
        )

        const searchedPayload = getDiariesPayload({
            query: '<b>kyoto</b>',
            findRecords: () => mockRecords,
        })
        assert.equal(searchedPayload.query, 'kyoto')
        assert.deepEqual(
            searchedPayload.items.map((item) => item.id),
            ['d1']
        )
        assert.deepEqual(payload.items[0].tags, ['travel', 'kyoto'])

        assert.equal(
            getDiaryById('d2', {
                findById: (id) => mockRecords.find((r) => r.id === id),
            }),
            null
        )

        const detail = prepareDiarySingleViewData(
            null,
            { id: 'd1' },
            {
                findById: (id) => mockRecords.find((r) => r.id === id),
                findRecords: () => mockRecords,
            }
        )
        assert.equal(detail.title, 'Morning Coffee in Kyoto')
        assert.equal(
            detail.content,
            '<p>Quiet streets and pour-over coffee.</p>'
        )
        assert.equal(detail.nextPost, null)
        assert.equal(detail.prevPost.id, 'd3')
        assert.equal(detail.prevPost.link, '/diary/rainy-walk/d3')
    })

    it('extracts album cover from Google Photos or og:image when coverImage is empty', () => {
        const gpHtml =
            '<meta property="og:image" content="https://lh3.googleusercontent.com/pw/AP1GczTest123=w600-h315-p-k">'
        const extractedImages = extractAlbumImagesFromHtml(gpHtml)
        assert.deepEqual(extractedImages[0], {
            thumbUrl:
                'https://lh3.googleusercontent.com/pw/AP1GczTest123=w400-no',
            fullUrl:
                'https://lh3.googleusercontent.com/pw/AP1GczTest123=w1080-no',
            downloadUrl: 'https://lh3.googleusercontent.com/pw/AP1GczTest123=d',
        })
        assert.deepEqual(
            buildAlbumImageUrls(
                'https://lh3.googleusercontent.com/pw/AP1GczTest123'
            ),
            extractedImages[0]
        )

        const rec = makeRecord(
            'a1',
            {
                title: 'Album Post',
                description: '<p>Cover description</p>',
                content: '<p>Photos</p>',
                googlePhotosUrl: 'https://photos.app.goo.gl/example',
            },
            'albums'
        )
        const albums = getLensAlbumsPayload({
            getAlbumPosts: () => [rec],
            httpSend: () => ({ statusCode: 200, raw: gpHtml }),
        })
        assert.equal(albums.length, 1)
        assert.equal(albums[0].description, 'Cover description')
        assert.equal(
            albums[0].thumbUrl,
            'https://lh3.googleusercontent.com/pw/AP1GczTest123=w400-no'
        )
        assert.equal(
            albums[0].fullUrl,
            'https://lh3.googleusercontent.com/pw/AP1GczTest123=w1080-no'
        )
    })

    it('resolves album_sort setting with most recent first as default', () => {
        const defaults = getSiteSettings()
        assert.equal(defaults.album_sort, 'newest')

        assert.equal(resolveAlbumSort(), '-manualPublishDate,-created')
        assert.equal(resolveAlbumSort(''), '-manualPublishDate,-created')
        assert.equal(resolveAlbumSort('newest'), '-manualPublishDate,-created')
        assert.equal(resolveAlbumSort('unknown'), '-manualPublishDate,-created')
        assert.equal(resolveAlbumSort('oldest'), '+manualPublishDate,+created')
        assert.equal(
            resolveAlbumSort('title_asc'),
            '+title,-manualPublishDate,-created'
        )
        assert.equal(
            resolveAlbumSort('title_desc'),
            '-title,-manualPublishDate,-created'
        )
        assert.equal(
            resolveAlbumSort('sort_order'),
            '+sortOrder,-manualPublishDate,-created'
        )
        assert.equal(
            resolveAlbumSort('custom'),
            '+sortOrder,-manualPublishDate,-created'
        )
        assert.equal(
            resolveAlbumSort('sort_order_desc'),
            '-sortOrder,-manualPublishDate,-created'
        )
    })

    it('computes adjacent posts and labels according to album_sort order', () => {
        const recs = [
            makeRecord('1', { title: 'First' }),
            makeRecord('2', { title: 'Second' }),
            makeRecord('3', { title: 'Third' }),
        ]

        const newestAdj = getAdjacentPosts(recs[1], false, {
            records: recs,
            sortOrder: 'newest',
        })
        assert.equal(newestAdj.next.id, '1')
        assert.equal(newestAdj.prev.id, '3')
        assert.equal(newestAdj.leftLabel, 'Newer Post')
        assert.equal(newestAdj.rightLabel, 'Older Post')

        const oldestAdj = getAdjacentPosts(recs[1], false, {
            records: recs,
            sortOrder: 'oldest',
        })
        assert.equal(oldestAdj.next.id, '1')
        assert.equal(oldestAdj.prev.id, '3')
        assert.equal(oldestAdj.leftLabel, 'Older Post')
        assert.equal(oldestAdj.rightLabel, 'Newer Post')

        const customAdj = getAdjacentPosts(recs[1], false, {
            records: recs,
            sortOrder: 'sort_order',
        })
        assert.equal(customAdj.leftLabel, 'Previous Post')
        assert.equal(customAdj.rightLabel, 'Next Post')

        assert.deepEqual(getAdjacentLabels('title_asc', false), {
            leftLabel: 'Previous Post',
            rightLabel: 'Next Post',
        })
    })
})
