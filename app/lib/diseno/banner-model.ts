import {z} from 'zod'
export const WEB_CATEGORY='fa3fcb0a-137d-45a2-9f71-bf2b1abeb001'
export type BannerCategory={id:string;name:string;destination:'web'|'facebook'|'other'}
// Positions are 1-based in the final carousel. Piece IDs and file indices never change.
export const webPlanSchema=z.object({
 mode:z.enum(['insert','replace']),
 count:z.number().int().min(0).max(200),
 positions:z.array(z.number().int().positive()).min(1).max(20)
}).strict().refine(({mode,count,positions})=>positions.every((n,i)=>
 n>(positions[i-1]??0)&&n<=count+(mode==='insert'?i+1:0)
),'Revisa el orden de los banners.')
export type WebPlan=z.infer<typeof webPlanSchema>
export function positionsFrom(first:number,quantity:number){
 return Array.from({length:quantity},(_,i)=>first+i)
}
export const bannerConfigSchema=z.object({
 categoryId:z.string().uuid(),quantity:z.number().int().min(1).max(20),webPlan:webPlanSchema.optional()
}).strict().refine(v=>!v.webPlan||v.webPlan.positions.length===v.quantity,'Elige una posición para cada banner.')
export type BannerConfig=z.infer<typeof bannerConfigSchema>
export type BannerPiece={id:string;task_id:string;task_name:string;position:number;web_plan:WebPlan|null;drive_url:string|null;ready_at:string|null;updated_at:string;category:string;destination:string;publication_status:string|null;published_at:string|null;published_version:string|null}
export function bannerPosition(p:BannerPiece){return p.web_plan?.positions[p.position-1]??p.position}
export function bannerLabel(p:BannerPiece){
 const n=bannerPosition(p)
 return p.web_plan?.mode==='insert'?`Nuevo banner · posición ${n}`:p.web_plan?`Reemplazar banner ${n}`:`Banner ${n}`
}
export const bannerCommand=z.discriminatedUnion('action',[
 z.object({action:z.literal('category'),name:z.string().trim().min(1).max(60),destination:z.enum(['web','facebook','other'])}).strict(),
 z.object({action:z.literal('configure'),taskId:z.string().uuid(),config:bannerConfigSchema}).strict(),
 z.object({action:z.literal('piece'),id:z.string().uuid(),url:z.string().trim().max(2000),ready:z.boolean(),version:z.string().min(1).max(50)}).strict(),
])
export function bannerPublication(p:BannerPiece){
 if(p.publication_status==='reverted')return 'Restaurado en web'
 if(p.publication_status==='applied')return p.published_version===p.updated_at?'Publicado en web':'Versión anterior publicada'
 if(['applying','uncertain'].includes(p.publication_status??''))return 'Publicación por revisar'
 return 'No publicado'
}
