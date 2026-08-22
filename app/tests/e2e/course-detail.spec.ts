import { test, expect } from '@playwright/test';

async function getFirstCourse(page: import('@playwright/test').Page) {
  const response = await page.request.get('http://localhost:4321/api/courses');
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: Array<{ id: number; name: string }> };
  const course = body.data[0];
  if (!course) throw new Error('No courses found in /api/courses');
  return course;
}

test.describe('Public course detail page', () => {
  test('loads the test course without redirecting away', async ({ page }) => {
    const course = await getFirstCourse(page);
    await page.goto(`/#/cursos/${course.id}`);

    await expect(page).toHaveURL(new RegExp(`#/cursos/${course.id}$`));
    await expect(page.getByRole('heading', { name: new RegExp(course.name, 'i') })).toBeVisible({ timeout: 10000 });
    await expect(page.getByAltText(new RegExp(course.name, 'i'))).toBeVisible();
    await expect(page.getByText(/facilitador:/i)).toBeVisible();
    await expect(page.getByText(/no se pudo cargar el curso/i)).toHaveCount(0);
  });
});
