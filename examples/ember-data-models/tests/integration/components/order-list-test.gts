import type Owner from '@ember/owner';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import OrderList from 'example-ember-data-models/components/order-list';
import type Order from 'example-ember-data-models/models/order';
import type Store from 'example-ember-data-models/services/store';
import { OrderListHarness } from 'example-ember-data-models/tests/harnesses/order-list';

async function findOrders(owner: Owner): Promise<Order[]> {
  const store = owner.lookup('service:store') as Store;
  return (await store.findAll('order')).slice() as Order[];
}

module('Integration | OrderList', function (hooks) {
  setupRenderingTest(hooks);

  test('each order reads its state as an enum', async function () {
    const orders = await findOrders(this.owner);
    await render(<template><OrderList @orders={{orders}} /></template>);
    const list = new OrderListHarness(ember());
    await list.rows.should.eql([
      '#1001 Ada Lovelace Pending Ship',
      '#1002 Grace Hopper Shipped Deliver',
      '#1003 Katherine Johnson Delivered',
      '#1004 Alan Turing Cancelled',
    ]);
    // @is() works under Ember decorators.
    await (await list.orders.last()).isMuted.should.be.true();
    await list.orders.first().badgeClasses.should.include('badge--pending');
  });

  test('@is() and @isNot() answer under Ember decorators', async function (assert) {
    const { OrderState } = await import('example-ember-data-models/enums/order-state');
    assert.deepEqual(
      (OrderState.values as InstanceType<typeof OrderState>[]).map((state) => [
        state.isPending,
        state.isCancelled,
        state.isNotCancelled,
      ]),
      [
        [true, false, true],
        [false, false, true],
        [false, false, true],
        [false, true, false],
      ],
    );
  });

  test('the filter is built from OrderState.values', async function () {
    const orders = await findOrders(this.owner);
    await render(<template><OrderList @orders={{orders}} /></template>);
    const list = new OrderListHarness(ember());
    await list.filterOptions.should.eql(['All', 'Pending', 'Shipped', 'Delivered', 'Cancelled']);
    await list.filterBy('delivered');
    await list.rows.should.eql(['#1003 Katherine Johnson Delivered']);
  });

  test('setting an enum serializes it back to its raw value', async function (assert) {
    const orders = await findOrders(this.owner);
    await render(<template><OrderList @orders={{orders}} /></template>);
    const list = new OrderListHarness(ember());
    await list.orders.first().advance();
    await list.orders.nth(0).text.should.equal('#1001 Ada Lovelace Shipped Deliver');
    await list.orders.nth(1).text.should.equal('#1002 Grace Hopper Shipped Deliver');
    const sent = orders[0]!.serialize() as { data: { attributes: { state: unknown } } };
    assert.strictEqual(sent.data.attributes.state, 'shipped');
    await list.json(0).should.include('"state":"shipped"');
  });
});
