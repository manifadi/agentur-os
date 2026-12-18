import {describe,it,expect,vi} from 'vitest';
const origin='https://lkyqohkdxmchrjicvurn.supabase.co';
const sign=vi.hoisted(()=>vi.fn(async (path:string)=>({data:{signedUrl:'https://signed.example/'+path},error:null})));
let options:any;
vi.mock('@supabase/supabase-js',()=>({createClient:(_url:string,_key:string,config:any)=>{
 options=config;
 return {storage:{from:()=>({createSignedUrl:sign})},channel:()=>({on:vi.fn()})};
}}));
describe('private file transport',()=>{
 it('signs nested read results, retains headers and canonicalizes write bodies',async()=>{
  await import('../../supabaseClient');
  const fetchMock=vi.fn(async()=>new Response(JSON.stringify([{id:'project',project_links:[{url:origin+'/storage/v1/object/public/documents/org/file.pdf'}]}]),{headers:{'content-type':'application/json','content-range':'0-0/1'}}));
  vi.stubGlobal('fetch',fetchMock);
  try {
   const response=await options.global.fetch(origin+'/rest/v1/projects',{method:'PATCH',body:JSON.stringify({offer_pdf_url:origin+'/storage/v1/object/sign/documents/org/file.pdf?token=secret'})});
   expect(response.headers.get('content-range')).toBe('0-0/1');
   expect((await response.json())[0].project_links[0].url).toBe('https://signed.example/org/file.pdf');
   expect(JSON.parse((fetchMock.mock.calls[0] as any)[1].body).offer_pdf_url).toBe(origin+'/storage/v1/object/public/documents/org/file.pdf');
   expect(sign).toHaveBeenCalledWith('org/file.pdf',3600);
  } finally {vi.unstubAllGlobals()}
 });
});
