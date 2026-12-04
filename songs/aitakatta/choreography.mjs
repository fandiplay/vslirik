// Aitakatta, extended cut 01:59.80–03:10.70; vocal phrase onsets supplied by user.
// Hand-authored choreography: every row, token timing and camera shot is placed by hand.
export default function choreograph({ song, lib }) {
const duration=song.duration;
const META={
  title:'aitakatta.ts',artist:'JKT48',author:'AITAKATTA',brandTab:'aitakatta.live.ts',fnName:'ungkapkan',
  width:1080,height:1920,fps:120,duration,totalFrames:Math.round(duration*120),bpm:96,beatPhase:.1167,
  gitBumpAt:9999,errorTimes:[],clearErrorAt:0,lyricOnly:true,
  fileIcon:'TS',langLabel:'TypeScript',tabIconCol:'#3178c6',tab2IconCol:'#bb7aff',accentCol:'#20bfff',
  blurAmount:1.35,monitorFx:1,darkFx:.65,darkDesat:0,camBold:1.12,
  moodShift:[47.5,51],flareWindow:[58.3,59.1,60.6,61.4],highlightWord:'suka',highlightAt:58.08,
  scrollKeepRow:13,seed:48128,
};
const PALETTE={...lib.BASE_PALETTE};
const EXPLORER_FILES=[
  {indent:1,icon:'▾',iconCol:'#9ca3af',name:'src',col:'#cbd5e1'},
  {indent:2,icon:'TS',iconCol:'#3178c6',name:META.title,col:'#f0f6fc',active:true,git:'M'},
  {indent:2,icon:'TS',iconCol:'#bb7aff',name:META.brandTab,col:'#9ca3af'},
  {indent:1,icon:'♫',iconCol:'#25cde8',name:'aitakatta-cut.mp3',col:'#8b949e'},
  {indent:1,icon:'{}',iconCol:'#ffe13c',name:'package.json',col:'#8b949e'},
];
const TERMINAL_LOGS=[];
const IMPACT_TIMES=[{t:28.01,s:.7},{t:38.02,s:.65},{t:49.1,s:.85},{t:58.08,s:.9},{t:65.2,s:.65}];
const ERROR_GLITCH_WINDOWS=[];
const RACK_FOCUS_WINDOWS=[{t0:0,t1:1.1,shift:40,mode:'intro'},{t0:24.2,t1:25.2,shift:25},{t0:67.9,t1:70.9,shift:28,mode:'outro'}];
const FLYOVER_TRANSITIONS=[];
const {tok}=lib;
// Token colors carry the lyric narrative; word timing inside phrases is authored.
function code(text,start,end,stringColor='strGold',extra={}){
  const indent=text.match(/^ */)[0].length,body=text.trimStart();
  const parts=body.match(/"(?:[^"\\]|\\.)*"|[A-Za-z_][A-Za-z_0-9]*|\s+|=>|./g)||[];
  const weights=parts.map(t=>t.trim()?t.length:Math.max(.25,t.length*.4));
  const sum=weights.reduce((a,b)=>a+b,0);let cursor=start;
  const tokens=parts.map((text,i)=>{
    let color='punct';
    if(text.startsWith('"'))color=stringColor;
    else if(/^(const|new|try|catch|finally|if|return|await)$/.test(text))color='kw';
    else if(/^[A-Za-z_]/.test(text))color=parts.slice(i+1).find(t=>t.trim())==='('?'fn':'obj';
    else if(/[{}()[\]]/.test(text))color='brViolet';
    const next=cursor+(end-start)*weights[i]/sum;
    const opts={hero:color===stringColor?1.15:color==='fn'?.9:0};
    const token=tok(text,color,cursor,next,opts);cursor=next;return token;
  });
  return {indent,tokens,cursorColor:PALETTE[stringColor],...extra};
}
const blank=()=>({blank:true,indent:0,tokens:[]});
const valuable=(start,color,popup=false)=>({
  indent:0,reflection:true,cursorColor:PALETTE[color],
  ...(popup?{autocomplete:{tOpen:start+.44,tSelect:start+.75,tAccept:start+1.03,anchorChar:9,items:[{kind:'',label:'berharga',sig:'',color:PALETTE.strGold}]}}:{}),
  tokens:[tok('kamu','obj',start,start+.4),tok('.','punct',start+.4,start+.44),tok('berharga','fn',start+(popup?1.03:.44),start+1.3,{snapIn:popup,hero:1}),tok('(','brViolet',start+1.3,start+1.4),tok('"lebih ','strGold',start+1.4,start+2),tok('dari ',color,start+2,start+2.5),tok('siapa ',color,start+2.5,start+3.2),tok('pun"',color,start+3.2,start+3.95,{hero:1.3}),tok(');','brViolet',start+4,start+4.12)],
});
// No invented story text: all lyric-bearing words come from lyrics.lrc.
// The user explicitly requested keeping the if and try/catch structures.
const LINES=[
  code('tak.pandai("ungkapkan");',3,7.15,'strGold'),
  code('dalam.kataKata();',8.04,11.8,'strGreen',{reflection:true}),
  blank(),
  code('lurus.kujalani(hidupku);',13.02,16.7,'strGold',{reflection:true}),
  code('dengan(caraku).kuAkan.terusBerlari();',17.47,23.5,'teal',{reflection:true}),
  blank(),
  valuable(28.01,'strGold',true),
  blank(),
  code('try {',33.04,33.20,'strGold'),
  code('  "Walau kau tolak,";',33.20,34.8,'teal',{reflection:true}),
  code('} catch {',34.8,35.15,'strGold'),
  code('  "tak akan kusesali";',35.2,37.35,'strGold',{reflection:true}),
  code('}',37.4,37.55),
  blank(),
  valuable(38.02,'strGreen'),
  code('tadinya.kuingin.ungkapkan("rasa ini");',42.84,47.1,'teal',{reflection:true}),
  blank(),
  code('if (ku.suka) {',47.91,49.35,'strGold'),
  code('  kan.kukatakan("suka");',49.65,51.9,'strGold',{reflection:true}),
  code('}',52.1,52.3),
  code('tak.kututupi();',52.94,54.4,'strGold'),
  code('ku.katakan("sejujurnya");',54.5,57.6,'teal',{reflection:true}),
  blank(),
  code('if (ku.suka) {',58.08,59.35,'strGold'),
  code('  kan.kukatakan("suka");',59.55,62.1,'teal',{reflection:true}),
  code('}',62.35,62.5),
  blank(),
  code('dari(hatiku).terbuka.kukatakan();',62.9,67.9,'strGold',{reflection:true}),
].map((line,i)=>({...line,num:String(i+1).padStart(2,'0')}));
const PHRASE_ONSETS=[3,8.04,13.02,17.47,28.01,33.04,38.02,42.84,47.91,52.94,58.08,62.9];
const shot=(t,dist,yaw,pitch,roll,curve='float',opts={})=>({t,dist,yaw,pitch,roll,fov:41,trackX:.76,panBiasX:0,panBiasY:0,curve,...opts});
const CAMERA_SHOTS=[
  shot(0,510,.30,.02,.055,'float',{fov:43,trackX:.6,panBiasX:10,panBiasY:10}),
  shot(2.55,285,-.24,.06,-.04,'snapOut'),
  shot(7.65,310,.10,.07,.025,'whip'),
  shot(8.8,265,.29,-.08,.045),
  shot(12.7,295,-.14,.06,-.025,'whip'),
  shot(14.2,260,-.26,.07,-.045),
  shot(17.2,320,.22,-.07,.04,'whip'),
  shot(18.5,310,.16,.06,.025),
  shot(25.3,520,-.17,.12,-.02,'snapOut',{trackX:.4,panBiasY:-15}),
  shot(27.8,390,-.26,.08,-.045,'float',{trackX:.62}),
  shot(29,385,-.22,.10,-.035,'float',{trackX:.62}),
  shot(31.2,255,-.12,.06,-.025,'zolly',{fov:38}),
  shot(33,280,.07,-.06,.02,'whip',{fov:46}),
  shot(34.2,305,.28,-.07,.045),
  shot(37.8,310,.18,.06,.025,'whip'),
  shot(39,250,-.28,.08,-.045),
  shot(42.6,285,.12,.08,.025,'whip'),
  shot(44.3,290,.30,-.07,.045),
  shot(47.5,405,.18,.12,.03,'float',{trackX:.52}),
  shot(48.7,385,.10,.05,.015,'snapOut',{trackX:.6}),
  shot(50.2,250,-.18,.07,-.03,'zolly',{fov:45}),
  shot(52.7,290,-.30,.08,-.045,'whip'),
  shot(54,275,.18,-.06,.035),
  shot(57.8,305,.27,.08,.045,'whip'),
  shot(59.3,245,-.24,.06,-.035,'zolly',{fov:39}),
  shot(62.5,280,-.10,-.05,-.02,'float',{fov:47}),
  shot(64.1,265,-.22,.07,-.035),
  shot(68.4,920,.15,.12,.025,'float',{fov:46,trackX:.2,panBiasX:135,panBiasY:32}),
  shot(70.9,1220,.21,.08,.025,'float',{fov:46,trackX:.2,panBiasX:135,panBiasY:32}),
];
return {META,PALETTE,EXPLORER_FILES,TERMINAL_LOGS,IMPACT_TIMES,ERROR_GLITCH_WINDOWS,RACK_FOCUS_WINDOWS,FLYOVER_TRANSITIONS,LINES,PHRASE_ONSETS,CAMERA_SHOTS};
}
