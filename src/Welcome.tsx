import {ArrowRight,Compass,FolderOpen,Palette,X} from 'lucide-react';

type Props={
 busy:boolean;
 add:()=>void;
 discover:()=>void;
 themes:()=>void;
 dismiss:()=>void;
};
export default function Welcome({busy,add,discover,themes,dismiss}:Props){
 return <section className="welcome" aria-labelledby="welcome-title">
  <div className="welcome-intro">
   <div className="welcome-wave" aria-hidden="true">
    {[18,29,48,22,38,60,43,71,91,49,65,42,27,54,76,100,88,65,43,28,54,40,30,20,37,25,16].map((h,i)=><i key={i} style={{height:h+'%'}}/>)}
   </div>
   <button className="icon welcome-close" title="Dismiss welcome" aria-label="Dismiss welcome" onClick={dismiss}><X aria-hidden="true"/></button>
   <h2 id="welcome-title">Welcome to KaiSonic</h2>
   <p>Start with a song on your device. You can listen offline without an account.</p>
   <button className="primary" disabled={busy} onClick={add}><FolderOpen aria-hidden="true"/>Choose audio files</button>
   <small>To keep a folder in sync, open My Music and choose Add folders.</small>
  </div>
  <div className="welcome-options">
   <button onClick={discover}><Compass aria-hidden="true"/><span><strong>Explore Discover</strong><small>Find local music, independent tracks and live radio.</small></span><ArrowRight aria-hidden="true"/></button>
   <button onClick={themes}><Palette aria-hidden="true"/><span><strong>Choose your look</strong><small>Try a theme or create your own colors.</small></span><ArrowRight aria-hidden="true"/></button>
  </div>
 </section>
}
