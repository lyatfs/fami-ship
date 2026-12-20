import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftValues, shipmentKey } from '../dist/shipment-draft.js';

const draft = { version: 1, status: 'DRAFT', fields: {
  receivername: 'An', receiverprovincecode: 'HN', receiverdistrictcode: 'BD',
  weight: 0.5, codamount: 0, senderphone: 'fake', shopcode: 'OTHER',
}, issues: [] };

test('Only suggestions for untouched shipment fields can be applied', () => {
  const edits = new Set(['receivername', 'receiverprovincecode']);
  assert.deepEqual(draftValues(draft, edits, 'HCM'), { weight: 0.5, codamount: 0 });
  assert.equal(draftValues(draft, edits, 'HN').receiverdistrictcode, 'BD');
  assert.equal(draftValues(draft, new Set(['receiverdistrictcode']), 'DN').receiverprovincecode, 'DN');
});

test('Ambiguous COD requires manual confirmation and never overrides a manual amount', () => {
  const uncertain = { ...draft, fields: { weight: 1 }, issues: [{ field: 'codamount', code: 'COD_UNKNOWN' }] };
  assert.deepEqual(draftValues(uncertain, new Set(), ''), { weight: 1, codamount: '' });
  assert.deepEqual(draftValues(uncertain, new Set(['codamount']), ''), { weight: 1 });
});

test('Split, unsupported and unknown draft versions do not modify the form', () => {
  for (const change of [{ status: 'SPLIT_REQUIRED' }, { status: 'UNSUPPORTED' }, { version: 2 }]) {
    assert.equal(draftValues({ ...draft, ...change }, new Set(), ''), null);
  }
});

test('Confirmation retries keep their key only for the same form and unchanged content', () => {
  const form = {};
  const key = shipmentKey(form, draft.fields);
  assert.equal(shipmentKey(form, { ...draft.fields }), key);
  assert.notEqual(shipmentKey({}, draft.fields), key);
  assert.notEqual(shipmentKey(form, { ...draft.fields, codamount: 420000 }), key);
});
