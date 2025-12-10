import typescript from '@rollup/plugin-typescript';
import json from '@rollup/plugin-json';

export default [
  // ESM build
  {
    input: 'src/index.ts',
    output: {
      file: 'dist/index.js',
      format: 'es',
      sourcemap: true,
    },
    external: [
      '@codemirror/autocomplete',
      '@codemirror/language',
      '@codemirror/state',
      '@codemirror/view',
      '@lezer/highlight',
      '@lezer/lr',
    ],
    plugins: [
      json(),
      typescript({
        compilerOptions: {
          outDir: 'dist',
          declarationDir: 'dist',
        },
      }),
    ],
  },
  // CommonJS build
  {
    input: 'src/index.ts',
    output: {
      file: 'dist/index.cjs',
      format: 'cjs',
      sourcemap: true,
      exports: 'named',
    },
    external: [
      '@codemirror/autocomplete',
      '@codemirror/language',
      '@codemirror/state',
      '@codemirror/view',
      '@lezer/highlight',
      '@lezer/lr',
    ],
    plugins: [
      json(),
      typescript({
        compilerOptions: {
          declaration: false,
          declarationMap: false,
          outDir: 'dist',
        },
      }),
    ],
  },
];