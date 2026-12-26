import '@warp-drive/ember/install'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/joinery.css'
import Application from '@ember/application'
import compatModules from '@embroider/virtual/compat-modules'
import Resolver from 'ember-resolver'
import loadInitializers from 'ember-load-initializers'
import config from 'example-ember-data-models/config/environment'
import setupInspector from '@embroider/legacy-inspector-support/ember-source-4.12'

export default class App extends Application {
  modulePrefix = config.modulePrefix
  podModulePrefix = config.podModulePrefix
  Resolver = Resolver.withModules(compatModules)
  inspector = setupInspector(this)
}

loadInitializers(App, config.modulePrefix, compatModules)
