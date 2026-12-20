import { prepare, type IndexFile, type SearchIndex } from "./search-match";

/*
  One fetch of the search index per page, however many search boxes it has.

  The homepage mounts two (the header's and its own), and each used to fetch
  the index on its first focus. The promise is shared and cached at module
  level instead, so a second box -- or a second focus before the first fetch
  lands -- waits on the request already in flight. A failed request is
  forgotten, so Retry really does try again rather than replaying the error.

  Kept out of Search.tsx so the tests can drive it with a mocked fetch.
*/
let pending: Promise<SearchIndex> | null = null;

export function loadSearchIndex(url = "/search-index.json"): Promise<SearchIndex> {
  pending ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`search index: HTTP ${r.status}`);
      return r.json() as Promise<IndexFile>;
    })
    .then(prepare)
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

/** For tests: forget a cached index. */
export function resetSearchIndex(): void {
  pending = null;
}
