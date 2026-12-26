import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence,motion} from 'motion/react';
import {ArrowBigUp,Delete} from 'lucide-react';
import {motionTokensV2 as mt} from '@/components/arc/lib/motion-tokens';
import {ic} from './ui.jsx';
// Açık pencerenin dışı tıklanamaz olduğu için klavye, alanın bulunduğu pencerenin içine çizilir.
// Dokunmatik kasa için ekran klavyesi: yazı alanına dokununca açılır, odağı alandan almaz
const TR=['1234567890','qwertyuıopğü','asdfghjklşi','zxcvbnmöç'],NUM=['123','456','789',',0<'],ok=e=>e?.matches?.('input:not([type=time],[type=checkbox],[type=radio]),textarea')&&!e.readOnly&&!e.closest('.login');
export function Osk(){const [el,setEl]=useState(null),[up,setUp]=useState(false),box=useRef(),num=/numeric|decimal|tel/.test(el?.dataset.im||'');
 useEffect(()=>{const i=e=>{const t=e.target;if(!ok(t))return;t.dataset.im??=t.inputMode||'text';t.inputMode='none';setUp(false);setEl(t)},o=()=>setTimeout(()=>{if(!ok(document.activeElement))setEl(null)},0);const d=e=>{if(!box.current?.contains(e.target)&&!ok(e.target))setEl(null)};addEventListener('focusin',i);addEventListener('focusout',o);addEventListener('pointerdown',d,true);return()=>{removeEventListener('pointerdown',d,true);removeEventListener('focusin',i);removeEventListener('focusout',o);document.querySelectorAll('[data-im]').forEach(x=>{x.inputMode=x.dataset.im;delete x.dataset.im})}},[]);
 useEffect(()=>{const r=document.documentElement;if(el){r.style.setProperty('--osk',box.current.offsetHeight+'px');setTimeout(()=>el.scrollIntoView({block:'nearest'}),60)}else r.style.removeProperty('--osk');return()=>r.style.removeProperty('--osk')},[el]);
 const put=c=>{const a=el.selectionStart??el.value.length,b=el.selectionEnd??a;if(c==='<'){if(a===b&&!a)return;el.setRangeText('',a===b?a-1:a,b,'end')}else{if(el.maxLength>0&&el.value.length-(b-a)>=el.maxLength)return;el.setRangeText(c,a,b,'end')}el.dispatchEvent(new Event('input',{bubbles:true}));if(up)setUp(false)};
 const K=(c,l=c,p={})=><button key={c} type="button" tabIndex={-1} onClick={()=>put(c)} {...p}>{l}</button>,cs=c=>up?c.toLocaleUpperCase('tr'):c;
 const at=el?.closest('dialog')||document.body;
 return createPortal(<AnimatePresence>{el&&<motion.div ref={box} className="osk" data-num={num||undefined} role="group" aria-label="Ekran klavyesi" onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} initial={{y:'100%'}} animate={{y:0}} exit={{y:'100%',transition:{duration:.18}}} transition={mt.spring.smooth}>
  {num?<><div className="osk-n">{NUM.join('').split('').map(c=>K(c,c==='<'?<Delete {...ic}/>:c,c==='<'?{'aria-label':'Sil'}:{}))}</div><button type="button" className="osk-ok" tabIndex={-1} onClick={()=>{el.blur();setEl(null)}}>Tamam</button></>
  :<>{TR.map((r,i)=><div key={r} className="osk-r">{i===3&&<button type="button" className="w" tabIndex={-1} aria-label="Büyük harf" aria-pressed={up} onClick={()=>setUp(!up)}><ArrowBigUp {...ic}/></button>}{r.split('').map(c=>K(cs(c)))}{i===3&&K('<',<Delete {...ic}/>,{className:'w','aria-label':'Sil'})}</div>)}
   <div className="osk-r">{K('@')}{K('-')}{K(' ','Boşluk',{className:'sp'})}{K(',')}{K('.')}<button type="button" className="osk-ok" tabIndex={-1} onClick={()=>{el.blur();setEl(null)}}>Tamam</button></div></>}</motion.div>}</AnimatePresence>,at)}
