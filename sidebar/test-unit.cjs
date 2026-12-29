process.chdir(__dirname)
require('jest').run(['--config', 'jest.config.cjs', '--runInBand', ...process.argv.slice(2)])
