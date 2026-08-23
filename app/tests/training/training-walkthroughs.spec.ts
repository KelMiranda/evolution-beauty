import { expect, test } from '@playwright/test'
import {
  finishTrainingVideo,
  generatePublicCourseLink,
  loginAsAdmin,
  pause,
  TRAINING_PAUSE,
} from './training-helpers'

test.describe.configure({ mode: 'serial' })

test('01 - login and dashboard overview', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await pause(page, TRAINING_PAUSE.long)

  for (const label of ['Registrados', 'Esta semana', 'Facilitadores', 'Cursos activos']) {
    await expect(page.getByText(label, { exact: true })).toBeVisible()
  }
  await page.getByText('Registros por mes').scrollIntoViewIfNeeded()
  await pause(page, TRAINING_PAUSE.long)

  await finishTrainingVideo(page, testInfo, '01-inicio-de-sesion-y-dashboard.webm')
})

test('02 - registros management and filtered export', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await page.getByRole('link', { name: 'Registros' }).click()
  await expect(page.getByRole('heading', { name: 'Registros' })).toBeVisible()
  await pause(page)

  const search = page.getByPlaceholder('Buscar...')
  await search.fill('Daniela Peña')
  await expect(page.getByText('Daniela Peña', { exact: true })).toBeVisible()
  await pause(page)

  const row = page.getByRole('row').filter({ hasText: 'Daniela Peña' })
  await row.getByRole('button', { name: 'Ver' }).click()
  const detailModal = page.getByRole('heading', { name: 'Daniela Peña' }).locator('..')
  await expect(detailModal).toBeVisible()
  await pause(page)
  await detailModal.getByRole('button', { name: 'Editar' }).click()
  await expect(page.getByRole('heading', { name: 'Editar registro' })).toBeVisible()
  await page.getByLabel('Función').selectOption('Facilitador')
  await pause(page)
  await page.getByRole('button', { name: 'Cancelar' }).click()

  const lifecycleButton = page.locator('button[aria-label$="registro de Daniela Peña"]')
  const originalAction = await lifecycleButton.getAttribute('aria-label')
  const participantId = await row.getAttribute('data-participant-id')
  if (!participantId) throw new Error('Selected participant row has no participant id')
  await lifecycleButton.click()
  await expect(page.getByText('Daniela Peña', { exact: true })).toHaveCount(0)
  await pause(page)
  const restoreResponse = await page.request.patch('http://localhost:4321/api/participants', {
    data: { id: Number(participantId), lifecycleState: 'active' },
  })
  expect(restoreResponse.ok()).toBeTruthy()
  await page.reload()
  await page.getByPlaceholder('Buscar...').fill('Daniela Peña')
  await expect(page.locator('button[aria-label$="registro de Daniela Peña"]')).toHaveAttribute(
    'aria-label',
    originalAction ?? '',
  )

  const downloadPromise = page.waitForEvent('download')
  await page.getByTitle('Exportar a Excel').click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/i)
  await pause(page)

  await finishTrainingVideo(page, testInfo, '02-gestion-de-registros.webm')
})

test('03 - courses search, edit modal, location and public link', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await page.getByRole('link', { name: 'Cursos' }).click()
  await expect(page.getByRole('heading', { name: 'Cursos' })).toBeVisible()
  await page.getByPlaceholder('Buscar cursos...').fill('Dermocosmética Aplicada')
  const row = page.getByRole('row').filter({ hasText: 'Dermocosmética Aplicada' })
  await expect(row).toBeVisible()
  await pause(page)

  await page.route('**/api/geocode/reverse?**', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          departamento: 'San Salvador',
          municipio: 'San Salvador',
          ubicacion: 'Centro de Capacitación ACOES, San Salvador',
        },
      }),
    })
  })

  await row.getByRole('button').first().click()
  await expect(page.getByRole('heading', { name: 'Editar curso' })).toBeVisible()
  const modal = page.getByRole('heading', { name: 'Editar curso' }).locator('..').locator('..')
  const scrollArea = modal.locator('[data-lenis-prevent]')
  await scrollArea.evaluate(element => element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' }))
  await pause(page, TRAINING_PAUSE.long)

  await modal.getByPlaceholder('ej: 13.6929').fill('13.6929')
  await modal.getByPlaceholder('ej: -89.2182').fill('-89.2182')
  await modal.getByRole('button', { name: 'Detectar' }).click()
  await expect(page.locator('input[value="Centro de Capacitación ACOES, San Salvador"]')).toBeVisible()
  await pause(page)

  page.once('dialog', dialog => dialog.accept())
  await modal.getByRole('button', { name: 'Generar y copiar' }).click()
  await expect(modal.getByText(/#\/cursos\/\d+\?token=/)).toBeVisible()
  await pause(page, TRAINING_PAUSE.long)
  await page.getByRole('button', { name: 'Cancelar' }).click()

  await finishTrainingVideo(page, testInfo, '03-gestion-de-cursos.webm')
})

test('04 - public catalog, course detail and enrollment link', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  const publicLink = await generatePublicCourseLink(page)
  await page.context().clearCookies()

  await page.goto('/#/cursos')
  await expect(page.getByRole('heading', { name: 'Formación de excelencia' })).toBeVisible()
  await page.getByPlaceholder('Buscar cursos...').fill(publicLink.name)
  await page.getByRole('button', { name: 'Buscar' }).click()
  const courseLink = page.getByRole('link').filter({ hasText: publicLink.name }).first()
  await expect(courseLink).toBeVisible()
  await pause(page)
  await courseLink.click()
  await expect(page.getByRole('heading', { name: publicLink.name })).toBeVisible()
  await pause(page)

  const publicFrontendUrl = new URL(publicLink.url)
  publicFrontendUrl.protocol = 'http:'
  publicFrontendUrl.hostname = 'localhost'
  publicFrontendUrl.port = '3000'
  await page.goto(publicFrontendUrl.toString())
  await expect(page.getByText('Inscripción pública activa')).toBeVisible()
  await page.getByRole('button', { name: 'Inscribirme ahora' }).scrollIntoViewIfNeeded()
  await pause(page)
  await page.getByRole('button', { name: 'Inscribirme ahora' }).click()
  await expect(page.getByRole('heading', { name: 'Inscripción' })).toBeVisible()
  await pause(page)
  await page.getByRole('button', { name: 'Cancelar' }).click()

  await finishTrainingVideo(page, testInfo, '04-catalogo-y-enlace-publico.webm')
})

test('05 - reports overview and chart interactions', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await page.getByRole('link', { name: 'Reportes' }).click()
  await expect(page.getByRole('heading', { name: 'Reportes' })).toBeVisible()
  await expect(page.getByText('Por departamento')).toBeVisible()
  await pause(page, TRAINING_PAUSE.long)

  const departmentChart = page.getByText('Por departamento').locator('..').locator('..')
  const bar = departmentChart.locator('.recharts-bar-rectangle').first()
  if (await bar.count()) {
    await bar.hover()
    await pause(page, TRAINING_PAUSE.long)
  }
  await page.getByText('Tendencia mensual').scrollIntoViewIfNeeded()
  const monthlyChart = page.getByText('Tendencia mensual').locator('..').locator('..')
  const monthlyBar = monthlyChart.locator('.recharts-bar-rectangle').first()
  if (await monthlyBar.count()) await monthlyBar.hover()
  await pause(page, TRAINING_PAUSE.long)

  await finishTrainingVideo(page, testInfo, '05-reportes-y-graficos.webm')
})

test('06 - configuration and stable administration areas', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await page.getByRole('link', { name: 'Configuración' }).click()
  await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Perfil' })).toBeVisible()
  await pause(page, TRAINING_PAUSE.long)
  await page.getByText('Seguridad').scrollIntoViewIfNeeded()
  await expect(page.getByText(/Cambio de contraseña y autenticación.*Próximamente/)).toBeVisible()
  await expect(page.getByText(/Personaliza el tema del portal.*Próximamente/)).toBeVisible()
  await pause(page, TRAINING_PAUSE.long)

  await finishTrainingVideo(page, testInfo, '06-configuracion-y-administracion.webm')
})

test('07 - logout', async ({ page }, testInfo) => {
  await loginAsAdmin(page)
  await pause(page)
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/#\/login/)
  await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible()
  await pause(page, TRAINING_PAUSE.long)

  await finishTrainingVideo(page, testInfo, '07-cierre-de-sesion.webm')
})
