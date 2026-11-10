"""Development-only: zip the prepared native sources, never credentials/dependencies/builds."""
from pathlib import Path
import zipfile, os
root=Path(__file__).resolve().parents[1]
source=root/'artifacts/mobile-release/Dental-X-AI'
archive=root/'mobile-store/Dental-X-AI-mobile-source.zip'
skip={'node_modules','.gradle','build','Pods','DerivedData','.git','web','public','xcuserdata'}
private={'local.properties','keystore.properties'}
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
 for file in source.rglob('*'):
  rel=file.relative_to(source)
  if any(part in skip for part in rel.parts) or file.is_symlink() or not file.is_file():continue
  if file.name in private or file.name.startswith('.env') or file.suffix.lower() in {'.jks','.keystore','.pem','.key','.p12','.mobileprovision','.ipa','.apk','.aab'}:continue
  z.write(file,Path('Dental-X-AI')/rel)
with zipfile.ZipFile(archive) as z:
 names=z.namelist()
 for name in names:
  data=z.read(name)
  for key in ['DENTAL_AI_KEY','GEMINI_API_KEY','RENDER_API_KEY','AIVEN_API_TOKEN','GOOGLE_CLIENT_SECRET','TELEGRAM_CLIENT_SECRET','APP_SETTINGS_KEY','DATABASE_URL']:
   value=os.environ.get(key,'')
   assert len(value)<12 or value.encode() not in data,'Protected value found in source archive'
 assert any(n.endswith('android/app/build.gradle') for n in names)
 assert any(n.endswith('ios/App/App.xcodeproj/project.pbxproj') for n in names)
 assert 'Dental-X-AI/store-readiness.json' in names
 assert not any('/node_modules/' in n or n.endswith('/keystore.properties') for n in names)
print(f'Mobile source archive: {len(names)} files, {archive.stat().st_size} bytes; no signed store binary.')
