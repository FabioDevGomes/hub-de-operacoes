import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuruMediaRoutes } from '../src/tracking/tracking-gurumedia-routes.mjs';

const track = { platform: 'gurumedia', hostname: 'produto.example', productLabel: 'Nutrova ClearVue - conta 5413', productKey: 'nutrova-clearvue-conta-5413' };
const account = { account: '5413', accountId: '123-456-5413', product: 'Nutrova ClearVue', productKey: 'nutrova-clearvue', mccId: '353-379-6641' };
const action = { mccCustomerId: '3533796641', resourceName: 'customers/3533796641/conversionActions/123', status: 'ENABLED', type: 'UPLOAD_CLICKS', category: 'PURCHASE' };

test('gera rota somente com conta, MCC e ação elegíveis', () => {
  const { routes, omitted } = buildGuruMediaRoutes([track], [account], [action]);
  assert.equal(omitted, 0);
  assert.deepEqual(routes, [{ presell_host: 'produto.example', product_key: track.productKey, customer_id: '1234565413', mcc_customer_id: '3533796641', conversion_action_resource_name: action.resourceName }]);
});

test('omite associação ambígua, ação inválida e tracks duplicadas', () => {
  assert.equal(buildGuruMediaRoutes([track], [account, { ...account, accountId: '999-888-5413' }], [action]).routes.length, 0);
  assert.equal(buildGuruMediaRoutes([track], [account], [{ ...action, status: 'REMOVED' }]).routes.length, 0);
  assert.deepEqual(buildGuruMediaRoutes([track, track], [account], [action]), { routes: [], omitted: 2 });
});
