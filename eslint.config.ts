import janna from '@jannajs/lint/eslint'

export default janna({
  ignores: [
    '**/.iconcat/**',
    '**/.next/**',
    '**/dist/**',
    'fixtures/figma-icon-preview-demo/**/*.html',
    '**/next-env.d.ts',
    '**/public/iconcat/**',
    '**/public/iconcat.css',
    '**/*.timestamp-*.mjs',
  ],
})
