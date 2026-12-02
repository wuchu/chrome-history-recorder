import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';

export default tseslint.config(
  // Ignore patterns
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'packages/*/dist/**',
      '.wxt/**',
      '*.d.ts',
      'packages/extension/.wxt/**',
      'packages/desktop/release/**',
      'packages/desktop/build/**',
      'packages/desktop/renderer/dist/**',
      'packages/desktop/renderer/ui/**',
      'openspec/**',
    ],
  },

  // Base JavaScript rules
  js.configs.recommended,

  // TypeScript rules
  ...tseslint.configs.recommended,

  // Disable formatting rules (handled by Prettier)
  prettierConfig,

  // Node.js globals for JavaScript files
  {
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        AbortController: 'readonly',
        fetch: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        require: 'readonly',
        module: 'readonly',
        exports: 'readonly',
      },
    },
  },

  // Browser globals for the desktop renderer and static pages
  {
    files: ['packages/desktop/renderer/**/*.js', 'packages/desktop/static/**/*.js'],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        confirm: 'readonly',
        location: 'readonly',
      },
    },
  },

  // CommonJS dev scripts need require()
  {
    files: ['**/*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },

  // Package boundary: the desktop UI and the Chrome extension must not share
  // console code. Each owns its own implementation.
  {
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['extension', 'extension/*', '**/extension/**'],
              message:
                'packages/ui must not import extension code; keep a separate implementation.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/extension/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['ui', 'ui/*', '**/ui/**'],
              message:
                'packages/extension must not import ui code; keep a separate implementation.',
            },
          ],
        },
      ],
    },
  },

  // Override rules
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-var-requires': 'off',
    },
  }
);
