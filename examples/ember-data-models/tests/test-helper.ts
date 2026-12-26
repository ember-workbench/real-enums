import '@warp-drive/ember/install'
import Application from 'example-ember-data-models/app'
import config from 'example-ember-data-models/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { setup } from 'qunit-dom'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'

// Each `.should` check counts as a QUnit assertion, and `testId('x')` finds `data-test-x`.
install(QUnit)
configure({ testIdAttribute: 'data-test-*' })

export function start() {
  setApplication(Application.create(config.APP))

  setup(QUnit.assert)
  setupEmberOnerrorValidation()

  qunitStart()
}
