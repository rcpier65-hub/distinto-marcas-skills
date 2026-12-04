// Explicit design assignments plus the history of work actually completed in
// Design. The publication pipeline alone never enrolls a task in this board.
export const DESIGN_BOARD_FILTER = 'es_tarea_diseno.eq.true,and(diseno_terminado_at.not.is.null,estado_tarea.in.(listo,enviado,archivado))';

export type DesignContext = { es_tarea_diseno?: boolean | null; diseno_terminado_at?: string | null };
export function hasDesignHistory(row: DesignContext | null | undefined) {
  return row?.es_tarea_diseno === true || !!row?.diseno_terminado_at;
}
