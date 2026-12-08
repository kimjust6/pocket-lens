/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        try {
            const existing = app.findCollectionByNameOrId('pbc_1367580905')
            if (existing) return
        } catch (_) {}

        let usersId = '_pb_users_auth_'
        try {
            const usersCol = app.findCollectionByNameOrId('users')
            if (usersCol) usersId = usersCol.id
        } catch (_) {}

        const collection = new Collection({
            id: 'pbc_1367580905',
            name: 'blogposts',
            type: 'base',
            fields: [
                {
                    name: 'title',
                    type: 'text',
                },
                {
                    name: 'content1',
                    type: 'editor',
                },
                {
                    name: 'content2',
                    type: 'editor',
                },
                {
                    name: 'coverImage',
                    type: 'file',
                    maxSelect: 1,
                    maxSize: 5242880,
                    mimeTypes: [
                        'image/jpeg',
                        'image/png',
                        'image/gif',
                        'image/webp',
                    ],
                    protected: false,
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
                    name: 'isDeleted',
                    type: 'bool',
                },
                {
                    name: 'user',
                    type: 'relation',
                    collectionId: usersId,
                    maxSelect: 1,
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
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        })

        return app.save(collection)
    },
    (app) => {
        try {
            const collection = app.findCollectionByNameOrId('pbc_1367580905')
            if (collection) return app.delete(collection)
        } catch (_) {}
    }
)
