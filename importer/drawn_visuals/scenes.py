exec(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'schematics.py')).read().split('# 1-pentene')[0])
from scipy.ndimage import gaussian_filter as GF, zoom
# diffusion: own little landscape turned to noise
N=64;yy,xx=np.mgrid[0:N,0:N]/N;im=np.zeros((N,N,3));im[:]=[.55,.78,.95];im[(xx-.75)**2+(yy-.22)**2<.011]=[1,.85,.3]
im[yy>.75-.45*np.maximum(0,1-abs(xx-.35)*2.6)]=[.45,.47,.55];im[(yy>.75-.45*np.maximum(0,1-abs(xx-.35)*2.6))&(yy<.42)]=[.97,.97,1];im[yy>.72+.04*np.sin(6*xx)]=[.3,.62,.32]
rg=np.random.default_rng(0);eps=rg.normal(.5,.33,im.shape)
f,axs=plt.subplots(1,5,figsize=(13,4.1))
for a,b in zip(axs,(1,.72,.42,.16,0)): a.imshow(np.clip(np.sqrt(b)*(im-.5)+np.sqrt(1-b)*(eps-.5)+.5,0,1),interpolation='nearest');a.axis('off')
f.subplots_adjust(wspace=.08,left=.01,right=.99,top=.8,bottom=.2);o=f.add_axes([0,0,1,1]);o.axis('off');o.set_xlim(0,1);o.set_ylim(0,1)
arr(o,(.05,.93),(.95,.93),'#555',2.5,26);o.text(.5,.97,'add noise',ha='center',size=30);arr(o,(.95,.08),(.05,.08),B,2.5,26);o.text(.5,-.06,'remove noise (learned)',ha='center',size=30,color=B);sv(f,'11bbyhr')

# Mercury magnetosphere
f,a=blank(12.5,8,(-6.2,12.4),(-5.9,6.3))
def field(P_,at=(.5,)):    # a field line with arrowheads along it (south to north)
    P_=np.array(P_);a.plot(*P_.T,c=B,lw=2.6,zorder=3)
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(P_,axis=0).T))];
    for w in at:
        g_=lambda v:np.array([np.interp(v,d,P_[:,k]) for k in(0,1)]);v_=w*d[-1];arr(a,tuple(g_(v_-.2)),tuple(g_(v_+.2)),B,2.6,24)
bez=lambda *p:(lambda t:sum(c_[:,None]*np.array(q,float) for c_,q in zip(((1-t)**3,3*(1-t)**2*t,3*(1-t)*t*t,t**3),p)))(np.linspace(0,1,160))
y_=np.linspace(-5.4,5.4,300);bow=lambda y:-4.0+.155*y**2;mp=lambda y:-2.55+.165*y**2;m_=abs(y_)<4.6
a.plot(bow(y_),y_,c=O,lw=5);a.plot(mp(y_)[m_],y_[m_],c='#888',lw=2.4,ls='--')
for y in np.linspace(-4.2,4.2,7): arr(a,(bow(y)-1.9,y),(bow(y)-.25,y),'#b98a00',2.6,24)
T(a,-4.9,5.75,'solar wind',size=23,color='#8f6b00');T(a,2.9,4.95,'magnetopause',size=22,color='#666',ha='left');arr(a,(2.8,4.85),(mp(4.5)+.0,4.55),'#666',1.8,18)
for L_ in(1.55,2.0):        # closed lines on both sides
    l0=np.arccos((1/L_)**.5);l=np.linspace(-l0,l0,120);rr=L_*np.cos(l)**2
    for s_ in(-1,1): field(np.c_[s_*rr*np.cos(l),rr*np.sin(l)])
for k,(t_,y1) in enumerate(((72,.75),(80,1.6),(88,2.45))):    # open lines swept into the tail
    u=np.array([np.cos(np.radians(t_)),np.sin(np.radians(t_))]);C_=bez(u,u*(2.0+.55*k),(3.6,y1*1.25+.35),(12.2,y1))
    field(C_[::-1],(.3,.62));field(C_*[1,-1],(.38,.7))
a.add_patch(Circle((0,0),1,fc='#b5aea6',ec='k',lw=2,zorder=5));T(a,0,0,'Mercury',size=16,zorder=6)
T(a,-1.9,5.75,'A',size=34,weight='bold');arr(a,(-1.45,5.6),(bow(5.0)-.12,5.05),lw=2.8,ms=26);sv(f,'r11-6')

# Moon surface: made-up terrain lit from the left by a low sun, with real cast shadows
H_,W=1050,1400;rg=np.random.default_rng(11);y,x=np.mgrid[0:H_,0:W].astype(float)
def fbm(h,seed,lo=1.0):     # rough ground: noise with a power-law spectrum
    r_=np.random.default_rng(seed);n=2048;fx=np.hypot(*np.meshgrid(np.fft.fftfreq(n),np.fft.fftfreq(n)));fx[0,0]=1;s=np.fft.ifft2(np.fft.fft2(r_.normal(size=(n,n)))*np.where(fx<lo/n*4,0,fx**-h)).real[:H_,:W];return s/s.std()
Z=3.2*fbm(1.75,1)+.55*fbm(1.0,2)
def cr(cx,cy,R_,dep,rim,flat=0,wob=0,fresh=1.0,seed=0):
    m=int(R_*3)+2;ys=slice(max(0,int(cy)-m),int(cy)+m);xs=slice(max(0,int(cx)-m),int(cx)+m)
    if ys.start>=H_ or xs.start>=W: return
    X_,Y_=x[ys,xs]-cx,y[ys,xs]-cy;t=np.arctan2(Y_,X_);q_=np.random.default_rng(seed);w=1+wob*sum(q_.normal()*np.sin(k*t+q_.uniform(0,6.3))/k for k in range(2,9))
    r=np.hypot(X_,Y_)/(R_*w);zz=Z[ys,xs];bowl=-dep+(dep+rim)*np.clip((r-flat)/(1-flat),0,1)**(2 if flat==0 else 1.35);out=rim*np.maximum(r,1)**-3.5
    k=np.clip((1-r)/.05,0,1)*fresh;Z[ys,xs]=np.where(r<1,zz-k*.85*(zz-np.median(zz[r<1]))+bowl,zz+out*(r<3))
for _ in range(900): R_=2.2*(1-rg.random())**(-1/1.9);cr(rg.uniform(0,W),rg.uniform(0,H_),min(R_,26),min(R_,26)*.22,min(R_,26)*.05,fresh=.5)
# hill D, older than everything on it
hx,hy=1085,500;g_=np.exp(-(((x-hx)/125)**2+((y-hy)/175)**2)**1.0);Z+=g_*(92+12*fbm(1.9,7)+1.5*fbm(1.15,8))
B_=(640,520,285);cr(*B_,66,24,flat=.62,wob=.018,seed=3)
rr=np.hypot(x-B_[0],y-B_[1])/B_[2]
for a_,b_ in((.80,5),(.90,6)): Z+=b_*np.tanh((rr-a_)*60)*((rr>.68)&(rr<1))*(1+.5*fbm(1.3,9))*.6     # slumped wall
Z+=np.where((rr>1)&(rr<1.9),(1.9-rr)*4*fbm(1.35,12),0)     # rough ejecta
cr(708,612,66,27,9,wob=.02,seed=5)     # C, on the floor of B
for _ in range(420): R_=2.2*(1-rg.random())**(-1/2.1);R_=min(R_,17);cr(rg.uniform(0,W),rg.uniform(0,H_),R_,R_*.3,R_*.07,fresh=.6)
SUN=35;yy_=np.arange(H_);rx=170+62*np.sin(yy_/135+.4)+24*np.sin(yy_/52+1)+6*np.sin(yy_/19);d_=abs(x-rx[:,None]);Z-=18*np.clip((26-d_)/17,0,1)     # rille A
t_=np.tan(np.radians(SUN));gy,gx=np.gradient(Z);n_=np.sqrt(1+gx**2+gy**2);mu=np.clip((-gx*-1*np.cos(np.radians(SUN))+np.sin(np.radians(SUN)))/n_,0,None)
ray=Z+x*t_;shade=np.clip((np.maximum.accumulate(ray,axis=1)-ray)/2.5,0,1);I_=mu/(mu+.9/n_)*(1-GF(shade,1.3))
I_=GF(I_,.6)*(1+.035*fbm(1.2,21))+.012*rg.normal(size=I_.shape);I_=np.clip(I_/np.percentile(I_,99.3),0,1)**.8*.93+.03
f=plt.figure(figsize=(9,6.75));a=f.add_axes([0,0,1,1]);a.imshow(I_,cmap='gray',vmin=0,vmax=1);a.axis('off');import matplotlib.patheffects as pe
def lab(l,tx,ty,px,py): a.annotate(l,(px,py),(tx,ty),color='#ffe14d',size=36,weight='bold',ha='center',va='center',path_effects=[pe.withStroke(linewidth=4,foreground='k')],arrowprops=dict(arrowstyle='-|>',color='#ffe14d',lw=3.2,mutation_scale=28))
lab('A',330,130,rx[215]+14,215);lab('B',640,95,640,238);lab('C',640,945,695,684);lab('D',1310,250,1120,470);sv(f,'r12-10')

# progradational parasequence set
f,a=blank(12,6,(0,14),(-1.5,7.1));cols=['#f0d48a','#c9b27a','#8d99a6']
a.add_patch(Rectangle((.5,.3),12.6,5.6,fc=cols[2],lw=0))
for i in range(4):
    y0=.3+1.4*i;e=4.4+2.1*i;X=np.linspace(.5,13.1,200)
    top=np.full(200,y0+1.4);low=lambda c:np.clip(y0+1.4*(X-c+5.0)/5.6,y0,y0+1.4)
    a.fill_between(X,low(e+1.6),top,color=cols[1],lw=0);a.fill_between(X,low(e),top,color=cols[0],lw=0);a.plot([.5,13.1],[y0+1.4]*2,c='k',lw=3 if i<3 else 2)
a.add_patch(Rectangle((.5,.3),12.6,5.6,fill=False,lw=2));T(a,.6,6.4,'landward',ha='left');T(a,13,6.4,'seaward',ha='right');arr(a,(3.1,6.4),(10.9,6.4),st='<|-|>',lw=1.5)
for i,l in enumerate(('shallow-marine\nsandstone','interbedded\nsand and mud','offshore\nmudstone')): a.add_patch(Rectangle((.5+4.5*i,-1.05),.7,.7,fc=cols[i],ec='k'));T(a,1.4+4.5*i,-.7,l,ha='left',size=17)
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
f,a=plt.subplots(figsize=(9.5,7.2))
for c in col: q_=np.array([k for k,v in seen.items() if v==c]);a.scatter(q_[:,1],q_[:,0],s=11,marker='s',c=col[c],lw=0)
a.set_xlabel('Number of neutrons, N');a.set_ylabel('Number of protons, Z');a.set_xlim(-2,162);a.set_ylim(-2,104)
i_=a.inset_axes([.05,.63,.38,.35]);i_.set_xlim(103.5,112.5);i_.set_ylim(70.5,75.5)
for (z,n_),c in seen.items():
    if 104<=n_<=112 and 71<=z<=75: i_.add_patch(Rectangle((n_-.5,z-.5),1,1,fc=col[c],ec='w',lw=1.5))
for l,z,n_ in(('A',72,108),('B',74,108),('C',74,110),('D',73,108)): assert seen[(z,n_)]=='s',(z,n_);i_.text(n_,z,l,color='w',size=18,weight='bold',ha='center',va='center')
i_.add_patch(Rectangle((108.5,72.5),1,1,fill=False,ec='#00d0ff',lw=4,zorder=5));i_.set_yticks(range(71,76),['Lu','Hf','Ta','W','Re'],size=16);i_.set_xticks(range(104,113,2),range(104,113,2),size=14)
for s_ in i_.spines.values(): s_.set_visible(True)
a.indicate_inset_zoom(i_,edgecolor='k',alpha=1);a.scatter([],[],marker='s',c='k',label='stable');a.legend(loc='lower right',frameon=False,markerscale=2);sv(f,'r13-17')

# neuromuscular junction
f,a=blank(12.5,7.6,(-3.2,12),(0,9))
t=np.linspace(0,1,200);a.add_patch(Polygon([(4.6,9),(4.6,7.2),(2.6,6.2),(2.4,4.7),(3.2,4.1),(8.8,4.1),(9.6,4.7),(9.4,6.2),(7.4,7.2),(7.4,9)],fc='#f8e3b5',ec='#9a7a2c',lw=3,joinstyle='round'))
T(a,6,8.2,'motor\nneuron',size=19);rg=np.random.default_rng(1)
for x0,y0 in((3.9,5.3),(5.2,5.9),(6.5,5.3),(7.7,5.8),(5.3,4.75),(7.9,4.75)):
    a.add_patch(Circle((x0,y0),.42,fc='w',ec='#9a7a2c',lw=2))
    for k in range(5): a.add_patch(Circle((x0+.2*np.cos(k*1.26),y0+.2*np.sin(k*1.26)),.08,fc=R))
a.add_patch(Rectangle((.4,.2),11.2,1.9,fc='#f3b9b0',ec='#a04a40',lw=3));T(a,6,.75,'muscle fiber',size=19)
for i,x0 in enumerate((1.9,3.55,5.2,6.85,8.5,10.1)):
    for d in(-.2,.2): a.add_patch(FancyBboxPatch((x0+d-.13,1.65),.26,.9,boxstyle='round,pad=.03',fc='#6fa8dc',ec='#23476e',lw=1.6,zorder=4))
    if i not in(4,):
        y0=2.75;a.plot([x0]*2,[y0+.55,y0+.95],c=G,lw=5,zorder=5)
        for s in(1,-1): a.plot([x0,x0+s*.27],[y0+.55,y0],c=G,lw=5,zorder=5,solid_capstyle='round')
for x0,y0 in((8.35,2.85),(8.6,3.3),(7.7,3.55),(4.4,3.5),(6.1,3.6),(9.3,3.4)): a.add_patch(Circle((x0,y0),.1,fc=R,zorder=6))
T(a,11.5,3.6,'A',size=32,weight='bold');arr(a,(11.3,3.3),(10.5,2.3))
a.plot([-2.5,-2.5],[7.3,7.7],c=G,lw=5)
for s in(1,-1):a.plot([-2.5,-2.5+s*.2],[7.3,6.95],c=G,lw=5)
T(a,-1.9,7.35,'antibody',ha='left',size=22);a.add_patch(Circle((-2.5,6.3),.14,fc=R));T(a,-1.9,6.3,'acetylcholine',ha='left',size=22);sv(f,'sb11-4')

# cytotoxic T cell
f,a=blank(10.5,8.4,(0,12.5),(0,10))
a.add_patch(Ellipse((6.2,9.3),11.5,6.4,fc='#d5e6f8',ec='#2b5a94',lw=3));a.add_patch(Ellipse((6.2,.4),11.5,7.4,fc='#f9dcd6',ec='#a8493c',lw=3))
T(a,6.2,9.3,'cytotoxic T cell',size=21);T(a,6.2,.9,'infected cell',size=21)
# TCR - MHC and CD8
a.plot([2.9,2.9],[7.1,5.5],c=P,lw=13,solid_capstyle='butt');a.plot([2.9,2.9],[3.4,5.1],c=O,lw=13,solid_capstyle='butt');a.add_patch(Circle((2.9,5.3),.2,fc='k',zorder=5));T(a,1.9,6.1,'TCR',size=18);T(a,1.65,4.45,'MHC I',size=18)
a.plot([3.9,3.9,3.12],[6.9,4.5,4.15],c=G,lw=10,solid_joinstyle='round');T(a,5.2,5.35,'C',size=32,weight='bold');arr(a,(4.85,5.35),(4.1,5.35))
# perforin pore
ytop=4.0
for x0 in(7.45,7.7,8.85,9.1): a.add_patch(FancyBboxPatch((x0-.1,3.1),.2,1.15,boxstyle='round,pad=.03',fc=R,ec='#6e1a15',lw=1.5,zorder=5))
a.add_patch(Rectangle((7.85,3.0),.85,1.3,fc='#fff',lw=0,zorder=4))
for x0,y0 in((6.6,7.3),(8.3,7.3)):
    a.add_patch(Circle((x0,y0),.6,fc='w',ec='#2b5a94',lw=2))
    for k in range(3): a.add_patch(Circle((x0+.3*np.cos(2.1*k),y0+.3*np.sin(2.1*k)),.13,fc='#f0b323',ec='#7a5a08',lw=1));a.add_patch(Rectangle((x0-.06+.28*np.cos(2.1*k+1),y0-.14+.28*np.sin(2.1*k+1)),.12,.28,fc=R,lw=0))
for x0,y0 in((8.1,5.6),(8.4,5.0),(8.25,4.3),(8.3,3.5),(8.2,2.7),(8.7,2.2),(7.8,2.1)): a.add_patch(Circle((x0,y0),.16,fc='#f0b323',ec='#7a5a08',lw=1.3,zorder=6))
T(a,10.6,4.75,'A',size=32,weight='bold');arr(a,(10.3,4.6),(9.3,3.9));T(a,9.9,1.9,'B',size=32,weight='bold');arr(a,(9.6,1.95),(8.95,2.15));sv(f,'sb12-2')
