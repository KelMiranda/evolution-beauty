import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GenderTooltip } from '@/pages/ReportesPage'

describe('GenderTooltip', () => {
  it('renders ivory labels and gold values without relying on Recharts text styles', () => {
    const { getByText } = render(<GenderTooltip active payload={[{ name: 'Masculino', value: 2 } as never]} />)
    expect(getByText('Masculino')).toHaveStyle({ color: '#FAF8F5' })
    expect(getByText('2')).toHaveStyle({ color: '#C9A84C' })
  })
})
