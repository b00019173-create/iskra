// Эффекты (шейдеры) и процедурные спецэффекты
import { FXDEF, VFXPARAMS, parseParams } from './model.js';

export const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 res; uniform float time; uniform float S; uniform float beat; uniform vec2 ctr; uniform float dur;
float h1(float n){return fract(sin(n*127.1+311.7)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return s;}
vec3 r2h(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.);vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-9)),d/(q.x+1e-9),q.x);}
vec3 h2r(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec4 T(vec2 u){return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?vec4(0.):texture(tex,u);}
vec3 un(vec4 c){return c.a>0.0001?c.rgb/c.a:vec3(0.);}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
float asp(){return res.x/res.y;}
`;
export const CATS = ['Цвет', 'Свет', 'Размытие', 'Искажение', 'Стиль', 'Вырезание', 'Движение'];
const D = (id, cat, name, params, glsl, extra) => { FXDEF[id] = { id, cat, name, params: parseParams(params || ''), glsl, ...extra }; };

// ---- Цвет ----
D('color', 'Цвет', 'Цветокоррекция', `exp|Яркость|0|-100|100
con|Контраст|0|-100|100
sat|Насыщенность|0|-100|100
vib|Сочность|0|-100|100
temp|Теплота|0|-100|100
tint|Оттенок зелёный-розовый|0|-100|100
hi|Светлые места|0|-100|100
sh|Тёмные места|0|-100|100
fade|Выцветание|0|0|100`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);c*=pow(2.,p_exp/50.);c+=vec3(p_temp,p_tint*-.6,-p_temp)*.0018;c=(c-.5)*(1.+p_con/100.)+.5;float l=lum(c);c+=(1.-smoothstep(0.,.5,l))*p_sh*.003+smoothstep(.5,1.,l)*p_hi*.003;l=lum(c);float s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,max(0.,1.+p_sat/100.+p_vib/100.*(1.-clamp(s,0.,1.))));c=mix(c,c*.8+.12,p_fade/100.);o=vec4(clamp(c,0.,1.)*t.a,t.a);}`);
D('look', 'Цвет', 'Киношный цвет', `kind|Стиль|0|Блокбастер,Тёплый закат,Холодный триллер,Ретро плёнка,Нуар,Киберпанк,Матрица,Сон,Пустыня,Чёрно-белый драматичный
amount|Сила|80|0|100`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t),a=c;float l=lum(c);int k=int(p_kind+.5);
if(k==0){a=mix(c,c*c*(3.-2.*c),.6);a+=mix(vec3(-.06,.03,.09),vec3(.1,.02,-.08),smoothstep(.15,.75,l));}
else if(k==1){a=mix(c,c*c*(3.-2.*c),.3)*vec3(1.14,1.,.82)+vec3(.05,.01,-.02);}
else if(k==2){a=mix(vec3(l),c,.65);a=mix(a,a*a*(3.-2.*a),.6)*vec3(.84,.98,1.14);}
else if(k==3){a=c*vec3(1.05,.97,.82)*.86+vec3(.09,.06,.07);a=mix(vec3(lum(a)),a,.8);}
else if(k==4){l=smoothstep(.08,.85,l);a=vec3(l)*vec3(.96,.98,1.04);}
else if(k==5){a=mix(c,c*c*(3.-2.*c),.5);a=mix(a,mix(vec3(.1,.0,.35),vec3(1.,.35,.85),l),.35)+vec3(-.02,.02,.08)*(1.-l);a.b*=1.12;}
else if(k==6){a=mix(vec3(l),c,.35)*vec3(.65,1.1,.7);a=mix(a,a*a*(3.-2.*a),.6);}
else if(k==7){a=mix(c,vec3(1.)-(1.-c)*(1.-c),.45)*vec3(1.02,.97,1.05);a=a*.9+.08;}
else if(k==8){a=mix(vec3(l),c,.75)*vec3(1.2,1.02,.7);a=mix(a,a*a*(3.-2.*a),.4);}
else{l=clamp((l-.5)*1.7+.48,0.,1.);a=vec3(l);}
o=vec4(clamp(mix(c,a,p_amount/100.),0.,1.)*t.a,t.a);}`);
D('levels', 'Цвет', 'Уровни', `lo|Чёрная точка|0|0|100
hi|Белая точка|100|0|100
gam|Средние тона|100|10|400`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);c=clamp((c-p_lo/100.)/max(.01,(p_hi-p_lo)/100.),0.,1.);c=pow(c,vec3(100./max(1.,p_gam)));o=vec4(c*t.a,t.a);}`);
D('wheels', 'Цвет', 'Цвет теней и света', `a|Тени|#1a3a5a
b|Средние|#808080
c|Света|#ffd9a0
amount|Сила|50|0|100`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);float l=lum(c);vec3 d=(p_a-lum(p_a))*pow(1.-l,2.)+(p_b-lum(p_b))*4.*l*(1.-l)+(p_c-lum(p_c))*l*l;o=vec4(clamp(c+d*p_amount/60.,0.,1.)*t.a,t.a);}`);
D('hue', 'Цвет', 'Сдвиг цвета', `deg|Сдвиг|90|-360|360
spin|Вращение цвета в секунду|0|-720|720`, `void main(){vec4 t=texture(tex,uv);vec3 h=r2h(un(t));h.x=fract(h.x+(p_deg+p_spin*time)/360.);o=vec4(h2r(h)*t.a,t.a);}`);
D('duo', 'Цвет', 'Два цвета', `a|Тёмный|#1b0b4b
b|Светлый|#ff8a5c
amount|Сила|100|0|100`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);o=vec4(mix(c,mix(p_a,p_b,lum(c)),p_amount/100.)*t.a,t.a);}`);
D('fillc', 'Цвет', 'Залить цветом', `c|Цвет|#ffffff
amount|Сила|100|0|100`, `void main(){vec4 t=texture(tex,uv);o=vec4(mix(t.rgb,p_c*t.a,p_amount/100.),t.a);}`);
D('invert', 'Цвет', 'Негатив', `amount|Сила|100|0|100`, `void main(){vec4 t=texture(tex,uv);o=vec4(mix(t.rgb,t.a-t.rgb,p_amount/100.),t.a);}`);
D('selcol', 'Цвет', 'Оставить один цвет', `c|Цвет|#e02020
tol|Допуск|12|1|60`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);float a=r2h(c).x,b=r2h(p_c).x,d=abs(a-b);d=min(d,1.-d);float k=(1.-smoothstep(p_tol/200.,p_tol/120.,d))*smoothstep(.15,.3,r2h(c).y);o=vec4(mix(vec3(lum(c)),c,k)*t.a,t.a);}`);
D('vig', 'Цвет', 'Виньетка', `amount|Сила|60|0|100
size|Размер|60|0|100`, `void main(){vec4 t=texture(tex,uv);float d=length((uv-.5)*vec2(1.,1.))*1.414;float v=smoothstep(p_size/100.*.9,1.15,d)*p_amount/100.;o=vec4(t.rgb*(1.-v),t.a);}`);

// ---- Свет ----
const BL = `uniform vec2 d; void main(){float r=p_r*S;vec4 s=vec4(0.);float w=0.;int n=int(clamp(ceil(r),1.,28.));float st=r/float(n);for(int i=-n;i<=n;i++){float x=float(i)/float(n);float g=exp(-x*x*3.);s+=T(uv+d*float(i)*st/res)*g;w+=g;}o=s/w;}`;
export function blur(c, t, r, key = '_blur') { const a = c.R.pass(key, BL, t, { ...c.u, p_r: r, d: [1, 0] }), b = c.R.pass(key, BL, a, { ...c.u, p_r: r, d: [0, 1] }); c.R.free(a); return b; }
D('glow', 'Свет', 'Свечение', `amount|Сила|100|0|400
size|Размер|40|1|200
thr|Порог|30|0|100
tint|Цвет|#ffffff`, null, {
  run(c) {
    const R = c.R, a = R.pass('glow1', `void main(){vec4 t=texture(tex,uv);float l=max(t.r,max(t.g,t.b));float k=smoothstep(p_thr/100.,p_thr/100.+.25,l);o=t*k*vec4(p_tint,1.);}`, c.tex, c.u);
    const b = blur(c, a, c.v.size * .5), d = blur(c, b, c.v.size * 1.4);
    const r = R.pass('glow2', `uniform sampler2D t1,t2;void main(){vec4 t=texture(tex,uv);vec4 g=(texture(t1,uv)+texture(t2,uv))*p_amount/100.;vec3 x=t.rgb+g.rgb*(1.-t.rgb*.4);float A=clamp(t.a+max(g.r,max(g.g,g.b))*(1.-t.a),0.,1.);o=vec4(min(x,vec3(max(A,t.a))),A);}`, c.tex, { ...c.u, t1: b, t2: d });
    R.free(a, b, d); return r;
  }
});
D('shadow', 'Свет', 'Тень', `c|Цвет|#000000
op|Плотность|70|0|100
ang|Угол|45|-360|360
dist|Отступ|20|0|500
size|Мягкость|20|0|200`, null, {
  run(c) {
    const b = blur(c, c.tex, c.v.size), r = c.R.pass('shadow', `uniform sampler2D t1;void main(){vec4 t=texture(tex,uv);float a=radians(p_ang);vec2 q=uv-vec2(cos(a),-sin(a))*p_dist*S/res;float s=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?0.:texture(t1,q).a*p_op/100.;o=t+vec4(p_c*s,s)*(1.-t.a);}`, c.tex, { ...c.u, t1: b });
    c.R.free(b); return r;
  }
});
D('neon', 'Свет', 'Неон по контуру', `c|Цвет|#22e0ff
w|Толщина|4|1|40
glow|Свечение|40|0|200
fill|Оставить середину %|0|0|100
flick|Мерцание|20|0|100`, null, {
  run(c) {
    const R = c.R, a = R.pass('neon1', `void main(){float r=p_w*S,a=texture(tex,uv).a,m=0.,n=1.;for(int i=0;i<16;i++){float g=float(i)*.3927;float s=T(uv+vec2(cos(g),sin(g))*r/res).a;m=max(m,s);n=min(n,s);}float e=clamp(m-n,0.,1.);float f=1.-p_flick/100.*step(.8,h1(floor(time*18.)));o=vec4(mix(p_c,vec3(1.),.35)*e*f,e*f);}`, c.tex, c.u);
    const b = blur(c, a, c.v.glow), r = R.pass('neon2', `uniform sampler2D t1,t2;void main(){vec4 t=texture(tex,uv)*p_fill/100.;vec4 e=texture(t1,uv),g=texture(t2,uv)*2.5;vec3 x=p_c*g.a;vec4 r=t*(1.-e.a)+e;r.rgb+=x*(1.-e.a);r.a=clamp(r.a+g.a*.8,0.,1.);o=vec4(min(r.rgb,vec3(1.)),max(r.a,0.));}`, c.tex, { ...c.u, t1: a, t2: b });
    R.free(a, b); return r;
  }
});
D('rays', 'Свет', 'Лучи света', `x|Источник X %|50|-50|150
y|Источник Y %|20|-50|150
len|Длина|60|0|100
amount|Сила|100|0|400
thr|Порог|50|0|100`, `void main(){vec4 t=texture(tex,uv);vec2 p=vec2(p_x/100.,1.-p_y/100.),d=(uv-p)*p_len/100./48.;vec2 q=uv;vec3 s=vec3(0.);float w=1.;for(int i=0;i<48;i++){q-=d;vec4 c=T(q);s+=c.rgb*smoothstep(p_thr/100.,p_thr/100.+.2,lum(c.rgb))*w;w*=.965;}s*=p_amount/100./16.;o=vec4(min(t.rgb+s,vec3(1.)),clamp(t.a+lum(s),0.,1.));}`);
D('flare', 'Свет', 'Блик объектива', `x|X %|30|-50|150
y|Y %|25|-50|150
amount|Сила|100|0|300
c|Цвет|#ffd9a0`, `void main(){vec4 t=texture(tex,uv);vec2 a=vec2(asp(),1.),p=(uv-.5)*a,l=(vec2(p_x/100.,1.-p_y/100.)-.5)*a;float d=length(p-l);vec3 s=p_c*(.06/(d+.04)+.5*exp(-d*d*9.)*.6);float an=atan(p.y-l.y,p.x-l.x);s+=p_c*pow(abs(sin(an*6.+1.)),40.)*.35*exp(-d*3.);s+=vec3(.3,.55,1.)*exp(-abs(p.y-l.y)*90.)*exp(-abs(p.x-l.x)*1.6)*.8;for(int i=1;i<7;i++){float f=float(i);vec2 q=l*(1.-f*.42);float r=.03+.035*h1(f);float g=smoothstep(r,r*.75,length(p-q));s+=h2r(vec3(h1(f*3.),.6,1.))*g*.13;}s*=p_amount/100.;o=vec4(min(t.rgb+s,vec3(1.)),clamp(t.a+lum(s),0.,1.));}`);
D('sweep', 'Свет', 'Пробегающий блик', `spd|Раз в секунду %|50|0|300
w|Ширина|12|1|60
ang|Угол|25|-80|80
amount|Сила|80|0|200
c|Цвет|#ffffff`, `void main(){vec4 t=texture(tex,uv);float x=uv.x*asp()+uv.y*tan(radians(p_ang));float L=asp()+2.;float p=fract(time*p_spd/100.)*L-1.;float g=exp(-pow((x-p)/(p_w/100.),2.));o=vec4(min(t.rgb+p_c*g*p_amount/100.*t.a,vec3(t.a)),t.a);}`);
D('flash', 'Свет', 'Вспышка под бит', `amount|Сила|80|0|200
c|Цвет|#ffffff
auto|Когда|0|под бит,постоянно,стробоскоп
hz|Частота стробоскопа|8|1|30`, `void main(){vec4 t=texture(tex,uv);float k=p_auto<.5?beat:(p_auto<1.5?1.:step(.5,fract(time*p_hz)));o=vec4(mix(t.rgb,p_c*t.a,clamp(k*p_amount/100.,0.,1.)),t.a);}`);
D('leak', 'Свет', 'Засветка плёнки', `amount|Сила|70|0|200
spd|Скорость|50|0|300
a|Цвет 1|#ff6a1a
b|Цвет 2|#ff2a7a`, `void main(){vec4 t=texture(tex,uv);float T1=time*p_spd/100.;float n=fbm(uv*vec2(1.4,.8)+vec2(T1*.5,T1*.23)),e=smoothstep(.35,.8,n+abs(uv.x-.5)*.55);vec3 s=mix(p_a,p_b,fbm(uv*2.+T1*.4))*e*p_amount/100.;o=vec4(t.rgb+s*(t.a-t.rgb),t.a);}`);

// ---- Размытие ----
D('blur', 'Размытие', 'Размытие', `r|Сила|20|0|300
edge|Повторять граничные пиксели|0|нет,да`, null, { run(c) { let r = c.v.r, b; if (r < .3) return null; if (r <= 50) b = blur(c, c.tex, r); else { const a = blur(c, c.tex, r * .6); b = blur(c, a, r * .75); c.R.free(a); } if (c.v.edge < .5) return b; const e = c.R.pass('_bedge', `uniform sampler2D t1;void main(){vec4 b=texture(t1,uv);float a=texture(tex,uv).a;o=vec4(b.rgb/max(b.a,.001)*a,a);}`, c.tex, { ...c.u, t1: b }); c.R.free(b); return e; } });
D('dblur', 'Размытие', 'Размытие в движении', `r|Длина|60|0|600
ang|Угол|0|-360|360`, `void main(){float a=radians(p_ang);vec2 d=vec2(cos(a),-sin(a))*p_r*S/res/32.;vec4 s=vec4(0.);for(int i=-16;i<=16;i++)s+=T(uv+d*float(i));o=s/33.;}`);
D('zblur', 'Размытие', 'Размытие рывком к центру', `r|Сила|30|0|100
x|X %|50|0|100
y|Y %|50|0|100`, `void main(){vec2 p=vec2(p_x/100.,1.-p_y/100.);vec4 s=vec4(0.);float j=h2(uv*res)*.03;for(int i=0;i<32;i++){s+=T(p+(uv-p)*(1.-(float(i)/32.+j)*p_r/100.));}o=s/32.;}`);
D('rblur', 'Размытие', 'Круговое размытие', `r|Угол|15|0|180`, `void main(){vec2 a=vec2(asp(),1.);vec4 s=vec4(0.);for(int i=-16;i<=16;i++)s+=T(ctr+rot((uv-ctr)*a,radians(p_r)*float(i)/32.)/a);o=s/33.;}`);
D('tilt', 'Размытие', 'Фокус камеры', `y|Центр фокуса %|50|0|100
w|Ширина фокуса|25|0|100
r|Размытие|25|0|60`, null, { run(c) { const b = blur(c, c.tex, c.v.r), r = c.R.pass('tilt', `uniform sampler2D t1;void main(){float d=abs(uv.y-(1.-p_y/100.));o=mix(texture(tex,uv),texture(t1,uv),smoothstep(p_w/200.,p_w/200.+.2,d));}`, c.tex, { ...c.u, t1: b }); c.R.free(b); return r; } });
D('sharp', 'Размытие', 'Резкость', `amount|Сила|60|0|300
r|Радиус|1.5|0.5|10`, `void main(){vec4 t=texture(tex,uv);vec2 d=p_r*S/res;vec4 b=(T(uv+vec2(d.x,0))+T(uv-vec2(d.x,0))+T(uv+vec2(0,d.y))+T(uv-vec2(0,d.y)))*.25;vec3 c=t.rgb+(t.rgb-b.rgb)*p_amount/50.;o=vec4(clamp(c,0.,t.a),t.a);}`);
D('denoise', 'Размытие', 'Убрать шум', `amount|Сила|40|0|100
r|Радиус|3|1|8`, `void main(){vec4 t=texture(tex,uv);vec4 s=vec4(0.);float w=0.,k=.0008+p_amount*p_amount*.000006;for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){vec4 c=T(uv+vec2(x,y)*p_r/3.*S/res);vec3 d=c.rgb-t.rgb;float g=exp(-dot(d,d)/k)*exp(-float(x*x+y*y)/12.);s+=c*g;w+=g;}o=s/w;}`);

// ---- Искажение ----
D('shake', 'Искажение', 'Тряска', `amount|Сила|25|0|300
hz|Частота|10|1|40
rotv|Поворот|1.5|0|30
auto|Когда|0|постоянно,под бит`, `uniform float dummy;void main(){float k=p_auto<.5?1.:beat;float f=time*p_hz;vec2 d=(vec2(ns(vec2(f,1.)),ns(vec2(f,7.)))-.5)*2.*p_amount*S/res*k;float a=(ns(vec2(f,13.))-.5)*2.*radians(p_rotv)*k;vec2 A=vec2(asp(),1.);vec2 q=.5+rot((uv-.5)*A,a)/A;q=.5+(q-.5)*(1.-2.2*p_amount*S/res.y*k)+d;o=T(q);}`);
D('punch', 'Искажение', 'Толчок зума под бит', `amount|Сила|12|-80|100
auto|Когда|0|под бит,постоянно`, `void main(){float k=p_auto<.5?beat:1.;o=T(ctr+(uv-ctr)/(1.+p_amount/100.*k));}`);
D('rgb', 'Искажение', 'Разделение цветов', `amount|Сдвиг|12|0|200
ang|Угол|0|-360|360
auto|Когда|0|постоянно,под бит`, `void main(){float k=p_auto<.5?1.:beat;float a=radians(p_ang);vec2 d=vec2(cos(a),sin(a))*p_amount*S/res*k;vec4 r=T(uv+d),g=T(uv),b=T(uv-d);o=vec4(r.r,g.g,b.b,max(g.a,max(r.a,b.a)));}`);
D('glitch', 'Искажение', 'Глитч', `amount|Сила|50|0|200
hz|Частота|12|1|40
auto|Когда|0|постоянно,под бит,рывками`, `void main(){float k=p_amount/100.*(p_auto<.5?1.:(p_auto<1.5?beat:step(.6,ns(vec2(time*3.,3.)))));float f=floor(time*p_hz);vec2 q=uv;float b=floor(uv.y*(6.+20.*h1(f)));float r=h2(vec2(b,f));q.x+=(step(.72,r)*(h2(vec2(b,f+9.))-.5))*.35*k;float b2=floor(uv.y*90.);q.x+=(h2(vec2(b2,f))-.5)*.012*k;float s=.014*k*(h1(f+3.)+.3);vec4 R=T(q+vec2(s,0)),G=T(q),B=T(q-vec2(s,0));o=vec4(R.r,G.g,B.b,max(G.a,max(R.a,B.a)));vec2 bl=floor(uv*vec2(9.,46.)+vec2(h1(f)*5.,0.));if(h2(bl+f)>1.-.02*k)o.rgb=mix(o.rgb,o.bgr*1.3,.6);}`);
D('wave', 'Искажение', 'Волны', `amount|Высота|20|0|300
len|Длина|200|10|2000
spd|Скорость|100|-500|500
dirv|Направление|0|по горизонтали,по вертикали,обе`, `void main(){vec2 p=uv*res/S,q=vec2(0.);float a=p_amount*S,t=time*p_spd/100.*6.;if(p_dirv<.5||p_dirv>1.5)q.x=sin(p.y/p_len*6.283+t)*a;if(p_dirv>.5)q.y=sin(p.x/p_len*6.283+t)*a;o=T(uv+q/res);}`);
D('turb', 'Искажение', 'Жидкость', `amount|Сила|60|0|500
size|Размер|200|10|1000
spd|Скорость|50|0|400`, `void main(){vec2 p=uv*res/S/p_size;float t=time*p_spd/100.;vec2 d=vec2(fbm(p+t),fbm(p+vec2(5.2,1.3)-t))-.48;o=T(uv+d*2.*p_amount*S/res);}`);
D('heat', 'Искажение', 'Горячий воздух', `amount|Сила|8|0|60
spd|Скорость|100|0|400`, `void main(){vec2 p=uv*vec2(asp(),1.)*18.;float n=ns(p+vec2(0.,-time*p_spd/30.))-.5,m=ns(p*1.9+vec2(4.,-time*p_spd/20.))-.5;o=T(uv+vec2(n,m*.5)*p_amount*S/res*2.);}`);
D('swirl', 'Искажение', 'Воронка', `ang|Закрутка|180|-2000|2000
r|Радиус %|60|1|200`, `void main(){vec2 A=vec2(asp(),1.),p=(uv-ctr)*A;float d=length(p)/(p_r/100.);float k=max(0.,1.-d);o=T(ctr+rot(p,radians(p_ang)*k*k)/A);}`);
D('bulge', 'Искажение', 'Выпуклость', `amount|Сила|50|-100|100
r|Радиус %|50|1|200`, `void main(){vec2 A=vec2(asp(),1.),p=(uv-ctr)*A;float R=p_r/100.,d=length(p)/R;if(d<1.){float k=mix(1.,pow(max(d,1e-4),abs(p_amount)/60.),1.);p*=p_amount>0.?k:1.+(1.-d)*(-p_amount/60.);}o=T(ctr+p/A);}`);
D('ripple', 'Искажение', 'Круги на воде', `amount|Сила|15|0|200
len|Длина|80|10|600
spd|Скорость|100|-500|500`, `void main(){vec2 p=(uv-ctr)*res/S;float d=length(p);o=T(uv+normalize(p+1e-4)*sin(d/p_len*6.283-time*p_spd/15.)*p_amount*S/res);}`);
D('lens', 'Искажение', 'Рыбий глаз', `amount|Сила|40|-100|100
zoom|Зум %|100|50|300`, `void main(){vec2 p=(uv-.5)*2.;float r=dot(p,p);p*=1.+p_amount/100.*r*.5;o=T(p*.5*100./p_zoom+.5);}`);
D('mirror', 'Искажение', 'Зеркало', `kind|Вид|0|слева направо,справа налево,сверху вниз,снизу вверх,четыре части`, `void main(){vec2 q=uv;int k=int(p_kind+.5);if(k==0||k==4)q.x=.5-abs(q.x-.5);if(k==1)q.x=.5+abs(q.x-.5);if(k==2||k==4)q.y=.5+abs(q.y-.5);if(k==3)q.y=.5-abs(q.y-.5);o=texture(tex,q);}`);
D('kalei', 'Искажение', 'Калейдоскоп', `n|Лучей|6|2|24
ang|Поворот|0|-360|360
spd|Вращение|20|-360|360`, `void main(){vec2 A=vec2(asp(),1.),p=(uv-.5)*A;float a=atan(p.y,p.x)+radians(p_ang+time*p_spd),s=6.2832/floor(p_n+.5);a=abs(mod(a,s)-s*.5);vec2 q=.5+vec2(cos(a),sin(a))*length(p)/A;q=abs(mod(q+1.,2.)-1.);o=texture(tex,q);}`);
D('tile', 'Искажение', 'Плитка', `n|Повторов|3|1|20
mir|Зеркально|1|нет,да
dx|Сдвиг X|0|-400|400
dy|Сдвиг Y|0|-400|400`, `void main(){vec2 q=(uv-.5)*p_n+.5+vec2(p_dx,p_dy)/100.;vec2 f=fract(q);if(p_mir>.5){vec2 i=mod(floor(q),2.);f=mix(f,1.-f,i);}o=texture(tex,f);}`);
D('corner', 'Искажение', 'Закрепить 4 угла', `x0|Лев. верх X %|10|-100|200
y0|Лев. верх Y %|10|-100|200
x1|Прав. верх X %|90|-100|200
y1|Прав. верх Y %|10|-100|200
x2|Прав. низ X %|90|-100|200
y2|Прав. низ Y %|90|-100|200
x3|Лев. низ X %|10|-100|200
y3|Лев. низ Y %|90|-100|200`, `void main(){vec2 p=vec2(uv.x,1.-uv.y)*100.;vec2 a=vec2(p_x0,p_y0),b=vec2(p_x1,p_y1),c=vec2(p_x2,p_y2),d=vec2(p_x3,p_y3);
vec2 d1=b-c,d2=d-c,s=a-b+c-d;float D=d1.x*d2.y-d2.x*d1.y;float g=(s.x*d2.y-d2.x*s.y)/D,h=(d1.x*s.y-s.x*d1.y)/D;mat3 m=mat3(b.x-a.x+g*b.x,b.y-a.y+g*b.y,g,d.x-a.x+h*d.x,d.y-a.y+h*d.y,h,a.x,a.y,1.);vec3 q=inverse(m)*vec3(p,1.);vec2 u=q.xy/q.z;o=T(vec2(u.x,1.-u.y));if(q.z*1.<0.)o=vec4(0.);}`);
const PIN = Array.from({ length: 5 }, (_, i) => `px${i}|Точка ${i + 1}: X %|${[50, 50, 35, 65, 50][i]}|0|100\npy${i}|Точка ${i + 1}: Y %|${[30, 80, 50, 50, 50][i]}|0|100\ndx${i}|Точка ${i + 1}: сдвиг X|0|-1000|1000\ndy${i}|Точка ${i + 1}: сдвиг Y|0|-1000|1000`).join('\n');
D('puppet', 'Искажение', 'Марионетка (гнуть картинку)', PIN + `\nhard|Жёсткость|3|1|8`, `void main(){vec2 px=vec2(uv.x,1.-uv.y);vec2 P[5]=vec2[5](vec2(p_px0,p_py0),vec2(p_px1,p_py1),vec2(p_px2,p_py2),vec2(p_px3,p_py3),vec2(p_px4,p_py4));vec2 Q[5]=vec2[5](vec2(p_dx0,p_dy0),vec2(p_dx1,p_dy1),vec2(p_dx2,p_dy2),vec2(p_dx3,p_dy3),vec2(p_dx4,p_dy4));vec2 q=px;for(int it=0;it<6;it++){vec2 s=vec2(0.);float w=1e-5;for(int i=0;i<5;i++){vec2 e=(q-P[i]/100.)*vec2(asp(),1.);float g=1./pow(dot(e,e)+.0004,p_hard*.5);s+=Q[i]*S/res*g;w+=g;}q=px-s/w;}o=T(vec2(q.x,1.-q.y));}`);

// ---- Стиль ----
D('stroke', 'Стиль', 'Обводка', `c|Цвет|#ffffff
w|Толщина|10|0|80`, `void main(){vec4 t=texture(tex,uv);float m=0.;for(int j=1;j<=2;j++)for(int i=0;i<24;i++){float a=float(i)*.2618;m=max(m,T(uv+vec2(cos(a),sin(a))*p_w*S*float(j)*.5/res).a);}o=t+vec4(p_c*m,m)*(1.-t.a);}`);
D('cartoon', 'Стиль', 'Мультфильм', `lev|Цветов|6|2|20
edge|Контуры|60|0|200`, `void main(){vec4 t=texture(tex,uv);vec2 d=1.4*S/res;vec4 s=vec4(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=T(uv+vec2(x,y)*d*1.5);s/=9.;vec3 c=un(s);vec3 h=r2h(c);h.z=floor(h.z*p_lev+.5)/p_lev;h.y=min(1.,h.y*1.3);c=h2r(h);float gx=lum(T(uv+vec2(d.x,0)).rgb)-lum(T(uv-vec2(d.x,0)).rgb),gy=lum(T(uv+vec2(0,d.y)).rgb)-lum(T(uv-vec2(0,d.y)).rgb);float e=smoothstep(.06,.2,length(vec2(gx,gy)))*p_edge/100.;o=vec4(c*(1.-clamp(e,0.,1.))*t.a,t.a);}`);
D('edges', 'Стиль', 'Светящиеся контуры', `c|Цвет|#22ffcc
amount|Сила|200|0|800
keep|Исходник %|0|0|100`, `void main(){vec4 t=texture(tex,uv);vec2 d=1.3*S/res;float gx=lum(T(uv+vec2(d.x,0)).rgb)-lum(T(uv-vec2(d.x,0)).rgb),gy=lum(T(uv+vec2(0,d.y)).rgb)-lum(T(uv-vec2(0,d.y)).rgb);float e=length(vec2(gx,gy))*p_amount/60.;o=vec4(min(t.rgb*p_keep/100.+p_c*e*t.a,vec3(t.a)),t.a);}`);
D('pixel', 'Стиль', 'Пиксели', `size|Размер|24|1|300`, `void main(){vec2 n=res/(max(1.,p_size)*S);o=texture(tex,(floor(uv*n)+.5)/n);}`);
D('half', 'Стиль', 'Комикс (точки)', `size|Размер точки|12|3|80
col|Цветной|1|нет,да`, `void main(){vec2 c=vec2(p_size*S),p=rot(uv*res,.5),g=floor(p/c)+.5;vec2 q=rot(g*c,-.5)/res;vec4 t=T(q);float r=sqrt(1.-lum(un(t)))*.75;float k=smoothstep(r,r-.15,length(p/c-g));vec3 b=p_col>.5?un(T(uv))*1.15:vec3(1.);o=vec4(mix(b,b*.12,k)*texture(tex,uv).a,texture(tex,uv).a);}`);
D('vhs', 'Стиль', 'Кассета VHS', `amount|Сила|70|0|150`, `void main(){float k=p_amount/100.,t=time;vec2 q=uv;q.x+=(ns(vec2(uv.y*60.,t*12.))-.5)*.008*k;float b=smoothstep(.0,.03,fract(uv.y*.7+t*.13))*smoothstep(.1,.03,fract(uv.y*.7+t*.13));q.x+=b*(h2(vec2(floor(uv.y*200.),floor(t*30.)))-.5)*.08*k;vec4 a=T(q),r=T(q+vec2(.006*k,0)),l=T(q-vec2(.006*k,0));vec3 c=vec3(r.r,a.g,l.b);c=mix(c,vec3(lum(c)),.2*k);c*=1.-.18*k*step(.5,fract(uv.y*res.y/S/4.));c+=(h2(uv*res+fract(t)*91.)-.5)*.16*k*a.a;c=c*.94+.04*k*a.a;o=vec4(clamp(c,0.,1.)*step(.001,a.a),a.a);}`);
D('film', 'Стиль', 'Старая плёнка', `amount|Сила|70|0|150`, `void main(){float k=p_amount/100.,f=floor(time*14.);vec2 q=uv+vec2(h1(f)-.5,h1(f+5.)-.5)*.006*k;vec4 t=T(q);vec3 c=un(t);c=mix(c,vec3(lum(c))*vec3(1.1,.95,.72),.85*min(k,1.));c*=1.-.18*k*h1(f+2.);c+=(h2(uv*res+f)-.5)*.2*k;float x=h1(f+1.);c+=smoothstep(.0012,.0,abs(uv.x-x))*.4*k;float s=step(.9975,ns(uv*vec2(40.,24.)+f*13.));c-=s*k;c*=1.-smoothstep(.45,.95,length(uv-.5)*1.3)*k;o=vec4(clamp(c,0.,1.)*t.a,t.a);}`);
D('grain', 'Стиль', 'Зерно', `amount|Сила|20|0|100`, `void main(){vec4 t=texture(tex,uv);o=vec4(clamp(t.rgb+(h2(uv*res+fract(time*7.3)*317.)-.5)*p_amount/100.*t.a,0.,t.a),t.a);}`);
D('night', 'Стиль', 'Ночное видение', `amount|Сила|100|0|100`, `void main(){vec4 t=texture(tex,uv);vec3 c=un(t);float l=pow(lum(c),.6)*1.2+(h2(uv*res+fract(time)*99.)-.5)*.2;vec3 n=vec3(.12,1.,.25)*l*(1.-.25*step(.5,fract(uv.y*res.y/S/4.)))*(1.-smoothstep(.4,.62,length((uv-.5)*vec2(asp(),1.))/max(asp(),1.)*1.1));o=vec4(clamp(mix(c,n,p_amount/100.),0.,1.)*t.a,t.a);}`);
D('thermal', 'Стиль', 'Тепловизор', ``, `void main(){vec4 t=texture(tex,uv);float l=lum(un(t));vec3 c=l<.33?mix(vec3(0.,0.,.35),vec3(.7,0.,.7),l*3.):(l<.66?mix(vec3(.7,0.,.7),vec3(1.,.55,0.),l*3.-1.):mix(vec3(1.,.55,0.),vec3(1.,1.,.8),l*3.-2.));o=vec4(c*t.a,t.a);}`);
D('holo', 'Стиль', 'Голограмма', `c|Цвет|#33ccff
amount|Сила|100|0|100`, `void main(){float f=floor(time*20.);vec2 q=uv;q.x+=step(.97,h1(floor(uv.y*30.)+f))*.03;vec4 t=T(q);float l=lum(un(t))*.8+.35;float s=.7+.3*sin(uv.y*res.y/S*1.1-time*14.);vec3 c=p_c*l*s*(.85+.15*h1(f));float a=t.a*(.55+.35*s);o=mix(t,vec4(c,1.)*a,p_amount/100.);}`);
D('fire', 'Стиль', 'Горит огнём', `hgt|Высота огня|90|5|500
amount|Сила|100|0|200
spd|Скорость|100|10|400
keep|Виден сам объект %|60|0|100`, `void main(){vec4 t=texture(tex,uv);float T1=time*p_spd/100.;float a=0.;vec2 w=vec2(S)/res;for(int i=0;i<22;i++){float f=float(i)/22.;float n=fbm(vec2(uv.x*res.x/S/55.,(uv.y*res.y/S-f*20.)/70.-T1*2.2))-.5;vec2 q=uv-vec2(n*f*70.*w.x,f*p_hgt*w.y);a+=T(q).a*(1.-f);}a/=9.;float n=fbm(vec2(uv.x*res.x/S/38.,uv.y*res.y/S/60.-T1*3.));float k=clamp(a*(.35+n*1.5)-.12,0.,1.)*p_amount/100.;vec3 c=mix(vec3(.75,.06,0.),vec3(1.,.5,.05),smoothstep(.1,.45,k));c=mix(c,vec3(1.,.95,.6),smoothstep(.5,.95,k));float A=smoothstep(.03,.3,k);vec4 b=t*p_keep/100.;o=vec4(min(b.rgb*(1.-A*.75)+c*A,vec3(1.)),max(b.a,A));}`);
D('burn', 'Стиль', 'Сгорание (исчезает)', `p|Сгорело %|50|0|100
size|Размер пятен|200|20|1000
c|Цвет края|#ff7a1a`, `void main(){vec4 t=texture(tex,uv);float n=clamp(fbm(uv*res/S/p_size)*1.35-.12,0.,1.);float k=p_p/100.*1.15,d=n-k+.07;float a=smoothstep(0.,.015,d);float e=smoothstep(.09,0.,d)*a;vec3 r=mix(t.rgb*smoothstep(0.,.2,d+.05),mix(p_c,vec3(1.,.9,.5),e)*t.a,e*step(.001,p_p));o=vec4(r*a,t.a*a);}`);

// ---- Вырезание ----
D('chroma', 'Вырезание', 'Зелёный экран', `c|Цвет фона|#00d42a
tol|Сколько убрать|35|0|100
soft|Мягкость края|15|0|100
spill|Убрать зелёный отсвет|70|0|100`, `vec2 cc(vec3 c){return vec2(-.169*c.r-.331*c.g+.5*c.b,.5*c.r-.419*c.g-.081*c.b);}void main(){vec4 t=texture(tex,uv);vec3 c=un(t);vec2 d=.75/res;float s=0.;vec2 k=cc(p_c);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=distance(cc(un(texture(tex,uv+vec2(x,y)*d))),k);s/=9.;float a=smoothstep(p_tol/200.,p_tol/200.+p_soft/200.+.005,s);bool gr=p_c.g>p_c.b;float m=gr?max(c.r,c.b):max(c.r,c.g);float v=gr?c.g:c.b;float ex=max(0.,v-m)*p_spill/100.;if(gr)c.g-=ex;else c.b-=ex;c+=ex*.25;o=vec4(c,1.)*t.a*a;}`);
D('luma', 'Вырезание', 'Убрать тёмное / светлое', `kind|Что убрать|0|тёмное,светлое
thr|Порог|15|0|100
soft|Мягкость|15|0|100`, `void main(){vec4 t=texture(tex,uv);float l=lum(un(t));if(p_kind>.5)l=1.-l;o=t*smoothstep(p_thr/100.,p_thr/100.+p_soft/100.+.004,l);}`);
D('edgefix', 'Вырезание', 'Подчистить край', `cut|Срезать край|2|0|30
soft|Смягчить|2|0|30`, `void main(){vec4 t=texture(tex,uv);float m=1.,s=0.;for(int i=0;i<16;i++){float a=float(i)*.3927;vec2 d=vec2(cos(a),sin(a))*S/res;m=min(m,T(uv+d*p_cut).a);s+=T(uv+d*(p_cut+p_soft)).a;}float k=min(t.a,min(m,mix(1.,smoothstep(.2,1.,s/16.),step(.1,p_soft))));o=t.a>0.?t*(k/t.a):vec4(0.);}`);
D('wipe', 'Вырезание', 'Шторка', `p|Закрыто %|50|0|100
ang|Угол|0|-360|360
soft|Мягкость|5|0|100`, `void main(){vec4 t=texture(tex,uv);float a=radians(p_ang);vec2 d=vec2(cos(a),-sin(a));float L=abs(d.x)+abs(d.y);float x=(dot(uv-.5,d)/L+.5);float s=p_soft/100.+.001;o=t*smoothstep(0.,s,x-(p_p/100.*(1.+s)-s));}`);
D('iris', 'Вырезание', 'Круг', `p|Открыто %|50|0|100
soft|Мягкость|3|0|100`, `void main(){vec4 t=texture(tex,uv);vec2 A=vec2(asp(),1.);float d=length((uv-.5)*A)/length(.5*A);float s=p_soft/100.+.002;o=t*(1.-smoothstep(p_p/100.*(1.+s)-s,p_p/100.*(1.+s),d));}`);
D('blinds', 'Вырезание', 'Жалюзи', `p|Закрыто %|50|0|100
n|Полосок|10|2|60
ang|Угол|0|-360|360`, `void main(){vec4 t=texture(tex,uv);vec2 q=rot((uv-.5)*vec2(asp(),1.),radians(p_ang));o=t*step(p_p/100.,fract(q.x*p_n));}`);
D('diss', 'Вырезание', 'Рассыпание', `p|Исчезло %|50|0|100
size|Размер частиц|10|1|200`, `void main(){float k=p_p/100.;vec2 g=floor(uv*res/S/p_size);float n=h2(g)*.65+fbm(g*p_size/240.)*.35;vec2 d=vec2(h2(g+3.)-.3,h2(g+7.)-.2)*k*.25;vec4 t=T(uv-d*smoothstep(n-.25,n,k));o=t*step(k*1.02,n+.0001+step(k,0.));}`);

// ---- Движение (обрабатываются при рисовании слоя) ----
D('echo', 'Движение', 'Шлейф', `n|Копий|5|1|20
dt|Задержка, с|0.05|0.01|0.5
dec|Затухание %|60|5|100`, null, { draw: 1 });

// Вариант для композитора: блок uniform из параметров
export function fxSource(f) { return HEAD + f.params.map(p => `uniform ${p.type === 'col' ? 'vec3' : 'float'} p_${p.k};`).join('\n') + '\n' + f.glsl; }

// ================= Спецэффекты-генераторы (слой «vfx») =================
export const VFX = {};
const V = (id, name, icon, params, glsl, o = {}) => { VFX[id] = { id, name, icon, glsl, ...o }; VFXPARAMS[id] = parseParams(`w|Ширина|${o.w || 1080}|10|4000\nh|Высота|${o.h || 1080}|10|4000\nspd|Скорость %|100|0|400\namount|Сила %|100|0|300\n` + params); };
const FIN = `o=vec4(min(c,vec3(1.))*1.,clamp(a,0.,1.));o.rgb=min(o.rgb,vec3(o.a));`;
V('fire', 'Огонь', '🔥', `a1|Цвет низ|#ffe27a
a2|Цвет середина|#ff7a10
a3|Цвет верх|#a01005`, `void main(){float t=time;vec2 p=vec2((uv.x-.5)*2.,uv.y);float n=fbm(vec2(p.x*2.6+sin(t*.7)*.2,p.y*2.6-t*1.9)),m=fbm(vec2(p.x*6.,p.y*5.-t*3.1)+n*1.5);float w=1.-pow(abs(p.x)/(.95-.25*p.y),2.4);float k=(w*1.15-p.y*1.25)+(n-.5)*1.5+(m-.5)*.7;k*=p_amount/100.;k*=smoothstep(0.,.06,uv.y+.03)*smoothstep(1.,.78,uv.y)*smoothstep(1.,.8,abs(p.x));k=clamp(k,0.,1.2);vec3 c=mix(p_a3,p_a2,smoothstep(.12,.45,k));c=mix(c,p_a1,smoothstep(.45,.9,k));c=mix(c,vec3(1.),smoothstep(.95,1.2,k)*.6);float a=smoothstep(.05,.38,k);c*=a;${FIN}}`, { blend: 2 });
V('smoke', 'Дым', '💨', `c|Цвет|#c8ccd4`, `void main(){float t=time*.5;vec2 p=vec2((uv.x-.5)*2.,uv.y);float s=fbm(vec2(p.x*1.6+fbm(vec2(p.y*2.,t))*.9,p.y*2.-t*1.5)),m=fbm(vec2(p.x*4.+s*2.,p.y*3.4-t*2.2));float w=.25+p.y*.75;float e=smoothstep(w,w*.2,abs(p.x));float k=e*smoothstep(0.,.18,uv.y)*smoothstep(1.,.45,uv.y)*smoothstep(.25,.75,s*.6+m*.55);float a=k*.85*p_amount/100.;vec3 c=p_c*(.6+m*.6)*a;${FIN}}`);
V('fog', 'Туман', '🌫️', `c|Цвет|#dfe6f2`, `void main(){float t=time*.12;vec2 p=uv*vec2(asp(),1.)*2.;float n=fbm(p+vec2(t*2.,0.)+fbm(p*1.4-t)*1.2);float a=smoothstep(.3,.85,n)*.7*p_amount/100.;vec3 c=p_c*a;${FIN}}`);
V('boom', 'Взрыв', '💥', `deb|Осколки|100|0|200`, `void main(){float t=time/1.6;vec2 p=(uv-.5)*2.;p.x*=asp();if(t<0.||t>1.6){o=vec4(0.);return;}float e=1.-pow(1.-clamp(t,0.,1.),4.);float R=.12+.62*e;vec2 d=p/max(R,.01);float l=length(d),an=atan(p.y,p.x);float n=fbm(d*2.4+vec2(0.,-t*1.6)),m=fbm(d*5.5-t*2.);float b=1.-l+(n-.5)*1.1+(m-.5)*.45;float heat=clamp(b*1.6-t*1.35+.35,0.,1.3)*p_amount/100.;float a=smoothstep(.02,.28,b)*smoothstep(1.5,.6,t);vec3 sm=vec3(.16,.14,.13)*(.5+n);vec3 fc=mix(vec3(.75,.1,.0),vec3(1.,.55,.08),smoothstep(.1,.5,heat));fc=mix(fc,vec3(1.,.96,.75),smoothstep(.5,1.,heat));vec3 c=mix(sm,fc,smoothstep(.04,.25,heat))*a;float fl=exp(-t*16.)*exp(-dot(p,p)*1.4)*2.2;c+=vec3(1.,.93,.75)*fl;a=max(a,clamp(fl,0.,1.));float sw=smoothstep(.035,0.,abs(length(p)-e*1.15))*(1.-e);c+=vec3(1.,.8,.5)*sw*.5;a=max(a,sw*.5);for(int i=0;i<46;i++){float f=float(i);float g=h1(f*1.7)*6.283;float v=(.35+h1(f*3.1)*1.1);vec2 q=vec2(cos(g),sin(g))*v*(1.-exp(-t*3.2));q.y-=t*t*.35*h1(f+4.);float r=.006+.012*h1(f*5.);float s=r/(length(p-q)+.002);s=smoothstep(.55,1.2,s)*smoothstep(1.2,.25,t)*p_deb/100.;c+=vec3(1.,.65,.2)*s;a=max(a,min(s,1.));}${FIN}}`, { dur: 2.4 });
V('bolt', 'Молния', '⚡', `c|Цвет|#8fb8ff
x0|Начало X %|50|0|100
y0|Начало Y %|2|0|100
x1|Конец X %|50|0|100
y1|Конец Y %|98|0|100
jag|Изломанность|100|0|300
br|Ветки|3|0|6
on|Постоянно|0|вспышками,всегда`, `float bl(vec2 p,vec2 a,vec2 b,float s,float w){vec2 d=b-a;float L=length(d);vec2 n=vec2(-d.y,d.x)/L;float x=clamp(dot(p-a,d)/(L*L),0.,1.);float q=0.,am=.17,fr=3.;for(int i=0;i<6;i++){q+=(ns(vec2(x*fr*L+s*7.,s*3.1+float(i)*9.))-.5)*am;fr*=2.1;am*=.55;}q*=sin(x*3.1416)*.9+.1;q*=p_jag/50.;float y=dot(p-a,n)-q;float o1=dot(p-a,d)/(L*L);float e=max(max(-o1,o1-1.),0.)*L;return w/(abs(y)+e*3.+.0012);}
void main(){float f=floor(time*14.);float on=p_on>.5?1.:step(.45,ns(vec2(time*2.6,4.)))*(.5+.5*h1(f));vec2 A=vec2(asp(),1.),p=vec2(uv.x,1.-uv.y)*A,a0=vec2(p_x0,p_y0)/100.*A,b0=vec2(p_x1,p_y1)/100.*A;float g=bl(p,a0,b0,f,.0035);for(int i=0;i<6;i++){if(float(i)>=p_br)break;float k=float(i);vec2 m=mix(a0,b0,.2+.5*h1(k+f));vec2 d=rot(b0-a0,(h1(k*3.+f)-.5)*1.6)*.35;g+=bl(p,m,m+d,f+k*3.,.0012);}g*=on*p_amount/100.;vec3 c=p_c*pow(g,1.15)+vec3(1.)*smoothstep(.9,2.4,g);float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2 });
V('rain', 'Дождь', '🌧️', `c|Цвет|#bcd4f0
tilt|Ветер|12|-80|80
den|Густота|100|10|300`, `void main(){vec2 p=uv*vec2(asp(),1.);p.x+=p.y*p_tilt/100.;float a=0.;for(int i=0;i<5;i++){float f=float(i),z=1.+f*.75;vec2 q=p*vec2(34.*z,2.1*z);q.y+=time*(5.5+f*.5);float col=floor(q.x);q.y+=h1(col+f*31.)*20.;vec2 g=vec2(col,floor(q.y));float r=h2(g+f*17.);float on=step(1.-.42*p_den/100.,r);vec2 u=fract(q);a+=on*smoothstep(.42,.0,abs(u.x-.5))*smoothstep(0.,.5,u.y)*smoothstep(1.,.85,u.y)*(.55/z);}a*=p_amount/100.;vec3 c=p_c*a;${FIN}}`, { full: 1 });
V('snow', 'Снег', '❄️', `c|Цвет|#ffffff
wind|Ветер|15|-200|200
size|Размер|100|20|400
den|Густота|100|10|300`, `void main(){float a=0.;for(int i=0;i<8;i++){float f=float(i),z=2.5+f*1.7;vec2 p=uv*vec2(asp(),1.)*z;p.y+=time*(.75+.08*f);p.x-=time*p_wind/100.+sin(time*.7+f)*.25;vec2 g=floor(p),u=fract(p)-.5;float r=h2(g+f*13.);if(r<.75*p_den/100.){vec2 o2=vec2(h2(g+1.7),h2(g+5.1))*.6-.3;float s=.075*p_size/100.*(.5+h2(g+9.));a+=smoothstep(s,s*.2,length(u-o2))*(1.-f*.07);}}a*=p_amount/100.;vec3 c=p_c*min(a,1.);${FIN}}`, { full: 1 });
V('laser', 'Лазер', '🔴', `c|Цвет|#ff2a3c
x0|Откуда X %|5|-50|150
y0|Откуда Y %|50|-50|150
x1|Куда X %|95|-50|150
y1|Куда Y %|50|-50|150
wid|Толщина|100|10|600
shot|Вид|0|луч,выстрелы`, `void main(){vec2 A=vec2(asp(),1.),p=vec2(uv.x,1.-uv.y)*A,a0=vec2(p_x0,p_y0)/100.*A,b=vec2(p_x1,p_y1)/100.*A;vec2 a1=a0;if(p_shot>.5){float k=fract(time*1.6);vec2 d=b-a0;a1=a0+d*k*1.15;b=a1+d*.16;}vec2 d=b-a1;float x=clamp(dot(p-a1,d)/dot(d,d),0.,1.);float e=length(p-a1-d*x);float w=p_wid/100.*(.0075+.0015*sin(time*60.)+.002*ns(vec2(x*20.-time*30.,1.)));float g=w/(e+.0015);float k=p_amount/100.;vec3 c=p_c*min(g*g*.5+g*.25,3.)*k+vec3(1.)*smoothstep(1.2,2.6,g)*k;if(p_shot<.5){float q=length(p-b);c+=mix(p_c,vec3(1.),.4)*.02/(q+.01)*(.7+.6*h1(floor(time*30.)))*k;}float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2 });
V('orb', 'Магический шар', '🔮', `c|Цвет|#9b5cff
c2|Второй цвет|#5ce1ff`, `void main(){vec2 p=(uv-.5)*2.;p.x*=asp();float r=length(p),t=time;float a1=atan(p.y,p.x);float n=fbm(vec2(cos(a1+t*.4),sin(a1+t*.4))*1.6+r*3.-t*.8),m=fbm(p*5.+vec2(t,-t*.7));float k=p_amount/100.;float core=.05/(r*r*3.+.03)*.55;float ring=.012/(abs(r-.52-.07*(n-.5))+.012);float w=smoothstep(.62,.1,r)*(m*.9);vec3 c=mix(p_c,p_c2,n)*(ring*.9+w)+mix(p_c2,vec3(1.),.6)*core*(.8+.3*sin(t*5.));for(int i=0;i<24;i++){float f=float(i);float an=f*.8+t*(1.+h1(f)*1.5),R=.35+.45*h1(f*2.)+.05*sin(t*3.+f);vec2 q=vec2(cos(an),sin(an)*(.4+.6*h1(f*7.)))*R;c+=p_c2*.0022/(dot(p-q,p-q)+.0009)*(.35+.3*sin(t*6.+f*3.));}c*=k*smoothstep(1.,.72,r);float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2 });
V('portal', 'Портал', '🌀', `c|Цвет|#ff9a2a
c2|Внутри|#1a0838
open|Открыт %|100|0|100`, `void main(){vec2 p=(uv-.5)*2.;p.x*=asp();float R=.72*p_open/100.,r=length(p),a1=atan(p.y,p.x),t=time;if(R<.01){o=vec4(0.);return;}float n=fbm(vec2(cos(a1-t*1.5),sin(a1-t*1.5))*3.+r*4.-t),sw=fbm(rot(p,r*4.-t*2.)*4.);float in1=smoothstep(R,R-.05,r);vec3 c=mix(p_c2,p_c*.6,pow(sw,2.)*1.4)*in1;float a=in1;float e=.02/(abs(r-R-(n-.5)*.09)+.012);c+=p_c*e*p_amount/100.;for(int i=0;i<50;i++){float f=float(i),l=fract(t*(.6+h1(f))+h1(f*9.));float an=h1(f*3.)*6.283+t*2.5;vec2 q=vec2(cos(an),sin(an))*R+vec2(-sin(an),cos(an))*l*.45+vec2(cos(an),sin(an))*l*.12;c+=p_c*.0012/(dot(p-q,p-q)+.0005)*(1.-l)*min(1.,R*2.);}a=clamp(max(a,max(c.r,max(c.g,c.b))),0.,1.)*smoothstep(1.,.93,r);c*=smoothstep(1.,.93,r);${FIN}}`);
V('sparks', 'Искры сварки', '✴️', `c|Цвет|#ffc04a
n|Количество|60|5|90`, `void main(){vec2 p=(uv-.5)*2.;p.x*=asp();vec3 c=vec3(0.);for(int i=0;i<90;i++){if(float(i)>p_n)break;float f=float(i),sp=.8+h1(f)*1.2,ph=time*sp+h1(f*7.),l=fract(ph),id=floor(ph);float g=h1(f*3.+id)*6.283,v=.5+h1(f*5.+id)*1.1;vec2 d=vec2(cos(g),sin(g)+.5)*v;vec2 q=d*l-vec2(0.,l*l*.9),vel=normalize(d-vec2(0.,1.8*l));vec2 e=p-q;float al=dot(e,vel),pe=length(e-vel*al);float s=smoothstep(.05,0.,abs(al))*.0028/(pe+.0012);c+=mix(vec3(1.),p_c,l)*s*(1.-l);}c+=p_c*.012/(dot(p,p)+.012)*(.7+.5*h1(floor(time*30.)))*.6;c*=p_amount/100.;float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2 });
V('salute', 'Салют', '🎆', `c|Цвет|#ff5a7a
rnd|Разноцветный|1|нет,да`, `void main(){vec2 p=uv*vec2(asp(),1.);vec3 c=vec3(0.);for(int j=0;j<5;j++){float J=float(j),ph=time*.55+J*.37,id=floor(ph),l=fract(ph);vec2 o2=vec2((.15+.7*h1(id*3.+J))*asp(),.45+.42*h1(id*5.+J*2.));vec3 cl=p_rnd>.5?h2r(vec3(h1(id*7.+J),.75,1.)):p_c;if(l<.22){float k=l/.22;vec2 q=vec2(o2.x,o2.y*(1.-pow(1.-k,2.)));c+=vec3(1.,.8,.5)*.0012/(abs(p.x-q.x)+.002)*smoothstep(.1,0.,q.y-p.y)*step(p.y,q.y)*.6;}else{float k=(l-.22)/.78,e=1.-exp(-k*4.);for(int i=0;i<40;i++){float f=float(i),g=f*.157*1.0+h1(id),r=.28*sqrt(h1(f*3.+id))*e+.02;vec2 q=o2+vec2(cos(g*2.4),sin(g*2.4))*r-vec2(0.,k*k*.1);float d=dot(p-q,p-q);c+=cl*.00008/(d+.00003)*(1.-k)*(.5+.5*h1(f+floor(time*24.)));}c+=cl*exp(-k*18.)*.012/(dot(p-o2,p-o2)+.02);}}c*=p_amount/100.;float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2, full: 1 });
V('wave', 'Ударная волна', '🌊', `c|Цвет|#8fe3ff
rep|Повтор|0|один раз,постоянно`, `void main(){vec2 p=(uv-.5)*2.;p.x*=asp();float t=p_rep>.5?fract(time):time;if(t>1.){o=vec4(0.);return;}float e=1.-pow(1.-t,3.),r=length(p),n=fbm(p/max(r,.01)*3.+t*3.);float g=.018*(1.-e)/(abs(r-e*.92)+.004)+smoothstep(e*.92,e*.5,r)*0.;g+=smoothstep(.22,0.,abs(r-e*.85))*(1.-e)*.6*n;vec3 c=(p_c*g+vec3(1.)*smoothstep(1.,3.,g))*p_amount/100.;float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2, dur: 1 });
V('stars', 'Полёт сквозь звёзды', '🌌', `c|Цвет|#cfe0ff
len|Длина следа|40|0|100`, `void main(){vec2 p=(uv-.5)*2.;p.x*=asp();float an=atan(p.y,p.x)/6.2832+.5,r=length(p);vec3 c=vec3(0.);for(int i=0;i<4;i++){float f=float(i),N=70.+f*40.;float s=floor(an*N),h=h2(vec2(s,f));float l=fract(h*9.+time*(.25+h*.35));float R=l*l*1.9,L=.01+R*p_len/100.*.5;float u=abs(fract(an*N)-.5)*2.;float w=smoothstep(R-L,R,r)*smoothstep(R+.006,R,r);c+=mix(p_c,vec3(1.),h)*w*smoothstep(1.,.0,u*(1.2+r*N*.02))*min(1.,l*3.);}c*=p_amount/100.;float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2, full: 1 });
V('confetti', 'Конфетти', '🎉', `den|Густота|100|10|200`, `void main(){vec4 r=vec4(0.);for(int i=0;i<5;i++){float f=float(i),z=5.+f*2.5;vec2 p=uv*vec2(asp(),1.)*z;p.y+=time*(1.6+f*.2);p.x+=sin(time*1.3+f+floor(p.y))*.12;vec2 g=floor(p),u=fract(p)-.5;float h=h2(g+f*7.);if(h<.55*p_den/100.){u-=vec2(h2(g+2.),h2(g+4.))*.4-.2;u=rot(u,time*(h-.2)*9.+h*40.);float fl=abs(cos(time*(3.+h*8.)+h*9.));vec2 q=abs(u)-vec2(.13,.07*fl+.008);float a=smoothstep(.015,0.,max(q.x,q.y));vec3 c=h2r(vec3(h2(g+11.),.75,.65+.35*fl));r=r+vec4(c*a,a)*(1.-r.a);}}o=r*min(1.,p_amount/100.);}`, { full: 1 });
V('bokeh', 'Боке', '🔵', `c|Цвет|#ffb35c
c2|Второй цвет|#ff5c9e`, `void main(){vec3 c=vec3(0.);for(int i=0;i<34;i++){float f=float(i);vec2 q=vec2(fract(h1(f)+time*.02*(h1(f*3.)-.5)*3.),fract(h1(f*5.)+time*.03*(.3+h1(f*7.))));q=q*1.2-.1;float R=.03+.08*h1(f*9.);float d=length((uv-q)*vec2(asp(),1.));float k=smoothstep(R,R*.88,d)*(.35+.65*smoothstep(R*.5,R,d));c+=mix(p_c,p_c2,h1(f*11.))*k*.35*(.5+.5*sin(time*.9+f));}c*=p_amount/100.;float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);${FIN}}`, { blend: 2, full: 1 });
V('aura', 'Аура силы', '🌟', `c|Цвет|#ffe14a
c2|Край|#ff8a1a`, `void main(){vec2 p=vec2((uv.x-.5)*2.,uv.y);float t=time;float n=fbm(vec2(p.x*4.,p.y*2.5-t*2.6)),m=fbm(vec2(p.x*9.,p.y*4.-t*4.5));float w=.62*(1.-p.y*.45);float e=abs(p.x)/w;float k=smoothstep(1.,.55,e+(n-.5)*.9+(p.y*p.y)*.5)*smoothstep(.15,.75,e+m*.45)*smoothstep(0.,.05,uv.y)*smoothstep(1.,.75,uv.y);k*=p_amount/100.;vec3 c=mix(p_c2,p_c,smoothstep(.1,.7,k))*k*1.5;float a=clamp(k*1.3,0.,1.);${FIN}}`, { blend: 2 });
V('water', 'Вода / блики', '💧', `c|Цвет|#3fc8ff`, `void main(){vec2 p=mod(uv*vec2(asp(),1.)*9.4248,6.2832)-250.;float t=time*.6+23.;vec2 i=p;float c1=1.;for(int n=0;n<5;n++){float T1=t*(1.-3.5/float(n+3));i=p+vec2(cos(T1-i.x)+sin(T1+i.y),sin(T1-i.y)+cos(T1+i.x));c1+=1./length(vec2(p.x/(sin(i.x+T1)/.005),p.y/(cos(i.y+T1)/.005)));}c1=pow(abs(1.17-pow(c1/5.,1.4)),8.);float k=clamp(c1,0.,1.)*p_amount/100.;vec3 c=mix(p_c,vec3(1.),k)*k;float a=k;${FIN}}`, { blend: 2, full: 1 });
export function vfxSource(g) { return HEAD + VFXPARAMS[g.id].map(p => `uniform ${p.type === 'col' ? 'vec3' : 'float'} p_${p.k};`).join('\n') + '\n' + g.glsl; }
