// app/middleware.ts
import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match todo excepto:
     * - _next/static (archivos estáticos)
     * - _next/image (imágenes optimizadas)
     * - favicon.ico, robots.txt, sitemap.xml
     * - Ads media validates session/brand/origin itself; do not truncate videos at the proxy 10 MB buffer.
     * - imágenes en /public
     */
    '/((?!api/ads/media(?:/|$)|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|mockup|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
