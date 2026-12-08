/// <reference path="../pb_data/types.d.ts" />
migrate(
    (app) => {
        const albums = app.findAllRecords('albums')
        albums.forEach((record) => {
            const rawTags = record.getString('tags') || ''
            if (rawTags.includes(',')) {
                const normalized = rawTags
                    .split(/[;,]/)
                    .map((t) => t.trim())
                    .filter(Boolean)
                    .join('; ')
                record.set('tags', normalized)
                app.save(record)
            }
        })
    },
    (app) => {
        const albums = app.findAllRecords('albums')
        albums.forEach((record) => {
            const rawTags = record.getString('tags') || ''
            if (rawTags.includes(';')) {
                const reverted = rawTags
                    .split(';')
                    .map((t) => t.trim())
                    .filter(Boolean)
                    .join(', ')
                record.set('tags', reverted)
                app.save(record)
            }
        })
    }
)
