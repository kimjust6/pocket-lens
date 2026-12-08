/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('navbar_links')
        } catch (_) {}
        if (!collection) return

        if (!collection.fields.getByName('target')) {
            collection.fields.add(
                new Field({
                    name: 'target',
                    type: 'select',
                    maxSelect: 1,
                    required: false,
                    values: ['_blank', '_self'],
                })
            )
            app.save(collection)
        }

        try {
            const records = app.findAllRecords('navbar_links') || []
            records.forEach((rec) => {
                const current = String(rec.getString('target') || '').trim()
                if (current === '_blank' || current === '_self') return
                const link = String(rec.getString('link') || '').trim()
                rec.set('target', link.startsWith('/') ? '_self' : '_blank')
                app.save(rec)
            })
        } catch (_) {}
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('navbar_links')
            if (!collection) return
            const field = collection.fields.getByName('target')
            if (field) {
                collection.fields.removeById(field.id)
                app.save(collection)
            }
        } catch (_) {}
    }
)
