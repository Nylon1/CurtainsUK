import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogueFailureStatus } from '../catalogue-failure';

test('failed reads and unexpected catalogue exceptions are service failures', () => {
  for (const error of [new Error('RETAIL_SEARCH_UNAVAILABLE'), new Error('RETAIL_CATALOGUE_UNAVAILABLE'),
    new TypeError('fetch failed'), new Error('SUPPLIER_DATABASE_NOT_CONFIGURED'), null])
    assert.equal(catalogueFailureStatus(error), 503);
});
test('invalid fabric references and oversized pages remain input errors', () => {
  for (const code of ['FABRIC_REFERENCE_INVALID', 'RETAIL_PAGE_TOO_LARGE'])
    assert.equal(catalogueFailureStatus(new Error(code)), 400);
});
