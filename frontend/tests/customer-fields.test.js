import { test } from 'node:test'
import assert from 'node:assert/strict'
import { customerFieldError } from '../src/pages/customerFields.js'

test('Name checks use code points for single names, compound surnames and account length', () => {
  const letter = '\u{10400}'
  const arabic = '\u0645'
  for (const n of [59, 60, 61]) {
    for (const name of [letter.repeat(n), 'Sam Al ' + arabic.repeat(n - 3)]) {
      assert.equal(customerFieldError(name) === '', n <= 60)
    }
  }
  assert.equal(customerFieldError(letter.repeat(60) + ' ' + arabic.repeat(39)), '')
  assert.match(customerFieldError(letter.repeat(60) + ' ' + arabic.repeat(40)), /100/)
  assert.match(customerFieldError(letter), /2 and 100/)
})

test('Registration checks the normalized email, profile edits omit it', () => {
  for (const n of [189, 190, 191]) {
    const email = 'a'.repeat(n - 130) + '@' + 'b'.repeat(62) + '.' + 'c'.repeat(62) + '.org'
    assert.equal(customerFieldError('Sam', ' ' + email + ' ') === '', n <= 190)
  }
  assert.equal(customerFieldError('Sam'), '')
})
