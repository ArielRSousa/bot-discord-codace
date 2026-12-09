import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ESLint } from 'eslint';

interface CheckResult {
  name: string;
  passed: boolean;
  details: string;
}

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

const REQUIRED_FILES = [
  'package.json',
  'tsconfig.json',
  'eslint.config.mjs',
  '.gitignore',
  '.env.example',
  'CONTRACT.md',
  'src/config/env.ts',
  'src/config/logger.ts',
  'src/domain/errors.ts',
] as const;

const DISCORD_TOKEN_LITERAL_REGEX = /[MN][A-Za-z\d]{23,28}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,}/;
const HARDCODED_DISCORD_ENV_REGEX = /DISCORD_TOKEN\s*[:=]\s*['"][^'"]+['"]/;
const HARDCODED_POSTGRES_URL_REGEX = /postgres(?:ql)?:\/\/[^/\s:'"]+:[^/\s'"]+@[^/\s'"]+/i;

function collectTypeScriptFiles(dirPath: string): string[] {
  if (!existsSync(dirPath)) {
    return [];
  }

  const collected: string[] = [];
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collected.push(...collectTypeScriptFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      collected.push(fullPath);
    }
  }
  return collected;
}

function checkRequiredFiles(): CheckResult {
  const missing = REQUIRED_FILES.filter(
    (relativePath) => !existsSync(path.join(ROOT_DIR, relativePath)),
  );

  if (missing.length > 0) {
    return {
      name: 'required_files',
      passed: false,
      details: `Arquivos obrigatórios ausentes: ${missing.join(', ')}`,
    };
  }

  const contractContent = readFileSync(path.join(ROOT_DIR, 'CONTRACT.md'), 'utf8');
  if (!contractContent.includes('## validation')) {
    return {
      name: 'required_files',
      passed: false,
      details: 'CONTRACT.md não contém a seção obrigatória "## validation".',
    };
  }

  return {
    name: 'required_files',
    passed: true,
    details: `${REQUIRED_FILES.length} arquivos obrigatórios e seção "## validation" presentes.`,
  };
}

function checkNonVacuousSources(): CheckResult {
  const srcFiles = collectTypeScriptFiles(path.join(ROOT_DIR, 'src'));
  const testFiles = collectTypeScriptFiles(path.join(ROOT_DIR, 'tests'));
  const scriptFiles = collectTypeScriptFiles(path.join(ROOT_DIR, 'scripts'));
  const total = srcFiles.length + testFiles.length + scriptFiles.length;

  if (srcFiles.length === 0 || total === 0) {
    return {
      name: 'non_vacuous_sources',
      passed: false,
      details: `[VACUOUS] Nenhum arquivo TypeScript encontrado (src=${srcFiles.length}, tests=${testFiles.length}, scripts=${scriptFiles.length}).`,
    };
  }

  return {
    name: 'non_vacuous_sources',
    passed: true,
    details: `${total} arquivos TypeScript analisáveis (src=${srcFiles.length}, tests=${testFiles.length}, scripts=${scriptFiles.length}).`,
  };
}

async function checkEslintBoundaries(): Promise<CheckResult> {
  const eslint = new ESLint({ cwd: ROOT_DIR });
  const targets = ['src', 'tests', 'scripts'].filter((dir) => existsSync(path.join(ROOT_DIR, dir)));

  if (targets.length === 0) {
    return {
      name: 'eslint_boundaries',
      passed: false,
      details: '[VACUOUS] Nenhum diretório alvo encontrado para ESLint.',
    };
  }

  const results = await eslint.lintFiles(targets);
  if (results.length === 0) {
    return {
      name: 'eslint_boundaries',
      passed: false,
      details: '[VACUOUS] ESLint analisou 0 arquivos.',
    };
  }

  const errorMessages: string[] = [];
  for (const result of results) {
    const relPath = path.relative(ROOT_DIR, result.filePath);
    for (const msg of result.messages) {
      if (msg.severity === 2) {
        errorMessages.push(
          `${relPath}:${msg.line}:${msg.column} [${msg.ruleId ?? 'eslint'}] ${msg.message}`,
        );
      }
    }
  }

  if (errorMessages.length > 0) {
    return {
      name: 'eslint_boundaries',
      passed: false,
      details: `Violações ESLint encontradas:\n  - ${errorMessages.join('\n  - ')}`,
    };
  }

  return {
    name: 'eslint_boundaries',
    passed: true,
    details: `ESLint aprovado em ${results.length} arquivos sem erros.`,
  };
}

function checkDataModelBeforeMigration(): CheckResult {
  const hasSchema = existsSync(path.join(ROOT_DIR, 'prisma/schema.prisma'));
  const hasMigrations = existsSync(path.join(ROOT_DIR, 'prisma/migrations'));

  if (!hasSchema && !hasMigrations) {
    return {
      name: 'data_model_before_migration',
      passed: true,
      details: 'Prisma ainda não inicializado; regra pronta para ativação na Wave 2.',
    };
  }

  const dadosPath = path.join(ROOT_DIR, 'docs/DADOS.md');
  if (!existsSync(dadosPath)) {
    return {
      name: 'data_model_before_migration',
      passed: false,
      details: 'prisma/schema.prisma ou prisma/migrations existe, mas docs/DADOS.md está ausente.',
    };
  }

  const dadosContent = readFileSync(dadosPath, 'utf8');
  if (!dadosContent.includes('erDiagram')) {
    return {
      name: 'data_model_before_migration',
      passed: false,
      details: 'docs/DADOS.md não contém diagrama Mermaid "erDiagram".',
    };
  }

  const incompleteMarkers = ['TODO', 'FIXME', 'PLACEHOLDER', 'TBD'].filter((marker) =>
    dadosContent.includes(marker),
  );
  if (incompleteMarkers.length > 0) {
    return {
      name: 'data_model_before_migration',
      passed: false,
      details: `docs/DADOS.md contém marcadores inacabados: ${incompleteMarkers.join(', ')}.`,
    };
  }

  const adrDir = path.join(ROOT_DIR, 'docs/adr');
  const adrFiles = existsSync(adrDir)
    ? readdirSync(adrDir).filter((file) => file.endsWith('.md'))
    : [];

  if (adrFiles.length === 0) {
    return {
      name: 'data_model_before_migration',
      passed: false,
      details: 'Nenhum ADR encontrado em docs/adr/ junto ao schema Prisma.',
    };
  }

  return {
    name: 'data_model_before_migration',
    passed: true,
    details: `docs/DADOS.md válido (erDiagram presente) e ${adrFiles.length} ADR(s) em docs/adr/.`,
  };
}

function checkGitignoreIsolation(): CheckResult {
  const gitignorePath = path.join(ROOT_DIR, '.gitignore');
  const lines = readFileSync(gitignorePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim());

  const requiredEntries = ['.env', '.env.*', '!.env.example'];
  const missing = requiredEntries.filter((entry) => !lines.includes(entry));

  if (missing.length > 0) {
    return {
      name: 'gitignore_env_isolation',
      passed: false,
      details: `.gitignore não contém entradas obrigatórias: ${missing.join(', ')}`,
    };
  }

  return {
    name: 'gitignore_env_isolation',
    passed: true,
    details: 'Isolamento de arquivos .env garantido no .gitignore.',
  };
}

function checkNoHardcodedSecrets(): CheckResult {
  const scanDirs = ['src', 'scripts'];
  const files = scanDirs.flatMap((dir) => collectTypeScriptFiles(path.join(ROOT_DIR, dir)));

  if (files.length === 0) {
    return {
      name: 'no_hardcoded_secrets',
      passed: false,
      details: '[VACUOUS] Nenhum arquivo encontrado para varredura de segredos.',
    };
  }

  const findings: string[] = [];

  for (const filePath of files) {
    const content = readFileSync(filePath, 'utf8');
    const relPath = path.relative(ROOT_DIR, filePath);

    if (DISCORD_TOKEN_LITERAL_REGEX.test(content)) {
      findings.push(`${relPath}: possível token Discord literal detectado`);
    }
    if (HARDCODED_DISCORD_ENV_REGEX.test(content)) {
      findings.push(`${relPath}: atribuição literal de DISCORD_TOKEN detectada`);
    }
    if (HARDCODED_POSTGRES_URL_REGEX.test(content)) {
      findings.push(`${relPath}: URL PostgreSQL com credenciais embutidas detectada`);
    }
  }

  if (findings.length > 0) {
    return {
      name: 'no_hardcoded_secrets',
      passed: false,
      details: `Possíveis segredos hardcoded:\n  - ${findings.join('\n  - ')}`,
    };
  }

  return {
    name: 'no_hardcoded_secrets',
    passed: true,
    details: `${files.length} arquivos em src/ e scripts/ livres de credenciais hardcoded.`,
  };
}

async function runContractVerification(): Promise<{ passed: boolean; results: CheckResult[] }> {
  const results: CheckResult[] = [
    checkRequiredFiles(),
    checkNonVacuousSources(),
    await checkEslintBoundaries(),
    checkDataModelBeforeMigration(),
    checkGitignoreIsolation(),
    checkNoHardcodedSecrets(),
  ];

  return {
    passed: results.every((result) => result.passed),
    results,
  };
}

function printReport(title: string, results: CheckResult[]): void {
  console.log(`\n=== ${title} ===`);
  for (const result of results) {
    const badge = result.passed ? 'PASS' : 'FAIL';
    console.log(`[${badge}] ${result.name}: ${result.details}`);
  }
}

async function runSelfTest(): Promise<number> {
  const probeDir = path.join(ROOT_DIR, 'src/services');
  const probePath = path.join(probeDir, '__contract_probe__.ts');
  const probeDirExisted = existsSync(probeDir);

  if (!probeDirExisted) {
    mkdirSync(probeDir, { recursive: true });
  }

  let redPassedAsExpected = false;

  try {
    writeFileSync(
      probePath,
      [
        "import { PrismaClient } from '@prisma/client';",
        '',
        'export const __contractProbe = PrismaClient;',
        '',
      ].join('\n'),
      'utf8',
    );

    const redRun = await runContractVerification();
    printReport('CONTRACT SELF-TEST (RED: violação forjada em src/services)', redRun.results);

    const eslintFailed = redRun.results.some(
      (result) => result.name === 'eslint_boundaries' && !result.passed,
    );

    if (redRun.passed || !eslintFailed) {
      console.error(
        '\n[SELF-TEST ERROR] Violação forjada em src/services/__contract_probe__.ts NÃO foi reprovada pelo contrato.',
      );
      return 1;
    }

    redPassedAsExpected = true;
    console.log('\n[RED CONFIRMED] Violação de fronteira detectada e bloqueada com sucesso.');
  } finally {
    if (existsSync(probePath)) {
      rmSync(probePath, { force: true });
    }
    if (!probeDirExisted && existsSync(probeDir)) {
      rmSync(probeDir, { recursive: true, force: true });
    }
  }

  if (!redPassedAsExpected) {
    return 1;
  }

  const greenRun = await runContractVerification();
  printReport('CONTRACT SELF-TEST (GREEN: código real)', greenRun.results);

  if (!greenRun.passed) {
    console.error('\n[GREEN FAILED] O código real falhou na verificação do contrato.');
    return 1;
  }

  console.log('\n[SELF-TEST PASSED] Caso vermelho reprovado e caso verde aprovado.');
  return 0;
}

async function main(): Promise<void> {
  const isSelfTest = process.argv.includes('--self-test');

  if (isSelfTest) {
    const exitCode = await runSelfTest();
    process.exit(exitCode);
  }

  const verification = await runContractVerification();
  printReport('CONTRACT CHECK', verification.results);
  process.exit(verification.passed ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error('Erro inesperado na verificação do contrato:', error);
  process.exit(1);
});
