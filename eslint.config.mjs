// Lint for the site's scripts and the smoke test: the recommended rules, browser (or Node) globals.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores:['node_modules/', 'test-results/'] },
  js.configs.recommended,
  { files:['shared/**/*.js', 'v1/**/*.js', 'v2/**/*.js'],
    languageOptions:{ ecmaVersion:2024, sourceType:'module', globals:globals.browser } },
  { files:['shared/fail.js'], languageOptions:{ sourceType:'script' } },
  { files:['tests/**/*.mjs', 'eslint.config.mjs'], languageOptions:{ ecmaVersion:2024, sourceType:'module', globals:{ ...globals.node, ...globals.browser } } },   // the test also runs code inside the page
  { rules:{
      'no-unused-vars':['error', { args:'none', caughtErrors:'none' }],   // unused names are dead code; unused parameters document a call shape
      'no-empty':['error', { allowEmptyCatch:true }],                      // storage and audio calls fail quietly on purpose
  } },
];
