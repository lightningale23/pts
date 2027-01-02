# Drawn pictures, part 1: plots and plain geometry
import os, numpy as np, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import *
from matplotlib.patches import Arc
plt.rcParams.update({'font.size':19,'font.family':['Inter','DejaVu Sans'],'mathtext.fontset':'custom','mathtext.rm':'Inter','mathtext.it':'Inter:italic','mathtext.bf':'Inter:bold','axes.spines.top':False,'axes.spines.right':False,'lines.linewidth':2.6})
OUT=os.environ.get('OUT','/tmp/draw/')
B,R,G,O,P='#1f5fbf','#c8322b','#2b8a4b','#e08a1e','#7a3fa8'
def sv(f,n): f.savefig(OUT+n+'.png',dpi=150,facecolor='white',bbox_inches='tight',pad_inches=.15);plt.close(f)
def blank(w,h,xl,yl):
    f,a=plt.subplots(figsize=(w,h));a.set_xlim(*xl);a.set_ylim(*yl);a.set_aspect('equal');a.axis('off');return f,a
def tick(a,p,q,n=1,c='k',L=.22,lw=2.5):   # equal-length marks across the middle of pq
    p,q=map(np.array,(p,q));m=(p+q)/2;u=(q-p)/np.hypot(*(q-p));v=np.array([-u[1],u[0]])
    for k in range(n): o=m+u*(k-(n-1)/2)*.18;a.plot(*zip(o-v*L,o+v*L),c=c,lw=lw,zorder=8)
def arr(a,p,q,c='k',lw=2,ms=20,st='-|>',cs=None,ls='-'):
    a.add_patch(FancyArrowPatch(p,q,arrowstyle=st,mutation_scale=ms,color=c,lw=lw,connectionstyle=cs or 'arc3',ls=ls,shrinkA=0,shrinkB=0))

# susceptibility
f,a=plt.subplots(figsize=(8,5.4));T=np.linspace(.02,10,600)
TN,TC=3.2,4.6
af=np.where(T<TN,1.0+1.25*(T/TN)**1.6,2.25*(TN+3)/(T+3));a.plot(T,af,c=B);a.text(.5,1.35,'a',c=B,size=28,style='italic')
pa=7.5/(T+.35);m=pa<9;a.plot(T[m],pa[m],c=G);a.text(1.05,6.3,'b',c=G,size=28,style='italic')
t=T[T>TC+.42];a.plot(t,3.7/(t-TC),c=R);a.text(5.75,5.0,'c',c=R,size=28,style='italic')
a.axvline(TC,ymax=.97,c='#888',ls='--',lw=1.5);a.plot([TN,TN],[0,2.25],c='#888',ls='--',lw=1.5)
a.set_xlim(0,10);a.set_ylim(0,9);a.set_xticks([TN,TC],['y','z'],size=25,style='italic');a.set_yticks([]);a.set_xlabel('Temperature');a.set_ylabel('Magnetic susceptibility');sv(f,'wgpbvt')

# beach profiles
f,axs=plt.subplots(2,1,figsize=(9,7));x=np.linspace(0,10,800)
base=lambda s:np.interp(x,s[0],s[1])
from scipy.ndimage import gaussian_filter1d as gf
top=gf(base(([0,1,1.6,5.0,6.2,10],[3.4,3.2,2.25,2.35,.55,-.75])),9)
bot=gf(base(([0,1,1.3,2.9,5.2,5.9,6.6,7.3,8.0,8.7,10],[3.4,3.2,1.7,.65,-.35,.02,-.55,-.8,-.25,-.8,-1.1])),9)
for a,y,n in((axs[0],top,'Top profile'),(axs[1],bot,'Bottom profile')):
    a.fill_between(x,y,-1.6,color='#e9cf94');a.fill_between(x,y,.3,where=y<.3,color='#9fd0ee');a.plot(x,y,c='#8a6a2c');a.plot([x[np.argmax(y<.3)],10],[.3,.3],c=B,lw=2)
    a.text(9.9,.45,'sea level',ha='right',c=B,size=16);a.set_ylim(-1.6,4);a.set_xlim(0,10);a.axis('off');a.text(5,3.3,n,size=22,weight='bold')
sv(f,'1qontkp')

# pipe
f,a=blank(11,5,(-.2,12.2),(-3.3,2.7))
ys=lambda s:([0,4.6,6.4,12],[s*1.6,s*1.6,s*.5,s*.5])
X,Y=ys(1);a.fill_between(X,Y,[-v for v in Y],color='#cfe8f7')
for s in(1,-1): a.plot(*ys(s),c='#333',lw=4)
for x0,h in((.9,1.6),(10.6,.5)): a.add_patch(Ellipse((x0,0),.35*h+.15,2*h,fill=False,ls='--',lw=1.8,ec='#333'))
for y in(.95,-.95): arr(a,(3.1,y),(4.4,y),B,3,26)
for y in(.95,-.95): a.text(2.95,y,'1 m/s',c=B,ha='right',va='center',size=20)
arr(a,(.05,0),(12.1,0),R,2.6,26,ls=(0,(6,3)));a.text(6.9,.2,'light',c=R,size=19,ha='center',va='center',bbox=dict(fc='#cfe8f7',ec='none',pad=0)) if 0 else a.text(5.2,.3,'light',c=R,size=20,ha='center',va='center')
a.text(2.3,2.2,'A',size=30,weight='bold',ha='center',va='center');a.text(9.2,1.1,'B',size=30,weight='bold',ha='center',va='center')
a.text(2.3,-2.1,'area = 10 cm²',ha='center',va='center',size=21);a.text(9.2,-1.05,'area = 1 cm²',ha='center',va='center',size=21)
a.text(6,-3,'flowing water, index of refraction n = 1.3',ha='center',va='center',size=21);sv(f,'1adep69')

# PV
f,a=plt.subplots(figsize=(7,5.4));V=np.linspace(1,3.2,200);a.plot(V,5/V,c=B);a.plot(V,5/V**1.67,c=R)
for g,c in((1,B),(1.67,R)):
    i=90;a.annotate('',(V[i+4],5/V[i+4]**g),(V[i],5/V[i]**g),arrowprops=dict(arrowstyle='-|>',color=c,lw=2.5,mutation_scale=24));a.plot(3.2,5/3.2**g,'o',c=c,ms=8)
a.plot(1,5,'ko',ms=9);a.plot([3.2,3.2],[0,5/3.2],c='#999',ls='--',lw=1.3);a.text(2.35,2.3,'B',c=B,size=28,weight='bold');a.text(1.45,1.3,'A',c=R,size=28,weight='bold')
a.set_xlim(0,3.8);a.set_ylim(0,5.8);a.set_xticks([]);a.set_yticks([]);a.set_xlabel('Volume');a.set_ylabel('Pressure');sv(f,'r10-20')

# testcross
rows=[('+  +  +',853),('a  b  c',847),('a  +  +',34),('+  b  c',30),('a  b  +',18),('+  +  c',16),('a  +  c',1),('+  b  +',1)]
assert sum(n for _,n in rows)==1800 and sum(n for _,n in rows[2:])==100
f,a=blank(6.4,6.4,(0,6.4),(0,6.6));a.text(3.2,6.25,'a b c / + + +   ×   a b c / a b c',ha='center',size=20)
a.text(1.8,5.5,'Genotype',ha='center',weight='bold');a.text(4.7,5.5,'Offspring',ha='center',weight='bold');a.plot([.4,6],[5.3,5.3],c='k',lw=1.5)
for i,(g,n) in enumerate(rows):
    y=4.8-i*.6
    if i%4<2: a.add_patch(Rectangle((.4,y-.2),5.6,.6,color='#eef3fa',lw=0))
    [a.text(1.1+.7*j,y,t,ha='center',size=22,style='normal' if t=='+' else 'italic') for j,t in enumerate(g.split())];a.text(5.0,y,f'{n}',ha='right',size=21)
a.plot([.4,6],[.35,.35],c='k',lw=1.5);a.text(1.8,-.05,'Total',ha='center');a.text(5.0,-.05,'1800',ha='right');a.set_ylim(-.3,6.6);sv(f,'r11-9')

# poisson
from math import exp,factorial
f,a=plt.subplots(figsize=(8,5.2));k=np.arange(0,21)
for l,c,n in((1,O,'Person 1'),(4,P,'Person 2'),(10,B,'Person 3')): a.plot(k,[exp(-l)*float(l)**i/factorial(i) for i in k],'o-',c=c,ms=9,lw=1.6,label=n,clip_on=False,zorder=5)
a.set_xlabel('k (phone calls in a day)');a.set_ylabel('P(X = k)');a.set_xticks(range(0,21,2));a.legend(frameon=False);a.set_ylim(0);sv(f,'r11-23')

# octagon in triangle
h=1+2**.5;oc=[(1,-h),(h,-1),(h,1),(1,h),(-1,h),(-h,1),(-h,-1),(-1,-h)];tr=[(-3-2*2**.5,-h),(3+2*2**.5,-h),(0,2+2**.5)]
bl=[(1,-h),(3+2*2**.5,-h),(h,1),(h,-1)]
ar=abs(sum(bl[i][0]*bl[(i+1)%4][1]-bl[(i+1)%4][0]*bl[i][1] for i in range(4)))/2;assert abs(ar-(4+2*2**.5))<1e-9
f,a=blank(9,5,(-6.2,6.2),(-3.2,3.8));a.add_patch(Polygon(bl,fc='k'));a.add_patch(Polygon(oc,fc='#dbe7f6',ec='k',lw=2.5));a.add_patch(Polygon(tr,fill=False,ec='k',lw=2.5));a.text(0,-h-.95,'2',ha='center',size=26)
for i in range(8): tick(a,oc[i],oc[(i+1)%8],L=.16)
sv(f,'r13-14')

# shaded hexagon
s3=3**.5;H=[(6,0),(3,3*s3),(-3,3*s3),(-6,0),(-3,-3*s3),(3,-3*s3)];sh=[(6,0),(4.5,1.5*s3),(-4.5,1.5*s3),(-6,0),(-4.5,-1.5*s3),(4.5,-1.5*s3)]
A=abs(sum(sh[i][0]*sh[(i+1)%6][1]-sh[(i+1)%6][0]*sh[i][1] for i in range(6)))/2;assert abs(A-63*s3/2)<1e-9
f,a=blank(7,6.2,(-6.8,6.8),(-6,6));a.add_patch(Polygon(sh,fc='#7fa8dc',ec='k',lw=2.5));a.add_patch(Polygon(H,fill=False,ec='k',lw=2.5));a.text(0,3*s3+.45,'6',ha='center',size=26)
for i in(0,2,3,5):
    p_,q_=np.array(H[i],float),np.array(H[(i+1)%6],float)
    for s_,e_ in((p_,(p_+q_)/2),((p_+q_)/2,q_)): tick(a,s_,e_,L=.28)
sv(f,'sb14-18')

# graph
pts={n:(3*np.cos(t),3*np.sin(t)) for n,t in zip('ABCDE',np.radians([90,18,-54,-126,162]))}
ed={'AB':1,'BC':2,'CD':3,'DE':4,'CE':4,'AE':7,'BD':6}
import itertools
par={n:n for n in pts}
def fd(x):
    while par[x]!=x:x=par[x]
    return x
mst=0
for e,w in sorted(ed.items(),key=lambda t:t[1]):
    u,v=map(fd,e)
    if u!=v: par[u]=v;mst+=w
assert mst==10 and sum(min(5,ed.get(u+v,5)) for u,v in itertools.combinations('ABCDE',2))==39
f,a=blank(6.6,6.4,(-3.7,3.7),(-3.2,3.7))
for e,w in ed.items():
    p,q=map(np.array,(pts[e[0]],pts[e[1]]));a.plot(*zip(p,q),c='#444',lw=2.5,zorder=1);m=p+(q-p)*(.5 if e not in('CE','BD') else .27);a.text(*m,str(w),size=22,ha='center',va='center',bbox=dict(fc='white',ec='none',pad=3),zorder=2)
for n,p in pts.items(): a.add_patch(Circle(p,.38,fc='#dbe7f6',ec='k',lw=2,zorder=3));a.text(*p,n,size=24,weight='bold',ha='center',va='center',zorder=4)
sv(f,'sb13-11')

# milankovitch
f,ax=plt.subplots(4,1,figsize=(9.5,8),sharex=True);t=np.linspace(0,400,3000)
ob=23.4+(.65+.25*np.cos(2*np.pi*t/400))*np.sin(2*np.pi*t/41)
ec=.028+.012*np.sin(2*np.pi*t/405)+.014*np.sin(2*np.pi*t/98+1)+.004*np.sin(2*np.pi*t/124)
ang=lambda per:(360*t/per)%360
def saw(a,per,c):
    y=ang(per).copy();y[np.r_[False,np.diff(y)<0]]=np.nan;a.plot(t,y,c=c);a.set_yticks([0,180,360])
for a,l,c in zip(ax,'ABCD',(B,R,G,P)): a.set_title(l,loc='left',weight='bold',size=25,color=c)
ax[0].plot(t,ob,c=B);ax[0].set_ylabel('angle (°)');ax[1].plot(t,ec,c=R);ax[1].set_ylim(0,.065);ax[1].set_ylabel('no units');saw(ax[2],112,G);ax[2].set_ylabel('angle (°)');saw(ax[3],25.8,P);ax[3].set_ylabel('angle (°)');ax[3].set_xlabel('Time (thousands of years)')
f.tight_layout();sv(f,'sb13-16')

# NMR 3-phenylpropanal (300 MHz-like)
f,a=plt.subplots(figsize=(10,5));x=np.linspace(-.3,10.5,60000);y=0*x
def pk(c,n,J,I,w=.006):
    global y
    from math import comb
    for i in range(n+1): y+=I*comb(n,i)/2**n*w**2/((x-c-(i-n/2)*J)**2+w**2)
pk(9.82,2,.005,2.0);
for c,I in((7.31,1.0),(7.285,1.7),(7.26,1.1),(7.225,.7),(7.20,1.5),(7.18,1.5)): pk(c,0,0,I*1.6)
pk(2.96,2,.025,3.0);pk(2.78,2,.025,3.0);pk(0,0,0,1.0)
a.plot(x,y,c='k',lw=1.2);a.set_xlim(10.5,-.3);a.set_yticks([]);a.spines['left'].set_visible(False);a.set_xlabel('ppm');a.set_xticks(range(0,11))
for c,t_,hh in((9.82,'1H',0),(7.25,'5H',0),(2.96,'2H',.22),(2.78,'2H',-.22)): a.text(c+hh*1.25,y[abs(x-c)<.1].max()+.12,t_,ha='center')
a.text(0,y[abs(x)<.1].max()+.12,'TMS',ha='center')
a.text(10.3,y.max(),'C₉H₁₀O',size=22);a.set_ylim(-.05,y.max()*1.15);sv(f,'r13-13')

# HR diagram, 5 Msun schematic
from scipy.interpolate import splprep,splev
f,a=plt.subplots(figsize=(7.6,7))
p=np.array([(4.235,2.74),(4.20,2.90),(4.17,3.02),(4.19,3.07),(4.10,3.10),(3.95,3.11),(3.78,3.00),(3.68,2.90),(3.64,3.05),(3.61,3.35),(3.625,3.15),(3.66,2.99),(3.74,3.02),(3.84,3.17),(3.91,3.33),(3.84,3.40),(3.73,3.37),(3.66,3.33),(3.62,3.50),(3.59,3.80)])
tck,_=splprep(p.T,s=0,k=3);q=np.array(splev(np.linspace(0,1,900),tck));a.plot(*q,c=R)
a.plot([4.45,4.235,4.05,3.85,3.72],[3.9,2.74,1.9,.9,.1],c='#555',lw=2,ls='--');a.text(4.13,1.5,'main sequence',rotation=-53,c='#555',size=18,ha='center',va='center')
a.add_patch(Polygon([(3.83,1.3),(3.89,1.3),(3.80,4.1),(3.70,4.1)],fc='#f6d98a',ec='#c79a20',alpha=.55))
a.annotate('A',(3.912,3.33),(4.03,3.75),size=30,weight='bold',arrowprops=dict(arrowstyle='-|>',lw=2,color='k'));a.annotate('B',(3.84,1.9),(3.66,1.75),size=30,weight='bold',arrowprops=dict(arrowstyle='-|>',lw=2,color='k'))
a.set_xlim(4.45,3.5);a.set_ylim(0,4.2);a.set_xticks([np.log10(v) for v in(25000,15000,10000,6000,4000)],['25,000','15,000','10,000','6,000','4,000']);a.set_yticks(range(5),['1','10','10²','10³','10⁴']);a.set_xlabel('Surface temperature (K)');a.set_ylabel('Luminosity (Suns)');a.text(4.42,2.5,'5 solar\nmasses',size=18);sv(f,'r14-20')

# sandstone block
f,a=blank(9,5.6,(-1.5,9.5),(-1.6,4.9))
a.add_patch(Polygon([(0,0),(7,0),(7,2.4),(0,2.4)],fc='#dfc48c',ec='k',lw=2));a.add_patch(Polygon([(0,2.4),(1.2,3.3),(8.2,3.3),(7,2.4)],fc='#ecd8ab',ec='k',lw=2));a.add_patch(Polygon([(7,0),(8.2,.9),(8.2,3.3),(7,2.4)],fc='#c9aa6c',ec='k',lw=2))
rg=np.random.default_rng(1);xy=rg.random((420,2))*[6.9,2.3]+.05;a.scatter(*xy.T,s=rg.random(420)*16+3,c='#a88748',lw=0)
a.plot(0,1.2,'ko',ms=10);a.plot(7,1.2,'ko',ms=10);a.text(-.75,1.05,'A',size=28,weight='bold');a.text(7.2,1.1,'B',size=28,weight='bold')
arr(a,(1.6,1.2),(5.4,1.2),B,3,26);a.text(3.5,1.62,'water',c=B,ha='center',size=21,bbox=dict(fc='#dfc48c',ec='none',pad=2))
arr(a,(0,-.5),(7,-.5),st='<|-|>');a.text(3.5,-1.1,'length = 2.0 m',ha='center')
a.text(4.1,4.9,'hydraulic head: 3.5 m at A, 3.0 m at B',size=20,ha='center');a.text(4.1,3.95,'hydraulic conductivity = 2.0 × 10⁻² m/s',ha='center',size=20);a.set_ylim(-1.6,5.5);sv(f,'r13-16')

# pedigree
f,a=blank(8,6,(0,8),(0,6.2));k=dict(c='k',lw=2.5,zorder=1)
def sq(x,y,fill=0): a.add_patch(Rectangle((x-.4,y-.4),.8,.8,fc='k' if fill else 'w',ec='k',lw=2.5,zorder=2))
def ci(x,y,fill=0): a.add_patch(Circle((x,y),.42,fc='k' if fill else 'w',ec='k',lw=2.5,zorder=2))
for x0 in(1,5): a.plot([x0,x0+2],[5,5],**k);a.plot([x0+1]*2,[5,3.1],**k);sq(x0,5);ci(x0+2,5)
a.plot([2,6],[3,3],**k);a.plot([4,4],[3,1],**k);sq(2,3);ci(6,3);ci(4,.9,1)
for l,x in zip('ABCD',(1,3,5,7)): a.text(x,5.6,l,size=28,weight='bold',ha='center')
sv(f,'r14-15')
