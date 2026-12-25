'use strict';

// electron-builder reads the build settings from the root package.json. This thin JS layer supplies the one thing
// JSON cannot: the afterPack hook is a function loaded from scripts/after-pack.js, which sits outside the frontend
// project directory electron-builder packages.

const afterPack = require('./scripts/after-pack.js').default;

module.exports = {
  ...require('./package.json').build,
  afterPack,
};
