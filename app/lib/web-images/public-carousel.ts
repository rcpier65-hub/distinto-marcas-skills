import {load} from 'cheerio/slim'
import {atPath,homeImages,imageUrl} from './model'

// Elementor's saved document and the HTML served to visitors can disagree.
// Match the actual widget, every slide (including untouched ones) and its order.
export function matchesPublicCarousel(tree:unknown,html:string){
 const images=homeImages(tree).filter(i=>i.path.includes('.settings.carousel.'))
 if(!images.length)return false
 const widgetPath=images[0].path.split('.settings.carousel.')[0]
 const widget=atPath(tree,widgetPath.split('.')) as {id?:string;settings?:{carousel?:unknown[]}}
 if(!widget.id||!/^[\w-]+$/.test(widget.id)||widget.settings?.carousel?.length!==images.length)return false
 const $=load(html)
 const carousel=$(`.elementor-widget-image-carousel[data-id="${widget.id}"] .elementor-image-carousel`)
 if(carousel.length!==1)return false
 const slides=carousel.children('.swiper-slide').not('.swiper-slide-duplicate')
 if(slides.length!==images.length)return false
 return images.every(({image,path},index)=>{
  if(path!==`${widgetPath}.settings.carousel.${index}`)return false
  const img=slides.eq(index).find('img.swiper-slide-image').filter((_,el)=>!$(el).parents('noscript').length)
  if(img.length!==1)return false
  const src=imageUrl(img.attr('data-src')||img.attr('src'))
  return !!src&&new URL(src).pathname===new URL(image.url).pathname
 })
}

// A verified WordPress write must stay reversible even if the public site times out.
// Never repeat the page write or upload files when refreshing a stale rendering.
export async function verifyCarousel(tree:unknown,readPublic:()=>Promise<string>,refresh:()=>Promise<void>){
 async function visible(){
  try{return matchesPublicCarousel(tree,await readPublic())}catch{return false}
 }
 if(await visible())return true
 try{await refresh()}catch{/* The response can time out after invalidation. */}
 return visible()
}
