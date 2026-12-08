/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('footer_links')
        } catch (_) {}

        if (!collection) {
            collection = new Collection({
                name: 'footer_links',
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

        const existingLinks = app.findAllRecords('footer_links') || []
        if (existingLinks.length > 0) return

        const seedLinks = [
            { text: 'photos', link: '/', target: '_self' },
            { text: 'diary', link: '/diary', target: '_self' },
            { text: 'about', link: '/about', target: '_self' },
            { text: 'rss', link: '/rss.xml', target: '_blank' },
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
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('footer_links')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
