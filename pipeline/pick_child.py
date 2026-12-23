"""Choose the most typical, most complete child for each age and sex: whole lungs, every organ outlined, volumes nearest the group's median."""
import json,glob,os,re,numpy as np,pydicom,concurrent.futures as F
from collections import defaultdict
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/raw/ped/all/'
CORE=['Heart','Lung_L','Lung_R','Liver','Spleen','Kidney Left','Kidney Right','Stomach','Pancreas','Large Intestine','Small Intestine','Bones']
MORE=['Bladder','Thymus','Gall Bladder','Duodenum','Esophagus','Rectum','Adrenal Left','Adrenal Right','Femoral Head Lef','Femoral Head Rig','Spinal Canal']
def read(p):
    ds=pydicom.dcmread(p);N={q.ROINumber:q.ROIName for q in ds.StructureSetROISequence};o={}
    for q in ds.ROIContourSequence:
        n=N[q.ReferencedROINumber]
        if n not in CORE+MORE+['Prostate','UteroCervix'] or 'ContourSequence' not in q: continue
        A=defaultdict(float)
        for c in q.ContourSequence:
            a=np.array(c.ContourData,'f8').reshape(-1,3);x,y=a[:,0],a[:,1];A[round(a[0,2],2)]+=abs(np.dot(x,np.roll(y,1))-np.dot(y,np.roll(x,1)))/2
        z=sorted(A);d=np.diff(z)
        if len(z)>2: st=float(np.median(d)); o[n]=(sum(A.values())*st/1e3,z[-1]-z[0],st,int((d>1.6*st).sum()),A[z[-1]]/max(A.values()))
    return os.path.basename(p)[:-4],o
if __name__=='__main__':
    with F.ProcessPoolExecutor(6) as ex: D=dict(ex.map(read,glob.glob(R+'*.dcm'),chunksize=2))
    G=defaultdict(dict)
    for k,o in D.items(): G[re.match(r'\d+[MF]',k)[0]][k]=o
    for g in sorted(G,key=lambda g:(int(g[:-1]),g[-1])):
        med={n:np.median([o[n][0] for o in G[g].values() if n in o] or [1]) for n in CORE}; S=[]
        for k,o in G[g].items():
            miss=[n for n in CORE+MORE+(['Prostate'] if g[-1]=='M' else ['UteroCervix']) if n not in o]; dev={n:o[n][0]/med[n] for n in CORE if n in o}
            cut=max([o[n][4] for n in ('Lung_L','Lung_R') if n in o] or [1]); gaps=sum(o[n][3] for n in o if n!='Bones')
            s=6*sum(n in CORE for n in miss)+.7*len(miss)+4*max(0,cut-.15)+sum(abs(np.log(v)) for n,v in dev.items() if 'Intest' not in n and n!='Stomach')*.5+gaps*.2
            S.append((s,k,cut,miss,{n[:9]:round(v,1) for n,v in dev.items() if not .6<v<1.6},o.get('Liver',(0,0,0))[2]))
        print(g,len(S),{n[:8]:round(v) for n,v in med.items()})
        for s,k,cut,miss,odd,st in sorted(S)[:4]: print('  %.1f %s lung-top %.2f step %.1f missing %s odd %s'%(s,k,cut,st,miss,odd))
