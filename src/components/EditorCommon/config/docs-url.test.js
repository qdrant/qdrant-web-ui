// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDocsUrl } from './docs-url';

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

const openapi = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/openapi.json'), 'utf-8'));

const operations = Object.entries(openapi.paths).flatMap(([path, pathItem]) =>
  HTTP_METHODS.filter((method) => pathItem[method]).map((method) => ({
    name: `${method.toUpperCase()} ${path}`,
    operation: pathItem[method],
  }))
);

describe('docs URLs for openapi operations', () => {
  it('finds operations in the spec', () => {
    expect(operations.length).toBeGreaterThan(0);
  });

  it.each(operations)('$name has an operationId and a tag', ({ operation }) => {
    expect(operation.operationId).toBeTruthy();
    expect(operation.tags?.length).toBeGreaterThan(0);
  });

  it.concurrent.each(operations)(
    '$name links to an existing docs page',
    async ({ operation }) => {
      const url = getDocsUrl(operation);
      const response = await fetch(url, { redirect: 'follow' });
      expect(response.status, `${url} returned ${response.status}`).toBe(200);
    },
    30000
  );
});
