import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');

async function register(page: Page) {
  const email = `nova-${randomUUID()}@example.test`;
  const password = `Nova!8-${randomUUID()}`;
  await page.goto('/#/tasks');
  await expect(page).toHaveURL(/#\/login$/);
  await link(page, 'Create account').click();
  await page.getByLabel('Your name').fill('Taylor');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Create account').click();
  await expect(page).toHaveURL(/#\/login$/);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await button(page, 'Sign in').click();
  await expect(page.getByRole('heading', { name: /Taylor\./ })).toBeVisible();
}
async function title(page: Page, value: string) {
  await dialog(page).getByRole('textbox', { name: 'Title', exact: true }).fill(value);
}
async function save(page: Page, name: string) {
  await dialog(page).getByRole('button', { name, exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}
async function navigate(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
}

test('projects, task updates, automation notifications and account isolation', async ({ page }) => {
  await register(page);
  await link(page, 'Settings').click();
  const notifications = page.getByLabel('Receive workspace notifications');
  if (!(await notifications.isChecked())) {
    await notifications.check();
    await button(page, 'Save preferences').click();
    await expect(page.getByRole('status')).toContainText('Preferences saved');
  }
  await navigate(page, 'Today');
  await button(page, 'New project').click();
  await title(page, 'Launch project');
  await save(page, 'Create project');
  await navigate(page, 'Projects');
  await expect(page.getByText('Launch project', { exact: true })).toBeVisible();
  await navigate(page, 'Automations');
  await button(page, 'New rule').click();
  await title(page, 'Finish alert');
  await dialog(page).getByLabel('When').selectOption('task_done');
  await save(page, 'Create rule');
  await expect(page.getByText('Finish alert', { exact: true })).toBeVisible();
  await navigate(page, 'Tasks');
  await button(page, 'New task').click();
  await title(page, 'Draft release');
  await dialog(page).getByLabel('Project').selectOption({ label: 'Launch project' });
  await save(page, 'Create task');
  await page.getByText('Draft release', { exact: true }).click();
  await title(page, 'Publish release');
  await dialog(page).getByLabel('Comment', { exact: true }).fill('Ready to publish');
  await button(page, 'Post').click();
  await expect(dialog(page).getByText('Ready to publish')).toBeVisible();
  await save(page, 'Save changes');
  await button(page, 'Complete Publish release').click();
  await expect(button(page, 'Reopen Publish release')).toBeVisible();
  await page.reload();
  await button(page, 'Completed').click();
  await expect(page.getByText('Publish release', { exact: true })).toBeVisible();
  await navigate(page, 'Analytics');
  await page.getByText('Completion history this week').click();
  await expect(page.locator('details').getByText('Publish release', { exact: true })).toBeVisible();
  await navigate(page, 'Notifications');
  await button(page, 'Mark read').first().click();
  await expect(button(page, 'Mark unread').first()).toBeVisible();
  await link(page, 'Settings').click();
  await button(page, 'Sign out').click();
  await expect(page).toHaveURL(/#\/login$/);
  await register(page);
  await navigate(page, 'Tasks');
  await expect(page.getByText('No tasks here')).toBeVisible();
  await expect(page.getByText('Publish release')).toHaveCount(0);
});

test('mobile navigation, knowledge, goals, habits, calendar and preferences persist', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page);
  async function mobile(name: string) {
    await button(page, 'Open navigation').click();
    await navigate(page, name);
  }
  await mobile('Knowledge');
  await button(page, 'New note').click();
  await title(page, 'Field notes');
  await dialog(page).getByRole('textbox', { name: 'Note content' }).fill('Observe before acting.');
  await save(page, 'Create note');
  await page.getByText('Field notes', { exact: true }).click();
  await expect(page.getByText('Observe before acting.')).toBeVisible();
  await mobile('Goals');
  await button(page, 'New goal').click();
  await title(page, 'Read three books');
  await dialog(page).getByLabel('Target').fill('3');
  await save(page, 'Create goal');
  await button(page, '+ 1').click();
  await expect(page.locator('article strong').filter({ hasText: '1 / 3' })).toBeVisible();
  await page.getByText('Progress history').click();
  await expect(page.locator('details').getByText('0 / 3')).toBeVisible();
  await expect(page.locator('details').getByText('1 / 3')).toBeVisible();
  await mobile('Habits');
  await button(page, 'New habit').click();
  await title(page, 'Take a walk');
  await save(page, 'Create habit');
  await page.locator('.week button.today').click();
  await expect(page.getByText('1 day logged in total')).toBeVisible();
  await mobile('Calendar');
  await button(page, 'New event').click();
  await title(page, 'Reading time');
  await save(page, 'Create event');
  await button(page, 'Day').click();
  await expect(page.getByText('Reading time', { exact: true })).toBeVisible();
  await expect(
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).resolves.toBe(true);
  await button(page, 'Open navigation').click();
  await link(page, 'Settings').click();
  await page.getByLabel('Appearance').selectOption('light');
  await button(page, 'Save preferences').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await mobile('Knowledge');
  await expect(page.getByText('Field notes', { exact: true })).toBeVisible();
});

test('quick capture, attachment, focus session and weekly minutes', async ({ page }) => {
  await register(page);
  await page.keyboard.press('Control+k');
  await page.getByLabel('Command', { exact: true }).fill('Tasks');
  await page.keyboard.press('Enter');
  await page.getByLabel('Quick task').fill('Edit manuscript tomorrow high priority #writing');
  await button(page, 'Review').click();
  await expect(dialog(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Edit manuscript');
  await expect(dialog(page).getByLabel('Priority')).toHaveValue('high');
  await save(page, 'Create task');
  await page.getByText('Edit manuscript', { exact: true }).click();
  await dialog(page).getByLabel('Attach file').setInputFiles({
    name: 'draft.txt', mimeType: 'text/plain', buffer: Buffer.from('Draft from the browser'),
  });
  await expect(dialog(page).getByRole('link', { name: 'draft.txt' })).toBeVisible();
  await page.keyboard.press('Escape');
  await navigate(page, 'Focus');
  await page.getByLabel('Minutes (1–180)').fill('1');
  await page.getByRole('combobox', { name: 'Task', exact: true }).selectOption({ label: 'Edit manuscript' });
  await button(page, 'Start timer').click();
  await expect(page.getByRole('timer')).toHaveText('01:00');
  await button(page, 'Pause').click();
  await button(page, 'Resume').click();
  await expect(page.locator('.metric')).toHaveText('1 min', { timeout: 75000 });
  await page.reload();
  await expect(page.locator('.metric')).toHaveText('1 min');
  await navigate(page, 'Analytics');
  await expect(page.getByRole('button', { name: /Focus minutes/ }).locator('.metric')).toHaveText('1');
});

test('assistant exposes missing configuration or persists real streamed messages', async ({
  page,
}) => {
  await register(page);
  await navigate(page, 'Assistant');
  const unavailable = page.getByText('AI provider not configured', { exact: true });
  const input = page.getByLabel('Message NOVA');
  await expect(unavailable.or(input)).toBeVisible();
  if (await unavailable.isVisible()) {
    await expect(input).toHaveCount(0);
    return;
  }
  const message = 'Please propose a single task titled Write launch notes.';
  await input.fill(message);
  await button(page, 'Send').click();
  await expect(page.locator('#thread article')).toHaveCount(2, { timeout: 90000 });
  await expect(button(page, 'Send')).toBeVisible({ timeout: 90000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  const confirm = button(page, 'Confirm & create task');
  if (await confirm.isVisible()) {
    await confirm.click();
    await expect(page.getByText('Task created', { exact: true })).toBeVisible();
  }
  await page.reload();
  await page.locator('.threads button.ghost').first().click();
  await expect(page.getByText(message, { exact: true })).toBeVisible();
});
