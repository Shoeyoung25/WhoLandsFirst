import re
src=open('sim/src/page.html').read()
src=src.replace('/*PARAMS*/', open('sim/src/params.js').read()).replace('/*ENGINE*/', open('sim/src/engine.js').read())
open('sim/dist/index.html','w').write(src); print(len(src))
