import { expect, it } from 'vitest'
import { firstTimeOnly } from './mine'

it('keeps each key once, in the order it first arrived', () => {
  expect(firstTimeOnly(['a', 'b', 'a', 'c', 'b'])).toEqual(['a', 'b', 'c'])
})
it('handles an empty list', () => expect(firstTimeOnly([])).toEqual([]))
it('leaves the list it was given alone', () => {
  const keys = ['a', 'a']
  firstTimeOnly(keys)
  expect(keys).toEqual(['a', 'a'])
})
