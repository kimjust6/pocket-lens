/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('site_settings')
        } catch (_) {}

        if (!collection) {
            collection = new Collection({
                name: 'site_settings',
                type: 'base',
                fields: [
                    {
                        name: 'name',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'value',
                        type: 'text',
                        required: false,
                    },
                    {
                        name: 'description',
                        type: 'text',
                        required: false,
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
                    'CREATE UNIQUE INDEX `idx_site_settings_name` ON `site_settings` (`name`)',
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
                name: 'site_title',
                value: "lens | frank's portfolio",
                description: 'Browser <title> and default og:title / site name',
            },
            {
                name: 'navbar_title',
                value: "Through Frank's Frame",
                description: 'Main brand heading displayed in the top navbar',
            },
            {
                name: 'navbar_subtitle',
                value: 'Visual Stories',
                description:
                    'Subtitle displayed underneath the navbar brand heading',
            },
            {
                name: 'site_description',
                value: "Through Frank's Frame — Photography portfolio and visual stories.",
                description:
                    'Default meta description, og:description, and twitter:description',
            },
            {
                name: 'author_name',
                value: 'Frank Huang',
                description:
                    'Full author name for meta tags and JSON-LD structured data',
            },
            {
                name: 'author_short_name',
                value: 'Frank H',
                description: 'Short author name for footer/attribution',
            },
            {
                name: 'author_url',
                value: 'https://www.jkim.win',
                description: 'Author URL for article:author and JSON-LD',
            },
            {
                name: 'twitter_handle',
                value: '@MatchaLatteTea',
                description:
                    'Twitter/X handle for twitter:site and twitter:creator',
            },
            {
                name: 'base_url',
                value: 'https://lens.pockethost.io',
                description:
                    'Fallback canonical base URL when APP_BASE_URL is not set',
            },
            {
                name: 'og_image',
                value: '/og-image.png',
                description:
                    'Default Open Graph / Twitter Card cover image path or URL',
            },
            {
                name: 'og_locale',
                value: 'en_CA',
                description: 'Open Graph locale (e.g. en_CA, en_US)',
            },
            {
                name: 'ga_measurement_id',
                value: 'G-6P8M4DJNQL',
                description: 'Google Analytics 4 Measurement ID',
            },
        ]

        defaults.forEach((entry) => {
            try {
                const existing = app.findFirstRecordByFilter(
                    'site_settings',
                    'name = {:name}',
                    { name: entry.name }
                )
                if (existing) return
            } catch (_) {}
            const rec = new Record(collection)
            rec.set('name', entry.name)
            rec.set('value', entry.value)
            rec.set('description', entry.description)
            app.save(rec)
        })
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('site_settings')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
