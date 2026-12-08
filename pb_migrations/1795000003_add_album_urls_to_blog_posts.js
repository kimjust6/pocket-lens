/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (!collection) return

        if (!collection.fields.getByName('immichUrl')) {
            collection.fields.add(
                new Field({
                    name: 'immichUrl',
                    type: 'url',
                    required: false,
                })
            )
        }

        if (!collection.fields.getByName('googlePhotosUrl')) {
            collection.fields.add(
                new Field({
                    name: 'googlePhotosUrl',
                    type: 'url',
                    required: false,
                })
            )
        }

        return app.save(collection)
    },
    (app) => {
        const collection = app.findCollectionByNameOrId('blog_posts')
        if (!collection) return

        const immichField = collection.fields.getByName('immichUrl')
        if (immichField) collection.fields.removeById(immichField.id)

        const googleField = collection.fields.getByName('googlePhotosUrl')
        if (googleField) collection.fields.removeById(googleField.id)

        return app.save(collection)
    }
)
