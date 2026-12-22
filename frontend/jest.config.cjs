module.exports = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '\\.(css|less|scss)$': 'identity-obj-proxy',
    '^.*config/env\\.js$': '<rootDir>/src/__mocks__/env.js',
  },
  transformIgnorePatterns: ['/node_modules/(?!(lowlight|highlight.js|devlop|yjs|y-protocols|lib0)/)'],
  transform: {
    '^.+\\.(js|jsx)$': [
      'babel-jest',
      {
        presets: [
          ['@babel/preset-env', { targets: { node: 'current' } }],
          ['@babel/preset-react', { runtime: 'automatic' }],
        ],
      },
    ],
  },
  testMatch: ['<rootDir>/src/**/*.test.{js,jsx}', '<rootDir>/src/__tests__/**/*.test.{js,jsx}'],
  collectCoverageFrom: ['src/**/*.{js,jsx}', '!src/main.jsx'],
  coverageReporters: ['text-summary', 'lcov'],
};
