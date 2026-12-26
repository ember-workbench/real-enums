---
name: real-enums
description: Model a closed set of string values (a status, a kind, a priority) as a Real Enums class (@real-enums/core), with labels, predicates, exhaustive match and data-layer adapters. Use when code has a string union, an if/else or switch over string states, or a dropdown of fixed options.
---

# Real Enums

An enum is a class. Each member is a singleton, so `===` works. The label, the CSS class and
"what comes next" live on the member, not in an `if` ladder in each template.

Guide: https://ember-workbench.dev/real-enums/ · For agents:
https://ember-workbench.dev/real-enums/llms.txt

## Rules

- In an Ember package or app, a closed set of strings in app code or in a public API is a Real
  Enums class, not a string union. A zero-dependency core package can keep a string union.
- Declare each member with `Cls.of(value)`, not `new`.
- Branch with `Cls.match(value).when(...).exhaustive()`. Do not use `if` or `switch` over
  members: the compiler does not check them.
- Cases are members, never strings.
- Fix a `match` type error: handle the member that it names. Do not cast.

## Declare an enum

```ts
import { Enum, is, isNot } from '@real-enums/core'

export class OrderState extends Enum {
  static Pending = OrderState.of('pending')
  static Shipped = OrderState.of('shipped')
  static Cancelled = OrderState.of('cancelled')

  @is() accessor isPending!: boolean // Ember (legacy decorators): @is() declare isPending: boolean
  @isNot() accessor isNotCancelled!: boolean

  get className() {
    return `badge badge--${this.value}`
  }
}
```

- `value` is the raw string. `label` capitalizes it. Override `label` or translate it.
- `OrderState.values` gives all members in order. Its type is `any[]`, so annotate it:
  `const all: OrderState[] = OrderState.values`.
- `OrderState.valueFor(raw)` gives the member, or `undefined`.
- The name after `is` or `isNot` must be a static member. A typo throws on the first read.

In a template, ask the member: `<span class={{order.state.className}}>{{order.state.label}}</span>`.
Build a list of options from `OrderState.values`. In a guide or demo, use a Joinery select, not
a raw `<select>`.

## Match

```ts
const statusText = (state: OrderState) =>
  OrderState.match(state)
    .when([OrderState.Pending, OrderState.Shipped], () => 'In progress')
    .when([OrderState.Cancelled], () => 'Cancelled')
    .exhaustive()
```

A new member breaks each `.exhaustive()` until you handle it. `.otherwise(fn)` turns the check
off; use it only when a default is correct.

## Wire data

- `OrderState.codec()` gives `{ parse, serialize }`. `parse` is lenient: an unknown value gives
  `undefined`.
- `mapFields<Order[]>(json, { state: OrderState, 'lines.status': LineStatus })` maps paths in
  a copy.
- `realEnum(OrderState)` is a strict Standard Schema validator, for example for a Formwright
  form.
- Adapters: `@real-enums/warp-drive`, `tanstack-query`, `swr`, `rtk-query`, `apollo`, `urql`.

WarpDrive legacy model:

```ts
import Model, { attr } from '@warp-drive/legacy/model'
import type { EnumTransform } from '@real-enums/warp-drive'

export default class Order extends Model {
  @attr<EnumTransform>('enum', { enum: OrderState }) declare state: OrderState
}
```

## Labels in other languages

Set `static i18n = 'order-state'` on the enum, and call `setTranslator(translator)` once at
startup. `messagesFor(OrderState)` gives the messages for a msgid catalog.

## Tests

Unit tests of an enum can use `expect` or `assert.equal`. Component tests that show a label use
a Harnessed harness and `@harnessed-ts/should` matchers
(`await h.status.should.equal('Pending')`), not raw `find` or `assert.dom`.
