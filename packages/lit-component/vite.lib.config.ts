import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist-lib',
    emptyOutDir: true,
    lib: {
      entry: 'src/checkers-3d.ts',
      formats: ['es'],
      fileName: () => 'checkers-3d.js',
    },
    rollupOptions: {
      external: ['lit', 'lit/', 'three', 'three/', '@checkers/core'],
    },
  },
});
