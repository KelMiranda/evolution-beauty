import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('public course facilitator projection', () => {
  it('joins only the facilitator full name and does not select user secrets', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/lib/server/courses.ts'), 'utf8');
    expect(source).toContain('LEFT JOIN users u ON u.id = c.facilitator_id');
    expect(source).toContain('u.full_name AS facilitator_name');
    expect(source).not.toContain('u.*');
  });
});
