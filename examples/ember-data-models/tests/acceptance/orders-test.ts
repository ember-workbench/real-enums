import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { OrderListHarness } from 'example-ember-data-models/tests/harnesses/order-list'

module('Acceptance | orders', function (hooks) {
  setupApplicationTest(hooks)

  test('the app boots and lists every order with its state', async function () {
    await visit('/')
    const list = new OrderListHarness(ember())
    await list.orders.count.should.equal(4)
    await list.orders.first().state.should.equal('Pending')
  })
})
