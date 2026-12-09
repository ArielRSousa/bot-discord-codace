import js from '@eslint/js';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import importX from 'eslint-plugin-import-x';
import tseslint from 'typescript-eslint';

const BASE_PATH = import.meta.dirname;

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'scripts/**/*.ts'],
    languageOptions: {
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
    },
    plugins: {
      'import-x': importX,
    },
    settings: {
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          alwaysTryTypes: true,
          project: './tsconfig.json',
        }),
      ],
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'import-x/no-restricted-paths': [
        'error',
        {
          basePath: BASE_PATH,
          zones: [
            {
              target: './src/domain',
              from: [
                './src/config',
                './src/db',
                './src/repositories',
                './src/services',
                './src/commands',
                './src/bootstrap.ts',
                './src/index.ts',
                './src/scripts',
              ],
              message:
                'src/domain não pode depender de camadas de configuração, persistência, serviços, comandos ou scripts.',
            },
            {
              target: './src/config',
              from: [
                './src/domain',
                './src/db',
                './src/repositories',
                './src/services',
                './src/commands',
                './src/bootstrap.ts',
                './src/index.ts',
                './src/scripts',
              ],
              message:
                'src/config deve permanecer isolado e não pode importar domain, db, repositories, services, commands ou entrypoints.',
            },
            {
              target: './src/db',
              from: [
                './src/repositories',
                './src/services',
                './src/commands',
                './src/bootstrap.ts',
                './src/index.ts',
              ],
              message:
                'src/db fornece apenas infraestrutura de conexão e não pode depender de camadas superiores.',
            },
            {
              target: './src/repositories',
              from: [
                './src/services',
                './src/commands',
                './src/bootstrap.ts',
                './src/index.ts',
              ],
              message:
                'src/repositories não pode depender de services, commands ou entrypoints.',
            },
            {
              target: './src/services',
              from: [
                './src/repositories',
                './src/db',
                './src/commands',
                './src/bootstrap.ts',
                './src/index.ts',
              ],
              message:
                'src/services deve depender apenas de abstrações/domain e não pode importar repositories concretos, db, commands ou entrypoints.',
            },
            {
              target: './src/commands',
              from: [
                './src/repositories',
                './src/db',
                './src/bootstrap.ts',
                './src/index.ts',
              ],
              message:
                'src/commands deve delegar a services/guards e não pode importar repositories, db ou entrypoints.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'discord.js',
              message: 'src/domain não pode acoplar ao SDK discord.js.',
            },
            {
              name: '@prisma/client',
              message: 'src/domain não pode acoplar ao Prisma Client.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/services/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'discord.js',
              message: 'src/services não pode depender diretamente de discord.js.',
            },
            {
              name: '@prisma/client',
              message:
                'src/services não pode importar @prisma/client diretamente; use repositórios injetados.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/commands/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@prisma/client',
              message: 'src/commands não pode acessar @prisma/client diretamente.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/repositories/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'discord.js',
              message: 'src/repositories não pode acoplar a discord.js.',
            },
          ],
        },
      ],
    },
  },
);
