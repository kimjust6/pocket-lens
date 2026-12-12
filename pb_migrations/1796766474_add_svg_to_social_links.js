/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let collection = null
        try {
            collection = app.findCollectionByNameOrId('social_links')
        } catch (_) {}
        if (!collection) return

        if (!collection.fields.getByName('svg')) {
            collection.fields.add(
                new Field({
                    name: 'svg',
                    type: 'text',
                    required: false,
                })
            )
            app.save(collection)
        }
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('social_links')
            if (!collection) return
            const field = collection.fields.getByName('svg')
            if (field) {
                collection.fields.removeById(field.id)
                app.save(collection)
            }
        } catch (_) {}
    }
)
