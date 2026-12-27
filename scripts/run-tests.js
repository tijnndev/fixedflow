// Runs all src/**/*.test.ts files. Node only expands globs itself from version 21 on.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = fs.readdirSync(path.join(root, 'src'), { recursive: true })
  .filter(file => file.endsWith('.test.ts'))
  .map(file => path.join('src', file));

const { status } = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files], {
  cwd: root,
  stdio: 'inherit',
});
process.exit(status ?? 1);
