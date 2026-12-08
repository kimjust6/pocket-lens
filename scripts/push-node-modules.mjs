import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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

const pkgDirs = getProductionPackageDirs()
if (pkgDirs.length === 0) {
    console.log('[push-node-modules] No production packages found; skipping.')
    process.exit(0)
}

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
