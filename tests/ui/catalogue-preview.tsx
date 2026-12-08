import React, {useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {EnvCatalogueScreen} from '../../client/vault-screen';
import {CataloguePage} from '../../client/catalogue-page';
const colors={surface0:'#fafafa',surface1:'#ffffff',surface2:'#f4f4f5',border:'#e4e4e7',foreground:'#18181b',foregroundMuted:'#71717a',accent:'#27272a',accentForeground:'#ffffff',statusDanger:'#b91c1c'};
const queryClient = new QueryClient();
function App(){const [compact,set]=useState(innerWidth<640); useEffect(()=>{const resize=()=>set(innerWidth<640);addEventListener('resize',resize);return()=>removeEventListener('resize',resize)},[]);
 const props={theme:{colors},host:{id:'fixture-owner',label:'Development host'},layout:{compact,platform:'web'},params:{}} as any;
 return <QueryClientProvider client={queryClient}>{new URLSearchParams(location.search).has('inline')?<CataloguePage theme={props.theme} compact={compact} hostId={props.host.id} hostLabel={props.host.label}/>:<EnvCatalogueScreen {...props}/>}</QueryClientProvider>;
}
createRoot(document.getElementById('root')!).render(<App/>);
