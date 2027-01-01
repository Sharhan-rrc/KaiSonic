import {RotateCcw,RotateCw} from 'lucide-react';
export default function SkipFifteen({direction,disabled,onClick,compact=false}:{direction:'back'|'forward';disabled:boolean;onClick:()=>void;compact?:boolean}){
 const Icon=direction==='back'?RotateCcw:RotateCw;
 return <button className={compact?'compact-icon seek-fifteen':'secondary seek-fifteen'} aria-label={direction==='back'?'Back 15 seconds':'Forward 15 seconds'} title={direction==='back'?'Back 15 seconds':'Forward 15 seconds'} disabled={disabled} onClick={onClick}><Icon aria-hidden="true"/><span>15</span></button>;
}
