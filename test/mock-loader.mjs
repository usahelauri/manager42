export async function resolve(specifier,ctx,next){
 if(specifier==='sdk'||specifier==='sdk/db')return {url:new URL('./mock-sdk.mjs',import.meta.url).href,shortCircuit:true};
 if(specifier.endsWith('/config.js')||specifier==='./config.js')return {url:new URL('./mock-config.mjs',import.meta.url).href,shortCircuit:true};
 return next(specifier,ctx);
}
