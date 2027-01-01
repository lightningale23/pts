exec(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'schematics.py')).read().split('# 1-pentene')[0])
from scipy.ndimage import gaussian_filter as GF, zoom
# diffusion: own little landscape turned to noise
N=64;yy,xx=np.mgrid[0:N,0:N]/N;im=np.zeros((N,N,3));im[:]=[.55,.78,.95];im[(xx-.75)**2+(yy-.22)**2<.011]=[1,.85,.3]
im[yy>.75-.45*np.maximum(0,1-abs(xx-.35)*2.6)]=[.45,.47,.55];im[(yy>.75-.45*np.maximum(0,1-abs(xx-.35)*2.6))&(yy<.42)]=[.97,.97,1];im[yy>.72+.04*np.sin(6*xx)]=[.3,.62,.32]
rg=np.random.default_rng(0);eps=rg.normal(.5,.33,im.shape)
f,axs=plt.subplots(1,5,figsize=(13,4.1))
for a,b in zip(axs,(1,.72,.42,.16,0)): a.imshow(np.clip(np.sqrt(b)*(im-.5)+np.sqrt(1-b)*(eps-.5)+.5,0,1),interpolation='nearest');a.axis('off')
f.subplots_adjust(wspace=.08,left=.01,right=.99,top=.8,bottom=.2);o=f.add_axes([0,0,1,1]);o.axis('off');o.set_xlim(0,1);o.set_ylim(0,1)
arr(o,(.05,.93),(.95,.93),'#555',2.5,26);o.text(.5,.97,'add noise',ha='center',size=24);arr(o,(.95,.08),(.05,.08),B,2.5,26);o.text(.5,-.06,'remove noise (learned)',ha='center',size=24,color=B);sv(f,'11bbyhr')

# Mercury magnetosphere
f,a=blank(11,7,(-5,13),(-5.6,5.6));f.set_facecolor('w')
th=np.radians(np.linspace(-118,118,300))
def conic(r0,al): r=r0*(2/(1+np.cos(th)))**al;return -r*np.cos(th),r*np.sin(th)
xm,ym=conic(2.1,.5);a.plot(xm,ym,c='#888',lw=2,ls='--');xb,yb=conic(3.1,.78);k=abs(yb)<5.5;a.plot(xb[k],yb[k],c=O,lw=4)
for y in np.linspace(-5,5,9): 
    x=np.interp(abs(y),yb[150:],xb[150:])-.25;arr(a,(-4.9,y),(max(-4.3,x),y),'#d9a400',1.8,16)
T(a,-3.6,5.45,'solar wind',size=14,color='#a67c00')
def line(x,y): a.plot(x,y,c=B,lw=2)
for L in(1.35,1.75):
    l=np.linspace(np.arccos((1/L)**.5),-np.arccos((1/L)**.5),80);r=L*np.cos(l)**2;line(-r*np.cos(l),r*np.sin(l)+.15)
    line(r*1.15*np.cos(l),r*np.sin(l)+.15)
for s in(1,-1):
    for h,e in((.75,.6),(1.25,.9),(1.75,1.2)):
        t=np.linspace(0,1,120);P0,P1,P2,P3=np.array([(.15*h-.15,s*.97),(.2-.9*h+.5,s*(1.2+.9*h)),(3.5,s*(.5+1.05*h)),(12.6,s*(.55+.9*h))]);c=((1-t)**3)[:,None]*P0+(3*(1-t)**2*t)[:,None]*P1+(3*(1-t)*t*t)[:,None]*P2+(t**3)[:,None]*P3;line(*c.T)
a.add_patch(Circle((0,0),1,fc='#9b948c',ec='k',lw=1.5,zorder=5));T(a,0,0,'Mercury',size=12,zorder=6)
T(a,1.0,5.15,'A',size=26,weight='bold');i=np.argmin(abs(yb-4.1));arr(a,(.75,5.0),(xb[i]+.1,yb[i]+.1));sv(f,'r11-6')

# Moon surface: synthetic terrain, hillshaded
S=900;rg=np.random.default_rng(5);y,x=np.mgrid[0:S,0:S*4//3];W=x.shape[1]
Z=sum(GF(rg.normal(size=x.shape),s)*s*k for s,k in((60,5),(20,2.0),(6,.9),(2,.35)))
def cr(Z,cx,cy,R_,d,peak=0,reset=.85):
    r=np.hypot(x-cx,y-cy)/R_*(1+.02*np.sin(5*np.arctan2(y-cy,x-cx)));inn=np.where(r<1,-d+(d+.35*d)*np.clip((r-.62)/.38,0,1)**2,.35*d*np.clip(1/np.maximum(r,1)**4,0,1))
    k=np.clip((1.0-r)/.06,0,1)*reset;return Z*(1-k)+inn
Z=Z+46*np.exp(-(((x-812)/95)**2+((y-430)/120)**2))*(1+.35*GF(rg.normal(size=x.shape),14)*14)           # hill first
Z=cr(Z,560,450,215,62,reset=1.0);Z=cr(Z,500,525,62,30,reset=.9)     # crater over it, then the small one
for _ in range(60): Z=cr(Z,rg.uniform(0,W),rg.uniform(0,S),rg.uniform(4,15),rg.uniform(2,6),reset=.3)
yy_=np.linspace(0,S,S);rx=150+45*np.sin(yy_/95)+25*np.sin(yy_/41+1);Z-=34*np.exp(-((x-rx[:,None])/15)**2)
gy,gx=np.gradient(GF(Z,1.1));az=np.radians(180);alt=np.radians(27);n=np.sqrt(1+gx**2+gy**2);sh=(np.cos(alt)*(gx*1.0+.25*gy)+np.sin(alt))/n
sh=np.clip(.1+1.05*sh,0,1)*(.9+.1*GF(rg.normal(size=x.shape),25)*25)
f=plt.figure(figsize=(9,6.75));a=f.add_axes([0,0,1,1]);a.imshow(sh,cmap='gray',vmin=0,vmax=1.25);a.axis('off')
def lab(l,tx,ty,px,py): a.annotate(l,(px,py),(tx,ty),color='#ffe14d',size=28,weight='bold',ha='center',va='center',arrowprops=dict(arrowstyle='-|>',color='#ffe14d',lw=2.5,mutation_scale=22))
lab('A',300,130,rx[200]+8,200);lab('B',560,150,560,258);lab('C',420,800,490,575);lab('D',1020,300,850,410);sv(f,'r12-10')

# progradational parasequence set
f,a=blank(12,6,(0,14),(-.4,7.3));cols=['#f0d48a','#c9b27a','#8d99a6']
a.add_patch(Rectangle((.5,.3),12.6,5.6,fc=cols[2],lw=0))
for i in range(4):
    y0=.3+1.4*i;e=4.4+2.1*i;X=np.linspace(.5,13.1,200)
    top=np.full(200,y0+1.4);low=lambda c:np.clip(y0+1.4*(X-c+5.0)/5.6,y0,y0+1.4)
    a.fill_between(X,low(e+1.6),top,color=cols[1],lw=0);a.fill_between(X,low(e),top,color=cols[0],lw=0);a.plot([.5,13.1],[y0+1.4]*2,c='k',lw=3 if i<3 else 2)
a.add_patch(Rectangle((.5,.3),12.6,5.6,fill=False,lw=2));T(a,.6,6.4,'landward',ha='left');T(a,13,6.4,'seaward',ha='right');arr(a,(3.1,6.4),(10.9,6.4),st='<|-|>',lw=1.5)
for i,l in enumerate(('shallow-marine sandstone','interbedded sand and mud','offshore mudstone')): a.add_patch(Rectangle((.5+4.5*i,-.35),.4,.35,fc=cols[i],ec='k'));T(a,1.05+4.5*i,-.18,l,ha='left',size=11)
sv(f,'r12-22')

# virion
f,a=blank(8,8,(-5,5),(-5,5));rg=np.random.default_rng(2)
for k in range(18):
    w=2*np.pi*k/18;u=np.array([np.cos(w),np.sin(w)]);v=np.array([-u[1],u[0]]);a.plot(*zip(u*3.1,u*4.0),c='#2f66c4',lw=7,zorder=1)
    for d,r,s in((-.24,4.15,.24),(.24,4.15,.24),(0,4.42,.25)): a.add_patch(Circle(u*r+v*d,s,fc='#3f7be0',ec='#1d3f80',lw=1.3,zorder=2))
a.add_patch(Circle((0,0),3.3,fc='#e7ddc4',ec='#8a7a4f',lw=3,zorder=3));a.add_patch(Circle((0,0),2.95,fc='#fbf7ec',ec='#b9a977',lw=1.5,zorder=3))
for k in range(18):
    w=2*np.pi*(k+.5)/18;u=np.array([np.cos(w),np.sin(w)]);a.plot(*zip(u*2.85,u*3.4),c='#e08a1e' if k%3 else '#c8322b',lw=8,zorder=4,solid_capstyle='round')
t=np.linspace(0,1,2000);r=.35+1.95*t;w=2*np.pi*5*t;xy=np.c_[r*np.cos(w)+.16*np.cos(60*w/5),r*np.sin(w)+.16*np.sin(60*w/5)];a.plot(*xy.T,c='#555',lw=1.5,zorder=5)
for i in range(60,2000,62): a.add_patch(Circle((r[i]*np.cos(w[i]),r[i]*np.sin(w[i])),.14,fc='#62b06a',ec='#2c6b35',lw=1,zorder=6))
sv(f,'r13-12')

# nuclide chart
import radioactivedecay as rd, periodictable as pt
D=rd.DEFAULTDATA;col={'b+':'#f08c2e','b-':'#4a86d8','a':'#f5d93a','s':'k'};sym={e.symbol:e.number for e in pt.elements if e.number>0}
pts=[];stab=set()
for e in pt.elements:
    if 0<e.number<84:
        for A_ in e.isotopes:
            if e[A_].abundance>0 and (e.symbol,A_)not in(('Bi',209),): stab.add((e.number,A_-e.number))
seen={}
for nm in D.nuclides:
    s_,A_=nm.split('-')
    if not A_.isdigit(): continue
    z=sym[s_];n_=rd.Nuclide(nm);m=dict(zip(n_.decay_modes(),n_.branching_fractions()));
    if not m: continue
    t=max(m,key=m.get);c='a' if 'α' in t else 'b-' if 'β-' in t else 'b+' if('β+' in t or 'EC' in t) else None
    if c: seen[(z,int(A_)-z)]=c
for k in stab: seen[k]='s'
print('Ta182',seen.get((73,109)),'W182',seen.get((74,108)),len(seen))
f,a=plt.subplots(figsize=(11,8))
for c in col: q_=np.array([k for k,v in seen.items() if v==c]);a.scatter(q_[:,1],q_[:,0],s=11,marker='s',c=col[c],lw=0)
a.set_xlabel('Number of neutrons, N');a.set_ylabel('Number of protons, Z');a.set_xlim(-2,162);a.set_ylim(-2,104)
i_=a.inset_axes([.05,.63,.38,.35]);i_.set_xlim(103.5,112.5);i_.set_ylim(70.5,75.5)
for (z,n_),c in seen.items():
    if 104<=n_<=112 and 71<=z<=75: i_.add_patch(Rectangle((n_-.5,z-.5),1,1,fc=col[c],ec='w',lw=1.5))
for l,z,n_ in(('A',72,108),('B',74,108),('C',74,110),('D',73,108)): assert seen[(z,n_)]=='s',(z,n_);i_.text(n_,z,l,color='w',size=14,weight='bold',ha='center',va='center')
i_.add_patch(Rectangle((108.5,72.5),1,1,fill=False,ec='#00d0ff',lw=4,zorder=5));i_.set_yticks(range(71,76),['Lu','Hf','Ta','W','Re'],size=13);i_.set_xticks(range(104,113,2),range(104,113,2),size=11)
for s_ in i_.spines.values(): s_.set_visible(True)
a.indicate_inset_zoom(i_,edgecolor='k',alpha=1);a.scatter([],[],marker='s',c='k',label='stable');a.legend(loc='lower right',frameon=False,markerscale=2);sv(f,'r13-17')

# neuromuscular junction
f,a=blank(10,7.6,(0,12),(0,9))
t=np.linspace(0,1,200);a.add_patch(Polygon([(4.6,9),(4.6,7.2),(2.6,6.2),(2.4,4.7),(3.2,4.1),(8.8,4.1),(9.6,4.7),(9.4,6.2),(7.4,7.2),(7.4,9)],fc='#f8e3b5',ec='#9a7a2c',lw=3,joinstyle='round'))
T(a,6,8.3,'motor neuron',size=15);rg=np.random.default_rng(1)
for x0,y0 in((3.9,5.3),(5.2,5.9),(6.5,5.3),(7.7,5.8),(5.3,4.75),(7.9,4.75)):
    a.add_patch(Circle((x0,y0),.42,fc='w',ec='#9a7a2c',lw=2))
    for k in range(5): a.add_patch(Circle((x0+.2*np.cos(k*1.26),y0+.2*np.sin(k*1.26)),.08,fc=R))
a.add_patch(Rectangle((.4,.2),11.2,1.9,fc='#f3b9b0',ec='#a04a40',lw=3));T(a,6,.75,'muscle fiber',size=15)
for i,x0 in enumerate((1.9,3.55,5.2,6.85,8.5,10.1)):
    for d in(-.2,.2): a.add_patch(FancyBboxPatch((x0+d-.13,1.65),.26,.9,boxstyle='round,pad=.03',fc='#6fa8dc',ec='#23476e',lw=1.6,zorder=4))
    if i not in(4,):
        y0=2.75;a.plot([x0]*2,[y0+.55,y0+.95],c=G,lw=5,zorder=5)
        for s in(1,-1): a.plot([x0,x0+s*.27],[y0+.55,y0],c=G,lw=5,zorder=5,solid_capstyle='round')
for x0,y0 in((8.35,2.85),(8.6,3.3),(7.7,3.55),(4.4,3.5),(6.1,3.6),(9.3,3.4)): a.add_patch(Circle((x0,y0),.1,fc=R,zorder=6))
T(a,11.5,3.6,'A',size=26,weight='bold');arr(a,(11.3,3.3),(10.5,2.3))
a.plot([.5,.5],[7.3,7.7],c=G,lw=5)
for s in(1,-1):a.plot([.5,.5+s*.2],[7.3,6.95],c=G,lw=5)
T(a,.9,7.35,'antibody',ha='left',size=14);a.add_patch(Circle((.5,6.3),.12,fc=R));T(a,.9,6.3,'acetyl-',ha='left',size=14);T(a,.9,5.85,'choline',ha='left',size=14);sv(f,'sb11-4')

# cytotoxic T cell
f,a=blank(10.5,8.4,(0,12.5),(0,10))
a.add_patch(Ellipse((6.2,9.3),11.5,6.4,fc='#d5e6f8',ec='#2b5a94',lw=3));a.add_patch(Ellipse((6.2,.4),11.5,7.4,fc='#f9dcd6',ec='#a8493c',lw=3))
T(a,6.2,9.3,'cytotoxic T cell',size=17);T(a,6.2,.9,'infected cell',size=17)
# TCR - MHC and CD8
a.plot([2.9,2.9],[7.1,5.5],c=P,lw=13,solid_capstyle='butt');a.plot([2.9,2.9],[3.4,5.1],c=O,lw=13,solid_capstyle='butt');a.add_patch(Circle((2.9,5.3),.2,fc='k',zorder=5));T(a,1.75,6.0,'TCR',size=14);T(a,1.35,4.55,'MHC I',size=14)
a.plot([3.9,3.9,3.35],[6.9,4.7,4.4],c=G,lw=10,solid_joinstyle='round');T(a,4.75,5.35,'C',size=26,weight='bold');arr(a,(4.5,5.35),(4.08,5.35))
# perforin pore
ytop=4.0
for x0 in(7.45,7.7,8.85,9.1): a.add_patch(FancyBboxPatch((x0-.1,3.1),.2,1.15,boxstyle='round,pad=.03',fc=R,ec='#6e1a15',lw=1.5,zorder=5))
a.add_patch(Rectangle((7.85,3.0),.85,1.3,fc='#fff',lw=0,zorder=4))
for x0,y0 in((6.6,7.3),(8.3,7.3)):
    a.add_patch(Circle((x0,y0),.6,fc='w',ec='#2b5a94',lw=2))
    for k in range(3): a.add_patch(Circle((x0+.3*np.cos(2.1*k),y0+.3*np.sin(2.1*k)),.13,fc='#f0b323',ec='#7a5a08',lw=1));a.add_patch(Rectangle((x0-.06+.28*np.cos(2.1*k+1),y0-.14+.28*np.sin(2.1*k+1)),.12,.28,fc=R,lw=0))
for x0,y0 in((8.1,5.6),(8.4,5.0),(8.25,4.3),(8.3,3.5),(8.2,2.7),(8.7,2.2),(7.8,2.1)): a.add_patch(Circle((x0,y0),.16,fc='#f0b323',ec='#7a5a08',lw=1.3,zorder=6))
T(a,10.6,4.75,'A',size=26,weight='bold');arr(a,(10.3,4.6),(9.3,3.9));T(a,9.9,1.9,'B',size=26,weight='bold');arr(a,(9.6,1.95),(8.95,2.15));sv(f,'sb12-2')

# parabolic dune, shaded relief from above at an angle
n=420;X,Y=np.meshgrid(np.linspace(-6,6,n),np.linspace(-4,4,n*2//3))
c=3.2-.42*Y**2;u=X-c                                  # nose points downwind (+x), arms trail upwind
h=np.where(u<0,np.exp(u/1.0),np.clip(1-u/.42,0,1))*np.clip((3.9-abs(Y))/1.6,0,1)*np.where(X<-5,0,1)*1.25*(.55+.45*np.exp(-(Y/1.9)**2))
h=GF(h,2);from matplotlib.colors import LightSource
ls=LightSource(155,32);base_=np.ones(h.shape+(3,))*np.array([.90,.76,.49]);rgb=ls.shade_rgb(base_,h*22,blend_mode='soft',vert_exag=1.0)
f,a=blank(10.5,7.6,(-6,6),(-4,4.9));a.imshow(rgb,extent=(-6,6,-4,4),origin='lower',interpolation='bilinear');veg=np.random.default_rng(4);k=0
while k<150:
    x0,y0=veg.uniform(-5.8,5.8),veg.uniform(-3.85,3.85);ui=x0-(3.2-.42*y0**2)
    if ui>.75: a.scatter([x0],[y0],s=veg.uniform(40,110),c='#4f8a45',ec='#2d5a28',lw=1);k+=1
arr(a,(-5.9,4.45),(-2.6,4.45),B,5,34);T(a,-2.3,4.45,'wind',size=20,color=B,ha='left');T(a,5.9,4.45,'seen from above',size=15,ha='right');sv(f,'sb12-16')
