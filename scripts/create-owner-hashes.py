"""Print salted hashes for the Render owner settings; never save plaintext."""
import getpass
import hashlib
import secrets

def encode(value):
    salt=secrets.token_hex(16)
    key=hashlib.scrypt(value.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=32)
    return salt+':'+key.hex()
password=getpass.getpass('Owner password: ')
confirm=getpass.getpass('Repeat password: ')
if len(password) < 12:
    raise SystemExit('Use a unique password of at least 12 characters.')
if password != confirm:
    raise SystemExit('Passwords do not match or are empty.')
pin=getpass.getpass('Owner PIN (6-8 digits): ')
if not pin.isdigit() or not 6 <= len(pin) <= 8:
    raise SystemExit('PIN must contain 6-8 digits.')
print('Copy these two hashes into private Render Environment settings:')
print('OWNER_PASSWORD_HASH='+encode(password))
print('OWNER_PIN_HASH='+encode(pin))
