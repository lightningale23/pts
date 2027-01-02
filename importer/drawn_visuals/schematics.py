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
def T(a,x,y,s,**k): k={**dict(ha='center',va='center',size=15),**k};return a.text(x,y,s,**k)

# 1-pentene with labelled C-H bonds (drawn by hand)
f,a=blank(9,5,(-1,9.6),(-1.6,3.6));P5=[(0,0),(1.7,1),(3.4,0),(5.1,1),(6.8,0)]
for i in range(4): a.plot(*zip(P5[i],P5[i+1]),c='k',lw=3)
a.plot([.18,1.72],[-.22,.7],c='k',lw=3)
for p,q,l,c,lp in(((1.7,1),(1.7,2.5),'A',R,(1.15,1.8)),((5.1,1),(5.1,2.5),'B',G,(5.65,1.8)),((3.4,0),(3.4,-1.2),'C',B,(3.95,-.65))):
    a.plot(*zip(p,q),c=c,lw=4);T(a,q[0],q[1]+(.35 if q[1]>0 else -.3),'H',size=22);T(a,*lp,l,size=24,weight='bold',color=c)
sv(f,'1bm7hh3')

# cyclobutene electrocyclic
f,a=plt.subplots(figsize=(11,6));a.axis('off')
put(a,mol('C[C@H]1C=C[C@H]1C'),2,3,2);put(a,mol('C/C=C\\C=C\\C',520,300),9.4,4.9,3.9);put(a,mol('C/C=C/C=C/C',520,300),9.4,1.1,4.4)
arr(a,(4,3.5),(6.8,4.9));arr(a,(4,2.5),(6.8,1.1));T(a,5.2,4.75,'A',size=24,weight='bold');T(a,5.2,1.3,'B',size=24,weight='bold');done(f,a,(0,12),(-.4,6.4),'r10-7')

# aromaticity
f,a=plt.subplots(figsize=(11,5.6));a.axis('off')
for i,(s,l) in enumerate((('c1ccccc1','A'),('C1=CC=C1','B'),('C1=CCC=CC1','C'))): put(a,mol(s),2+4*i,4,(2.3,1.5,2.3)[i]);T(a,2+4*i,2.2,l,size=24,weight='bold')
for i,l in enumerate(('1. Aromatic','2. Antiaromatic','3. Nonaromatic')): T(a,2+4*i,.9,l,size=18)
a.plot([.3,11.7],[1.5,1.5],c='#999',lw=1.5);done(f,a,(0,12),(.3,5.6),'r12-1')

# Stille cycle
f,a=blank(9.4,8.6,(-5.6,5.6),(-5,5.2));r=3.1
def cyc(a,angs,r,c='k',**k):
    for s,e in angs:
        s,e=np.radians([s,e]);p=(r*np.cos(s),r*np.sin(s));q=(r*np.cos(e),r*np.sin(e));arr(a,p,q,c,2.6,24,cs='arc3,rad=%g'%(-np.tan((s-e)/4)))
cyc(a,[(70,16),(-20,-60),(-115,-250)],r)
bx=dict(fc='w',ec='none',pad=3)
T(a,0,3.1,'L₂Pd⁰',size=20);T(a,3.15,0,'L₂Pd',size=20);T(a,4.35,.55,'R',size=20);T(a,4.35,-.55,'X',size=20);a.plot([3.85,4.15],[.15,.45],c='k',lw=2);a.plot([3.85,4.15],[-.15,-.45],c='k',lw=2)
T(a,5.15,0,'A',size=26,weight='bold',color=R);T(a,-.3,-3.1,'L₂Pd',size=20);T(a,.95,-2.6,'R',size=20);T(a,.95,-3.6,"R'",size=20);a.plot([.42,.72],[-2.95,-2.7],c='k',lw=2);a.plot([.42,.72],[-3.25,-3.5],c='k',lw=2)
arr(a,(3.6,4.1),(2.05,2.45),cs='arc3,rad=.25');T(a,4.1,4.3,'R–X',size=18)
arr(a,(4.1,-1.9),(2.55,-1.75),cs='arc3,rad=.15');T(a,5.1,-1.9,"R'–SnBu₃",size=17)
arr(a,(2.45,-1.9),(3.6,-3.6),cs='arc3,rad=.25');T(a,4.1,-4.0,'X–SnBu₃',size=17);T(a,2.0,-1.2,'B',size=26,weight='bold',color=R)
arr(a,(-2.95,1.0),(-4.3,2.3),cs='arc3,rad=.25');T(a,-4.5,2.7,"R–R'",size=18);sv(f,'r12-7')

# acetic acid cycle
f,a=blank(11,9,(-6.6,6.6),(-5.2,5.4));r=3.3
cyc(a,[(128,52),(38,-38),(-52,-118),(-142,-218)],r)
T(a,-3.1,1.0+1.6,'[Rh(CO)₂I₂]⁻',size=17,bbox=bx);T(a,3.1,2.6,'[CH₃Rh(CO)₂I₃]⁻',size=17,bbox=bx);T(a,3.1,-2.6,'[CH₃CO–Rh(CO)I₃]⁻',size=17,bbox=bx);T(a,-3.1,-2.6,'[CH₃CO–Rh(CO)₂I₃]⁻',size=17,bbox=bx)
for l,x,y in(('a',0,2.9),('b',3.75,0),('c',-3.8,-.3)): T(a,x,y,l,size=26,weight='bold',color=R)
arr(a,(1.6,-4.7),(0,-3.45),cs='arc3,rad=.25');T(a,2.1,-4.85,'CO',size=17)
arr(a,(-1.1,4.6),(.1,3.35),cs='arc3,rad=-.0');T(a,-1.5,4.95,'CH₃I',size=18)
arr(a,(-3.2,.3),(-4.6,1.0),cs='arc3,rad=.2');T(a,-5.45,1.15,'CH₃COI',size=17)
T(a,-6.3,2.4,'+ H₂O',size=16);arr(a,(-5.5,1.5),(-5.5,3.5));T(a,-5.5,4.0,'β + α',size=24,weight='bold',color=B)
arr(a,(-4.8,4.2),(-2.2,5.0),cs='arc3,rad=-.15');T(a,-3.8,5.2,'α + CH₃OH',size=15);sv(f,'ncb-2')

# dodecaborate anion B12Cl12
g=(1+5**.5)/2;ic=np.array([(0,s,t*g) for s in(1,-1) for t in(1,-1)]+[(s,t*g,0) for s in(1,-1) for t in(1,-1)]+[(t*g,0,s) for s in(1,-1) for t in(1,-1)],float)
ax_,ay=.22,.2;Rx=np.array([[1,0,0],[0,np.cos(ax_),-np.sin(ax_)],[0,np.sin(ax_),np.cos(ax_)]]);Ry=np.array([[np.cos(ay),0,np.sin(ay)],[0,1,0],[-np.sin(ay),0,np.cos(ay)]]);q=ic@Rx.T@Ry.T;cl=q*1.95
f,a=blank(7.6,7.6,(-4.6,5.2),(-4.4,4.4))
for i in range(12):
    for j in range(i): 
        if np.linalg.norm(q[i]-q[j])<2.1: a.plot(*zip(q[i][:2],q[j][:2]),c='#c98a8a',lw=3.5,zorder=5+(q[i][2]+q[j][2])/2)
    a.plot(*zip(q[i][:2],cl[i][:2]),c='#777',lw=4,zorder=5+1.4*q[i][2])
for i in range(12):
    a.add_patch(Circle(q[i][:2],.34,fc='#f0a8a0',ec='#8a3a34',lw=1.5,zorder=6+q[i][2]));a.add_patch(Circle(cl[i][:2],.42,fc='#7fce7a',ec='#2e6b2b',lw=1.5,zorder=6+cl[i][2]));T(a,*cl[i][:2],'Cl',size=13,zorder=6.01+cl[i][2],clip_on=False)
i=min(range(12),key=lambda k:q[k][0]+q[k][1]);arr(a,(q[i][0]-3.6,q[i][1]+.05),(q[i][0]-.36,q[i][1]),'k',3,26);a.patches[-1].set_zorder(20);sv(f,'r13-19')

# Ru SO2
f,a=blank(13,5.4,(0,17),(-.9,5.9))
def ru(x,top):
    T(a,x,2.5,'Ru',size=21,weight='bold')
    for dx,dy,l in((-1.35,.75,'H₃N'),(1.35,.75,'NH₃'),(-1.35,-.75,'H₃N'),(1.35,-.75,'NH₃')): a.plot([x+.3*dx,x+.66*dx],[2.5+.3*dy,2.5+.72*dy],c='k',lw=2);T(a,x+dx,2.5+dy*1.1,l,size=15)
    a.plot([x,x],[2.1,1.3],c='k',lw=2);T(a,x,.95,'OH₂',size=16);a.plot([x,x],[2.9,3.6],c='k',lw=2)
    if top=='S':
        T(a,x,3.9,'S',size=19,color='#a07a00')
        for s in(1,-1):
            for o in(-.07,.07):a.plot([x+s*.25+o*.5,x+s*.85+o*.5],[4.05-o*s,4.5-o*s],c='k',lw=1.8)
            T(a,x+s*1.08,4.72,'O',size=18,color=R)
    else:
        T(a,x,3.9,'O',size=18,color=R);a.plot([x+.2,x+.75],[4.05,4.45],c='k',lw=1.8);T(a,x+.98,4.65,'S',size=19,color='#a07a00')
        for o in(-.07,.07):a.plot([x+1.23,x+1.85],[4.62+o,4.3+o],c='k',lw=1.8)
        T(a,x+2.1,4.15,'O',size=18,color=R)
    for s,t in((-1,'['),(1,']')): T(a,x+s*2.35,2.75,t,size=90,weight='ultralight')
    T(a,x+2.75,5.0,'2+',size=17)
ru(3,'S');ru(12.6,'O');arr(a,(6.2,2.9),(9.7,2.9));arr(a,(9.7,2.4),(6.2,2.4));T(a,7.95,3.35,'step 1 (light)',size=16);T(a,7.95,1.95,'step 2 (heat)',size=16);sv(f,'sb14-4')

# neutrinoless double beta
f,a=blank(9,6.6,(0,10),(0,7.2))
def wig(p,q,n=7,A=.13,c=B):
    p,q=map(np.array,(p,q));t=np.linspace(0,1,400);d=q-p;nn=np.array([-d[1],d[0]])/np.hypot(*d);xy=p+np.outer(t,d)+np.outer(A*np.sin(2*np.pi*n*t),nn);a.plot(*xy.T,c=c,lw=2.6)
def ln(p,q,c='k'):
    a.plot(*zip(p,q),c=c,lw=2.6);m=(np.array(p)*.45+np.array(q)*.55);d=(np.array(q)-p)*.01;arr(a,tuple(m-d),tuple(m+d),c,2,24)
for y,s in((6.3,1),(.9,-1)):
    ln((.9,y),(4,y));ln((4,y),(9,y));T(a,.5,y,'n',size=21);T(a,9.4,y,'p',size=21);wig((4,y),(5.4,y-s*1.75));ln((5.4,y-s*1.75),(9,y-s*1.35));T(a,9.45,y-s*1.35,'e⁻',size=21)
a.plot([5.4,5.4],[4.55,2.65],c='k',lw=2.6);T(a,5.4,3.6,'×',size=28);T(a,5.95,3.6,'ν',size=22);sv(f,'r13-23')

# ion exchange resin
f,a=blank(8.6,6.4,(0,10),(0,7.4));a.add_patch(Rectangle((.5,.3),6.2,6.8,fc='#f3f7fb',ec='#333',lw=3))
rg=np.random.default_rng(3)
def blob(x,y,s,c,ch,n=5):
    t=np.linspace(0,2*np.pi,80);r=s*(1+.14*np.sin(3*t+x)+.08*np.sin(5*t+y));a.fill(x+r*np.cos(t),y+r*np.sin(t),fc=c,ec='#333',lw=1.8,zorder=4)
    for k in range(n): w=2*np.pi*k/n+.4;T(a,x+.56*s*np.cos(w),y+.56*s*np.sin(w),ch,size=14,weight='bold',zorder=5)
for x,y in((1.75,5.8),(4.1,5.6),(1.8,3.5),(4.2,3.1),(2.0,1.3),(4.6,1.4)):
    a.add_patch(Circle((x,y),.68,fc='#c9ccd2',ec='#333',lw=1.8))
    for k in range(8): w=2*np.pi*k/8;a.add_patch(Circle((x+.72*np.cos(w),y+.72*np.sin(w)),.17,fc='#f7b5ae',ec=R,lw=1,zorder=3));T(a,x+.72*np.cos(w),y+.72*np.sin(w),'+',size=12,weight='bold',zorder=6)
for x,y in((2.95,4.9),(3.0,2.5),(5.4,4.5),(5.75,2.1)): blob(x,y,.5,'#9fc3ee','−')
for x,y,c,t_ in((7.5,5.3,'#c9ccd2','bead'),(7.5,3.5,'#9fc3ee','protein')): a.add_patch(Circle((x,y),.3,fc=c,ec='#333',lw=1.5));T(a,8.0,y,t_,ha='left')
sv(f,'1mls1xa')

# antibodies
f,a=blank(13,5.6,(-.5,17.8),(-.9,6.6))
def ab(x,y,ang,s=1,c=B,lc='#9fc3ee'):
    t=np.radians(ang);M=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]])
    def L(p,q,c,w): p,q=(M@np.array(v)*s+[x,y] for v in(p,q));a.plot(*zip(p,q),c=c,lw=w*s,solid_capstyle='round')
    for d in(-1,1): L((d*.14,-.9),(d*.14,.05),c,7);L((d*.18,.15),(d*.95,1.0),c,7);L((d*.48,.08),(d*1.2,.88),lc,6)
ab(1.5,3.1,0,1.25);T(a,1.5,5.2,'IgG',size=19)
for k in range(5): t=72*k+90;ab(6.1+1.55*np.cos(np.radians(t)),3+1.55*np.sin(np.radians(t)),t-90,.95,P,'#cdb3e2')
for k in ():
    if k!=2: w=np.radians([72*k+54-10,72*k+54+10]);a.plot(6.1+.95*np.cos(w),3+.95*np.sin(w),c='k',lw=2)
a.add_patch(Ellipse((6.1,2.1),.95,.38,fc='#f2c14e',ec='k',lw=1.5,zorder=5))
ab(10.4,3,90,.95,G,'#a9d8b7');ab(12.5,3,-90,.95,G,'#a9d8b7');a.add_patch(Ellipse((11.45,3),.7,.42,fc='#f2c14e',ec='k',lw=1.5,zorder=5))
ab(15.6,3.1,0,1.25,O,'#f6d2a0');T(a,15.6,5.2,'IgE',size=19)
T(a,6.1,-.5,'A',size=26,weight='bold');arr(a,(6.1,-.1),(6.1,1.85),lw=2);T(a,11.45,.9,'A',size=26,weight='bold');arr(a,(11.45,1.3),(11.45,2.72),lw=2);T(a,4.1,5.9,'B',size=26,weight='bold');T(a,11.45,5.2,'C',size=26,weight='bold');sv(f,'1r61b55')

# lithium aluminate polymer (Cole et al. 2014, Organometallics, doi 10.1021/om500271p), redrawn after Argonne's own picture
f,a=blank(12.5,6.4,(-5.2,10),(-3.9,3.9));L=lambda p,q,**k:a.plot(*zip(p,q),**{**dict(c='k',lw=2.6),**k})
def bond(p,q,i=.36,o=.3,**k):
    p,q=map(np.array,(p,q));u=(q-p)/np.hypot(*(q-p));L(tuple(p+i*u),tuple(q-o*u),**k)
def to_li(h): arr(a,tuple(np.array(h)*.9),tuple(np.array(h)/np.hypot(*h)*.62),P,2.4,20,ls='-')
T(a,0,0,'Li⁺',size=24,weight='bold',color=P)
T(a,-3.6,0,'Al',size=24,weight='bold');a.add_patch(Circle((-3.6,0),.58,fill=False,ec=R,lw=3))
for s in(1,-1):
    c=(-2.0,2.0*s);T(a,*c,'C',size=22);bond((-3.6,0),c,.62);h=(-.95,1.15*s);T(a,*h,'H',size=20);bond(c,h);to_li((-.72,.87*s))
    for q in((-2.5,3.1*s),(-1.1,2.75*s)): T(a,*q,'H',size=20);bond(c,q)
    bond((-3.6,0),(-4.9,1.0*s),.62,.0)
c=(3.1,0);T(a,*c,'C',size=22)
for s in(1,-1): h=(1.75,1.1*s);T(a,*h,'H',size=20);bond(c,h);to_li((1.45,.91*s))
T(a,3.1,1.45,'H',size=20);bond(c,(3.1,1.45));T(a,5.3,0,'Al',size=24,weight='bold');bond(c,(5.3,0),.36,.42)
for q in((6.9,0),(6.1,1.4),(6.1,-1.4)): bond((5.3,0),q,.45,0)
sv(f,'r12-12')
