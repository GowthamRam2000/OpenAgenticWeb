import { profile } from './project.mjs'
export async function signIn(page, url) {
  const { userField, passwordField, username, password } = profile.account
  await page.goto(url)
  await page.locator('input[name="' + userField + '"]').fill(username)
  const field = page.locator('input[name="' + passwordField + '"]')
  await field.fill(password)
  await Promise.all([page.waitForNavigation(), field.press('Enter')])
  if (await field.isVisible()) throw Error('No signed-in session')
  await page.waitForLoadState('domcontentloaded')
}
