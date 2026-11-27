import type {RequestRow} from './model'
export type AdminBrand = {
  id:string; nombre:string; slug:string; configured:boolean; enabled:boolean;
  monthly_limit:number|null; month:string; total:number; pending:number; in_progress:number; failed:number;
  used:number; reserved:number; last_activity:string|null; last_prompt:string|null;
}
export type Review = {state:'pending'|'reviewing'|'resolved';note:string;updated_at:string}
export type AdminRequest = RequestRow & {author:string;is_owner:boolean;review:Review|null}
export type AdminHistory = {requests:AdminRequest[];total:number;page:number}
