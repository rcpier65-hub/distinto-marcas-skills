// UI hints never authorize an operation: every API checks the active team row.
export function isWebAssistantOwner(member: {email?: string | null; activo?: boolean} | null | undefined) {
  return member?.activo === true && member.email?.trim().toLowerCase() === 'pedro@agenciadistinto.com'
}
