import { defineConfig, globalIgnores } from 'eslint/config';
import angular from '@angular-eslint/eslint-plugin';
import angularTemplate from '@angular-eslint/eslint-plugin-template';
import templateParser from '@angular-eslint/template-parser';
import tsParser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier/flat';

export default defineConfig([
  // Preserve the legacy project exclusion and implicit dotfile ignores.
  globalIgnores(['projects/**/*', '**/.*']),
  {
    // Legacy ESLint did not report unused suppression comments by default.
    linterOptions: { reportUnusedDisableDirectives: false },
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2020,
      sourceType: 'module',
      parserOptions: {
        project: ['tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { '@angular-eslint': angular },
    processor: angularTemplate.processors['extract-inline-html'],
    rules: {
      // Reuse the legacy presets' rules with native flat parser and plugin wiring.
      ...angular.configs.recommended.rules,
      ...prettier.rules,
      '@angular-eslint/component-class-suffix': ['error', { suffixes: ['Page', 'Component'] }],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
    },
  },
  {
    files: ['**/*.html'],
    languageOptions: { parser: templateParser },
    plugins: { '@angular-eslint/template': angularTemplate },
    rules: {
      ...angularTemplate.configs.recommended.rules,
      ...prettier.rules,
    },
  },
]);
