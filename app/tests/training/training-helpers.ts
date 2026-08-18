import { expect, type Page, type TestInfo } from '@playwright/test'
import { copyFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

export const TRAINING_ADMIN = {
  email: process.env.TRAINING_ADMIN_EMAIL ?? '',
  password: process.env.TRAINING_ADMIN_PASSWORD ?? '',
} as const

export const TRAINING_PAUSE = {
  short: 700,
  medium: 1_200,
  long: 1_800,
} as const

export async function pause(page: Page, duration = TRAINING_PAUSE.medium): Promise<void> {
  await page.waitForTimeout(duration)
}

export async function loginAsAdmin(page: Page): Promise<void> {
  if (!TRAINING_ADMIN.email || !TRAINING_ADMIN.password) {
    throw new Error('TRAINING_ADMIN_EMAIL and TRAINING_ADMIN_PASSWORD are required')
  }
  await page.goto('/#/login')
  await expect(page.getByLabel('Correo electrónico')).toBeVisible()
  await pause(page)
  await page.getByLabel('Correo electrónico').fill(TRAINING_ADMIN.email)
  await pause(page, TRAINING_PAUSE.short)
  await page.getByLabel('Contraseña').fill(TRAINING_ADMIN.password)
  await pause(page, TRAINING_PAUSE.short)
  await page.getByRole('button', { name: /entrar/i }).click()
  await expect(page).toHaveURL(/#\/dashboard/)
  await expect(page.getByText('Registrados')).toBeVisible()
}

export async function finishTrainingVideo(
  page: Page,
  testInfo: TestInfo,
  filename: string,
): Promise<void> {
  const video = page.video()
  await page.close()
  if (!video) throw new Error(`Video recording was not enabled for ${testInfo.title}`)

  const source = await video.path()
  const destinationDirectory = path.resolve(process.cwd(), 'training-videos')
  await mkdir(destinationDirectory, { recursive: true })
  await copyFile(source, path.join(destinationDirectory, filename))
}

export async function generatePublicCourseLink(page: Page): Promise<{ name: string; url: string }> {
  const coursesResponse = await page.request.get('http://localhost:4321/api/courses')
  expect(coursesResponse.ok()).toBeTruthy()
  const coursesBody = (await coursesResponse.json()) as {
    data: Array<{ id: string | number; name: string; estado: string }>
  }
  const course = coursesBody.data.find(item => item.estado === 'enrolling') ?? coursesBody.data[0]
  if (!course) throw new Error('The local seeded database has no course available for training')

  const linkResponse = await page.request.post(
    `http://localhost:4321/api/courses/${course.id}/public-link`,
  )
  expect(linkResponse.ok()).toBeTruthy()
  const linkBody = (await linkResponse.json()) as { data: { publicUrl: string } }
  return { name: course.name, url: linkBody.data.publicUrl }
}
