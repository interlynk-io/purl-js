import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';
import { PackageURL } from '../src/packageurl.js';

// Local copy of the purl-spec test suite, verbatim from
// https://github.com/package-url/purl-spec/tree/df21d20/tests (2026-12-03).
const SPEC_TESTS_DIR = join(__dirname, '..', 'testdata');
const SPEC_TEST_FILE = join(SPEC_TESTS_DIR, 'spec', 'specification-test.json');
const TYPE_TESTS_DIR = join(SPEC_TESTS_DIR, 'types');

interface ComponentInput {
  type: string | null;
  namespace: string | null;
  name: string | null;
  version: string | null;
  qualifiers: Record<string, string> | null;
  subpath: string | null;
}

// purl-test schema 0.2 (https://packageurl.org/purl-schemas/purl-test.schema-0.2.json).
// 'roundtrip' is the schema 0.1 name for 'validate' and is still accepted.
interface TestCase {
  test_case_id?: string;
  description: string;
  test_group: string;
  test_type: 'parse' | 'build' | 'validate' | 'roundtrip';
  input: string | ComponentInput;
  expected_output: string | ComponentInput | null;
  expected_failure: boolean;
  expected_message?: string | null;
}

interface TestFile {
  $schema: string;
  tests: TestCase[];
}

// Upstream cases that contradict other upstream cases or type definitions.
// 'recommended' cases are optional per purl-spec (docs/tests/test-cases.md).
const SKIPPED: Record<string, string> = {
  // Uppercase qualifier keys: required gem-002 and rpm-002 (fixed upstream
  // for package-url/purl-spec#942) demand that parsing fails. These cases
  // expect the key to be lowercased instead.
  'gem-001': 'recommended; conflicts with required gem-002 (uppercase qualifier key must fail)',
  'rpm-001': 'recommended; conflicts with required rpm-002 (uppercase qualifier key must fail)',
  'maven-009': 'recommended; uppercase qualifier key must fail (purl-spec#942)',
  'maven-010': 'recommended; uppercase qualifier key must fail (purl-spec#942)',
  'maven-013': 'recommended; uppercase qualifier key must fail (purl-spec#942)',
  'maven-014': 'required, but inconsistent with gem-002/rpm-002 (open upstream: purl-spec#1027)',
  // The git definition marks namespace and name case-sensitive.
  'git-001': 'recommended; expects lowercasing, but the git definition is case-sensitive',
};

function testCaseIt(tc: TestCase) {
  const title = `${tc.test_case_id ? tc.test_case_id + ' ' : ''}[${tc.test_type}] ${tc.description}`;
  const skipReason = tc.test_case_id ? SKIPPED[tc.test_case_id] : undefined;
  if (skipReason) {
    it.skip(`${title} (skipped: ${skipReason})`, () => {});
  } else {
    it(title, () => {
      runTestCase(tc);
    });
  }
}

function loadTestFile(path: string): TestFile {
  const content = readFileSync(path, 'utf-8');
  return JSON.parse(content);
}

function runParseTest(tc: TestCase) {
  const input = tc.input as string;
  if (tc.expected_failure) {
    expect(() => PackageURL.parse(input), `should fail: ${tc.description}`).toThrow();
  } else {
    const expected = tc.expected_output as ComponentInput;
    const result = PackageURL.parse(input);
    expect(result.type).toBe(expected.type);
    expect(result.namespace ?? null).toBe(expected.namespace ?? null);
    expect(result.name).toBe(expected.name);
    expect(result.version ?? null).toBe(expected.version ?? null);
    expect(result.qualifiers ?? null).toEqual(expected.qualifiers ?? null);
    expect(result.subpath ?? null).toBe(expected.subpath ?? null);
  }
}

function runBuildTest(tc: TestCase) {
  const input = tc.input as ComponentInput;
  if (tc.expected_failure) {
    expect(
      () =>
        new PackageURL(
          input.type ?? '',
          input.namespace,
          input.name ?? '',
          input.version,
          input.qualifiers,
          input.subpath
        ),
      `should fail: ${tc.description}`
    ).toThrow();
  } else {
    const expected = tc.expected_output as string;
    const purl = new PackageURL(
      input.type!,
      input.namespace,
      input.name!,
      input.version,
      input.qualifiers,
      input.subpath
    );
    expect(purl.toString()).toBe(expected);
  }
}

function runValidateTest(tc: TestCase) {
  const input = tc.input as string;
  const expected = tc.expected_output as string;
  if (tc.expected_failure) {
    expect(() => PackageURL.parse(input), `should fail: ${tc.description}`).toThrow();
  } else {
    const parsed = PackageURL.parse(input);
    expect(parsed.toString()).toBe(expected);
  }
}

function runTestCase(tc: TestCase) {
  switch (tc.test_type) {
    case 'parse':
      runParseTest(tc);
      break;
    case 'build':
      runBuildTest(tc);
      break;
    case 'validate':
    case 'roundtrip':
      runValidateTest(tc);
      break;
    default:
      throw new Error(`unknown test_type: ${tc.test_type}`);
  }
}

// Run the core specification tests
describe('specification tests', () => {
  const testFile = loadTestFile(SPEC_TEST_FILE);
  for (const tc of testFile.tests) {
    testCaseIt(tc);
  }
});

// Run all type-specific tests
const typeTestFiles = readdirSync(TYPE_TESTS_DIR)
  .filter((f) => f.endsWith('-test.json'))
  .sort();

for (const fileName of typeTestFiles) {
  const typeName = fileName.replace('-test.json', '');
  describe(`type: ${typeName}`, () => {
    const testFile = loadTestFile(join(TYPE_TESTS_DIR, fileName));
    for (const tc of testFile.tests) {
      testCaseIt(tc);
    }
  });
}
