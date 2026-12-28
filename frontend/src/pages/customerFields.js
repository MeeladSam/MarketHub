export function customerFieldError(name, email) {
  const trimmed = name.trim()
  const length = [...trimmed].length
  if (length < 2 || length > 100) {
    return 'Full name must be between 2 and 100 characters.'
  }

  const [first, ...rest] = trimmed.split(/\s+/u)
  if ([...first].length > 60 || [...rest.join(' ')].length > 60) {
    return 'Use up to 60 characters for the first name and 60 for the remaining names combined.'
  }

  if (email !== undefined && [...email.trim().toLowerCase()].length > 190) {
    return 'Use an email address of at most 190 characters.'
  }

  return ''
}
