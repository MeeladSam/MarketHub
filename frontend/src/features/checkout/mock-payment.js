export const demoCards = Object.freeze({
  approved: '4242424242424242',
  declined: '4000000000000002',
})

function passesLuhn(number) {
  let sum = 0
  let double = false
  for (let index = number.length - 1; index >= 0; index--) {
    const digit = Number(number[index]) * (double ? 2 : 1)
    sum += digit > 9 ? digit - 9 : digit
    double = !double
  }
  return sum % 10 === 0
}

export function makePayment(method, card, now = new Date()) {
  if (method === 'cod') return { method }
  if (method !== 'mock_card') throw new Error('Choose a payment method.')
  const holder = card.holder.trim()
  if (!holder || holder.length > 100) throw new Error('Enter a demo cardholder name.')
  const number = card.number.replace(/[ -]/g, '')
  if (!/^\d{13,19}$/.test(number) || !passesLuhn(number)) throw new Error('Enter a valid test card number.')
  if (!Object.values(demoCards).includes(number)) throw new Error('Only the documented demo cards are accepted.')
  const expiration = card.expiration.trim()
  const match = /^(\d{2})\/(\d{2})$/.exec(expiration)
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) throw new Error('Enter a valid expiration date in MM/YY.')
  if ((2000 + Number(match[2])) * 12 + Number(match[1]) < now.getUTCFullYear() * 12 + now.getUTCMonth() + 1) {
    throw new Error('The test card has expired.')
  }
  if (!/^\d{3,4}$/.test(card.cvv)) throw new Error('Use a 3 or 4 digit demo CVV.')
  return { method, card: { holder, number, expiration, cvv: card.cvv } }
}

export function demoCardFields(outcome, now = new Date()) {
  return {
    holder: 'DEMO CUSTOMER',
    number: demoCards[outcome],
    expiration: '12/' + String(now.getUTCFullYear() + 1).slice(-2),
    cvv: '123',
  }
}
