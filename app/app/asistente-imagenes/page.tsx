import {redirect} from 'next/navigation'
import {imageAccess} from '@/lib/web-images/server'
import {ImageChat} from '@/components/web-images/chat'
export default async function Page(){const a=await imageAccess();if(!a)redirect('/inicio');return <ImageChat/>}
