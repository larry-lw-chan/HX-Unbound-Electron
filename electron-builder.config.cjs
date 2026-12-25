'use strict';

// electron-builder reads the build settings from the root package.json. This thin JS layer supplies the one thing
// JSON cannot: the afterPack hook, a function loaded from scripts/after-pack.js.

const afterPack = require('./scripts/after-pack.js').default;

module.exports = {
  ...require('./package.json').build,
  afterPack,
};
