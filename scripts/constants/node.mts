/**
 * @file Node.js-related constants.
 */

import os from 'node:os'

const platform = os.platform()
export const WIN32 = platform === 'win32'

// Maintained Node.js versions.
// Manual version list: https://nodejs.org/en/about/previous-releases
// Updated October 15th, 2025.
export const maintainedNodeVersions = Object.freeze(
  Object.assign(['18.20.8', '20.19.5', '22.20.0', '24.9.0'], {
    last: '18.20.8',
    previous: '20.19.5',
    current: '22.20.0',
    next: '24.9.0',
  }),
)

const OVERRIDE_NODE_MAJOR = 18
export const FLOOR_NODE_VERSION = `${OVERRIDE_NODE_MAJOR}.0.0`
export const PACKAGE_DEFAULT_NODE_RANGE = `>=${OVERRIDE_NODE_MAJOR}`
