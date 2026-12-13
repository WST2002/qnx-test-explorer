export interface ListedTest {
  id: string;
  name: string;
  file?: string;
  line?: number;
}

export interface ListedSuite {
  name: string;
  tests: ListedTest[];
}

interface RawListing {
  testsuites: { name: string; testsuite: { name: string; file?: string; line?: number }[] }[];
}

export function parseGtestList(text: string): ListedSuite[] {
  const raw = readListing(text);
  return raw.testsuites.map((suite) => ({
    name: suite.name,
    tests: suite.testsuite.map((test) => ({
      id: `${suite.name}.${test.name}`,
      name: test.name,
      ...(test.file === undefined ? {} : { file: test.file }),
      ...(test.line === undefined ? {} : { line: test.line })
    }))
  }));
}

function readListing(text: string): RawListing {
  try {
    const raw = JSON.parse(text) as Partial<RawListing>;
    if (Array.isArray(raw.testsuites)) {
      return raw as RawListing;
    }
  } catch {
    // reported below with the same message as a wrong shape
  }
  throw new Error(
    "The test program did not print a GoogleTest listing: check that it is a GoogleTest program that calls InitGoogleTest()"
  );
}

/**
 * The test ids a command-line run takes: those whose id contains the filter. As in GoogleTest,
 * a disabled test runs only when asked for by its disabled name, for example DISABLED_Hangs.
 */
export function selectForRun(ids: string[], filter: string): string[] {
  return ids.filter((id) => id.includes(filter) && (!id.includes(".DISABLED_") || filter.includes("DISABLED_")));
}
