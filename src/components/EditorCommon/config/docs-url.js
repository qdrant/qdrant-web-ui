export const DOCS_BASE_URL = 'https://api.qdrant.tech/api-reference/';

// Operations whose docs page slug does not follow the `<tag>/<operation-id>` convention.
const DOCS_PATH_OVERRIDES = {
  search_matrix_pairs: 'search/matrix-pairs',
  search_matrix_offsets: 'search/matrix-offsets',
};

/**
 * Build the API reference URL for an OpenAPI operation.
 * @param {{operationId: string, tags: string[]}} operation
 * @return {string}
 */
export function getDocsUrl(operation) {
  const override = DOCS_PATH_OVERRIDES[operation.operationId];
  if (override) {
    return DOCS_BASE_URL + override;
  }
  const operationId = operation.operationId.replaceAll('_', '-').toLowerCase();
  const tag = operation.tags[0].toLowerCase();
  return DOCS_BASE_URL + tag + '/' + operationId;
}
