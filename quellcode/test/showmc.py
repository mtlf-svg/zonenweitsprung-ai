import sys, json
rows=[]
for l in open(sys.argv[1]):
    l=l.strip()
    if l.startswith('{'):
        try: rows.append(json.loads(l))
        except: pass
rows.sort(key=lambda r:int(r['name'][2:]))
print(f"{'id':5} {'status':9} {'grade':8} {'snap':4} {'err':>6} {'u95':>6} in? {'fps':>3} {'post':5} cam")
for r in rows:
    e=r.get('errCm'); u=r.get('u95'); ins='' if e is None else ('ja' if abs(e)<=u else 'NEIN')
    print(f"{r['name']:5} {r['status']:9} {r['grade']:8} {r.get('snapped','-'):4} {str(e):>6} {str(u):>6} {ins:3} {str(r.get('fps','')):>3} {str(r.get('post','')):5} {r.get('cam','')} {';'.join(r.get('notes',[]))[:70]}")
ok=[r for r in rows if r.get('errCm') is not None]
errs=sorted(abs(r['errCm']) for r in ok)
print('\nn', len(rows), 'ausgewertet', len(ok), '| nicht erkannt/abgelehnt', [ (r['name'], r['status']) for r in rows if r.get('errCm') is None])
if errs:
    print('median |err| %.1f cm, 90%%: %.1f, max %.1f' % (errs[len(errs)//2], errs[int(len(errs)*0.9)-1], errs[-1]))
    print('<=5 cm: %d/%d, <=10 cm: %d/%d' % (sum(e<=5 for e in errs), len(errs), sum(e<=10 for e in errs), len(errs)))
    print('Abdeckung u95: %d/%d' % (sum(abs(r['errCm'])<=r['u95'] for r in ok), len(ok)))
    for g in ['gut','mittel','unsicher']:
        s=[abs(r['errCm']) for r in ok if r['grade']==g]
        if s: print(f"Güte {g:8}: n={len(s):2d} median {sorted(s)[len(s)//2]:.1f} max {max(s):.1f} <=5cm: {sum(e<=5 for e in s)}/{len(s)}")
