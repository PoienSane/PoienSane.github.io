import type { NextConfig } from 'next';
const sites=['pan','lexis','chess','ocr','markdown','physic','physic/stats','physic/wrong','physic/paper'];
const config:NextConfig={
 skipTrailingSlashRedirect:true,skipProxyUrlNormalize:true,
 async rewrites(){return sites.map(p=>({source:`/${p}/`,destination:`/${p}/index.html`}))},
 outputFileTracingIncludes:{'/physic/img/*':['./bank/*']},
};
export default config;
