import {z} from 'zod'
import type {ImageTarget,ImageValue} from './model'
import type {WebPlan} from '../diseno/banner-model'
export const batchCommand=z.discriminatedUnion('action',[
 z.object({action:z.literal('prepare'),id:z.string().uuid(),taskId:z.string().uuid()}).strict(),
 z.object({action:z.literal('apply'),id:z.string().uuid(),approved:z.literal(true)}).strict(),
 z.object({action:z.enum(['cancel','revert']),id:z.string().uuid()}).strict(),
])
export type BannerPreview={id:string;position:number;preview:string|null;target:ImageTarget}
export type BannerBatch={id:string;task_name:string;status:string;reply:string;created_at:string;approved_at:string|null;preserved_positions:number[];carousel_plan:(WebPlan & {before:ImageValue[]})|null;items:BannerPreview[]}
export type BannerPublishData={taskId:string;name:string;quantity:number;canPrepare:boolean;reason:string|null;batch:BannerBatch|null}

export const PUBLIC_CHECK_WARNING='No se pudo verificar la portada pública. Revisa la web antes de repetir el cambio.'
