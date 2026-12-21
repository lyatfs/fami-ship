import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { query, withTx } from '../../db.js';
import { AppError } from '../../lib/errors.js';

export function credentialError(code = 'AI_KEY_STORAGE_UNAVAILABLE') {
  const missing = code === 'AI_KEY_REQUIRED';
  return Object.assign(new AppError(missing ? 422 : 503, missing
    ? 'Nhập và lưu API key Gemini hoặc OpenAI của bạn để dùng trợ lý.'
    : 'Chưa mở được kho khóa AI. Kiểm tra AI_KEY_ENCRYPTION_KEY của backend.'), {code, manualEntryAllowed:true});
}
function storageKey(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || '')) throw credentialError();
  return Buffer.from(value, 'hex');
}
export function encryptKey(apiKey, usercode, secret) {
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',storageKey(secret),iv);
  cipher.setAAD(Buffer.from(usercode));
  const body=Buffer.concat([cipher.update(apiKey,'utf8'),cipher.final()]);
  return ['v1',iv.toString('base64'),cipher.getAuthTag().toString('base64'),body.toString('base64')].join('.');
}
export function decryptKey(value,usercode,secret) {
  try {
    const [version,iv,tag,body]=value.split('.');
    if(version!=='v1')throw Error();
    const decipher=createDecipheriv('aes-256-gcm',storageKey(secret),Buffer.from(iv,'base64'));
    decipher.setAAD(Buffer.from(usercode));decipher.setAuthTag(Buffer.from(tag,'base64'));
    return Buffer.concat([decipher.update(Buffer.from(body,'base64')),decipher.final()]).toString('utf8');
  } catch {throw credentialError();}
}
export const detectProvider = key => key.startsWith('sk-') ? 'openai' : 'gemini';
export const fingerprint = key => detectProvider(key)+':key:'+createHash('sha256').update(key).digest('hex');
export async function keyMetadata(usercode) {
  try {
    const row=(await query('SELECT lastfour,updatedat,keyfingerprint FROM ai_user_credentials WHERE usercode=$1',[usercode])).rows[0];
    return {provider:row?.keyfingerprint?.split(':')[0] ?? null,configured:!!row,lastFour:row?.lastfour ?? null,updatedAt:row?.updatedat ?? null};
  } catch {throw credentialError();}
}
export async function saveKey(usercode,apiKey,secret) {
  const encrypted=encryptKey(apiKey,usercode,secret),scope=fingerprint(apiKey);
  try {
    await withTx(async db=>{
      await db.query('INSERT INTO ai_quota(provider) VALUES($1) ON CONFLICT DO NOTHING',[scope]);
      await db.query(`INSERT INTO ai_user_credentials(usercode,encryptedkey,keyfingerprint,lastfour) VALUES($1,$2,$3,$4)
        ON CONFLICT(usercode) DO UPDATE SET encryptedkey=EXCLUDED.encryptedkey,keyfingerprint=EXCLUDED.keyfingerprint,lastfour=EXCLUDED.lastfour,updatedat=now()`,[usercode,encrypted,scope,apiKey.slice(-4)]);
    });
    return keyMetadata(usercode);
  } catch {throw credentialError();}
}
export async function loadKey(usercode,secret) {
  let row;
  try {row=(await query('SELECT encryptedkey,keyfingerprint FROM ai_user_credentials WHERE usercode=$1',[usercode])).rows[0];}
  catch {throw credentialError();}
  if(!row)throw credentialError('AI_KEY_REQUIRED');
  const apiKey=decryptKey(row.encryptedkey,usercode,secret);
  return {apiKey,provider:detectProvider(apiKey),scope:row.keyfingerprint};
}
export async function deleteKey(usercode) {
  try {await query('DELETE FROM ai_user_credentials WHERE usercode=$1',[usercode]);}
  catch {throw credentialError();}
  // Keep quota state: deleting/re-saving the same key must not clear a block.
  return {configured:false,lastFour:null,updatedAt:null};
}
