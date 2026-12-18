import { profile } from './project.mjs'
export const signIn = (page, url) => signInAs(page, url, profile.account)
// Sign in with the caller's own account. The form fields come from the
// profile; the username and password are used once and never kept.
export async function signInAs(page, url, { username, password }) {
  const { userField, passwordField } = profile.account
  await page.goto(url)
  await page.locator('input[name="' + userField + '"]').fill(username)
  const field = page.locator('input[name="' + passwordField + '"]')
  await field.fill(password)
  await Promise.all([page.waitForNavigation(), field.press('Enter')])
  if (await field.isVisible()) throw Error('No signed-in session')
  await page.waitForLoadState('domcontentloaded')
}
