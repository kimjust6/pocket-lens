/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('social_links')
        } catch (_) {}

        if (!collection) {
            collection = new Collection({
                name: 'social_links',
                type: 'base',
                fields: [
                    {
                        name: 'text',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'link',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'target',
                        type: 'select',
                        values: ['_self', '_blank'],
                    },
                    {
                        name: 'sortOrder',
                        type: 'number',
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
                listRule: '',
                viewRule: '',
                createRule: null,
                updateRule: null,
                deleteRule: null,
            })
            app.save(collection)
        }

        const existingLinks = app.findAllRecords('social_links') || []
        if (existingLinks.length === 0) {
            const seedLinks = [
                {
                    text: 'Portfolio',
                    link: 'https://www.jkim.win',
                    target: '_blank',
                },
                {
                    text: 'Instagram',
                    link: 'https://www.instagram.com/ilyfrankh/',
                    target: '_blank',
                },
                {
                    text: 'Bluesky',
                    link: 'https://bsky.app/profile/milklattetea.bsky.social',
                    target: '_blank',
                },
            ]

            seedLinks.forEach((item, idx) => {
                const rec = new Record(collection)
                rec.set('text', item.text)
                rec.set('link', item.link)
                rec.set('target', item.target)
                rec.set('sortOrder', idx + 1)
                rec.set('isDisplayed', true)
                app.save(rec)
            })
        }

        let settingsCollection = null
        try {
            settingsCollection = app.findCollectionByNameOrId('site_settings')
        } catch (_) {}

        if (settingsCollection) {
            const settingDefaults = [
                {
                    name: 'home_socials_title',
                    value: 'Socials',
                    description:
                        'Heading for the socials section on the home page sidebar',
                },
                {
                    name: 'home_socials_name',
                    value: 'Frank Huang',
                    description:
                        'Name displayed in the socials section on the home page sidebar',
                },
                {
                    name: 'home_socials_bio',
                    value: 'Backcountry backpacker, cyclist-in-training, DIY punk rocker, and Cal Poly grad. I like taking pictures.',
                    description:
                        'Short bio displayed in the socials section on the home page sidebar',
                },
            ]

            settingDefaults.forEach((item) => {
                try {
                    const existing = app.findFirstRecordByFilter(
                        'site_settings',
                        'name = {:name}',
                        { name: item.name }
                    )
                    if (existing) return
                } catch (_) {}

                const rec = new Record(settingsCollection)
                rec.set('name', item.name)
                rec.set('value', item.value)
                rec.set('description', item.description)
                app.save(rec)
            })
        }
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('social_links')
            if (collection) app.delete(collection)
        } catch (_) {}
        ;[
            'home_socials_title',
            'home_socials_name',
            'home_socials_bio',
        ].forEach((name) => {
            try {
                const rec = app.findFirstRecordByFilter(
                    'site_settings',
                    'name = {:name}',
                    { name }
                )
                if (rec) app.delete(rec)
            } catch (_) {}
        })
    }
)
