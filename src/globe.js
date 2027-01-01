/* GLOBE : remplace le fond plat de Leaflet par une Terre satellite en 3D.
   Tout le reste du site (traces, visages, piles de photos, zones, vols de
   camera) continue de parler a Leaflet : seules changent les fonctions qui
   transforment une position en pixels. `globeSur(map)` s'applique a une carte
   creee avec les options GLOBE_OPTIONS. Moteur de rendu repris du carnet de
   Chine (Carnets/site/terre.js). Injecte dans template.html par build.py. */
const GLOBE_OPTIONS={zoomAnimation:false,markerZoomAnimation:false,dragging:false,
  scrollWheelZoom:false,touchZoom:false,boxZoom:false,zoomSnap:0,minZoom:1,maxZoom:18};
const globeSur=(()=>{
// Ouverte depuis le disque, la page n'a pas le droit de lire une image voisine dans WebGL : elle prend la copie en ligne.
const IMAGES=location.protocol==='file:'?'https://galpascual.ch/afrique/photos/globe/':'photos/globe/', SOLEIL=[.34,.56,.755];
const FRAG=`#version 300 es
precision highp float;
uniform vec2 c,rot;uniform float r,px,nuages;uniform vec3 sol,ok;uniform sampler2D jour,nuit,cl;out vec4 o;
const float PI=3.14159265;
vec4 lire(sampler2D t,vec2 p,vec2 dx,vec2 dy){return textureGrad(t,p,dx,dy);}
void main(){
  vec2 p=(gl_FragCoord.xy-c)/r;float d=length(p);
  vec2 q=d>.9995?p*.9995/d:p;float h=sqrt(max(0.,1.-dot(q,q)));vec3 n=vec3(q,h);
  float la0=-rot.y,lo0=-rot.x;
  float la=asin(clamp(h*sin(la0)+q.y*cos(la0),-1.,1.)),lo=lo0+atan(q.x,h*cos(la0)-q.y*sin(la0));
  vec2 uv=vec2(lo/(2.*PI)+.5,.5-la/PI),dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
  float l=dot(n,sol),j=smoothstep(-.12,.5,l);
  vec3 col=lire(jour,uv,dx,dy).rgb;
  float mer=smoothstep(.0,.12,col.b-col.r*1.15);
  col=pow(col,vec3(.86))*1.12;
  col+=mer*vec3(1.,.9,.72)*pow(max(dot(reflect(-sol,n),vec3(0,0,1)),0.),28.)*.38;
  float k=lire(cl,uv,dx,dy).r*nuages*ok.z;
  vec3 clair=mix(col,vec3(1.),k*.8)*(.07+1.02*j);
  vec3 lum=lire(nuit,uv,dx,dy).rgb;
  clair+=pow(lum,vec3(1.5))*vec3(1.5,1.2,.8)*(1.-smoothstep(-.1,.22,l))*ok.y*(1.-k*.6);
  float bord=pow(1.-h,3.2);
  clair=mix(clair,vec3(.36,.63,1.),bord*.75*smoothstep(-.35,.5,l));
  float dedans=smoothstep(1.+px,1.-px,d);
  // atmosphère : fin halo bleu, plus fort côté soleil
  float cote=smoothstep(-.55,.9,dot(p/max(d,.001),normalize(sol.xy)));
  float halo=exp(-max(d-1.,0.)*26.)*(.12+.75*cote);
  vec3 air=vec3(.3,.58,1.)*halo;
  o=vec4(mix(air,clair*ok.x,dedans),mix(halo*.6,1.,dedans));
}`;
// Images satellite fines (Esri), posées sur la sphère quand on zoome : tuile (n,X,Y) en Web Mercator
const TUILES='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/',NMAX=17;
const FRAG_T=`#version 300 es
precision highp float;uniform vec2 c;uniform float r,a,gam;uniform vec3 sol;uniform sampler2D im;in vec3 v;out vec4 o;
void main(){if(v.z<0.)discard;vec2 q=(gl_FragCoord.xy-c)/r;float h=sqrt(max(0.,1.-dot(q,q))),l=dot(vec3(q,h),sol),j=smoothstep(-.12,.5,l);
  vec3 k=pow(texture(im,v.xy).rgb,vec3(gam))*1.06*(.07+1.02*j);k=mix(k,vec3(.36,.63,1.),pow(1.-h,3.2)*.75*smoothstep(-.35,.5,l));o=vec4(k*a,a);}`;
function creerTuiles(gl,pret){
  const P=gl.createProgram();for(const [t,c] of [[gl.VERTEX_SHADER,`#version 300 es
in vec2 p;in vec3 u;uniform vec2 dim;out vec3 v;void main(){v=u;gl_Position=vec4(p/dim*2.-1.,0,1);}`],[gl.FRAGMENT_SHADER,FRAG_T]]){const s=gl.createShader(t);gl.shaderSource(s,c);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(s));gl.attachShader(P,s)}
  gl.linkProgram(P);const U={};for(const n of ['c','r','a','gam','sol','im','dim'])U[n]=gl.getUniformLocation(P,n);
  const vao=gl.createVertexArray(),pts=gl.createBuffer(),ordre={},cache=new Map();let encours=0;
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,pts);
  for(const [n,k,o] of [['p',2,0],['u',3,8]]){const i=gl.getAttribLocation(P,n);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,k,gl.FLOAT,false,20,o)}
  gl.bindVertexArray(null);
  const indices=g=>ordre[g]||=(()=>{const t=[];for(let j=0;j<g;j++)for(let i=0;i<g;i++){const a=j*(g+1)+i,b=a+g+1;t.push(a,b,a+1,a+1,b,b+1)}const e=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(t),gl.STATIC_DRAW);return {e,n:t.length}})();
  const lon=(X,n)=>X/2**n*2*Math.PI-Math.PI,lat=(Y,n)=>Math.atan(Math.sinh(Math.PI*(1-2*Y/2**n))),cle=(n,X,Y)=>n+'/'+Y+'/'+X;
  function charger(k){encours++;const q={t:0,vu:performance.now()};cache.set(k,q);const im=new Image();im.crossOrigin='anonymous';
    im.onload=()=>{encours--;q.tex=gl.createTexture();gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,q.tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      q.t=performance.now();pret()};
    im.onerror=()=>{encours--;q.rate=performance.now();pret()};im.src=TUILES+k}
  // renvoie true s'il faut redessiner (fondu en cours)
  return (L,H,d,cx,cy,r,rot,force)=>{
    const la0=-rot[1]*Math.PI/180,lo0=-rot[0]*Math.PI/180,s0=Math.sin(la0),c0=Math.cos(la0),now=performance.now();
    const xy=(lo,la)=>{const c=Math.cos(la),s=Math.sin(la),k=Math.cos(lo-lo0);return [cx+r*c*Math.sin(lo-lo0),cy-r*(c0*s-s0*c*k),s0*s+c0*c*k]};
    const veut=[];(function voir(n,X,Y){
      const lo=lon(X+.5,n),la=lat(Y+.5,n),larg=2*Math.PI/2**n*Math.cos(Math.min(Math.abs(lat(Y,n)),Math.abs(lat(Y+1,n)))),ray=larg*.75,[a,b,h]=xy(lo,la);
      if(n>2){if(h<0&&Math.acos(Math.max(-1,h))>Math.PI/2+ray)return;const m=r*ray;if(n>3&&(a+m<0||a-m>L||b+m<0||b-m>H))return}
      if(n<3||n<NMAX&&r*larg*Math.min(1,Math.max(.3,h+ray))*Math.min(d,1.5)>380){for(let i=0;i<4;i++)voir(n+1,2*X+(i&1),2*Y+(i>>1));return}
      veut.push({n,X,Y,k:cle(n,X,Y),e:Math.hypot(a-cx,b-cy)})})(0,0,0);
    const dessin=new Map(),manque=[];let anime=false;
    for(const w of veut){let q=cache.get(w.k);if(q?.rate&&now-q.rate>3e4){cache.delete(w.k);q=null}
      if(!q)manque.push(w);else q.vu=now;
      const f=q?.t?Math.min(1,(now-q.t)/250):0;if(f<1&&q?.t)anime=true;
      if(f)dessin.set(w.k,{...w,q,f});
      if(f<1){let {n,X,Y}=w,trouve=false;while(n>3){n--;X>>=1;Y>>=1;const k=cle(n,X,Y),p=cache.get(k);if(p?.t){p.vu=now;if(!dessin.has(k))dessin.set(k,{n,X,Y,k,q:p,f:1});trouve=true;break}}
        if(!trouve&&w.n>5){const m=w.n-3,X=w.X>>3,Y=w.Y>>3,k=cle(m,X,Y);if(!cache.has(k)&&!manque.some(v=>v.k===k))manque.push({k,e:-1})}}}
    manque.sort((a,b)=>a.e-b.e);for(const w of manque){if(encours>=12)break;charger(w.k)}
    if(cache.size>260)for(const [k,q] of [...cache].filter(([,q])=>q.t&&q.vu<now).sort((a,b)=>a[1].vu-b[1].vu).slice(0,cache.size-220)){gl.deleteTexture(q.tex);cache.delete(k)}
    if(!dessin.size)return anime;
    gl.useProgram(P);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,pts);gl.activeTexture(gl.TEXTURE3);gl.uniform1i(U.im,3);
    gl.uniform2f(U.c,cx*d,(H-cy)*d);gl.uniform1f(U.r,r*d);gl.uniform1f(U.gam,1.5-.6*Math.min(1,Math.max(0,Math.log2(r/1000)/4)));   // vues de loin, ces images sont trop pâles
    gl.uniform2f(U.dim,L,H);gl.uniform3fv(U.sol,SOLEIL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    for(const w of [...dessin.values()].sort((a,b)=>a.n-b.n)){const g=w.n<5?16:w.n<8?8:w.n<11?4:2,v=new Float32Array((g+1)*(g+1)*5);let o=0;
      for(let j=0;j<=g;j++){const la=lat(w.Y+j/g,w.n);for(let i=0;i<=g;i++){const p=xy(lon(w.X+i/g,w.n),la);v[o++]=p[0];v[o++]=H-p[1];v[o++]=i/g;v[o++]=j/g;v[o++]=p[2]}}
      const t=indices(g);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,t.e);gl.bufferData(gl.ARRAY_BUFFER,v,gl.DYNAMIC_DRAW);gl.bindTexture(gl.TEXTURE_2D,w.q.tex);gl.uniform1f(U.a,w.f*force);gl.drawElements(gl.TRIANGLES,t.n,gl.UNSIGNED_SHORT,0)}
    gl.disable(gl.BLEND);gl.bindVertexArray(null);return anime};
}
function creerTerre(toile,ciel,pret){
const T=toile,gl=T.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false}),prets=[0,0,0];let u=null,P0=null,tuiles=null;
if(gl){
  const P=gl.createProgram(),sh=(t,c)=>{const s=gl.createShader(t);gl.shaderSource(s,c);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(s));gl.attachShader(P,s)};
  sh(gl.VERTEX_SHADER,`#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}`);sh(gl.FRAGMENT_SHADER,FRAG);gl.linkProgram(P);
  if(gl.getProgramParameter(P,gl.LINK_STATUS)){gl.useProgram(P0=P);tuiles=creerTuiles(gl,pret);u=n=>gl.getUniformLocation(P,n);
    const lieux={};for(const n of ['c','rot','r','px','nuages','sol','ok'])lieux[n]=u(n);
    ['jour','nuit','cl'].forEach((n,i)=>gl.uniform1i(u(n),i));gl.uniform3fv(lieux.sol,SOLEIL);u=lieux;
    ['terre','nuit','nuages'].forEach((n,i)=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>{
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      const a=gl.getExtension('EXT_texture_filter_anisotropic');if(a)gl.texParameterf(gl.TEXTURE_2D,a.TEXTURE_MAX_ANISOTROPY_EXT,8);
      prets[i]=1;pret()};im.src=IMAGES+n+'.jpg'})}
}
return {
 taille(L,H,d,cx,cy,R0){if(gl){T.width=L*d;T.height=H*d;gl.viewport(0,0,T.width,T.height)}peindreCiel(ciel,L,H,d,cx,cy,R0)},
 // false tant que l'image n'est pas là, ou sans WebGL2
 rendre(L,cx,cy,r,rot,nuages){
  if(!gl||!u||!prets[0])return false; const d=T.width/L;gl.useProgram(P0);
  gl.uniform2f(u.c,cx*d,T.height-cy*d);gl.uniform1f(u.r,r*d);gl.uniform1f(u.px,1/(r*d));gl.uniform2f(u.rot,rot[0]*Math.PI/180,rot[1]*Math.PI/180);
  gl.uniform1f(u.nuages,nuages);gl.uniform3fv(u.ok,prets);gl.drawArrays(gl.TRIANGLES,0,3);return true},
 // par-dessus : les images fines, force = opacité ; true s'il faut redessiner
 detail(L,H,cx,cy,r,rot,force){return !!tuiles&&!!prets[0]&&force>0&&tuiles(L,H,T.width/L,cx,cy,r,rot,force)}
};
}
function peindreCiel(K,L,H,d,cx,cy,R0){
  const k=K.getContext('2d');K.width=L*d;K.height=H*d;k.setTransform(d,0,0,d,0,0);
  let g=7;const h=()=>(g=(g*16807)%2147483647)/2147483647;
  for(let i=0,n=L*H/1500;i<n;i++){const m=Math.pow(h(),7),t=h();k.globalAlpha=.16+.35*h()+.45*m;k.fillStyle=t<.14?'#FFD9B0':t<.34?'#BFD4FF':'#FFF';k.beginPath();k.arc(h()*L,h()*H,.35+1.15*m,0,7);k.fill()}
  // soleil, à demi caché derrière la Terre
  const n=Math.hypot(SOLEIL[0],SOLEIL[1]),sx=cx+R0*1.03*SOLEIL[0]/n,sy=cy-R0*1.03*SOLEIL[1]/n;
  k.globalAlpha=1;k.globalCompositeOperation='lighter';
  for(const [q,a] of [[1.5,[[0,'rgba(255,190,110,.30)'],[.25,'rgba(255,160,90,.10)'],[1,'rgba(0,0,0,0)']]],[.42,[[0,'rgba(255,240,210,1)'],[.16,'rgba(255,225,170,.75)'],[.5,'rgba(255,180,100,.18)'],[1,'rgba(0,0,0,0)']]],[.13,[[0,'#FFF'],[.45,'#FFF'],[1,'rgba(255,255,255,0)']]]]){
    const e=k.createRadialGradient(sx,sy,0,sx,sy,R0*q);for(const [t,c] of a)e.addColorStop(t,c);k.fillStyle=e;k.fillRect(sx-R0*q,sy-R0*q,2*R0*q,2*R0*q)}
  k.globalCompositeOperation='source-over';
}

/* ---- projection ---------------------------------------------------------- */
const RAD=Math.PI/180,K=1.1*256/(2*Math.PI);
const vecteur=(la,lo)=>{la*=RAD;lo*=RAD;const c=Math.cos(la);return [c*Math.cos(lo),c*Math.sin(lo),Math.sin(la)]};
// Une ligne -> ses points sur la sphere. Les longs segments sont coupes tous
// les 2 degres, sinon ils traverseraient la Terre au lieu de suivre sa surface.
function enVecteurs(pts){
  const v=[];
  for(let i=0;i<pts.length;i++){const p=pts[i];
    if(i){const q=pts[i-1],n=Math.ceil(Math.max(Math.abs(p.lat-q.lat),Math.abs(p.lng-q.lng))/2);
      for(let k=1;k<n;k++)v.push(...vecteur(q.lat+(p.lat-q.lat)*k/n,q.lng+(p.lng-q.lng)*k/n))}
    v.push(...vecteur(p.lat,p.lng))}
  return new Float64Array(v);
}
const memo=new WeakMap();
const vecteurs=pts=>{let m=memo.get(pts);if(!m||m.n!==pts.length)memo.set(pts,m={n:pts.length,v:enVecteurs(pts)});return m.v};

/* ---- Leaflet : les objets savent qu'ils sont sur une sphere --------------- */
const LOIN=()=>L.point(-1e5,-1e5);
const plat={ligne:L.Polyline.prototype._projectLatlngs,coupe:L.Polyline.prototype._clipPoints,
  marque:L.Marker.prototype.update,point:L.CircleMarker.prototype._project,cercle:L.Circle.prototype._project};
L.Polyline.include({
  _projectLatlngs(ll,sortie,bornes){
    const g=this._map&&this._map.globe;
    if(!g||!(ll[0] instanceof L.LatLng))return plat.ligne.call(this,ll,sortie,bornes);
    g.tracer(vecteurs(ll),pts=>{const l=pts.map(p=>L.point(p[0],p[1]));l.forEach(p=>bornes.extend(p));sortie.push(l)});
  },
  // Pointilles : on ne coupe pas au bord de l'ecran, sinon ils glissent quand le globe tourne.
  _clipPoints(){
    if(this._map&&this._map.globe&&this.options.dashArray&&this._map.getZoom()<11){this._parts=this._rings;return}
    return plat.coupe.call(this);
  }});
L.Marker.include({update(){
  const g=this._map&&this._map.globe;if(!g||!this._icon)return plat.marque.call(this);
  const p=g.projeter(this._latlng);this._icon.classList.toggle('globe-derriere',p[2]<.02);
  this._setPos(L.point(p[0],p[1]));return this;
}});
L.CircleMarker.include({_project(){
  plat.point.call(this);const g=this._map.globe;
  if(g&&g.projeter(this._latlng)[2]<.02){this._point=LOIN();this._updateBounds()}
}});
L.Circle.include({_project(){
  const g=this._map.globe;if(!g)return plat.cercle.call(this);
  const p=g.projeter(this._latlng);this._point=p[2]<.12?LOIN():L.point(p[0],p[1]);
  this._radius=this._radiusY=g.rayon()*this._mRadius/6371008;this._updateBounds();
}});

/* ---- frontieres (world-atlas), partagees par les deux cartes -------------- */
let frontieres=null;
const chargerFrontieres=()=>frontieres||(frontieres=fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json')
  .then(r=>r.json()).then(j=>{const {scale:s,translate:d}=j.transform;
    return j.arcs.map(a=>{let x=0,y=0;const v=enVecteurs(a.map(p=>({lng:(x+=p[0])*s[0]+d[0],lat:(y+=p[1])*s[1]+d[1]})));
      let c=[0,0,0];for(let i=0;i<v.length;i++)c[i%3]+=v[i];const n=Math.hypot(...c)||1;c=c.map(k=>k/n);
      let m=1;for(let i=0;i<v.length;i+=3)m=Math.min(m,c[0]*v[i]+c[1]*v[i+1]+c[2]*v[i+2]);
      return {v,c,r:Math.acos(Math.max(-1,m))}})}).catch(()=>[]));

/* ---- le globe d'une carte -------------------------------------------------- */
return function(map){
  const boite=map.getContainer(),fond=document.createElement('div');fond.className='globe-fond';
  const [ciel,terre,traits]=[0,1,2].map(()=>fond.appendChild(document.createElement('canvas')));
  boite.prepend(fond);boite.classList.add('globe');
  const x=traits.getContext('2d');
  let L0=1,H0=1,CX=.5,CY=.5,cadre=[.5,.5,1,1],R0=1,centre=L.latLng(map._loaded?map.getCenter():[20,-10]),s0=0,c0=1,sl=0,cl=1,r=1,bords=[],prevu=0,actif=false,bouge=false;
  const T=creerTerre(terre,ciel,()=>demander());
  const zMin=()=>Math.log2(.9*R0/K);
  function regler(z=map._zoom||4){r=K*2**z;const a=centre.lat*RAD,o=centre.lng*RAD;s0=Math.sin(a);c0=Math.cos(a);sl=Math.sin(o);cl=Math.cos(o)}
  function taille(){const s=map.getSize(),d=Math.min(devicePixelRatio||1,2);L0=Math.max(1,s.x);H0=Math.max(1,s.y);
    traits.width=L0*d;traits.height=H0*d;x.setTransform(d,0,0,d,0,0);CX=L0*cadre[0];CY=H0*cadre[1];R0=Math.min(L0*cadre[2]*.44,H0*cadre[3]*.43);T.taille(L0,H0,d,CX,CY,R0);regler()}
  const xyz=(a,b,c)=>{const A=a*cl+b*sl;return [CX+r*(b*cl-a*sl),CY-r*(c0*c-s0*A),s0*c+c0*A]};
  const projeter=ll=>xyz(...vecteur(ll.lat,ll.lng));
  function inverse(px,py){                                          // hors du disque : le bord le plus proche
    let a=(px-CX)/r,b=(CY-py)/r,d=Math.hypot(a,b);if(d>.999){a*=.999/d;b*=.999/d;d=.999}
    const h=Math.sqrt(1-d*d);return L.latLng(Math.asin(Math.max(-1,Math.min(1,h*s0+b*c0)))/RAD,centre.lng+Math.atan2(a,h*c0-b*s0)/RAD)}
  // Suit une ligne et rend ses morceaux visibles ; les points a moins de 1,5 px du precedent ne servent a rien
  function tracer(v,rendre){let l=[],px=0,py=0,saute=null;
    for(let i=0;i<v.length;i+=3){const p=xyz(v[i],v[i+1],v[i+2]);
      if(p[2]<=0){if(saute)l.push(saute);if(l.length>1)rendre(l);l=[];saute=null;continue}
      if(l.length&&Math.abs(p[0]-px)+Math.abs(p[1]-py)<1.5){saute=p;continue}
      l.push(p);px=p[0];py=p[1];saute=null}
    if(saute)l.push(saute);if(l.length>1)rendre(l)}
  const vue=()=>Math.asin(Math.min(1,Math.hypot(Math.max(CX,L0-CX),Math.max(CY,H0-CY))/r));
  function dessinerFond(){
    const zz=r/R0,rot=[-centre.lng,-centre.lat],fin=Math.max(0,Math.min(1,(zz-1.6)/1.2));x.clearRect(0,0,L0,H0);
    if(!T.rendre(L0,CX,CY,r,rot,Math.max(0,Math.min(1,(3-zz)/2.2)))){x.fillStyle='#0B2A4A';x.beginPath();x.arc(CX,CY,r,0,7);x.fill()}
    if(T.detail(L0,H0,CX,CY,r,rot,fin))demander();
    if(zz<120){const c=vecteur(centre.lat,centre.lng),a=vue();x.beginPath();
      for(const b of bords){if(Math.acos(Math.max(-1,Math.min(1,c[0]*b.c[0]+c[1]*b.c[1]+c[2]*b.c[2])))>a+b.r)continue;
        tracer(b.v,l=>{x.moveTo(l[0][0],l[0][1]);for(let i=1;i<l.length;i++)x.lineTo(l[i][0],l[i][1])})}
      x.strokeStyle=`rgba(255,255,255,${.34*Math.max(0,Math.min(1,(120-zz)/80))})`;x.lineWidth=.8;x.stroke()}
  }
  function placer(){
    map.eachLayer(l=>{if(l instanceof L.Marker)l.update();else if(l._updatePosition)l._updatePosition()});
    for(const q of [map._renderer,...Object.values(map._paneRenderers||{})])if(q&&q._map){for(const i in q._layers)q._layers[i]._project();q._update()}
  }
  let aPlacer=false;
  function dessiner(){prevu=0;if(aPlacer){aPlacer=false;placer()}dessinerFond()}
  function demander(tout){aPlacer=aPlacer||!!tout;if(!prevu)prevu=requestAnimationFrame(dessiner)}

  /* ce que Leaflet demande a une carte, version sphere */
  const bouger=map._move;
  Object.assign(map,{
    globe:{projeter,tracer,rayon:()=>r,dessiner,relatif:()=>r/R0,glisser,
      zoomPour:k=>Math.log2(k*R0/K),                                  // k = 1 : la Terre entiere
      // Centre du globe et place qu'il occupe, en fractions de la carte (le diaporama le pousse a cote de la photo)
      cadrer(...c){cadre=c;taille();demander(true)}},
    _tryAnimatedZoom:()=>false,_tryAnimatedPan:()=>false,_rawPanBy(){},
    _move(c,z,...reste){c=L.latLng(c);if(z===undefined)z=this._zoom;
      centre=L.latLng(Math.max(-80,Math.min(80,c.lat)),((c.lng+540)%360+360)%360-180);regler(z);
      bouger.call(this,centre,z,...reste);demander(true);return this},
    getCenter:()=>L.latLng(centre.lat,centre.lng),
    latLngToLayerPoint(ll){const p=projeter(L.latLng(ll));return L.point(p[0],p[1])},
    _latLngToNewLayerPoint(ll){return this.latLngToLayerPoint(ll)},
    layerPointToLatLng(p){p=L.point(p);return inverse(p.x,p.y)},
    getBounds(){const a=vue()/RAD+1,la=Math.min(89,Math.abs(centre.lat)+a),o=la>85?180:Math.min(180,a/Math.cos(la*RAD));
      return L.latLngBounds([Math.max(-90,centre.lat-a),centre.lng-o],[Math.min(90,centre.lat+a),centre.lng+o])},
    invalidateSize(){if(!this._loaded)return this;const a=this.getSize();this._sizeChanged=true;const b=this.getSize();
      if(a.equals(b)&&L0===Math.max(1,b.x)&&H0===Math.max(1,b.y))return this;
      taille();demander(true);return this.fire('move').fire('moveend').fire('resize',{oldSize:a,newSize:b})},
    panBy(o){o=L.point(o);if(!o.x&&!o.y)return this.fire('moveend');return this.flyTo(inverse(CX+o.x,CY+o.y),this._zoom,{duration:.25})},
    setZoomAround(ou,z){return glisserVers(ou instanceof L.Point?ou:this.latLngToLayerPoint(ou),z)},
  });
  map.dragging.moved=()=>bouge;                                     // Leaflet ignore ainsi le clic qui termine un glisser

  /* gestes : tourner, zoomer vers la souris ou entre deux doigts */
  let finir=0,zoome=false,vol=0;
  function commencer(){clearTimeout(finir);cancelAnimationFrame(vol);if(actif)return;actif=true;zoome=false;map._stop();map._moveStart(true,false)}
  function terminer(ms=0){clearTimeout(finir);finir=setTimeout(()=>{if(!actif)return;actif=false;map._moveEnd(zoome)},ms)}
  function zoomer(z,p){
    z=Math.max(zMin(),Math.min(map.getMaxZoom(),z));if(z!==map._zoom)zoome=true;
    const avant=centre,ancre=Math.hypot(p.x-CX,p.y-CY)<r*.9?inverse(p.x,p.y):null;
    if(ancre)for(let i=0;i<4;i++){regler(z);const q=inverse(p.x,p.y);
      centre=L.latLng(Math.max(-80,Math.min(80,centre.lat+ancre.lat-q.lat)),centre.lng+ancre.lng-q.lng)}
    const c=centre;centre=avant;
    map._move(c,z)}
  function glisserVers(p,z){commencer();const z0=map._zoom,t0=performance.now();
    (function pas(){const f=Math.min(1,(performance.now()-t0)/260);zoomer(z0+(z-z0)*(1-(1-f)**3),p);if(f<1)vol=requestAnimationFrame(pas);else terminer()})();return map}
  // Va d'un point a l'autre en continu ; prend un peu de hauteur si c'est loin. `pas(ll)` suit le mouvement.
  function glisser(de,a,zoom,ms,pas){commencer();const t0=performance.now(),va=vecteur(de.lat,de.lng),vb=vecteur(a.lat,a.lng),
      c0=centre,z0=map._zoom,loin=Math.acos(Math.max(-1,Math.min(1,va[0]*vb[0]+va[1]*vb[1]+va[2]*vb[2])))*K*2**zoom/(R0*1.6),
      recul=Math.max(0,Math.min(zoom-zMin(),Math.log2(Math.max(1,loin))));
    const entre=(p,q,f)=>L.latLng(p.lat+(q.lat-p.lat)*f,p.lng+(q.lng-p.lng)*f);
    (function image(){const f=ms?Math.min(1,(performance.now()-t0)/ms):1,e=f*f*(3-2*f);
      map._move(entre(c0,a,e),z0+(zoom-z0)*e-recul*Math.sin(Math.PI*f));pas(entre(de,a,e));
      if(f<1)vol=requestAnimationFrame(image);else terminer()})()}
  const ici=e=>{const b=boite.getBoundingClientRect();return L.point(e.clientX-b.left,e.clientY-b.top)};
  boite.style.touchAction='none';
  boite.addEventListener('wheel',e=>{e.preventDefault();commencer();
    zoomer(map._zoom-e.deltaY*(e.deltaMode?.05:.0015)*1.44,ici(e));terminer(140)},{passive:false});
  const doigts=new Map();let depart=null,ecart=0,z0=0,vx=0,vy=0,tDer=0;
  const tourner=(dx,dy)=>map._move(L.latLng(centre.lat+dy/r/RAD,centre.lng-dx/r/RAD/Math.max(.2,Math.cos(centre.lat*RAD))),map._zoom);
  boite.addEventListener('pointerdown',e=>{if(e.button||e.target.closest('.leaflet-control'))return;
    if(!doigts.size)bouge=false;cancelAnimationFrame(vol);if(actif)terminer();doigts.set(e.pointerId,ici(e));depart=ici(e);vx=vy=0;
    if(doigts.size===2){const [a,b]=[...doigts.values()];ecart=a.distanceTo(b)||1;z0=map._zoom;bouge=true;commencer()}});
  addEventListener('pointermove',e=>{if(!doigts.has(e.pointerId))return;const p=ici(e),q=doigts.get(e.pointerId);
    if(doigts.size===2){const [a0,b0]=[...doigts.values()];doigts.set(e.pointerId,p);const [a,b]=[...doigts.values()],m=a.add(b).divideBy(2),m0=a0.add(b0).divideBy(2);
      tourner(m.x-m0.x,m.y-m0.y);zoomer(z0+Math.log2(Math.max(1,a.distanceTo(b))/ecart),m);return}
    if(!bouge||!actif){if(p.distanceTo(depart)<(e.pointerType==='touch'?8:4))return;bouge=true;commencer();boite.classList.add('globe-tire')}
    doigts.set(e.pointerId,p);const t=performance.now(),dt=Math.max(1,t-tDer);tDer=t;vx=.6*vx+.4*(p.x-q.x)/dt;vy=.6*vy+.4*(p.y-q.y)/dt;tourner(p.x-q.x,p.y-q.y)});
  const lacher=e=>{if(!doigts.delete(e.pointerId))return;if(doigts.size){depart=[...doigts.values()][0];return}
    boite.classList.remove('globe-tire');if(!actif)return;
    if(performance.now()-tDer>60||Math.hypot(vx,vy)<.15)return terminer();
    let t=performance.now();(function elan(){const n=performance.now(),dt=Math.min(40,n-t);t=n;tourner(vx*dt,vy*dt);const f=Math.exp(-dt/140);vx*=f;vy*=f;
      if(Math.hypot(vx,vy)>.02)vol=requestAnimationFrame(elan);else terminer()})()};
  addEventListener('pointerup',lacher);addEventListener('pointercancel',lacher);

  if(map.attributionControl)map.attributionControl.setPrefix(false).addAttribution('Images &copy; Esri, Maxar, Earthstar Geographics');
  taille();demander(true);chargerFrontieres().then(b=>{bords=b;demander()});
  return map;
};
})();
