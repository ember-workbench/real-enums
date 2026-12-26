import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { fn } from '@ember/helper';
import { on } from '@ember/modifier';
import { Button, NativeSelect } from '@ember-joinery/ember';
import { OrderState } from 'example-ember-data-models/enums/order-state';
import type Order from 'example-ember-data-models/models/order';

export default class OrderList extends Component<{ Args: { orders: Order[] } }> {
  @tracked filter = '';

  get orders() {
    return this.args.orders;
  }

  get shown() {
    const state = OrderState.valueFor(this.filter);
    return state ? this.orders.filter((order) => order.state === state) : this.orders;
  }

  setFilter = (value: string) => {
    this.filter = value;
  };

  // A local edit: the model holds the enum, and serialize() runs the transform to produce
  // exactly what save() would send.
  advance = (order: Order) => {
    order.state = order.state.next!;
  };

  // serialize() reads through a snapshot, which Glimmer cannot track, so the state is passed in
  // to re-run this when it changes.
  json = (order: Order, _state: OrderState) => JSON.stringify(order.serialize());

  <template>
    <section data-test-order-list>
      <h1>Orders</h1>
      <label>
        State
        <NativeSelect @name="state" @onValueChange={{this.setFilter}} as |s|>
          <s.Option @value="">All</s.Option>
          {{#each OrderState.values as |state|}}
            <s.Option @value={{state.value}}>{{state.label}}</s.Option>
          {{/each}}
        </NativeSelect>
      </label>
      <ul>
        {{#each this.shown as |order|}}
          <li data-test-order class={{if order.state.isCancelled "muted"}}>
            <span>#{{order.id}} {{order.customer}}</span>
            <span data-test-order-state class={{order.state.className}}>{{order.state.label}}</span>
            {{#if order.state.advanceLabel}}
              <Button
                @name="advance"
                @size="sm"
                type="button"
                {{on "click" (fn this.advance order)}}
              >{{order.state.advanceLabel}}</Button>
            {{/if}}
          </li>
        {{/each}}
      </ul>
      <details>
        <summary>As save() would send it</summary>
        {{#each this.orders as |order|}}
          <pre data-test-json={{order.id}}>{{this.json order order.state}}</pre>
        {{/each}}
      </details>
    </section>
  </template>
}
