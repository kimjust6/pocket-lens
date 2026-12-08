/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('site_settings')
        if (!collection) return

        try {
            const existing = app.findFirstRecordByFilter(
                'site_settings',
                "name = 'footer_text'"
            )
            if (existing) return
        } catch (_) {}

        const rec = new Record(collection)
        rec.set('name', 'footer_text')
        rec.set('value', '')
        rec.set(
            'description',
            'Custom footer text (leave empty to dynamically generate from current year and author_short_name)'
        )
        return app.save(rec)
    },
    (app) => {
        try {
            const existing = app.findFirstRecordByFilter(
                'site_settings',
                "name = 'footer_text'"
            )
            if (existing) return app.delete(existing)
        } catch (_) {}
    }
)
