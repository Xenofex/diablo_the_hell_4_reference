import { test as base, expect } from '@playwright/test';

function ignoreConsole(text: string) {
  // Chrome requests /favicon.ico on its own. The response listener below reports
  // any other failed load, including the URL.
  return /favicon\.ico|Download the React DevTools|\[vite\] connected|Failed to load resource: the server responded with a status of/i.test(
    text,
  );
}

/** Fails the test when the page throws or a real asset 404s. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (!ignoreConsole(text)) errors.push(text);
    });
    page.on('response', response => {
      if (response.status() < 400) return;
      if (/favicon\.ico(?:$|\?)/i.test(response.url())) return;
      errors.push(`${response.status()} ${response.url()}`);
    });
    await use(page);
    expect(errors, 'page errors').toEqual([]);
  },
});

export { expect };
