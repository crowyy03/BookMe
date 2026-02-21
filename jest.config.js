/** @type {import('jest').Config} */
module.exports = {
  projects: [
    '<rootDir>/packages/db/jest.config.js',
    '<rootDir>/packages/core/jest.config.js',
    '<rootDir>/packages/ui/jest.config.js',
    '<rootDir>/apps/client-bot/jest.config.js',
    '<rootDir>/apps/master-bot/jest.config.js',
    '<rootDir>/apps/worker/jest.config.js',
  ],
  testTimeout: 10000,
};
