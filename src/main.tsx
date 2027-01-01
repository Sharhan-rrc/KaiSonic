import {loadMusicState} from './rustBridge';
import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import CompactPlayer from './CompactPlayer';
import './styles.css';

const view=new URLSearchParams(location.search).get('view');
const root=createRoot(document.getElementById('root')!);
if(view==='mini'||view==='island'){
 root.render(<React.StrictMode><CompactPlayer kind={view}/></React.StrictMode>);
}else{
 void loadMusicState().then(music=>root.render(<React.StrictMode><App initialMusic={music}/></React.StrictMode>)).catch(error=>{
  console.error('KaiSonic music migration failed',error);
  root.render(<main style={{padding:'2rem',background:'#171719',color:'#fffaf3',minHeight:'100vh'}}><h1>Unable to open the music database</h1><p>Your previous library and preferences have not been deleted. Reconnect the drive if needed and try again.</p><button onClick={()=>location.reload()}>Retry</button></main>);
 });
}