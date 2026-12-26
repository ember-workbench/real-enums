import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import OrderList from 'example-ember-warp-drive/components/order-list';
import { OrderListHarness } from 'example-ember-warp-drive/tests/harnesses/order-list';

module('Integration | OrderList', function (hooks) {
  setupRenderingTest(hooks);

  test('each order reads its state as an enum', async function () {
    await render(<template><OrderList /></template>);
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
    const { OrderState } = await import('example-ember-warp-drive/enums/order-state');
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
    await render(<template><OrderList /></template>);
    const list = new OrderListHarness(ember());
    await list.filterOptions.should.eql(['All', 'Pending', 'Shipped', 'Delivered', 'Cancelled']);
    await list.filterBy('delivered');
    await list.rows.should.eql(['#1003 Katherine Johnson Delivered']);
  });

  test('a raw value pushed into the cache hydrates back into an enum', async function () {
    await render(<template><OrderList /></template>);
    const list = new OrderListHarness(ember());
    await list.orders.first().advance();
    await list.orders.nth(0).text.should.equal('#1001 Ada Lovelace Shipped Deliver');
    await list.orders.nth(1).text.should.equal('#1002 Grace Hopper Shipped Deliver');
  });
});
