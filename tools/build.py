"""Builds love-words.html (and the same page as index.html for GitHub Pages): one self-contained file (photos, fonts, code). Run: python tools/build.py"""
import base64, hashlib, json, os, re, urllib.parse, urllib.request
R=os.path.abspath(os.path.join(os.path.dirname(__file__),'..')); rd=lambda p:open(f'{R}/{p}',encoding='utf8').read()
UA={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'}
FAM={'latn':'Noto Serif','deva':'Noto Serif Devanagari','beng':'Noto Serif Bengali','telu':'Noto Serif Telugu','taml':'Noto Serif Tamil','gujr':'Noto Serif Gujarati',
 'urdu':'Noto Nastaliq Urdu','knda':'Noto Serif Kannada','mlym':'Noto Serif Malayalam','orya':'Noto Serif Oriya','guru':'Noto Serif Gurmukhi','arab':'Noto Naskh Arabic',
 'mtei':'Noto Sans Meetei Mayek','sinh':'Noto Serif Sinhala','thaa':'Noto Sans Thaana','tibt':'Noto Serif Tibetan','hebr':'Noto Serif Hebrew','geor':'Noto Serif Georgian',
 'armn':'Noto Serif Armenian','ethi':'Noto Serif Ethiopic','hans':'Noto Serif SC','hant':'Noto Serif TC','jpan':'Noto Serif JP','kore':'Noto Serif KR','thai':'Noto Serif Thai',
 'laoo':'Noto Serif Lao','khmr':'Noto Serif Khmer','mymr':'Noto Serif Myanmar','cher':'Noto Sans Cherokee','cans':'Noto Sans Canadian Aboriginal'}
def font(spec,text):
    key=hashlib.md5((spec+text).encode()).hexdigest()[:12]; f=f'{R}/fonts/{key}.woff2'
    if not os.path.exists(f):
        os.makedirs(f'{R}/fonts',exist_ok=True)
        css=urllib.request.urlopen(urllib.request.Request(f'https://fonts.googleapis.com/css2?family={spec}&text={urllib.parse.quote(text)}',headers=UA)).read().decode()
        u=re.findall(r'url\((.*?)\)',css); assert len(u)==1,(spec,len(u))
        open(f,'wb').write(urllib.request.urlopen(urllib.request.Request(u[0],headers=UA)).read())
    return base64.b64encode(open(f,'rb').read()).decode()
b64=lambda p:base64.b64encode(open(f'{R}/{p}','rb').read()).decode()
rows=[l.split('\t') for l in rd('src/languages.tsv').splitlines() if l.strip()]
assert all(len(r)==4 for r in rows),[r for r in rows if len(r)!=4]
asc=''.join(map(chr,range(32,127))); ext=''.join(map(chr,range(0xa1,0x180)))+'‘’“”–—…•×ʻ'
css=''
def face(name,spec,text,weight,style='normal'):
    global css
    css+=f"@font-face{{font-family:'{name}';font-weight:{weight};font-style:{style};font-display:block;src:url(data:font/woff2;base64,{font(spec,text)}) format('woff2')}}\n"
for s,fam in FAM.items():
    t=''.join(sorted(set(''.join(r[1] for r in rows if r[3]==s)))) 
    if s=='latn': t=''.join(sorted(set(t+asc+ext)))
    face('W-'+s,fam.replace(' ','+')+':wght@700',t,700)
face('Display','Bodoni+Moda:ital,opsz,wght@1,11..96,400..600',asc+ext,'400 600','italic')
face('Text','Hanken+Grotesk:wght@400..600',asc+ext,'400 600')
P=[('w1','Mathilda Khoo',[[.65,.44],[.56,.63],[.82,.65]]),('m2','Melvin Ankrah',[[.38,.33],[.43,.52],[.6,.37]]),('w2','Jovan Vasiljević',[[.58,.35],[.57,.12],[.7,.85]]),
 ('m1','Junaid Aziz',[[.44,.305],[.49,.55],[.5,.42]]),('w3','Danie Franco',[[.39,.37],[.49,.53],[.26,.73]]),('m3','Sharon Manuel Joy',[[.47,.4],[.6,.61],[.72,.23]]),
 ('w4','William Priess',[[.43,.235],[.47,.46],[.77,.52]]),('m4','Ahmed Elnokrashy',[[.36,.43],[.49,.64],[.59,.42]]),('w5','Sẹ́gun Toríọlá',[[.47,.36],[.56,.55],[.59,.81]])]
photos=[{'id':i,'by':by,'pts':pts,'src':'data:image/jpeg;base64,'+b64(f'photos/prepared/{i}.jpg'),'depth':'data:image/png;base64,'+b64(f'photos/prepared/{i}_depth.png')} for i,by,pts in P]
h=rd('src/index.html')
for k,v in {'/*FONTS*/':css,'/*CSS*/':rd('src/style.css'),'/*LANGS*/':json.dumps(rows,ensure_ascii=False),'/*PHOTOS*/':json.dumps(photos,ensure_ascii=False),'/*JS*/':rd('src/app.js')}.items():
    assert h.count(k)==1,k; h=h.replace(k,v)
for n in ('love-words.html','index.html'): open(f'{R}/{n}','w',encoding='utf8').write(h)
print(len(rows),'phrases,',len({r[0] for r in rows}),'languages,',len(css)//1024,'KB fonts,',len(h)//1024,'KB total')
