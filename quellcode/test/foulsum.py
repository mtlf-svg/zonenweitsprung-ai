import json,sys,statistics as st
rows=[]
for f in sys.argv[1:]:
    for l in open(f):
        l=l.strip()
        if l.startswith('{'): rows.append(json.loads(l))
n=len(rows); print('Läufe',n)
meas=[r for r in rows if r['state'] in('clear','unclear','foul')]
print('mit Schätzung',len(meas),'| unbekannt',n-len(meas))
errs=[r['err'] for r in meas]
print('Fehler cm: Median %.1f, Mittel %.1f, |max| %.1f, |Fehler|<=5: %d/%d, <=8: %d/%d'%(st.median(errs),st.mean(errs),max(abs(e) for e in errs),sum(abs(e)<=5 for e in errs),len(errs),sum(abs(e)<=8 for e in errs),len(errs)))
wrong=[r for r in meas if (r['state']=='foul' and r['truth']<=0) or (r['state']=='clear' and r['truth']>0)]
print('falsche eindeutige Urteile',len(wrong),[ (r['cam'],r['seed'],r['truth'],r['state']) for r in wrong])
for s in('clear','unclear','foul'):
    sub=[r for r in meas if r['state']==s]; print(s,len(sub),'Wahrheit-Bereich',(min(r['truth'] for r in sub),max(r['truth'] for r in sub)) if sub else None)
cov=[abs(r['err'])<=r['u95'] for r in meas]; print('Fehler innerhalb u95: %d/%d'%(sum(cov),len(cov)))
for tr in sorted(set(r['truth'] for r in rows)):
    sub=[r for r in rows if r['truth']==tr]; print('Wahrheit %+d cm:'%tr, {s:sum(r['state']==s for r in sub) for s in('clear','unclear','foul','unknown')})
print('unbekannt nach Kamera',{c:sum(1 for r in rows if r['cam']==c and r['state']=='unknown') for c in sorted(set(r['cam'] for r in rows))})
print('Gründe',set(r['why'] for r in rows if r['state']=='unknown'))
