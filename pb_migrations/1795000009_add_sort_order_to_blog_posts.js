/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (collection && !collection.fields.getByName('sortOrder')) {
            collection.fields.add(
                new Field({
                    name: 'sortOrder',
                    type: 'number',
                    required: false,
                })
            )
            app.save(collection)
        }

        try {
            const setting = app.findFirstRecordByFilter(
                'site_settings',
                'name = {:name}',
                { name: 'album_sort' }
            )
            if (setting) {
                setting.set(
                    'description',
                    'Sort order for albums: newest (most recent first, default), oldest, title_asc, title_desc, or sort_order (uses blog_posts.sortOrder)'
                )
                app.save(setting)
            }
        } catch (_) {}
    },
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (collection) {
            const field = collection.fields.getByName('sortOrder')
            if (field) {
                collection.fields.removeById(field.id)
                app.save(collection)
            }
        }
    }
)
