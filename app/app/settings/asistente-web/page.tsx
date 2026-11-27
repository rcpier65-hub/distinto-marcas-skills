import {notFound} from 'next/navigation'
import {ownerWebActor} from '@/lib/web-assistant/server'
import {adminSummary} from '@/lib/web-assistant/admin-server'
import {WebChatsAdmin} from '@/components/web-assistant/admin'
export const dynamic='force-dynamic'
export default async function Page({searchParams}:{searchParams:Promise<{marca?:string}>}) {
  const owner=await ownerWebActor().catch(()=>null)
  if(!owner)notFound()
  const {marca}=await searchParams
  const brands=await adminSummary(owner)
  return <div className="mx-auto max-w-7xl p-4 pb-28 sm:p-8 sm:pb-28"><WebChatsAdmin initialBrands={brands} initialBrandId={marca}/></div>
}
