import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['./src/index.tsx'],
  outDir: './dist',
  format: ['cjs', 'esm'],
  platform: 'neutral',
  sourcemap: true,
})
