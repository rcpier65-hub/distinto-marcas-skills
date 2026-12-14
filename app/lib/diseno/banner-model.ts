import {z} from 'zod'
export const WEB_CATEGORY='fa3fcb0a-137d-45a2-9f71-bf2b1abeb001'
export type BannerCategory={id:string;name:string;destination:'web'|'facebook'|'other'}
export type BannerConfig={categoryId:string;quantity:number}
export type BannerPiece={id:string;task_id:string;task_name:string;position:number;drive_url:string|null;ready_at:string|null;updated_at:string;category:string;destination:string;publication_status:string|null;published_at:string|null;published_version:string|null}
export const bannerConfigSchema=z.object({categoryId:z.string().uuid(),quantity:z.number().int().min(1).max(20)}).strict()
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
