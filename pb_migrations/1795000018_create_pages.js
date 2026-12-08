/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('pages')
        } catch (_) {}

        if (!collection) {
            collection = new Collection({
                name: 'pages',
                type: 'base',
                fields: [
                    {
                        name: 'slug',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'title',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'description',
                        type: 'text',
                    },
                    {
                        name: 'content',
                        type: 'editor',
                    },
                    {
                        name: 'coverImage',
                        type: 'file',
                        maxSelect: 1,
                        maxSize: 10485760,
                        mimeTypes: [
                            'image/jpeg',
                            'image/png',
                            'image/webp',
                            'image/gif',
                        ],
                    },
                    {
                        name: 'coverImageAlt',
                        type: 'text',
                    },
                    {
                        name: 'isDisplayed',
                        type: 'bool',
                    },
                    {
                        name: 'created',
                        type: 'autodate',
                        onCreate: true,
                        onUpdate: false,
                    },
                    {
                        name: 'updated',
                        type: 'autodate',
                        onCreate: true,
                        onUpdate: true,
                    },
                ],
                indexes: [
                    'CREATE UNIQUE INDEX `idx_pages_slug` ON `pages` (`slug`)',
                    'CREATE INDEX `idx_pages_displayed_slug` ON `pages` (`isDisplayed`, `slug`)',
                ],
                listRule: '',
                viewRule: '',
                createRule: null,
                updateRule: null,
                deleteRule: null,
            })
            app.save(collection)
        }

        const defaults = [
            {
                slug: 'about',
                title: 'About',
                description:
                    "About Through Frank's Frame — photography portfolio and visual gallery by Frank Huang.",
                content:
                    "<h2>Through Frank's Frame</h2><p>A photography portfolio and visual gallery by Frank Huang, featuring curated photo albums and visual stories.</p>",
            },
            {
                slug: 'faq',
                title: 'Frequently Asked Questions',
                description:
                    "Frequently asked questions about Frank Huang's photography portfolio, photo albums, and site stack.",
                content:
                    '<h2>What is this site?</h2><p>A photography portfolio and visual gallery by Frank Huang, featuring curated photo albums and visual stories.</p><h2>What stack powers it?</h2><p>Built with PocketBase, PocketPages (EJS + server-side JS hooks), Tailwind CSS, DaisyUI, and progressive Vue 3 SPA navigation.</p><h2>Can I subscribe via RSS?</h2><p>Yes. Use /rss.xml to subscribe to new photo albums and updates.</p>',
            },
            {
                slug: 'privacy',
                title: 'Privacy Policy',
                description:
                    "Privacy Policy for Through Frank's Frame — analytics, cookies, and third-party embed practices.",
                content:
                    '<h2>Analytics &amp; Telemetry</h2><p>This site uses Google Analytics 4 with IP anonymization enabled (anonymize_ip) and Google Signals / ad personalization disabled. Search terms are sanitized before logging to exclude emails, URLs, or credentials.</p><h2>Cookies &amp; Local Storage</h2><p>A functional theme preference cookie and localStorage entry ("dark" or "nord") are stored to preserve your selected color theme across visits.</p><h2>Third-Party Embeds</h2><p>Embedded videos use youtube-nocookie.com in privacy-enhanced mode.</p>',
            },
            {
                slug: 'terms',
                title: 'Terms of Service',
                description:
                    "Terms of Service for Through Frank's Frame — content attribution and acceptable use.",
                content:
                    '<h2>Content &amp; Accuracy</h2><p>All photographs, albums, and stories are by Frank Huang and provided for personal viewing.</p><h2>Acceptable Use</h2><p>You may view, share, and download personal copies of public albums with attribution. Automated scraping that degrades site availability is not permitted.</p>',
            },
        ]

        defaults.forEach((item) => {
            try {
                const existing = app.findFirstRecordByFilter(
                    'pages',
                    'slug = {:slug}',
                    { slug: item.slug }
                )
                if (existing) return
            } catch (_) {}

            const rec = new Record(collection)
            rec.set('slug', item.slug)
            rec.set('title', item.title)
            rec.set('description', item.description)
            rec.set('content', item.content)
            rec.set('isDisplayed', true)
            app.save(rec)
        })
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('pages')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
