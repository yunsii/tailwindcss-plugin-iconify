#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const rootDirectory = fileURLToPath(new URL('..', import.meta.url))
const cliPath = fileURLToPath(new URL('../packages/cli/dist/cli.mjs', import.meta.url))

if (!existsSync(cliPath)) {
  const buildResult = spawnSync('pnpm', ['--filter', 'iconcat', 'run', 'build'], {
    cwd: rootDirectory,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  })

  if (buildResult.status !== 0) {
    process.exit(buildResult.status ?? 1)
  }
}

const cliResult = spawnSync(process.execPath, [cliPath, ...process.argv.slice(2)], {
  cwd: process.cwd(),
  stdio: 'inherit',
})

if (cliResult.status !== 0) {
  process.exit(cliResult.status ?? 1)
}
