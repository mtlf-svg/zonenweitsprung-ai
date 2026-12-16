import sys, json
rows=[]
for l in open(sys.argv[1]):
    l=l.strip()
    if not l.startswith('{'): continue
    try: rows.append(json.loads(l))
    except: pass
rows.sort(key=lambda r:r['name'])
print(f"{'scenario':12} {'status':9} {'grade':8} {'snap':4} {'cornerErr':9} {'err cm':>7} {'u95':>6} {'ok?':4} notes")
for r in rows:
    e=r.get('errCm'); u=r.get('u95')
    inside = '' if e is None else ('ja' if abs(e)<=u else 'NEIN')
    print(f"{r['name']:12} {r['status']:9} {r['grade']:8} {r.get('snapped','-'):4} {str(r.get('cornerErrPx','')):9} {str(e):>7} {str(u):>6} {inside:4} {';'.join(r.get('notes',[]))[:110]}")
errs=[abs(r['errCm']) for r in rows if r.get('errCm') is not None]
print('n ok', len(errs), 'of', len(rows), '| median |err|', sorted(errs)[len(errs)//2] if errs else None, '| max', max(errs) if errs else None, '| <=5cm:', sum(1 for e in errs if e<=5), '| <=10cm:', sum(1 for e in errs if e<=10))
