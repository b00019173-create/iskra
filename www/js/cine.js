// Киношные эффекты: цвет пленки, свет, оптика, движение камеры, энергия, вода на стекле, карта по другому слою
import { FXDEF, VFXPARAMS, parseParams } from './model.js';
import { HEAD, VFX, blur } from './effects.js';
import { FXCATS, genFx } from './aefx.js';

const C = 'Цветокоррекция', G = 'Генерация', I = 'Имитация', X = 'Искажение', K = 'Каналы', PS = 'Перспектива', TR = 'Переход', B = 'Размытие и резкость', ST = 'Стилизация', N = 'Шум и зернистость', CN = 'Кино и свет';
FXCATS.push(CN); FXCATS.sort((a, b) => a.localeCompare(b, 'ru'));
const D = (id, cat, name, params, glsl, extra) => { FXDEF[id] = { id, cat, name, params: parseParams(params || ''), glsl, ...extra }; };
const A = 'vec4 t=texture(tex,uv);vec3 c=un(t);', E = 'o=vec4(clamp(c,0.,1.)*t.a,t.a);}', XY = (x, y, n = 'Центр') => `x|${n} X %|${x}|-100|200\ny|${n} Y %|${y}|-100|200`;

// Проход в буфер любого размера (16 бит, если можно)
export function to(c, key, body, tex, w, h, un = {}) { const R = c.R; if (!R.progs.has(key)) { const d = [...new Set(body.match(/\bp_\w+/g) || [])]; body = HEAD + d.map(n => `uniform ${Array.isArray(un[n]) ? 'vec3' : 'float'} ${n};`).join('\n') + '\n' + body; } const f = R.fb(w, h, 1); R.gl.disable(R.gl.BLEND); R.draw(R.prog(key, body), f, { ...un, tex, res: [f.w, f.h] }); return f; }
// Свечение как у объектива: сумма размытий от узкого до очень широкого
export function bloom(c, src, spread = 50, levels = 6) {
  const dn = 'void main(){vec2 d=.5/vec2(textureSize(tex,0));o=.25*(texture(tex,uv+d)+texture(tex,uv-d)+texture(tex,uv+vec2(d.x,-d.y))+texture(tex,uv+vec2(-d.x,d.y)));}';
  const up = 'uniform sampler2D t1;uniform float w0,w1;void main(){vec2 d=1./vec2(textureSize(tex,0));vec4 s=texture(tex,uv)*4.+(texture(tex,uv+vec2(d.x,0.))+texture(tex,uv-vec2(d.x,0.))+texture(tex,uv+vec2(0.,d.y))+texture(tex,uv-vec2(0.,d.y)))*2.+texture(tex,uv+d)+texture(tex,uv-d)+texture(tex,uv+vec2(d.x,-d.y))+texture(tex,uv+vec2(-d.x,d.y));o=s/16.*w0+texture(t1,uv)*w1;}';
  const L = [src]; for (let i = 0; i < levels && Math.min(L[i].w, L[i].h) > 6; i++) L.push(to(c, 'b_dn', dn, L[i], L[i].w / 2, L[i].h / 2));
  const k = .35 + spread / 100 * 1.1, n = L.length; let u = L[n - 1];
  for (let i = n - 2; i > 0; i--) { const r = to(c, 'b_up', up, u, L[i].w, L[i].h, { t1: L[i], w0: k / (1 + k), w1: 1 / (1 + k) }); c.R.free(u, L[i]); u = r; }
  return u;
}

// ---------- цвет ----------
D('cine', C, 'Кинопленка и стиль фильма', `kind|Стиль|0|Сине-оранжевый блокбастер,Холодный матовый,Ночной неон,Обход отбеливания,Резкий HDR,Вампирский холодный,Теплая печать,Холодная печать,Нуар,Пыльный закат,День под ночь,Красная тревога,Зеленый триллер,Глубокий черный
amount|Величина|100|0|150
ex|Экспозиция|0|-3|3
con|Контраст|0|-100|100
sat|Насыщенность|0|-100|100
bl|Подъем черного|0|0|100
roll|Мягкие света|40|0|100`, `vec3 sc(vec3 c,float k){return mix(c,c*c*(3.-2.*c),k);}vec3 sh3(vec3 c,vec3 s,vec3 h){float l=lum(c);return c+s*pow(1.-l,2.2)+h*pow(l,1.4);}
void main(){${A}c*=pow(2.,p_ex);c=clamp(c,0.,1.);vec3 a=c;float l=lum(c);int k=int(p_kind+.5);
if(k==0){a=sc(c,.75);a=sh3(a,vec3(-.055,.012,.06),vec3(.07,.015,-.07));a=mix(vec3(lum(a)),a,1.08);}
else if(k==1){a=mix(vec3(l),c,.45);a=sc(a,.6)*vec3(.9,.98,1.08);a=a*.9+vec3(.028,.034,.045);}
else if(k==2){a=sc(c,.8);a=sh3(a,vec3(.01,-.03,.09),vec3(.05,-.04,.06));a=mix(vec3(lum(a)),a,1.35)*.94;}
else if(k==3){vec3 g=vec3(l);a=mix(g,c,.5);a=mix(2.*a*g,1.-2.*(1.-a)*(1.-g),step(.5,g));a=sc(a,.25);}
else if(k==4){a=sc(c,.35);a=mix(vec3(lum(a)),a,1.28);a=pow(max(a,0.),vec3(.92));}
else if(k==5){float re=smoothstep(.12,.4,c.r-max(c.g,c.b));vec3 g=mix(vec3(l),c,.22)*vec3(.82,.95,1.14);a=sc(g,.95);a=mix(a,vec3(pow(c.r,.85)*1.15,c.g*.25,c.b*.25),re);}
else if(k==6){a=pow(c,vec3(1.02,1.05,1.12));a=sc(a,.7)*vec3(1.06,1.,.9)+vec3(.022,.014,.01);}
else if(k==7){a=sc(c,.65)*vec3(.95,1.02,1.05)+vec3(.012,.02,.028);a=mix(vec3(lum(a)),a,.85);}
else if(k==8){l=dot(c,vec3(.5,.4,.1));a=vec3(smoothstep(.04,.82,l))*vec3(1.,.995,.98);}
else if(k==9){a=mix(vec3(l),c,.7)*vec3(1.16,.98,.72);a=sc(a,.5)+vec3(.045,.02,.0);}
else if(k==10){a=mix(vec3(l),c,.5)*vec3(.42,.58,.95);a=sc(a*.85,.5);}
else if(k==11){a=sc(vec3(l),.9)*vec3(1.2,.1,.08);a+=pow(l,4.)*.5;}
else if(k==12){a=mix(vec3(l),c,.55);a=sc(a,.7);a=sh3(a,vec3(-.02,.03,.015),vec3(.0,.03,-.06));}
else{a=pow(c,vec3(1.35));a=sc(a,.6);}
c=mix(c,a,p_amount/100.);c=(c-.5)*(1.+p_con/100.)+.5;c=mix(vec3(lum(c)),c,1.+p_sat/100.);float r=p_roll/100.*.35+.001;vec3 q=max(c-(1.-r),0.);c=min(c,vec3(1.-r))+r*(1.-exp(-q/r));c=c*(1.-p_bl/400.)+p_bl/400.;${E}`);
D('master', C, 'Мастерская цвета', `temp|Температура|0|-100|100
tint|Оттенок|0|-100|100
ex|Экспозиция|0|-5|5
con|Контрастность|0|-100|100
hi|Светлые участки|0|-100|100
sh|Тени|0|-100|100
wh|Белые|0|-100|100
bk|Черные|0|-100|100
fade|Блеклая пленка|0|0|100
sharp|Увеличение резкости|0|0|200
vib|Красочность|0|-100|100
sat|Насыщенность|100|0|200
sc|Оттенок теней|#808080
hc|Оттенок светов|#808080
bal|Баланс оттенков|0|-100|100
va|Виньетка: величина|0|-5|5
vm|Виньетка: средняя точка|50|0|100
vr|Виньетка: округлость|0|-100|100
vf|Виньетка: растушевка|50|0|100`, `void main(){${A}if(p_sharp>0.){vec2 d=S/res*1.2;vec3 b=(un(texture(tex,uv+vec2(d.x,0.)))+un(texture(tex,uv-vec2(d.x,0.)))+un(texture(tex,uv+vec2(0.,d.y)))+un(texture(tex,uv-vec2(0.,d.y))))*.25;c+=(c-b)*p_sharp/60.;}
c*=pow(2.,p_ex)*(1.+vec3(p_temp,-p_tint*.6,-p_temp)*.0035);float l=lum(c);c+=(1.-smoothstep(0.,.55,l))*l*p_sh*.02+smoothstep(.4,1.,l)*p_hi*.0035+smoothstep(.65,1.,l)*p_wh*.003+pow(1.-clamp(l,0.,1.),5.)*p_bk*.0025;c=(c-.45)*(1.+p_con/100.*1.2)+.45;
l=lum(c);float s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,max(0.,p_sat/100.+p_vib/100.*(1.-clamp(s*1.4,0.,1.))));float m=smoothstep(0.,1.,clamp(l-p_bal/250.,0.,1.));c+=(p_sc-.502)*(1.-m)*.45+(p_hc-.502)*m*.45;c=mix(c,c*.78+.1,p_fade/100.);
vec2 q=abs(uv-.5)*2.;q.x*=mix(1.,asp(),max(p_vr,0.)/100.);float e=mix(2.,6.,max(-p_vr,0.)/100.);float v=pow(pow(q.x,e)+pow(q.y,e),1./e);v=smoothstep(p_vm/100.*1.1,p_vm/100.*1.1+.1+p_vf/100.*1.4,v);c*=pow(2.,p_va*v);${E}`);
D('shhi', C, 'Тени/света', `s|Тени|50|0|100\nh|Света|0|0|100\nr|Радиус|60|5|300\nk|Цветокоррекция|20|0|100`, null, { run(c) { const b = blur(c, c.tex, c.v.r * .5), r = c.R.pass('shhi', `uniform sampler2D t1;void main(){${A}float m=lum(un(texture(t1,uv)));float g=pow(2.,(1.-smoothstep(0.,.5,m))*p_s/55.-smoothstep(.5,1.,m)*p_h/70.);c*=g;float l=lum(c);c=mix(vec3(l),c,1.+p_k/100.*abs(g-1.));${E}`, c.tex, { ...c.u, t1: b }); c.R.free(b); return r; } });
D('clar', C, 'Четкость', `amount|Величина|60|-100|200\nr|Радиус|40|5|200\nsat|Подъем цвета|10|0|100`, null, { run(c) { const b = blur(c, c.tex, c.v.r * .5), r = c.R.pass('clar', `uniform sampler2D t1;void main(){${A}float l=lum(c),m=lum(un(texture(t1,uv)));float w=1.-pow(abs(l*2.-1.),3.);c+=(l-m)*w*p_amount/70.;l=lum(c);c=mix(vec3(l),c,1.+p_sat/100.);${E}`, c.tex, { ...c.u, t1: b }); c.R.free(b); return r; } });
D('chcol', C, 'Заменить цвет', `a|Из|#ff0000\nb|В|#0060ff\ntol|Допуск|25|1|100\nsoft|Мягкость|20|1|100\nl|Менять яркость|0|нет,да`, `void main(){${A}vec3 h=r2h(c),a=r2h(p_a),b=r2h(p_b);float d=abs(fract(h.x-a.x+.5)-.5)*2.;float m=(1.-smoothstep(p_tol/100.,p_tol/100.+p_soft/100.,d))*smoothstep(.08,.25,h.y);vec3 q=h;q.x=b.x;q.y=clamp(h.y*b.y/max(a.y,.05),0.,1.);if(p_l>.5)q.z=clamp(h.z*b.z/max(a.z,.05),0.,1.);c=mix(c,h2r(q),m);${E}`);
D('gmap', C, 'Карта градиента', `a|Тени|#05060f\nb|Темные тона|#3a1030\nc|Светлые тона|#e0603a\nd|Света|#ffe9c8\nph|Сдвиг фазы|0|-360|360\nop|Непрозрачность|100|0|100`, `void main(){${A}float l=fract(lum(c)*.999+p_ph/360.);vec3 g=l<.333?mix(p_a,p_b,l*3.):(l<.667?mix(p_b,p_c,l*3.-1.):mix(p_c,p_d,l*3.-2.));c=mix(c,g,p_op/100.);${E}`);
D('vibr', C, 'Вибрация', `v|Вибрация|30|-100|100\ns|Насыщенность|0|-100|100`, `void main(){${A}float l=lum(c),s=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,max(0.,1.+p_s/100.+p_v/100.*(1.-s)*1.4));${E}`);

// ---------- кино и свет ----------
const GLOWMIX = 'uniform sampler2D t1;void main(){vec4 t=texture(tex,uv);vec3 g=texture(t1,uv).rgb*p_amount/100.;vec3 x=1.-(1.-t.rgb)*exp(-g);x=mix(x,min(t.rgb+g,vec3(1.)),p_add/100.);float a=clamp(t.a+max(g.r,max(g.g,g.b))*(1.-t.a),0.,1.);x+=(h2(uv*res+fract(time)*61.)-.5)/255.;o=vec4(clamp(x,0.,max(a,t.a)),a);}';
D('dglow', CN, 'Глубокое свечение', `amount|Экспозиция|120|0|600
spread|Радиус|55|0|100
thr|Порог|55|0|100
soft|Сглаживание порога|30|1|100
c|Тонирование|#ffffff
add|Сложение|20|0|100
ca|Хроматическая аберрация|0|0|100`, null, { run(c) {
  const a = to(c, 'dg1', 'void main(){vec4 t=texture(tex,uv);float l=max(t.r,max(t.g,t.b));float k=smoothstep(p_thr/100.-p_soft/200.,p_thr/100.+p_soft/200.,l);o=vec4(t.rgb*k*p_c*1.6,t.a*k);}', c.tex, c.tex.w, c.tex.h, c.u); let b = bloom(c, a, c.v.spread);
  if (c.v.ca > 0) { const q = to(c, 'dgca', 'void main(){vec2 d=(uv-.5)*p_ca/100.*.12;o=vec4(texture(tex,uv-d).r,texture(tex,uv).g,texture(tex,uv+d).b,1.);}', b, b.w, b.h, c.u); c.R.free(b); b = q; }
  const r = c.R.pass('dg2', GLOWMIX, c.tex, { ...c.u, t1: b }); c.R.free(a, b); return r;
} });
D('halat', CN, 'Ореол пленки', `amount|Величина|80|0|300\nthr|Порог|70|0|100\nspread|Радиус|35|0|100\nc|Цвет|#ff3a14`, null, { run(c) { const a = to(c, 'ha1', 'void main(){vec4 t=texture(tex,uv);float l=lum(t.rgb);o=vec4(vec3(smoothstep(p_thr/100.-.08,p_thr/100.+.2,l)),1.);}', c.tex, c.tex.w, c.tex.h, c.u), b = bloom(c, a, c.v.spread, 4), r = c.R.pass('ha2', 'uniform sampler2D t1;void main(){vec4 t=texture(tex,uv);float l=lum(t.rgb),g=texture(t1,uv).r;g*=1.-smoothstep(.5,1.,l)*.85;vec3 s=p_c*g*p_amount/100.;o=vec4(1.-(1.-t.rgb)*(1.-clamp(s,0.,1.)),t.a);o.rgb=min(o.rgb,vec3(t.a));}', c.tex, { ...c.u, t1: b }); c.R.free(a, b); return r; } });
D('anam', CN, 'Анаморфные блики', `amount|Величина|120|0|500\nthr|Порог|78|0|100\nlen|Длина|60|5|100\nc|Цвет|#4a8cff\nv|Вертикально|0|нет,да`, null, { run(c) {
  const w = c.tex.w, h = c.tex.h, vt = c.v.v > .5, lw = vt ? w : w / 4, lh = vt ? h / 4 : h;
  let a = to(c, 'an1', 'void main(){vec4 t=vec4(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)t=max(t,texture(tex,uv+vec2(i,j)/res*.33));float l=max(t.r,max(t.g,t.b));o=vec4(vec3(smoothstep(p_thr/100.,p_thr/100.+.15,l)),1.);}', c.tex, lw, lh, c.u);
  for (let i = 0; i < 4; i++) { const q = .0022 * 3 ** i * c.v.len / 60, b = to(c, 'an2', 'uniform vec2 d;void main(){vec4 s=vec4(0.);float w=0.;for(int i=-6;i<=6;i++){float k=exp(-abs(float(i))*.22);s+=texture(tex,clamp(uv+d*float(i),0.,1.))*k;w+=k;}o=s/w*1.25;}', a, lw, lh, { ...c.u, d: vt ? [0, q] : [q, 0] }); c.R.free(a); a = b; }
  const r = c.R.pass('an3', 'uniform sampler2D t1;void main(){vec4 t=texture(tex,uv);float g=texture(t1,uv).r*p_amount/70.;vec3 s=p_c*g+vec3(g*g*.5);float a=clamp(t.a+max(s.r,max(s.g,s.b))*(1.-t.a),0.,1.);o=vec4(min(1.-(1.-t.rgb)*exp(-s),vec3(a)),a);}', c.tex, { ...c.u, t1: a }); c.R.free(a); return r;
} });
D('letter', CN, 'Кинополосы', `k|Формат кадра|2.39|1|4\nc|Цвет|#000000\nopen|Раскрытие %|0|0|100\nsoft|Мягкость|0|0|100`, `void main(){vec4 t=texture(tex,uv);float a=asp();vec2 h=a>p_k?vec2(p_k/a,1.):vec2(1.,a/p_k);h=mix(h,vec2(1.),p_open/100.);vec2 q=abs(uv-.5)*2.-h;float s=p_soft/400.+.0005;float m=smoothstep(-s,s,max(q.x,q.y))*step(min(h.x,h.y),.9999);o=mix(t,vec4(p_c,1.),m);}`);
D('fgrain', N, 'Зерно кинопленки', `amount|Интенсивность|35|0|200\nsize|Размер|1.6|0.5|8\nrough|Неровность|50|0|100\ncol|Цветное зерно|25|0|100`, `float gr(vec2 p){return (ns(p)+ns(p*1.9+7.)*.6-.8)*1.5;}void main(){${A}float f=floor(time*24.),l=lum(c);vec2 p=uv*res/S/p_size+vec2(h1(f),h1(f+9.))*311.;vec3 n=vec3(gr(p));n=mix(n,vec3(n.r,gr(p+31.),gr(p+67.)),p_col/100.);n*=mix(1.,.5+ns(p*.13),p_rough/100.);float w=mix(.35,1.,4.*l*(1.-l));c+=n*w*p_amount/330.;${E}`);
D('lens2', CN, 'Аберрация объектива', `amount|Величина|30|-200|200\ndist|Искажение|0|-100|100\nblur|Размытие по краям|20|0|100`, `void main(){vec2 d=(uv-.5);float r2=dot(d,d);vec2 q=.5+d*(1.+p_dist/100.*(r2-.25));vec4 s=vec4(0.);vec3 w=vec3(0.);for(int i=0;i<12;i++){float k=(float(i)+.5)/12.-.5;vec3 m=vec3(smoothstep(0.,-.5,k),1.-abs(k)*2.2,smoothstep(0.,.5,k));m=max(m,vec3(0.02));vec4 c=T(q+d*r2*k*(p_amount*.004)+d*r2*k*p_blur*.0025);s.rgb+=c.rgb*m;s.a+=c.a/12.;w+=m;}o=vec4(min(s.rgb/w,vec3(1.)),s.a);o.rgb=min(o.rgb,vec3(o.a));}`);
D('spotl', CN, 'Прожектор', `${XY(50, 55)}\nr|Радиус %|28|1|200\nk|Сжатие по вертикали %|60|10|200\nsoft|Мягкость|60|1|100\namb|Свет вокруг %|6|0|100\npow|Яркость %|130|0|400\nc|Цвет света|#fff1d6\nbeam|Луч|40|0|200\nsx|Источник X %|50|-100|200\nsy|Источник Y %|-15|-100|200`, `void main(){${A}vec2 q=vec2(asp(),1.),p=vec2(uv.x,1.-uv.y)*q,a=vec2(p_x,p_y)/100.*q,s=vec2(p_sx,p_sy)/100.*q;float R=p_r/100.*max(q.x,.6);vec2 d=(p-a)/vec2(R,R*p_k/100.);float m=1.-smoothstep(1.-p_soft/100.,1.,length(d));vec3 L=p_c*m*p_pow/100.+p_amb/100.;c*=L;vec2 v=a-s;float u=clamp(dot(p-s,v)/dot(v,v),0.,1.),w=length(p-s-v*u)/max(R*u,.002);float b=(1.-smoothstep(.15,1.,w))*(1.-u*.7)*smoothstep(0.,.04,u)*(.65+.7*fbm(p*3.+vec2(time*.08,-time*.05)));vec3 g=p_c*b*p_beam/260.;c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(g,0.,1.));float al=max(t.a,lum(g));o=vec4(clamp(c,0.,1.)*al,al);}`);
D('rim', CN, 'Контровой свет', `c|Цвет|#ff3a2a\nw|Ширина|14|1|150\namount|Величина|130|0|500\nang|Направление|-60|-360|360\nall|Со всех сторон %|20|0|100`, `void main(){${A}float a=radians(p_ang);vec2 d=vec2(cos(a),-sin(a));float s=0.,n=0.;for(int i=0;i<20;i++){float g=float(i)*2.39996,r=sqrt((float(i)+.5)/20.);vec2 v=vec2(cos(g),sin(g))*r;float k=mix(max(dot(v,d),0.),1.,p_all/100.);s+=(1.-T(uv+v*p_w*S/res).a)*k;n+=k;}s=s/max(n,.01);s=smoothstep(.05,.9,s)*p_amount/100.;c=1.-(1.-c)*(1.-clamp(p_c*s*(.5+lum(c)),0.,1.));c+=p_c*s*s*.25;${E}`);
D('saber', CN, 'Энергия по контуру', `c|Цвет свечения|#ff2a3c
core|Цвет ядра|#ffffff
kind|Где|0|по контуру,вся фигура
w|Толщина ядра|3|0.5|40
amount|Интенсивность свечения|160|0|800
spread|Радиус свечения|50|0|100
tur|Искажение|12|0|200
size|Масштаб искажения|60|5|400
spd|Скорость|100|0|500
flick|Мерцание|15|0|100
vol|Неровность яркости|35|0|100
keep|Исходник|0|скрыть,показать`, null, { run(c) {
  const a = to(c, 'sb1', 'void main(){vec2 p=uv*res/S/p_size;float t=time*p_spd/60.;vec2 d=vec2(fbm(p+vec2(t,-t*.7)),fbm(p+vec2(-t*.8,t)+19.))-.48;vec2 q=uv+d*p_tur*2.*S/res;float mx=0.,mn=1.;for(int i=0;i<16;i++){float g=float(i)*.3927;float x=T(q+vec2(cos(g),sin(g))*p_w*.5*S/res).a;mx=max(mx,x);mn=min(mn,x);}float k=p_kind<.5?mx-mn:T(q).a;float v=mix(1.,.35+1.3*smoothstep(.2,.8,fbm(p*.6+t*.6)),p_vol/100.)*(1.-p_flick/100.*h1(floor(time*28.)));o=vec4(vec3(k*v),k);}', c.tex, c.tex.w, c.tex.h, c.u), b = bloom(c, a, c.v.spread);
  const r = c.R.pass('sb2', 'uniform sampler2D t1,t2;void main(){vec4 t=p_keep>.5?texture(tex,uv):vec4(0.);float k=texture(t1,uv).r,g=texture(t2,uv).r*p_amount/45.;vec3 s=p_c*g+p_c*k*.6;vec3 x=1.-(1.-t.rgb)*exp(-s*1.3);x=mix(x,p_core,clamp(k*k*1.05,0.,1.));x+=(h2(uv*res+fract(time)*61.)-.5)/255.;float a=clamp(max(t.a,max(x.r,max(x.g,x.b))),0.,1.);o=vec4(clamp(x,0.,a),a);}', c.tex, { ...c.u, t1: a, t2: b }); c.R.free(a, b); return r;
} });
D('chrome', ST, 'Хром и стекло', `kind|Материал|0|хром,жидкий металл,радужное стекло,черный глянец,красный металл
r|Скругление|14|1|150
ref|Искривление отражений|100|0|400
spd|Движение отражений|30|0|300
con|Контрастность|110|0|300
edge|Светлый край|50|0|200
op|Непрозрачность стекла|35|0|100`, null, { run(c) { const b = blur(c, c.tex, c.v.r), d = blur(c, c.tex, c.v.r * .3), r = c.R.pass('chrome', `uniform sampler2D t1,t2;float H(vec2 u){return texture(t1,u).a*.65+texture(t2,u).a*.35;}void main(){vec4 t=texture(tex,uv);if(t.a<.002){o=vec4(0.);return;}vec2 e=1.5*S/res;vec2 g=vec2(H(uv+vec2(e.x,0.))-H(uv-vec2(e.x,0.)),H(uv+vec2(0.,e.y))-H(uv-vec2(0.,e.y)))*p_r*.9;vec3 n=normalize(vec3(-g*2.2,1.));float T1=time*p_spd/100.;vec2 q=n.xy*p_ref/100.+(uv-.5)*vec2(asp(),1.)*.5;float y=q.y+.22*(fbm(q*1.8+vec2(T1*.25,0.))-.5)+sin(T1*.5)*.1;if(p_kind>.5&&p_kind<1.5){y=sin(y*7.+fbm(q*3.+T1*.2)*5.)*.45;}
float sky=smoothstep(.02,.75,y),gr=smoothstep(-.02,-.6,y),hor=exp(-abs(y+.02)*26.);float v=.1+sky*.85+gr*.42-.1*hor;v+=.85*exp(-pow(abs((y-.34)*9.),2.));v=(v-.45)*p_con/100.+.45;vec3 c=vec3(v)*mix(vec3(.86,.93,1.06),vec3(1.05,1.,.93),sky);float fr=pow(1.-n.z,1.5);
if(p_kind>1.5&&p_kind<2.5){vec3 ir=.5+.5*cos(6.283*(fr*1.6+y*.8+T1*.08)+vec3(0.,2.1,4.2));c=mix(vec3(.04,.05,.09),ir,clamp(fr*1.5+.12,0.,1.))+pow(max(v,0.),5.)*.55;}else if(p_kind>2.5&&p_kind<3.5)c=vec3(pow(max(v,0.),4.)*.9)+.015;else if(p_kind>3.5)c=vec3(1.,.07,.06)*pow(max(v,0.),1.35)*1.15+pow(max(v,0.),7.)*.6;
float ed=1.-smoothstep(0.,.7,texture(t2,uv).a*1.6-.75);c+=ed*p_edge/130.;float a=t.a;if(p_kind>1.5&&p_kind<2.5)a*=clamp(p_op/100.+fr*1.4+ed*.6,0.,1.);o=vec4(clamp(c,0.,1.)*a,a);}`, c.tex, { ...c.u, t1: b, t2: d }); c.R.free(b, d); return r; } });
D('eyes', CN, 'Свечение глаз', `lx|Левый глаз X %|40|-50|150\nly|Левый глаз Y %|45|-50|150\nrx|Правый глаз X %|60|-50|150\nry|Правый глаз Y %|45|-50|150\nr|Радиус радужки|24|1|600\nopen|Открытость глаз %|100|0|100\namount|Величина|100|0|300\nc|Цвет|#ff1408\nhot|Цвет в центре|#ffb060\nglow|Сияние|60|0|300\npup|Зрачок %|38|0|90\none|Сколько глаз|1|один,два`, `vec4 ey(vec2 e,vec3 c){vec2 p=(uv-vec2(e.x/100.,1.-e.y/100.))*res/S/p_r;float d=length(p),a=atan(p.y,p.x),op=p_open/100.;float lid=smoothstep(op*1.25,op*1.25-.25,abs(p.y));float m=smoothstep(1.06,.9,d)*lid;float f=.62+.6*fbm(vec2(a*7.,d*2.2))*smoothstep(p_pup/100.*.8,1.,d+.25);float rg=smoothstep(1.,.75,d)*smoothstep(p_pup/100.*.75,p_pup/100.+.12,d);vec3 k=mix(p_hot,p_c,smoothstep(p_pup/100.,.85,d))*f*rg;float l=lum(c);vec3 q=mix(c*.35,k*(.75+l*.9),rg)+pow(l,3.)*.8;float g=exp(-d*1.15)*.75*op+exp(-d*.38)*.16*op;g+=exp(-abs(p.y)*7.-abs(p.x)*.32)*.16*op;return vec4(q*m+p_c*g*p_glow/100.,m);}
void main(){${A}float k=p_amount/100.;vec4 a=ey(vec2(p_lx,p_ly),c);vec4 b=p_one>.5?ey(vec2(p_rx,p_ry),c):vec4(0.);float m=clamp(max(a.a,b.a)*min(k,1.),0.,1.);vec3 ga=a.rgb+b.rgb;c=mix(c,vec3(0.),m);c=1.-(1.-c)*exp(-max(ga,0.)*k*1.25);${E}`);

// ---------- оптика, движение, искажения ----------
D('camx', X, 'Движение кадра', `x|Сдвиг X %|0|-1000|1000
y|Сдвиг Y %|0|-1000|1000
s|Масштаб %|100|1|2000
r|Поворот|0|-3600|3600
mx|Размытие по X %|0|-400|400
my|Размытие по Y %|0|-400|400
ms|Размытие масштаба %|0|-400|400
mr|Размытие поворота|0|-360|360
cx|Центр X %|50|-100|200
cy|Центр Y %|50|-100|200
mir|Края|1|прозрачные,зеркальные
ca|Цветные края %|0|0|100`, `void main(){vec2 Q=vec2(asp(),1.),e=vec2(p_cx/100.,1.-p_cy/100.);vec4 s=vec4(0.);vec3 w=vec3(0.);float j=h2(uv*res)-.5;bool mv=abs(p_mx)+abs(p_my)+abs(p_ms)+abs(p_mr)>.01;int n=mv?26:1;for(int i=0;i<n;i++){float k=mv?(float(i)+.5+j)/float(n)-.5:0.;vec2 d=vec2(p_x+p_mx*k,-(p_y+p_my*k))/100.;float z=max(.01,(p_s+p_ms*k)/100.);vec2 q=rot((uv-e-d)*Q,radians(p_r+p_mr*k))/z/Q+e;vec4 c;if(p_mir>.5){q=mod(q,2.);q=mix(q,2.-q,step(1.,q));c=texture(tex,q);}else c=T(q);vec3 m=mix(vec3(1.),vec3(smoothstep(.15,-.5,k),1.-abs(k)*1.9,smoothstep(-.15,.5,k))+.02,mv?p_ca/100.:0.);s+=vec4(c.rgb*m,c.a);w+=m;}o=vec4(s.rgb/w,s.a/float(n));o.rgb=min(o.rgb,vec3(o.a));}`);
D('smear', X, 'Смаз', `amount|Величина|50|0|300\nang|Направление|0|-360|360\nsize|Размер полос|30|2|300\nca|Цветные края|60|0|200\nev|Развитие|0|-3600|3600`, `void main(){float a=radians(p_ang);vec2 Q=vec2(asp(),1.),d=vec2(cos(a),-sin(a)),v=vec2(-d.y,d.x);float y=dot((uv-.5)*Q,v)*res.y/S/p_size;float n=ns(vec2(y,p_ev/40.))*.65+ns(vec2(y*3.1,p_ev/40.+5.))*.35;float L=p_amount/100.*(.25+pow(n,2.)*1.6);vec3 c=vec3(0.),w=vec3(0.);float al=0.;for(int i=0;i<22;i++){float k=float(i)/21.;vec2 q=uv-d/Q*L*k*.55;q=mod(q,2.);q=mix(q,2.-q,step(1.,q));vec4 t=texture(tex,q);float g=1.-k*.75;vec3 m=mix(vec3(1.),vec3(smoothstep(1.,.0,k),1.-abs(k-.5)*1.6,smoothstep(0.,1.,k))+.05,min(p_ca/100.,1.))*g;c+=t.rgb*m;w+=m;al+=t.a;}o=vec4(c/w,al/22.);o.rgb=min(o.rgb,vec3(o.a));}`);
D('warpz', X, 'Линза', `amount|Величина|50|-300|300\n${XY(50, 50)}\nca|Цветные края|40|0|200`, `void main(){vec2 Q=vec2(asp(),1.),c=vec2(p_x/100.,1.-p_y/100.),d=uv-c;float r=length(d*Q);vec4 s=vec4(0.);for(int i=0;i<3;i++){float k=p_amount/100.*(1.+(float(i)-1.)*p_ca/400.);float z=k>0.?1./(1.+k*3.*exp(-r*r*3.)):1.+abs(k)*r*r*3.;vec2 q=c+d*z;q=mod(q,2.);q=mix(q,2.-q,step(1.,q));vec4 t=texture(tex,q);s[i]=t[i];s.a=max(s.a,t.a);}o=s;}`);
D('shock', X, 'Ударная волна', `${XY(50, 50)}\np|Радиус %|40|0|200\nw|Ширина|18|1|100\namount|Величина|50|-300|300\nl|Свечение фронта|30|0|200`, `void main(){vec2 Q=vec2(asp(),1.),c=vec2(p_x/100.,1.-p_y/100.),d=(uv-c)*Q;float r=length(d),R=p_p/100.*1.2,W=p_w/100.*.5;float k=exp(-pow(abs((r-R)/W),2.));vec2 n=d/max(r,1e-4)/Q;float z=k*(r<R?1.:.6)*p_amount/100.*.12;vec4 t;t.r=T(uv-n*z*1.15).r;vec4 g=T(uv-n*z);t.g=g.g;t.a=g.a;t.b=T(uv-n*z*.85).b;t.rgb+=pow(k,3.)*p_l/300.*t.a;o=vec4(min(t.rgb,vec3(t.a)),t.a);}`);
D('lblur', B, 'Размытие объектива камеры', `r|Радиус размытия|18|0|150\nhl|Яркость бликов|60|0|300\nn|Лепестки диафрагмы|0|круг,5,6,8\nrot|Поворот диафрагмы|0|-360|360`, `float ap(float a){if(p_n<.5)return 1.;float n=p_n<1.5?5.:(p_n<2.5?6.:8.),s=6.28318/n;return cos(s*.5)/cos(mod(a+radians(p_rot),s)-s*.5);}void main(){vec4 s=vec4(0.);float w=0.;float j=h2(uv*res)*.6;for(int i=0;i<90;i++){float a=float(i)*2.39996+j,r=sqrt((float(i)+.5)/90.);vec2 q=uv+vec2(cos(a),sin(a))*r*ap(a)*p_r*S/res;vec4 c=texture(tex,clamp(q,0.,1.));float l=max(c.r,max(c.g,c.b));float k=1.+pow(l,6.)*p_hl/12.;s+=c*k;w+=k;}o=s/w;}`);
D('rainglass', I, 'Капли на стекле', `amount|Количество|70|0|100\nsize|Размер|60|15|300\nspd|Скорость|60|0|300\nref|Преломление|60|0|200\nblur|Запотевание|40|0|100`, null, { run(c) { const b = blur(c, c.tex, c.v.blur * .35 + .01), r = c.R.pass('rglass', `uniform sampler2D t1;vec3 dr(vec2 u,float t){vec2 a=vec2(6.,1.),g=a*2.,id=floor(u*g);u.y+=t*.75;float cs=h1(id.x*3.7);u.y+=cs;id=floor(u*g);vec3 n=vec3(h2(id+1.7),h2(id+31.),h2(id+77.));vec2 st=fract(u*g)-vec2(.5,0.);float x=n.x-.5,y=u.y*20.,wg=sin(y+sin(y));x+=wg*(.5-abs(x))*(n.z-.5);x*=.7;float ti=fract(t+n.z);y=(smoothstep(0.,.85,ti)*smoothstep(1.,.85,ti)-.5)*.9+.5;vec2 p=vec2(x,y);float d=length((st-p)*a.yx);float m=smoothstep(.4,.0,d);float r=sqrt(smoothstep(1.,y,st.y)),cd=abs(st.x-x);float tr=smoothstep(.23*r,.15*r*r,cd)*smoothstep(-.02,.02,st.y-y);float y2=u.y*10.+st.y;y2=fract(y2)+(st.y-.5);float dd=length(st-vec2(x,y2));float dp=smoothstep(.3,.0,dd);return vec3(m+dp*r*smoothstep(-.02,.02,st.y-y),tr,step(n.x*.999,p_amount/100.));}
float sd(vec2 u,float t){u*=40.;vec2 id=floor(u);u=fract(u)-.5;vec3 n=vec3(h2(id),h2(id+9.),h2(id+23.));vec2 p=(n.xy-.5)*.7;float f=fract(t*.15+n.z);return smoothstep(.3,0.,length(u-p))*fract(n.z*10.)*smoothstep(0.,.025,f)*smoothstep(1.,.1,f);}
vec2 H(vec2 u,float t){float k=p_amount/100.;vec3 a=dr(u,t),b=dr(u*1.85+3.3,t);float s=sd(u,t)*k;float c=s+a.x*a.z+b.x*b.z*.6;return vec2(smoothstep(.3,1.,c),max(a.y*a.z,b.y*b.z*.6));}
void main(){vec2 u=vec2(uv.x*asp(),uv.y)*(res.y/S/1000.)*(60./p_size);float t=time*p_spd/300.+4.;vec2 c=H(u,t),e=vec2(.0012,0.);vec2 n=vec2(H(u+e.xy,t).x-c.x,H(u+e.yx,t).x-c.x);vec2 q=clamp(uv-n*p_ref/100.*1.1,0.,1.);float cl=clamp(c.x*1.4+c.y,0.,1.);o=mix(texture(t1,q),texture(tex,q),cl);o.rgb=min(o.rgb*(1.+c.x*.12-smoothstep(.1,.9,length(n))*.25),vec3(o.a));}`, c.tex, { ...c.u, t1: b }); c.R.free(b); return r; } });
D('magn', X, 'Увеличение', `${XY(50, 50)}\ns|Увеличение %|200|10|1000\nr|Размер|150|5|2000\nsoft|Растушевка|4|0|300\nkind|Форма|0|круг,квадрат`, `void main(){vec2 c=vec2(p_x/100.,1.-p_y/100.),d=(uv-c)*res/S;float l=p_kind<.5?length(d):max(abs(d.x),abs(d.y));float m=1.-smoothstep(p_r-p_soft-1.,p_r+.5,l);o=mix(texture(tex,uv),T(c+(uv-c)*100./p_s),m);}`);
D('b3d', PS, 'Основной 3D', `ry|Поворот|0|-3600|3600\nrx|Наклон|0|-3600|3600\nz|Расстояние до изображения|0|-90|900\nsp|Отражающий блик|0|нет,да`, `void main(){vec2 Q=vec2(asp(),1.),p=(uv-.5)*Q*2.;float a=radians(p_ry),b=radians(p_rx),D=3.2*(1.+p_z/100.);vec3 ro=vec3(0.,0.,D),ray=vec3(p,-3.2);vec3 n=vec3(sin(a)*cos(b),sin(b),cos(a)*cos(b)),X1=vec3(cos(a),0.,-sin(a)),Y=cross(n,X1);float k=dot(ray,n);if(abs(k)<1e-4){o=vec4(0.);return;}float t=-dot(ro,n)/k;vec3 h=ro+ray*t;vec2 q=vec2(dot(h,X1),dot(h,Y))/Q*.5+.5;o=t>0.?T(q):vec4(0.);if(p_sp>.5)o.rgb=min(o.rgb+pow(max(abs(dot(normalize(reflect(normalize(ray),n)),normalize(vec3(-.3,.5,1.)))),0.),30.)*.7*o.a,vec3(o.a));}`);
D('bend', X, 'Изгиб', `amount|Изгиб|30|-200|200\nang|Направление|0|-360|360\nst|Начало %|0|-100|100`, `void main(){vec2 Q=vec2(asp(),1.),p=rot((uv-.5)*Q,radians(p_ang));float y=max(p.y+.5-p_st/100.,0.);p.x-=p_amount/100.*y*y;o=T(rot(p,-radians(p_ang))/Q+.5);}`);
D('pturn', TR, 'Перелистывание страницы', `p|Завершение перехода|40|0|100\nang|Направление|-35|-360|360\nr|Радиус сгиба|16|2|60\nback|Цвет изнанки|#c9c9c9`, `void main(){vec2 Q=vec2(asp(),1.),d=vec2(cos(radians(p_ang)),-sin(radians(p_ang)));vec2 p=(uv-.5)*Q;float L=length(Q)*.5,R=p_r/200.,f=mix(L+R,-L-R*3.2,p_p/100.),s=dot(p,d)-f;vec4 c=vec4(0.);if(s<0.){c=T(uv);c.rgb*=1.-.5*exp(s*9.);}if(s<R){if(s>0.){float a=asin(clamp(s/R,0.,1.));vec4 fr=T((p+d*(R*a-s))/Q+.5);fr.rgb*=1.-.5*a/1.57;c=fr;}float a2=3.14159-asin(clamp(max(s,0.)/R,0.,1.));float ar=s>0.?R*a2:R*3.14159-s;vec4 bk=T((p+d*(ar-s))/Q+.5);if(bk.a>.01&&ar<2.4*L){float lt=s>0.?.6+.35*(s/R):.95;bk.rgb=mix(p_back*bk.a,bk.rgb,.18)*lt;c=mix(c,bk,bk.a);}}o=c;}`);
D('gwipe', TR, 'Градиентное вытеснение', `p|Завершение перехода|50|0|100\nsoft|Мягкость перехода|15|0|100\ninv|Обратить градиент|0|нет,да\nkind|Градиент|0|яркость слоя,облака,полосы,круг`, `void main(){vec4 t=texture(tex,uv);float l=p_kind<.5?lum(un(t)):(p_kind<1.5?smoothstep(.2,.8,fbm(uv*vec2(asp(),1.)*4.)):(p_kind<2.5?fract(uv.x*9.)*.35+uv.y*.65:length((uv-.5)*vec2(asp(),1.))/length(vec2(asp(),1.)*.5)));if(p_inv>.5)l=1.-l;float s=p_soft/100.+.002;o=t*smoothstep(p_p/100.*(1.+s)-s,p_p/100.*(1.+s),l);}`);
D('hole', TR, 'Круглое отверстие', `${XY(50, 50)}\nr|Радиус %|30|0|300\nk|Сжатие по вертикали %|100|5|300\nsoft|Растушевка|4|0|100\ninv|Инвертировать|0|нет,да\nrim|Обод|0|0|200\nc|Цвет обода|#ff3a1a`, `void main(){vec4 t=texture(tex,uv);vec2 d=(uv-vec2(p_x/100.,1.-p_y/100.))*vec2(asp(),1.);d.y*=100./p_k;float l=length(d),R=p_r/100.,s=p_soft/100.*R*.6+.002;float m=1.-smoothstep(R-s,R+s*.1,l);if(p_inv>.5)m=1.-m;o=t*m;float g=exp(-abs(l-R)*28./max(R,.15))*p_rim/100.*step(.001,R);o=vec4(min(o.rgb+p_c*g,vec3(1.)),clamp(o.a+g,0.,1.));}`);
D('dip', TR, 'Пересвет', `amount|Величина|50|0|100\nc|Цвет|#ffffff\nhot|Выжигание|100|0|300`, `void main(){${A}float k=p_amount/100.;c*=1.+k*k*p_hot/100.*6.*step(.35,lum(p_c));c=mix(c,p_c,smoothstep(.25,1.,k));${E}`);
D('lkburn', TR, 'Засветка с выжиганием', `amount|Величина|50|0|100\na|Цвет 1|#ff7a1e\nb|Цвет 2|#ff2438\nev|Развитие|0|-3600|3600`, `void main(){${A}float k=p_amount/100.,n=fbm(uv*vec2(asp(),1.)*1.6+vec2(p_ev/70.,k*1.5)),m=fbm(uv*3.+9.-p_ev/90.);float s=smoothstep(1.15-k*1.35,1.5-k*1.1,n+abs(uv.x-.5)*.5+.35);c*=1.+k*2.5;c=1.-(1.-clamp(c,0.,1.))*exp(-mix(p_b,p_a,m)*s*4.);c+=s*s*k*.8;${E}`);
D('liq', X, 'Жидкое смещение', `amount|Величина|50|0|300\nsize|Масштаб|220|10|1500\nev|Развитие|0|-3600|3600\nca|Цветные края|30|0|200`, `void main(){vec2 p=uv*res/S/p_size;float z=p_ev/60.;vec2 q=vec2(fbm(p+z),fbm(p+vec2(5.2,1.3)-z));vec2 d=vec2(fbm(p+q*2.2+z),fbm(p+q*2.2+vec2(8.3,2.8)))-.48;d*=p_amount/100.*.9;vec4 s=vec4(0.);for(int i=0;i<3;i++){vec2 u=uv+d*(1.+(float(i)-1.)*p_ca/500.);u=mod(u,2.);u=mix(u,2.-u,step(1.,u));vec4 t=texture(tex,u);s[i]=t[i];s.a=max(s.a,t.a);}o=s;}`);

// ---------- по другому слою ----------
const lay = (c, f) => { const m = c.lt?.(c.v.lay); if (!m) return c.tex; const r = f(m); c.R.free(m); return r; };
D('dmap', X, 'Карта смещения', `lay|Слой карты смещения|@\nx|Максимальное горизонтальное смещение|40|-2000|2000\ny|Максимальное вертикальное смещение|40|-2000|2000\nkind|Использовать|0|яркость,красный и зеленый`, null, { run: c => lay(c, m => c.R.pass('dmap', 'uniform sampler2D t1;void main(){vec4 m=texture(t1,uv);vec3 q=mix(vec3(.5),un(m),m.a);vec2 d=p_kind<.5?vec2(lum(q)-.5):q.rg-.5;o=T(uv-d*2.*vec2(p_x,-p_y)*S/res);}', c.tex, { ...c.u, t1: m })) });
D('setm', K, 'Задать подложку', `lay|Взять подложку из слоя|@\nkind|Использовать для подложки|0|альфа-канал,яркость\ninv|Инвертировать подложку|0|нет,да`, null, { run: c => lay(c, m => c.R.pass('setm', 'uniform sampler2D t1;void main(){vec4 m=texture(t1,uv);float a=p_kind<.5?m.a:lum(m.rgb);if(p_inv>.5)a=1.-a;o=texture(tex,uv)*a;}', c.tex, { ...c.u, t1: m })) });
D('cblur', B, 'Составное размытие', `lay|Слой размытия|@\nr|Максимальное размытие|30|0|200\ninv|Инвертировать размытие|0|нет,да`, null, { run: c => lay(c, m => c.R.pass('cblur', 'uniform sampler2D t1;void main(){float k=lum(texture(t1,uv).rgb);if(p_inv>.5)k=1.-k;vec4 s=vec4(0.);for(int i=0;i<64;i++){float a=float(i)*2.39996,r=sqrt((float(i)+.5)/64.);s+=texture(tex,clamp(uv+vec2(cos(a),sin(a))*r*p_r*k*S/res,0.,1.));}o=s/64.;}', c.tex, { ...c.u, t1: m })) });
D('calc', K, 'Вычисления', `lay|Второй слой|@\nop|Операция|0|сложение,умножение,экран,вычитание,разница,максимум,минимум\nk|Прозрачность второго слоя|100|0|100`, null, { run: c => lay(c, m => c.R.pass('calc', 'uniform sampler2D t1;void main(){vec4 a=texture(tex,uv),b=texture(t1,uv)*p_k/100.;int k=int(p_op+.5);vec3 r=k==0?a.rgb+b.rgb:(k==1?a.rgb*mix(vec3(1.),un(b),b.a):(k==2?a.rgb+b.rgb-a.rgb*b.rgb:(k==3?a.rgb-b.rgb:(k==4?abs(a.rgb-b.rgb):(k==5?max(a.rgb,b.rgb):min(a.rgb,b.rgb))))));float al=max(a.a,k==1||k==6?0.:b.a);o=vec4(clamp(r,0.,al),al);}', c.tex, { ...c.u, t1: m })) });

// ================= генераторы =================
const V = (id, cat, name, params, glsl, o = {}) => { VFX[id] = { id, name, glsl, ...o }; VFXPARAMS[id] = parseParams(`w|Ширина|${o.w || 1080}|10|4000\nh|Высота|${o.h || 1080}|10|4000\nspd|Скорость %|100|0|400\namount|Величина %|100|0|300\n` + params); genFx(id, cat, name); };
const FIN = 'o=vec4(min(c,vec3(1.)),clamp(a,0.,1.));o.rgb=min(o.rgb,vec3(o.a));', LIT = 'float a=clamp(max(c.r,max(c.g,c.b)),0.,1.);' + FIN;
V('embers', I, 'Угли в воздухе', `c|Цвет|#ff6a1c\nc2|Цвет ядра|#ffd9a0\nden|Количество %|60|5|100\nsize|Размер %|100|20|400\nwind|Ветер|25|-200|200\ndof|Глубина резкости|60|0|100`, `void main(){vec3 c=vec3(0.);for(int L=0;L<6;L++){float f=float(L),z=2.6+f*1.7;vec2 p=vec2(uv.x*asp(),uv.y)*z;float sp=.55+f*.09;p.y-=time*sp;p.x-=time*p_wind/100.*(.5+f*.1);p+=vec2(ns(p*.8+time*.35+f*9.),ns(p*.8-time*.3+f*17.))*1.1;vec2 g=floor(p);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 n=g+vec2(x,y);float h=h2(n+f*31.);if(h>p_den/100.)continue;vec2 q=n+vec2(h2(n+f*7.+3.),h2(n+f*13.+5.));vec2 d=p-q;d=rot(d,.4+h*1.2);d.y*=.38+h2(n+2.)*.4;float B=f<1.5?p_dof/100.:(f>4.5?p_dof/170.:.06);float r=(.012+.028*h2(n+8.))*p_size/100.*(1.+B*4.);float l=length(d);float k=mix(exp(-l*l/(r*r)*2.2),smoothstep(r,r*.7,l)*.32,B);float fl=.45+.55*sin(time*(3.+h*9.)+h*40.);c+=mix(p_c,p_c2,k*(1.-B))*k*fl*1.7+p_c*exp(-l/(r*3.2))*.09*fl*(1.-B*.6);}}c*=p_amount/100.*smoothstep(1.15,.35,uv.y);${LIT}}`, { blend: 2, full: 1 });
V('motes', I, 'Пыль в луче света', `c|Цвет|#ffe8c4\nden|Количество %|60|5|100\nang|Угол луча|-28|-90|90\nray|Видимость луча|60|0|200`, `void main(){vec2 u=vec2(uv.x*asp(),uv.y);vec2 b=rot(u-vec2(asp()*.5,.5),radians(p_ang));float sh=smoothstep(.42,.0,abs(b.x+.05*sin(b.y*2.)))*(.6+.6*fbm(vec2(b.x*7.,time*.05)));vec3 c=p_c*sh*.16*p_ray/100.*(.7+.6*fbm(b*2.5+time*.06));for(int L=0;L<5;L++){float f=float(L),z=3.5+f*2.6;vec2 p=u*z+vec2(sin(time*.11+f)*.6,time*(.05+.02*f));p+=vec2(ns(p*.5+time*.12),ns(p*.5+7.-time*.1))*1.2;vec2 g=floor(p),q=fract(p);float h=h2(g+f*19.);if(h>p_den/100.)continue;float r=f<1.5?.11+.1*h2(g+4.):.018+.02*h2(g+4.);vec2 e=vec2(.3+.4*h2(g+1.),.3+.4*h2(g+2.));float l=length(q-e);float k=f<1.5?smoothstep(r,r*.75,l)*.1:exp(-l*l/(r*r)*2.)*.8;c+=p_c*k*(.25+sh)*(.5+.5*sin(time*.7+h*30.));}c*=p_amount/100.;${LIT}}`, { blend: 2, full: 1 });
V('vsmoke', I, 'Объемный дым', `c|Цвет дыма|#8f99a8\nl|Цвет света|#ffffff\ndens|Плотность|55|0|100\nsize|Масштаб|100|20|500\nlx|Свет X %|20|-50|150\nly|Свет Y %|10|-50|150\nflo|Гуще снизу|60|0|100`, `float D(vec2 p,float t){vec2 q=vec2(fbm(p+vec2(0.,-t*.35)),fbm(p+vec2(5.2,1.3)+t*.12));vec2 r=vec2(fbm(p+2.4*q+vec2(1.7,9.2)+t*.15),fbm(p+2.4*q+vec2(8.3,2.8)-t*.1));return fbm(p+2.2*r);}void main(){vec2 Q=vec2(asp(),1.),p=uv*Q*2.2*100./p_size;float t=time*.55;float d=D(p,t);vec2 L=normalize((vec2(p_lx/100.,1.-p_ly/100.)-uv)*Q+1e-4);float e=D(p+L*.16,t);float sh=clamp((d-e)*3.2+.45,0.,1.);float th=.72-p_dens/100.*.5+(uv.y-.35)*p_flo/100.*.55;float a=smoothstep(th,th+.34,d)*p_amount/100.;a=clamp(a,0.,1.);float w=exp(-length((vec2(p_lx/100.,1.-p_ly/100.)-uv)*Q)*1.1);vec3 c=p_c*(.16+sh*.75)+p_l*pow(sh,2.5)*w*.9;c*=a;${FIN}}`, { full: 1 });
V('volume', G, 'Объемные лучи', `c|Цвет|#bcd2ff\nqx|Источник X %|70|-50|150\nqy|Источник Y %|-10|-50|150\nn|Частота лучей|9|1|40\nlen|Длина %|90|10|300`, `void main(){vec2 Q=vec2(asp(),1.),s=vec2(p_qx/100.,1.-p_qy/100.),d=(uv-s)*Q;float an=atan(d.y,d.x),r=length(d);float k=fbm(vec2(an*p_n,time*.12))*.6+fbm(vec2(an*p_n*2.7+4.,-time*.16))*.4;k=smoothstep(.34,.78,k);float f=exp(-r/(p_len/100.)*1.5);vec3 c=p_c*(k*f*.95+exp(-r*5.)*.7+f*.1)*(.75+.5*fbm(uv*Q*3.+time*.07))*p_amount/100.;c+=(h2(uv*res)-.5)/255.;${LIT}}`, { blend: 2, full: 1 });
V('studio', G, 'Темная студия', `c|Цвет света|#5f7896\nfl|Цвет пола|#12161c\nhz|Линия пола %|62|20|95\nqx|Свет X %|50|-20|120\nr|Размер пятна|60|10|200\nwet|Мокрый пол|60|0|100`, `void main(){vec2 p=vec2(uv.x,1.-uv.y);float H=p_hz/100.;vec2 Q=vec2(asp(),1.);float R=p_r/100.*.9;vec2 d=(p-vec2(p_qx/100.,H-.16))*Q;float g=exp(-dot(d,d)/(R*R)*2.2);vec3 c=p_c*g*.62;if(p.y>H){float y=p.y-H,n=fbm(vec2(p.x*Q.x*9./(y*3.+.25),1./(y+.12)*3.))-.5;vec2 e=(vec2(p.x+n*.05*p_wet/100.,H-.16-y*1.25+.04)-vec2(p_qx/100.,H-.16))*Q;float m=exp(-dot(e,e)/(R*R)*1.6);float sp=exp(-pow(abs(d.x/R),2.)*1.4)*exp(-y*3.6);c=p_fl*(.12+sp*1.1)+p_c*m*(.2+.5*p_wet/100.)*(1.+n*1.4*p_wet/100.)*exp(-y*1.6);}c*=p_amount/100.;c*=1.-smoothstep(.35,1.05,length((uv-.5)*vec2(1.1,1.)))*.75;c+=(h2(uv*res+fract(time)*31.)-.5)*.012;c=max(c,0.);float a=1.;${FIN}}`, { full: 1 });
V('lensdirt', G, 'Пыль на объективе', `c|Цвет|#ffd9b0\nqx|Свет X %|30|-50|150\nqy|Свет Y %|25|-50|150\nsize|Размер %|100|20|300`, `void main(){vec2 Q=vec2(asp(),1.);float l=exp(-length((uv-vec2(p_qx/100.,1.-p_qy/100.))*Q)*2.1);vec3 c=vec3(0.);for(int i=0;i<70;i++){float f=float(i);vec2 q=vec2(h1(f*1.3),h1(f*2.7+4.));float r=(.006+.05*pow(h1(f*5.1),3.))*p_size/100.;float d=length((uv-q)*Q);c+=p_c*(smoothstep(r,r*.8,d)*(.35+.65*smoothstep(r*.5,r,d)))*.2*h1(f*7.7);}c+=p_c*smoothstep(.62,.9,ns(rot(uv*Q,.6)*vec2(60.,4.)))*.05;c*=l*p_amount/100.*1.6;${LIT}}`, { blend: 2, full: 1 });
V('eye', G, 'Глаз крупным планом', `open|Открытость %|100|0|100
turn|Превращение %|0|0|100
c|Обычный цвет глаза|#6d8794
c2|Цвет после превращения|#ff1206
lx|Взгляд X|0|-100|100
ly|Взгляд Y|0|-100|100
pup|Зрачок %|36|5|90
slit|Вертикальный зрачок %|0|0|100
skin|Тон кожи|#a88d80
key|Свет слева %|100|0|200`, `float seg(vec2 p,vec2 a,vec2 b,out float h){vec2 d=b-a;h=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*h);}
void main(){vec2 p=(uv-.5)*vec2(asp(),1.)*2.;p*=asp()<1.?1.35/asp()*.72:1.15;float op=smoothstep(0.,1.,p_open/100.),tn=p_turn/100.;float X=p.x/1.18;float arc=max(1.-X*X,0.);float cl=-.3*arc-.02*X;float yu=mix(cl,.5*pow(arc,.72)*(1.+.12*X)+.02,op),yl=mix(cl,-.4*pow(arc,.95)*(1.-.1*X)-.02,op*.9);float in1=step(abs(X),1.)*smoothstep(-.004,.006,yu-p.y)*smoothstep(-.004,.006,p.y-yl)*step(.01,op);
vec2 L=vec2(p_lx,p_ly)/100.*vec2(.35,.2);vec2 e=p-L-vec2(0.,.05);float r=length(e),a=atan(e.y,e.x),R=.46;
float lt=clamp(.62-.34*p.x+.25*p.y,0.,1.3)*p_key/100.;
float pr=fbm(p*38.),pr2=fbm(p*11.+3.),wr=fbm(vec2(p.x*3.,(p.y-yu)*26.+p.x*4.));vec3 sk=p_skin*(.34+.62*lt)*(.86+.2*pr+.16*(pr2-.5));
float cr=p.y-yu-mix(.05,.15,op)*pow(arc,.4)-.012*(wr-.5);sk*=1.-.62*exp(-abs(cr)*(cr>0.?9.:26.))*step(abs(X),1.12)*smoothstep(1.12,.9,abs(X));float wd=smoothstep(1.15,.7,abs(X));sk*=1.-wd*.5*exp(-max(p.y-yu,0.)*9.)*step(yu,p.y);sk*=1.-wd*.42*exp(-max(yl-p.y,0.)*8.)*step(p.y,yl);sk*=1.-.25*smoothstep(.2,.9,wr)*exp(-abs(p.y-yl+.16)*9.)*wd;sk+=wd*vec3(.1,.03,.025)*exp(-abs(p.y-yl)*16.)*step(p.y,yl);float cn=length(p-vec2(-1.15,-.05));sk*=1.-.45*exp(-cn*4.);sk+=vec3(.16,.15,.15)*exp(-pow(abs((p.y-yl+.035)*55.),2.))*arc*lt;sk+=pow(max(pr-.52,0.),1.5)*.5*lt;
vec3 sl=vec3(.74,.71,.7)*(.42+.62*lt)*(1.-.42*smoothstep(.45,1.2,abs(X)));float vn=0.,q=1.;for(int i=0;i<3;i++){vn+=smoothstep(.05,0.,abs(ns(p*vec2(5.,9.)*q+vec2(float(i)*7.,fbm(p*4.*q)*3.))-.5))*.5/q;q*=1.8;}sl=mix(sl,vec3(.6,.1,.08),vn*smoothstep(.5,1.05,abs(X)+.25*tn)*(.35+.65*tn)*.8);sl*=mix(vec3(1.),vec3(.66,.42,.42),tn*.7);
float fb=fbm(vec2(a*9.,r*2.5+2.)),f2=fbm(vec2(a*26.,r*5.)),col=smoothstep(.05,.0,abs(r/R-.5-.07*(fb-.5)*4.));vec3 ic=p_c*(.3+1.15*pow(fb,1.4)+.55*(f2-.4));ic=mix(ic,vec3(.5,.36,.2)*(.5+fb),smoothstep(.62,.3,r/R)*.55);vec3 ih=mix(vec3(1.,.62,.2),p_c2,smoothstep(.34,.8,r/R))*(.32+1.7*pow(fb,1.8)+.75*smoothstep(.45,.75,f2));ih+=p_c2*col*.6;float tw=smoothstep(0.,.18,tn*1.2-(r/R*.75+(fb-.5)*.45)+.18);tw=clamp(tn<=0.?0.:(tn>=1.?1.:tw),0.,1.);ic=mix(ic,ih,tw);ic*=smoothstep(1.02,.82,r/R);ic*=.5+.75*smoothstep(.35,-.35,e.y)+.35*tw;
float pr3=p_pup/100.*R*(1.-.28*tn);vec2 pe=e*vec2(1.+p_slit/100.*tn*3.4,1.-p_slit/100.*tn*.45);float pu=smoothstep(pr3,pr3*.86,length(pe)+(f2-.5)*.012);ic=mix(ic,vec3(.004),pu);ic+=p_c2*tw*exp(-abs(length(pe)-pr3)*38.)*.8;
vec3 ball=mix(sl,ic,smoothstep(R*1.04,R*.95,r));ball*=1.-.55*exp(-pow(abs(r-R)*22.,2.))*(1.-tw*.5);ball*=.2+.8*smoothstep(0.,.3,yu-p.y);ball*=.55+.45*smoothstep(0.,.09,p.y-yl);
vec2 w=e-vec2(-.17,.18);w=rot(w,-.14);float wn=smoothstep(.012,0.,max(abs(w.x)-.085,abs(w.y)-.062))*smoothstep(0.,.012,abs(w.x+.01)-.004);ball+=vec3(.95,.97,1.)*wn*.85;ball+=.5*exp(-length(e-vec2(.16,-.2))*26.);ball+=.6*exp(-pow(abs((p.y-yl-.02)*48.),2.))*arc*lt*.4;
vec3 c=mix(sk,ball,in1);
float gl=exp(-r*2.4)*tw*op;c+=p_c2*gl*(.5*(1.-in1)+.22);c+=p_c2*tw*op*exp(-abs(e.y)*20.-abs(e.x)*1.1)*.16;
float la=0.;for(int i=0;i<46;i++){float f=(float(i)+.5)/46.,h=h1(float(i)*3.1),h3=h1(float(i)*7.7);float x=mix(-1.02,1.1,f);float xa=x/1.18,ar=max(1.-xa*xa,0.);float c0=-.3*ar-.02*xa;float y=mix(c0,.5*pow(ar,.72)*(1.+.12*xa)+.02,op);float ln=(.15+.13*h)*(.55+.6*f);vec2 b=vec2(x,y-.004),dr=normalize(vec2((x+.1)*.75+(h3-.5)*.35,mix(-.75,.85,op)));vec2 m1=b+dr*ln*.55+vec2(0.,-.02),e1=b+dr*ln+vec2(sign(x+.1)*.02,mix(-.01,.055,op));float k;float d=seg(p,b,m1,k);la=max(la,smoothstep(.0085*(1.-k*.4),.0025,d));d=seg(p,m1,e1,k);la=max(la,smoothstep(.0055*(1.-k*.7),.001,d));if(i<34){float y2=mix(c0,-.4*pow(ar,.95)*(1.-.1*xa)-.02,op*.9);vec2 b2=vec2(x,y2+.002),d2=normalize(vec2(x*.8+(h-.5)*.4,-1.));d=seg(p,b2,b2+d2*(.05+.05*h3),k);la=max(la,smoothstep(.0045*(1.-k*.7),.001,d)*.75);}}
c=mix(c,vec3(.018,.014,.014)+p_c2*gl*.12,la*.95);c*=1.-smoothstep(.55,1.9,length(p*vec2(.8,1.)))*.8;c=clamp(c,0.,1.);c=c*c*(3.-2.*c)*.35+c*.65;c=mix(c,vec3(lum(c))*vec3(.86,.95,1.1),.28*(1.-min(tw*gl,1.)));c*=p_amount/100.;c+=(h2(uv*res+fract(time*3.)*99.)-.5)*.022;o=vec4(clamp(c,0.,1.),1.);}`, { full: 1 });
