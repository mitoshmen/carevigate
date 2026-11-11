"""Runs only disposable loopback databases; does not use a production DATABASE_URL."""
import os,subprocess,time,json
from pathlib import Path
roots=[('care',13306,'care'),('clinical',13307,'clinical'),('booking-notifications',13308,'booking'),('smile',13309,'smile'),('life-plan',13310,'life')]
env=os.environ.copy()
for key in ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']:env.pop(key,None)
docker=['docker','--host=unix:///var/run/docker.sock']
results=[]
for script,port,kind in roots:
 name='dental-audit-'+kind;password=kind+'-local-test-only';database='dental_'+kind+'_test'
 subprocess.run(docker+['run','--rm','-d','--name',name,'-e','MARIADB_ROOT_PASSWORD='+password,'-e','MARIADB_DATABASE='+database,'-p',f'127.0.0.1:{port}:3306','mariadb:11.8'],env=env,check=True,stdout=subprocess.DEVNULL)
 try:
  for _ in range(30):
   health=subprocess.run(docker+['exec',name,'mariadb-admin','--protocol=tcp','-h127.0.0.1','ping','-uroot','-p'+password,'--silent'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
   if health.returncode==0:break
   time.sleep(1)
  with open('artifacts/audit-db-'+kind+'.log','w') as out:status=subprocess.run(['node_modules/.bin/tsx','scripts/test-'+script+'-database.ts'],stdout=out,stderr=subprocess.STDOUT,timeout=90).returncode
  result={'name':script,'passed':status==0,'status':status};results.append(result);print(json.dumps(result),flush=True)
 finally:subprocess.run(docker+['stop',name],env=env,stdout=subprocess.DEVNULL,check=False)
Path('artifacts/audit-db-results.json').write_text(json.dumps(results,indent=2))
raise SystemExit(0 if all(x['passed'] for x in results) else 1)
