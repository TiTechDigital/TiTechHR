import re,sys,glob
SKIP_PARENTS={'option','code','kbd','title','style','script','textarea'}
files=[f for f in glob.glob('src/features/hrms/**/*.tsx',recursive=True)+glob.glob('src/features/settings/**/*.tsx',recursive=True)+['src/components/command-menu.tsx'] if not f.endswith('.test.tsx') and 'i18n.tsx' not in f]
pat=re.compile(r"<(?P<tag>[A-Za-z][\w.]*)(?P<attrs>(?:[^<>]|=>|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*?)>(?P<text>[^<>{}]*[A-Za-z][^<>{}]*)</(?P=tag)>")
changed=0
for f in files:
    s=open(f).read(); o=s
    def rep(m):
        tag=m['tag']
        if tag in SKIP_PARENTS or tag=='T': return m.group(0)
        text=m['text']
        if '&' in text: return m.group(0)
        norm=re.sub(r'\s+',' ',text).strip()
        if not re.search(r'[A-Za-z]{2}',norm): return m.group(0)
        if "'" in norm and '"' in norm: return m.group(0)
        lead=' ' if text[:1] in ' ' and '\n' not in text.split(norm[:1])[0] else ''
        trail=' ' if text[-1:] in ' ' and '\n' not in text.rsplit(norm[-1:],1)[-1] else ''
        lit = "{%s'%s'}"%('',norm.replace("\\","\\\\").replace("'","\\'")) if False else norm
        inner=("{' '}" if lead else '')+"<T>"+norm+"</T>"+("{' '}" if trail else '')
        return f"<{tag}{m['attrs']}>{inner}</{tag}>"
    s=pat.sub(rep,s)
    if s!=o:
        changed+=1
        if "kit/i18n'" not in s and "from './i18n'" not in s:
            depth=f.count('/')-3  # src/features/hrms/x.tsx -> 0
            if f.startswith('src/features/hrms/kit/'): imp="./i18n"
            elif f.startswith('src/features/hrms/'):
                rel=f[len('src/features/hrms/'):].count('/')
                imp=('./' if rel==0 else '../')+'kit/i18n'
            else: imp='@/features/hrms/kit/i18n'
            # insert after last import line
            lines=s.split('\n'); idx=max(i for i,l in enumerate(lines) if re.match(r"^(import .* from '.*'|\} from '.*')$",l) or l.startswith('import '))
            # find end of import statement containing idx
            j=idx
            while not re.search(r"from '.*'$|^import '.*'$",lines[j]): j+=1
            lines.insert(j+1,f"import {{ T }} from '{imp}'")
            s='\n'.join(lines)
        open(f,'w').write(s)
print('files changed',changed)
