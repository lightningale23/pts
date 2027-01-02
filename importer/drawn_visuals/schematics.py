# part 2: chemistry, biology, physics, geology schematics
exec(open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'plots.py')).read().split('# susceptibility')[0])
from rdkit import Chem
from rdkit.Chem import AllChem
from rdkit.Chem.Draw import rdMolDraw2D
from PIL import Image
import io
def mol(smi,w=420,h=340,labels=None,coord=None,bl=46):
    m=Chem.MolFromSmiles(smi) if isinstance(smi,str) else smi
    if not m.GetNumConformers(): AllChem.Compute2DCoords(m)
    d=rdMolDraw2D.MolDraw2DCairo(w*2,h*2);o=d.drawOptions();o.fixedBondLength=bl*2;o.bondLineWidth=7;o.minFontSize=34;o.maxFontSize=38;o.useBWAtomPalette();o.padding=.05
    for i,l in (labels or {}).items(): o.atomLabels[i]=l
    d.DrawMolecule(rdMolDraw2D.PrepareMolForDrawing(m,kekulize=True,addChiralHs=False));d.FinishDrawing();im=Image.open(io.BytesIO(d.GetDrawingText())).convert('RGB');from PIL import ImageOps;return im.crop(ImageOps.invert(im).getbbox())
def put(a,im,x,y,w):
    h=w*im.height/im.width;a.imshow(np.asarray(im),extent=(x-w/2,x+w/2,y-h/2,y+h/2),zorder=1,interpolation='lanczos')
def done(f,a,xl,yl,n): a.set_xlim(*xl);a.set_ylim(*yl);a.set_aspect('equal');sv(f,n)
def T(a,x,y,s,**k): k={**dict(ha='center',va='center',size=19),**k};return a.text(x,y,s,**k)

# 1-pentene with labelled C-H bonds (drawn by hand)
f,a=blank(9,5.6,(-.8,7.6),(-2.4,3.5));P5=[(0,0),(1.7,1),(3.4,0),(5.1,1),(6.8,0)]
for i in range(4): a.plot(*zip(P5[i],P5[i+1]),c='k',lw=3.5,solid_capstyle='round')
u=np.array([1.7,1])/np.hypot(1.7,1);v=np.array([u[1],-u[0]])*.26;a.plot(*zip(u*.25+v,np.array(P5[1])-u*.25+v),c='k',lw=3.5,solid_capstyle='round')
for k,s,l,c_,dx in((1,1,'A',R,-.5),(3,1,'B',G,.5),(2,-1,'C',B,.5)):
    x0,y0=P5[k];a.plot([x0,x0],[y0,y0+1.45*s],c=c_,lw=5);T(a,x0,y0+1.85*s,'H',size=29);T(a,x0+dx,y0+.8*s,l,size=32,weight='bold',color=c_)
sv(f,'1bm7hh3')

# cyclobutene electrocyclic
def zig(a,pts,dbl,lw=3.4,side=1):
    for i in range(len(pts)-1):
        p_,q_=map(np.array,(pts[i],pts[i+1]));a.plot(*zip(p_,q_),c='k',lw=lw,solid_capstyle='round')
        if i in dbl: u=(q_-p_)/np.hypot(*(q_-p_));v=np.array([-u[1],u[0]])*.2*dbl[i];a.plot(*zip(p_+u*.16+v,q_-u*.16+v),c='k',lw=lw)
def chain(x,y,angs,L=1.05):
    o=[(x,y)]
    for t in angs: t=np.radians(t);o.append((o[-1][0]+L*np.cos(t),o[-1][1]+L*np.sin(t)))
    return o
f,a=blank(12,6.4,(0,12.6),(-.3,6.6))
s=1.15;x0,y0=1.35,2.9;zig(a,[(x0,y0),(x0,y0+s),(x0+s,y0+s),(x0+s,y0),(x0,y0)],{1:-1})
for sx,cx in((-1,x0),(1,x0+s)):       # both methyls on hashed bonds: cis
    for k in range(7): t=(k+1)/7.5;m=np.array([cx+sx*.72*t,y0-.72*t]);w=.03+.1*t;n_=np.array([1,sx*1.0])/2**.5*w;a.plot(*zip(m-n_*np.array([1,1]),m+n_),c='k',lw=2.6)
# E,Z above, E,E below
zig(a,chain(7.7,5.6,(-30,30,-30,30,90)),{1:-1,3:1});zig(a,chain(7.7,.9,(30,-30,30,-30,30)),{1:-1,3:-1})
arr(a,(3.9,3.9),(7.0,5.1),lw=2.6,ms=26);arr(a,(3.9,2.9),(7.0,1.6),lw=2.6,ms=26);T(a,5.3,5.05,'A',size=32,weight='bold');T(a,5.3,1.7,'B',size=32,weight='bold');sv(f,'r10-7')

# aromaticity
f,a=blank(12,6,(0,12.6),(-.2,6.1))
def ring(n,cx,cy,rot,dbl,L=1.35):
    r=L/2/np.sin(np.pi/n);P_=[np.array([cx+r*np.cos(np.radians(rot+360*k/n)),cy+r*np.sin(np.radians(rot+360*k/n))]) for k in range(n)];o=np.array([cx,cy])
    a.add_patch(Polygon(P_,fill=False,ec='k',lw=3.6,joinstyle='round'))
    for k in dbl:
        p_,q_=P_[k],P_[(k+1)%n];m=(p_+q_)/2;sh_=(o-m)/np.hypot(*(o-m))*.22;u=(q_-p_)/L;a.plot(*zip(p_+u*.2+sh_,q_-u*.2+sh_),c='k',lw=3.6)
ring(6,2.1,4.35,90,(0,2,4));ring(4,6.3,4.35,45,(0,2));ring(6,10.5,4.35,90,(1,4))
for x_,l,n_ in((2.1,'A','1. Aromatic'),(6.3,'B','2. Antiaromatic'),(10.5,'C','3. Nonaromatic')): T(a,x_,2.25,l,size=32,weight='bold');T(a,x_,.45,n_,size=25)
a.plot([.2,12.4],[1.35,1.35],c='#999',lw=1.8);sv(f,'r12-1')

# Stille cycle
def arcs(a,angs,r,c='k'):   # clockwise cycle arrows, [start, end] in degrees
    for s,e in angs: t=np.radians(np.linspace(s,e,80));a.plot(r*np.cos(t[:-4]),r*np.sin(t[:-4]),c=c,lw=3.2);arr(a,(r*np.cos(t[-6]),r*np.sin(t[-6])),(r*np.cos(t[-1]),r*np.sin(t[-1])),c,3.2,30)
def side(a,r,t,p,into,rad,**k):   # curved arrow between a point on the circle and a reagent
    t=np.radians(t);q=(r*np.cos(t),r*np.sin(t));arr(a,p if into else q,q if into else p,lw=2.4,ms=24,cs=f'arc3,rad={rad}')
def pd(x,y,g1,g2):
    T(a,x,y,'L₂Pd',size=27)
    for s_,g in((1,g1),(-1,g2)): a.plot([x+.78,x+1.15],[y+.2*s_,y+.52*s_],c='k',lw=2.8);T(a,x+1.3,y+.78*s_,g,size=26,ha='left')
f,a=blank(11.5,10,(-6.1,7.4),(-5.6,5.9));r=3.7
arcs(a,[(70,17),(-17,-68),(-114,-250)],r)
T(a,0,3.7,'L₂Pd⁰',size=27);pd(3.7,0,'R','X');pd(-.3,-3.7,'R','R′')
T(a,6.3,0,'A',size=34,weight='bold',color=R);T(a,2.35,-1.7,'B',size=34,weight='bold',color=R)
side(a,r,45,(4.0,4.7),1,.25);T(a,4.3,5.1,'R–X',size=25)
side(a,r,-36,(4.9,-2.35),1,.12);T(a,6.15,-2.4,'R′–SnBu₃',size=23)
side(a,r,-48,(4.3,-4.4),0,.3);T(a,5.1,-4.85,'X–SnBu₃',size=23)
side(a,r,163,(-5.0,2.9),0,.3);T(a,-5.1,3.35,'R–R′',size=25);sv(f,'r12-7')

# acetic acid cycle
f,a=blank(11.8,9.6,(-10.3,6.8),(-6.3,7.2));r=4.0;q_=r/2**.5
arcs(a,[(122,57),(35,-34),(-58,-121),(-146,-214)],r)
for x_,y_,s_ in((-q_,q_,'[Rh(CO)₂I₂]⁻'),(q_,q_,'[CH₃Rh(CO)₂I₃]⁻'),(q_,-q_,'[CH₃CO–Rh(CO)I₃]⁻'),(-q_,-q_,'[CH₃CO–Rh(CO)₂I₃]⁻')): T(a,x_*1.06,y_,s_,size=21)
for l,x,y in(('a',0,3.35),('b',4.6,0),('c',-3.35,0)): T(a,x,y,l,size=34,weight='bold',color=R)
side(a,r,-88,(1.5,-5.5),1,.3);T(a,2.0,-5.75,'CO',size=23)
side(a,r,92,(-1.5,5.7),1,.25);T(a,-2.2,6.1,'CH₃I',size=24)
side(a,r,172,(-6.1,1.1),0,.25);T(a,-7.3,1.25,'CH₃COI',size=24)
arr(a,(-7.3,1.8),(-7.3,4.1),lw=2.4,ms=24);T(a,-8.5,2.9,'+ H₂O',size=21)
T(a,-7.3,4.7,'β + α',size=32,weight='bold',color=B)
arr(a,(-7.3,5.3),(-3.3,6.15),lw=2.4,ms=24,cs='arc3,rad=-.3');T(a,-6.1,6.85,'α + CH₃OH',size=21);sv(f,'ncb-2')

# dodecaborate anion B12Cl12
g=(1+5**.5)/2;ic=np.array([(0,s,t*g) for s in(1,-1) for t in(1,-1)]+[(s,t*g,0) for s in(1,-1) for t in(1,-1)]+[(t*g,0,s) for s in(1,-1) for t in(1,-1)],float)

def turn(ax_,ay):
    Rx=np.array([[1,0,0],[0,np.cos(ax_),-np.sin(ax_)],[0,np.sin(ax_),np.cos(ax_)]]);Ry=np.array([[np.cos(ay),0,np.sin(ay)],[0,1,0],[-np.sin(ay),0,np.cos(ay)]]);return ic@Rx.T@Ry.T
def room(t):      # the view where the 24 balls overlap least
    v=np.r_[turn(*t),turn(*t)*1.95][:,:2];return min(np.hypot(*(v[m_]-v[n_])) for m_ in range(24) for n_ in range(m_))
q=turn(*max(((u_,w_) for u_ in np.arange(0,1.6,.04) for w_ in np.arange(0,1.6,.04)),key=room));cl=q*1.95
f,a=blank(8,8,(-4.5,4.5),(-4.5,4.5))
for i in range(12):
    for j in range(i): 
        if np.linalg.norm(q[i]-q[j])<2.1: a.plot(*zip(q[i][:2],q[j][:2]),c='#c98a8a',lw=3.5,zorder=5+(q[i][2]+q[j][2])/2)
    a.plot(*zip(q[i][:2],cl[i][:2]),c='#777',lw=4,zorder=5+1.4*q[i][2])
for i in range(12):
    a.add_patch(Circle(q[i][:2],.34,fc='#f0a8a0',ec='#8a3a34',lw=1.5,zorder=6+q[i][2]));a.add_patch(Circle(cl[i][:2],.42,fc='#7fce7a',ec='#2e6b2b',lw=1.5,zorder=6+cl[i][2]));T(a,*cl[i][:2],'Cl',size=16,zorder=6.01+cl[i][2],clip_on=False)
i,d_=max(((k,np.array([np.cos(w),np.sin(w)])) for k in range(12) if q[k][2]>0 for w in np.linspace(0,6.28,60)),key=lambda t:min(np.hypot(*(q[t[0]][:2]+t[1]*v_-o_)) for v_ in(1.1,1.7,2.3,2.9) for o_ in np.r_[np.delete(q,t[0],0),cl][:,:2]));arr(a,tuple(q[i][:2]+d_*2.5),tuple(q[i][:2]+d_*.38),'k',3.6,30);a.patches[-1].set_zorder(20);sv(f,'r13-19')

# Ru SO2
f,a=blank(14,6.4,(-.4,18.3),(-.7,6.6))
def brk(x,s,y0=-.2,y1=5.9): a.plot([x+s*.35,x,x,x+s*.35],[y0,y0,y1,y1],c='k',lw=3.2,solid_joinstyle='miter')
def db(p,q,o=.09,**k):
    p,q=map(np.array,(p,q));u=(q-p)/np.hypot(*(q-p));v=np.array([-u[1],u[0]])*o
    for s_ in(1,-1): a.plot(*zip(p+v*s_,q+v*s_),c='k',lw=2.8)
def ru(x,top):
    y=2.3;T(a,x,y,'Ru',size=29,weight='bold');S_,O_='#a07a00',R
    for sx in(-1,1):
        for sy in(-1,1): a.plot([x+sx*.5,x+sx*1.15],[y+sy*.28,y+sy*.66],c='k',lw=2.8);T(a,x+sx*1.3,y+sy*.9,'NH₃' if sx>0 else 'H₃N',size=23,ha='left' if sx>0 else 'right')
    a.plot([x,x],[y-.45,y-1.2],c='k',lw=2.8);T(a,x,y-1.6,'OH₂',size=23);a.plot([x,x],[y+.45,y+1.2],c='k',lw=2.8)
    if top=='S':
        T(a,x,y+1.6,'S',size=28,color=S_)
        for s_ in(1,-1): db((x+s_*.33,y+1.8),(x+s_*.98,y+2.35));T(a,x+s_*1.3,y+2.65,'O',size=27,color=O_)
    else: T(a,x,y+1.6,'O',size=27,color=O_);a.plot([x+.33,x+.95],[y+1.8,y+2.3],c='k',lw=2.8);T(a,x+1.25,y+2.6,'S',size=28,color=S_);db((x+1.6,y+2.5),(x+2.25,y+2.15));T(a,x+2.58,y+1.95,'O',size=27,color=O_)
    brk(x-2.95,1);brk(x+3.05,-1);T(a,x+3.5,5.85,'2+',size=23)
ru(3,'S');ru(14.3,'O');arr(a,(7.0,3.15),(10.8,3.15),lw=2.8,ms=28);arr(a,(10.8,2.55),(7.0,2.55),lw=2.8,ms=28);T(a,8.9,3.75,'step 1 (light)',size=22);T(a,8.9,1.95,'step 2 (heat)',size=22);sv(f,'sb14-4')

# neutrinoless double beta
f,a=blank(9,6.6,(0,10),(0,7.2))
def wig(p,q,n=7,A=.13,c=B):
    p,q=map(np.array,(p,q));t=np.linspace(0,1,400);d=q-p;nn=np.array([-d[1],d[0]])/np.hypot(*d);xy=p+np.outer(t,d)+np.outer(A*np.sin(2*np.pi*n*t),nn);a.plot(*xy.T,c=c,lw=2.6)
def ln(p,q,c='k'):
    a.plot(*zip(p,q),c=c,lw=2.6);m=(np.array(p)*.45+np.array(q)*.55);d=(np.array(q)-p)*.01;arr(a,tuple(m-d),tuple(m+d),c,2,24)
for y,s in((6.3,1),(.9,-1)):
    ln((.9,y),(4,y));ln((4,y),(9,y));T(a,.5,y,'n',size=26);T(a,9.4,y,'p',size=26);wig((4,y),(5.4,y-s*1.75));ln((5.4,y-s*1.75),(9,y-s*1.35));T(a,9.45,y-s*1.35,'e⁻',size=26)
a.plot([5.4,5.4],[4.55,2.65],c='k',lw=2.6);T(a,5.4,3.6,'×',size=35);T(a,5.95,3.6,'ν',size=28);sv(f,'r13-23')

# ion exchange resin
f,a=blank(8.6,6.4,(0,10),(0,7.4));a.add_patch(Rectangle((.5,.3),6.2,6.8,fc='#f3f7fb',ec='#333',lw=3))
rg=np.random.default_rng(3)
def blob(x,y,s,c,ch,n=5):
    t=np.linspace(0,2*np.pi,80);r=s*(1+.14*np.sin(3*t+x)+.08*np.sin(5*t+y));a.fill(x+r*np.cos(t),y+r*np.sin(t),fc=c,ec='#333',lw=1.8,zorder=4)
    for k in range(n): w=2*np.pi*k/n+.4;T(a,x+.56*s*np.cos(w),y+.56*s*np.sin(w),ch,size=18,weight='bold',zorder=5)
for x,y in((1.75,5.8),(4.1,5.6),(1.8,3.5),(4.2,3.1),(2.0,1.3),(4.6,1.4)):
    a.add_patch(Circle((x,y),.68,fc='#c9ccd2',ec='#333',lw=1.8))
    for k in range(8): w=2*np.pi*k/8;a.add_patch(Circle((x+.72*np.cos(w),y+.72*np.sin(w)),.17,fc='#f7b5ae',ec=R,lw=1,zorder=3));T(a,x+.72*np.cos(w),y+.72*np.sin(w),'+',size=15,weight='bold',zorder=6)
for x,y in((2.95,4.9),(3.0,2.5),(5.4,4.5),(5.75,2.1)): blob(x,y,.5,'#9fc3ee','−')
for x,y,c,t_ in((7.5,5.3,'#c9ccd2','bead'),(7.5,3.5,'#9fc3ee','protein')): a.add_patch(Circle((x,y),.3,fc=c,ec='#333',lw=1.5));T(a,8.0,y,t_,ha='left')
sv(f,'1mls1xa')

# antibodies
f,a=blank(13,5.6,(-.5,17.8),(-.9,6.6))
def ab(x,y,ang,s=1,c=B,lc='#9fc3ee'):
    t=np.radians(ang);M=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]])
    def L(p,q,c,w): p,q=(M@np.array(v)*s+[x,y] for v in(p,q));a.plot(*zip(p,q),c=c,lw=w*s,solid_capstyle='round')
    for d in(-1,1): L((d*.14,-.9),(d*.14,.05),c,7);L((d*.18,.15),(d*.95,1.0),c,7);L((d*.48,.08),(d*1.2,.88),lc,6)
ab(1.5,3.1,0,1.25);T(a,1.5,6.2,'IgG',size=24)
for k in range(5): t=72*k+90;ab(6.1+1.55*np.cos(np.radians(t)),3+1.55*np.sin(np.radians(t)),t-90,.95,P,'#cdb3e2')
for k in ():
    if k!=2: w=np.radians([72*k+54-10,72*k+54+10]);a.plot(6.1+.95*np.cos(w),3+.95*np.sin(w),c='k',lw=2)
a.add_patch(Ellipse((6.1,2.1),.95,.38,fc='#f2c14e',ec='k',lw=1.5,zorder=5))
ab(10.4,3,90,.95,G,'#a9d8b7');ab(12.5,3,-90,.95,G,'#a9d8b7');a.add_patch(Ellipse((11.45,3),.7,.42,fc='#f2c14e',ec='k',lw=1.5,zorder=5))
ab(15.6,3.1,0,1.25,O,'#f6d2a0');T(a,15.6,6.2,'IgE',size=24)
T(a,6.1,-.5,'A',size=32,weight='bold');arr(a,(6.1,-.1),(6.1,1.85),lw=2);T(a,11.45,.9,'A',size=32,weight='bold');arr(a,(11.45,1.3),(11.45,2.72),lw=2);T(a,4.1,6.2,'B',size=32,weight='bold');T(a,11.45,6.2,'C',size=32,weight='bold');sv(f,'1r61b55')

# lithium aluminate polymer (Cole et al. 2014, Organometallics, doi 10.1021/om500271p), redrawn after Argonne's own picture
f,a=blank(13,7.7,(-6.4,8.2),(-4.3,4.3));L=lambda p,q,**k:a.plot(*zip(p,q),**{**dict(c='k',lw=3.2),**k})
def bond(p,q,i=.36,o=.3,**k):
    p,q=map(np.array,(p,q));u=(q-p)/np.hypot(*(q-p));L(tuple(p+i*u),tuple(q-o*u),**k)
def to_li(h): arr(a,tuple(np.array(h)*.9),tuple(np.array(h)/np.hypot(*h)*.62),P,2.4,20,ls='-')
T(a,0,0,'Li⁺',size=32,weight='bold',color=P)
def to_li(h): h=np.array(h,float);u=h/np.hypot(*h);arr(a,tuple(h-u*.42),tuple(u*.78),P,3,26)
T(a,-4.6,0,'Al',size=31,weight='bold');a.add_patch(Circle((-4.6,0),.66,fill=False,ec=R,lw=3.5))
for s in(1,-1):
    c=(-2.9,2.35*s);T(a,*c,'C',size=29);bond((-4.6,0),c,.68,.42);h=(-1.5,1.6*s);T(a,*h,'H',size=27);bond(c,h,.4,.4);to_li(h)
    for q in((-3.3,3.7*s),(-1.7,3.3*s)): T(a,*q,'H',size=27);bond(c,q,.4,.4)
    bond((-4.6,0),(-6.1,1.1*s),.68,.0)
c=(3.6,0);T(a,*c,'C',size=29)
for s in(1,-1): h=(1.9,1.35*s);T(a,*h,'H',size=27);bond(c,h,.4,.4);to_li(h)
T(a,3.6,1.7,'H',size=27);bond(c,(3.6,1.7),.42,.42);T(a,6.0,0,'Al',size=31,weight='bold');bond(c,(6.0,0),.42,.55)
for q in((7.9,0),(6.95,1.65),(6.95,-1.65)): bond((6.0,0),q,.55,0)
a.set_xlim(-6.4,8.2);a.set_ylim(-4.3,4.3);sv(f,'r12-12')
