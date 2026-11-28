import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'src-tauri/', 'docs/', 'art/', '**/*.config.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // 宪章 VI / ADR-0004：域层是纯函数，不得依赖平台或渲染库
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['pixi.js', 'pixi.js/*'], message: '域层不得依赖渲染库（ADR-0004）' },
            { group: ['@tauri-apps/*'], message: '域层不得依赖平台 API（ADR-0004）' },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: '域层用注入的 Clock（宪章 V）' },
        { name: 'performance', message: '域层用注入的 Clock（宪章 V）' },
        { name: 'window', message: '域层不得访问 DOM' },
        { name: 'document', message: '域层不得访问 DOM' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: '域层用注入的 Rng（宪章 V）' },
      ],
    },
  },
  prettier,
);
