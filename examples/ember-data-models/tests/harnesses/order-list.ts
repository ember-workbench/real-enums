import { ComponentHarness, Harness, role, testId } from '@harnessed-ts/core'
import { NativeSelectHarness } from '@ember-joinery/test-support'

/** The text of an element, with its whitespace collapsed. */
const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

/** One order in the list: its id and customer, its state badge and its advance button. */
export class OrderHarness extends ComponentHarness {
  /** All the text of the row, for example "#1001 Ada Lovelace Pending Ship". */
  async text(): Promise<string> {
    return squash(await this.self.text())
  }

  /** True when the row is muted (a cancelled order). */
  async isMuted(): Promise<boolean> {
    return classesOf(await this.self.attribute('class')).includes('muted')
  }

  /** The text of the state badge, for example "Pending". */
  async state(): Promise<string> {
    return squash(await this.elementBy(testId('order-state')).text())
  }

  /** The classes of the state badge, for example `['badge', 'badge--pending']`. */
  async badgeClasses(): Promise<string[]> {
    return classesOf(await this.elementBy(testId('order-state')).attribute('class'))
  }

  /** Moves the order to its next state with its advance button (a Joinery Button). */
  async advance(): Promise<void> {
    await this.elementBy(role('button')).click()
  }
}

function classesOf(value: string | null): string[] {
  return (value ?? '').split(' ').filter(Boolean)
}

/** The `<OrderList>` of the example: the state filter and the orders. */
export class OrderListHarness extends ComponentHarness {
  /** Every order that shows, top first. */
  get orders(): OrderHarness {
    return this.childHarness(OrderHarness)
  }

  /** The state filter: a Joinery NativeSelect. */
  get stateFilter(): NativeSelectHarness {
    return new NativeSelectHarness('state')
  }

  /** The text of every order that shows, top first. */
  async rows(): Promise<string[]> {
    return this.orders.map(order => order.text())
  }

  /** The text of every option of the filter. */
  async filterOptions(): Promise<string[]> {
    return this.stateFilter.optionTexts
  }

  /** Shows only the orders in this state (its raw value; `''` for all). */
  async filterBy(value: string): Promise<void> {
    await this.stateFilter.select(value)
  }

  /** The JSON that save() would send for the order at this index (ember-data only). */
  async json(index: number): Promise<string> {
    return this.elementBy(testId('json')).nth(index).text()
  }
}

// The app compiles legacy decorators, so it applies the class decorator `@Harness` as a call.
const context = {} as ClassDecoratorContext
Harness({ host: testId('order') })(OrderHarness, context)
Harness({ host: testId('order-list') })(OrderListHarness, context)
