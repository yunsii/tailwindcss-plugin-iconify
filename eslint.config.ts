import janna from '@jannajs/lint/eslint'

export default janna({
  ignores: [
    '**/.iconcat/**',
    '**/.next/**',
    '**/dist/**',
    'fixtures/icon-preview-demo/**/*.css',
    'fixtures/icon-preview-demo/**/*.html',
    '**/next-env.d.ts',
    '**/public/iconcat/**',
    '**/public/iconcat.css',
    '**/*.timestamp-*.mjs',
  ],
})
