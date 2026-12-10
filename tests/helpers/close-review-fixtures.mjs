import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../../public/close-reviews/',import.meta.url);
export const closeReviews=readdirSync(root).filter(name=>/^\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort().map(name=>JSON.parse(readFileSync(new URL(name,root),'utf8')));
export function mockCloseReviewFetch(fallback=async()=>Response.json({})){
 return async(url,options)=>{const date=String(url).match(/close-reviews\/(\d{4}-\d{2}-\d{2})\.json(?:\?|$)/)?.[1];return date?new Response(readFileSync(new URL(date+'.json',root),'utf8'),{headers:{'content-type':'application/json'}}):fallback(url,options);};
}
export async function settleCloseReview(React,document){
 for(let i=0;i<100&&document.querySelector('.close-review [data-loading="review"]');i++)await React.act(async()=>{await new Promise(resolve=>setTimeout(resolve,2));});
 if(document.querySelector('.close-review [data-loading="review"]'))throw Error(document.querySelector('.close-review [data-loading="review"]').textContent);
}
