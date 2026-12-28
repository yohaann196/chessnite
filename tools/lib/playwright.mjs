/** Playwright from the project if it is there, else the one installed on the machine. */
import { createRequire } from 'node:module';
const find = () => {
  for (const at of [import.meta.url, '/usr/lib/node_modules/', '/usr/local/lib/node_modules/']) {
    try {
      return createRequire(at)('playwright');
    } catch {
      // not here
    }
  }
  throw new Error('Playwright is missing: npm install --no-save playwright');
};
export const { chromium } = find();
