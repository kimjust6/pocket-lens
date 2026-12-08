/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        let existing = null
        try {
            existing = app.findCollectionByNameOrId('diaries')
        } catch (_) {}

        if (!existing) {
            const collection = new Collection({
                name: 'diaries',
                type: 'base',
                fields: [
                    {
                        name: 'title',
                        type: 'text',
                        required: true,
                    },
                    {
                        name: 'description',
                        type: 'text',
                    },
                    {
                        name: 'content',
                        type: 'editor',
                    },
                    {
                        name: 'coverImage',
                        type: 'file',
                        maxSelect: 1,
                        maxSize: 10485760,
                        mimeTypes: [
                            'image/jpeg',
                            'image/png',
                            'image/webp',
                            'image/gif',
                        ],
                    },
                    {
                        name: 'coverImageAlt',
                        type: 'text',
                    },
                    {
                        name: 'tags',
                        type: 'text',
                    },
                    {
                        name: 'manualPublishDate',
                        type: 'date',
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
                indexes: [
                    'CREATE INDEX `idx_diaries_displayed_date` ON `diaries` (`isDisplayed`, `manualPublishDate`, `created`)',
                    'CREATE INDEX `idx_diaries_tags` ON `diaries` (`tags`)',
                ],
                listRule: '',
                viewRule: '',
                createRule: null,
                updateRule: null,
                deleteRule: null,
            })
            app.save(collection)
        }
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('diaries')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
