import { expect, it } from 'vitest'
import { getPackageJsonAction } from '../../../scripts/util/templates.mts'

it('scaffolds npm overrides with the supported Node range', async () => {
  const [, metadata] = await getPackageJsonAction('example-module')
  expect(metadata).toMatchObject({ engines: { node: '>=18' } })
})
