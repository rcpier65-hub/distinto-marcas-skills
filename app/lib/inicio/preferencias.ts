/** Preferencia visual de Pedro; no concede permisos ni acceso a datos. */
export function usaInicioAgenda(nombre?: string | null): boolean {
  return (nombre ?? '').trim().split(/\s+/)[0]?.toLowerCase() === 'pedro'
}
