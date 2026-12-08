/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('site_settings')
        } catch (_) {}
        if (!collection) return

        try {
            const existing = app.findFirstRecordByFilter(
                'site_settings',
                'name = {:name}',
                { name: 'album_sort' }
            )
            if (existing) return
        } catch (_) {}

        const rec = new Record(collection)
        rec.set('name', 'album_sort')
        rec.set('value', 'newest')
        rec.set(
            'description',
            'Sort order for albums: newest (most recent first), oldest (oldest first), title_asc (A-Z), or title_desc (Z-A)'
        )
        app.save(rec)
    },
    (app) => {
        try {
            const existing = app.findFirstRecordByFilter(
                'site_settings',
                'name = {:name}',
                { name: 'album_sort' }
            )
            if (existing) return app.delete(existing)
        } catch (_) {}
    }
)
