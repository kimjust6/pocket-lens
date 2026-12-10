import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { withSftpClient } from './sftp-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const instanceName = process.argv[2] || 'lens'

function getProductionPackageDirs() {
    const output = execFileSync(
        'npm',
        ['ls', '--omit=dev', '--all', '--parseable'],
        { cwd: rootDir, encoding: 'utf8' }
    )
    const dirs = new Set()
    for (const line of output.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const rel = path.relative(rootDir, trimmed).replace(/\\/g, '/')
        // Only top-level node_modules/<pkg> (or @scope/pkg); nested node_modules are uploaded by put -r
        const match = rel.match(/^node_modules\/(@[^/]+\/[^/]+|[^/]+)$/)
        if (match && fs.existsSync(trimmed)) {
            dirs.add(rel)
        }
    }
    return Array.from(dirs).sort()
}

async function removeRemoteEntry(sftp, remotePath, isDir) {
    if (isDir) {
        await sftp.rmdir(remotePath, true)
    } else {
        await sftp.delete(remotePath)
    }
}

async function pruneStaleNodeModules(pkgDirs) {
    const expected = new Set(pkgDirs)

    await withSftpClient(instanceName, rootDir, async (sftp, remoteBase) => {
        const remoteNodeModules = `${remoteBase}/node_modules`
        if (!(await sftp.exists(remoteNodeModules))) {
            return
        }

        const entries = await sftp.list(remoteNodeModules)
        let deletedCount = 0

        for (const entry of entries) {
            if (entry.name === '.' || entry.name === '..') continue
            const entryRemotePath = `${remoteNodeModules}/${entry.name}`

            if (entry.name.startsWith('@') && entry.type === 'd') {
                const scopedEntries = await sftp.list(entryRemotePath)
                let remaining = 0
                for (const sub of scopedEntries) {
                    if (sub.name === '.' || sub.name === '..') continue
                    const rel = `node_modules/${entry.name}/${sub.name}`
                    if (!expected.has(rel)) {
                        await removeRemoteEntry(
                            sftp,
                            `${entryRemotePath}/${sub.name}`,
                            sub.type === 'd'
                        )
                        console.log(`[push-node-modules] Deleted stale ${rel}`)
                        deletedCount++
                    } else {
                        remaining++
                    }
                }
                if (remaining === 0) {
                    await sftp.rmdir(entryRemotePath, true)
                }
                continue
            }

            const rel = `node_modules/${entry.name}`
            if (!expected.has(rel)) {
                await removeRemoteEntry(
                    sftp,
                    entryRemotePath,
                    entry.type === 'd'
                )
                console.log(`[push-node-modules] Deleted stale ${rel}`)
                deletedCount++
            }
        }

        if (deletedCount > 0) {
            console.log(
                `[push-node-modules] Removed ${deletedCount} stale package(s) from ${instanceName}/node_modules.`
            )
        }
    })
}

const pkgDirs = getProductionPackageDirs()
if (pkgDirs.length === 0) {
    console.log(
        '[push-node-modules] No production packages found; skipping upload.'
    )
} else {
    const sftpCommands = [
        '-mkdir node_modules',
        'cd node_modules',
        ...pkgDirs.map((dir) => `put -r ${dir}`),
        'bye',
        '',
    ].join('\n')

    console.log(
        `[push-node-modules] Syncing ${pkgDirs.length} production package(s) to ${instanceName}/node_modules...`
    )

    const result = spawnSync('npx', ['phio', 'sftp', instanceName], {
        cwd: rootDir,
        input: sftpCommands,
        stdio: ['pipe', 'inherit', 'inherit'],
        encoding: 'utf8',
    })

    if (result.error) {
        throw result.error
    }
    if (result.status !== 0) {
        process.exit(result.status ?? 1)
    }
}

await pruneStaleNodeModules(pkgDirs)
