/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let existing = null
        try {
            existing = app.findCollectionByNameOrId('navbar_links')
        } catch (_) {}

        if (!existing) {
            const collection = new Collection({
                name: 'navbar_links',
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
            existing = collection
        }

        const defaults = [
            { text: 'Portfolio', link: 'https://www.jkim.win', sortOrder: 1 },
            {
                text: 'Instagram',
                link: 'https://www.instagram.com/ilyfrankh/',
                sortOrder: 2,
            },
            {
                text: 'Bluesky',
                link: 'https://bsky.app/profile/milklattetea.bsky.social',
                sortOrder: 3,
            },
        ]

        defaults.forEach((item) => {
            const rec = new Record(existing)
            rec.set('text', item.text)
            rec.set('link', item.link)
            rec.set('sortOrder', item.sortOrder)
            rec.set('isDisplayed', true)
            app.save(rec)
        })
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('navbar_links')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
