/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('navbar_links')
        } catch (_) {}
        if (!collection) return

        try {
            const existing = app.findAllRecords('navbar_links') || []
            existing.forEach((rec) => app.delete(rec))
        } catch (_) {}

        const links = [
            { text: 'photos', link: '/', sortOrder: 1, target: '_self' },
            { text: 'diary', link: '/diary', sortOrder: 2, target: '_self' },
            { text: 'about', link: '/about', sortOrder: 3, target: '_self' },
        ]

        links.forEach((item) => {
            const rec = new Record(collection)
            rec.set('text', item.text)
            rec.set('link', item.link)
            rec.set('sortOrder', item.sortOrder)
            rec.set('isDisplayed', true)
            rec.set('target', item.target)
            app.save(rec)
        })
    },
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('navbar_links')
        } catch (_) {}
        if (!collection) return

        try {
            const existing = app.findAllRecords('navbar_links') || []
            existing.forEach((rec) => app.delete(rec))
        } catch (_) {}

        const defaults = [
            {
                text: 'Portfolio',
                link: 'https://www.jkim.win',
                sortOrder: 1,
                target: '_blank',
            },
            {
                text: 'Instagram',
                link: 'https://www.instagram.com/ilyfrankh/',
                sortOrder: 2,
                target: '_blank',
            },
            {
                text: 'Bluesky',
                link: 'https://bsky.app/profile/milklattetea.bsky.social',
                sortOrder: 3,
                target: '_blank',
            },
        ]

        defaults.forEach((item) => {
            const rec = new Record(collection)
            rec.set('text', item.text)
            rec.set('link', item.link)
            rec.set('sortOrder', item.sortOrder)
            rec.set('isDisplayed', true)
            rec.set('target', item.target)
            app.save(rec)
        })
    }
)
