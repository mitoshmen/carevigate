"""Create local development credentials once; never print or overwrite them."""
import os
import secrets
from pathlib import Path
root=Path('/workspace/dental-x')
config=Path('/workspace/.dental-local')
config.mkdir(mode=0o700,exist_ok=True)
credentials=config/'db.env'
local=root/'.env.local'
if not credentials.exists() and not local.exists() and not os.environ.get('DATABASE_URL'):
    password=secrets.token_hex(24)
    admin=secrets.token_hex(24)
    fd=os.open(credentials,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f:
        f.write('MARIADB_DATABASE=dentalx\nMARIADB_USER=dentalx\nMARIADB_PASSWORD='+password+'\nMARIADB_ROOT_PASSWORD='+admin+'\n')
    fd=os.open(local,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f:
        f.write('DATABASE_URL=mysql://dentalx:'+password+'@127.0.0.1:13306/dentalx\nAPP_PUBLIC_ORIGIN=http://localhost:3000\n')
